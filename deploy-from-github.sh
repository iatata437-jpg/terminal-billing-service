#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/root/crm}"
SERVICE_NAME="${SERVICE_NAME:-payter-crm.service}"

cd "$APP_DIR"

git fetch origin main
git pull --ff-only origin main
npm ci --omit=dev

systemctl restart "$SERVICE_NAME"
systemctl is-active --quiet "$SERVICE_NAME"
