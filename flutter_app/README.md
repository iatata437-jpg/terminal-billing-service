# Terminal Billing Flutter

Клиентское приложение Payter CRM для Web и Android.

## Запуск

```bash
flutter pub get
flutter run -d chrome --dart-define=API_BASE_URL=http://localhost:3000
```

Для Android укажите адрес API, доступный с устройства:

```bash
flutter run -d android \
  --dart-define=API_BASE_URL=https://your-api.example.com
```

## Проверка

```bash
flutter analyze
flutter test
```

## Релизные сборки

```bash
flutter build web --release \
  --dart-define=API_BASE_URL=https://your-api.example.com

flutter build appbundle --release \
  --dart-define=API_BASE_URL=https://your-api.example.com
```

Файлы `android/key.properties` и `android/*.jks` хранятся только локально.
