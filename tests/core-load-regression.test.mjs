import assert from "node:assert/strict";
import test from "node:test";

import { createHarness, flushAsyncWork, wrapFunction } from "./helpers/pulso-app-harness.mjs";

const BCV_URL = "/api/bcv-rate";
const BINANCE_URL = "/api/binance-p2p";

function createSuccessfulPayloads() {
  return {
    bcv: {
      value: 36.5,
      timestamp: 1_710_000_000_000,
      sourceTimestamp: 1_709_999_900_000,
      sourceLabel: "09/03/2026 08:00 AM",
    },
    binance: {
      value: 38.12,
      timestamp: 1_710_000_000_500,
    },
  };
}

function disableHeavyRenderPath(app) {
  app.setFunction("renderDeferredModules", () => {});
}

function seedConverterRates(app) {
  app.state.rates.bcv.value = 36.5;
  app.state.rates.binance.value = 38.12;
}

test("BCV primero y Binance despues: actualiza tarjetas individuales sin recalcular derivados hasta cerrar ciclo", async () => {
  const { app, fetchController, idleCallbacks } = createHarness();
  const payloads = createSuccessfulPayloads();
  const primaryModulesSpy = wrapFunction(app, "renderPrimaryModules");
  disableHeavyRenderPath(app);

  const updatePromise = app.updateData();

  assert.equal(fetchController.calls.length, 2);

  fetchController.resolveJson(BCV_URL, payloads.bcv);
  await flushAsyncWork();

  assert.equal(app.state.rates.bcv.value, 36.5);
  assert.equal(app.state.rates.binance.value, null);
  assert.equal(app.ui.bcvRate.textContent, "36,50 Bs/USD");
  assert.equal(app.ui.binanceRate.textContent, "-- Bs/USDT");
  assert.match(app.ui.bcvUpdated.textContent, /Fecha valor BCV:/);
  assert.equal(app.ui.bcvUpdated.classList.contains("is-refresh-success"), false);
  assert.equal(app.ui.binanceUpdated.textContent, "Ultima actualizacion: --");
  assert.equal(app.ui.binanceUpdated.classList.contains("is-refresh-pending"), false);
  assert.equal(primaryModulesSpy.callCount, 0);
  assert.equal(app.state.history.length, 0);
  assert.equal(idleCallbacks.length, 0);

  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await updatePromise;
  await flushAsyncWork();

  assert.equal(app.state.rates.binance.value, 38.12);
  assert.equal(app.ui.binanceRate.textContent, "38,12 Bs/USDT");
  assert.match(app.ui.bcvUpdated.textContent, /Fecha valor BCV:/);
  assert.match(app.ui.binanceUpdated.textContent, /Ultima actualizacion:/);
  assert.equal(app.ui.bcvUpdated.classList.contains("is-refresh-success"), false);
  assert.equal(app.ui.binanceUpdated.classList.contains("is-refresh-success"), false);
  assert.equal(primaryModulesSpy.callCount, 1);
  assert.equal(app.state.history.length, 1);
  assert.equal(idleCallbacks.length, 1);
});

