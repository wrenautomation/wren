# One-shot: the "Monthly cost 15 USD" budget goes to $30 on 2027-01-01 00:05 UTC (WA-1508).
# William 12-01: raise it only when the t4g.medium RI ($15.40/mo) starts; bill then ~$28/mo.
# The budget itself lives in the console; its alerts are % of the limit, so they follow.
# UpdateBudget can't rename: the name keeps "15 USD". Schedule deletes itself after it runs.

locals {
  budget_name = "Monthly cost 15 USD"
}

resource "aws_iam_role" "budget_raise" {
  name = "${local.prefix}-budget-raise"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "scheduler.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "budget_raise" {
  role = aws_iam_role.budget_raise.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["budgets:ModifyBudget", "budgets:ViewBudget"]
      Resource = "arn:aws:budgets::${data.aws_caller_identity.me.account_id}:budget/${local.budget_name}"
    }]
  })
}

resource "aws_scheduler_schedule" "budget_raise" {
  name                         = "${local.prefix}-budget-raise-2027-01-01"
  schedule_expression          = "at(2027-01-01T00:05:00)"
  schedule_expression_timezone = "UTC"
  action_after_completion      = "DELETE"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = "arn:aws:scheduler:::aws-sdk:budgets:updateBudget"
    role_arn = aws_iam_role.budget_raise.arn
    # NewBudget replaces the whole budget: every field as the console set it
    input = jsonencode({
      AccountId = data.aws_caller_identity.me.account_id
      NewBudget = {
        BudgetName  = local.budget_name
        BudgetLimit = { Amount = "30", Unit = "USD" }
        TimeUnit    = "MONTHLY"
        BudgetType  = "COST"
        CostTypes = {
          IncludeTax               = true
          IncludeSubscription      = true
          UseBlended               = false
          IncludeRefund            = true
          IncludeCredit            = true
          IncludeUpfront           = true
          IncludeRecurring         = true
          IncludeOtherSubscription = true
          IncludeSupport           = true
          IncludeDiscount          = true
          UseAmortized             = false
        }
      }
    })
    retry_policy {
      maximum_retry_attempts = 3
    }
  }

  # deleted by AWS after it runs; tofu must not recreate it
  lifecycle {
    ignore_changes = all
  }
}
