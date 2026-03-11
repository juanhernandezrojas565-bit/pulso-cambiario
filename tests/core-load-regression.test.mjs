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
  assert.equal(primaryModulesSpy.callCount, 0);
  assert.equal(app.state.history.length, 0);
  assert.equal(idleCallbacks.length, 0);

  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await updatePromise;
  await flushAsyncWork();

  assert.equal(app.state.rates.binance.value, 38.12);
  assert.equal(app.ui.binanceRate.textContent, "38,12 Bs/USDT");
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
  assert.equal(primaryModulesSpy.callCount, 0);
  assert.equal(app.state.history.length, 0);
  assert.equal(idleCallbacks.length, 0);

  fetchController.resolveJson(BCV_URL, payloads.bcv);
  await updatePromise;
  await flushAsyncWork();

  assert.equal(app.state.rates.bcv.value, 36.5);
  assert.equal(app.ui.bcvRate.textContent, "36,50 Bs/USD");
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
  assert.equal(primaryModulesSpy.callCount, 0);
  assert.equal(app.state.history.length, 0);
  assert.equal(idleCallbacks.length, 0);
  assert.match(app.ui.statusMessage.textContent, /Actualizaci.n parcial:/);
  assert.match(app.ui.statusMessage.textContent, /Binance API no disponible \(502\)/);
  assert.equal(app.ui.statusMessage.classList.contains("hidden"), false);
});

test("Refresh manual durante un ciclo activo no abre un segundo ciclo concurrente", async () => {
  const { app, fetchController } = createHarness();
  const payloads = createSuccessfulPayloads();
  disableHeavyRenderPath(app);

  const updatePromise = app.updateData({ manual: true });
  const tokenAfterFirstStart = app.state.deferredModulesToken;

  assert.equal(fetchController.calls.length, 2);
  assert.equal(tokenAfterFirstStart, 1);
  assert.match(app.ui.statusMessage.textContent, /Actualizando fuentes de mercado/);

  const secondAttempt = app.updateData({ manual: true });
  await secondAttempt;

  assert.equal(fetchController.calls.length, 2);
  assert.equal(app.state.deferredModulesToken, tokenAfterFirstStart);
  assert.equal(app.state.isLoading, true);

  fetchController.resolveJson(BCV_URL, payloads.bcv);
  fetchController.resolveJson(BINANCE_URL, payloads.binance);
  await updatePromise;
  await flushAsyncWork();

  assert.equal(app.state.isLoading, false);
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
