import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'package:file_saver/file_saver.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:qr_flutter/qr_flutter.dart';

import 'network/http_client_factory.dart'
    if (dart.library.js_interop) 'network/http_client_factory_web.dart';
import 'session_storage.dart';
import 'web_navigation.dart'
    if (dart.library.js_interop) 'web_navigation_web.dart';

const _payterInk = Color(0xFF111827);
const _payterNavy = Color(0xFF07111F);
const _payterTeal = Color(0xFF168577);
const _payterTealDark = Color(0xFF0F6E65);
const _vendotekRed = Color(0xFFE30613);
const _vendotekYellow = Color(0xFFFFD51D);
const _surface = Color(0xFFF7F9FC);
const _line = Color(0xFFE3E9F2);
const _mutedText = Color(0xFF66738A);
const _sidebarTop = Color(0xFF07111F);
const _sidebarBottom = Color(0xFF0C1E33);
const _vendotekAmber = Color(0xFFFFC400);
const _cardShadow = Color(0x140B1626);

bool canEditTerminalServicePrice({
  required String role,
  required String email,
}) {
  return role == 'admin' &&
      email.trim().toLowerCase() == 'dr.carter84@gmail.com';
}

void main() {
  runApp(const PayterCrmApp());
}

class PayterCrmApp extends StatelessWidget {
  const PayterCrmApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'Payter CRM',
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: _vendotekAmber,
          brightness: Brightness.light,
          primary: _vendotekAmber,
          secondary: _vendotekYellow,
          error: _vendotekRed,
        ),
        scaffoldBackgroundColor: _surface,
        fontFamily: 'Roboto',
        textTheme: ThemeData.light().textTheme.apply(
          bodyColor: _payterInk,
          displayColor: _payterNavy,
        ),
        filledButtonTheme: FilledButtonThemeData(
          style: FilledButton.styleFrom(
            backgroundColor: _payterTealDark,
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(10),
            ),
            textStyle: const TextStyle(fontWeight: FontWeight.w900),
          ),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: Colors.white,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(10),
            borderSide: const BorderSide(color: _line),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(10),
            borderSide: const BorderSide(color: _line),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(10),
            borderSide: const BorderSide(color: _vendotekAmber, width: 1.4),
          ),
          hintStyle: const TextStyle(color: _mutedText),
        ),
        chipTheme: ChipThemeData(
          backgroundColor: Colors.white,
          side: const BorderSide(color: _line),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(99),
          ),
          labelStyle: const TextStyle(fontWeight: FontWeight.w800),
        ),
      ),
      home: const AppBootstrap(),
    );
  }
}

class AppBootstrap extends StatefulWidget {
  const AppBootstrap({super.key});

  @override
  State<AppBootstrap> createState() => _AppBootstrapState();
}

class _AppBootstrapState extends State<AppBootstrap> {
  static const _rememberDuration = Duration(hours: 12);

