"use strict";

const QUOTE_URL = "https://www.binance.com/bapi/c2c/v1/public/c2c/agent/quote-price";
const CACHE_MS = 3000;
const SOURCE = "Binance P2P API";
const METHOD = "quote-price";

let cached = null;
let pending = null;

async function readSide(tradeType) {
  const url = new URL(QUOTE_URL);
  url.search = new URLSearchParams({ fiat: "VES", asset: "USDT", tradeType });
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "PulsoCambiario/1.0" },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Binance P2P no disponible (${response.status})`);

  const body = await response.json();
  const quote = body?.data;
  if (body?.success !== true || body.code !== "000000" || quote?.fiat !== "VES" || quote.asset !== "USDT") {
    throw new Error("Binance P2P devolvió una respuesta inválida");
  }

  const price = (typeof quote.price === "string" || typeof quote.price === "number") ? Number(quote.price) : NaN;
  if (!Number.isFinite(price) || price <= 0) throw new Error("Binance P2P sin cotización de USDT/VES");
  return price;
}

async function readSnapshot() {
  const [buy, sell] = await Promise.allSettled([readSide("BUY"), readSide("SELL")]);
  const snapshot = {
    buy: buy.status === "fulfilled" ? buy.value : null,
    sell: sell.status === "fulfilled" ? sell.value : null,
    samples: { buy: Number(buy.status === "fulfilled"), sell: Number(sell.status === "fulfilled") },
    timestamp: Date.now(),
    source: SOURCE,
    method: METHOD,
  };
  const errors = { buy: buy.reason?.message, sell: sell.reason?.message };
  const complete = snapshot.buy !== null && snapshot.sell !== null;
  cached = { snapshot, errors, complete, expiresAt: snapshot.timestamp + CACHE_MS };
  return cached;
}

function getSnapshot() {
  if (cached && cached.expiresAt > Date.now()) return cached;
  if (!pending) pending = readSnapshot().finally(() => { pending = null; });
  return pending;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido" });
  }

  res.setHeader("Cache-Control", "no-store");
  const tradeTypes = new URL(req.url || "/", "http://localhost").searchParams.getAll("tradeType");
  const tradeType = tradeTypes[0] ?? "BUY";
  if (tradeTypes.length > 1 || !["BUY", "SELL", "BOTH"].includes(tradeType)) {
    return res.status(400).json({ error: "La operación debe ser BUY, SELL o BOTH" });
  }

  const { snapshot, errors, complete, expiresAt } = await getSnapshot();
  const side = tradeType.toLowerCase();
  if (tradeType === "BOTH" ? snapshot.buy === null && snapshot.sell === null : snapshot[side] === null) {
    return res.status(502).json({ error: errors[side] || errors.buy || errors.sell || "Binance P2P sin cotización" });
  }

  const ttl = Math.floor((expiresAt - Date.now()) / 1000);
  if (complete && ttl > 0) res.setHeader("Vercel-CDN-Cache-Control", `public, s-maxage=${ttl}`);

  if (tradeType === "BOTH") return res.status(200).json(snapshot);
  return res.status(200).json({
    value: snapshot[side],
    timestamp: snapshot.timestamp,
    samples: snapshot.samples[side],
    source: snapshot.source,
    method: snapshot.method,
    tradeType,
  });
};
