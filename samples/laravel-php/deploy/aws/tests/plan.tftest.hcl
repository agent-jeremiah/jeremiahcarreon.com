# Plans the module against a mocked AWS provider. No account, no key,
# and nothing is made. CI runs this with "terraform test".

mock_provider "aws" {
  override_during = plan

  mock_data "aws_availability_zones" {
    defaults = {
      names = ["zone-a", "zone-b"]
    }
  }

  mock_resource "aws_iam_role" {
    defaults = {
      arn = "arn:aws:iam::000000000000:role/mocked"
    }
  }

  mock_resource "aws_sqs_queue" {
    defaults = {
      arn = "arn:aws:sqs:us-west-2:000000000000:mocked"
      url = "https://sqs.us-west-2.amazonaws.com/000000000000/mocked"
    }
  }

  mock_resource "aws_secretsmanager_secret" {
    defaults = {
      arn = "arn:aws:secretsmanager:us-west-2:000000000000:secret:mocked"
    }
  }

  mock_resource "aws_sns_topic" {
    defaults = {
      arn = "arn:aws:sns:us-west-2:000000000000:mocked"
    }
  }

  mock_resource "aws_ecr_repository" {
    defaults = {
      repository_url = "000000000000.dkr.ecr.us-west-2.amazonaws.com/mocked"
    }
  }

  mock_resource "aws_ecs_task_definition" {
    defaults = {
      arn = "arn:aws:ecs:us-west-2:000000000000:task-definition/mocked:1"
    }
  }

  mock_resource "aws_db_instance" {
    defaults = {
      address = "mocked.rds.amazonaws.com"
      port    = 5432
      master_user_secret = [{
        secret_arn    = "arn:aws:secretsmanager:us-west-2:000000000000:secret:mocked-db"
        secret_status = "active"
        kms_key_id    = ""
      }]
    }
  }
}

variables {
  image_tag = "test"
}

run "small" {
  command = plan

  assert {
    condition     = aws_db_instance.main.instance_class == "db.t4g.micro"
    error_message = "Small uses the smallest database."
  }

  assert {
    condition     = aws_db_instance.main.manage_master_user_password && !aws_db_instance.main.publicly_accessible
    error_message = "RDS keeps the password, and the database is not public."
  }

  assert {
    condition     = aws_ecs_service.worker.desired_count == 1
    error_message = "One worker runs all the time."
  }

  assert {
    condition     = jsondecode(aws_sqs_queue.jobs.redrive_policy).maxReceiveCount == 3
    error_message = "A job is tried three times, then kept in the failed queue."
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.failed_jobs.alarm_actions == toset([aws_sns_topic.alerts.arn])
    error_message = "The alarm goes to the alerts topic."
  }

  assert {
    condition     = length(aws_ecs_express_gateway_service.web) == 0
    error_message = "No web service unless asked for."
  }

  assert {
    condition     = alltrue([for one in [aws_secretsmanager_secret.app_key, aws_secretsmanager_secret.ehr_api_key] : one.recovery_window_in_days == 0])
    error_message = "Secrets go at once on teardown."
  }

  assert {
    condition     = aws_ecr_repository.app.image_tag_mutability == "IMMUTABLE"
    error_message = "An image tag can't be moved."
  }
}

run "medium_with_web" {
  command = plan

  variables {
    size = "medium"
    web  = true
  }

  assert {
    condition     = aws_db_instance.main.instance_class == "db.t4g.small"
    error_message = "Medium uses the next database up."
  }

  assert {
    condition     = length(aws_ecs_express_gateway_service.web) == 1
    error_message = "With web on, there is one Express Mode service."
  }
}

run "a_bad_size_is_refused" {
  command = plan

  variables {
    size = "huge"
  }

  expect_failures = [var.size]
}
