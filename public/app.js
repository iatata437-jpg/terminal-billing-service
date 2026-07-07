let dashboard = null;
let terminals = [];
let currentUser = null;
let qrStatusTimer = null;
let terminalStatusTimer = null;
let notificationTimer = null;
let terminalStatusRefreshInFlight = false;
let clientTerminalsRefreshInFlight = false;
let clientTransactionsRefreshInFlight = false;
let tasks = [];
let knowledgeBase = { folders: [] };
let activeKnowledgeFolderId = "";
let activeKnowledgeFolderViewId = "";
let activeKnowledgeLessonViewId = "";
let clientTransactionsLoadingClientId = null;
let clientTransactionsRequestSeq = 0;
let clientReportRequestSeq = 0;
let lastClientReportPayload = null;
let activeClientId = null;
let editingClientId = null;
let activeViewerClientId = null;
let activeViewerTerminalId = null;
let activeTerminalTransactionContext = null;
let activeTaskCommentsId = null;
let serviceStatusDialogResolve = null;
let vendotekClientOptions = [];
let dashboardFiltersInitialized = false;
const TERMINAL_STATUS_REFRESH_MS = 20000;
const CLIENT_TERMINAL_VISIBLE_DAYS = 14;
const API_PREFIX = window.location.pathname.startsWith("/terminal/") ? "/terminal" : "";
const appRoutes = {
  dashboardView: "/dashboard",
  tariffDashboardView: "/tariffs-dashboard",
  clientsView: "/clients",
  tasksView: "/tasks",
  knowledgeView: "/knowledge",
  stoppedClientsView: "/stopped-clients",
  terminalsView: "/terminals"
};
const routeViews = Object.fromEntries(Object.entries(appRoutes).map(([viewId, route]) => [route, viewId]));

const statusLabels = {
  online: "\u0412 \u0441\u0435\u0442\u0438",
  error: "\u0421 \u043e\u0448\u0438\u0431\u043a\u043e\u0439",
  offline_recent: "\u041d\u0435 \u0432 \u0441\u0435\u0442\u0438 \u0434\u043e 24\u0447",
  offline_long: "\u041d\u0435 \u0432 \u0441\u0435\u0442\u0438",
  offline_stale: "\u041d\u0435 \u0432 \u0441\u0435\u0442\u0438 > 1 \u043c\u0435\u0441.",
  offline: "\u041e\u0444\u043b\u0430\u0439\u043d",
  maintenance: "\u041e\u0431\u0441\u043b\u0443\u0436\u0438\u0432\u0430\u043d\u0438\u0435"
};

const statusClasses = {
  online: "ok",
  error: "warning",
  offline_recent: "warning",
  offline_long: "danger",
  offline_stale: "muted",
  offline: "danger",
  maintenance: "warning"
};

const modeLabels = {
  rental: "Аренда",
  service: "Обслуживание"
};

const tariffColors = ["#3b82f6", "#22c55e", "#facc15", "#f97316", "#8b5cf6", "#14b8a6", "#ef4444"];
const tariffPlanAverage = 500;

const formatMoney = value => `${Number(value || 0).toLocaleString("ru-RU")} сом`;
const formatDate = value => new Date(value).toLocaleString("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit"
});

const formatDateOnly = date => {
  const value = new Date(date);
  value.setMinutes(value.getMinutes() - value.getTimezoneOffset());
  return value.toISOString().slice(0, 10);
};

const formatMonthOnly = date => {
  const value = new Date(date);
  value.setMinutes(value.getMinutes() - value.getTimezoneOffset());
  return value.toISOString().slice(0, 7);
};

function getMonthDateRange(monthValue) {
  const [year, month] = String(monthValue || "").split("-").map(Number);
  if (!year || !month) return null;
  const from = new Date(year, month - 1, 1);
  const to = new Date(year, month, 0);
  return {
    from: formatDateOnly(from),
    to: formatDateOnly(to),
    title: from.toLocaleDateString("ru-RU", { month: "long", year: "numeric" })
  };
}

const transactionStatusLabels = {
  approved: "Одобрено",
  pending: "В обработке",
  declined: "Отклонено",
  cancelled: "Отмена"
};

const transactionStatusClasses = {
  approved: "ok",
  pending: "warning",
  declined: "danger",
  cancelled: "muted"
};

async function requestJson(url, options = {}) {
  const requestUrl = url.startsWith("/") ? `${API_PREFIX}${url}` : url;
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const response = await fetch(requestUrl, {
    headers: isFormData ? {} : { "Content-Type": "application/json" },
    ...options
  });
  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json() : null;
  if (!isJson) {
    const text = await response.text().catch(() => "");
    const preview = text.replace(/\s+/g, " ").trim().slice(0, 120);
    throw new Error(`API вернул не JSON: ${requestUrl} (${response.status}). ${preview || "Пустой ответ"}`);
  }
  if (!response.ok) {
    if (response.status === 401) {
      dashboard = null;
      terminals = [];
      currentUser = null;
      showLogin();
    }
    throw new Error(payload.message || "Ошибка запроса");
  }
  return payload;
}

async function init() {
  try {
    const payload = await requestJson("/api/auth/me");
    if (!payload.user) {
      showLogin();
      return;
    }
    currentUser = payload.user;
    showApp();
    await loadData(false, true);
    queueBackgroundRefresh();
  } catch {
    showLogin();
  }
}

function showLogin() {
  stopTerminalStatusPolling();
  stopNotificationPolling();
  document.querySelector("#loginScreen").classList.remove("hidden");
  document.querySelectorAll(".app-only").forEach(item => item.classList.add("hidden"));
}

function showApp() {
  document.querySelector("#loginScreen").classList.add("hidden");
  document.querySelectorAll(".app-only").forEach(item => item.classList.remove("hidden"));
  startTerminalStatusPolling();
  startNotificationPolling();
}

async function login(event) {
  event.preventDefault();
  const message = document.querySelector("#loginMessage");
  message.textContent = "Проверяем доступ...";
  message.classList.remove("error");

  try {
    const payload = await requestJson("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: document.querySelector("#loginEmail").value,
        password: document.querySelector("#loginPassword").value
      })
    });
    currentUser = payload.user;
    showApp();
    await loadData(false, true);
    queueBackgroundRefresh();
  } catch (error) {
    message.textContent = error.message;
    message.classList.add("error");
  }
}

async function logout() {
  await requestJson("/api/auth/logout", { method: "POST" });
  stopTerminalStatusPolling();
  stopNotificationPolling();
  dashboard = null;
  terminals = [];
  currentUser = null;
  showLogin();
}

function startNotificationPolling() {
  if (notificationTimer || currentUser?.role !== "admin") return;
  pollNotifications().catch(() => {});
  notificationTimer = setInterval(() => {
    pollNotifications().catch(() => {});
  }, 20000);
}

function stopNotificationPolling() {
  if (!notificationTimer) return;
  clearInterval(notificationTimer);
  notificationTimer = null;
}

async function pollNotifications() {
  if (currentUser?.role !== "admin") return;
  const payload = await requestJson("/api/notifications");
  const notifications = payload.notifications || [];
  if (!notifications.length) return;
  notifications.forEach(showNotificationToast);
  await requestJson("/api/notifications/read", { method: "POST", body: JSON.stringify({}) });
}

function showNotificationToast(notification) {
  const stack = document.querySelector("#notificationStack");
  if (!stack) return;
  const toast = document.createElement("article");
  toast.className = "notification-toast";
  toast.innerHTML = `
    <strong>${escapeHtml(notification.title || "\u0423\u0432\u0435\u0434\u043e\u043c\u043b\u0435\u043d\u0438\u0435")}</strong>
    <p>${escapeHtml(notification.message || "")}</p>
  `;
  stack.append(toast);
  setTimeout(() => toast.remove(), 8000);
}

async function loadData(force = false, fast = false) {
  const params = new URLSearchParams();
  if (force) params.set("refresh", "1");
  if (fast || currentUser?.role === "client") params.set("fast", "1");
  if (currentUser?.role === "admin") {
    const client = document.querySelector("#dashboardClientFilter")?.value || "";
    const region = document.querySelector("#dashboardRegionFilter")?.value || "";
    const status = document.querySelector("#dashboardStatusFilter")?.value || "all";
    if (client) params.set("client", client);
    if (region) params.set("region", region);
    if (status !== "all") params.set("status", status);
  }
  const query = params.toString();
  dashboard = await requestJson(query ? `/api/dashboard?${query}` : "/api/dashboard");
  currentUser = dashboard.user || currentUser;
  terminals = dashboard.terminals || dashboard.clients.flatMap(client =>
    client.terminals.map(terminal => ({ ...terminal, clientId: client.id, clientName: client.name }))
  );
  renderDashboardViews();
  renderTerminals();
  if (!applyCurrentRoute()) {
    if (currentUser?.role === "admin") {
      showView("dashboardView", { replaceRoute: true });
    } else {
      showClientStartView();
    }
  }
}

function normalizeAppPath(pathname = window.location.pathname) {
  const path = API_PREFIX && pathname.startsWith(API_PREFIX)
    ? pathname.slice(API_PREFIX.length) || "/"
    : pathname;
  return path.replace(/\/+$/, "") || "/";
}

function parseRoute(pathname = window.location.pathname) {
  const path = normalizeAppPath(pathname);
  const clientMatch = path.match(/^\/clients\/([^/]+)$/);
  if (clientMatch) {
    return { viewId: "clientDetailView", clientId: decodeURIComponent(clientMatch[1]) };
  }
  return { viewId: routeViews[path] || null, clientId: null };
}

function buildRoute(viewId, options = {}) {
  if (viewId === "clientDetailView" && options.clientId) {
    return `/clients/${encodeURIComponent(options.clientId)}`;
  }
  return appRoutes[viewId] || "/clients";
}

function setRoute(viewId, options = {}) {
  const route = `${API_PREFIX}${buildRoute(viewId, options)}`;
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === route) return;
  const method = options.replace ? "replaceState" : "pushState";
  window.history[method]({ viewId, clientId: options.clientId || null }, "", route);
}

function applyCurrentRoute() {
  if (!dashboard) return false;
  const route = parseRoute();
  if (!route.viewId) return false;
  if (route.viewId === "dashboardView" && currentUser?.role !== "admin") {
    showView("clientsView", { replaceRoute: true });
    return true;
  }
  if (route.viewId === "stoppedClientsView" && currentUser?.role !== "admin") {
    showView("clientsView", { replaceRoute: true });
    return true;
  }
  if (route.viewId === "clientDetailView") {
    if (!route.clientId) return false;
    openClientDetail(route.clientId, { updateRoute: false });
    return true;
  }
  showView(route.viewId, { updateRoute: false });
  return true;
}

function renderClientTables() {
  renderClients();
  renderStoppedClients();
}

function renderDashboardViews() {
  renderDashboard();
  renderTariffDashboard();
  renderClientTables();
}

function getDashboardFilterQuery() {
  const params = new URLSearchParams();
  const client = document.querySelector("#dashboardClientFilter")?.value || "";
  const region = document.querySelector("#dashboardRegionFilter")?.value || "";
  const status = document.querySelector("#dashboardStatusFilter")?.value || "all";
  if (client) params.set("client", client);
  if (region) params.set("region", region);
  if (status !== "all") params.set("status", status);
  return params.toString();
}

function analyticsSummaryToTerminalStats(summary = {}) {
  return {
    total: Number(summary.total || 0),
    online: Number(summary.online || 0),
    error: Number(summary.error || 0),
    offlineRecent: Number(summary.offlineRecent || 0),
    offlineLong: Number(summary.offlineLong || 0),
    offlineStale: Number(summary.offlineStale || 0)
  };
}

function queueBackgroundRefresh() {
  window.setTimeout(() => {
    if (currentUser?.role !== "client") {
      refreshTerminalStatuses();
    }
    refreshActiveClientTerminals();
  }, 0);
}

function showClientStartView() {
  if (currentUser?.role !== "client") return;
  if (dashboard.clients.length === 1 && activeClientId !== dashboard.clients[0].id) {
    openClientDetail(dashboard.clients[0].id);
    return;
  }
  if (!dashboard.clients.length) {
    showView("clientsView");
  }
}

function rebuildTerminalIndex() {
  terminals = dashboard.clients.flatMap(client =>
    (client.terminals || []).map(terminal => ({ ...terminal, clientId: client.id, clientName: client.name }))
  );
}

function updateDashboardClient(client) {
  const index = dashboard.clients.findIndex(item => item.id === client.id);
  if (index !== -1) {
    dashboard.clients[index] = client;
  }
  rebuildTerminalIndex();
}

function applyLocalClientSummary(client, previousId = client?.id) {
  if (!client?.id) return;
  const index = dashboard.clients.findIndex(item => item.id === previousId || item.id === client.id);
  const current = index >= 0 ? dashboard.clients[index] : {};
  const merged = {
    ...current,
    ...client,
    terminals: current.terminals || client.terminals || [],
    payments: current.payments || client.payments || []
  };
  recalculateClientBilling(merged);
  if (index >= 0) {
    dashboard.clients[index] = merged;
  } else {
    dashboard.clients.push(merged);
  }
  if (activeClientId === previousId) {
    activeClientId = merged.id;
    renderClientDetailHeader(merged);
    renderClientProfile(merged);
    renderClientTerminalList(merged);
  }
  recalculateStats();
  renderDashboardViews();
}

function renderClientDetailHeader(client) {
  document.querySelector("#clientDetailTitle").textContent = client.name;
  document.querySelector("#clientDetailMeta").textContent = [
    client.inn ? `\u0418\u041d\u041d ${client.inn}` : "",
    client.tms ? `TMS ${client.tms}` : client.orgCode,
    client.vendotekName ? `\u041b\u041a TMS: ${client.vendotekName}` : "",
    `${client.terminalCount} \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b(\u043e\u0432)`
  ].filter(Boolean).join(" \u00b7 ");
}

function renderClientTerminalList(client) {
  const visibleTerminals = getVisibleClientTerminals(client);
  document.querySelector("#clientTerminalList").innerHTML = visibleTerminals.length
    ? visibleTerminals.map(terminal => renderClientTerminal(client, terminal)).join("")
    : `<div class="empty-state">\u041d\u0435\u0442 \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u043e\u0432 \u0432 \u0441\u0435\u0442\u0438 \u0438\u043b\u0438 \u0441 \u0430\u043a\u0442\u0438\u0432\u043d\u043e\u0441\u0442\u044c\u044e \u0434\u043e 14 \u0434\u043d\u0435\u0439</div>`;
}

async function refreshTerminalStatuses() {
  if (!currentUser || !dashboard || terminalStatusRefreshInFlight) return;
  if (currentUser.role === "client") return;
  terminalStatusRefreshInFlight = true;
  try {
    const payload = await requestJson(`/api/dashboard-analytics?refresh=1&${getDashboardFilterQuery()}`);
    if (payload.analytics) {
      dashboard.analytics = payload.analytics;
      dashboard.terminalStats = analyticsSummaryToTerminalStats(payload.analytics.summary);
    }
    if (payload.analytics?.sync) {
      dashboard.sync = {
        ok: payload.analytics.sync.ok,
        source: "vendotek",
        message: `Статусы терминалов обновлены: ${new Date(payload.analytics.generatedAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}. Vendotek: ${payload.analytics.summary.total} терминал(ов).`
      };
    }
    renderDashboard();
    renderTerminals();
  } catch (error) {
    if (dashboard?.sync) {
      dashboard.sync = { ok: false, message: error.message };
      renderDashboard();
    }
  } finally {
    terminalStatusRefreshInFlight = false;
  }
}

function startTerminalStatusPolling() {
  if (terminalStatusTimer) return;
  terminalStatusTimer = setInterval(() => {
    refreshTerminalStatuses();
    refreshActiveClientTerminals();
    refreshActiveClientTransactions();
  }, TERMINAL_STATUS_REFRESH_MS);
}

function stopTerminalStatusPolling() {
  if (terminalStatusTimer) {
    clearInterval(terminalStatusTimer);
    terminalStatusTimer = null;
  }
  terminalStatusRefreshInFlight = false;
  clientTerminalsRefreshInFlight = false;
  clientTransactionsRefreshInFlight = false;
}

function renderDashboard() {
  const terminalStats = getTerminalStats();
  document.body.classList.toggle("client-role", currentUser?.role === "client");
  document.querySelector("#addClientButton").classList.toggle("hidden", currentUser?.role !== "admin");
  document.querySelector("#servicePrice").textContent = `аренда ${formatMoney(dashboard.rates.rental.price)}, обслуживание ${formatMoney(dashboard.rates.service.price)}`;
  document.querySelector("#period").textContent = dashboard.period;
  document.querySelector("#syncStatus").textContent = dashboard.sync?.message || "";
  document.querySelector("#syncStatus").classList.toggle("sync-status--warning", Boolean(dashboard.sync?.warning));
  document.querySelector("#syncStatus").classList.toggle("sync-status--error", dashboard.sync && !dashboard.sync.ok && !dashboard.sync.warning);
  document.querySelector("#syncStatus").classList.toggle("hidden", currentUser?.role === "client");
  document.querySelector("#userPill").textContent = currentUser?.role === "admin"
    ? `Админ: ${currentUser.email}`
    : `Клиент: ${currentUser.organization?.displayName || currentUser.email}`;

  document.querySelector("#metrics").innerHTML = `
    <article class="metric metric-chart dashboard-availability-card">
      <h3>Общая доступность сети</h3>
      <div class="availability-card-body">
        ${renderTerminalDonut(terminalStats)}
        <div class="terminal-chart-info">
          <span>Доступность сети</span>
          <strong>${terminalStats.onlinePercent}%</strong>
          <p>${terminalStats.online} / ${terminalStats.total} терминалов</p>
          <div class="terminal-legend">
            ${terminalStats.segments.map(segment => `
              <span><i style="background: ${segment.color}"></i>${segment.shortLabel}: ${segment.value} (${segment.percent}%)</span>
            `).join("")}
          </div>
        </div>
      </div>
    </article>
  `;
  renderDashboardFilterOptions();
  renderAvailability7Days();
  renderAvailabilityIntraday();
  renderStatusAnalytics();
  renderTopClientsDashboard();
}

function getTariffLabel(mode, rate, isCustom = false) {
  const safeRate = Number(rate || 0);
  if (!safeRate) return "Без тарифа";
  if (isCustom) return `Своя сумма ${formatMoney(safeRate)}`;
  return modeLabels[mode] || `Тариф ${formatMoney(safeRate)}`;
}

function getTariffRows() {
  const rows = [];
  (dashboard?.clients || [])
    .filter(client => !client.serviceStopped)
    .forEach(client => {
      const terminals = client.terminals || [];
      if (terminals.length) {
        terminals.forEach(terminal => {
          const rate = Number(terminal.rate || terminal.customRate || 0);
          const mode = terminal.billingMode || (rate === Number(dashboard.rates?.service?.price) ? "service" : "rental");
          const isCustom = Boolean(terminal.customRate);
          const label = getTariffLabel(mode, rate, isCustom);
          rows.push({
            key: rate > 0 ? `${mode}-${rate}-${isCustom ? "custom" : "base"}` : "none",
            mode,
            label,
            clientId: client.id,
            clientName: client.name,
            region: client.city || terminal.city || "Адрес не указан",
            terminalName: terminal.unitId || terminal.id || terminal.serialNumber || "Терминал",
            serialNumber: terminal.serialNumber || terminal.tid || terminal.id || "",
            rate,
            amount: rate,
            count: 1,
            assigned: rate > 0
          });
        });
        return;
      }

      const rentalCount = Number(client.rentalTerminals || 0);
      const serviceCount = Number(client.serviceTerminals || 0);
      const terminalCount = Number(client.terminalCount || 0);
      const rentalRate = Number(dashboard.rates?.rental?.price || 1200);
      const serviceRate = Number(dashboard.rates?.service?.price || 450);
      if (rentalCount) {
        rows.push({
          key: `rental-${rentalRate}-base`,
          mode: "rental",
          label: "Аренда",
          clientId: client.id,
          clientName: client.name,
          region: client.city || "Адрес не указан",
          terminalName: `${rentalCount} терминал(ов)`,
          serialNumber: "",
          rate: rentalRate,
          amount: rentalRate * rentalCount,
          count: rentalCount,
          assigned: true
        });
      }
      if (serviceCount) {
        rows.push({
          key: `service-${serviceRate}-base`,
          mode: "service",
          label: "Обслуживание",
          clientId: client.id,
          clientName: client.name,
          region: client.city || "Адрес не указан",
          terminalName: `${serviceCount} терминал(ов)`,
          serialNumber: "",
          rate: serviceRate,
          amount: serviceRate * serviceCount,
          count: serviceCount,
          assigned: true
        });
      }
      const withoutTariff = Math.max(0, terminalCount - rentalCount - serviceCount);
      if (withoutTariff) {
        rows.push({
          key: "none",
          mode: "none",
          label: "Без тарифа",
          clientId: client.id,
          clientName: client.name,
          region: client.city || "Адрес не указан",
          terminalName: `${withoutTariff} терминал(ов)`,
          serialNumber: "",
          rate: 0,
          amount: 0,
          count: withoutTariff,
          assigned: false
        });
      }
    });
  return rows;
}

