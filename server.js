const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const mammoth = require("mammoth");
const AdmZip = require("adm-zip");
const { DOMParser, XMLSerializer } = require("@xmldom/xmldom");
const { VendotekClient } = require("./vendotekClient");
const { BepayClient } = require("./bepayClient");
const { createSqlStore } = require("./db");

loadEnv();

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
const DB_PATH = path.join(DATA_DIR, "db.json");
const SQL_DB_PATH = path.join(DATA_DIR, process.env.SQLITE_DB_FILE || "app.sqlite3");
const TASK_ATTACHMENTS_DIR = path.join(DATA_DIR, "task-attachments");
const KNOWLEDGE_VIDEOS_DIR = path.join(DATA_DIR, "knowledge-videos");
const KNOWLEDGE_IMAGES_DIR = path.join(DATA_DIR, "knowledge-images");
const REGISTRATION_DOCS_DIR = path.join(DATA_DIR, "registration-documents");
const REGISTRATION_GENERATED_DIR = path.join(DATA_DIR, "registration-generated");
const REGISTRATION_TEMPLATES_DIR = path.join(ROOT, "templates");
const REGISTRATION_RENT_CONTRACT_TEMPLATE = path.join(REGISTRATION_TEMPLATES_DIR, "rent_contract_1200.docx");
const REGISTRATION_SERVICE_LEGAL_CONTRACT_TEMPLATE = path.join(REGISTRATION_TEMPLATES_DIR, "service_contract_legal_entity.docx");
const USE_SQL_DB = process.env.USE_SQL_DB !== "false";
const SQL_WRITE_SYNC = process.env.SQL_WRITE_SYNC !== "false";
const CACHE_TTL_MS = Number(process.env.VENDOTEK_CACHE_TTL_MS || 5 * 60 * 1000);
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || process.env.VENDOTEK_EMAIL || "dr.carter84@gmail.com").toLowerCase();
const SESSION_MAX_AGE_SECONDS = Number(process.env.SESSION_MAX_AGE_SECONDS || 12 * 60 * 60);
const MAX_LOGIN_ATTEMPTS = Number(process.env.MAX_LOGIN_ATTEMPTS || 8);
const MAX_API_REQUESTS_PER_MINUTE = Number(process.env.MAX_API_REQUESTS_PER_MINUTE || 240);
const DEFAULT_LOCAL_CORS_ORIGINS = [
  "http://localhost:5200",
  "http://127.0.0.1:5200",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
];
const CORS_ALLOWED_ORIGINS = String(process.env.CORS_ALLOWED_ORIGINS || DEFAULT_LOCAL_CORS_ORIGINS.join(","))
  .split(",")
  .map(origin => origin.trim())
  .filter(Boolean);
const BEPAY_QR_STATUS_POLL_MS = Number(process.env.BEPAY_QR_STATUS_POLL_MS || 10_000);
const BEPAY_QR_STATUS_LOOKBACK_MS = Number(process.env.BEPAY_QR_STATUS_LOOKBACK_MS || 24 * 60 * 60 * 1000);
const VENDOTEK_TRANSACTION_DEFAULT_PAGES = Number(process.env.VENDOTEK_TRANSACTION_DEFAULT_PAGES || 20);
const VENDOTEK_TRANSACTION_RANGE_PAGES = Number(process.env.VENDOTEK_TRANSACTION_RANGE_PAGES || 1000);
const VENDOTEK_TRANSACTION_QUICK_PAGES = Number(process.env.VENDOTEK_TRANSACTION_QUICK_PAGES || 1);
const VENDOTEK_TRANSACTION_BACKGROUND_PAGES = Number(process.env.VENDOTEK_TRANSACTION_BACKGROUND_PAGES || 60);
const SUPPORT_TASK_API_URL = process.env.SUPPORT_TASK_API_URL || "https://termt.okdesk.ru/api/v1/issues";
const SUPPORT_TASK_API_TOKEN = process.env.SUPPORT_TASK_API_TOKEN || "";
const SUPPORT_TASK_AUTH_HEADER = process.env.SUPPORT_TASK_AUTH_HEADER || "Authorization";
const SUPPORT_TASK_AUTH_PREFIX = process.env.SUPPORT_TASK_AUTH_PREFIX ?? "Bearer ";
const SUPPORT_TASK_TOKEN_QUERY_NAME = process.env.SUPPORT_TASK_TOKEN_QUERY_NAME || "";
const SUPPORT_TASK_AUTHOR_ID = process.env.SUPPORT_TASK_AUTHOR_ID || "";
const SUPPORT_TASK_AUTHOR_TYPE = process.env.SUPPORT_TASK_AUTHOR_TYPE || "employee";
const APP_TIME_ZONE = process.env.APP_TIME_ZONE || "Asia/Bishkek";
const APP_TIME_ZONE_OFFSET_MINUTES = Number(process.env.APP_TIME_ZONE_OFFSET_MINUTES || 360);
const AUTO_TMS_CONFIG_TASKS_ENABLED = process.env.AUTO_TMS_CONFIG_TASKS_ENABLED !== "false";
const AUTO_TMS_CONFIG_TASK_COOLDOWN_MS = Number(process.env.AUTO_TMS_CONFIG_TASK_COOLDOWN_MS || 12 * 60 * 60 * 1000);
const AUTO_TMS_CONFIG_SUPPORT_DELAY_MS = Number(process.env.AUTO_TMS_CONFIG_SUPPORT_DELAY_MS || 40 * 60 * 1000);
const AUTO_OKDESK_ESCALATION_ENABLED = process.env.AUTO_OKDESK_ESCALATION_ENABLED !== "false";
const AUTO_TMS_CONFIG_TASK_LIMIT = Number(process.env.AUTO_TMS_CONFIG_TASK_LIMIT || 5);
const AUTO_TMS_CONFIG_POLL_MS = Number(process.env.AUTO_TMS_CONFIG_POLL_MS || 60_000);
const AUTO_TMS_CONFIG_ERROR_CODES = String(process.env.AUTO_TMS_CONFIG_ERROR_CODES || "VMS,VMC")
  .split(",")
  .map(value => value.trim().toUpperCase())
  .filter(Boolean);
const NOTIFICATION_ERROR_CODES = String(process.env.NOTIFICATION_ERROR_CODES || "PNL,KKT")
  .split(",")
  .map(value => value.trim().toUpperCase())
  .filter(Boolean);
const NOTIFICATION_ERROR_COOLDOWN_MS = Number(process.env.NOTIFICATION_ERROR_COOLDOWN_MS || 60 * 60 * 1000);
const VENDOTEK_UPDATE_CONFIG_COMMAND_TYPES = String(process.env.VENDOTEK_UPDATE_CONFIG_COMMAND_TYPES || "update-configuration,update-config,refresh-configuration,update_configuration")
  .split(",")
  .map(value => value.trim())
  .filter(Boolean);
const TASK_ATTACHMENT_MAX_BYTES = 75 * 1024 * 1024;
const TASK_REQUEST_MAX_BYTES = Number(process.env.TASK_REQUEST_MAX_BYTES || 260 * 1024 * 1024);
const KNOWLEDGE_VIDEO_MAX_BYTES = Number(process.env.KNOWLEDGE_VIDEO_MAX_BYTES || 750 * 1024 * 1024);
const KNOWLEDGE_IMAGE_MAX_BYTES = Number(process.env.KNOWLEDGE_IMAGE_MAX_BYTES || 20 * 1024 * 1024);
const KNOWLEDGE_REQUEST_MAX_BYTES = Number(process.env.KNOWLEDGE_REQUEST_MAX_BYTES || 780 * 1024 * 1024);
const REGISTRATION_DOC_MAX_BYTES = Number(process.env.REGISTRATION_DOC_MAX_BYTES || 25 * 1024 * 1024);
const REGISTRATION_REQUEST_MAX_BYTES = Number(process.env.REGISTRATION_REQUEST_MAX_BYTES || 40 * 1024 * 1024);
const SPREADSHEET_PREVIEW_MAX_BYTES = Number(process.env.SPREADSHEET_PREVIEW_MAX_BYTES || 5 * 1024 * 1024);
const SPREADSHEET_PREVIEW_MAX_SHEETS = Number(process.env.SPREADSHEET_PREVIEW_MAX_SHEETS || 5);
const SPREADSHEET_PREVIEW_MAX_ROWS = Number(process.env.SPREADSHEET_PREVIEW_MAX_ROWS || 100);
const SPREADSHEET_PREVIEW_MAX_COLUMNS = Number(process.env.SPREADSHEET_PREVIEW_MAX_COLUMNS || 20);

const BILLING_MODES = {
  rental: { label: "РђСЂРµРЅРґР°", price: 1200 },
  service: { label: "РћР±СЃР»СѓР¶РёРІР°РЅРёРµ", price: 450 }
};
const DEFAULT_BILLING_MODE = "rental";

const sessions = new Map();
const rateBuckets = new Map();
const vendotekCache = {
  expiresAt: 0,
  clients: null,
  sync: null,
  promise: null
};
let dashboardAnalyticsRefreshPromise = null;
let terminalAutomationPollPromise = null;
const vendotekOrgCache = {
  expiresAt: 0,
  organizations: null,
  promise: null
};
const vendotekClientCache = new Map();
const transactionBackfillJobs = new Map();
let terminalErrorAutomationPromise = null;
const CLIENT_TERMINAL_CACHE_TTL_MS = Number(process.env.VENDOTEK_CLIENT_CACHE_TTL_MS || 10 * 60 * 1000);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

function buildInlineIndexHtml(indexContent) {
  let html = indexContent.toString("utf8");

  try {
    const styles = fs.readFileSync(path.join(PUBLIC_DIR, "styles.css"), "utf8");
    html = html.replace(
      /<link\s+rel="stylesheet"\s+href="styles\.css"\s*\/?>/i,
      `<style data-inline-asset="styles.css">\n${styles}\n</style>`
    );
  } catch {
    // Keep the external stylesheet when the inline asset cannot be read.
  }

  try {
    const script = fs.readFileSync(path.join(PUBLIC_DIR, "app.js"), "utf8");
    html = html.replace(
      /<script\s+src="app\.js"><\/script>/i,
      `<script data-inline-asset="app.js">\n${script}\n</script>`
    );
  } catch {
    // Keep the external script when the inline asset cannot be read.
  }

  return Buffer.from(html, "utf8");
}

let sqlStore = null;

function getSqlStore() {
  if (!sqlStore) {
    sqlStore = createSqlStore({
      dbPath: SQL_DB_PATH,
      legacyJsonPath: DB_PATH,
      normalizeDb
    });
  }
  return sqlStore;
}

function loadEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const delimiter = trimmed.indexOf("=");
    if (delimiter === -1) continue;
    const key = trimmed.slice(0, delimiter).trim();
    const value = trimmed.slice(delimiter + 1).trim();
    if (!process.env[key]) {
      process.env[key] = value.replace(/^["']|["']$/g, "");
    }
  }
}

function readDb() {
  if (USE_SQL_DB) return getSqlStore().readDb();

  if (!fs.existsSync(DB_PATH)) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    writeDb({});
  }
  return normalizeDb(JSON.parse(fs.readFileSync(DB_PATH, "utf8").replace(/^\uFEFF/, "")));
}

function trimTerminalBillingToClientCounts(db) {
  if (!db?.clients?.length) return db;

  for (const client of db.clients) {
    const clientId = String(client.id || "");
    if (!clientId) continue;
    if (client.terminalCount === undefined || client.terminalCount === null) continue;

    const limit = Math.max(0, Number(client.terminalCount || 0));
    const entries = Object.keys(db.terminalBillingModes || {})
      .filter(key => key.startsWith(`${clientId}::`));

    for (const key of entries.slice(limit)) {
      delete db.terminalBillingModes[key];
      delete db.terminalCustomRates[key];
    }

    for (const key of Object.keys(db.terminalCustomRates || {})) {
      if (key.startsWith(`${clientId}::`) && !db.terminalBillingModes?.[key]) {
        delete db.terminalCustomRates[key];
      }
    }
  }

  return db;
}

function writeDb(db, options = {}) {
  trimTerminalBillingToClientCounts(db);

  if (USE_SQL_DB) {
    const store = getSqlStore();
    if (options.immediate || SQL_WRITE_SYNC) {
      store.flushSync(db);
      return;
    }
    store.writeDb(db);
    return;
  }

  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf8");
}

function normalizeDb(db) {
  db.clients ||= [];
  for (const client of db.clients) {
    if (client && typeof client === "object") delete client.cachedTerminals;
  }
  db.billingModes ||= {};
  db.terminalBillingModes ||= {};
  db.terminalCustomRates ||= {};
  db.qrPayments ||= [];
  db.terminalDocuments ||= {};
  db.terminalPaymentCommands ||= [];
  db.terminalAutoTasks ||= [];
  db.notifications ||= [];
  db.knowledgeBase ||= { folders: [] };
  db.knowledgeBase.folders ||= [];
  db.clientRegistrations ||= [];
  db.tasks ||= [];
  db.vendotekTransactions ||= {};
  db.vendotekTransactionSync ||= {};
  db.terminalStatsCache ||= null;
  db.vendotekClientsCache ||= null;
  db.dashboardAnalyticsCache ||= null;
  db.availabilityHistory ||= [];
  db.availabilityDaily ||= {};
  db.sessions ||= {};
  return db;
}

function closeSqlStore() {
  if (!sqlStore) return;
  try {
    sqlStore.close();
  } catch (error) {
    console.error("Failed to close SQL store", error);
  } finally {
    sqlStore = null;
  }
}

process.once("beforeExit", closeSqlStore);
process.once("SIGINT", () => {
  closeSqlStore();
  process.exit(0);
});
process.once("SIGTERM", () => {
  closeSqlStore();
  process.exit(0);
});

function sendJson(res, statusCode, payload, headers = {}) {
  const { __req, ...publicHeaders } = headers;
  res.writeHead(statusCode, {
    ...securityHeaders(),
    ...corsHeaders(__req),
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...publicHeaders
  });
  res.end(JSON.stringify(sanitizeResponsePayload(payload)));
}

function requireAdmin(session, res, message) {
  if (session.role === "admin") return true;
  sendJson(res, 403, { message });
  return false;
}

function sendBuffer(res, statusCode, buffer, headers = {}) {
  const { __req, ...publicHeaders } = headers;
  res.writeHead(statusCode, {
    ...securityHeaders(),
    ...corsHeaders(__req),
    "Cache-Control": "no-store",
    ...publicHeaders
  });
  res.end(buffer);
}

function securityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; frame-src 'self' data: blob: https://www.youtube.com https://player.vimeo.com https://rutube.ru; media-src 'self' blob: data:; object-src 'none'; base-uri 'self'; form-action 'self'"
  };
}

function corsHeaders(req) {
  if (!req || !CORS_ALLOWED_ORIGINS.length) return {};
  const origin = req.headers.origin;
  if (!origin || !CORS_ALLOWED_ORIGINS.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": "Content-Type, X-Requested-With, X-Session-Id",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Vary": "Origin"
  };
}

function sanitizeResponsePayload(value) {
  if (Array.isArray(value)) return value.map(sanitizeResponsePayload);
  if (!value || typeof value !== "object") return value;
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (["message", "error", "lastError", "statusError"].includes(key) && typeof item === "string") {
      result[key] = cleanPublicError(item);
    } else {
      result[key] = sanitizeResponsePayload(item);
    }
  }
  return result;
}

function cleanPublicError(message = "") {
  const text = String(message || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, 500) || "РћС€РёР±РєР° СЃРµСЂРІРµСЂР°";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function clampText(value, maxLength = 500) {
  return String(value ?? "").trim().slice(0, maxLength);
}

function normalizeHexColor(value, fallback = "#1b8377") {
  const color = String(value || "").trim();
  return /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;
}

function normalizeExternalUrl(value = "") {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.toString();
  } catch {
    return "";
  }
}

