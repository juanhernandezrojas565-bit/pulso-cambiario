
const UPDATE_INTERVAL_MS = 5000;
const MAX_HISTORY_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const HISTORY_KEY = "pulso_cambiario_history_v1";
const SPARKLINE_WINDOW_MS = 24 * 60 * 60 * 1000;
const P2P_HISTORY_KEY = "pulso_cambiario_p2p_quote_history_v1";
const P2P_MAX_AGE_MS = 120_000;
const DIRECT_REFRESH_INTERVAL_MS = 10_000;
const DIRECT_HISTORY_KEY = "pulso_cambiario_direct_history_v1";
const MARKET_HISTORY_LIMIT = 30;
const DEPOSIT_FACTOR = 0.985;
const WITHDRAWAL_FACTOR = 0.997;

const numberFormatter = new Intl.NumberFormat("es-VE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const p2pFormatter = new Intl.NumberFormat("es-VE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});

const cryptoAmountFormatter = new Intl.NumberFormat("es-VE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 8,
});

const integerFormatter = new Intl.NumberFormat("es-VE", {
  maximumFractionDigits: 0,
});

const timeFormatter = new Intl.DateTimeFormat("es-VE", {
  dateStyle: "short",
  timeStyle: "medium",
});

const compactTimeFormatter = new Intl.DateTimeFormat("es-VE", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const state = {
  rates: {
    bcv: { value: null, timestamp: null, sourceTimestamp: null, sourceLabel: null, changeAbs: null, changePct: null },
  },
  refreshCycle: {
    active: false,
    manual: false,
    partial: false,
    sources: { bcv: "idle", binance: "idle" },
    errors: { bcv: "", binance: "" },
  },
  history: [],
  p2p: { reading: null, history: [] },
  direct: { reading: null, history: [], loading: false },
  isLoading: false,
  converter: { from: "VES", mode: "have", drafts: { VES: "100.000", USDT: "100" } },
};

let activeRefresh = null;

const ui = {
  refreshBtn: document.getElementById("refreshBtn"),
  refreshIcon: document.getElementById("refreshIcon"),
  statusMessage: document.getElementById("statusMessage"),
  lastGlobalUpdate: document.getElementById("lastGlobalUpdate"),

  bcvRate: document.getElementById("bcvRate"),
  bcvChange: document.getElementById("bcvChange"),
  bcvUpdated: document.getElementById("bcvUpdated"),
  bcvSparkLine: document.getElementById("bcvSparkLine"),
  bcvSparkFill: document.getElementById("bcvSparkFill"),

  binanceRate: document.getElementById("binanceRate"),
  binanceSellRate: document.getElementById("binanceSellRate"),
  binanceChange: document.getElementById("binanceChange"),
  binanceUpdated: document.getElementById("binanceUpdated"),
  binanceSparkLine: document.getElementById("binanceSparkLine"),
  binanceSparkFill: document.getElementById("binanceSparkFill"),
  p2pStatus: document.getElementById("p2pStatus"),
  p2pHistoryEmpty: document.getElementById("p2pHistoryEmpty"),
  p2pHistoryTable: document.getElementById("p2pHistoryTable"),
  p2pHistoryRows: document.getElementById("p2pHistoryRows"),

  calcBuy: document.getElementById("calcBuy"),
  calcSell: document.getElementById("calcSell"),
  calcHave: document.getElementById("calcHave"),
  calcReceive: document.getElementById("calcReceive"),
  calcHaveUnit: document.getElementById("calcHaveUnit"),
  calcReceiveUnit: document.getElementById("calcReceiveUnit"),
  calcAmountLabel: document.getElementById("calcAmountLabel"),
  calcComparison: document.getElementById("calcComparison"),
  amountInput: document.getElementById("amountInput"),
  amountUnit: document.getElementById("amountUnit"),
  presetButtons: document.getElementById("presetButtons"),
  converterResults: {
    bcv: getConverterResultElements("bcv"),
    binance: getConverterResultElements("binance"),
    direct: getConverterResultElements("direct"),
  },
  p2pFeeAmount: document.getElementById("p2pFeeAmount"),
  p2pFeeUnit: document.getElementById("p2pFeeUnit"),
  p2pFeeHelp: document.getElementById("p2pFeeHelp"),
  p2pFeeDetail: document.getElementById("p2pFeeDetail"),
  directFeeDetail: document.getElementById("directFeeDetail"),
  directDiffBcv: document.getElementById("directDiffBcv"),
  calcDiffAmount: document.getElementById("calcDiffAmount"),
  calcDiffPct: document.getElementById("calcDiffPct"),

  spreadAmount: document.getElementById("spreadAmount"),
  spreadPct: document.getElementById("spreadPct"),

  directUpdated: document.getElementById("directUpdated"),
  directStatus: document.getElementById("directStatus"),
  directHistoryEmpty: document.getElementById("directHistoryEmpty"),
  directHistoryTable: document.getElementById("directHistoryTable"),
  directHistoryRows: document.getElementById("directHistoryRows"),
  directQuotes: { buy: getDirectQuoteElements("buy"), sell: getDirectQuoteElements("sell") },
};

function getDirectQuoteElements(side) {
  return {
    rate: document.getElementById(`direct-${side}-rate`),
    effective: document.getElementById(`direct-${side}-effective`),
    change: document.getElementById(`direct-${side}-change`),
    comparison: document.getElementById(`direct-${side}-comparison`),
  };
}

function getConverterResultElements(source) {
  return {
    fixedLabel: document.getElementById(`${source}FixedLabel`),
    fixed: document.getElementById(`${source}Fixed`),
    calculatedLabel: document.getElementById(`${source}CalculatedLabel`),
    calculated: document.getElementById(`${source}Result`),
    rate: document.getElementById(`${source}ResultRate`),
  };
}

function parseLocaleNumber(value) {
  if (typeof value !== "string") return Number.NaN;
  const clean = value.trim().replace(/\s+/g, "").replace(/[^\d,.-]/g, "");
  if (!clean) return Number.NaN;

  const commaCount = (clean.match(/,/g) || []).length;
  const dotCount = (clean.match(/\./g) || []).length;
  const lastComma = clean.lastIndexOf(",");
  const lastDot = clean.lastIndexOf(".");

  const normalizeSingleSeparator = (separator) => {
    const parts = clean.split(separator);
    if (parts.length === 1) return clean;

    const firstPart = parts[0].replace(/^[+-]/, "");
    const lastPart = parts[parts.length - 1];
    const hasGroupedThousands = firstPart.length >= 1
      && firstPart.length <= 3
      && parts.slice(1).every((part) => /^\d{3}$/.test(part));

    if (hasGroupedThousands) {
      const hasMultipleGroups = parts.length > 2;
      const looksLikeThousands = hasMultipleGroups || lastPart === "000" || firstPart.length > 1;
      if (looksLikeThousands) {
        return clean.replace(new RegExp(`\\${separator}`, "g"), "");
      }
    }

    return separator === "," ? clean.replace(/,/g, ".") : clean;
  };

  if (commaCount > 0 && dotCount > 0) {
    if (lastComma > lastDot) {
      return Number.parseFloat(clean.replace(/\./g, "").replace(/,/g, "."));
    }
    return Number.parseFloat(clean.replace(/,/g, ""));
  }
  if (commaCount > 0) {
    return Number.parseFloat(normalizeSingleSeparator(","));
  }
  if (dotCount > 0) {
    return Number.parseFloat(normalizeSingleSeparator("."));
  }
  return Number.parseFloat(clean);
}

function formatRateValue(value, formatter = numberFormatter) {
  return isPositiveRate(value) ? formatter.format(value) : "—";
}

function formatAmount(value, unit) {
  return Number.isFinite(value) ? `${numberFormatter.format(value)} ${unit}` : "—";
}

function writeLocalStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // La sesión puede seguir funcionando con los datos en memoria.
  }
}

