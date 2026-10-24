# Terminal Billing Service

CRM для мониторинга и обслуживания платежных терминалов. Репозиторий содержит
Node.js API, Flutter-клиент для Web/Android и интеграции с Vendotek, BePay и
Okdesk.

## Состав проекта

- `server.js` - HTTP API, авторизация, отчеты, платежи и фоновые задачи.
- `db.js` - хранение данных в SQLite и миграция старого JSON-хранилища.
- `vendotekClient.js` - работа с TMS Vendotek.
- `bepayClient.js` - создание QR-платежей и проверка их статуса.
- `flutter_app/` - клиентское приложение Flutter.
- `public/registration.html` - отдельная страница регистрации клиентов.
- `flutter_app/build/web/` - локальная Web-сборка Flutter; в Git не добавляется.
- `templates/` - шаблоны договоров.
- `adversarial-tests/` - интеграционные и негативные тесты API.

## Требования

- Node.js 22 или новее. Используется встроенный модуль `node:sqlite`.
- Flutter SDK 3.35 или новее для сборки клиентского приложения.
- Учетные данные внешних сервисов для полной интеграции.

## Локальный запуск

```bash
npm ci
cp .env.example .env
npm start
```

По умолчанию сервис доступен на `http://localhost:3000`. Значения в `.env`
нужно заменить учетными данными тестовой среды. Файл `.env` не должен попадать
в Git.

## Flutter Web

```bash
cd flutter_app
flutter pub get
flutter run -d web-server \
  --web-hostname 127.0.0.1 \
  --web-port 5200 \
  --dart-define=API_BASE_URL=http://localhost:3000
```

Для релизной Web-сборки:

```bash
flutter build web --release \
  --dart-define=API_BASE_URL=https://your-api.example.com
```

Если Web и API должны работать с одного адреса, скопируйте содержимое
`flutter_app/build/web` в `public/`. Скомпилированные JS/WASM-файлы не хранятся
в Git: они воспроизводятся из исходников Flutter этой командой. Файл
`public/registration.html` при очистке каталога нужно сохранить.

## Авторизация API

Вход выполняется запросом `POST /api/auth/login`:

```json
{
  "email": "user@example.com",
  "password": "password"
}
```

Сервер возвращает `sessionId` и устанавливает HttpOnly cookie `tb_session`.
Нативный клиент может передавать идентификатор сессии в заголовке
`X-Session-Id`. Web-клиент использует cookie того же домена.

## Основные маршруты

| Метод | Маршрут | Назначение |
| --- | --- | --- |
| `POST` | `/api/auth/login` | Вход в систему |
| `GET` | `/api/auth/me` | Текущий пользователь |
| `POST` | `/api/auth/logout` | Завершение сессии |
| `GET` | `/api/dashboard?fast=1` | Сводка и статусы терминалов |
| `GET` | `/api/clients` | Список клиентов |
| `GET` | `/api/clients/:id/terminals` | Терминалы клиента |
| `GET` | `/api/clients/:id/transactions` | Транзакции клиента |
| `GET` | `/api/clients/:id/report` | Месячный отчет клиента |
| `POST` | `/api/clients/:id/qr-payment` | Создание QR-платежа |
| `GET` | `/api/qr-payments/:id/status` | Статус QR-платежа |
| `POST` | `/api/payments/bepay/webhook` | Webhook платежного шлюза |
| `GET` | `/api/v1/report/:serial` | Итоговый отчет TSO по терминалу |

Остальные маршруты для заявок, уведомлений, документов, регистраций и базы
знаний находятся в `server.js`. Все закрытые маршруты требуют активную сессию.

### Отчет по терминалу

```text
GET /api/v1/report/221400030116?dateFrom=2026-08-01T00:00:00
```

Параметр `dateFrom` определяет календарный месяц отчета. Интервал больше одного
месяца не принимается. Ответ содержит итоговые суммы наличных, безналичных и их
общую сумму.

## Проверка изменений

```bash
npm run check
npm test

cd flutter_app
flutter analyze
flutter test
```

Тесты используют временные каталоги и локальные HTTP-серверы. Они не должны
обращаться к производственной базе или выполнять реальные платежи.

## Настройка интеграций

Переменные окружения перечислены в `.env.example`. Для запуска интеграций нужны:

- Vendotek: адрес TMS и учетные данные или API-ключ;
- BePay: Merchant ID, Secret Key и ключ проверки webhook;
- Okdesk: URL API и токен доступа;
- `ADMIN_EMAIL` и `ADMIN_PASSWORD` для административной учетной записи;
- `CORS_ALLOWED_ORIGINS` при раздельном размещении Flutter Web и API.

Секреты, базы данных, клиентские документы, ключи подписи Android и готовые
релизные сборки исключены из Git.