function isPathInside(parentDir, childPath) {
  const parent = path.resolve(parentDir);
  const child = path.resolve(childPath);
  const relative = path.relative(parent, child);
  return Boolean(relative) && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function getFileExtension(fileName = "") {
  return path.extname(String(fileName).toLowerCase()).replace(".", "");
}

function parseDataUrl(dataUrl, fallbackType = "") {
  const match = String(dataUrl || "").match(/^data:([^;,]+)?((?:;[^,]+)*),(.*)$/s);
  if (!match) {
    return {
      mimeType: fallbackType || "application/octet-stream",
      buffer: Buffer.from(String(dataUrl || ""), "base64")
    };
  }

  const mimeType = match[1] || fallbackType || "application/octet-stream";
  const meta = match[2] || "";
  const payload = match[3] || "";
  return {
    mimeType,
    buffer: meta.includes(";base64")
      ? Buffer.from(payload, "base64")
      : Buffer.from(decodeURIComponent(payload), "utf8")
  };
}

function findTerminalDocument(db, documentId) {
  for (const [key, documents] of Object.entries(db.terminalDocuments || {})) {
    const document = (documents || []).find(item => item.id === documentId);
    if (document) {
      const [clientId, terminalId] = key.split("::");
      return { clientId, terminalId, document };
    }
  }
  return null;
}

function decodeXmlText(value = "") {
  return String(value)
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

function renderTextPreview(text, title = "") {
  return `
    <section class="generated-preview generated-preview--text">
      ${title ? `<h3>${escapeHtml(title)}</h3>` : ""}
      <pre>${escapeHtml(text || "РќРµС‚ С‚РµРєСЃС‚Р° РґР»СЏ РїСЂРµРґРїСЂРѕСЃРјРѕС‚СЂР°")}</pre>
    </section>
  `;
}

function renderPowerPointPreview(buffer) {
  const zip = new AdmZip(buffer);
  const slides = zip.getEntries()
    .filter(entry => /^ppt\/slides\/slide\d+\.xml$/i.test(entry.entryName))
    .sort((a, b) => a.entryName.localeCompare(b.entryName, undefined, { numeric: true }));

  const html = slides.map((entry, index) => {
    const xml = entry.getData().toString("utf8");
    const parts = [...xml.matchAll(/<a:t>(.*?)<\/a:t>/gs)]
      .map(match => decodeXmlText(match[1]).trim())
      .filter(Boolean);
    return `
      <article class="generated-slide">
        <strong>РЎР»Р°Р№Рґ ${index + 1}</strong>
        ${parts.length ? parts.map(part => `<p>${escapeHtml(part)}</p>`).join("") : "<p>РўРµРєСЃС‚ РЅР° СЃР»Р°Р№РґРµ РЅРµ РЅР°Р№РґРµРЅ</p>"}
      </article>
    `;
  }).join("");

  return `
    <section class="generated-preview generated-preview--slides">
      ${html || "<p>РќРµ СѓРґР°Р»РѕСЃСЊ РїСЂРѕС‡РёС‚Р°С‚СЊ СЃР»Р°Р№РґС‹</p>"}
    </section>
  `;
}

function renderSpreadsheetPreview() {
  return renderTextPreview(
    "РџСЂРµРґРїСЂРѕСЃРјРѕС‚СЂ XLS/XLSX РѕС‚РєР»СЋС‡РµРЅ РёР·-Р·Р° СѓСЏР·РІРёРјРѕР№ Р±РёР±Р»РёРѕС‚РµРєРё РїР°СЂСЃРёРЅРіР°. Р¤Р°Р№Р» СЃРѕС…СЂР°РЅРµРЅ РІ РєР°СЂС‚РѕС‡РєРµ С‚РµСЂРјРёРЅР°Р»Р°.",
    "РўР°Р±Р»РёС‡РЅС‹Р№ РґРѕРєСѓРјРµРЅС‚"
  );
}

function sanitizeGeneratedHtml(html = "") {
  const allowedTags = new Set(["p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "h1", "h2", "h3", "h4", "section", "article", "pre"]);
  return String(html || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s(?:href|src|xlink:href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/<\/?([a-z0-9:-]+)(?:\s[^>]*)?>/gi, (tag, name) => {
      const normalized = String(name || "").toLowerCase();
      if (!allowedTags.has(normalized)) return "";
      return tag.startsWith("</") ? `</${normalized}>` : `<${normalized}>`;
    });
}

async function buildDocumentPreview(document) {
  if (!document.fileData) {
    return { mode: "html", html: renderTextPreview("РЈ РґРѕРєСѓРјРµРЅС‚Р° РЅРµС‚ РїСЂРёРєСЂРµРїР»РµРЅРЅРѕРіРѕ С„Р°Р№Р»Р°", document.title) };
  }

  const { mimeType, buffer } = parseDataUrl(document.fileData, document.fileType);
  const extension = getFileExtension(document.fileName);
  const type = String(document.fileType || mimeType || "").toLowerCase();

  if (type.startsWith("image/")) {
    return { mode: "image", source: document.fileData };
  }

  if (type.includes("pdf") || extension === "pdf") {
    return { mode: "pdf", source: `${document.fileData}#toolbar=0&navpanes=0&scrollbar=1&view=FitH` };
  }

  if (extension === "docx" || type.includes("wordprocessingml")) {
    const result = await mammoth.convertToHtml({ buffer });
    result.value = sanitizeGeneratedHtml(result.value);
    return { mode: "html", html: `<section class="generated-preview generated-preview--docx">${result.value || "<p>Р”РѕРєСѓРјРµРЅС‚ РїСѓСЃС‚РѕР№</p>"}</section>` };
  }

  if (["xlsx", "xls", "ods"].includes(extension) || type.includes("spreadsheet") || type.includes("excel")) {
    return { mode: "html", html: renderSpreadsheetPreview(buffer) };
  }

  if (extension === "pptx" || type.includes("presentationml")) {
    return { mode: "html", html: renderPowerPointPreview(buffer) };
  }

  if (["txt", "csv", "log", "json", "xml", "html", "md"].includes(extension) || type.startsWith("text/") || type.includes("json") || type.includes("xml")) {
    return { mode: "html", html: renderTextPreview(buffer.toString("utf8"), document.title) };
  }

  return {
    mode: "html",
    html: renderTextPreview(
      `Р¤РѕСЂРјР°С‚ "${escapeHtml(document.fileName || document.fileType || "С„Р°Р№Р»")}" РЅРµ РїРѕРґРґРµСЂР¶РёРІР°РµС‚ РїРѕР»РЅРѕС†РµРЅРЅС‹Р№ РІСЃС‚СЂРѕРµРЅРЅС‹Р№ РїСЂРµРґРїСЂРѕСЃРјРѕС‚СЂ. Р¤Р°Р№Р» СЃРѕС…СЂР°РЅРµРЅ РІ РєР°СЂС‚РѕС‡РєРµ С‚РµСЂРјРёРЅР°Р»Р°, СЃРєР°С‡РёРІР°РЅРёРµ РІ РѕРєРЅРµ РїСЂРѕСЃРјРѕС‚СЂР° РѕС‚РєР»СЋС‡РµРЅРѕ.`,
      document.title
    )
  };
}

function collectBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 8_000_000) {
        req.destroy();
        reject(new Error("Request body is too large"));
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function collectRawBody(req, limitBytes = TASK_REQUEST_MAX_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", chunk => {
      size += chunk.length;
      if (size > limitBytes) {
        req.destroy();
        reject(new Error("Request body is too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function parseContentDisposition(value = "") {
  const result = {};
  for (const part of String(value).split(";")) {
    const [rawKey, ...rawValue] = part.trim().split("=");
    if (!rawValue.length) continue;
    const key = rawKey.trim().toLowerCase();
    const joined = rawValue.join("=").trim();
    const decoded = decodeHeaderParameter(joined.replace(/^"|"$/g, ""), key);
    result[key.replace(/\*$/, "")] = decoded;
  }
  return result;
}

function decodeHeaderParameter(value = "", key = "") {
  if (key.endsWith("*")) {
    const match = String(value).match(/^(?:utf-8'')?(.+)$/i);
    if (match) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return match[1];
      }
    }
  }
  try {
    return Buffer.from(String(value), "binary").toString("utf8");
  } catch {
    return String(value);
  }
}

function parseMultipartBuffer(buffer, contentType = "") {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!boundaryMatch) throw new Error("Multipart boundary is missing");

  const boundary = `--${boundaryMatch[1] || boundaryMatch[2]}`;
  const body = buffer.toString("binary");
  const parts = body.split(boundary).slice(1, -1);
  const fields = {};
  const files = [];

  for (const rawPart of parts) {
    const part = rawPart.replace(/^\r\n/, "").replace(/\r\n$/, "");
    const separator = part.indexOf("\r\n\r\n");
    if (separator === -1) continue;

    const headerText = part.slice(0, separator);
    const dataBinary = part.slice(separator + 4);
    const headers = {};
    for (const headerLine of headerText.split("\r\n")) {
      const delimiter = headerLine.indexOf(":");
      if (delimiter === -1) continue;
      headers[headerLine.slice(0, delimiter).trim().toLowerCase()] = headerLine.slice(delimiter + 1).trim();
    }

    const disposition = parseContentDisposition(headers["content-disposition"]);
    const name = disposition.name;
    if (!name) continue;

    const data = Buffer.from(dataBinary, "binary");
    if (disposition.filename) {
      files.push({
        fieldName: name,
        fileName: sanitizeFileName(disposition.filename),
        mimeType: headers["content-type"] || "application/octet-stream",
        buffer: data
      });
    } else {
      fields[name] = data.toString("utf8");
    }
  }

  return { fields, files };
}

function sanitizeFileName(fileName = "") {
  const cleaned = String(fileName || "file")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  return cleaned || "file";
}

function fileSignature(buffer = Buffer.alloc(0)) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return "unknown";
  const hex = buffer.subarray(0, 12).toString("hex");
  const ascii = buffer.subarray(0, 12).toString("ascii");
  if (hex.startsWith("25504446")) return "pdf";
  if (hex.startsWith("89504e47")) return "png";
  if (hex.startsWith("ffd8ff")) return "jpg";
  if (hex.startsWith("47494638")) return "gif";
  if (ascii.startsWith("RIFF") && ascii.includes("WEBP")) return "webp";
  if (hex.startsWith("504b0304")) return "zip";
  if (hex.startsWith("d0cf11e0")) return "office";
  if (ascii.slice(4, 12).includes("ftyp")) return "mp4";
  return "unknown";
}

function assertAllowedUpload(file, { kind = "file", allowedExtensions = [], allowedMimePrefixes = [], maxBytes = TASK_ATTACHMENT_MAX_BYTES } = {}) {
  if (!file?.buffer?.length) return;
  if (file.buffer.length > maxBytes) {
    throw new Error(`Р¤Р°Р№Р» "${file.fileName || "file"}" Р±РѕР»СЊС€Рµ ${Math.round(maxBytes / 1024 / 1024)} РњР‘`);
  }
  const extension = getFileExtension(file.fileName);
  const mimeType = String(file.mimeType || "").toLowerCase();
  if (allowedExtensions.length && !allowedExtensions.includes(extension)) {
    throw new Error(`РќРµРґРѕРїСѓСЃС‚РёРјС‹Р№ С‚РёРї С„Р°Р№Р»Р° "${file.fileName || "file"}"`);
  }
  if (allowedMimePrefixes.length && !allowedMimePrefixes.some(prefix => mimeType.startsWith(prefix))) {
    throw new Error(`РќРµРґРѕРїСѓСЃС‚РёРјС‹Р№ MIME-С‚РёРї С„Р°Р№Р»Р° "${file.fileName || "file"}"`);
  }
  const signature = fileSignature(file.buffer);
  if (kind === "image" && !["png", "jpg", "gif", "webp"].includes(signature)) {
    throw new Error(`Р¤Р°Р№Р» "${file.fileName || "file"}" РЅРµ РїРѕС…РѕР¶ РЅР° РёР·РѕР±СЂР°Р¶РµРЅРёРµ`);
  }
  if (kind === "video" && !["mp4", "unknown"].includes(signature)) {
    throw new Error(`Р¤Р°Р№Р» "${file.fileName || "file"}" РЅРµ РїРѕС…РѕР¶ РЅР° РІРёРґРµРѕ`);
  }
}

async function collectTaskBody(req) {
  const contentType = req.headers["content-type"] || "";
  if (!contentType.includes("multipart/form-data")) return collectBody(req);

  const rawBody = await collectRawBody(req);
  const { fields, files } = parseMultipartBuffer(rawBody, contentType);
  return { ...fields, files };
}

async function collectKnowledgeLessonBody(req) {
  const contentType = req.headers["content-type"] || "";
  if (!contentType.includes("multipart/form-data")) return collectBody(req);

  const rawBody = await collectRawBody(req, KNOWLEDGE_REQUEST_MAX_BYTES);
  const { fields, files } = parseMultipartBuffer(rawBody, contentType);
  return { ...fields, files };
}

async function collectRegistrationBody(req) {
  const contentType = req.headers["content-type"] || "";
  if (!contentType.includes("multipart/form-data")) return collectBody(req);

  const rawBody = await collectRawBody(req, REGISTRATION_REQUEST_MAX_BYTES);
  const { fields, files } = parseMultipartBuffer(rawBody, contentType);
  return { ...fields, files };
}

function getPeriod(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

function buildPaymentDescription(client, period) {
  const clientRef = String(client?.id || "client").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "client";
  return `Terminal service ${clientRef} ${period}`.slice(0, 99);
}

function createVendotekClient(credentials = {}) {
  return new VendotekClient({
    host: process.env.VENDOTEK_HOST,
    email: credentials.email || process.env.VENDOTEK_EMAIL,
    password: credentials.password || process.env.VENDOTEK_PASSWORD,
    apiKey: Object.prototype.hasOwnProperty.call(credentials, "apiKey")
      ? credentials.apiKey
      : process.env.VENDOTEK_API_KEY,
    rootOrg: process.env.VENDOTEK_ROOT_ORG,
    autoGenerateApiKey: process.env.VENDOTEK_AUTO_GENERATE_API_KEY === "true"
  });
}

function createBepayClient() {
  return new BepayClient({
    baseUrl: process.env.BEPAY_BASE_URL,
    merchantId: process.env.BEPAY_MERCHANT_ID,
    secretKey: process.env.BEPAY_MERCHANT_SECRET_KEY,
    qrPath: process.env.BEPAY_QR_PATH,
    statusPath: process.env.BEPAY_STATUS_PATH,
    amountMultiplier: process.env.BEPAY_AMOUNT_MULTIPLIER,
    qrTtlMinutes: process.env.BEPAY_QR_TTL_MINUTES
  });
}

async function fetchVendotekClients(force = false) {
  const now = Date.now();
  if (!force && vendotekCache.clients && vendotekCache.expiresAt > now) {
    return { clients: vendotekCache.clients, sync: vendotekCache.sync };
  }

  if (!force && vendotekCache.promise) {
    return vendotekCache.promise;
  }

  vendotekCache.promise = (async () => {
    const client = createVendotekClient();
    const clients = await client.fetchClients();
    const sync = {
      ok: true,
      source: "vendotek",
      cachedUntil: new Date(Date.now() + CACHE_TTL_MS).toISOString(),
      message: `Р”Р°РЅРЅС‹Рµ Р·Р°РіСЂСѓР¶РµРЅС‹ РёР· Vendotek: ${clients.length} РєР»РёРµРЅС‚(РѕРІ)`
    };
    vendotekCache.clients = clients;
    vendotekCache.sync = sync;
    vendotekCache.expiresAt = Date.now() + CACHE_TTL_MS;
    vendotekCache.promise = null;
    return { clients, sync };
  })().catch(error => {
    vendotekCache.promise = null;
    if (vendotekCache.clients) {
      return {
        clients: vendotekCache.clients,
        sync: {
          ok: false,
          source: "vendotek-cache",
          message: `Vendotek РЅРµРґРѕСЃС‚СѓРїРµРЅ, РїРѕРєР°Р·Р°РЅ РїРѕСЃР»РµРґРЅРёР№ РєСЌС€. ${error.message}`
        }
      };
    }
    throw error;
  });

  return vendotekCache.promise;
}

async function fetchVendotekOrganizations(force = false) {
  const now = Date.now();
  if (!force && vendotekOrgCache.organizations && vendotekOrgCache.expiresAt > now) {
    return vendotekOrgCache.organizations;
  }

  if (!force && vendotekOrgCache.promise) {
    return vendotekOrgCache.promise;
  }

  vendotekOrgCache.promise = (async () => {
    const client = createVendotekClient();
    const organizations = await client.fetchOrganizations();
    vendotekOrgCache.organizations = organizations;
    vendotekOrgCache.expiresAt = Date.now() + CACHE_TTL_MS;
    vendotekOrgCache.promise = null;
    return organizations;
  })().catch(error => {
    vendotekOrgCache.promise = null;
    throw error;
  });

  return vendotekOrgCache.promise;
}

function saveVendotekClientsSnapshot(clients = [], sync = {}) {
  try {
    const db = readDb();
    db.vendotekClientsCache = {
      clients,
      sync,
      cachedAt: new Date().toISOString()
    };
    writeDb(db);
    if (USE_SQL_DB) getSqlStore().flushSync(db);
  } catch (error) {
    console.error(`Vendotek clients cache save failed: ${error.message}`);
  }
}

function readVendotekClientsSnapshot(db = readDb()) {
  const snapshot = db.vendotekClientsCache;
  if (!snapshot || !Array.isArray(snapshot.clients)) return null;
  return snapshot;
}

function getCachedVendotekClients(db = readDb()) {
  if (Array.isArray(vendotekCache.clients) && vendotekCache.clients.length) {
    return {
      clients: vendotekCache.clients,
      sync: {
        ...(vendotekCache.sync || {}),
        source: "vendotek-cache",
        message: "РџРѕРєР°Р·Р°РЅС‹ РїРѕСЃР»РµРґРЅРёРµ РґР°РЅРЅС‹Рµ Vendotek. РћР±РЅРѕРІР»РµРЅРёРµ РІС‹РїРѕР»РЅСЏРµС‚СЃСЏ РІ С„РѕРЅРµ."
      }
    };
  }

  const snapshot = readVendotekClientsSnapshot(db);
  if (snapshot) {
    return {
      clients: snapshot.clients,
      sync: {
        ...(snapshot.sync || {}),
        source: "vendotek-snapshot",
        cachedAt: snapshot.cachedAt,
        message: `РџРѕРєР°Р·Р°РЅ РїРѕСЃР»РµРґРЅРёР№ СЃРЅРёРјРѕРє Vendotek РѕС‚ ${new Date(snapshot.cachedAt).toLocaleString("ru-RU")}. РћР±РЅРѕРІР»РµРЅРёРµ РІС‹РїРѕР»РЅСЏРµС‚СЃСЏ РІ С„РѕРЅРµ.`
      }
    };
  }

  return null;
}

function hasDefaultDashboardFilters(filters = {}) {
  return !String(filters.client || "").trim()
    && !String(filters.region || "").trim()
    && String(filters.status || "all") === "all";
}

function saveDashboardAnalyticsSnapshot(analytics) {
  if (!analytics || !hasDefaultDashboardFilters(analytics.appliedFilters || {})) return;
  try {
    const db = readDb();
    db.dashboardAnalyticsCache = {
      analytics,
      cachedAt: new Date().toISOString()
    };
    writeDb(db);
    if (USE_SQL_DB) getSqlStore().flushSync(db);
  } catch (error) {
    console.error(`Dashboard analytics cache save failed: ${error.message}`);
  }
}

function readDashboardAnalyticsSnapshot(db = readDb(), filters = {}) {
  if (!hasDefaultDashboardFilters(filters)) return null;
  const snapshot = db.dashboardAnalyticsCache;
  if (!snapshot?.analytics) return null;
  return {
    ...snapshot.analytics,
    sync: {
      ...(snapshot.analytics.sync || {}),
      source: "dashboard-cache",
      cachedAt: snapshot.cachedAt,
      message: `РџРѕРєР°Р·Р°РЅ РїРѕСЃР»РµРґРЅРёР№ dashboard РѕС‚ ${new Date(snapshot.cachedAt).toLocaleString("ru-RU")}. РћР±РЅРѕРІР»РµРЅРёРµ РІС‹РїРѕР»РЅСЏРµС‚СЃСЏ РІ С„РѕРЅРµ.`
    }
  };
}

async function fetchVendotekClientByOrg(orgName, force = false) {
  const cached = vendotekClientCache.get(orgName);
  if (!force && cached?.client && cached.expiresAt > Date.now()) {
    return cached.client;
  }
  if (!force && cached?.promise) {
    return cached.promise;
  }

  const client = createVendotekClient();
  const promise = client.fetchClientByOrg(orgName)
    .then(result => {
      vendotekClientCache.set(orgName, {
        client: result,
        expiresAt: Date.now() + CLIENT_TERMINAL_CACHE_TTL_MS,
        promise: null
      });
      return result;
    })
    .catch(error => {
      if (cached?.client) return cached.client;
      vendotekClientCache.delete(orgName);
      throw error;
    });
  vendotekClientCache.set(orgName, {
    client: cached?.client || null,
    expiresAt: cached?.expiresAt || 0,
    promise
  });
  return promise;
}

async function fetchVendotekClientForLocalClient(localClient, force = false) {
  const keys = clientIdentityKeys(localClient);
  let firstResult = null;
  let lastError = null;

  for (const key of keys) {
    try {
      const result = await fetchVendotekClientByOrg(key, force);
      if (result && !firstResult) firstResult = result;
      if ((result?.terminals || []).length > 0) return result;
    } catch (error) {
      lastError = error;
    }
  }

  if (firstResult) return firstResult;
  if (lastError) throw lastError;
  return null;
}

function clientIdentityKeys(client = {}) {
  return uniqueStrings([
    client.tms,
    client.orgCode,
    client.id,
    client.clientEmail,
    client.vendotekName,
    client.loginName
  ]);
}

function uniqueStrings(values = []) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    const text = String(value || "").trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    result.push(text);
  }
  return result;
}

const TERMINAL_STATUS_DEFS = [
  { key: "online", label: "Р’ СЃРµС‚Рё", shortLabel: "Р’ СЃРµС‚Рё", color: "#16a34a" },
  { key: "error", label: "РЎ РѕС€РёР±РєРѕР№", shortLabel: "РћС€РёР±РєР°", color: "#f97316" },
  { key: "offline_recent", label: "Р”Рѕ 24 С‡Р°СЃРѕРІ", shortLabel: "Р”Рѕ 24С‡", color: "#facc15" },
  { key: "offline_long", label: "РќРµ РІ СЃРµС‚Рё", shortLabel: "РќРµ РІ СЃРµС‚Рё", color: "#ef4444" },
  { key: "offline_stale", label: "Р‘РѕР»РµРµ 1 РјРµСЃСЏС†Р°", shortLabel: "> 1 РјРµСЃ.", color: "#7f1d1d" }
];

function terminalClientName(client) {
  return client.name || client.legalName || client.orgCode || client.id || "РљР»РёРµРЅС‚";
}

function clientRegion(client, terminal = {}) {
  return terminal.city || client.city || terminal.address || client.address || "РќРµ СѓРєР°Р·Р°РЅ";
}

function makePercent(value, total, digits = 1) {
  return total ? Number(((Number(value || 0) / total) * 100).toFixed(digits)) : 0;
}

function getLocalDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function getLocalDayKeys(date = new Date(), count = 7) {
  const keys = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const day = new Date(date);
    day.setDate(day.getDate() - index);
    keys.push(getLocalDateKey(day));
  }
  return keys;
}

function floorToAvailabilitySlot(date = new Date()) {
  const slotMs = 15 * 60 * 1000;
  return new Date(Math.floor(date.getTime() / slotMs) * slotMs).toISOString();
}

function emptyStatusCounts() {
  return TERMINAL_STATUS_DEFS.reduce((acc, status) => {
    acc[status.key] = 0;
    return acc;
  }, {});
}

function statusCountsFromTerminals(terminals) {
  return terminals.reduce((acc, terminal) => {
    if (acc[terminal.status] === undefined) acc[terminal.status] = 0;
    acc[terminal.status] += 1;
    return acc;
  }, emptyStatusCounts());
}

function terminalStatsFromCounts(counts, total) {
  return {
    total,
    online: counts.online || 0,
    error: counts.error || 0,
    offlineRecent: counts.offline_recent || 0,
    offlineLong: counts.offline_long || 0,
    offlineStale: counts.offline_stale || 0
  };
}

function terminalAutomationKey(terminal, code = "VMS") {
  const terminalRef = terminal.unitId || terminal.id || terminal.serialNumber || terminal.tid || "";
  return `${terminalRef}:${code}`.toLowerCase();
}

function findVmsConfigError(terminal = {}) {
  if (terminal.status !== "error") return null;
  const details = Array.isArray(terminal.errorDetails) ? terminal.errorDetails : [];
  return details.find(detail => {
    const code = String(detail.code || detail.module || "").toUpperCase();
    const text = String(detail.text || "").toLowerCase();
    return AUTO_TMS_CONFIG_ERROR_CODES.some(targetCode =>
      code.includes(targetCode) || text.includes(targetCode.toLowerCase())
    );
  }) || null;
}

function collectVmsConfigErrorTerminals(clients = []) {
  const rows = [];
  for (const client of clients) {
    for (const terminal of client.terminals || []) {
      const error = findVmsConfigError(terminal);
      if (!error) continue;
      rows.push({
        client,
        terminal,
        error,
        key: terminalAutomationKey(terminal, "VMS_CONFIG")
      });
    }
  }
  return rows;
}

function normalizeTerminalErrorDetails(terminal = {}) {
  const details = [];
  if (Array.isArray(terminal.errorDetails)) {
    details.push(...terminal.errorDetails);
  }
  if (Array.isArray(terminal.errorTags)) {
    details.push(...terminal.errorTags.map(tag => ({
      code: tag,
      module: tag,
      text: tag,
      status: "error"
    })));
  }
  return details
    .map(detail => ({
      code: String(detail.code || detail.module || detail.tag || "").trim().toUpperCase(),
      module: String(detail.module || "").trim().toUpperCase(),
      text: String(detail.text || detail.message || detail.description || "").trim(),
      status: detail.status || "error"
    }))
    .filter(detail => detail.code || detail.module || detail.text);
}

function findNotificationTerminalErrors(terminal = {}) {
  if (terminal.status !== "error") return [];
  return normalizeTerminalErrorDetails(terminal)
    .map(detail => {
      const haystack = `${detail.code} ${detail.module} ${detail.text}`.toUpperCase();
      const code = NOTIFICATION_ERROR_CODES.find(target => haystack.includes(target));
      return code ? { ...detail, code } : null;
    })
    .filter(Boolean);
}

function terminalDisplayRef(terminal = {}) {
  return terminal.serialNumber
    || terminal.tid
    || terminal.terminalNumber
    || terminal.unitId
    || terminal.id
    || "не указан";
}

function collectNotificationErrorTerminals(clients = []) {
  const rows = [];
  for (const client of clients) {
    for (const terminal of client.terminals || []) {
      for (const error of findNotificationTerminalErrors(terminal)) {
        rows.push({
          client,
          terminal,
          error,
          key: terminalAutomationKey(terminal, `notification-${error.code}`)
        });
      }
    }
  }
  return rows;
}

function shouldCreateVmsConfigTask(existing, nowMs) {
  if (!existing) return true;
  if (!["resolved", "failed"].includes(existing.status)) return false;
  const lastAttemptAt = Date.parse(
    existing.failedAt
    || existing.resolvedAt
    || existing.sentAt
    || existing.lastDetectedAt
    || existing.createdAt
    || ""
  );
  if (!Number.isFinite(lastAttemptAt)) return true;
  return nowMs - lastAttemptAt >= AUTO_TMS_CONFIG_TASK_COOLDOWN_MS;
}

function extractVendotekCommandId(result = {}) {
  return result.command_id
    || result.commandId
    || result.id
    || result?.command?.id
    || "";
}

function isVendotekCommandCompleted(payload = {}) {
  const status = String(payload.status || payload.result || payload.state || "").trim().toLowerCase();
  return ["ok", "success", "completed", "done"].includes(status);
}

function shouldEscalateVmcToSupport(record, detectedItem, nowMs) {
  if (!AUTO_OKDESK_ESCALATION_ENABLED) return false;
  if (!record || !detectedItem || record.supportTaskId || record.supportTaskLocalId) return false;
  if (String(record.errorCode || "").toUpperCase() !== "VMC") return false;
  if (record.status !== "waiting_after_tms") return false;
  if (record.tmsCompletedBy !== "vendotek-command-status") return false;
  const observationStartedAt = Date.parse(record.observationStartedAt || record.tmsCompletedAt || "");
  return Number.isFinite(observationStartedAt) && nowMs - observationStartedAt >= AUTO_TMS_CONFIG_SUPPORT_DELAY_MS;
}

function buildAutoVmcSupportTask(record, detectedItem) {
  const { client, terminal } = detectedItem;
  const terminalRef = terminal.serialNumber || terminal.tid || terminal.terminalNumber || terminal.id || record.serialNumber || record.terminalId || "";
  return {
    id: `task-${crypto.randomUUID()}`,
    title: "РћС€РёР±РєР° VMC",
    description: `Р”РѕР±СЂС‹Р№ РґРµРЅСЊ, РїСЂРѕСЃСЊР±Р° РїСЂРѕРІРµСЂРёС‚СЊ С‚РµСЂРјРёРЅР°Р» ${terminalRef}`,
    clientId: client?.id || record.clientId || "",
    clientName: client?.name || record.clientName || "",
    terminalRef,
    equipmentRef: "",
    issueType: "",
    comment: "",
    attachments: [],
    status: "pending",
    externalId: "",
    externalUrl: "",
    lastError: "",
    commentSentAt: "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: "system:auto-vmc",
    sentAt: "",
    source: "auto-vmc",
    autoTaskKey: record.key || ""
  };
}

function findExistingAutoVmcSupportTask(db, terminalRef) {
  const ref = String(terminalRef || "").trim();
  if (!ref) return null;
  return (db.tasks || []).find(task =>
    task.source === "auto-vmc"
    && String(task.terminalRef || "").trim() === ref
    && task.externalId
    && task.status === "sent"
  ) || null;
}

function addNotification(db, notification) {
  db.notifications ||= [];
  if (notification.dedupeKey) {
    const existing = db.notifications.find(item => item.dedupeKey === notification.dedupeKey);
    if (existing) {
      Object.assign(existing, {
        ...notification,
        id: existing.id,
        readAt: existing.readAt || "",
        createdAt: existing.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      return existing;
    }
  }
  db.notifications.push({
    id: `notification-${crypto.randomUUID()}`,
    type: "info",
    role: "admin",
    readAt: "",
    createdAt: new Date().toISOString(),
    ...notification
  });
  db.notifications = db.notifications.slice(-100);
  return db.notifications[db.notifications.length - 1];
}

function addSupportTaskNotification(db, task, title = "Новая заявка") {
  if (!task || task.status !== "sent") return null;
  return addNotification(db, {
    type: "task",
    title,
    message: `Задача отправлена в Okdesk${task.terminalRef ? ` по терминалу ${task.terminalRef}` : ""}`,
    dedupeKey: task.externalId ? `okdesk:${task.externalId}` : `task:${task.id}`,
    taskId: task.id,
    externalId: task.externalId || "",
    externalUrl: task.externalUrl || "",
    terminalRef: task.terminalRef || "",
    clientId: task.clientId || "",
    clientName: task.clientName || ""
  });
}

function addPaymentNotification(db, client, payment) {
  if (!client || !payment) return null;
  const amountText = Number(payment.amount || 0).toLocaleString("ru-RU");
  return addNotification(db, {
    type: "payment",
    title: "Платеж получен",
    message: `От клиента ${client.name || client.id || "клиент"} поступил платеж ${amountText} сом`,
    dedupeKey: payment.transactionId ? `payment:${payment.transactionId}` : `payment:${payment.id}`,
    paymentId: payment.id,
    clientId: client.id || "",
    clientName: client.name || "",
    amount: Number(payment.amount || 0),
    method: payment.method || ""
  });
}

function queueTerminalNotificationScan(clients = []) {
  setImmediate(() => {
    try {
      processTerminalNotificationScan(clients);
    } catch (error) {
      console.error(`Terminal notification scan failed: ${error.message}`);
    }
  });
}

function processTerminalNotificationScan(clients = []) {
  const detected = collectNotificationErrorTerminals(clients);
  const detectedKeys = new Set(detected.map(item => item.key));
  const db = readDb();
  const state = db.notificationErrorState ||= {};
  const now = new Date();
  const nowMs = now.getTime();
  let changed = false;

  for (const [key, record] of Object.entries(state)) {
    if (!detectedKeys.has(key) && record.active) {
      record.active = false;
      record.resolvedAt = now.toISOString();
      record.updatedAt = record.resolvedAt;
      changed = true;
    }
  }

  for (const item of detected) {
    const { client, terminal, error, key } = item;
    const existing = state[key];
    const lastNotifiedAt = Date.parse(existing?.lastNotifiedAt || "");
    const shouldNotify = !existing?.active
      || !Number.isFinite(lastNotifiedAt)
      || nowMs - lastNotifiedAt >= NOTIFICATION_ERROR_COOLDOWN_MS;

    state[key] = {
      ...(existing || {}),
      key,
      active: true,
      code: error.code,
      clientId: client.orgCode || client.id || "",
      clientName: terminal.clientName || terminal.clientDisplayName || client.name || "",
      terminalRef: terminalDisplayRef(terminal),
      terminalId: terminal.id || "",
      serialNumber: terminal.serialNumber || "",
      tid: terminal.tid || "",
      text: error.text || "",
      lastDetectedAt: now.toISOString(),
      updatedAt: now.toISOString()
    };

    if (shouldNotify) {
      state[key].lastNotifiedAt = now.toISOString();
      addNotification(db, {
        type: "terminal_error",
        title: `Ошибка ${error.code}`,
        message: `Терминал ${terminalDisplayRef(terminal)}: обнаружена ошибка ${error.code}`,
        dedupeKey: `terminal-error:${key}:${now.toISOString().slice(0, 13)}`,
        errorCode: error.code,
        terminalRef: terminalDisplayRef(terminal),
        clientId: state[key].clientId,
        clientName: state[key].clientName
      });
    }
    changed = true;
  }

  if (changed) writeDb(db);
}

async function escalateVmcToSupport(db, record, detectedItem) {
  const { terminal } = detectedItem;
  const terminalRef = terminal.serialNumber || terminal.tid || terminal.terminalNumber || terminal.id || record.serialNumber || record.terminalId || "";
  const existingSupportTask = findExistingAutoVmcSupportTask(db, terminalRef);
  if (existingSupportTask) {
    record.supportTaskLocalId = existingSupportTask.id;
    record.supportTaskId = existingSupportTask.externalId || "";
    record.supportTaskUrl = existingSupportTask.externalUrl || "";
    record.supportTaskStatus = existingSupportTask.status;
    record.supportTaskSentAt = existingSupportTask.sentAt || "";
    record.supportLastError = "";
    record.updatedAt = new Date().toISOString();
    record.status = "support_sent";
    return existingSupportTask;
  }

  const task = buildAutoVmcSupportTask(record, detectedItem);
  db.tasks.push(task);
  await trySendSupportTask(task);

  record.supportTaskLocalId = task.id;
  record.supportTaskId = task.externalId || "";
  record.supportTaskUrl = task.externalUrl || "";
  record.supportTaskStatus = task.status;
  record.supportTaskSentAt = task.sentAt || "";
  record.supportLastError = task.lastError || "";
  record.updatedAt = new Date().toISOString();
  record.status = task.status === "sent" ? "support_sent" : "support_failed";

  if (task.status === "sent") {
    addSupportTaskNotification(db, task, "Поставлена задача VMC");
  }

  return task;
}

function queueTerminalErrorAutomation(clients = []) {
  if (!AUTO_TMS_CONFIG_TASKS_ENABLED || terminalErrorAutomationPromise) return;
  terminalErrorAutomationPromise = processTerminalErrorAutomation(clients)
    .catch(error => {
      console.error(`Terminal error automation failed: ${error.message}`);
    })
    .finally(() => {
      terminalErrorAutomationPromise = null;
    });
}

async function processTerminalErrorAutomation(clients = []) {
  const detected = collectVmsConfigErrorTerminals(clients);
  const detectedMap = new Map(detected.map(item => [item.key, item]));
  const detectedKeys = new Set(detected.map(item => item.key));
  const db = readDb();
  const tasks = db.terminalAutoTasks ||= [];
  const now = new Date();
  const nowMs = now.getTime();
  const vendotek = createVendotekClient();
  let changed = false;

  for (const task of tasks) {
    if (task.kind === "vms-config-update" && !task.resolvedAt && !detectedKeys.has(task.key)) {
      task.status = "resolved";
      task.resolvedAt = now.toISOString();
      task.updatedAt = task.resolvedAt;
      changed = true;
      continue;
    }

    if (task.kind !== "vms-config-update" || task.resolvedAt || !detectedKeys.has(task.key)) continue;

    const commandId = task.vendotekCommandId;
    if (commandId && !task.tmsCompletedAt) {
      try {
        const statusPayload = await vendotek.fetchUnitCommandStatus(task.unitId || task.terminalId, commandId);
        task.tmsCommandStatus = statusPayload?.status || "";
        task.tmsCommandPayload = statusPayload || {};
        task.tmsStatusCheckedAt = new Date().toISOString();
        task.tmsStatusLastError = "";
        task.updatedAt = task.tmsStatusCheckedAt;
        if (isVendotekCommandCompleted(statusPayload)) {
          task.tmsCompletedAt = task.tmsStatusCheckedAt;
          task.tmsCompletedBy = "vendotek-command-status";
          task.observationStartedAt = task.observationStartedAt || task.tmsCompletedAt;
          task.status = "waiting_after_tms";
        }
        changed = true;
      } catch (error) {
        task.tmsStatusCheckedAt = new Date().toISOString();
        task.tmsStatusLastError = error.message;
        task.updatedAt = task.tmsStatusCheckedAt;
        changed = true;
      }
    }

    if (task.tmsCompletedAt && task.status === "tms_sent") {
      task.status = "waiting_after_tms";
      task.observationStartedAt = task.observationStartedAt || task.tmsCompletedAt;
      task.updatedAt = new Date().toISOString();
      changed = true;
    }

    if (shouldEscalateVmcToSupport(task, detectedMap.get(task.key), nowMs)) {
      await escalateVmcToSupport(db, task, detectedMap.get(task.key));
      changed = true;
    }
  }

  const candidates = detected.filter(item => {
    const existing = tasks.find(task => task.key === item.key && task.kind === "vms-config-update");
    return shouldCreateVmsConfigTask(existing, nowMs);
  }).slice(0, Math.max(0, AUTO_TMS_CONFIG_TASK_LIMIT));

  if (!candidates.length) {
    if (changed) writeDb(db);
    return;
  }

  for (const item of candidates) {
    const { client, terminal, error, key } = item;
    const unitId = terminal.unitId || terminal.id;
    const existing = tasks.find(task => task.key === key && task.kind === "vms-config-update");
    const record = existing || {
      id: `auto-vms-config-${crypto.randomUUID()}`,
      key,
      kind: "vms-config-update",
      status: "pending",
      attempts: 0,
      createdAt: now.toISOString()
    };

    Object.assign(record, {
      clientId: client.orgCode || client.id || "",
      clientName: terminal.clientName || terminal.clientDisplayName || client.name || "",
      terminalId: terminal.id || "",
      unitId,
      serialNumber: terminal.serialNumber || "",
      tid: terminal.tid || "",
      errorCode: error.code || "VMS",
      errorStatus: error.status || "error",
      errorText: error.text || "",
      lastDetectedAt: now.toISOString(),
      updatedAt: now.toISOString()
    });

    record.attempts = Number(record.attempts || 0) + 1;
    record.resolvedAt = "";
    record.tmsCompletedAt = "";
    record.tmsCompletedBy = "";
    record.observationStartedAt = "";
    record.tmsCommandStatus = "";
    record.tmsCommandPayload = {};
    record.tmsStatusCheckedAt = "";
    record.tmsStatusLastError = "";
    record.supportTaskLocalId = "";
    record.supportTaskId = "";
    record.supportTaskUrl = "";
    record.supportTaskStatus = "";
    record.supportTaskSentAt = "";
    record.supportLastError = "";

    try {
      const result = await vendotek.updateUnitConfiguration(unitId, VENDOTEK_UPDATE_CONFIG_COMMAND_TYPES);
      record.status = "tms_sent";
      record.sentAt = new Date().toISOString();
      record.failedAt = "";
      record.lastError = "";
      record.vendotekCommandType = result.type;
      record.vendotekCommandQid = result.qid || "";
      record.vendotekCommandId = String(extractVendotekCommandId(result.result || ""));
      record.vendotekTask = result.result || {};
    } catch (error) {
      record.status = "failed";
      record.failedAt = new Date().toISOString();
      record.lastError = error.message;
    }

    if (!existing) tasks.push(record);
    writeDb(db);
  }
}

function buildStatusBreakdown(clients, terminals, total) {
  const breakdown = {};
  for (const status of TERMINAL_STATUS_DEFS) {
    const byClient = new Map();
    for (const item of terminals.filter(entry => entry.status === status.key)) {
      const key = item.clientKey;
      const existing = byClient.get(key) || {
        clientId: key,
        clientName: item.clientName,
        region: item.region,
        count: 0,
        serialNumbers: [],
        terminalErrors: []
      };
      existing.count += 1;
      const serial = item.serialNumber || item.serial || item.tid || item.id || "";
      if (serial && !existing.serialNumbers.includes(serial)) {
        existing.serialNumbers.push(serial);
      }
      if (item.status === "error") {
        existing.terminalErrors.push({
          serialNumber: serial || "РЅРµ СѓРєР°Р·Р°РЅ",
          errors: (item.errorDetails || []).length
            ? item.errorDetails
            : (item.errorTags || []).map(tag => ({ code: tag, status: "error", text: tag, module: tag }))
        });
      }
      byClient.set(key, existing);
    }
    const rows = [...byClient.values()]
      .sort((a, b) => b.count - a.count || a.clientName.localeCompare(b.clientName, "ru"))
      .map(row => ({
        ...row,
        percent: makePercent(row.count, terminals.filter(entry => entry.status === status.key).length)
      }));
    const count = terminals.filter(entry => entry.status === status.key).length;
    breakdown[status.key] = {
      ...status,
      count,
      percent: makePercent(count, total),
      clients: rows,
      preview: rows.slice(0, 5)
    };
  }
  return breakdown;
}

function buildTopClients(clients, terminals) {
  return clients
    .map(client => {
      const clientKey = client.orgCode || client.id || client.name;
      const clientTerminals = terminals.filter(terminal => terminal.clientKey === clientKey);
      const counts = statusCountsFromTerminals(clientTerminals);
      const total = clientTerminals.length;
      return {
        id: clientKey,
        name: terminalClientName(client),
        region: client.city || "",
        total,
        availability: makePercent(counts.online || 0, total),
        statuses: TERMINAL_STATUS_DEFS.map(status => ({
          ...status,
          count: counts[status.key] || 0,
          percent: makePercent(counts[status.key] || 0, total)
        }))
      };
    })
    .filter(client => client.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ru"))
    .slice(0, 10);
}

function getAvailabilityHistory(db, currentStats) {
  const now = new Date();
  const history = (db.availabilityHistory || [])
    .filter(sample => sample && sample.createdAt)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const todayKey = getLocalDateKey(now);
  const dailyStats = db.availabilityDaily || {};
  const todayDaily = dailyStats[todayKey] || null;
  const samples = history.length ? history : [{
    createdAt: now.toISOString(),
    date: todayKey,
    total: currentStats.total,
    available: currentStats.online,
    percent: makePercent(currentStats.online, currentStats.total, 2)
  }];

  const dailyMap = new Map();
  for (const sample of samples) {
    const key = (sample.date || getLocalDateKey(new Date(sample.createdAt)));
    dailyMap.set(key, sample);
  }
  for (const [key, day] of Object.entries(dailyStats)) {
    if (!day) continue;
    dailyMap.set(key, {
      createdAt: day.updatedAt || day.startedAt || now.toISOString(),
      date: key,
      total: Number(day.total || 0),
      available: Number(day.lastOnline ?? day.maxOnline ?? 0),
      percent: Number(day.lastPercent ?? makePercent(day.lastOnline, day.total, 2))
    });
  }
  const last7Days = [];
  for (const key of getLocalDayKeys(now, 7)) {
    const date = new Date(`${key}T00:00:00`);
    const sample = dailyMap.get(key);
    last7Days.push({
      date: key,
      label: date.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" }),
      total: Number(sample?.total || 0),
      available: Number(sample?.available || 0),
      percent: Number(sample?.percent || 0)
    });
  }

  const lineSamples = samples
    .filter(sample => Date.now() - Date.parse(sample.createdAt) <= 30 * 24 * 60 * 60 * 1000)
    .map(sample => ({
      createdAt: sample.createdAt,
      time: new Date(sample.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }),
      date: sample.date || getLocalDateKey(new Date(sample.createdAt)),
      total: Number(sample.total || 0),
      available: Number(sample.available || 0),
      percent: Number(sample.percent || 0),
      minAvailable: Number(sample.minAvailable ?? sample.available ?? 0),
      maxAvailable: Number(sample.maxAvailable ?? sample.available ?? 0)
    }));
  const values = lineSamples.map(sample => sample.available).filter(value => value > 0);
  const dailyKpis = todayDaily ? {
    date: todayKey,
    first: Number(todayDaily.firstOnline ?? currentStats.online ?? 0),
    current: Number(todayDaily.lastOnline ?? currentStats.online ?? 0),
    min: Number(todayDaily.minOnline ?? currentStats.online ?? 0),
    max: Number(todayDaily.maxOnline ?? currentStats.online ?? 0),
    total: Number(todayDaily.total ?? currentStats.total ?? 0),
    firstPercent: Number(todayDaily.firstPercent ?? makePercent(todayDaily.firstOnline, todayDaily.total, 2)),
    currentPercent: Number(todayDaily.lastPercent ?? makePercent(todayDaily.lastOnline, todayDaily.total, 2)),
    minPercent: Number(todayDaily.minPercent ?? makePercent(todayDaily.minOnline, todayDaily.total, 2)),
    maxPercent: Number(todayDaily.maxPercent ?? makePercent(todayDaily.maxOnline, todayDaily.total, 2)),
    startedAt: todayDaily.startedAt || "",
    updatedAt: todayDaily.updatedAt || ""
  } : null;
  return {
    lastUpdatedAt: samples.at(-1)?.createdAt || now.toISOString(),
    last7Days,
    line: {
      samples: lineSamples,
      current: lineSamples.at(-1) || null,
      previous: lineSamples.at(-2) || null,
      min: values.length ? Math.min(...values) : 0,
      max: values.length ? Math.max(...values) : 0,
      daily: dailyKpis
    }
  };
}

function recordAvailabilitySample(stats) {
  try {
    if (!stats?.total) return;
    const db = readDb();
    const now = new Date();
    const available = Number(stats.online || 0);
    const total = Number(stats.total || 0);
    const percent = makePercent(available, total, 2);
    const date = getLocalDateKey(now);
    const slot = floorToAvailabilitySlot(now);
    const sample = {
      createdAt: now.toISOString(),
      slot,
      date,
      total,
      available,
      percent,
      minAvailable: available,
      maxAvailable: available
    };
    const daily = db.availabilityDaily?.[date] || {
      date,
      total,
      firstOnline: available,
      lastOnline: available,
      minOnline: available,
      maxOnline: available,
      firstPercent: percent,
      lastPercent: percent,
      minPercent: percent,
      maxPercent: percent,
      startedAt: sample.createdAt,
      updatedAt: sample.createdAt
    };
    daily.total = total;
    daily.lastOnline = available;
    daily.lastPercent = percent;
    daily.minOnline = Math.min(Number(daily.minOnline ?? available), available);
    daily.maxOnline = Math.max(Number(daily.maxOnline ?? available), available);
    daily.minPercent = makePercent(daily.minOnline, total, 2);
    daily.maxPercent = makePercent(daily.maxOnline, total, 2);
    daily.updatedAt = sample.createdAt;
    db.availabilityDaily ||= {};
    db.availabilityDaily[date] = daily;

    const history = (db.availabilityHistory || [])
      .filter(item => Date.now() - Date.parse(item.createdAt || 0) <= 31 * 24 * 60 * 60 * 1000);
    let lastIndex = -1;
    for (let index = history.length - 1; index >= 0; index -= 1) {
      const item = history[index];
      if (item.slot === slot || (Date.now() - Date.parse(item.createdAt || 0) < 14 * 60 * 1000)) {
        lastIndex = index;
        break;
      }
    }
    if (lastIndex === -1) {
      history.push(sample);
    } else {
      const previous = history[lastIndex] || {};
      history[lastIndex] = {
        ...previous,
        ...sample,
        minAvailable: Math.min(Number(previous.minAvailable ?? previous.available ?? available), available),
        maxAvailable: Math.max(Number(previous.maxAvailable ?? previous.available ?? available), available)
      };
    }
    db.availabilityHistory = history;
    db.availabilityDaily = Object.fromEntries(
      Object.entries(db.availabilityDaily)
        .filter(([, item]) => item?.date && Date.now() - Date.parse(`${item.date}T00:00:00`) <= 62 * 24 * 60 * 60 * 1000)
    );
    writeDb(db);
    return db;
  } catch (error) {
    console.error(`Availability history save failed: ${error.message}`);
    return null;
  }
}

function buildTerminalAnalyticsPayload(db, clients, sync, filters = {}) {
  const clientFilter = String(filters.client || "").trim().toLowerCase();
  const regionFilter = String(filters.region || "").trim().toLowerCase();
  const statusFilter = String(filters.status || "all");
  const flattened = [];
  const filteredClients = [];

  for (const client of clients) {
    const clientName = terminalClientName(client);
    const clientKey = client.orgCode || client.id || clientName;
    const sourceTerminals = client.terminals || [];
    const terminals = sourceTerminals
      .map(terminal => ({
        ...terminal,
        clientKey,
        clientName,
        region: clientRegion(client, terminal)
      }))
      .filter(terminal => {
        const haystack = `${clientName} ${clientKey}`.toLowerCase();
        const region = String(terminal.region || "").toLowerCase();
        if (clientFilter && !haystack.includes(clientFilter)) return false;
        if (regionFilter && !region.includes(regionFilter)) return false;
        if (statusFilter !== "all" && terminal.status !== statusFilter) return false;
        return true;
      });
    if (terminals.length) {
      filteredClients.push({ ...client, terminals });
      flattened.push(...terminals);
    }
  }

  const counts = statusCountsFromTerminals(flattened);
  const stats = terminalStatsFromCounts(counts, flattened.length);
  const available = stats.online;
  const regions = [...new Set(clients.flatMap(client => (client.terminals || []).map(terminal => clientRegion(client, terminal))).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "ru"));

  return {
    sync,
    generatedAt: new Date().toISOString(),
    appliedFilters: {
      client: filters.client || "",
      region: filters.region || "",
      status: filters.status || "all"
    },
    filters: {
      clients: clients.map(client => ({ id: client.orgCode || client.id || client.name, name: terminalClientName(client) }))
        .filter(client => client.id || client.name)
        .sort((a, b) => a.name.localeCompare(b.name, "ru")),
      regions,
      statuses: TERMINAL_STATUS_DEFS
    },
    summary: {
      ...stats,
      available,
      availablePercent: makePercent(available, stats.total)
    },
    statuses: buildStatusBreakdown(filteredClients, flattened, stats.total),
    topClients: buildTopClients(filteredClients, flattened),
    history: getAvailabilityHistory(db, stats)
  };
}

async function fetchVendotekTerminalAnalytics(db, force = false, filters = {}) {
  const loaded = await fetchVendotekClients(force);
  saveVendotekClientsSnapshot(loaded.clients, loaded.sync);
  const terminals = loaded.clients.flatMap(client => client.terminals || []);
  const counts = statusCountsFromTerminals(terminals);
  const stats = { ...terminalStatsFromCounts(counts, terminals.length), sync: loaded.sync };
  saveTerminalStatsCache(stats);
  const analyticsDb = recordAvailabilitySample(stats) || readDb();
  const analytics = buildTerminalAnalyticsPayload(analyticsDb, loaded.clients, loaded.sync, filters);
  saveDashboardAnalyticsSnapshot(analytics);
  queueTerminalErrorAutomation(loaded.clients);
  queueTerminalNotificationScan(loaded.clients);
  return analytics;
}

function buildCachedTerminalAnalytics(db, filters = {}) {
  const dashboardSnapshot = readDashboardAnalyticsSnapshot(db, filters);
  if (dashboardSnapshot) {
    return {
      analytics: dashboardSnapshot,
      cached: true
    };
  }

  const cached = getCachedVendotekClients(db);
  if (cached) {
    return {
      analytics: buildTerminalAnalyticsPayload(db, cached.clients, cached.sync, filters),
      cached: true
    };
  }

  const sync = {
    ok: false,
    source: "vendotek-empty-cache",
    message: "Vendotek РѕР±РЅРѕРІР»СЏРµС‚СЃСЏ РІ С„РѕРЅРµ. РџРѕСЃР»РµРґРЅРёР№ СЃРЅРёРјРѕРє РµС‰Рµ РЅРµ СЃРѕР·РґР°РЅ, РїРѕРІС‚РѕСЂРёС‚Рµ РѕР±РЅРѕРІР»РµРЅРёРµ С‡РµСЂРµР· РЅРµСЃРєРѕР»СЊРєРѕ СЃРµРєСѓРЅРґ."
  };
  return {
    analytics: buildTerminalAnalyticsPayload(db, [], sync, filters),
    cached: true
  };
}

function refreshDashboardAnalyticsInBackground(filters = {}) {
  if (!dashboardAnalyticsRefreshPromise) {
    dashboardAnalyticsRefreshPromise = fetchVendotekTerminalAnalytics(readDb(), true, filters)
      .catch(error => {
        console.error(`Dashboard analytics background refresh failed: ${error.message}`);
        return null;
      })
      .finally(() => {
        dashboardAnalyticsRefreshPromise = null;
      });
  }
  return dashboardAnalyticsRefreshPromise;
}

function runTerminalAutomationPoll() {
  if (!AUTO_TMS_CONFIG_TASKS_ENABLED || terminalAutomationPollPromise) return terminalAutomationPollPromise;

  terminalAutomationPollPromise = fetchVendotekTerminalAnalytics(readDb(), true, {})
    .catch(error => {
      console.error(`Terminal automation poll failed: ${error.message}`);
    })
    .finally(() => {
      terminalAutomationPollPromise = null;
    });

  return terminalAutomationPollPromise;
}

function startTerminalAutomationPolling() {
  if (!AUTO_TMS_CONFIG_TASKS_ENABLED) return;
  const intervalMs = Math.max(20_000, AUTO_TMS_CONFIG_POLL_MS);
  setTimeout(() => runTerminalAutomationPoll(), 10_000).unref();
  setInterval(() => runTerminalAutomationPoll(), intervalMs).unref();
}

async function fetchDashboardAnalyticsFast(db, force = false, filters = {}) {
  if (!force) {
    try {
      return {
        analytics: await fetchVendotekTerminalAnalytics(db, false, filters),
        cached: false
      };
    } catch (error) {
      const cached = buildCachedTerminalAnalytics(readDb(), filters);
      cached.analytics.sync = {
        ...(cached.analytics.sync || {}),
        ok: false,
        message: `Vendotek РІСЂРµРјРµРЅРЅРѕ РЅРµ РѕС‚РІРµС‚РёР». РџРѕРєР°Р·Р°РЅС‹ РїРѕСЃР»РµРґРЅРёРµ СЃРѕС…СЂР°РЅРµРЅРЅС‹Рµ РґР°РЅРЅС‹Рµ. ${error.message}`
      };
      return cached;
    }
  }

  const cached = buildCachedTerminalAnalytics(readDb(), filters);
  if (Number(cached.analytics?.summary?.total || 0) > 0) {
    refreshDashboardAnalyticsInBackground(filters);
    return cached;
  }

  return {
    analytics: await fetchVendotekTerminalAnalytics(db, true, filters),
    cached: false
  };
}

function analyticsToWorkbook(analytics) {
  const sheets = [];
  sheets.push({
    name: "Summary",
    rows: [
      ["Metric", "Value"],
      ["Total terminals", analytics.summary.total],
      ["Available", analytics.summary.available],
      ["Availability, %", analytics.summary.availablePercent],
      ["Online", analytics.summary.online],
      ["With error", analytics.summary.error],
      ["Up to 24h", analytics.summary.offlineRecent],
      ["Offline", analytics.summary.offlineLong],
      ["Over 1 month", analytics.summary.offlineStale],
      ["Updated", new Date(analytics.generatedAt).toLocaleString("ru-RU")]
    ]
  });

  for (const status of TERMINAL_STATUS_DEFS) {
    const block = analytics.statuses[status.key] || { clients: [] };
    const rows = [["Client", "Region", "Count", "%"]];
    for (const client of block.clients || []) {
      rows.push([client.clientName, client.region, client.count, client.percent]);
    }
    sheets.push({ name: status.shortLabel || status.key, rows });
  }

  const topRows = [["Client", "Total", "Availability, %", "Online", "With error", "Up to 24h", "Offline", "Over 1 month"]];
  for (const client of analytics.topClients || []) {
    const byStatus = Object.fromEntries((client.statuses || []).map(status => [status.key, status.count]));
    topRows.push([
      client.name,
      client.total,
      client.availability,
      byStatus.online || 0,
      byStatus.error || 0,
      byStatus.offline_recent || 0,
      byStatus.offline_long || 0,
      byStatus.offline_stale || 0
    ]);
  }
  sheets.push({ name: "Top 10", rows: topRows });

  const dailyRows = [["Date", "Total", "Available", "Availability, %"]];
  for (const day of analytics.history?.last7Days || []) {
    dailyRows.push([day.date, day.total, day.available, day.percent]);
  }
  sheets.push({ name: "Last 7 days", rows: dailyRows });

  const lineRows = [["Time", "Date", "Total", "Available", "Availability, %"]];
  for (const sample of analytics.history?.line?.samples || []) {
    lineRows.push([sample.time, sample.date, sample.total, sample.available, sample.percent]);
  }
  sheets.push({ name: "Dynamics", rows: lineRows });
  return createXlsxBuffer(sheets);
}

function createXlsxBuffer(sheets) {
  const workbookSheets = (sheets || []).map((sheet, index) => ({
    id: index + 1,
    name: sanitizeSheetName(sheet.name || `Sheet ${index + 1}`),
    rows: Array.isArray(sheet.rows) ? sheet.rows : []
  }));
  const zip = new AdmZip();
  zip.addFile("[Content_Types].xml", Buffer.from(buildXlsxContentTypes(workbookSheets), "utf8"));
  zip.addFile("_rels/.rels", Buffer.from(buildXlsxRootRels(), "utf8"));
  zip.addFile("xl/workbook.xml", Buffer.from(buildXlsxWorkbook(workbookSheets), "utf8"));
  zip.addFile("xl/_rels/workbook.xml.rels", Buffer.from(buildXlsxWorkbookRels(workbookSheets), "utf8"));
  workbookSheets.forEach(sheet => {
    zip.addFile(`xl/worksheets/sheet${sheet.id}.xml`, Buffer.from(buildXlsxWorksheet(sheet.rows), "utf8"));
  });
  return zip.toBuffer();
}

function sanitizeSheetName(name) {
  const cleaned = String(name || "Sheet").replace(/[\/?*[]:]/g, " ").trim().slice(0, 31);
  return cleaned || "Sheet";
}

function xlsxEscape(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function columnName(index) {
  let column = "";
  let value = index + 1;
  while (value > 0) {
    const remainder = (value - 1) % 26;
    column = String.fromCharCode(65 + remainder) + column;
    value = Math.floor((value - 1) / 26);
  }
  return column;
}

function buildXlsxWorksheet(rows) {
  const body = rows.map((row, rowIndex) => {
    const cells = (row || []).map((value, columnIndex) => {
      const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
      if (typeof value === "number" && Number.isFinite(value)) {
        return `<c r="${ref}"><v>${value}</v></c>`;
      }
      return `<c r="${ref}" t="inlineStr"><is><t>${xlsxEscape(value)}</t></is></c>`;
    }).join("");
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function buildXlsxContentTypes(sheets) {
  const sheetOverrides = sheets.map(sheet => `<Override PartName="/xl/worksheets/sheet${sheet.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheetOverrides}</Types>`;
}

function buildXlsxRootRels() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
}

function buildXlsxWorkbook(sheets) {
  const sheetXml = sheets.map(sheet => `<sheet name="${xlsxEscape(sheet.name)}" sheetId="${sheet.id}" r:id="rId${sheet.id}"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetXml}</sheets></workbook>`;
}

function buildXlsxWorkbookRels(sheets) {
  const rels = sheets.map(sheet => `<Relationship Id="rId${sheet.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheet.id}.xml"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`;
}
async function fetchVendotekTerminalStats(force = false) {
  const db = readDb();
  const analytics = await fetchVendotekTerminalAnalytics(db, force);
  return {
    ...analytics.summary,
    online: analytics.summary.online,
    error: analytics.summary.error,
    offlineRecent: analytics.summary.offlineRecent,
    offlineLong: analytics.summary.offlineLong,
    offlineStale: analytics.summary.offlineStale,
    sync: analytics.sync
  };
}

function terminalStatsPayload(stats = {}) {
  return {
    total: Number(stats.total || 0),
    online: Number(stats.online || 0),
    error: Number(stats.error || 0),
    offlineRecent: Number(stats.offlineRecent || 0),
    offlineLong: Number(stats.offlineLong || 0),
    offlineStale: Number(stats.offlineStale || 0)
  };
}

function saveTerminalStatsCache(stats) {
  try {
    const db = readDb();
    db.terminalStatsCache = {
      ...terminalStatsPayload(stats),
      sync: stats.sync || null,
      updatedAt: new Date().toISOString()
    };
    writeDb(db);
  } catch (error) {
    console.error(`Terminal stats cache save failed: ${error.message}`);
  }
}

function getCachedTerminalStats(db, error) {
  const cache = db.terminalStatsCache;
  if (!cache || !Number(cache.total || 0)) return null;
  const updatedAt = cache.updatedAt
    ? new Date(cache.updatedAt).toLocaleString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" })
    : "РЅРµРёР·РІРµСЃС‚РЅРѕ";
  return {
    ...terminalStatsPayload(cache),
    sync: {
      ok: true,
      warning: true,
      source: "vendotek-cache",
      message: `Vendotek РІСЂРµРјРµРЅРЅРѕ РЅРµРґРѕСЃС‚СѓРїРµРЅ. РџРѕРєР°Р·Р°РЅС‹ РїРѕСЃР»РµРґРЅРёРµ СЃРѕС…СЂР°РЅС‘РЅРЅС‹Рµ СЃС‚Р°С‚СѓСЃС‹ РѕС‚ ${updatedAt}. ${error?.message || ""}`.trim()
    }
  };
}

function getLocalClientsById(db) {
  const map = new Map();
  for (const client of db.clients || []) {
    map.set(client.id, client);
  }
  return map;
}

function buildLocalClients(db, session) {
  const localClients = (db.clients || []).filter(client => client.inn && client.tms);
  const visibleClients = session?.role === "admin"
    ? localClients
    : localClients.filter(client => canManageLocalClient(session, client));

  return visibleClients.map(client => {
    const storedTerminalCount = Number(client.terminalCount || 0);
    const terminalBillingEntries = getClientTerminalBillingEntries(db, client.id, storedTerminalCount);
    const knownRequiredAmount = terminalBillingEntries.reduce((sum, entry) => sum + entry.rate, 0);
    const unknownTerminalCount = Math.max(0, storedTerminalCount - terminalBillingEntries.length);
    return {
    id: client.id,
    name: client.name || client.id,
    clientEmail: client.clientEmail || "",
    contractNumber: client.contractNumber || "",
    inn: client.inn || "",
    ownerPhone: client.ownerPhone || "",
    extraPhone: client.extraPhone || "",
    tms: client.tms || client.id,
    vendotekName: client.vendotekName || "",
    orgCode: client.tms || client.id,
    legalName: client.legalName || "",
    contact: client.contact || "",
    city: client.city || "",
    terminals: buildFastClientTerminals(db, client),
    terminalCount: storedTerminalCount,
    serviceStopped: Boolean(client.serviceStopped),
    serviceStoppedAt: client.serviceStoppedAt || "",
    requiredAmount: knownRequiredAmount + unknownTerminalCount * BILLING_MODES[DEFAULT_BILLING_MODE].price,
    rentalTerminals: terminalBillingEntries.filter(entry => entry.mode === "rental").length + unknownTerminalCount,
    serviceTerminals: terminalBillingEntries.filter(entry => entry.mode === "service").length,
    payments: client.payments || []
  };
  });
}

function getTerminalDocumentKey(clientId, terminalId) {
  return `${clientId}::${terminalId}`;
}

function getTerminalBillingKey(clientId, terminalId) {
  return `${clientId}::${terminalId}`;
}

function getClientTerminalBillingEntries(db, clientId, limit = Infinity) {
  const entries = Object.entries(db.terminalBillingModes || {})
    .filter(([key]) => key.startsWith(`${clientId}::`))
    .map(([key, mode]) => {
      const billingMode = BILLING_MODES[mode] ? mode : DEFAULT_BILLING_MODE;
      const customRate = Number(db.terminalCustomRates?.[key]);
      const terminalId = key.slice(`${clientId}::`.length);
      return {
        key,
        id: terminalId,
        terminalId,
        mode: billingMode,
        rate: customRate > 0 ? customRate : BILLING_MODES[billingMode].price
      };
    });

  return Number.isFinite(limit) ? entries.slice(0, Math.max(0, limit)) : entries;
}

function addLocalTerminalCandidate(map, terminal = {}) {
  if (!terminal || typeof terminal !== "object") return;
  const id = String(
    terminal.id
    || terminal.unitId
    || terminal.unit_id
    || terminal.terminalId
    || terminal.serialNumber
    || terminal.sn
    || terminal.tid
    || ""
  ).trim();
  if (!id) return;

  const previous = map.get(id) || {};
  map.set(id, {
    ...previous,
    ...terminal,
    id: previous.id || terminal.id || id,
    unitId: terminal.unitId || terminal.unit_id || previous.unitId || null,
    serialNumber: terminal.serialNumber || terminal.sn || previous.serialNumber || "",
    tid: terminal.tid || previous.tid || "",
    address: terminal.address || terminal.locationName || terminal.location_name || previous.address || "Адрес не указан",
    city: terminal.city || previous.city || "",
    status: terminal.status || previous.status || "unknown",
    rawStatus: terminal.rawStatus || terminal.status || previous.rawStatus || "unknown",
    lastSeen: terminal.lastSeen || terminal.last_seen_at || previous.lastSeen || "",
    clientOrg: terminal.clientOrg || previous.clientOrg || "",
    clientDisplayName: terminal.clientDisplayName || previous.clientDisplayName || ""
  });
}

function buildFastClientTerminals(db, localClient, snapshotClient = null) {
  const byId = new Map();
  for (const source of [snapshotClient, localClient]) {
    for (const listName of ["terminals", "cachedTerminals", "terminalDetails", "vendotekTerminals"]) {
      for (const terminal of source?.[listName] || []) addLocalTerminalCandidate(byId, terminal);
    }
  }

  for (const entry of getClientTerminalBillingEntries(db, localClient.id, Infinity)) {
    addLocalTerminalCandidate(byId, {
      id: entry.terminalId,
      terminalId: entry.terminalId,
      status: "unknown",
      rawStatus: "unknown"
    });
  }

  for (const key of Object.keys(db.terminalDocuments || {})) {
    if (!key.startsWith(`${localClient.id}::`)) continue;
    const terminalId = key.slice(`${localClient.id}::`.length);
    addLocalTerminalCandidate(byId, {
      id: terminalId,
      terminalId,
      status: "unknown",
      rawStatus: "unknown"
    });
  }

  return Array.from(byId.values()).map(terminal => ({
    ...applyTerminalBilling(db, localClient.id, terminal),
    documents: db.terminalDocuments?.[getTerminalDocumentKey(localClient.id, terminal.id)] || []
  }));
}

function pruneTerminalBillingForClient(db, clientId, terminals = []) {
  const visibleIds = new Set(
    terminals
      .flatMap(terminal => [terminal.id, terminal.unitId, terminal.serialNumber, terminal.tid])
      .filter(Boolean)
      .map(String)
  );
  let changed = false;

  for (const key of Object.keys(db.terminalBillingModes || {})) {
    if (!key.startsWith(`${clientId}::`)) continue;
    const terminalId = key.slice(`${clientId}::`.length);
    if (visibleIds.has(terminalId)) continue;
    delete db.terminalBillingModes[key];
    delete db.terminalCustomRates[key];
    changed = true;
  }

  for (const key of Object.keys(db.terminalCustomRates || {})) {
    if (!key.startsWith(`${clientId}::`)) continue;
    const terminalId = key.slice(`${clientId}::`.length);
    if (visibleIds.has(terminalId)) continue;
    delete db.terminalCustomRates[key];
    changed = true;
  }

  return changed;
}

function getTerminalBillingMode(db, clientId, terminalId) {
  const key = getTerminalBillingKey(clientId, terminalId);
  const mode = db.terminalBillingModes?.[key] || DEFAULT_BILLING_MODE;
  return BILLING_MODES[mode] ? mode : DEFAULT_BILLING_MODE;
}

function getTerminalCustomRate(db, clientId, terminalId) {
  const key = getTerminalBillingKey(clientId, terminalId);
  const rate = Number(db.terminalCustomRates?.[key]);
  return rate > 0 ? rate : null;
}

function applyTerminalBilling(db, clientId, terminal) {
  const billingMode = getTerminalBillingMode(db, clientId, terminal.id);
  const customRate = getTerminalCustomRate(db, clientId, terminal.id);
  return {
    ...terminal,
    billingMode,
    billingLabel: BILLING_MODES[billingMode].label,
    defaultRate: BILLING_MODES[billingMode].price,
    customRate,
    rate: customRate || BILLING_MODES[billingMode].price
  };
}

function isClientVisibleTerminal(terminal) {
  return Boolean(terminal && typeof terminal === "object");
}

async function loadClients(db, session, options = {}) {
  const clients = buildLocalClients(db, session);
  if (session?.role !== "admin" && clients.length === 0) {
    const knownKeys = new Set(
      clients
        .flatMap(clientIdentityKeys)
        .map(normalizeLoginToken)
        .filter(Boolean)
    );

    for (const vendotekClient of sessionVendotekClients(session)) {
      const vendotekKeys = clientIdentityKeys(vendotekClient)
        .map(normalizeLoginToken)
        .filter(Boolean);
      if (vendotekKeys.some(key => knownKeys.has(key))) continue;
      const runtimeClient = buildRuntimeVendotekClient(
        db,
        vendotekClient,
        vendotekClient.orgCode || vendotekClient.id,
        session
      );
      clients.push(runtimeClient);
      clientIdentityKeys(runtimeClient)
        .map(normalizeLoginToken)
        .filter(Boolean)
        .forEach(key => knownKeys.add(key));
    }

    const missingKeys = uniqueStrings(session.allowedOrgs || [])
      .filter(key => !knownKeys.has(normalizeLoginToken(key)));

    for (const key of missingKeys) {
      try {
        const vendotekClient = await fetchVendotekClientForSession(session, key, Boolean(options.force));
        if (!vendotekClient) continue;
        clients.push(buildRuntimeVendotekClient(db, vendotekClient, key, session));
      } catch (error) {
        console.warn(`Client Vendotek lookup failed for ${key}: ${error.message}`);
      }
    }
  }

  return {
    source: "local",
    clients,
    sync: {
      ok: true,
      source: "local",
      message: `Р›РѕРєР°Р»СЊРЅР°СЏ Р±Р°Р·Р° РєР»РёРµРЅС‚РѕРІ: ${buildLocalClients(db, session).length} РєР°СЂС‚РѕС‡Рє(Рё). РўРµСЂРјРёРЅР°Р»С‹ РєР»РёРµРЅС‚Р° Р·Р°РіСЂСѓР¶Р°СЋС‚СЃСЏ РїСЂРё РІС…РѕРґРµ РІ РєР°СЂС‚РѕС‡РєСѓ.`
    }
  };
}

function buildRuntimeVendotekClient(db, vendotekClient = {}, fallbackKey = "", session = null) {
  const id = String(vendotekClient.id || vendotekClient.orgCode || fallbackKey || session?.email || "client");
  const terminals = (vendotekClient.terminals || [])
    .map(terminal => ({
      ...applyTerminalBilling(db, id, terminal),
      documents: db.terminalDocuments?.[getTerminalDocumentKey(id, terminal.id)] || []
    }))
    .filter(isClientVisibleTerminal);

  return {
    id,
    name: vendotekClient.name || session?.name || id,
    contractNumber: "",
    inn: "",
    ownerPhone: "",
    extraPhone: "",
    tms: vendotekClient.orgCode || id,
    vendotekName: vendotekClient.name || id,
    orgCode: vendotekClient.orgCode || id,
    legalName: vendotekClient.legalName || "",
    contact: vendotekClient.contact || "",
    city: vendotekClient.city || "",
    terminals,
    terminalCount: terminals.length,
    serviceStopped: false,
    serviceStoppedAt: "",
    requiredAmount: terminals.reduce((sum, terminal) => sum + Number(terminal.rate || 0), 0),
    rentalTerminals: terminals.filter(terminal => terminal.billingMode === "rental").length,
    serviceTerminals: terminals.filter(terminal => terminal.billingMode === "service").length,
    payments: []
  };
}

function sessionVendotekClients(session) {
  return Array.isArray(session?.vendotekClients) ? session.vendotekClients : [];
}

async function fetchVendotekClientForSession(session, orgName, force = false) {
  const fromSession = sessionVendotekClients(session).find(client =>
    clientIdentityKeys(client).some(key =>
      normalizeLoginToken(key) === normalizeLoginToken(orgName)
    )
  );

  if (fromSession && !force) return fromSession;

  if (session?.vendotekApiKey) {
    const client = createVendotekClient({ apiKey: session.vendotekApiKey });
    const result = await client.fetchClientByOrg(orgName);
    return result || fromSession || null;
  }

  return fromSession || fetchVendotekClientByOrg(orgName, force);
}

async function enrichLocalClientWithVisibleTerminals(db, client, force = false) {
  const tms = client.tms || client.orgCode || client.id;
  if (!clientIdentityKeys(client).length) return client;

  try {
    const vendotekClient = await fetchVendotekClientForLocalClient(client, force);
    const terminals = (vendotekClient?.terminals || [])
      .map(terminal => applyTerminalBilling(db, client.id, terminal))
      .filter(isClientVisibleTerminal);
    pruneTerminalBillingForClient(db, client.id, terminals);

    return {
      ...client,
      city: vendotekClient?.city || client.city || "",
      vendotekName: vendotekClient?.name || client.vendotekName || tms,
      terminalCount: terminals.length,
      terminals
    };
  } catch {
    return client;
  }
}

function filterClientsForSession(clients, session) {
  if (!session || session.role === "admin") return clients;
  const allowed = new Set(session.allowedOrgs || []);
  if (!allowed.size) return [];
  return clients.filter(client => allowed.has(client.id) || allowed.has(client.orgCode));
}

function clientSummary(client, period = getPeriod()) {
  const terminals = client.terminals || [];
  const serviceStopped = Boolean(client.serviceStopped);
  const terminalCount = terminals.length || Number(client.terminalCount || 0);
  const terminalRates = terminals.length
    ? terminals.map(terminal => Number(terminal.rate || BILLING_MODES[DEFAULT_BILLING_MODE].price))
    : [];
  const requiredAmount = serviceStopped
    ? 0
    : terminalRates.length
      ? terminalRates.reduce((sum, rate) => sum + rate, 0)
      : Number(client.requiredAmount || terminalCount * BILLING_MODES[DEFAULT_BILLING_MODE].price);
  const paidAmount = serviceStopped
    ? 0
    : (client.payments || [])
      .filter(payment => payment.period === period)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const serviceTerminals = serviceStopped
    ? 0
    : terminals.length
      ? terminals.filter(terminal => terminal.billingMode === "service").length
      : Number(client.serviceTerminals || 0);
  const rentalTerminals = serviceStopped
    ? 0
    : terminals.length
      ? terminals.filter(terminal => terminal.billingMode === "rental").length
      : Number(client.rentalTerminals ?? terminalCount);

  return {
    ...client,
    billingMode: "per-terminal",
    billingLabel: "РџРѕ С‚РµСЂРјРёРЅР°Р»Р°Рј",
    rate: 0,
    rentalTerminals,
    serviceTerminals,
    terminalCount,
    serviceStopped,
    serviceStoppedAt: client.serviceStoppedAt || "",
    requiredAmount,
    paidAmount,
    balance: serviceStopped ? 0 : requiredAmount - paidAmount,
    isPaid: serviceStopped || (paidAmount >= requiredAmount && requiredAmount > 0)
  };
}

async function buildDashboard(db, session, options = {}) {
  const period = getPeriod();
  const loaded = await loadClients(db, session, options);
  const fastClientDashboard = Boolean(options.fast);
  let terminalStats = {
    total: 0,
    online: 0,
    error: 0,
    offlineRecent: 0,
    offlineLong: 0,
    offlineStale: 0
  };
  let statsSync = null;
  let terminalAnalytics = null;
  if (fastClientDashboard) {
    const cachedStats = getCachedTerminalStats(db);
    if (cachedStats) {
      terminalStats = terminalStatsPayload(cachedStats);
      statsSync = cachedStats.sync;
    }
  }
  if (!fastClientDashboard) try {
    terminalAnalytics = await fetchVendotekTerminalAnalytics(db, Boolean(options.force), options.analyticsFilters || {});
    const vendotekStats = {
      ...terminalAnalytics.summary,
      sync: terminalAnalytics.sync
    };
    terminalStats = {
      total: vendotekStats.total,
      online: vendotekStats.online,
      error: vendotekStats.error,
      offlineRecent: vendotekStats.offlineRecent,
      offlineLong: vendotekStats.offlineLong,
      offlineStale: vendotekStats.offlineStale
    };
    statsSync = vendotekStats.sync;
  } catch (error) {
    statsSync = {
      ok: false,
      warning: true,
      source: "vendotek",
      message: `РќРµ СѓРґР°Р»РѕСЃСЊ Р·Р°РіСЂСѓР·РёС‚СЊ СЃС‚Р°С‚РёСЃС‚РёРєСѓ С‚РµСЂРјРёРЅР°Р»РѕРІ Vendotek. ${error.message}`
    };
    const cachedStats = getCachedTerminalStats(db, error);
    if (cachedStats) {
      terminalStats = terminalStatsPayload(cachedStats);
      statsSync = cachedStats.sync;
    }
  }
  const enrichedClients = fastClientDashboard
    ? loaded.clients
    : await Promise.all(
      loaded.clients.map(client => enrichLocalClientWithVisibleTerminals(db, client, Boolean(options.force)))
    );
  const clients = enrichedClients.map(client => clientSummary(client, period));
  const terminalCount = fastClientDashboard
    ? clients.reduce((sum, client) => sum + Number(client.terminalCount || 0), 0)
    : terminalStats.total;
  const requiredAmount = clients.reduce((sum, client) => sum + client.requiredAmount, 0);
  const paidAmount = clients.reduce((sum, client) => sum + client.paidAmount, 0);
  const onlineTerminals = terminalStats.online;

  return {
    period,
    servicePrice: BILLING_MODES.rental.price,
    rates: BILLING_MODES,
    user: publicSession(session),
    sync: {
      ok: loaded.sync.ok && (statsSync?.ok ?? true),
      warning: Boolean(statsSync?.warning),
      source: "local+vendotek",
      message: fastClientDashboard
        ? "\u0414\u0430\u043d\u043d\u044b\u0435 \u043e\u0442\u043a\u0440\u044b\u0442\u044b \u0432 \u0431\u044b\u0441\u0442\u0440\u043e\u043c \u0440\u0435\u0436\u0438\u043c\u0435. \u0421\u0442\u0430\u0442\u0443\u0441\u044b TMS \u043e\u0431\u043d\u043e\u0432\u043b\u044f\u044e\u0442\u0441\u044f \u0432 \u0444\u043e\u043d\u0435."
        : statsSync?.warning || statsSync?.ok === false
          ? `${loaded.sync.message} ${statsSync.message}`
          : `${loaded.sync.message} \u0421\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043a\u0430 \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u043e\u0432 Vendotek: ${terminalStats.total} \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b(\u043e\u0432).`
    },
    terminalStats,
    analytics: terminalAnalytics,
    stats: {
      clientCount: clients.length,
      terminalCount,
      onlineTerminals,
      requiredAmount,
      paidAmount,
      unpaidAmount: requiredAmount - paidAmount,
      unpaidClients: clients.filter(client => !client.isPaid).length
    },
    clients,
    terminals: []
  };
}

function listTerminalsFromClients(clients) {
  return clients.flatMap(client =>
    client.terminals.map(terminal => ({
      ...terminal,
      clientId: client.id,
      clientName: client.name,
      clientOrg: client.orgCode || client.id,
      clientLegalName: client.legalName || "",
      city: terminal.city || client.city
    }))
  );
}

function ensureLocalClient(db, clientId, clientName) {
  let client = db.clients.find(item => item.id === clientId);
  if (!client) {
    client = {
      id: clientId,
      name: clientName || clientId,
      contractNumber: "",
      clientEmail: "",
      inn: "",
      ownerPhone: "",
      extraPhone: "",
      tms: clientId,
      contact: "",
      city: "",
      terminals: [],
      payments: [],
      serviceStopped: false,
      serviceStoppedAt: ""
    };
    db.clients.push(client);
  }
  client.payments ||= [];
  client.serviceStopped ||= false;
  client.serviceStoppedAt ||= "";
  return client;
}

function saveLinkedClient(db, body, vendotekOrganizations) {
  const inn = String(body.inn || "").trim();
  const contractNumber = String(body.contractNumber || "").trim();
  const clientEmail = normalizeEmail(body.clientEmail || body.email || "");
  const ownerPhone = String(body.ownerPhone || "").trim();
  const extraPhone = String(body.extraPhone || "").trim();
  const name = String(body.name || "").trim();
  const tms = String(body.tms || body.vendotekOrg || "").trim();

  if (!inn || !name || !tms) {
    throw new Error("Р—Р°РїРѕР»РЅРёС‚Рµ РРќРќ, РЅР°РёРјРµРЅРѕРІР°РЅРёРµ Рё РїСЂРёРІСЏР·РєСѓ Рє Vendotek/TMS");
  }

  const vendotekOrg = vendotekOrganizations.find(org => org.name === tms || org.id === tms);
  if (!vendotekOrg) {
    throw new Error("Р’С‹Р±СЂР°РЅРЅС‹Р№ TMS РЅРµ РЅР°Р№РґРµРЅ РІ Vendotek");
  }

  const client = ensureLocalClient(db, vendotekOrg.name, name);
  client.name = name;
  client.inn = inn;
  client.contractNumber = contractNumber;
  client.clientEmail = clientEmail;
  client.ownerPhone = ownerPhone;
  client.extraPhone = extraPhone;
  client.contact = ownerPhone || extraPhone;
  client.tms = vendotekOrg.name;
  client.vendotekName = vendotekOrg.display_name || vendotekOrg.name;
  client.terminalCount = Number(client.terminalCount || 0);
  client.updatedAt = new Date().toISOString();
  db.billingModes[client.id] ||= DEFAULT_BILLING_MODE;
  return client;
}

function moveObjectPrefixKeys(source, oldPrefix, newPrefix) {
  for (const key of Object.keys(source || {})) {
    if (!key.startsWith(oldPrefix)) continue;
    const nextKey = `${newPrefix}${key.slice(oldPrefix.length)}`;
    source[nextKey] = source[key];
    delete source[key];
  }
}

function renameClientReferences(db, oldId, newId) {
  if (oldId === newId) return;
  if (db.billingModes?.[oldId] !== undefined) {
    db.billingModes[newId] = db.billingModes[oldId];
    delete db.billingModes[oldId];
  }
  moveObjectPrefixKeys(db.terminalBillingModes, `${oldId}::`, `${newId}::`);
  moveObjectPrefixKeys(db.terminalCustomRates, `${oldId}::`, `${newId}::`);
  moveObjectPrefixKeys(db.terminalDocuments, `${oldId}::`, `${newId}::`);
  for (const payment of db.qrPayments || []) {
    if (payment.clientId === oldId) payment.clientId = newId;
  }
  for (const command of db.terminalPaymentCommands || []) {
    if (command.clientId === oldId) command.clientId = newId;
  }
  if (db.vendotekTransactions?.[oldId]) {
    db.vendotekTransactions[newId] = db.vendotekTransactions[oldId].map(transaction => ({
      ...transaction,
      id: String(transaction.id || "").replace(`${oldId}:`, `${newId}:`),
      clientId: newId
    }));
    delete db.vendotekTransactions[oldId];
  }
  if (db.vendotekTransactionSync?.[oldId]) {
    db.vendotekTransactionSync[newId] = db.vendotekTransactionSync[oldId];
    delete db.vendotekTransactionSync[oldId];
  }
}

function updateLinkedClient(db, clientId, body, vendotekOrganizations) {
  const client = db.clients.find(item => item.id === clientId);
  if (!client) {
    throw new Error("РљР»РёРµРЅС‚ РЅРµ РЅР°Р№РґРµРЅ");
  }

  const inn = String(body.inn || "").trim();
  const contractNumber = String(body.contractNumber || "").trim();
  const clientEmail = normalizeEmail(body.clientEmail || body.email || "");
  const ownerPhone = String(body.ownerPhone || "").trim();
  const extraPhone = String(body.extraPhone || "").trim();
  const name = String(body.name || "").trim();
  const tms = String(body.tms || body.vendotekOrg || "").trim();

  if (!inn || !name || !tms) {
    throw new Error("Р—Р°РїРѕР»РЅРёС‚Рµ РРќРќ, РЅР°РёРјРµРЅРѕРІР°РЅРёРµ Рё РїСЂРёРІСЏР·РєСѓ Рє Vendotek/TMS");
  }

  const vendotekOrg = vendotekOrganizations.find(org => org.name === tms || org.id === tms);
  if (!vendotekOrg) {
    throw new Error("Р’С‹Р±СЂР°РЅРЅС‹Р№ TMS РЅРµ РЅР°Р№РґРµРЅ РІ Vendotek");
  }

  const newId = vendotekOrg.name;
  if (newId !== clientId && db.clients.some(item => item.id === newId)) {
    throw new Error("Рљ СЌС‚РѕРјСѓ TMS СѓР¶Рµ РїСЂРёРІСЏР·Р°РЅР° РґСЂСѓРіР°СЏ РєР°СЂС‚РѕС‡РєР° РєР»РёРµРЅС‚Р°");
  }

  renameClientReferences(db, clientId, newId);
  client.id = newId;
  client.name = name;
  client.inn = inn;
  client.contractNumber = contractNumber;
  client.clientEmail = clientEmail;
  client.ownerPhone = ownerPhone;
  client.extraPhone = extraPhone;
  client.contact = ownerPhone || extraPhone;
  client.tms = vendotekOrg.name;
  client.vendotekName = vendotekOrg.display_name || vendotekOrg.name;
  client.updatedAt = new Date().toISOString();
  db.billingModes[client.id] ||= DEFAULT_BILLING_MODE;
  return client;
}

function getOrganizationsForClientUpdate(db, clientId, body) {
  const client = db.clients.find(item => item.id === clientId);
  if (!client) return null;
  const requestedTms = String(body.tms || body.vendotekOrg || "").trim();
  const knownTms = String(client.tms || client.id || "").trim();
  if (requestedTms && [knownTms, client.id, client.vendotekName].includes(requestedTms)) {
    return [{
      id: knownTms,
      name: knownTms,
      display_name: client.vendotekName || knownTms
    }];
  }
  return null;
}

function addTerminalDocument(db, body) {
  const clientId = String(body.clientId || "").trim();
  const terminalId = String(body.terminalId || "").trim();
  const title = clampText(body.title, 120);
  const type = String(body.type || "").trim();
  const note = String(body.note || "").trim();
  const fileName = String(body.fileName || "").trim();
  const fileType = String(body.fileType || "").trim();
  const fileData = String(body.fileData || "").trim();

  if (!clientId || !terminalId || !title) {
    throw new Error("РЈРєР°Р¶РёС‚Рµ РєР»РёРµРЅС‚Р°, С‚РµСЂРјРёРЅР°Р» Рё РЅР°Р·РІР°РЅРёРµ РґРѕРєСѓРјРµРЅС‚Р°");
  }

  const document = {
    id: `doc-${crypto.randomUUID()}`,
    title,
    type,
    note,
    fileName,
    fileType,
    fileData,
    createdAt: new Date().toISOString()
  };

  const key = getTerminalDocumentKey(clientId, terminalId);
  db.terminalDocuments[key] ||= [];
  db.terminalDocuments[key].push(document);
  return document;
}

function setClientServiceStopped(db, clientId, stopped) {
  const client = db.clients.find(item => item.id === clientId);
  if (!client) return null;

  client.serviceStopped = Boolean(stopped);
  client.serviceStoppedAt = stopped ? new Date().toISOString() : "";
  client.updatedAt = new Date().toISOString();
  vendotekClientCache.delete(client.tms || client.orgCode || client.id);
  return client;
}

function deleteLocalClient(db, clientId) {
  const index = db.clients.findIndex(client => client.id === clientId);
  if (index === -1) return null;

  const [client] = db.clients.splice(index, 1);
  delete db.billingModes[clientId];

  for (const key of Object.keys(db.terminalBillingModes || {})) {
    if (key.startsWith(`${clientId}::`)) delete db.terminalBillingModes[key];
  }
  for (const key of Object.keys(db.terminalCustomRates || {})) {
    if (key.startsWith(`${clientId}::`)) delete db.terminalCustomRates[key];
  }
  for (const key of Object.keys(db.terminalDocuments || {})) {
    if (key.startsWith(`${clientId}::`)) delete db.terminalDocuments[key];
  }

  db.qrPayments = (db.qrPayments || []).filter(payment => payment.clientId !== clientId);
  vendotekClientCache.delete(client.tms || client.orgCode || client.id);
  return client;
}

async function loadClientTerminalsFromVendotek(db, session, clientId, options = {}) {
  const localClient = db.clients.find(client => client.id === clientId);
  if (!localClient) {
    throw new Error("РљР»РёРµРЅС‚ РЅРµ РЅР°Р№РґРµРЅ РІ Р»РѕРєР°Р»СЊРЅРѕР№ Р±Р°Р·Рµ");
  }
  if (!canManageLocalClient(session, localClient)) {
    const error = new Error("Нет доступа к этому клиенту");
    error.statusCode = 403;
    throw error;
  }

  const tms = localClient.tms || localClient.id;
  const vendotekClient = await fetchVendotekClientForLocalClient(localClient, Boolean(options.force));
  const terminals = (vendotekClient?.terminals || [])
    .map(terminal => ({
    ...applyTerminalBilling(db, localClient.id, terminal),
    documents: db.terminalDocuments[getTerminalDocumentKey(localClient.id, terminal.id)] || []
    }))
    .filter(isClientVisibleTerminal);

  pruneTerminalBillingForClient(db, localClient.id, terminals);
  localClient.terminals = terminals;
  localClient.cachedTerminals = terminals;
  localClient.terminalCount = terminals.length;
  localClient.city = vendotekClient?.city || localClient.city || "";
  localClient.vendotekName = vendotekClient?.name || localClient.vendotekName || tms;
  localClient.lastTerminalSyncAt = new Date().toISOString();

  return clientSummary({
    ...localClient,
    orgCode: tms,
    terminals,
    payments: localClient.payments || []
  });
}

function loadFastClientDetail(db, session, clientId) {
  const localClient = db.clients.find(client => client.id === clientId);
  if (!localClient) {
    const error = new Error("Клиент не найден в локальной базе");
    error.statusCode = 404;
    throw error;
  }
  if (!canManageLocalClient(session, localClient)) {
    const error = new Error("Нет доступа к этому клиенту");
    error.statusCode = 403;
    throw error;
  }
  const tms = localClient.tms || localClient.id;
  const localKeys = new Set(clientIdentityKeys(localClient).map(normalizeLoginToken).filter(Boolean));
  const snapshotClient = (db.vendotekClientsCache?.clients || []).find(client =>
    clientIdentityKeys(client).some(key => localKeys.has(normalizeLoginToken(key)))
  );
  const terminals = buildFastClientTerminals(db, localClient, snapshotClient);
  const terminalCount = Math.max(
    terminals.length,
    Number(localClient.terminalCount || 0),
    Number(snapshotClient?.terminalCount || 0)
  );

  return clientSummary({
    ...localClient,
    city: snapshotClient?.city || localClient.city || "",
    vendotekName: snapshotClient?.name || localClient.vendotekName || tms,
    orgCode: tms,
    terminalCount,
    terminals,
    payments: localClient.payments || []
  });
}

function resolveSessionClientKey(session, clientId) {
  if (session?.role === "admin") return null;
  const requested = String(clientId || "").trim();
  const requestedNormalized = normalizeLoginToken(requested);
  return uniqueStrings(session?.allowedOrgs || []).find(key => {
    const text = String(key || "").trim();
    return text === requested || normalizeLoginToken(text) === requestedNormalized;
  }) || null;
}

function parseDateRange(url) {
  const now = new Date();
  const defaultFrom = new Date(now);
  defaultFrom.setDate(defaultFrom.getDate() - 7);
  const fromValue = url.searchParams.get("from") || defaultFrom.toISOString().slice(0, 10);
  const toValue = url.searchParams.get("to") || now.toISOString().slice(0, 10);
  const from = parseDateBoundary(fromValue, "from");
  const to = parseDateBoundary(toValue, "to");
  return { fromValue, toValue, from, to };
}

function parseDateBoundary(value, boundary) {
  const text = String(value || "").trim();
  if (!text) return new Date();
  if (text.includes("T")) {
    const normalized = text.length === 16 ? `${text}:00` : text;
    return new Date(normalized);
  }
  return new Date(`${text}T${boundary === "from" ? "00:00:00" : "23:59:59"}`);
}

function parseAppDateTime(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  const hasTimeZone = /(?:z|[+-]\d{2}:?\d{2})$/i.test(text);
  const normalized = text.includes("T") && text.length === 16 ? `${text}:00` : text;
  const time = Date.parse(hasTimeZone ? normalized : `${normalized}Z`);
  if (!Number.isFinite(time)) return null;
  return hasTimeZone ? time : time - APP_TIME_ZONE_OFFSET_MINUTES * 60 * 1000;
}

function normalizeVendotekTransaction(raw, clientId, terminalsByUnit = new Map()) {
  const payments = Array.isArray(raw.payment) ? raw.payment : [];
  const mainPayment = payments[0] || {};
  const cashAmount = payments.reduce((sum, payment) => sum + Number(payment.cash_amount || 0), 0);
  const cashlessAmount = payments.reduce((sum, payment) => sum + Number(payment.cashless_amount || 0), 0);
  const amount = cashAmount + cashlessAmount;
  const unitId = String(raw.unit_id || "");
  const terminal = terminalsByUnit.get(unitId) || {};
  const cashlessBody = mainPayment.cashless_body || {};
  const approved = payments.length ? payments.every(payment => payment.approved !== false) : Boolean(raw.completed);
  const cancelled = Boolean(raw.cancelled);
  const completed = Boolean(raw.completed);
  const occurredAt = mainPayment.pos_localtime_at || raw.pos_localtime_at || new Date().toISOString();

  return {
    id: `${clientId}:${raw.id}`,
    vendotekId: raw.id,
    changeId: Number(raw.change_id || 0),
    clientId,
    unitId,
    terminalId: String(raw.terminal_id || terminal.tid || ""),
    serialNumber: terminal.serialNumber || "",
    terminalName: terminal.unitId || terminal.id || unitId,
    organization: raw.organization || "",
    productName: raw.product_name || (raw.products || []).map(product => product.name).filter(Boolean).join(", "),
    amount,
    cashAmount,
    cashlessAmount,
    currency: raw.currency || "KGS",
    method: cashlessAmount > 0 ? "cashless" : "cash",
    type: mainPayment.name || "SALE",
    status: cancelled ? "cancelled" : (approved && completed ? "approved" : (approved ? "pending" : "declined")),
    approved,
    completed,
    cancelled,
    occurredAt,
    rrn: cashlessBody.rrn || "",
    invoice: cashlessBody.invoice || "",
    authId: cashlessBody.auth_id || "",
    pan: cashlessBody.pan || "",
    issuer: cashlessBody.issuer || cashlessBody.host_name || "",
    responseCode: cashlessBody.response_code || "",
    location: raw.location || terminal.address || "",
    raw
  };
}

function getTransactionTime(transaction) {
  return parseAppDateTime(transaction?.occurredAt);
}

function getRawVendotekTransactionTime(raw) {
  const payments = Array.isArray(raw?.payment) ? raw.payment : [];
  const mainPayment = payments[0] || {};
  return parseAppDateTime(mainPayment.pos_localtime_at || raw?.pos_localtime_at);
}

function getTransactionCoverage(transactions = []) {
  let min = Infinity;
  let max = -Infinity;
  for (const transaction of transactions) {
    const time = getTransactionTime(transaction);
    if (time == null) continue;
    min = Math.min(min, time);
    max = Math.max(max, time);
  }
  return {
    min: min === Infinity ? null : min,
    max: max === -Infinity ? null : max
  };
}

function coversDateRange(coverage, range) {
  if (!range || coverage.min == null || coverage.max == null) return false;
  return coverage.min <= range.from.getTime() && coverage.max >= range.to.getTime();
}

function scheduleTransactionBackfill(session, clientId, range) {
  if (!range || transactionBackfillJobs.has(clientId)) return;
  const job = (async () => {
    for (let page = 0; page < VENDOTEK_TRANSACTION_BACKGROUND_PAGES; page += 1) {
      const freshDb = readDb();
      const synced = await syncClientTransactionsFromVendotek(freshDb, session, clientId, {
        range,
        quick: true,
        maxPages: 1
      });
      writeDb(freshDb);
      if (synced.sync?.rangeCovered) break;
      await delay(250);
    }
  })().catch(error => {
    console.error(`Vendotek transaction backfill failed for ${clientId}: ${error.message}`);
  }).finally(() => {
    transactionBackfillJobs.delete(clientId);
  });
  transactionBackfillJobs.set(clientId, job);
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getVendotekPageTimeInfo(items = []) {
  let minTime = null;
  let maxTime = null;
  for (const item of items) {
    const time = getRawVendotekTransactionTime(item);
    if (time == null) continue;
    minTime = minTime == null ? time : Math.min(minTime, time);
    maxTime = maxTime == null ? time : Math.max(maxTime, time);
  }
  return { minTime, maxTime };
}

async function findVendotekVendStartMinId(api, tms, range) {
  if (!range) return 0;
  const cache = new Map();
  const getInfo = async minId => {
    const key = String(Math.max(0, Number(minId || 0)));
    if (cache.has(key)) return cache.get(key);
    const payload = await api.fetchVends(tms, { minId: Number(key), restarted: Number(key) === 0 });
    const items = Array.isArray(payload?.items) ? payload.items : [];
    const info = {
      minId: Number(key),
      payload,
      items,
      nextId: payload?.next_id == null ? null : Number(payload.next_id),
      ...getVendotekPageTimeInfo(items)
    };
    cache.set(key, info);
    return info;
  };

  let low = 0;
  let high = 1000;
  for (let step = 0; step < 20; step += 1) {
    const info = await getInfo(high);
    if (!info.items.length) break;
    if (info.maxTime != null && info.maxTime >= range.from.getTime()) break;
    low = high;
    high *= 2;
  }

  while (high - low > 2000) {
    const mid = Math.floor((low + high) / 2);
    const info = await getInfo(mid);
    if (!info.items.length || (info.maxTime != null && info.maxTime >= range.from.getTime())) {
      high = mid;
    } else {
      low = mid;
    }
  }

  return Math.max(0, low - 2000);
}

async function fetchClientTransactionsForSelectedRange(db, session, clientId, options = {}) {
  const localClient = db.clients.find(client => client.id === clientId);
  if (!localClient) {
    const sessionKey = resolveSessionClientKey(session, clientId);
    if (sessionKey) {
      const vendotekClient = await fetchVendotekClientByOrg(sessionKey, Boolean(options.force));
      const runtimeClient = buildRuntimeVendotekClient(db, vendotekClient || {}, sessionKey, session);
      return clientSummary(runtimeClient);
    }
    throw new Error("Клиент не найден в локальной базе");
  }
  if (!canManageClient(session, localClient.id) && !canManageClient(session, localClient.tms)) {
    const error = new Error("Нет доступа к этому клиенту");
    error.statusCode = 403;
    throw error;
  }

  const range = options.range || null;
  const tms = localClient.tms || localClient.id;
  const vendotekClient = await fetchVendotekClientByOrg(tms, Boolean(options.force));
  const visibleTerminals = (vendotekClient?.terminals || [])
    .map(terminal => applyTerminalBilling(db, localClient.id, terminal))
    .filter(isClientVisibleTerminal);
  if (visibleTerminals.length) {
    localClient.terminals = visibleTerminals;
    localClient.terminalCount = visibleTerminals.length;
    localClient.city = vendotekClient?.city || localClient.city || "";
    localClient.vendotekName = vendotekClient?.name || localClient.vendotekName || tms;
    localClient.lastTerminalSyncAt = new Date().toISOString();
    pruneTerminalBillingForClient(db, localClient.id, visibleTerminals);
  }
  const terminalsByUnit = new Map((visibleTerminals.length ? visibleTerminals : (vendotekClient?.terminals || []))
    .map(terminal => [String(terminal.unitId || terminal.id), terminal]));
  const api = createVendotekClient();
  const syncKey = localClient.id;
  const byId = new Map((db.vendotekTransactions[syncKey] || []).map(item => [String(item.vendotekId), item]));
  const transactions = [];
  const maxPages = Math.max(1, Number(options.maxPages || VENDOTEK_TRANSACTION_RANGE_PAGES));
  let minId = await findVendotekVendStartMinId(api, tms, range);
  let restarted = minId === 0;
  let fetched = 0;
  let stoppedByDate = false;
  let startMinId = minId;

  for (let page = 0; page < maxPages; page += 1) {
    const payload = await api.fetchVends(tms, { minId, restarted });
    const items = Array.isArray(payload?.items) ? payload.items : [];
    let pageMinTime = null;
    let pageMaxTime = null;

    for (const item of items) {
      const normalized = normalizeVendotekTransaction(item, localClient.id, terminalsByUnit);
      const time = getTransactionTime(normalized) ?? getRawVendotekTransactionTime(item);
      if (time != null) {
        pageMinTime = pageMinTime == null ? time : Math.min(pageMinTime, time);
        pageMaxTime = pageMaxTime == null ? time : Math.max(pageMaxTime, time);
      }
      if (!range || (time != null && time >= range.from.getTime() && time <= range.to.getTime())) {
        byId.set(String(item.id), normalized);
        transactions.push(normalized);
      }
    }

    fetched += items.length;
    if (payload?.next_id == null || !items.length) break;
    if (range && pageMinTime != null && pageMinTime > range.to.getTime()) {
      stoppedByDate = true;
      break;
    }
    minId = Number(payload.next_id);
    restarted = false;
  }

  db.vendotekTransactions[syncKey] = Array.from(byId.values())
    .sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt));
  db.vendotekTransactionSync[syncKey] = {
    tms,
    lastSyncAt: new Date().toISOString(),
    lastFetched: fetched,
    startMinId,
    selectedOnly: true,
    stoppedByDate,
    range: range ? {
      from: range.from.toISOString(),
      to: range.to.toISOString()
    } : null,
    maxPagesReached: false,
    rangeCovered: true
  };

  return {
    client: localClient,
    transactions,
    sync: db.vendotekTransactionSync[syncKey]
  };
}

async function syncClientTransactionsFromVendotek(db, session, clientId, options = {}) {
  const localClient = db.clients.find(client => client.id === clientId);
  if (!localClient) {
    throw new Error("РљР»РёРµРЅС‚ РЅРµ РЅР°Р№РґРµРЅ РІ Р»РѕРєР°Р»СЊРЅРѕР№ Р±Р°Р·Рµ");
  }
  if (!canManageClient(session, localClient.id) && !canManageClient(session, localClient.tms)) {
    const error = new Error("РќРµС‚ РґРѕСЃС‚СѓРїР° Рє СЌС‚РѕРјСѓ РєР»РёРµРЅС‚Сѓ");
    error.statusCode = 403;
    throw error;
  }

  const tms = localClient.tms || localClient.id;
  const vendotekClient = await fetchVendotekClientByOrg(tms, Boolean(options.force));
  const terminalsByUnit = new Map((vendotekClient?.terminals || []).map(terminal => [String(terminal.unitId || terminal.id), terminal]));
  const api = createVendotekClient();
  const syncKey = localClient.id;
  const syncState = db.vendotekTransactionSync[syncKey] || {};
  const range = options.range || null;
  const existingTransactions = db.vendotekTransactions[syncKey] || [];
  const initialCoverage = getTransactionCoverage(existingTransactions);
  let minId = options.full && !existingTransactions.length ? 0 : Number(syncState.nextMinId || 0);
  let restarted = minId === 0;
  let fetched = 0;
  let maxChangeId = Number(syncState.maxChangeId || 0);
  let coverageMin = initialCoverage.min;
  let coverageMax = initialCoverage.max;

  db.vendotekTransactions[syncKey] ||= [];
  const byId = new Map(db.vendotekTransactions[syncKey].map(item => [String(item.vendotekId), item]));
  const maxPages = Math.max(1, Number(options.maxPages || (options.quick ? VENDOTEK_TRANSACTION_QUICK_PAGES : (range ? VENDOTEK_TRANSACTION_RANGE_PAGES : VENDOTEK_TRANSACTION_DEFAULT_PAGES))));

  if (range && coversDateRange({ min: coverageMin, max: coverageMax }, range) && !options.force) {
    return {
      client: localClient,
      transactions: db.vendotekTransactions[syncKey],
      sync: {
        ...(db.vendotekTransactionSync[syncKey] || { tms, lastSyncAt: null, lastFetched: 0 }),
        coverage: {
          from: coverageMin == null ? "" : new Date(coverageMin).toISOString(),
          to: coverageMax == null ? "" : new Date(coverageMax).toISOString()
        },
        rangeCovered: true,
        maxPagesReached: false
      }
    };
  }

  for (let page = 0; page < maxPages; page += 1) {
    const payload = await api.fetchVends(tms, { minId, restarted });
    const items = Array.isArray(payload?.items) ? payload.items : [];
    for (const item of items) {
      const normalized = normalizeVendotekTransaction(item, localClient.id, terminalsByUnit);
      byId.set(String(item.id), normalized);
      maxChangeId = Math.max(maxChangeId, Number(item.change_id || 0));
      const time = getTransactionTime(normalized) ?? getRawVendotekTransactionTime(item);
      if (time != null) {
        coverageMin = coverageMin == null ? time : Math.min(coverageMin, time);
        coverageMax = coverageMax == null ? time : Math.max(coverageMax, time);
      }
    }
    fetched += items.length;
    if (payload?.next_id == null) break;
    minId = Number(payload.next_id);
    restarted = false;
    if (range && coversDateRange({ min: coverageMin, max: coverageMax }, range)) break;
  }

  db.vendotekTransactions[syncKey] = Array.from(byId.values())
    .sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt));
  const finalCoverage = getTransactionCoverage(db.vendotekTransactions[syncKey]);
  const rangeCovered = range ? coversDateRange(finalCoverage, range) : null;
  db.vendotekTransactionSync[syncKey] = {
    tms,
    nextMinId: maxChangeId ? maxChangeId + 1 : minId,
    maxChangeId,
    lastSyncAt: new Date().toISOString(),
    lastFetched: fetched,
    coverage: {
      from: finalCoverage.min == null ? "" : new Date(finalCoverage.min).toISOString(),
      to: finalCoverage.max == null ? "" : new Date(finalCoverage.max).toISOString()
    },
    rangeCovered,
    maxPagesReached: Boolean(range && fetched > 0 && !rangeCovered)
  };
  return {
    client: localClient,
    transactions: db.vendotekTransactions[syncKey],
    sync: db.vendotekTransactionSync[syncKey]
  };
}

async function disableTerminalPaymentsInVendotek(db, session, clientId, terminalId) {
  if (session.role !== "admin") {
    const error = new Error("РћС‚РєР»СЋС‡Р°С‚СЊ РїР»Р°С‚РµР¶РЅС‹Р№ С‚РµСЂРјРёРЅР°Р» РјРѕР¶РµС‚ С‚РѕР»СЊРєРѕ Р°РґРјРёРЅ");
    error.statusCode = 403;
    throw error;
  }

  const client = await loadClientTerminalsFromVendotek(db, session, clientId, { force: true });
  const terminal = client.terminals.find(item => item.id === terminalId || item.unitId === terminalId || item.serialNumber === terminalId);
  if (!terminal) {
    const error = new Error("РўРµСЂРјРёРЅР°Р» РЅРµ РЅР°Р№РґРµРЅ Сѓ РІС‹Р±СЂР°РЅРЅРѕРіРѕ РєР»РёРµРЅС‚Р°");
    error.statusCode = 404;
    throw error;
  }

  const unitId = terminal.unitId || terminal.id;
  const vendotek = createVendotekClient();
  const result = await vendotek.disableUnitPayments(unitId);
  const command = {
    id: `disable-payments-${crypto.randomUUID()}`,
    clientId,
    clientName: client.name,
    terminalId: terminal.id,
    unitId,
    type: "disable-payments",
    vendotekTask: result || {},
    createdAt: new Date().toISOString(),
    createdBy: session.email
  };
  db.terminalPaymentCommands.push(command);
  return { command, terminal, client };
}

function filterTransactionsByDate(transactions, range) {
  return transactions.filter(transaction => {
    const time = Date.parse(transaction.occurredAt || "");
    return Number.isFinite(time) && time >= range.from.getTime() && time <= range.to.getTime();
  });
}

function filterTransactionsByTerminal(transactions, terminalFilter = {}) {
  const values = [
    terminalFilter.terminalId,
    terminalFilter.unitId,
    terminalFilter.serialNumber,
    terminalFilter.tid
  ].map(value => String(value || "").trim()).filter(Boolean);
  if (!values.length) return transactions;
  const valueSet = new Set(values);
  return transactions.filter(transaction => [
    transaction.unitId,
    transaction.terminalId,
    transaction.serialNumber,
    transaction.terminalName
  ].some(value => valueSet.has(String(value || "").trim())));
}

const REPORT_ACCESS_MESSAGE = "Для данного терминала выгрузка отчетов невозможна.";
const REPORT_DATE_MESSAGE = "Дата указана некорректно. Значение должно быть не позже текущей даты и времени.";

const REPORT_RANGE_MESSAGE = "Период выгрузки не может быть больше одного месяца.";

function normalizeReportTerminalKey(value) {
  return String(value ?? "").trim().replace(/\s+/g, "").toLowerCase();
}

function collectReportTerminalKeys(source = {}) {
  if (!source || typeof source !== "object") return [];
  const raw = source.raw && typeof source.raw === "object" ? source.raw : {};
  const keys = [
    "terminalNumber", "terminal_number", "terminalNo", "terminal", "terminalId", "terminal_id",
    "unitId", "unit_id", "tid", "TID", "serial", "serialNumber", "serial_number",
    "serialNo", "sn", "number", "id", "terminalName", "vendotekId", "externalId"
  ];
  const values = [];
  for (const key of keys) values.push(source[key], raw[key]);
  return [...new Set(values.map(normalizeReportTerminalKey).filter(Boolean))];
}

function reportTerminalMatches(source, terminalKey) {
  return collectReportTerminalKeys(source).includes(terminalKey);
}

function findReportTerminalAccess(db, terminalNumber) {
  const terminalKey = normalizeReportTerminalKey(terminalNumber);
  if (!terminalKey) return null;

  for (const listName of [
    "reportAllowedTerminals",
    "allowedReportTerminals",
    "reportTerminals",
    "vendotekTerminals",
    "terminalStatuses",
    "terminals",
  ]) {
    const list = Array.isArray(db[listName]) ? db[listName] : [];
    for (const terminal of list) {
      if (reportTerminalMatches(terminal, terminalKey)) return { client: null, terminal, entry: null };
    }
  }

  const cachedClients = Array.isArray(db.vendotekClientsCache?.clients)
    ? db.vendotekClientsCache.clients
    : [];
  const clients = [
    ...(Array.isArray(db.clients) ? db.clients : []),
    ...cachedClients,
  ];
  for (const client of clients) {
    const entries = getClientTerminalBillingEntries(db, client.id, Infinity);
    for (const entry of entries) {
      const terminal = entry.terminal || entry;
      if (reportTerminalMatches(entry, terminalKey) || reportTerminalMatches(terminal, terminalKey)) {
        return { client, terminal, entry };
      }
    }
    for (const listName of ["terminals", "cachedTerminals", "terminalDetails", "vendotekTerminals"]) {
      const list = Array.isArray(client[listName]) ? client[listName] : [];
      for (const terminal of list) {
        if (reportTerminalMatches(terminal, terminalKey)) return { client, terminal, entry: null };
      }
    }
  }
  return null;
}

function parseReportDateFrom(url) {
  const raw = url.searchParams.get("dateFrom");
  const time = parseAppDateTime(raw);
  if (!raw || time == null || time > Date.now()) return null;
  return new Date(time);
}

function parseReportDateTo(url) {
  const raw = url.searchParams.get("dateTo") || url.searchParams.get("to");
  if (!raw) return null;
  const time = parseAppDateTime(raw);
  if (time == null) return { invalid: true };
  return { date: new Date(time) };
}

function formatReportPeriodDate(date) {
  const offsetMs = APP_TIME_ZONE_OFFSET_MINUTES * 60 * 1000;
  return new Date(date.getTime() + offsetMs).toISOString().slice(0, 19);
}

function buildReportMonthRange(dateFrom) {
  const offsetMs = APP_TIME_ZONE_OFFSET_MINUTES * 60 * 1000;
  const appDate = new Date(dateFrom.getTime() + offsetMs);
  const year = appDate.getUTCFullYear();
  const month = appDate.getUTCMonth();
  const from = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0) - offsetMs);
  const toExclusive = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0) - offsetMs);
  const toInclusive = new Date(toExclusive.getTime() - 1000);
  return {
    from,
    to: toExclusive,
    fetchTo: new Date(Math.min(toInclusive.getTime(), Date.now())),
    month: `${year}-${String(month + 1).padStart(2, "0")}`,
    dateFrom: formatReportPeriodDate(from),
    dateTo: formatReportPeriodDate(toInclusive)
  };
}

function reportDateToFitsMonth(dateTo, monthRange) {
  if (!dateTo) return true;
  const time = dateTo.getTime();
  return time >= monthRange.from.getTime() && time < monthRange.to.getTime();
}

function formatTmsReportDate(date) {
  return formatReportPeriodDate(date).slice(0, 10);
}

function getReportTransactionTime(transaction = {}) {
  const raw = transaction.raw && typeof transaction.raw === "object" ? transaction.raw : {};
  const value = transaction.occurredAt || transaction.transactionDate || transaction.date || transaction.createdAt ||
    transaction.time || raw.occurredAt || raw.transactionDate || raw.date || raw.createdAt || raw.time || raw.created_at;
  return parseAppDateTime(value) || 0;
}

function reportTransactionMatchesTerminal(transaction, terminalKey) {
  if (reportTerminalMatches(transaction, terminalKey)) return true;
  if (transaction.raw && reportTerminalMatches(transaction.raw, terminalKey)) return true;
  if (transaction.terminal && reportTerminalMatches(transaction.terminal, terminalKey)) return true;
  return false;
}

function normalizeReportStatus(transaction = {}) {
  const raw = transaction.raw && typeof transaction.raw === "object" ? transaction.raw : {};
  const status = String(transaction.status || transaction.state || raw.status || raw.state || raw.responseCode || raw.response_code || "").toLowerCase();
  if (["approved", "success", "successful", "ok", "00"].includes(status)) return "SUCCESS";
  if (["cancelled", "canceled", "reversed", "refund"].includes(status)) return "CANCELLED";
  if (["declined", "failed", "error"].includes(status)) return "FAILED";
  return status ? status.toUpperCase() : "SUCCESS";
}

function normalizeReportPaymentType(transaction = {}) {
  const raw = transaction.raw && typeof transaction.raw === "object" ? transaction.raw : {};
  const value = String(transaction.paymentType || transaction.paymentMethod || transaction.method || raw.paymentType || raw.paymentMethod || raw.method || raw.payment_type || "").toLowerCase();
  if (value.includes("qr")) return "QR";
  if (Number(transaction.cashlessAmount || raw.cashlessAmount || raw.cashless_amount || 0) > 0) return "CARD";
  if (value.includes("cash") || value.includes("нал")) return "CASH";
  if (value.includes("card") || value.includes("кар")) return "CARD";
  if (Number(transaction.cashAmount || raw.cashAmount || raw.cash_amount || 0) > 0) return "CASH";
  return "CARD";
}

function reportTransactionDateText(transaction = {}) {
  const raw = transaction.raw && typeof transaction.raw === "object" ? transaction.raw : {};
  const value = transaction.occurredAt || transaction.transactionDate || transaction.date || transaction.createdAt ||
    transaction.time || raw.occurredAt || raw.transactionDate || raw.date || raw.createdAt || raw.time || raw.created_at;
  const text = String(value || "").trim();
  if (text) return text.replace(/\.\d{3}Z$/, "").replace(/Z$/, "");
  const time = getReportTransactionTime(transaction);
  return time ? new Date(time).toISOString().replace(".000Z", "") : null;
}

function mapReportTransaction(transaction = {}) {
  const raw = transaction.raw && typeof transaction.raw === "object" ? transaction.raw : {};
  return {
    transactionDate: reportTransactionDateText(transaction),
    status: normalizeReportStatus(transaction),
    amount: Number(transaction.amount ?? raw.amount ?? 0),
    paymentType: normalizeReportPaymentType(transaction),
    productCode: String(transaction.productCode ?? raw.productCode ?? raw.product_code ?? ""),
    responseCode: String(transaction.responseCode ?? raw.responseCode ?? raw.response_code ?? ""),
    bankId: Number(transaction.bankId ?? raw.bankId ?? raw.bank_id ?? 0)
  };
}

function buildTerminalReportSummary(transactions = []) {
  return transactions.reduce((summary, transaction) => {
    const amount = Number(transaction.amount || 0);
    summary.salesCount += 1;
    summary.totalAmount += amount;
    if (transaction.paymentType === "CASH") {
      summary.cashCount += 1;
      summary.cashAmount += amount;
    } else {
      summary.cashlessCount += 1;
      summary.cashlessAmount += amount;
    }
    return summary;
  }, {
    salesCount: 0,
    totalAmount: 0,
    cashCount: 0,
    cashAmount: 0,
    cashlessCount: 0,
    cashlessAmount: 0
  });
}

function finalizeTerminalReportSummary(summary = {}) {
  const cashAmount = Number(summary.cashAmount || 0);
  const cashlessAmount = Number(summary.cashlessAmount || 0);
  const walletAmount = Number(summary.walletAmount || 0);
  return {
    salesCount: Number(summary.salesCount || 0),
    totalAmount: Number(summary.totalAmount || cashAmount + cashlessAmount + walletAmount),
    cashCount: Number(summary.cashCount || 0),
    cashAmount,
    cashlessCount: Number(summary.cashlessCount || 0),
    cashlessAmount,
    walletCount: Number(summary.walletCount || 0),
    walletAmount,
    cashAndCashlessAmount: cashAmount + cashlessAmount,
    currency: summary.currency || "KGS"
  };
}

function numberFromReport(value) {
  if (value == null || value === "") return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const text = String(value).replace(/\s+/g, "").replace(",", ".");
  const match = text.match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function readReportNumber(source = {}, keys = []) {
  for (const key of keys) {
    if (source[key] != null) return numberFromReport(source[key]);
  }
  return 0;
}

function normalizeTsoSummaryRow(row = {}) {
  const totals = Array.isArray(row.total)
    ? row.total
    : Array.isArray(row.totals)
      ? row.totals
      : [row];
  const summary = {
    salesCount: 0,
    totalAmount: 0,
    cashCount: 0,
    cashAmount: 0,
    cashlessCount: 0,
    cashlessAmount: 0,
    walletCount: 0,
    walletAmount: 0,
    currency: ""
  };

  for (const total of totals) {
    if (!total || typeof total !== "object") continue;
    summary.currency ||= total.currency || row.currency || "KGS";
    summary.cashAmount += readReportNumber(total, ["approved_cash_amount", "cash_amount", "cashAmount"]);
    summary.cashlessAmount += readReportNumber(total, ["approved_cashless_amount", "cashless_amount", "cashlessAmount"]);
    summary.walletAmount += readReportNumber(total, ["approved_wallet_amount", "wallet_amount", "walletAmount"]);
    summary.totalAmount += readReportNumber(total, ["approved_amount", "amount", "totalAmount"]);
    summary.cashCount += readReportNumber(total, ["approved_cash_count", "cash_count", "cashCount"]);
    summary.cashlessCount += readReportNumber(total, ["approved_cashless_count", "cashless_count", "cashlessCount"]);
    summary.walletCount += readReportNumber(total, ["approved_wallet_count", "wallet_count", "walletCount"]);
    summary.salesCount += readReportNumber(total, ["approved_count", "sales_count", "salesCount", "count"]);
  }

  return finalizeTerminalReportSummary(summary);
}

function findTsoSummaryUnit(summary = {}, access = {}, terminalKey = "") {
  const units = Array.isArray(summary.units) ? summary.units : [];
  const terminal = access?.terminal || {};
  const wantedUnitIds = new Set([terminal.unitId, terminal.id, terminal.terminalName]
    .map(value => String(value || "").trim())
    .filter(Boolean));
  return units.find((unit) => {
    if (reportTerminalMatches(unit, terminalKey)) return true;
    const unitId = String(unit.unit_id || unit.unitId || unit.id || "").trim();
    return unitId && wantedUnitIds.has(unitId);
  }) || null;
}

async function loadTsoReportSummary(access, monthRange, terminalKey) {
  const client = access?.client || {};
  const terminal = access?.terminal || {};
  const tms = String(client.tms || client.orgCode || client.id || terminal.clientOrg || terminal.organization || "").trim();
  if (!tms) return null;

  try {
    const api = createVendotekClient();
    const payload = await api.fetchOrgTransactionsSummary(tms, {
      from: formatTmsReportDate(monthRange.from),
      to: formatTmsReportDate(new Date(monthRange.to.getTime() - 1000))
    });
    const row = findTsoSummaryUnit(payload, access, terminalKey);
    if (!row) return null;
    return {
      source: "vendotek-tso",
      summary: normalizeTsoSummaryRow(row)
    };
  } catch (error) {
    console.warn(`Report API failed to load TSO summary: ${error.message}`);
    return null;
  }
}

async function loadReportTransactions(db, access, range) {
  const client = access?.client || {};
  const terminal = access?.terminal || {};
  const clientId = String(
    client.id ||
    client.tms ||
    client.orgCode ||
    terminal.clientOrg ||
    terminal.organization ||
    "",
  );
  const tms = String(
    client.tms ||
    client.orgCode ||
    client.id ||
    terminal.clientOrg ||
    terminal.organization ||
    "",
  );
  if (!tms) return [];

  try {
    let vendotekClient = null;
    try {
      vendotekClient = await fetchVendotekClientByOrg(tms, true);
    } catch (error) {
      console.warn(`Report API failed to refresh Vendotek client ${tms}: ${error.message}`);
    }

    const knownTerminals = [
      ...(Array.isArray(vendotekClient?.terminals) ? vendotekClient.terminals : []),
      ...(Array.isArray(client.terminals) ? client.terminals : []),
      terminal,
    ];
    const terminalsByUnit = new Map();
    for (const item of knownTerminals) {
      if (!item || typeof item !== "object") continue;
      for (const key of [item.unitId, item.id]) {
        const normalized = String(key || "").trim();
        if (normalized) terminalsByUnit.set(normalized, item);
      }
    }

    const api = createVendotekClient();
    const maxPages = Math.max(1, Number(VENDOTEK_TRANSACTION_RANGE_PAGES || 20));
    let minId = await findVendotekVendStartMinId(api, tms, range);
    let restarted = minId === 0;
    const byId = new Map((db.vendotekTransactions?.[clientId] || []).map(item => [String(item.vendotekId), item]));
    const transactions = [];

    for (let page = 0; page < maxPages; page += 1) {
      const payload = await api.fetchVends(tms, { minId, restarted });
      const items = Array.isArray(payload?.items) ? payload.items : [];
      let pageMinTime = null;
      for (const item of items) {
        const normalized = normalizeVendotekTransaction(item, clientId || tms, terminalsByUnit);
        const time = getTransactionTime(normalized) ?? getRawVendotekTransactionTime(item);
        if (time != null) pageMinTime = pageMinTime == null ? time : Math.min(pageMinTime, time);
        byId.set(String(item.id), normalized);
        if (time != null && time >= range.from.getTime() && time <= range.to.getTime()) {
          transactions.push(normalized);
        }
      }

      if (payload?.next_id == null || !items.length) break;
      if (pageMinTime != null && pageMinTime > range.to.getTime()) break;
      minId = Number(payload.next_id);
      restarted = false;
    }

    db.vendotekTransactions ||= {};
    db.vendotekTransactions[clientId || tms] = Array.from(byId.values())
      .sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt));
    db.vendotekTransactionSync ||= {};
    db.vendotekTransactionSync[clientId || tms] = {
      tms,
      lastSyncAt: new Date().toISOString(),
      selectedOnly: true,
      source: "report-api",
      range: {
        from: range.from.toISOString(),
        to: range.to.toISOString()
      }
    };

    return transactions;
  } catch (error) {
    console.warn("Report API failed to refresh transactions:", error.message);
  }
  return [];
}

function getCachedReportTransactions(db, client, terminal) {
  const clientIds = new Set([
    client?.id,
    client?.tms,
    client?.orgCode,
    terminal?.clientId,
    terminal?.clientOrg,
    terminal?.organization,
  ].map(value => String(value || "").trim()).filter(Boolean));
  const result = [];
  const append = (list) => {
    if (!Array.isArray(list)) return;
    for (const item of list) result.push(item);
  };

  if (db.vendotekTransactions && typeof db.vendotekTransactions === "object") {
    for (const clientId of clientIds) append(db.vendotekTransactions[clientId]);
  }
  append(db.transactions);
  append(db.receipts);
  append(client?.transactions);
  append(client?.receipts);
  append(terminal?.transactions);
  append(terminal?.receipts);
  return result;
}

async function handleTerminalReportApi(req, res, url) {
  const match = url.pathname.match(/^\/api\/v1\/report\/([^/]+)\/?$/);
  if (!match) return false;

  const terminalNumber = decodeURIComponent(match[1] || "");
  const dateFrom = parseReportDateFrom(url);
  if (!dateFrom) {
    sendJson(res, 400, { code: "REPORT002", message: REPORT_DATE_MESSAGE, error: REPORT_DATE_MESSAGE });
    return true;
  }

  const db = readDb();
  const access = findReportTerminalAccess(db, terminalNumber);
  if (!access) {
    sendJson(res, 400, { code: "REPORT001", message: REPORT_ACCESS_MESSAGE, error: REPORT_ACCESS_MESSAGE });
    return true;
  }

  const terminalKey = normalizeReportTerminalKey(terminalNumber);
  const monthRange = buildReportMonthRange(dateFrom);
  const dateToResult = parseReportDateTo(url);
  if (dateToResult?.invalid) {
    sendJson(res, 400, { code: "REPORT002", message: REPORT_DATE_MESSAGE, error: REPORT_DATE_MESSAGE });
    return true;
  }
  if (!reportDateToFitsMonth(dateToResult?.date, monthRange)) {
    sendJson(res, 400, { code: "REPORT003", message: REPORT_RANGE_MESSAGE, error: REPORT_RANGE_MESSAGE });
    return true;
  }
  const fetchRange = { from: monthRange.from, to: monthRange.fetchTo };
  const fresh = await loadReportTransactions(db, access, fetchRange);
  if (fresh.length) writeDb(db);
  const cached = getCachedReportTransactions(db, access.client, access.terminal);
  const seen = new Set();
  const transactions = fresh.concat(cached)
    .filter((transaction) => reportTransactionMatchesTerminal(transaction, terminalKey))
    .filter((transaction) => {
      const time = getReportTransactionTime(transaction);
      return time >= monthRange.from.getTime() && time < monthRange.to.getTime();
    })
    .sort((a, b) => getReportTransactionTime(a) - getReportTransactionTime(b))
    .map(mapReportTransaction)
    .filter((transaction) => {
      const key = JSON.stringify(transaction);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  const fallbackSummary = finalizeTerminalReportSummary(buildTerminalReportSummary(transactions));
  const tso = await loadTsoReportSummary(access, monthRange, terminalKey);
  const summary = tso?.summary || fallbackSummary;
  const includeTransactions = ["1", "true", "yes"].includes(String(url.searchParams.get("includeTransactions") || "").toLowerCase());

  const payload = {
    reportType: "TSO",
    terminalNumber,
    terminal: {
      unitId: String(access.terminal?.unitId || access.terminal?.id || ""),
      serialNumber: String(access.terminal?.serialNumber || access.terminal?.sn || terminalNumber),
      name: access.terminal?.address || access.terminal?.name || ""
    },
    totals: {
      cashAmount: summary.cashAmount,
      cashlessAmount: summary.cashlessAmount,
      totalAmount: summary.cashAndCashlessAmount,
      currency: summary.currency
    },
    summary,
    transactionsCount: transactions.length,
    source: tso?.source || "vendotek-vend-calculated",
    period: {
      month: monthRange.month,
      dateFrom: monthRange.dateFrom,
      dateTo: monthRange.dateTo
    }
  };
  if (includeTransactions) payload.transactions = transactions;
  sendJson(res, 200, payload);
  return true;
}

function buildTransactionReport(transactions, range) {
  const totals = transactions.reduce((acc, transaction) => {
    acc.count += 1;
    acc.amount += Number(transaction.amount || 0);
    acc.cash += Number(transaction.cashAmount || 0);
    acc.cashless += Number(transaction.cashlessAmount || 0);
    if (transaction.status === "approved") acc.approved += 1;
    if (transaction.status === "cancelled") acc.cancelled += 1;
    if (transaction.status === "declined") acc.declined += 1;
    return acc;
  }, { count: 0, amount: 0, cash: 0, cashless: 0, approved: 0, cancelled: 0, declined: 0 });

  const byTerminal = Array.from(transactions.reduce((map, transaction) => {
    const key = transaction.unitId || transaction.terminalName || "unknown";
    const row = map.get(key) || {
      unitId: key,
      terminalName: transaction.terminalName || key,
      serialNumber: transaction.serialNumber || "",
      count: 0,
      amount: 0
    };
    row.count += 1;
    row.amount += Number(transaction.amount || 0);
    map.set(key, row);
    return map;
  }, new Map()).values()).sort((a, b) => b.amount - a.amount);

  return {
    period: { from: range.fromValue, to: range.toValue },
    totals,
    byTerminal
  };
}

function findQrPayment(db, transactionId) {
  return db.qrPayments.find(payment =>
    payment.id === transactionId ||
    payment.transactionId === transactionId ||
    payment.userGuid === transactionId ||
    payment.bankTransactionId === transactionId
  );
}

function isSuccessfulQrStatus(status) {
  const normalized = String(status || "").toLowerCase();
  return status === 50
    || normalized === "50"
    || normalized === "success"
    || normalized === "paid"
    || normalized === "processed"
    || normalized === "approved";
}

function applyQrPaymentStatus(db, qrPayment, statusPayload = {}) {
  const nextStatus = statusPayload.status ?? statusPayload.statusType ?? qrPayment.status;
  const nextStatusName = statusPayload.status_name || statusPayload.statusName || statusPayload.statusNameText || qrPayment.statusName;

  qrPayment.status = nextStatus;
  qrPayment.statusName = nextStatusName;
  qrPayment.bankTransactionId = statusPayload.bank_transaction_id
    || statusPayload.bankTransactionId
    || statusPayload.transaction_id
    || statusPayload.transactionId
    || statusPayload.uuid
    || qrPayment.bankTransactionId
    || "";
  qrPayment.gatewayStatusPayload = statusPayload;
  qrPayment.updatedAt = new Date().toISOString();

  if (isSuccessfulQrStatus(qrPayment.status) || isSuccessfulQrStatus(qrPayment.statusName)) {
    addProcessedQrPayment(db, qrPayment, statusPayload);
  }

  return qrPayment;
}


function addProcessedQrPayment(db, qrPayment, webhookPayload = {}) {
  const client = ensureLocalClient(db, qrPayment.clientId, qrPayment.clientName);
  const provider = qrPayment.provider || "qr";
  const existing = client.payments.find(payment => payment.provider === provider && payment.transactionId === qrPayment.transactionId);
  if (existing) return existing;

  const payment = {
    id: `pay-${crypto.randomUUID()}`,
    period: qrPayment.period || getPeriod(),
    amount: webhookPayload.amount ? Number(webhookPayload.amount) / 100 : Number(qrPayment.amount),
    method: `${provider}_qr`,
    provider,
    transactionId: qrPayment.transactionId,
    bankTransactionId: webhookPayload.transaction_id || webhookPayload.transactionId || qrPayment.bankTransactionId || "",
    paidAt: new Date().toISOString(),
    note: provider === "bepay" ? "QR BePay" : "QR payment"
  };
  client.payments.push(payment);
  addPaymentNotification(db, client, payment);
  return payment;
}

function setClientBillingMode(db, clientId, mode) {
  if (!BILLING_MODES[mode]) {
    throw new Error("РќРµРєРѕСЂСЂРµРєС‚РЅС‹Р№ С‚РёРї РѕР±СЃР»СѓР¶РёРІР°РЅРёСЏ");
  }
  db.billingModes[clientId] = mode;
  return mode;
}

async function login(req, res) {
  const body = await collectBody(req);
  const email = String(body.email || "").trim();
  const password = String(body.password || "");

  if (!email || !password) {
    return sendJson(res, 400, { message: "Р’РІРµРґРёС‚Рµ Р»РѕРіРёРЅ Рё РїР°СЂРѕР»СЊ" });
  }

  let auth;
  const isAdmin = email.toLowerCase() === ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD || process.env.VENDOTEK_PASSWORD || "";
  if (isAdmin && adminPassword && password === adminPassword) {
    auth = {
      self: {
        name: "РђРґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂ",
        organization: null
      },
      env: {
        distributees: []
      }
    };
  } else {
    const client = createVendotekClient({ email, password, apiKey: "" });
    try {
      auth = await client.authenticate();
      if (!isAdmin) {
        try {
          const vendotekClients = await client.fetchClients();
          auth.vendotekClients = vendotekClients;
          auth.vendotekApiKey = client.apiKey || "";
          auth.env = {
            ...(auth.env || {}),
            distributees: uniqueStrings([
              ...((auth.env && Array.isArray(auth.env.distributees)) ? auth.env.distributees : []),
              ...vendotekClients.flatMap(client => clientIdentityKeys(client))
            ])
          };
        } catch (vendotekLoadError) {
          console.warn(`Vendotek client terminal preload failed for ${email}: ${vendotekLoadError.message}`);
        }
      }
    } catch (error) {
      const vendotekMessage = String(error?.message || "");
      if (vendotekMessage.includes("Vendotek 403")) {
        auth = buildLocalClientAuth(readDb(), email) || buildEmptyClientAuth(email);
      } else {
        throw error;
      }
    }
  }

  const session = buildSession(email, auth.self, auth.env, {
    vendotekApiKey: auth.vendotekApiKey,
    vendotekClients: auth.vendotekClients
  });
  sessions.set(session.id, session);
  const db = readDb();
  db.sessions[session.id] = session;
  writeDb(db);

  sendJson(res, 200, { user: publicSession(session), sessionId: session.id }, {
    "Set-Cookie": buildSessionCookie(session.id)
  });
}

async function createQrPayment(req, res, session, clientId) {
  const db = readDb();
  const period = getPeriod();
  const client = await loadClientTerminalsFromVendotek(db, session, clientId);

  if (!client) {
    return sendJson(res, 404, { message: "Client not found" });
  }
  if (client.serviceStopped) {
    return sendJson(res, 400, { message: "РљР»РёРµРЅС‚ СЃРЅСЏС‚ СЃ РѕР±СЃР»СѓР¶РёРІР°РЅРёСЏ, РЅР°С‡РёСЃР»РµРЅРёСЏ РѕС‚РєР»СЋС‡РµРЅС‹" });
  }
  if (client.balance <= 0) {
    return sendJson(res, 400, { message: "Client has no unpaid balance" });
  }

  try {
    const bepay = createBepayClient();
    const userGuid = process.env.BEPAY_USER_GUID || crypto.randomUUID();
    const paymentResult = await bepay.generateQr({
      amount: client.balance,
      description: buildPaymentDescription(client, period),
      userGuid
    });
    const transactionId = paymentResult.transactionId || userGuid;
    const qrPayment = {
      id: `qr-${crypto.randomUUID()}`,
      provider: "bepay",
      clientId: client.id,
      clientName: client.name,
      period,
      amount: client.balance,
      status: paymentResult.status || 10,
      statusName: paymentResult.statusName || "Created",
      reason: paymentResult.reason || "",
      transactionId,
      userGuid: paymentResult.userGuid || userGuid,
      hasGatewayTransactionId: paymentResult.hasGatewayTransactionId || false,
      qrCode: paymentResult.qrCode || "",
      uri: paymentResult.uri || "",
      providers: paymentResult.providers || [],
      expiresAt: paymentResult.expiresAt || "",
      createdAt: new Date().toISOString(),
      gatewayPayload: paymentResult.raw || {}
    };

    db.qrPayments.push(qrPayment);
    if (paymentResult.paid || isSuccessfulQrStatus(qrPayment.status)) {
      addProcessedQrPayment(db, qrPayment, paymentResult.raw || {});
    }
    writeDb(db);
    return sendJson(res, 201, { qrPayment });
  } catch (error) {
    return sendJson(res, 200, {
      error: true,
      message: error.message,
      qrPayment: null
    });
  }
}

async function checkQrPaymentStatus(req, res, session, paymentId) {
  const db = readDb();
  const qrPayment = findQrPayment(db, paymentId);
  if (!qrPayment) {
    return sendJson(res, 404, { message: "QR payment not found" });
  }
  if (!canManageClient(session, qrPayment.clientId)) {
    return sendJson(res, 403, { message: "No access to this payment" });
  }

  if (isSuccessfulQrStatus(qrPayment.status)) {
    addProcessedQrPayment(db, qrPayment, qrPayment.gatewayPayload || {});
    writeDb(db);
    return sendJson(res, 200, { qrPayment });
  }

  if (qrPayment.provider === "bepay" && qrPayment.hasGatewayTransactionId && qrPayment.transactionId) {
    try {
      const bepay = createBepayClient();
      const status = await bepay.getStatus(qrPayment.transactionId);
      if (Number(status.status) === 30 && !status.bankTransactionId && !status.executedAt) {
        qrPayment.statusError = status.statusName || "BePay status error";
        qrPayment.updatedAt = new Date().toISOString();
        writeDb(db);
        return sendJson(res, 200, { qrPayment });
      }
      applyQrPaymentStatus(db, qrPayment, {
        ...(status.raw || {}),
        status: status.status || qrPayment.status,
        statusName: status.statusName || qrPayment.statusName,
        bankTransactionId: status.bankTransactionId || qrPayment.bankTransactionId || ""
      });
      writeDb(db);
    } catch (error) {
      qrPayment.statusError = error.message;
      qrPayment.updatedAt = new Date().toISOString();
      writeDb(db);
    }
  }

  return sendJson(res, 200, { qrPayment });
}

async function handleBepayWebhook(req, res) {
  const db = readDb();
  const headerName = process.env.BEPAY_WEBHOOK_API_KEY_NAME || "X-API-Key";
  const expectedSecret = process.env.BEPAY_WEBHOOK_API_KEY_VALUE || "";
  const providedSecret = req.headers[headerName.toLowerCase()];

  if (!expectedSecret) {
    return sendJson(res, 503, { message: "Webhook BePay РЅРµ РЅР°СЃС‚СЂРѕРµРЅ: РѕС‚СЃСѓС‚СЃС‚РІСѓРµС‚ СЃРµРєСЂРµС‚ РїСЂРѕРІРµСЂРєРё" });
  }

  if (providedSecret !== expectedSecret) {
    return sendJson(res, 401, { message: "РќРµРІРµСЂРЅС‹Р№ РєР»СЋС‡ webhook" });
  }

  const body = await collectBody(req);
  const transactionId = body.qr_transaction_id || body.qrTransactionId || body.uuid || body.user_guid || body.userGuid || body.transactionId;
  if (!transactionId) {
    return sendJson(res, 400, { message: "РќРµ СѓРєР°Р·Р°РЅ transactionId" });
  }

  const qrPayment = findQrPayment(db, transactionId);
  if (!qrPayment) {
    return sendJson(res, 404, { message: "QR РїР»Р°С‚РµР¶ РЅРµ РЅР°Р№РґРµРЅ" });
  }

  qrPayment.webhookPayload = body;
  if (qrPayment.provider === "bepay" && qrPayment.hasGatewayTransactionId && qrPayment.transactionId) {
    try {
      const bepay = createBepayClient();
      const status = await bepay.getStatus(qrPayment.transactionId);
      applyQrPaymentStatus(db, qrPayment, {
        ...body,
        ...(status.raw || {}),
        status: status.status || body.status || body.statusType || qrPayment.status,
        statusName: status.statusName || body.status_name || body.statusName || qrPayment.statusName,
        bankTransactionId: status.bankTransactionId || body.transaction_id || body.transactionId || qrPayment.bankTransactionId || ""
      });
      qrPayment.statusError = "";
    } catch (error) {
      qrPayment.statusError = `Webhook received, BePay verification failed: ${error.message}`;
      qrPayment.updatedAt = new Date().toISOString();
    }
  } else {
    applyQrPaymentStatus(db, qrPayment, body);
  }

  writeDb(db);
  return sendJson(res, 200, { ok: true });
}

let qrStatusRefreshInFlight = false;

async function refreshPendingQrPayments() {
  if (qrStatusRefreshInFlight) return;
  qrStatusRefreshInFlight = true;

  try {
    const db = readDb();
    const cutoff = Date.now() - BEPAY_QR_STATUS_LOOKBACK_MS;
    const pendingPayments = db.qrPayments.filter(payment => {
      if (payment.provider !== "bepay") return false;
      if (!payment.hasGatewayTransactionId || !payment.transactionId) return false;
      if (isSuccessfulQrStatus(payment.status) || isSuccessfulQrStatus(payment.statusName)) return false;
      const createdAt = new Date(payment.createdAt || 0).getTime();
      return Number.isFinite(createdAt) && createdAt >= cutoff;
    });

    if (!pendingPayments.length) return;

    const bepay = createBepayClient();
    let changed = false;
    for (const qrPayment of pendingPayments) {
      try {
        const status = await bepay.getStatus(qrPayment.transactionId);
        applyQrPaymentStatus(db, qrPayment, {
          ...(status.raw || {}),
          status: status.status || qrPayment.status,
          statusName: status.statusName || qrPayment.statusName,
          bankTransactionId: status.bankTransactionId || qrPayment.bankTransactionId || ""
        });
        qrPayment.statusError = "";
        changed = true;
      } catch (error) {
        qrPayment.statusError = error.message;
        qrPayment.updatedAt = new Date().toISOString();
        changed = true;
      }
    }

    if (changed) writeDb(db);
  } catch (error) {
    console.error(`BePay status refresh failed: ${error.message}`);
  } finally {
    qrStatusRefreshInFlight = false;
  }
}

function startQrStatusPolling() {
  if (!BEPAY_QR_STATUS_POLL_MS || BEPAY_QR_STATUS_POLL_MS < 1000) return;
  setInterval(refreshPendingQrPayments, BEPAY_QR_STATUS_POLL_MS).unref();
}

function buildSession(email, self, env, options = {}) {
  const now = Date.now();
  const role = email.toLowerCase() === ADMIN_EMAIL ? "admin" : "client";
  const allowedOrgs = role === "admin" ? [] : extractAllowedOrgs(self, env);
  return {
    id: crypto.randomUUID(),
    role,
    email,
    name: self?.name || email,
    organization: normalizeOrganization(self?.organization),
    allowedOrgs,
    vendotekApiKey: role === "admin" ? "" : String(options.vendotekApiKey || ""),
    vendotekClients: role === "admin" ? [] : sanitizeSessionVendotekClients(options.vendotekClients),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_MAX_AGE_SECONDS * 1000).toISOString()
  };
}

function sanitizeSessionVendotekClients(clients = []) {
  return (Array.isArray(clients) ? clients : []).map(client => ({
    id: client.id || client.orgCode || "",
    name: client.name || client.id || "",
    orgCode: client.orgCode || client.id || "",
    legalName: client.legalName || "",
    contact: client.contact || "",
    city: client.city || "",
    terminals: Array.isArray(client.terminals) ? client.terminals : []
  }));
}

function buildLocalClientAuth(db, login) {
  const client = findLocalClientByLogin(db, login);
  if (!client) return null;
  const orgName = client.tms || client.id;
  return {
    self: {
      name: client.name || client.vendotekName || login,
      organization: {
        name: orgName,
        display_name: client.name || client.vendotekName || orgName
      }
    },
    env: {
      distributees: clientIdentityKeys(client)
        .filter(Boolean)
        .map(String)
    }
  };
}

function buildEmptyClientAuth(login) {
  return {
    self: {
      name: login,
      organization: null
    },
    env: {
      distributees: []
    }
  };
}

function findLocalClientByLogin(db, login) {
  const needle = normalizeLoginToken(login);
  const emailNeedle = normalizeEmail(login);
  if (!needle) return null;

  return (db.clients || []).find(client => {
    if (emailNeedle && normalizeEmail(client.clientEmail) === emailNeedle) return true;
    const tokens = [
      client.id,
      client.tms,
      client.orgCode,
      client.vendotekName,
      client.clientEmail,
      client.name,
      client.legalName,
      client.inn,
      client.ownerPhone,
      client.extraPhone,
      client.contact
    ];
    return tokens.some(value => normalizeLoginToken(value) === needle);
  }) || null;
}

function normalizeLoginToken(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^\+/, "")
    .replace(/[\s()[\]{}_.-]+/g, "");
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function extractAllowedOrgs(self, env) {
  const fromEnv = Array.isArray(env?.distributees) ? env.distributees : [];
  const org = normalizeOrganization(self?.organization);
  return uniqueStrings([org?.name, org?.displayName, ...fromEnv]);
}

function normalizeOrganization(organization) {
  if (!organization) return null;
  if (typeof organization === "string") return { name: organization, displayName: organization };
  return {
    name: organization.name || "",
    displayName: organization.display_name || organization.name || ""
  };
}

function publicSession(session) {
  if (!session) return null;
  return {
    role: session.role,
    email: session.email,
    name: session.name,
    organization: session.organization
  };
}

function getSession(req) {
  const cookies = parseCookies(req.headers.cookie || "");
  const headerSessionId = String(req.headers["x-session-id"] || "").trim();
  const sessionId = headerSessionId || cookies.tb_session;
  if (!sessionId) return null;
  const memorySession = sessions.get(sessionId);
  if (memorySession) return isSessionActive(memorySession) ? memorySession : expireSession(sessionId);

  const db = readDb();
  const storedSession = db.sessions?.[sessionId] || null;
  if (storedSession && isSessionActive(storedSession)) {
    sessions.set(sessionId, storedSession);
    return storedSession;
  }
  if (storedSession) {
    delete db.sessions[sessionId];
    writeDb(db, { immediate: true });
  }
  return null;
}

function isSessionActive(session) {
  const expiresAt = new Date(session?.expiresAt || 0).getTime();
  return Number.isFinite(expiresAt) && expiresAt > Date.now();
}

function expireSession(sessionId) {
  sessions.delete(sessionId);
  const db = readDb();
  if (db.sessions?.[sessionId]) {
    delete db.sessions[sessionId];
    writeDb(db, { immediate: true });
  }
  return null;
}

function parseCookies(cookieHeader) {
  return Object.fromEntries(cookieHeader.split(";").map(cookie => {
    const delimiter = cookie.indexOf("=");
    if (delimiter === -1) return ["", ""];
    return [cookie.slice(0, delimiter).trim(), decodeURIComponent(cookie.slice(delimiter + 1).trim())];
  }).filter(([key]) => key));
}

function logout(req, res) {
  const cookies = parseCookies(req.headers.cookie || "");
  if (cookies.tb_session) {
    sessions.delete(cookies.tb_session);
    const db = readDb();
    if (db.sessions?.[cookies.tb_session]) {
      delete db.sessions[cookies.tb_session];
      writeDb(db);
    }
  }
  sendJson(res, 200, { ok: true }, {
    "Set-Cookie": buildSessionCookie("", 0)
  });
}

function buildSessionCookie(sessionId, maxAgeSeconds = SESSION_MAX_AGE_SECONDS) {
  const secure = process.env.COOKIE_SECURE === "false"
    ? false
    : process.env.COOKIE_SECURE === "true" || process.env.NODE_ENV === "production";
  return `tb_session=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? "; Secure" : ""}`;
}

function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
}

function checkRateLimit(key, { max, windowMs }) {
  const now = Date.now();
  const record = rateBuckets.get(key);
  if (!record || record.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }
  record.count += 1;
  if (record.count > max) {
    return { ok: false, retryAfter: Math.ceil((record.resetAt - now) / 1000) };
  }
  return { ok: true, retryAfter: 0 };
}

function assertSameOrigin(req, url) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return null;
  const origin = req.headers.origin;
  if (!origin) return null;
  if (CORS_ALLOWED_ORIGINS.includes(origin)) return null;
  try {
    const originUrl = new URL(origin);
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    return originUrl.host === host ? null : "Р—Р°РїСЂРѕСЃ РѕС‚РєР»РѕРЅРµРЅ: РЅРµРІРµСЂРЅС‹Р№ РёСЃС‚РѕС‡РЅРёРє";
  } catch {
    return "Р—Р°РїСЂРѕСЃ РѕС‚РєР»РѕРЅРµРЅ: РЅРµРІРµСЂРЅС‹Р№ РёСЃС‚РѕС‡РЅРёРє";
  }
}

function canManageClient(session, clientId) {
  return session.role === "admin" || (session.allowedOrgs || []).includes(clientId);
}

function canManageLocalClient(session, client = {}) {
  if (session?.role === "admin") return true;
  if (normalizeEmail(session?.email) && normalizeEmail(client.clientEmail) === normalizeEmail(session.email)) {
    return true;
  }
  const allowed = session?.allowedOrgs || [];
  if (!allowed.length) return false;
  const allowedExact = new Set(allowed.map(value => String(value || "").trim()).filter(Boolean));
  const allowedNormalized = new Set(allowed.map(normalizeLoginToken).filter(Boolean));
  return clientIdentityKeys(client).some(key => {
    const text = String(key || "").trim();
    return allowedExact.has(text) || allowedNormalized.has(normalizeLoginToken(text));
  });
}

function canAccessTask(session, task) {
  if (session.role === "admin") return true;
  if (!task?.clientId) return false;
  return canManageClient(session, task.clientId);
}

function isSupportTaskIntegrationConfigured() {
  return Boolean(SUPPORT_TASK_API_URL && SUPPORT_TASK_API_TOKEN);
}

function publicTask(task) {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    clientId: task.clientId,
    clientName: task.clientName,
    terminalRef: task.terminalRef,
    equipmentRef: task.equipmentRef,
    issueType: task.issueType,
    comment: task.comment,
    attachments: (task.attachments || []).map(file => ({
      id: file.id,
      fileName: file.fileName,
      mimeType: file.mimeType,
      size: file.size,
      sentAt: file.sentAt
    })),
    status: task.status,
    externalId: task.externalId,
    externalUrl: task.externalUrl,
    lastError: task.lastError,
    commentSentAt: task.commentSentAt,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    createdBy: task.createdBy,
    sentAt: task.sentAt
  };
}