  late final CrmApi _api;
  DashboardData? _dashboard;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _api = CrmApi();
    _loadCurrentSession();
  }

  Future<void> _loadCurrentSession() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final savedSession = await loadSavedSession();
    if (savedSession != null) {
      _api.sessionId = savedSession.sessionId;
    }
    try {
      final user = await _api.currentUser();
      if (user == null) {
        if (savedSession != null) {
          await clearSavedSession();
          _api.sessionId = null;
        }
        setState(() => _loading = false);
        return;
      }
      final dashboard = await _api.dashboard();
      setState(() {
        _dashboard = dashboard;
        _loading = false;
      });
    } catch (error) {
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  Future<void> _login(String email, String password, bool rememberMe) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await _api.login(email, password);
      if (rememberMe && _api.sessionId?.isNotEmpty == true) {
        await saveSession(
          _api.sessionId!,
          DateTime.now().add(_rememberDuration),
        );
      } else {
        await clearSavedSession();
      }
      final dashboard = await _api.dashboard();
      setState(() {
        _dashboard = dashboard;
        _loading = false;
      });
    } catch (error) {
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  Future<void> _logout() async {
    await _api.logout();
    await clearSavedSession();
    setState(() {
      _dashboard = null;
      _error = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_loading && _dashboard == null) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (_dashboard == null) {
      return LoginPage(error: _error, loading: _loading, onLogin: _login);
    }
    return DashboardPage(
      api: _api,
      dashboard: _dashboard!,
      error: _error,
      loading: _loading,
      onRefresh: _loadCurrentSession,
      onLogout: _logout,
    );
  }
}

class CrmApi {
  CrmApi()
    : _client = createHttpClient(),
      _baseUri = Uri.parse(_resolveBaseUrl());

  final http.Client _client;
  final Uri _baseUri;
  String? _sessionId;

  String? get sessionId => _sessionId;
  set sessionId(String? value) => _sessionId = value?.trim();

  static String _resolveBaseUrl() {
    const configured = String.fromEnvironment('API_BASE_URL');
    if (configured.isNotEmpty) return configured;
    if (kIsWeb) {
      final base = Uri.base;
      final isLocalFlutterDev =
          (base.host == 'localhost' || base.host == '127.0.0.1') &&
          base.port == 5200;
      if (isLocalFlutterDev) return 'http://localhost:3000';
      return base.origin;
    }
    return 'http://localhost:3000';
  }

  Future<UserProfile?> currentUser() async {
    final payload = await _request('GET', '/api/auth/me');
    final user = payload['user'];
    if (user is! Map<String, dynamic>) return null;
    return UserProfile.fromJson(user);
  }

  Future<UserProfile> login(String email, String password) async {
    final payload = await _request(
      'POST',
      '/api/auth/login',
      body: {'email': email, 'password': password},
    );
    _sessionId = '${payload['sessionId'] ?? ''}'.trim();
    return UserProfile.fromJson(payload['user'] as Map<String, dynamic>);
  }

  Future<void> logout() async {
    await _request('POST', '/api/auth/logout');
    _sessionId = null;
  }

  Future<DashboardData> dashboard() async {
    final payload = await _request('GET', '/api/dashboard?fast=1');
    var dashboard = DashboardData.fromJson(payload);
    try {
      final loadedClients = await clients();
      if (loadedClients.isNotEmpty || dashboard.clients.isEmpty) {
        dashboard = dashboard.copyWith(clients: loadedClients);
      }
    } catch (_) {
      // Keep the dashboard open even if the client list route is unavailable.
    }
    if (dashboard.user.role != 'admin') return dashboard;
    try {
      final analyticsPayload = await _request(
        'GET',
        '/api/dashboard-analytics?refresh=1',
      );
      final analytics =
          analyticsPayload['analytics'] as Map<String, dynamic>? ?? {};
      final summary = analytics['summary'] as Map<String, dynamic>? ?? {};
      if (summary.isNotEmpty) {
        return dashboard.copyWith(
          terminalStats: TerminalStats.fromJson(summary),
        );
      }
    } catch (_) {
      // Keep the fast dashboard usable while Vendotek analytics refreshes.
    }
    return dashboard;
  }

  Future<List<ClientSummary>> clients() async {
    final payload = await _request('GET', '/api/clients');
    return _parseClientSummaries(payload['clients']);
  }

  Future<ClientDetail> clientTerminals(
    String clientId, {
    bool refresh = false,
  }) async {
    final encoded = Uri.encodeComponent(clientId);
    final suffix = refresh ? '?refresh=1' : '';
    final payload = await _request(
      'GET',
      '/api/clients/$encoded/terminals$suffix',
    );
    return ClientDetail.fromJson(payload);
  }

  Future<TerminalDocument> addTerminalDocument(
    TerminalDocumentDraft draft,
  ) async {
    final payload = await _request(
      'POST',
      '/api/terminal-documents',
      body: draft.toJson(),
    );
    return TerminalDocument.fromJson(
      payload['document'] as Map<String, dynamic>? ?? {},
    );
  }

  Future<TerminalDocumentPreview> terminalDocumentPreview(
    String documentId,
  ) async {
    final encoded = Uri.encodeComponent(documentId);
    final payload = await _request(
      'GET',
      '/api/terminal-documents/$encoded/preview',
    );
    return TerminalDocumentPreview.fromJson(payload);
  }

  Future<TransactionsPayload> terminalTransactions({
    required String clientId,
    required TerminalSummary terminal,
    required DateTime from,
    required DateTime to,
    bool refresh = true,
  }) async {
    final encoded = Uri.encodeComponent(clientId);
    final params = <String, String>{
      'from': _dateOnly(from),
      'to': _dateOnly(to),
      'terminalId': terminal.id,
      'unitId': terminal.unitId,
      'serialNumber': terminal.serialNumber,
      'tid': terminal.tid,
      if (refresh) 'refresh': '1',
    };
    final query = Uri(queryParameters: params).query;
    final payload = await _request(
      'GET',
      '/api/clients/$encoded/transactions?$query',
    );
    return TransactionsPayload.fromJson(payload);
  }

  Future<TransactionsPayload> clientTransactions({
    required String clientId,
    required DateTime from,
    required DateTime to,
    bool refresh = true,
  }) async {
    final encoded = Uri.encodeComponent(clientId);
    final params = <String, String>{
      'from': _dateOnly(from),
      'to': _dateOnly(to),
      if (refresh) 'refresh': '1',
    };
    final query = Uri(queryParameters: params).query;
    final payload = await _request(
      'GET',
      '/api/clients/$encoded/transactions?$query',
    );
    return TransactionsPayload.fromJson(payload);
  }

  Future<ClientReportPayload> clientReportRange({
    required String clientId,
    required DateTime from,
    required DateTime to,
    bool refresh = true,
  }) async {
    final encoded = Uri.encodeComponent(clientId);
    final params = <String, String>{
      'from': _dateOnly(from),
      'to': _dateOnly(to),
      if (refresh) 'refresh': '1',
      if (refresh) 'full': '1',
    };
    final query = Uri(queryParameters: params).query;
    final payload = await _request(
      'GET',
      '/api/clients/$encoded/report?$query',
    );
    return ClientReportPayload.fromJson(payload, month: from);
  }

  Future<ClientReportPayload> clientReport({
    required String clientId,
    required DateTime month,
    bool refresh = true,
  }) async {
    final from = DateTime(month.year, month.month);
    final to = DateTime(month.year, month.month + 1, 0);
    return clientReportRange(
      clientId: clientId,
      from: from,
      to: to,
      refresh: refresh,
    );
  }

  Future<void> acceptClientPayment(String clientId, int amount) async {
    await _request(
      'POST',
      '/api/payments',
      body: {'clientId': clientId, 'amount': amount},
    );
  }

  Future<QrPayment> createQrPayment(String clientId) async {
    final encoded = Uri.encodeComponent(clientId);
    final payload = await _request('POST', '/api/clients/$encoded/qr-payment');
    if (payload['error'] == true) {
      throw CrmApiException('${payload['message'] ?? 'QR не создан'}');
    }
    return QrPayment.fromJson(
      payload['qrPayment'] as Map<String, dynamic>? ?? {},
    );
  }

  Future<QrPayment> qrPaymentStatus(String paymentId) async {
    final encoded = Uri.encodeComponent(paymentId);
    final payload = await _request('GET', '/api/qr-payments/$encoded/status');
    return QrPayment.fromJson(
      payload['qrPayment'] as Map<String, dynamic>? ?? {},
    );
  }

  Future<void> setClientServiceStopped(String clientId, bool stopped) async {
    final encoded = Uri.encodeComponent(clientId);
    await _request(
      'PATCH',
      '/api/clients/$encoded/service-status',
      body: {'stopped': stopped},
    );
  }

  Future<void> deleteClient(String clientId) async {
    final encoded = Uri.encodeComponent(clientId);
    await _request('DELETE', '/api/clients/$encoded');
  }

  Future<void> updateTerminalBilling({
    required String clientId,
    required String terminalId,
    required String mode,
    int? customRate,
  }) async {
    final encodedClient = Uri.encodeComponent(clientId);
    final encodedTerminal = Uri.encodeComponent(terminalId);
    await _request(
      'PATCH',
      '/api/clients/$encodedClient/terminals/$encodedTerminal/billing-mode',
      body: {
        'mode': mode,
        ...?(customRate == null ? null : {'customRate': customRate}),
      },
    );
  }

  Future<void> disableTerminalPayments({
    required String clientId,
    required String terminalId,
  }) async {
    final encodedClient = Uri.encodeComponent(clientId);
    final encodedTerminal = Uri.encodeComponent(terminalId);
    await _request(
      'POST',
      '/api/clients/$encodedClient/terminals/$encodedTerminal/disable-payments',
    );
  }

  Future<TasksPayload> tasks() async {
    final payload = await _request('GET', '/api/tasks');
    return TasksPayload.fromJson(payload);
  }

  Future<TaskCommentsPayload> taskComments(String taskId) async {
    final encoded = Uri.encodeComponent(taskId);
    final payload = await _request('GET', '/api/tasks/$encoded/comments');
    return TaskCommentsPayload.fromJson(payload);
  }

  Future<TasksPayload> createTask({
    required String title,
    required String description,
    String clientId = '',
    String terminalRef = '',
    String comment = '',
    String issueType = '',
    String equipmentRef = '',
  }) async {
    final payload = await _request(
      'POST',
      '/api/tasks',
      body: {
        'title': title,
        'description': description,
        'clientId': clientId,
        'terminalRef': terminalRef,
        'comment': comment,
        'issueType': issueType,
        'equipmentRef': equipmentRef,
      },
    );
    return TasksPayload.fromJson(payload);
  }

  Future<TaskCommentsPayload> addTaskComment(
    String taskId,
    String content,
  ) async {
    final encoded = Uri.encodeComponent(taskId);
    final payload = await _request(
      'POST',
      '/api/tasks/$encoded/comments',
      body: {'content': content},
    );
    return TaskCommentsPayload.fromJson(payload);
  }

  Future<KnowledgeBase> knowledgeBase() async {
    final payload = await _request('GET', '/api/knowledge');
    return KnowledgeBase.fromJson(
      payload['knowledgeBase'] as Map<String, dynamic>? ?? {},
    );
  }

  Future<List<VendotekOrg>> vendotekOrganizations({
    bool refresh = false,
  }) async {
    final payload = await _request(
      'GET',
      '/api/vendotek/clients${refresh ? '?refresh=1' : ''}',
    );
    return ((payload['clients'] as List?) ?? [])
        .whereType<Map>()
        .map((item) => VendotekOrg.fromJson(Map<String, dynamic>.from(item)))
        .toList();
  }

  Future<void> createClient(ClientFormData data) async {
    await _request('POST', '/api/clients', body: data.toJson());
  }

  Future<void> updateClient(String clientId, ClientFormData data) async {
    final encoded = Uri.encodeComponent(clientId);
    await _request('PATCH', '/api/clients/$encoded', body: data.toJson());
  }

  Future<Map<String, dynamic>> _request(
    String method,
    String path, {
    Map<String, dynamic>? body,
  }) async {
    final uri = _baseUri.resolve(path);
    final headers = <String, String>{
      'Accept': 'application/json',
      if (_sessionId?.isNotEmpty == true) 'X-Session-Id': _sessionId!,
      if (body != null) 'Content-Type': 'application/json',
    };
    final response = switch (method) {
      'POST' => await _client.post(
        uri,
        headers: headers,
        body: jsonEncode(body ?? {}),
      ),
      'PATCH' => await _client.patch(
        uri,
        headers: headers,
        body: jsonEncode(body ?? {}),
      ),
      'DELETE' => await _client.delete(uri, headers: headers),
      _ => await _client.get(uri, headers: headers),
    };
    final contentType = response.headers['content-type'] ?? '';
    final responseText = utf8.decode(response.bodyBytes);
    if (!contentType.contains('application/json')) {
      throw CrmApiException('API вернул не JSON: ${response.statusCode}');
    }
    final payload = jsonDecode(responseText);
    if (payload is! Map<String, dynamic>) {
      throw CrmApiException('Сервис вернул некорректный ответ API');
    }
    if (response.statusCode >= 400) {
      final message = '${payload['message'] ?? payload['error'] ?? ''}'.trim();
      throw CrmApiException(
        message.isNotEmpty ? message : 'Ошибка API: ${response.statusCode}',
      );
    }
    return payload;
  }
}

class CrmApiException implements Exception {
  CrmApiException(this.message);

  final String message;

  @override
  String toString() => message;
}

class UserProfile {
  UserProfile({required this.email, required this.role, required this.name});

  final String email;
  final String role;
  final String name;

  factory UserProfile.fromJson(Map<String, dynamic> json) {
    return UserProfile(
      email: '${json['email'] ?? ''}',
      role: '${json['role'] ?? ''}',
      name: '${json['name'] ?? json['email'] ?? ''}',
    );
  }
}

class DashboardData {
  DashboardData({
    required this.user,
    required this.stats,
    required this.terminalStats,
    required this.clients,
    required this.period,
  });

  final UserProfile user;
  final DashboardStats stats;
  final TerminalStats terminalStats;
  final List<ClientSummary> clients;
  final String period;

  DashboardData copyWith({
    UserProfile? user,
    DashboardStats? stats,
    TerminalStats? terminalStats,
    List<ClientSummary>? clients,
    String? period,
  }) {
    return DashboardData(
      user: user ?? this.user,
      stats: stats ?? this.stats,
      terminalStats: terminalStats ?? this.terminalStats,
      clients: clients ?? this.clients,
      period: period ?? this.period,
    );
  }

  factory DashboardData.fromJson(Map<String, dynamic> json) {
    return DashboardData(
      user: UserProfile.fromJson(json['user'] as Map<String, dynamic>),
      stats: DashboardStats.fromJson(
        json['stats'] as Map<String, dynamic>? ?? {},
      ),
      terminalStats: TerminalStats.fromJson(
        json['terminalStats'] as Map<String, dynamic>? ?? {},
      ),
      clients: _parseClientSummaries(json['clients']),
      period: '${json['period'] ?? ''}',
    );
  }
}

class DashboardStats {
  DashboardStats({
    required this.clientCount,
    required this.terminalCount,
    required this.requiredAmount,
    required this.paidAmount,
    required this.unpaidAmount,
  });

  final int clientCount;
  final int terminalCount;
  final int requiredAmount;
  final int paidAmount;
  final int unpaidAmount;

  factory DashboardStats.fromJson(Map<String, dynamic> json) {
    return DashboardStats(
      clientCount: _asInt(json['clientCount']),
      terminalCount: _asInt(json['terminalCount']),
      requiredAmount: _asInt(json['requiredAmount']),
      paidAmount: _asInt(json['paidAmount']),
      unpaidAmount: _asInt(json['unpaidAmount']),
    );
  }
}

class TerminalStats {
  TerminalStats({
    required this.total,
    required this.online,
    required this.error,
    required this.offlineRecent,
    required this.offlineLong,
    required this.offlineStale,
  });

  final int total;
  final int online;
  final int error;
  final int offlineRecent;
  final int offlineLong;
  final int offlineStale;

  int get available => online + error;
  int get availabilityPercent =>
      total == 0 ? 0 : ((available / total) * 100).round();
  int get onlinePercent => total == 0 ? 0 : ((online / total) * 100).round();

  factory TerminalStats.fromJson(Map<String, dynamic> json) {
    return TerminalStats(
      total: _asInt(json['total']),
      online: _asInt(json['online']),
      error: _asInt(json['error']),
      offlineRecent: _asInt(json['offlineRecent']),
      offlineLong: _asInt(json['offlineLong']),
      offlineStale: _asInt(json['offlineStale']),
    );
  }
}

class ClientSummary {
  ClientSummary({
    required this.id,
    required this.name,
    required this.tms,
    required this.clientEmail,
    required this.city,
    required this.terminalCount,
    required this.requiredAmount,
    required this.paidAmount,
    required this.balance,
    required this.isPaid,
    required this.serviceStopped,
    required this.terminals,
  });

  final String id;
  final String name;
  final String tms;
  final String clientEmail;
  final String city;
  final int terminalCount;
  final int requiredAmount;
  final int paidAmount;
  final int balance;
  final bool isPaid;
  final bool serviceStopped;
  final List<TerminalSummary> terminals;

  factory ClientSummary.fromJson(Map<String, dynamic> json) {
    return ClientSummary(
      id: '${json['id'] ?? ''}',
      name: '${json['name'] ?? ''}',
      tms: '${json['tms'] ?? ''}',
      clientEmail: '${json['clientEmail'] ?? ''}',
      city: '${json['city'] ?? ''}'.trim(),
      terminalCount: _asInt(json['terminalCount']),
      requiredAmount: _asInt(json['requiredAmount']),
      paidAmount: _asInt(json['paidAmount']),
      balance: _asInt(json['balance']),
      isPaid: json['isPaid'] == true,
      serviceStopped: json['serviceStopped'] == true,
      terminals: ((json['terminals'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(TerminalSummary.fromJson)
          .toList(),
    );
  }
}

class QrProviderLink {
  const QrProviderLink({required this.name, required this.url});

  final String name;
  final String url;

  factory QrProviderLink.fromJson(Map<String, dynamic> json) {
    return QrProviderLink(
      name: '${json['name'] ?? ''}',
      url: '${json['url'] ?? ''}',
    );
  }
}

class QrPayment {
  const QrPayment({
    required this.id,
    required this.amount,
    required this.status,
    required this.statusName,
    required this.transactionId,
    required this.qrCode,
    required this.uri,
    required this.providers,
    required this.statusError,
  });

  final String id;
  final int amount;
  final int status;
  final String statusName;
  final String transactionId;
  final String qrCode;
  final String uri;
  final List<QrProviderLink> providers;
  final String statusError;

  bool get isSuccess => status == 50 || statusName.toLowerCase() == 'success';
  bool get isFailure {
    final normalized = statusName.trim().toLowerCase();
    return status == 30 ||
        status == 40 ||
        normalized == 'error' ||
        normalized == 'failed' ||
        normalized == 'canceled' ||
        normalized == 'cancelled';
  }

  factory QrPayment.fromJson(Map<String, dynamic> json) {
    return QrPayment(
      id: '${json['id'] ?? ''}',
      amount: _asInt(json['amount']),
      status: _asInt(json['status']),
      statusName: '${json['statusName'] ?? ''}',
      transactionId: '${json['transactionId'] ?? ''}',
      qrCode: '${json['qrCode'] ?? ''}',
      uri: '${json['uri'] ?? ''}',
      providers: ((json['providers'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(QrProviderLink.fromJson)
          .where((provider) => provider.url.isNotEmpty)
          .toList(),
      statusError: '${json['statusError'] ?? json['reason'] ?? ''}',
    );
  }
}

class ClientDetail {
  ClientDetail({required this.client, required this.terminals});

  final ClientProfile client;
  final List<TerminalSummary> terminals;

  factory ClientDetail.fromJson(Map<String, dynamic> json) {
    return ClientDetail(
      client: ClientProfile.fromJson(
        json['client'] as Map<String, dynamic>? ?? {},
      ),
      terminals: ((json['terminals'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(TerminalSummary.fromJson)
          .toList(),
    );
  }
}

class VendotekOrg {
  const VendotekOrg({
    required this.id,
    required this.name,
    required this.legalName,
  });

  final String id;
  final String name;
  final String legalName;

  String get label => legalName.isEmpty ? name : '$name - $legalName';

  factory VendotekOrg.fromJson(Map<String, dynamic> json) {
    return VendotekOrg(
      id: '${json['id'] ?? json['orgCode'] ?? ''}',
      name: '${json['name'] ?? ''}',
      legalName: '${json['legalName'] ?? ''}',
    );
  }
}

class ClientFormData {
  const ClientFormData({
    required this.inn,
    required this.name,
    required this.tms,
    this.clientEmail = '',
    this.contractNumber = '',
    this.ownerPhone = '',
    this.extraPhone = '',
  });

  final String inn;
  final String name;
  final String tms;
  final String clientEmail;
  final String contractNumber;
  final String ownerPhone;
  final String extraPhone;

  Map<String, dynamic> toJson() => {
    'inn': inn,
    'name': name,
    'tms': tms,
    'clientEmail': clientEmail,
    'contractNumber': contractNumber,
    'ownerPhone': ownerPhone,
    'extraPhone': extraPhone,
  };

  factory ClientFormData.fromProfile(ClientProfile client) {
    return ClientFormData(
      inn: client.inn,
      name: client.name,
      tms: client.tms,
      clientEmail: client.clientEmail,
      contractNumber: client.contractNumber,
      ownerPhone: client.phone,
      extraPhone: client.extraPhone,
    );
  }

  factory ClientFormData.fromSummary(ClientSummary client) {
    return ClientFormData(
      inn: '',
      name: client.name,
      tms: client.tms.isEmpty ? client.id : client.tms,
      clientEmail: client.clientEmail,
    );
  }
}

class ClientProfile {
  ClientProfile({
    required this.id,
    required this.name,
    required this.tms,
    required this.clientEmail,
    required this.loginName,
    required this.inn,
    required this.phone,
    required this.extraPhone,
    required this.contractNumber,
    required this.terminalCount,
    required this.requiredAmount,
    required this.paidAmount,
  });

  final String id;
  final String name;
  final String tms;
  final String clientEmail;
  final String loginName;
  final String inn;
  final String phone;
  final String extraPhone;
  final String contractNumber;
  final int terminalCount;
  final int requiredAmount;
  final int paidAmount;

  int get balance => requiredAmount - paidAmount;
  bool get isPaid => balance <= 0;

  factory ClientProfile.fromJson(Map<String, dynamic> json) {
    return ClientProfile(
      id: '${json['id'] ?? ''}',
      name: '${json['name'] ?? ''}',
      tms: '${json['tms'] ?? ''}',
      clientEmail: '${json['clientEmail'] ?? ''}',
      loginName: '${json['loginName'] ?? json['login'] ?? ''}',
      inn: '${json['inn'] ?? ''}',
      phone: '${json['phone'] ?? json['ownerPhone'] ?? ''}',
      extraPhone: '${json['extraPhone'] ?? ''}',
      contractNumber: '${json['contractNumber'] ?? json['contract'] ?? ''}',
      terminalCount: _asInt(json['terminalCount']),
      requiredAmount: _asInt(json['requiredAmount']),
      paidAmount: _asInt(json['paidAmount']),
    );
  }
}

class TerminalSummary {
  TerminalSummary({
    required this.id,
    required this.unitId,
    required this.serialNumber,
    required this.tid,
    required this.address,
    required this.city,
    required this.status,
    required this.errorTags,
    required this.lastSeen,
    required this.clientDisplayName,
    required this.billingMode,
    required this.billingLabel,
    required this.rate,
    required this.documents,
  });

  final String id;
  final String unitId;
  final String serialNumber;
  final String tid;
  final String address;
  final String city;
  final String status;
  final List<String> errorTags;
  final DateTime? lastSeen;
  final String clientDisplayName;
  final String billingMode;
  final String billingLabel;
  final int rate;
  final List<TerminalDocument> documents;

  int get documentCount => documents.length;

  String get displayTitle => id.isEmpty ? unitId : id;
  String get statusLabel {
    if (status == 'online' && errorTags.isEmpty) {
      return '\u0412 \u0441\u0435\u0442\u0438';
    }
    if (status == 'online' && errorTags.isNotEmpty) {
      return '\u0421 \u043e\u0448\u0438\u0431\u043a\u043e\u0439';
    }
    if (status == 'offlineRecent') {
      return '\u0414\u043e 24 \u0447\u0430\u0441\u043e\u0432';
    }
    if (status == 'offlineStale') return '> 1 \u043c\u0435\u0441.';
    return '\u041d\u0435 \u0432 \u0441\u0435\u0442\u0438';
  }

  Color get statusColor {
    if (status == 'online' && errorTags.isEmpty) return const Color(0xFF19A856);
    if (status == 'online' && errorTags.isNotEmpty) {
      return const Color(0xFFFF7A1A);
    }
    if (status == 'offlineRecent') return const Color(0xFFF3C300);
    if (status == 'offlineStale') return const Color(0xFF8B1E1E);
    return const Color(0xFFEF4444);
  }

  factory TerminalSummary.fromJson(Map<String, dynamic> json) {
    final documents = ((json['documents'] as List?) ?? [])
        .whereType<Map<String, dynamic>>()
        .map(TerminalDocument.fromJson)
        .toList();
    return TerminalSummary(
      id: '${json['id'] ?? ''}',
      unitId: '${json['unitId'] ?? ''}',
      serialNumber: '${json['serialNumber'] ?? ''}',
      tid: '${json['tid'] ?? ''}',
      address: '${json['address'] ?? ''}',
      city: '${json['city'] ?? ''}',
      status: '${json['status'] ?? json['rawStatus'] ?? ''}',
      errorTags: ((json['errorTags'] as List?) ?? [])
          .map((value) => '$value')
          .where((value) => value.trim().isNotEmpty)
          .toList(),
      lastSeen: DateTime.tryParse('${json['lastSeen'] ?? ''}'),
      clientDisplayName: '${json['clientDisplayName'] ?? ''}',
      billingMode: '${json['billingMode'] ?? 'service'}',
      billingLabel: '${json['billingLabel'] ?? ''}',
      rate: _asInt(json['rate']),
      documents: documents,
    );
  }
}

class ClientReportPayload {
  const ClientReportPayload({
    required this.month,
    required this.totals,
    required this.rows,
    required this.lastSyncAt,
    required this.warning,
  });

  final DateTime month;
  final ClientReportTotals totals;
  final List<ClientReportRow> rows;
  final DateTime? lastSyncAt;
  final String warning;

  factory ClientReportPayload.fromJson(
    Map<String, dynamic> json, {
    required DateTime month,
  }) {
    final report = json['report'] as Map<String, dynamic>? ?? {};
    final sync = json['sync'] as Map<String, dynamic>? ?? {};
    final maxPagesReached = sync['maxPagesReached'] == true;
    return ClientReportPayload(
      month: month,
      totals: ClientReportTotals.fromJson(
        report['totals'] as Map<String, dynamic>? ?? {},
      ),
      rows: ((report['byTerminal'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(ClientReportRow.fromJson)
          .toList(),
      lastSyncAt: DateTime.tryParse('${sync['lastSyncAt'] ?? ''}'),
      warning: maxPagesReached
          ? 'Vendotek еще догружает данные за выбранный период. Попробуйте обновить позже.'
          : '',
    );
  }
}

class ClientReportTotals {
  const ClientReportTotals({
    required this.count,
    required this.amount,
    required this.cash,
    required this.cashless,
    required this.approved,
    required this.cancelled,
    required this.declined,
  });

  final int count;
  final int amount;
  final int cash;
  final int cashless;
  final int approved;
  final int cancelled;
  final int declined;

  factory ClientReportTotals.fromJson(Map<String, dynamic> json) {
    return ClientReportTotals(
      count: _asInt(json['count']),
      amount: _asInt(json['amount']),
      cash: _asInt(json['cash']),
      cashless: _asInt(json['cashless']),
      approved: _asInt(json['approved']),
      cancelled: _asInt(json['cancelled']),
      declined: _asInt(json['declined']),
    );
  }
}

class ClientReportRow {
  const ClientReportRow({
    required this.unitId,
    required this.terminalName,
    required this.serialNumber,
    required this.count,
    required this.amount,
  });

  final String unitId;
  final String terminalName;
  final String serialNumber;
  final int count;
  final int amount;

  factory ClientReportRow.fromJson(Map<String, dynamic> json) {
    return ClientReportRow(
      unitId: '${json['unitId'] ?? ''}',
      terminalName: '${json['terminalName'] ?? ''}',
      serialNumber: '${json['serialNumber'] ?? ''}',
      count: _asInt(json['count']),
      amount: _asInt(json['amount']),
    );
  }
}

class TerminalDocument {
  const TerminalDocument({
    required this.id,
    required this.title,
    required this.type,
    required this.note,
    required this.fileName,
    required this.fileType,
    required this.createdAt,
  });

  final String id;
  final String title;
  final String type;
  final String note;
  final String fileName;
  final String fileType;
  final DateTime? createdAt;

  String get displayTitle =>
      title.isEmpty ? (fileName.isEmpty ? 'Документ' : fileName) : title;

  factory TerminalDocument.fromJson(Map<String, dynamic> json) {
    return TerminalDocument(
      id: '${json['id'] ?? ''}',
      title: '${json['title'] ?? ''}',
      type: '${json['type'] ?? ''}',
      note: '${json['note'] ?? ''}',
      fileName: '${json['fileName'] ?? ''}',
      fileType: '${json['fileType'] ?? ''}',
      createdAt: DateTime.tryParse('${json['createdAt'] ?? ''}'),
    );
  }
}

class TerminalDocumentPreview {
  const TerminalDocumentPreview({
    required this.mode,
    required this.source,
    required this.html,
  });

  final String mode;
  final String source;
  final String html;

  factory TerminalDocumentPreview.fromJson(Map<String, dynamic> json) {
    return TerminalDocumentPreview(
      mode: '${json['mode'] ?? 'html'}',
      source: '${json['source'] ?? ''}',
      html: '${json['html'] ?? ''}',
    );
  }
}

class TerminalDocumentDraft {
  const TerminalDocumentDraft({
    required this.clientId,
    required this.terminalId,
    required this.title,
    required this.type,
    required this.note,
    this.fileName = '',
    this.fileType = '',
    this.fileData = '',
  });

  final String clientId;
  final String terminalId;
  final String title;
  final String type;
  final String note;
  final String fileName;
  final String fileType;
  final String fileData;

  Map<String, dynamic> toJson() => {
    'clientId': clientId,
    'terminalId': terminalId,
    'title': title,
    'type': type,
    'note': note,
    'fileName': fileName,
    'fileType': fileType,
    'fileData': fileData,
  };
}

class TransactionTotals {
  const TransactionTotals({
    required this.count,
    required this.amount,
    required this.cash,
    required this.cashless,
  });

  final int count;
  final int amount;
  final int cash;
  final int cashless;

  factory TransactionTotals.fromJson(Map<String, dynamic> json) {
    return TransactionTotals(
      count: _asInt(json['count']),
      amount: _asInt(json['amount']),
      cash: _asInt(json['cash']),
      cashless: _asInt(json['cashless']),
    );
  }
}

class TransactionsPayload {
  const TransactionsPayload({
    required this.transactions,
    required this.totals,
    required this.lastSyncAt,
    required this.warning,
  });

  final List<TransactionRecord> transactions;
  final TransactionTotals totals;
  final DateTime? lastSyncAt;
  final String warning;

  factory TransactionsPayload.fromJson(Map<String, dynamic> json) {
    final report = json['report'] as Map<String, dynamic>? ?? {};
    final sync = json['sync'] as Map<String, dynamic>? ?? {};
    final maxPagesReached = sync['maxPagesReached'] == true;
    return TransactionsPayload(
      transactions: ((json['transactions'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(TransactionRecord.fromJson)
          .toList(),
      totals: TransactionTotals.fromJson(
        report['totals'] as Map<String, dynamic>? ?? {},
      ),
      lastSyncAt: DateTime.tryParse('${sync['lastSyncAt'] ?? ''}'),
      warning: maxPagesReached
          ? 'Vendotek еще догружает данные за выбранный период. Попробуйте обновить позже.'
          : '',
    );
  }
}

class TransactionRecord {
  const TransactionRecord({
    required this.id,
    required this.occurredAt,
    required this.terminalName,
    required this.serialNumber,
    required this.terminalId,
    required this.type,
    required this.method,
    required this.amount,
    required this.status,
    required this.rrn,
    required this.invoice,
    required this.authId,
  });

  final String id;
  final DateTime? occurredAt;
  final String terminalName;
  final String serialNumber;
  final String terminalId;
  final String type;
  final String method;
  final int amount;
  final String status;
  final String rrn;
  final String invoice;
  final String authId;

  String get receipt => [
    rrn,
    invoice,
    authId,
  ].where((value) => value.trim().isNotEmpty).join(' / ');

  String get methodLabel => method == 'cashless'
      ? '\u0411\u0435\u0437\u043d\u0430\u043b\u0438\u0447\u043d\u043e'
      : '\u041d\u0430\u043b\u0438\u0447\u043d\u044b\u0435';

  String get statusLabel {
    if (status == 'sent') return '\u0423\u0441\u043f\u0435\u0448\u043d\u043e';
    if (status == 'failed') return '\u041e\u0448\u0438\u0431\u043a\u0430';
    return '\u0412 \u043e\u0431\u0440\u0430\u0431\u043e\u0442\u043a\u0435';
  }

  Color get statusColor {
    if (status == 'sent') return const Color(0xFF19A856);
    if (status == 'failed') return const Color(0xFFEF4444);
    return const Color(0xFFF59E0B);
  }

  factory TransactionRecord.fromJson(Map<String, dynamic> json) {
    return TransactionRecord(
      id: '${json['id'] ?? ''}',
      occurredAt: DateTime.tryParse(
        '${json['occurredAt'] ?? json['date'] ?? ''}',
      ),
      terminalName: '${json['terminalName'] ?? json['terminal'] ?? ''}',
      serialNumber: '${json['serialNumber'] ?? ''}',
      terminalId: '${json['terminalId'] ?? json['unitId'] ?? ''}',
      type: '${json['type'] ?? ''}',
      method: '${json['method'] ?? ''}',
      amount: _asInt(json['amount']),
      status: '${json['status'] ?? ''}',
      rrn: '${json['rrn'] ?? ''}',
      invoice: '${json['invoice'] ?? json['receipt'] ?? ''}',
      authId: '${json['authId'] ?? ''}',
    );
  }
}

class TasksPayload {
  const TasksPayload({
    required this.tasks,
    required this.integrationConfigured,
    required this.lastSyncAt,
  });

  final List<SupportTask> tasks;
  final bool integrationConfigured;
  final DateTime? lastSyncAt;

  factory TasksPayload.fromJson(Map<String, dynamic> json) {
    return TasksPayload(
      tasks: ((json['tasks'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(SupportTask.fromJson)
          .toList(),
      integrationConfigured: json['integrationConfigured'] == true,
      lastSyncAt: DateTime.tryParse('${json['lastSyncAt'] ?? ''}'),
    );
  }
}

class SupportTask {
  const SupportTask({
    required this.id,
    required this.title,
    required this.description,
    required this.clientName,
    required this.terminalRef,
    required this.status,
    required this.externalId,
    required this.lastError,
    required this.createdAt,
    required this.createdBy,
  });

  final String id;
  final String title;
  final String description;
  final String clientName;
  final String terminalRef;
  final String status;
  final String externalId;
  final String lastError;
  final DateTime? createdAt;
  final String createdBy;

  String get statusLabel {
    if (status == 'sent') {
      return '\u041e\u0442\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u0430';
    }
    if (status == 'failed') return '\u041e\u0448\u0438\u0431\u043a\u0430';
    return '\u041e\u0436\u0438\u0434\u0430\u0435\u0442 \u043e\u0442\u043f\u0440\u0430\u0432\u043a\u0438';
  }

  Color get statusColor {
    if (status == 'sent') return const Color(0xFF19A856);
    if (status == 'failed') return const Color(0xFFEF4444);
    return const Color(0xFFF59E0B);
  }

  factory SupportTask.fromJson(Map<String, dynamic> json) {
    return SupportTask(
      id: '${json['id'] ?? ''}',
      title: '${json['title'] ?? ''}',
      description: '${json['description'] ?? ''}',
      clientName: '${json['clientName'] ?? ''}',
      terminalRef: '${json['terminalRef'] ?? ''}',
      status: '${json['status'] ?? ''}',
      externalId: '${json['externalId'] ?? ''}',
      lastError: '${json['lastError'] ?? ''}',
      createdAt: DateTime.tryParse('${json['createdAt'] ?? ''}'),
      createdBy: '${json['createdBy'] ?? ''}',
    );
  }
}

class TaskDraft {
  const TaskDraft({
    required this.title,
    required this.description,
    required this.clientId,
    required this.terminalRef,
    required this.equipmentRef,
    required this.issueType,
    required this.comment,
  });

  final String title;
  final String description;
  final String clientId;
  final String terminalRef;
  final String equipmentRef;
  final String issueType;
  final String comment;
}

class TaskCommentsPayload {
  TaskCommentsPayload({required this.task, required this.comments});

  final SupportTask task;
  final List<TaskComment> comments;

  factory TaskCommentsPayload.fromJson(Map<String, dynamic> json) {
    return TaskCommentsPayload(
      task: SupportTask.fromJson(json['task'] as Map<String, dynamic>? ?? {}),
      comments: ((json['comments'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(TaskComment.fromJson)
          .toList(),
    );
  }
}

class TaskComment {
  TaskComment({
    required this.id,
    required this.authorName,
    required this.authorType,
    required this.contentText,
    required this.publishedAt,
  });

  final String id;
  final String authorName;
  final String authorType;
  final String contentText;
  final DateTime? publishedAt;

  factory TaskComment.fromJson(Map<String, dynamic> json) {
    return TaskComment(
      id: '${json['id'] ?? ''}',
      authorName: '${json['authorName'] ?? 'Okdesk'}',
      authorType: '${json['authorType'] ?? ''}',
      contentText: '${json['contentText'] ?? json['contentHtml'] ?? ''}',
      publishedAt: DateTime.tryParse('${json['publishedAt'] ?? ''}'),
    );
  }
}

class KnowledgeBase {
  KnowledgeBase({required this.folders});

  final List<KnowledgeFolder> folders;

  factory KnowledgeBase.fromJson(Map<String, dynamic> json) {
    return KnowledgeBase(
      folders: ((json['folders'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(KnowledgeFolder.fromJson)
          .toList(),
    );
  }
}

class KnowledgeFolder {
  KnowledgeFolder({
    required this.id,
    required this.title,
    required this.description,
    required this.color,
    required this.lessons,
  });

  final String id;
  final String title;
  final String description;
  final Color color;
  final List<KnowledgeLesson> lessons;

  factory KnowledgeFolder.fromJson(Map<String, dynamic> json) {
    return KnowledgeFolder(
      id: '${json['id'] ?? ''}',
      title: '${json['title'] ?? ''}',
      description: '${json['description'] ?? ''}',
      color: _colorFromHex('${json['color'] ?? '#1b8377'}'),
      lessons: ((json['lessons'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(KnowledgeLesson.fromJson)
          .toList(),
    );
  }
}

class KnowledgeLesson {
  KnowledgeLesson({
    required this.id,
    required this.title,
    required this.description,
    required this.sourceUrl,
    required this.embedUrl,
    required this.videoUrl,
    required this.duration,
    required this.images,
  });

  final String id;
  final String title;
  final String description;
  final String sourceUrl;
  final String embedUrl;
  final String videoUrl;
  final String duration;
  final List<KnowledgeImage> images;

  bool get hasMedia =>
      sourceUrl.isNotEmpty ||
      embedUrl.isNotEmpty ||
      videoUrl.isNotEmpty ||
      images.isNotEmpty;

  factory KnowledgeLesson.fromJson(Map<String, dynamic> json) {
    return KnowledgeLesson(
      id: '${json['id'] ?? ''}',
      title: '${json['title'] ?? ''}',
      description: '${json['description'] ?? ''}',
      sourceUrl: '${json['sourceUrl'] ?? ''}',
      embedUrl: '${json['embedUrl'] ?? ''}',
      videoUrl: '${json['videoUrl'] ?? ''}',
      duration: '${json['duration'] ?? ''}',
      images: ((json['images'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(KnowledgeImage.fromJson)
          .toList(),
    );
  }
}

class KnowledgeImage {
  KnowledgeImage({required this.id, required this.fileName, required this.url});

  final String id;
  final String fileName;
  final String url;

  factory KnowledgeImage.fromJson(Map<String, dynamic> json) {
    return KnowledgeImage(
      id: '${json['id'] ?? ''}',
      fileName: '${json['fileName'] ?? ''}',
      url: '${json['url'] ?? ''}',
    );
  }
}

List<ClientSummary> _parseClientSummaries(Object? value) {
  final items = value is List ? value : const [];
  return items
      .whereType<Map>()
      .map((item) => ClientSummary.fromJson(Map<String, dynamic>.from(item)))
      .toList();
}

int _asInt(Object? value) {
  if (value is int) return value;
  if (value is num) return value.round();
  return int.tryParse('$value') ?? 0;
}

Color _colorFromHex(String value) {
  final cleaned = value.replaceAll('#', '').trim();
  final normalized = cleaned.length == 6 ? 'FF$cleaned' : cleaned;
  return Color(int.tryParse(normalized, radix: 16) ?? 0xFF1B8377);
}

String _formatDateTime(DateTime? value) {
  if (value == null) return '-';
  final local = value.toLocal();
  return '${local.day.toString().padLeft(2, '0')}.'
      '${local.month.toString().padLeft(2, '0')}.'
      '${local.year}, '
      '${local.hour.toString().padLeft(2, '0')}:'
      '${local.minute.toString().padLeft(2, '0')}';
}

String _dateOnly(DateTime value) {
  final local = value.toLocal();
  return '${local.year.toString().padLeft(4, '0')}-'
      '${local.month.toString().padLeft(2, '0')}-'
      '${local.day.toString().padLeft(2, '0')}';
}

class LoginPage extends StatefulWidget {
  const LoginPage({
    super.key,
    required this.error,
    required this.loading,
    required this.onLogin,
  });

  final String? error;
  final bool loading;
  final Future<void> Function(String email, String password, bool rememberMe)
  onLogin;

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _rememberMe = false;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      backgroundColor: const Color(0xFFF7FAFE),
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) {
            final isWide = constraints.maxWidth >= 940;

            return Center(
              child: SingleChildScrollView(
                padding: EdgeInsets.symmetric(
                  horizontal: isWide ? 44 : 16,
                  vertical: isWide ? 34 : 18,
                ),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 900),
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFF7EA),
                      borderRadius: BorderRadius.circular(22),
                      boxShadow: const [
                        BoxShadow(
                          color: Color(0x1A617184),
                          blurRadius: 40,
                          offset: Offset(0, 22),
                        ),
                      ],
                    ),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(22),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Padding(
                            padding: EdgeInsets.fromLTRB(
                              isWide ? 42 : 24,
                              isWide ? 34 : 28,
                              isWide ? 48 : 24,
                              isWide ? 34 : 28,
                            ),
                            child: isWide
                                ? Row(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.center,
                                    children: [
                                      const Expanded(
                                        flex: 9,
                                        child: _LoginIllustration(),
                                      ),
                                      const SizedBox(width: 40),
                                      Expanded(
                                        flex: 8,
                                        child: _LoginFormPanel(
                                          email: _email,
                                          password: _password,
                                          rememberMe: _rememberMe,
                                          loading: widget.loading,
                                          error: widget.error,
                                          textTheme: textTheme,
                                          onRememberChanged: (value) {
                                            setState(() {
                                              _rememberMe = value ?? false;
                                            });
                                          },
                                          onSubmit: _submit,
                                        ),
                                      ),
                                    ],
                                  )
                                : Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.stretch,
                                    children: [
                                      const _LoginBrandLockup(),
                                      const SizedBox(height: 28),
                                      _LoginFormPanel(
                                        email: _email,
                                        password: _password,
                                        rememberMe: _rememberMe,
                                        loading: widget.loading,
                                        error: widget.error,
                                        textTheme: textTheme,
                                        onRememberChanged: (value) {
                                          setState(() {
                                            _rememberMe = value ?? false;
                                          });
                                        },
                                        onSubmit: _submit,
                                      ),
                                    ],
                                  ),
                          ),
                          const _LoginFooter(),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  void _submit() {
    final email = _email.text.trim();
    final password = _password.text;
    if (email.isEmpty || password.isEmpty) return;
    widget.onLogin(email, password, _rememberMe);
  }
}

class _LoginFormPanel extends StatelessWidget {
  const _LoginFormPanel({
    required this.email,
    required this.password,
    required this.rememberMe,
    required this.loading,
    required this.error,
    required this.textTheme,
    required this.onRememberChanged,
    required this.onSubmit,
  });

  final TextEditingController email;
  final TextEditingController password;
  final bool rememberMe;
  final bool loading;
  final String? error;
  final TextTheme textTheme;
  final ValueChanged<bool?> onRememberChanged;
  final VoidCallback onSubmit;

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 345),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          RichText(
            text: TextSpan(
              style: textTheme.displaySmall?.copyWith(
                color: _payterInk,
                fontSize: 32,
                fontWeight: FontWeight.w900,
                height: 1.02,
                letterSpacing: 0,
              ),
              children: const [
                TextSpan(text: 'Terminal '),
                TextSpan(
                  text: 'Billing',
                  style: TextStyle(color: Color(0xFFFFAA00)),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Text(
            'Вход через логин и пароль',
            style: textTheme.titleLarge?.copyWith(
              color: const Color(0xFF7A7F86),
              fontWeight: FontWeight.w700,
              letterSpacing: 0,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Платежные терминалы',
            style: textTheme.titleMedium?.copyWith(
              color: const Color(0xFF7A7F86),
              fontWeight: FontWeight.w700,
              letterSpacing: 0,
            ),
          ),
          const SizedBox(height: 24),
          _LoginTextField(
            controller: email,
            label: 'Логин',
            hint: 'Введите логин',
            icon: Icons.person_outline,
            keyboardType: TextInputType.emailAddress,
            autofocus: true,
          ),
          const SizedBox(height: 16),
          _LoginTextField(
            controller: password,
            label: 'Пароль',
            hint: 'Введите пароль',
            icon: Icons.lock_outline,
            obscureText: true,
            onSubmitted: (_) => onSubmit(),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              SizedBox(
                width: 28,
                height: 28,
                child: Checkbox(
                  value: rememberMe,
                  onChanged: onRememberChanged,
                  activeColor: _payterTeal,
                  side: const BorderSide(color: Color(0xFF7F8790), width: 1.4),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              const Expanded(
                child: Text(
                  'Запомнить меня',
                  style: TextStyle(
                    color: Color(0xFF747A82),
                    fontWeight: FontWeight.w600,
                    letterSpacing: 0,
                  ),
                ),
              ),
              TextButton(
                onPressed: null,
                style: TextButton.styleFrom(
                  disabledForegroundColor: _payterTeal,
                  padding: EdgeInsets.zero,
                ),
                child: const Text(
                  'Забыли пароль?',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0,
                  ),
                ),
              ),
            ],
          ),
          if (error != null) ...[
            const SizedBox(height: 16),
            Text(
              error!,
              style: const TextStyle(
                color: Color(0xFFC23232),
                fontWeight: FontWeight.w800,
                letterSpacing: 0,
              ),
            ),
          ],
          const SizedBox(height: 22),
          SizedBox(
            height: 54,
            child: FilledButton(
              onPressed: loading ? null : onSubmit,
              style: FilledButton.styleFrom(
                backgroundColor: _payterTeal,
                foregroundColor: Colors.white,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10),
                ),
                textStyle: const TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0,
                ),
              ),
              child: loading
                  ? const SizedBox(
                      width: 24,
                      height: 24,
                      child: CircularProgressIndicator(
                        strokeWidth: 3,
                        color: Colors.white,
                      ),
                    )
                  : const Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text('Войти'),
                        Spacer(),
                        Icon(Icons.arrow_forward, size: 28),
                      ],
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

class _LoginTextField extends StatelessWidget {
  const _LoginTextField({
    required this.controller,
    required this.label,
    required this.hint,
    required this.icon,
    this.keyboardType,
    this.obscureText = false,
    this.autofocus = false,
    this.onSubmitted,
  });

  final TextEditingController controller;
  final String label;
  final String hint;
  final IconData icon;
  final TextInputType? keyboardType;
  final bool obscureText;
  final bool autofocus;
  final ValueChanged<String>? onSubmitted;

  @override
  Widget build(BuildContext context) {
    const radius = 10.0;

    return TextField(
      controller: controller,
      keyboardType: keyboardType,
      obscureText: obscureText,
      autofocus: autofocus,
      onSubmitted: onSubmitted,
      style: const TextStyle(
        fontSize: 15,
        fontWeight: FontWeight.w600,
        letterSpacing: 0,
      ),
      decoration: InputDecoration(
        labelText: label,
        hintText: hint,
        floatingLabelBehavior: FloatingLabelBehavior.always,
        suffixIcon: Icon(icon, color: _payterTeal, size: 28),
        filled: true,
        fillColor: Colors.white,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 22,
          vertical: 16,
        ),
        labelStyle: const TextStyle(
          color: Color(0xFFFFAA00),
          fontWeight: FontWeight.w800,
          fontSize: 13,
          letterSpacing: 0,
        ),
        hintStyle: const TextStyle(
          color: Color(0xFF8D939A),
          fontWeight: FontWeight.w600,
          letterSpacing: 0,
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radius),
          borderSide: const BorderSide(color: Color(0xFFD6DDE6), width: 1.2),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radius),
          borderSide: const BorderSide(color: Color(0xFFFFAA00), width: 1.4),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radius),
          borderSide: const BorderSide(color: Color(0xFFC23232), width: 1.2),
        ),
      ),
    );
  }
}

class _LoginIllustration extends StatelessWidget {
  const _LoginIllustration();

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 380,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          const Positioned(left: 8, top: 10, child: _LoginBrandLockup()),
          Positioned.fill(
            top: 82,
            child: CustomPaint(painter: _LoginOrbitPainter()),
          ),
          Positioned(
            left: 0,
            top: 142,
            child: CustomPaint(
              size: const Size(70, 118),
              painter: _DotPatternPainter(),
            ),
          ),
          Positioned(
            left: 88,
            top: 145,
            child: Container(
              width: 210,
              height: 210,
              decoration: const BoxDecoration(
                shape: BoxShape.circle,
                color: Color(0x33FFE1AF),
              ),
            ),
          ),
          const Positioned(left: 96, top: 162, child: _TerminalDevice()),
        ],
      ),
    );
  }
}

class _LoginBrandLockup extends StatelessWidget {
  const _LoginBrandLockup();

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        const Icon(
          Icons.point_of_sale_outlined,
          color: Color(0xFFFFAA00),
          size: 36,
        ),
        const SizedBox(width: 12),
        RichText(
          text: const TextSpan(
            style: TextStyle(
              color: _payterInk,
              fontSize: 17,
              fontWeight: FontWeight.w800,
              height: 1.22,
              letterSpacing: 0,
            ),
            children: [
              TextSpan(
                text: 'П',
                style: TextStyle(color: Color(0xFFFFAA00)),
              ),
              TextSpan(text: 'латежные\nтерминалы'),
            ],
          ),
        ),
      ],
    );
  }
}

class _TerminalDevice extends StatelessWidget {
  const _TerminalDevice();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 190,
      height: 220,
      decoration: BoxDecoration(
        color: const Color(0xFFFFF7EA),
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: const Color(0xFFEAD8BE), width: 1.2),
        boxShadow: const [
          BoxShadow(
            color: Color(0x26291505),
            blurRadius: 18,
            offset: Offset(0, 12),
          ),
          BoxShadow(
            color: Colors.white70,
            blurRadius: 12,
            offset: Offset(-8, -8),
          ),
        ],
      ),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Positioned(
            top: 8,
            child: Row(
              children: const [
                _StatusPill(width: 5, height: 18, color: Color(0xFFFFAA00)),
                SizedBox(width: 9),
                _StatusPill(width: 4, height: 13, color: Color(0xFFE6D6C0)),
                SizedBox(width: 7),
                _StatusPill(width: 4, height: 12, color: Color(0xFFE6D6C0)),
              ],
            ),
          ),
          Positioned(
            top: 36,
            child: Container(
              width: 150,
              height: 156,
              decoration: BoxDecoration(
                color: const Color(0xFFE8DDCC),
                borderRadius: BorderRadius.circular(9),
                border: Border.all(color: const Color(0xFFCDBDA6)),
              ),
              child: Center(
                child: Container(
                  width: 116,
                  height: 116,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(4),
                    border: Border.all(color: const Color(0xFFD7D0C4)),
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: const [
                      Icon(
                        Icons.all_inclusive,
                        size: 42,
                        color: Color(0xFFFF5F1F),
                      ),
                      SizedBox(height: 10),
                      Text(
                        'vendotek',
                        style: TextStyle(
                          color: Color(0xFFFF5F1F),
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0,
                        ),
                      ),
                      SizedBox(height: 4),
                      Text(
                        'VN',
                        style: TextStyle(
                          color: _payterInk,
                          fontSize: 17,
                          fontWeight: FontWeight.w500,
                          letterSpacing: 0,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          const Positioned(
            right: 30,
            bottom: 34,
            child: Text(
              'vendotek',
              style: TextStyle(
                color: Color(0x998D8273),
                fontSize: 15,
                fontWeight: FontWeight.w700,
                letterSpacing: 0,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({
    required this.width,
    required this.height,
    required this.color,
  });

  final double width;
  final double height;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(999),
      ),
    );
  }
}

class _LoginFooter extends StatelessWidget {
  const _LoginFooter();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 30, vertical: 22),
      decoration: const BoxDecoration(
        color: Color(0xFFFFF3DF),
        border: Border(top: BorderSide(color: Color(0x1FBEA879))),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          const secureAccess = _LoginFooterItem(
            icon: Icons.verified_user_outlined,
            title: 'Безопасный доступ',
            subtitle: 'Ваши данные защищены',
          );
          const support = _LoginFooterItem(
            icon: Icons.support_agent,
            title: 'Техподдержка',
            subtitle: '+996 506 535996',
          );

          if (constraints.maxWidth < 620) {
            return const Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(width: 250, child: secureAccess),
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 14),
                  child: SizedBox(
                    width: 250,
                    child: Divider(color: Color(0x22A67942), height: 1),
                  ),
                ),
                SizedBox(width: 250, child: support),
              ],
            );
          }

          return const Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              secureAccess,
              SizedBox(width: 44),
              SizedBox(
                height: 42,
                child: VerticalDivider(color: Color(0x22A67942), width: 1),
              ),
              SizedBox(width: 44),
              support,
            ],
          );
        },
      ),
    );
  }
}

class _LoginFooterItem extends StatelessWidget {
  const _LoginFooterItem({
    required this.icon,
    required this.title,
    required this.subtitle,
  });

  final IconData icon;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 42,
          height: 42,
          decoration: const BoxDecoration(
            shape: BoxShape.circle,
            color: Color(0xFFFFE8C6),
          ),
          child: Icon(icon, color: const Color(0xFFFFAA00), size: 24),
        ),
        const SizedBox(width: 14),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              title,
              style: const TextStyle(
                color: _payterInk,
                fontWeight: FontWeight.w800,
                fontSize: 14,
                letterSpacing: 0,
              ),
            ),
            const SizedBox(height: 3),
            Text(
              subtitle,
              style: const TextStyle(
                color: Color(0xFF7A7F86),
                fontWeight: FontWeight.w600,
                fontSize: 13,
                letterSpacing: 0,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _LoginOrbitPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = const Color(0xFFFFAA00)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.4;

    final rect = Rect.fromLTWH(-130, 150, size.width + 260, 205);
    canvas.drawArc(rect, -0.18, math.pi * 1.08, false, paint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _DotPatternPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = const Color(0x55FFAA00);
    for (var row = 0; row < 7; row++) {
      for (var col = 0; col < 4; col++) {
        canvas.drawCircle(Offset(col * 24 + 8, row * 23 + 8), 3, paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

enum AppSection { dashboard, tariffs, clients, tasks, knowledge }

enum ClientCabinetTab { monitoring, terminals }

class DashboardPage extends StatefulWidget {
  const DashboardPage({
    super.key,
    required this.api,
    required this.dashboard,
    required this.error,
    required this.loading,
    required this.onRefresh,
    required this.onLogout,
  });

  final CrmApi api;
  final DashboardData dashboard;
  final String? error;
  final bool loading;
  final Future<void> Function() onRefresh;
  final Future<void> Function() onLogout;

  @override
  State<DashboardPage> createState() => _DashboardPageState();
}

class _DashboardPageState extends State<DashboardPage> {
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  AppSection _section = AppSection.dashboard;
  ClientCabinetTab _clientCabinetTab = ClientCabinetTab.monitoring;
  ClientSummary? _selectedClient;
  ClientDetail? _clientDetail;
  final Map<String, ClientDetail> _clientDetailCache = {};
  final Map<String, Future<ClientDetail>> _clientDetailRequests = {};
  String? _clientError;
  bool _clientLoading = false;
  TasksPayload? _tasks;
  TaskCommentsPayload? _taskComments;
  SupportTask? _selectedTask;
  String? _tasksError;
  bool _tasksLoading = false;
  bool _commentsLoading = false;
  KnowledgeBase? _knowledgeBase;
  String? _knowledgeError;
  bool _knowledgeLoading = false;
  List<VendotekOrg>? _vendotekOrgs;
  bool _vendotekOrgsLoading = false;

  bool get _isAdmin => widget.dashboard.user.role == 'admin';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _prepareClientHome());
  }

  @override
  void didUpdateWidget(covariant DashboardPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.dashboard != widget.dashboard) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _prepareClientHome());
    }
  }

  void _prepareClientHome() {
    if (!mounted || _isAdmin) return;
    final clients = widget.dashboard.clients;
    if (clients.length != 1) return;
    final client = clients.first;
    final alreadyLoaded =
        _selectedClient?.id == client.id &&
        (_clientDetail != null || _clientLoading);
    if (alreadyLoaded) return;
    unawaited(_openClient(client));
  }

  Future<void> _openClient(ClientSummary client, {bool refresh = false}) async {
    final cached = refresh ? null : _clientDetailCache[client.id];
    setState(() {
      _section = AppSection.clients;
      _selectedClient = client;
      _clientDetail = cached;
      _clientError = null;
      _clientLoading = true;
    });
    try {
      final detail = await _loadClientDetail(client.id, refresh: refresh);
      if (!mounted) return;
      setState(() {
        _clientDetailCache[client.id] = detail;
        _clientDetail = detail;
        _clientLoading = false;
      });
      if (!refresh) {
        unawaited(_refreshClientDetailInBackground(client.id));
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _clientError = error.toString();
        _clientLoading = false;
      });
    }
  }

  Future<void> _refreshClientDetailInBackground(String clientId) async {
    try {
      final detail = await _loadClientDetail(clientId, refresh: true);
      if (!mounted || _selectedClient?.id != clientId) return;
      setState(() {
        _clientDetailCache[clientId] = detail;
        _clientDetail = detail;
        _clientError = null;
        _clientLoading = false;
      });
    } catch (error) {
      if (!mounted || _selectedClient?.id != clientId) return;
      setState(() {
        _clientError = error.toString();
        _clientLoading = false;
      });
    }
  }

  Future<void> _reloadSelectedClient() async {
    final selected = _selectedClient;
    if (selected == null) return;
    setState(() {
      _clientLoading = true;
      _clientError = null;
    });
    try {
      final detail = await _loadClientDetail(selected.id, refresh: true);
      if (!mounted) return;
      setState(() {
        _clientDetailCache[selected.id] = detail;
        _clientDetail = detail;
        _clientError = null;
        _clientLoading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _clientError = error.toString();
        _clientLoading = false;
      });
    }
  }

  Future<ClientDetail> _loadClientDetail(
    String clientId, {
    bool refresh = false,
  }) {
    if (refresh) {
      _clientDetailRequests.remove(clientId);
      return widget.api.clientTerminals(clientId, refresh: true);
    }
    final cached = _clientDetailCache[clientId];
    if (cached != null) return Future.value(cached);
    return _clientDetailRequests.putIfAbsent(
      clientId,
      () => widget.api
          .clientTerminals(clientId)
          .whenComplete(() => _clientDetailRequests.remove(clientId)),
    );
  }

  Future<void> _acceptPayment(ClientSummary client) async {
    final amount = client.balance > 0 ? client.balance : client.requiredAmount;
    if (amount <= 0) return;
    try {
      await widget.api.acceptClientPayment(client.id, amount);
      await widget.onRefresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Оплата ${_money(amount)} сом принята')),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error.toString())));
    }
  }

  Future<void> _openQrPayment(ClientSummary client) async {
    if (client.balance <= 0 || client.serviceStopped) return;
    await showQrPaymentDialog(
      context: context,
      client: client,
      api: widget.api,
      onPaid: widget.onRefresh,
    );
  }

  Future<void> _setClientServiceStopped(
    ClientSummary client,
    bool stopped,
  ) async {
    final confirmed = await showConfirmDialog(
      context: context,
      title: stopped ? 'Снять с обслуживания?' : 'Вернуть в обслуживание?',
      message: stopped
          ? 'Начисления по клиенту будут остановлены.'
          : 'Начисления по клиенту снова будут активны.',
    );
    if (confirmed != true) return;
    try {
      await widget.api.setClientServiceStopped(client.id, stopped);
      await widget.onRefresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            stopped
                ? 'Клиент снят с обслуживания'
                : 'Клиент возвращен в обслуживание',
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error.toString())));
    }
  }

  Future<void> _deleteClient(ClientSummary client) async {
    final confirmed = await showConfirmDialog(
      context: context,
      title: 'Удалить карточку?',
      message: 'Карточка клиента будет удалена из локальной SQL-базы.',
    );
    if (confirmed != true) return;
    try {
      await widget.api.deleteClient(client.id);
      await widget.onRefresh();
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Карточка удалена')));
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error.toString())));
    }
  }

  Future<List<VendotekOrg>> _loadVendotekOrgs({bool refresh = false}) async {
    if (_vendotekOrgs != null && !refresh) return _vendotekOrgs!;
    setState(() => _vendotekOrgsLoading = true);
    try {
      final orgs = await widget.api.vendotekOrganizations(refresh: refresh);
      if (!mounted) return orgs;
      setState(() {
        _vendotekOrgs = orgs;
        _vendotekOrgsLoading = false;
      });
      return orgs;
    } catch (_) {
      if (mounted) setState(() => _vendotekOrgsLoading = false);
      rethrow;
    }
  }

  Future<void> _createClient(ClientFormData data) async {
    await widget.api.createClient(data);
    await widget.onRefresh();
  }

  Future<void> _updateClient(ClientSummary client, ClientFormData data) async {
    await widget.api.updateClient(client.id, data);
    await widget.onRefresh();
    if (!mounted) return;
    setState(() {
      _selectedClient = null;
      _clientDetail = null;
      _clientError = null;
      _clientLoading = false;
    });
  }

  Future<void> _setTerminalBilling(
    TerminalSummary terminal,
    String mode,
    int? customRate,
  ) async {
    final selected = _selectedClient;
    if (selected == null) return;
    try {
      await widget.api.updateTerminalBilling(
        clientId: selected.id,
        terminalId: terminal.id.isNotEmpty ? terminal.id : terminal.unitId,
        mode: mode,
        customRate: customRate,
      );
      await _reloadSelectedClient();
      await widget.onRefresh();
    } catch (error) {
      if (!mounted) return;
      setState(() => _clientError = error.toString());
    }
  }

  Future<ClientReportPayload> _loadClientReport(DateTime month) async {
    final selected = _selectedClient;
    if (selected == null) {
      throw CrmApiException('Клиент не выбран');
    }
    return widget.api.clientReport(clientId: selected.id, month: month);
  }

  Future<void> _openClientTransactions(ClientSummary client) async {
    await showClientTransactionsDialog(
      context: context,
      client: client,
      onLoad: (from, to) => widget.api.clientTransactions(
        clientId: client.id,
        from: from,
        to: to,
      ),
    );
  }

  Future<void> _openClientReport(ClientSummary client) async {
    await showClientReportDialog(
      context: context,
      client: client,
      onLoad: (from, to) =>
          widget.api.clientReportRange(clientId: client.id, from: from, to: to),
    );
  }

  Future<void> _openTerminalTransactions(TerminalSummary terminal) async {
    final selected = _selectedClient;
    if (selected == null) return;
    await showTerminalTransactionsDialog(
      context: context,
      api: widget.api,
      client: selected,
      terminal: terminal,
    );
  }

  Future<void> _openTerminalDocuments(TerminalSummary terminal) async {
    final selected = _selectedClient;
    if (selected == null) return;
    await showTerminalDocumentsDialog(
      context: context,
      api: widget.api,
      client: selected,
      terminal: terminal,
      canUpload: _isAdmin,
    );
    await _reloadSelectedClient();
  }

  Future<void> _disableTerminalPayments(TerminalSummary terminal) async {
    final selected = _selectedClient;
    if (selected == null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Отключить платежный терминал?'),
        content: Text(
          'Терминал ${terminal.displayTitle} будет снят с платежного обслуживания.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Отмена'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Отключить'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await widget.api.disableTerminalPayments(
        clientId: selected.id,
        terminalId: terminal.id.isNotEmpty ? terminal.id : terminal.unitId,
      );
      await _reloadSelectedClient();
      await widget.onRefresh();
    } catch (error) {
      if (!mounted) return;
      setState(() => _clientError = error.toString());
    }
  }

  void _openSection(AppSection section) {
    if (!_isAdmin && section != AppSection.dashboard) {
      section = AppSection.dashboard;
    }
    setState(() {
      _section = section;
      if (section != AppSection.clients && _isAdmin) {
        _selectedClient = null;
        _clientDetail = null;
        _clientError = null;
        _clientLoading = false;
      }
    });
    if (!_isAdmin) {
      _prepareClientHome();
      return;
    }
    if (section == AppSection.tasks && _tasks == null && !_tasksLoading) {
      _loadTasks();
    }
    if (section == AppSection.knowledge &&
        _knowledgeBase == null &&
        !_knowledgeLoading) {
      _loadKnowledgeBase();
    }
  }

  void _openNavigationDrawer() {
    _scaffoldKey.currentState?.openDrawer();
  }

  void _backToClients() {
    setState(() {
      _selectedClient = null;
      _clientDetail = null;
      _clientError = null;
      _clientLoading = false;
    });
  }

  Future<void> _loadTasks() async {
    setState(() {
      _tasksLoading = true;
      _tasksError = null;
    });
    try {
      final payload = await widget.api.tasks();
      if (!mounted) return;
      setState(() {
        _tasks = payload;
        _tasksLoading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _tasksError = error.toString();
        _tasksLoading = false;
      });
    }
  }

  Future<void> _openTaskComments(SupportTask task) async {
    setState(() {
      _selectedTask = task;
      _taskComments = null;
      _commentsLoading = true;
      _tasksError = null;
    });
    try {
      final payload = await widget.api.taskComments(task.id);
      if (!mounted) return;
      setState(() {
        _taskComments = payload;
        _commentsLoading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _tasksError = error.toString();
        _commentsLoading = false;
      });
    }
  }

  Future<void> _createTask(TaskDraft draft) async {
    setState(() {
      _tasksLoading = true;
      _tasksError = null;
    });
    try {
      final payload = await widget.api.createTask(
        title: draft.title,
        description: draft.description,
        clientId: draft.clientId,
        terminalRef: draft.terminalRef,
        comment: draft.comment,
        issueType: draft.issueType,
        equipmentRef: draft.equipmentRef,
      );
      if (!mounted) return;
      setState(() {
        _tasks = payload;
        _tasksLoading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _tasksError = error.toString();
        _tasksLoading = false;
      });
    }
  }

  Future<void> _addTaskComment(SupportTask task, String content) async {
    setState(() {
      _commentsLoading = true;
      _tasksError = null;
    });
    try {
      final payload = await widget.api.addTaskComment(task.id, content);
      if (!mounted) return;
      setState(() {
        _taskComments = payload;
        _commentsLoading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _tasksError = error.toString();
        _commentsLoading = false;
      });
    }
  }

  void _closeTaskComments() {
    setState(() {
      _selectedTask = null;
      _taskComments = null;
      _commentsLoading = false;
    });
  }

  Future<void> _loadKnowledgeBase() async {
    setState(() {
      _knowledgeLoading = true;
      _knowledgeError = null;
    });
    try {
      final payload = await widget.api.knowledgeBase();
      if (!mounted) return;
      setState(() {
        _knowledgeBase = payload;
        _knowledgeLoading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _knowledgeError = error.toString();
        _knowledgeLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      key: _scaffoldKey,
      drawer: Drawer(
        width: 280,
        child: _SideNavigation(
          selected: _section,
          onSelected: _openSection,
          isAdmin: _isAdmin,
          clientCabinetTab: _clientCabinetTab,
          onClientCabinetTabSelected: (tab) {
            setState(() => _clientCabinetTab = tab);
          },
          closeOnSelected: true,
        ),
      ),
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) {
            final wide = constraints.maxWidth >= 1000;
            final content = _DashboardContent(
              dashboard: widget.dashboard,
              error: widget.error,
              loading: widget.loading,
              section: _section,
              clientCabinetTab: _clientCabinetTab,
              selectedClient: _selectedClient,
              clientDetail: _clientDetail,
              clientLoading: _clientLoading,
              clientError: _clientError,
              tasks: _tasks,
              selectedTask: _selectedTask,
              taskComments: _taskComments,
              tasksLoading: _tasksLoading,
              commentsLoading: _commentsLoading,
              tasksError: _tasksError,
              knowledgeBase: _knowledgeBase,
              knowledgeLoading: _knowledgeLoading,
              knowledgeError: _knowledgeError,
              vendotekOrgs: _vendotekOrgs,
              vendotekOrgsLoading: _vendotekOrgsLoading,
              onSectionChanged: _openSection,
              onOpenClient: _openClient,
              onReloadClient: (client) => _openClient(client, refresh: true),
              onBackToClients: _backToClients,
              onRefreshTasks: _loadTasks,
              onCreateTask: _createTask,
              onOpenTaskComments: _openTaskComments,
              onAddTaskComment: _addTaskComment,
              onCloseTaskComments: _closeTaskComments,
              onRefreshKnowledge: _loadKnowledgeBase,
              onAcceptPayment: _acceptPayment,
              onQrPayment: _openQrPayment,
              onSetClientServiceStopped: _setClientServiceStopped,
              onDeleteClient: _deleteClient,
              onSetTerminalBilling: _setTerminalBilling,
              onOpenClientReport: _openClientReport,
              onOpenClientTransactions: _openClientTransactions,
              onOpenTerminalTransactions: _openTerminalTransactions,
              onOpenTerminalDocuments: _openTerminalDocuments,
              onDisableTerminalPayments: _disableTerminalPayments,
              onLoadClientReport: _loadClientReport,
              onLoadVendotekOrgs: _loadVendotekOrgs,
              onCreateClient: _createClient,
              onUpdateClient: _updateClient,
              onRefresh: widget.onRefresh,
              onLogout: widget.onLogout,
              onOpenMenu: _openNavigationDrawer,
            );
            if (!wide) return content;
            return Row(
              children: [
                _SideNavigation(
                  selected: _section,
                  onSelected: _openSection,
                  isAdmin: _isAdmin,
                  clientCabinetTab: _clientCabinetTab,
                  onClientCabinetTabSelected: (tab) {
                    setState(() => _clientCabinetTab = tab);
                  },
                ),
                Expanded(child: content),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _DashboardContent extends StatelessWidget {
  const _DashboardContent({
    required this.dashboard,
    required this.error,
    required this.loading,
    required this.section,
    required this.clientCabinetTab,
    required this.selectedClient,
    required this.clientDetail,
    required this.clientLoading,
    required this.clientError,
    required this.tasks,
    required this.selectedTask,
    required this.taskComments,
    required this.tasksLoading,
    required this.commentsLoading,
    required this.tasksError,
    required this.knowledgeBase,
    required this.knowledgeLoading,
    required this.knowledgeError,
    required this.vendotekOrgs,
    required this.vendotekOrgsLoading,
    required this.onSectionChanged,
    required this.onOpenClient,
    required this.onReloadClient,
    required this.onBackToClients,
    required this.onRefreshTasks,
    required this.onCreateTask,
    required this.onOpenTaskComments,
    required this.onAddTaskComment,
    required this.onCloseTaskComments,
    required this.onRefreshKnowledge,
    required this.onAcceptPayment,
    required this.onQrPayment,
    required this.onSetClientServiceStopped,
    required this.onDeleteClient,
    required this.onSetTerminalBilling,
    required this.onOpenClientReport,
    required this.onOpenClientTransactions,
    required this.onOpenTerminalTransactions,
    required this.onOpenTerminalDocuments,
    required this.onDisableTerminalPayments,
    required this.onLoadClientReport,
    required this.onLoadVendotekOrgs,
    required this.onCreateClient,
    required this.onUpdateClient,
    required this.onRefresh,
    required this.onLogout,
    required this.onOpenMenu,
  });

  final DashboardData dashboard;
  final String? error;
  final bool loading;
  final AppSection section;
  final ClientCabinetTab clientCabinetTab;
  final ClientSummary? selectedClient;
  final ClientDetail? clientDetail;
  final bool clientLoading;
  final String? clientError;
  final TasksPayload? tasks;
  final SupportTask? selectedTask;
  final TaskCommentsPayload? taskComments;
  final bool tasksLoading;
  final bool commentsLoading;
  final String? tasksError;
  final KnowledgeBase? knowledgeBase;
  final bool knowledgeLoading;
  final String? knowledgeError;
  final List<VendotekOrg>? vendotekOrgs;
  final bool vendotekOrgsLoading;
  final ValueChanged<AppSection> onSectionChanged;
  final ValueChanged<ClientSummary> onOpenClient;
  final Future<void> Function(ClientSummary client) onReloadClient;
  final VoidCallback onBackToClients;
  final Future<void> Function() onRefreshTasks;
  final Future<void> Function(TaskDraft draft) onCreateTask;
  final ValueChanged<SupportTask> onOpenTaskComments;
  final Future<void> Function(SupportTask task, String content)
  onAddTaskComment;
  final VoidCallback onCloseTaskComments;
  final Future<void> Function() onRefreshKnowledge;
  final Future<void> Function(ClientSummary client) onAcceptPayment;
  final Future<void> Function(ClientSummary client) onQrPayment;
  final Future<void> Function(ClientSummary client, bool stopped)
  onSetClientServiceStopped;
  final Future<void> Function(ClientSummary client) onDeleteClient;
  final Future<void> Function(
    TerminalSummary terminal,
    String mode,
    int? customRate,
  )
  onSetTerminalBilling;
  final Future<void> Function(ClientSummary client) onOpenClientReport;
  final Future<void> Function(ClientSummary client) onOpenClientTransactions;
  final Future<void> Function(TerminalSummary terminal)
  onOpenTerminalTransactions;
  final Future<void> Function(TerminalSummary terminal) onOpenTerminalDocuments;
  final Future<void> Function(TerminalSummary terminal)
  onDisableTerminalPayments;
  final Future<ClientReportPayload> Function(DateTime month) onLoadClientReport;
  final Future<List<VendotekOrg>> Function({bool refresh}) onLoadVendotekOrgs;
  final Future<void> Function(ClientFormData data) onCreateClient;
  final Future<void> Function(ClientSummary client, ClientFormData data)
  onUpdateClient;
  final Future<void> Function() onRefresh;
  final Future<void> Function() onLogout;
  final VoidCallback onOpenMenu;

  bool get _isAdmin => dashboard.user.role == 'admin';
  bool get _canEditServicePrice => canEditTerminalServicePrice(
    role: dashboard.user.role,
    email: dashboard.user.email,
  );
  bool get _canPayServiceDebt =>
      dashboard.user.email.trim().toLowerCase() != 'dr.carter84@gmail.com';

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final compact = width < 720;
    return RefreshIndicator(
      onRefresh: onRefresh,
      child: CustomScrollView(
        slivers: [
          SliverPadding(
            padding: EdgeInsets.fromLTRB(
              compact ? 16 : 32,
              24,
              compact ? 16 : 32,
              12,
            ),
            sliver: SliverToBoxAdapter(
              child: _Header(
                dashboard: dashboard,
                user: dashboard.user,
                period: dashboard.period,
                loading: loading,
                onRefresh: onRefresh,
                onLogout: onLogout,
                onOpenMenu: onOpenMenu,
              ),
            ),
          ),
          if (error != null)
            SliverPadding(
              padding: EdgeInsets.symmetric(horizontal: compact ? 16 : 32),
              sliver: SliverToBoxAdapter(child: _ErrorBanner(error: error!)),
            ),
          SliverPadding(
            padding: EdgeInsets.all(compact ? 16 : 32),
            sliver: SliverList.list(children: _contentChildren(context)),
          ),
        ],
      ),
    );
  }

  List<Widget> _contentChildren(BuildContext context) {
    if (!_isAdmin) {
      final selected =
          selectedClient ??
          (dashboard.clients.length == 1 ? dashboard.clients.first : null);
      if (selected != null) {
        final selectedTerminals = clientDetail?.terminals.isNotEmpty == true
            ? clientDetail!.terminals
            : selected.terminals;
        return [
          if (_canPayServiceDebt && selected.balance > 0) ...[
            _ClientDebtPaymentCard(
              client: selected,
              onPay: () => onQrPayment(selected),
            ),
            const SizedBox(height: 20),
          ],
          if (clientCabinetTab == ClientCabinetTab.monitoring)
            _ClientTerminalMonitoringPanel(
              client: selected,
              terminals: selectedTerminals,
            )
          else
            _ClientDetailSection(
              summary: selected,
              detail: clientDetail,
              loading: clientLoading || clientDetail == null,
              error: clientError,
              isAdmin: false,
              canEditServicePrice: false,
              onBack: onBackToClients,
              onReload: () => onReloadClient(selected),
              onSetTerminalBilling: onSetTerminalBilling,
              onOpenClientReport: () => onOpenClientReport(selected),
              onOpenClientTransactions: () =>
                  onOpenClientTransactions(selected),
              onOpenTerminalTransactions: onOpenTerminalTransactions,
              onOpenTerminalDocuments: onOpenTerminalDocuments,
              onDisableTerminalPayments: onDisableTerminalPayments,
              onLoadClientReport: onLoadClientReport,
              onLoadVendotekOrgs: onLoadVendotekOrgs,
              onUpdateClient: (data) => onUpdateClient(selected, data),
            ),
        ];
      }
      if (dashboard.clients.length > 1) {
        return [
          _DashboardSummary(data: dashboard),
          const SizedBox(height: 20),
          _Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Мои терминалы',
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w900,
                  ),
                ),
                const SizedBox(height: 12),
                ...dashboard.clients.expand(
                  (client) => [
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        client.name,
                        style: const TextStyle(fontWeight: FontWeight.w900),
                      ),
                      subtitle: Text(
                        [
                          if (client.tms.isNotEmpty) 'TMS ${client.tms}',
                          '${client.terminalCount} терминал(ов)',
                        ].join(' · '),
                      ),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => onOpenClient(client),
                    ),
                    if (_canPayServiceDebt && client.balance > 0) ...[
                      _ClientDebtPaymentCard(
                        client: client,
                        compact: true,
                        onPay: () => onQrPayment(client),
                      ),
                      const SizedBox(height: 12),
                    ],
                  ],
                ),
              ],
            ),
          ),
        ];
      }
      return [
        _DashboardSummary(data: dashboard),
        const SizedBox(height: 20),
        const _Panel(
          child: _EmptyState(
            text:
                'Для этого пользователя пока нет привязанной карточки клиента TMS',
          ),
        ),
      ];
    }
    if (section == AppSection.tariffs) {
      return [_TariffDashboardPage(data: dashboard)];
    }
    if (section == AppSection.clients) {
      final selected = selectedClient;
      if (selected != null) {
        return [
          _ClientDetailSection(
            summary: selected,
            detail: clientDetail,
            loading: clientLoading,
            error: clientError,
            isAdmin: true,
            canEditServicePrice: _canEditServicePrice,
            onBack: onBackToClients,
            onReload: () => onOpenClient(selected),
            onSetTerminalBilling: onSetTerminalBilling,
            onOpenClientReport: () => onOpenClientReport(selected),
            onOpenClientTransactions: () => onOpenClientTransactions(selected),
            onOpenTerminalTransactions: onOpenTerminalTransactions,
            onOpenTerminalDocuments: onOpenTerminalDocuments,
            onDisableTerminalPayments: onDisableTerminalPayments,
            onLoadClientReport: onLoadClientReport,
            onLoadVendotekOrgs: onLoadVendotekOrgs,
            onUpdateClient: (data) => onUpdateClient(selected, data),
          ),
        ];
      }
      return [
        _ClientsPage(
          clients: dashboard.clients,
          onOpenClient: onOpenClient,
          onAcceptPayment: onAcceptPayment,
          onQrPayment: onQrPayment,
          onSetServiceStopped: onSetClientServiceStopped,
          onDeleteClient: onDeleteClient,
          vendotekOrgs: vendotekOrgs,
          vendotekOrgsLoading: vendotekOrgsLoading,
          onLoadVendotekOrgs: onLoadVendotekOrgs,
          onCreateClient: onCreateClient,
          onUpdateClient: onUpdateClient,
        ),
      ];
    }
    if (section == AppSection.tasks) {
      return [
        _TasksPage(
          payload: tasks,
          selectedTask: selectedTask,
          commentsPayload: taskComments,
          loading: tasksLoading,
          commentsLoading: commentsLoading,
          error: tasksError,
          clients: dashboard.clients,
          onRefresh: onRefreshTasks,
          onCreateTask: onCreateTask,
          onOpenComments: onOpenTaskComments,
          onAddComment: onAddTaskComment,
          onCloseComments: onCloseTaskComments,
        ),
      ];
    }
    if (section == AppSection.knowledge) {
      return [
        _KnowledgePage(
          knowledgeBase: knowledgeBase,
          loading: knowledgeLoading,
          error: knowledgeError,
          onRefresh: onRefreshKnowledge,
        ),
      ];
    }
    return [
      _DashboardSummary(data: dashboard),
      const SizedBox(height: 20),
      _ClientsSection(
        clients: dashboard.clients,
        onOpenClient: onOpenClient,
        onAcceptPayment: onAcceptPayment,
        onQrPayment: onQrPayment,
        onSetServiceStopped: onSetClientServiceStopped,
        onDeleteClient: onDeleteClient,
        onShowAll: () => onSectionChanged(AppSection.clients),
      ),
    ];
  }
}

class _Header extends StatelessWidget {
  const _Header({
    required this.dashboard,
    required this.user,
    required this.period,
    required this.loading,
    required this.onRefresh,
    required this.onLogout,
    required this.onOpenMenu,
  });

  final DashboardData dashboard;
  final UserProfile user;
  final String period;
  final bool loading;
  final Future<void> Function() onRefresh;
  final Future<void> Function() onLogout;
  final VoidCallback onOpenMenu;

  @override
  Widget build(BuildContext context) {
    final roleLabel = user.role == 'admin' ? 'Админ' : 'Клиент';
    final notifications = _buildNotifications();
    final unreadCount = notifications.length;
    return Container(
      padding: const EdgeInsets.fromLTRB(0, 4, 0, 18),
      decoration: const BoxDecoration(
        border: Border(bottom: BorderSide(color: _line)),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final compact = constraints.maxWidth < 980;
          return Wrap(
            alignment: WrapAlignment.spaceBetween,
            runSpacing: 14,
            spacing: 16,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    onPressed: onOpenMenu,
                    icon: const Icon(Icons.menu_rounded),
                    tooltip: 'Меню',
                  ),
                  const SizedBox(width: 10),
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxWidth: compact ? constraints.maxWidth - 80 : 380,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _sectionTitle(user.role),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: Theme.of(context).textTheme.headlineSmall
                              ?.copyWith(fontWeight: FontWeight.w900),
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'Общая информация о системе',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: _mutedText),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              if (!compact)
                Container(
                  width: 420,
                  height: 46,
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    border: Border.all(color: _line),
                    borderRadius: BorderRadius.circular(10),
                    boxShadow: const [
                      BoxShadow(
                        color: _cardShadow,
                        blurRadius: 18,
                        offset: Offset(0, 8),
                      ),
                    ],
                  ),
                  child: const Row(
                    children: [
                      Icon(Icons.search_rounded, color: _mutedText, size: 20),
                      SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'Поиск по терминалам, точкам, клиентам...',
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: _mutedText),
                        ),
                      ),
                      _ShortcutBadge(label: '⌘K'),
                    ],
                  ),
                ),
              Wrap(
                spacing: 10,
                runSpacing: 10,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  _HeaderPill(
                    icon: Icons.person_outline,
                    label: '$roleLabel: ${user.email}',
                  ),
                  _HeaderPill(
                    icon: Icons.calendar_month_outlined,
                    label: period.isEmpty ? 'Период: -' : 'Период: $period',
                  ),
                  _IconAction(
                    tooltip: 'Обновить',
                    onPressed: loading ? null : onRefresh,
                    child: loading
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.refresh_rounded),
                  ),
                  _IconAction(
                    tooltip: 'Уведомления',
                    onPressed: () => _openNotifications(context, notifications),
                    child: Stack(
                      clipBehavior: Clip.none,
                      children: [
                        const Icon(Icons.notifications_none_rounded),
                        if (unreadCount > 0)
                          Positioned(
                            right: -4,
                            top: -6,
                            child: Container(
                              padding: const EdgeInsets.all(4),
                              decoration: const BoxDecoration(
                                color: _vendotekAmber,
                                shape: BoxShape.circle,
                              ),
                              child: Text(
                                unreadCount > 9 ? '9+' : '$unreadCount',
                                style: const TextStyle(
                                  fontSize: 9,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                  FilledButton.tonal(
                    onPressed: onLogout,
                    child: const Text('Выйти'),
                  ),
                ],
              ),
            ],
          );
        },
      ),
    );
  }

  String _sectionTitle(String role) =>
      role == 'admin' ? 'Дашборд' : 'Личный кабинет';

  List<_NotificationItem> _buildNotifications() {
    final items = <_NotificationItem>[];
    final stats = dashboard.terminalStats;
    if (stats.error > 0) {
      items.add(
        _NotificationItem(
          id: 'terminal-errors',
          title: 'Терминалы с ошибками',
          body:
              'Найдено ${stats.error} терминал(ов) с ошибками PNL, KKT, VMC или другими статусами TMS.',
          time: 'Сейчас',
          icon: Icons.warning_amber_rounded,
          color: const Color(0xFFEF4444),
        ),
      );
    }
    if (stats.offlineLong > 0 || stats.offlineStale > 0) {
      items.add(
        _NotificationItem(
          id: 'offline-terminals',
          title: 'Терминалы не на связи',
          body:
              'Не в сети: ${stats.offlineLong}. Более 1 месяца: ${stats.offlineStale}.',
          time: 'Сейчас',
          icon: Icons.signal_wifi_off_rounded,
          color: const Color(0xFF991B1B),
        ),
      );
    }
    if (dashboard.stats.unpaidAmount > 0) {
      items.add(
        _NotificationItem(
          id: 'unpaid',
          title: 'Есть задолженность',
          body: 'Не оплачено ${_money(dashboard.stats.unpaidAmount)} сом.',
          time: 'Сегодня',
          icon: Icons.receipt_long_rounded,
          color: const Color(0xFFF59E0B),
        ),
      );
    }
    if (dashboard.stats.paidAmount > 0) {
      items.add(
        _NotificationItem(
          id: 'paid',
          title: 'Платежи получены',
          body: 'За период оплачено ${_money(dashboard.stats.paidAmount)} сом.',
          time: 'Сегодня',
          icon: Icons.check_circle_outline_rounded,
          color: const Color(0xFF16A34A),
        ),
      );
    }
    items.add(
      _NotificationItem(
        id: 'system',
        title: 'Мониторинг активен',
        body: 'Статусы терминалов обновляются автоматически.',
        time: 'Сейчас',
        icon: Icons.info_outline_rounded,
        color: const Color(0xFF3B82F6),
      ),
    );
    return items;
  }

  Future<void> _openNotifications(
    BuildContext context,
    List<_NotificationItem> notifications,
  ) {
    return showGeneralDialog<void>(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Закрыть уведомления',
      barrierColor: Colors.black38,
      transitionDuration: const Duration(milliseconds: 220),
      pageBuilder: (context, animation, secondaryAnimation) {
        return Align(
          alignment: Alignment.centerRight,
          child: _NotificationsPanel(items: notifications),
        );
      },
      transitionBuilder: (context, animation, secondaryAnimation, child) {
        final curved = CurvedAnimation(
          parent: animation,
          curve: Curves.easeOutCubic,
        );
        return SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(1, 0),
            end: Offset.zero,
          ).animate(curved),
          child: FadeTransition(opacity: curved, child: child),
        );
      },
    );
  }
}

class _NotificationItem {
  const _NotificationItem({
    required this.id,
    required this.title,
    required this.body,
    required this.time,
    required this.icon,
    required this.color,
  });

  final String id;
  final String title;
  final String body;
  final String time;
  final IconData icon;
  final Color color;
}

enum _NotificationTab { all, unread, viewed }

class _NotificationsPanel extends StatefulWidget {
  const _NotificationsPanel({required this.items});

  final List<_NotificationItem> items;

  @override
  State<_NotificationsPanel> createState() => _NotificationsPanelState();
}

class _NotificationsPanelState extends State<_NotificationsPanel> {
  final Set<String> _readIds = <String>{};
  _NotificationTab _tab = _NotificationTab.all;

  @override
  Widget build(BuildContext context) {
    final unread = widget.items
        .where((item) => !_readIds.contains(item.id))
        .toList();
    final viewed = widget.items
        .where((item) => _readIds.contains(item.id))
        .toList();
    final visible = switch (_tab) {
      _NotificationTab.all => widget.items,
      _NotificationTab.unread => unread,
      _NotificationTab.viewed => viewed,
    };
    final width = MediaQuery.sizeOf(context).width;
    return Material(
      color: Colors.transparent,
      child: Container(
        width: width < 560 ? width : 420,
        height: double.infinity,
        padding: const EdgeInsets.fromLTRB(22, 22, 22, 18),
        decoration: const BoxDecoration(
          color: Colors.white,
          boxShadow: [
            BoxShadow(
              color: Color(0x33000000),
              blurRadius: 34,
              offset: Offset(-16, 0),
            ),
          ],
        ),
        child: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Уведомления',
                      style: TextStyle(
                        fontSize: 24,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded),
                    tooltip: 'Закрыть',
                  ),
                ],
              ),
              const SizedBox(height: 18),
              Row(
                children: [
                  _NotificationTabButton(
                    label: 'Все',
                    count: widget.items.length,
                    selected: _tab == _NotificationTab.all,
                    onTap: () => setState(() => _tab = _NotificationTab.all),
                  ),
                  _NotificationTabButton(
                    label: 'Не прочитанное',
                    count: unread.length,
                    selected: _tab == _NotificationTab.unread,
                    onTap: () => setState(() => _tab = _NotificationTab.unread),
                  ),
                  _NotificationTabButton(
                    label: 'Просмотренное',
                    count: viewed.length,
                    selected: _tab == _NotificationTab.viewed,
                    onTap: () => setState(() => _tab = _NotificationTab.viewed),
                  ),
                ],
              ),
              const Divider(height: 28),
              Expanded(
                child: visible.isEmpty
                    ? const Center(
                        child: Text(
                          'Уведомлений нет',
                          style: TextStyle(
                            color: _mutedText,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      )
                    : ListView.separated(
                        itemCount: visible.length,
                        separatorBuilder: (_, _) => const Divider(height: 28),
                        itemBuilder: (context, index) {
                          final item = visible[index];
                          final read = _readIds.contains(item.id);
                          return _NotificationRow(
                            item: item,
                            read: read,
                            onTap: () => setState(() => _readIds.add(item.id)),
                          );
                        },
                      ),
              ),
              const Divider(height: 24),
              const Row(
                children: [
                  Icon(Icons.settings_outlined, size: 20),
                  SizedBox(width: 12),
                  Text(
                    'Настройки уведомлений',
                    style: TextStyle(fontWeight: FontWeight.w800),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NotificationTabButton extends StatelessWidget {
  const _NotificationTabButton({
    required this.label,
    required this.count,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final int count;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Flexible(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: selected ? _payterInk : _mutedText,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ),
                  if (count > 0) ...[
                    const SizedBox(width: 6),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 7,
                        vertical: 3,
                      ),
                      decoration: const BoxDecoration(
                        color: _vendotekAmber,
                        shape: BoxShape.circle,
                      ),
                      child: Text(
                        '$count',
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
              const SizedBox(height: 10),
              AnimatedContainer(
                duration: const Duration(milliseconds: 160),
                height: 3,
                width: selected ? 64 : 0,
                decoration: BoxDecoration(
                  color: _vendotekAmber,
                  borderRadius: BorderRadius.circular(8),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NotificationRow extends StatelessWidget {
  const _NotificationRow({
    required this.item,
    required this.read,
    required this.onTap,
  });

  final _NotificationItem item;
  final bool read;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 50,
              height: 50,
              decoration: BoxDecoration(
                color: item.color.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: item.color.withValues(alpha: 0.18)),
              ),
              child: Icon(item.icon, color: item.color),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Text(
                          item.title,
                          style: TextStyle(
                            fontWeight: read
                                ? FontWeight.w700
                                : FontWeight.w900,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Text(
                        item.time,
                        style: const TextStyle(
                          color: _mutedText,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    item.body,
                    style: const TextStyle(
                      color: _mutedText,
                      height: 1.35,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
            if (!read) ...[
              const SizedBox(width: 8),
              Container(
                width: 8,
                height: 8,
                margin: const EdgeInsets.only(top: 8),
                decoration: const BoxDecoration(
                  color: _vendotekAmber,
                  shape: BoxShape.circle,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _ShortcutBadge extends StatelessWidget {
  const _ShortcutBadge({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
      decoration: BoxDecoration(
        color: const Color(0xFFF3F6FA),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: _line),
      ),
      child: Text(
        label,
        style: const TextStyle(
          color: _mutedText,
          fontSize: 11,
          fontWeight: FontWeight.w800,
        ),
      ),
    );
  }
}

class _HeaderPill extends StatelessWidget {
  const _HeaderPill({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 46,
      padding: const EdgeInsets.symmetric(horizontal: 14),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: _line),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 18, color: _mutedText),
          const SizedBox(width: 8),
          Text(
            label,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
        ],
      ),
    );
  }
}

class _IconAction extends StatelessWidget {
  const _IconAction({
    required this.tooltip,
    required this.child,
    required this.onPressed,
  });

  final String tooltip;
  final Widget child;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onPressed,
        borderRadius: BorderRadius.circular(10),
        child: Container(
          width: 46,
          height: 46,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: Colors.white,
            border: Border.all(color: _line),
            borderRadius: BorderRadius.circular(10),
          ),
          child: child,
        ),
      ),
    );
  }
}

class _DashboardSummary extends StatelessWidget {
  const _DashboardSummary({required this.data});

  final DashboardData data;

  @override
  Widget build(BuildContext context) {
    final terminalStats = data.terminalStats;
    return _Panel(
      child: LayoutBuilder(
        builder: (context, constraints) {
          final compact = constraints.maxWidth < 820;
          final donut = _AvailabilityDonut(stats: terminalStats);
          final cards = _MetricGrid(
            stats: data.stats,
            terminalStats: terminalStats,
          );
          if (compact) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [donut, const SizedBox(height: 16), cards],
            );
          }
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(flex: 3, child: donut),
              const SizedBox(width: 18),
              Expanded(flex: 5, child: cards),
            ],
          );
        },
      ),
    );
  }
}

class _ClientDebtPaymentCard extends StatelessWidget {
  const _ClientDebtPaymentCard({
    required this.client,
    required this.onPay,
    this.compact = false,
  });

  final ClientSummary client;
  final VoidCallback onPay;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(compact ? 16 : 20),
      decoration: BoxDecoration(
        color: const Color(0xFFFFF8E1),
        border: Border.all(color: const Color(0xFFF2D27A)),
        borderRadius: BorderRadius.circular(14),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final narrow = constraints.maxWidth < 620;
          final details = Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Задолженность за обслуживание',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900),
              ),
              const SizedBox(height: 4),
              Text(
                '${client.name}: ${_money(client.balance)} сом',
                style: const TextStyle(
                  color: Color(0xFF65728A),
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          );
          final button = FilledButton.icon(
            onPressed: client.serviceStopped ? null : onPay,
            icon: const Icon(Icons.qr_code_2_rounded),
            label: const Text('Оплатить долг'),
          );
          if (narrow) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [details, const SizedBox(height: 14), button],
            );
          }
          return Row(
            children: [
              Expanded(child: details),
              const SizedBox(width: 18),
              button,
            ],
          );
        },
      ),
    );
  }
}

class _ClientTerminalMonitoringPanel extends StatelessWidget {
  const _ClientTerminalMonitoringPanel({
    required this.client,
    required this.terminals,
  });

  final ClientSummary client;
  final List<TerminalSummary> terminals;

  @override
  Widget build(BuildContext context) {
    final terminalStats = _terminalStatsFromSummaries(terminals, client);
    final dashboardStats = DashboardStats(
      clientCount: 1,
      terminalCount: terminalStats.total,
      requiredAmount: client.requiredAmount,
      paidAmount: client.paidAmount,
      unpaidAmount: client.balance,
    );
    return _Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 12,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                'Мониторинг терминалов',
                style: Theme.of(
                  context,
                ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w900),
              ),
              Chip(
                label: Text('${terminalStats.total} терминал(ов)'),
                backgroundColor: const Color(0xFFE5F4F1),
                labelStyle: const TextStyle(
                  color: _payterTealDark,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          LayoutBuilder(
            builder: (context, constraints) {
              final compact = constraints.maxWidth < 820;
              final donut = _AvailabilityDonut(stats: terminalStats);
              final cards = _MetricGrid(
                stats: dashboardStats,
                terminalStats: terminalStats,
              );
              if (compact) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [donut, const SizedBox(height: 16), cards],
                );
              }
              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(flex: 3, child: donut),
                  const SizedBox(width: 18),
                  Expanded(flex: 5, child: cards),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}

TerminalStats _terminalStatsFromSummaries(
  List<TerminalSummary> terminals,
  ClientSummary client,
) {
  var online = 0;
  var error = 0;
  var offlineRecent = 0;
  var offlineLong = 0;
  var offlineStale = 0;

  for (final terminal in terminals) {
    final status = terminal.status.trim().toLowerCase();
    if ((status == 'online' || status == 'ok') && terminal.errorTags.isEmpty) {
      online++;
    } else if (status == 'error' ||
        (status == 'online' && terminal.errorTags.isNotEmpty)) {
      error++;
    } else if (status == 'offline_recent' || status == 'offlinerecent') {
      offlineRecent++;
    } else if (status == 'offline_stale' || status == 'offlinestale') {
      offlineStale++;
    } else {
      offlineLong++;
    }
  }

  final counted = online + error + offlineRecent + offlineLong + offlineStale;
  final total = math.max(counted, client.terminalCount);
  if (total > counted) {
    offlineLong += total - counted;
  }

  return TerminalStats(
    total: total,
    online: online,
    error: error,
    offlineRecent: offlineRecent,
    offlineLong: offlineLong,
    offlineStale: offlineStale,
  );
}

class _MetricGrid extends StatelessWidget {
  const _MetricGrid({required this.stats, required this.terminalStats});

  final DashboardStats stats;
  final TerminalStats terminalStats;

  @override
  Widget build(BuildContext context) {
    final items = [
      ('Всего терминалов', terminalStats.total.toString(), null),
      ('В сети', terminalStats.online.toString(), const Color(0xFFEAF8F0)),
      ('С ошибкой', terminalStats.error.toString(), const Color(0xFFFFF1E7)),
      (
        'До 24 часов',
        terminalStats.offlineRecent.toString(),
        const Color(0xFFFFF8E1),
      ),
      (
        'Не в сети',
        terminalStats.offlineLong.toString(),
        const Color(0xFFFFEEEE),
      ),
      (
        'Более 1 месяца',
        terminalStats.offlineStale.toString(),
        const Color(0xFFF4F6F8),
      ),
    ];
    return LayoutBuilder(
      builder: (context, constraints) {
        final columns = constraints.maxWidth >= 760
            ? 3
            : constraints.maxWidth >= 480
            ? 2
            : 1;
        return GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: columns,
            crossAxisSpacing: 12,
            mainAxisSpacing: 12,
            childAspectRatio: 2.4,
          ),
          itemCount: items.length,
          itemBuilder: (context, index) {
            final item = items[index];
            return _MetricCard(label: item.$1, value: item.$2, color: item.$3);
          },
        );
      },
    );
  }
}

class _MetricCard extends StatelessWidget {
  const _MetricCard({required this.label, required this.value, this.color});

  final String label;
  final String value;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final accent = color == null
        ? _vendotekAmber
        : Color.alphaBlend(_payterTeal.withAlpha(28), color!);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: color ?? Colors.white,
        border: Border.all(color: _line),
        borderRadius: BorderRadius.circular(14),
        boxShadow: const [
          BoxShadow(color: _cardShadow, blurRadius: 18, offset: Offset(0, 8)),
        ],
      ),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 36,
              height: 4,
              margin: const EdgeInsets.only(bottom: 12),
              decoration: BoxDecoration(
                color: accent,
                borderRadius: BorderRadius.circular(99),
              ),
            ),
            Text(label, style: const TextStyle(color: Color(0xFF65728A))),
            const SizedBox(height: 8),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(
                value,
                style: const TextStyle(
                  fontSize: 28,
                  fontWeight: FontWeight.w900,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _AvailabilityDonut extends StatelessWidget {
  const _AvailabilityDonut({required this.stats});

  final TerminalStats stats;

  @override
  Widget build(BuildContext context) {
    final segments = [
      _DonutSegment('В сети', stats.online, const Color(0xFF16A34A)),
      _DonutSegment('С ошибкой', stats.error, const Color(0xFFF97316)),
      _DonutSegment('До 24ч', stats.offlineRecent, const Color(0xFFFACC15)),
      _DonutSegment('Не в сети', stats.offlineLong, const Color(0xFFEF4444)),
      _DonutSegment('> 1 мес.', stats.offlineStale, const Color(0xFF7F1D1D)),
    ];
    return LayoutBuilder(
      builder: (context, constraints) {
        final narrow = constraints.maxWidth < 520;
        final chart = SizedBox(
          width: narrow ? 210 : 240,
          height: narrow ? 210 : 240,
          child: Stack(
            alignment: Alignment.center,
            children: [
              CustomPaint(
                size: Size.square(narrow ? 210 : 240),
                painter: _DonutPainter(segments: segments, total: stats.total),
              ),
              Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    '${stats.onlinePercent}%',
                    style: TextStyle(
                      fontSize: narrow ? 34 : 42,
                      fontWeight: FontWeight.w900,
                      height: 1,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    '${stats.online} / ${stats.total}',
                    style: const TextStyle(
                      color: Color(0xFF65728A),
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ],
              ),
            ],
          ),
        );
        final legend = _AvailabilityLegend(stats: stats, segments: segments);
        if (narrow) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [chart, const SizedBox(height: 18), legend],
          );
        }
        return Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Expanded(flex: 4, child: Center(child: chart)),
            const SizedBox(width: 24),
            Expanded(flex: 5, child: legend),
          ],
        );
      },
    );
  }
}

class _AvailabilityLegend extends StatelessWidget {
  const _AvailabilityLegend({required this.stats, required this.segments});

  final TerminalStats stats;
  final List<_DonutSegment> segments;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'Статусы терминалов',
          style: TextStyle(
            color: Color(0xFF65728A),
            fontSize: 16,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 12),
        Text(
          '${stats.online} / ${stats.total} терминалов',
          style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w900),
        ),
        const SizedBox(height: 14),
        Wrap(
          spacing: 14,
          runSpacing: 10,
          children: [
            for (final segment in segments)
              _LegendPill(
                color: segment.color,
                label: segment.label,
                value: segment.value,
                percent: stats.total == 0
                    ? 0
                    : ((segment.value / stats.total) * 100).round(),
              ),
          ],
        ),
      ],
    );
  }
}

class _LegendPill extends StatelessWidget {
  const _LegendPill({
    required this.color,
    required this.label,
    required this.value,
    required this.percent,
  });

  final Color color;
  final String label;
  final int value;
  final int percent;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 10,
          height: 10,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 7),
        Text(
          '$label: $value ($percent%)',
          style: const TextStyle(
            color: Color(0xFF65728A),
            fontWeight: FontWeight.w700,
          ),
        ),
      ],
    );
  }
}

