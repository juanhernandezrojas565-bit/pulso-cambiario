"use strict";

const BCV_WEB_URL = "https://www.bcv.org.ve/";
const BCV_FALLBACK_URL = "https://ve.dolarapi.com/v1/dolares/oficial";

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

function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timeout));
}

function cleanHtmlText(value) {
  if (typeof value !== "string") return null;
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function extractBcvFromHtml(html) {
  const usdMatch = html.match(/<div id="dolar"[^>]*>[\s\S]*?<strong>\s*([0-9.,]+)\s*<\/strong>/i);
  if (!usdMatch) throw new Error("No se encontró USD en BCV");

  const value = parseEsDecimal(usdMatch[1]);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("USD BCV inválido");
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
  });

  if (!response.ok) {
    throw new Error(`Fallback BCV no disponible (${response.status})`);
  }

  const payload = await response.json();
  const value = safeNumber(payload?.promedio);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("Fallback BCV devolvió valor inválido");
  }

  return {
    value: Number(value.toFixed(8)),
    sourceTimestamp: parseIsoMs(payload?.fechaActualizacion),
    sourceLabel: null,
    source: "BCV Oficial (dolarapi fallback)",
  };
}

async function fetchBcvOfficial() {
  try {
    const response = await fetchWithTimeout(BCV_WEB_URL, {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Cache-Control": "no-cache",
        Pragma: "no-cache",
        "User-Agent": "PulsoCambiario/1.0",
      },
    });
    if (!response.ok) throw new Error(`BCV HTML ${response.status}`);
    const html = await response.text();
    return extractBcvFromHtml(html);
  } catch {
    return fetchBcvFallback();
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido" });
  }

  res.setHeader("Cache-Control", "no-store");
  try {
    const data = await fetchBcvOfficial();
    return res.status(200).json({
      value: data.value,
      timestamp: Date.now(),
      sourceTimestamp: data.sourceTimestamp ?? null,
      sourceLabel: data.sourceLabel ?? null,
      source: data.source,
    });
  } catch (error) {
    return res.status(502).json({ error: error instanceof Error ? error.message : "Error BCV" });
  }
};
