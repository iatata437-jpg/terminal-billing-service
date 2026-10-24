class SavedSession {
  const SavedSession({required this.sessionId, required this.expiresAt});

  final String sessionId;
  final DateTime expiresAt;

  bool get isActive =>
      sessionId.isNotEmpty && expiresAt.isAfter(DateTime.now());
}

Future<SavedSession?> loadSavedSession() async => null;

Future<void> saveSession(String sessionId, DateTime expiresAt) async {}

Future<void> clearSavedSession() async {}
