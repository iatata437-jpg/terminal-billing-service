import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import process from "node:process";

const repoRoot = path.resolve(import.meta.dirname, "..");
const serverPath = path.join(repoRoot, "server.js");
const totalRequests = Number(process.env.LOAD_TOTAL_REQUESTS || 5000);
const concurrency = Number(process.env.LOAD_CONCURRENCY || 100);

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

function seedDb() {
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 60 * 60_000).toISOString();
  const transactions = [];
  for (let i = 0; i < 300; i += 1) {
    transactions.push({
      serialNumber: "221400030116",
      transactionDate: `2026-08-${String((i % 28) + 1).padStart(2, "0")}T10:00:00`,
      status: "SUCCESS",
      amount: 100 + (i % 50),
      paymentType: i % 3 === 0 ? "CASH" : "CARD",
      responseCode: "00",
      bankId: i % 7,
    });
  }
  return {
    clients: Array.from({ length: 80 }, (_, i) => ({
      id: `client-${i}`,
      name: `Client ${i}`,
      tms: `org-${i}`,
      terminalCount: 5,
      requiredAmount: 1000,
      paidAmount: 500,
      terminals: Array.from({ length: 5 }, (_terminal, j) => ({
        id: `unit-${i}-${j}`,
        serialNumber: `22140003${String(i).padStart(2, "0")}${String(j).padStart(2, "0")}`,
      })),
    })),
    reportAllowedTerminals: [{ serialNumber: "221400030116", name: "Load terminal" }],
    transactions,
    vendotekTransactions: {},
    sessions: {
      "load-admin-session": {
        id: "load-admin-session",
        role: "admin",
        email: "dr.carter84@gmail.com",
        name: "Load Admin",
        organization: null,
        createdAt: now,
        expiresAt,
      },
    },
  };
}

async function waitForServer(child, port) {
  const deadline = Date.now() + 10_000;
  let stderr = "";
  child.stderr.on("data", chunk => {
    stderr += chunk.toString();
  });
  while (Date.now() < deadline) {
    if (child.exitCode != null) {
      throw new Error(`server exited early with ${child.exitCode}\n${stderr}`);
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/favicon.ico`);
      if (response.status === 204) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`server did not start\n${stderr}`);
}

async function startServer() {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "payter-load-"));
  fs.writeFileSync(path.join(dataDir, "db.json"), JSON.stringify(seedDb(), null, 2));
  const child = spawn(process.execPath, [serverPath], {
    cwd: repoRoot,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      USE_SQL_DB: "false",
      MAX_API_REQUESTS_PER_MINUTE: "1000000",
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
  await waitForServer(child, port);
  return { child, baseUrl: `http://127.0.0.1:${port}` };
}

function percentile(values, p) {
  if (!values.length) return 0;
  const index = Math.min(values.length - 1, Math.floor((p / 100) * values.length));
  return values[index];
}

async function runLoad(baseUrl) {
  const scenarios = [
    { method: "GET", path: "/api/auth/me", headers: { "X-Session-Id": "load-admin-session" } },
    { method: "GET", path: "/api/dashboard?fast=1", headers: { "X-Session-Id": "load-admin-session" } },
    { method: "GET", path: "/api/clients", headers: { "X-Session-Id": "load-admin-session" } },
    { method: "GET", path: "/api/v1/report/221400030116?dateFrom=2026-08-01T00:00:00" },
    { method: "GET", path: "/" },
  ];
  const latencies = [];
  const statuses = new Map();
  const errors = [];
  let next = 0;

  async function worker() {
    while (true) {
      const id = next;
      next += 1;
      if (id >= totalRequests) return;
      const scenario = scenarios[id % scenarios.length];
      const started = performance.now();
      try {
        const response = await fetch(`${baseUrl}${scenario.path}`, {
          method: scenario.method,
          headers: scenario.headers || {},
        });
        await response.arrayBuffer();
        const elapsed = performance.now() - started;
        latencies.push(elapsed);
        statuses.set(response.status, (statuses.get(response.status) || 0) + 1);
      } catch (error) {
        errors.push(error.message);
      }
    }
  }

  const startedAt = performance.now();
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const elapsedSeconds = (performance.now() - startedAt) / 1000;
  latencies.sort((a, b) => a - b);
  return {
    totalRequests,
    concurrency,
    completed: latencies.length,
    errors: errors.length,
    sampleErrors: errors.slice(0, 5),
    throughputRps: Number((latencies.length / elapsedSeconds).toFixed(1)),
    latencyMs: {
      min: Number((latencies[0] || 0).toFixed(1)),
      p50: Number(percentile(latencies, 50).toFixed(1)),
      p95: Number(percentile(latencies, 95).toFixed(1)),
      p99: Number(percentile(latencies, 99).toFixed(1)),
      max: Number((latencies.at(-1) || 0).toFixed(1)),
    },
    statuses: Object.fromEntries(statuses),
  };
}

let server;
try {
  server = await startServer();
  const result = await runLoad(server.baseUrl);
  console.log(JSON.stringify(result, null, 2));
} finally {
  if (server?.child && server.child.exitCode == null) {
    server.child.kill();
    await new Promise(resolve => server.child.once("exit", resolve));
  }
}
