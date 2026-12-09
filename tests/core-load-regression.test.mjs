import assert from "node:assert/strict";
import test from "node:test";

import { createHarness, flushAsyncWork, wrapFunction } from "./helpers/pulso-app-harness.mjs";

const BCV_URL = "/api/bcv-rate";
const BINANCE_URL = "/api/binance-p2p?tradeType=BOTH";

function createSuccessfulPayloads() {
  return {
    bcv: {
      value: 36.5,
      timestamp: 1_710_000_000_000,
      sourceTimestamp: 1_709_999_900_000,
      sourceLabel: "09/03/2026 08:00 AM",
    },
    binance: {
      buy: 38.12,
      sell: 39.2,
      timestamp: Date.now() - 20_000,
      source: "Binance P2P API",
      method: "quote-price",
    },
  };
}

function seedConverterRates(app) {
  const timestamp = Date.now();
  app.state.rates.bcv.value = 36.5;
  app.state.p2p.reading = { ...createSuccessfulPayloads().binance, timestamp };
}

test("BCV primero y Binance despues: actualiza tarjetas individuales sin guardar una lectura hasta cerrar el ciclo", async () => {
  const { app, fetchController } = createHarness();
  const payloads = createSuccessfulPayloads();
  const primaryModulesSpy = wrapFunction(app, "renderPrimaryModules");

  const updatePromise = app.updateData();

  assert.equal(fetchController.calls.length, 2);

  fetchController.resolveJson(BCV_URL, payloads.bcv);
  await flushAsyncWork();

  assert.equal(app.state.rates.bcv.value, 36.5);
  assert.equal(app.state.p2p.reading, null);
  assert.equal(app.ui.bcvRate.textContent, "36,50");
  assert.equal(app.ui.binanceRate.textContent, "—");
  assert.match(app.ui.bcvUpdated.textContent, /Fecha valor:/);
  assert.match(app.ui.lastGlobalUpdate.textContent, /^Actualizado /);
  assert.equal(app.ui.bcvUpdated.classList.contains("is-refresh-success"), false);
  assert.equal(app.ui.binanceUpdated.textContent, "Última consulta: --");
  assert.equal(app.ui.binanceUpdated.classList.contains("is-refresh-pending"), false);
  assert.equal(primaryModulesSpy.callCount, 0);
  assert.equal(app.state.history.length, 0);

  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await updatePromise;
  await flushAsyncWork();

  assert.equal(app.state.p2p.reading.buy, 38.12);
  assert.equal(app.ui.binanceRate.textContent, "38,12");
  assert.match(app.ui.bcvUpdated.textContent, /Fecha valor:/);
  assert.match(app.ui.binanceUpdated.textContent, /Última consulta:/);
  assert.equal(app.ui.bcvUpdated.classList.contains("is-refresh-success"), false);
  assert.equal(app.ui.binanceUpdated.classList.contains("is-refresh-success"), false);
  assert.equal(primaryModulesSpy.callCount, 1);
  assert.equal(app.state.history.length, 1);
  assert.ok(app.ui.bcvSparkLine.getAttribute("points"));
  assert.ok(app.ui.binanceSparkLine.getAttribute("points"));
});

test("Binance primero y BCV despues: mantiene el mismo cierre seguro de ciclo", async () => {
  const { app, fetchController } = createHarness();
  const payloads = createSuccessfulPayloads();
  const primaryModulesSpy = wrapFunction(app, "renderPrimaryModules");

  const updatePromise = app.updateData();

  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await flushAsyncWork();

  assert.equal(app.state.rates.bcv.value, null);
  assert.equal(app.state.p2p.reading.buy, 38.12);
  assert.equal(app.ui.bcvRate.textContent, "—");
  assert.equal(app.ui.binanceRate.textContent, "38,12");
  assert.equal(app.ui.bcvUpdated.textContent, "Última consulta: --");
  assert.equal(app.ui.bcvUpdated.classList.contains("is-refresh-pending"), false);
  assert.match(app.ui.binanceUpdated.textContent, /Última consulta:/);
  assert.equal(app.ui.binanceUpdated.classList.contains("is-refresh-success"), false);
  assert.equal(primaryModulesSpy.callCount, 0);
  assert.equal(app.state.history.length, 0);

  fetchController.resolveJson(BCV_URL, payloads.bcv);
  await updatePromise;
  await flushAsyncWork();

  assert.equal(app.state.rates.bcv.value, 36.5);
  assert.equal(app.ui.bcvRate.textContent, "36,50");
  assert.match(app.ui.bcvUpdated.textContent, /Fecha valor:/);
  assert.equal(app.ui.bcvUpdated.classList.contains("is-refresh-success"), false);
  assert.equal(primaryModulesSpy.callCount, 1);
  assert.equal(app.state.history.length, 1);
  assert.ok(app.ui.bcvSparkLine.getAttribute("points"));
  assert.ok(app.ui.binanceSparkLine.getAttribute("points"));
});

