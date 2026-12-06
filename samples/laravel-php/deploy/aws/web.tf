# A web service, off by default, because the sample has no web pages yet.
# When it has, set web = true. ECS Express Mode is the approved default
# for a container runtime on AWS: it makes the load balancer, the
# security groups, and the scaling itself.

resource "aws_iam_role" "infrastructure" {
  count = var.web ? 1 : 0
  name  = "${var.name}-infrastructure"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ecs.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "infrastructure" {
  count      = var.web ? 1 : 0
  role       = aws_iam_role.infrastructure[0].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSInfrastructureRoleforExpressGatewayServices"
}

resource "aws_ecs_express_gateway_service" "web" {
  count                   = var.web ? 1 : 0
  service_name            = "web"
  cluster                 = aws_ecs_cluster.main.name
  execution_role_arn      = aws_iam_role.execution.arn
  infrastructure_role_arn = aws_iam_role.infrastructure[0].arn
  task_role_arn           = aws_iam_role.task.arn
  cpu                     = tostring(local.size.cpu)
  memory                  = tostring(local.size.memory)
  health_check_path       = "/up"

  primary_container {
    image          = local.image
    container_port = 8000
    command        = ["php", "artisan", "serve", "--host=0.0.0.0", "--port=8000"]

    aws_logs_configuration {
      log_group         = aws_cloudwatch_log_group.app.name
      log_stream_prefix = "web"
    }

    dynamic "environment" {
      for_each = local.environment
      content {
        name  = environment.value.name
        value = environment.value.value
      }
    }

    dynamic "secret" {
      for_each = local.secrets
      content {
        name       = secret.value.name
        value_from = secret.value.valueFrom
      }
    }
  }

  network_configuration {
    subnets         = aws_subnet.public[*].id
    security_groups = [aws_security_group.app.id]
  }

  scaling_target {
    min_task_count = 1
    max_task_count = 2
  }

  depends_on = [aws_iam_role_policy_attachment.infrastructure]
}
