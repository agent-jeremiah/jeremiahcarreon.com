# The versions this module is checked with. CI runs Terraform 1.17.3 from
# its official image, pinned by digest, and the AWS provider below. The
# lock file next to this one holds the provider's hashes.
terraform {
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "6.75.0"
    }
  }

  # Keep the state in a bucket, with a lock, before more than one person
  # or a workflow applies this. State on one laptop is a deploy only one
  # person can do. Make the bucket once, then uncomment and fill in:
  #
  # backend "s3" {
  #   bucket       = "your-state-bucket"
  #   key          = "prior-auth/terraform.tfstate"
  #   region       = "us-west-2"
  #   use_lockfile = true
  # }
}

# The provider takes its credentials from the machine that runs it: a
# role assumed through GitHub OIDC, or an AWS profile on a laptop. No key
# is ever written in this repo.
provider "aws" {
  region = var.region

  default_tags {
    tags = {
      app        = var.name
      managed_by = "terraform"
    }
  }
}