function listTasks(db, session) {
  const tasks = session.role === "admin"
    ? db.tasks
    : db.tasks.filter(task => canManageClient(session, task.clientId));
  return tasks
    .slice()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(publicTask);
}

function listNotifications(db, session) {
  if (session.role !== "admin") return [];
  return (db.notifications || [])
    .slice()
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, 100);
}

const REGISTRATION_CLIENT_TYPES = new Set(["ip", "osoo"]);
const REGISTRATION_CONTRACT_TYPES = new Set(["rent", "service"]);
const REGISTRATION_DOC_TYPES = {
  passport_front: "Паспорт, лицевая сторона",
  passport_back: "Паспорт, оборотная сторона",
  ip_certificate: "Свидетельство ИП",
  patent: "Патент",
  sti_024: "СТИ-024",
  bank_details: "Банковские реквизиты",
  charter: "Устав",
  registration_decision: "Решение о регистрации",
  director_appointment: "Приказ о назначении директора",
  director_passport: "Паспорт директора",
  founder_passport: "Паспорт учредителя",
  other: "Другой документ"
};

function registrationError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function parseJsonField(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function cleanRegistrationObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined || item === null) continue;
    result[key] = typeof item === "string" ? clampText(item, 2000) : item;
  }
  return result;
}