test("Si una fuente falla y la otra responde, mantiene actualizacion parcial segura sin guardar una lectura incompleta", async () => {
  const { app, fetchController } = createHarness();
  const payloads = createSuccessfulPayloads();
  const primaryModulesSpy = wrapFunction(app, "renderPrimaryModules");

  const updatePromise = app.updateData();

  fetchController.resolveJson(BCV_URL, payloads.bcv);
  await flushAsyncWork();
  fetchController.resolveJson(BINANCE_URL, {}, { ok: false, status: 502 });

  await updatePromise;
  await flushAsyncWork();

  assert.equal(app.state.rates.bcv.value, 36.5);
  assert.equal(app.state.p2p.reading, null);
  assert.equal(app.ui.bcvRate.textContent, "36,50");
  assert.equal(app.ui.binanceRate.textContent, "—");
  assert.match(app.ui.bcvUpdated.textContent, /Actualizado en la última consulta\./);
  assert.match(app.ui.binanceUpdated.textContent, /Sin respuesta en la última consulta\./);
  assert.equal(app.ui.bcvUpdated.classList.contains("is-refresh-success"), true);
  assert.equal(app.ui.binanceUpdated.classList.contains("is-refresh-error"), true);
  assert.equal(primaryModulesSpy.callCount, 0);
  assert.equal(app.state.history.length, 0);
  assert.match(app.ui.statusMessage.textContent, /Actualización parcial ·/);
  assert.match(app.ui.statusMessage.textContent, /Binance P2P no disponible \(502\)/);
  assert.equal(app.ui.statusMessage.classList.contains("hidden"), false);
  assert.equal(app.ui.statusMessage.classList.contains("is-warning"), true);
});

test("Refresh manual durante un ciclo activo no abre un segundo ciclo concurrente", async () => {
  const { app, fetchController } = createHarness();
  const payloads = createSuccessfulPayloads();

  const updatePromise = app.updateData({ manual: true });

  assert.equal(fetchController.calls.length, 2);
  assert.match(app.ui.statusMessage.textContent, /Actualizando · BCV pendiente · P2P pendiente/);
  assert.equal(app.ui.statusMessage.classList.contains("is-info"), true);

  const secondAttempt = app.updateData({ manual: true });
  await secondAttempt;

  assert.equal(fetchController.calls.length, 2);
  assert.equal(app.state.isLoading, true);

  fetchController.resolveJson(BCV_URL, payloads.bcv);
  await flushAsyncWork();

  assert.match(app.ui.statusMessage.textContent, /Actualizando · BCV actualizado · P2P pendiente/);

  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await updatePromise;
  await flushAsyncWork();

  assert.equal(app.state.isLoading, false);
  assert.equal(app.ui.statusMessage.classList.contains("hidden"), true);
});

test("Polling automatico sano no muestra estados de progreso en footers durante el ciclo", async () => {
  const { app, fetchController } = createHarness();
  const payloads = createSuccessfulPayloads();

  const firstCycle = app.updateData();
  fetchController.resolveJson(BCV_URL, payloads.bcv);
  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await firstCycle;
  await flushAsyncWork();

  const secondCycle = app.updateData();
  assert.equal(app.ui.statusMessage.classList.contains("hidden"), true);
  assert.doesNotMatch(app.ui.bcvUpdated.textContent, /Consultando fuente|Actualizado en esta consulta/);
  assert.doesNotMatch(app.ui.binanceUpdated.textContent, /Consultando fuente|Actualizado en esta consulta/);

  fetchController.resolveJson(BCV_URL, {
    ...payloads.bcv,
    value: 36.8,
    timestamp: payloads.bcv.timestamp + 10_000,
    sourceLabel: "09/03/2026 08:05 AM",
  });
  await flushAsyncWork();

  assert.equal(app.ui.statusMessage.classList.contains("hidden"), true);
  assert.doesNotMatch(app.ui.bcvUpdated.textContent, /Consultando fuente|Actualizado en esta consulta/);
  assert.doesNotMatch(app.ui.binanceUpdated.textContent, /Consultando fuente|Actualizado en esta consulta/);

  fetchController.resolveJson(BINANCE_URL, {
    ...payloads.binance,
    buy: 38.4,
    timestamp: payloads.binance.timestamp + 10_000,
  });
  await secondCycle;
  await flushAsyncWork();

  assert.equal(app.ui.statusMessage.classList.contains("hidden"), true);
  assert.doesNotMatch(app.ui.bcvUpdated.textContent, /Consultando fuente|Actualizado en esta consulta/);
  assert.doesNotMatch(app.ui.binanceUpdated.textContent, /Consultando fuente|Actualizado en esta consulta/);
});

