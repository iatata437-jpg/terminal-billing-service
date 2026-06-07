const crypto = require("crypto");
const { requestText } = require("./socksHttpClient");

class BepayClient {
  constructor(options = {}) {
    this.baseUrl = (options.baseUrl || "https://api.bepay.kg").replace(/\/$/, "");
    this.merchantId = options.merchantId || "";
    this.secretKey = options.secretKey || "";
    this.qrPath = options.qrPath || "/qr/generate";
    this.statusPath = options.statusPath || "/qr/status";
    this.amountMultiplier = Number(options.amountMultiplier || 100);
    this.qrTtlMinutes = Number(options.qrTtlMinutes || 30);
  }

  assertReady() {
    const missing = [];
    if (!this.baseUrl) missing.push("BEPAY_BASE_URL");
    if (!this.merchantId) missing.push("BEPAY_MERCHANT_ID");
    if (!this.secretKey) missing.push("BEPAY_MERCHANT_SECRET_KEY");

    if (missing.length) {
      throw new Error(`Не заполнены настройки BePay: ${missing.join(", ")}`);
    }
  }

  headers() {
    return {
      "Content-Type": "application/json",
      "Merchant-id": this.merchantId,
      "Merchant-secret-key": this.secretKey
    };
  }

  async generateQr({ amount, description, userGuid, expiresAt }) {
    this.assertReady();

    const body = {
      description: String(description || "Terminal service payment").slice(0, 99),
      amount: Math.round(Number(amount) * this.amountMultiplier),
      expires_at: expiresAt || this.buildExpiresAt(),
      user_guid: userGuid || cryptoRandomId()
    };

    const response = await requestText(`${this.baseUrl}${this.qrPath}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body)
    }, {
      socksProxy: process.env.BEPAY_SOCKS_PROXY || process.env.OUTBOUND_SOCKS_PROXY || ""
    });

    const text = await response.text();
    const payload = parseJson(text);

    if (!response.ok) {
      throw new Error(readGatewayError(payload, text, `BePay ${response.status}`));
    }
    assertGatewayPayload(payload, text);

    const normalized = normalizeQr(payload, body, this.amountMultiplier);
    assertQrCreated(normalized);
    return normalized;
  }

  async getStatus(transactionId) {
    this.assertReady();

    const response = await requestText(`${this.baseUrl}${this.statusPath}/${encodeURIComponent(transactionId)}`, {
      method: "GET",
      headers: this.headers()
    }, {
      socksProxy: process.env.BEPAY_SOCKS_PROXY || process.env.OUTBOUND_SOCKS_PROXY || ""
    });

    const text = await response.text();
    const payload = parseJson(text);

    if (!response.ok) {
      throw new Error(readGatewayError(payload, text, `BePay ${response.status}`));
    }
    assertGatewayPayload(payload, text);

    return normalizeStatus(payload, this.amountMultiplier);
  }

  buildExpiresAt() {
    return new Date(Date.now() + this.qrTtlMinutes * 60 * 1000).toISOString();
  }
}

function normalizeQr(payload, requestBody = {}, amountMultiplier = 1) {
  const transactionId = payload.uuid
    || payload.qr_transaction_id
    || payload.qrTransactionId
    || payload.transaction_id
    || payload.transactionId
    || requestBody.user_guid
    || "";

  return {
    raw: payload,
    transactionId,
    amount: Number(payload.amount || requestBody.amount || 0) / amountMultiplier,
    status: payload.status ?? 20,
    statusName: payload.status_name || payload.statusName || statusName(payload.status ?? 20),
    qrCode: stripImagePrefix(
      payload.qr_base64
      || payload.qrBase64
      || payload.qr
      || payload.qr_code_base64
      || payload.qrCodeBase64
      || payload.qrImage
      || payload.qr_image
      || ""
    ),
    uri: payload.qrCode || payload.qr_code || payload.qr_url || payload.qrUrl || payload.url || "",
    providers: Array.isArray(payload.providers) ? payload.providers : [],
    expiresAt: payload.expires_at || payload.expiresAt || requestBody.expires_at || "",
    userGuid: payload.user_guid || payload.userGuid || requestBody.user_guid || "",
    hasGatewayTransactionId: Boolean(payload.uuid || payload.qr_transaction_id || payload.qrTransactionId || payload.transaction_id || payload.transactionId)
  };
}

function assertQrCreated(payment) {
  const hasProviderLinks = payment.providers.some(provider => provider && provider.url);
  if (payment.hasGatewayTransactionId || payment.qrCode || payment.uri || hasProviderLinks) return;

  throw new Error(
    "BePay принял запрос, но не вернул uuid, QR-картинку или платежные ссылки. " +
    "Это ответ шлюза для текущего Merchant-id; нужно попросить BePay включить динамический QR/платежные ссылки для мерчанта."
  );
}

function normalizeStatus(payload, amountMultiplier = 1) {
  const status = payload.status ?? payload.statusType ?? payload.status_name ?? payload.statusName ?? "";
  const numericStatus = Number(status);
  return {
    raw: payload,
    transactionId: payload.uuid || payload.qr_transaction_id || payload.qrTransactionId || payload.transaction_id || payload.transactionId || "",
    bankTransactionId: payload.bank_transaction_id || payload.bankTransactionId || payload.transaction_id || payload.transactionId || "",
    status,
    statusName: payload.status_name || payload.statusName || statusName(numericStatus || status),
    amount: Number(payload.amount || 0) / amountMultiplier,
    paid: isPaidStatus(status),
    final: [30, 40, 50].includes(numericStatus) || ["success", "paid", "failed", "canceled", "cancelled"].includes(String(status).toLowerCase()),
    executedAt: payload.executedDate || payload.executed_date || payload.paid_at || payload.paidAt || ""
  };
}

function isPaidStatus(status) {
  const normalized = String(status || "").toLowerCase();
  return status === 50 || normalized === "50" || normalized === "success" || normalized === "paid" || normalized === "processed";
}

function statusName(status) {
  return {
    10: "Created",
    20: "In process",
    30: "Error",
    40: "Canceled",
    50: "Success"
  }[status] || String(status || "");
}

function stripImagePrefix(value) {
  return String(value || "").replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "");
}

function parseJson(text) {
  try {
    return text ? JSON.parse(text) : {};
  } catch (error) {
    return {};
  }
}

function assertGatewayPayload(payload, text) {
  if (payload && Object.keys(payload).length) return;
  if (/^\s*<error/i.test(text)) {
    const match = text.match(/<error>(.*?)<\/error>/i);
    const gatewayError = match?.[1] && match[1] !== "null" ? match[1] : "";
    throw new Error(gatewayError
      ? `BePay вернул ошибку: ${gatewayError}`
      : "BePay не создал QR. Шлюз вернул пустую ошибку, проверьте доступ к динамическому QR для Merchant-id.");
  }
  throw new Error("BePay не вернул данные QR. Проверьте Host и merchant-ключи.");
}

function readGatewayError(payload, text, fallback) {
  if (typeof payload?.detail === "string") return payload.detail;
  if (Array.isArray(payload?.detail)) return payload.detail.map(item => item.msg || item.type).filter(Boolean).join("; ");
  return payload?.message || payload?.error?.message || payload?.error || text || fallback;
}

function cryptoRandomId() {
  return crypto.randomUUID();
}

module.exports = { BepayClient };
