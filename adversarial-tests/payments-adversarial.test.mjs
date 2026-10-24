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
const startedMockServers = [];

afterEach(async () => {
  while (startedProcesses.length) {
    const child = startedProcesses.pop();
    child.kill();
    await new Promise(resolve => child.once("exit", resolve));
  }
  while (startedMockServers.length) {
    const server = startedMockServers.pop();
    await new Promise(resolve => server.close(resolve));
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

function session(role = "admin", overrides = {}) {
  const email = role === "admin" ? "dr.carter84@gmail.com" : "client@example.com";
  return {
    id: `${role}-session`,
    role,
    email,
    name: role,
    organization: role === "admin" ? null : "client-a",
    allowedOrgs: role === "admin" ? [] : ["client-a"],
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    ...overrides,
  };
}

function baseDb(overrides = {}) {
  const admin = session("admin");
  const client = session("client");
  return {
    clients: [
      {
        id: "client-a",
        name: "Client A",
        tms: "",
        orgCode: "",
        requiredAmount: 1000,
        terminalCount: 1,
        terminals: [],
        payments: [],
      },
      {
        id: "client-b",
        name: "Client B",
        tms: "",
        orgCode: "",
        requiredAmount: 1200,
        terminalCount: 1,
        terminals: [],
        payments: [],
      },
    ],
    qrPayments: [],
    notifications: [],
    sessions: {
      [admin.id]: admin,
      [client.id]: client,
    },
    ...overrides,
  };
}

async function startBepayMock({ status = 20, statusName = "In process" } = {}) {
  const port = await freePort();
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
    });
    req.on("end", () => {
      requests.push({ method: req.method, url: req.url, body });
      res.setHeader("Content-Type", "application/json");
      if (req.method === "POST" && req.url === "/qr/generate") {
        const payload = JSON.parse(body || "{}");
        return res.end(JSON.stringify({
          uuid: "gateway-tx-1",
          amount: payload.amount,
          status: 20,
          status_name: "Created",
          qrCode: "bepay://pay/gateway-tx-1",
          user_guid: payload.user_guid,
          expires_at: payload.expires_at,
        }));
      }
      if (req.method === "GET" && ["/qr/status/gateway-tx-1", "/qr/check/status/gateway-tx-1"].includes(req.url)) {
        return res.end(JSON.stringify({
          uuid: "gateway-tx-1",
          transaction_id: "bank-tx-1",
          amount: 100000,
          status,
          status_name: statusName,
          executedDate: new Date().toISOString(),
        }));
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ message: "not found" }));
    });
  });
  await new Promise(resolve => server.listen(port, "127.0.0.1", resolve));
  startedMockServers.push(server);
  return { baseUrl: `http://127.0.0.1:${port}`, requests };
}

async function startVendotekMock() {
  const port = await freePort();
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ method: req.method, url: req.url });
    res.setHeader("Content-Type", "application/json");
    if (req.method === "GET" && req.url === "/api/v1/org") {
      return res.end(JSON.stringify([
        { name: "client-a", display_name: "Client A" },
        { name: "client-b", display_name: "Client B" },
      ]));
    }
    if (req.method === "GET" && req.url === "/api/v1/org/client-a/unit") {
      return res.end(JSON.stringify([
        {
          unit_id: "unit-a-1",
          sn: "221400030116",
          tid: "90527",
          owned_by: "client-a",
          address: "Test address A",
          last_seen_at: new Date().toISOString(),
          modules: [],
        },
      ]));
    }
    if (req.method === "GET" && req.url === "/api/v1/org/client-b/unit") {
      return res.end(JSON.stringify([
        {
          unit_id: "unit-b-1",
          sn: "221400030117",
          tid: "90528",
          owned_by: "client-b",
          address: "Test address B",
          last_seen_at: new Date().toISOString(),
          modules: [],
        },
      ]));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ message: "not found" }));
  });
  await new Promise(resolve => server.listen(port, "127.0.0.1", resolve));
  startedMockServers.push(server);
  return { baseUrl: `http://127.0.0.1:${port}`, requests };
}

async function startServer(seedDb, extraEnv = {}) {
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
      VENDOTEK_HOST: "http://127.0.0.1:9",
      VENDOTEK_API_KEY: "test-api-key",
      VENDOTEK_EMAIL: "",
      VENDOTEK_PASSWORD: "",
      VENDOTEK_CACHE_TTL_MS: "1",
      BEPAY_MERCHANT_ID: "merchant",
      BEPAY_MERCHANT_SECRET_KEY: "secret",
      BEPAY_STATUS_PATH: "/qr/status",
      BEPAY_WEBHOOK_API_KEY_VALUE: "webhook-secret",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  startedProcesses.push(child);
  await waitForServer(child, port);
  return { baseUrl: `http://127.0.0.1:${port}`, dataDir };
}

function waitForServer(child, port) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + 8_000;
    let stderr = "";
    child.stderr.on("data", chunk => {
      stderr += chunk.toString();
    });
    child.once("exit", code => reject(new Error(`server exited early: ${code}\n${stderr}`)));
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

