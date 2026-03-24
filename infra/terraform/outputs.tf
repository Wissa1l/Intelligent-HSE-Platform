# ─── Outputs ──────────────────────────────────────────────────────────────────

output "frontend_url" {
  description = "Frontend URL"
  value       = "https://${azurerm_static_web_app.frontend.default_host_name}"
}

output "static_web_app_name" {
  description = "Static Web App name"
  value       = azurerm_static_web_app.frontend.name
}

output "deployment_token" {
  description = "Deployment token for CI/CD (add as GitHub secret)"
  value       = azurerm_static_web_app.frontend.api_key
  sensitive   = true
}

output "resource_group_name" {
  description = "Resource group name"
  value       = data.azurerm_resource_group.rg.name
}
