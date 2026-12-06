# One topic for alerts, and one alarm on it: a run that failed on every
# try. The worker prints one JSON line per job. Laravel marks the last
# failed try "failed", and a try that will be tried again
# "released_after_exception". The filter counts only the first kind.
#
# Subscribe a person to the topic by hand, with an address of your own.
# No address is written here.

resource "aws_sns_topic" "alerts" {
  name = "${var.name}-alerts"
}

resource "aws_cloudwatch_log_metric_filter" "failed_jobs" {
  name           = "${var.name}-failed-jobs"
  log_group_name = aws_cloudwatch_log_group.app.name
  pattern        = "{ $.status = \"failed\" }"

  metric_transformation {
    name          = "FailedJobs"
    namespace     = var.name
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "failed_jobs" {
  alarm_name          = "${var.name}-a-job-failed"
  alarm_description   = "A run failed on every try. It is in the failed_jobs table, and the ledger says where it stopped."
  namespace           = var.name
  metric_name         = aws_cloudwatch_log_metric_filter.failed_jobs.metric_transformation[0].name
  statistic           = "Sum"
  period              = 60
  evaluation_periods  = 1
  comparison_operator = "GreaterThanThreshold"
  threshold           = 0
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]
}