class _DonutSegment {
  const _DonutSegment(this.label, this.value, this.color);

  final String label;
  final int value;
  final Color color;
}

class _DonutPainter extends CustomPainter {
  const _DonutPainter({required this.segments, required this.total});

  final List<_DonutSegment> segments;
  final int total;

  @override
  void paint(Canvas canvas, Size size) {
    final strokeWidth = size.width * 0.18;
    final rect = Offset.zero & size;
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.butt;

    paint.color = const Color(0xFFE3EBF2);
    canvas.drawArc(
      rect.deflate(strokeWidth / 2),
      -math.pi / 2,
      math.pi * 2,
      false,
      paint,
    );

    if (total <= 0) return;
    var start = -math.pi / 2;
    for (final segment in segments) {
      if (segment.value <= 0) continue;
      final sweep = (segment.value / total) * math.pi * 2;
      paint.color = segment.color;
      canvas.drawArc(rect.deflate(strokeWidth / 2), start, sweep, false, paint);
      start += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant _DonutPainter oldDelegate) {
    return oldDelegate.total != total || oldDelegate.segments != segments;
  }
}

// ignore: unused_element
class _LegacyAvailabilityDonut extends StatelessWidget {
  const _LegacyAvailabilityDonut({required this.stats});

  final TerminalStats stats;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 260,
      child: Row(
        children: [
          Expanded(
            child: Center(
              child: SizedBox(
                width: 190,
                height: 190,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    CircularProgressIndicator(
                      value: stats.total == 0
                          ? 0
                          : stats.available / stats.total,
                      strokeWidth: 24,
                      backgroundColor: const Color(0xFFE3EBF2),
                      color: const Color(0xFF19A856),
                      strokeCap: StrokeCap.round,
                    ),
                    Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          '${stats.availabilityPercent}%',
                          style: const TextStyle(
                            fontSize: 40,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                        Text(
                          '${stats.available} / ${stats.total}',
                          style: const TextStyle(color: Color(0xFF65728A)),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Статусы терминалов',
                  style: TextStyle(color: Color(0xFF65728A)),
                ),
                const SizedBox(height: 12),
                _LegendItem(
                  color: const Color(0xFF19A856),
                  label: 'В сети',
                  value: stats.online,
                ),
                _LegendItem(
                  color: const Color(0xFFFF7A1A),
                  label: 'С ошибкой',
                  value: stats.error,
                ),
                _LegendItem(
                  color: const Color(0xFFF3C300),
                  label: 'До 24ч',
                  value: stats.offlineRecent,
                ),
                _LegendItem(
                  color: const Color(0xFFEF4444),
                  label: 'Не в сети',
                  value: stats.offlineLong,
                ),
                _LegendItem(
                  color: const Color(0xFF8B1E1E),
                  label: '> 1 мес.',
                  value: stats.offlineStale,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _LegendItem extends StatelessWidget {
  const _LegendItem({
    required this.color,
    required this.label,
    required this.value,
  });

  final Color color;
  final String label;
  final int value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          CircleAvatar(radius: 5, backgroundColor: color),
          const SizedBox(width: 8),
          Expanded(child: Text(label)),
          Text(
            value.toString(),
            style: const TextStyle(fontWeight: FontWeight.w800),
          ),
        ],
      ),
    );
  }
}

class _TariffDashboardPage extends StatefulWidget {
  const _TariffDashboardPage({required this.data});

  final DashboardData data;

  @override
  State<_TariffDashboardPage> createState() => _TariffDashboardPageState();
}

class _TariffDashboardPageState extends State<_TariffDashboardPage> {
  String _clientId = '';
  String _plan = '';
  String _cost = '';
  String _period = '30d';

  List<_TariffRow> get _allRows => widget.data.clients
      .where((client) => !client.serviceStopped)
      .where((client) => client.terminalCount > 0)
      .map(_TariffRow.fromClient)
      .toList();

  List<_TariffRow> get _rows => _allRows
      .where((row) => _clientId.isEmpty || row.clientId == _clientId)
      .where((row) => _plan.isEmpty || row.planKey == _plan)
      .where((row) => _cost.isEmpty || row.costKey == _cost)
      .toList();

  @override
  Widget build(BuildContext context) {
    final rows = _rows;
    final plans = _groupByPlan(rows);
    final totalTerminals = rows.fold<int>(0, (sum, row) => sum + row.count);
    final totalAmount = rows.fold<int>(0, (sum, row) => sum + row.amount);
    final assigned = rows
        .where((row) => row.rate > 0)
        .fold<int>(0, (sum, row) => sum + row.count);
    final withoutTariff = totalTerminals - assigned;
    final avgCost = totalTerminals == 0 ? 0 : totalAmount ~/ totalTerminals;
    final changes = _period == 'month'
        ? rows.length
        : (rows.length / 2).round();

    return _Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              final wide = constraints.maxWidth >= 1180;
              final header = ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: wide ? 430 : constraints.maxWidth,
                ),
                child: const Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '\u0422\u0430\u0440\u0438\u0444\u043d\u044b\u0439 Dashboard',
                      style: TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    SizedBox(height: 8),
                    Text(
                      '\u0421\u0442\u0440\u0443\u043a\u0442\u0443\u0440\u0430 \u0442\u0430\u0440\u0438\u0444\u043e\u0432, \u043d\u0430\u0447\u0438\u0441\u043b\u0435\u043d\u0438\u0439 \u0438 \u0441\u0440\u0435\u0434\u043d\u0435\u0439 \u0441\u0442\u043e\u0438\u043c\u043e\u0441\u0442\u0438',
                      style: TextStyle(color: Color(0xFF65728A)),
                    ),
                  ],
                ),
              );
              final controls = Wrap(
                spacing: 12,
                runSpacing: 12,
                alignment: wide ? WrapAlignment.end : WrapAlignment.start,
                children: [
                  _TariffSelect(
                    value: _clientId,
                    width: wide ? 220 : 260,
                    items: [
                      const DropdownMenuItem(
                        value: '',
                        child: Text(
                          '\u0412\u0441\u0435 \u043a\u043b\u0438\u0435\u043d\u0442\u044b',
                        ),
                      ),
                      ..._allRows.map(
                        (row) => DropdownMenuItem(
                          value: row.clientId,
                          child: Text(
                            row.clientName,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ),
                    ],
                    onChanged: (value) => setState(() => _clientId = value),
                  ),
                  _TariffSelect(
                    value: _plan,
                    width: wide ? 190 : 220,
                    items: const [
                      DropdownMenuItem(
                        value: '',
                        child: Text(
                          '\u0412\u0441\u0435 \u0442\u0430\u0440\u0438\u0444\u044b',
                        ),
                      ),
                      DropdownMenuItem(
                        value: 'rent',
                        child: Text('\u0410\u0440\u0435\u043d\u0434\u0430'),
                      ),
                      DropdownMenuItem(
                        value: 'service',
                        child: Text(
                          '\u041e\u0431\u0441\u043b\u0443\u0436\u0438\u0432\u0430\u043d\u0438\u0435',
                        ),
                      ),
                      DropdownMenuItem(
                        value: 'none',
                        child: Text(
                          '\u0411\u0435\u0437 \u0442\u0430\u0440\u0438\u0444\u0430',
                        ),
                      ),
                    ],
                    onChanged: (value) => setState(() => _plan = value),
                  ),
                  _TariffSelect(
                    value: _cost,
                    width: wide ? 210 : 220,
                    items: const [
                      DropdownMenuItem(
                        value: '',
                        child: Text(
                          '\u0412\u0441\u0435 \u0441\u0442\u043e\u0438\u043c\u043e\u0441\u0442\u0438',
                        ),
                      ),
                      DropdownMenuItem(
                        value: 'low',
                        child: Text('\u041d\u0438\u0436\u0435 500'),
                      ),
                      DropdownMenuItem(
                        value: 'normal',
                        child: Text('500 - 1199'),
                      ),
                      DropdownMenuItem(value: 'high', child: Text('1200+')),
                    ],
                    onChanged: (value) => setState(() => _cost = value),
                  ),
                  _TariffSelect(
                    value: _period,
                    width: wide ? 230 : 260,
                    items: const [
                      DropdownMenuItem(
                        value: '30d',
                        child: Text(
                          '\u041f\u043e\u0441\u043b\u0435\u0434\u043d\u0438\u0435 30 \u0434\u043d\u0435\u0439',
                        ),
                      ),
                      DropdownMenuItem(
                        value: 'month',
                        child: Text(
                          '\u0422\u0435\u043a\u0443\u0449\u0438\u0439 \u043c\u0435\u0441\u044f\u0446',
                        ),
                      ),
                      DropdownMenuItem(
                        value: 'year',
                        child: Text(
                          '\u041f\u043e\u0441\u043b\u0435\u0434\u043d\u0438\u0435 12 \u043c\u0435\u0441\u044f\u0446\u0435\u0432',
                        ),
                      ),
                    ],
                    onChanged: (value) => setState(() => _period = value),
                  ),
                  SizedBox(
                    height: 56,
                    child: FilledButton.tonalIcon(
                      onPressed: () {},
                      icon: const Icon(Icons.download_rounded),
                      label: const Text(
                        '\u042d\u043a\u0441\u043f\u043e\u0440\u0442',
                      ),
                    ),
                  ),
                ],
              );
              if (!wide) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [header, const SizedBox(height: 16), controls],
                );
              }
              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  header,
                  const SizedBox(width: 28),
                  Expanded(child: controls),
                ],
              );
            },
          ),
          const SizedBox(height: 20),
          LayoutBuilder(
            builder: (context, constraints) {
              final columns = constraints.maxWidth >= 1100
                  ? 4
                  : constraints.maxWidth >= 720
                  ? 2
                  : 1;
              return GridView.count(
                crossAxisCount: columns,
                crossAxisSpacing: 12,
                mainAxisSpacing: 12,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                childAspectRatio: columns == 4
                    ? 2.05
                    : columns == 2
                    ? 2.15
                    : 3.1,
                children: [
                  _TariffKpiCard(
                    title:
                        '\u0412\u0441\u0435\u0433\u043e \u0442\u0430\u0440\u0438\u0444\u043e\u0432',
                    value: plans.length.toString(),
                    caption:
                        '\u0442\u0430\u0440\u0438\u0444\u043d\u044b\u0445 \u043f\u043b\u0430\u043d\u0430',
                  ),
                  _TariffKpiCard(
                    title:
                        '\u0412\u0441\u0435\u0433\u043e \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u043e\u0432',
                    value: totalTerminals.toString(),
                    caption:
                        '100% \u043e\u0442 \u0432\u044b\u0431\u043e\u0440\u043a\u0438',
                  ),
                  _TariffKpiCard(
                    title:
                        '\u041d\u0430\u0437\u043d\u0430\u0447\u0435\u043d\u043e \u0442\u0430\u0440\u0438\u0444\u043e\u0432',
                    value: assigned.toString(),
                    caption: _percentText(assigned, totalTerminals),
                    color: const Color(0xFFEAF8F0),
                  ),
                  _TariffKpiCard(
                    title:
                        '\u0411\u0435\u0437 \u0442\u0430\u0440\u0438\u0444\u0430',
                    value: withoutTariff.toString(),
                    caption: _percentText(withoutTariff, totalTerminals),
                    color: const Color(0xFFFFF8E8),
                  ),
                  _TariffKpiCard(
                    title:
                        '\u0418\u0437\u043c\u0435\u043d\u0435\u043d\u0438\u0439 \u0437\u0430 \u043f\u0435\u0440\u0438\u043e\u0434',
                    value: changes.toString(),
                    caption:
                        '\u0440\u0430\u0441\u0447\u0435\u0442 \u043f\u043e \u0442\u0435\u043a\u0443\u0449\u0438\u043c \u0434\u0430\u043d\u043d\u044b\u043c',
                  ),
                  _TariffKpiCard(
                    title:
                        '\u041d\u0430\u0447\u0438\u0441\u043b\u0435\u043d\u043e',
                    value: '${_money(totalAmount)} \u0441\u043e\u043c',
                    caption:
                        '\u043f\u043e \u0442\u0435\u043a\u0443\u0449\u0438\u043c \u0442\u0430\u0440\u0438\u0444\u0430\u043c',
                    color: const Color(0xFFEAF8F0),
                  ),
                  _TariffKpiCard(
                    title:
                        '\u0421\u0440\u0435\u0434\u043d\u044f\u044f \u0441\u0442\u043e\u0438\u043c\u043e\u0441\u0442\u044c',
                    value: '${_money(avgCost)} \u0441\u043e\u043c',
                    caption: '\u043f\u043b\u0430\u043d: 500 \u0441\u043e\u043c',
                    color: const Color(0xFFFFF8E8),
                  ),
                  _TariffKpiCard(
                    title:
                        '\u041e\u0442\u043a\u043b\u043e\u043d\u0435\u043d\u0438\u0435',
                    value: '${avgCost - 500} \u0441\u043e\u043c',
                    caption: '\u043a \u043f\u043b\u0430\u043d\u0443',
                    color: const Color(0xFFFFEEEE),
                  ),
                ],
              );
            },
          ),
          const SizedBox(height: 20),
          LayoutBuilder(
            builder: (context, constraints) {
              final wide = constraints.maxWidth >= 980;
              final cards = [
                _TariffChartCard(
                  title:
                      '\u0420\u0430\u0441\u043f\u0440\u0435\u0434\u0435\u043b\u0435\u043d\u0438\u0435 \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u043e\u0432 \u043f\u043e \u0442\u0430\u0440\u0438\u0444\u0430\u043c',
                  subtitle:
                      '\u041a\u043e\u043b-\u0432\u043e \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u043e\u0432',
                  groups: plans,
                  center: '$totalTerminals',
                  centerCaption:
                      '\u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u043e\u0432',
                ),
                _TariffChartCard(
                  title:
                      '\u041d\u0430\u0447\u0438\u0441\u043b\u0435\u043d\u0438\u044f \u043f\u043e \u0442\u0430\u0440\u0438\u0444\u0430\u043c',
                  subtitle:
                      '\u0414\u043e\u043b\u044f \u0442\u0430\u0440\u0438\u0444\u043e\u0432 \u0432 \u0441\u0443\u043c\u043c\u0435',
                  groups: _groupByAmount(rows),
                  center: _money(totalAmount),
                  centerCaption: '\u0441\u043e\u043c',
                ),
                _TariffChartCard(
                  title:
                      '\u0412\u044b\u0448\u0435/\u043d\u0438\u0436\u0435 \u0441\u0440\u0435\u0434\u043d\u0435\u0439',
                  subtitle:
                      '\u041f\u043b\u0430\u043d\u043e\u0432\u0430\u044f \u0441\u0440\u0435\u0434\u043d\u044f\u044f: 500 \u0441\u043e\u043c',
                  groups: _groupByAverage(rows),
                  center: totalTerminals.toString(),
                  centerCaption:
                      '\u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u043e\u0432',
                ),
              ];
              if (!wide) {
                return Column(
                  children: [
                    for (final card in cards) ...[
                      card,
                      const SizedBox(height: 14),
                    ],
                  ],
                );
              }
              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  for (var i = 0; i < cards.length; i++) ...[
                    Expanded(child: cards[i]),
                    if (i < cards.length - 1) const SizedBox(width: 14),
                  ],
                ],
              );
            },
          ),
          const SizedBox(height: 20),
          _TariffTopClients(rows: rows.take(10).toList()),
        ],
      ),
    );
  }
}

