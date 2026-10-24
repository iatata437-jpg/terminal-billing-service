const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const STATE_KEYS = [
  "billingModes",
  "terminalBillingModes",
  "terminalCustomRates",
  "qrPayments",
  "terminalDocuments",
  "terminalPaymentCommands",
  "terminalAutoTasks",
  "notifications",
  "notificationErrorState",
  "knowledgeBase",
  "clientRegistrations",
  "tasks",
  "vendotekTransactions",
  "vendotekTransactionSync",
  "terminalStatsCache",
  "vendotekClientsCache",
  "dashboardAnalyticsCache",
  "availabilityHistory",
  "availabilityDaily",
  "sessions"
];

function createSqlStore({
  dbPath,
  legacyJsonPath,
  normalizeDb,
  clientFlushDelayMs = 100,
  stateFlushDelayMs = 5000
}) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA temp_store = MEMORY;

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT,
      inn TEXT,
      tms TEXT,
      clientEmail TEXT,
      contractNumber TEXT,
      serviceStopped INTEGER DEFAULT 0,
      data TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_clients_tms ON clients(tms);
    CREATE INDEX IF NOT EXISTS idx_clients_name ON clients(name);
    CREATE INDEX IF NOT EXISTS idx_clients_service_stopped ON clients(serviceStopped);
  `);

  const clientColumns = new Set(db.prepare("PRAGMA table_info(clients)").all().map(row => row.name));
  if (!clientColumns.has("clientEmail")) {
    db.exec("ALTER TABLE clients ADD COLUMN clientEmail TEXT");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_clients_email ON clients(clientEmail)");

  const statements = {
    countClients: db.prepare("SELECT COUNT(*) AS count FROM clients"),
    countState: db.prepare("SELECT COUNT(*) AS count FROM app_state"),
    getMeta: db.prepare("SELECT value FROM meta WHERE key = ?"),
    setMeta: db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)"),
    listClients: db.prepare("SELECT data FROM clients ORDER BY rowid ASC"),
    listClientIds: db.prepare("SELECT id FROM clients"),
    listState: db.prepare("SELECT key, value FROM app_state"),
    clearClients: db.prepare("DELETE FROM clients"),
    deleteClient: db.prepare("DELETE FROM clients WHERE id = ?"),
    upsertClient: db.prepare(`
      INSERT OR REPLACE INTO clients (
        id, name, inn, tms, clientEmail, contractNumber, serviceStopped, data, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
    upsertState: db.prepare(`
      INSERT OR REPLACE INTO app_state (key, value, updatedAt)
      VALUES (?, ?, ?)
    `)
  };

  function saveClients(normalized) {
    const now = new Date().toISOString();
    db.exec("BEGIN IMMEDIATE");
    try {
      const nextIds = new Set();
      for (const client of normalized.clients || []) {
        const id = String(client.id || client.tms || client.name || cryptoLikeId(client));
        nextIds.add(id);
        statements.upsertClient.run(
          id,
          String(client.name || client.legalName || ""),
          String(client.inn || ""),
          String(client.tms || ""),
          String(client.clientEmail || ""),
          String(client.contractNumber || ""),
          client.serviceStopped ? 1 : 0,
          JSON.stringify({ ...client, id }),
          now
        );
      }

      for (const row of statements.listClientIds.all()) {
        if (!nextIds.has(row.id)) statements.deleteClient.run(row.id);
      }

      statements.setMeta.run("schemaVersion", "1");
      statements.setMeta.run("lastClientFlushAt", now);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  function saveState(normalized) {
    const now = new Date().toISOString();
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const key of STATE_KEYS) {
        statements.upsertState.run(key, JSON.stringify(normalized[key] ?? null), now);
      }

      statements.setMeta.run("schemaVersion", "1");
      statements.setMeta.run("lastStateFlushAt", now);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  let cache = null;
  let clientFlushTimer = null;
  let stateFlushTimer = null;
  let isClientFlushing = false;
  let isStateFlushing = false;
  let pendingClientFlush = false;
  let pendingStateFlush = false;

  function hasSqlData() {
    return Boolean(statements.countClients.get().count || statements.countState.get().count);
  }

  function migrateFromJsonIfNeeded() {
    if (process.env.MIGRATE_JSON_TO_SQL !== "true") return;

    const migrated = statements.getMeta.get("migratedFromJson");
    if (migrated || hasSqlData() || !fs.existsSync(legacyJsonPath)) return;

    const json = fs.readFileSync(legacyJsonPath, "utf8").replace(/^\uFEFF/, "");
    const normalized = normalizeDb(JSON.parse(json || "{}"));
    flushSync(normalized);
    statements.setMeta.run("migratedFromJson", new Date().toISOString());
  }

  function loadFromSql() {
    const result = {};
    result.clients = statements.listClients.all().map((row) => safeJson(row.data, null)).filter(Boolean);

    for (const row of statements.listState.all()) {
      result[row.key] = safeJson(row.value, null);
    }

    return normalizeDb(result);
  }

  function flushSync(dbObject = cache) {
    if (!dbObject) return;
    const normalized = normalizeDb(dbObject);
    saveClients(normalized);
    saveState(normalized);
    cache = normalized;
    pendingClientFlush = false;
    pendingStateFlush = false;
  }

  function flushClientsSync(dbObject = cache) {
    if (!dbObject) return;
    const normalized = normalizeDb(dbObject);
    saveClients(normalized);
    cache = normalized;
    pendingClientFlush = false;
  }

  function flushStateSync(dbObject = cache) {
    if (!dbObject) return;
    const normalized = normalizeDb(dbObject);
    saveState(normalized);
    cache = normalized;
    pendingStateFlush = false;
  }

  function scheduleTimer(currentTimer, delayMs, callback) {
    if (currentTimer) return currentTimer;

    const timer = setTimeout(callback, delayMs);
    if (typeof timer.unref === "function") timer.unref();
    return timer;
  }

  function flushSoon() {
    pendingClientFlush = true;
    pendingStateFlush = true;

    clientFlushTimer = scheduleTimer(clientFlushTimer, clientFlushDelayMs, () => {
      clientFlushTimer = null;
      if (isClientFlushing || !pendingClientFlush) return;
      try {
        isClientFlushing = true;
        flushClientsSync(cache);
      } finally {
        isClientFlushing = false;
      }
    });

    stateFlushTimer = scheduleTimer(stateFlushTimer, stateFlushDelayMs, () => {
      stateFlushTimer = null;
      if (isStateFlushing || !pendingStateFlush) return;
      try {
        isStateFlushing = true;
        flushStateSync(cache);
      } finally {
        isStateFlushing = false;
      }
    });
  }

  function readDb() {
    if (cache) return cache;
    migrateFromJsonIfNeeded();
    cache = loadFromSql();
    return cache;
  }

  function writeDb(dbObject) {
    cache = normalizeDb(dbObject || {});
    flushSoon();
    return cache;
  }

  function close() {
    if (clientFlushTimer) {
      clearTimeout(clientFlushTimer);
      clientFlushTimer = null;
    }
    if (stateFlushTimer) {
      clearTimeout(stateFlushTimer);
      stateFlushTimer = null;
    }
    flushSync(cache);
    db.close();
  }

  return {
    readDb,
    writeDb,
    flushSync,
    close,
    path: dbPath
  };
}

function safeJson(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function cryptoLikeId(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url").slice(0, 24);
}

module.exports = { createSqlStore };
