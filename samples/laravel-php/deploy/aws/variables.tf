variable "region" {
  description = "The AWS region to run in."
  type        = string
  default     = "us-west-2"
}

variable "name" {
  description = "A short name for everything this module makes."
  type        = string
  default     = "prior-auth"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,20}$", var.name))
    error_message = "Use 2 to 21 lower case letters, digits, and dashes, starting with a letter."
  }
}

variable "size" {
  description = "How big to make it: small or medium."
  type        = string
  default     = "small"

  validation {
    condition     = contains(["small", "medium"], var.size)
    error_message = "The size is small or medium."
  }
}

variable "image_tag" {
  description = "The tag of the app's image in the repository this module makes. Tags can't be moved once pushed."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$", var.image_tag))
    error_message = "That is not a Docker image tag."
  }
}

variable "web" {
  description = "Also run a web service behind a load balancer, with ECS Express Mode. The sample has no web pages yet, so this is off."
  type        = bool
  default     = false
}