test("El polling automatico no se solapa con un ciclo activo", async () => {
  const { app, fetchController, intervals } = createHarness();
  app.setFunction("renderPresets", () => {});
  wrapFunction(app, "renderPrimaryModules", { callThrough: false });

  await app.init();

  assert.deepEqual(fetchController.calls.map(({ url }) => url), [
    BCV_URL, BINANCE_URL, "/api/binance-direct",
  ]);
  assert.equal(intervals.length, 2);
  assert.equal(intervals[0].delay, app.getUpdateIntervalMs());
  assert.equal(app.state.isLoading, true);

  intervals[0].callback();
  await flushAsyncWork();

  assert.equal(fetchController.calls.length, 3);
  assert.equal(app.state.isLoading, true);
});

test("P2P refleja cambios de compra y venta mientras el BCV sigue en consulta", async () => {
  const { app, fetchController, intervals } = createHarness();
  const payloads = createSuccessfulPayloads();
  await app.init();

  fetchController.resolveJson(BINANCE_URL, { ...payloads.binance, buy: 38.121 });
  await flushAsyncWork();
  assert.equal(app.ui.binanceRate.textContent, "38,121");
  assert.equal(app.ui.binanceSellRate.textContent, "39,20");
  assert.equal(app.ui.converterResults.binance.rate.textContent, "38,121 Bs/USDT");

  intervals[0].callback();
  assert.equal(fetchController.calls.filter(({ url }) => url === BCV_URL).length, 1);
  assert.equal(fetchController.calls.filter(({ url }) => url === BINANCE_URL).length, 2);
  fetchController.resolveJson(BINANCE_URL, {
    ...payloads.binance,
    buy: 38.121,
    sell: 39.203,
    timestamp: payloads.binance.timestamp + 5000,
  });
  await flushAsyncWork();
  assert.equal(app.ui.binanceRate.textContent, "38,121");
  assert.equal(app.ui.binanceSellRate.textContent, "39,203");
  assert.match(app.ui.p2pHistoryRows.innerHTML, /<td>38,121<\/td><td>39,203<\/td>/);
  assert.equal(app.state.p2p.history.length, 2);

  fetchController.resolveJson(BCV_URL, payloads.bcv);
  await flushAsyncWork();
  assert.equal(app.ui.bcvRate.textContent, "36,50");
  assert.equal(app.state.isLoading, false);
});

test("Convertidor: preset Bs 5.000 en VES -> USDT se interpreta como cinco mil y no como cinco", () => {
  const { app } = createHarness();
  const renderCalculator = app.getFunction("renderCalculator");
  seedConverterRates(app);

  app.state.converter.from = "VES";
  app.ui.amountInput.value = "5.000";
  renderCalculator();

  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "136,99 USD");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "131,16 USDT");
  assert.equal(app.ui.calcDiffAmount.textContent, "-5,82 USDT");
});

test("Convertidor: preset Bs 10.000 en VES -> USDT se interpreta como diez mil", () => {
  const { app } = createHarness();
  const renderCalculator = app.getFunction("renderCalculator");
  seedConverterRates(app);

  app.state.converter.from = "VES";
  app.ui.amountInput.value = "10.000";
  renderCalculator();

  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "273,97 USD");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "262,33 USDT");
  assert.equal(app.ui.calcDiffAmount.textContent, "-11,64 USDT");
});

