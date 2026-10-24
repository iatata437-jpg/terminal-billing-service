import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";

const repoRoot = path.resolve(import.meta.dirname, "..");
const serverPath = path.join(repoRoot, "server.js");
const startedProcesses = [];
const startedHttpServers = [];

afterEach(async () => {
  while (startedHttpServers.length) {
    const server = startedHttpServers.pop();
    await new Promise((resolve) => server.close(resolve));
  }
  while (startedProcesses.length) {
    const child = startedProcesses.pop();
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

function adminSession() {
  return {
    id: "admin-session",
    role: "admin",
    email: "dr.carter84@gmail.com",
    name: "Admin",
    organization: null,
    allowedOrgs: [],
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
  };
}

function clientSession(clientId = "victim-org") {
  return {
    id: "client-session",
    role: "client",
    email: "client@example.com",
    name: "Client",
    organization: clientId,
    allowedOrgs: [clientId],
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
  };
}

function baseClient(overrides = {}) {
  return {
    id: "victim-org",
    tms: "victim-org",
    orgCode: "victim-org",
    name: "Victim Organization",
    terminalCount: 1,
    requiredAmount: 1200,
    payments: [],
    ...overrides,
  };
}

function baseDb(overrides = {}) {
  const admin = adminSession();
  const client = clientSession();
  return {
    clients: [baseClient()],
    sessions: {
      [admin.id]: admin,
      [client.id]: client,
    },
    qrPayments: [],
    terminalDocuments: {},
    terminalPaymentCommands: [],
    notifications: [],
    vendotekTransactions: {},
    ...overrides,
  };
}

async function startJsonServer(seedDb, env = {}) {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "payter-payments-"));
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
      VENDOTEK_EMAIL: "",
      VENDOTEK_PASSWORD: "",
      VENDOTEK_API_KEY: "test-vendotek-key",
      VENDOTEK_REQUEST_TIMEOUT_MS: "1000",
      VENDOTEK_PARALLEL_REQUESTS: "1",
      BEPAY_QR_PATH: "/qr/generate",
      BEPAY_STATUS_PATH: "/qr/status",
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  startedProcesses.push(child);
  await waitForServer(child, port);
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    dataDir,
    readDb: () => JSON.parse(fs.readFileSync(path.join(dataDir, "db.json"), "utf8")),
  };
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
      if (Date.now() > deadline) return reject(new Error(`server did not start\n${stderr}`));
      setTimeout(ping, 100);
    };
    ping();
  });
}

async function startFakeVendotek() {
  const port = await freePort();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (req.method === "GET" && url.pathname === "/api/v1/org") {
      res.end(JSON.stringify([{ name: "victim-org", display_name: "Victim Organization" }]));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/v1/org/victim-org/unit") {
      res.end(JSON.stringify([{
        unit_id: "unit-1",
        sn: "221400030116",
        tid: "90527",
        owned_by: "victim-org",
        address: "Test address",
        last_seen_at: new Date().toISOString(),
        modules: [],
      }]));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ message: "not found" }));
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  startedHttpServers.push(server);
  return `http://127.0.0.1:${port}`;
}

async function startFakeBepay({ createStatus = 20, statusPayload = {} } = {}) {
  const port = await freePort();
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyText = Buffer.concat(chunks).toString("utf8");
    requests.push({ method: req.method, url: req.url, bodyText });
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (req.method === "POST" && req.url === "/qr/generate") {
      res.end(JSON.stringify({
        uuid: "bepay-tx-1",
        status: createStatus,
        qr_base64: "ZmFrZS1xcg==",
        amount: JSON.parse(bodyText || "{}").amount,
      }));
      return;
    }
    if (req.method === "GET" && req.url === "/qr/status/bepay-tx-1") {
      res.end(JSON.stringify({
        uuid: "bepay-tx-1",
        status: 50,
        amount: 120000,
        bank_transaction_id: "bank-ok-1",
        ...statusPayload,
      }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ message: "not found" }));
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  startedHttpServers.push(server);
  return { url: `http://127.0.0.1:${port}`, requests };
}