test("Binance primero y BCV despues: mantiene el mismo cierre seguro de ciclo", async () => {
  const { app, fetchController, idleCallbacks } = createHarness();
  const payloads = createSuccessfulPayloads();
  const primaryModulesSpy = wrapFunction(app, "renderPrimaryModules");
  disableHeavyRenderPath(app);

  const updatePromise = app.updateData();

  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await flushAsyncWork();

  assert.equal(app.state.rates.bcv.value, null);
  assert.equal(app.state.rates.binance.value, 38.12);
  assert.equal(app.ui.bcvRate.textContent, "-- Bs/USD");
  assert.equal(app.ui.binanceRate.textContent, "38,12 Bs/USDT");
  assert.equal(app.ui.bcvUpdated.textContent, "Ultima actualizacion: --");
  assert.equal(app.ui.bcvUpdated.classList.contains("is-refresh-pending"), false);
  assert.match(app.ui.binanceUpdated.textContent, /Ultima actualizacion:/);
  assert.equal(app.ui.binanceUpdated.classList.contains("is-refresh-success"), false);
  assert.equal(primaryModulesSpy.callCount, 0);
  assert.equal(app.state.history.length, 0);
  assert.equal(idleCallbacks.length, 0);

  fetchController.resolveJson(BCV_URL, payloads.bcv);
  await updatePromise;
  await flushAsyncWork();

  assert.equal(app.state.rates.bcv.value, 36.5);
  assert.equal(app.ui.bcvRate.textContent, "36,50 Bs/USD");
  assert.match(app.ui.bcvUpdated.textContent, /Fecha valor BCV:/);
  assert.equal(app.ui.bcvUpdated.classList.contains("is-refresh-success"), false);
  assert.equal(primaryModulesSpy.callCount, 1);
  assert.equal(app.state.history.length, 1);
  assert.equal(idleCallbacks.length, 1);
});

test("Si una fuente falla y la otra responde, mantiene actualizacion parcial segura sin contaminar historial ni derivados", async () => {
  const { app, fetchController, idleCallbacks } = createHarness();
  const payloads = createSuccessfulPayloads();
  const primaryModulesSpy = wrapFunction(app, "renderPrimaryModules");
  disableHeavyRenderPath(app);

  const updatePromise = app.updateData();

  fetchController.resolveJson(BCV_URL, payloads.bcv);
  await flushAsyncWork();
  fetchController.resolveJson(BINANCE_URL, {}, { ok: false, status: 502 });

  await updatePromise;
  await flushAsyncWork();

  assert.equal(app.state.rates.bcv.value, 36.5);
  assert.equal(app.state.rates.binance.value, null);
  assert.equal(app.ui.bcvRate.textContent, "36,50 Bs/USD");
  assert.equal(app.ui.binanceRate.textContent, "-- Bs/USDT");
  assert.match(app.ui.bcvUpdated.textContent, /Actualizado en el ultimo refresh\./);
  assert.match(app.ui.binanceUpdated.textContent, /Sin respuesta en el ultimo refresh\./);
  assert.equal(app.ui.bcvUpdated.classList.contains("is-refresh-success"), true);
  assert.equal(app.ui.binanceUpdated.classList.contains("is-refresh-error"), true);
  assert.equal(primaryModulesSpy.callCount, 0);
  assert.equal(app.state.history.length, 0);
  assert.equal(idleCallbacks.length, 0);
  assert.match(app.ui.statusMessage.textContent, /Actualizacion parcial:/);
  assert.match(app.ui.statusMessage.textContent, /Binance API no disponible \(502\)/);
  assert.equal(app.ui.statusMessage.classList.contains("hidden"), false);
  assert.equal(app.ui.statusMessage.classList.contains("is-warning"), true);
});

test("Refresh manual durante un ciclo activo no abre un segundo ciclo concurrente", async () => {
  const { app, fetchController } = createHarness();
  const payloads = createSuccessfulPayloads();
  disableHeavyRenderPath(app);

  const updatePromise = app.updateData({ manual: true });
  const tokenAfterFirstStart = app.state.deferredModulesToken;

  assert.equal(fetchController.calls.length, 2);
  assert.equal(tokenAfterFirstStart, 1);
  assert.match(app.ui.statusMessage.textContent, /Refresh manual en curso: BCV pendiente \| Binance pendiente/);
  assert.equal(app.ui.statusMessage.classList.contains("is-info"), true);

  const secondAttempt = app.updateData({ manual: true });
  await secondAttempt;

  assert.equal(fetchController.calls.length, 2);
  assert.equal(app.state.deferredModulesToken, tokenAfterFirstStart);
  assert.equal(app.state.isLoading, true);

  fetchController.resolveJson(BCV_URL, payloads.bcv);
  await flushAsyncWork();

  assert.match(app.ui.statusMessage.textContent, /Refresh manual en curso: BCV actualizado \| Binance pendiente/);

  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await updatePromise;
  await flushAsyncWork();

  assert.equal(app.state.isLoading, false);
  assert.equal(app.ui.statusMessage.classList.contains("hidden"), true);
});

