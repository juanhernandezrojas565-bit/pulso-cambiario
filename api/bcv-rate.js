"use strict";

const https = require("node:https");

const BCV_WEB_URL = "https://www.bcv.org.ve/";
const BCV_FALLBACK_URL = "https://ve.dolarapi.com/v1/dolares/oficial";
const BCV_PRIMARY_TIMEOUT_MS = 4500;
const BCV_FALLBACK_DELAY_MS = 1200;
const BCV_CACHE_TTL_MS = 60 * 1000;
const BCV_MAX_STALE_MS = 12 * 60 * 60 * 1000;

let cachedBcv = null;
let inflightBcv = null;

function safeNumber(value) {
  const num = Number.parseFloat(value);
  return Number.isFinite(num) ? num : null;
}

function parseEsDecimal(value) {
  if (typeof value !== "string") return null;
  const clean = value.trim().replace(/\u00a0/g, " ").replace(/\s+/g, "");
  if (!clean) return null;
  if (clean.includes(",") && clean.includes(".")) {
    return safeNumber(clean.replace(/\./g, "").replace(/,/g, "."));
  }
  if (clean.includes(",")) {
    return safeNumber(clean.replace(/,/g, "."));
  }
  return safeNumber(clean);
}

function parseIsoMs(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const ts = Date.parse(value);
  return Number.isFinite(ts) ? ts : null;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timeout));
}

function fetchBcvHtmlUnsafeTls(timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      BCV_WEB_URL,
      {
        method: "GET",
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "Cache-Control": "no-cache",
          Pragma: "no-cache",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
        },
        rejectUnauthorized: false,
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            resolve(data);
            return;
          }
          reject(new Error(`BCV HTML unsafe TLS ${res.statusCode || "sin status"}`));
        });
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error("Timeout BCV unsafe TLS"));
    });
    req.on("error", reject);
    req.end();
  });
}

function cleanHtmlText(value) {
  if (typeof value !== "string") return null;
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function extractBcvFromHtml(html) {
  const usdMatch = html.match(/<div id="dolar"[^>]*>[\s\S]*?<strong>\s*([0-9.,]+)\s*<\/strong>/i);
  if (!usdMatch) throw new Error("No se encontro USD en BCV");

  const value = parseEsDecimal(usdMatch[1]);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("USD BCV invalido");
  }

  let sourceTimestamp = null;
  let sourceLabel = null;

  const spanDateMatch = html.match(/Fecha Valor:\s*<span[^>]*content="([^"]+)"[^>]*>([\s\S]*?)<\/span>/i);
  if (spanDateMatch) {
    sourceTimestamp = parseIsoMs(spanDateMatch[1]);
    sourceLabel = cleanHtmlText(spanDateMatch[2]);
  } else {
    const plainDateMatch = html.match(/Fecha Valor:\s*([^<\n\r]+)/i);
    if (plainDateMatch) sourceLabel = cleanHtmlText(plainDateMatch[1]);
  }

  return {
    value: Number(value.toFixed(8)),
    sourceTimestamp,
    sourceLabel,
    source: "BCV Oficial (bcv.org.ve)",
  };
}

async function fetchBcvFallback() {
  const response = await fetchWithTimeout(BCV_FALLBACK_URL, {
    headers: {
      Accept: "application/json",
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
      "User-Agent": "PulsoCambiario/1.0",
    },
  }, 5000);

  if (!response.ok) {
    throw new Error(`Fallback BCV no disponible (${response.status})`);
  }

  const payload = await response.json();
  const value = safeNumber(payload?.promedio);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("Fallback BCV devolvio valor invalido");
  }

  return {
    value: Number(value.toFixed(8)),
    sourceTimestamp: parseIsoMs(payload?.fechaActualizacion),
    sourceLabel: null,
    source: "BCV Oficial (dolarapi fallback)",
  };
}

async function fetchBcvOfficialFast() {
  const officialFetch = (async () => {
    const response = await fetchWithTimeout(BCV_WEB_URL, {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Cache-Control": "no-cache",
        Pragma: "no-cache",
        "User-Agent": "PulsoCambiario/1.0",
      },
    }, BCV_PRIMARY_TIMEOUT_MS);
    if (!response.ok) throw new Error(`BCV HTML ${response.status}`);
    const html = await response.text();
    return extractBcvFromHtml(html);
  })();

  const unsafeTlsFetch = fetchBcvHtmlUnsafeTls(BCV_PRIMARY_TIMEOUT_MS).then((html) => extractBcvFromHtml(html));
  const delayedFallback = (async () => {
    await wait(BCV_FALLBACK_DELAY_MS);
    return fetchBcvFallback();
  })();

  try {
    return await Promise.any([officialFetch, unsafeTlsFetch, delayedFallback]);
  } catch {
    throw new Error("BCV sin respuesta valida");
  }
}

function hasFreshCache() {
  return cachedBcv && Date.now() - cachedBcv.cachedAt <= BCV_CACHE_TTL_MS;
}

function hasUsableStaleCache() {
  return cachedBcv && Date.now() - cachedBcv.cachedAt <= BCV_MAX_STALE_MS;
}

function serializePayload(data) {
  return {
    value: data.value,
    timestamp: data.timestamp,
    sourceTimestamp: data.sourceTimestamp ?? null,
    sourceLabel: data.sourceLabel ?? null,
    source: data.source,
  };
}

async function refreshBcvCache() {
  if (inflightBcv) return inflightBcv;

  inflightBcv = fetchBcvOfficialFast()
    .then((data) => {
      cachedBcv = {
        ...data,
        timestamp: Date.now(),
        cachedAt: Date.now(),
      };
      return cachedBcv;
    })
    .finally(() => {
      inflightBcv = null;
    });

  return inflightBcv;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Metodo no permitido" });
  }

  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=15, stale-while-revalidate=300");

  if (hasFreshCache()) {
    return res.status(200).json(serializePayload(cachedBcv));
  }

  if (hasUsableStaleCache()) {
    void refreshBcvCache().catch(() => {});
    return res.status(200).json(serializePayload(cachedBcv));
  }

  try {
    const data = await refreshBcvCache();
    return res.status(200).json(serializePayload(data));
  } catch (error) {
    return res.status(502).json({ error: error instanceof Error ? error.message : "Error BCV" });
  }
};