function getFilteredTariffRows() {
  const selectedClient = document.querySelector("#tariffClientFilter")?.value || "";
  const selectedPlan = document.querySelector("#tariffPlanFilter")?.value || "";
  const selectedCost = document.querySelector("#tariffCostFilter")?.value || "";
  return getTariffRows().filter(row => {
    if (selectedClient && row.clientId !== selectedClient) return false;
    if (selectedPlan && row.key !== selectedPlan) return false;
    if (selectedCost && getTariffCostRange(row.rate).key !== selectedCost) return false;
    return true;
  });
}

function getTariffRowsForFilterOptions() {
  const selectedClient = document.querySelector("#tariffClientFilter")?.value || "";
  const selectedCost = document.querySelector("#tariffCostFilter")?.value || "";
  return getTariffRows().filter(row => {
    if (selectedClient && row.clientId !== selectedClient) return false;
    if (selectedCost && getTariffCostRange(row.rate).key !== selectedCost) return false;
    return true;
  });
}

function groupTariffRows(rows) {
  const map = new Map();
  rows.forEach(row => {
    if (!map.has(row.key)) {
      map.set(row.key, { key: row.key, label: row.label, mode: row.mode, rate: row.rate, count: 0, amount: 0, rows: [] });
    }
    const item = map.get(row.key);
    item.count += Number(row.count || 0);
    item.amount += Number(row.amount || 0);
    item.rows.push(row);
  });
  return [...map.values()].sort((a, b) => b.count - a.count);
}

function getTariffCostRange(rate) {
  const value = Number(rate || 0);
  if (!value) return { key: "none", label: "Без тарифа" };
  if (value < 300) return { key: "lt300", label: "До 300 сом" };
  if (value < 400) return { key: "300-400", label: "300 - 400 сом" };
  if (value < 500) return { key: "400-500", label: "400 - 500 сом" };
  if (value < 600) return { key: "500-600", label: "500 - 600 сом" };
  return { key: "gt600", label: "Более 600 сом" };
}

function getTariffColor(index) {
  return tariffColors[index % tariffColors.length];
}

function renderTariffDashboard() {
  const view = document.querySelector("#tariffDashboardView");
  if (!view || !dashboard) return;
  const rows = getFilteredTariffRows();
  const groups = groupTariffRows(rows);
  const period = getTariffPeriodSettings();
  const totalTerminals = rows.reduce((sum, row) => sum + Number(row.count || 0), 0);
  const assignedTerminals = rows.filter(row => row.assigned).reduce((sum, row) => sum + Number(row.count || 0), 0);
  const noTariff = Math.max(0, totalTerminals - assignedTerminals);
  const monthlyAmount = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const periodAmount = Math.round(monthlyAmount * period.multiplier);
  const actualAverage = totalTerminals ? Math.round(monthlyAmount / totalTerminals) : 0;
  const deviation = actualAverage - tariffPlanAverage;
  const deviationPercent = tariffPlanAverage ? Math.round((deviation / tariffPlanAverage) * 1000) / 10 : 0;

  renderTariffFilterOptions(groupTariffRows(getTariffRowsForFilterOptions()));
  document.querySelector("#tariffKpis").innerHTML = `
    ${renderTariffKpi("Всего тарифов", groups.filter(group => group.count > 0).length, "тарифных плана")}
    ${renderTariffKpi("Всего терминалов", totalTerminals, "100% от выборки")}
    ${renderTariffKpi("Назначено тарифов", assignedTerminals, `${percentOf(assignedTerminals, totalTerminals)}% от сети`, "ok")}
    ${renderTariffKpi("Без тарифа", noTariff, `${percentOf(noTariff, totalTerminals)}% от сети`, noTariff ? "warning" : "ok")}
    ${renderTariffKpi(`Изменений ${period.shortLabel}`, getTariffChangesForPeriod(period).length, "история изменений")}
    ${renderTariffKpi(`Начислено ${period.shortLabel}`, formatMoney(periodAmount), "по текущим тарифам", "ok")}
    ${renderTariffKpi("Средняя стоимость", formatMoney(actualAverage), `План: ${formatMoney(tariffPlanAverage)}`, deviation >= 0 ? "ok" : "warning")}
    ${renderTariffKpi("Отклонение", `${deviation >= 0 ? "+" : ""}${formatMoney(deviation)}`, `${deviationPercent >= 0 ? "+" : ""}${deviationPercent}% к плану`, deviation >= 0 ? "ok" : "danger")}
  `;
  renderTariffDistribution(groups, totalTerminals);
  renderTariffCharges(groups, periodAmount, period);
  renderTariffAverage(rows, totalTerminals);
  renderTariffDynamics(groups, period);
  renderTariffCostRanges(rows, totalTerminals);
  renderTariffChangeBars(period);
  renderTariffTopClients(rows, totalTerminals, period);
  renderTariffRecentChanges(period);
  renderTariffDocuments();
}

function getTariffPeriodSettings() {
  const value = document.querySelector("#tariffPeriodFilter")?.value || "30d";
  const settings = {
    "7d": { value, days: 7, multiplier: 7 / 30, points: 7, shortLabel: "за 7 дней", title: "Последние 7 дней" },
    "30d": { value, days: 30, multiplier: 1, points: 30, shortLabel: "за 30 дней", title: "Последние 30 дней" },
    "12m": { value, days: 365, multiplier: 12, points: 12, shortLabel: "за 12 месяцев", title: "Последние 12 месяцев" }
  };
  return settings[value] || settings["30d"];
}

function renderTariffKpi(title, value, subtitle, tone = "") {
  return `
    <article class="tariff-kpi ${tone ? `tariff-kpi--${tone}` : ""}">
      <span>${escapeHtml(title)}</span>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(subtitle)}</small>
    </article>
  `;
}

function renderTariffFilterOptions(groups) {
  const clientSelect = document.querySelector("#tariffClientFilter");
  const planSelect = document.querySelector("#tariffPlanFilter");
  const costSelect = document.querySelector("#tariffCostFilter");
  if (!clientSelect || !planSelect || !costSelect) return;
  const selectedClient = clientSelect.value;
  const selectedPlan = planSelect.value;
  const selectedCost = costSelect.value;
  const clients = (dashboard.clients || []).filter(client => !client.serviceStopped);
  clientSelect.innerHTML = `<option value="">Все клиенты</option>${clients.map(client => `
    <option value="${escapeAttr(client.id)}">${escapeHtml(client.name)}${client.tms ? ` (${escapeHtml(client.tms)})` : ""}</option>
  `).join("")}`;
  planSelect.innerHTML = `<option value="">Все тарифы</option>${groups.map(group => `
    <option value="${escapeAttr(group.key)}">${escapeHtml(group.label)} (${group.count})</option>
  `).join("")}`;
  const ranges = [
    { key: "lt300", label: "До 300 сом" },
    { key: "300-400", label: "300 - 400 сом" },
    { key: "400-500", label: "400 - 500 сом" },
    { key: "500-600", label: "500 - 600 сом" },
    { key: "gt600", label: "Более 600 сом" },
    { key: "none", label: "Без тарифа" }
  ];
  costSelect.innerHTML = `<option value="">Все стоимости</option>${ranges.map(range => `
    <option value="${escapeAttr(range.key)}">${escapeHtml(range.label)}</option>
  `).join("")}`;
  clientSelect.value = selectedClient;
  planSelect.value = selectedPlan;
  costSelect.value = selectedCost;
  syncTariffCustomSelects();
}

function syncTariffCustomSelects() {
  [
    "#tariffClientFilter",
    "#tariffPlanFilter",
    "#tariffCostFilter",
    "#tariffPeriodFilter"
  ].forEach(selector => syncCustomSelect(document.querySelector(selector)));
}

function percentOf(value, total) {
  return total ? Math.round((Number(value || 0) / Number(total || 0)) * 1000) / 10 : 0;
}

function renderTariffDonut(segments, center, subtext = "") {
  let start = 0;
  const total = segments.reduce((sum, segment) => sum + Number(segment.value || 0), 0);
  const gradient = segments
    .filter(segment => segment.value > 0)
    .map(segment => {
      const size = total ? (segment.value / total) * 100 : 0;
      const part = `${segment.color} ${start.toFixed(2)}% ${(start + size).toFixed(2)}%`;
      start += size;
      return part;
    }).join(", ");
  return `
    <div class="tariff-donut" style="background: conic-gradient(${gradient || "#e5edf4 0 100%"});">
      <div>
        <strong>${escapeHtml(center)}</strong>
        ${subtext ? `<span>${escapeHtml(subtext)}</span>` : ""}
      </div>
    </div>
  `;
}

function renderTariffLegend(segments, total, mode = "count") {
  return `
    <div class="tariff-legend">
      ${segments.map(segment => `
        <button type="button" data-tariff-list="${escapeAttr(segment.key)}">
          <i style="background:${escapeAttr(segment.color)}"></i>
          <span>${escapeHtml(segment.label)}</span>
          <strong>${mode === "money" ? formatMoney(segment.value) : segment.value}</strong>
          <em>${percentOf(segment.value, total)}%</em>
        </button>
      `).join("") || `<p class="empty-state">Нет данных</p>`}
    </div>
  `;
}

function renderTariffDistribution(groups, total) {
  const segments = groups.map((group, index) => ({ ...group, value: group.count, color: getTariffColor(index) }));
  const panel = document.querySelector("#tariffDistributionPanel");
  if (!panel) return;
  panel.innerHTML = `
    <div class="dashboard-panel-head">
      <div><h3>Распределение терминалов по тарифам</h3><p>Количество терминалов в каждом тарифном плане</p></div>
    </div>
    <div class="tariff-chart-layout">
      ${renderTariffDonut(segments, total, "терминала")}
      ${renderTariffLegend(segments, total)}
    </div>
  `;
}

function renderTariffCharges(groups, totalAmount, period = getTariffPeriodSettings()) {
  const segments = groups.map((group, index) => ({
    ...group,
    value: Math.round(group.amount * period.multiplier),
    color: getTariffColor(index)
  }));
  const panel = document.querySelector("#tariffChargesPanel");
  if (!panel) return;
  panel.innerHTML = `
    <div class="dashboard-panel-head">
      <div><h3>Начисления по тарифам</h3><p>Доля тарифов в сумме ${period.shortLabel}</p></div>
    </div>
    <div class="tariff-chart-layout">
      ${renderTariffDonut(segments, formatMoney(totalAmount))}
      ${renderTariffLegend(segments, totalAmount, "money")}
    </div>
  `;
}

function renderTariffAverage(rows, total) {
  const below = rows.filter(row => row.rate > 0 && row.rate < tariffPlanAverage).reduce((sum, row) => sum + row.count, 0);
  const above = rows.filter(row => row.rate >= tariffPlanAverage).reduce((sum, row) => sum + row.count, 0);
  const segments = [
    { key: "below-average", label: "Ниже плановой", value: below, color: "#3b82f6" },
    { key: "above-average", label: "Выше плановой", value: above, color: "#22c55e" }
  ];
  const panel = document.querySelector("#tariffAveragePanel");
  if (!panel) return;
  panel.innerHTML = `
    <div class="dashboard-panel-head">
      <div><h3>Терминалы выше/ниже средней стоимости</h3><p>Плановая средняя: ${formatMoney(tariffPlanAverage)}</p></div>
    </div>
    <div class="tariff-chart-layout">
      ${renderTariffDonut(segments, total, "терминала")}
      ${renderTariffLegend(segments, total)}
    </div>
  `;
}

