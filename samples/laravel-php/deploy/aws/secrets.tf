# Two secrets, made empty. A person puts each value in by hand, once,
# with the AWS console or CLI. Terraform never holds a value, so none is
# ever in its state or in this repo. Each is removed at once on teardown,
# with no waiting period.

resource "aws_secretsmanager_secret" "app_key" {
  name                    = "${var.name}/app-key"
  description             = "Laravel's APP_KEY."
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret" "ehr_api_key" {
  name                    = "${var.name}/ehr-api-key"
  description             = "The key for the EHR's API, from its sandbox first."
  recovery_window_in_days = 0
}
