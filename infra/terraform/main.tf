# ─── Vision Intelligente — Frontend Infrastructure ────────────────────────────
# Deploys a React SPA to Azure App Service (Linux, Node 20, nginx)
#
# Usage:
#   cd infra/terraform
#   terraform init
#   terraform plan
#   terraform apply
#
# Your app will be available at: https://<app_name>.azurewebsites.net

terraform {
  required_version = ">= 1.5"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 3.80"
    }
  }

  # Uncomment to store state remotely (recommended for team collaboration):
  # backend "azurerm" {
  #   resource_group_name  = "rg-terraform-state"
  #   storage_account_name = "alexsystfstate"
  #   container_name       = "tfstate"
  #   key                  = "frontend.terraform.tfstate"
  # }
}

provider "azurerm" {
  features {}
  skip_provider_registration = true
}

# ─── Resource Group ───────────────────────────────────────────────────────────

resource "azurerm_resource_group" "rg" {
  name     = "rg-${var.app_name}"
  location = var.location

  tags = {
    project     = "vision-intelligente"
    environment = var.environment
    managed_by  = "terraform"
  }
}

# ─── App Service Plan ─────────────────────────────────────────────────────────
# Shared plan — frontend runs here. Later, backends can share this plan
# or get their own B3 plans.

resource "azurerm_service_plan" "plan" {
  name                = "plan-${var.app_name}"
  resource_group_name = azurerm_resource_group.rg.name
  location            = azurerm_resource_group.rg.location
  os_type             = "Linux"
  sku_name            = var.sku_name

  tags = {
    project     = "vision-intelligente"
    environment = var.environment
  }
}

# ─── Frontend Web App ─────────────────────────────────────────────────────────
# React SPA served by Node 20 (Azure handles the static file serving).
# URL: https://<app_name>.azurewebsites.net

resource "azurerm_linux_web_app" "frontend" {
  name                = var.app_name
  resource_group_name = azurerm_resource_group.rg.name
  location            = azurerm_resource_group.rg.location
  service_plan_id     = azurerm_service_plan.plan.id

  site_config {
    always_on = var.sku_name != "F1" # F1 doesn't support always_on

    application_stack {
      node_version = "20-lts"
    }

    # SPA routing — all paths serve index.html
    default_documents = ["index.html"]
  }

  # Backend API URLs — injected as environment variables
  # These become available to the Node startup script
  app_settings = {
    "WEBSITE_NODE_DEFAULT_VERSION" = "~20"
    "SCM_DO_BUILD_DURING_DEPLOYMENT" = "false" # We build in CI, not on Azure

    # Backend URLs — update these when backends are deployed to Azure
    "VITE_EPI_API_URL"     = "http://localhost:8000"
    "VITE_WALKWAY_API_URL" = "http://localhost:8001"
    "VITE_PARKING_API_URL" = "http://localhost:8002"
    "VITE_WASTE_API_URL"   = "http://localhost:5000"
  }

  tags = {
    project     = "vision-intelligente"
    component   = "frontend"
    environment = var.environment
  }
}
