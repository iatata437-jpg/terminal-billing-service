import 'dart:convert';

import 'package:web/web.dart' as web;

const _storageKey = 'payter_crm_remembered_session';

class SavedSession {
  const SavedSession({required this.sessionId, required this.expiresAt});

  final String sessionId;
  final DateTime expiresAt;

  bool get isActive =>
      sessionId.isNotEmpty && expiresAt.isAfter(DateTime.now());
}

Future<SavedSession?> loadSavedSession() async {
  try {
    final raw = web.window.localStorage.getItem(_storageKey);
    if (raw == null || raw.isEmpty) return null;
    final payload = jsonDecode(raw);
    if (payload is! Map<String, dynamic>) return null;
    final sessionId = '${payload['sessionId'] ?? ''}'.trim();
    final expiresAt = DateTime.tryParse('${payload['expiresAt'] ?? ''}');
    if (sessionId.isEmpty || expiresAt == null) return null;
    final session = SavedSession(sessionId: sessionId, expiresAt: expiresAt);
    if (!session.isActive) {
      await clearSavedSession();
      return null;
    }
    return session;
  } catch (_) {
    await clearSavedSession();
    return null;
  }
}

Future<void> saveSession(String sessionId, DateTime expiresAt) async {
  web.window.localStorage.setItem(
    _storageKey,
    jsonEncode({
      'sessionId': sessionId,
      'expiresAt': expiresAt.toIso8601String(),
    }),
  );
}

Future<void> clearSavedSession() async {
  web.window.localStorage.removeItem(_storageKey);
}
