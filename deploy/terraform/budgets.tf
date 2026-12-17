# Free-limit budgets: mail at 50% and 85% used, and when the forecast passes 100%.
# Why: cost budgets see $0 until a free limit is gone. Data out passed its 100 GB on 2026-12-15 with no mail;
# AWS's own free-tier mail (85%) does not cover it. AWS updates budgets up to 3 times a day; alarms.tf is faster.
# Free: budgets without actions. The two cost budgets live in the console (docs/operations.md).

locals {
  free_limits = {
    "Data out 100 GB free"          = { limit = "100", unit = "GB", usage_types = ["DataTransfer-Out-Bytes"] }
    "Lambda compute 400k GB-s free" = { limit = "400000", unit = "Lambda-GB-Second", usage_types = ["Lambda-GB-Second", "Lambda-GB-Second-ARM"] }
    "Lambda requests 1M free"       = { limit = "1000000", unit = "Requests", usage_types = ["Request", "Request-ARM"] }
  }
}

resource "aws_budgets_budget" "free_limit" {
  for_each     = var.alarm_email == "" ? {} : local.free_limits
  name         = each.key
  budget_type  = "USAGE"
  time_unit    = "MONTHLY"
  limit_amount = each.value.limit
  limit_unit   = each.value.unit

  cost_filter {
    name   = "UsageType"
    values = each.value.usage_types
  }

  dynamic "notification" {
    for_each = [["ACTUAL", 50], ["ACTUAL", 85], ["FORECASTED", 100]]
    content {
      notification_type          = notification.value[0]
      threshold                  = notification.value[1]
      threshold_type             = "PERCENTAGE"
      comparison_operator        = "GREATER_THAN"
      subscriber_email_addresses = [var.alarm_email]
    }
  }
}