function normalizeRegistrationInput(body = {}) {
  const clientType = REGISTRATION_CLIENT_TYPES.has(String(body.clientType || "").toLowerCase())
    ? String(body.clientType).toLowerCase()
    : "ip";
  const contractType = REGISTRATION_CONTRACT_TYPES.has(String(body.contractType || "").toLowerCase())
    ? String(body.contractType).toLowerCase()
    : "service";
  return {
    clientType,
    contractType,
    status: ["draft", "ready"].includes(String(body.status || "")) ? String(body.status) : "draft",
    step: Math.max(1, Math.min(9, Number(body.step || 1))),
    client: cleanRegistrationObject(parseJsonField(body.client, body.client || {})),
    director: cleanRegistrationObject(parseJsonField(body.director, body.director || {})),
    bank: cleanRegistrationObject(parseJsonField(body.bank, body.bank || {})),
    founders: Array.isArray(parseJsonField(body.founders, [])) ? parseJsonField(body.founders, []).map(cleanRegistrationObject) : [],
    terminals: Array.isArray(parseJsonField(body.terminals, [])) ? parseJsonField(body.terminals, []).map(cleanRegistrationObject) : [],
    contractNumber: body.contractNumber === undefined ? undefined : clampText(body.contractNumber, 80),
    notes: clampText(body.notes, 3000)
  };
}

