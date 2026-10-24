const { requestText } = require("./socksHttpClient");

class VendotekClient {
  constructor(options = {}) {
    this.host = (options.host || "https://my.vendotek.com").replace(/\/$/, "");
    this.email = options.email || "";
    this.password = options.password || "";
    this.apiKey = options.apiKey || "";
    this.rootOrg = options.rootOrg || "";
    this.autoGenerateApiKey = Boolean(options.autoGenerateApiKey);
    this.cookies = new Map();
  }

  async fetchClients() {
    await this.ensureAuth();
    const organizations = await this.fetchOrganizations();
    const orgNames = this.resolveOrganizations(organizations);
    const units = await this.fetchUnitsForOrganizations(orgNames);
    return this.groupUnitsByClient(organizations, units);
  }

  async fetchOrganizations() {
    await this.ensureAuth();
    return this.apiGet("/api/v1/org");
  }

  async fetchClientByOrg(orgName) {
    await this.ensureAuth();
    const organizations = await this.fetchOrganizations();
    const units = await this.fetchUnitsForOrganizations([orgName]);
    return this.groupUnitsByClient(organizations, units)[0] || null;
  }

  async fetchVends(orgName, options = {}) {
    await this.ensureAuth();
    const minId = Number(options.minId || 0);
    const restarted = options.restarted === false ? "false" : "true";
    return this.apiGet(`/api/v1/org/${encodeURIComponent(orgName)}/vend/?min-id=${encodeURIComponent(minId)}&restarted=${restarted}`);
  }

  async fetchOrgTransactionsSummary(orgName, options = {}) {
    await this.ensureAuth();
    const from = encodeURIComponent(options.from || "");
    const to = encodeURIComponent(options.to || "");
    return this.apiGet(`/api/v1/org/${encodeURIComponent(orgName)}/transactions-summary?from=${from}&to=${to}`);
  }

  async createUnitCommand(unitId, command) {
    await this.ensureAuth();
    return this.apiPost(`/api/v1/unit/${encodeURIComponent(unitId)}/command`, command);
  }

  async fetchUnitCommandStatus(unitId, commandId) {
    await this.ensureAuth();
    return this.apiGet(`/api/v1/unit/${encodeURIComponent(unitId)}/command/${encodeURIComponent(commandId)}`);
  }

  async updateUnitConfiguration(unitId) {
    const task = {
      type: "update-software",
      qid: "TMSCFG"
    };
    return {
      type: task.type,
      qid: task.qid,
      result: await this.createUnitCommand(unitId, task)
    };
  }

  async disableUnitPayments(unitId) {
    return this.createUnitCommand(unitId, {
      type: "stop-card-acceptance",
      value: {
        schedule: [
          {
            from: "1970-01-01T00:00",
            to: "2038-01-01T00:00"
          }
        ]
      }
    });
  }

  async ensureAuth() {
    if (this.apiKey) return;
    if (!this.email || !this.password) {
      throw new Error("Не указан VENDOTEK_API_KEY или логин/пароль Vendotek");
    }

    try {
      await this.login();
    } catch (error) {
      if (String(error.message || "").includes("Vendotek 403")) {
        throw new Error("Vendotek заблокировал вход по логину/паролю с сервера. Укажите постоянный VENDOTEK_API_KEY в .env");
      }
      throw error;
    }
    const self = await this.tryRequest(() => this.sessionGetJson("/api/self"))
      || await this.tryRequest(() => this.sessionGetJson("/api/user/self"));

    if (self?.api_key) {
      this.apiKey = self.api_key;
      return;
    }

    if (!this.autoGenerateApiKey) {
      return;
    }

    const generated = await this.sessionPostJson("/api/user/self/regenerate-api-key", {});
    if (!generated?.api_key) {
      throw new Error("Vendotek не вернул api_key после генерации");
    }
    this.apiKey = generated.api_key;
  }

  async login() {
    return this.sessionPostJson("/sign-in", {
      email: this.email,
      password: this.password
    });
  }

