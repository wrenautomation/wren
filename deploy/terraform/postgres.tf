# Postgres 17 in Docker on one ARM instance (pages render in the render Lambda, render.tf). Reachable from anywhere on 5432 —
# the Lambda has no fixed address and a NAT gateway costs more than the box —
# so the listener is TLS-only (hostssl) with scram passwords and a long random
# secret. Data lives on its own volume; the instance itself is disposable.

data "aws_ssm_parameter" "al2023_arm" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
}

data "aws_subnet" "pg" {
  id = sort(data.aws_subnets.default.ids)[0]
}

resource "aws_ssm_parameter" "pg_password" {
  name  = "${local.ssm_root}/pg_password"
  type  = "SecureString"
  value = var.pg_password
}

# The SMTP prober's bearer. The prober runs off AWS (outbound port 25 is shut here);
# deploy/scripts/deploy-vps.sh reads the token from this parameter.
resource "aws_ssm_parameter" "probe_token" {
  count = var.probe_token == "" ? 0 : 1
  name  = "${local.ssm_root}/probe_token"
  type  = "SecureString"
  value = var.probe_token
}

# The pool chain's worker on this box (apps/worker/src/box.ts): the Restate Cloud tunnel's
# name, environment, signing key and a Full-role key, as a JSON env object. Set by hand.
resource "aws_ssm_parameter" "box" {
  name        = "${local.ssm_root}/box"
  description = "JSON env for the box worker: RESTATE_TUNNEL_NAME, RESTATE_ENVIRONMENT_ID, RESTATE_CLOUD_REGION, WREN_RESTATE_IDENTITY_KEY, RESTATE_AUTH_TOKEN"
  type        = "SecureString"
  value       = "{}"

  lifecycle {
    ignore_changes = [value]
  }
}

# Listmonk on the box (deploy/scripts/box-listmonk.sh), as JSON {admin_user, admin_password,
# db_password}. Set by hand. Made outside Terraform first: `tofu import aws_ssm_parameter.listmonk
# /wren/prod/listmonk` before the apply that grants the box this read.
resource "aws_ssm_parameter" "listmonk" {
  name        = "${local.ssm_root}/listmonk"
  description = "JSON for the box's Listmonk: admin_user, admin_password, db_password"
  type        = "SecureString"
  value       = "{}"

  lifecycle {
    ignore_changes = [value]
  }
}

# The username probe's residential exit (deploy/scripts/box-username-probe.sh, WA-1477): the
# DataImpulse proxy URL, read by that unit only. Set by hand; imported before the apply that grants it.
resource "aws_ssm_parameter" "username_probe_proxy" {
  name        = "${local.ssm_root}/username-probe-proxy"
  description = "DataImpulse residential proxy URL (US exits) for the box username-probe unit only (WA-1477)"
  type        = "SecureString"
  value       = "{}"

  lifecycle {
    ignore_changes = [value, description]
  }
}