function setLoading(loading) {
  state.isLoading = loading;
  ui.refreshBtn.disabled = loading;
  ui.refreshIcon.classList.toggle("is-spinning", loading);
}

function showStatus(message, tone = "error") {
  if (!message) {
    ui.statusMessage.classList.add("hidden");
    ui.statusMessage.textContent = "";
    ui.statusMessage.classList.remove("is-info", "is-warning", "is-error");
    return;
  }
  ui.statusMessage.textContent = message;
  ui.statusMessage.classList.remove("is-info", "is-warning", "is-error");
  ui.statusMessage.classList.add(`is-${tone}`);
  ui.statusMessage.classList.remove("hidden");
}

function resetRefreshCycleState() {
  state.refreshCycle.active = false;
  state.refreshCycle.manual = false;
  state.refreshCycle.partial = false;
  state.refreshCycle.sources.bcv = "idle";
  state.refreshCycle.sources.binance = "idle";
  state.refreshCycle.errors.bcv = "";
  state.refreshCycle.errors.binance = "";
}

function beginRefreshCycle(manual) {
  state.refreshCycle.active = true;
  state.refreshCycle.manual = manual;
  state.refreshCycle.partial = false;
  state.refreshCycle.sources.bcv = "pending";
  state.refreshCycle.sources.binance = "pending";
  state.refreshCycle.errors.bcv = "";
  state.refreshCycle.errors.binance = "";
}

function markRefreshSource(key, status, errorMessage = "") {
  state.refreshCycle.sources[key] = status;
  state.refreshCycle.errors[key] = errorMessage;
}

function getSourceCycleLabel(key) {
  const sourceState = state.refreshCycle.sources[key];
  if (sourceState === "pending") return "pendiente";
  if (sourceState === "success") return "actualizado";
  if (sourceState === "error") return "sin respuesta";
  return "en espera";
}

function buildManualRefreshStatus() {
  if (!state.refreshCycle.manual || !state.refreshCycle.active) return "";
  return `Actualizando · BCV ${getSourceCycleLabel("bcv")} · P2P ${getSourceCycleLabel("binance")}`;
}

function updateStatusFeedback() {
  const manualMessage = buildManualRefreshStatus();
  if (manualMessage) {
    showStatus(manualMessage, "info");
    return;
  }

  if (state.refreshCycle.partial) {
    const errors = [];
    if (state.refreshCycle.errors.bcv) errors.push(state.refreshCycle.errors.bcv);
    if (state.refreshCycle.errors.binance) errors.push(state.refreshCycle.errors.binance);
    showStatus(`Actualización parcial · ${errors.join(" · ")}`, "warning");
    return;
  }

  showStatus("");
}