  async authenticate() {
    const self = await this.login();
    const env = await this.tryRequest(() => this.sessionGetJson("/api/env"));
    return { self, env };
  }

  resolveOrganizations(organizations) {
    if (this.rootOrg) return [this.rootOrg];
    const names = organizations.map(org => org.name).filter(Boolean);
    if (!names.length) {
      throw new Error("Vendotek вернул пустой список организаций");
    }
    return names;
  }

  async fetchUnitsForOrganizations(orgNames) {
    const byId = new Map();
    const queue = [...orgNames];
    const workerLimit = Math.max(1, Number(process.env.VENDOTEK_PARALLEL_REQUESTS || 12));
    const workerCount = Math.min(workerLimit, queue.length);

    async function runWorker(client) {
      while (queue.length) {
        const orgName = queue.shift();
        const units = await client.tryRequest(() =>
          client.apiGet(`/api/v1/org/${encodeURIComponent(orgName)}/unit`)
        );

        for (const unit of units || []) {
          const key = String(unit.unit_id || unit.sn || unit.tid || cryptoSafeId(unit));
          byId.set(key, mergeUnitRecords(byId.get(key), {
            ...unit,
            organization: unit.owned_by || unit.organization || orgName
          }));
        }
      }
    }

    await Promise.all(Array.from({ length: workerCount }, () => runWorker(this)));
    return Array.from(byId.values());
  }

  groupUnitsByClient(organizations, units) {
    const orgByName = new Map(organizations.map(org => [org.name, org]));
    const grouped = new Map();

    for (const unit of units) {
      const orgName = unit.owned_by || unit.organization || "Vendotek";
      const org = orgByName.get(orgName) || {};
      if (!grouped.has(orgName)) {
        const displayName = org.display_name || org.name || orgName;
        grouped.set(orgName, {
          id: orgName,
          name: displayName,
          orgCode: orgName,
          legalName: org.description || "",
          contact: "",
          city: "",
          distributor: org.distributor || "",
          terminals: [],
          payments: []
        });
      }

      const client = grouped.get(orgName);
      const terminal = normalizeTerminal(unit, orgName, client.name);
      client.terminals.push(terminal);
      if (!client.city && terminal.city) client.city = terminal.city;
    }

    return Array.from(grouped.values()).sort((a, b) => a.name.localeCompare(b.name, "ru"));
  }

  async apiGet(path) {
    const headers = this.apiKey
      ? { Authorization: `Bearer ${this.apiKey}` }
      : this.sessionHeaders();

    return this.requestJson(path, {
      headers,
      browserHeaders: false
    });
  }