test("Polling automatico sano no muestra estados de progreso en footers durante el ciclo", async () => {
  const { app, fetchController } = createHarness();
  const payloads = createSuccessfulPayloads();
  disableHeavyRenderPath(app);

  const firstCycle = app.updateData();
  fetchController.resolveJson(BCV_URL, payloads.bcv);
  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await firstCycle;
  await flushAsyncWork();

  const secondCycle = app.updateData();
  assert.equal(app.ui.statusMessage.classList.contains("hidden"), true);
  assert.doesNotMatch(app.ui.bcvUpdated.textContent, /Consultando fuente|Actualizado en este refresh/);
  assert.doesNotMatch(app.ui.binanceUpdated.textContent, /Consultando fuente|Actualizado en este refresh/);

  fetchController.resolveJson(BCV_URL, {
    ...payloads.bcv,
    value: 36.8,
    timestamp: payloads.bcv.timestamp + 10_000,
    sourceLabel: "09/03/2026 08:05 AM",
  });
  await flushAsyncWork();

  assert.equal(app.ui.statusMessage.classList.contains("hidden"), true);
  assert.doesNotMatch(app.ui.bcvUpdated.textContent, /Consultando fuente|Actualizado en este refresh/);
  assert.doesNotMatch(app.ui.binanceUpdated.textContent, /Consultando fuente|Actualizado en este refresh/);

  fetchController.resolveJson(BINANCE_URL, {
    ...payloads.binance,
    value: 38.4,
    timestamp: payloads.binance.timestamp + 10_000,
  });
  await secondCycle;
  await flushAsyncWork();

  assert.equal(app.ui.statusMessage.classList.contains("hidden"), true);
  assert.doesNotMatch(app.ui.bcvUpdated.textContent, /Consultando fuente|Actualizado en este refresh/);
  assert.doesNotMatch(app.ui.binanceUpdated.textContent, /Consultando fuente|Actualizado en este refresh/);
});

test("El polling automatico no se solapa con un ciclo activo", async () => {
  const { app, fetchController, intervals } = createHarness();
  disableHeavyRenderPath(app);
  app.setFunction("renderPresets", () => {});
  app.setFunction("bootstrapHistoryFromCurrent", () => {});
  app.setFunction("updateSidebarActiveLink", () => {});
  wrapFunction(app, "renderPrimaryModules", { callThrough: false });

  await app.init();

  assert.equal(fetchController.calls.length, 2);
  assert.equal(intervals.length, 1);
  assert.equal(intervals[0].delay, app.getUpdateIntervalMs());
  assert.equal(app.state.isLoading, true);

  intervals[0].callback();
  await flushAsyncWork();

  assert.equal(fetchController.calls.length, 2);
  assert.equal(app.state.deferredModulesToken, 1);
  assert.equal(app.state.isLoading, true);
});

test("Convertidor: preset Bs 5.000 en VES -> USDT se interpreta como cinco mil y no como cinco", () => {
  const { app } = createHarness();
  const renderCalculator = app.getFunction("renderCalculator");
  seedConverterRates(app);

  app.state.converter.from = "VES";
  app.state.converter.amountText = "5.000";
  renderCalculator();

  assert.equal(app.ui.bcvResult.textContent, "136,99 USDT");
  assert.equal(app.ui.binanceResult.textContent, "131,16 USDT");
  assert.equal(app.ui.calcDiffAmount.textContent, "-5,82 USDT");
});

