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
const startedServers = [];

afterEach(async () => {
  while (startedProcesses.length) {
    const child = startedProcesses.pop();
    child.kill();
    await new Promise(resolve => child.once("exit", resolve));
  }
  while (startedServers.length) {
    const server = startedServers.pop();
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

function adminSession() {
  return {
    id: "admin-session",
    role: "admin",
    email: "dr.carter84@gmail.com",
    name: "Admin",
    allowedOrgs: [],
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
  };
}

function baseDb(client) {
  const session = adminSession();
  return {
    clients: [client],
    sessions: { [session.id]: session },
    terminalBillingModes: {},
    terminalCustomRates: {},
    terminalDocuments: {},
    vendotekClientsCache: { clients: [] },
  };
}

async function startServer(seedDb, extraEnv = {}) {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "payter-client-detail-"));
  fs.writeFileSync(path.join(dataDir, "db.json"), JSON.stringify(seedDb, null, 2));
  const child = spawn(process.execPath, [serverPath], {
    cwd: repoRoot,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      USE_SQL_DB: "false",
      DISABLE_TERMINAL_AUTOMATION: "true",
      VENDOTEK_HOST: "http://127.0.0.1:9",
      VENDOTEK_API_KEY: "test-api-key",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  startedProcesses.push(child);
  await waitForServer(child, port);
  return { baseUrl: `http://127.0.0.1:${port}` };
}

async function startVendotekMock() {
  const port = await freePort();
  const server = http.createServer((req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (req.url === "/api/v1/org") {
      res.end(JSON.stringify([{ name: "02929", display_name: "ИП Исагалиев" }]));
      return;
    }
    if (req.url === "/api/v1/org/02929/unit") {
      res.end(JSON.stringify([
        {
          unit_id: 96213,
          sn: "221400020734",
          tid: "96213",
          address: "Автомат 1",
          owned_by: "02929",
          last_seen_at: "2026-08-24T10:00:00Z",
        },
        {
          unit_id: 96214,
          sn: "221400020735",
          tid: "96214",
          address: "Отключенный автомат",
          owned_by: "02929",
          last_seen_at: "2024-01-01T00:00:00Z",
        },
      ]));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ message: "not found" }));
  });
  await new Promise(resolve => server.listen(port, "127.0.0.1", resolve));
  startedServers.push(server);
  return `http://127.0.0.1:${port}`;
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

async function getClientDetail(baseUrl, clientId, suffix = "") {
  const response = await fetch(`${baseUrl}/api/clients/${encodeURIComponent(clientId)}/terminals${suffix}`, {
    headers: { Accept: "application/json", "X-Session-Id": "admin-session" },
  });
  return { response, json: await response.json() };
}

async function getClients(baseUrl) {
  const response = await fetch(`${baseUrl}/api/clients`, {
    headers: { Accept: "application/json", "X-Session-Id": "admin-session" },
  });
  return { response, json: await response.json() };
}

test("client detail returns local terminals without waiting for Vendotek", async () => {
  const client = {
    id: "client-a",
    name: "Client A",
    inn: "123",
    tms: "02929",
    terminalCount: 4,
    terminals: [
      { id: "96213", unitId: 96213, serialNumber: "221400020734", tid: "96213", address: "Point 1" },
      { id: "97648", unitId: 97648, serialNumber: "221400020682", tid: "97648", address: "Point 2" },
      { id: "103098", unitId: 103098, serialNumber: "221400025241", tid: "103098", address: "Point 3" },
      { id: "110120", unitId: 110120, serialNumber: "221400030882", tid: "110120", address: "Point 4" },
    ],
    payments: [],
  };
  const { baseUrl } = await startServer(baseDb(client));
  const startedAt = Date.now();

  const result = await getClientDetail(baseUrl, "client-a");

  assert.equal(result.response.status, 200);
  assert.equal(result.json.client.terminalCount, 4);
  assert.equal(result.json.terminals.length, 4);
  assert.ok(Date.now() - startedAt < 1000);
});

test("client list includes cached terminal rows for immediate Flutter rendering", async () => {
  const client = {
    id: "client-a",
    name: "Client A",
    inn: "123",
    tms: "02929",
    terminalCount: 1,
    terminals: [
      { id: "109610", unitId: 109610, serialNumber: "221400030116", tid: "221400030116", address: "Автомат 1" },
    ],
    payments: [],
  };
  const { baseUrl } = await startServer(baseDb(client));

  const result = await getClients(baseUrl);

  assert.equal(result.response.status, 200);
  assert.equal(result.json.clients[0].terminals.length, 1);
  assert.equal(result.json.clients[0].terminals[0].id, "109610");
  assert.equal(result.json.clients[0].terminals[0].serialNumber, "221400030116");
});

test("client detail preserves stored terminalCount when local terminal list is empty", async () => {
  const client = {
    id: "client-a",
    name: "Client A",
    inn: "123",
    tms: "02929",
    terminalCount: 4,
    terminals: [],
    payments: [],
  };
  const { baseUrl } = await startServer(baseDb(client));

  const result = await getClientDetail(baseUrl, "client-a");

  assert.equal(result.response.status, 200);
  assert.equal(result.json.client.terminalCount, 4);
  assert.equal(result.json.terminals.length, 0);
});

test("client detail returns every attached terminal regardless of activity", async () => {
  const vendotekHost = await startVendotekMock();
  const client = {
    id: "client-a",
    name: "Client A",
    inn: "123",
    tms: "02929",
    terminalCount: 0,
    terminals: [],
    payments: [],
  };
  const { baseUrl } = await startServer(baseDb(client), {
    VENDOTEK_HOST: vendotekHost,
  });

  const result = await getClientDetail(baseUrl, "client-a", "?refresh=true");

  assert.equal(result.response.status, 200);
  assert.equal(result.json.client.terminalCount, 2);
  assert.equal(result.json.terminals.length, 2);
  assert.equal(result.json.terminals[0].id, "96213");
  assert.equal(result.json.terminals[0].serialNumber, "221400020734");
  assert.equal(result.json.terminals[0].address, "Автомат 1");
  assert.equal(result.json.terminals[1].id, "96214");
  assert.equal(result.json.terminals[1].serialNumber, "221400020735");
  assert.equal(result.json.terminals[1].address, "Отключенный автомат");

  const cachedResult = await getClientDetail(baseUrl, "client-a");
  assert.equal(cachedResult.response.status, 200);
  assert.equal(cachedResult.json.client.terminalCount, 2);
  assert.equal(cachedResult.json.terminals.length, 2);
});