class _TariffRow {
  const _TariffRow({
    required this.clientId,
    required this.clientName,
    required this.city,
    required this.count,
    required this.amount,
    required this.rate,
    required this.planKey,
    required this.planLabel,
    required this.costKey,
  });

  final String clientId;
  final String clientName;
  final String city;
  final int count;
  final int amount;
  final int rate;
  final String planKey;
  final String planLabel;
  final String costKey;

  factory _TariffRow.fromClient(ClientSummary client) {
    final count = client.terminalCount;
    final rate = count == 0 ? 0 : client.requiredAmount ~/ count;
    final planKey = rate >= 1200 ? 'rent' : (rate > 0 ? 'service' : 'none');
    final costKey = rate >= 1200 ? 'high' : (rate >= 500 ? 'normal' : 'low');
    return _TariffRow(
      clientId: client.id,
      clientName: client.name.isEmpty
          ? '\u0411\u0435\u0437 \u0438\u043c\u0435\u043d\u0438'
          : client.name,
      city: client.city.isEmpty
          ? '\u0410\u0434\u0440\u0435\u0441 \u043d\u0435 \u0443\u043a\u0430\u0437\u0430\u043d'
          : client.city,
      count: count,
      amount: client.requiredAmount,
      rate: rate,
      planKey: planKey,
      planLabel: planKey == 'rent'
          ? '\u0410\u0440\u0435\u043d\u0434\u0430'
          : planKey == 'service'
          ? '\u041e\u0431\u0441\u043b\u0443\u0436\u0438\u0432\u0430\u043d\u0438\u0435'
          : '\u0411\u0435\u0437 \u0442\u0430\u0440\u0438\u0444\u0430',
      costKey: costKey,
    );
  }
}