function publicRegistration(registration = {}) {
  return {
    id: registration.id,
    clientType: registration.clientType,
    contractType: registration.contractType,
    contractNumber: registration.contractNumber || registration.client?.contractNumber || "",
    status: registration.status,
    step: registration.step,
    client: registration.client || {},
    director: registration.director || {},
    bank: registration.bank || {},
    founders: registration.founders || [],
    terminals: registration.terminals || [],
    documents: (registration.documents || []).map(document => ({
      id: document.id,
      docType: document.docType,
      docTypeLabel: REGISTRATION_DOC_TYPES[document.docType] || REGISTRATION_DOC_TYPES.other,
      fileName: document.fileName,
      mimeType: document.mimeType,
      size: document.size,
      extractedText: document.extractedText || "",
      extractedFields: document.extractedFields || {},
      uploadedAt: document.uploadedAt
    })),
    generated: (registration.generated || []).map(document => ({
      id: document.id,
      type: document.type,
      title: document.title,
      contractNumber: document.contractNumber || "",
      fileName: document.fileName,
      size: document.size,
      generatedAt: document.generatedAt,
      downloadUrl: `/api/registrations/${encodeURIComponent(registration.id)}/generated/${encodeURIComponent(document.id)}/download`
    })),
    notes: registration.notes || "",
    createdAt: registration.createdAt,
    updatedAt: registration.updatedAt,
    createdBy: registration.createdBy,
    updatedBy: registration.updatedBy
  };
}

function findRegistration(db, registrationId) {
  return (db.clientRegistrations || []).find(registration => registration.id === registrationId);
}

function listRegistrations(db) {
  return (db.clientRegistrations || [])
    .slice()
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
    .map(publicRegistration);
}

function upsertRegistration(db, session, registrationId, body = {}) {
  if (session.role !== "admin") throw registrationError(403, "Нет доступа");
  const input = normalizeRegistrationInput(body);
  const now = new Date().toISOString();
  let registration = registrationId ? findRegistration(db, registrationId) : null;
  if (!registration && registrationId) throw registrationError(404, "Регистрация не найдена");
  if (input.contractNumber === undefined) delete input.contractNumber;

  if (!registration) {
    registration = {
      id: `registration-${crypto.randomUUID()}`,
      documents: [],
      generated: [],
      createdAt: now,
      createdBy: session.email
    };
    db.clientRegistrations ||= [];
    db.clientRegistrations.push(registration);
  }

  Object.assign(registration, input, {
    documents: registration.documents || [],
    generated: registration.generated || [],
    updatedAt: now,
    updatedBy: session.email
  });
  return registration;
}

function validateRegistrationReady(registration = {}) {
  const missing = [];
  const client = registration.client || {};
  if (!client.name && !client.fullName) missing.push("наименование клиента");
  if (!client.email) missing.push("email");
  if (!client.phone) missing.push("телефон");
  if (!registration.bank?.account) missing.push("расчетный счет");
  if (!registration.bank?.bank) missing.push("банк");
  if (!(registration.terminals || []).length) missing.push("терминалы");
  for (const [index, terminal] of (registration.terminals || []).entries()) {
    if (!terminal.serialNumber) missing.push(`серийный номер терминала ${index + 1}`);
    if (!terminal.commissioningDate) missing.push(`дата ввода терминала ${index + 1}`);
  }
  if (missing.length) throw registrationError(400, `Заполните обязательные поля: ${missing.join(", ")}`);
}