function syncRefreshVisualState() {
  updateStatusFeedback();
  renderRateCards();
  renderCalculator();
  renderSpread();
  renderDirectComparison("buy");
  renderDirectComparison("sell");
}

function startRefreshCycle(manual) {
  beginRefreshCycle(manual);
  setLoading(true);
  syncRefreshVisualState();
}

function applyRefreshSourceSuccess(cycleResults, key, result) {
  cycleResults[key] = result;
  markRefreshSource(key, "success");
  if (key === "binance") {
    state.p2p.reading = result;
    saveP2pReading(result);
  } else {
    applyBcvRate(result);
  }
  syncRefreshVisualState();
  updateLastGlobalTimestamp(getLatestRateTimestamp());
}

function applyRefreshSourceError(key, error, fallbackMessage) {
  markRefreshSource(key, "error", error?.message || fallbackMessage);
  syncRefreshVisualState();
}

function closeRefreshCycle(cycleResults) {
  const hasClosedCycle = Boolean(cycleResults.bcv && cycleResults.binance);
  const buy = getP2pReferenceRate("buy");
  if (hasClosedCycle && Number.isFinite(state.rates.bcv.value) && buy !== null) {
    pushHistoryPoint({ t: Date.now(), bcv: state.rates.bcv.value, binance: buy });
  }

  state.refreshCycle.active = false;
  state.refreshCycle.manual = false;
  state.refreshCycle.partial = !hasClosedCycle;
  if (!state.refreshCycle.partial) resetRefreshCycleState();
  if (hasClosedCycle) renderPrimaryModules();
  else {
    updateLastGlobalTimestamp(getLatestRateTimestamp());
    syncRefreshVisualState();
  }
  setLoading(false);
}

function buildRateTimestampText(key) {
  if (key === "bcv") {
    const bcvSync = state.rates.bcv.timestamp
      ? timeFormatter.format(new Date(state.rates.bcv.timestamp))
      : "--";
    const bcvPublished = state.rates.bcv.sourceTimestamp
      ? timeFormatter.format(new Date(state.rates.bcv.sourceTimestamp))
      : null;
    const bcvSourceLabel = state.rates.bcv.sourceLabel;
    if (bcvSourceLabel) return `Fecha valor: ${bcvSourceLabel}`;
    if (bcvPublished) return `Publicado el ${bcvPublished}`;
    return `Última consulta: ${bcvSync}`;
  }

  const reading = state.p2p.reading;
  if (!reading) return "Última consulta: --";
  return `Última consulta: ${timeFormatter.format(reading.timestamp)}`;
}

function buildRateCycleText(key) {
  const sourceState = state.refreshCycle.sources[key];
  const showActiveProgress = state.refreshCycle.active && state.refreshCycle.manual;

  if (showActiveProgress) {
    if (sourceState === "pending") return "Consultando fuente…";
    if (sourceState === "success") return "Actualizado en esta consulta.";
    if (sourceState === "error") return "Fuente sin respuesta.";
    return "";
  }

  if (!state.refreshCycle.partial) return "";
  if (sourceState === "success") return "Actualizado en la última consulta.";
  if (sourceState === "error") return "Sin respuesta en la última consulta.";
  return "";
}

function applyRateFootState(node, key) {
  const sourceState = state.refreshCycle.sources[key];
  const showActiveProgress = state.refreshCycle.active && state.refreshCycle.manual;
  node.classList.remove("is-refresh-pending", "is-refresh-success", "is-refresh-error");

  if (showActiveProgress && sourceState === "pending") {
    node.classList.add("is-refresh-pending");
    return;
  }

  if ((showActiveProgress || state.refreshCycle.partial) && sourceState === "success") {
    node.classList.add("is-refresh-success");
    return;
  }

  if ((showActiveProgress || state.refreshCycle.partial) && sourceState === "error") {
    node.classList.add("is-refresh-error");
  }
}

function updateLastGlobalTimestamp(ts = null) {
  if (!Number.isFinite(ts)) {
    ui.lastGlobalUpdate.textContent = state.refreshCycle.partial ? "Actualización pendiente" : "Consultando tasas…";
    return;
  }
  const timestamp = new Date(ts);
  const label = compactTimeFormatter.format(timestamp).replace(", ", " · ");
  ui.lastGlobalUpdate.textContent = `Actualizado ${label}`;
}

function getLatestRateTimestamp() {
  const p2p = state.p2p.reading;
  const latest = Math.max(
    Number.isFinite(state.rates.bcv.timestamp) ? state.rates.bcv.timestamp : 0,
    isFreshP2pReading(p2p) ? p2p.timestamp : 0,
    state.direct.reading?.timestamp ?? 0,
  );
  return latest > 0 ? latest : null;
}

function readHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed
      .filter((entry) => entry && Number.isFinite(entry.t) && Number.isFinite(entry.bcv) && Number.isFinite(entry.binance))
      .filter((entry) => now - entry.t <= MAX_HISTORY_AGE_MS)
      .sort((a, b) => a.t - b.t);
  } catch {
    return [];
  }
}