class _TariffGroup {
  const _TariffGroup(this.label, this.value, this.color);

  final String label;
  final int value;
  final Color color;
}

class _TariffSelect extends StatelessWidget {
  const _TariffSelect({
    required this.value,
    required this.items,
    required this.onChanged,
    this.width = 220,
  });

  final String value;
  final List<DropdownMenuItem<String>> items;
  final ValueChanged<String> onChanged;
  final double width;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: width,
      child: DropdownButtonFormField<String>(
        initialValue: value,
        items: items,
        isExpanded: true,
        onChanged: (next) => onChanged(next ?? ''),
        decoration: InputDecoration(
          filled: true,
          fillColor: Colors.white,
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 14,
          ),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
        ),
      ),
    );
  }
}

class _TariffKpiCard extends StatelessWidget {
  const _TariffKpiCard({
    required this.title,
    required this.value,
    required this.caption,
    this.color,
  });

  final String title;
  final String value;
  final String caption;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: color ?? Colors.white,
        border: Border.all(color: const Color(0xFFD8E2EC)),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                color: Color(0xFF65728A),
                fontWeight: FontWeight.w800,
                height: 1.15,
              ),
            ),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(
                value,
                style: const TextStyle(
                  fontSize: 26,
                  fontWeight: FontWeight.w900,
                  height: 1.05,
                ),
              ),
            ),
            Text(
              caption,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                color: Color(0xFF65728A),
                fontWeight: FontWeight.w700,
                fontSize: 14,
                height: 1.15,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _TariffChartCard extends StatelessWidget {
  const _TariffChartCard({
    required this.title,
    required this.subtitle,
    required this.groups,
    required this.center,
    required this.centerCaption,
  });

  final String title;
  final String subtitle;
  final List<_TariffGroup> groups;
  final String center;
  final String centerCaption;

  @override
  Widget build(BuildContext context) {
    final total = groups.fold<int>(0, (sum, group) => sum + group.value);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: const Color(0xFFD8E2EC)),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900),
            ),
            const SizedBox(height: 6),
            Text(subtitle, style: const TextStyle(color: Color(0xFF65728A))),
            const SizedBox(height: 18),
            LayoutBuilder(
              builder: (context, constraints) {
                final compact = constraints.maxWidth < 420;
                final chart = _TariffDonut(
                  groups: groups,
                  center: center,
                  centerCaption: centerCaption,
                );
                final legend = _TariffLegend(groups: groups, total: total);
                if (compact) {
                  return Column(
                    children: [chart, const SizedBox(height: 16), legend],
                  );
                }
                return Row(
                  children: [
                    SizedBox(width: 190, height: 190, child: chart),
                    const SizedBox(width: 18),
                    Expanded(child: legend),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

class _TariffDonut extends StatelessWidget {
  const _TariffDonut({
    required this.groups,
    required this.center,
    required this.centerCaption,
  });

  final List<_TariffGroup> groups;
  final String center;
  final String centerCaption;

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: 190,
      child: Stack(
        fit: StackFit.expand,
        children: [
          CustomPaint(painter: _TariffDonutPainter(groups)),
          Center(
            child: Padding(
              padding: const EdgeInsets.all(36),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      center,
                      style: const TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    Text(
                      centerCaption,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: Color(0xFF65728A),
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _TariffDonutPainter extends CustomPainter {
  const _TariffDonutPainter(this.groups);

  final List<_TariffGroup> groups;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final total = groups.fold<int>(0, (sum, group) => sum + group.value);
    final stroke = size.shortestSide * 0.20;
    final background = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..color = const Color(0xFFE7EEF5);
    canvas.drawArc(
      rect.deflate(stroke / 2),
      -1.5708,
      6.2832,
      false,
      background,
    );
    if (total <= 0) return;
    var start = -1.5708;
    for (final group in groups.where((group) => group.value > 0)) {
      final sweep = (group.value / total) * 6.2832;
      final paint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.butt
        ..strokeWidth = stroke
        ..color = group.color;
      canvas.drawArc(rect.deflate(stroke / 2), start, sweep, false, paint);
      start += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant _TariffDonutPainter oldDelegate) {
    return oldDelegate.groups != groups;
  }
}

class _TariffLegend extends StatelessWidget {
  const _TariffLegend({required this.groups, required this.total});

  final List<_TariffGroup> groups;
  final int total;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        for (final group in groups)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 7),
            child: Row(
              children: [
                CircleAvatar(radius: 6, backgroundColor: group.color),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(group.label, overflow: TextOverflow.ellipsis),
                ),
                const SizedBox(width: 8),
                Text(
                  _money(group.value),
                  style: const TextStyle(fontWeight: FontWeight.w900),
                ),
                const SizedBox(width: 8),
                Text(_percentText(group.value, total)),
              ],
            ),
          ),
      ],
    );
  }
}

class _TariffTopClients extends StatelessWidget {
  const _TariffTopClients({required this.rows});

  final List<_TariffRow> rows;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: const Color(0xFFD8E2EC)),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              '\u0422\u041e\u041f-10 \u043a\u043b\u0438\u0435\u043d\u0442\u043e\u0432 \u043f\u043e \u043d\u0430\u0447\u0438\u0441\u043b\u0435\u043d\u0438\u044f\u043c',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900),
            ),
            const SizedBox(height: 14),
            if (rows.isEmpty)
              const _EmptyState(
                text:
                    '\u0414\u043b\u044f \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u044b\u0445 \u0444\u0438\u043b\u044c\u0442\u0440\u043e\u0432 \u0434\u0430\u043d\u043d\u044b\u0445 \u043d\u0435\u0442',
              )
            else
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: DataTable(
                  columns: const [
                    DataColumn(
                      label: Text('\u041a\u043b\u0438\u0435\u043d\u0442'),
                    ),
                    DataColumn(
                      label: Text('\u0420\u0435\u0433\u0438\u043e\u043d'),
                    ),
                    DataColumn(
                      label: Text(
                        '\u0422\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u044b',
                      ),
                    ),
                    DataColumn(label: Text('\u0422\u0430\u0440\u0438\u0444')),
                    DataColumn(
                      label: Text('\u0421\u0442\u0430\u0432\u043a\u0430'),
                    ),
                    DataColumn(
                      label: Text(
                        '\u041d\u0430\u0447\u0438\u0441\u043b\u0435\u043d\u043e',
                      ),
                    ),
                  ],
                  rows: [
                    for (final row in rows)
                      DataRow(
                        cells: [
                          DataCell(Text(row.clientName)),
                          DataCell(Text(row.city)),
                          DataCell(Text(row.count.toString())),
                          DataCell(Text(row.planLabel)),
                          DataCell(
                            Text('${_money(row.rate)} \u0441\u043e\u043c'),
                          ),
                          DataCell(
                            Text('${_money(row.amount)} \u0441\u043e\u043c'),
                          ),
                        ],
                      ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

List<_TariffGroup> _groupByPlan(List<_TariffRow> rows) {
  final values = <String, int>{};
  for (final row in rows) {
    values[row.planLabel] = (values[row.planLabel] ?? 0) + row.count;
  }
  return [
    _TariffGroup(
      '\u0410\u0440\u0435\u043d\u0434\u0430',
      values['\u0410\u0440\u0435\u043d\u0434\u0430'] ?? 0,
      const Color(0xFF3B82F6),
    ),
    _TariffGroup(
      '\u041e\u0431\u0441\u043b\u0443\u0436\u0438\u0432\u0430\u043d\u0438\u0435',
      values['\u041e\u0431\u0441\u043b\u0443\u0436\u0438\u0432\u0430\u043d\u0438\u0435'] ??
          0,
      const Color(0xFF19A856),
    ),
    _TariffGroup(
      '\u0411\u0435\u0437 \u0442\u0430\u0440\u0438\u0444\u0430',
      values['\u0411\u0435\u0437 \u0442\u0430\u0440\u0438\u0444\u0430'] ?? 0,
      const Color(0xFFF3C300),
    ),
  ];
}

List<_TariffGroup> _groupByAmount(List<_TariffRow> rows) {
  var rent = 0;
  var service = 0;
  var none = 0;
  for (final row in rows) {
    if (row.planKey == 'rent') {
      rent += row.amount;
    } else if (row.planKey == 'service') {
      service += row.amount;
    } else {
      none += row.amount;
    }
  }
  return [
    _TariffGroup(
      '\u0410\u0440\u0435\u043d\u0434\u0430',
      rent,
      const Color(0xFF3B82F6),
    ),
    _TariffGroup(
      '\u041e\u0431\u0441\u043b\u0443\u0436\u0438\u0432\u0430\u043d\u0438\u0435',
      service,
      const Color(0xFF19A856),
    ),
    _TariffGroup(
      '\u0411\u0435\u0437 \u0442\u0430\u0440\u0438\u0444\u0430',
      none,
      const Color(0xFFF3C300),
    ),
  ];
}

List<_TariffGroup> _groupByAverage(List<_TariffRow> rows) {
  var low = 0;
  var high = 0;
  for (final row in rows) {
    if (row.rate < 500) {
      low += row.count;
    } else {
      high += row.count;
    }
  }
  return [
    _TariffGroup(
      '\u041d\u0438\u0436\u0435 \u0441\u0440\u0435\u0434\u043d\u0435\u0439',
      low,
      const Color(0xFF3B82F6),
    ),
    _TariffGroup(
      '\u0412\u044b\u0448\u0435 \u0441\u0440\u0435\u0434\u043d\u0435\u0439',
      high,
      const Color(0xFF22C55E),
    ),
  ];
}

String _percentText(int value, int total) {
  if (total <= 0) return '0%';
  final percent = (value / total) * 100;
  return '${percent.toStringAsFixed(percent >= 10 ? 0 : 1)}%';
}

class _ClientsSection extends StatelessWidget {
  const _ClientsSection({
    required this.clients,
    required this.onOpenClient,
    required this.onAcceptPayment,
    required this.onQrPayment,
    required this.onSetServiceStopped,
    required this.onDeleteClient,
    required this.onShowAll,
  });

  final List<ClientSummary> clients;
  final ValueChanged<ClientSummary> onOpenClient;
  final Future<void> Function(ClientSummary client) onAcceptPayment;
  final Future<void> Function(ClientSummary client) onQrPayment;
  final Future<void> Function(ClientSummary client, bool stopped)
  onSetServiceStopped;
  final Future<void> Function(ClientSummary client) onDeleteClient;
  final VoidCallback onShowAll;

  @override
  Widget build(BuildContext context) {
    return _Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Клиенты',
            style: Theme.of(
              context,
            ).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w900),
          ),
          const SizedBox(height: 16),
          if (clients.isEmpty)
            const _EmptyState(text: 'Клиенты пока не загружены')
          else
            ...clients
                .take(8)
                .map(
                  (client) => _ClientTile(
                    client: client,
                    onTap: () => onOpenClient(client),
                    onAcceptPayment: () => onAcceptPayment(client),
                    onQrPayment: () => onQrPayment(client),
                    onSetServiceStopped: () =>
                        onSetServiceStopped(client, !client.serviceStopped),
                    onDeleteClient: () => onDeleteClient(client),
                  ),
                ),
          if (clients.length > 8) ...[
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton(
                onPressed: onShowAll,
                child: Text('Показать всех (${clients.length})'),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

Future<ClientFormData?> showClientFormDialog({
  required BuildContext context,
  required List<VendotekOrg> orgs,
  ClientFormData? initial,
}) {
  return showDialog<ClientFormData>(
    context: context,
    builder: (context) => _ClientFormDialog(orgs: orgs, initial: initial),
  );
}

class _ClientFormDialog extends StatefulWidget {
  const _ClientFormDialog({required this.orgs, this.initial});

  final List<VendotekOrg> orgs;
  final ClientFormData? initial;

  @override
  State<_ClientFormDialog> createState() => _ClientFormDialogState();
}

class _ClientFormDialogState extends State<_ClientFormDialog> {
  late final TextEditingController _contract;
  late final TextEditingController _inn;
  late final TextEditingController _name;
  late final TextEditingController _ownerPhone;
  late final TextEditingController _extraPhone;
  late final TextEditingController _clientEmail;
  late final TextEditingController _search;
  String _selectedTms = '';
  String? _error;

  @override
  void initState() {
    super.initState();
    final initial = widget.initial;
    _contract = TextEditingController(text: initial?.contractNumber ?? '');
    _inn = TextEditingController(text: initial?.inn ?? '');
    _name = TextEditingController(text: initial?.name ?? '');
    _ownerPhone = TextEditingController(text: initial?.ownerPhone ?? '');
    _extraPhone = TextEditingController(text: initial?.extraPhone ?? '');
    _clientEmail = TextEditingController(text: initial?.clientEmail ?? '');
    _search = TextEditingController();
    _selectedTms = initial?.tms ?? '';
  }

  @override
  void dispose() {
    _contract.dispose();
    _inn.dispose();
    _name.dispose();
    _ownerPhone.dispose();
    _extraPhone.dispose();
    _clientEmail.dispose();
    _search.dispose();
    super.dispose();
  }

  void _save() {
    final data = ClientFormData(
      contractNumber: _contract.text.trim(),
      inn: _inn.text.trim(),
      name: _name.text.trim(),
      tms: _selectedTms.trim(),
      clientEmail: _clientEmail.text.trim(),
      ownerPhone: _ownerPhone.text.trim(),
      extraPhone: _extraPhone.text.trim(),
    );
    if (data.inn.isEmpty || data.name.isEmpty || data.tms.isEmpty) {
      setState(() {
        _error = 'Заполните ИНН, наименование и привязку к TMS';
      });
      return;
    }
    Navigator.of(context).pop(data);
  }

  @override
  Widget build(BuildContext context) {
    final query = _search.text.trim().toLowerCase();
    final filtered = query.isEmpty
        ? widget.orgs
        : widget.orgs.where((org) {
            final haystack = '${org.id} ${org.name} ${org.legalName}'
                .toLowerCase();
            return haystack.contains(query);
          }).toList();
    final selectedOrg = widget.orgs
        .where((org) => org.id == _selectedTms)
        .cast<VendotekOrg?>()
        .firstOrNull;

    return Dialog(
      insetPadding: const EdgeInsets.all(24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 860),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                widget.initial == null ? 'Новый клиент' : 'Изменить клиента',
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w900,
                ),
              ),
              const SizedBox(height: 20),
              Wrap(
                spacing: 14,
                runSpacing: 14,
                children: [
                  SizedBox(
                    width: 250,
                    child: TextField(
                      controller: _contract,
                      decoration: const InputDecoration(
                        labelText: 'Номер договора',
                      ),
                    ),
                  ),
                  SizedBox(
                    width: 250,
                    child: TextField(
                      controller: _inn,
                      decoration: const InputDecoration(labelText: 'ИНН'),
                    ),
                  ),
                  SizedBox(
                    width: 250,
                    child: TextField(
                      controller: _ownerPhone,
                      decoration: const InputDecoration(
                        labelText: 'Телефон владельца',
                      ),
                    ),
                  ),
                  SizedBox(
                    width: 250,
                    child: TextField(
                      controller: _extraPhone,
                      decoration: const InputDecoration(
                        labelText: 'Доп. номер',
                      ),
                    ),
                  ),
                  SizedBox(
                    width: 250,
                    child: TextField(
                      controller: _clientEmail,
                      keyboardType: TextInputType.emailAddress,
                      decoration: const InputDecoration(
                        labelText: 'Email клиента для входа',
                        hintText: 'name@example.com',
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _name,
                decoration: const InputDecoration(labelText: 'Наименование'),
              ),
              const SizedBox(height: 18),
              TextField(
                controller: _search,
                onChanged: (_) => setState(() {}),
                decoration: const InputDecoration(
                  prefixIcon: Icon(Icons.search),
                  labelText: 'Поиск Vendotek / TMS',
                  hintText: 'Введите название или код TMS',
                ),
              ),
              const SizedBox(height: 10),
              Container(
                constraints: const BoxConstraints(maxHeight: 260),
                decoration: BoxDecoration(
                  border: Border.all(color: const Color(0xFFD8E2EC)),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: filtered.isEmpty
                    ? const _EmptyState(text: 'TMS не найден')
                    : ListView.separated(
                        shrinkWrap: true,
                        itemCount: filtered.length,
                        separatorBuilder: (_, _) => const Divider(height: 1),
                        itemBuilder: (context, index) {
                          final org = filtered[index];
                          final selected = org.id == _selectedTms;
                          return ListTile(
                            selected: selected,
                            leading: Icon(
                              selected
                                  ? Icons.radio_button_checked
                                  : Icons.radio_button_off,
                            ),
                            title: Text(org.name),
                            subtitle: Text(
                              '${org.id}${org.legalName.isEmpty ? '' : ' · ${org.legalName}'}',
                            ),
                            onTap: () => setState(() => _selectedTms = org.id),
                          );
                        },
                      ),
              ),
              if (selectedOrg != null) ...[
                const SizedBox(height: 10),
                Chip(
                  avatar: const Icon(Icons.link, size: 18),
                  label: Text(
                    'Выбрано: ${selectedOrg.label} (${selectedOrg.id})',
                  ),
                ),
              ],
              if (_error != null) ...[
                const SizedBox(height: 12),
                _ErrorBanner(error: _error!),
              ],
              const SizedBox(height: 22),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  FilledButton.tonal(
                    onPressed: () => Navigator.of(context).pop(),
                    child: const Text('Отмена'),
                  ),
                  const SizedBox(width: 12),
                  FilledButton.icon(
                    onPressed: _save,
                    icon: const Icon(Icons.save_outlined),
                    label: const Text('Сохранить'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

extension _FirstOrNull<T> on Iterable<T> {
  T? get firstOrNull => isEmpty ? null : first;
}

Future<bool?> showConfirmDialog({
  required BuildContext context,
  required String title,
  required String message,
}) {
  return showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(title),
      content: Text(message),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          child: const Text('Отмена'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(true),
          child: const Text('Подтвердить'),
        ),
      ],
    ),
  );
}

Future<void> showQrPaymentDialog({
  required BuildContext context,
  required ClientSummary client,
  required CrmApi api,
  required Future<void> Function() onPaid,
}) {
  return showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (context) =>
        _QrPaymentDialog(client: client, api: api, onPaid: onPaid),
  );
}

class _SyncBanner extends StatelessWidget {
  const _SyncBanner({
    required this.text,
    this.isError = false,
    this.isSuccess = false,
  });

  final String text;
  final bool isError;
  final bool isSuccess;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: isError
            ? const Color(0xFFFFECEC)
            : isSuccess
            ? const Color(0xFFE8F7EE)
            : const Color(0xFFEFF8F6),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        text,
        textAlign: TextAlign.center,
        style: TextStyle(
          color: isError
              ? const Color(0xFFB42318)
              : isSuccess
              ? const Color(0xFF117A3D)
              : const Color(0xFF0F6E65),
          fontWeight: isError || isSuccess
              ? FontWeight.w800
              : FontWeight.normal,
        ),
      ),
    );
  }
}

class _QrPaymentDialog extends StatefulWidget {
  const _QrPaymentDialog({
    required this.client,
    required this.api,
    required this.onPaid,
  });

  final ClientSummary client;
  final CrmApi api;
  final Future<void> Function() onPaid;

  @override
  State<_QrPaymentDialog> createState() => _QrPaymentDialogState();
}

class _QrPaymentDialogState extends State<_QrPaymentDialog> {
  QrPayment? _payment;
  String? _error;
  String _status = 'Создаем QR...';
  bool _paid = false;
  bool _checking = false;
  bool _statusIsError = false;
  bool _statusIsSuccess = false;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _create();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _create() async {
    try {
      final payment = await widget.api.createQrPayment(widget.client.id);
      if (!mounted) return;
      setState(() {
        _payment = payment;
        _status = _statusText(payment);
        _statusIsError = payment.isFailure || payment.statusError.isNotEmpty;
      });
      if (payment.isSuccess) {
        await _markPaid();
      } else if (payment.isFailure) {
        _markFailed(payment);
      } else {
        _timer = Timer.periodic(const Duration(seconds: 5), (_) => _check());
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _status = 'QR не создан';
        _statusIsError = true;
      });
    }
  }

  Future<void> _check() async {
    final current = _payment;
    if (current == null ||
        current.id.isEmpty ||
        _paid ||
        _checking ||
        current.isFailure) {
      return;
    }
    _checking = true;
    try {
      final payment = await widget.api.qrPaymentStatus(current.id);
      if (!mounted) return;
      setState(() {
        _payment = payment;
        _status = _statusText(payment);
        _statusIsError = payment.isFailure || payment.statusError.isNotEmpty;
      });
      if (payment.isSuccess) {
        await _markPaid();
      } else if (payment.isFailure) {
        _markFailed(payment);
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _status = 'Не удалось проверить оплату: $error';
        _statusIsError = true;
      });
    } finally {
      _checking = false;
    }
  }

  Future<void> _markPaid() async {
    if (_paid) return;
    _paid = true;
    _timer?.cancel();
    setState(() {
      _status = 'Оплата успешно, спасибо!';
      _statusIsError = false;
      _statusIsSuccess = true;
    });
    await widget.onPaid();
  }

  void _markFailed(QrPayment payment) {
    _timer?.cancel();
    final reason = payment.statusError.trim().isNotEmpty
        ? payment.statusError.trim()
        : payment.statusName.trim().isNotEmpty
        ? payment.statusName.trim()
        : 'платеж отклонен';
    setState(() {
      _status = 'Оплата не выполнена: $reason. Создайте новый QR и повторите.';
      _statusIsError = true;
      _statusIsSuccess = false;
    });
  }

  String _statusText(QrPayment payment) {
    if (payment.statusError.trim().isNotEmpty) {
      return 'Ошибка проверки оплаты: ${payment.statusError.trim()}';
    }
    final status = payment.statusName.isNotEmpty
        ? payment.statusName
        : payment.status.toString();
    if (payment.status == 10 || payment.status == 20) {
      return 'Ожидаем оплату. Статус проверяется автоматически.';
    }
    return 'Статус BePay: $status';
  }

  Widget _qrContent(QrPayment payment) {
    if (payment.qrCode.isNotEmpty) {
      try {
        return Image.memory(
          base64Decode(payment.qrCode),
          width: 280,
          height: 280,
          fit: BoxFit.contain,
        );
      } catch (_) {
        return const _EmptyState(
          text: 'QR получен, но картинку не удалось прочитать',
        );
      }
    }
    if (payment.uri.isNotEmpty) {
      return QrImageView(
        data: payment.uri,
        version: QrVersions.auto,
        size: 280,
        padding: const EdgeInsets.all(14),
        backgroundColor: Colors.white,
        semanticsLabel: 'QR-код для оплаты',
        errorStateBuilder: (context, error) => const _EmptyState(
          text: 'QR получен, но код не удалось сформировать',
        ),
      );
    }
    return const _EmptyState(
      text: 'BePay принял запрос, но QR-картинку пока не вернул',
    );
  }

  @override
  Widget build(BuildContext context) {
    final payment = _payment;
    return Dialog(
      insetPadding: const EdgeInsets.all(24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 620),
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'Оплата по QR',
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w900,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                '${widget.client.name}: к оплате ${_money(widget.client.balance)} сом',
                textAlign: TextAlign.center,
                style: const TextStyle(color: Color(0xFF65728A)),
              ),
              const SizedBox(height: 20),
              DecoratedBox(
                decoration: BoxDecoration(
                  color: const Color(0xFFF6F8FB),
                  borderRadius: BorderRadius.circular(18),
                ),
                child: SizedBox(
                  width: double.infinity,
                  height: 330,
                  child: Center(
                    child: _paid
                        ? const Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.check_circle_rounded,
                                color: Color(0xFF19A856),
                                size: 104,
                              ),
                              SizedBox(height: 14),
                              Text(
                                'Оплата подтверждена',
                                style: TextStyle(
                                  color: Color(0xFF117A3D),
                                  fontSize: 20,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                            ],
                          )
                        : _error != null
                        ? _ErrorBanner(error: _error!)
                        : payment == null
                        ? const CircularProgressIndicator()
                        : _qrContent(payment),
                  ),
                ),
              ),
              if (payment?.providers.isNotEmpty == true) ...[
                const SizedBox(height: 14),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  alignment: WrapAlignment.center,
                  children: payment!.providers
                      .map((provider) => Chip(label: Text(provider.name)))
                      .toList(),
                ),
              ],
              const SizedBox(height: 14),
              _SyncBanner(
                text: _status,
                isError: _statusIsError,
                isSuccess: _statusIsSuccess,
              ),
              const SizedBox(height: 18),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  FilledButton.tonal(
                    onPressed: () => Navigator.of(context).pop(),
                    child: const Text('Закрыть'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ClientsPage extends StatefulWidget {
  const _ClientsPage({
    required this.clients,
    required this.onOpenClient,
    required this.onAcceptPayment,
    required this.onQrPayment,
    required this.onSetServiceStopped,
    required this.onDeleteClient,
    required this.vendotekOrgs,
    required this.vendotekOrgsLoading,
    required this.onLoadVendotekOrgs,
    required this.onCreateClient,
    required this.onUpdateClient,
  });

  final List<ClientSummary> clients;
  final ValueChanged<ClientSummary> onOpenClient;
  final Future<void> Function(ClientSummary client) onAcceptPayment;
  final Future<void> Function(ClientSummary client) onQrPayment;
  final Future<void> Function(ClientSummary client, bool stopped)
  onSetServiceStopped;
  final Future<void> Function(ClientSummary client) onDeleteClient;
  final List<VendotekOrg>? vendotekOrgs;
  final bool vendotekOrgsLoading;
  final Future<List<VendotekOrg>> Function({bool refresh}) onLoadVendotekOrgs;
  final Future<void> Function(ClientFormData data) onCreateClient;
  final Future<void> Function(ClientSummary client, ClientFormData data)
  onUpdateClient;

  @override
  State<_ClientsPage> createState() => _ClientsPageState();
}

class _ClientsPageState extends State<_ClientsPage> {
  final _search = TextEditingController();
  bool _savingClient = false;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _openCreateClientDialog() async {
    if (_savingClient) return;
    try {
      final orgs = await widget.onLoadVendotekOrgs();
      if (!mounted) return;
      final data = await showClientFormDialog(context: context, orgs: orgs);
      if (data == null) return;
      setState(() => _savingClient = true);
      await widget.onCreateClient(data);
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Клиент сохранен')));
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error.toString())));
    } finally {
      if (mounted) setState(() => _savingClient = false);
    }
  }

  Future<void> _openEditClientDialog(ClientSummary client) async {
    if (_savingClient) return;
    try {
      final orgs = await widget.onLoadVendotekOrgs();
      if (!mounted) return;
      final data = await showClientFormDialog(
        context: context,
        orgs: orgs,
        initial: ClientFormData.fromSummary(client),
      );
      if (data == null) return;
      setState(() => _savingClient = true);
      await widget.onUpdateClient(client, data);
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Клиент обновлен')));
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error.toString())));
    } finally {
      if (mounted) setState(() => _savingClient = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final query = _search.text.trim().toLowerCase();
    final clients = query.isEmpty
        ? widget.clients
        : widget.clients.where((client) {
            final haystack =
                '${client.name} ${client.tms} ${client.city} ${client.clientEmail}'
                    .toLowerCase();
            return haystack.contains(query);
          }).toList();
    return _Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 16,
            runSpacing: 12,
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                'Клиенты и оплаты',
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w900,
                ),
              ),
              FilledButton.icon(
                onPressed: _savingClient || widget.vendotekOrgsLoading
                    ? null
                    : _openCreateClientDialog,
                icon: const Icon(Icons.person_add_alt_1),
                label: Text(
                  widget.vendotekOrgsLoading
                      ? 'Загрузка TMS'
                      : 'Добавить клиента',
                ),
              ),
              SizedBox(
                width: 360,
                child: TextField(
                  controller: _search,
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(
                    prefixIcon: Icon(Icons.search),
                    hintText: 'Поиск по клиенту, TMS или городу',
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 18),
          if (clients.isEmpty)
            const _EmptyState(text: 'Клиенты по этому поиску не найдены')
          else
            ...clients.map(
              (client) => _ClientTile(
                client: client,
                onTap: () => widget.onOpenClient(client),
                onAcceptPayment: () => widget.onAcceptPayment(client),
                onQrPayment: () => widget.onQrPayment(client),
                onSetServiceStopped: () =>
                    widget.onSetServiceStopped(client, !client.serviceStopped),
                onDeleteClient: () => widget.onDeleteClient(client),
                onEditClient: () => _openEditClientDialog(client),
              ),
            ),
        ],
      ),
    );
  }
}

class _ClientTile extends StatelessWidget {
  const _ClientTile({
    required this.client,
    required this.onTap,
    required this.onAcceptPayment,
    required this.onQrPayment,
    required this.onSetServiceStopped,
    required this.onDeleteClient,
    this.onEditClient,
  });

  final ClientSummary client;
  final VoidCallback onTap;
  final VoidCallback onAcceptPayment;
  final VoidCallback onQrPayment;
  final VoidCallback onSetServiceStopped;
  final VoidCallback onDeleteClient;
  final VoidCallback? onEditClient;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: client.serviceStopped ? const Color(0xFFE5E7EB) : Colors.white,
          border: Border.all(color: const Color(0xFFD8E2EC)),
          borderRadius: BorderRadius.circular(16),
        ),
        child: LayoutBuilder(
          builder: (context, constraints) {
            final compact = constraints.maxWidth < 720;
            final info = Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  client.name,
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w900,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'TMS ${client.tms}${client.city.isEmpty ? '' : ' · ${client.city}'}',
                  style: const TextStyle(color: Color(0xFF65728A)),
                ),
                if (client.serviceStopped) ...[
                  const SizedBox(height: 8),
                  const Chip(
                    label: Text('Снят с обслуживания'),
                    backgroundColor: Color(0xFFD1D5DB),
                  ),
                ],
              ],
            );
            final amounts = Wrap(
              spacing: 12,
              runSpacing: 8,
              children: [
                _SmallStat(
                  label: 'Терминалы',
                  value: client.terminalCount.toString(),
                ),
                _SmallStat(
                  label: 'К оплате',
                  value: '${_money(client.requiredAmount)} сом',
                ),
                _SmallStat(
                  label: 'Оплачено',
                  value: '${_money(client.paidAmount)} сом',
                ),
                Chip(
                  label: Text(
                    client.isPaid
                        ? 'Оплачено'
                        : 'Долг ${_money(client.balance)} сом',
                  ),
                  backgroundColor: client.isPaid
                      ? const Color(0xFFE5F7EC)
                      : const Color(0xFFFFEBEC),
                ),
              ],
            );
            final actions = Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.tonalIcon(
                  onPressed: client.serviceStopped ? null : onAcceptPayment,
                  icon: const Icon(Icons.payments_outlined),
                  label: const Text('Принять оплату'),
                ),
                FilledButton.tonalIcon(
                  onPressed: onTap,
                  icon: const Icon(Icons.open_in_new),
                  label: const Text('Открыть'),
                ),
              ],
            );
            final menu = _ClientOverflowMenu(
              client: client,
              onQrPayment: onQrPayment,
              onSetServiceStopped: onSetServiceStopped,
              onDeleteClient: onDeleteClient,
              onEditClient: onEditClient,
            );
            if (compact) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: info),
                      menu,
                    ],
                  ),
                  const SizedBox(height: 12),
                  amounts,
                  const SizedBox(height: 12),
                  actions,
                ],
              );
            }
            return Row(
              children: [
                Expanded(child: info),
                Expanded(child: amounts),
                const SizedBox(width: 12),
                actions,
                const SizedBox(width: 8),
                menu,
              ],
            );
          },
        ),
      ),
    );
  }
}

