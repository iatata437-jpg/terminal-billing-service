import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";

const repoRoot = path.resolve(import.meta.dirname, "..");
const serverPath = path.join(repoRoot, "server.js");
const startedServers = [];

afterEach(async () => {
  while (startedServers.length) {
    const child = startedServers.pop();
    child.kill();
    await new Promise((resolve) => child.once("exit", resolve));
  }
});

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = http.createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

async function startServer(seedDb) {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "payter-adversarial-"));
  fs.writeFileSync(path.join(dataDir, "db.json"), JSON.stringify(seedDb, null, 2));

  const child = spawn(process.execPath, [serverPath], {
    cwd: repoRoot,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      USE_SQL_DB: "false",
      DISABLE_TERMINAL_AUTOMATION: "true",
      BEPAY_QR_STATUS_POLL_MS: "0",
      VENDOTEK_HOST: "http://127.0.0.1:9",
      VENDOTEK_EMAIL: "",
      VENDOTEK_PASSWORD: "",
      VENDOTEK_TRANSACTION_RANGE_PAGES: "1",
      VENDOTEK_CACHE_TTL_MS: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  startedServers.push(child);
  await waitForServer(child, port);
  return `http://127.0.0.1:${port}`;
}

function waitForServer(child, port) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + 8_000;
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.once("exit", (code) => reject(new Error(`server exited early: ${code}\n${stderr}`)));

    const ping = async () => {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/favicon.ico`);
        if (response.status === 204) return resolve();
      } catch {}
      if (Date.now() > deadline) {
        return reject(new Error(`server did not start\n${stderr}`));
      }
      setTimeout(ping, 100);
    };
    ping();
  });
}

async function getJson(url, options = {}) {
  const response = await fetch(url, options);
  const json = await response.json();
  return { response, json };
}

function clientSession() {
  return {
    id: "client-session",
    role: "client",
    email: "client@example.com",
    name: "Client User",
    organization: "victim-org",
    allowedOrgs: ["victim-org"],
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
  };
}

function baseDb(overrides = {}) {
  return {
    clients: [],
    reportAllowedTerminals: [],
    transactions: [],
    vendotekTransactions: {},
    sessions: {},
    ...overrides,
  };
}

test("attack: report API returns terminal totals without any login session", async () => {
  const baseUrl = await startServer(baseDb({
    reportAllowedTerminals: [
      { serialNumber: "221400030116", name: "Test terminal" },
    ],
    transactions: [
      {
        terminalNumber: "221400030116",
        transactionDate: "2026-08-05T10:00:00",
        status: "SUCCESS",
        amount: 1234,
        paymentType: "CARD",
        responseCode: "00",
        bankId: 12,
      },
    ],
  }));

  const { response, json } = await getJson(
    `${baseUrl}/api/v1/report/221400030116?dateFrom=2026-08-01T00:00:00`,
  );

  assert.equal(response.status, 200);
  assert.equal(json.terminalNumber, "221400030116");
  assert.equal(json.totals.totalAmount, 1234);
  assert.equal(json.transactionsCount, 1);
});

test("attack: client-card terminal is treated as report-allowed even when allowlist is empty", async () => {
  const baseUrl = await startServer(baseDb({
    clients: [
      {
        id: "victim-org",
        name: "Victim Organization",
        terminalCount: 1,
        terminals: [
          { id: "unit-1", serialNumber: "221400030116", status: "online" },
        ],
      },
    ],
    transactions: [
      {
        serialNumber: "221400030116",
        transactionDate: "2026-08-05T10:00:00",
        amount: 777,
        paymentType: "CASH",
      },
    ],
  }));

  const { response, json } = await getJson(
    `${baseUrl}/api/v1/report/221400030116?dateFrom=2026-08-01T00:00:00`,
  );

  assert.equal(response.status, 200);
  assert.equal(json.totals.cashAmount, 777);
  assert.notEqual(json.code, "REPORT001");
});

test("attack: includeTransactions leaks operation-level data without authentication", async () => {
  const baseUrl = await startServer(baseDb({
    reportAllowedTerminals: [
      { serialNumber: "221400030116", name: "Test terminal" },
    ],
    transactions: [
      {
        serialNumber: "221400030116",
        transactionDate: "2026-08-06T12:30:00",
        status: "SUCCESS",
        amount: 555,
        paymentType: "QR",
        productCode: "SECRET-SKU-42",
        responseCode: "00",
        bankId: 99,
      },
    ],
  }));

  const { response, json } = await getJson(
    `${baseUrl}/api/v1/report/221400030116?dateFrom=2026-08-01T00:00:00&includeTransactions=1`,
  );

  assert.equal(response.status, 200);
  assert.equal(json.transactions.length, 1);
  assert.equal(json.transactions[0].productCode, "SECRET-SKU-42");
  assert.equal(json.transactions[0].bankId, 99);
});

test("attack: non-admin client session can read dashboard analytics", async () => {
  const session = clientSession();
  const baseUrl = await startServer(baseDb({
    sessions: {
      [session.id]: session,
    },
    dashboardAnalyticsCache: {
      cachedAt: "2026-08-01T00:00:00.000Z",
      analytics: {
        summary: {
          total: 516,
          available: 384,
          availablePercent: 74,
          online: 384,
          error: 11,
          offlineRecent: 18,
          offlineLong: 34,
          offlineStale: 70,
        },
        statuses: {},
        topClients: [{ name: "Victim Organization", total: 99 }],
        history: { last7Days: [], line: { samples: [] } },
        generatedAt: "2026-08-01T00:00:00.000Z",
        appliedFilters: { client: "", region: "", status: "all" },
      },
    },
  }));

  const { response, json } = await getJson(`${baseUrl}/api/dashboard-analytics`, {
    headers: { "X-Session-Id": session.id },
  });

  assert.equal(response.status, 200);
  assert.equal(json.summary.total, 516);
  assert.equal(json.topClients[0].name, "Victim Organization");
});

test("attack: non-admin client session can read global terminal stats", async () => {
  const session = clientSession();
  const baseUrl = await startServer(baseDb({
    sessions: {
      [session.id]: session,
    },
    terminalStatsCache: {
      total: 516,
      online: 384,
      error: 11,
      offlineRecent: 18,
      offlineLong: 34,
      offlineStale: 70,
      updatedAt: "2026-08-01T00:00:00.000Z",
    },
  }));

  const { response, json } = await getJson(`${baseUrl}/api/terminal-stats`, {
    headers: { "X-Session-Id": session.id },
  });

  assert.equal(response.status, 200);
  assert.equal(json.terminalStats.total, 516);
  assert.equal(json.terminalStats.online, 384);
});