function extractRegistrationFields(docType, text = "") {
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  const fields = {};
  const inn = normalized.match(/(?:ИНН|INN)\D{0,12}(\d{10,14})/i);
  const okpo = normalized.match(/(?:ОКПО|OKPO)\D{0,12}(\d{4,12})/i);
  const bik = normalized.match(/(?:БИК|BIK)\D{0,12}(\d{6,12})/i);
  const account = normalized.match(/(?:счет|сч[.\s]*№|account|IBAN)\D{0,16}([A-Z]{0,2}\d{12,24})/i);
  const date = normalized.match(/(\d{2}[./-]\d{2}[./-]\d{4})/);
  if (inn) fields.inn = inn[1];
  if (okpo) fields.okpo = okpo[1];
  if (bik) fields.bik = bik[1];
  if (account) fields.account = account[1];
  if (date) fields.date = date[1];
  if (docType.includes("passport")) {
    const passport = normalized.match(/(?:паспорт|ID)\D{0,20}([A-ZА-Я]{1,3}\s?\d{5,9})/i);
    if (passport) fields.passportNumber = passport[1];
  }
  return fields;
}

async function extractRegistrationText(file) {
  const extension = getFileExtension(file.fileName);
  if (extension === "txt") return file.buffer.toString("utf8").slice(0, 6000);
  if (extension === "docx") {
    try {
      const result = await mammoth.extractRawText({ buffer: file.buffer });
      return String(result.value || "").slice(0, 6000);
    } catch {
      return "";
    }
  }
  if (extension === "pdf") {
    return clampText(file.fileName, 400);
  }
  return clampText(file.fileName, 400);
}

async function storeRegistrationDocument(db, session, registrationId, body = {}) {
  if (session.role !== "admin") throw registrationError(403, "Нет доступа");
  const registration = findRegistration(db, registrationId);
  if (!registration) throw registrationError(404, "Регистрация не найдена");
  const file = (body.files || []).find(item => item.fieldName === "file") || (body.files || [])[0];
  if (!file?.buffer?.length) throw registrationError(400, "Выберите файл документа");
  const docType = REGISTRATION_DOC_TYPES[body.docType] ? body.docType : "other";
  assertAllowedUpload(file, {
    allowedExtensions: ["pdf", "jpg", "jpeg", "png", "doc", "docx", "txt"],
    allowedMimePrefixes: [],
    maxBytes: REGISTRATION_DOC_MAX_BYTES
  });

  fs.mkdirSync(REGISTRATION_DOCS_DIR, { recursive: true });
  const extension = path.extname(file.fileName || "").slice(0, 16) || ".bin";
  const storedName = `${crypto.randomUUID()}${extension}`;
  fs.writeFileSync(path.join(REGISTRATION_DOCS_DIR, storedName), file.buffer);
  const extractedText = await extractRegistrationText(file);
  const now = new Date().toISOString();
  const document = {
    id: `registration-doc-${crypto.randomUUID()}`,
    docType,
    fileName: clampText(file.fileName || storedName, 180),
    storedName,
    mimeType: file.mimeType || "application/octet-stream",
    size: file.buffer.length,
    extractedText,
    extractedFields: extractRegistrationFields(docType, extractedText),
    uploadedAt: now,
    uploadedBy: session.email
  };
  registration.documents ||= [];
  registration.documents.push(document);
  registration.updatedAt = now;
  registration.updatedBy = session.email;
  return document;
}

function xmlEscape(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function docxParagraph(text = "", bold = false) {
  const b = bold ? "<w:rPr><w:b/></w:rPr>" : "";
  return `<w:p><w:r>${b}<w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r></w:p>`;
}

function createSimpleDocxBuffer(lines = []) {
  const zip = new AdmZip();
  zip.addFile("[Content_Types].xml", Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`, "utf8"));
  zip.addFile("_rels/.rels", Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`, "utf8"));
  zip.addFile("word/_rels/document.xml.rels", Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`, "utf8"));
  const body = lines.map((line, index) => docxParagraph(line.text || line, Boolean(line.bold || index === 0))).join("");
  zip.addFile("word/document.xml", Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="850"/></w:sectPr></w:body></w:document>`, "utf8"));
  return zip.toBuffer();
}

function firstFilled(...values) {
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (text) return text;
  }
  return "-";
}

function dateRu(value = new Date()) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toLocaleDateString("ru-RU") : date.toLocaleDateString("ru-RU");
}

const CONTRACT_DATE_MONTHS_RU = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря"
];

function registrationContractDateParts(value = new Date()) {
  const input = value instanceof Date ? value : new Date(value || Date.now());
  const date = Number.isNaN(input.getTime()) ? new Date() : input;
  const formatted = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Bishkek",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(date);
  const [dayRaw = "", monthRaw = "", yearRaw = ""] = formatted.split(".");
  const dayNumber = Number(dayRaw) || date.getDate();
  const monthNumber = Math.max(1, Math.min(12, Number(monthRaw) || date.getMonth() + 1));
  const year = yearRaw || String(date.getFullYear());
  const day = String(dayNumber);
  const dayPadded = String(dayNumber).padStart(2, "0");
  const monthPadded = String(monthNumber).padStart(2, "0");
  const monthName = CONTRACT_DATE_MONTHS_RU[monthNumber - 1];
  return {
    day,
    dayPadded,
    dayQuoted: `«${day}»`,
    monthName,
    monthPadded,
    year,
    short: `${dayPadded}.${monthPadded}.${year}`,
    long: `«${day}» ${monthName} ${year} г.`
  };
}

function registrationClientName(registration = {}) {
  const client = registration.client || {};
  const director = registration.director || {};
  return firstFilled(client.fullName, client.name, client.shortName, client.companyName, director.fullName);
}

function registrationRequisites(registration = {}) {
  const client = registration.client || {};
  const bank = registration.bank || {};
  const director = registration.director || {};
  const contractDateParts = registrationContractDateParts();
  return {
    clientName: registrationClientName(registration),
    clientType: registration.clientType === "osoo" ? "ОсОО" : "ИП",
    contractType: registration.contractType === "rent" ? "Аренда" : "Сервис",
    contractNumber: firstFilled(client.contractNumber, client.contractNo, client.agreementNumber, registration.contractNumber),
    contractDate: contractDateParts.long,
    contractDateText: contractDateParts.long,
    contractDateShort: contractDateParts.short,
    contractDay: contractDateParts.day,
    contractDayPadded: contractDateParts.dayPadded,
    contractDayQuoted: contractDateParts.dayQuoted,
    contractMonth: contractDateParts.monthName,
    contractMonthPadded: contractDateParts.monthPadded,
    contractYear: contractDateParts.year,
    inn: firstFilled(client.inn, bank.inn),
    pin: firstFilled(client.pin),
    phone: firstFilled(client.phone, client.ownerPhone),
    extraPhone: firstFilled(client.extraPhone, client.additionalPhone),
    email: firstFilled(client.email),
    legalAddress: firstFilled(client.legalAddress, client.address),
    actualAddress: firstFilled(client.actualAddress, client.tradeAddress, client.address),
    bankName: firstFilled(bank.bank, bank.name),
    bik: firstFilled(bank.bik),
    account: firstFilled(bank.account, bank.settlementAccount, bank.rs),
    directorName: firstFilled(director.fullName, client.directorName)
  };
}

function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeXmlText(value = "") {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function unescapeXmlText(value = "") {
  return String(value ?? "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function replaceDocxTextRunRange(xml, startIndex, endIndex, value) {
  let index = 0;
  return xml.replace(/<w:t([^>]*)>([\s\S]*?)<\/w:t>/g, (match, attrs) => {
    const currentIndex = index;
    index += 1;
    if (currentIndex < startIndex || currentIndex > endIndex) return match;
    return `<w:t${attrs}>${currentIndex === startIndex ? escapeXmlText(value) : ""}</w:t>`;
  });
}

function fillDocxContractDateLine(xml, req = {}) {
  const dateText = req.contractDateText || req.contractDate || "";
  if (!dateText) return xml;
  const nodes = [];
  xml.replace(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g, (match, text) => {
    nodes.push({ text: unescapeXmlText(text) });
    return match;
  });
  if (!nodes.length) return xml;

  const cityIndex = nodes.findIndex((node) => /Бишкек/i.test(node.text));
  const start = cityIndex >= 0 ? cityIndex + 1 : 0;
  const limit = Math.min(nodes.length, start + 180);
  let yearIndex = -1;
  for (let i = start; i < limit; i += 1) {
    if (/20\d{2}/.test(nodes[i].text)) {
      yearIndex = i;
      break;
    }
  }
  if (yearIndex < 0) return xml;

  let dateStartIndex = -1;
  for (let i = Math.max(start, yearIndex - 50); i <= yearIndex; i += 1) {
    if (/[«»]/.test(nodes[i].text) || /_{2,}/.test(nodes[i].text)) {
      dateStartIndex = i;
      break;
    }
  }
  if (dateStartIndex < 0) dateStartIndex = yearIndex;

  let dateEndIndex = yearIndex;
  for (let i = yearIndex + 1; i < Math.min(nodes.length, yearIndex + 6); i += 1) {
    if (/^\s*г\.?\s*$/.test(nodes[i].text)) {
      dateEndIndex = i;
      break;
    }
  }

  return replaceDocxTextRunRange(xml, dateStartIndex, dateEndIndex, dateText);
}

function fillDocxLabelValue(xml, fromIndex, label, value) {
  const variants = [label];
  if (label.endsWith(":")) variants.push(`${label.slice(0, -1)} `);
  const startAt = Math.max(0, Number(fromIndex) || 0);
  const safeValue = escapeXmlText(firstFilled(value, "-"));

  for (const variant of variants) {
    const safeLabel = escapeXmlText(variant);
    const labelIndex = xml.indexOf(safeLabel, startAt);
    if (labelIndex === -1) continue;

    const insertAt = labelIndex + safeLabel.length;
    const lookAhead = xml.slice(insertAt, insertAt + 500);
    if (lookAhead.includes(safeValue)) return xml;
    if (/^\s*[^<\s]/.test(lookAhead)) return xml;
    return `${xml.slice(0, insertAt)} ${safeValue}${xml.slice(insertAt)}`;
  }
  return xml;
}

function docxPlainText(xml = "") {
  return Array.from(String(xml).matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g))
    .map(match => unescapeXmlText(match[1]))
    .join("");
}

function replaceDocxParagraphByText(xml, predicate, value) {
  return String(xml).replace(/<w:p\b[\s\S]*?<\/w:p>/g, (paragraphXml) => {
    const text = docxPlainText(paragraphXml).replace(/\s+/g, " ").trim();
    if (!predicate(text)) return paragraphXml;
    return value ? docxParagraph(value) : "";
  });
}

function replaceDocxRunSequences(xml, predicate, value, maxRuns = 16) {
  const nodes = [];
  String(xml).replace(/<w:t([^>]*)>([\s\S]*?)<\/w:t>/g, (match, attrs, text, offset) => {
    nodes.push({ offset, text: unescapeXmlText(text) });
    return match;
  });
  const ranges = [];
  for (let index = 0; index < nodes.length; index += 1) {
    let combined = "";
    for (let end = index; end < Math.min(nodes.length, index + maxRuns); end += 1) {
      combined += nodes[end].text;
      if (predicate(combined)) {
        ranges.push([index, end]);
        index = end;
        break;
      }
    }
  }

  let result = xml;
  for (const [start, end] of ranges.reverse()) {
    result = replaceDocxTextRunRange(result, start, end, value);
  }
  return result;
}

function replaceDocxCellText(cellXml, value = "") {
  const safeValue = escapeXmlText(value);
  if (/<w:t\b/.test(cellXml)) {
    let replaced = false;
    return cellXml.replace(/<w:t([^>]*)>([\s\S]*?)<\/w:t>/g, (match, attrs) => {
      if (replaced) return `<w:t${attrs}></w:t>`;
      replaced = true;
      return `<w:t${attrs}>${safeValue}</w:t>`;
    });
  }
  return cellXml.replace("</w:tc>", `<w:p><w:r><w:t xml:space="preserve">${safeValue}</w:t></w:r></w:p></w:tc>`);
}

function docxDomText(element) {
  if (!element) return "";
  const values = [];
  const walk = (node) => {
    if (node.nodeName === "w:t") values.push(node.textContent || "");
    for (let child = node.firstChild; child; child = child.nextSibling) walk(child);
  };
  walk(element);
  return values.join("");
}

function setDocxDomText(element, value = "") {
  if (!element) return false;
  const textNodes = [];
  const walk = (node) => {
    if (node.nodeName === "w:t") textNodes.push(node);
    for (let child = node.firstChild; child; child = child.nextSibling) walk(child);
  };
  walk(element);
  if (!textNodes.length) {
    const doc = element.ownerDocument;
    const paragraph = doc.createElement("w:p");
    const run = doc.createElement("w:r");
    const text = doc.createElement("w:t");
    text.setAttribute("xml:space", "preserve");
    text.appendChild(doc.createTextNode(String(value ?? "")));
    run.appendChild(text);
    paragraph.appendChild(run);
    element.appendChild(paragraph);
    return true;
  }
  textNodes.forEach((node, index) => {
    node.setAttribute("xml:space", "preserve");
    while (node.firstChild) node.removeChild(node.firstChild);
    node.appendChild(node.ownerDocument.createTextNode(index === 0 ? String(value ?? "") : ""));
  });
  return true;
}

function replaceDocxDomText(element, replacements = []) {
  if (!element) return;
  const walk = (node) => {
    if (node.nodeName === "w:t") {
      let text = node.textContent || "";
      for (const [needle, value] of replacements) {
        text = text.split(needle).join(String(value ?? ""));
      }
      if (text !== node.textContent) {
        node.setAttribute("xml:space", "preserve");
        while (node.firstChild) node.removeChild(node.firstChild);
        node.appendChild(node.ownerDocument.createTextNode(text));
      }
    }
    for (let child = node.firstChild; child; child = child.nextSibling) walk(child);
  };
  walk(element);
}

function registrationNameWithoutType(req = {}) {
  const clientName = String(req.clientName || "").trim();
  const clientType = String(req.clientType || "").trim();
  if (!clientName || !clientType) return clientName;
  return clientName.replace(new RegExp(`^${escapeRegex(clientType)}\\s+`, "iu"), "").trim() || clientName;
}

function serviceContractIntro(registration = {}, req = {}) {
  const cleanName = registrationNameWithoutType(req);
  if (registration.clientType === "osoo") {
    return `${req.clientName}, именуемое в дальнейшем «Заказчик», в лице директора ${req.directorName}, действующего на основании Устава, с одной стороны, и Общество с ограниченной ответственностью «Платежные терминалы», именуемое в дальнейшем «Исполнитель» в лице генерального директора Шишкина Виктора Валерьевича, действующего на основании Устава, с другой стороны, совместно именуемые «Стороны», заключили настоящий Договор о нижеследующем:`;
  }
  return `Индивидуальный предприниматель ${cleanName}, именуемый в дальнейшем «Заказчик», с одной стороны, и Общество с ограниченной ответственностью «Платежные терминалы», именуемое в дальнейшем «Исполнитель» в лице генерального директора Шишкина Виктора Валерьевича, действующего на основании Устава, с другой стороны, совместно именуемые «Стороны», заключили настоящий Договор о нижеследующем:`;
}

function serviceContractFullRequisites(req = {}) {
  return [
    "Заказчик:",
    req.clientType,
    req.clientName,
    `ИНН: ${req.inn}`,
    `УГНС: ${req.ugns}`,
    `ОКПО: ${req.okpo}`,
    `Адрес: ${req.legalAddress}`,
    `Р/с: ${req.account}`,
    `Банк: ${req.bankName}`,
    `БИК: ${req.bik}`,
    "",
    `______________/ ${req.directorName}/`,
    "М.П."
  ].join("\n");
}

function serviceContractSignature(req = {}) {
  return [
    "Заказчик:",
    req.clientType,
    req.clientName,
    "",
    `________________/ ${req.directorName}/`
  ].join("\n");
}

function fillServiceContractTables(doc, registration = {}, req = {}) {
  const tables = Array.from(doc.getElementsByTagName("w:tbl"));
  for (const table of tables) {
    const tableText = docxDomText(table);
    if (tableText.includes("Заказчик") && tableText.includes("Исполнитель")) {
      const firstCell = table.getElementsByTagName("w:tc")[0];
      if (firstCell) {
        const targetText = tableText.includes("Р/с") || tableText.includes("БИК")
          ? serviceContractFullRequisites(req)
          : serviceContractSignature(req);
        setDocxDomText(firstCell, targetText);
      }
    }

    if (!tableText.includes("Наименование оборудования") || !tableText.includes("серийный №")) continue;
    const terminals = Array.isArray(registration.terminals) ? registration.terminals : [];
    const rows = Array.from(table.getElementsByTagName("w:tr"));
    rows.slice(1).forEach((row, rowIndex) => {
      const terminal = terminals[rowIndex];
      const cells = Array.from(row.getElementsByTagName("w:tc"));
      if (cells.length < 5) return;
      if (!terminal) {
        setDocxDomText(cells[3], "");
        setDocxDomText(cells[4], "");
        return;
      }
      setDocxDomText(cells[1], firstFilled(terminal.equipmentName, terminal.name, "POS терминал"));
      setDocxDomText(cells[2], firstFilled(terminal.model, terminal.terminalModel, "Vendotek VN"));
      setDocxDomText(cells[3], firstFilled(terminal.serialNumber, terminal.sn, terminal.tid, ""));
      setDocxDomText(cells[4], terminal.commissioningDate ? dateRu(terminal.commissioningDate) : "");
    });
  }
}

function replaceDocxCustomerCells(xml, req = {}) {
  const fullRequisites = [
    "Заказчик:",
    req.clientType,
    req.clientName,
    `ИНН: ${req.inn}`,
    `УГНС ${req.ugns}`,
    `ОКПО: ${req.okpo}`,
    `Адрес: ${req.legalAddress}`,
    `Р/с: ${req.account}`,
    `Банк: ${req.bankName}`,
    `БИК: ${req.bik}`,
    "",
    `______________/ ${req.directorName}/`,
    "М.П."
  ].join("\n");
  const signature = [
    "Заказчик:",
    req.clientType,
    req.clientName,
    "",
    `________________/ ${req.directorName}/`
  ].join("\n");

  return String(xml).replace(/<w:tbl\b[\s\S]*?<\/w:tbl>/g, (tableXml) => {
    const tableText = docxPlainText(tableXml);
    if (!tableText.includes("Заказчик") || !tableText.includes("Исполнитель")) return tableXml;
    const cells = tableXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
    if (!cells.length) return tableXml;
    const firstCellText = docxPlainText(cells[0]);
    if (!firstCellText.includes("Заказчик")) return tableXml;
    cells[0] = replaceDocxCellText(cells[0], firstCellText.includes("Р/с") || firstCellText.includes("БИК") ? fullRequisites : signature);
    let cellIndex = 0;
    return tableXml.replace(/<w:tc\b[\s\S]*?<\/w:tc>/g, () => cells[cellIndex++]);
  });
}

function fillDocxEquipmentTable(xml, terminals = []) {
  if (!Array.isArray(terminals) || !terminals.length) return xml;
  return String(xml).replace(/<w:tbl\b[\s\S]*?<\/w:tbl>/g, (tableXml) => {
    const tableText = docxPlainText(tableXml);
    if (!tableText.includes("Наименование оборудования") || !tableText.includes("серийный №")) {
      return tableXml;
    }

    const rows = tableXml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];
    if (rows.length < 2) return tableXml;
    const updatedRows = rows.map((rowXml, rowIndex) => {
      if (rowIndex === 0) return rowXml;
      const terminal = terminals[rowIndex - 1];
      if (!terminal) return rowXml;
      const cells = rowXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
      if (cells.length < 5) return rowXml;
      const serial = firstFilled(terminal.serialNumber, terminal.sn, terminal.tid, "");
      const commissioningDate = terminal.commissioningDate ? dateRu(terminal.commissioningDate) : "";
      cells[3] = replaceDocxCellText(cells[3], serial);
      cells[4] = replaceDocxCellText(cells[4], commissioningDate);
      let cellIndex = 0;
      return rowXml.replace(/<w:tc\b[\s\S]*?<\/w:tc>/g, () => cells[cellIndex++]);
    });
    let rowIndex = 0;
    return tableXml.replace(/<w:tr\b[\s\S]*?<\/w:tr>/g, () => updatedRows[rowIndex++]);
  });
}

function legalEntityContractIntro(req = {}) {
  return `${req.clientName}, именуемое в дальнейшем «Заказчик», в лице директора ${req.directorName}, действующего на основании Устава, с одной стороны, и Общество с ограниченной ответственностью «Платежные терминалы», именуемое в дальнейшем «Исполнитель» в лице генерального директора Шишкина Виктора Валерьевича, действующего на основании Устава, с другой стороны, совместно именуемые «Стороны», заключили настоящий Договор о нижеследующем:`;
}

function individualContractIntro(req = {}) {
  return `Индивидуальный предприниматель ${req.clientName}, именуемый в дальнейшем «Заказчик», с одной стороны, и Общество с ограниченной ответственностью «Платежные терминалы», именуемое в дальнейшем «Исполнитель» в лице генерального директора Шишкина Виктора Валерьевича, действующего на основании Устава, с другой стороны, совместно именуемые «Стороны», заключили настоящий Договор о нижеследующем:`;
}

function fillLegalEntityServiceContractXml(xml, registration, req) {
  const parserErrors = [];
  const doc = new DOMParser({
    errorHandler: {
      warning: message => parserErrors.push(message),
      error: message => parserErrors.push(message),
      fatalError: message => parserErrors.push(message)
    }
  }).parseFromString(xml, "application/xml");
  if (parserErrors.length) return xml;

  replaceDocxDomText(doc, [
    ["№1-1/О-___", `№${req.contractNumber}`],
    ["«____» __________ 2026 г.", req.contractDate],
    ["\"____\" ___________ _____ г.", req.contractDate],
    ["\" ___ \" ______________ _______ г.", req.contractDate]
  ]);

  const paragraphs = Array.from(doc.getElementsByTagName("w:p"));
  for (const paragraph of paragraphs) {
    const text = docxDomText(paragraph).replace(/\s+/g, " ").trim();
    if (text.includes("Договор на техническое обслуживание")) {
      setDocxDomText(paragraph, `Договор на техническое обслуживание №${req.contractNumber}`);
      continue;
    }
    if (text.includes("г. Бишкек") && text.includes("2026 г") && text.includes("____")) {
      setDocxDomText(paragraph, `г. Бишкек\t\t\t${req.contractDate}`);
      continue;
    }
    if (
      text.includes("№1-1/О") &&
      text.includes("от") &&
      text.includes("2026 г") &&
      (text.includes("___") || text.includes("____"))
    ) {
      setDocxDomText(paragraph, `№${req.contractNumber} от ${req.contractDate}`);
      continue;
    }
    if (
      text.includes("к договору") &&
      (text.includes("№1-1/О") || text.includes(`№${req.contractNumber}`)) &&
      text.includes("от") &&
      text.includes("2026 г")
    ) {
      setDocxDomText(paragraph, `№${req.contractNumber} от ${req.contractDate}`);
      continue;
    }
    if (text.includes(`№${req.contractNumber} от`) && (text.includes("____") || text.includes("___"))) {
      setDocxDomText(paragraph, `№${req.contractNumber} от ${req.contractDate}`);
      continue;
    }
    if (
      text.includes("Индивидуальный предприниматель") &&
      (text.includes("ФИО") || text.includes(req.clientName)) &&
      text.includes("Платежные терминалы")
    ) {
      setDocxDomText(
        paragraph,
        registration.clientType === "osoo" ? "" : serviceContractIntro(registration, req)
      );
    }
    if (
      (text.includes("Ромашка") || text.includes("директора ФИО") || text.includes(`директора ${req.clientName}`)) &&
      text.includes("Платежные терминалы")
    ) {
      setDocxDomText(
        paragraph,
        registration.clientType === "osoo" ? serviceContractIntro(registration, req) : ""
      );
    }
  }

  replaceDocxDomText(doc, [["ФИО", req.clientName]]);
  fillServiceContractTables(doc, registration, req);
  return new XMLSerializer().serializeToString(doc);
}

function appendRegistrationSectionToDocxXml(xml, registration) {
  const marker = "</w:body>";
  const index = xml.lastIndexOf(marker);
  if (index === -1) return xml;
  const body = registrationRequisitesParagraphs(registration)
    .map(line => typeof line === "object" ? docxParagraph(line.text, line.bold) : docxParagraph(line))
    .join("");
  return `${xml.slice(0, index)}${body}${xml.slice(index)}`;
}

function buildRegistrationDocumentLines(registration, type) {
  const client = registration.client || {};
  const bank = registration.bank || {};
  const title = type === "act"
    ? "Акт ввода терминалов в эксплуатацию"
    : type === "additional"
      ? "Дополнительное соглашение"
      : `Договор технического обслуживания (${registration.contractType === "rent" ? "аренда" : "сервис"})`;
  const lines = [{ text: title, bold: true }];
  lines.push(`Дата формирования: ${new Date().toLocaleDateString("ru-RU")}`);
  lines.push(`Тип клиента: ${registration.clientType === "osoo" ? "ОсОО" : "ИП"}`);
  lines.push(`Клиент: ${client.fullName || client.name || client.shortName || "-"}`);
  lines.push(`ИНН: ${client.inn || bank.inn || "-"}`);
  lines.push(`Email: ${client.email || "-"}`);
  lines.push(`Телефон: ${client.phone || "-"}`);
  lines.push(`Адрес торговой точки: ${client.tradeAddress || client.actualAddress || client.legalAddress || "-"}`);
  lines.push(`Банк: ${bank.bank || "-"}`);
  lines.push(`БИК: ${bank.bik || "-"}`);
  lines.push(`Расчетный счет: ${bank.account || "-"}`);
  lines.push("");
  lines.push({ text: "Терминалы", bold: true });
  for (const [index, terminal] of (registration.terminals || []).entries()) {
    lines.push(`${index + 1}. S/N: ${terminal.serialNumber || "-"}, дата ввода: ${terminal.commissioningDate || "-"}, адрес: ${terminal.address || "-"}`);
  }
  if (registration.clientType === "osoo") {
    lines.push("");
    lines.push({ text: "Учредители", bold: true });
    for (const founder of registration.founders || []) {
      lines.push(`${founder.fullName || "-"}; доля: ${founder.share || "-"}`);
    }
    lines.push(`Директор: ${registration.director?.fullName || "-"}`);
  }
  lines.push("");
  lines.push("Исполнитель: ____________________");
  lines.push("Заказчик: ____________________");
  return lines;
}

const REGISTRATION_CONTRACT_NUMBER_PREFIX = process.env.REGISTRATION_CONTRACT_NUMBER_PREFIX || "1-1/О-";
const REGISTRATION_CONTRACT_NUMBER_BASE = Number(process.env.REGISTRATION_CONTRACT_NUMBER_BASE || 115);

function cleanContractNumber(value) {
  return String(value ?? "").trim();
}

function contractNumberSequence(value) {
  const text = cleanContractNumber(value);
  if (!text) return 0;
  const match = text.match(/(\d+)\s*$/u);
  return match ? Number(match[1] || 0) : 0;
}

function collectRegistrationContractNumbers(db = {}) {
  const numbers = [];
  for (const registration of db.clientRegistrations || []) {
    const client = registration.client || {};
    numbers.push(
      registration.contractNumber,
      client.contractNumber,
      client.contractNo,
      client.agreementNumber
    );
    for (const generated of registration.generated || []) {
      numbers.push(generated.contractNumber);
    }
  }
  for (const client of db.clients || []) {
    numbers.push(client.contractNumber, client.contractNo, client.agreementNumber);
  }
  return numbers.map(cleanContractNumber).filter(Boolean);
}

function nextRegistrationContractNumber(db = {}) {
  const maxExisting = collectRegistrationContractNumbers(db)
    .map(contractNumberSequence)
    .reduce((max, value) => Math.max(max, Number(value || 0)), REGISTRATION_CONTRACT_NUMBER_BASE);
  return `${REGISTRATION_CONTRACT_NUMBER_PREFIX}${maxExisting + 1}`;
}

function ensureRegistrationContractNumber(db = {}, registration = {}) {
  registration.client ||= {};
  const existing = [
    registration.contractNumber,
    registration.client.contractNumber,
    registration.client.contractNo,
    registration.client.agreementNumber
  ].map(cleanContractNumber).find(Boolean);

  const contractNumber = existing || nextRegistrationContractNumber(db);
  registration.contractNumber = contractNumber;
  registration.client.contractNumber = contractNumber;
  return contractNumber;
}

function registrationRequisitesClean(registration) {
  const client = registration.client || {};
  const bank = registration.bank || {};
  const director = registration.director || {};
  const contractDateParts = registrationContractDateParts();
  return {
    clientName: firstFilled(client.fullName, client.name, client.shortName, registration.name, "-"),
    clientType: registration.clientType === "osoo" ? "\u041e\u0441\u041e\u041e" : "\u0418\u041f",
    contractType: registration.contractType === "rent" ? "\u0410\u0440\u0435\u043d\u0434\u0430" : "\u0421\u0435\u0440\u0432\u0438\u0441",
    contractNumber: firstFilled(registration.contractNumber, client.contractNumber, "-"),
    contractDate: contractDateParts.long,
    contractDateText: contractDateParts.long,
    contractDateShort: contractDateParts.short,
    contractDay: contractDateParts.day,
    contractDayPadded: contractDateParts.dayPadded,
    contractDayQuoted: contractDateParts.dayQuoted,
    contractMonth: contractDateParts.monthName,
    contractMonthPadded: contractDateParts.monthPadded,
    contractYear: contractDateParts.year,
    inn: firstFilled(client.inn, bank.inn, "-"),
    ugns: firstFilled(client.ugns, client.taxOffice, registration.ugns, registration.taxOffice, bank.ugns, "-"),
    okpo: firstFilled(client.okpo, registration.okpo, bank.okpo, "-"),
    pin: firstFilled(client.pin, "-"),
    email: firstFilled(client.email, registration.email, "-"),
    phone: firstFilled(client.phone, registration.phone, "-"),
    extraPhone: firstFilled(client.extraPhone, registration.extraPhone, "-"),
    legalAddress: firstFilled(client.legalAddress, client.address, registration.legalAddress, registration.address, client.tradeAddress, bank.address, "-"),
    actualAddress: firstFilled(client.actualAddress, client.tradeAddress, bank.address, "-"),
    tradeAddress: firstFilled(client.tradeAddress, client.actualAddress, client.legalAddress, "-"),
    bankName: firstFilled(bank.bank, bank.name, bank.bankName, registration.bank, registration.bankName, "-"),
    bik: firstFilled(bank.bik, registration.bik, "-"),
    account: firstFilled(bank.account, bank.settlementAccount, bank.rs, registration.account, registration.settlementAccount, "-"),
    directorName: firstFilled(director.fullName, client.directorName, registration.directorName, "-"),
    terminals: Array.isArray(registration.terminals) ? registration.terminals : []
  };
}

function registrationRequisitesParagraphs(registration) {
  const req = registrationRequisitesClean(registration);
  const lines = [
    "\u0414\u0430\u043d\u043d\u044b\u0435 \u043a\u043b\u0438\u0435\u043d\u0442\u0430 \u0438 \u0440\u0435\u043a\u0432\u0438\u0437\u0438\u0442\u044b",
    `\u0422\u0438\u043f \u0434\u043e\u0433\u043e\u0432\u043e\u0440\u0430: ${req.contractType}`,
    `\u0414\u043e\u0433\u043e\u0432\u043e\u0440: ${req.contractNumber} \u043e\u0442 ${req.contractDate}`,
    `\u0424\u0418\u041e / \u043d\u0430\u0438\u043c\u0435\u043d\u043e\u0432\u0430\u043d\u0438\u0435: ${req.clientName}`,
    `\u0418\u041d\u041d: ${req.inn}`,
    `\u0423\u0413\u041d\u0421: ${req.ugns}`,
    `\u041e\u041a\u041f\u041e: ${req.okpo}`,
    `\u041f\u0418\u041d: ${req.pin}`,
    `Email: ${req.email}`,
    `\u0422\u0435\u043b\u0435\u0444\u043e\u043d: ${req.phone}`,
    `\u0414\u043e\u043f. \u0442\u0435\u043b\u0435\u0444\u043e\u043d: ${req.extraPhone}`,
    `\u042e\u0440\u0438\u0434\u0438\u0447\u0435\u0441\u043a\u0438\u0439 \u0430\u0434\u0440\u0435\u0441: ${req.legalAddress}`,
    `\u0424\u0430\u043a\u0442\u0438\u0447\u0435\u0441\u043a\u0438\u0439 \u0430\u0434\u0440\u0435\u0441 / \u0442\u043e\u0440\u0433\u043e\u0432\u0430\u044f \u0442\u043e\u0447\u043a\u0430: ${req.tradeAddress}`,
    `\u0411\u0430\u043d\u043a: ${req.bankName}`,
    `\u0411\u0418\u041a: ${req.bik}`,
    `\u0420\u0430\u0441\u0447\u0435\u0442\u043d\u044b\u0439 \u0441\u0447\u0435\u0442: ${req.account}`,
    "\u0422\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u044b:"
  ];
  if (req.terminals.length) {
    req.terminals.forEach((terminal, index) => {
      const serial = firstFilled(terminal.serialNumber, terminal.sn, terminal.tid, "-");
      const address = firstFilled(terminal.address, req.tradeAddress, "-");
      lines.push(`${index + 1}. S/N: ${serial}; \u0430\u0434\u0440\u0435\u0441: ${address}`);
    });
  } else {
    lines.push("\u0422\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u044b \u043d\u0435 \u0443\u043a\u0430\u0437\u0430\u043d\u044b");
  }
  return lines;
}

