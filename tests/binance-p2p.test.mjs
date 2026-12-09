import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);

function freshHandler() {
  const path = require.resolve("../api/binance-p2p.js");
  delete require.cache[path];
  return require(path);
}

async function request(handler, tradeType) {
  const headers = {};
  const response = {
    setHeader(name, value) { headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(body) { return body; },
  };
  const url = tradeType ? `/api/binance-p2p?tradeType=${tradeType}` : "/api/binance-p2p";
  const body = await handler({ method: "GET", url }, response);
  return { status: response.code, headers, body };
}

function quoteResponse(price, overrides = {}) {
  return Response.json({ success: true, code: "000000", data: { fiat: "VES", asset: "USDT", price, ...overrides } });
}

test("La API entrega los precios exactos de Binance y comparte la consulta con las rutas individuales", async (t) => {
  const handler = freshHandler();
  let now = 1_800_000_000_000;
  t.mock.method(Date, "now", () => now);
  let buyPrice = 1097.999;
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url.origin, "https://www.binance.com");
    assert.equal(url.pathname, "/bapi/c2c/v1/public/c2c/agent/quote-price");
    assert.equal(url.searchParams.get("asset"), "USDT");
    assert.equal(url.searchParams.get("fiat"), "VES");
    const side = url.searchParams.get("tradeType");
    requests.push(side);
    return quoteResponse(side === "BUY" ? buyPrice : "1110.001");
  });

  const [buy, sell, pair] = await Promise.all([request(handler), request(handler, "SELL"), request(handler, "BOTH")]);
  assert.deepEqual(requests, ["BUY", "SELL"]);
  assert.equal(pair.status, 200);
  assert.equal(buy.body.value, 1097.999);
  assert.equal(sell.body.value, 1110.001);
  assert.deepEqual(pair.body.samples, { buy: 1, sell: 1 });
  assert.equal(pair.body.buy, buy.body.value);
  assert.equal(pair.body.sell, sell.body.value);
  assert.equal(pair.body.timestamp, buy.body.timestamp);
  assert.equal(pair.body.timestamp, sell.body.timestamp);
  assert.equal(pair.body.method, "quote-price");
  assert.equal(pair.headers["Vercel-CDN-Cache-Control"], "public, s-maxage=3");

  buyPrice = 1098.001;
  now += 1000;
  const cached = await request(handler, "BOTH");
  assert.equal(requests.length, 2);
  assert.equal(cached.body.timestamp, pair.body.timestamp);
  assert.equal(cached.body.buy, 1097.999);
  assert.equal(cached.headers["Vercel-CDN-Cache-Control"], "public, s-maxage=2");

  now += 4000;
  const refreshed = await request(handler, "BOTH");
  assert.equal(requests.length, 4);
  assert.equal(refreshed.body.timestamp, now);
  assert.equal(refreshed.body.buy, 1098.001);
  assert.equal(refreshed.body.sell, 1110.001);
});

test("Una respuesta con otro par queda fuera y el precio válido del otro lado sigue disponible", async (t) => {
  const handler = freshHandler();
  t.mock.method(globalThis, "fetch", async (url) =>
    url.searchParams.get("tradeType") === "BUY"
      ? quoteResponse(1098)
      : quoteResponse(1100, { fiat: "USD" }),
  );
  const pair = await request(handler, "BOTH");
  assert.equal(pair.status, 200);
  assert.equal(pair.body.buy, 1098);
  assert.equal(pair.body.sell, null);
  assert.equal(pair.headers["Vercel-CDN-Cache-Control"], undefined);
  const sell = await request(handler, "SELL");
  assert.equal(sell.status, 502);
  assert.match(sell.body.error, /respuesta inválida/);
});

test("Un fallo de Binance deja la lectura sin cotización y permite reintentar después de la caché breve", async (t) => {
  const handler = freshHandler();
  let now = 1_800_000_000_000;
  let outage = true;
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async () =>
    outage ? new Response(null, { status: 503 }) : quoteResponse(1098),
  );
  assert.equal((await request(handler, "BOTH")).status, 502);
  outage = false;
  now += 3000;
  assert.equal((await request(handler, "BOTH")).status, 200);
});
