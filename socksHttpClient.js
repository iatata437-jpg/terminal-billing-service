const { execFile } = require("child_process");

function requestText(url, options = {}, config = {}) {
  const socksProxy = config.socksProxy || "";
  if (!socksProxy) {
    return fetch(url, options);
  }

  return requestTextWithCurl(url, options, {
    socksProxy,
    timeoutMs: config.timeoutMs
  });
}

function requestTextWithCurl(url, options = {}, config = {}) {
  const timeoutSeconds = Math.max(1, Math.ceil(Number(config.timeoutMs || 10000) / 1000));
  const args = [
    "--http1.1",
    "-sS",
    "-D",
    "-",
    "-o",
    "-",
    "--max-time",
    String(timeoutSeconds),
    "--socks5-hostname",
    config.socksProxy,
    "-X",
    options.method || "GET"
  ];

  for (const [key, value] of Object.entries(options.headers || {})) {
    args.push("-H", `${key}: ${value}`);
  }

  if (options.body !== undefined) {
    args.push("--data-binary", String(options.body));
  }

  args.push(url);

  return new Promise((resolve, reject) => {
    execFile("curl", args, { encoding: "utf8", maxBuffer: 100 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error((stderr || error.message || "curl request failed").trim()));
        return;
      }

      try {
        resolve(parseCurlResponse(stdout));
      } catch (parseError) {
        reject(parseError);
      }
    });
  });
}

function parseCurlResponse(output) {
  const normalized = output.replace(/\r\n/g, "\n");
  const blocks = normalized.split(/\n\n/);
  let headerBlockIndex = -1;

  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    if (/^HTTP\/\d(?:\.\d)?\s+\d{3}/.test(blocks[index])) {
      headerBlockIndex = index;
      break;
    }
  }

  if (headerBlockIndex === -1) {
    throw new Error("Proxy response did not include HTTP headers");
  }

  const headerBlock = blocks[headerBlockIndex];
  const body = blocks.slice(headerBlockIndex + 1).join("\n\n");
  const lines = headerBlock.split("\n").filter(Boolean);
  const statusMatch = lines.shift().match(/^HTTP\/\d(?:\.\d)?\s+(\d{3})\s*(.*)$/);
  const status = Number(statusMatch?.[1] || 0);
  const statusText = statusMatch?.[2] || "";
  const headerMap = new Map();
  const setCookies = [];

  for (const line of lines) {
    const delimiter = line.indexOf(":");
    if (delimiter === -1) continue;
    const key = line.slice(0, delimiter).trim().toLowerCase();
    const value = line.slice(delimiter + 1).trim();
    if (key === "set-cookie") setCookies.push(value);
    const existing = headerMap.get(key);
    headerMap.set(key, existing ? `${existing}, ${value}` : value);
  }

  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    headers: {
      get(name) {
        return headerMap.get(String(name).toLowerCase()) || null;
      },
      getSetCookie() {
        return setCookies;
      }
    },
    async text() {
      return body;
    }
  };
}

module.exports = { requestText };
