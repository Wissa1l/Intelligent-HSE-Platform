# Deployment Guide — Vision Intelligente Frontend

## Architecture

```
GitHub (push to main)
    │
    ▼
GitHub Actions CI/CD
    ├── npm ci
    ├── npm run build (with VITE_*_API_URL env vars)
    └── Deploy dist/ to Azure App Service
                │
                ▼
Azure App Service (B1 Linux)
    https://alexsysgitex2026.azurewebsites.net
```

## Step 1 — Deploy Azure Infrastructure (Terraform)

```bash
# Login to Azure
az login

# Navigate to terraform directory
cd infra/terraform

# Initialize Terraform
terraform init

# Preview what will be created
terraform plan

# Deploy (creates resource group + app service plan + web app)
terraform apply
```

After `terraform apply`, note the output:
```
frontend_url = "https://alexsysgitex2026.azurewebsites.net"
app_service_name = "alexsysgitex2026"
resource_group_name = "rg-alexsysgitex2026"
```

## Step 2 — Configure GitHub Secrets

Go to your GitHub repo → Settings → Secrets and variables → Actions → New repository secret.

### Required secrets:

**AZURE_CREDENTIALS** — Create a Service Principal:
```bash
az ad sp create-for-rbac \
  --name "sp-vision-intelligente" \
  --role contributor \
  --scopes /subscriptions/<YOUR_SUBSCRIPTION_ID>/resourceGroups/rg-alexsysgitex2026 \
  --sdk-auth
```
Copy the entire JSON output and paste it as the `AZURE_CREDENTIALS` secret.

**AZURE_WEBAPP_NAME**:
```
alexsysgitex2026
```

**AZURE_RESOURCE_GROUP**:
```
rg-alexsysgitex2026
```

### Optional secrets (add before GITEX when backends are deployed):

| Secret | Value |
|---|---|
| `VITE_EPI_API_URL` | `https://backend-epi.azurewebsites.net` |
| `VITE_WALKWAY_API_URL` | `https://backend-walkway.azurewebsites.net` |
| `VITE_PARKING_API_URL` | `https://backend-parking.azurewebsites.net` |
| `VITE_WASTE_API_URL` | `https://backend-waste.azurewebsites.net` |

## Step 3 — Push to Deploy

```bash
git add .
git commit -m "Add infra + CI/CD pipeline"
git push origin main
```

GitHub Actions will automatically:
1. Install dependencies
2. Build the React app (with backend URLs from secrets)
3. Deploy to Azure App Service

## Step 4 — Update Backend URLs (Before GITEX)

When backends are deployed to Azure:

1. Add the `VITE_*_API_URL` secrets in GitHub (Step 2 optional secrets)
2. Re-run the pipeline: GitHub Actions → Deploy Frontend → Run workflow
3. The frontend rebuilds with the new Azure backend URLs

No code changes needed — just update secrets and redeploy.

## Local Development

```bash
# Copy .env.example to .env
cp .env.example .env

# Edit .env with your local backend ports
# Then start the dev server
npm run dev
```

## Cleanup After GITEX

```bash
# Delete all Azure resources
cd infra/terraform
terraform destroy

# Or just stop the App Service (keeps the URL reserved)
az webapp stop --name alexsysgitex2026 --resource-group rg-alexsysgitex2026
```
