# ─── Variables ─────────────────────────────────────────────────────────────────
# Override these in terraform.tfvars or via CLI: terraform apply -var="app_name=myapp"

variable "app_name" {
  description = "Base name for all resources (used in URLs: <app_name>.azurewebsites.net)"
  type        = string
  default     = "alexsysgitex2026"
}

variable "location" {
  description = "Azure region for all resources"
  type        = string
  default     = "West Europe"
}

variable "sku_name" {
  description = "App Service Plan SKU (F1=free, B1=basic, B2=standard)"
  type        = string
  default     = "B1"
}

variable "environment" {
  description = "Environment tag (dev, staging, prod)"
  type        = string
  default     = "prod"
}
