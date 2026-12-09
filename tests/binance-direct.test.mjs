import assert from "node:assert/strict";
import test from "node:test";
import directHandler from "../api/binance-direct.js";

function responseRecorder() {
  return {
    setHeader() {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      return data;
    },
  };
}

function binanceResponse(paymentMethods) {
  return Response.json({ code: "000000", success: true, data: { paymentMethods } });
}

test("Binance Directo selecciona el código de Balance VES de cada operación", async (t) => {
  const seen = [];
  const quotations = { BUY: "1097.05999994", SELL: "1086.08999996" };
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url.host, "www.binance.com");
    assert.equal(url.searchParams.get("fiatCurrency"), "VES");
    assert.equal(url.searchParams.get("cryptoCurrency"), "USDT");
    assert.equal(url.searchParams.get("country"), "VE");
    const side = url.searchParams.get("businessType");
    seen.push(side);

    return binanceResponse([
      { code: `${side}_P2P`, quotation: "1100", suspended: false },
      { code: `${side}_WALLET_VES`, quotation: quotations[side], suspended: false },
    ]);
  });
  const res = responseRecorder();
  const result = await directHandler({ method: "GET" }, res);
  assert.deepEqual(seen.sort(), ["BUY", "SELL"]);
  assert.equal(res.statusCode, 200);
  assert.equal(result.buy, Number(quotations.BUY));
  assert.equal(result.sell, Number(quotations.SELL));
});

test("Una operación suspendida queda sin cotización aunque Binance incluya P2P", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    const side = url.searchParams.get("businessType");
    return binanceResponse([
      { code: `${side}_P2P`, quotation: "1100", suspended: false },
      { code: `${side}_WALLET_VES`, quotation: "1086.08999996", suspended: side === "BUY" },
    ]);
  });
  const res = responseRecorder();
  const result = await directHandler({ method: "GET" }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(result.buy, null);
  assert.equal(result.sell, 1086.08999996);
});

test("Una respuesta que solo contiene P2P se informa como Balance VES no disponible", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    const side = url.searchParams.get("businessType");
    return binanceResponse([{ code: `${side}_P2P`, quotation: "1100", suspended: false }]);
  });
  const res = responseRecorder();
  const result = await directHandler({ method: "GET" }, res);
  assert.equal(res.statusCode, 502);
  assert.match(result.error, /Balance VES/);
});