test("Convertidor: input manual acepta miles y decimales en formatos es-VE y en-US", () => {
  const { app } = createHarness();
  const parseLocaleNumber = app.getFunction("parseLocaleNumber");
  const renderCalculator = app.getFunction("renderCalculator");
  seedConverterRates(app);

  assert.equal(parseLocaleNumber("Bs 12.345,67"), 12345.67);
  assert.equal(parseLocaleNumber("12,345.67"), 12345.67);
  assert.equal(parseLocaleNumber("5.123"), 5.123);

  app.state.converter.from = "VES";
  app.ui.amountInput.value = "Bs 12.345,67";
  renderCalculator();

  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "338,24 USD");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "323,86 USDT");
});

test("Convertidor: presets en USDT -> VES aplican la cotización P2P de venta", () => {
  const { app } = createHarness();
  const renderCalculator = app.getFunction("renderCalculator");
  seedConverterRates(app);

  app.state.converter.from = "USDT";
  app.ui.amountInput.value = "1.000";
  renderCalculator();

  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "36.500,00 Bs");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "39.200,00 Bs");
  assert.equal(app.ui.calcDiffAmount.textContent, "+2.700,00 Bs");
});

test("Convertidor: Compra y Venta recuerdan el último monto de cada moneda", () => {
  const { app } = createHarness();
  const bindEvents = app.getFunction("bindEvents");
  seedConverterRates(app);
  bindEvents();

  app.state.converter.from = "VES";
  app.ui.amountInput.value = "5.000";
  app.ui.amountInput.dispatch("input");

  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "136,99 USD");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "131,16 USDT");

  app.ui.calcSell.dispatch("click");

  assert.equal(app.state.converter.from, "USDT");
  assert.equal(app.ui.calcHaveUnit.textContent, "USDT");
  assert.equal(app.ui.amountInput.value, "100");
  assert.equal(app.ui.calcAmountLabel.textContent, "USDT que quieres vender");
  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "3.650,00 Bs");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "3.920,00 Bs");
  app.ui.amountInput.value = "50";
  app.ui.amountInput.dispatch("input");

  app.ui.calcBuy.dispatch("click");

  assert.equal(app.state.converter.from, "VES");
  assert.equal(app.ui.amountInput.value, "5.000");
  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "136,99 USD");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "131,16 USDT");
  app.ui.calcReceive.dispatch("click");
  assert.equal(app.ui.calcReceive.getAttribute("aria-pressed"), "true");
  assert.equal(app.ui.amountInput.value, "50");
});

test("Convertidor: estado vacio mantiene resultados y diff en blanco seguro", () => {
  const { app } = createHarness();
  const renderCalculator = app.getFunction("renderCalculator");
  seedConverterRates(app);

  app.state.converter.from = "VES";
  app.ui.amountInput.value = "";
  renderCalculator();

  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "—");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "—");
  assert.equal(app.ui.calcDiffAmount.textContent, "—");
  assert.equal(app.ui.calcDiffPct.textContent, "");
});

test("Compra de USDT con Binance Directo calcula lo recibido y los bolívares necesarios", () => {
  const { app } = createHarness();
  seedConverterRates(app);
  app.state.direct.reading = { buy: 39.4, sell: 40, timestamp: Date.now() };
  app.state.converter.from = "VES";
  app.getFunction("bindEvents")();

  app.ui.amountInput.value = "1.000";
  app.ui.amountInput.dispatch("input");
  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "27,40 USD");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "26,23 USDT");
  assert.equal(app.ui.converterResults.direct.calculated.textContent, "25,00 USDT");
  assert.equal(app.ui.converterResults.direct.fixedLabel.textContent, "Entregas");
  assert.equal(app.ui.converterResults.direct.fixed.textContent, "1.000,00 Bs");
  assert.equal(app.ui.converterResults.direct.rate.textContent, "40,00 Bs/USDT · Tasa efectiva");
  assert.equal(app.ui.calcComparison.textContent, "Con Binance P2P recibirías 1,23 USDT más que con Directo.");
  assert.equal(app.ui.directFeeDetail.textContent, "Depósito 1,5 % incluido · 15,00 Bs");

  app.ui.calcReceive.dispatch("click");
  assert.equal(app.ui.amountUnit.textContent, "USDT");
  assert.equal(app.ui.converterResults.direct.calculatedLabel.textContent, "Entregas");
  app.ui.amountInput.value = "50";
  app.ui.amountInput.dispatch("input");

  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "1.825,00 Bs");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "1.906,00 Bs");
  assert.equal(app.ui.converterResults.direct.calculated.textContent, "2.000,00 Bs");
  assert.equal(app.ui.converterResults.direct.fixedLabel.textContent, "Recibes");
  assert.equal(app.ui.converterResults.direct.fixed.textContent, "50,00 USDT");
  assert.equal(app.ui.converterResults.bcv.fixed.textContent, "50,00 USD");
  assert.equal(app.ui.directFeeDetail.textContent, "Depósito 1,5 % incluido · 30,00 Bs");
  assert.equal(app.ui.calcComparison.textContent, "Con Binance P2P entregarías 94,00 Bs menos que con Directo.");
  assert.equal(app.ui.directDiffBcv.textContent, "+175,00 Bs");
});