function writeHistory() {
  writeLocalStorage(HISTORY_KEY, JSON.stringify(state.history));
}

function pushHistoryPoint(point) {
  if (!Number.isFinite(point.bcv) || !Number.isFinite(point.binance)) return;
  const last = state.history[state.history.length - 1];
  if (last && point.t - last.t < 3500) {
    state.history[state.history.length - 1] = point;
  } else {
    state.history.push(point);
  }
  const now = Date.now();
  state.history = state.history.filter((entry) => now - entry.t <= MAX_HISTORY_AGE_MS);
  writeHistory();
}

async function fetchBcvRate() {
  const response = await fetch("/api/bcv-rate", {
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`BCV API no disponible (${response.status})`);
  const data = await response.json();
  const value = Number.parseFloat(data?.value);
  const timestamp = Number.isFinite(Number(data?.timestamp))
    ? Number(data.timestamp)
    : Date.now();
  const sourceTimestamp = Number.isFinite(Number(data?.sourceTimestamp))
    ? Number(data.sourceTimestamp)
    : null;
  const sourceLabel = typeof data?.sourceLabel === "string" && data.sourceLabel.trim()
    ? data.sourceLabel.trim()
    : null;
  if (!Number.isFinite(value)) throw new Error("BCV retornó un valor inválido");
  return { value, timestamp, sourceTimestamp, sourceLabel, changeAbs: null, changePct: null };
}

async function fetchP2pRates() {
  const response = await fetch("/api/binance-p2p?tradeType=BOTH", {
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new Error(`Binance P2P no disponible (${response.status})`);
  }

  const data = await response.json();
  const reading = parseMarketReading(data);
  if (data?.method !== "quote-price" || data?.source !== "Binance P2P API" || !isFreshP2pReading(reading)) {
    throw new Error("Binance P2P no devolvió una cotización vigente");
  }

  const previous = state.p2p.reading;
  return previous?.timestamp > reading.timestamp ? previous : reading;
}

function isPositiveRate(value) {
  return Number.isFinite(value) && value > 0;
}

function parseMarketReading(payload) {
  const timestamp = payload?.timestamp;
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0 || !Number.isFinite(new Date(timestamp).getTime())) {
    return null;
  }
  const buy = isPositiveRate(payload.buy) ? payload.buy : null;
  const sell = isPositiveRate(payload.sell) ? payload.sell : null;
  return buy === null && sell === null ? null : { timestamp, buy, sell };
}

function latestMarketReadings(readings) {
  const byTimestamp = new Map(readings.map((reading) => [reading.timestamp, reading]));
  return Array.from(byTimestamp.values())
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-MARKET_HISTORY_LIMIT);
}

function readMarketHistory(storageKey) {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(stored) ? latestMarketReadings(stored.map(parseMarketReading).filter(Boolean)) : [];
  } catch {
    return [];
  }
}

function effectiveDirectRate(side, rate) {
  return side === "buy" ? rate / DEPOSIT_FACTOR : rate * WITHDRAWAL_FACTOR;
}

function formatSignedPercent(percent) {
  if (Math.abs(percent) < 0.005) return "0,00 %";
  return `${percent > 0 ? "+" : ""}${numberFormatter.format(percent)} %`;
}

function isFreshP2pReading(reading) {
  const age = Date.now() - reading?.timestamp;
  return age >= -5000 && age <= P2P_MAX_AGE_MS;
}

function getP2pReferenceRate(side) {
  const reading = state.p2p.reading;
  return isFreshP2pReading(reading) ? reading[side] : null;
}

function renderDirectComparison(side) {
  const elements = ui.directQuotes[side];
  const p2pRate = getP2pReferenceRate(side);
  const rate = state.direct.reading?.[side];
  elements.comparison.textContent = p2pRate !== null && isPositiveRate(rate)
    ? formatSignedPercent((effectiveDirectRate(side, rate) / p2pRate - 1) * 100)
    : "—";
}

function renderDirectQuote(side, reading) {
  const elements = ui.directQuotes[side];
  const rate = reading?.[side];
  elements.rate.textContent = formatRateValue(rate);
  elements.effective.textContent = isPositiveRate(rate) ? formatRateValue(effectiveDirectRate(side, rate)) : "—";
  elements.change.textContent = "—";
  if (isPositiveRate(rate)) {
    const previous = state.direct.history.findLast((entry) => entry.timestamp < reading.timestamp && entry[side] !== null);
    elements.change.textContent = previous
      ? formatSignedPercent((rate / previous[side] - 1) * 100)
      : "—";
  }
  renderDirectComparison(side);
}

function renderDirectRates() {
  const reading = state.direct.reading;
  ui.directUpdated.textContent = reading
    ? `Última consulta de Balance VES · ${timeFormatter.format(reading.timestamp)}`
    : "";

  let status = "";
  if (!reading) status = "Binance Directo no está disponible en este momento.";
  else if (reading.buy === null) status = "Compra directa no disponible.";
  else if (reading.sell === null) status = "Venta directa no disponible.";
  ui.directStatus.textContent = status;
  ui.directStatus.classList.toggle("hidden", !status);
  renderDirectQuote("buy", reading);
  renderDirectQuote("sell", reading);
  renderCalculator();
}