test("Convertidor: preset Bs 10.000 en VES -> USDT se interpreta como diez mil", () => {
  const { app } = createHarness();
  const renderCalculator = app.getFunction("renderCalculator");
  seedConverterRates(app);

  app.state.converter.from = "VES";
  app.state.converter.amountText = "10.000";
  renderCalculator();

  assert.equal(app.ui.bcvResult.textContent, "273,97 USDT");
  assert.equal(app.ui.binanceResult.textContent, "262,33 USDT");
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
  app.state.converter.amountText = "";
  app.ui.amountInput.value = "Bs 12.345,67";
  renderCalculator();

  assert.equal(app.ui.bcvResult.textContent, "338,24 USDT");
  assert.equal(app.ui.binanceResult.textContent, "323,86 USDT");
});

test("Convertidor: presets en USDT -> VES mantienen el comportamiento aprobado", () => {
  const { app } = createHarness();
  const renderCalculator = app.getFunction("renderCalculator");
  seedConverterRates(app);

  app.state.converter.from = "USDT";
  app.state.converter.amountText = "1.000";
  renderCalculator();

  assert.equal(app.ui.bcvResult.textContent, "36.500,00 Bs");
  assert.equal(app.ui.binanceResult.textContent, "38.120,00 Bs");
  assert.equal(app.ui.calcDiffAmount.textContent, "+1.620,00 Bs");
});

test("Convertidor: swap ida y vuelta conserva el monto normalizado y recupera el resultado original", () => {
  const { app } = createHarness();
  const bindEvents = app.getFunction("bindEvents");
  seedConverterRates(app);
  bindEvents();

  app.state.converter.from = "VES";
  app.ui.amountInput.value = "5.000";
  app.ui.amountInput.dispatch("input");

  assert.equal(app.ui.bcvResult.textContent, "136,99 USDT");
  assert.equal(app.ui.binanceResult.textContent, "131,16 USDT");

  app.ui.swapBtn.dispatch("click");

  assert.equal(app.state.converter.from, "USDT");
  assert.equal(app.ui.bcvResult.textContent, "182.500,00 Bs");
  assert.equal(app.ui.binanceResult.textContent, "190.600,00 Bs");

  app.ui.swapBtn.dispatch("click");

  assert.equal(app.state.converter.from, "VES");
  assert.equal(app.ui.bcvResult.textContent, "136,99 USDT");
  assert.equal(app.ui.binanceResult.textContent, "131,16 USDT");
});

test("Convertidor: estado vacio mantiene resultados y diff en blanco seguro", () => {
  const { app } = createHarness();
  const renderCalculator = app.getFunction("renderCalculator");
  seedConverterRates(app);

  app.state.converter.from = "VES";
  app.state.converter.amountText = "";
  app.ui.amountInput.value = "";
  renderCalculator();

  assert.equal(app.ui.bcvResult.textContent, "--");
  assert.equal(app.ui.binanceResult.textContent, "--");
  assert.equal(app.ui.calcDiffAmount.textContent, "--");
  assert.equal(app.ui.calcDiffPct.textContent, "--");
  assert.equal(app.ui.calcDiffFill.style.width, "0%");
});

test("El tablero arranca y vuelve a consultar tasas si el almacenamiento está bloqueado", async () => {
  const blockedStorage = {
    getItem() { throw new Error("Almacenamiento bloqueado"); },
    setItem() { throw new Error("Almacenamiento bloqueado"); },
  };
  const { app, fetchController, intervals } = createHarness({ storage: blockedStorage });
  const payloads = createSuccessfulPayloads();
  disableHeavyRenderPath(app);

  await app.init();
  assert.equal(app.state.theme, "light");
  fetchController.resolveJson(BCV_URL, payloads.bcv);
  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await flushAsyncWork();

  assert.equal(app.state.history.length, 1);
  assert.equal(app.state.isLoading, false);
  intervals[0].callback();
  assert.equal(fetchController.calls.length, 4);
  fetchController.resolveJson(BCV_URL, payloads.bcv);
  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await flushAsyncWork();
  assert.equal(app.state.isLoading, false);
});