async function requestJson(baseUrl, method, pathName, { sessionId, body, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}${pathName}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(sessionId ? { "X-Session-Id": sessionId } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json();
  return { response, json };
}

function readDb(dataDir) {
  return JSON.parse(fs.readFileSync(path.join(dataDir, "db.json"), "utf8"));
}

test("happy path: admin can record multiple manual payments for the same client", async () => {
  const { baseUrl, dataDir } = await startServer(baseDb());

  const first = await requestJson(baseUrl, "POST", "/api/payments", {
    sessionId: "admin-session",
    body: { clientId: "client-a", amount: 400, method: "cash" },
  });
  const second = await requestJson(baseUrl, "POST", "/api/payments", {
    sessionId: "admin-session",
    body: { clientId: "client-a", amount: 600, method: "cash" },
  });

  assert.equal(first.response.status, 201);
  assert.equal(second.response.status, 201);
  const db = readDb(dataDir);
  const client = db.clients.find(item => item.id === "client-a");
  assert.equal(client.payments.length, 2);
  assert.equal(client.payments.reduce((sum, payment) => sum + payment.amount, 0), 1000);
});

test("happy path: QR payment can be created and status turns it into a client payment", async () => {
  const bepay = await startBepayMock({ status: 50, statusName: "Success" });
  const vendotek = await startVendotekMock();
  const { baseUrl, dataDir } = await startServer(baseDb(), {
    BEPAY_BASE_URL: bepay.baseUrl,
    VENDOTEK_HOST: vendotek.baseUrl,
  });

  const created = await requestJson(baseUrl, "POST", "/api/clients/client-a/qr-payment", {
    sessionId: "admin-session",
  });
  assert.equal(created.response.status, 201);
  assert.equal(created.json.qrPayment.transactionId, "gateway-tx-1");

  const status = await requestJson(
    baseUrl,
    "GET",
    `/api/qr-payments/${created.json.qrPayment.id}/status`,
    { sessionId: "admin-session" },
  );

  assert.equal(status.response.status, 200);
  assert.equal(status.json.qrPayment.status, 50);
  const db = readDb(dataDir);
  const client = db.clients.find(item => item.id === "client-a");
  assert.equal(client.payments.length, 1);
  assert.equal(client.payments[0].transactionId, "gateway-tx-1");
});

test("attack: manual payment creates a new client when clientId is unknown", async () => {
  const { baseUrl, dataDir } = await startServer(baseDb());

  const result = await requestJson(baseUrl, "POST", "/api/payments", {
    sessionId: "admin-session",
    body: { clientId: "ghost-client", amount: 999, method: "cash" },
  });

  assert.equal(result.response.status, 201);
  const db = readDb(dataDir);
  const ghost = db.clients.find(item => item.id === "ghost-client");
  assert.ok(ghost);
  assert.equal(ghost.payments[0].amount, 999);
});

test("attack: QR creation fails with 500 before BePay when Vendotek is unavailable", async () => {
  const bepay = await startBepayMock();
  const { baseUrl } = await startServer(baseDb(), {
    BEPAY_BASE_URL: bepay.baseUrl,
    VENDOTEK_HOST: "http://127.0.0.1:9",
  });

  const result = await requestJson(baseUrl, "POST", "/api/clients/client-a/qr-payment", {
    sessionId: "admin-session",
  });

  assert.equal(result.response.status, 500);
  assert.match(result.json.message, /fetch failed|ECONNREFUSED|Vendotek/i);
  assert.equal(bepay.requests.length, 0);
});

test("attack: BePay QR create failures are returned as HTTP 200", async () => {
  const vendotek = await startVendotekMock();
  const { baseUrl } = await startServer(baseDb(), {
    BEPAY_BASE_URL: "http://127.0.0.1:9",
    VENDOTEK_HOST: vendotek.baseUrl,
  });

  const result = await requestJson(baseUrl, "POST", "/api/clients/client-a/qr-payment", {
    sessionId: "admin-session",
  });

  assert.equal(result.response.status, 200);
  assert.equal(result.json.error, true);
  assert.equal(result.json.qrPayment, null);
});

test("attack: webhook replay is accepted and returns success more than once", async () => {
  const bepay = await startBepayMock({ status: 50, statusName: "Success" });
  const vendotek = await startVendotekMock();
  const { baseUrl, dataDir } = await startServer(baseDb(), {
    BEPAY_BASE_URL: bepay.baseUrl,
    VENDOTEK_HOST: vendotek.baseUrl,
  });
  const created = await requestJson(baseUrl, "POST", "/api/clients/client-a/qr-payment", {
    sessionId: "admin-session",
  });
  assert.equal(created.response.status, 201);

  const webhookBody = {
    uuid: "gateway-tx-1",
    status: 50,
    statusName: "Success",
    amount: 100000,
    transaction_id: "bank-tx-1",
  };
  const first = await requestJson(baseUrl, "POST", "/api/payments/bepay/webhook", {
    headers: { "X-API-Key": "webhook-secret" },
    body: webhookBody,
  });
  const replay = await requestJson(baseUrl, "POST", "/api/payments/bepay/webhook", {
    headers: { "X-API-Key": "webhook-secret" },
    body: webhookBody,
  });

  assert.equal(first.response.status, 200);
  assert.equal(replay.response.status, 200);
  assert.equal(first.json.ok, true);
  assert.equal(replay.json.ok, true);
  const db = readDb(dataDir);
  const client = db.clients.find(item => item.id === "client-a");
  assert.equal(client.payments.length, 1);
});

test("attack: client cannot read another client's QR payment status", async () => {
  const bepay = await startBepayMock();
  const vendotek = await startVendotekMock();
  const { baseUrl } = await startServer(baseDb(), {
    BEPAY_BASE_URL: bepay.baseUrl,
    VENDOTEK_HOST: vendotek.baseUrl,
  });
  const created = await requestJson(baseUrl, "POST", "/api/clients/client-b/qr-payment", {
    sessionId: "admin-session",
  });
  assert.equal(created.response.status, 201);

  const result = await requestJson(
    baseUrl,
    "GET",
    `/api/qr-payments/${created.json.qrPayment.id}/status`,
    { sessionId: "client-session" },
  );

  assert.equal(result.response.status, 403);
});
