"use strict";

const BINANCE_ENDPOINT = "https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search";
const BINANCE_CACHE_TTL_MS = 5000;
const BINANCE_MAX_STALE_MS = 30000;

let cachedBinance = null;
let inflightBinance = null;

function safeNumber(value) {
  const num = Number.parseFloat(value);
  return Number.isFinite(num) ? num : null;
}

function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timeout));
}

async function fetchBinanceP2P() {
  const payload = {
    asset: "USDT",
    fiat: "VES",
    merchantCheck: false,
    page: 1,
    payTypes: [],
    publisherType: "merchant",
    rows: 20,
    tradeType: "BUY",
  };

  const response = await fetchWithTimeout(BINANCE_ENDPOINT, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": "PulsoCambiario/1.0",
    },
    body: JSON.stringify(payload),
  }, 7000);

  if (!response.ok) {
    throw new Error(`Binance no disponible (${response.status})`);
  }

  const raw = await response.json();
  const list = Array.isArray(raw?.data) ? raw.data : [];
  const prices = [];

  for (const item of list) {
    const adv = item?.adv || {};
    const advertiser = item?.advertiser || {};
    const price = safeNumber(adv.price);
    const finishRate = safeNumber(advertiser.monthFinishRate);

    if (!Number.isFinite(price) || price <= 0) continue;
    if (Number.isFinite(finishRate) && finishRate < 0.85) continue;
    prices.push(price);
  }

  if (!prices.length) {
    throw new Error("Binance no devolvio anuncios validos");
  }

  prices.sort((a, b) => a - b);
  const trim = Math.floor(prices.length * 0.15);
  const core = prices.length >= 7 ? prices.slice(trim, prices.length - trim) : prices;
  const avg = core.reduce((acc, val) => acc + val, 0) / core.length;

  return {
    value: Number(avg.toFixed(3)),
    timestamp: Date.now(),
    samples: prices.length,
    source: "Binance P2P API",
    tradeType: "BUY",
  };
}

function hasFreshCache() {
  return cachedBinance && Date.now() - cachedBinance.cachedAt <= BINANCE_CACHE_TTL_MS;
}

function hasUsableStaleCache() {
  return cachedBinance && Date.now() - cachedBinance.cachedAt <= BINANCE_MAX_STALE_MS;
}

async function refreshBinanceCache() {
  if (inflightBinance) return inflightBinance;

  inflightBinance = fetchBinanceP2P()
    .then((data) => {
      cachedBinance = {
        ...data,
        cachedAt: Date.now(),
      };
      return cachedBinance;
    })
    .finally(() => {
      inflightBinance = null;
    });

  return inflightBinance;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Metodo no permitido" });
  }

  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=5, stale-while-revalidate=30");

  if (hasFreshCache()) {
    return res.status(200).json(cachedBinance);
  }

  if (hasUsableStaleCache()) {
    void refreshBinanceCache().catch(() => {});
    return res.status(200).json(cachedBinance);
  }

  try {
    const data = await refreshBinanceCache();
    return res.status(200).json(data);
  } catch (error) {
    return res.status(502).json({ error: error instanceof Error ? error.message : "Error Binance" });
  }
};
