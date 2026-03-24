# ─── Outputs ──────────────────────────────────────────────────────────────────

output "frontend_url" {
  description = "Frontend URL (your GITEX demo URL)"
  value       = "https://${azurerm_linux_web_app.frontend.default_hostname}"
}

output "resource_group_name" {
  description = "Resource group name (needed for CI/CD)"
  value       = azurerm_resource_group.rg.name
}

output "app_service_name" {
  description = "App Service name (needed for CI/CD deployment)"
  value       = azurerm_linux_web_app.frontend.name
}

output "app_service_plan" {
  description = "App Service Plan name"
  value       = azurerm_service_plan.plan.name
}