test("Venta de USDT compara ambas tasas de venta y permite fijar los bolívares a recibir", () => {
  const { app } = createHarness();
  seedConverterRates(app);
  app.state.direct.reading = { buy: 39.4, sell: 40, timestamp: Date.now() };
  app.getFunction("bindEvents")();
  app.ui.calcSell.dispatch("click");

  app.ui.amountInput.value = "50";
  app.ui.amountInput.dispatch("input");
  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "1.825,00 Bs");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "1.960,00 Bs");
  assert.equal(app.ui.converterResults.direct.calculated.textContent, "1.994,00 Bs");
  assert.equal(app.ui.calcComparison.textContent, "Con Binance Directo recibirías 34,00 Bs más que con P2P.");
  assert.equal(app.ui.directFeeDetail.textContent, "Retiro 0,3 % incluido · 6,00 Bs");

  app.ui.calcReceive.dispatch("click");
  assert.equal(app.ui.amountUnit.textContent, "Bs");
  app.ui.amountInput.value = "1.000";
  app.ui.amountInput.dispatch("input");
  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "27,40 USD");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "25,51 USDT");
  assert.equal(app.ui.converterResults.direct.calculated.textContent, "25,08 USDT");
  assert.equal(app.ui.directFeeDetail.textContent, "Retiro 0,3 % incluido · 3,01 Bs");
});

test("El cargo fijo de P2P reduce lo que se recibe o aumenta lo que se entrega según la moneda", () => {
  const { app } = createHarness();
  seedConverterRates(app);
  app.state.converter.from = "VES";
  app.getFunction("bindEvents")();

  app.ui.amountInput.value = "1000";
  app.ui.amountInput.dispatch("input");
  app.ui.p2pFeeUnit.value = "VES";
  app.ui.p2pFeeAmount.value = "20,00";
  app.ui.p2pFeeAmount.dispatch("input");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "25,71 USDT");
  assert.equal(app.ui.p2pFeeDetail.textContent, "Cargo: 20,00 Bs");
  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "27,40 USD");

  app.ui.calcReceive.dispatch("click");
  app.ui.amountInput.value = "50";
  app.ui.amountInput.dispatch("input");
  app.ui.p2pFeeAmount.value = "1";
  app.ui.p2pFeeUnit.value = "USDT";
  app.ui.p2pFeeUnit.dispatch("change");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "1.944,12 Bs");

  app.ui.calcSell.dispatch("click");
  app.ui.amountInput.value = "1000";
  app.ui.amountInput.dispatch("input");
  app.ui.p2pFeeAmount.value = "25";
  app.ui.p2pFeeUnit.value = "VES";
  app.ui.p2pFeeUnit.dispatch("change");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "26,15 USDT");

  app.ui.calcHave.dispatch("click");
  app.ui.amountInput.value = "50";
  app.ui.amountInput.dispatch("input");
  app.ui.p2pFeeAmount.value = "3";
  app.ui.p2pFeeUnit.value = "USDT";
  app.ui.p2pFeeUnit.dispatch("change");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "1.842,40 Bs");
});

test("Un cargo P2P inválido o mayor al importe disponible solo afecta el cálculo P2P", () => {
  const { app } = createHarness();
  seedConverterRates(app);
  app.state.converter.from = "VES";
  app.ui.amountInput.value = "1000";
  app.state.direct.reading = { buy: 39.4, sell: 40, timestamp: Date.now() };
  const renderCalculator = app.getFunction("renderCalculator");

  app.ui.p2pFeeAmount.value = "5%";
  renderCalculator();
  assert.equal(app.ui.p2pFeeAmount.getAttribute("aria-invalid"), "true");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "—");
  assert.equal(app.ui.converterResults.direct.calculated.textContent, "25,00 USDT");

  app.ui.p2pFeeAmount.value = "1500";
  renderCalculator();
  assert.equal(app.ui.p2pFeeAmount.getAttribute("aria-invalid"), "false");
  assert.equal(app.ui.p2pFeeDetail.textContent, "El cargo consume el monto disponible");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "—");
  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "27,40 USD");
});