function directHistoryCell(side, rate) {
  if (rate === null) return "<td>—</td>";
  return `<td>${formatRateValue(rate)}<small>Efectiva: ${formatRateValue(effectiveDirectRate(side, rate))}</small></td>`;
}

function renderDirectHistory() {
  const history = state.direct.history;
  ui.directHistoryEmpty.classList.toggle("hidden", history.length > 0);
  ui.directHistoryTable.classList.toggle("hidden", history.length === 0);
  ui.directHistoryRows.innerHTML = [...history].reverse().map(({ timestamp, buy, sell }) =>
    `<tr><td><time datetime="${new Date(timestamp).toISOString()}">${timeFormatter.format(timestamp)}</time></td>${directHistoryCell("buy", buy)}${directHistoryCell("sell", sell)}</tr>`,
  ).join("");
}

function renderP2pHistory() {
  const history = state.p2p.history;
  ui.p2pHistoryEmpty.classList.toggle("hidden", history.length > 0);
  ui.p2pHistoryTable.classList.toggle("hidden", history.length === 0);
  ui.p2pHistoryRows.innerHTML = [...history].reverse().map(({ timestamp, buy, sell }) =>
    `<tr><td><time datetime="${new Date(timestamp).toISOString()}">${timeFormatter.format(timestamp)}</time></td><td>${formatRateValue(buy, p2pFormatter)}</td><td>${formatRateValue(sell, p2pFormatter)}</td></tr>`,
  ).join("");
}

function saveP2pReading(reading) {
  const previous = state.p2p.history.at(-1);
  if (previous && (reading.timestamp <= previous.timestamp || (reading.buy === previous.buy && reading.sell === previous.sell))) return;
  state.p2p.history = latestMarketReadings([...readMarketHistory(P2P_HISTORY_KEY), ...state.p2p.history, reading]);
  writeLocalStorage(P2P_HISTORY_KEY, JSON.stringify(state.p2p.history));
  renderP2pHistory();
}

async function fetchComparisonData(url) {
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function refreshBalanceRates() {
  const reading = parseMarketReading(await fetchComparisonData("/api/binance-direct"));
  state.direct.reading = reading;
  if (reading) {
    state.direct.history = latestMarketReadings([...readMarketHistory(DIRECT_HISTORY_KEY), ...state.direct.history, reading]);
    writeLocalStorage(DIRECT_HISTORY_KEY, JSON.stringify(state.direct.history));
    renderDirectHistory();
  }
  renderDirectRates();
  updateLastGlobalTimestamp(getLatestRateTimestamp());
}

async function updateDirectRates() {
  if (state.direct.loading) return;
  state.direct.loading = true;
  try {
    await refreshBalanceRates();
  } finally {
    state.direct.loading = false;
  }
}

function computeChange(current, previous) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) {
    return { changeAbs: null, changePct: null };
  }
  const changeAbs = current - previous;
  const changePct = (changeAbs / previous) * 100;
  return { changeAbs, changePct };
}

function applyBcvRate(incoming) {
  const current = Number.parseFloat(incoming.value);
  if (!Number.isFinite(current)) return;
  const bcv = state.rates.bcv;
  const fallback = computeChange(current, state.history.at(-1)?.bcv);

  bcv.value = current;
  bcv.timestamp = incoming.timestamp || Date.now();
  bcv.sourceTimestamp = Number.isFinite(Number(incoming.sourceTimestamp))
    ? Number(incoming.sourceTimestamp)
    : null;
  bcv.sourceLabel = typeof incoming.sourceLabel === "string" && incoming.sourceLabel.trim()
    ? incoming.sourceLabel.trim()
    : null;
  bcv.changeAbs = Number.isFinite(incoming.changeAbs) ? incoming.changeAbs : fallback.changeAbs;
  bcv.changePct = Number.isFinite(incoming.changePct) ? incoming.changePct : fallback.changePct;
}

function updateChangeNode(node, changeAbs, changePct, formatter = numberFormatter) {
  node.classList.remove("positive", "negative", "neutral");

  if (!Number.isFinite(changeAbs) || !Number.isFinite(changePct)) {
    node.textContent = "Sin variación confirmada";
    node.classList.add("neutral");
    return;
  }

  const isPos = changeAbs >= 0;
  const arrow = isPos ? "\u25B2" : "\u25BC";
  node.textContent = `${arrow} ${formatter.format(Math.abs(changeAbs))} Bs (${numberFormatter.format(Math.abs(changePct))}%)`;
  node.classList.add(isPos ? "positive" : "negative");
}

function getSparklineHistory() {
  const since = Date.now() - SPARKLINE_WINDOW_MS;
  const filtered = state.history.filter((entry) => entry.t >= since);
  if (filtered.length >= 2) return filtered;
  if (state.history.length >= 2) return state.history.slice(-2);
  if (state.history.length === 1) {
    const only = state.history[0];
    return [{ ...only, t: only.t - 300000 }, only];
  }
  return [];
}

function downsample(data, target) {
  if (data.length <= target) return data;
  const step = data.length / target;
  const sampled = [];
  for (let i = 0; i < target; i += 1) sampled.push(data[Math.floor(i * step)]);
  sampled.push(data[data.length - 1]);
  return sampled;
}