async function jsonRequest(url, { method = "GET", sessionId, body, headers = {} } = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(sessionId ? { "X-Session-Id": sessionId } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json();
  return { response, json };
}

test("happy path: admin can accept several manual payments and balance/status updates", async () => {
  const { baseUrl, readDb } = await startJsonServer(baseDb());

  const first = await jsonRequest(`${baseUrl}/api/payments`, {
    method: "POST",
    sessionId: "admin-session",
    body: { clientId: "victim-org", amount: 500, method: "cash", period: "2026-08" },
  });
  const second = await jsonRequest(`${baseUrl}/api/payments`, {
    method: "POST",
    sessionId: "admin-session",
    body: { clientId: "victim-org", amount: 700, method: "card", period: "2026-08" },
  });

  assert.equal(first.response.status, 201);
  assert.equal(second.response.status, 201);
  assert.equal(second.json.client.paidAmount, 1200);
  assert.equal(second.json.client.balance, 0);
  assert.equal(second.json.client.isPaid, true);

  const client = readDb().clients.find((item) => item.id === "victim-org");
  assert.equal(client.payments.length, 2);
});

test("happy path: QR payment can be created locally and status turns it into a paid payment", async () => {
  const vendotekUrl = await startFakeVendotek();
  const bepay = await startFakeBepay();
  const { baseUrl, readDb } = await startJsonServer(baseDb(), {
    VENDOTEK_HOST: vendotekUrl,
    BEPAY_BASE_URL: bepay.url,
    BEPAY_MERCHANT_ID: "merchant",
    BEPAY_MERCHANT_SECRET_KEY: "secret",
  });

  const created = await jsonRequest(`${baseUrl}/api/clients/victim-org/qr-payment`, {
    method: "POST",
    sessionId: "admin-session",
  });
  assert.equal(created.response.status, 201);
  assert.equal(created.json.qrPayment.transactionId, "bepay-tx-1");
  assert.equal(created.json.qrPayment.status, 20);

  const status = await jsonRequest(`${baseUrl}/api/qr-payments/bepay-tx-1/status`, {
    sessionId: "admin-session",
  });
  assert.equal(status.response.status, 200);
  assert.equal(status.json.qrPayment.status, 50, JSON.stringify(status.json.qrPayment));

  const db = readDb();
  const client = db.clients.find((item) => item.id === "victim-org");
  assert.equal(client.payments.length, 1);
  assert.equal(client.payments[0].amount, 1200);
  assert.equal(client.payments[0].method, "bepay_qr");
});

test("guardrail: client role cannot accept a manual payment", async () => {
  const { baseUrl } = await startJsonServer(baseDb());
  const result = await jsonRequest(`${baseUrl}/api/payments`, {
    method: "POST",
    sessionId: "client-session",
    body: { clientId: "victim-org", amount: 500, period: "2026-08" },
  });

  assert.equal(result.response.status, 403);
});

test("guardrail: manual payment rejects zero and negative amounts", async () => {
  const { baseUrl } = await startJsonServer(baseDb());
  for (const amount of [0, -1]) {
    const result = await jsonRequest(`${baseUrl}/api/payments`, {
      method: "POST",
      sessionId: "admin-session",
      body: { clientId: "victim-org", amount, period: "2026-08" },
    });
    assert.equal(result.response.status, 400);
  }
});

test("attack: admin typo creates a ghost client and records a payment on it", async () => {
  const { baseUrl, readDb } = await startJsonServer(baseDb());
  const result = await jsonRequest(`${baseUrl}/api/payments`, {
    method: "POST",
    sessionId: "admin-session",
    body: { clientId: "ghost-client", clientName: "Ghost Client", amount: 1000, period: "2026-08" },
  });

  assert.equal(result.response.status, 201);
  const ghost = readDb().clients.find((item) => item.id === "ghost-client");
  assert.ok(ghost);
  assert.equal(ghost.payments.length, 1);
  assert.equal(ghost.payments[0].amount, 1000);
});

test("attack: successful BePay status can over-credit more than the original QR amount", async () => {
  const bepay = await startFakeBepay({
    statusPayload: {
      amount: 99999900,
      bank_transaction_id: "bank-overcredit",
    },
  });
  const { baseUrl, readDb } = await startJsonServer(baseDb({
    qrPayments: [{
      id: "qr-local-1",
      provider: "bepay",
      clientId: "victim-org",
      clientName: "Victim Organization",
      period: "2026-08",
      amount: 1200,
      status: 20,
      statusName: "In process",
      transactionId: "bepay-tx-1",
      userGuid: "bepay-tx-1",
      hasGatewayTransactionId: true,
      createdAt: new Date().toISOString(),
      gatewayPayload: {},
    }],
  }), {
    BEPAY_BASE_URL: bepay.url,
    BEPAY_MERCHANT_ID: "merchant",
    BEPAY_MERCHANT_SECRET_KEY: "secret",
  });

  const result = await jsonRequest(`${baseUrl}/api/qr-payments/bepay-tx-1/status`, {
    sessionId: "admin-session",
  });

  assert.equal(result.response.status, 200);
  const client = readDb().clients.find((item) => item.id === "victim-org");
  assert.equal(client.payments.length, 1, JSON.stringify(readDb().qrPayments[0]));
  assert.equal(client.payments[0].amount, 999999);
});

test("attack: webhook can mark QR without gateway transaction id as paid using body amount", async () => {
  const { baseUrl, readDb } = await startJsonServer(baseDb({
    qrPayments: [{
      id: "qr-local-no-gateway",
      provider: "bepay",
      clientId: "victim-org",
      clientName: "Victim Organization",
      period: "2026-08",
      amount: 1200,
      status: 20,
      statusName: "In process",
      transactionId: "local-user-guid",
      userGuid: "local-user-guid",
      hasGatewayTransactionId: false,
      createdAt: new Date().toISOString(),
      gatewayPayload: {},
    }],
  }), {
    BEPAY_WEBHOOK_API_KEY_VALUE: "webhook-secret",
  });

  const result = await jsonRequest(`${baseUrl}/api/payments/bepay/webhook`, {
    method: "POST",
    headers: { "X-API-Key": "webhook-secret" },
    body: {
      user_guid: "local-user-guid",
      status: 50,
      amount: 500000000,
      transaction_id: "attacker-bank-id",
    },
  });

  assert.equal(result.response.status, 200);
  const client = readDb().clients.find((item) => item.id === "victim-org");
  assert.equal(client.payments.length, 1);
  assert.equal(client.payments[0].amount, 5000000);
  assert.equal(client.payments[0].bankTransactionId, "attacker-bank-id");
});

test("attack: QR creation failure is returned as HTTP 200", async () => {
  const vendotekUrl = await startFakeVendotek();
  const badBepay = await startFakeBepay();
  const { baseUrl } = await startJsonServer(baseDb(), {
    VENDOTEK_HOST: vendotekUrl,
    BEPAY_BASE_URL: `${badBepay.url}/missing`,
    BEPAY_MERCHANT_ID: "merchant",
    BEPAY_MERCHANT_SECRET_KEY: "secret",
  });

  const result = await jsonRequest(`${baseUrl}/api/clients/victim-org/qr-payment`, {
    method: "POST",
    sessionId: "admin-session",
  });

  assert.equal(result.response.status, 200);
  assert.equal(result.json.error, true);
  assert.equal(result.json.qrPayment, null);
});
