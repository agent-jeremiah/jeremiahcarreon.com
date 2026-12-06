# The smallest managed Postgres, in the data subnets. RDS makes the
# password and keeps it in Secrets Manager itself, so Terraform never sees
# it. Teardown removes it all, with no final snapshot.

resource "aws_db_subnet_group" "main" {
  name       = var.name
  subnet_ids = aws_subnet.data[*].id
}

resource "aws_db_instance" "main" {
  identifier     = var.name
  engine         = "postgres"
  engine_version = "17"
  instance_class = local.size.database

  allocated_storage = 20
  storage_type      = "gp3"
  storage_encrypted = true

  db_name                     = "priorauth"
  username                    = "priorauth"
  manage_master_user_password = true

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.database.id]
  publicly_accessible    = false
  multi_az               = false

  backup_retention_period    = 7
  auto_minor_version_upgrade = true
  deletion_protection        = false
  skip_final_snapshot        = true
}
