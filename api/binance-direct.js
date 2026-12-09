"use strict";

const BALANCE_ENDPOINT = "https://www.binance.com/bapi/fiat/v1/public/fiatpayment/agent/get-buy-and-sell-payment-methods";

async function fetchBalanceRate(side) {
  const url = new URL(BALANCE_ENDPOINT);
  url.search = new URLSearchParams({
    businessType: side,
    fiatCurrency: "VES",
    cryptoCurrency: "USDT",
    country: "VE",
  });

  const response = await fetch(url, {
    headers: { Accept: "application/json", "Accept-Language": "es-VE,es;q=0.9" },
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) return null;

  const payload = await response.json();
  if (payload?.success !== true || payload.code !== "000000") return null;
  const methods = payload.data?.paymentMethods;
  if (!Array.isArray(methods)) return null;

  const balance = methods.find((method) => method?.code === `${side}_WALLET_VES` && method.suspended === false);
  const quotation = balance?.quotation;
  if (typeof quotation !== "string" && typeof quotation !== "number") return null;
  const rate = Number(quotation);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido" });
  }

  res.setHeader("Cache-Control", "no-store");
  const [buy, sell] = await Promise.all([
    fetchBalanceRate("BUY").catch(() => null),
    fetchBalanceRate("SELL").catch(() => null),
  ]);

  if (buy === null && sell === null) {
    return res.status(502).json({ error: "Binance Directo no devolvió cotizaciones de Balance VES" });
  }

  if (buy !== null && sell !== null) {
    res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=5");
  }
  return res.status(200).json({ buy, sell, timestamp: Date.now() });
};