  async apiPost(path, body) {
    const headers = this.apiKey
      ? { Authorization: `Bearer ${this.apiKey}` }
      : this.sessionHeaders();

    return this.requestJson(path, {
      method: "POST",
      browserHeaders: false,
      headers: {
        ...headers,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });
  }

  async sessionGetJson(path) {
    return this.requestJson(path, {
      headers: this.sessionHeaders()
    });
  }

  async sessionPostJson(path, body) {
    return this.requestJson(path, {
      method: "POST",
      headers: {
        ...this.sessionHeaders(),
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });
  }

  async requestJson(path, options = {}) {
    const url = new URL(path, this.host);
    const timeoutMs = Math.max(1000, Number(process.env.VENDOTEK_REQUEST_TIMEOUT_MS || 30000));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    timeout.unref?.();
    let response;

    try {
      const browserHeaders = options.browserHeaders === false ? {} : {
        Origin: this.host,
        Referer: `${this.host}/`
      };
      response = await requestText(`${this.host}${path}`, {
        redirect: "manual",
        ...options,
        signal: options.signal || controller.signal,
        headers: {
          Accept: "application/json",
          ...browserHeaders,
          "User-Agent": "Mozilla/5.0",
          "X-Requested-With": "XMLHttpRequest",
          ...(options.headers || {})
        }
      }, {
        socksProxy: process.env.VENDOTEK_SOCKS_PROXY || process.env.OUTBOUND_SOCKS_PROXY || "",
        timeoutMs
      });
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error(`Vendotek request timed out after ${timeoutMs}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }

    this.storeCookies(response.headers);

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (location) {
        const redirectUrl = new URL(location, url);
        return this.requestJson(`${redirectUrl.pathname}${redirectUrl.search}`, options);
      }
    }

    const text = await response.text();
    const payload = text ? parseJson(text) : {};
    if (!response.ok) {
      const message = payload?.message || payload?.error || text || response.statusText;
      throw new Error(`Vendotek ${response.status}: ${message}`);
    }
    return payload;
  }

  async tryRequest(factory) {
    try {
      return await factory();
    } catch {
      return null;
    }
  }

  sessionHeaders() {
    const cookie = Array.from(this.cookies.entries())
      .map(([key, value]) => `${key}=${value}`)
      .join("; ");
    return cookie ? { Cookie: cookie } : {};
  }

  storeCookies(headers) {
    const setCookie = headers.getSetCookie ? headers.getSetCookie() : splitSetCookie(headers.get("set-cookie"));
    for (const cookie of setCookie) {
      const [pair] = cookie.split(";");
      const delimiter = pair.indexOf("=");
      if (delimiter > 0) {
        this.cookies.set(pair.slice(0, delimiter), pair.slice(delimiter + 1));
      }
    }
  }
}

function mergeUnitRecords(existing, next) {
  if (!existing) return next;
  const existingModules = flattenModules(existing.modules || []);
  const nextModules = flattenModules(next.modules || []);
  const base = existingModules.length > nextModules.length ? existing : next;
  const extra = base === existing ? next : existing;
  return {
    ...extra,
    ...base,
    modules: base.modules?.length ? base.modules : (extra.modules || []),
    address: base.address || extra.address,
    location_name: base.location_name || extra.location_name,
    city: base.city || extra.city,
    last_seen_at: base.last_seen_at ?? extra.last_seen_at,
    owned_by: base.owned_by || extra.owned_by,
    organization: base.organization || extra.organization
  };
}

function normalizeTerminal(unit, orgName, clientName) {
  const status = normalizeStatus(unit);
  return {
    id: String(unit.unit_id || unit.sn || unit.tid || cryptoSafeId(unit)),
    unitId: unit.unit_id || null,
    serialNumber: unit.sn || "",
    tid: unit.tid || "",
    address: unit.address || unit.location_name || unit.zip || "Адрес не указан",
    city: unit.city || "",
    status,
    rawStatus: status,
    errorTags: getErrorTags(unit),
    errorDetails: getErrorDetails(unit),
    lastSeen: normalizeLastSeen(unit.last_seen_at),
    clientOrg: orgName,
    clientDisplayName: clientName
  };
}

function normalizeStatus(unit) {
  const modules = flattenModules(unit.modules || []);

  const offlineMs = getOfflineMs(unit.last_seen_at);
  const dayMs = 24 * 60 * 60 * 1000;
  const monthMs = 30 * dayMs;
  const isOnline = offlineMs <= getOnlineGraceMs();
  const hasError = modules.some(module => isRealTerminalError(module));
  const hasAcqError = hasAcqMarker(modules);
  if (isOnline) return hasError || hasAcqError ? "error" : "online";
  if (offlineMs >= monthMs) return "offline_stale";
  if (offlineMs > dayMs) return "offline_long";
  return "offline_recent";
}

function getErrorTags(unit) {
  const tags = new Set();
  if (getErrorDetails(unit).length) {
    tags.add("MODULE");
  }
  if (getErrorDetails(unit).some(detail => detail.code === "ACQ")) tags.add("ACQ");
  return [...tags];
}

function getErrorDetails(unit) {
  const modules = flattenModules(unit.modules || []);
  const details = [];
  for (const module of modules) {
    const status = String(module.status || "").trim().toLowerCase();
    const isBadStatus = isRealTerminalError(module);
    const isBadAcq = isAcqModule(module) && Boolean(status && !["ok", "disabled"].includes(status));
    if (!isBadStatus && !isBadAcq) continue;
    const code = normalizeErrorCode(module);
    details.push({
      code,
      status: status || "error",
      text: getModuleErrorText(module, status, code),
      module: module.name || module.id || code,
      changedAt: normalizeModuleChangedAt(module.status_changed_at)
    });
  }
  return uniqueErrorDetails(details);
}

function isRealTerminalError(module) {
  const status = String(module.status || "").trim().toLowerCase();
  if (!["fatal", "error", "warning"].includes(status)) return false;
  if (isTaskModule(module)) return false;
  return true;
}

function normalizeErrorCode(module) {
  if (isAcqModule(module)) return "ACQ";
  return String(module.name || module.id || "MODULE")
    .replace(/^eftvending_/i, "")
    .replace(/^vending_/i, "")
    .trim()
    .toUpperCase() || "MODULE";
}

function getModuleErrorText(module, status, code) {
  const detailText = getModuleDetailsText(module);
  const changedAt = normalizeModuleChangedAt(module.status_changed_at);
  return [
    module.text,
    module.full_name && module.full_name !== module.name ? module.full_name : "",
    detailText,
    changedAt ? `changed: ${changedAt}` : "",
    status || code
  ].filter(Boolean).join(" | ") || code;
}

function getModuleDetailsText(module) {
  const details = Array.isArray(module.details) ? module.details : [];
  return details
    .map(detail => {
      const name = String(detail?.name || "").trim();
      const value = String(detail?.value || "").trim();
      if (!name && !value) return "";
      return name && value ? `${name}: ${value}` : (name || value);
    })
    .filter(Boolean)
    .join("; ");
}

function normalizeModuleChangedAt(value) {
  const timestamp = Number(value || 0);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "";
  return new Date(timestamp * 1000).toISOString();
}

function isTaskModule(module) {
  const moduleValues = [
    module.id,
    module.name,
    module.full_name
  ].map(value => String(value || "").trim().toUpperCase());
  return moduleValues.some(value => value === "TASK" || value.endsWith("_TASK") || value.includes("TASKS"));
}

function uniqueErrorDetails(details) {
  const map = new Map();
  for (const detail of details) {
    const key = `${detail.code}:${detail.status}:${detail.text}`;
    if (!map.has(key)) map.set(key, detail);
  }
  return [...map.values()];
}

function hasAcqMarker(modules) {
  return modules.some(module => {
    if (!isAcqModule(module)) return false;
    const status = String(module.status || "").trim().toLowerCase();
    return Boolean(status && !["ok", "disabled"].includes(status));
  });
}

function isAcqModule(module) {
  const moduleValues = [
    module.id,
    module.name,
    module.full_name
  ].map(value => String(value || "").trim().toUpperCase());
  return moduleValues.includes("ACQ")
    || moduleValues.includes("VENDING_ACQ")
    || moduleValues.includes("ACQUIRING");
}

function getOnlineGraceMs() {
  if (process.env.VENDOTEK_ONLINE_GRACE_MINUTES) {
    return Number(process.env.VENDOTEK_ONLINE_GRACE_MINUTES) * 60 * 1000;
  }
  return Number(process.env.VENDOTEK_ONLINE_GRACE_HOURS || 2) * 60 * 60 * 1000;
}

function getOfflineMs(lastSeenAt) {
  if (lastSeenAt === -1) return 0;
  const value = Number(lastSeenAt || 0);
  if (!Number.isFinite(value) || value <= 0) return Infinity;
  return Date.now() - value * 1000;
}

function normalizeLastSeen(value) {
  if (value === -1) return new Date().toISOString();
  if (Number.isFinite(value)) return new Date(value * 1000).toISOString();
  return new Date().toISOString();
}

function flattenModules(modules) {
  return modules.flatMap(module => [module, ...flattenModules(module.modules || [])]);
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function splitSetCookie(value) {
  if (!value) return [];
  return value.split(/,(?=\s*[^;=]+=[^;]+)/);
}

function cryptoSafeId(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url").slice(0, 16);
}

module.exports = { VendotekClient };