class _ClientDetailSection extends StatelessWidget {
  const _ClientDetailSection({
    required this.summary,
    required this.detail,
    required this.loading,
    required this.error,
    required this.isAdmin,
    required this.canEditServicePrice,
    required this.onBack,
    required this.onReload,
    required this.onSetTerminalBilling,
    required this.onOpenClientReport,
    required this.onOpenClientTransactions,
    required this.onOpenTerminalTransactions,
    required this.onOpenTerminalDocuments,
    required this.onDisableTerminalPayments,
    required this.onLoadClientReport,
    required this.onLoadVendotekOrgs,
    required this.onUpdateClient,
  });

  final ClientSummary summary;
  final ClientDetail? detail;
  final bool loading;
  final String? error;
  final bool isAdmin;
  final bool canEditServicePrice;
  final VoidCallback onBack;
  final VoidCallback onReload;
  final Future<void> Function(
    TerminalSummary terminal,
    String mode,
    int? customRate,
  )
  onSetTerminalBilling;
  final Future<void> Function() onOpenClientReport;
  final Future<void> Function() onOpenClientTransactions;
  final Future<void> Function(TerminalSummary terminal)
  onOpenTerminalTransactions;
  final Future<void> Function(TerminalSummary terminal) onOpenTerminalDocuments;
  final Future<void> Function(TerminalSummary terminal)
  onDisableTerminalPayments;
  final Future<ClientReportPayload> Function(DateTime month) onLoadClientReport;
  final Future<List<VendotekOrg>> Function({bool refresh}) onLoadVendotekOrgs;
  final Future<void> Function(ClientFormData data) onUpdateClient;

  @override
  Widget build(BuildContext context) {
    final client = detail?.client;
    final terminals = detail?.terminals.isNotEmpty == true
        ? detail!.terminals
        : summary.terminals;
    final terminalCount = math.max(
      terminals.length,
      client?.terminalCount ?? summary.terminalCount,
    );
    return _Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 12,
            runSpacing: 10,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              if (isAdmin)
                FilledButton.tonalIcon(
                  onPressed: onBack,
                  icon: const Icon(Icons.arrow_back),
                  label: const Text('Назад к клиентам'),
                ),
              IconButton.filledTonal(
                onPressed: loading && detail == null ? null : onReload,
                icon: const Icon(Icons.refresh),
                tooltip: 'Обновить карточку',
              ),
              if (client != null && isAdmin)
                FilledButton.tonalIcon(
                  onPressed: () async {
                    final orgs = await onLoadVendotekOrgs();
                    if (!context.mounted) return;
                    final data = await showClientFormDialog(
                      context: context,
                      orgs: orgs,
                      initial: ClientFormData.fromProfile(client),
                    );
                    if (data != null) await onUpdateClient(data);
                  },
                  icon: const Icon(Icons.edit_outlined),
                  label: const Text('Изменить'),
                ),
            ],
          ),
          const SizedBox(height: 18),
          Text(
            client?.name.isNotEmpty == true ? client!.name : summary.name,
            style: Theme.of(
              context,
            ).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w900),
          ),
          const SizedBox(height: 8),
          Text(
            [
              if ((client?.inn ?? '').isNotEmpty) 'ИНН ${client!.inn}',
              'TMS ${(client?.tms ?? summary.tms).isEmpty ? '-' : client?.tms ?? summary.tms}',
              if ((client?.loginName ?? '').isNotEmpty)
                'ЛК TMS ${client!.loginName}',
              '$terminalCount терминал(ов)',
            ].join(' · '),
            style: const TextStyle(color: Color(0xFF65728A)),
          ),
          const SizedBox(height: 18),
          if (error != null) _ErrorBanner(error: error!),
          if (client != null) ...[
            _ClientProfileCard(client: client),
            const SizedBox(height: 18),
            _ClientDetailActions(
              onOpenReport: onOpenClientReport,
              onOpenTransactions: onOpenClientTransactions,
            ),
            const SizedBox(height: 18),
          ],
          Row(
            children: [
              Text(
                'Терминалы',
                style: Theme.of(
                  context,
                ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w900),
              ),
              const SizedBox(width: 10),
              Chip(
                label: Text('$terminalCount терминал(ов)'),
                backgroundColor: const Color(0xFFE5F4F1),
                labelStyle: const TextStyle(
                  color: _payterTealDark,
                  fontWeight: FontWeight.w800,
                ),
              ),
              if (loading && detail != null) ...[
                const SizedBox(width: 10),
                const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2.4),
                ),
              ],
            ],
          ),
          const SizedBox(height: 12),
          if (loading && detail == null && terminals.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 12),
              child: Text(
                'Загружаем список терминалов...',
                style: TextStyle(
                  color: Color(0xFF65728A),
                  fontWeight: FontWeight.w800,
                ),
              ),
            )
          else if (terminals.isEmpty)
            const _EmptyState(text: 'У клиента пока нет терминалов')
          else
            _ClientTerminalList(
              key: ValueKey('terminals-${summary.id}-${terminals.length}'),
              terminals: terminals,
              isAdmin: isAdmin,
              canEditServicePrice: canEditServicePrice,
              onSetBilling: onSetTerminalBilling,
              onOpenTransactions: onOpenTerminalTransactions,
              onOpenDocuments: onOpenTerminalDocuments,
              onDisablePayments: onDisableTerminalPayments,
            ),
          if (isAdmin) ...[
            const SizedBox(height: 28),
            _ClientReportPanel(onLoadReport: onLoadClientReport),
          ],
        ],
      ),
    );
  }
}

class _ClientTerminalList extends StatefulWidget {
  const _ClientTerminalList({
    super.key,
    required this.terminals,
    required this.isAdmin,
    required this.canEditServicePrice,
    required this.onSetBilling,
    required this.onOpenTransactions,
    required this.onOpenDocuments,
    required this.onDisablePayments,
  });

  final List<TerminalSummary> terminals;
  final bool isAdmin;
  final bool canEditServicePrice;
  final Future<void> Function(
    TerminalSummary terminal,
    String mode,
    int? customRate,
  )
  onSetBilling;
  final Future<void> Function(TerminalSummary terminal) onOpenTransactions;
  final Future<void> Function(TerminalSummary terminal) onOpenDocuments;
  final Future<void> Function(TerminalSummary terminal) onDisablePayments;

  @override
  State<_ClientTerminalList> createState() => _ClientTerminalListState();
}

class _ClientTerminalListState extends State<_ClientTerminalList> {
  static const int _initialVisible = 30;
  static const int _pageSize = 30;

  int _visibleCount = _initialVisible;

  @override
  void didUpdateWidget(covariant _ClientTerminalList oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.terminals != widget.terminals) {
      _visibleCount = _initialVisible;
    }
  }

  @override
  Widget build(BuildContext context) {
    final visibleCount = _visibleCount.clamp(0, widget.terminals.length);
    final remaining = widget.terminals.length - visibleCount;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ...widget.terminals
            .take(visibleCount)
            .map(
              (terminal) => _TerminalRowTile(
                key: ValueKey(
                  'terminal-${terminal.id}-${terminal.serialNumber}-${terminal.tid}',
                ),
                terminal: terminal,
                isAdmin: widget.isAdmin,
                canEditServicePrice: widget.canEditServicePrice,
                onSetBilling: widget.onSetBilling,
                onOpenTransactions: widget.onOpenTransactions,
                onOpenDocuments: widget.onOpenDocuments,
                onDisablePayments: widget.onDisablePayments,
              ),
            ),
        if (remaining > 0) ...[
          const SizedBox(height: 12),
          Center(
            child: FilledButton.tonalIcon(
              onPressed: () {
                setState(() {
                  _visibleCount = (_visibleCount + _pageSize).clamp(
                    0,
                    widget.terminals.length,
                  );
                });
              },
              icon: const Icon(Icons.expand_more),
              label: Text('Показать ещё $remaining'),
            ),
          ),
        ],
      ],
    );
  }
}

class _TerminalRowTile extends StatelessWidget {
  const _TerminalRowTile({
    super.key,
    required this.terminal,
    required this.isAdmin,
    required this.canEditServicePrice,
    required this.onSetBilling,
    required this.onOpenTransactions,
    required this.onOpenDocuments,
    required this.onDisablePayments,
  });

  final TerminalSummary terminal;
  final bool isAdmin;
  final bool canEditServicePrice;
  final Future<void> Function(
    TerminalSummary terminal,
    String mode,
    int? customRate,
  )
  onSetBilling;
  final Future<void> Function(TerminalSummary terminal) onOpenTransactions;
  final Future<void> Function(TerminalSummary terminal) onOpenDocuments;
  final Future<void> Function(TerminalSummary terminal) onDisablePayments;

  @override
  Widget build(BuildContext context) {
    final terminalName = terminal.address.trim().isEmpty
        ? 'Терминал ${terminal.displayTitle}'
        : terminal.address.trim();
    final serial = terminal.serialNumber.trim().isEmpty
        ? '-'
        : terminal.serialNumber.trim();
    final tid = terminal.tid.trim().isEmpty
        ? terminal.displayTitle
        : terminal.tid.trim();
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: const Color(0xFFD8E2EC)),
        borderRadius: BorderRadius.circular(16),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final compact = constraints.maxWidth < 780;
          final info = Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 10,
                runSpacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(
                    'Терминал ${terminal.displayTitle}',
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                  Chip(
                    label: Text(terminal.statusLabel),
                    labelStyle: TextStyle(
                      color: terminal.statusColor,
                      fontWeight: FontWeight.w800,
                    ),
                    backgroundColor: terminal.statusColor.withAlpha(22),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                terminalName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  color: Color(0xFF65728A),
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'Серийный номер: $serial',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: Color(0xFF65728A)),
              ),
            ],
          );
          final stats = Wrap(
            spacing: 12,
            runSpacing: 8,
            children: [
              _SmallStat(label: 'TID', value: tid),
              _SmallStat(label: 'Серийный номер', value: serial),
              _SmallStat(label: 'Тариф', value: '${_money(terminal.rate)} сом'),
              _SmallStat(
                label: 'Документы',
                value: terminal.documentCount.toString(),
              ),
            ],
          );
          final actions = Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              FilledButton.tonalIcon(
                onPressed: () => onOpenTransactions(terminal),
                icon: const Icon(Icons.receipt_long_outlined),
                label: const Text('Транзакции'),
              ),
              FilledButton.tonalIcon(
                onPressed: () => onOpenDocuments(terminal),
                icon: const Icon(Icons.description_outlined),
                label: const Text('Документы'),
              ),
              if (isAdmin)
                IconButton.filledTonal(
                  onPressed: () => onDisablePayments(terminal),
                  icon: const Icon(Icons.power_settings_new_outlined),
                  tooltip: 'Отключить платежный терминал',
                ),
            ],
          );
          final priceEditor = _TerminalServicePriceEditor(
            terminal: terminal,
            onSetBilling: onSetBilling,
          );

          if (compact) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                info,
                const SizedBox(height: 12),
                stats,
                const SizedBox(height: 12),
                actions,
                if (canEditServicePrice) ...[
                  const SizedBox(height: 16),
                  priceEditor,
                ],
              ],
            );
          }

          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(flex: 3, child: info),
                  Expanded(flex: 3, child: stats),
                  const SizedBox(width: 12),
                  actions,
                ],
              ),
              if (canEditServicePrice) ...[
                const SizedBox(height: 16),
                priceEditor,
              ],
            ],
          );
        },
      ),
    );
  }
}

class _TerminalServicePriceEditor extends StatefulWidget {
  const _TerminalServicePriceEditor({
    required this.terminal,
    required this.onSetBilling,
  });

  final TerminalSummary terminal;
  final Future<void> Function(
    TerminalSummary terminal,
    String mode,
    int? customRate,
  )
  onSetBilling;

  @override
  State<_TerminalServicePriceEditor> createState() =>
      _TerminalServicePriceEditorState();
}

class _TerminalServicePriceEditorState
    extends State<_TerminalServicePriceEditor> {
  static const int _customPrice = -1;
  bool _saving = false;

  int get _selectedPrice {
    if (widget.terminal.rate == 450 || widget.terminal.rate == 1200) {
      return widget.terminal.rate;
    }
    return _customPrice;
  }

  Future<void> _selectPrice(int price) async {
    if (_saving) return;
    if (price == _customPrice) {
      await _setCustomPrice();
      return;
    }
    if (price == widget.terminal.rate) return;

    setState(() => _saving = true);
    try {
      await widget.onSetBilling(
        widget.terminal,
        price == 1200 ? 'rental' : 'service',
        null,
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _setCustomPrice() async {
    final currentRate = _selectedPrice == _customPrice
        ? widget.terminal.rate.toString()
        : '';
    final controller = TextEditingController(text: currentRate);
    String? validationError;
    final result = await showDialog<int>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Свободная цена обслуживания'),
          content: TextField(
            controller: controller,
            autofocus: true,
            keyboardType: TextInputType.number,
            decoration: InputDecoration(
              labelText: 'Сумма в сомах за месяц',
              hintText: 'Введите сумму',
              errorText: validationError,
            ),
            onSubmitted: (_) {
              final amount = int.tryParse(controller.text.trim());
              if (amount == null || amount <= 0) {
                setDialogState(
                  () => validationError = 'Введите сумму больше нуля',
                );
                return;
              }
              Navigator.of(dialogContext).pop(amount);
            },
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('Отмена'),
            ),
            FilledButton(
              onPressed: () {
                final amount = int.tryParse(controller.text.trim());
                if (amount == null || amount <= 0) {
                  setDialogState(
                    () => validationError = 'Введите сумму больше нуля',
                  );
                  return;
                }
                Navigator.of(dialogContext).pop(amount);
              },
              child: const Text('Сохранить'),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
    if (result == null || !mounted) return;

    setState(() => _saving = true);
    try {
      await widget.onSetBilling(widget.terminal, 'service', result);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FBFD),
        border: Border.all(color: const Color(0xFFD8E2EC)),
        borderRadius: BorderRadius.circular(8),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final compact = constraints.maxWidth < 560;
          final selector = compact
              ? DropdownButtonFormField<int>(
                  initialValue: _selectedPrice,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'Тариф',
                    prefixIcon: Icon(Icons.payments_outlined),
                  ),
                  items: const [
                    DropdownMenuItem(value: 450, child: Text('450 сом')),
                    DropdownMenuItem(value: 1200, child: Text('1200 сом')),
                    DropdownMenuItem(
                      value: _customPrice,
                      child: Text('Свободная цена'),
                    ),
                  ],
                  onChanged: _saving
                      ? null
                      : (price) {
                          if (price != null) _selectPrice(price);
                        },
                )
              : SegmentedButton<int>(
                  segments: const [
                    ButtonSegment<int>(value: 450, label: Text('450 сом')),
                    ButtonSegment<int>(value: 1200, label: Text('1200 сом')),
                    ButtonSegment<int>(
                      value: _customPrice,
                      icon: Icon(Icons.edit_outlined),
                      label: Text('Свободная цена'),
                    ),
                  ],
                  selected: {_selectedPrice},
                  onSelectionChanged: _saving
                      ? null
                      : (selection) => _selectPrice(selection.first),
                );

          return Wrap(
            spacing: 14,
            runSpacing: 10,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              const Text(
                'Цена обслуживания',
                style: TextStyle(fontWeight: FontWeight.w900),
              ),
              SizedBox(
                width: compact ? constraints.maxWidth : 430,
                child: selector,
              ),
              if (_selectedPrice == _customPrice)
                Text(
                  'Текущая сумма: ${_money(widget.terminal.rate)} сом',
                  style: const TextStyle(
                    color: _payterTealDark,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              if (_saving)
                const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2.4),
                ),
            ],
          );
        },
      ),
    );
  }
}

class _ClientProfileCard extends StatelessWidget {
  const _ClientProfileCard({required this.client});

  final ClientProfile client;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FBFD),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFD8E2EC)),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final columns = constraints.maxWidth >= 760 ? 4 : 2;
          final items = [
            (
              'Договор',
              client.contractNumber.isEmpty ? '-' : client.contractNumber,
            ),
            ('Телефон', client.phone.isEmpty ? '-' : client.phone),
            ('К оплате', '${_money(client.requiredAmount)} сом'),
            ('Оплачено', '${_money(client.paidAmount)} сом'),
          ];
          return GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: columns,
              childAspectRatio: columns == 4 ? 3.2 : 2.6,
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
            ),
            itemCount: items.length,
            itemBuilder: (context, index) =>
                _SmallStat(label: items[index].$1, value: items[index].$2),
          );
        },
      ),
    );
  }
}

class _ClientDetailActions extends StatelessWidget {
  const _ClientDetailActions({
    required this.onOpenReport,
    required this.onOpenTransactions,
  });

  final Future<void> Function() onOpenReport;
  final Future<void> Function() onOpenTransactions;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FBFD),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFD8E2EC)),
      ),
      child: Wrap(
        spacing: 12,
        runSpacing: 12,
        children: [
          FilledButton.icon(
            onPressed: onOpenReport,
            icon: const Icon(Icons.summarize_outlined),
            label: const Text('Отчет'),
          ),
          FilledButton.tonalIcon(
            onPressed: onOpenTransactions,
            icon: const Icon(Icons.receipt_long_outlined),
            label: const Text('Транзакции'),
          ),
        ],
      ),
    );
  }
}

class _ClientReportPanel extends StatefulWidget {
  const _ClientReportPanel({required this.onLoadReport});

  final Future<ClientReportPayload> Function(DateTime month) onLoadReport;

  @override
  State<_ClientReportPanel> createState() => _ClientReportPanelState();
}

class _ClientReportPanelState extends State<_ClientReportPanel> {
  late DateTime _month;
  ClientReportPayload? _payload;
  bool _loading = false;
  bool _exporting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _month = DateTime(now.year, now.month);
    unawaited(_load());
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final payload = await widget.onLoadReport(_month);
      if (!mounted) return;
      setState(() {
        _payload = payload;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  Future<void> _pickMonth() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _month,
      firstDate: DateTime(2023),
      lastDate: DateTime(DateTime.now().year + 1, 12, 31),
      helpText:
          '\u0412\u044b\u0431\u0435\u0440\u0438\u0442\u0435 \u043c\u0435\u0441\u044f\u0446 \u043e\u0442\u0447\u0435\u0442\u0430',
    );
    if (picked == null) return;
    setState(() => _month = DateTime(picked.year, picked.month));
    await _load();
  }

  Future<void> _exportXls() async {
    final payload = _payload;
    if (payload == null) return;
    setState(() {
      _exporting = true;
      _error = null;
    });
    try {
      final html = _buildClientReportWorkbook(payload);
      await FileSaver.instance.saveFile(
        name: 'client-report-${_dateOnly(payload.month)}',
        bytes: Uint8List.fromList(utf8.encode('\uFEFF$html')),
        fileExtension: 'xls',
        mimeType: MimeType.microsoftExcel,
      );
      if (!mounted) return;
      setState(() => _exporting = false);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _exporting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final payload = _payload;
    final totals = payload?.totals;
    return _Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 12,
            runSpacing: 10,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                '\u041e\u0442\u0447\u0435\u0442\u043d\u043e\u0441\u0442\u044c',
                style: Theme.of(
                  context,
                ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w900),
              ),
              FilledButton.tonalIcon(
                onPressed: _loading ? null : _pickMonth,
                icon: const Icon(Icons.calendar_month_outlined),
                label: Text(_monthTitle(_month)),
              ),
              FilledButton.icon(
                onPressed: _loading ? null : _load,
                icon: _loading
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.summarize_outlined),
                label: const Text(
                  '\u0421\u0444\u043e\u0440\u043c\u0438\u0440\u043e\u0432\u0430\u0442\u044c \u043e\u0442\u0447\u0435\u0442',
                ),
              ),
              FilledButton.tonalIcon(
                onPressed: payload == null || _exporting ? null : _exportXls,
                icon: _exporting
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.download_outlined),
                label: const Text(
                  '\u0421\u043a\u0430\u0447\u0430\u0442\u044c XLS',
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          if (_error != null) ...[
            _ErrorBanner(error: _error!),
            const SizedBox(height: 14),
          ],
          if ((payload?.warning ?? '').isNotEmpty) ...[
            _SyncBanner(text: payload!.warning),
            const SizedBox(height: 14),
          ],
          if (payload == null && _loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 28),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (payload == null)
            const _EmptyState(
              text:
                  '\u0412\u044b\u0431\u0435\u0440\u0438\u0442\u0435 \u043c\u0435\u0441\u044f\u0446 \u0438 \u0441\u0444\u043e\u0440\u043c\u0438\u0440\u0443\u0439\u0442\u0435 \u043e\u0442\u0447\u0435\u0442',
            )
          else ...[
            LayoutBuilder(
              builder: (context, constraints) {
                final columns = constraints.maxWidth >= 900
                    ? 4
                    : constraints.maxWidth >= 560
                    ? 2
                    : 1;
                final items = [
                  (
                    '\u041e\u043f\u0435\u0440\u0430\u0446\u0438\u0439',
                    '${totals?.count ?? 0}',
                  ),
                  (
                    '\u0421\u0443\u043c\u043c\u0430',
                    '${_money(totals?.amount ?? 0)} \u0441\u043e\u043c',
                  ),
                  (
                    '\u0423\u0441\u043f\u0435\u0448\u043d\u044b\u0445',
                    '${totals?.approved ?? 0}',
                  ),
                  (
                    '\u041e\u0442\u043c\u0435\u043d',
                    '${totals?.cancelled ?? 0}',
                  ),
                  (
                    '\u041d\u0430\u043b\u0438\u0447\u043d\u044b\u043c\u0438',
                    '${_money(totals?.cash ?? 0)} \u0441\u043e\u043c',
                  ),
                  (
                    '\u0411\u0435\u0437\u043d\u0430\u043b\u0438\u0447\u043d\u043e',
                    '${_money(totals?.cashless ?? 0)} \u0441\u043e\u043c',
                  ),
                  (
                    '\u041e\u0442\u043a\u043b\u043e\u043d\u0435\u043d\u043e',
                    '${totals?.declined ?? 0}',
                  ),
                  (
                    '\u041e\u0431\u043d\u043e\u0432\u043b\u0435\u043d\u043e',
                    _formatDateTime(payload.lastSyncAt),
                  ),
                ];
                return GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: columns,
                    childAspectRatio: columns == 1 ? 4.8 : 3.3,
                    crossAxisSpacing: 12,
                    mainAxisSpacing: 12,
                  ),
                  itemCount: items.length,
                  itemBuilder: (context, index) => Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8FBFD),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: const Color(0xFFD8E2EC)),
                    ),
                    child: _SmallStat(
                      label: items[index].$1,
                      value: items[index].$2,
                    ),
                  ),
                );
              },
            ),
            const SizedBox(height: 16),
            _ClientReportRows(rows: payload.rows),
          ],
        ],
      ),
    );
  }
}

class _ClientReportRows extends StatefulWidget {
  const _ClientReportRows({required this.rows});

  final List<ClientReportRow> rows;

  @override
  State<_ClientReportRows> createState() => _ClientReportRowsState();
}

class _ClientReportRowsState extends State<_ClientReportRows> {
  late final ScrollController _verticalController;
  late final ScrollController _horizontalController;

  @override
  void initState() {
    super.initState();
    _verticalController = ScrollController();
    _horizontalController = ScrollController();
  }

  @override
  void dispose() {
    _verticalController.dispose();
    _horizontalController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final rows = widget.rows;
    if (rows.isEmpty) {
      return const _EmptyState(
        text:
            '\u0417\u0430 \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u044b\u0439 \u043c\u0435\u0441\u044f\u0446 \u043e\u043f\u0435\u0440\u0430\u0446\u0438\u0439 \u043d\u0435\u0442',
      );
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(14),
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border.all(color: const Color(0xFFD8E2EC)),
          borderRadius: BorderRadius.circular(14),
        ),
        child: LayoutBuilder(
          builder: (context, constraints) {
            return Scrollbar(
              controller: _horizontalController,
              thumbVisibility: true,
              notificationPredicate: (notification) =>
                  notification.metrics.axis == Axis.horizontal,
              child: SingleChildScrollView(
                controller: _horizontalController,
                scrollDirection: Axis.horizontal,
                child: ConstrainedBox(
                  constraints: BoxConstraints(minWidth: constraints.maxWidth),
                  child: Scrollbar(
                    controller: _verticalController,
                    thumbVisibility: true,
                    trackVisibility: true,
                    radius: const Radius.circular(999),
                    child: SingleChildScrollView(
                      controller: _verticalController,
                      padding: const EdgeInsets.only(right: 14),
                      child: DataTable(
                        headingRowColor: WidgetStateProperty.all(
                          const Color(0xFFF8FBFD),
                        ),
                        columnSpacing: 36,
                        columns: const [
                          DataColumn(
                            label: Text(
                              '\u0422\u0435\u0440\u043c\u0438\u043d\u0430\u043b',
                            ),
                          ),
                          DataColumn(
                            label: Text(
                              '\u0421\u0435\u0440\u0438\u0439\u043d\u044b\u0439 \u043d\u043e\u043c\u0435\u0440',
                            ),
                          ),
                          DataColumn(
                            label: Text(
                              '\u041e\u043f\u0435\u0440\u0430\u0446\u0438\u0439',
                            ),
                          ),
                          DataColumn(
                            label: Text('\u0421\u0443\u043c\u043c\u0430'),
                          ),
                        ],
                        rows: rows
                            .map(
                              (row) => DataRow(
                                cells: [
                                  DataCell(
                                    Text(
                                      row.terminalName.isEmpty
                                          ? row.unitId
                                          : row.terminalName,
                                    ),
                                  ),
                                  DataCell(
                                    Text(
                                      row.serialNumber.isEmpty
                                          ? '-'
                                          : row.serialNumber,
                                    ),
                                  ),
                                  DataCell(Text('${row.count}')),
                                  DataCell(
                                    Text(
                                      '${_money(row.amount)} \u0441\u043e\u043c',
                                    ),
                                  ),
                                ],
                              ),
                            )
                            .toList(),
                      ),
                    ),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}

String _monthTitle(DateTime value) {
  const months = [
    '\u042f\u043d\u0432\u0430\u0440\u044c',
    '\u0424\u0435\u0432\u0440\u0430\u043b\u044c',
    '\u041c\u0430\u0440\u0442',
    '\u0410\u043f\u0440\u0435\u043b\u044c',
    '\u041c\u0430\u0439',
    '\u0418\u044e\u043d\u044c',
    '\u0418\u044e\u043b\u044c',
    '\u0410\u0432\u0433\u0443\u0441\u0442',
    '\u0421\u0435\u043d\u0442\u044f\u0431\u0440\u044c',
    '\u041e\u043a\u0442\u044f\u0431\u0440\u044c',
    '\u041d\u043e\u044f\u0431\u0440\u044c',
    '\u0414\u0435\u043a\u0430\u0431\u0440\u044c',
  ];
  return '${months[value.month - 1]} ${value.year}';
}

String _buildClientReportWorkbook(ClientReportPayload payload) {
  final totals = payload.totals;
  final rows = payload.rows
      .map(
        (row) =>
            '''
          <tr>
            <td>${_excelCell(row.terminalName.isEmpty ? row.unitId : row.terminalName)}</td>
            <td>${_excelCell(row.serialNumber)}</td>
            <td>${row.count}</td>
            <td>${row.amount}</td>
          </tr>
        ''',
      )
      .join();
  return '''
    <html>
      <head>
        <meta charset="UTF-8">
        <style>
          body { font-family: Arial, sans-serif; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
          th { background: #eef2f7; }
        </style>
      </head>
      <body>
        <h2>\u041e\u0442\u0447\u0435\u0442\u043d\u043e\u0441\u0442\u044c \u0437\u0430 ${_monthTitle(payload.month)}</h2>
        <table>
          <tr><th>\u041e\u043f\u0435\u0440\u0430\u0446\u0438\u0439</th><td>${totals.count}</td></tr>
          <tr><th>\u0421\u0443\u043c\u043c\u0430</th><td>${totals.amount}</td></tr>
          <tr><th>\u0423\u0441\u043f\u0435\u0448\u043d\u044b\u0445</th><td>${totals.approved}</td></tr>
          <tr><th>\u041e\u0442\u043c\u0435\u043d</th><td>${totals.cancelled}</td></tr>
          <tr><th>\u041e\u0442\u043a\u043b\u043e\u043d\u0435\u043d\u043e</th><td>${totals.declined}</td></tr>
          <tr><th>\u041d\u0430\u043b\u0438\u0447\u043d\u044b\u043c\u0438</th><td>${totals.cash}</td></tr>
          <tr><th>\u0411\u0435\u0437\u043d\u0430\u043b\u0438\u0447\u043d\u043e</th><td>${totals.cashless}</td></tr>
          <tr><th>\u041e\u0431\u043d\u043e\u0432\u043b\u0435\u043d\u043e</th><td>${_excelCell(_formatDateTime(payload.lastSyncAt))}</td></tr>
        </table>
        <br>
        <table>
          <thead>
            <tr>
              <th>\u0422\u0435\u0440\u043c\u0438\u043d\u0430\u043b</th>
              <th>\u0421\u0435\u0440\u0438\u0439\u043d\u044b\u0439 \u043d\u043e\u043c\u0435\u0440</th>
              <th>\u041e\u043f\u0435\u0440\u0430\u0446\u0438\u0439</th>
              <th>\u0421\u0443\u043c\u043c\u0430</th>
            </tr>
          </thead>
          <tbody>$rows</tbody>
        </table>
      </body>
    </html>
  ''';
}

String _excelCell(String value) {
  return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
}

Future<void> showTerminalDocumentsDialog({
  required BuildContext context,
  required CrmApi api,
  required ClientSummary client,
  required TerminalSummary terminal,
  required bool canUpload,
}) {
  return showDialog<void>(
    context: context,
    builder: (context) => _TerminalDocumentsDialog(
      api: api,
      client: client,
      terminal: terminal,
      canUpload: canUpload,
    ),
  );
}

class _TerminalDocumentsDialog extends StatefulWidget {
  const _TerminalDocumentsDialog({
    required this.api,
    required this.client,
    required this.terminal,
    required this.canUpload,
  });

  final CrmApi api;
  final ClientSummary client;
  final TerminalSummary terminal;
  final bool canUpload;

  @override
  State<_TerminalDocumentsDialog> createState() =>
      _TerminalDocumentsDialogState();
}

class _TerminalDocumentsDialogState extends State<_TerminalDocumentsDialog> {
  late List<TerminalDocument> _documents;
  TerminalDocument? _selected;
  TerminalDocumentPreview? _preview;
  bool _loadingPreview = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _documents = List.of(widget.terminal.documents);
    _selected = _documents.isEmpty ? null : _documents.first;
    if (_selected != null) {
      unawaited(_loadPreview(_selected!));
    }
  }

  Future<void> _loadPreview(TerminalDocument document) async {
    setState(() {
      _selected = document;
      _loadingPreview = true;
      _error = null;
    });
    try {
      final preview = await widget.api.terminalDocumentPreview(document.id);
      if (!mounted) return;
      setState(() {
        _preview = preview;
        _loadingPreview = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loadingPreview = false;
      });
    }
  }

  Future<void> _addDocument() async {
    final added = await showAddTerminalDocumentDialog(
      context: context,
      api: widget.api,
      client: widget.client,
      terminal: widget.terminal,
    );
    if (added == null) return;
    setState(() => _documents = [..._documents, added]);
    await _loadPreview(added);
  }

  @override
  Widget build(BuildContext context) {
    final selected = _selected;
    return Dialog(
      insetPadding: const EdgeInsets.all(20),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1100, maxHeight: 760),
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 20, 14, 14),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Документы терминала ${widget.terminal.displayTitle}',
                          style: Theme.of(context).textTheme.headlineSmall
                              ?.copyWith(fontWeight: FontWeight.w900),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          '${widget.client.name} · ${widget.terminal.serialNumber.isEmpty ? widget.terminal.tid : widget.terminal.serialNumber}',
                          style: const TextStyle(color: Color(0xFF65728A)),
                        ),
                      ],
                    ),
                  ),
                  if (widget.canUpload) ...[
                    FilledButton.icon(
                      onPressed: _addDocument,
                      icon: const Icon(Icons.add),
                      label: const Text('Добавить документ'),
                    ),
                    const SizedBox(width: 8),
                  ],
                  IconButton.filledTonal(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            Expanded(
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final compact = constraints.maxWidth < 760;
                  final list = _DocumentList(
                    documents: _documents,
                    selected: selected,
                    onSelect: _loadPreview,
                  );
                  final preview = _DocumentPreviewPane(
                    document: selected,
                    preview: _preview,
                    loading: _loadingPreview,
                    error: _error,
                  );
                  if (compact) {
                    return Column(
                      children: [
                        SizedBox(height: 190, child: list),
                        const Divider(height: 1),
                        Expanded(child: preview),
                      ],
                    );
                  }
                  return Row(
                    children: [
                      SizedBox(width: 300, child: list),
                      const VerticalDivider(width: 1),
                      Expanded(child: preview),
                    ],
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DocumentList extends StatelessWidget {
  const _DocumentList({
    required this.documents,
    required this.selected,
    required this.onSelect,
  });

  final List<TerminalDocument> documents;
  final TerminalDocument? selected;
  final ValueChanged<TerminalDocument> onSelect;

  @override
  Widget build(BuildContext context) {
    if (documents.isEmpty) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: _EmptyState(text: 'Документы не добавлены'),
      );
    }
    return ListView.separated(
      padding: const EdgeInsets.all(12),
      itemCount: documents.length,
      separatorBuilder: (_, _) => const SizedBox(height: 8),
      itemBuilder: (context, index) {
        final document = documents[index];
        final active = document.id == selected?.id;
        return ListTile(
          selected: active,
          selectedTileColor: const Color(0xFFEAF4F2),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          leading: const Icon(Icons.description_outlined),
          title: Text(
            document.displayTitle,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
          subtitle: Text(
            [
              document.type,
              document.fileName,
            ].where((value) => value.isNotEmpty).join(' · '),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
          onTap: () => onSelect(document),
        );
      },
    );
  }
}

class _DocumentPreviewPane extends StatelessWidget {
  const _DocumentPreviewPane({
    required this.document,
    required this.preview,
    required this.loading,
    required this.error,
  });

  final TerminalDocument? document;
  final TerminalDocumentPreview? preview;
  final bool loading;
  final String? error;

  @override
  Widget build(BuildContext context) {
    if (document == null) {
      return const _EmptyState(text: 'Выберите документ или добавьте новый');
    }
    Widget body;
    if (loading) {
      body = const Center(child: CircularProgressIndicator());
    } else if (error != null) {
      body = Padding(
        padding: const EdgeInsets.all(16),
        child: _ErrorBanner(error: error!),
      );
    } else {
      body = _buildPreview();
    }
    return Padding(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            document!.displayTitle,
            style: Theme.of(
              context,
            ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w900),
          ),
          if (document!.note.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              document!.note,
              style: const TextStyle(color: Color(0xFF65728A)),
            ),
          ],
          const SizedBox(height: 14),
          Expanded(child: body),
        ],
      ),
    );
  }

  Widget _buildPreview() {
    final data = preview;
    if (data == null) {
      return const _EmptyState(text: 'Предпросмотр не загружен');
    }
    if (data.mode == 'image' && data.source.startsWith('data:')) {
      final comma = data.source.indexOf(',');
      if (comma > -1) {
        final bytes = base64Decode(data.source.substring(comma + 1));
        return InteractiveViewer(
          child: Center(child: Image.memory(bytes, fit: BoxFit.contain)),
        );
      }
    }
    final text = data.html.isNotEmpty ? _stripHtml(data.html) : data.source;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FBFD),
        border: Border.all(color: const Color(0xFFD8E2EC)),
        borderRadius: BorderRadius.circular(14),
      ),
      child: SingleChildScrollView(
        child: SelectableText(
          text.isEmpty ? 'Нет данных для предпросмотра' : text,
        ),
      ),
    );
  }
}

