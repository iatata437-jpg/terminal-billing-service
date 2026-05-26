# Deployment

GitHub repository:

```text
https://github.com/iatata437-jpg/terminal-billing-service
```

The `main` branch deploys automatically to the server through GitHub Actions.

## Required GitHub Secrets

Open repository settings:

`Settings -> Secrets and variables -> Actions -> New repository secret`

Add:

```text
SERVER_HOST=80.72.185.10
SERVER_PORT=2233
SERVER_USER=dan
SERVER_PASSWORD=<server password>
APP_ENV_BASE64=<base64 encoded .env>
```

Create `APP_ENV_BASE64` locally from PowerShell:

```powershell
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((Get-Content .env -Raw)))
```

## First Push

```bash
git init
git branch -M main
git remote add origin https://github.com/iatata437-jpg/terminal-billing-service.git
git add .
git commit -m "Initial terminal billing service"
git push -u origin main
```

## Server Layout

The deploy workflow creates:

```text
/home/dan/terminal-billing-service/current
/home/dan/terminal-billing-service/releases
/home/dan/terminal-billing-service/shared/.env
/home/dan/terminal-billing-service/shared/data
```

Code is replaced on every deploy. `.env` and database files are preserved in `shared`.
