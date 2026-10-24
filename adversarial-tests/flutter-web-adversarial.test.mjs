import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const repoRoot = path.resolve(import.meta.dirname, "..");
const mainDartPath = path.join(repoRoot, "flutter_app", "lib", "main.dart");
const sessionWebPath = path.join(
  repoRoot,
  "flutter_app",
  "lib",
  "session_storage_web.dart",
);
const httpClientWebPath = path.join(
  repoRoot,
  "flutter_app",
  "lib",
  "network",
  "http_client_factory_web.dart",
);
function read(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

test("attack: client dashboard path waits on global /api/clients before role gate", () => {
  const source = read(mainDartPath);
  const dashboardMethod = source.slice(
    source.indexOf("Future<DashboardData> dashboard() async"),
    source.indexOf("Future<List<ClientSummary>> clients() async"),
  );

  const clientsCall = dashboardMethod.indexOf("final loadedClients = await clients()");
  const roleGate = dashboardMethod.indexOf("if (dashboard.user.role != 'admin') return dashboard");

  assert.ok(clientsCall > -1, "dashboard() should contain the /api/clients fetch");
  assert.ok(roleGate > -1, "dashboard() should contain the client role gate");
  assert.ok(
    clientsCall < roleGate,
    "a non-admin dashboard still waits on /api/clients before returning",
  );
});

test("attack: app bootstrap performs network session load during initial widget render", () => {
  const source = read(mainDartPath);
  const bootstrapState = source.slice(
    source.indexOf("class _AppBootstrapState"),
    source.indexOf("class CrmApi"),
  );

  assert.match(bootstrapState, /void initState\(\)[\s\S]*_loadCurrentSession\(\);/);
  assert.match(bootstrapState, /Future<void> _loadCurrentSession\(\) async/);
  assert.match(bootstrapState, /await _api\.currentUser\(\)/);
  assert.match(bootstrapState, /await _api\.dashboard\(\)/);
});

test("attack: web remember-me stores bearer session id in localStorage", () => {
  const source = read(sessionWebPath);

  assert.match(source, /localStorage\.setItem\(/);
  assert.match(source, /payter_crm_remembered_session/);
  assert.match(source, /'sessionId': sessionId/);
  assert.match(source, /'expiresAt': expiresAt\.toIso8601String\(\)/);
});

test("service price editing requires both admin role and the configured admin email", () => {
  const source = read(mainDartPath);

  assert.match(source, /bool get _isAdmin => widget\.dashboard\.user\.role == 'admin'/);
  assert.match(source, /bool get _isAdmin => dashboard\.user\.role == 'admin'/);
  assert.match(
    source,
    /return role == 'admin' &&[\s\S]*email\.trim\(\)\.toLowerCase\(\) ==[\s\S]*'dr\.carter84@gmail\.com'/,
    "service price controls must stay limited to the configured administrator",
  );
});

test("attack: native Flutter build falls back to device localhost API", () => {
  const source = read(mainDartPath);
  const resolver = source.slice(
    source.indexOf("static String _resolveBaseUrl()"),
    source.indexOf("Future<UserProfile?> currentUser() async"),
  );

  assert.match(resolver, /return 'http:\/\/localhost:3000';/);
  assert.match(resolver, /if \(kIsWeb\)/);
});

test("attack: web client sends browser cookies together with explicit session header", () => {
  const source = read(httpClientWebPath);
  const mainSource = read(mainDartPath);

  assert.match(source, /withCredentials\s*=\s*true/);
  assert.match(mainSource, /'X-Session-Id': _sessionId!/);
});