function buildSparkline(values, width = 240, height = 70, pad = 4) {
  if (!values.length) return { line: "", fill: "" };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const points = values.map((v, i) => {
    const x = values.length === 1 ? width / 2 : (i / (values.length - 1)) * width;
    const y = height - pad - ((v - min) / range) * (height - pad * 2);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  return {
    line: points.join(" "),
    fill: `M 0 ${height} L ${points.join(" L ")} L ${width} ${height} Z`,
  };
}

function renderRateCards() {
  const buy = getP2pReferenceRate("buy");
  const sell = getP2pReferenceRate("sell");
  ui.bcvRate.textContent = formatRateValue(state.rates.bcv.value);
  ui.binanceRate.textContent = formatRateValue(buy, p2pFormatter);
  ui.binanceSellRate.textContent = formatRateValue(sell, p2pFormatter);
  updateChangeNode(ui.bcvChange, state.rates.bcv.changeAbs, state.rates.bcv.changePct);

  const p2pTimestamp = state.p2p.history.at(-1)?.timestamp;
  const previousBuy = state.p2p.history.findLast((entry) =>
    entry.timestamp < p2pTimestamp && entry.buy !== null)?.buy;
  const { changeAbs, changePct } = computeChange(buy, previousBuy);
  updateChangeNode(ui.binanceChange, changeAbs, changePct, p2pFormatter);

  let p2pStatus = "";
  if (state.p2p.reading) {
    if (!isFreshP2pReading(state.p2p.reading)) p2pStatus = "Cotización P2P vencida.";
    else if (buy === null) p2pStatus = "Compra P2P sin cotización.";
    else if (sell === null) p2pStatus = "Venta P2P sin cotización.";
  }
  ui.p2pStatus.textContent = p2pStatus;
  ui.p2pStatus.classList.toggle("hidden", !p2pStatus);

  const bcvCycleText = buildRateCycleText("bcv");
  const binanceCycleText = buildRateCycleText("binance");
  const bcvTimestampText = buildRateTimestampText("bcv");
  const binanceTimestampText = buildRateTimestampText("binance");
  ui.bcvUpdated.textContent = bcvCycleText ? `${bcvCycleText} ${bcvTimestampText}` : bcvTimestampText;
  ui.binanceUpdated.textContent = binanceCycleText
    ? `${binanceCycleText} ${binanceTimestampText}`
    : binanceTimestampText;
  applyRateFootState(ui.bcvUpdated, "bcv");
  applyRateFootState(ui.binanceUpdated, "binance");

  const sparkSource = downsample(getSparklineHistory(), 50);
  const bcvSpark = buildSparkline(sparkSource.map((p) => p.bcv));
  const binanceSpark = buildSparkline(state.p2p.history.filter((entry) => entry.buy !== null).map((entry) => entry.buy));
  ui.bcvSparkLine.setAttribute("points", bcvSpark.line);
  ui.bcvSparkFill.setAttribute("d", bcvSpark.fill);
  ui.binanceSparkLine.setAttribute("points", binanceSpark.line);
  ui.binanceSparkFill.setAttribute("d", binanceSpark.fill);
}

function renderPrimaryModules() {
  syncRefreshVisualState();
  updateLastGlobalTimestamp(getLatestRateTimestamp());
}

function renderSpread() {
  const bcv = state.rates.bcv.value;
  const binance = getP2pReferenceRate("buy");
  if (!isPositiveRate(bcv) || !isPositiveRate(binance)) {
    ui.spreadAmount.textContent = "";
    ui.spreadPct.textContent = "—";
    return;
  }

  const spreadAbs = binance - bcv;
  ui.spreadAmount.textContent = `${spreadAbs > 0 ? "+" : ""}${formatAmount(spreadAbs, "Bs")}`;
  ui.spreadPct.textContent = formatSignedPercent((spreadAbs / bcv) * 100);
}

function converterInputUnit() {
  const { from, mode } = state.converter;
  if (mode === "have") return from;
  return from === "VES" ? "USDT" : "VES";
}

function renderPresets() {
  const inputInUsdt = converterInputUnit() === "USDT";
  const presets = inputInUsdt ? [10, 50, 100, 500, 1000] : [1000, 5000, 10000, 50000, 100000];
  ui.presetButtons.innerHTML = presets
    .map((value) => `<button class="preset-btn" type="button" data-value="${value}">${integerFormatter.format(value)}</button>`)
    .join("");

  Array.from(ui.presetButtons.querySelectorAll(".preset-btn")).forEach((btn) => {
    btn.addEventListener("click", () => {
      const value = Number.parseFloat(btn.dataset.value || "0");
      ui.amountInput.value = integerFormatter.format(value);
      renderCalculator();
    });
  });
}

function convertAmount(amount, rate, inputInUsdt) {
  if (!isPositiveRate(amount) || !isPositiveRate(rate)) return null;
  const result = inputInUsdt ? amount * rate : amount / rate;
  return Number.isFinite(result) ? result : null;
}

function readP2pFee() {
  const text = ui.p2pFeeAmount.value.trim();
  if (!text) return null;
  const validAmount = /^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;
  return validAmount.test(text) ? Number(text.replace(",", ".")) : Number.NaN;
}

function renderP2pFee(fee, feeInUsdt, exceedsAmount, rateAvailable) {
  const invalid = !Number.isFinite(fee ?? 0);
  ui.p2pFeeAmount.setAttribute("aria-invalid", String(invalid));
  ui.p2pFeeHelp.textContent = invalid
    ? "Usa un monto fijo sin separadores de miles ni signo de porcentaje."
    : "Cargo fijo de la orden o del banco. Escríbelo sin separar los miles.";

  if (invalid) ui.p2pFeeDetail.textContent = "Revisa el cargo ingresado";
  else if (exceedsAmount) ui.p2pFeeDetail.textContent = "El cargo consume el monto disponible";
  else if (!rateAvailable) ui.p2pFeeDetail.textContent = "Cotización no disponible";
  else if (fee === null) ui.p2pFeeDetail.textContent = "Sin cargo ingresado";
  else {
    const formattedFee = feeInUsdt ? `${cryptoAmountFormatter.format(fee)} USDT` : formatAmount(fee, "Bs");
    ui.p2pFeeDetail.textContent = `Cargo: ${formattedFee}`;
  }
}

function renderDirectFee(result, amount, inputInUsdt, selling, rateAvailable) {
  if (result === null) {
    ui.directFeeDetail.textContent = rateAvailable ? "" : "Cotización no disponible";
    return;
  }

  const bolivares = inputInUsdt ? result : amount;
  const fee = selling
    ? bolivares / WITHDRAWAL_FACTOR * (1 - WITHDRAWAL_FACTOR)
    : bolivares * (1 - DEPOSIT_FACTOR);
  const feeLabel = selling ? "Retiro 0,3 % incluido" : "Depósito 1,5 % incluido";
  ui.directFeeDetail.textContent = `${feeLabel} · ${formatAmount(fee, "Bs")}`;
}

function renderConverterResult(source, { amount, result, rate, inputInUsdt, target }) {
  const bcv = source === "bcv";
  const usdUnit = bcv ? "USD" : "USDT";
  const elements = ui.converterResults[source];
  const fixedUnit = inputInUsdt ? usdUnit : "Bs";
  const fixedFormatter = fixedUnit === "USDT" ? cryptoAmountFormatter : numberFormatter;
  elements.fixedLabel.textContent = target ? "Recibes" : "Entregas";
  elements.fixed.textContent = isPositiveRate(amount) ? `${fixedFormatter.format(amount)} ${fixedUnit}` : "—";
  elements.calculatedLabel.textContent = target ? "Entregas" : "Recibes";
  elements.calculated.textContent = formatAmount(result, inputInUsdt ? "Bs" : usdUnit);
  const rateFormatter = source === "binance" ? p2pFormatter : numberFormatter;
  elements.rate.textContent = isPositiveRate(rate)
    ? `${formatRateValue(rate, rateFormatter)} Bs/${usdUnit}${source === "direct" ? " · Tasa efectiva" : ""}`
    : "";
}

function renderConverterComparison(p2p, direct, target, unit) {
  const available = p2p !== null && direct !== null;
  ui.calcComparison.classList.toggle("hidden", !available);
  if (!available) {
    ui.calcComparison.textContent = "";
    return;
  }

  const p2pDisplayed = parseLocaleNumber(numberFormatter.format(p2p));
  const directDisplayed = parseLocaleNumber(numberFormatter.format(direct));
  const difference = p2pDisplayed - directDisplayed;
  if (difference === 0) {
    ui.calcComparison.textContent = "Binance Directo y P2P dan el mismo importe estimado.";
    return;
  }

  const p2pBetter = target ? difference < 0 : difference > 0;
  const source = p2pBetter ? "Binance P2P" : "Binance Directo";
  const alternative = p2pBetter ? "Directo" : "P2P";
  const formatted = formatAmount(Math.abs(difference), unit);
  const amountDifference = target ? `entregarías ${formatted} menos` : `recibirías ${formatted} más`;
  ui.calcComparison.textContent = `Con ${source} ${amountDifference} que con ${alternative}.`;
}

function formatAmountDifference(value, reference, unit) {
  if (value === null || reference === null) return "—";
  const difference = value - reference;
  return `${difference > 0 ? "+" : ""}${formatAmount(difference, unit)}`;
}

function renderCalculator() {
  const selling = state.converter.from === "USDT";
  const target = state.converter.mode === "receive";
  const inputInUsdt = converterInputUnit() === "USDT";
  const side = selling ? "sell" : "buy";
  ui.calcBuy.setAttribute("aria-pressed", String(!selling));
  ui.calcSell.setAttribute("aria-pressed", String(selling));
  ui.calcHave.setAttribute("aria-pressed", String(!target));
  ui.calcReceive.setAttribute("aria-pressed", String(target));
  ui.calcHaveUnit.textContent = selling ? "USDT" : "Bolívares";
  ui.calcReceiveUnit.textContent = selling ? "Bolívares" : "USDT";
  const currency = inputInUsdt ? "USDT" : "Bolívares";
  ui.calcAmountLabel.textContent = `${currency} que quieres ${target ? "recibir" : selling ? "vender" : "gastar"}`;
  ui.amountUnit.textContent = inputInUsdt ? "USDT" : "Bs";

  const amount = parseLocaleNumber(ui.amountInput.value);
  Array.from(ui.presetButtons.querySelectorAll(".preset-btn")).forEach((btn) => {
    const presetValue = Number.parseFloat(btn.dataset.value || "0");
    btn.setAttribute("aria-pressed", String(amount === presetValue));
  });
  const resultUnit = inputInUsdt ? "Bs" : "USDT";
  const bcvResult = convertAmount(amount, state.rates.bcv.value, inputInUsdt);
  const p2pRate = getP2pReferenceRate(side);
  const p2pBase = convertAmount(amount, p2pRate, inputInUsdt);
  const p2pFee = readP2pFee();
  const feeInUsdt = ui.p2pFeeUnit.value === "USDT";
  const feeInResultCurrency = p2pFee > 0 && inputInUsdt === feeInUsdt
    ? convertAmount(p2pFee, p2pRate, inputInUsdt)
    : p2pFee ?? 0;
  const p2pTotal = p2pBase !== null && Number.isFinite(feeInResultCurrency)
    ? p2pBase + (target ? feeInResultCurrency : -feeInResultCurrency)
    : null;
  const p2pResult = isPositiveRate(p2pTotal) ? p2pTotal : null;
  const quote = state.direct.reading?.[side];
  const directRate = isPositiveRate(quote) ? effectiveDirectRate(side, quote) : null;
  const directResult = convertAmount(amount, directRate, inputInUsdt);
  renderConverterResult("direct", { amount, result: directResult, rate: directRate, inputInUsdt, target });
  renderConverterResult("binance", { amount, result: p2pResult, rate: p2pRate, inputInUsdt, target });
  renderConverterResult("bcv", { amount, result: bcvResult, rate: state.rates.bcv.value, inputInUsdt, target });
  renderP2pFee(p2pFee, feeInUsdt, !target && p2pTotal !== null && p2pTotal <= 0, p2pRate !== null);
  renderDirectFee(directResult, amount, inputInUsdt, selling, directRate !== null);
  renderConverterComparison(p2pResult, directResult, target, resultUnit);

  ui.calcDiffAmount.textContent = formatAmountDifference(p2pResult, bcvResult, resultUnit);
  ui.directDiffBcv.textContent = formatAmountDifference(directResult, bcvResult, resultUnit);
  ui.calcDiffPct.textContent = bcvResult === null || p2pResult === null
    ? ""
    : formatSignedPercent((p2pResult / bcvResult - 1) * 100);
}

function setConverterOptions({ from = state.converter.from, mode = state.converter.mode }) {
  const previousUnit = converterInputUnit();
  state.converter.from = from;
  state.converter.mode = mode;
  const unit = converterInputUnit();
  if (unit !== previousUnit) {
    state.converter.drafts[previousUnit] = ui.amountInput.value;
    ui.amountInput.value = state.converter.drafts[unit];
    renderPresets();
  }
  renderCalculator();
}

function refreshSource(cycle, key, fetchRates, fallbackMessage) {
  if (cycle.pending.has(key)) return;
  cycle.pending.add(key);
  cycle.results[key] = null;
  markRefreshSource(key, "pending");

  fetchRates()
    .then((result) => applyRefreshSourceSuccess(cycle.results, key, result))
    .catch((error) => applyRefreshSourceError(key, error, fallbackMessage))
    .finally(() => {
      cycle.pending.delete(key);
      if (cycle.pending.size !== 0) return;
      activeRefresh = null;
      closeRefreshCycle(cycle.results);
    });
}

async function updateData({ manual = false } = {}) {
  if (activeRefresh && manual) return;
  if (!activeRefresh) {
    activeRefresh = { pending: new Set(), results: {} };
    startRefreshCycle(manual);
  }
  refreshSource(activeRefresh, "bcv", fetchBcvRate, "BCV sin respuesta");
  refreshSource(activeRefresh, "binance", fetchP2pRates, "Binance P2P sin respuesta");
}

function bindEvents() {
  ui.refreshBtn.addEventListener("click", () => {
    void updateData({ manual: true });
    void updateDirectRates();
  });

  ui.calcBuy.addEventListener("click", () => setConverterOptions({ from: "VES" }));
  ui.calcSell.addEventListener("click", () => setConverterOptions({ from: "USDT" }));
  ui.calcHave.addEventListener("click", () => setConverterOptions({ mode: "have" }));
  ui.calcReceive.addEventListener("click", () => setConverterOptions({ mode: "receive" }));
  ui.p2pFeeAmount.addEventListener("input", renderCalculator);
  ui.p2pFeeUnit.addEventListener("change", renderCalculator);
  ui.amountInput.addEventListener("input", renderCalculator);
}

async function init() {
  bindEvents();
  state.history = readHistory();
  state.p2p.history = readMarketHistory(P2P_HISTORY_KEY);
  renderP2pHistory();
  ui.amountInput.value = state.converter.drafts[converterInputUnit()];
  renderPresets();
  renderPrimaryModules();

  state.direct.history = readMarketHistory(DIRECT_HISTORY_KEY);
  renderDirectHistory();
  void updateData();
  void updateDirectRates();

  window.setInterval(() => {
    void updateData();
  }, UPDATE_INTERVAL_MS);
  window.setInterval(updateDirectRates, DIRECT_REFRESH_INTERVAL_MS);
}

void init();