function createRegistrationContractFromTemplate(templatePath, registration) {
  if (!fs.existsSync(templatePath)) {
    return createSimpleDocxBuffer(buildRegistrationDocumentLines(registration, "contract"));
  }
  const req = registrationRequisitesClean(registration);
  const zip = new AdmZip(templatePath);
  const isLegalEntityServiceTemplate = path.resolve(templatePath) === path.resolve(REGISTRATION_SERVICE_LEGAL_CONTRACT_TEMPLATE);
  const replacements = new Map([
    ["{{fio}}", req.clientName],
    ["{{\u0424\u0418\u041e}}", req.clientName],
    ["{\u0424\u0418\u041e}", req.clientName],
    ["[\u0424\u0418\u041e]", req.clientName],
    ["\u0424\u0418\u041e", req.clientName],
    ["{{inn}}", req.inn],
    ["{{\u0418\u041d\u041d}}", req.inn],
    ["{{ugns}}", req.ugns],
    ["{{\u0423\u0413\u041d\u0421}}", req.ugns],
    ["{{okpo}}", req.okpo],
    ["{{\u041e\u041a\u041f\u041e}}", req.okpo],
    ["{{phone}}", req.phone],
    ["{{email}}", req.email],
    ["{{address}}", req.legalAddress],
    ["{{\u0410\u0434\u0440\u0435\u0441}}", req.legalAddress],
    ["{{bank}}", req.bankName],
    ["{{bik}}", req.bik],
    ["{{account}}", req.account],
    ["{{rs}}", req.account],
    ["{{\u0420/\u0441}}", req.account],
    ["{{contract_number}}", req.contractNumber],
    ["{{contract_date}}", req.contractDate],
    ["{{contract_date_text}}", req.contractDateText],
    ["{{contract_date_short}}", req.contractDateShort],
    ["{{contract_day}}", req.contractDay],
    ["{{contract_day_padded}}", req.contractDayPadded],
    ["{{contract_day_quoted}}", req.contractDayQuoted],
    ["{{contract_month}}", req.contractMonth],
    ["{{contract_month_padded}}", req.contractMonthPadded],
    ["{{contract_year}}", req.contractYear]
  ]);

  const targetFiles = zip.getEntries()
    .map(entry => entry.entryName)
    .filter(name => /^word\/(document|header\d+|footer\d+)\.xml$/.test(name));

  for (const entryName of targetFiles) {
    const entry = zip.getEntry(entryName);
    if (!entry) continue;
    let xml = entry.getData().toString("utf8");
    for (const [needle, value] of replacements.entries()) {
      xml = xml.replace(new RegExp(escapeRegex(needle), "g"), escapeXmlText(value));
    }
    if (isLegalEntityServiceTemplate) {
      xml = fillLegalEntityServiceContractXml(xml, registration, req);
      zip.updateFile(entryName, Buffer.from(xml, "utf8"));
      continue;
    }
    if (entryName === "word/document.xml") {
      xml = fillDocxContractDateLine(xml, req);
      const customerStart = xml.indexOf(escapeXmlText("\u0417\u0430\u043a\u0430\u0437\u0447\u0438\u043a:"));
      const fillStart = customerStart >= 0 ? customerStart : 0;
      for (const [label, value] of [
        ["\u0418\u041d\u041d:", req.inn],
        ["\u0423\u0413\u041d\u0421:", req.ugns],
        ["\u0423\u0413\u041d\u0421 ", req.ugns],
        ["\u041e\u041a\u041f\u041e:", req.okpo],
        ["\u0410\u0434\u0440\u0435\u0441:", req.legalAddress],
        ["\u0420/\u0441:", req.account],
        ["\u0411\u0430\u043d\u043a:", req.bankName],
        ["\u0411\u0418\u041a:", req.bik]
      ]) {
        xml = fillDocxLabelValue(xml, fillStart, label, value);
      }
      xml = appendRegistrationSectionToDocxXml(xml, registrationRequisitesParagraphs(registration));
    }
    zip.updateFile(entryName, Buffer.from(xml, "utf8"));
  }
  return zip.toBuffer();
}

function generateRegistrationDocument(db, session, registrationId, body = {}) {
  if (session.role !== "admin") throw registrationError(403, "\u041d\u0435\u0442 \u0434\u043e\u0441\u0442\u0443\u043f\u0430");
  const registration = findRegistration(db, registrationId);
  if (!registration) throw registrationError(404, "\u0420\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u044f \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u0430");
  if (body.markReady) {
    validateRegistrationReady(registration);
    registration.status = "ready";
  }
  const type = ["contract", "act", "additional"].includes(String(body.type || "")) ? String(body.type) : "contract";
  const contractNumber = type === "contract"
    ? ensureRegistrationContractNumber(db, registration)
    : cleanContractNumber(registration.contractNumber || registration.client?.contractNumber);
  fs.mkdirSync(REGISTRATION_GENERATED_DIR, { recursive: true });
  const contractTemplatePath = type === "contract" && registration.contractType === "service"
    ? REGISTRATION_SERVICE_LEGAL_CONTRACT_TEMPLATE
    : type === "contract" && registration.contractType === "rent"
      ? REGISTRATION_RENT_CONTRACT_TEMPLATE
      : "";
  const useContractTemplate = Boolean(contractTemplatePath && fs.existsSync(contractTemplatePath));
  const buffer = useContractTemplate
    ? createRegistrationContractFromTemplate(contractTemplatePath, registration)
    : createSimpleDocxBuffer(buildRegistrationDocumentLines(registration, type));
  const storedName = `${registration.id}-${useContractTemplate ? `${registration.contractType}-contract` : type}-${Date.now()}.docx`;
  fs.writeFileSync(path.join(REGISTRATION_GENERATED_DIR, storedName), buffer);
  const now = new Date().toISOString();
  const generated = {
    id: `registration-generated-${crypto.randomUUID()}`,
    type,
    title: type === "contract" ? "\u0414\u043e\u0433\u043e\u0432\u043e\u0440" : type === "act" ? "\u0410\u043a\u0442" : "\u0414\u043e\u043f\u043e\u043b\u043d\u0438\u0442\u0435\u043b\u044c\u043d\u043e\u0435 \u0441\u043e\u0433\u043b\u0430\u0448\u0435\u043d\u0438\u0435",
    fileName: storedName,
    storedName,
    contractNumber,
    size: buffer.length,
    generatedAt: now,
    generatedBy: session.email
  };
  registration.generated ||= [];
  registration.generated.unshift(generated);
  registration.updatedAt = now;
  registration.updatedBy = session.email;
  return generated;
}

function publicKnowledgeLesson(lesson = {}) {
  const images = (lesson.images || []).map(image => ({
    id: image.id,
    fileName: image.fileName || "",
    mimeType: image.mimeType || "",
    size: Number(image.size || 0),
    url: `/api/knowledge/lessons/${encodeURIComponent(lesson.id)}/images/${encodeURIComponent(image.id)}`
  }));
  return {
    id: lesson.id,
    title: lesson.title,
    description: lesson.description,
    sourceUrl: lesson.sourceUrl || "",
    embedUrl: lesson.embedUrl || "",
    videoUrl: lesson.fileName ? `/api/knowledge/lessons/${encodeURIComponent(lesson.id)}/video` : "",
    fileName: lesson.fileName || "",
    mimeType: lesson.mimeType || "",
    size: Number(lesson.size || 0),
    images,
    duration: lesson.duration || "",
    createdAt: lesson.createdAt,
    updatedAt: lesson.updatedAt
  };
}

function publicKnowledgeFolder(folder = {}) {
  const lessons = (folder.lessons || [])
    .slice()
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .map(publicKnowledgeLesson);
  return {
    id: folder.id,
    title: folder.title,
    description: folder.description || "",
    color: folder.color || "#1b8377",
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
    lessonCount: lessons.length,
    lessons
  };
}

function listKnowledgeBase(db) {
  return {
    folders: (db.knowledgeBase?.folders || [])
      .slice()
      .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
      .map(publicKnowledgeFolder)
  };
}

function findKnowledgeFolder(db, folderId) {
  return (db.knowledgeBase?.folders || []).find(folder => folder.id === folderId);
}

function findKnowledgeLesson(db, lessonId) {
  for (const folder of db.knowledgeBase?.folders || []) {
    const lesson = (folder.lessons || []).find(item => item.id === lessonId);
    if (lesson) return { folder, lesson };
  }
  return null;
}

function createKnowledgeFolder(db, session, body = {}) {
  if (session.role !== "admin") {
    const error = new Error("Нет доступа");
    error.statusCode = 403;
    throw error;
  }
  const title = clampText(body.title, 120);
  if (!title) {
    const error = new Error("Укажите название папки");
    error.statusCode = 400;
    throw error;
  }
  const now = new Date().toISOString();
  const folder = {
    id: `kb-folder-${crypto.randomUUID()}`,
    title,
    description: clampText(body.description, 1000),
    color: normalizeHexColor(body.color),
    lessons: [],
    createdAt: now,
    updatedAt: now,
    createdBy: session.email
  };
  db.knowledgeBase ||= { folders: [] };
  db.knowledgeBase.folders ||= [];
  db.knowledgeBase.folders.push(folder);
  return folder;
}

function knowledgeEmbedUrl(sourceUrl = "") {
  const value = normalizeExternalUrl(sourceUrl);
  if (!value) return "";
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtube.com" || host === "m.youtube.com") {
      const id = url.searchParams.get("v");
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : "";
    }
    if (host === "youtu.be") {
      const id = url.pathname.replace(/^\/+/, "").split("/")[0];
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : "";
    }
    if (host === "vimeo.com") {
      const id = url.pathname.replace(/^\/+/, "").split("/")[0];
      return id ? `https://player.vimeo.com/video/${encodeURIComponent(id)}` : "";
    }
    if (host.endsWith("rutube.ru")) {
      const match = url.pathname.match(/video\/([a-zA-Z0-9]+)/);
      return match ? `https://rutube.ru/play/embed/${encodeURIComponent(match[1])}` : "";
    }
  } catch {
    return "";
  }
  return "";
}

function saveKnowledgeVideo(file) {
  if (!file || !file.buffer?.length) return null;
  assertAllowedUpload(file, {
    kind: "video",
    allowedExtensions: ["mp4", "webm", "mov", "m4v"],
    allowedMimePrefixes: ["video/"],
    maxBytes: KNOWLEDGE_VIDEO_MAX_BYTES
  });
  if (!String(file.mimeType || "").startsWith("video/")) {
    const error = new Error("Загрузите видеофайл");
    error.statusCode = 400;
    throw error;
  }
  if (file.buffer.length > KNOWLEDGE_VIDEO_MAX_BYTES) {
    const error = new Error(`Видео слишком большое. Лимит: ${Math.round(KNOWLEDGE_VIDEO_MAX_BYTES / 1024 / 1024)} МБ`);
    error.statusCode = 400;
    throw error;
  }
  fs.mkdirSync(KNOWLEDGE_VIDEOS_DIR, { recursive: true });
  const extension = path.extname(file.fileName || "").slice(0, 16) || ".mp4";
  const storedName = `${crypto.randomUUID()}${extension}`;
  const filePath = path.join(KNOWLEDGE_VIDEOS_DIR, storedName);
  fs.writeFileSync(filePath, file.buffer);
  return {
    fileName: clampText(file.fileName || storedName, 180),
    storedName,
    mimeType: file.mimeType || "video/mp4",
    size: file.buffer.length
  };
}

function saveKnowledgeImage(file) {
  if (!file || !file.buffer?.length) return null;
  assertAllowedUpload(file, {
    kind: "image",
    allowedExtensions: ["jpg", "jpeg", "png", "gif", "webp"],
    allowedMimePrefixes: ["image/"],
    maxBytes: KNOWLEDGE_IMAGE_MAX_BYTES
  });
  if (!String(file.mimeType || "").startsWith("image/")) {
    const error = new Error("Р—Р°РіСЂСѓР·РёС‚Рµ С„Р°Р№Р» РёР·РѕР±СЂР°Р¶РµРЅРёСЏ");
    error.statusCode = 400;
    throw error;
  }
  if (file.buffer.length > KNOWLEDGE_IMAGE_MAX_BYTES) {
    const error = new Error(`РР·РѕР±СЂР°Р¶РµРЅРёРµ СЃР»РёС€РєРѕРј Р±РѕР»СЊС€РѕРµ. Р›РёРјРёС‚: ${Math.round(KNOWLEDGE_IMAGE_MAX_BYTES / 1024 / 1024)} РњР‘`);
    error.statusCode = 400;
    throw error;
  }
  fs.mkdirSync(KNOWLEDGE_IMAGES_DIR, { recursive: true });
  const extension = path.extname(file.fileName || "").slice(0, 16) || ".jpg";
  const storedName = `${crypto.randomUUID()}${extension}`;
  const filePath = path.join(KNOWLEDGE_IMAGES_DIR, storedName);
  fs.writeFileSync(filePath, file.buffer);
  return {
    id: `kb-image-${crypto.randomUUID()}`,
    fileName: clampText(file.fileName || storedName, 180),
    storedName,
    mimeType: file.mimeType || "image/jpeg",
    size: file.buffer.length
  };
}

function createKnowledgeLesson(db, session, folderId, body = {}) {
  if (session.role !== "admin") {
    const error = new Error("Нет доступа");
    error.statusCode = 403;
    throw error;
  }
  const folder = findKnowledgeFolder(db, folderId);
  if (!folder) {
    const error = new Error("Папка не найдена");
    error.statusCode = 404;
    throw error;
  }
  const title = clampText(body.title, 160);
  if (!title) {
    const error = new Error("Укажите название урока");
    error.statusCode = 400;
    throw error;
  }
  const sourceUrl = normalizeExternalUrl(body.sourceUrl);
  if (String(body.sourceUrl || "").trim() && !sourceUrl) {
    const error = new Error("Video URL must be http or https");
    error.statusCode = 400;
    throw error;
  }
  const videoFile = (body.files || []).find(file => file.fieldName === "video" || String(file.mimeType || "").startsWith("video/"));
  const savedVideo = videoFile ? saveKnowledgeVideo(videoFile) : null;
  const images = (body.files || [])
    .filter(file => file.fieldName === "images" || file.fieldName === "photos" || String(file.mimeType || "").startsWith("image/"))
    .map(saveKnowledgeImage)
    .filter(Boolean);
  const now = new Date().toISOString();
  const lesson = {
    id: `kb-lesson-${crypto.randomUUID()}`,
    title,
    description: clampText(body.description, 3000),
    sourceUrl,
    embedUrl: knowledgeEmbedUrl(sourceUrl),
    duration: clampText(body.duration, 40),
    createdAt: now,
    updatedAt: now,
    createdBy: session.email,
    images,
    ...(savedVideo || {})
  };
  folder.lessons ||= [];
  folder.lessons.push(lesson);
  folder.updatedAt = now;
  return lesson;
}

function deleteKnowledgeFile(lesson = {}) {
  if (lesson.storedName) {
    const filePath = path.resolve(KNOWLEDGE_VIDEOS_DIR, lesson.storedName);
    if (isPathInside(KNOWLEDGE_VIDEOS_DIR, filePath)) fs.rmSync(filePath, { force: true });
  }
  for (const image of lesson.images || []) {
    if (!image?.storedName) continue;
    const imagePath = path.resolve(KNOWLEDGE_IMAGES_DIR, image.storedName);
    if (isPathInside(KNOWLEDGE_IMAGES_DIR, imagePath)) fs.rmSync(imagePath, { force: true });
  }
}

function createSupportTask(db, session, body) {
  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const clientId = String(body.clientId || "").trim();
  const terminalRef = String(body.terminalRef || "").trim();
  const equipmentRef = String(body.equipmentRef || "").trim();
  const issueType = String(body.issueType || "").trim();
  const comment = String(body.comment || "").trim();
  if (!title || !description) {
    const error = new Error("РЈРєР°Р¶РёС‚Рµ С‚РµРјСѓ Рё РѕРїРёСЃР°РЅРёРµ Р·Р°РґР°С‡Рё");
    error.statusCode = 400;
    throw error;
  }
  if (clientId && !canManageClient(session, clientId)) {
    const error = new Error("РќРµС‚ РґРѕСЃС‚СѓРїР° Рє РІС‹Р±СЂР°РЅРЅРѕРјСѓ РєР»РёРµРЅС‚Сѓ");
    error.statusCode = 403;
    throw error;
  }
  const attachments = saveTaskAttachments(body.files || []);
  const client = clientId ? db.clients.find(item => item.id === clientId) : null;
  const task = {
    id: `task-${crypto.randomUUID()}`,
    title,
    description,
    clientId,
    clientName: client?.name || "",
    terminalRef,
    equipmentRef,
    issueType: ["service", "ru"].includes(issueType) ? issueType : "",
    comment,
    attachments,
    status: "pending",
    externalId: "",
    externalUrl: "",
    lastError: "",
    commentSentAt: "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: session.email,
    sentAt: ""
  };
  db.tasks.push(task);
  return task;
}

function saveTaskAttachments(files = []) {
  const preparedFiles = Array.isArray(files) ? files : [];
  if (!preparedFiles.length) return [];

  const attachmentDir = path.join(TASK_ATTACHMENTS_DIR, crypto.randomUUID());
  fs.mkdirSync(attachmentDir, { recursive: true });

  return preparedFiles.map((file, index) => {
    if (!file?.buffer?.length) return null;
    const extension = getFileExtension(file.fileName);
    if (["exe", "bat", "cmd", "ps1", "msi", "js", "mjs", "vbs", "scr", "com", "hta", "html", "svg"].includes(extension)) {
      throw new Error(`Р¤Р°Р№Р» "${file.fileName || `file-${index + 1}`}" РёРјРµРµС‚ РЅРµР±РµР·РѕРїР°СЃРЅС‹Р№ С‚РёРї`);
    }
    if (file.buffer.length > TASK_ATTACHMENT_MAX_BYTES) {
      throw new Error(`Р¤Р°Р№Р» "${file.fileName || `file-${index + 1}`}" Р±РѕР»СЊС€Рµ 75 РњР‘`);
    }

    const fileName = sanitizeFileName(file.fileName || `file-${index + 1}`);
    const storedName = `${String(index + 1).padStart(2, "0")}-${crypto.randomUUID()}-${fileName}`;
    const filePath = path.join(attachmentDir, storedName);
    fs.writeFileSync(filePath, file.buffer);
    return {
      id: `att-${crypto.randomUUID()}`,
      fileName,
      mimeType: file.mimeType || "application/octet-stream",
      size: file.buffer.length,
      path: filePath,
      sentAt: ""
    };
  }).filter(Boolean);
}

function numericList(value) {
  return String(value || "")
    .split(/[,\s]+/)
    .map(item => item.trim())
    .filter(item => /^\d{1,9}$/.test(item));
}

function buildSupportTaskDescription(task) {
  return `<p>${escapeHtml(task.description || "").replace(/\n/g, "<br>")}</p>`;
}

function buildSupportTaskPayload(task) {
  const issue = {
    title: task.title,
    description: buildSupportTaskDescription(task)
  };
  if (task.issueType) issue.type = task.issueType;
  const equipmentIds = numericList(task.equipmentRef);
  if (equipmentIds.length) issue.equipment_ids = equipmentIds;
  if (process.env.SUPPORT_TASK_COMPANY_ID) issue.company_id = process.env.SUPPORT_TASK_COMPANY_ID;
  if (process.env.SUPPORT_TASK_CONTACT_ID) issue.contact_id = process.env.SUPPORT_TASK_CONTACT_ID;
  if (process.env.SUPPORT_TASK_AGREEMENT_ID) issue.agreement_id = process.env.SUPPORT_TASK_AGREEMENT_ID;
  return { issue };
}

function extractSupportTaskId(payload = {}) {
  return payload.id
    || payload.issue_id
    || payload.issueId
    || payload?.issue?.id
    || payload?.data?.id
    || "";
}

function extractSupportAuthorId(payload = {}) {
  return SUPPORT_TASK_AUTHOR_ID
    || payload?.created_by?.id
    || payload?.createdBy?.id
    || payload?.issue?.created_by?.id
    || payload?.issue?.createdBy?.id
    || payload?.data?.created_by?.id
    || payload?.data?.createdBy?.id
    || "";
}

function buildSupportUrl(pathname = "") {
  const baseUrl = SUPPORT_TASK_API_URL.replace(/\/+$/, "");
  const url = new URL(pathname ? `${baseUrl}/${pathname.replace(/^\/+/, "")}` : baseUrl);
  if (SUPPORT_TASK_TOKEN_QUERY_NAME) {
    url.searchParams.set(SUPPORT_TASK_TOKEN_QUERY_NAME, SUPPORT_TASK_API_TOKEN);
  }
  return url;
}

function buildSupportHeaders(extraHeaders = {}) {
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
    ...extraHeaders
  };
  if (!SUPPORT_TASK_TOKEN_QUERY_NAME) {
    headers[SUPPORT_TASK_AUTH_HEADER] = `${SUPPORT_TASK_AUTH_PREFIX}${SUPPORT_TASK_API_TOKEN}`;
  }
  return headers;
}

function buildSupportMultipartHeaders() {
  const headers = { Accept: "application/json" };
  if (!SUPPORT_TASK_TOKEN_QUERY_NAME) {
    headers[SUPPORT_TASK_AUTH_HEADER] = `${SUPPORT_TASK_AUTH_PREFIX}${SUPPORT_TASK_API_TOKEN}`;
  }
  return headers;
}

function buildSupportTaskCommentPayload(task, payload) {
  const comment = {
    content: `<p>${escapeHtml(task.comment || "Р’Р»РѕР¶РµРЅРёСЏ Рє Р·Р°СЏРІРєРµ").replace(/\n/g, "<br>")}</p>`,
    public: true
  };
  const authorId = extractSupportAuthorId(payload);
  if (authorId) {
    comment.author_id = Number(authorId);
    if (SUPPORT_TASK_AUTHOR_TYPE) comment.author_type = SUPPORT_TASK_AUTHOR_TYPE;
  }
  return { comment };
}

function appendMultipartField(chunks, boundary, name, value) {
  chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${String(value)}\r\n`, "utf8"));
}

function appendMultipartFile(chunks, boundary, name, file) {
  const safeName = sanitizeFileName(file.fileName || "file");
  chunks.push(Buffer.from(
    `--${boundary}\r\n`
    + `Content-Disposition: form-data; name="${name}"; filename="${safeName}"\r\n`
    + `Content-Type: ${file.mimeType || "application/octet-stream"}\r\n\r\n`,
    "utf8"
  ));
  chunks.push(fs.readFileSync(file.path));
  chunks.push(Buffer.from("\r\n", "utf8"));
}

function buildSupportTaskCommentMultipart(task, createPayload, attachments) {
  const boundary = `----terminal-billing-${crypto.randomUUID()}`;
  const chunks = [];
  const comment = buildSupportTaskCommentPayload(task, createPayload).comment;
  appendMultipartField(chunks, boundary, "comment[content]", comment.content);
  appendMultipartField(chunks, boundary, "comment[public]", String(comment.public));
  if (comment.author_id) appendMultipartField(chunks, boundary, "comment[author_id]", comment.author_id);
  if (comment.author_type) appendMultipartField(chunks, boundary, "comment[author_type]", comment.author_type);
  attachments.forEach((file, index) => {
    appendMultipartFile(chunks, boundary, `comment[attachments_attributes][${index}][file]`, file);
  });
  chunks.push(Buffer.from(`--${boundary}--\r\n`, "utf8"));
  return {
    body: Buffer.concat(chunks),
    headers: buildSupportHeaders({ "Content-Type": `multipart/form-data; boundary=${boundary}` })
  };
}

function buildSupportTaskCommentFormData(task, createPayload, attachments) {
  const form = new FormData();
  const comment = buildSupportTaskCommentPayload(task, createPayload).comment;
  form.set("comment[content]", comment.content);
  form.set("comment[public]", String(comment.public));
  if (comment.author_id) form.set("comment[author_id]", String(comment.author_id));
  if (comment.author_type) form.set("comment[author_type]", comment.author_type);
  attachments.forEach((file, index) => {
    const buffer = fs.readFileSync(file.path);
    const blob = new Blob([buffer], { type: file.mimeType || "application/octet-stream" });
    form.set(`comment[attachments][${index}][attachment]`, blob, sanitizeFileName(file.fileName || `file-${index + 1}`));
  });
  return {
    body: form,
    headers: buildSupportMultipartHeaders()
  };
}

async function sendSupportTask(task) {
  if (!isSupportTaskIntegrationConfigured()) {
    const error = new Error("РќРµ РЅР°СЃС‚СЂРѕРµРЅ API Okdesk: СѓРєР°Р¶РёС‚Рµ SUPPORT_TASK_API_URL Рё SUPPORT_TASK_API_TOKEN РІ .env");
    error.pending = true;
    throw error;
  }
  const url = buildSupportUrl();
  const response = await fetch(url.toString(), {
    method: "POST",
    headers: buildSupportHeaders(),
    body: JSON.stringify(buildSupportTaskPayload(task))
  });
  const text = await response.text();
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (!response.ok) {
    const message = payload.message || payload.error || text || response.statusText;
    throw new Error(`Support ${response.status}: ${message}`);
  }
  return payload;
}

async function sendSupportTaskComment(task, createPayload = {}) {
  const issueId = task.externalId || extractSupportTaskId(createPayload);
  const pendingAttachments = (task.attachments || []).filter(file => !file.sentAt && file.path && fs.existsSync(file.path));
  if ((!task.comment || task.commentSentAt) && !pendingAttachments.length) return null;
  if (!issueId) return null;

  const url = buildSupportUrl(`${issueId}/comments`);
  const request = pendingAttachments.length
    ? buildSupportTaskCommentFormData(task, createPayload, pendingAttachments)
    : {
        headers: buildSupportHeaders(),
        body: JSON.stringify(buildSupportTaskCommentPayload(task, createPayload))
      };
  const response = await fetch(url.toString(), {
    method: "POST",
    headers: request.headers,
    body: request.body
  });
  const text = await response.text();
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (!response.ok) {
    const message = payload.message || payload.error || text || response.statusText;
    throw new Error(`Okdesk comment ${response.status}: ${message}`);
  }
  if (pendingAttachments.length && !getSupportAttachmentCount(payload)) {
    throw new Error("Okdesk comment accepted, but did not return uploaded attachments");
  }
  task.commentSentAt = new Date().toISOString();
  for (const file of pendingAttachments) file.sentAt = task.commentSentAt;
  return payload;
}

function getSupportAttachmentCount(payload = {}) {
  if (Array.isArray(payload.attachments)) return payload.attachments.length;
  if (Array.isArray(payload.comment?.attachments)) return payload.comment.attachments.length;
  if (Array.isArray(payload.data?.attachments)) return payload.data.attachments.length;
  return 0;
}

async function createSupportTaskComment(task, body = {}) {
  if (!isSupportTaskIntegrationConfigured()) {
    const error = new Error("РќРµ РЅР°СЃС‚СЂРѕРµРЅ API Okdesk");
    error.statusCode = 400;
    throw error;
  }
  if (!task.externalId) {
    const error = new Error("Р—Р°СЏРІРєР° РµС‰Рµ РЅРµ РѕС‚РїСЂР°РІР»РµРЅР° РІ Okdesk");
    error.statusCode = 400;
    throw error;
  }

  const content = String(body.content || body.comment || "").trim();
  const files = Array.isArray(body.files) ? body.files : [];
  if (!content && !files.length) {
    const error = new Error("РќР°РїРёС€РёС‚Рµ РєРѕРјРјРµРЅС‚Р°СЂРёР№ РёР»Рё РїСЂРёРєСЂРµРїРёС‚Рµ С„Р°Р№Р»");
    error.statusCode = 400;
    throw error;
  }

  const form = new FormData();
  form.set("comment[content]", `<p>${escapeHtml(content || "Р’Р»РѕР¶РµРЅРёСЏ Рє Р·Р°СЏРІРєРµ").replace(/\n/g, "<br>")}</p>`);
  form.set("comment[public]", "true");
  files.forEach((file, index) => {
    if (!file?.buffer?.length) return;
    if (file.buffer.length > TASK_ATTACHMENT_MAX_BYTES) {
      const error = new Error(`Р¤Р°Р№Р» "${file.fileName || `file-${index + 1}`}" Р±РѕР»СЊС€Рµ 75 РњР‘`);
      error.statusCode = 400;
      throw error;
    }
    const blob = new Blob([file.buffer], { type: file.mimeType || "application/octet-stream" });
    form.set(`comment[attachments][${index}][attachment]`, blob, sanitizeFileName(file.fileName || `file-${index + 1}`));
  });

  const response = await fetch(buildSupportUrl(`${task.externalId}/comments`).toString(), {
    method: "POST",
    headers: buildSupportMultipartHeaders(),
    body: form
  });
  const text = await response.text();
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (!response.ok) {
    const message = payload.message || payload.error || text || response.statusText;
    const error = new Error(`Okdesk comment ${response.status}: ${message}`);
    error.statusCode = response.status;
    throw error;
  }
  if (files.length && !getSupportAttachmentCount(payload)) {
    const error = new Error("Okdesk РїСЂРёРЅСЏР» РєРѕРјРјРµРЅС‚Р°СЂРёР№, РЅРѕ РЅРµ РІРµСЂРЅСѓР» Р·Р°РіСЂСѓР¶РµРЅРЅС‹Рµ С„Р°Р№Р»С‹");
    error.statusCode = 502;
    throw error;
  }
  return publicSupportComment(payload);
}

async function fetchSupportTaskComments(task) {
  if (!isSupportTaskIntegrationConfigured()) {
    const error = new Error("РќРµ РЅР°СЃС‚СЂРѕРµРЅ API Okdesk");
    error.statusCode = 400;
    throw error;
  }
  if (!task.externalId) {
    const error = new Error("Р—Р°СЏРІРєР° РµС‰Рµ РЅРµ РѕС‚РїСЂР°РІР»РµРЅР° РІ Okdesk");
    error.statusCode = 400;
    throw error;
  }

  const response = await fetch(buildSupportUrl(`${task.externalId}/comments`).toString(), {
    method: "GET",
    headers: buildSupportHeaders()
  });
  const text = await response.text();
  let payload = [];
  try {
    payload = text ? JSON.parse(text) : [];
  } catch {
    payload = [];
  }
  if (!response.ok) {
    const message = payload.message || payload.error || text || response.statusText;
    const error = new Error(`Okdesk comments ${response.status}: ${message}`);
    error.statusCode = response.status;
    throw error;
  }
  return Array.isArray(payload) ? payload.map(publicSupportComment) : [];
}

function publicSupportComment(comment = {}) {
  const content = String(comment.content || "");
  const author = comment.author || {};
  return {
    id: comment.id || "",
    contentHtml: content,
    contentText: htmlToPlainText(content),
    publishedAt: comment.published_at || comment.created_at || "",
    authorName: author.name || comment.author_name || "",
    authorType: author.type || comment.author_type || "",
    attachments: (comment.attachments || []).map(file => ({
      id: file.id || "",
      fileName: file.attachment_file_name || file.file_name || file.name || "Р¤Р°Р№Р»",
      size: file.attachment_file_size || file.size || 0,
      url: file.url || file.download_url || file.attachment_url || "",
      isPublic: file.is_public ?? true
    }))
  };
}

function htmlToPlainText(html = "") {
  return decodeHtmlEntities(String(html)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim());
}

function decodeHtmlEntities(value = "") {
  return String(value)
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#039;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

async function trySendSupportTask(task) {
  try {
    const payload = task.externalId ? {} : await sendSupportTask(task);
    task.status = "sent";
    task.externalId = String(extractSupportTaskId(payload) || task.externalId || "");
    task.externalUrl = payload.url || payload.html_url || payload?.issue?.url || task.externalUrl || "";
    await sendSupportTaskComment(task, payload);
    task.lastError = "";
    task.sentAt = new Date().toISOString();
  } catch (error) {
    task.status = error.pending ? "pending" : "failed";
    task.lastError = error.message;
  }
  task.updatedAt = new Date().toISOString();
  return task;
}

function sendKnowledgeVideo(req, res, lesson) {
  if (!lesson?.storedName) return sendJson(res, 404, { message: "Видео не найдено" });
  const baseDir = path.resolve(KNOWLEDGE_VIDEOS_DIR);
  const filePath = path.resolve(baseDir, lesson.storedName);
  if (!isPathInside(baseDir, filePath) || !fs.existsSync(filePath)) {
    return sendJson(res, 404, { message: "Видео не найдено" });
  }

  const stat = fs.statSync(filePath);
  const range = req.headers.range;
  const contentType = lesson.mimeType || "video/mp4";
  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    const start = match?.[1] ? Number(match[1]) : 0;
    const end = match?.[2] ? Number(match[2]) : stat.size - 1;
    if (start >= stat.size || end >= stat.size || start > end) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      return res.end();
    }
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${stat.size}`,
      "Accept-Ranges": "bytes",
      "Content-Length": end - start + 1,
      "Content-Type": contentType
    });
    return fs.createReadStream(filePath, { start, end }).pipe(res);
  }

  res.writeHead(200, {
    "Content-Length": stat.size,
    "Accept-Ranges": "bytes",
    "Content-Type": contentType
  });
  return fs.createReadStream(filePath).pipe(res);
}

function sendKnowledgeImage(req, res, lesson, imageId) {
  const image = (lesson?.images || []).find(item => item.id === imageId);
  if (!image?.storedName) return sendJson(res, 404, { message: "РР·РѕР±СЂР°Р¶РµРЅРёРµ РЅРµ РЅР°Р№РґРµРЅРѕ" });
  const baseDir = path.resolve(KNOWLEDGE_IMAGES_DIR);
  const filePath = path.resolve(baseDir, image.storedName);
  if (!isPathInside(baseDir, filePath) || !fs.existsSync(filePath)) {
    return sendJson(res, 404, { message: "РР·РѕР±СЂР°Р¶РµРЅРёРµ РЅРµ РЅР°Р№РґРµРЅРѕ" });
  }
  const stat = fs.statSync(filePath);
  res.writeHead(200, {
    "Content-Length": stat.size,
    "Content-Type": image.mimeType || "image/jpeg",
    "Cache-Control": "private, max-age=3600"
  });
  return fs.createReadStream(filePath).pipe(res);
}