test("Una lectura parcial P2P conserva la compra cuando falta la venta y la recupera en otra consulta", async () => {
  const { app, fetchController } = createHarness();
  const payloads = createSuccessfulPayloads();
  app.state.direct.reading = { buy: 39.4, sell: 40, timestamp: Date.now() };
  app.state.converter.from = "USDT";
  app.ui.amountInput.value = "50";

  const partial = app.updateData();
  fetchController.resolveJson(BCV_URL, payloads.bcv);
  fetchController.resolveJson(BINANCE_URL, { ...payloads.binance, sell: null });
  await partial;
  await flushAsyncWork();

  assert.equal(app.ui.converterResults.bcv.calculated.textContent, "1.825,00 Bs");
  assert.equal(app.ui.binanceRate.textContent, "38,12");
  assert.equal(app.ui.binanceSellRate.textContent, "—");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "—");
  assert.equal(app.ui.converterResults.direct.calculated.textContent, "1.994,00 Bs");
  assert.equal(app.ui.calcComparison.classList.contains("hidden"), true);
  assert.equal(app.ui.p2pStatus.textContent, "Venta P2P sin cotización.");
  assert.equal(app.state.p2p.history.length, 1);

  const updated = app.updateData();
  fetchController.resolveJson(BCV_URL, payloads.bcv);
  fetchController.resolveJson(BINANCE_URL, { ...payloads.binance, timestamp: payloads.binance.timestamp + 10_000 });
  await updated;
  await flushAsyncWork();

  assert.equal(app.ui.binanceRate.textContent, "38,12");
  assert.equal(app.ui.binanceSellRate.textContent, "39,20");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "1.960,00 Bs");
  assert.equal(app.ui.p2pStatus.classList.contains("hidden"), true);
  assert.equal(app.state.p2p.history.length, 2);
});

test("El tablero arranca y vuelve a consultar tasas si el almacenamiento está bloqueado", async () => {
  const blockedStorage = {
    getItem() { throw new Error("Almacenamiento bloqueado"); },
    setItem() { throw new Error("Almacenamiento bloqueado"); },
  };
  const { app, fetchController, intervals } = createHarness({ storage: blockedStorage });
  const payloads = createSuccessfulPayloads();

  await app.init();
  assert.equal(app.ui.amountInput.value, "100.000");
  fetchController.resolveJson(BCV_URL, payloads.bcv);
  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await flushAsyncWork();

  assert.equal(app.state.history.length, 1);
  assert.equal(app.state.isLoading, false);
  intervals[0].callback();
  assert.equal(fetchController.calls.length, 5);
  fetchController.resolveJson(BCV_URL, payloads.bcv);
  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await flushAsyncWork();
  assert.equal(app.state.isLoading, false);
});

test("El historial guarda cambios P2P y una cotización antigua vence sin sustituirla con Balance VES", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { app, fetchController } = createHarness();
  const payloads = createSuccessfulPayloads();
  app.state.direct.reading = { buy: 39.4, sell: 40, timestamp: now };
  app.ui.amountInput.value = "1.000";

  for (const timestamp of [payloads.binance.timestamp, payloads.binance.timestamp, payloads.binance.timestamp + 5000]) {
    await app.updateData();
    fetchController.resolveJson(BCV_URL, payloads.bcv);
    fetchController.resolveJson(BINANCE_URL, { ...payloads.binance, timestamp });
    await flushAsyncWork();
  }
  assert.equal(app.state.p2p.history.length, 1);
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "26,23 USDT");
  assert.match(app.ui.p2pHistoryRows.innerHTML, /<td>38,12<\/td><td>39,20<\/td>/);

  now += 120_001;
  await app.updateData();
  fetchController.resolveJson(BCV_URL, payloads.bcv);
  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await flushAsyncWork();

  assert.equal(app.ui.p2pStatus.textContent, "Cotización P2P vencida.");
  assert.equal(app.ui.binanceRate.textContent, "—");
  assert.equal(app.ui.binanceSellRate.textContent, "—");
  assert.equal(app.ui.spreadPct.textContent, "—");
  assert.equal(app.ui.converterResults.binance.calculated.textContent, "—");
  assert.equal(app.ui.converterResults.direct.calculated.textContent, "25,00 USDT");
  assert.equal(app.state.p2p.history.length, 1);
});