Future<TerminalDocument?> showAddTerminalDocumentDialog({
  required BuildContext context,
  required CrmApi api,
  required ClientSummary client,
  required TerminalSummary terminal,
}) {
  return showDialog<TerminalDocument>(
    context: context,
    builder: (context) => _AddTerminalDocumentDialog(
      api: api,
      client: client,
      terminal: terminal,
    ),
  );
}

class _AddTerminalDocumentDialog extends StatefulWidget {
  const _AddTerminalDocumentDialog({
    required this.api,
    required this.client,
    required this.terminal,
  });

  final CrmApi api;
  final ClientSummary client;
  final TerminalSummary terminal;

  @override
  State<_AddTerminalDocumentDialog> createState() =>
      _AddTerminalDocumentDialogState();
}

class _AddTerminalDocumentDialogState
    extends State<_AddTerminalDocumentDialog> {
  final _title = TextEditingController();
  final _type = TextEditingController(text: 'Документ');
  final _note = TextEditingController();
  PlatformFile? _file;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _title.dispose();
    _type.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _pickFile() async {
    final result = await FilePicker.platform.pickFiles(withData: true);
    final file = result?.files.single;
    if (file == null) return;
    setState(() => _file = file);
  }

  Future<void> _save() async {
    if (_title.text.trim().isEmpty) {
      setState(() => _error = 'Укажите название документа');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final file = _file;
      final bytes = file?.bytes;
      final fileType = file == null ? '' : _mimeForFile(file.name);
      final document = await widget.api.addTerminalDocument(
        TerminalDocumentDraft(
          clientId: widget.client.id,
          terminalId: widget.terminal.id.isNotEmpty
              ? widget.terminal.id
              : widget.terminal.unitId,
          title: _title.text.trim(),
          type: _type.text.trim(),
          note: _note.text.trim(),
          fileName: file?.name ?? '',
          fileType: fileType,
          fileData: bytes == null
              ? ''
              : 'data:$fileType;base64,${base64Encode(bytes)}',
        ),
      );
      if (!mounted) return;
      Navigator.of(context).pop(document);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _saving = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Добавить документ'),
      content: SizedBox(
        width: 560,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: _title,
                decoration: const InputDecoration(labelText: 'Название'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _type,
                decoration: const InputDecoration(labelText: 'Тип'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _note,
                minLines: 3,
                maxLines: 5,
                decoration: const InputDecoration(labelText: 'Комментарий'),
              ),
              const SizedBox(height: 14),
              OutlinedButton.icon(
                onPressed: _saving ? null : _pickFile,
                icon: const Icon(Icons.attach_file),
                label: Text(_file == null ? 'Выбрать файл' : _file!.name),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                _ErrorBanner(error: _error!),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _saving ? null : () => Navigator.of(context).pop(),
          child: const Text('Отмена'),
        ),
        FilledButton(
          onPressed: _saving ? null : _save,
          child: Text(_saving ? 'Сохраняем...' : 'Сохранить'),
        ),
      ],
    );
  }
}

String _mimeForFile(String fileName) {
  final lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  return 'application/octet-stream';
}

String _stripHtml(String html) {
  return html
      .replaceAll(RegExp(r'<br\s*/?>', caseSensitive: false), '\n')
      .replaceAll(RegExp(r'</p>', caseSensitive: false), '\n')
      .replaceAll(RegExp(r'<[^>]+>'), ' ')
      .replaceAll('&nbsp;', ' ')
      .replaceAll('&amp;', '&')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
}

Future<void> showTerminalTransactionsDialog({
  required BuildContext context,
  required CrmApi api,
  required ClientSummary client,
  required TerminalSummary terminal,
}) {
  return showDialog<void>(
    context: context,
    builder: (context) => _TerminalTransactionsDialog(
      api: api,
      client: client,
      terminal: terminal,
    ),
  );
}

Future<void> showClientTransactionsDialog({
  required BuildContext context,
  required ClientSummary client,
  required Future<TransactionsPayload> Function(DateTime from, DateTime to)
  onLoad,
}) {
  return showDialog<void>(
    context: context,
    builder: (context) =>
        _ClientTransactionsDialog(client: client, onLoad: onLoad),
  );
}

Future<void> showClientReportDialog({
  required BuildContext context,
  required ClientSummary client,
  required Future<ClientReportPayload> Function(DateTime from, DateTime to)
  onLoad,
}) {
  return showDialog<void>(
    context: context,
    builder: (context) =>
        _ClientRangeReportDialog(client: client, onLoad: onLoad),
  );
}

class _ClientTransactionsDialog extends StatefulWidget {
  const _ClientTransactionsDialog({required this.client, required this.onLoad});

  final ClientSummary client;
  final Future<TransactionsPayload> Function(DateTime from, DateTime to) onLoad;

  @override
  State<_ClientTransactionsDialog> createState() =>
      _ClientTransactionsDialogState();
}

class _ClientTransactionsDialogState extends State<_ClientTransactionsDialog> {
  late DateTime _from;
  late DateTime _to;
  TransactionsPayload? _payload;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _from = DateTime(now.year, now.month, now.day);
    _to = DateTime(now.year, now.month, now.day);
  }

  Future<void> _pickDate(bool from) async {
    final picked = await showDatePicker(
      context: context,
      initialDate: from ? _from : _to,
      firstDate: DateTime(2020),
      lastDate: DateTime.now().add(const Duration(days: 1)),
    );
    if (picked == null) return;
    setState(() {
      if (from) {
        _from = picked;
      } else {
        _to = picked;
      }
    });
  }

  Future<void> _load() async {
    if (_from.isAfter(_to)) {
      setState(() => _error = 'Дата начала не может быть позже даты окончания');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final payload = await widget.onLoad(_from, _to);
      if (!mounted) return;
      setState(() {
        _payload = payload;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final payload = _payload;
    return Dialog(
      insetPadding: const EdgeInsets.all(20),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1120, maxHeight: 640),
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _RangeDialogTitle(
                title: 'Транзакции клиента',
                subtitle: widget.client.name,
              ),
              const SizedBox(height: 18),
              _RangeControls(
                from: _from,
                to: _to,
                loading: _loading,
                actionLabel: 'Показать транзакции',
                actionIcon: Icons.receipt_long_outlined,
                onPickFrom: () => _pickDate(true),
                onPickTo: () => _pickDate(false),
                onLoad: _load,
              ),
              const SizedBox(height: 16),
              if (_error != null) ...[
                _ErrorBanner(error: _error!),
                const SizedBox(height: 12),
              ],
              if (payload?.warning.isNotEmpty == true) ...[
                _SyncBanner(text: payload!.warning),
                const SizedBox(height: 12),
              ],
              if (payload != null) ...[
                _TransactionTotalsGrid(payload: payload),
                const SizedBox(height: 14),
              ],
              Expanded(
                child: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 180),
                  child: _loading
                      ? const Center(child: CircularProgressIndicator())
                      : payload == null
                      ? const _EmptyState(
                          text:
                              'Выберите период и нажмите "Показать транзакции"',
                        )
                      : payload.transactions.isEmpty
                      ? const _EmptyState(
                          text: 'За выбранный период транзакций нет',
                        )
                      : _ScrollableTransactionList(
                          transactions: payload.transactions,
                        ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ClientRangeReportDialog extends StatefulWidget {
  const _ClientRangeReportDialog({required this.client, required this.onLoad});

  final ClientSummary client;
  final Future<ClientReportPayload> Function(DateTime from, DateTime to) onLoad;

  @override
  State<_ClientRangeReportDialog> createState() =>
      _ClientRangeReportDialogState();
}

class _ClientRangeReportDialogState extends State<_ClientRangeReportDialog> {
  late DateTime _from;
  late DateTime _to;
  ClientReportPayload? _payload;
  bool _loading = false;
  bool _exporting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _from = DateTime(now.year, now.month, 1);
    _to = DateTime(now.year, now.month, now.day);
  }

  Future<void> _pickDate(bool from) async {
    final picked = await showDatePicker(
      context: context,
      initialDate: from ? _from : _to,
      firstDate: DateTime(2020),
      lastDate: DateTime.now().add(const Duration(days: 1)),
    );
    if (picked == null) return;
    setState(() {
      if (from) {
        _from = picked;
      } else {
        _to = picked;
      }
    });
  }

  Future<void> _load() async {
    if (_from.isAfter(_to)) {
      setState(() => _error = 'Дата начала не может быть позже даты окончания');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final payload = await widget.onLoad(_from, _to);
      if (!mounted) return;
      setState(() {
        _payload = payload;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  Future<void> _exportXls() async {
    final payload = _payload;
    if (payload == null) return;
    setState(() {
      _exporting = true;
      _error = null;
    });
    try {
      final html = _buildClientReportWorkbook(payload);
      await FileSaver.instance.saveFile(
        name: 'client-report-${_dateOnly(_from)}-${_dateOnly(_to)}',
        bytes: Uint8List.fromList(utf8.encode('\uFEFF$html')),
        fileExtension: 'xls',
        mimeType: MimeType.microsoftExcel,
      );
      if (!mounted) return;
      setState(() => _exporting = false);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _exporting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final payload = _payload;
    return Dialog(
      insetPadding: const EdgeInsets.all(20),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1120, maxHeight: 660),
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _RangeDialogTitle(
                title: 'Отчет по клиенту',
                subtitle: widget.client.name,
              ),
              const SizedBox(height: 18),
              Wrap(
                spacing: 12,
                runSpacing: 12,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  _RangeControls(
                    from: _from,
                    to: _to,
                    loading: _loading,
                    actionLabel: 'Выгрузить отчет',
                    actionIcon: Icons.summarize_outlined,
                    onPickFrom: () => _pickDate(true),
                    onPickTo: () => _pickDate(false),
                    onLoad: _load,
                  ),
                  FilledButton.tonalIcon(
                    onPressed: payload == null || _exporting
                        ? null
                        : _exportXls,
                    icon: _exporting
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.download_outlined),
                    label: const Text('Скачать XLS'),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              if (_error != null) ...[
                _ErrorBanner(error: _error!),
                const SizedBox(height: 12),
              ],
              if (payload?.warning.isNotEmpty == true) ...[
                _SyncBanner(text: payload!.warning),
                const SizedBox(height: 12),
              ],
              if (payload != null) ...[
                _ClientReportDialogTotals(payload: payload),
                const SizedBox(height: 16),
              ],
              Expanded(
                child: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 180),
                  child: _loading
                      ? const Center(child: CircularProgressIndicator())
                      : payload == null
                      ? const _ReportEmptyPreview()
                      : _ClientReportTableCard(rows: payload.rows),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RangeDialogTitle extends StatelessWidget {
  const _RangeDialogTitle({required this.title, required this.subtitle});

  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w900,
                ),
              ),
              const SizedBox(height: 6),
              Text(subtitle, style: const TextStyle(color: Color(0xFF65728A))),
            ],
          ),
        ),
        IconButton.filledTonal(
          onPressed: () => Navigator.of(context).pop(),
          icon: const Icon(Icons.close),
        ),
      ],
    );
  }
}

class _RangeControls extends StatelessWidget {
  const _RangeControls({
    required this.from,
    required this.to,
    required this.loading,
    required this.actionLabel,
    required this.actionIcon,
    required this.onPickFrom,
    required this.onPickTo,
    required this.onLoad,
  });

  final DateTime from;
  final DateTime to;
  final bool loading;
  final String actionLabel;
  final IconData actionIcon;
  final VoidCallback onPickFrom;
  final VoidCallback onPickTo;
  final VoidCallback onLoad;

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 12,
      runSpacing: 12,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        OutlinedButton.icon(
          onPressed: onPickFrom,
          icon: const Icon(Icons.calendar_month),
          label: Text('От: ${_dateOnly(from)}'),
        ),
        OutlinedButton.icon(
          onPressed: onPickTo,
          icon: const Icon(Icons.calendar_month),
          label: Text('До: ${_dateOnly(to)}'),
        ),
        FilledButton.icon(
          onPressed: loading ? null : onLoad,
          icon: loading
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : Icon(actionIcon),
          label: Text(actionLabel),
        ),
      ],
    );
  }
}

class _ClientReportDialogTotals extends StatelessWidget {
  const _ClientReportDialogTotals({required this.payload});

  final ClientReportPayload payload;

  @override
  Widget build(BuildContext context) {
    final totals = payload.totals;
    final items = [
      ('Операций', totals.count.toString(), Icons.receipt_long_outlined),
      ('Сумма', '${_money(totals.amount)} сом', Icons.payments_outlined),
      ('Успешных', totals.approved.toString(), Icons.check_circle_outline),
      ('Отмен', totals.cancelled.toString(), Icons.cancel_outlined),
      (
        'Наличными',
        '${_money(totals.cash)} сом',
        Icons.account_balance_wallet_outlined,
      ),
      (
        'Безналично',
        '${_money(totals.cashless)} сом',
        Icons.credit_card_outlined,
      ),
    ];
    return LayoutBuilder(
      builder: (context, constraints) {
        final columns = constraints.maxWidth >= 900
            ? 6
            : constraints.maxWidth >= 620
            ? 3
            : 2;
        return GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: columns,
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            mainAxisExtent: 82,
          ),
          itemCount: items.length,
          itemBuilder: (context, index) => _ReportMetricCard(
            label: items[index].$1,
            value: items[index].$2,
            icon: items[index].$3,
          ),
        );
      },
    );
  }
}

class _ReportMetricCard extends StatelessWidget {
  const _ReportMetricCard({
    required this.label,
    required this.value,
    required this.icon,
  });

  final String label;
  final String value;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FBFD),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFD8E2EC)),
      ),
      child: Row(
        children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: _payterTeal.withAlpha(18),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, color: _payterTeal, size: 20),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Color(0xFF65728A),
                    fontSize: 14,
                    height: 1.1,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  value,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 16,
                    height: 1.15,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ReportEmptyPreview extends StatelessWidget {
  const _ReportEmptyPreview();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(28),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FBFD),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFD8E2EC)),
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(
              color: _payterTeal.withAlpha(18),
              borderRadius: BorderRadius.circular(24),
            ),
            child: const Icon(
              Icons.summarize_outlined,
              color: _payterTeal,
              size: 34,
            ),
          ),
          const SizedBox(height: 16),
          const Text(
            'Выберите период и выгрузите отчет',
            style: TextStyle(fontWeight: FontWeight.w900, fontSize: 18),
          ),
          const SizedBox(height: 6),
          const Text(
            'Здесь появятся итоги по операциям и таблица терминалов за выбранные даты.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Color(0xFF65728A)),
          ),
        ],
      ),
    );
  }
}

class _ClientReportTableCard extends StatelessWidget {
  const _ClientReportTableCard({required this.rows});

  final List<ClientReportRow> rows;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFD8E2EC)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Детализация по терминалам',
            style: TextStyle(fontWeight: FontWeight.w900, fontSize: 18),
          ),
          const SizedBox(height: 12),
          Expanded(child: _ClientReportRows(rows: rows)),
        ],
      ),
    );
  }
}

class _TerminalTransactionsDialog extends StatefulWidget {
  const _TerminalTransactionsDialog({
    required this.api,
    required this.client,
    required this.terminal,
  });

  final CrmApi api;
  final ClientSummary client;
  final TerminalSummary terminal;

  @override
  State<_TerminalTransactionsDialog> createState() =>
      _TerminalTransactionsDialogState();
}

class _TerminalTransactionsDialogState
    extends State<_TerminalTransactionsDialog> {
  late DateTime _from;
  late DateTime _to;
  TransactionsPayload? _payload;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _from = DateTime(now.year, now.month, now.day);
    _to = DateTime(now.year, now.month, now.day);
  }

  Future<void> _pickDate(bool from) async {
    final current = from ? _from : _to;
    final picked = await showDatePicker(
      context: context,
      initialDate: current,
      firstDate: DateTime(2020),
      lastDate: DateTime.now().add(const Duration(days: 1)),
    );
    if (picked == null) return;
    setState(() {
      if (from) {
        _from = picked;
      } else {
        _to = picked;
      }
    });
  }

  Future<void> _load() async {
    if (_from.isAfter(_to)) {
      setState(() => _error = 'Дата начала не может быть позже даты окончания');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final payload = await widget.api.terminalTransactions(
        clientId: widget.client.id,
        terminal: widget.terminal,
        from: _from,
        to: _to,
      );
      if (!mounted) return;
      setState(() {
        _payload = payload;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final payload = _payload;
    return Dialog(
      insetPadding: const EdgeInsets.all(20),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 980, maxHeight: 760),
        child: Padding(
          padding: const EdgeInsets.all(22),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Транзакции терминала ${widget.terminal.displayTitle}',
                          style: Theme.of(context).textTheme.headlineSmall
                              ?.copyWith(fontWeight: FontWeight.w900),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          [
                            widget.client.name,
                            if (widget.terminal.serialNumber.isNotEmpty)
                              'серийный ${widget.terminal.serialNumber}',
                            if (widget.terminal.tid.isNotEmpty)
                              'TID ${widget.terminal.tid}',
                          ].join(' · '),
                          style: const TextStyle(color: Color(0xFF65728A)),
                        ),
                      ],
                    ),
                  ),
                  IconButton.filledTonal(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              const SizedBox(height: 18),
              Wrap(
                spacing: 12,
                runSpacing: 12,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  OutlinedButton.icon(
                    onPressed: () => _pickDate(true),
                    icon: const Icon(Icons.calendar_month),
                    label: Text('От: ${_dateOnly(_from)}'),
                  ),
                  OutlinedButton.icon(
                    onPressed: () => _pickDate(false),
                    icon: const Icon(Icons.calendar_month),
                    label: Text('До: ${_dateOnly(_to)}'),
                  ),
                  FilledButton.icon(
                    onPressed: _loading ? null : _load,
                    icon: const Icon(Icons.receipt_long_outlined),
                    label: const Text('Показать чеки'),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              if (_error != null) _ErrorBanner(error: _error!),
              if (payload?.warning.isNotEmpty == true) ...[
                _SyncBanner(text: payload!.warning),
                const SizedBox(height: 12),
              ],
              if (payload != null) ...[
                _TransactionTotalsGrid(payload: payload),
                const SizedBox(height: 14),
              ],
              Expanded(
                child: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 180),
                  child: _loading
                      ? const Center(child: CircularProgressIndicator())
                      : payload == null
                      ? const _EmptyState(
                          text: 'Выберите даты и нажмите "Показать чеки"',
                        )
                      : payload.transactions.isEmpty
                      ? const _EmptyState(
                          text: 'За выбранный период транзакций нет',
                        )
                      : _ScrollableTransactionList(
                          transactions: payload.transactions,
                        ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TransactionTotalsGrid extends StatelessWidget {
  const _TransactionTotalsGrid({required this.payload});

  final TransactionsPayload payload;

  @override
  Widget build(BuildContext context) {
    final totals = payload.totals;
    final items = [
      ('Операций', totals.count.toString()),
      ('Сумма', '${_money(totals.amount)} сом'),
      ('Наличными', '${_money(totals.cash)} сом'),
      ('Безналично', '${_money(totals.cashless)} сом'),
      ('Обновлено', _formatDateTime(payload.lastSyncAt)),
    ];
    return Wrap(
      spacing: 10,
      runSpacing: 10,
      children: items
          .map(
            (item) => SizedBox(
              width: 150,
              child: _SmallStat(label: item.$1, value: item.$2),
            ),
          )
          .toList(),
    );
  }
}

class _ScrollableTransactionList extends StatefulWidget {
  const _ScrollableTransactionList({required this.transactions});

  final List<TransactionRecord> transactions;

  @override
  State<_ScrollableTransactionList> createState() =>
      _ScrollableTransactionListState();
}

class _ScrollableTransactionListState
    extends State<_ScrollableTransactionList> {
  late final ScrollController _controller;

  @override
  void initState() {
    super.initState();
    _controller = ScrollController();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scrollbar(
      controller: _controller,
      thumbVisibility: true,
      trackVisibility: true,
      radius: const Radius.circular(999),
      child: ListView.separated(
        controller: _controller,
        padding: const EdgeInsets.only(right: 14),
        itemCount: widget.transactions.length,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (context, index) =>
            _TransactionCard(transaction: widget.transactions[index]),
      ),
    );
  }
}

class _TransactionCard extends StatelessWidget {
  const _TransactionCard({required this.transaction});

  final TransactionRecord transaction;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: const Color(0xFFD8E2EC)),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Wrap(
        spacing: 18,
        runSpacing: 10,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          SizedBox(
            width: 150,
            child: Text(
              _formatDateTime(transaction.occurredAt),
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
          ),
          SizedBox(
            width: 190,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  transaction.terminalName.isEmpty
                      ? '-'
                      : transaction.terminalName,
                  style: const TextStyle(fontWeight: FontWeight.w800),
                ),
                Text(
                  [
                    transaction.serialNumber,
                    transaction.terminalId,
                  ].where((value) => value.isNotEmpty).join(' · '),
                  style: const TextStyle(color: Color(0xFF65728A)),
                ),
              ],
            ),
          ),
          SizedBox(width: 90, child: Text(transaction.type)),
          SizedBox(width: 110, child: Text(transaction.methodLabel)),
          SizedBox(
            width: 110,
            child: Text(
              '${_money(transaction.amount)} сом',
              style: const TextStyle(fontWeight: FontWeight.w900),
            ),
          ),
          Chip(label: Text(transaction.statusLabel)),
          SizedBox(
            width: 190,
            child: Text(
              transaction.receipt.isEmpty ? '-' : transaction.receipt,
            ),
          ),
        ],
      ),
    );
  }
}

class _InlineInfo extends StatelessWidget {
  const _InlineInfo({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return RichText(
      text: TextSpan(
        style: const TextStyle(
          color: Color(0xFF65728A),
          fontSize: 15,
          height: 1.35,
        ),
        children: [
          TextSpan(text: '$label: '),
          TextSpan(
            text: value.isEmpty ? '-' : value,
            style: const TextStyle(
              color: Color(0xFF0F172A),
              fontWeight: FontWeight.w900,
            ),
          ),
        ],
      ),
    );
  }
}

class TerminalTileLegacy extends StatelessWidget {
  const TerminalTileLegacy({
    super.key,
    required this.terminal,
    required this.isAdmin,
    required this.onSetBilling,
    required this.onOpenTransactions,
    required this.onOpenDocuments,
    required this.onDisablePayments,
  });

  final TerminalSummary terminal;
  final bool isAdmin;
  final Future<void> Function(
    TerminalSummary terminal,
    String mode,
    int? customRate,
  )
  onSetBilling;
  final Future<void> Function(TerminalSummary terminal) onOpenTransactions;
  final Future<void> Function(TerminalSummary terminal) onOpenDocuments;
  final Future<void> Function(TerminalSummary terminal) onDisablePayments;

