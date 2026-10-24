# Flutter migration plan

The existing Node.js service remains the source of truth for SQL data, Vendotek,
BePay, Okdesk, documents, and background automation. Flutter is introduced as a
new client that consumes the current `/api/*` endpoints.

## Local development

Flutter SDK path on this workstation:

```powershell
$env:Path = 'C:\Users\user\flutter\bin;' + $env:Path
```

Run the current backend for Flutter Web development:

```powershell
$env:PORT = '3001'
$env:CORS_ALLOWED_ORIGINS = 'http://127.0.0.1:5200,http://localhost:5200'
node server.js
```

Run Flutter Web:

```powershell
cd flutter_app
flutter run -d web-server --web-hostname 127.0.0.1 --web-port 5200 --dart-define=API_BASE_URL=http://localhost:3001
```

Build Flutter Web:

```powershell
cd flutter_app
flutter build web --dart-define=API_BASE_URL=https://crm.payter.kg
```

## First API contracts used by Flutter

- `POST /api/auth/login`
  - body: `{ "email": "...", "password": "..." }`
  - response: `{ "user": { "email": "...", "role": "...", "name": "..." } }`
- `GET /api/auth/me`
  - response: `{ "user": null | { "email": "...", "role": "...", "name": "..." } }`
- `POST /api/auth/logout`
- `GET /api/dashboard?fast=1`
  - response includes `user`, `stats`, `terminalStats`, `clients`, `period`

## Screen migration order

1. Auth and dashboard shell.
2. Availability dashboard.
3. Clients list and client card.
4. Terminal card, documents, terminal transactions.
5. Monthly reporting and Excel export.
6. Tasks and Okdesk comments/files.
7. Knowledge base folders and lessons.
8. QR payments and payment status animation.

## Notes

- For production web, Flutter should be built and served from the same origin as
  the Node API. That avoids CORS in production.
- For Android devices, pass a real API URL with `--dart-define=API_BASE_URL=...`.
- iOS builds require macOS/Xcode or a remote build machine.