resource "aws_security_group" "pg" {
  name        = "${local.prefix}-pg"
  description = "Postgres over TLS from anywhere; no SSH (use SSM Session Manager)"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description = "postgres (TLS required by pg_hba)"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "pgbouncer, transaction mode (TLS required)"
    from_port   = 6432
    to_port     = 6432
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  # Caddy, the front door (box-front-door.sh): the runtime's door over TLS (bearer-checked) and
  # 80 answers ACME and redirects. Description kept: a change re-adds the rule.
  dynamic "ingress" {
    for_each = [80, 443]
    content {
      description = "caddy (restate ingress)"
      from_port   = ingress.value
      to_port     = ingress.value
      protocol    = "tcp"
      cidr_blocks = ["0.0.0.0/0"]
    }
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# Nightly Postgres and Restate backups, and worker bundles.
resource "aws_s3_bucket" "backups" {
  bucket_prefix = "${local.prefix}-pg-backups-"
}

resource "aws_s3_bucket_public_access_block" "backups" {
  bucket                  = aws_s3_bucket.backups.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "backups" {
  bucket = aws_s3_bucket.backups.id
  # The nightly dumps and old box-worker and render bundles expire; `keep/` (one dump a month, Deep
  # Archive) and `legacy/` (the retired Python repos' data) are kept.
  rule {
    id     = "expire-pg-dumps"
    status = "Enabled"
    filter {
      prefix = "pg/"
    }
    expiration {
      days = var.backup_retention_days
    }
  }
  rule {
    id     = "expire-worker-bundles"
    status = "Enabled"
    filter {
      prefix = "worker/"
    }
    expiration {
      days = 14
    }
  }
  # render Lambda zips, 76 MB per deploy; the Lambda keeps its own copy (WA-1508).
  # The tf seed zip sits apart in render-seed/.
  rule {
    id     = "expire-render-bundles"
    status = "Enabled"
    filter {
      prefix = "render/"
    }
    expiration {
      days = 14
    }
  }
  # Retired repos' data: straight to Deep Archive, never expired (added by CLI 12-18).
  rule {
    id     = "legacy-deep-archive"
    status = "Enabled"
    filter {
      prefix = "legacy/"
    }
    transition {
      days          = 0
      storage_class = "DEEP_ARCHIVE"
    }
  }
}

data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "pg" {
  name               = "${local.prefix}-pg"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_role_policy_attachment" "pg_ssm" {
  role       = aws_iam_role.pg.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_kms_alias" "ssm" {
  name = "alias/aws/ssm"
}

locals {
  pg_parameters = concat(
    [aws_ssm_parameter.pg_password.arn],
    # The box worker runs with the Lambda's env, roster and mailboxes, plus its own.
    [aws_ssm_parameter.env.arn, aws_ssm_parameter.env_2.arn, aws_ssm_parameter.env_3.arn, aws_ssm_parameter.keystore.arn],
    [aws_ssm_parameter.roster.arn, aws_ssm_parameter.mailboxes.arn, aws_ssm_parameter.box.arn],
    [aws_ssm_parameter.listmonk.arn, aws_ssm_parameter.username_probe_proxy.arn],
  )
}

data "aws_iam_policy_document" "pg" {
  # Every parameter but the box's own. The managed SSM core policy grants GetParameter on "*"
  # and this role decrypts with the SSM key, which also seals autobrowse's logins and the wallet
  # (William's cards): without this Deny a shell on the box could read them all (10-15).
  statement {
    sid    = "OnlyOwnParameters"
    effect = "Deny"
    actions = [
      "ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath",
      "ssm:GetParameterHistory", "ssm:PutParameter", "ssm:DeleteParameter",
      "ssm:DeleteParameters", "ssm:LabelParameterVersion",
    ]
    not_resources = concat(
      local.pg_parameters,
      # The voice agent's, once it's installed (deploy/voice/wren-voice.service).
      ["arn:aws:ssm:${var.region}:${data.aws_caller_identity.me.account_id}:parameter/wren/prod/voice"],
    )
  }
  statement {
    sid       = "ReadOwnSecrets"
    actions   = ["ssm:GetParameter"]
    resources = local.pg_parameters
  }
  statement {
    sid       = "ReadWorkerBundle"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.backups.arn}/worker/*"]
  }
  statement {
    sid       = "DecryptSsm"
    actions   = ["kms:Decrypt"]
    resources = [data.aws_kms_alias.ssm.target_key_arn]
  }
  statement {
    sid       = "WriteBackups"
    actions   = ["s3:PutObject", "s3:ListBucket"]
    resources = [aws_s3_bucket.backups.arn, "${aws_s3_bucket.backups.arn}/*"]
  }
  # The box worker's lambda lane runs turns on the Lambda (apps/worker/src/rt.ts).
  statement {
    sid       = "InvokeWorker"
    actions   = ["lambda:InvokeFunction"]
    resources = [aws_lambda_function.worker.arn, "${aws_lambda_function.worker.arn}:*"]
  }
  # Page reads and slide paints (render.tf).
  statement {
    sid       = "InvokeRender"
    actions   = ["lambda:InvokeFunction"]
    resources = [aws_lambda_function.render.arn]
  }
  # The books' day (BooksClose/all) reads kept bills back from `books/`.
  statement {
    sid       = "ReadBooks"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.backups.arn}/books/*"]
  }
  # ...and takes in AWS spend per service, one request a day.
  statement {
    sid       = "ReadCosts"
    actions   = ["ce:GetCostAndUsage"]
    resources = ["*"]
  }
  # ...and counts KMS decrypts per principal from CloudTrail's event history (free).
  statement {
    sid       = "ReadTrail"
    actions   = ["cloudtrail:LookupEvents"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "pg" {
  name   = "pg"
  role   = aws_iam_role.pg.id
  policy = data.aws_iam_policy_document.pg.json
}

# The box serves the portal's reads (apps/worker/src/rt.ts), which sign media and files:
# the worker's grants, since a URL signed by a role that cannot read is refused.
resource "aws_iam_role_policy" "pg_media" {
  name   = "worker-media"
  role   = aws_iam_role.pg.id
  policy = data.aws_iam_policy_document.worker_media.json
}

resource "aws_iam_role_policy" "pg_files" {
  name   = "worker-files"
  role   = aws_iam_role.pg.id
  policy = data.aws_iam_policy_document.worker_files.json
}

resource "aws_iam_instance_profile" "pg" {
  name = "${local.prefix}-pg"
  role = aws_iam_role.pg.name
}

resource "aws_ebs_volume" "pg_data" {
  availability_zone = data.aws_subnet.pg.availability_zone
  size              = var.pg_volume_gb
  type              = "gp3"
  encrypted         = true
  tags              = { Name = "${local.prefix}-pg-data" }
}

# The box: Postgres and the long-running containers beside it.
resource "aws_instance" "pg" {
  ami                         = data.aws_ssm_parameter.al2023_arm.value
  instance_type               = var.pg_instance_type
  subnet_id                   = data.aws_subnet.pg.id
  vpc_security_group_ids      = [aws_security_group.pg.id]
  iam_instance_profile        = aws_iam_instance_profile.pg.name
  associate_public_ip_address = true
  user_data_replace_on_change = false

  root_block_device {
    volume_size = 8
    volume_type = "gp3"
    encrypted   = true
  }

  metadata_options {
    http_tokens = "required"
  }

  user_data = templatefile("${path.module}/user-data.sh", {
    region              = var.region
    volume_id           = aws_ebs_volume.pg_data.id
    pw_param            = aws_ssm_parameter.pg_password.name
    backups             = aws_s3_bucket.backups.bucket
    db_name             = var.name
    db_user             = var.name
    pg_image            = "postgres:17"
  })

  tags = { Name = "${local.prefix}-pg" }

  lifecycle {
    # User data runs at first boot only. An in-place user_data change would stop Postgres.
    ignore_changes = [ami, user_data]
  }
}

resource "aws_volume_attachment" "pg_data" {
  device_name = "/dev/sdf"
  volume_id   = aws_ebs_volume.pg_data.id
  instance_id = aws_instance.pg.id
}

resource "aws_eip" "pg" {
  instance = aws_instance.pg.id
  domain   = "vpc"
  tags     = { Name = "${local.prefix}-pg" }
}
