import 'dart:convert';
import 'dart:io';

import 'package:path_provider/path_provider.dart';

class SavedSession {
  const SavedSession({required this.sessionId, required this.expiresAt});

  final String sessionId;
  final DateTime expiresAt;

  bool get isActive =>
      sessionId.isNotEmpty && expiresAt.isAfter(DateTime.now());
}

Future<File> _sessionFile() async {
  final dir = await getApplicationSupportDirectory();
  return File('${dir.path}${Platform.pathSeparator}payter_crm_session.json');
}

Future<SavedSession?> loadSavedSession() async {
  try {
    final file = await _sessionFile();
    if (!await file.exists()) return null;
    final payload = jsonDecode(await file.readAsString());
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
  final file = await _sessionFile();
  await file.parent.create(recursive: true);
  await file.writeAsString(
    jsonEncode({
      'sessionId': sessionId,
      'expiresAt': expiresAt.toIso8601String(),
    }),
    flush: true,
  );
}

Future<void> clearSavedSession() async {
  try {
    final file = await _sessionFile();
    if (await file.exists()) await file.delete();
  } catch (_) {}
}