  Future<void> _askCustomRate(BuildContext context) async {
    final controller = TextEditingController(text: terminal.rate.toString());
    final result = await showDialog<int>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Своя сумма по терминалу'),
        content: TextField(
          controller: controller,
          autofocus: true,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(
            labelText: 'Сумма в сомах',
            hintText: 'Например: 450',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Отмена'),
          ),
          FilledButton(
            onPressed: () {
              final amount = int.tryParse(controller.text.trim());
              Navigator.of(context).pop(amount);
            },
            child: const Text('Сохранить'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (result == null || result <= 0) return;
    await onSetBilling(terminal, terminal.billingMode, result);
  }

  @override
  Widget build(BuildContext context) {
    final lastSeen = terminal.lastSeen == null
        ? '-'
        : '${terminal.lastSeen!.toLocal().day.toString().padLeft(2, '0')}.'
              '${terminal.lastSeen!.toLocal().month.toString().padLeft(2, '0')}.'
              '${terminal.lastSeen!.toLocal().year} '
              '${terminal.lastSeen!.toLocal().hour.toString().padLeft(2, '0')}:'
              '${terminal.lastSeen!.toLocal().minute.toString().padLeft(2, '0')}';
    final billingLabel = terminal.billingLabel.isEmpty
        ? 'Стандартная сумма'
        : terminal.billingLabel;
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: const Color(0xFFD8E2EC)),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final compact = constraints.maxWidth < 900;
          final header = Wrap(
            spacing: 10,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                'Терминал ${terminal.displayTitle}',
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w900,
                ),
              ),
              Chip(
                label: Text(terminal.statusLabel),
                labelStyle: TextStyle(
                  color: terminal.statusColor,
                  fontWeight: FontWeight.w800,
                ),
                backgroundColor: terminal.statusColor.withAlpha(22),
              ),
              ...terminal.errorTags.map(
                (tag) => Chip(
                  label: Text(tag),
                  backgroundColor: const Color(0xFFFFF1E7),
                  labelStyle: const TextStyle(
                    color: Color(0xFFC84A00),
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            ],
          );
          final details = Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              header,
              const SizedBox(height: 14),
              Wrap(
                spacing: 18,
                runSpacing: 6,
                children: [
                  _InlineInfo(
                    label: 'Наименование терминала',
                    value: terminal.address,
                  ),
                  _InlineInfo(
                    label: 'Серийный номер',
                    value: terminal.serialNumber,
                  ),
                  _InlineInfo(label: 'TID', value: terminal.tid),
                  _InlineInfo(
                    label: 'ЛК TMS',
                    value: terminal.clientDisplayName,
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                'Последняя активность: $lastSeen',
                style: const TextStyle(
                  color: Color(0xFF65728A),
                  fontSize: 15,
                  height: 1.35,
                ),
              ),
              const SizedBox(height: 18),
              Text(
                'Тариф терминала: ${_money(terminal.rate)} сом / месяц · $billingLabel',
                style: const TextStyle(
                  color: Color(0xFF65728A),
                  fontSize: 15,
                  height: 1.35,
                ),
              ),
              if (isAdmin) ...[
                const SizedBox(height: 12),
                SizedBox(
                  width: 230,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      FilledButton.tonal(
                        onPressed: () => onSetBilling(terminal, 'rental', null),
                        style: FilledButton.styleFrom(
                          backgroundColor: terminal.billingMode == 'rental'
                              ? const Color(0xFFE9EFF5)
                              : const Color(0xFFF3F7FA),
                          foregroundColor: const Color(0xFF0F172A),
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8),
                            side: const BorderSide(color: Color(0xFFD8E2EC)),
                          ),
                        ),
                        child: const Text('Аренда'),
                      ),
                      const SizedBox(height: 8),
                      FilledButton(
                        onPressed: () =>
                            onSetBilling(terminal, 'service', null),
                        style: FilledButton.styleFrom(
                          backgroundColor: terminal.billingMode == 'service'
                              ? _payterTeal
                              : const Color(0xFFE9EFF5),
                          foregroundColor: terminal.billingMode == 'service'
                              ? Colors.white
                              : const Color(0xFF0F172A),
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                        child: const Text('Обслуживание'),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  crossAxisAlignment: WrapCrossAlignment.end,
                  children: [
                    SizedBox(
                      width: 230,
                      child: TextFormField(
                        key: ValueKey('rate-${terminal.id}-${terminal.rate}'),
                        initialValue: terminal.rate.toString(),
                        readOnly: true,
                        decoration: const InputDecoration(
                          labelText: 'Своя сумма',
                        ),
                      ),
                    ),
                    FilledButton.tonal(
                      onPressed: () => _askCustomRate(context),
                      style: FilledButton.styleFrom(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 15,
                        ),
                      ),
                      child: const Text('Сохранить сумму'),
                    ),
                  ],
                ),
              ],
            ],
          );
          final actionButtonStyle = FilledButton.styleFrom(
            backgroundColor: const Color(0xFFE9EFF5),
            foregroundColor: const Color(0xFF0F172A),
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(8),
            ),
          );
          final actions = Column(
            crossAxisAlignment: compact
                ? CrossAxisAlignment.start
                : CrossAxisAlignment.stretch,
            children: [
              Text(
                '${terminal.documentCount} документ(ов)',
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF0F172A),
                ),
              ),
              const SizedBox(height: 10),
              Text(
                terminal.documentCount == 0
                    ? 'Документы не добавлены'
                    : 'Документы добавлены',
                style: const TextStyle(color: Color(0xFF65728A), fontSize: 15),
              ),
              const SizedBox(height: 14),
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: [
                  FilledButton.tonalIcon(
                    onPressed: () => onOpenTransactions(terminal),
                    icon: const Icon(Icons.receipt_long_outlined),
                    label: const Text('Транзакции'),
                    style: actionButtonStyle,
                  ),
                  FilledButton.tonalIcon(
                    onPressed: () => onOpenDocuments(terminal),
                    icon: const Icon(Icons.description_outlined),
                    label: const Text('Просмотр документов'),
                    style: actionButtonStyle,
                  ),
                  if (isAdmin)
                    FilledButton.icon(
                      onPressed: () => onOpenDocuments(terminal),
                      icon: const Icon(Icons.upload_file_outlined),
                      label: const Text('Добавить документ'),
                      style: FilledButton.styleFrom(
                        backgroundColor: _payterTeal,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 18,
                          vertical: 16,
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(8),
                        ),
                      ),
                    ),
                ],
              ),
              if (isAdmin) ...[
                const SizedBox(height: 12),
                FilledButton.tonalIcon(
                  onPressed: () => onDisablePayments(terminal),
                  icon: const Icon(Icons.power_settings_new_outlined),
                  label: const Text('Отключить платежный терминал'),
                  style: FilledButton.styleFrom(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 18,
                      vertical: 16,
                    ),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                ),
              ],
            ],
          );
          if (compact) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [details, const SizedBox(height: 22), actions],
            );
          }
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(flex: 7, child: details),
              const SizedBox(width: 28),
              SizedBox(width: 420, child: actions),
            ],
          );
        },
      ),
    );
  }
}

class _TasksPage extends StatelessWidget {
  const _TasksPage({
    required this.payload,
    required this.selectedTask,
    required this.commentsPayload,
    required this.loading,
    required this.commentsLoading,
    required this.error,
    required this.clients,
    required this.onRefresh,
    required this.onCreateTask,
    required this.onOpenComments,
    required this.onAddComment,
    required this.onCloseComments,
  });

  final TasksPayload? payload;
  final SupportTask? selectedTask;
  final TaskCommentsPayload? commentsPayload;
  final bool loading;
  final bool commentsLoading;
  final String? error;
  final List<ClientSummary> clients;
  final Future<void> Function() onRefresh;
  final Future<void> Function(TaskDraft draft) onCreateTask;
  final ValueChanged<SupportTask> onOpenComments;
  final Future<void> Function(SupportTask task, String content) onAddComment;
  final VoidCallback onCloseComments;

  Future<void> _openCreateDialog(BuildContext context) async {
    final title = TextEditingController();
    final description = TextEditingController();
    final terminal = TextEditingController();
    final equipment = TextEditingController();
    final comment = TextEditingController();
    String clientId = '';
    String issueType = '';
    final draft = await showDialog<TaskDraft>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Создать заявку'),
          content: SizedBox(
            width: 720,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: title,
                    decoration: const InputDecoration(
                      labelText: 'Тема',
                      hintText: 'Например: ошибка VMS',
                    ),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: clientId,
                    decoration: const InputDecoration(labelText: 'Клиент'),
                    items: [
                      const DropdownMenuItem(
                        value: '',
                        child: Text('Без привязки'),
                      ),
                      ...clients.map(
                        (client) => DropdownMenuItem(
                          value: client.id,
                          child: Text(client.name),
                        ),
                      ),
                    ],
                    onChanged: (value) =>
                        setDialogState(() => clientId = value ?? ''),
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 12,
                    runSpacing: 12,
                    children: [
                      SizedBox(
                        width: 220,
                        child: DropdownButtonFormField<String>(
                          initialValue: issueType,
                          decoration: const InputDecoration(
                            labelText: 'Тип заявки',
                          ),
                          items: const [
                            DropdownMenuItem(
                              value: '',
                              child: Text('Не указано'),
                            ),
                            DropdownMenuItem(
                              value: 'service',
                              child: Text('Обслуживание'),
                            ),
                            DropdownMenuItem(
                              value: 'ru',
                              child: Text('Своя сумма'),
                            ),
                          ],
                          onChanged: (value) =>
                              setDialogState(() => issueType = value ?? ''),
                        ),
                      ),
                      SizedBox(
                        width: 220,
                        child: TextField(
                          controller: terminal,
                          decoration: const InputDecoration(
                            labelText: 'Терминал',
                            hintText: 'Unit ID / S/N / TID',
                          ),
                        ),
                      ),
                      SizedBox(
                        width: 220,
                        child: TextField(
                          controller: equipment,
                          decoration: const InputDecoration(
                            labelText: 'Оборудование',
                            hintText: 'ID Okdesk',
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: description,
                    minLines: 5,
                    maxLines: 8,
                    decoration: const InputDecoration(
                      labelText: 'Описание',
                      hintText:
                          'Опишите проблему, адрес, контакт и что нужно сделать',
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: comment,
                    minLines: 3,
                    maxLines: 5,
                    decoration: const InputDecoration(
                      labelText: 'Комментарий',
                      hintText: 'Комментарий для Okdesk',
                    ),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Отмена'),
            ),
            FilledButton(
              onPressed: () {
                Navigator.of(context).pop(
                  TaskDraft(
                    title: title.text.trim(),
                    description: description.text.trim(),
                    clientId: clientId,
                    terminalRef: terminal.text.trim(),
                    equipmentRef: equipment.text.trim(),
                    issueType: issueType,
                    comment: comment.text.trim(),
                  ),
                );
              },
              child: const Text('Создать'),
            ),
          ],
        ),
      ),
    );
    title.dispose();
    description.dispose();
    terminal.dispose();
    equipment.dispose();
    comment.dispose();
    if (draft == null) return;
    await onCreateTask(draft);
  }

  @override
  Widget build(BuildContext context) {
    final tasks = payload?.tasks ?? const <SupportTask>[];
    return _Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SectionHeader(
            title: 'Задачи',
            subtitle: payload?.integrationConfigured == true
                ? 'Интеграция с Okdesk настроена'
                : 'Интеграция с Okdesk не настроена',
            loading: loading,
            onRefresh: onRefresh,
          ),
          const SizedBox(height: 14),
          Align(
            alignment: Alignment.centerLeft,
            child: FilledButton.icon(
              onPressed: loading ? null : () => _openCreateDialog(context),
              icon: const Icon(Icons.add_task),
              label: const Text('Создать заявку'),
            ),
          ),
          if (error != null) ...[
            const SizedBox(height: 14),
            _ErrorBanner(error: error!),
          ],
          const SizedBox(height: 18),
          if (loading && payload == null)
            const Center(
              child: Padding(
                padding: EdgeInsets.all(48),
                child: CircularProgressIndicator(),
              ),
            )
          else if (tasks.isEmpty)
            const _EmptyState(text: 'Задач пока нет')
          else
            ...tasks.map(
              (task) => _TaskTile(
                task: task,
                selected: selectedTask?.id == task.id,
                onComments: () => onOpenComments(task),
              ),
            ),
          if (selectedTask != null) ...[
            const SizedBox(height: 18),
            _TaskCommentsPanel(
              task: selectedTask!,
              payload: commentsPayload,
              loading: commentsLoading,
              onAddComment: onAddComment,
              onClose: onCloseComments,
            ),
          ],
        ],
      ),
    );
  }
}

class _TaskTile extends StatelessWidget {
  const _TaskTile({
    required this.task,
    required this.selected,
    required this.onComments,
  });

  final SupportTask task;
  final bool selected;
  final VoidCallback onComments;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: selected ? const Color(0xFFF2FBF9) : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: selected ? const Color(0xFF1B8377) : const Color(0xFFD8E2EC),
        ),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final compact = constraints.maxWidth < 760;
          final body = Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                task.title.isEmpty ? 'Без темы' : task.title,
                style: const TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w900,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                task.description.isEmpty
                    ? 'Описание не добавлено'
                    : task.description,
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 8),
              Text(
                [
                  _formatDateTime(task.createdAt),
                  if (task.clientName.isNotEmpty) task.clientName,
                  if (task.terminalRef.isNotEmpty)
                    'Терминал ${task.terminalRef}',
                  if (task.externalId.isNotEmpty)
                    'Support ID ${task.externalId}',
                ].join(' · '),
                style: const TextStyle(color: Color(0xFF65728A)),
              ),
              if (task.lastError.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  task.lastError,
                  style: const TextStyle(color: Color(0xFFC23232)),
                ),
              ],
            ],
          );
          final actions = Wrap(
            spacing: 10,
            runSpacing: 10,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Chip(
                label: Text(task.statusLabel),
                labelStyle: TextStyle(
                  color: task.statusColor,
                  fontWeight: FontWeight.w800,
                ),
                backgroundColor: task.statusColor.withAlpha(22),
              ),
              FilledButton.tonal(
                onPressed: onComments,
                child: const Text('Комментарии'),
              ),
            ],
          );
          if (compact) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [body, const SizedBox(height: 12), actions],
            );
          }
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: body),
              const SizedBox(width: 16),
              actions,
            ],
          );
        },
      ),
    );
  }
}

class _TaskCommentsPanel extends StatelessWidget {
  const _TaskCommentsPanel({
    required this.task,
    required this.payload,
    required this.loading,
    required this.onAddComment,
    required this.onClose,
  });

  final SupportTask task;
  final TaskCommentsPayload? payload;
  final bool loading;
  final Future<void> Function(SupportTask task, String content) onAddComment;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final comments = payload?.comments ?? const <TaskComment>[];
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FBFD),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFD8E2EC)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Комментарии: ${task.title}',
                  style: Theme.of(
                    context,
                  ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w900),
                ),
              ),
              IconButton.filledTonal(
                onPressed: onClose,
                icon: const Icon(Icons.close),
              ),
            ],
          ),
          const SizedBox(height: 12),
          _TaskCommentComposer(
            task: task,
            loading: loading,
            onAddComment: onAddComment,
          ),
          const SizedBox(height: 16),
          if (loading)
            const Center(
              child: Padding(
                padding: EdgeInsets.all(32),
                child: CircularProgressIndicator(),
              ),
            )
          else if (comments.isEmpty)
            const _EmptyState(text: 'Комментариев пока нет')
          else
            ...comments.map((comment) => _CommentBubble(comment: comment)),
        ],
      ),
    );
  }
}

class _TaskCommentComposer extends StatefulWidget {
  const _TaskCommentComposer({
    required this.task,
    required this.loading,
    required this.onAddComment,
  });

  final SupportTask task;
  final bool loading;
  final Future<void> Function(SupportTask task, String content) onAddComment;

  @override
  State<_TaskCommentComposer> createState() => _TaskCommentComposerState();
}

class _TaskCommentComposerState extends State<_TaskCommentComposer> {
  final _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final text = _controller.text.trim();
    if (text.isEmpty) return;
    await widget.onAddComment(widget.task, text);
    if (!mounted) return;
    _controller.clear();
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: TextField(
            controller: _controller,
            minLines: 2,
            maxLines: 4,
            enabled: !widget.loading,
            decoration: const InputDecoration(
              labelText: 'Новый комментарий',
              hintText: 'Напишите ответ для Okdesk',
            ),
          ),
        ),
        const SizedBox(width: 12),
        FilledButton.icon(
          onPressed: widget.loading ? null : _submit,
          icon: const Icon(Icons.send),
          label: const Text('Отправить'),
        ),
      ],
    );
  }
}

class _CommentBubble extends StatelessWidget {
  const _CommentBubble({required this.comment});

  final TaskComment comment;

  @override
  Widget build(BuildContext context) {
    final employee = comment.authorType == 'employee';
    return Align(
      alignment: employee ? Alignment.centerLeft : Alignment.centerRight,
      child: Container(
        width: double.infinity,
        constraints: const BoxConstraints(maxWidth: 760),
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: employee ? Colors.white : const Color(0xFFEAF3FF),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFFD8E2EC)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    comment.authorName,
                    style: const TextStyle(fontWeight: FontWeight.w900),
                  ),
                ),
                Text(
                  _formatDateTime(comment.publishedAt),
                  style: const TextStyle(color: Color(0xFF65728A)),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              comment.contentText.trim().isEmpty
                  ? '-'
                  : comment.contentText.trim(),
            ),
          ],
        ),
      ),
    );
  }
}

class _KnowledgePage extends StatefulWidget {
  const _KnowledgePage({
    required this.knowledgeBase,
    required this.loading,
    required this.error,
    required this.onRefresh,
  });

  final KnowledgeBase? knowledgeBase;
  final bool loading;
  final String? error;
  final Future<void> Function() onRefresh;

  @override
  State<_KnowledgePage> createState() => _KnowledgePageState();
}

class _KnowledgePageState extends State<_KnowledgePage> {
  KnowledgeFolder? _folder;
  KnowledgeLesson? _lesson;

  @override
  Widget build(BuildContext context) {
    final folders = widget.knowledgeBase?.folders ?? const <KnowledgeFolder>[];
    return _Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SectionHeader(
            title: 'База знаний',
            subtitle: 'Уроки, инструкции и внутренние материалы',
            loading: widget.loading,
            onRefresh: widget.onRefresh,
          ),
          if (widget.error != null) ...[
            const SizedBox(height: 14),
            _ErrorBanner(error: widget.error!),
          ],
          const SizedBox(height: 18),
          if (widget.loading && widget.knowledgeBase == null)
            const Center(
              child: Padding(
                padding: EdgeInsets.all(48),
                child: CircularProgressIndicator(),
              ),
            )
          else if (_lesson != null && _folder != null)
            _KnowledgeLessonReader(
              folder: _folder!,
              lesson: _lesson!,
              onBack: () => setState(() => _lesson = null),
            )
          else if (_folder != null)
            _KnowledgeFolderView(
              folder: _folder!,
              onBack: () => setState(() => _folder = null),
              onOpenLesson: (lesson) => setState(() => _lesson = lesson),
            )
          else if (folders.isEmpty)
            const _EmptyState(text: 'В базе знаний пока нет папок')
          else
            Column(
              children: folders
                  .map(
                    (folder) => _KnowledgeFolderTile(
                      folder: folder,
                      onTap: () => setState(() {
                        _folder = folder;
                        _lesson = null;
                      }),
                    ),
                  )
                  .toList(),
            ),
        ],
      ),
    );
  }
}

class _KnowledgeFolderTile extends StatelessWidget {
  const _KnowledgeFolderTile({required this.folder, required this.onTap});

  final KnowledgeFolder folder;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: const Color(0xFFD8E2EC)),
        ),
        child: Row(
          children: [
            Container(
              width: 12,
              height: 48,
              decoration: BoxDecoration(
                color: folder.color,
                borderRadius: BorderRadius.circular(99),
              ),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    folder.title,
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    folder.description.isEmpty
                        ? 'Описание не добавлено'
                        : folder.description,
                    style: const TextStyle(color: Color(0xFF65728A)),
                  ),
                ],
              ),
            ),
            Chip(label: Text('${folder.lessons.length} урок(ов)')),
            const SizedBox(width: 8),
            const Icon(Icons.chevron_right, color: Color(0xFF65728A)),
          ],
        ),
      ),
    );
  }
}

class _KnowledgeFolderView extends StatelessWidget {
  const _KnowledgeFolderView({
    required this.folder,
    required this.onBack,
    required this.onOpenLesson,
  });

  final KnowledgeFolder folder;
  final VoidCallback onBack;
  final ValueChanged<KnowledgeLesson> onOpenLesson;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        FilledButton.tonalIcon(
          onPressed: onBack,
          icon: const Icon(Icons.arrow_back),
          label: const Text('Назад к папкам'),
        ),
        const SizedBox(height: 16),
        Text(
          folder.title,
          style: Theme.of(
            context,
          ).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w900),
        ),
        const SizedBox(height: 8),
        Text(
          folder.description.isEmpty
              ? 'Описание не добавлено'
              : folder.description,
          style: const TextStyle(color: Color(0xFF65728A)),
        ),
        const SizedBox(height: 18),
        if (folder.lessons.isEmpty)
          const _EmptyState(text: 'В папке пока нет уроков')
        else
          ...folder.lessons.map(
            (lesson) => _KnowledgeLessonTile(
              lesson: lesson,
              color: folder.color,
              onTap: () => onOpenLesson(lesson),
            ),
          ),
      ],
    );
  }
}

class _KnowledgeLessonTile extends StatelessWidget {
  const _KnowledgeLessonTile({
    required this.lesson,
    required this.color,
    required this.onTap,
  });

  final KnowledgeLesson lesson;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFFD8E2EC)),
        ),
        child: Row(
          children: [
            CircleAvatar(
              backgroundColor: color.withAlpha(28),
              child: Icon(
                lesson.hasMedia ? Icons.play_lesson : Icons.article,
                color: color,
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    lesson.title,
                    style: const TextStyle(fontWeight: FontWeight.w900),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    lesson.description.isEmpty
                        ? 'Описание не добавлено'
                        : lesson.description,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Color(0xFF65728A)),
                  ),
                ],
              ),
            ),
            if (lesson.duration.isNotEmpty) Chip(label: Text(lesson.duration)),
            const SizedBox(width: 8),
            const Icon(Icons.chevron_right, color: Color(0xFF65728A)),
          ],
        ),
      ),
    );
  }
}

class _KnowledgeLessonReader extends StatelessWidget {
  const _KnowledgeLessonReader({
    required this.folder,
    required this.lesson,
    required this.onBack,
  });

  final KnowledgeFolder folder;
  final KnowledgeLesson lesson;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        FilledButton.tonalIcon(
          onPressed: onBack,
          icon: const Icon(Icons.arrow_back),
          label: const Text('Назад к урокам'),
        ),
        const SizedBox(height: 18),
        Text(
          folder.title,
          style: TextStyle(color: folder.color, fontWeight: FontWeight.w900),
        ),
        const SizedBox(height: 8),
        Text(
          lesson.title,
          style: Theme.of(
            context,
          ).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w900),
        ),
        if (lesson.duration.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(
            lesson.duration,
            style: const TextStyle(color: Color(0xFF65728A)),
          ),
        ],
        const SizedBox(height: 18),
        if (lesson.sourceUrl.isNotEmpty || lesson.videoUrl.isNotEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(18),
            margin: const EdgeInsets.only(bottom: 18),
            decoration: BoxDecoration(
              color: const Color(0xFFF2F6FA),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFFD8E2EC)),
            ),
            child: Text(
              lesson.sourceUrl.isNotEmpty
                  ? 'Видео: ${lesson.sourceUrl}'
                  : 'Текстовый урок',
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
          ),
        Text(
          lesson.description.isEmpty
              ? 'Описание не добавлено'
              : lesson.description,
          style: const TextStyle(fontSize: 16, height: 1.5),
        ),
        if (lesson.images.isNotEmpty) ...[
          const SizedBox(height: 18),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: lesson.images
                .map(
                  (image) => Chip(
                    avatar: const Icon(Icons.image, size: 18),
                    label: Text(
                      image.fileName.isEmpty ? 'Изображение' : image.fileName,
                    ),
                  ),
                )
                .toList(),
          ),
        ],
      ],
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({
    required this.title,
    required this.subtitle,
    required this.loading,
    required this.onRefresh,
  });

  final String title;
  final String subtitle;
  final bool loading;
  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 16,
      runSpacing: 12,
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: Theme.of(
                context,
              ).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w900),
            ),
            const SizedBox(height: 6),
            Text(subtitle, style: const TextStyle(color: Color(0xFF65728A))),
          ],
        ),
        FilledButton.tonalIcon(
          onPressed: loading ? null : onRefresh,
          icon: loading
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.refresh),
          label: const Text('Обновить'),
        ),
      ],
    );
  }
}

enum _ClientCardAction { qr, edit, service, delete }

class _ClientOverflowMenu extends StatelessWidget {
  const _ClientOverflowMenu({
    required this.client,
    required this.onQrPayment,
    required this.onSetServiceStopped,
    required this.onDeleteClient,
    required this.onEditClient,
  });

  final ClientSummary client;
  final VoidCallback onQrPayment;
  final VoidCallback onSetServiceStopped;
  final VoidCallback onDeleteClient;
  final VoidCallback? onEditClient;

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<_ClientCardAction>(
      tooltip: 'Действия',
      icon: const Icon(Icons.more_vert_rounded),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      offset: const Offset(0, 12),
      onSelected: (action) {
        switch (action) {
          case _ClientCardAction.qr:
            onQrPayment();
          case _ClientCardAction.edit:
            onEditClient?.call();
          case _ClientCardAction.service:
            onSetServiceStopped();
          case _ClientCardAction.delete:
            onDeleteClient();
        }
      },
      itemBuilder: (context) => [
        PopupMenuItem(
          value: _ClientCardAction.qr,
          enabled: !client.serviceStopped && client.balance > 0,
          child: const _ClientMenuRow(
            icon: Icons.qr_code_2_rounded,
            label: 'Оплатить QR',
          ),
        ),
        if (onEditClient != null)
          const PopupMenuItem(
            value: _ClientCardAction.edit,
            child: _ClientMenuRow(icon: Icons.edit_outlined, label: 'Изменить'),
          ),
        PopupMenuItem(
          value: _ClientCardAction.service,
          child: _ClientMenuRow(
            icon: client.serviceStopped
                ? Icons.play_circle_outline
                : Icons.pause_circle_outline,
            label: client.serviceStopped
                ? 'Вернуть в обслуживание'
                : 'Снят с обслуживания',
          ),
        ),
        const PopupMenuItem(
          value: _ClientCardAction.delete,
          child: _ClientMenuRow(
            icon: Icons.delete_outline,
            label: 'Удалить',
            danger: true,
          ),
        ),
      ],
    );
  }
}

class _ClientMenuRow extends StatelessWidget {
  const _ClientMenuRow({
    required this.icon,
    required this.label,
    this.danger = false,
  });

  final IconData icon;
  final String label;
  final bool danger;

  @override
  Widget build(BuildContext context) {
    final color = danger ? const Color(0xFFDC2626) : _payterInk;
    return Row(
      children: [
        Icon(icon, size: 19, color: color),
        const SizedBox(width: 10),
        Text(
          label,
          style: TextStyle(color: color, fontWeight: FontWeight.w800),
        ),
      ],
    );
  }
}

class _SmallStat extends StatelessWidget {
  const _SmallStat({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 140,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(color: Color(0xFF65728A))),
          const SizedBox(height: 3),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w900)),
        ],
      ),
    );
  }
}

class _Panel extends StatelessWidget {
  const _Panel({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _line),
        boxShadow: const [
          BoxShadow(color: _cardShadow, blurRadius: 24, offset: Offset(0, 10)),
        ],
      ),
      child: Padding(padding: const EdgeInsets.all(20), child: child),
    );
  }
}

class _SideNavigation extends StatelessWidget {
  const _SideNavigation({
    required this.selected,
    required this.onSelected,
    required this.isAdmin,
    this.clientCabinetTab = ClientCabinetTab.monitoring,
    this.onClientCabinetTabSelected,
    this.closeOnSelected = false,
  });

  final AppSection selected;
  final ValueChanged<AppSection> onSelected;
  final bool isAdmin;
  final ClientCabinetTab clientCabinetTab;
  final ValueChanged<ClientCabinetTab>? onClientCabinetTabSelected;
  final bool closeOnSelected;

  void _select(BuildContext context, AppSection section) {
    if (closeOnSelected) {
      Scaffold.maybeOf(context)?.closeDrawer();
    }
    onSelected(section);
  }

  void _openDocuments(BuildContext context) {
    if (closeOnSelected) {
      Scaffold.maybeOf(context)?.closeDrawer();
    }
    openRegistrationDocuments();
  }

  void _selectClientTab(BuildContext context, ClientCabinetTab tab) {
    if (closeOnSelected) {
      Scaffold.maybeOf(context)?.closeDrawer();
    }
    onClientCabinetTabSelected?.call(tab);
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 280,
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [_sidebarTop, _sidebarBottom],
        ),
      ),
      padding: const EdgeInsets.fromLTRB(18, 28, 18, 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SizedBox(
            width: double.infinity,
            child: _BrandMark(inverted: true),
          ),
          const SizedBox(height: 28),
          if (!isAdmin) ...[
            _NavItem(
              icon: Icons.monitor_heart_outlined,
              label: 'Мониторинг',
              selected: clientCabinetTab == ClientCabinetTab.monitoring,
              onTap: () =>
                  _selectClientTab(context, ClientCabinetTab.monitoring),
            ),
            _NavItem(
              icon: Icons.storefront_outlined,
              label: 'Терминалы',
              selected: clientCabinetTab == ClientCabinetTab.terminals,
              onTap: () =>
                  _selectClientTab(context, ClientCabinetTab.terminals),
            ),
          ] else
            _NavItem(
              icon: Icons.dashboard_outlined,
              label: 'Дашборд',
              selected: selected == AppSection.dashboard,
              onTap: () => _select(context, AppSection.dashboard),
            ),
          if (isAdmin) ...[
            _NavItem(
              icon: Icons.price_change_outlined,
              label: 'Тарифы',
              selected: selected == AppSection.tariffs,
              onTap: () => _select(context, AppSection.tariffs),
            ),
            _NavItem(
              icon: Icons.storefront_outlined,
              label: 'Клиенты',
              selected: selected == AppSection.clients,
              onTap: () => _select(context, AppSection.clients),
            ),
            _NavItem(
              icon: Icons.assignment_outlined,
              label: 'Заявки',
              selected: selected == AppSection.tasks,
              onTap: () => _select(context, AppSection.tasks),
            ),
            _NavItem(
              icon: Icons.library_books_outlined,
              label: 'База знаний',
              selected: selected == AppSection.knowledge,
              onTap: () => _select(context, AppSection.knowledge),
            ),
            _NavItem(
              icon: Icons.description_outlined,
              label: 'Документы',
              selected: false,
              onTap: () => _openDocuments(context),
            ),
          ],
          const Spacer(),
          if (!isAdmin)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.white.withAlpha(8),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.white.withAlpha(20)),
              ),
              child: const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.headset_mic_outlined, color: _vendotekAmber),
                  SizedBox(height: 10),
                  Text(
                    'Техподдержка',
                    style: TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  SizedBox(height: 4),
                  Text(
                    '+996 506 535996',
                    style: TextStyle(color: Color(0xFFB8C4D6), fontSize: 12),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  const _NavItem({
    required this.icon,
    required this.label,
    this.selected = false,
    this.onTap,
  });

  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final itemColor = selected
        ? _payterInk
        : onTap == null
        ? const Color(0xFF7F8EA3)
        : Colors.white;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(9),
      child: Container(
        width: double.infinity,
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        decoration: BoxDecoration(
          color: selected ? _vendotekAmber : Colors.transparent,
          borderRadius: BorderRadius.circular(9),
          boxShadow: selected
              ? const [
                  BoxShadow(
                    color: Color(0x33FFD51D),
                    blurRadius: 16,
                    offset: Offset(0, 8),
                  ),
                ]
              : null,
        ),
        child: Row(
          children: [
            Icon(icon, size: 20, color: itemColor),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: itemColor, fontWeight: FontWeight.w900),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _BrandMark extends StatelessWidget {
  const _BrandMark({this.inverted = false});

  final bool inverted;

  @override
  Widget build(BuildContext context) {
    final titleStyle = TextStyle(
      fontSize: inverted ? 20 : 24,
      height: 1.08,
      fontWeight: FontWeight.w900,
      color: inverted ? Colors.white : _payterInk,
      letterSpacing: 0,
    );

    return Row(
      mainAxisSize: inverted ? MainAxisSize.max : MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Icon(
          Icons.point_of_sale_outlined,
          color: inverted ? _vendotekYellow : _vendotekAmber,
          size: inverted ? 30 : 32,
        ),
        SizedBox(width: inverted ? 10 : 12),
        Flexible(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                inverted ? 'Платежные\nтерминалы' : 'Платежные терминалы',
                maxLines: inverted ? 2 : 1,
                overflow: TextOverflow.ellipsis,
                softWrap: inverted,
                style: titleStyle,
              ),
              if (inverted) ...[
                const SizedBox(height: 6),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 7,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: _vendotekYellow,
                    borderRadius: BorderRadius.circular(5),
                  ),
                  child: const Text(
                    'CRM',
                    style: TextStyle(
                      color: _payterInk,
                      fontWeight: FontWeight.w900,
                      fontSize: 10,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class _ErrorBanner extends StatelessWidget {
  const _ErrorBanner({required this.error});

  final String error;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFFFFEBEC),
        border: Border.all(color: const Color(0xFFFFB5B8)),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Text(
        error,
        style: const TextStyle(
          color: Color(0xFFC23232),
          fontWeight: FontWeight.w800,
        ),
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        border: Border.all(
          color: const Color(0xFFD8E2EC),
          style: BorderStyle.solid,
        ),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Text(text, style: const TextStyle(color: Color(0xFF65728A))),
    );
  }
}

String _money(int value) {
  final raw = value.abs().toString();
  final buffer = StringBuffer();
  for (var i = 0; i < raw.length; i++) {
    final fromEnd = raw.length - i;
    buffer.write(raw[i]);
    if (fromEnd > 1 && fromEnd % 3 == 1) buffer.write(' ');
  }
  return value < 0 ? '-$buffer' : buffer.toString();
}