async function handleApi(req, res, url) {
  const cors = corsHeaders(req);
  for (const [key, value] of Object.entries(cors)) {
    res.setHeader(key, value);
  }
  if (req.method === "OPTIONS") {
    res.writeHead(cors["Access-Control-Allow-Origin"] ? 204 : 403, {
      ...securityHeaders(),
      ...cors,
      "Cache-Control": "no-store"
    });
    return res.end();
  }

  const rate = checkRateLimit(`api:${clientIp(req)}`, { max: MAX_API_REQUESTS_PER_MINUTE, windowMs: 60_000 });
  if (!rate.ok) {
    return sendJson(res, 429, { message: "РЎР»РёС€РєРѕРј РјРЅРѕРіРѕ Р·Р°РїСЂРѕСЃРѕРІ, РїРѕРїСЂРѕР±СѓР№С‚Рµ РїРѕР·Р¶Рµ" }, { "Retry-After": String(rate.retryAfter) });
  }

  const originError = assertSameOrigin(req, url);
  if (originError && url.pathname !== "/api/payments/bepay/webhook") {
    return sendJson(res, 403, { message: originError });
  }

  if (req.method === "GET" && (await handleTerminalReportApi(req, res, url))) {
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/payments/bepay/webhook") {
    return handleBepayWebhook(req, res);
  }

  if (req.method === "POST" && url.pathname === "/api/auth/login") {
    const loginRate = checkRateLimit(`login:${clientIp(req)}`, { max: MAX_LOGIN_ATTEMPTS, windowMs: 15 * 60_000 });
    if (!loginRate.ok) {
      return sendJson(res, 429, { message: "РЎР»РёС€РєРѕРј РјРЅРѕРіРѕ РїРѕРїС‹С‚РѕРє РІС…РѕРґР°, РїРѕРїСЂРѕР±СѓР№С‚Рµ РїРѕР·Р¶Рµ" }, { "Retry-After": String(loginRate.retryAfter) });
    }
    return login(req, res);
  }

  if (req.method === "POST" && url.pathname === "/api/auth/logout") {
    return logout(req, res);
  }

  if (req.method === "GET" && url.pathname === "/api/auth/me") {
    const session = getSession(req);
    return sendJson(res, 200, { user: session ? publicSession(session) : null });
  }

  const session = getSession(req);
  if (!session) {
    return sendJson(res, 401, { message: "РќСѓР¶РЅРѕ РІРѕР№С‚Рё РІ Р»РёС‡РЅС‹Р№ РєР°Р±РёРЅРµС‚" });
  }

  const db = readDb();

  if (req.method === "GET" && url.pathname === "/api/registrations") {
    if (session.role !== "admin") return sendJson(res, 403, { message: "Нет доступа" });
    return sendJson(res, 200, { registrations: listRegistrations(db) });
  }

  if (req.method === "POST" && url.pathname === "/api/registrations") {
    try {
      const registration = upsertRegistration(db, session, null, await collectBody(req));
      writeDb(db);
      return sendJson(res, 201, { registration: publicRegistration(registration) });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  const registrationDocumentMatch = url.pathname.match(/^\/api\/registrations\/([^/]+)\/documents\/?$/);
  if (req.method === "POST" && registrationDocumentMatch) {
    try {
      const registrationId = decodeURIComponent(registrationDocumentMatch[1]);
      const document = await storeRegistrationDocument(db, session, registrationId, await collectRegistrationBody(req));
      writeDb(db);
      return sendJson(res, 201, {
        document,
        registration: publicRegistration(findRegistration(db, registrationId))
      });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  const registrationGenerateMatch = url.pathname.match(/^\/api\/registrations\/([^/]+)\/generate\/?$/);
  if (req.method === "POST" && registrationGenerateMatch) {
    try {
      const registrationId = decodeURIComponent(registrationGenerateMatch[1]);
      const generated = generateRegistrationDocument(db, session, registrationId, await collectBody(req));
      writeDb(db);
      return sendJson(res, 201, {
        generated,
        registration: publicRegistration(findRegistration(db, registrationId))
      });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  const registrationDownloadMatch = url.pathname.match(/^\/api\/registrations\/([^/]+)\/generated\/([^/]+)\/download\/?$/);
  if (req.method === "GET" && registrationDownloadMatch) {
    if (session.role !== "admin") return sendJson(res, 403, { message: "Нет доступа" });
    const registration = findRegistration(db, decodeURIComponent(registrationDownloadMatch[1]));
    const generated = (registration?.generated || []).find(item => item.id === decodeURIComponent(registrationDownloadMatch[2]));
    if (!generated) return sendJson(res, 404, { message: "Документ не найден" });
    const filePath = path.resolve(REGISTRATION_GENERATED_DIR, generated.storedName || "");
    if (!isPathInside(REGISTRATION_GENERATED_DIR, filePath) || !fs.existsSync(filePath)) {
      return sendJson(res, 404, { message: "Файл не найден" });
    }
    return sendBuffer(res, 200, fs.readFileSync(filePath), {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${generated.fileName || "registration.docx"}"`
    });
  }

  const registrationItemMatch = url.pathname.match(/^\/api\/registrations\/([^/]+)\/?$/);
  if (registrationItemMatch) {
    const registrationId = decodeURIComponent(registrationItemMatch[1]);
    if (req.method === "GET") {
      if (session.role !== "admin") return sendJson(res, 403, { message: "Нет доступа" });
      const registration = findRegistration(db, registrationId);
      if (!registration) return sendJson(res, 404, { message: "Регистрация не найдена" });
      return sendJson(res, 200, { registration: publicRegistration(registration) });
    }
    if (req.method === "PATCH") {
      try {
        const registration = upsertRegistration(db, session, registrationId, await collectBody(req));
        writeDb(db);
        return sendJson(res, 200, { registration: publicRegistration(registration) });
      } catch (error) {
        return sendJson(res, error.statusCode || 400, { message: error.message });
      }
    }
    if (req.method === "DELETE") {
      if (session.role !== "admin") return sendJson(res, 403, { message: "Нет доступа" });
      const index = (db.clientRegistrations || []).findIndex(item => item.id === registrationId);
      if (index === -1) return sendJson(res, 404, { message: "Регистрация не найдена" });
      db.clientRegistrations.splice(index, 1);
      writeDb(db);
      return sendJson(res, 200, { ok: true, registrations: listRegistrations(db) });
    }
  }

  if (req.method === "GET" && url.pathname === "/api/dashboard") {
    return sendJson(res, 200, await buildDashboard(db, session, {
      force: url.searchParams.get("refresh") === "1",
      fast: url.searchParams.get("fast") === "1",
      analyticsFilters: {
        client: url.searchParams.get("client") || "",
        region: url.searchParams.get("region") || "",
        status: url.searchParams.get("status") || "all"
      }
    }));
  }

  if (req.method === "GET" && url.pathname === "/api/clients") {
    const period = url.searchParams.get("period") || getPeriod();
    const loaded = await loadClients(db, session, {
      force: url.searchParams.get("refresh") === "1",
      fast: true
    });
    const clients = loaded.clients.map(client => clientSummary(client, period));
    const requiredAmount = clients.reduce((sum, client) => sum + Number(client.requiredAmount || 0), 0);
    const paidAmount = clients.reduce((sum, client) => sum + Number(client.paidAmount || 0), 0);

    return sendJson(res, 200, {
      user: publicSession(session),
      sync: loaded.sync,
      clients,
      stats: {
        clientCount: clients.length,
        terminalCount: clients.reduce((sum, client) => sum + Number(client.terminalCount || 0), 0),
        requiredAmount,
        paidAmount,
        unpaidAmount: requiredAmount - paidAmount,
        unpaidClients: clients.filter(client => !client.isPaid).length
      }
    });
  }

  if (req.method === "GET" && url.pathname === "/api/tasks") {
    return sendJson(res, 200, {
      tasks: listTasks(db, session),
      integration: {
        configured: isSupportTaskIntegrationConfigured(),
        url: SUPPORT_TASK_API_URL
      }
    });
  }

  if (req.method === "GET" && url.pathname === "/api/notifications") {
    const notifications = listNotifications(db, session);
    return sendJson(res, 200, {
      notifications,
      totalCount: notifications.length,
      unreadCount: notifications.filter(item => !item.readAt).length,
      viewedCount: notifications.filter(item => item.readAt).length
    });
  }

  if (req.method === "POST" && url.pathname === "/api/notifications/read") {
    const body = await collectBody(req);
    if (session.role === "admin") {
      const id = String(body.id || "").trim();
      const nowIso = new Date().toISOString();
      for (const notification of db.notifications || []) {
        if ((id && notification.id === id) || (!id && !notification.readAt)) {
          notification.readAt = notification.readAt || nowIso;
        }
      }
      writeDb(db);
    }
    return sendJson(res, 200, { ok: true, notifications: listNotifications(db, session) });
  }

  if (req.method === "GET" && url.pathname === "/api/knowledge") {
    return sendJson(res, 200, { knowledgeBase: listKnowledgeBase(db) });
  }

  if (req.method === "POST" && url.pathname === "/api/knowledge/folders") {
    try {
      const folder = createKnowledgeFolder(db, session, await collectBody(req));
      writeDb(db);
      return sendJson(res, 201, {
        folder: publicKnowledgeFolder(folder),
        knowledgeBase: listKnowledgeBase(db)
      });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  if (req.method === "POST" && url.pathname.match(/^\/api\/knowledge\/folders\/[^/]+\/lessons\/?$/)) {
    const folderId = decodeURIComponent(url.pathname.replace("/api/knowledge/folders/", "").replace("/lessons", "").replace(/\/$/, ""));
    try {
      const lesson = createKnowledgeLesson(db, session, folderId, await collectKnowledgeLessonBody(req));
      writeDb(db);
      return sendJson(res, 201, {
        lesson: publicKnowledgeLesson(lesson),
        knowledgeBase: listKnowledgeBase(db)
      });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  if (req.method === "GET" && url.pathname.match(/^\/api\/knowledge\/lessons\/[^/]+\/video\/?$/)) {
    const lessonId = decodeURIComponent(url.pathname.replace("/api/knowledge/lessons/", "").replace("/video", "").replace(/\/$/, ""));
    const found = findKnowledgeLesson(db, lessonId);
    if (!found) return sendJson(res, 404, { message: "Урок не найден" });
    return sendKnowledgeVideo(req, res, found.lesson);
  }

  if (req.method === "GET" && url.pathname.match(/^\/api\/knowledge\/lessons\/[^/]+\/images\/[^/]+\/?$/)) {
    const [, lessonIdPart = "", imageIdPart = ""] = url.pathname.match(/^\/api\/knowledge\/lessons\/([^/]+)\/images\/([^/]+)\/?$/) || [];
    const found = findKnowledgeLesson(db, decodeURIComponent(lessonIdPart));
    if (!found) return sendJson(res, 404, { message: "Урок не найден" });
    return sendKnowledgeImage(req, res, found.lesson, decodeURIComponent(imageIdPart));
  }

  if (req.method === "DELETE" && url.pathname.match(/^\/api\/knowledge\/lessons\/[^/]+\/?$/)) {
    if (session.role !== "admin") return sendJson(res, 403, { message: "Нет доступа" });
    const lessonId = decodeURIComponent(url.pathname.replace("/api/knowledge/lessons/", "").replace(/\/$/, ""));
    const found = findKnowledgeLesson(db, lessonId);
    if (!found) return sendJson(res, 404, { message: "Урок не найден" });
    deleteKnowledgeFile(found.lesson);
    found.folder.lessons = (found.folder.lessons || []).filter(lesson => lesson.id !== lessonId);
    found.folder.updatedAt = new Date().toISOString();
    writeDb(db);
    return sendJson(res, 200, { knowledgeBase: listKnowledgeBase(db) });
  }

  if (req.method === "DELETE" && url.pathname.match(/^\/api\/knowledge\/folders\/[^/]+\/?$/)) {
    if (session.role !== "admin") return sendJson(res, 403, { message: "Нет доступа" });
    const folderId = decodeURIComponent(url.pathname.replace("/api/knowledge/folders/", "").replace(/\/$/, ""));
    const folder = findKnowledgeFolder(db, folderId);
    if (!folder) return sendJson(res, 404, { message: "Папка не найдена" });
    for (const lesson of folder.lessons || []) deleteKnowledgeFile(lesson);
    db.knowledgeBase.folders = (db.knowledgeBase.folders || []).filter(item => item.id !== folderId);
    writeDb(db);
    return sendJson(res, 200, { knowledgeBase: listKnowledgeBase(db) });
  }

  if (req.method === "GET" && url.pathname === "/api/terminal-auto-tasks") {
    if (session.role !== "admin") return sendJson(res, 403, { message: "РќРµС‚ РґРѕСЃС‚СѓРїР°" });
    const tasks = [...(db.terminalAutoTasks || [])]
      .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
    return sendJson(res, 200, {
      enabled: AUTO_TMS_CONFIG_TASKS_ENABLED,
      errorCodes: AUTO_TMS_CONFIG_ERROR_CODES,
      cooldownMs: AUTO_TMS_CONFIG_TASK_COOLDOWN_MS,
      supportDelayMs: AUTO_TMS_CONFIG_SUPPORT_DELAY_MS,
      okdeskEscalationEnabled: AUTO_OKDESK_ESCALATION_ENABLED,
      limit: AUTO_TMS_CONFIG_TASK_LIMIT,
      commandTypes: VENDOTEK_UPDATE_CONFIG_COMMAND_TYPES,
      running: Boolean(terminalErrorAutomationPromise),
      tasks
    });
  }

  if (req.method === "POST" && url.pathname === "/api/tasks") {
    try {
      const body = await collectTaskBody(req);
      const task = createSupportTask(db, session, body);
      await trySendSupportTask(task);
      addSupportTaskNotification(db, task, "Новая заявка");
      writeDb(db);
      return sendJson(res, 201, {
        task: publicTask(task),
        tasks: listTasks(db, session),
        integration: {
          configured: isSupportTaskIntegrationConfigured(),
          url: SUPPORT_TASK_API_URL
        }
      });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/tasks/") && url.pathname.endsWith("/comments")) {
    const taskId = decodeURIComponent(url.pathname.replace("/api/tasks/", "").replace("/comments", "").replace(/\/$/, ""));
    const task = db.tasks.find(item => item.id === taskId);
    if (!task) return sendJson(res, 404, { message: "Р—Р°РґР°С‡Р° РЅРµ РЅР°Р№РґРµРЅР°" });
    if (!canAccessTask(session, task)) {
      return sendJson(res, 403, { message: "РќРµС‚ РґРѕСЃС‚СѓРїР° Рє СЌС‚РѕР№ Р·Р°РґР°С‡Рµ" });
    }
    try {
      const comments = await fetchSupportTaskComments(task);
      return sendJson(res, 200, {
        task: publicTask(task),
        comments
      });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  if (req.method === "POST" && url.pathname.startsWith("/api/tasks/") && url.pathname.endsWith("/comments")) {
    const taskId = decodeURIComponent(url.pathname.replace("/api/tasks/", "").replace("/comments", "").replace(/\/$/, ""));
    const task = db.tasks.find(item => item.id === taskId);
    if (!task) return sendJson(res, 404, { message: "Р—Р°РґР°С‡Р° РЅРµ РЅР°Р№РґРµРЅР°" });
    if (!canAccessTask(session, task)) {
      return sendJson(res, 403, { message: "РќРµС‚ РґРѕСЃС‚СѓРїР° Рє СЌС‚РѕР№ Р·Р°РґР°С‡Рµ" });
    }
    try {
      const body = await collectTaskBody(req);
      const comment = await createSupportTaskComment(task, body);
      const comments = await fetchSupportTaskComments(task);
      return sendJson(res, 201, {
        task: publicTask(task),
        comment,
        comments
      });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  if (req.method === "POST" && url.pathname.startsWith("/api/tasks/") && url.pathname.endsWith("/send")) {
    const taskId = decodeURIComponent(url.pathname.replace("/api/tasks/", "").replace("/send", "").replace(/\/$/, ""));
    const task = db.tasks.find(item => item.id === taskId);
    if (!task) return sendJson(res, 404, { message: "Р—Р°РґР°С‡Р° РЅРµ РЅР°Р№РґРµРЅР°" });
    if (!canAccessTask(session, task)) {
      return sendJson(res, 403, { message: "РќРµС‚ РґРѕСЃС‚СѓРїР° Рє СЌС‚РѕР№ Р·Р°РґР°С‡Рµ" });
    }
    await trySendSupportTask(task);
    addSupportTaskNotification(db, task, "Заявка отправлена повторно");
    writeDb(db);
    return sendJson(res, 200, {
      task: publicTask(task),
      tasks: listTasks(db, session),
      integration: {
        configured: isSupportTaskIntegrationConfigured(),
        url: SUPPORT_TASK_API_URL
      }
    });
  }

  if (req.method === "GET" && url.pathname === "/api/dashboard-analytics") {
    const result = await fetchDashboardAnalyticsFast(db, url.searchParams.get("refresh") === "1", {
      client: url.searchParams.get("client") || "",
      region: url.searchParams.get("region") || "",
      status: url.searchParams.get("status") || "all"
    });
    return sendJson(res, 200, {
      ...result.analytics,
      analytics: result.analytics,
      cached: result.cached,
      refreshing: Boolean(dashboardAnalyticsRefreshPromise)
    });
  }

  if (req.method === "GET" && url.pathname === "/api/dashboard-analytics/export") {
    const analytics = await fetchVendotekTerminalAnalytics(db, false, {
      client: url.searchParams.get("client") || "",
      region: url.searchParams.get("region") || "",
      status: url.searchParams.get("status") || "all"
    });
    const buffer = analyticsToWorkbook(analytics);
    return sendBuffer(res, 200, buffer, {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="terminal-dashboard-${new Date().toISOString().slice(0, 10)}.xlsx"`
    });
  }

  if (req.method === "GET" && url.pathname === "/api/terminal-stats") {
    try {
      const stats = await fetchVendotekTerminalStats(true);
      return sendJson(res, 200, {
        terminalStats: {
          total: stats.total,
          online: stats.online,
          error: stats.error,
          offlineRecent: stats.offlineRecent,
          offlineLong: stats.offlineLong,
          offlineStale: stats.offlineStale
        },
        sync: {
          ok: true,
          source: "vendotek",
          message: `РЎС‚Р°С‚СѓСЃС‹ С‚РµСЂРјРёРЅР°Р»РѕРІ РѕР±РЅРѕРІР»РµРЅС‹: ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}. Vendotek: ${stats.total} С‚РµСЂРјРёРЅР°Р»(РѕРІ).`
        }
      });
    } catch (error) {
      const cachedStats = getCachedTerminalStats(db, error);
      if (cachedStats) {
        return sendJson(res, 200, {
          terminalStats: terminalStatsPayload(cachedStats),
          sync: cachedStats.sync
        });
      }
      return sendJson(res, 200, {
        terminalStats: null,
        sync: {
          ok: false,
          warning: true,
          source: "vendotek",
          message: `РќРµ СѓРґР°Р»РѕСЃСЊ РѕР±РЅРѕРІРёС‚СЊ СЃС‚Р°С‚СѓСЃС‹ Vendotek: ${error.message}`
        }
      });
    }
  }

  if (req.method === "GET" && url.pathname === "/api/terminals") {
    return sendJson(res, 200, {
      sync: {
        ok: true,
        source: "local",
        message: "РўРµСЂРјРёРЅР°Р»С‹ Р·Р°РіСЂСѓР¶Р°СЋС‚СЃСЏ РІРЅСѓС‚СЂРё РєР°СЂС‚РѕС‡РєРё РєР»РёРµРЅС‚Р°"
      },
      terminals: []
    });
  }

  if (req.method === "GET" && url.pathname === "/api/vendotek/clients") {
    if (!requireAdmin(session, res, "РЎРїРёСЃРѕРє TMS РјРѕР¶РµС‚ РѕС‚РєСЂС‹С‚СЊ С‚РѕР»СЊРєРѕ Р°РґРјРёРЅ")) return;

    try {
      const organizations = await fetchVendotekOrganizations(url.searchParams.get("refresh") === "1");
      const clients = organizations
        .filter(org => org.name)
        .map(org => ({
          id: org.name,
          orgCode: org.name,
          name: org.display_name || org.name,
          legalName: org.description || ""
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "ru"));
      return sendJson(res, 200, { clients });
    } catch (error) {
      return sendJson(res, 400, { message: error.message });
    }
  }

  if (req.method === "POST" && url.pathname === "/api/payments") {
    if (!requireAdmin(session, res, "РџСЂРёРЅРёРјР°С‚СЊ РѕРїР»Р°С‚Сѓ РјРѕР¶РµС‚ С‚РѕР»СЊРєРѕ Р°РґРјРёРЅ")) return;

    const body = await collectBody(req);
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return sendJson(res, 400, { message: "РЈРєР°Р¶РёС‚Рµ РєРѕСЂСЂРµРєС‚РЅСѓСЋ СЃСѓРјРјСѓ РѕРїР»Р°С‚С‹" });
    }

    const client = ensureLocalClient(db, body.clientId, body.clientName);
    const period = body.period || getPeriod();
    const payment = {
      id: `pay-${crypto.randomUUID()}`,
      period,
      amount,
      method: body.method || "cash",
      paidAt: new Date().toISOString(),
      note: body.note || ""
    };
    client.payments.push(payment);
    addPaymentNotification(db, client, payment);
    writeDb(db, { immediate: true });

    return sendJson(res, 201, { payment, client: clientSummary(client, period) });
  }

  if (req.method === "POST" && url.pathname === "/api/clients") {
    if (!requireAdmin(session, res, "Р”РѕР±Р°РІР»СЏС‚СЊ РєР»РёРµРЅС‚РѕРІ РјРѕР¶РµС‚ С‚РѕР»СЊРєРѕ Р°РґРјРёРЅ")) return;

    const body = await collectBody(req);
    try {
      const organizations = await fetchVendotekOrganizations(false);
      const client = saveLinkedClient(db, body, organizations);
      writeDb(db, { immediate: true });
      return sendJson(res, 201, { client });
    } catch (error) {
      return sendJson(res, 400, { message: error.message });
    }
  }

  if (req.method === "PATCH" && url.pathname.startsWith("/api/clients/") && !url.pathname.includes("/terminals/") && !url.pathname.endsWith("/service-status") && !url.pathname.endsWith("/billing-mode")) {
    if (!requireAdmin(session, res, "РњРµРЅСЏС‚СЊ РєР°СЂС‚РѕС‡РєРё РєР»РёРµРЅС‚РѕРІ РјРѕР¶РµС‚ С‚РѕР»СЊРєРѕ Р°РґРјРёРЅ")) return;

    const clientId = decodeURIComponent(url.pathname.replace("/api/clients/", "").replace(/\/$/, ""));
    const body = await collectBody(req);
    try {
      const organizations = getOrganizationsForClientUpdate(db, clientId, body) || await fetchVendotekOrganizations(false);
      const client = updateLinkedClient(db, clientId, body, organizations);
      writeDb(db);
      return sendJson(res, 200, {
        client: clientSummary({
          ...client,
          terminals: client.terminals || [],
          payments: client.payments || []
        })
      });
    } catch (error) {
      const statusCode = error.message === "РљР»РёРµРЅС‚ РЅРµ РЅР°Р№РґРµРЅ" ? 404 : 400;
      return sendJson(res, statusCode, { message: error.message });
    }
  }

  if (req.method === "PATCH" && url.pathname.startsWith("/api/clients/") && url.pathname.endsWith("/service-status")) {
    if (!requireAdmin(session, res, "РњРµРЅСЏС‚СЊ СЃС‚Р°С‚СѓСЃ РѕР±СЃР»СѓР¶РёРІР°РЅРёСЏ РјРѕР¶РµС‚ С‚РѕР»СЊРєРѕ Р°РґРјРёРЅ")) return;

    const clientId = decodeURIComponent(url.pathname
      .replace("/api/clients/", "")
      .replace("/service-status", "")
      .replace(/\/$/, ""));
    const body = await collectBody(req);
    const client = setClientServiceStopped(db, clientId, Boolean(body.stopped));
    if (!client) {
      return sendJson(res, 404, { message: "РљР»РёРµРЅС‚ РЅРµ РЅР°Р№РґРµРЅ" });
    }

    writeDb(db, { immediate: true });
    return sendJson(res, 200, {
      client: clientSummary({
        ...client,
        terminals: client.terminals || [],
        payments: client.payments || []
      })
    });
  }

  if (req.method === "DELETE" && url.pathname.startsWith("/api/clients/")) {
    if (!requireAdmin(session, res, "РЈРґР°Р»СЏС‚СЊ РєР°СЂС‚РѕС‡РєРё РјРѕР¶РµС‚ С‚РѕР»СЊРєРѕ Р°РґРјРёРЅ")) return;

    const clientId = decodeURIComponent(url.pathname.replace("/api/clients/", "").replace(/\/$/, ""));
    const deleted = deleteLocalClient(db, clientId);
    if (!deleted) {
      return sendJson(res, 404, { message: "РљР»РёРµРЅС‚ РЅРµ РЅР°Р№РґРµРЅ" });
    }
    writeDb(db, { immediate: true });
    return sendJson(res, 200, { ok: true, clientId });
  }

  if (req.method === "POST" && url.pathname === "/api/terminal-documents") {
    const body = await collectBody(req);
    if (!canManageClient(session, body.clientId)) {
      return sendJson(res, 403, { message: "РќРµС‚ РґРѕСЃС‚СѓРїР° Рє СЌС‚РѕРјСѓ РєР»РёРµРЅС‚Сѓ" });
    }

    try {
      const client = await loadClientTerminalsFromVendotek(db, session, body.clientId);
      const terminal = client.terminals.find(item => item.id === body.terminalId);
      if (!terminal) {
        return sendJson(res, 404, { message: "РўРµСЂРјРёРЅР°Р» РЅРµ РЅР°Р№РґРµРЅ Сѓ РІС‹Р±СЂР°РЅРЅРѕРіРѕ РєР»РёРµРЅС‚Р°" });
      }
      const document = addTerminalDocument(db, body);
      writeDb(db);
      return sendJson(res, 201, { document });
    } catch (error) {
      return sendJson(res, 400, { message: error.message });
    }
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/terminal-documents/") && url.pathname.endsWith("/preview")) {
    const documentId = decodeURIComponent(url.pathname.replace("/api/terminal-documents/", "").replace("/preview", "").replace(/\/$/, ""));
    const record = findTerminalDocument(db, documentId);
    if (!record) {
      return sendJson(res, 404, { message: "Р”РѕРєСѓРјРµРЅС‚ РЅРµ РЅР°Р№РґРµРЅ" });
    }
    const documentClient = db.clients.find(client => client.id === record.clientId);
    if (!canManageClient(session, record.clientId) && !canManageClient(session, documentClient?.tms)) {
      return sendJson(res, 403, { message: "РќРµС‚ РґРѕСЃС‚СѓРїР° Рє СЌС‚РѕРјСѓ РґРѕРєСѓРјРµРЅС‚Сѓ" });
    }

    try {
      return sendJson(res, 200, await buildDocumentPreview(record.document));
    } catch (error) {
      return sendJson(res, 200, {
        mode: "html",
        html: renderTextPreview(`РќРµ СѓРґР°Р»РѕСЃСЊ СЃС„РѕСЂРјРёСЂРѕРІР°С‚СЊ РїСЂРµРґРїСЂРѕСЃРјРѕС‚СЂ: ${error.message}`, record.document.title)
      });
    }
  }

  if (req.method === "POST" && url.pathname.startsWith("/api/clients/") && url.pathname.endsWith("/qr-payment")) {
    const clientId = decodeURIComponent(url.pathname.replace("/api/clients/", "").replace("/qr-payment", "").replace(/\/$/, ""));
    if (!canManageClient(session, clientId)) {
      return sendJson(res, 403, { message: "РќРµС‚ РґРѕСЃС‚СѓРїР° Рє СЌС‚РѕРјСѓ РєР»РёРµРЅС‚Сѓ" });
    }
    return createQrPayment(req, res, session, clientId);
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/qr-payments/") && url.pathname.endsWith("/status")) {
    const paymentId = decodeURIComponent(url.pathname.replace("/api/qr-payments/", "").replace("/status", "").replace(/\/$/, ""));
    return checkQrPaymentStatus(req, res, session, paymentId);
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/clients/") && url.pathname.endsWith("/terminals")) {
    const clientId = decodeURIComponent(url.pathname.replace("/api/clients/", "").replace("/terminals", "").replace(/\/$/, ""));
    try {
      const refreshValue = String(url.searchParams.get("refresh") || "").toLowerCase();
      const refresh = refreshValue === "1" || refreshValue === "true";
      let client = refresh
        ? await loadClientTerminalsFromVendotek(db, session, clientId, { force: true })
        : loadFastClientDetail(db, session, clientId);
      if (refresh) writeDb(db);
      return sendJson(res, 200, { client, terminals: client.terminals });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/clients/") && url.pathname.endsWith("/transactions")) {
    const clientId = decodeURIComponent(url.pathname.replace("/api/clients/", "").replace("/transactions", "").replace(/\/$/, ""));
    try {
      const range = parseDateRange(url);
      const synced = await fetchClientTransactionsForSelectedRange(db, session, clientId, {
        force: url.searchParams.get("refresh") === "1",
        range
      });
      const datedTransactions = filterTransactionsByDate(synced.transactions, range);
      const transactions = filterTransactionsByTerminal(datedTransactions, {
        terminalId: url.searchParams.get("terminalId"),
        unitId: url.searchParams.get("unitId"),
        serialNumber: url.searchParams.get("serialNumber"),
        tid: url.searchParams.get("tid")
      });
      writeDb(db);
      return sendJson(res, 200, {
        transactions,
        sync: synced.sync,
        report: buildTransactionReport(transactions, range)
      });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/clients/") && url.pathname.endsWith("/report")) {
    const clientId = decodeURIComponent(url.pathname.replace("/api/clients/", "").replace("/report", "").replace(/\/$/, ""));
    try {
      const range = parseDateRange(url);
      const synced = await fetchClientTransactionsForSelectedRange(db, session, clientId, {
        force: url.searchParams.get("refresh") === "1",
        range
      });
      const transactions = filterTransactionsByDate(synced.transactions, range);
      writeDb(db);
      return sendJson(res, 200, {
        transactions: [],
        sync: synced.sync,
        report: buildTransactionReport(transactions, range)
      });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  if (req.method === "POST" && url.pathname.startsWith("/api/clients/") && url.pathname.includes("/terminals/") && url.pathname.endsWith("/disable-payments")) {
    const match = url.pathname.match(/^\/api\/clients\/([^/]+)\/terminals\/([^/]+)\/disable-payments$/);
    if (!match) {
      return sendJson(res, 404, { message: "РњР°СЂС€СЂСѓС‚ API РЅРµ РЅР°Р№РґРµРЅ" });
    }
    const clientId = decodeURIComponent(match[1]);
    const terminalId = decodeURIComponent(match[2]);

    try {
      const result = await disableTerminalPaymentsInVendotek(db, session, clientId, terminalId);
      writeDb(db);
      return sendJson(res, 201, {
        ok: true,
        message: "Р—Р°РґР°С‡Р° РѕС‚РєР»СЋС‡РµРЅРёСЏ РїР»Р°С‚РµР¶РµР№ РѕС‚РїСЂР°РІР»РµРЅР° РІ Vendotek",
        command: result.command
      });
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { message: error.message });
    }
  }

  if (req.method === "PATCH" && url.pathname.startsWith("/api/clients/") && !url.pathname.includes("/terminals/") && url.pathname.endsWith("/billing-mode")) {
    const clientId = decodeURIComponent(url.pathname.replace("/api/clients/", "").replace("/billing-mode", "").replace(/\/$/, ""));
    if (session.role !== "admin") {
      return sendJson(res, 403, { message: "РќРµС‚ РґРѕСЃС‚СѓРїР° Рє СЌС‚РѕРјСѓ РєР»РёРµРЅС‚Сѓ" });
    }

    const body = await collectBody(req);
    try {
      const mode = setClientBillingMode(db, clientId, body.mode);
      ensureLocalClient(db, clientId, body.clientName).billingMode = mode;
      writeDb(db, { immediate: true });
      return sendJson(res, 200, { clientId, mode, rate: BILLING_MODES[mode].price });
    } catch (error) {
      return sendJson(res, 400, { message: error.message });
    }
  }

  if (req.method === "PATCH" && url.pathname.startsWith("/api/clients/") && url.pathname.includes("/terminals/") && url.pathname.endsWith("/billing-mode")) {
    const match = url.pathname.match(/^\/api\/clients\/([^/]+)\/terminals\/([^/]+)\/billing-mode$/);
    if (!match) {
      return sendJson(res, 404, { message: "РњР°СЂС€СЂСѓС‚ API РЅРµ РЅР°Р№РґРµРЅ" });
    }
    const clientId = decodeURIComponent(match[1]);
    const terminalId = decodeURIComponent(match[2]);
    const localClient = db.clients.find(client => client.id === clientId);
    if (!localClient) {
      return sendJson(res, 404, { message: "РљР»РёРµРЅС‚ РЅРµ РЅР°Р№РґРµРЅ" });
    }
    if (session.role !== "admin") {
      return sendJson(res, 403, { message: "РќРµС‚ РґРѕСЃС‚СѓРїР° Рє СЌС‚РѕРјСѓ РєР»РёРµРЅС‚Сѓ" });
    }

    const body = await collectBody(req);
    const mode = body.mode;
    if (!BILLING_MODES[mode]) {
      return sendJson(res, 400, { message: "РќРµРёР·РІРµСЃС‚РЅС‹Р№ С‚РёРї РѕР±СЃР»СѓР¶РёРІР°РЅРёСЏ" });
    }

    const customRate = body.customRate === "" || body.customRate === null || body.customRate === undefined
      ? null
      : Number(body.customRate);
    if (customRate !== null && (!Number.isFinite(customRate) || customRate <= 0)) {
      return sendJson(res, 400, { message: "РЈРєР°Р¶РёС‚Рµ РєРѕСЂСЂРµРєС‚РЅСѓСЋ СЃСѓРјРјСѓ С‚Р°СЂРёС„Р°" });
    }

    const billingKey = getTerminalBillingKey(clientId, terminalId);
    db.terminalBillingModes[billingKey] = mode;
    if (customRate === null) {
      delete db.terminalCustomRates[billingKey];
    } else {
      db.terminalCustomRates[billingKey] = customRate;
    }
    const rate = customRate || BILLING_MODES[mode].price;
    writeDb(db, { immediate: true });
    return sendJson(res, 200, {
      clientId,
      terminalId,
      mode,
      label: BILLING_MODES[mode].label,
      defaultRate: BILLING_MODES[mode].price,
      customRate,
      rate
    });
  }

  return sendJson(res, 404, { message: "РњР°СЂС€СЂСѓС‚ API РЅРµ РЅР°Р№РґРµРЅ" });
}

function serveStatic(req, res, url) {
  if (url.pathname === "/favicon.ico") {
    res.writeHead(204, { "Cache-Control": "public, max-age=86400" });
    return res.end();
  }

  if (req.method === "GET" && url.pathname === "/registration.html") {
    const registrationPath = path.join(PUBLIC_DIR, "registration.html");
    fs.readFile(registrationPath, (error, content) => {
      if (error) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("Файл не найден");
      }
      res.writeHead(200, {
        "Content-Type": mimeTypes[".html"] || "text/html; charset=utf-8",
        "Cache-Control": "no-store"
      });
      return res.end(content);
    });
    return;
  }

  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, requestedPath));
  const indexPath = path.join(PUBLIC_DIR, "index.html");

  if (!isPathInside(PUBLIC_DIR, filePath)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (req.method === "GET" && !path.extname(filePath)) {
        fs.readFile(indexPath, (indexError, indexContent) => {
          if (indexError) {
            res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            return res.end("Р¤Р°Р№Р» РЅРµ РЅР°Р№РґРµРЅ");
          }
          const html = buildInlineIndexHtml(indexContent);
          res.writeHead(200, {
            "Content-Type": mimeTypes[".html"] || "text/html; charset=utf-8",
            "Cache-Control": "no-store"
          });
          return res.end(html);
        });
        return;
      }
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Р¤Р°Р№Р» РЅРµ РЅР°Р№РґРµРЅ");
    }

    const extension = path.extname(filePath);
    const responseContent = extension === ".html" ? buildInlineIndexHtml(content) : content;
    res.writeHead(200, {
      "Content-Type": mimeTypes[extension] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(responseContent);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }
    serveStatic(req, res, url);
  } catch (error) {
    sendJson(res, 500, { message: error.message || "РћС€РёР±РєР° СЃРµСЂРІРµСЂР°" });
  }
});

server.listen(PORT, () => {
  console.log(`Terminal billing service: http://localhost:${PORT}`);
  startQrStatusPolling();
  if (process.env.DISABLE_TERMINAL_AUTOMATION !== "true") {
    startTerminalAutomationPolling();
  }
});

