output "image_repository" {
  description = "Push the app's image here, with a tag that is new each time."
  value       = aws_ecr_repository.app.repository_url
}

output "cluster" {
  description = "The ECS cluster. Start a run with its run task definition."
  value       = aws_ecs_cluster.main.name
}

output "migrate_task_definition" {
  description = "Run this once before each new version starts."
  value       = aws_ecs_task_definition.migrate.family
}

output "run_task_definition" {
  description = "The task definition that starts one run."
  value       = aws_ecs_task_definition.run.family
}

output "alerts_topic" {
  description = "Subscribe a person to this topic by hand."
  value       = aws_sns_topic.alerts.arn
}

output "secrets_to_fill" {
  description = "Put a value in each of these by hand, once."
  value       = [aws_secretsmanager_secret.app_key.name, aws_secretsmanager_secret.ehr_api_key.name]
}