function renderTariffDynamics(groups, period = getTariffPeriodSettings()) {
  const panel = document.querySelector("#tariffDynamicsPanel");
  if (!panel) return;
  const pointsCount = period.value === "12m" ? 12 : Math.min(period.points, 14);
  const days = Array.from({ length: pointsCount }, (_, index) => {
    const date = new Date();
    if (period.value === "12m") {
      date.setMonth(date.getMonth() - (pointsCount - 1 - index));
      return { label: date.toLocaleDateString("ru-RU", { month: "short" }) };
    }
    date.setDate(date.getDate() - (pointsCount - 1 - index));
    return { label: date.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" }) };
  });
  const topGroups = groups.slice(0, 3);
  panel.innerHTML = `
    <div class="dashboard-panel-head">
      <div><h3>Динамика количества терминалов по тарифам</h3><p>${period.title}</p></div>
    </div>
    <div class="tariff-line-chart">
      <svg viewBox="0 0 620 260" role="img" aria-label="Динамика тарифов">
        <g class="line-grid">
          <line x1="20" y1="30" x2="600" y2="30"></line>
          <line x1="20" y1="95" x2="600" y2="95"></line>
          <line x1="20" y1="160" x2="600" y2="160"></line>
          <line x1="20" y1="225" x2="600" y2="225"></line>
        </g>
        ${topGroups.map((group, groupIndex) => {
          const max = Math.max(1, ...topGroups.map(item => item.count));
          const y = 225 - (group.count / max) * 185 - groupIndex * 4;
          const step = days.length > 1 ? 580 / (days.length - 1) : 0;
          const points = days.map((day, index) => `${20 + index * step},${Math.max(28, y).toFixed(1)}`).join(" ");
          return `<polyline points="${points}" fill="none" stroke="${getTariffColor(groupIndex)}" stroke-width="4" stroke-linecap="round"></polyline>`;
        }).join("")}
        ${days.map((day, index) => {
          const step = days.length > 1 ? 580 / (days.length - 1) : 0;
          return `<text x="${20 + index * step}" y="252" text-anchor="middle" font-size="11" fill="#64748b">${escapeHtml(day.label)}</text>`;
        }).join("")}
      </svg>
      <div class="tariff-line-legend">
        ${topGroups.map((group, index) => `<span><i style="background:${getTariffColor(index)}"></i>${escapeHtml(group.label)}</span>`).join("")}
      </div>
    </div>
  `;
}

function renderTariffCostRanges(rows, total) {
  const ranges = [
    { key: "lt300", label: "До 300 сом", count: 0 },
    { key: "300-400", label: "300 - 400 сом", count: 0 },
    { key: "400-500", label: "400 - 500 сом", count: 0 },
    { key: "500-600", label: "500 - 600 сом", count: 0 },
    { key: "gt600", label: "Более 600 сом", count: 0 },
    { key: "none", label: "Без тарифа", count: 0 }
  ];
  rows.forEach(row => {
    const range = getTariffCostRange(row.rate);
    const target = ranges.find(item => item.key === range.key);
    if (target) target.count += row.count;
  });
  const panel = document.querySelector("#tariffCostRangesPanel");
  if (!panel) return;
  panel.innerHTML = `
    <div class="dashboard-panel-head">
      <div><h3>Распределение по диапазонам стоимости</h3><p>Стоимость обслуживания одного терминала</p></div>
    </div>
    <div class="horizontal-bars">
      ${ranges.map(range => `
        <div class="horizontal-bar-row">
          <span>${escapeHtml(range.label)}</span>
          <i><b style="width:${percentOf(range.count, total)}%"></b></i>
          <strong>${range.count}</strong>
          <em>${percentOf(range.count, total)}%</em>
        </div>
      `).join("")}
    </div>
  `;
}

function getTariffChanges() {
  return dashboard.tariffChanges || [];
}

function getTariffChangesForPeriod(period = getTariffPeriodSettings()) {
  const since = new Date();
  since.setDate(since.getDate() - period.days);
  return getTariffChanges().filter(change => Date.parse(change.date || change.createdAt || 0) >= since.getTime());
}

function renderTariffChangeBars(period = getTariffPeriodSettings()) {
  const changes = getTariffChangesForPeriod(period);
  const panel = document.querySelector("#tariffChangesPanel");
  if (!panel) return;
  const pointCount = period.value === "12m" ? 12 : Math.min(period.points, 14);
  const days = Array.from({ length: pointCount }, (_, index) => {
    const date = new Date();
    if (period.value === "12m") {
      date.setMonth(date.getMonth() - (pointCount - 1 - index));
      const monthKey = formatMonthOnly(date);
      return {
        label: date.toLocaleDateString("ru-RU", { month: "short" }),
        count: changes.filter(change => formatMonthOnly(change.date || change.createdAt) === monthKey).length
      };
    }
    date.setDate(date.getDate() - (pointCount - 1 - index));
    const dayKey = formatDateOnly(date);
    return {
      label: date.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" }),
      count: changes.filter(change => formatDateOnly(change.date || change.createdAt) === dayKey).length
    };
  });
  const max = Math.max(1, ...days.map(day => day.count));
  panel.innerHTML = `
    <div class="dashboard-panel-head">
      <div><h3>Изменения тарифов</h3><p>${period.title}</p></div>
    </div>
    <div class="bar-chart tariff-small-bars">
      ${days.map(day => `
        <div class="bar-chart-item">
          <span>${day.count}</span>
          <i style="height:${Math.max(2, (day.count / max) * 100)}%"></i>
          <small>${escapeHtml(day.label)}</small>
        </div>
      `).join("")}
    </div>
  `;
}

function renderTariffTopClients(rows, total, period = getTariffPeriodSettings()) {
  const panel = document.querySelector("#tariffTopClientsPanel");
  if (!panel) return;
  const map = new Map();
  rows.forEach(row => {
    if (!map.has(row.clientId)) {
      map.set(row.clientId, { name: row.clientName, total: 0, amount: 0, tariffs: new Map() });
    }
    const client = map.get(row.clientId);
    client.total += row.count;
    client.amount += Math.round(row.amount * period.multiplier);
    client.tariffs.set(row.label, (client.tariffs.get(row.label) || 0) + row.count);
  });
  const topClients = [...map.values()].sort((a, b) => b.total - a.total).slice(0, 10);
  panel.innerHTML = `
    <div class="dashboard-panel-head">
      <div><h3>ТОП-10 клиентов по начислениям</h3><p>Крупнейшие клиенты ${period.shortLabel}</p></div>
    </div>
    <div class="top-clients-table-wrap">
      <table class="top-clients-table tariff-top-table">
        <thead>
          <tr><th>Клиент</th><th>Терминалов</th><th>Тарифы</th><th>Начислено</th><th>Доля</th></tr>
        </thead>
        <tbody>
          ${topClients.map((client, index) => `
            <tr>
              <td><strong>${index + 1}. ${escapeHtml(client.name)}</strong></td>
              <td>${client.total}</td>
              <td>${[...client.tariffs.entries()].map(([label, count]) => `${escapeHtml(label)}: ${count}`).join("<br>")}</td>
              <td>${formatMoney(client.amount)}</td>
              <td><strong class="availability-value">${percentOf(client.total, total)}%</strong></td>
            </tr>
          `).join("") || `<tr><td colspan="5">Нет данных</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

function renderTariffRecentChanges(period = getTariffPeriodSettings()) {
  const panel = document.querySelector("#tariffRecentChangesPanel");
  if (!panel) return;
  const changes = getTariffChangesForPeriod(period).slice(-8).reverse();
  panel.innerHTML = `
    <div class="dashboard-panel-head">
      <div><h3>Последние изменения тарифов</h3><p>${period.title}</p></div>
    </div>
    <div class="compact-list">
      ${changes.map(change => `
        <div>
          <strong>${escapeHtml(change.terminal || change.terminalId || "Терминал")}</strong>
          <span>${escapeHtml(change.clientName || "")}</span>
          <small>${escapeHtml(change.oldTariff || "—")} → ${escapeHtml(change.newTariff || "—")}</small>
        </div>
      `).join("") || `<div class="empty-state">Изменений тарифов пока нет</div>`}
    </div>
  `;
}

function renderTariffDocuments() {
  const panel = document.querySelector("#tariffDocumentsPanel");
  if (!panel) return;
  const documents = [];
  (dashboard.clients || []).forEach(client => {
    (client.terminals || []).forEach(terminal => {
      (terminal.documents || []).forEach(document => documents.push({ ...document, clientName: client.name, terminalName: terminal.unitId || terminal.id }));
    });
  });
  panel.innerHTML = `
    <div class="dashboard-panel-head">
      <div><h3>Документы по тарифам</h3><p>Документы из карточек терминалов</p></div>
    </div>
    <div class="document-stats">
      <span><strong>${documents.length}</strong>Всего документов</span>
      <span><strong>${documents.filter(document => !document.fileName).length}</strong>Без файла</span>
    </div>
    <div class="compact-list">
      ${documents.slice(0, 5).map(document => `
        <div>
          <strong>${escapeHtml(document.title || document.fileName || "Документ")}</strong>
          <span>${escapeHtml(document.clientName)} · ${escapeHtml(document.terminalName)}</span>
        </div>
      `).join("") || `<div class="empty-state">Документы не добавлены</div>`}
    </div>
  `;
}

function openTariffList(tariffKey) {
  const groups = groupTariffRows(getFilteredTariffRows());
  const group = groups.find(item => item.key === tariffKey);
  if (!group) return;
  let dialog = document.querySelector("#tariffListDialog");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "tariffListDialog";
    dialog.className = "status-list-dialog";
    document.body.appendChild(dialog);
  }
  dialog.innerHTML = `
    <form method="dialog" class="status-list-modal">
      <div class="document-viewer-topbar">
        <div>
          <h2>${escapeHtml(group.label)}</h2>
          <p>${group.count} терминал(ов), начислено ${formatMoney(group.amount)}</p>
        </div>
        <button type="submit" class="viewer-close" aria-label="Close">&times;</button>
      </div>
      <div class="table-wrap status-list-table tariff-list-table">
        <table>
          <thead><tr><th>Клиент</th><th>Регион</th><th>Терминал</th><th>Серийный номер</th><th>Ставка</th><th>Начислено</th></tr></thead>
          <tbody>
            ${group.rows.map(row => `
              <tr>
                <td>${escapeHtml(row.clientName)}</td>
                <td>${escapeHtml(row.region || "")}</td>
                <td>${escapeHtml(row.terminalName || "")}</td>
                <td>${escapeHtml(row.serialNumber || "—")}</td>
                <td>${formatMoney(row.rate)}</td>
                <td>${formatMoney(row.amount)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </form>
  `;
  dialog.showModal();
}

function exportTariffDashboard() {
  const rows = getFilteredTariffRows();
  const period = getTariffPeriodSettings();
  const html = `
    <html><head><meta charset="utf-8"></head><body>
      <h2>Dashboard тарифов терминальной сети</h2>
      <p>Период: ${escapeHtml(period.title)}</p>
      <table border="1">
        <thead><tr><th>Клиент</th><th>Регион</th><th>Терминал</th><th>Серийный номер</th><th>Тариф</th><th>Месячная ставка</th><th>Начислено за период</th></tr></thead>
        <tbody>
          ${rows.map(row => `
            <tr>
              <td>${escapeHtml(row.clientName)}</td>
              <td>${escapeHtml(row.region || "")}</td>
              <td>${escapeHtml(row.terminalName || "")}</td>
              <td>${escapeHtml(row.serialNumber || "")}</td>
              <td>${escapeHtml(row.label)}</td>
              <td>${row.rate}</td>
              <td>${Math.round(row.amount * period.multiplier)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </body></html>
  `;
  const blob = new Blob([`\uFEFF${html}`], { type: "application/vnd.ms-excel;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `Dashboard_tariffs_${period.value}_${formatDateOnly(new Date())}.xls`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 500);
}

async function loadKnowledgeBase() {
  const payload = await requestJson("/api/knowledge");
  knowledgeBase = payload.knowledgeBase || { folders: [] };
  renderKnowledgeBase();
}

function renderKnowledgeBase() {
  const holder = document.querySelector("#knowledgeFolders");
  const stats = document.querySelector("#knowledgeStats");
  if (!holder) return;
  const folders = knowledgeBase.folders || [];
  const lessonCount = folders.reduce((sum, folder) => sum + Number(folder.lessonCount || folder.lessons?.length || 0), 0);
  if (stats) {
    stats.innerHTML = `
      <div><strong>${folders.length}</strong><span>папок</span></div>
      <div><strong>${lessonCount}</strong><span>уроков</span></div>
    `;
  }

  const activeFolder = activeKnowledgeFolderViewId ? findKnowledgeFolderById(activeKnowledgeFolderViewId) : null;
  const activeLesson = activeKnowledgeLessonViewId ? findKnowledgeLessonById(activeKnowledgeLessonViewId) : null;
  if (activeLesson) {
    holder.innerHTML = renderKnowledgeLessonPage(activeLesson.folder, activeLesson.lesson);
    return;
  }
  if (activeFolder) {
    holder.innerHTML = renderKnowledgeFolderPage(activeFolder);
    return;
  }

  if (!folders.length) {
    holder.innerHTML = `
      <article class="knowledge-empty">
        <strong>Пока нет папок</strong>
        <p>Создайте первую папку и добавьте видео-уроки для команды или клиентов.</p>
        ${currentUser?.role === "admin" ? `<button type="button" data-open-knowledge-folder>Добавить папку</button>` : ""}
      </article>
    `;
    return;
  }

  holder.innerHTML = folders.map(folder => `
    <article class="knowledge-folder knowledge-folder--row" style="--folder-color: ${escapeAttr(folder.color || "#1b8377")}">
      <button type="button" class="knowledge-folder__open" data-open-knowledge-folder-view="${escapeAttr(folder.id)}">
        <div>
          <span class="knowledge-folder__mark"></span>
          <h3>${escapeHtml(folder.title)}</h3>
          <p>${escapeHtml(folder.description || "Описание не добавлено")}</p>
        </div>
        <span class="knowledge-folder__count">${Number(folder.lessonCount || folder.lessons?.length || 0)} урок(ов)</span>
      </button>
      <div class="knowledge-folder__actions">
        ${currentUser?.role === "admin" ? `
          <button type="button" data-add-knowledge-lesson="${escapeAttr(folder.id)}">Добавить урок</button>
          <button type="button" class="ghost" data-delete-knowledge-folder="${escapeAttr(folder.id)}">Удалить папку</button>
        ` : ""}
      </div>
    </article>
  `).join("");
}

function findKnowledgeFolderById(folderId) {
  return (knowledgeBase.folders || []).find(folder => folder.id === folderId) || null;
}

function findKnowledgeLessonById(lessonId) {
  for (const folder of knowledgeBase.folders || []) {
    const lesson = (folder.lessons || []).find(item => item.id === lessonId);
    if (lesson) return { folder, lesson };
  }
  return null;
}

function renderKnowledgeFolderPage(folder) {
  const lessons = folder.lessons || [];
  return `
    <section class="knowledge-panel" style="--folder-color: ${escapeAttr(folder.color || "#1b8377")}">
      <div class="knowledge-panel__head">
        <button type="button" class="ghost" data-knowledge-back="folders">Назад к папкам</button>
        <div>
          <span class="knowledge-folder__mark"></span>
          <h3>${escapeHtml(folder.title)}</h3>
          <p>${escapeHtml(folder.description || "Описание не добавлено")}</p>
        </div>
        ${currentUser?.role === "admin" ? `<button type="button" data-add-knowledge-lesson="${escapeAttr(folder.id)}">Добавить урок</button>` : ""}
      </div>
      <div class="knowledge-lesson-list">
        ${lessons.length ? lessons.map(lesson => renderKnowledgeLesson(folder, lesson)).join("") : `
          <div class="knowledge-no-lessons">В папке пока нет уроков</div>
        `}
      </div>
    </section>
  `;
}

function renderKnowledgeLesson(folder, lesson) {
  const source = safeExternalUrl(lesson.sourceUrl) || "#";
  const isEmbed = Boolean(lesson.embedUrl);
  const isUploaded = Boolean(lesson.videoUrl);
  const images = Array.isArray(lesson.images) ? lesson.images : [];
  const hasMedia = isEmbed || isUploaded || source !== "#" || images.length > 0;
  return `
    <article class="knowledge-lesson">
      <div class="knowledge-video ${hasMedia ? "" : "knowledge-video--empty"}">
        ${isEmbed
          ? `<span>Видео-урок</span>`
          : isUploaded
            ? `<span>Видео-файл</span>`
            : source !== "#"
              ? `<span>Внешнее видео</span>`
              : images[0]
                ? `<img src="${API_PREFIX}${escapeAttr(images[0].url)}" alt="${escapeAttr(images[0].fileName || lesson.title)}" loading="lazy" />`
                : `<span>Текстовый урок</span>`}
      </div>
      <div class="knowledge-lesson__body">
        <div>
          <h4>${escapeHtml(lesson.title)}</h4>
          ${lesson.duration ? `<span>${escapeHtml(lesson.duration)}</span>` : ""}
        </div>
        <p>${escapeHtml(lesson.description || "Описание не добавлено")}</p>
        ${images.length ? `
          <div class="knowledge-image-strip">
            ${images.map(image => `
              <a href="${API_PREFIX}${escapeAttr(image.url)}" target="_blank" rel="noopener" title="${escapeAttr(image.fileName || "")}">
                <img src="${API_PREFIX}${escapeAttr(image.url)}" alt="${escapeAttr(image.fileName || lesson.title)}" loading="lazy" />
              </a>
            `).join("")}
          </div>
        ` : ""}
        <div class="knowledge-lesson__meta">
          ${lesson.fileName ? `<span>${escapeHtml(shortFileName(lesson.fileName))}</span>` : source !== "#" ? `<span>Внешний источник</span>` : `<span>${images.length ? `${images.length} фото` : "Без видео"}</span>`}
          <button type="button" class="link-button" data-open-knowledge-lesson="${escapeAttr(lesson.id)}">Открыть урок</button>
          ${currentUser?.role === "admin" ? `<button type="button" class="link-button" data-delete-knowledge-lesson="${escapeAttr(lesson.id)}">Удалить</button>` : ""}
        </div>
      </div>
    </article>
  `;
}

function renderKnowledgeLessonPage(folder, lesson) {
  const source = safeExternalUrl(lesson.sourceUrl) || "#";
  const images = Array.isArray(lesson.images) ? lesson.images : [];
  const media = lesson.embedUrl
    ? `<iframe src="${escapeAttr(lesson.embedUrl)}" title="${escapeAttr(lesson.title)}" allowfullscreen loading="lazy"></iframe>`
    : lesson.videoUrl
      ? `<video src="${API_PREFIX}${escapeAttr(lesson.videoUrl)}" controls preload="metadata"></video>`
      : source !== "#"
        ? `<a class="knowledge-external-video" href="${escapeAttr(source)}" target="_blank" rel="noopener">Открыть видео во внешнем источнике</a>`
        : "";
  return `
    <section class="knowledge-panel knowledge-reader" style="--folder-color: ${escapeAttr(folder.color || "#1b8377")}">
      <div class="knowledge-panel__head">
        <button type="button" class="ghost" data-knowledge-back="folder">Назад к урокам</button>
        <div>
          <span class="knowledge-folder__mark"></span>
          <p class="knowledge-reader__folder">${escapeHtml(folder.title)}</p>
          <h3>${escapeHtml(lesson.title)}</h3>
          ${lesson.duration ? `<p>${escapeHtml(lesson.duration)}</p>` : ""}
        </div>
      </div>
      ${media ? `<div class="knowledge-reader__media">${media}</div>` : ""}
      <div class="knowledge-reader__text">${formatKnowledgeText(lesson.description || "Описание не добавлено")}</div>
      ${images.length ? `
        <div class="knowledge-reader__images">
          ${images.map(image => `
            <a href="${API_PREFIX}${escapeAttr(image.url)}" target="_blank" rel="noopener">
              <img src="${API_PREFIX}${escapeAttr(image.url)}" alt="${escapeAttr(image.fileName || lesson.title)}" loading="lazy" />
            </a>
          `).join("")}
        </div>
      ` : ""}
    </section>
  `;
}

function formatKnowledgeText(value = "") {
  return escapeHtml(value)
    .split(/\n{2,}/)
    .map(part => `<p>${part.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function openKnowledgeFolderDialog() {
  const form = document.querySelector("#knowledgeFolderForm");
  form?.reset();
  document.querySelector("#knowledgeFolderColor").value = "#1b8377";
  document.querySelector("#knowledgeFolderMessage").textContent = "";
  const dialog = document.querySelector("#knowledgeFolderDialog");
  if (typeof dialog?.showModal === "function") dialog.showModal();
  else dialog?.setAttribute("open", "");
}

function closeKnowledgeFolderDialog() {
  const dialog = document.querySelector("#knowledgeFolderDialog");
  if (typeof dialog?.close === "function") dialog.close();
  else dialog?.removeAttribute("open");
}

async function submitKnowledgeFolder(event) {
  event.preventDefault();
  const message = document.querySelector("#knowledgeFolderMessage");
  try {
    const payload = await requestJson("/api/knowledge/folders", {
      method: "POST",
      body: JSON.stringify({
        title: document.querySelector("#knowledgeFolderTitle").value.trim(),
        description: document.querySelector("#knowledgeFolderDescription").value.trim(),
        color: document.querySelector("#knowledgeFolderColor").value
      })
    });
    knowledgeBase = payload.knowledgeBase || knowledgeBase;
    renderKnowledgeBase();
    closeKnowledgeFolderDialog();
  } catch (error) {
    if (message) message.textContent = error.message;
  }
}

function openKnowledgeLessonDialog(folderId) {
  const folder = (knowledgeBase.folders || []).find(item => item.id === folderId);
  if (!folder) return;
  activeKnowledgeFolderId = folderId;
  const form = document.querySelector("#knowledgeLessonForm");
  form?.reset();
  document.querySelector("#knowledgeLessonFolderId").value = folderId;
  document.querySelector("#knowledgeLessonFolderName").textContent = `Папка: ${folder.title}`;
  document.querySelector("#knowledgeLessonMessage").textContent = "";
  const dialog = document.querySelector("#knowledgeLessonDialog");
  if (typeof dialog?.showModal === "function") dialog.showModal();
  else dialog?.setAttribute("open", "");
}

function closeKnowledgeLessonDialog() {
  activeKnowledgeFolderId = "";
  const dialog = document.querySelector("#knowledgeLessonDialog");
  if (typeof dialog?.close === "function") dialog.close();
  else dialog?.removeAttribute("open");
}

async function submitKnowledgeLesson(event) {
  event.preventDefault();
  const folderId = document.querySelector("#knowledgeLessonFolderId").value || activeKnowledgeFolderId;
  const sourceUrl = document.querySelector("#knowledgeLessonSourceUrl").value.trim();
  const files = Array.from(document.querySelector("#knowledgeLessonVideo")?.files || []);
  const video = files[0];
  const images = Array.from(document.querySelector("#knowledgeLessonImages")?.files || []);
  const message = document.querySelector("#knowledgeLessonMessage");
  const payload = new FormData();
  payload.set("title", document.querySelector("#knowledgeLessonTitle").value.trim());
  payload.set("description", document.querySelector("#knowledgeLessonDescription").value.trim());
  payload.set("sourceUrl", sourceUrl);
  payload.set("duration", document.querySelector("#knowledgeLessonDuration").value.trim());
  if (video) payload.append("video", video, video.name);
  for (const image of images) payload.append("images", image, image.name);

  const button = event.target.querySelector("button[type='submit']");
  if (button) {
    button.disabled = true;
    button.textContent = "Сохраняем...";
  }
  try {
    const response = await requestJson(`/api/knowledge/folders/${encodeURIComponent(folderId)}/lessons`, {
      method: "POST",
      body: payload
    });
    knowledgeBase = response.knowledgeBase || knowledgeBase;
    activeKnowledgeFolderViewId = folderId;
    activeKnowledgeLessonViewId = "";
    renderKnowledgeBase();
    closeKnowledgeLessonDialog();
  } catch (error) {
    if (message) message.textContent = error.message;
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "Сохранить урок";
    }
  }
}

async function deleteKnowledgeFolder(folderId) {
  if (!confirm("Удалить папку вместе со всеми уроками?")) return;
  const payload = await requestJson(`/api/knowledge/folders/${encodeURIComponent(folderId)}`, { method: "DELETE" });
  knowledgeBase = payload.knowledgeBase || { folders: [] };
  if (activeKnowledgeFolderViewId === folderId) {
    activeKnowledgeFolderViewId = "";
    activeKnowledgeLessonViewId = "";
  }
  renderKnowledgeBase();
}

async function deleteKnowledgeLesson(lessonId) {
  if (!confirm("Удалить этот урок?")) return;
  const payload = await requestJson(`/api/knowledge/lessons/${encodeURIComponent(lessonId)}`, { method: "DELETE" });
  knowledgeBase = payload.knowledgeBase || { folders: [] };
  if (activeKnowledgeLessonViewId === lessonId) activeKnowledgeLessonViewId = "";
  renderKnowledgeBase();
}

function renderTaskClientOptions() {
  const select = document.querySelector("#taskClient");
  if (!select) return;
  const selected = select.value;
  const clients = (dashboard?.clients || [])
    .filter(client => !client.serviceStopped)
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));
  select.innerHTML = `<option value="">Без привязки к клиенту</option>${clients.map(client => `
    <option value="${escapeAttr(client.id)}">${escapeHtml(client.name)}${client.tms ? ` (${escapeHtml(client.tms)})` : ""}</option>
  `).join("")}`;
  if (selected && clients.some(client => client.id === selected)) select.value = selected;
}

async function loadTasks() {
  const payload = await requestJson("/api/tasks");
  tasks = payload.tasks || [];
  const hint = document.querySelector("#taskIntegrationHint");
  if (hint) {
    hint.textContent = payload.integration?.configured
      ? "Интеграция с Okdesk настроена. Новые задачи будут отправляться автоматически."
      : "Интеграция с Okdesk пока не настроена: задача сохранится локально и будет ожидать отправки.";
  }
  renderTaskClientOptions();
  renderTasks();
}

function openTaskForm() {
  renderTaskClientOptions();
  const dialog = document.querySelector("#taskDialog");
  if (!dialog) return;
  if (typeof dialog.showModal === "function") {
    dialog.showModal();
  } else {
    dialog.setAttribute("open", "");
  }
  document.querySelector("#taskTitle")?.focus();
}

function closeTaskForm() {
  const dialog = document.querySelector("#taskDialog");
  if (!dialog) return;
  if (typeof dialog.close === "function") {
    dialog.close();
  } else {
    dialog.removeAttribute("open");
  }
}

function renderTasks() {
  const table = document.querySelector("#tasksTable");
  if (!table) return;
  const query = (document.querySelector("#taskSearch")?.value || "").trim().toLowerCase();
  const filtered = tasks.filter(task => [
    task.title,
    task.description,
    task.clientName,
    task.terminalRef,
    task.equipmentRef,
    task.comment,
    task.issueType,
    task.externalId,
    task.status
  ].some(value => String(value || "").toLowerCase().includes(query)));

  if (!filtered.length) {
    table.innerHTML = `<tr><td colspan="6"><div class="empty-state">Задач пока нет</div></td></tr>`;
    return;
  }

  table.innerHTML = filtered.map(task => {
    const statusClass = task.status === "sent" ? "ok" : (task.status === "failed" ? "danger" : "warning");
    const statusText = task.status === "sent"
      ? "Отправлена"
      : task.status === "failed"
        ? "Ошибка"
        : "Ожидает отправки";
    return `
      <tr>
        <td>${formatDate(task.createdAt)}</td>
        <td>
          <span class="client-name">${escapeHtml(task.title)}</span>
          <span class="client-meta">${escapeHtml(task.description || "")}</span>
          ${task.comment ? `<span class="client-meta">Комментарий: ${escapeHtml(task.comment)}</span>` : ""}
          ${(task.attachments || []).length ? `<span class="client-meta">Файлы: ${(task.attachments || []).map(file => escapeHtml(file.fileName)).join(", ")}</span>` : ""}
          ${task.externalId ? `<span class="client-meta">Support ID: ${escapeHtml(task.externalId)}</span>` : ""}
          ${task.lastError ? `<span class="client-meta task-error">${escapeHtml(task.lastError)}</span>` : ""}
        </td>
        <td>${escapeHtml(task.clientName || "-")}</td>
        <td>
          <span>${escapeHtml(task.terminalRef || "-")}</span>
          ${task.equipmentRef ? `<span class="client-meta">Оборудование: ${escapeHtml(task.equipmentRef)}</span>` : ""}
        </td>
        <td><span class="badge ${statusClass}">${statusText}</span></td>
        <td>
          ${task.externalId ? `<button type="button" class="ghost" data-task-comments="${escapeAttr(task.id)}">Комментарии</button>` : ""}
          ${task.status !== "sent" ? `<button type="button" class="ghost" data-resend-task="${escapeAttr(task.id)}">Отправить</button>` : ""}
        </td>
      </tr>
    `;
  }).join("");
}

async function submitTask(event) {
  event.preventDefault();
  const title = document.querySelector("#taskTitle").value.trim();
  const description = document.querySelector("#taskDescription").value.trim();
  if (!title || !description) return;

  const files = Array.from(document.querySelector("#taskFiles")?.files || []);
  const oversized = files.find(file => file.size > 75 * 1024 * 1024);
  if (oversized) {
    alert(`Файл "${oversized.name}" больше 75 МБ.`);
    return;
  }

  const payload = new FormData();
  payload.set("title", title);
  payload.set("clientId", document.querySelector("#taskClient").value);
  payload.set("issueType", document.querySelector("#taskIssueType").value);
  payload.set("terminalRef", document.querySelector("#taskTerminal").value.trim());
  payload.set("equipmentRef", document.querySelector("#taskEquipment").value.trim());
  payload.set("description", description);
  payload.set("comment", document.querySelector("#taskComment").value.trim());
  files.forEach(file => payload.append("files", file, file.name));

  const button = event.target.querySelector("button[type='submit']");
  if (button) {
    button.disabled = true;
    button.textContent = "Отправляем...";
  }
  try {
    const response = await requestJson("/api/tasks", {
      method: "POST",
      body: payload
    });
    tasks = response.tasks || [response.task, ...tasks].filter(Boolean);
    event.target.reset();
    renderTaskClientOptions();
    renderTasks();
    closeTaskForm();
  } catch (error) {
    alert(error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "Отправить задачу";
    }
  }
}

async function openTaskComments(taskId) {
  const task = tasks.find(item => item.id === taskId);
  const dialog = document.querySelector("#taskCommentsDialog");
  const title = document.querySelector("#taskCommentsTitle");
  const meta = document.querySelector("#taskCommentsMeta");
  const list = document.querySelector("#taskCommentsList");
  if (!dialog || !list) return;

  activeTaskCommentsId = taskId;
  hideTaskCommentForm(true);
  if (title) title.textContent = task?.title || "Комментарии заявки";
  if (meta) meta.textContent = task?.externalId ? `Support ID: ${task.externalId}` : "";
  list.innerHTML = `<div class="empty-state">Загружаем комментарии из Okdesk...</div>`;
  if (typeof dialog.showModal === "function") {
    dialog.showModal();
  } else {
    dialog.setAttribute("open", "");
  }

  try {
    const payload = await requestJson(`/api/tasks/${encodeURIComponent(taskId)}/comments`);
    renderTaskComments(payload.comments || []);
  } catch (error) {
    list.innerHTML = `<div class="empty-state error">${escapeHtml(error.message)}</div>`;
  }
}

function closeTaskComments() {
  const dialog = document.querySelector("#taskCommentsDialog");
  if (!dialog) return;
  activeTaskCommentsId = null;
  hideTaskCommentForm(true);
  if (typeof dialog.close === "function") {
    dialog.close();
  } else {
    dialog.removeAttribute("open");
  }
}

function renderTaskComments(comments) {
  const list = document.querySelector("#taskCommentsList");
  if (!list) return;
  const count = document.querySelector("#taskCommentsCount");
  if (count) count.textContent = `(${comments.length})`;
  if (!comments.length) {
    list.innerHTML = `<div class="empty-state">Комментариев пока нет</div>`;
    return;
  }

  list.innerHTML = comments.map(comment => `
    <article class="task-comment-card">
      <div class="task-comment-avatar">${escapeHtml(getCommentInitials(comment.authorName))}</div>
      <div class="task-comment-bubble">
      <div class="task-comment-head">
        <div>
          <strong>${escapeHtml(comment.authorName || "Okdesk")}</strong>
          ${comment.authorType ? `<span>${escapeHtml(getCommentAuthorLabel(comment.authorType))}</span>` : ""}
        </div>
        <span>${escapeHtml(formatDate(comment.publishedAt))}</span>
      </div>
      <p>${escapeHtml(comment.contentText || "Без текста")}</p>
      ${(comment.attachments || []).length ? `
        <strong class="task-comment-file-count">${comment.attachments.length} вложенный файл</strong>
        <div class="task-comment-files">
          ${(comment.attachments || []).map(file => `
            ${file.url
              ? `<a href="${escapeAttr(file.url)}" target="_blank" rel="noopener">${renderTaskFileIcon(file.fileName)}<span>${escapeHtml(shortFileName(file.fileName))}</span></a>`
              : `<span>${renderTaskFileIcon(file.fileName)}<span>${escapeHtml(shortFileName(file.fileName))}</span></span>`}
          `).join("")}
        </div>
      ` : ""}
      </div>
    </article>
  `).join("");
}

function showTaskCommentForm() {
  const form = document.querySelector("#taskCommentForm");
  if (!form) return;
  form.classList.remove("hidden");
  document.querySelector("#taskCommentText")?.focus();
}

function hideTaskCommentForm(reset = false) {
  const form = document.querySelector("#taskCommentForm");
  if (!form) return;
  form.classList.add("hidden");
  if (reset) form.reset();
}

async function submitTaskComment(event) {
  event.preventDefault();
  if (!activeTaskCommentsId) return;
  const text = document.querySelector("#taskCommentText")?.value.trim() || "";
  const files = Array.from(document.querySelector("#taskCommentFiles")?.files || []);
  if (!text && !files.length) {
    alert("Напишите комментарий или прикрепите файл");
    return;
  }
  const oversized = files.find(file => file.size > 75 * 1024 * 1024);
  if (oversized) {
    alert(`Файл "${oversized.name}" больше 75 МБ.`);
    return;
  }

  const payload = new FormData();
  payload.set("content", text);
  files.forEach(file => payload.append("files", file, file.name));

  const button = event.target.querySelector("button[type='submit']");
  if (button) {
    button.disabled = true;
    button.textContent = "Отправляем...";
  }
  try {
    const response = await requestJson(`/api/tasks/${encodeURIComponent(activeTaskCommentsId)}/comments`, {
      method: "POST",
      body: payload
    });
    hideTaskCommentForm(true);
    renderTaskComments(response.comments || []);
  } catch (error) {
    alert(error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "Отправить комментарий";
    }
  }
}

function getCommentInitials(name = "") {
  return String(name || "OK")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0] || "")
    .join("")
    .toUpperCase() || "OK";
}

function getCommentAuthorLabel(type = "") {
  const value = String(type || "").toLowerCase();
  if (value === "employee") return "Техническая поддержка";
  if (value === "contact") return "Клиент";
  return type;
}

function shortFileName(name = "") {
  const value = String(name || "Файл");
  return value.length > 18 ? `${value.slice(0, 15)}...` : value;
}

function renderTaskFileIcon(name = "") {
  const ext = String(name).split(".").pop().toLowerCase();
  const label = ext === "xlsx" || ext === "xls" ? "XLS" : ext === "pdf" ? "PDF" : ext === "doc" || ext === "docx" ? "DOC" : "FILE";
  return `<strong class="task-file-icon">${escapeHtml(label)}</strong>`;
}

async function resendTask(taskId) {
  const button = document.querySelector(`[data-resend-task="${CSS.escape(taskId)}"]`);
  if (button) {
    button.disabled = true;
    button.textContent = "Отправляем...";
  }
  try {
    const response = await requestJson(`/api/tasks/${encodeURIComponent(taskId)}/send`, { method: "POST" });
    tasks = response.tasks || tasks.map(task => task.id === response.task?.id ? response.task : task);
    renderTasks();
  } catch (error) {
    alert(error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "Отправить";
    }
  }
}

function getTerminalStats() {
  const source = dashboard.terminalStats || {};
  const total = Number(source.total || 0);
  const online = Number(source.online || 0);
  const error = Number(source.error || 0);
  const offlineRecent = Number(source.offlineRecent || 0);
  const offlineLong = Number(source.offlineLong || 0);
  const offlineStale = Number(source.offlineStale || 0);
  const onlinePercent = total ? Math.round((online / total) * 100) : 0;
  const segments = [
    { shortLabel: "\u0412 \u0441\u0435\u0442\u0438", value: online, color: "#16a34a" },
    { shortLabel: "\u0421 \u043e\u0448\u0438\u0431\u043a\u043e\u0439", value: error, color: "#f97316" },
    { shortLabel: "\u0414\u043e 24\u0447", value: offlineRecent, color: "#facc15" },
    { shortLabel: "\u041d\u0435 \u0432 \u0441\u0435\u0442\u0438", value: offlineLong, color: "#ef4444" },
    { shortLabel: "> 1 \u043c\u0435\u0441.", value: offlineStale, color: "#7f1d1d" }
  ].map(segment => ({
    ...segment,
    percent: total ? Math.round((segment.value / total) * 100) : 0
  }));

  return {
    total,
    online,
    error,
    offlineRecent,
    offlineLong,
    offlineStale,
    onlinePercent,
    segments
  };
}

function getDashboardAnalytics() {
  return dashboard.analytics || {
    summary: { ...getTerminalStats(), available: getTerminalStats().online, availablePercent: getTerminalStats().onlinePercent },
    filters: { clients: [], regions: [], statuses: [] },
    statuses: {},
    topClients: [],
    history: { last7Days: [], line: { samples: [], min: 0, max: 0, current: null, previous: null } },
    generatedAt: new Date().toISOString()
  };
}

function renderDashboardFilterOptions() {
  const analytics = getDashboardAnalytics();
  const clientSelect = document.querySelector("#dashboardClientFilter");
  const regionSelect = document.querySelector("#dashboardRegionFilter");
  const statusSelect = document.querySelector("#dashboardStatusFilter");
  if (!clientSelect || !regionSelect || !statusSelect) return;

  const selectedClient = clientSelect.value;
  const selectedRegion = regionSelect.value;
  const selectedStatus = statusSelect.value || "all";
  clientSelect.innerHTML = `<option value="">Все клиенты</option>${(analytics.filters?.clients || []).map(client => `
    <option value="${escapeAttr(client.name)}">${escapeHtml(client.name)}${client.id ? ` (${escapeHtml(client.id)})` : ""}</option>
  `).join("")}`;
  regionSelect.innerHTML = `<option value="">Все регионы</option>${(analytics.filters?.regions || []).map(region => `
    <option value="${escapeAttr(region)}">${escapeHtml(region)}</option>
  `).join("")}`;
  statusSelect.innerHTML = `<option value="all">Все статусы</option>${(analytics.filters?.statuses || []).map(status => `
    <option value="${escapeAttr(status.key)}">${escapeHtml(status.label)}</option>
  `).join("")}`;
  clientSelect.value = selectedClient;
  regionSelect.value = selectedRegion;
  statusSelect.value = selectedStatus;
  syncDashboardCustomSelects();
}

function getSelectLabel(select) {
  return select.options[select.selectedIndex]?.textContent || select.options[0]?.textContent || "";
}

function closeCustomSelect(root, animated = true) {
  if (!root || !root.classList.contains("is-open")) return;
  const panel = root.querySelector(".custom-select-panel");
  root.classList.remove("is-open");
  root.querySelector(".custom-select-button")?.setAttribute("aria-expanded", "false");
  if (!animated || !panel) return;
  panel.classList.add("is-closing");
  window.setTimeout(() => panel.classList.remove("is-closing"), 170);
}

function closeOtherCustomSelects(activeRoot = null) {
  document.querySelectorAll(".custom-select.is-open").forEach(root => {
    if (root !== activeRoot) closeCustomSelect(root);
  });
}

function syncCustomSelect(select) {
  if (!select) return;
  select.classList.add("native-select-hidden");
  let root = select.nextElementSibling;
  if (!root?.classList?.contains("custom-select")) {
    root = document.createElement("div");
    root.className = "custom-select";
    root.innerHTML = `
      <button type="button" class="custom-select-button" aria-haspopup="listbox" aria-expanded="false">
        <span></span>
        <i aria-hidden="true"></i>
      </button>
      <div class="custom-select-panel" role="listbox"></div>
    `;
    select.insertAdjacentElement("afterend", root);
  }

  const button = root.querySelector(".custom-select-button");
  const label = button.querySelector("span");
  const panel = root.querySelector(".custom-select-panel");
  label.textContent = getSelectLabel(select);
  panel.innerHTML = [...select.options].map(option => `
    <button
      type="button"
      class="custom-select-option${option.value === select.value ? " is-selected" : ""}"
      data-custom-select-value="${escapeAttr(option.value)}"
      role="option"
      aria-selected="${option.value === select.value ? "true" : "false"}"
    >${escapeHtml(option.textContent)}</button>
  `).join("");
}

function syncDashboardCustomSelects() {
  [
    "#dashboardClientFilter",
    "#dashboardRegionFilter",
    "#dashboardStatusFilter",
    "#dashboardRangeFilter"
  ].forEach(selector => syncCustomSelect(document.querySelector(selector)));
}

function toggleCustomSelect(root) {
  if (!root) return;
  const isOpen = root.classList.contains("is-open");
  closeOtherCustomSelects(root);
  root.classList.toggle("is-open", !isOpen);
  root.querySelector(".custom-select-button")?.setAttribute("aria-expanded", String(!isOpen));
  root.querySelector(".custom-select-panel")?.classList.remove("is-closing");
}

function chooseCustomSelectOption(optionButton) {
  const root = optionButton.closest(".custom-select");
  const select = root?.previousElementSibling;
  if (!select) return;
  select.value = optionButton.dataset.customSelectValue || "";
  syncCustomSelect(select);
  closeCustomSelect(root);
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function renderAvailability7Days() {
  const analytics = getDashboardAnalytics();
  const container = document.querySelector("#availability7Days");
  if (!container) return;
  const days = analytics.history?.last7Days || [];
  const max = Math.max(100, ...days.map(day => Number(day.percent || 0)));
  container.innerHTML = `
    <div class="dashboard-panel-head">
      <div>
        <h3>Доступность за последние 7 дней (%)</h3>
        <p>Ежедневная доступность сети терминалов</p>
      </div>
    </div>
    <div class="bar-chart">
      ${days.map(day => {
        const height = Math.max(2, (Number(day.percent || 0) / max) * 100);
        return `
          <div class="bar-chart-item" title="${escapeAttr(day.date)}: ${escapeAttr(day.percent)}%">
            <span>${day.percent ? `${day.percent}%` : "0%"}</span>
            <i style="height:${height}%"></i>
            <small>${escapeHtml(day.label)}</small>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function filterLineSamples(samples, range) {
  const now = Date.now();
  const limits = { "24h": 24 * 60 * 60 * 1000, "7d": 7 * 24 * 60 * 60 * 1000, "30d": 30 * 24 * 60 * 60 * 1000 };
  return (samples || []).filter(sample => now - Date.parse(sample.createdAt || sample.date) <= (limits[range] || limits["24h"]));
}

function renderAvailabilityIntraday() {
  const analytics = getDashboardAnalytics();
  const container = document.querySelector("#availabilityIntraday");
  if (!container) return;
  const range = document.querySelector("#dashboardRangeFilter")?.value || "24h";
  const samples = filterLineSamples(analytics.history?.line?.samples || [], range);
  const current = samples.at(-1) || analytics.history?.line?.current || { available: 0, percent: 0 };
  const previous = samples.at(-2) || analytics.history?.line?.previous || current;
  const values = samples.map(sample => Number(sample.available || 0));
  const daily = range === "24h" ? analytics.history?.line?.daily : null;
  const min = daily ? Number(daily.min || 0) : (values.length ? Math.min(...values) : Number(current.available || 0));
  const max = daily ? Number(daily.max || 0) : (values.length ? Math.max(...values) : Number(current.available || 0));
  const delta = daily
    ? Number(current.available || daily.current || 0) - Number(daily.first || 0)
    : Number(current.available || 0) - Number(previous.available || 0);
  const points = buildLinePoints(samples, 540, 190);
  container.innerHTML = `
    <div class="dashboard-panel-head">
      <div>
        <h3>Изменение доступности в течение дня</h3>
        <p>Автообновление каждые 15 минут, текущий опрос каждые 20 секунд</p>
      </div>
      <span class="last-updated">Обновлено: ${formatDate(analytics.generatedAt || new Date())}</span>
    </div>
    <div class="line-chart">
      <svg viewBox="0 0 560 220" role="img" aria-label="Динамика доступности">
        <g class="line-grid">
          <line x1="10" y1="20" x2="550" y2="20"></line>
          <line x1="10" y1="80" x2="550" y2="80"></line>
          <line x1="10" y1="140" x2="550" y2="140"></line>
          <line x1="10" y1="200" x2="550" y2="200"></line>
        </g>
        <polyline points="${points}" fill="none" stroke="#16a34a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></polyline>
        ${points.split(" ").filter(Boolean).map(point => `<circle cx="${point.split(",")[0]}" cy="${point.split(",")[1]}" r="3" fill="#16a34a"></circle>`).join("")}
      </svg>
    </div>
    <div class="line-kpis">
      <span>Текущее <strong>${Number(current.available || 0)}</strong> <em>${Number(current.percent || 0)}%</em></span>
      <span>Максимум <strong>${max}</strong></span>
      <span>Минимум <strong>${min}</strong></span>
      <span>Изменение <strong class="${delta >= 0 ? "positive" : "negative"}">${delta >= 0 ? "+" : ""}${delta}</strong></span>
    </div>
  `;
}

function buildLinePoints(samples, width, height) {
  if (!samples.length) return "";
  const max = Math.max(1, ...samples.map(sample => Number(sample.available || 0)));
  return samples.map((sample, index) => {
    const x = 10 + (samples.length === 1 ? width : (index / (samples.length - 1)) * width);
    const y = 200 - (Number(sample.available || 0) / max) * height;
    return `${x.toFixed(1)},${Math.max(12, y).toFixed(1)}`;
  }).join(" ");
}

function renderMiniDonut(statusBlock) {
  const percent = Number(statusBlock.percent || 0);
  const color = statusBlock.color || "#16a34a";
  return `
    <div class="mini-donut" style="--value:${percent};--color:${escapeAttr(color)}">
      <span>${percent}%</span>
    </div>
  `;
}

function renderStatusAnalytics() {
  const analytics = getDashboardAnalytics();
  const container = document.querySelector("#statusAnalytics");
  if (!container) return;
  const blocks = Object.values(analytics.statuses || {});
  container.innerHTML = blocks.map(block => `
    <article class="status-analytics-card">
      <div class="status-card-title" style="--status-color:${escapeAttr(block.color)}">
        <div>
          <h3>${escapeHtml(block.label)}</h3>
          <p>${block.count} терминал(ов) (${block.percent}%)</p>
        </div>
      </div>
      <div class="status-card-body">
        ${renderMiniDonut(block)}
        <table>
          <thead><tr><th>Клиент</th><th>Кол-во</th><th>%</th></tr></thead>
          <tbody>
            ${(block.preview || []).map(row => `
              <tr>
                <td>${escapeHtml(row.clientName)}</td>
                <td>${row.count}</td>
                <td>${row.percent}%</td>
              </tr>
            `).join("") || `<tr><td colspan="3">Нет данных</td></tr>`}
          </tbody>
        </table>
      </div>
      <button type="button" class="link-button" data-status-list="${escapeAttr(block.key)}">Показать все (${(block.clients || []).length})</button>
    </article>
  `).join("");
}

function renderTopClientsDashboard() {
  const analytics = getDashboardAnalytics();
  const container = document.querySelector("#topClientsDashboard");
  if (!container) return;
  const statuses = analytics.filters?.statuses || [];
  container.innerHTML = `
    <div class="dashboard-panel-head">
      <div>
        <h3>ТОП-10 клиентов</h3>
        <p>Крупнейшие клиенты по количеству терминалов</p>
      </div>
    </div>
    <div class="top-clients-table-wrap">
      <table class="top-clients-table">
        <thead>
          <tr>
            <th>Клиент</th>
            <th>Всего</th>
            ${statuses.map(status => `<th>${escapeHtml(status.label)}</th>`).join("")}
            <th>Доступность</th>
          </tr>
        </thead>
        <tbody>
          ${(analytics.topClients || []).map(client => `
            <tr>
              <td><strong>${escapeHtml(client.name)}</strong><small>${escapeHtml(client.region || "")}</small></td>
              <td>${client.total}</td>
              ${client.statuses.map(status => `
                <td>
                  <span class="status-pill" style="--status-color:${escapeAttr(status.color)}"></span>
                  ${status.count} <small>${status.percent}%</small>
                </td>
              `).join("")}
              <td><strong class="availability-value">${client.availability}%</strong></td>
            </tr>
          `).join("") || `<tr><td colspan="${statuses.length + 3}">Нет данных</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

function openStatusList(statusKey) {
  const analytics = getDashboardAnalytics();
  const block = analytics.statuses?.[statusKey];
  if (!block) return;
  let dialog = document.querySelector("#statusListDialog");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "statusListDialog";
    dialog.className = "status-list-dialog";
    document.body.appendChild(dialog);
  }
  dialog.innerHTML = `
    <form method="dialog" class="status-list-modal">
      <div class="document-viewer-topbar">
        <div>
          <h2>${escapeHtml(block.label)}</h2>
          <p>${block.count} терминал(ов), ${block.percent}% от выбранной сети</p>
        </div>
        <button type="submit" class="viewer-close" aria-label="Close">&times;</button>
      </div>
      <div class="table-wrap status-list-table">
        <table>
          <thead>
            <tr><th>Клиент</th><th>Регион</th><th>Кол-во</th><th>%</th><th>Серийные номера</th><th>Ошибки</th></tr>
          </thead>
          <tbody>
            ${(block.clients || []).map(row => `
              <tr>
                <td>${escapeHtml(row.clientName)}</td>
                <td>${escapeHtml(row.region || "")}</td>
                <td>${row.count}</td>
                <td>${row.percent}%</td>
                <td>
                  <div class="serial-list">
                    ${(row.serialNumbers || []).map(serial => `<span>${escapeHtml(serial)}</span>`).join("") || "<span>не указан</span>"}
                  </div>
                </td>
                <td>
                  <div class="error-list">
                    ${renderTerminalErrors(row)}
                  </div>
                </td>
              </tr>
            `).join("") || `<tr><td colspan="6">Нет данных</td></tr>`}
          </tbody>
        </table>
      </div>
    </form>
  `;
  dialog.showModal();
}

function renderTerminalErrors(row) {
  const terminalErrors = row.terminalErrors || [];
  if (!terminalErrors.length) return `<span class="muted-text">\u2014</span>`;
  return terminalErrors.map(item => {
    const errors = item.errors?.length ? item.errors : [{ code: "\u041e\u0448\u0438\u0431\u043a\u0430", status: "error", text: "\u041e\u0448\u0438\u0431\u043a\u0430" }];
    return `
      <span class="terminal-error-chip">
        <strong>${escapeHtml(item.serialNumber || "\u043d\u0435 \u0443\u043a\u0430\u0437\u0430\u043d")}</strong>
        ${errors.map(error => `
          <span class="terminal-error-item">
            <em title="${escapeAttr(error.text || error.code)}">
              ${escapeHtml(error.code || "\u041e\u0448\u0438\u0431\u043a\u0430")}${error.status ? `: ${escapeHtml(error.status)}` : ""}
            </em>
            ${renderErrorText(error)}
          </span>
        `).join("")}
      </span>
    `;
  }).join("");
}

function renderErrorText(error) {
  const label = `${error.code || ""}${error.status ? `: ${error.status}` : ""}`.trim();
  const text = String(error.text || "").trim();
  if (!text || text === label || text === error.code) return "";
  return `<small>${escapeHtml(text)}</small>`;
}

function exportDashboardAnalytics() {
  const query = getDashboardFilterQuery();
  window.location.href = `${API_PREFIX}/api/dashboard-analytics/export${query ? `?${query}` : ""}`;
}

function renderTerminalDonut(stats) {
  let offset = 0;
  const segments = stats.segments
    .filter(segment => segment.value > 0)
    .map(segment => {
      const dash = stats.total ? (segment.value / stats.total) * 100 : 0;
      const circle = `
        <circle
          class="terminal-ring-segment"
          cx="100"
          cy="100"
          r="76"
          pathLength="100"
          fill="none"
          stroke="${segment.color}"
          stroke-width="24"
          stroke-dasharray="${dash.toFixed(3)} ${Math.max(0, 100 - dash).toFixed(3)}"
          stroke-dashoffset="${(-offset).toFixed(3)}"
          transform="rotate(-90 100 100)"
          data-tooltip-label="${escapeAttr(segment.shortLabel)}"
          data-tooltip-value="${escapeAttr(segment.value)}"
          data-tooltip-percent="${escapeAttr(segment.percent)}"
          data-tooltip-color="${escapeAttr(segment.color)}"
        ></circle>
      `;
      offset += dash;
      return circle;
    }).join("");

  return `
    <div class="terminal-ring">
      <svg viewBox="0 0 200 200" role="img" aria-label="Статусы терминалов">
        <circle cx="100" cy="100" r="76" fill="none" stroke="#e5edf4" stroke-width="24"></circle>
        ${segments}
      </svg>
      <span>${stats.onlinePercent}%</span>
    </div>
  `;
}

function showChartTooltip(event, segment) {
  let tooltip = document.querySelector("#chartTooltip");
  if (!tooltip) {
    tooltip = document.createElement("div");
    tooltip.id = "chartTooltip";
    tooltip.className = "chart-tooltip";
    document.body.appendChild(tooltip);
  }

  tooltip.innerHTML = `
    <span class="chart-tooltip-dot" style="background: ${escapeAttr(segment.color)}"></span>
    <span>${escapeHtml(segment.label)}</span>
    <strong>${escapeHtml(segment.percent)}%</strong>
    <small>${escapeHtml(segment.value)} терминал(ов)</small>
  `;
  tooltip.classList.add("visible");
  moveChartTooltip(event);
}

function moveChartTooltip(event) {
  const tooltip = document.querySelector("#chartTooltip");
  if (!tooltip) return;

  const padding = 14;
  const rect = tooltip.getBoundingClientRect();
  let left = event.clientX + 16;
  let top = event.clientY - rect.height - 14;

  if (left + rect.width + padding > window.innerWidth) {
    left = event.clientX - rect.width - 16;
  }
  if (top < padding) {
    top = event.clientY + 16;
  }

  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function hideChartTooltip() {
  document.querySelector("#chartTooltip")?.classList.remove("visible");
}

function buildClientSearchHaystack(client) {
  return [
    client.contractNumber,
    client.name,
    client.inn,
    client.ownerPhone,
    client.extraPhone,
    client.tms,
    client.city,
    client.contact
  ].filter(Boolean).join(" ").toLowerCase();
}

function getFilteredClients(stopped, searchSelector) {
  const query = document.querySelector(searchSelector)?.value.trim().toLowerCase() || "";
  return dashboard.clients
    .filter(client => Boolean(client.serviceStopped) === stopped)
    .filter(client => buildClientSearchHaystack(client).includes(query));
}

function renderEmptyClientRows(message) {
  return `
    <tr>
      <td colspan="8"><div class="empty-state">${message}</div></td>
    </tr>
  `;
}

function renderClientMeta(client, stopped) {
  const parts = [
    client.inn ? `ИНН ${client.inn}` : "",
    client.tms ? `TMS ${client.tms}` : client.orgCode,
    client.legalName,
    client.city,
    stopped ? (client.serviceStoppedAt ? `Снят: ${formatDate(client.serviceStoppedAt)}` : "") : client.contact
  ];
  return parts.filter(Boolean).join(" · ");
}

function getClientStatusBadge(client, stopped) {
  if (stopped) {
    return { className: "stopped-dark", text: "Снят с обслуживания" };
  }
  return client.isPaid
    ? { className: "ok", text: "Оплачено" }
    : { className: "danger", text: `Долг ${formatMoney(client.balance)}` };
}

function renderClientRow(client, stopped = false) {
  const meta = renderClientMeta(client, stopped);
  const status = getClientStatusBadge(client, stopped);
  return `
    <tr class="clickable-row ${stopped ? "stopped-client-row" : ""}" data-client-row="${escapeAttr(client.id)}">
      <td><span class="contract-number">${escapeHtml(client.contractNumber || "—")}</span></td>
      <td>
        <span class="client-name">${escapeHtml(client.name)}</span>
        <span class="client-meta">${escapeHtml(meta || (stopped ? "Снят с обслуживания" : "Vendotek"))}</span>
      </td>
      <td>${client.terminalCount}</td>
      <td>${renderModeCell(client)}</td>
      <td>${formatMoney(client.requiredAmount)}</td>
      <td>${formatMoney(client.paidAmount)}</td>
      <td><span class="badge ${status.className}">${status.text}</span></td>
      <td>${renderActions(client)}</td>
    </tr>
  `;
}

function renderClientTable(tableSelector, searchSelector, stopped, emptyMessage) {
  const table = document.querySelector(tableSelector);
  if (!table) return;
  const clients = getFilteredClients(stopped, searchSelector);
  table.innerHTML = clients.length
    ? clients.map(client => renderClientRow(client, stopped)).join("")
    : renderEmptyClientRows(emptyMessage);
}

function renderClients() {
  renderClientTable(
    "#clientsTable",
    "#clientSearch",
    false,
    currentUser?.role === "client"
      ? "Для вашего Vendotek-логина еще не создана карточка в нашей системе. Администратор должен добавить клиента и привязать его к TMS."
      : "Клиенты не найдены"
  );
}

function renderStoppedClients() {
  renderClientTable("#stoppedClientsTable", "#stoppedClientSearch", true, "Снятых клиентов нет");
}

function showView(viewId, options = {}) {
  document.querySelectorAll(".view").forEach(item => item.classList.remove("active"));
  document.querySelector(`#${viewId}`).classList.add("active");
  const titles = {
    dashboardView: "Dashboard доступности системы",
    tariffDashboardView: "Dashboard тарифов терминальной сети",
    clientsView: "Клиентская база",
    tasksView: "Задачи",
    knowledgeView: "База знаний",
    stoppedClientsView: "Снятые клиенты",
    terminalsView: "Статусы терминалов",
    clientDetailView: "Карточка клиента"
  };
  document.querySelector("#pageTitle").textContent = titles[viewId] || "Клиентская база";
  const navView = viewId === "clientDetailView" ? "clients" : viewId.replace(/View$/, "");
  document.querySelectorAll(".nav-button").forEach(button => {
    button.classList.toggle("active", button.dataset.view === navView);
  });
  if (options.updateRoute !== false) {
    setRoute(viewId, {
      clientId: options.clientId,
      replace: options.replaceRoute
    });
  }
  if (viewId === "tasksView") {
    loadTasks().catch(error => {
      const table = document.querySelector("#tasksTable");
      if (table) table.innerHTML = `<tr><td colspan="6"><div class="empty-state error">${escapeHtml(error.message)}</div></td></tr>`;
    });
  }
  if (viewId === "knowledgeView") {
    loadKnowledgeBase().catch(error => {
      const holder = document.querySelector("#knowledgeFolders");
      if (holder) holder.innerHTML = `<div class="empty-state error">${escapeHtml(error.message)}</div>`;
    });
  }
}

function setDefaultTransactionDates() {
  const now = new Date();
  const from = new Date(now);
  from.setDate(from.getDate() - 7);
  for (const [fromId, toId] of [["#transactionFrom", "#transactionTo"]]) {
    const fromInput = document.querySelector(fromId);
    const toInput = document.querySelector(toId);
    if (fromInput && !fromInput.value) fromInput.value = formatDateOnly(from);
    if (toInput && !toInput.value) toInput.value = formatDateOnly(now);
  }
  const reportMonth = document.querySelector("#reportMonth");
  if (reportMonth && !reportMonth.value) reportMonth.value = formatMonthOnly(now);
}

function resetClientFinancePanels() {
  clientTransactionsRequestSeq += 1;
  clientReportRequestSeq += 1;
  lastClientReportPayload = null;
  clientTransactionsRefreshInFlight = false;
  clientTransactionsLoadingClientId = null;
  const summary = document.querySelector("#transactionSummary");
  const table = document.querySelector("#transactionsTable");
  const report = document.querySelector("#reportResult");
  const downloadReportButton = document.querySelector("#downloadReportXls");
  if (summary) summary.innerHTML = "";
  if (table) {
    table.innerHTML = `<tr><td colspan="7"><div class="empty-state">Откройте вкладку транзакций, чтобы загрузить данные клиента</div></td></tr>`;
  }
  if (report) {
    report.innerHTML = `<div class="empty-state">Выберите месяц и сформируйте отчет по этому клиенту</div>`;
  }
  if (downloadReportButton) downloadReportButton.disabled = true;
}

function showClientTab(tabName) {
  document.querySelectorAll("[data-client-tab]").forEach(button => {
    button.classList.toggle("active", button.dataset.clientTab === tabName);
  });
  document.querySelector("#clientTerminalsPanel").classList.toggle("active", tabName === "terminals");
  document.querySelector("#clientTransactionsPanel").classList.toggle("active", tabName === "transactions");
  document.querySelector("#clientReportsPanel").classList.toggle("active", tabName === "reports");

  if (tabName === "transactions") {
    loadClientTransactions(false);
  }
  if (tabName === "reports") {
    buildClientReport(false);
  }
}

function getVisibleClientTerminals(client) {
  return (client.terminals || []).filter(isVisibleClientTerminal);
}

function isVisibleClientTerminal(terminal) {
  if (terminal.status === "online") return true;
  const lastSeenAt = Date.parse(terminal.lastSeen || "");
  if (!Number.isFinite(lastSeenAt)) return false;
  return Date.now() - lastSeenAt <= CLIENT_TERMINAL_VISIBLE_DAYS * 24 * 60 * 60 * 1000;
}

function renderClientProfile(client) {
  const profile = document.querySelector("#clientProfileCard");
  if (!profile) return;

  const statusClass = client.serviceStopped ? "muted" : (client.isPaid ? "ok" : "danger");
  const statusText = client.serviceStopped
    ? "Снят с обслуживания"
    : (client.isPaid ? "Оплачено" : `Долг ${formatMoney(client.balance)}`);
  const vendotekName = client.vendotekName || client.tms || client.orgCode || "Не привязан";
  const phoneMeta = `
    <span>Телефон владельца ИП: <strong>${escapeHtml(client.ownerPhone || "не указан")}</strong></span>
    <span>Доп. номер: <strong>${escapeHtml(client.extraPhone || "не указан")}</strong></span>
  `;
  profile.innerHTML = `
    <div class="client-profile-main">
      <span class="client-profile-label">Карточка клиента</span>
      <h3>${escapeHtml(client.name)}</h3>
      <div class="client-profile-meta">
        <span>Договор: <strong>${escapeHtml(client.contractNumber || "не указан")}</strong></span>
        <span>ИНН: <strong>${escapeHtml(client.inn || "не указан")}</strong></span>
        ${phoneMeta}
        <span>TMS: <strong>${escapeHtml(client.tms || client.orgCode || "не указан")}</strong></span>
        <span>ЛК TMS: <strong>${escapeHtml(vendotekName)}</strong></span>
      </div>
    </div>
    <div class="client-profile-stats">
      <div>
        <span>Терминалов</span>
        <strong>${Number(client.terminalCount || 0)}</strong>
      </div>
      <div>
        <span>К оплате</span>
        <strong>${formatMoney(client.requiredAmount)}</strong>
      </div>
      <div>
        <span>Оплачено</span>
        <strong>${formatMoney(client.paidAmount)}</strong>
      </div>
      <div>
        <span>Статус</span>
        <strong class="badge ${statusClass}">${statusText}</strong>
      </div>
    </div>
  `;
}

async function openClientDetail(clientId, options = {}) {
  const client = dashboard.clients.find(item => item.id === clientId);
  if (!client) return;

  activeClientId = clientId;
  setDefaultTransactionDates();
  resetClientFinancePanels();
  showClientTab("terminals");
  renderClientDetailHeader(client);
  document.querySelector("#clientTerminalList").innerHTML = '<div class="loader">\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043c \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u044b \u0438\u0437 Vendotek...</div>';
  renderClientProfile(client);
  showView("clientDetailView", {
    clientId,
    updateRoute: options.updateRoute !== false,
    replaceRoute: options.replaceRoute
  });

  try {
    const payload = await requestJson(`/api/clients/${encodeURIComponent(clientId)}/terminals`);
    if (activeClientId !== clientId) return;
    const loadedClient = payload.client;
    updateDashboardClient(loadedClient);
    renderClientDetailHeader(loadedClient);
    renderClientProfile(loadedClient);
    renderClientTerminalList(loadedClient);
    recalculateStats();
    renderDashboardViews();
  } catch (error) {
    document.querySelector("#clientTerminalList").innerHTML = `<div class="empty-state error">${escapeHtml(error.message)}</div>`;
  }
}
async function refreshActiveClientTerminals() {
  const requestClientId = activeClientId;
  if (!requestClientId || clientTerminalsRefreshInFlight) return;
  if (document.querySelector("#clientDetailView")?.classList.contains("active") !== true) return;

  clientTerminalsRefreshInFlight = true;
  try {
    const payload = await requestJson(`/api/clients/${encodeURIComponent(requestClientId)}/terminals`);
    if (activeClientId !== requestClientId) return;
    const loadedClient = payload.client;
    updateDashboardClient(loadedClient);
    renderClientDetailHeader(loadedClient);
    renderClientTerminalList(loadedClient);
    recalculateStats();
    renderDashboardViews();
  } catch {
    // Auto-refresh should stay quiet when Vendotek is temporarily unavailable.
  } finally {
    clientTerminalsRefreshInFlight = false;
  }
}
function renderClientTerminal(client, terminal) {
  const documents = terminal.documents || [];
  const serial = terminal.serialNumber || "не указан";
  const tid = terminal.tid || "";
  return `
    <article class="terminal-row" data-terminal-doc="${escapeAttr(terminal.id)}" data-client-id="${escapeAttr(client.id)}">
      <div>
        <div class="terminal-row-head">
          <strong>Терминал ${escapeHtml(terminal.unitId || terminal.id)}</strong>
          <span class="badge ${statusClasses[terminal.status]}">${statusLabels[terminal.status] || terminal.status}</span>
        </div>
        <div class="terminal-fields">
          <span>Серийный номер: <strong>${escapeHtml(serial)}</strong></span>
          ${tid ? `<span>TID: <strong>${escapeHtml(tid)}</strong></span>` : ""}
          <span>ЛК TMS: <strong>${escapeHtml(client.vendotekName || client.tms || client.orgCode || "")}</strong></span>
        </div>
        <p>${escapeHtml([terminal.city, terminal.address].filter(Boolean).join(", "))}</p>
        <span class="client-meta">Последняя активность: ${formatDate(terminal.lastSeen)}</span>
        ${renderTerminalModeCell(client, terminal)}
      </div>
      <div class="documents-block">
        <span class="documents-count">${documents.length} документ(ов)</span>
        ${documents.length ? `
          <div class="document-list">
            ${documents.map(document => renderDocumentLink(document)).join("")}
          </div>
        ` : `<span class="client-meta">Документы не добавлены</span>`}
        <div class="document-actions">
          <button type="button" class="ghost" data-terminal-transactions="${escapeAttr(terminal.id)}" data-client-id="${escapeAttr(client.id)}">Транзакции</button>
          <button type="button" class="ghost" data-view-docs="${escapeAttr(terminal.id)}" data-client-id="${escapeAttr(client.id)}">Просмотр документов</button>
          <button type="button" data-add-doc="${escapeAttr(terminal.id)}" data-client-id="${escapeAttr(client.id)}">Добавить документ</button>
          ${currentUser?.role === "admin" ? `<button type="button" class="ghost danger-button terminal-disable-payments" data-disable-terminal-payments="${escapeAttr(terminal.id)}" data-client-id="${escapeAttr(client.id)}" data-terminal-name="${escapeAttr(terminal.unitId || terminal.id)}">Отключить платежный терминал</button>` : ""}
        </div>
      </div>
    </article>
  `;
}

function renderDocumentLink(document) {
  const label = [document.type, document.title].filter(Boolean).join(": ");
  return `<button type="button" class="document-link" data-doc-id="${escapeAttr(document.id)}">${escapeHtml(label)}</button>`;
}

function findClientTerminal(clientId, terminalId) {
  const client = dashboard?.clients?.find(item => item.id === clientId);
  if (!client) return { client: null, terminal: null };
  const terminal = (client.terminals || []).find(item =>
    item.id === terminalId
    || item.unitId === terminalId
    || item.serialNumber === terminalId
    || item.tid === terminalId
  );
  return { client, terminal };
}

function setDefaultTerminalTransactionDates() {
  const now = new Date();
  const fromInput = document.querySelector("#terminalTransactionFrom");
  const toInput = document.querySelector("#terminalTransactionTo");
  if (fromInput) fromInput.value = formatDateOnly(now);
  if (toInput) toInput.value = formatDateOnly(now);
}

function openTerminalTransactions(clientId, terminalId) {
  const { client, terminal } = findClientTerminal(clientId, terminalId);
  if (!client || !terminal) {
    window.alert("Терминал не найден в карточке клиента");
    return;
  }
  activeTerminalTransactionContext = { clientId, terminal };
  setDefaultTerminalTransactionDates();
  document.querySelector("#terminalTransactionsTitle").textContent = `Транзакции терминала ${terminal.unitId || terminal.id}`;
  document.querySelector("#terminalTransactionsMeta").textContent = [
    client.name,
    terminal.serialNumber ? `серийный ${terminal.serialNumber}` : "",
    terminal.tid ? `TID ${terminal.tid}` : ""
  ].filter(Boolean).join(" · ");
  document.querySelector("#terminalTransactionSummary").innerHTML = "";
  document.querySelector("#terminalTransactionsTable").innerHTML = `<tr><td colspan="7"><div class="empty-state">Выберите даты, затем нажмите "Показать чеки"</div></td></tr>`;
  document.querySelector("#terminalTransactionsDialog").showModal();
}

async function loadTerminalTransactions(force = true) {
  if (!activeTerminalTransactionContext) return;
  const { clientId, terminal } = activeTerminalTransactionContext;
  const from = document.querySelector("#terminalTransactionFrom").value;
  const to = document.querySelector("#terminalTransactionTo").value;
  if (!from || !to) {
    document.querySelector("#terminalTransactionsTable").innerHTML = `<tr><td colspan="7"><div class="empty-state error">Выберите дату начала и окончания</div></td></tr>`;
    return;
  }
  if (new Date(from).getTime() > new Date(to).getTime()) {
    document.querySelector("#terminalTransactionsTable").innerHTML = `<tr><td colspan="7"><div class="empty-state error">Дата начала не может быть позже даты окончания</div></td></tr>`;
    return;
  }

  document.querySelector("#terminalTransactionsTable").innerHTML = `<tr><td colspan="7"><div class="loader">Загружаем чеки терминала из TMS...</div></td></tr>`;
  document.querySelector("#terminalTransactionSummary").innerHTML = "";
  const params = new URLSearchParams({
    from,
    to,
    terminalId: terminal.id || "",
    unitId: terminal.unitId || "",
    serialNumber: terminal.serialNumber || "",
    tid: terminal.tid || ""
  });
  if (force) {
    params.set("refresh", "1");
  }

  try {
    const payload = await requestJson(`/api/clients/${encodeURIComponent(clientId)}/transactions?${params.toString()}`);
    renderTransactionSummary(payload.report, payload.sync, "#terminalTransactionSummary");
    renderTransactions(payload.transactions || [], "#terminalTransactionsTable");
  } catch (error) {
    document.querySelector("#terminalTransactionsTable").innerHTML = `<tr><td colspan="7"><div class="empty-state error">${escapeHtml(error.message)}</div></td></tr>`;
  }
}

async function loadClientTransactions(force = false, silent = false) {
  const requestClientId = activeClientId;
  if (!requestClientId) return;
  if (clientTransactionsRefreshInFlight && clientTransactionsLoadingClientId === requestClientId) return;
  const requestSeq = ++clientTransactionsRequestSeq;
  clientTransactionsRefreshInFlight = true;
  clientTransactionsLoadingClientId = requestClientId;
  setDefaultTransactionDates();
  const from = document.querySelector("#transactionFrom").value;
  const to = document.querySelector("#transactionTo").value;
  if (!silent) {
    document.querySelector("#transactionsTable").innerHTML = `<tr><td colspan="7"><div class="loader">Загружаем транзакции из TMS...</div></td></tr>`;
  }

  try {
    const payload = await requestJson(`/api/clients/${encodeURIComponent(requestClientId)}/transactions?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${force ? "&refresh=1&full=1" : ""}`);
    if (activeClientId !== requestClientId || requestSeq !== clientTransactionsRequestSeq) return;
    renderTransactionSummary(payload.report, payload.sync);
    renderTransactions(payload.transactions || []);
  } catch (error) {
    if (!silent && activeClientId === requestClientId && requestSeq === clientTransactionsRequestSeq) {
      document.querySelector("#transactionsTable").innerHTML = `<tr><td colspan="7"><div class="empty-state error">${escapeHtml(error.message)}</div></td></tr>`;
    }
  } finally {
    if (clientTransactionsLoadingClientId === requestClientId) {
      clientTransactionsRefreshInFlight = false;
      clientTransactionsLoadingClientId = null;
    }
  }
}

function refreshActiveClientTransactions() {
  if (!activeClientId) return;
  if (document.querySelector("#clientTransactionsPanel")?.classList.contains("active") !== true) return;
  loadClientTransactions(false, true);
}

function renderTransactionSummary(report, sync, targetSelector = "#transactionSummary") {
  const totals = report?.totals || {};
  document.querySelector(targetSelector).innerHTML = `
    ${renderTransactionSyncWarning(sync)}
    <article>
      <span>Операций</span>
      <strong>${Number(totals.count || 0)}</strong>
    </article>
    <article>
      <span>Сумма</span>
      <strong>${formatMoney(totals.amount || 0)}</strong>
    </article>
    <article>
      <span>Наличными</span>
      <strong>${formatMoney(totals.cash || 0)}</strong>
    </article>
    <article>
      <span>Безналично</span>
      <strong>${formatMoney(totals.cashless || 0)}</strong>
    </article>
    <article>
      <span>Обновлено</span>
      <strong>${sync?.lastSyncAt ? formatDate(sync.lastSyncAt) : "-"}</strong>
    </article>
  `;
}

function renderTransactionSyncWarning(sync) {
  if (!sync?.maxPagesReached) return "";
  const coverage = sync.coverage || {};
  const coverageText = [coverage.from ? formatDate(coverage.from) : "", coverage.to ? formatDate(coverage.to) : ""]
    .filter(Boolean)
    .join(" - ");
  const actionText = sync.backfillRunning
    ? "\u0414\u043e\u0433\u0440\u0443\u0437\u043a\u0430 \u0434\u043e \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u043e\u0439 \u0434\u0430\u0442\u044b \u0437\u0430\u043f\u0443\u0449\u0435\u043d\u0430 \u0432 \u0444\u043e\u043d\u0435. \u041d\u0430\u0436\u043c\u0438\u0442\u0435 \"\u041f\u043e\u043a\u0430\u0437\u0430\u0442\u044c \u0447\u0435\u043a\u0438\" \u0435\u0449\u0435 \u0440\u0430\u0437 \u0447\u0435\u0440\u0435\u0437 \u043d\u0435\u0441\u043a\u043e\u043b\u044c\u043a\u043e \u043c\u0438\u043d\u0443\u0442."
    : "\u041d\u0430\u0436\u043c\u0438\u0442\u0435 \"\u041f\u043e\u043a\u0430\u0437\u0430\u0442\u044c \u0447\u0435\u043a\u0438\" \u0435\u0449\u0435 \u0440\u0430\u0437, \u0447\u0442\u043e\u0431\u044b \u043f\u0440\u043e\u0434\u043e\u043b\u0436\u0438\u0442\u044c \u0434\u043e\u0433\u0440\u0443\u0437\u043a\u0443.";
  return `
    <div class="sync-status sync-status--warning report-sync-warning">
      \u0412\u044b \u0432\u044b\u0431\u0440\u0430\u043b\u0438 \u043d\u0443\u0436\u043d\u0443\u044e \u0434\u0430\u0442\u0443, \u043d\u043e \u0438\u0441\u0442\u043e\u0440\u0438\u044f \u0447\u0435\u043a\u043e\u0432 Vendotek \u043f\u043e \u044d\u0442\u043e\u043c\u0443 \u043a\u0440\u0443\u043f\u043d\u043e\u043c\u0443 \u043a\u043b\u0438\u0435\u043d\u0442\u0443 \u0435\u0449\u0435 \u043d\u0435 \u0434\u043e\u0433\u0440\u0443\u0436\u0435\u043d\u0430 \u0434\u043e \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u043e\u0433\u043e \u043f\u0435\u0440\u0438\u043e\u0434\u0430${coverageText ? `. \u0421\u0435\u0439\u0447\u0430\u0441 \u0432 \u0431\u0430\u0437\u0435 \u0435\u0441\u0442\u044c \u043f\u0435\u0440\u0438\u043e\u0434: ${escapeHtml(coverageText)}` : ""}. ${escapeHtml(actionText)}
    </div>
  `;
}
function renderTransactions(transactions, targetSelector = "#transactionsTable") {
  const target = document.querySelector(targetSelector);
  if (!target) return;
  if (!transactions.length) {
    target.innerHTML = `<tr><td colspan="7"><div class="empty-state">За выбранный период транзакций нет</div></td></tr>`;
    return;
  }

  target.innerHTML = transactions.map(transaction => {
    const statusClass = transactionStatusClasses[transaction.status] || "muted";
    const statusText = transactionStatusLabels[transaction.status] || transaction.status;
    const method = transaction.method === "cashless" ? "Безналично" : "Наличные";
    const receipt = [transaction.rrn, transaction.invoice, transaction.authId].filter(Boolean).join(" / ");
    return `
      <tr>
        <td>${formatDate(transaction.occurredAt)}</td>
        <td>
          <span class="client-name">${escapeHtml(transaction.terminalName || transaction.unitId)}</span>
          <span class="client-meta">${escapeHtml([transaction.serialNumber, transaction.terminalId].filter(Boolean).join(" · "))}</span>
        </td>
        <td>${escapeHtml(transaction.type || "SALE")}</td>
        <td>${method}</td>
        <td>${formatMoney(transaction.amount)}</td>
        <td><span class="badge ${statusClass}">${escapeHtml(statusText)}</span></td>
        <td>${escapeHtml(receipt || "-")}</td>
      </tr>
    `;
  }).join("");
}

async function buildClientReport(force = false) {
  const requestClientId = activeClientId;
  if (!requestClientId) return;
  const requestSeq = ++clientReportRequestSeq;
  setDefaultTransactionDates();
  const monthInput = document.querySelector("#reportMonth");
  const month = monthInput?.value || formatMonthOnly(new Date());
  const range = getMonthDateRange(month);
  const downloadReportButton = document.querySelector("#downloadReportXls");
  if (!range) {
    document.querySelector("#reportResult").innerHTML = `<div class="empty-state error">Выберите месяц для отчета</div>`;
    if (downloadReportButton) downloadReportButton.disabled = true;
    return;
  }
  if (downloadReportButton) downloadReportButton.disabled = true;
  lastClientReportPayload = null;
  document.querySelector("#reportResult").innerHTML = `<div class="loader">Формируем отчет...</div>`;

  try {
    const payload = await requestJson(`/api/clients/${encodeURIComponent(requestClientId)}/report?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}${force ? "&refresh=1&full=1" : ""}`);
    if (activeClientId !== requestClientId || requestSeq !== clientReportRequestSeq) return;
    lastClientReportPayload = { ...payload, month, monthTitle: range.title };
    renderReport(payload.report, payload.transactions || [], payload.sync, range.title);
    if (downloadReportButton) downloadReportButton.disabled = false;
  } catch (error) {
    if (activeClientId === requestClientId && requestSeq === clientReportRequestSeq) {
      document.querySelector("#reportResult").innerHTML = `<div class="empty-state error">${escapeHtml(error.message)}</div>`;
      if (downloadReportButton) downloadReportButton.disabled = true;
    }
  }
}

function renderReport(report, transactions, sync = null, monthTitle = "") {
  const totals = report?.totals || {};
  const rows = report?.byTerminal || [];
  document.querySelector("#reportResult").innerHTML = `
    ${renderTransactionSyncWarning(sync)}
    <div class="report-summary report-summary-large">
      <article><span>Месяц</span><strong>${escapeHtml(monthTitle || `${report?.period?.from || ""} - ${report?.period?.to || ""}`)}</strong></article>
      <article><span>Транзакций</span><strong>${Number(totals.count || 0)}</strong></article>
      <article><span>Успешных</span><strong>${Number(totals.approved || 0)}</strong></article>
      <article><span>Отмен</span><strong>${Number(totals.cancelled || 0)}</strong></article>
      <article><span>Итого</span><strong>${formatMoney(totals.amount || 0)}</strong></article>
      <article><span>Безналично</span><strong>${formatMoney(totals.cashless || 0)}</strong></article>
      <article><span>Наличные</span><strong>${formatMoney(totals.cash || 0)}</strong></article>
    </div>
    <div class="table-wrap report-table">
      <table>
        <thead>
          <tr>
            <th>Терминал</th>
            <th>Серийный номер</th>
            <th>Операций</th>
            <th>Сумма</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length ? rows.map(row => `
            <tr>
              <td>${escapeHtml(row.terminalName || row.unitId)}</td>
              <td>${escapeHtml(row.serialNumber || "-")}</td>
              <td>${Number(row.count || 0)}</td>
              <td>${formatMoney(row.amount || 0)}</td>
            </tr>
          `).join("") : `<tr><td colspan="4"><div class="empty-state">Нет данных за выбранный период</div></td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

function excelCell(value) {
  return escapeHtml(value ?? "");
}

function downloadClientReportXls() {
  if (!lastClientReportPayload?.report || !activeClientId) return;
  const client = dashboard.clients.find(item => item.id === activeClientId);
  const report = lastClientReportPayload.report;
  const totals = report.totals || {};
  const rows = report.byTerminal || [];
  const monthTitle = lastClientReportPayload.monthTitle || "";
  const terminalRows = rows.length
    ? rows.map(row => `
      <tr>
        <td>${excelCell(row.terminalName || row.unitId || "")}</td>
        <td>${excelCell(row.serialNumber || "")}</td>
        <td class="num">${Number(row.count || 0)}</td>
        <td class="num">${Number(row.amount || 0)}</td>
      </tr>
    `).join("")
    : `<tr><td colspan="4">Нет данных за выбранный месяц</td></tr>`;

  const workbookHtml = `<!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          body { font-family: Arial, sans-serif; }
          h1 { font-size: 20px; }
          table { border-collapse: collapse; margin-bottom: 18px; }
          th, td { border: 1px solid #b9c6d2; padding: 8px 10px; }
          th { background: #eef4f8; font-weight: 700; }
          .num { mso-number-format: "0"; text-align: right; }
        </style>
      </head>
      <body>
        <h1>Отчет по клиенту</h1>
        <table>
          <tr><th>Клиент</th><td>${excelCell(client?.name || activeClientId)}</td></tr>
          <tr><th>Месяц</th><td>${excelCell(monthTitle)}</td></tr>
          <tr><th>Период</th><td>${excelCell(`${report.period?.from || ""} - ${report.period?.to || ""}`)}</td></tr>
          <tr><th>Операций</th><td class="num">${Number(totals.count || 0)}</td></tr>
          <tr><th>Успешных</th><td class="num">${Number(totals.approved || 0)}</td></tr>
          <tr><th>Отмен</th><td class="num">${Number(totals.cancelled || 0)}</td></tr>
          <tr><th>Итого</th><td class="num">${Number(totals.amount || 0)}</td></tr>
          <tr><th>Безналично</th><td class="num">${Number(totals.cashless || 0)}</td></tr>
          <tr><th>Наличными</th><td class="num">${Number(totals.cash || 0)}</td></tr>
        </table>
        <table>
          <thead>
            <tr>
              <th>Терминал</th>
              <th>Серийный номер</th>
              <th>Операций</th>
              <th>Сумма</th>
            </tr>
          </thead>
          <tbody>${terminalRows}</tbody>
        </table>
      </body>
    </html>`;
  const blob = new Blob([`\uFEFF${workbookHtml}`], { type: "application/vnd.ms-excel;charset=utf-8" });
  const link = document.createElement("a");
  const safeClient = (client?.name || activeClientId).replace(/[\\/:*?"<>|]+/g, "_");
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = `Отчет_${safeClient}_${lastClientReportPayload.month || "month"}.xls`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

function renderTerminalModeCell(client, terminal) {
  const mode = terminal.billingMode || "rental";
  const customRateText = terminal.customRate ? "Своя сумма" : "Стандартная сумма";
  if (currentUser?.role !== "admin") {
    return `
      <div class="terminal-billing">
        <span class="badge ok">${escapeHtml(modeLabels[mode] || mode)}</span>
        <span class="client-meta">${formatMoney(terminal.rate)} / месяц${terminal.customRate ? " · своя сумма" : ""}</span>
      </div>
    `;
  }

  return `
    <div class="terminal-billing">
      <span class="client-meta">Тариф терминала: ${formatMoney(terminal.rate)} / месяц · ${customRateText}</span>
      <div class="mode-toggle terminal-mode-toggle" role="group" aria-label="Тариф терминала">
        <button
          type="button"
          class="${mode === "rental" ? "active" : ""}"
          data-terminal-mode-client="${escapeAttr(client.id)}"
          data-terminal-id="${escapeAttr(terminal.id)}"
          data-mode="rental"
        >Аренда</button>
        <button
          type="button"
          class="${mode === "service" ? "active" : ""}"
          data-terminal-mode-client="${escapeAttr(client.id)}"
          data-terminal-id="${escapeAttr(terminal.id)}"
          data-mode="service"
        >Обслуживание</button>
      </div>
      <div class="custom-rate-control">
        <label>
          Своя сумма
          <input
            type="number"
            min="1"
            step="1"
            inputmode="numeric"
            value="${escapeAttr(terminal.customRate || terminal.rate || "")}"
            data-terminal-rate-input="${escapeAttr(terminal.id)}"
            data-client-id="${escapeAttr(client.id)}"
          />
        </label>
        <button
          type="button"
          class="ghost"
          data-terminal-custom-rate="${escapeAttr(terminal.id)}"
          data-client-id="${escapeAttr(client.id)}"
        >Сохранить сумму</button>
      </div>
    </div>
  `;
}

function renderActions(client) {
  const isMainAdmin = currentUser?.email === "dr.carter84@gmail.com";
  const qrButton = !isMainAdmin && !client.serviceStopped && client.balance > 0
    ? `<button data-qr="${escapeAttr(client.id)}">\u041e\u043f\u043b\u0430\u0442\u0438\u0442\u044c QR</button>`
    : "";
  const manualButton = currentUser?.role === "admin" && !client.serviceStopped
    ? `<button class="ghost" data-pay="${escapeAttr(client.id)}">\u041f\u0440\u0438\u043d\u044f\u0442\u044c \u043e\u043f\u043b\u0430\u0442\u0443</button>`
    : "";
  const serviceButton = currentUser?.role === "admin"
    ? client.serviceStopped
      ? `<button class="ghost restore-button" data-service-restore="${escapeAttr(client.id)}" data-client-name="${escapeAttr(client.name)}">Вернуть на обслуживание</button>`
      : `<button class="ghost stop-service-button" data-service-stop="${escapeAttr(client.id)}" data-client-name="${escapeAttr(client.name)}">Снят с обслуживания</button>`
    : "";
  const editButton = currentUser?.role === "admin"
    ? `<button class="ghost" data-edit-client="${escapeAttr(client.id)}">Изменить</button>`
    : "";
  const deleteButton = currentUser?.role === "admin"
    ? `<button class="ghost danger-button" data-delete-client="${escapeAttr(client.id)}" data-client-name="${escapeAttr(client.name)}">\u0423\u0434\u0430\u043b\u0438\u0442\u044c</button>`
    : "";
  const stackClass = isMainAdmin ? "action-stack action-stack-column" : "action-stack";
  return `<div class="${stackClass}">${qrButton}${manualButton}${editButton}${serviceButton}${deleteButton}</div>`;
}

function renderModeCell(client) {
  if (client.serviceStopped) {
    return `
      <span class="badge muted">Снят с обслуживания</span>
      <span class="client-meta">Начисления отключены</span>
    `;
  }

  const summary = [
    client.rentalTerminals ? `\u0410\u0440\u0435\u043d\u0434\u0430: ${client.rentalTerminals}` : "",
    client.serviceTerminals ? `\u041e\u0431\u0441\u043b\u0443\u0436\u0438\u0432\u0430\u043d\u0438\u0435: ${client.serviceTerminals}` : ""
  ].filter(Boolean).join(" · ");
  return `
    <span class="badge muted">&#1055;&#1086; &#1090;&#1077;&#1088;&#1084;&#1080;&#1085;&#1072;&#1083;&#1072;&#1084;</span>
    <span class="client-meta">${escapeHtml(summary || "\u0412\u044b\u0431\u0435\u0440\u0438\u0442\u0435 \u0442\u0430\u0440\u0438\u0444\u044b \u0432 \u043a\u0430\u0440\u0442\u043e\u0447\u043a\u0435")}</span>
  `;
}

function renderTerminals() {
  const status = document.querySelector("#statusFilter").value;
  const filtered = status === "all" ? terminals : terminals.filter(terminal => terminal.status === status);

  document.querySelector("#terminalGrid").innerHTML = filtered.map(terminal => `
    <article class="terminal-card">
      <header>
        <span class="terminal-id">${escapeHtml(terminal.id)}</span>
        <span class="badge ${statusClasses[terminal.status]}">${statusLabels[terminal.status] || terminal.status}</span>
      </header>
      <div>
        <strong>${escapeHtml(terminal.clientName)}</strong>
        <span class="client-meta">${escapeHtml([terminal.clientLegalName, terminal.clientOrg].filter(Boolean).join(" · "))}</span>
        <p>${escapeHtml([terminal.city, terminal.address].filter(Boolean).join(", "))}</p>
      </div>
      <p>Последняя активность: ${formatDate(terminal.lastSeen)}</p>
      <p class="terminal-note">Статус получен из Vendotek</p>
    </article>
  `).join("");
}

function openDocumentDialog(clientId, terminalId) {
  const client = dashboard.clients.find(item => item.id === clientId);
  const terminal = client?.terminals.find(item => item.id === terminalId);
  if (!client || !terminal) return;

  activeViewerClientId = clientId;
  activeViewerTerminalId = terminalId;
  document.querySelector("#documentClientId").value = client.id;
  document.querySelector("#documentTerminalId").value = terminal.id;
  document.querySelector("#documentTerminalText").textContent = `${client.name}: терминал ${terminal.id}`;
  document.querySelector("#documentTitle").value = "";
  document.querySelector("#documentType").value = "Договор";
  document.querySelector("#documentFile").value = "";
  document.querySelector("#documentNote").value = "";
  document.querySelector("#documentMessage").textContent = "";
  document.querySelector("#documentMessage").classList.remove("error");
  document.querySelector("#documentDialog").showModal();
}

function openDocumentViewer(clientId, terminalId, selectedDocumentId = "") {
  const client = dashboard.clients.find(item => item.id === clientId);
  const terminal = client?.terminals.find(item => item.id === terminalId);
  if (!client || !terminal) return;

  activeViewerClientId = clientId;
  activeViewerTerminalId = terminalId;
  const documents = terminal.documents || [];
  const selected = documents.find(document => document.id === selectedDocumentId) || documents[0] || null;
  document.querySelector("#documentViewerTerminal").textContent = `${client.name}: терминал ${terminal.unitId || terminal.id}`;
  document.querySelector("#documentViewerList").innerHTML = documents.length
    ? documents.map((document, index) => `
      <button type="button" class="${document.id === selected?.id || (!selected && index === 0) ? "active" : ""}" data-view-doc-id="${escapeAttr(document.id)}" data-file-ext="${escapeAttr(getDocumentExtension(document))}">
        <strong>${escapeHtml(document.title)}</strong>
        <span>${escapeHtml([document.type, document.fileName].filter(Boolean).join(" · ") || "Без файла")}</span>
      </button>
    `).join("")
    : `<div class="empty-state">Документы не добавлены</div>`;
  renderDocumentPreview(selected);
  const viewerDialog = document.querySelector("#documentViewerDialog");
  if (!viewerDialog.open) {
    viewerDialog.showModal();
  }
}

async function renderDocumentPreview(doc) {
  const holder = document.querySelector("#documentPreview");
  if (!holder) return;
  if (!doc) {
    holder.innerHTML = `<div class="empty-state">Выберите документ или добавьте новый</div>`;
    return;
  }

  const fileName = doc.fileName ? `<span>${escapeHtml(doc.fileName)}</span>` : "";
  let content = `<div class="empty-state">У документа нет прикрепленного файла</div>`;

  holder.innerHTML = `
    <div class="document-preview-head">
      <div>
        <strong>${escapeHtml(doc.title)}</strong>
        ${fileName}
      </div>
      <div class="document-scroll-controls" aria-label="Прокрутка документа">
        <button type="button" class="ghost" data-document-scroll="up" title="Листать вверх">↑</button>
        <button type="button" class="ghost" data-document-scroll="down" title="Листать вниз">↓</button>
      </div>
    </div>
    <div class="document-preview-content" tabindex="0"><div class="loader">Готовим предпросмотр...</div></div>
    ${doc.note ? `<p>${escapeHtml(doc.note)}</p>` : ""}
  `;

  const contentHolder = holder.querySelector(".document-preview-content");
  try {
    const preview = await requestJson(`/api/terminal-documents/${encodeURIComponent(doc.id)}/preview`);
    if (preview.mode === "image") {
      contentHolder.innerHTML = `<img src="${escapeAttr(preview.source)}" alt="${escapeAttr(doc.title)}" />`;
      return;
    }
    if (preview.mode === "pdf") {
      contentHolder.innerHTML = `<iframe src="${escapeAttr(preview.source)}" title="${escapeAttr(doc.title)}"></iframe>`;
      return;
    }
    const previewHtml = preview.html || `<div class="empty-state">Preview is empty</div>`;
    contentHolder.innerHTML = `<iframe class="document-preview-frame" sandbox srcdoc="${escapeAttr(previewHtml)}" title="${escapeAttr(doc.title)}"></iframe>`;
  } catch (error) {
    contentHolder.innerHTML = `<div class="empty-state error">${escapeHtml(error.message)}</div>`;
  }
}

function getDocumentExtension(document) {
  const extension = String(document.fileName || "").split(".").pop();
  if (extension && extension !== document.fileName) {
    return extension.slice(0, 5).toUpperCase();
  }
  if (String(document.fileType || "").includes("pdf")) return "PDF";
  if (String(document.fileType || "").startsWith("image/")) return "IMG";
  return "FILE";
}

function scrollDocumentPreview(direction) {
  const content = document.querySelector("#documentPreview .document-preview-content");
  if (!content) return;
  const amount = Math.max(280, Math.floor(content.clientHeight * 0.82));
  const frame = content.querySelector("iframe");
  if (frame?.contentWindow) {
    try {
      frame.contentWindow.scrollBy({
        top: direction === "up" ? -amount : amount,
        behavior: "smooth"
      });
      return;
    } catch {
      // Встроенные PDF-просмотрщики иногда не дают управлять прокруткой извне.
    }
  }
  content.scrollBy({
    top: direction === "up" ? -amount : amount,
    behavior: "smooth"
  });
  content.focus({ preventScroll: true });
}

function findActiveViewerDocument(documentId) {
  const client = dashboard.clients.find(item => item.id === activeViewerClientId);
  const terminal = client?.terminals.find(item => item.id === activeViewerTerminalId);
  return (terminal?.documents || []).find(document => document.id === documentId) || null;
}

async function submitDocument(event) {
  event.preventDefault();
  const message = document.querySelector("#documentMessage");
  message.textContent = "Сохраняем документ...";
  message.classList.remove("error");

  try {
    const file = document.querySelector("#documentFile").files[0] || null;
    const filePayload = file ? await readFileAsDataUrl(file) : {};
    await requestJson("/api/terminal-documents", {
      method: "POST",
      body: JSON.stringify({
        clientId: document.querySelector("#documentClientId").value,
        terminalId: document.querySelector("#documentTerminalId").value,
        title: document.querySelector("#documentTitle").value,
        type: document.querySelector("#documentType").value,
        note: document.querySelector("#documentNote").value,
        ...filePayload
      })
    });

    document.querySelector("#documentDialog").close();
    await loadData();
    if (activeClientId) {
      await openClientDetail(activeClientId);
    }
    if (activeViewerClientId && activeViewerTerminalId) {
      openDocumentViewer(activeViewerClientId, activeViewerTerminalId);
    }
  } catch (error) {
    message.textContent = error.message;
    message.classList.add("error");
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 5_000_000) {
      reject(new Error("Файл слишком большой. Максимум 5 МБ."));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => resolve({
      fileName: file.name,
      fileType: file.type,
      fileData: reader.result
    });
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.readAsDataURL(file);
  });
}

function openPayment(clientId) {
  const client = dashboard.clients.find(item => item.id === clientId);
  if (!client) return;

  document.querySelector("#paymentClientId").value = client.id;
  document.querySelector("#paymentClientId").dataset.name = client.name;
  document.querySelector("#paymentClient").textContent = `${client.name}: ${client.terminalCount} \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b(\u043e\u0432), \u043a \u043e\u043f\u043b\u0430\u0442\u0435 ${formatMoney(client.requiredAmount)}`;
  document.querySelector("#paymentAmount").value = Math.max(client.balance, client.requiredAmount);
  document.querySelector("#paymentNote").value = `\u041e\u043f\u043b\u0430\u0442\u0430 \u0437\u0430 ${dashboard.period}`;
  document.querySelector("#paymentDialog").showModal();
}

async function submitPayment(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const submitButton = form.querySelector('button[type="submit"]');
  const originalText = submitButton?.textContent || "";
  const clientInput = document.querySelector("#paymentClientId");
  const amount = Number(document.querySelector("#paymentAmount").value);
  const payload = {
    clientId: clientInput.value,
    clientName: clientInput.dataset.name,
    amount,
    method: document.querySelector("#paymentMethod").value,
    note: document.querySelector("#paymentNote").value,
    period: dashboard.period
  };

  try {
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "\u0421\u043e\u0445\u0440\u0430\u043d\u044f\u0435\u043c...";
    }

    const response = await requestJson("/api/payments", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    if (response.client) {
      applyLocalClientSummary(response.client, payload.clientId);
    } else {
      applyLocalPayment(payload.clientId, response.payment || {
        id: `local-${Date.now()}`,
        period: payload.period,
        amount,
        method: payload.method,
        paidAt: new Date().toISOString(),
        note: payload.note
      });
    }

    document.querySelector("#paymentDialog").close();
  } catch (error) {
    window.alert(error.message);
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
    }
  }
}

function applyLocalPayment(clientId, payment) {
  const client = dashboard.clients.find(item => item.id === clientId);
  if (!client) return;

  client.payments ||= [];
  client.payments.push(payment);
  client.paidAmount = Number(client.paidAmount || 0) + Number(payment.amount || 0);
  recalculateClientBilling(client);
  recalculateStats();
  renderDashboardViews();
  if (activeClientId === client.id) {
    renderClientProfile(client);
  }
}
async function openClientDialog(clientId = "") {
  const editedClient = clientId ? dashboard?.clients?.find(client => client.id === clientId) : null;
  editingClientId = editedClient?.id || null;
  const input = document.querySelector("#clientTms");
  const button = document.querySelector("#clientTmsButton");
  const buttonText = document.querySelector("#clientTmsButtonText");
  const panel = document.querySelector("#clientTmsPanel");
  const search = document.querySelector("#clientTmsPanelSearch");
  const list = document.querySelector("#clientTmsList");
  const title = document.querySelector("#clientDialog h2");
  const description = document.querySelector("#clientDialog p");

  input.value = editedClient?.tms || editedClient?.id || "";
  button.disabled = true;
  button.setAttribute("aria-expanded", "false");
  buttonText.textContent = "Загружаем TMS из Vendotek...";
  panel.classList.add("hidden");
  list.innerHTML = "";
  vendotekClientOptions = [];

  title.textContent = editedClient ? "Изменить клиента" : "Добавить клиента";
  description.textContent = editedClient
    ? "Измените данные клиентской карточки и при необходимости привязку к TMS."
    : "Заполните данные клиента и привяжите его к TMS из Vendotek.";
  if (input.value) {
    buttonText.textContent = `${editedClient?.vendotekName || editedClient?.name || "TMS"} (${input.value})`;
  }
  document.querySelector("#clientInn").value = editedClient?.inn || "";
  document.querySelector("#clientOwnerPhone").value = editedClient?.ownerPhone || "";
  document.querySelector("#clientExtraPhone").value = editedClient?.extraPhone || "";
  document.querySelector("#clientContractNumber").value = editedClient?.contractNumber || "";
  document.querySelector("#clientName").value = editedClient?.name || "";
  search.value = "";
  search.disabled = true;
  document.querySelector("#clientMessage").textContent = "";
  document.querySelector("#clientMessage").classList.remove("error");
  document.querySelector("#clientDialog").showModal();

  try {
    const payload = await requestJson("/api/vendotek/clients");
    vendotekClientOptions = payload.clients || [];
    button.disabled = false;
    search.disabled = false;
    renderVendotekClientSelect("");
  } catch (error) {
    buttonText.textContent = "Не удалось загрузить TMS";
    button.disabled = true;
    document.querySelector("#clientMessage").textContent = error.message;
    document.querySelector("#clientMessage").classList.add("error");
  }
}

function renderVendotekClientSelect(query) {
  const list = document.querySelector("#clientTmsList");
  const buttonText = document.querySelector("#clientTmsButtonText");
  const selectedValue = document.querySelector("#clientTms").value;
  const normalizedQuery = String(query || "").trim().toLowerCase();
  const filtered = vendotekClientOptions.filter(client => {
    const haystack = `${client.name || ""} ${client.orgCode || ""} ${client.id || ""} ${client.legalName || ""}`.toLowerCase();
    return haystack.includes(normalizedQuery);
  });
  const visible = filtered.slice(0, 120);
  const options = visible.map(client => {
    const selected = String(client.id) === selectedValue ? " selected" : "";
    return `
      <button type="button" class="tms-combobox-option${selected}" data-tms-option="${escapeAttr(client.id)}">
        <strong>${escapeHtml(client.name)}</strong>
        <span>${escapeHtml(client.orgCode || client.id)}</span>
      </button>
    `;
  }).join("");
  const suffix = filtered.length > 120 ? ` Показано 120 из ${filtered.length}` : "";
  const placeholder = normalizedQuery
    ? `Найдено: ${filtered.length}.${suffix}`
    : "Выберите TMS из Vendotek";
  if (!selectedValue) buttonText.textContent = placeholder;
  list.innerHTML = options || `<div class="tms-combobox-empty">Ничего не найдено</div>`;
}

function selectVendotekClient(clientId) {
  const client = vendotekClientOptions.find(item => String(item.id) === String(clientId));
  if (!client) return;

  document.querySelector("#clientTms").value = client.id;
  document.querySelector("#clientTmsButtonText").textContent = `${client.name} (${client.orgCode || client.id})`;
  document.querySelector("#clientTmsPanel").classList.add("hidden");
  document.querySelector("#clientTmsButton").setAttribute("aria-expanded", "false");
  renderVendotekClientSelect(document.querySelector("#clientTmsPanelSearch").value);
}

async function submitClient(event) {
  event.preventDefault();
  const message = document.querySelector("#clientMessage");
  message.textContent = "Сохраняем клиента...";
  message.classList.remove("error");
  const previousId = editingClientId;

  try {
    const payload = {
      inn: document.querySelector("#clientInn").value,
      ownerPhone: document.querySelector("#clientOwnerPhone").value,
      extraPhone: document.querySelector("#clientExtraPhone").value,
      contractNumber: document.querySelector("#clientContractNumber").value,
      name: document.querySelector("#clientName").value,
      tms: document.querySelector("#clientTms").value
    };
    const response = await requestJson(editingClientId ? `/api/clients/${encodeURIComponent(editingClientId)}` : "/api/clients", {
      method: editingClientId ? "PATCH" : "POST",
      body: JSON.stringify(payload)
    });
    if (activeClientId === editingClientId && response.client?.id) {
      activeClientId = response.client.id;
    }
    editingClientId = null;
    document.querySelector("#clientDialog").close();
    applyLocalClientSummary(response.client, previousId || response.client?.id);
  } catch (error) {
    message.textContent = error.message;
    message.classList.add("error");
  }
}

async function deleteClientCard(clientId, clientName) {
  const confirmed = window.confirm(`Удалить карточку клиента "${clientName}"? Документы, тарифы и QR-платежи этой карточки тоже будут удалены.`);
  if (!confirmed) return;

  await requestJson(`/api/clients/${encodeURIComponent(clientId)}`, {
    method: "DELETE"
  });

  if (activeClientId === clientId) {
    activeClientId = null;
    showView("clientsView");
  }
  await loadData(true);
}

function confirmServiceStatusChange(clientName, stopped) {
  const dialog = document.querySelector("#serviceStatusDialog");
  const icon = document.querySelector("#serviceStatusIcon");
  document.querySelector("#serviceStatusTitle").textContent = stopped
    ? "Снять клиента с обслуживания"
    : "Вернуть клиента на обслуживание";
  document.querySelector("#serviceStatusText").textContent = stopped
    ? `Клиент "${clientName}" будет перенесен в снятые клиенты. Начисления по аренде и обслуживанию остановятся.`
    : `Клиент "${clientName}" вернется в активные клиенты. Начисления снова будут считаться по терминалам.`;
  icon.textContent = stopped ? "×" : "✓";
  icon.classList.toggle("is-restore", !stopped);
  dialog.classList.toggle("is-restore", !stopped);

  return new Promise(resolve => {
    serviceStatusDialogResolve = resolve;
    dialog.showModal();
  });
}

function confirmTerminalPaymentDisable(terminalName) {
  const dialog = document.querySelector("#serviceStatusDialog");
  const icon = document.querySelector("#serviceStatusIcon");
  document.querySelector("#serviceStatusTitle").textContent = "\u041e\u0442\u043a\u043b\u044e\u0447\u0438\u0442\u044c \u043f\u043b\u0430\u0442\u0435\u0436\u0438 \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u0430";
  document.querySelector("#serviceStatusText").textContent =
    `\u041d\u0430 \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u0435 ${terminalName} \u0432 Vendotek \u0431\u0443\u0434\u0435\u0442 \u0441\u043e\u0437\u0434\u0430\u043d\u0430 \u0437\u0430\u0434\u0430\u0447\u0430 "\u041e\u0442\u043a\u043b\u044e\u0447\u0438\u0442\u044c \u043f\u043b\u0430\u0442\u0435\u0436\u0438 \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u0430".`;
  icon.textContent = "!";
  icon.classList.remove("is-restore");
  dialog.classList.remove("is-restore");

  return new Promise(resolve => {
    serviceStatusDialogResolve = resolve;
    dialog.showModal();
  });
}

function closeServiceStatusDialog(confirmed) {
  const dialog = document.querySelector("#serviceStatusDialog");
  if (dialog.open) dialog.close();
  if (serviceStatusDialogResolve) {
    serviceStatusDialogResolve(Boolean(confirmed));
    serviceStatusDialogResolve = null;
  }
}

function applyLocalServiceStatus(clientId, stopped) {
  const client = dashboard.clients.find(item => item.id === clientId);
  if (!client) return;

  client.serviceStopped = stopped;
  client.serviceStoppedAt = stopped ? new Date().toISOString() : "";
  if (stopped) {
    client.requiredAmount = 0;
    client.paidAmount = 0;
    client.balance = 0;
    client.rentalTerminals = 0;
    client.serviceTerminals = 0;
    client.isPaid = true;
  } else {
    recalculateClientBilling(client);
  }

  recalculateStats();
  renderDashboardViews();
}

async function updateClientServiceStatus(clientId, clientName, stopped) {
  const confirmed = await confirmServiceStatusChange(clientName, stopped);
  if (!confirmed) return;

  applyLocalServiceStatus(clientId, stopped);
  showView(stopped ? "stoppedClientsView" : "clientsView");

  try {
    await requestJson(`/api/clients/${encodeURIComponent(clientId)}/service-status`, {
      method: "PATCH",
      body: JSON.stringify({ stopped })
    });
  } catch (error) {
    await loadData(true);
    window.alert(error.message);
    return;
  }

  if (activeClientId === clientId) activeClientId = null;
  await loadData(true);
  showView(stopped ? "stoppedClientsView" : "clientsView");
}

async function openQrPayment(clientId) {
  stopQrPolling();
  const client = dashboard.clients.find(item => item.id === clientId);
  const holder = document.querySelector("#qrHolder");
  document.querySelector("#qrClient").textContent = `${client.name}: к оплате ${formatMoney(client.balance)}`;
  holder.classList.remove("is-error");
  holder.innerHTML = `<div class="loader">Создаем QR...</div>`;
  document.querySelector("#qrStatus").textContent = "";
  document.querySelector("#qrStatus").classList.remove("sync-status--error");
  document.querySelector("#qrDialog").showModal();

  try {
    const payload = await requestJson(`/api/clients/${encodeURIComponent(client.id)}/qr-payment`, {
      method: "POST",
      body: JSON.stringify({})
    });
    if (payload.error) {
      throw new Error(payload.message || "BePay \u043d\u0435 \u0441\u043e\u0437\u0434\u0430\u043b QR");
    }
    const payment = payload.qrPayment;
    const qrImage = payment.qrCode
      ? `<img alt="QR" src="data:image/png;base64,${payment.qrCode}" />`
      : payment.uri
        ? `<a href="${escapeAttr(payment.uri)}" target="_blank" rel="noreferrer">Open QR link</a>`
        : `<div class="empty-state">BePay \u043f\u0440\u0438\u043d\u044f\u043b \u0437\u0430\u043f\u0440\u043e\u0441, \u043d\u043e QR-\u043a\u0430\u0440\u0442\u0438\u043d\u043a\u0443 \u043f\u043e\u043a\u0430 \u043d\u0435 \u0432\u0435\u0440\u043d\u0443\u043b.</div>`;
    holder.innerHTML = `${qrImage}${renderProviderLinks(payment.providers || [])}`;
    document.querySelector("#qrStatus").textContent = `Проверяем оплату автоматически. Transaction ID: ${payment.transactionId}`;
    startQrPolling(payment.id);
  } catch (error) {
    holder.classList.add("is-error");
    holder.innerHTML = `<p class="qr-error">${escapeHtml(error.message)}</p>`;
    document.querySelector("#qrStatus").textContent = "QR \u043d\u0435 \u0441\u043e\u0437\u0434\u0430\u043d. \u041d\u0443\u0436\u043d\u043e \u043f\u0440\u043e\u0432\u0435\u0440\u0438\u0442\u044c \u043e\u0442\u0432\u0435\u0442 BePay, Host \u0438 merchant-\u043a\u043b\u044e\u0447\u0438.";
    document.querySelector("#qrStatus").classList.add("sync-status--error");
  }
}

function renderProviderLinks(providers) {
  const linkedProviders = providers.filter(provider => provider && provider.url);
  if (!linkedProviders.length) return "";
  return `
    <div class="provider-links">
      ${linkedProviders.map(provider => `
        <a href="${escapeAttr(provider.url)}" target="_blank" rel="noreferrer">
          ${provider.icon ? `<img alt="" src="${escapeAttr(provider.icon)}" />` : ""}
          <span>${escapeHtml(provider.name)}</span>
        </a>
      `).join("")}
    </div>
  `;
}

function startQrPolling(paymentId) {
  let attempts = 0;
  const check = async () => {
    attempts += 1;
    try {
      const payload = await requestJson(`/api/qr-payments/${encodeURIComponent(paymentId)}/status`);
      const payment = payload.qrPayment;
      const statusText = payment.statusError
        ? "\u041e\u0436\u0438\u0434\u0430\u0435\u043c QR \u0438\u043b\u0438 webhook BePay"
        : `\u0421\u0442\u0430\u0442\u0443\u0441 BePay: ${payment.statusName || payment.status}`;
      document.querySelector("#qrStatus").textContent = statusText;
      if (Number(payment.status) === 50 || payment.statusName === "Success") {
        stopQrPolling();
        document.querySelector("#qrStatus").textContent = "Оплата прошла. Долг закрыт автоматически.";
        document.querySelector("#qrDialog").close();
        await showPaymentSuccess();
        await loadData();
      } else if (attempts >= 60) {
        stopQrPolling();
        document.querySelector("#qrStatus").textContent = "QR еще не оплачен. Окно можно закрыть, позже нажмите оплату снова.";
      }
    } catch (error) {
      document.querySelector("#qrStatus").textContent = error.message;
    }
  };
  check();
  qrStatusTimer = setInterval(check, 5000);
}

async function showPaymentSuccess() {
  const overlay = document.querySelector("#paymentSuccess");
  const fireworks = document.querySelector("#paymentFireworks");
  if (!overlay || !fireworks) return;

  const colors = ["#16a34a", "#f59e0b", "#dc2626", "#0ea5e9", "#8b5cf6", "#f97316"];
  fireworks.innerHTML = Array.from({ length: 42 }, (_, index) => {
    const angle = (Math.PI * 2 * index) / 42;
    const radius = 110 + (index % 7) * 22;
    const originX = 50 + ((index % 3) - 1) * 20;
    const originY = 42 + (index % 2) * 18;
    return `
      <span
        class="payment-spark"
        style="
          --x: ${originX}%;
          --y: ${originY}%;
          --dx: ${Math.cos(angle) * radius}px;
          --dy: ${Math.sin(angle) * radius}px;
          --delay: ${(index % 9) * 45}ms;
          --color: ${colors[index % colors.length]};
        "
      ></span>
    `;
  }).join("");

  overlay.classList.remove("hidden");
  await new Promise(resolve => setTimeout(resolve, 3200));
  overlay.classList.add("hidden");
  fireworks.innerHTML = "";
}

function stopQrPolling() {
  if (qrStatusTimer) {
    clearInterval(qrStatusTimer);
    qrStatusTimer = null;
  }
}

async function updateBillingMode(clientId, clientName, mode) {
  const response = await requestJson(`/api/clients/${encodeURIComponent(clientId)}/billing-mode`, {
    method: "PATCH",
    body: JSON.stringify({ mode, clientName })
  });

  const client = dashboard.clients.find(item => item.id === clientId);
  if (client) {
    client.billingMode = response.mode;
    client.billingLabel = modeLabels[response.mode];
    client.rate = response.rate;
    client.requiredAmount = client.terminalCount * response.rate;
    client.balance = client.requiredAmount - client.paidAmount;
    client.isPaid = client.paidAmount >= client.requiredAmount && client.requiredAmount > 0;
    recalculateStats();
    renderDashboardViews();
  }
}

async function updateTerminalBillingMode(clientId, terminalId, mode) {
  const response = await requestJson(`/api/clients/${encodeURIComponent(clientId)}/terminals/${encodeURIComponent(terminalId)}/billing-mode`, {
    method: "PATCH",
    body: JSON.stringify({ mode, customRate: null })
  });
  const client = dashboard.clients.find(item => item.id === clientId);
  const terminal = client?.terminals?.find(item => item.id === terminalId);
  if (!client || !terminal) return;

  terminal.billingMode = response.mode;
  terminal.billingLabel = response.label;
  terminal.rate = response.rate;
  terminal.defaultRate = response.defaultRate;
  terminal.customRate = response.customRate;
  renderClientBillingViews(client);
}

async function updateTerminalCustomRate(clientId, terminalId) {
  const client = dashboard.clients.find(item => item.id === clientId);
  const terminal = client?.terminals?.find(item => item.id === terminalId);
  if (!client || !terminal) return;

  const input = document.querySelector(`[data-terminal-rate-input="${CSS.escape(terminalId)}"][data-client-id="${CSS.escape(clientId)}"]`);
  const customRate = Number(input?.value || 0);
  if (!Number.isFinite(customRate) || customRate <= 0) {
    window.alert("Укажите корректную сумму тарифа");
    return;
  }

  const response = await requestJson(`/api/clients/${encodeURIComponent(clientId)}/terminals/${encodeURIComponent(terminalId)}/billing-mode`, {
    method: "PATCH",
    body: JSON.stringify({ mode: terminal.billingMode || "rental", customRate })
  });

  terminal.billingMode = response.mode;
  terminal.billingLabel = response.label;
  terminal.rate = response.rate;
  terminal.defaultRate = response.defaultRate;
  terminal.customRate = response.customRate;
  renderClientBillingViews(client);
}

async function disableTerminalPayments(clientId, terminalId, terminalName) {
  const confirmed = await confirmTerminalPaymentDisable(terminalName);
  if (!confirmed) return;

  const button = document.querySelector(`[data-disable-terminal-payments="${CSS.escape(terminalId)}"][data-client-id="${CSS.escape(clientId)}"]`);
  if (button) {
    button.disabled = true;
    button.textContent = "Отправляем в TMS...";
  }

  try {
    const payload = await requestJson(`/api/clients/${encodeURIComponent(clientId)}/terminals/${encodeURIComponent(terminalId)}/disable-payments`, {
      method: "POST",
      body: JSON.stringify({})
    });
    if (button) button.textContent = "Задача отправлена";
    window.alert(payload.message || "Задача отключения платежей отправлена в Vendotek");
  } catch (error) {
    if (button) {
      button.disabled = false;
      button.textContent = "Отключить платежный терминал";
    }
    window.alert(error.message);
  }
}

function renderClientBillingViews(client) {
  recalculateClientBilling(client);
  renderClientProfile(client);
  document.querySelector("#clientTerminalList").innerHTML = getVisibleClientTerminals(client)
    .map(item => renderClientTerminal(client, item))
    .join("") || `<div class="empty-state">\u041d\u0435\u0442 \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u043e\u0432 \u0432 \u0441\u0435\u0442\u0438 \u0438\u043b\u0438 \u0441 \u0430\u043a\u0442\u0438\u0432\u043d\u043e\u0441\u0442\u044c\u044e \u0434\u043e 14 \u0434\u043d\u0435\u0439</div>`;
  recalculateStats();
  renderDashboardViews();
}

function recalculateClientBilling(client) {
  if (client.serviceStopped) {
    client.requiredAmount = 0;
    client.paidAmount = 0;
    client.balance = 0;
    client.rentalTerminals = 0;
    client.serviceTerminals = 0;
    client.isPaid = true;
    return;
  }

  const terminals = client.terminals || [];
  client.terminalCount = terminals.length;
  client.requiredAmount = terminals.reduce((sum, terminal) => sum + Number(terminal.rate || 0), 0);
  client.rentalTerminals = terminals.filter(terminal => terminal.billingMode === "rental").length;
  client.serviceTerminals = terminals.filter(terminal => terminal.billingMode === "service").length;
  client.balance = client.requiredAmount - client.paidAmount;
  client.isPaid = client.paidAmount >= client.requiredAmount && client.requiredAmount > 0;
}

function recalculateStats() {
  const clients = dashboard.clients;
  const requiredAmount = clients.reduce((sum, client) => sum + client.requiredAmount, 0);
  const paidAmount = clients.reduce((sum, client) => sum + client.paidAmount, 0);
  dashboard.stats.requiredAmount = requiredAmount;
  dashboard.stats.paidAmount = paidAmount;
  dashboard.stats.unpaidAmount = requiredAmount - paidAmount;
  dashboard.stats.unpaidClients = clients.filter(client => !client.isPaid).length;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function safeExternalUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

document.querySelector("#loginForm").addEventListener("submit", login);
document.querySelector("#logoutButton").addEventListener("click", logout);
document.querySelectorAll(".nav-button").forEach(button => {
  button.addEventListener("click", () => {
    showView(`${button.dataset.view}View`);
  });
});

document.querySelector("#clientSearch").addEventListener("input", renderClients);
document.querySelector("#stoppedClientSearch").addEventListener("input", renderStoppedClients);
document.querySelector("#taskSearch")?.addEventListener("input", renderTasks);
document.querySelector("#taskForm")?.addEventListener("submit", submitTask);
document.querySelector("#openTaskForm")?.addEventListener("click", openTaskForm);
document.querySelector("#closeTaskForm")?.addEventListener("click", closeTaskForm);
document.querySelector("#taskDialog")?.addEventListener("click", event => {
  if (event.target.id === "taskDialog") closeTaskForm();
});
document.querySelector("#closeTaskComments")?.addEventListener("click", closeTaskComments);
document.querySelector("#taskCommentsDialog")?.addEventListener("click", event => {
  if (event.target.id === "taskCommentsDialog") closeTaskComments();
});
document.querySelector("#showTaskCommentForm")?.addEventListener("click", showTaskCommentForm);
document.querySelector("#cancelTaskComment")?.addEventListener("click", () => hideTaskCommentForm(true));
document.querySelector("#taskCommentForm")?.addEventListener("submit", submitTaskComment);
document.querySelector("#refreshTasks")?.addEventListener("click", () => loadTasks().catch(error => alert(error.message)));
document.querySelector("#addKnowledgeFolder")?.addEventListener("click", openKnowledgeFolderDialog);
document.querySelector("#knowledgeFolderForm")?.addEventListener("submit", submitKnowledgeFolder);
document.querySelector("#closeKnowledgeFolder")?.addEventListener("click", closeKnowledgeFolderDialog);
document.querySelector("#cancelKnowledgeFolder")?.addEventListener("click", closeKnowledgeFolderDialog);
document.querySelector("#knowledgeFolderDialog")?.addEventListener("click", event => {
  if (event.target.id === "knowledgeFolderDialog") closeKnowledgeFolderDialog();
});
document.querySelector("#knowledgeLessonForm")?.addEventListener("submit", submitKnowledgeLesson);
document.querySelector("#closeKnowledgeLesson")?.addEventListener("click", closeKnowledgeLessonDialog);
document.querySelector("#cancelKnowledgeLesson")?.addEventListener("click", closeKnowledgeLessonDialog);
document.querySelector("#knowledgeLessonDialog")?.addEventListener("click", event => {
  if (event.target.id === "knowledgeLessonDialog") closeKnowledgeLessonDialog();
});
document.querySelector("#statusFilter").addEventListener("change", renderTerminals);
["#dashboardClientFilter", "#dashboardRegionFilter", "#dashboardStatusFilter"].forEach(selector => {
  document.querySelector(selector)?.addEventListener("change", () => loadData(true));
});
document.querySelector("#dashboardRangeFilter")?.addEventListener("change", renderAvailabilityIntraday);
document.querySelector("#exportDashboard")?.addEventListener("click", exportDashboardAnalytics);
["#tariffClientFilter", "#tariffPlanFilter", "#tariffCostFilter", "#tariffPeriodFilter"].forEach(selector => {
  document.querySelector(selector)?.addEventListener("change", renderTariffDashboard);
});
document.querySelector("#exportTariffDashboard")?.addEventListener("click", exportTariffDashboard);
document.querySelector("#cancelServiceStatus").addEventListener("click", () => closeServiceStatusDialog(false));
document.querySelector("#confirmServiceStatus").addEventListener("click", () => closeServiceStatusDialog(true));
document.querySelector("#serviceStatusDialog").addEventListener("cancel", event => {
  event.preventDefault();
  closeServiceStatusDialog(false);
});
document.querySelectorAll("[data-client-tab]").forEach(button => {
  button.addEventListener("click", () => showClientTab(button.dataset.clientTab));
});
document.querySelector("#refreshTransactions").addEventListener("click", () => loadClientTransactions(true));
document.querySelector("#buildReport").addEventListener("click", () => buildClientReport(true));
document.querySelector("#downloadReportXls")?.addEventListener("click", downloadClientReportXls);
document.querySelector("#reportMonth")?.addEventListener("change", () => {
  lastClientReportPayload = null;
  const downloadReportButton = document.querySelector("#downloadReportXls");
  if (downloadReportButton) downloadReportButton.disabled = true;
  const report = document.querySelector("#reportResult");
  if (report) report.innerHTML = `<div class="empty-state">Нажмите "Сформировать", чтобы выгрузить отчет за выбранный месяц</div>`;
});
document.querySelector("#refreshData").addEventListener("click", async () => {
  await loadData(currentUser?.role === "client" ? false : true);
  if (currentUser?.role !== "client") {
    await refreshTerminalStatuses();
  }
  await refreshActiveClientTerminals();
});
document.querySelector("#addClientButton").addEventListener("click", () => openClientDialog());
document.querySelector("#clientTmsPanelSearch").addEventListener("input", event => renderVendotekClientSelect(event.target.value));
document.querySelector("#clientTmsButton").addEventListener("click", () => {
  const panel = document.querySelector("#clientTmsPanel");
  const button = document.querySelector("#clientTmsButton");
  const isOpen = !panel.classList.contains("hidden");
  panel.classList.toggle("hidden", isOpen);
  button.setAttribute("aria-expanded", String(!isOpen));
  if (isOpen) return;
  document.querySelector("#clientTmsPanelSearch").focus();
});
document.querySelector("#closeDialog").addEventListener("click", () => document.querySelector("#paymentDialog").close());
document.querySelector("#closeClientDialog").addEventListener("click", () => document.querySelector("#clientDialog").close());
document.querySelector("#clientDialog").addEventListener("close", () => {
  editingClientId = null;
});
document.querySelector("#backToClients").addEventListener("click", () => showView("clientsView"));
document.querySelector("#closeDocumentDialog").addEventListener("click", () => document.querySelector("#documentDialog").close());
document.querySelector("#closeDocumentViewer").addEventListener("click", () => document.querySelector("#documentViewerDialog").close());
document.querySelector("#closeTerminalTransactions").addEventListener("click", () => document.querySelector("#terminalTransactionsDialog").close());
document.querySelector("#terminalTransactionsDialog").addEventListener("close", () => {
  activeTerminalTransactionContext = null;
});
document.querySelector("#loadTerminalTransactions").addEventListener("click", () => loadTerminalTransactions(true));
document.querySelector("#viewerAddDocument").addEventListener("click", () => {
  if (activeViewerClientId && activeViewerTerminalId) {
    document.querySelector("#documentViewerDialog").close();
    openDocumentDialog(activeViewerClientId, activeViewerTerminalId);
  }
});
document.querySelector("#closeQrDialog").addEventListener("click", () => {
  stopQrPolling();
  document.querySelector("#qrDialog").close();
});
document.querySelector("#qrDialog").addEventListener("close", stopQrPolling);
document.querySelector("#paymentForm").addEventListener("submit", submitPayment);
document.querySelector("#clientForm").addEventListener("submit", submitClient);
document.querySelector("#documentForm").addEventListener("submit", submitDocument);
syncDashboardCustomSelects();

document.addEventListener("click", event => {
  const customSelectButton = event.target.closest(".custom-select-button");
  if (customSelectButton) {
    toggleCustomSelect(customSelectButton.closest(".custom-select"));
    return;
  }

  const customSelectOption = event.target.closest("[data-custom-select-value]");
  if (customSelectOption) {
    chooseCustomSelectOption(customSelectOption);
    return;
  }

  if (!event.target.closest(".custom-select")) {
    closeOtherCustomSelects();
  }

  const tmsOption = event.target.closest("[data-tms-option]");
  if (tmsOption) {
    selectVendotekClient(tmsOption.dataset.tmsOption);
    return;
  }

  if (!event.target.closest("#clientTmsCombobox")) {
    document.querySelector("#clientTmsPanel")?.classList.add("hidden");
    document.querySelector("#clientTmsButton")?.setAttribute("aria-expanded", "false");
  }

  const documentScrollButton = event.target.closest("[data-document-scroll]");
  if (documentScrollButton) {
    scrollDocumentPreview(documentScrollButton.dataset.documentScroll);
    return;
  }

  const addDocButton = event.target.closest("[data-add-doc]");
  if (addDocButton) {
    openDocumentDialog(addDocButton.dataset.clientId, addDocButton.dataset.addDoc);
    return;
  }

  const terminalTransactionsButton = event.target.closest("[data-terminal-transactions]");
  if (terminalTransactionsButton) {
    openTerminalTransactions(
      terminalTransactionsButton.dataset.clientId,
      terminalTransactionsButton.dataset.terminalTransactions
    );
    return;
  }

  const viewDocsButton = event.target.closest("[data-view-docs]");
  if (viewDocsButton) {
    openDocumentViewer(viewDocsButton.dataset.clientId, viewDocsButton.dataset.viewDocs);
    return;
  }

  const viewerDocButton = event.target.closest("[data-view-doc-id]");
  if (viewerDocButton) {
    document.querySelectorAll("[data-view-doc-id]").forEach(button => button.classList.remove("active"));
    viewerDocButton.classList.add("active");
    renderDocumentPreview(findActiveViewerDocument(viewerDocButton.dataset.viewDocId));
    return;
  }

  const statusListButton = event.target.closest("[data-status-list]");
  if (statusListButton) {
    openStatusList(statusListButton.dataset.statusList);
    return;
  }

  const tariffListButton = event.target.closest("[data-tariff-list]");
  if (tariffListButton) {
    openTariffList(tariffListButton.dataset.tariffList);
    return;
  }

  const resendTaskButton = event.target.closest("[data-resend-task]");
  if (resendTaskButton) {
    resendTask(resendTaskButton.dataset.resendTask);
    return;
  }

  const taskCommentsButton = event.target.closest("[data-task-comments]");
  if (taskCommentsButton) {
    openTaskComments(taskCommentsButton.dataset.taskComments);
    return;
  }

  if (event.target.closest("[data-open-knowledge-folder]")) {
    openKnowledgeFolderDialog();
    return;
  }

  const openKnowledgeFolderButton = event.target.closest("[data-open-knowledge-folder-view]");
  if (openKnowledgeFolderButton) {
    activeKnowledgeFolderViewId = openKnowledgeFolderButton.dataset.openKnowledgeFolderView;
    activeKnowledgeLessonViewId = "";
    renderKnowledgeBase();
    return;
  }

  const openKnowledgeLessonButton = event.target.closest("[data-open-knowledge-lesson]");
  if (openKnowledgeLessonButton) {
    const found = findKnowledgeLessonById(openKnowledgeLessonButton.dataset.openKnowledgeLesson);
    if (found) {
      activeKnowledgeFolderViewId = found.folder.id;
      activeKnowledgeLessonViewId = found.lesson.id;
      renderKnowledgeBase();
    }
    return;
  }

  const knowledgeBackButton = event.target.closest("[data-knowledge-back]");
  if (knowledgeBackButton) {
    if (knowledgeBackButton.dataset.knowledgeBack === "folder") {
      activeKnowledgeLessonViewId = "";
    } else {
      activeKnowledgeLessonViewId = "";
      activeKnowledgeFolderViewId = "";
    }
    renderKnowledgeBase();
    return;
  }

  const addKnowledgeLessonButton = event.target.closest("[data-add-knowledge-lesson]");
  if (addKnowledgeLessonButton) {
    openKnowledgeLessonDialog(addKnowledgeLessonButton.dataset.addKnowledgeLesson);
    return;
  }

  const deleteKnowledgeFolderButton = event.target.closest("[data-delete-knowledge-folder]");
  if (deleteKnowledgeFolderButton) {
    deleteKnowledgeFolder(deleteKnowledgeFolderButton.dataset.deleteKnowledgeFolder).catch(error => alert(error.message));
    return;
  }

  const deleteKnowledgeLessonButton = event.target.closest("[data-delete-knowledge-lesson]");
  if (deleteKnowledgeLessonButton) {
    deleteKnowledgeLesson(deleteKnowledgeLessonButton.dataset.deleteKnowledgeLesson).catch(error => alert(error.message));
    return;
  }

  const terminalModeButton = event.target.closest("[data-terminal-mode-client]");
  if (terminalModeButton) {
    updateTerminalBillingMode(
      terminalModeButton.dataset.terminalModeClient,
      terminalModeButton.dataset.terminalId,
      terminalModeButton.dataset.mode
    );
    return;
  }

  const terminalCustomRateButton = event.target.closest("[data-terminal-custom-rate]");
  if (terminalCustomRateButton) {
    updateTerminalCustomRate(
      terminalCustomRateButton.dataset.clientId,
      terminalCustomRateButton.dataset.terminalCustomRate
    );
    return;
  }

  const disableTerminalPaymentsButton = event.target.closest("[data-disable-terminal-payments]");
  if (disableTerminalPaymentsButton) {
    disableTerminalPayments(
      disableTerminalPaymentsButton.dataset.clientId,
      disableTerminalPaymentsButton.dataset.disableTerminalPayments,
      disableTerminalPaymentsButton.dataset.terminalName
    );
    return;
  }

  const deleteClientButton = event.target.closest("[data-delete-client]");
  if (deleteClientButton) {
    deleteClientCard(deleteClientButton.dataset.deleteClient, deleteClientButton.dataset.clientName);
    return;
  }

  const editClientButton = event.target.closest("[data-edit-client]");
  if (editClientButton) {
    openClientDialog(editClientButton.dataset.editClient);
    return;
  }

  const serviceStopButton = event.target.closest("[data-service-stop]");
  if (serviceStopButton) {
    updateClientServiceStatus(serviceStopButton.dataset.serviceStop, serviceStopButton.dataset.clientName, true);
    return;
  }

  const serviceRestoreButton = event.target.closest("[data-service-restore]");
  if (serviceRestoreButton) {
    updateClientServiceStatus(serviceRestoreButton.dataset.serviceRestore, serviceRestoreButton.dataset.clientName, false);
    return;
  }

  const inlineDocButton = event.target.closest("[data-doc-id]");
  if (inlineDocButton) {
    const terminalRow = event.target.closest("[data-terminal-doc]");
    if (terminalRow) {
      openDocumentViewer(terminalRow.dataset.clientId, terminalRow.dataset.terminalDoc, inlineDocButton.dataset.docId);
    }
    return;
  }

  const clientRow = event.target.closest("[data-client-row]");
  if (clientRow && !event.target.closest("button, a, input, select, textarea")) {
    openClientDetail(clientRow.dataset.clientRow);
    return;
  }

  const terminalDocument = event.target.closest("[data-terminal-doc]");
  if (terminalDocument && !event.target.closest("button, a, input, select, textarea")) {
    openDocumentViewer(terminalDocument.dataset.clientId, terminalDocument.dataset.terminalDoc);
    return;
  }

  const payButton = event.target.closest("[data-pay]");
  if (payButton) {
    openPayment(payButton.dataset.pay);
  }

  const qrButton = event.target.closest("[data-qr]");
  if (qrButton) {
    openQrPayment(qrButton.dataset.qr);
  }
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeOtherCustomSelects();
  }
});

window.addEventListener("popstate", () => {
  applyCurrentRoute();
});

document.addEventListener("pointerover", event => {
  const segment = event.target.closest(".terminal-ring-segment");
  if (!segment) return;
  showChartTooltip(event, {
    label: segment.dataset.tooltipLabel,
    value: segment.dataset.tooltipValue,
    percent: segment.dataset.tooltipPercent,
    color: segment.dataset.tooltipColor
  });
});

document.addEventListener("pointermove", event => {
  if (event.target.closest(".terminal-ring-segment")) {
    moveChartTooltip(event);
  }
});

document.addEventListener("pointerout", event => {
  if (event.target.closest(".terminal-ring-segment")) {
    hideChartTooltip();
  }
});

init();
