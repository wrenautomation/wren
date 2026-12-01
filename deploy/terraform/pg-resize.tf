# One-shot resize of the box to t4g.medium, 2027-01-01 08:00 UTC (3 am Toronto).
# William 11-30: t4g.small free trial ends 12-31; 1-yr no-upfront t4g.medium RI 16e50354 queued for
# 2027-01-01 00:00 UTC (size-flex covers the small until the resize). Scheduler -> AWS-ResizeInstance
# (stop, set type, start); EIP keeps the address. Schedule deletes itself after it runs.

resource "aws_iam_role" "pg_resize_run" {
  name = "${local.prefix}-pg-resize-run"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ssm.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "pg_resize_run" {
  role = aws_iam_role.pg_resize_run.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["ec2:StopInstances", "ec2:StartInstances", "ec2:ModifyInstanceAttribute"]
        Resource = aws_instance.pg.arn
      },
      {
        Effect   = "Allow"
        Action   = ["ec2:DescribeInstances", "ec2:DescribeInstanceStatus"]
        Resource = "*"
      },
    ]
  })
}

resource "aws_iam_role" "pg_resize_schedule" {
  name = "${local.prefix}-pg-resize-schedule"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "scheduler.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "pg_resize_schedule" {
  role = aws_iam_role.pg_resize_schedule.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "ssm:StartAutomationExecution"
        Resource = "arn:aws:ssm:${var.region}:*:automation-definition/AWS-ResizeInstance:*"
      },
      {
        Effect   = "Allow"
        Action   = "iam:PassRole"
        Resource = aws_iam_role.pg_resize_run.arn
      },
    ]
  })
}

resource "aws_scheduler_schedule" "pg_resize" {
  name                         = "${local.prefix}-pg-resize-2027-01-01"
  schedule_expression          = "at(2027-01-01T08:00:00)"
  schedule_expression_timezone = "UTC"
  action_after_completion      = "DELETE"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = "arn:aws:scheduler:::aws-sdk:ssm:startAutomationExecution"
    role_arn = aws_iam_role.pg_resize_schedule.arn
    input = jsonencode({
      DocumentName = "AWS-ResizeInstance"
      Parameters = {
        InstanceId           = [aws_instance.pg.id]
        InstanceType         = ["t4g.medium"]
        AutomationAssumeRole = [aws_iam_role.pg_resize_run.arn]
      }
    })
    retry_policy {
      maximum_retry_attempts = 2
    }
  }

  # deleted by AWS after it runs; tofu must not recreate it
  lifecycle {
    ignore_changes = all
  }
}
