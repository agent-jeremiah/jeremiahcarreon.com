locals {
  # Two sizes. Small is the least that runs the job.
  sizes = {
    small  = { cpu = 256, memory = 512, database = "db.t4g.micro" }
    medium = { cpu = 512, memory = 1024, database = "db.t4g.small" }
  }
  size = local.sizes[var.size]

  image = "${aws_ecr_repository.app.repository_url}:${var.image_tag}"

  # What every container of the app is told. None of it is secret.
  environment = [
    { name = "APP_ENV", value = "production" },
    { name = "LOG_CHANNEL", value = "stderr" },
    { name = "DB_CONNECTION", value = "pgsql" },
    { name = "DB_HOST", value = aws_db_instance.main.address },
    { name = "DB_PORT", value = tostring(aws_db_instance.main.port) },
    { name = "DB_DATABASE", value = aws_db_instance.main.db_name },
    { name = "DB_USERNAME", value = aws_db_instance.main.username },
    # The sample's queue is Laravel's database queue: the jobs table, and
    # failed_jobs for a job that failed on every try. Both are in Postgres.
    { name = "QUEUE_CONNECTION", value = "database" },
  ]

  # What every container reads from the secret store when it starts. The
  # values never pass through Terraform.
  secrets = [
    { name = "APP_KEY", valueFrom = aws_secretsmanager_secret.app_key.arn },
    { name = "EHR_API_KEY", valueFrom = aws_secretsmanager_secret.ehr_api_key.arn },
    { name = "DB_PASSWORD", valueFrom = "${aws_db_instance.main.master_user_secret[0].secret_arn}:password::" },
  ]
}
