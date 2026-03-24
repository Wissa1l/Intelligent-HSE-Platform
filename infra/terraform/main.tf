# ─── Vision Intelligente — Frontend Infrastructure ────────────────────────────
# Deploys a React SPA to Azure Static Web Apps (Free tier — $0/month)
#
# Usage:
#   cd infra/terraform
#   terraform init
#   terraform plan
#   terraform apply
#
# Your app will be available at the URL shown in terraform output.

terraform {
  required_version = ">= 1.5"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 3.80"
    }
  }
}

provider "azurerm" {
  features {}
  subscription_id          = var.subscription_id
  skip_provider_registration = true
}

# ─── Use existing Resource Group ────────────────────────────────────────────
# RG was created manually — import it or reference by data source

data "azurerm_resource_group" "rg" {
  name = var.resource_group_name
}

# ─── Static Web App (Free) ─────────────────────────────────────────────────
# Perfect for React SPAs: free hosting, built-in SSL, global CDN, SPA routing.
# Cost: $0/month on Free tier.

resource "azurerm_static_web_app" "frontend" {
  name                = var.app_name
  resource_group_name = data.azurerm_resource_group.rg.name
  location            = data.azurerm_resource_group.rg.location
  sku_tier            = "Free"
  sku_size            = "Free"

  tags = {
    project     = "vision-intelligente"
    component   = "frontend"
    environment = var.environment
    managed_by  = "terraform"
  }
}
