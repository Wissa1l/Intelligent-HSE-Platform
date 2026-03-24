#!/bin/bash
# Azure App Service startup script for React SPA
# Configures nginx to serve the React build and redirect all routes to index.html

cat <<'NGINX' > /etc/nginx/sites-available/default
server {
    listen 8080;
    root /home/site/wwwroot;
    index index.html;

    # SPA routing — all paths serve index.html
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Cache static assets
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # No cache for index.html (always fetch latest)
    location = /index.html {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }
}
NGINX

nginx -g "daemon off;"
