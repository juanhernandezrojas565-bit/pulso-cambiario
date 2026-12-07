
const UPDATE_INTERVAL_MS = 5000;
const MAX_HISTORY_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const HISTORY_KEY = "pulso_cambiario_history_v1";
const THEME_KEY = "pulso_cambiario_theme";

const PERIOD_TO_MS = {
  "1H": 1 * 60 * 60 * 1000,
  "6H": 6 * 60 * 60 * 1000,
  "12H": 12 * 60 * 60 * 1000,
  "24H": 24 * 60 * 60 * 1000,
  "7D": 7 * 24 * 60 * 60 * 1000,
};

const numberFormatter = new Intl.NumberFormat("es-VE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const integerFormatter = new Intl.NumberFormat("es-VE", {
  maximumFractionDigits: 0,
});

const timeFormatter = new Intl.DateTimeFormat("es-VE", {
  dateStyle: "short",
  timeStyle: "medium",
});

const shortTimeFormatter = new Intl.DateTimeFormat("es-VE", {
  hour: "2-digit",
  minute: "2-digit",
});

const compactTimeFormatter = new Intl.DateTimeFormat("es-VE", {
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const state = {
  theme: "dark",
  rates: {
    bcv: { value: null, timestamp: null, sourceTimestamp: null, sourceLabel: null, changeAbs: null, changePct: null },
    binance: { value: null, timestamp: null, sourceTimestamp: null, sourceLabel: null, changeAbs: null, changePct: null },
  },
  refreshCycle: {
    active: false,
    manual: false,
    partial: false,
    sources: { bcv: "idle", binance: "idle" },
    errors: { bcv: "", binance: "" },
  },
  history: [],
  isLoading: false,
  converter: { from: "USDT", amountText: "100" },
  selectedPeriod: "24H",
  forecast: { selectedHorizon: "1H", scenarios: [] },
  charts: { main: null, spread: null },
  chartPayload: { points: [] },
  deferredModulesQueued: false,
  deferredModulesToken: 0,
};

const ui = {
  refreshBtn: document.getElementById("refreshBtn"),
  refreshIcon: document.getElementById("refreshIcon"),
  themeToggle: document.getElementById("themeToggle"),
  statusMessage: document.getElementById("statusMessage"),
  lastGlobalUpdate: document.getElementById("lastGlobalUpdate"),

  bcvRate: document.getElementById("bcvRate"),
  bcvChange: document.getElementById("bcvChange"),
  bcvUpdated: document.getElementById("bcvUpdated"),
  bcvSparkLine: document.getElementById("bcvSparkLine"),
  bcvSparkFill: document.getElementById("bcvSparkFill"),

  binanceRate: document.getElementById("binanceRate"),
  binanceChange: document.getElementById("binanceChange"),
  binanceUpdated: document.getElementById("binanceUpdated"),
  binanceSparkLine: document.getElementById("binanceSparkLine"),
  binanceSparkFill: document.getElementById("binanceSparkFill"),

  conversionDirection: document.getElementById("conversionDirection"),
  amountInput: document.getElementById("amountInput"),
  amountPrefix: document.getElementById("amountPrefix"),
  amountUnit: document.getElementById("amountUnit"),
  swapBtn: document.getElementById("swapBtn"),
  presetButtons: document.getElementById("presetButtons"),
  bcvResult: document.getElementById("bcvResult"),
  binanceResult: document.getElementById("binanceResult"),
  calcDiffAmount: document.getElementById("calcDiffAmount"),
  calcDiffPct: document.getElementById("calcDiffPct"),
  calcDiffFill: document.getElementById("calcDiffFill"),

  spreadBcvRate: document.getElementById("spreadBcvRate"),
  spreadBinanceRate: document.getElementById("spreadBinanceRate"),
  spreadAmount: document.getElementById("spreadAmount"),
  spreadPct: document.getElementById("spreadPct"),
  spreadLevel: document.getElementById("spreadLevel"),
  spreadMarker: document.getElementById("spreadMarker"),

  periodButtons: Array.from(document.querySelectorAll(".period-btn")),
  marketChart: document.getElementById("marketChart"),
  spreadChart: document.getElementById("spreadChart"),
  recordCounter: document.getElementById("recordCounter"),

  refreshPredictBtn: document.getElementById("refreshPredictBtn"),
  predictionTimestamp: document.getElementById("predictionTimestamp"),
  forecastMiniGrid: document.getElementById("forecastMiniGrid"),

  bcvTrendBadge: document.getElementById("bcvTrendBadge"),
  bcvMomentumValue: document.getElementById("bcvMomentumValue"),
  bcvMomentumDot: document.getElementById("bcvMomentumDot"),
  bcvStrengthValue: document.getElementById("bcvStrengthValue"),
  bcvStrengthFill: document.getElementById("bcvStrengthFill"),
  bcvVolatility: document.getElementById("bcvVolatility"),
  bcvSupport: document.getElementById("bcvSupport"),
  bcvResistance: document.getElementById("bcvResistance"),

  binanceTrendBadge: document.getElementById("binanceTrendBadge"),
  binanceMomentumValue: document.getElementById("binanceMomentumValue"),
  binanceMomentumDot: document.getElementById("binanceMomentumDot"),
  binanceStrengthValue: document.getElementById("binanceStrengthValue"),
  binanceStrengthFill: document.getElementById("binanceStrengthFill"),
  binanceVolatility: document.getElementById("binanceVolatility"),
  binanceSupport: document.getElementById("binanceSupport"),
  binanceResistance: document.getElementById("binanceResistance"),

  reliabilityBadge: document.getElementById("reliabilityBadge"),
  aiSummaryList: document.getElementById("aiSummaryList"),
  aiRecords: document.getElementById("aiRecords"),
  aiCoverage: document.getElementById("aiCoverage"),
  navLinks: Array.from(document.querySelectorAll(".sidebar-link[href^='#']")),
};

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

function formatRate(value, quote = "USD") {
  if (!Number.isFinite(value)) return `-- Bs/${quote}`;
  return `${numberFormatter.format(value)} Bs/${quote}`;
}

function formatBs(value) {
  if (!Number.isFinite(value)) return "-- Bs";
  return `${numberFormatter.format(value)} Bs`;
}

function formatUsd(value) {
  if (!Number.isFinite(value)) return "-- USDT";
  return `${numberFormatter.format(value)} USDT`;
}

function getConverterAmount() {
  const fromState = parseLocaleNumber(state.converter.amountText);
  if (Number.isFinite(fromState)) return fromState;
  return parseLocaleNumber(ui.amountInput?.value || "");
}

function clamp(num, min, max) {
  return Math.max(min, Math.min(max, num));
}

function getCssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function writeLocalStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // La sesión puede seguir funcionando con los datos en memoria.
  }
}

function setTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute("data-theme", theme);
  writeLocalStorage(THEME_KEY, theme);
  updateChartsTheme();
}

function initTheme() {
  let stored;
  try {
    stored = localStorage.getItem(THEME_KEY);
  } catch {
    // El navegador puede bloquear el acceso al almacenamiento.
  }
  setTheme(stored === "dark" ? "dark" : "light");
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
  return `Refresh manual en curso: BCV ${getSourceCycleLabel("bcv")} | Binance ${getSourceCycleLabel("binance")}`;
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
    showStatus(`Actualizacion parcial: ${errors.join(" | ")}`, "warning");
    return;
  }

  showStatus("");
}

function syncRefreshVisualState() {
  updateStatusFeedback();
  renderRateCards();
}

function startRefreshCycle(manual) {
  state.deferredModulesToken += 1;
  state.deferredModulesQueued = false;
  beginRefreshCycle(manual);
  setLoading(true);
  syncRefreshVisualState();
}

function applyRefreshSourceSuccess(cycleResults, key, result) {
  cycleResults[key] = result;
  markRefreshSource(key, "success");
  applyRateValue(key, result);
  syncRefreshVisualState();
}

function applyRefreshSourceError(key, error, fallbackMessage) {
  markRefreshSource(key, "error", error?.message || fallbackMessage);
  syncRefreshVisualState();
}

function closeRefreshCycle(cycleResults) {
  const hasClosedCycle = Boolean(cycleResults.bcv && cycleResults.binance);
  if (hasClosedCycle && Number.isFinite(state.rates.bcv.value) && Number.isFinite(state.rates.binance.value)) {
    pushHistoryPoint({ t: Date.now(), bcv: state.rates.bcv.value, binance: state.rates.binance.value });
    bootstrapHistoryFromCurrent();
    renderPrimaryModules();
    scheduleDeferredModules();
  }

  state.refreshCycle.active = false;
  state.refreshCycle.manual = false;
  state.refreshCycle.partial = !hasClosedCycle;
  if (!state.refreshCycle.partial) resetRefreshCycleState();
  syncRefreshVisualState();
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
    if (bcvSourceLabel) return `Fecha valor BCV: ${bcvSourceLabel} | Sync: ${bcvSync}`;
    if (bcvPublished) return `Publicacion BCV: ${bcvPublished} | Sync: ${bcvSync}`;
    return `Ultima actualizacion: ${bcvSync}`;
  }

  return `Ultima actualizacion: ${
    state.rates.binance.timestamp ? timeFormatter.format(new Date(state.rates.binance.timestamp)) : "--"
  }`;
}

function buildRateCycleText(key) {
  const sourceState = state.refreshCycle.sources[key];
  const showActiveProgress = state.refreshCycle.active && state.refreshCycle.manual;

  if (showActiveProgress) {
    if (sourceState === "pending") return "Consultando fuente...";
    if (sourceState === "success") return "Actualizado en este refresh.";
    if (sourceState === "error") return "Fuente sin respuesta en este refresh.";
    return "";
  }

  if (!state.refreshCycle.partial) return "";
  if (sourceState === "success") return "Actualizado en el ultimo refresh.";
  if (sourceState === "error") return "Sin respuesta en el ultimo refresh.";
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
    ui.lastGlobalUpdate.textContent = "--";
    return;
  }
  ui.lastGlobalUpdate.textContent = compactTimeFormatter.format(new Date(ts));
}

function getLatestRateTimestamp() {
  const latest = Math.max(
    Number.isFinite(state.rates.bcv.timestamp) ? state.rates.bcv.timestamp : 0,
    Number.isFinite(state.rates.binance.timestamp) ? state.rates.binance.timestamp : 0,
  );
  return latest > 0 ? latest : null;
}

function updateSidebarActiveLink() {
  if (!ui.navLinks.length) return;

  const targets = ui.navLinks
    .map((link) => {
      const href = link.getAttribute("href") || "";
      if (!href.startsWith("#")) return null;
      const section = document.getElementById(href.slice(1));
      if (!section) return null;
      return { href, section };
    })
    .filter(Boolean)
    .sort((a, b) => a.section.offsetTop - b.section.offsetTop);

  if (!targets.length) return;

  const scrollY = window.scrollY + 150;
  let activeHref = targets[0].href;
  targets.forEach((target) => {
    if (target.section.offsetTop <= scrollY) activeHref = target.href;
  });

  ui.navLinks.forEach((link) => {
    link.classList.toggle("active", link.getAttribute("href") === activeHref);
  });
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

function getPreviousValue(key) {
  for (let i = state.history.length - 1; i >= 0; i -= 1) {
    const value = state.history[i][key];
    if (Number.isFinite(value)) return value;
  }
  return null;
}
async function fetchBcvRate() {
  const response = await fetch("/api/bcv-rate", { cache: "no-store" });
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

async function fetchBinanceRate() {
  const response = await fetch("/api/binance-p2p", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Binance API no disponible (${response.status})`);
  }

  const data = await response.json();
  const value = Number.parseFloat(data?.value);
  if (!Number.isFinite(value)) {
    throw new Error("Binance API retornó un valor inválido");
  }

  const timestamp = Number.isFinite(Number(data?.timestamp))
    ? Number(data.timestamp)
    : Date.now();

  return { value, timestamp, changeAbs: null, changePct: null };
}

function computeChange(current, key) {
  const prev = getPreviousValue(key);
  if (!Number.isFinite(prev) || prev === 0) return { changeAbs: null, changePct: null };
  const changeAbs = current - prev;
  const changePct = (changeAbs / prev) * 100;
  return { changeAbs, changePct };
}

function applyRateValue(key, incoming) {
  const current = Number.parseFloat(incoming.value);
  if (!Number.isFinite(current)) return;
  const fallback = computeChange(current, key);

  state.rates[key].value = current;
  state.rates[key].timestamp = incoming.timestamp || Date.now();
  state.rates[key].sourceTimestamp = Number.isFinite(Number(incoming.sourceTimestamp))
    ? Number(incoming.sourceTimestamp)
    : null;
  state.rates[key].sourceLabel = typeof incoming.sourceLabel === "string" && incoming.sourceLabel.trim()
    ? incoming.sourceLabel.trim()
    : null;
  state.rates[key].changeAbs = Number.isFinite(incoming.changeAbs) ? incoming.changeAbs : fallback.changeAbs;
  state.rates[key].changePct = Number.isFinite(incoming.changePct) ? incoming.changePct : fallback.changePct;
}

function updateChangeNode(node, changeAbs, changePct) {
  node.classList.remove("positive", "negative", "neutral");

  if (!Number.isFinite(changeAbs) || !Number.isFinite(changePct)) {
    node.textContent = "Sin variación confirmada";
    node.classList.add("neutral");
    return;
  }

  const isPos = changeAbs >= 0;
  const arrow = isPos ? "\u25B2" : "\u25BC";
  node.textContent = `${arrow} ${numberFormatter.format(Math.abs(changeAbs))} Bs (${numberFormatter.format(Math.abs(changePct))}%)`;
  node.classList.add(isPos ? "positive" : "negative");
}

function getHistoryForPeriod(period) {
  const now = Date.now();
  const windowMs = PERIOD_TO_MS[period] || PERIOD_TO_MS["24H"];
  const filtered = state.history.filter((entry) => now - entry.t <= windowMs);
  if (filtered.length >= 2) return filtered;
  if (state.history.length >= 2) return state.history.slice(-2);
  if (state.history.length === 1) {
    const only = state.history[0];
    return [{ ...only, t: only.t - 300000 }, only];
  }
  return [];
}

function downsample(data, target = 240) {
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
  ui.bcvRate.textContent = formatRate(state.rates.bcv.value);
  ui.binanceRate.textContent = formatRate(state.rates.binance.value, "USDT");
  updateChangeNode(ui.bcvChange, state.rates.bcv.changeAbs, state.rates.bcv.changePct);
  updateChangeNode(ui.binanceChange, state.rates.binance.changeAbs, state.rates.binance.changePct);

  const bcvCycleText = buildRateCycleText("bcv");
  const binanceCycleText = buildRateCycleText("binance");
  const bcvTimestampText = buildRateTimestampText("bcv");
  const binanceTimestampText = buildRateTimestampText("binance");
  ui.bcvUpdated.textContent = bcvCycleText ? `${bcvCycleText} | ${bcvTimestampText}` : bcvTimestampText;
  ui.binanceUpdated.textContent = binanceCycleText
    ? `${binanceCycleText} | ${binanceTimestampText}`
    : binanceTimestampText;
  applyRateFootState(ui.bcvUpdated, "bcv");
  applyRateFootState(ui.binanceUpdated, "binance");

  const sparkSource = downsample(getHistoryForPeriod("24H"), 50);
  const bcvSpark = buildSparkline(sparkSource.map((p) => p.bcv));
  const binanceSpark = buildSparkline(sparkSource.map((p) => p.binance));
  ui.bcvSparkLine.setAttribute("points", bcvSpark.line);
  ui.bcvSparkFill.setAttribute("d", bcvSpark.fill);
  ui.binanceSparkLine.setAttribute("points", binanceSpark.line);
  ui.binanceSparkFill.setAttribute("d", binanceSpark.fill);
}

function renderPrimaryModules() {
  renderRateCards();
  renderCalculator();
  renderSpread();
  updateLastGlobalTimestamp(getLatestRateTimestamp());
}

function ensureChartsInitialized() {
  if (state.charts.main && state.charts.spread) return;
  createMainChart();
  createSpreadChart();
}

function renderDeferredModules() {
  ensureChartsInitialized();
  renderCharts();
  runPredictions();
}

function scheduleDeferredModules() {
  if (state.deferredModulesQueued) return;
  state.deferredModulesQueued = true;
  const token = state.deferredModulesToken;

  const run = () => {
    if (token !== state.deferredModulesToken) {
      state.deferredModulesQueued = false;
      return;
    }
    state.deferredModulesQueued = false;
    renderDeferredModules();
  };

  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run, { timeout: 900 });
    return;
  }

  window.setTimeout(run, 120);
}

function renderSpread() {
  const bcv = state.rates.bcv.value;
  const binance = state.rates.binance.value;
  ui.spreadBcvRate.textContent = formatRate(bcv);
  ui.spreadBinanceRate.textContent = formatRate(binance, "USDT");

  if (!Number.isFinite(bcv) || !Number.isFinite(binance) || bcv === 0) {
    ui.spreadAmount.textContent = "--";
    ui.spreadPct.textContent = "--";
    ui.spreadLevel.textContent = "--";
    ui.spreadLevel.className = "spread-level";
    ui.spreadMarker.style.left = "0%";
    return;
  }

  const spreadAbs = binance - bcv;
  const spreadPct = (spreadAbs / bcv) * 100;
  const absSpreadPct = Math.abs(spreadPct);
  ui.spreadAmount.textContent = `${spreadAbs >= 0 ? "+" : ""}${numberFormatter.format(spreadAbs)} Bs`;
  ui.spreadPct.textContent = `${spreadPct >= 0 ? "+" : ""}${numberFormatter.format(spreadPct)}%`;

  let level = "BAJO";
  let levelClass = "low";
  if (absSpreadPct >= 30) {
    level = "MUY ALTO";
    levelClass = "very-high";
  } else if (absSpreadPct >= 15) {
    level = "ALTO";
    levelClass = "high";
  } else if (absSpreadPct >= 5) {
    level = "MODERADO";
    levelClass = "moderate";
  }

  ui.spreadLevel.textContent = level;
  ui.spreadLevel.className = `spread-level ${levelClass}`;
  ui.spreadMarker.style.left = `${clamp((absSpreadPct / 40) * 100, 0, 100)}%`;
}

function renderPresets() {
  const presets = state.converter.from === "USDT" ? [10, 50, 100, 500, 1000] : [1000, 5000, 10000, 50000, 100000];
  const prefix = state.converter.from === "USDT" ? "$" : "Bs";
  ui.presetButtons.innerHTML = presets
    .map((value) => `<button class="preset-btn" type="button" data-value="${value}">${prefix} ${integerFormatter.format(value)}</button>`)
    .join("");

  Array.from(ui.presetButtons.querySelectorAll(".preset-btn")).forEach((btn) => {
    btn.addEventListener("click", () => {
      const value = Number.parseFloat(btn.dataset.value || "0");
      state.converter.amountText = integerFormatter.format(value);
      ui.amountInput.value = state.converter.amountText;
      renderCalculator();
    });
  });
}

function renderCalculator() {
  const fromUsdt = state.converter.from === "USDT";
  ui.conversionDirection.textContent = `Dirección: ${fromUsdt ? "USDT → VES" : "VES → USDT"}`;
  ui.amountPrefix.textContent = fromUsdt ? "$" : "Bs";
  if (ui.amountUnit) ui.amountUnit.textContent = fromUsdt ? "USDT" : "VES";

  const amount = getConverterAmount();
  Array.from(ui.presetButtons.querySelectorAll(".preset-btn")).forEach((btn) => {
    const presetValue = Number.parseFloat(btn.dataset.value || "0");
    btn.classList.toggle("active", Number.isFinite(amount) && amount === presetValue);
  });
  const bcv = state.rates.bcv.value;
  const binance = state.rates.binance.value;
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(bcv) || !Number.isFinite(binance) || bcv <= 0 || binance <= 0) {
    ui.bcvResult.textContent = "--";
    ui.binanceResult.textContent = "--";
    ui.calcDiffAmount.textContent = "--";
    ui.calcDiffPct.textContent = "--";
    ui.calcDiffFill.style.width = "0%";
    return;
  }

  const bcvResult = fromUsdt ? amount * bcv : amount / bcv;
  const binanceResult = fromUsdt ? amount * binance : amount / binance;
  ui.bcvResult.textContent = fromUsdt ? formatBs(bcvResult) : formatUsd(bcvResult);
  ui.binanceResult.textContent = fromUsdt ? formatBs(binanceResult) : formatUsd(binanceResult);

  const diff = binanceResult - bcvResult;
  const diffPct = bcvResult !== 0 ? (diff / bcvResult) * 100 : 0;
  ui.calcDiffAmount.textContent = `${diff >= 0 ? "+" : ""}${numberFormatter.format(diff)} ${fromUsdt ? "Bs" : "USDT"}`;
  ui.calcDiffPct.textContent = `${diffPct >= 0 ? "+" : ""}${numberFormatter.format(diffPct)}%`;
  ui.calcDiffFill.style.width = `${clamp(Math.abs(diffPct) * 2.5, 0, 100)}%`;
  ui.calcDiffFill.style.background = diff >= 0
    ? "linear-gradient(90deg,#f59e0b,#facc15)"
    : "linear-gradient(90deg,#ef4444,#fb7185)";
}

function formatChartLabel(timestamp, period) {
  if (period === "7D") {
    return new Intl.DateTimeFormat("es-VE", { day: "2-digit", month: "2-digit", hour: "2-digit" }).format(new Date(timestamp));
  }
  return shortTimeFormatter.format(new Date(timestamp));
}
function createMainChart() {
  const ctx = ui.marketChart.getContext("2d");
  state.charts.main = new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        {
          label: "BCV",
          data: [],
          borderWidth: 2.4,
          pointRadius: 0,
          tension: 0.35,
          borderColor(context) {
            const { chart } = context;
            const { ctx: localCtx, chartArea } = chart;
            if (!chartArea) return getCssVar("--bcv");
            const gradient = localCtx.createLinearGradient(chartArea.left, chartArea.top, chartArea.right, chartArea.bottom);
            gradient.addColorStop(0, "#2563eb");
            gradient.addColorStop(1, "#60a5fa");
            return gradient;
          },
        },
        {
          label: "Binance P2P",
          data: [],
          borderWidth: 2.4,
          pointRadius: 0,
          tension: 0.35,
          borderColor(context) {
            const { chart } = context;
            const { ctx: localCtx, chartArea } = chart;
            if (!chartArea) return getCssVar("--binance");
            const gradient = localCtx.createLinearGradient(chartArea.left, chartArea.bottom, chartArea.right, chartArea.top);
            gradient.addColorStop(0, "#ca8a04");
            gradient.addColorStop(1, "#facc15");
            return gradient;
          },
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          display: true,
          position: "bottom",
          labels: {
            color: getCssVar("--text-muted"),
            boxWidth: 14,
            usePointStyle: true,
            pointStyle: "line",
          },
        },
        tooltip: {
          callbacks: {
            title(items) {
              const idx = items[0]?.dataIndex ?? 0;
              const point = state.chartPayload.points[idx];
              return point ? timeFormatter.format(new Date(point.t)) : "";
            },
            label(item) {
              return `${item.dataset.label}: ${numberFormatter.format(item.parsed.y)} Bs/USD`;
            },
          },
        },
      },
      scales: {
        x: {
          ticks: { color: getCssVar("--text-muted"), maxRotation: 0, autoSkip: true },
          grid: { color: "rgba(148,163,184,0.14)" },
        },
        y: {
          ticks: {
            color: getCssVar("--text-muted"),
            callback(value) {
              return numberFormatter.format(value);
            },
          },
          grid: { color: "rgba(148,163,184,0.14)" },
        },
      },
    },
  });
}

function createSpreadChart() {
  const ctx = ui.spreadChart.getContext("2d");
  state.charts.spread = new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        {
          label: "Spread %",
          data: [],
          borderWidth: 2,
          pointRadius: 0,
          tension: 0.28,
          fill: true,
          borderColor: "#f59e0b",
          backgroundColor(context) {
            const { chart } = context;
            const { ctx: localCtx, chartArea } = chart;
            if (!chartArea) return "rgba(245,158,11,0.16)";
            const gradient = localCtx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            gradient.addColorStop(0, "rgba(245,158,11,0.38)");
            gradient.addColorStop(1, "rgba(245,158,11,0)");
            return gradient;
          },
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title(items) {
              const idx = items[0]?.dataIndex ?? 0;
              const point = state.chartPayload.points[idx];
              return point ? timeFormatter.format(new Date(point.t)) : "";
            },
            label(item) {
              return `Spread: ${numberFormatter.format(item.parsed.y)}%`;
            },
          },
        },
      },
      scales: {
        x: {
          ticks: { color: getCssVar("--text-muted"), maxRotation: 0, autoSkip: true },
          grid: { color: "rgba(148,163,184,0.12)" },
        },
        y: {
          ticks: {
            color: getCssVar("--text-muted"),
            callback(value) {
              return `${numberFormatter.format(value)}%`;
            },
          },
          grid: { color: "rgba(148,163,184,0.12)" },
        },
      },
    },
  });
}

function updateChartsTheme() {
  [state.charts.main, state.charts.spread].forEach((chart) => {
    if (!chart) return;
    if (chart.options.plugins?.legend?.labels) {
      chart.options.plugins.legend.labels.color = getCssVar("--text-muted");
    }
    if (chart.options.scales?.x?.ticks) chart.options.scales.x.ticks.color = getCssVar("--text-muted");
    if (chart.options.scales?.y?.ticks) chart.options.scales.y.ticks.color = getCssVar("--text-muted");
    chart.update();
  });
}

function renderCharts() {
  if (!state.charts.main || !state.charts.spread) {
    scheduleDeferredModules();
    return;
  }

  const periodHistory = downsample(getHistoryForPeriod(state.selectedPeriod), 220);
  state.chartPayload.points = periodHistory;
  ui.recordCounter.textContent = `Registros disponibles: ${state.history.length}`;

  const labels = periodHistory.map((point) => formatChartLabel(point.t, state.selectedPeriod));
  const bcvData = periodHistory.map((point) => point.bcv);
  const binanceData = periodHistory.map((point) => point.binance);
  const spreadData = periodHistory.map((point) => ((point.binance - point.bcv) / point.bcv) * 100);

  state.charts.main.data.labels = labels;
  state.charts.main.data.datasets[0].data = bcvData;
  state.charts.main.data.datasets[1].data = binanceData;
  state.charts.main.update();

  state.charts.spread.data.labels = labels;
  state.charts.spread.data.datasets[0].data = spreadData;
  state.charts.spread.update();
}

function computeStats(values) {
  if (!values.length) {
    return { min: 0, max: 0, slopePerHour: 0, momentum: 0, strength: 0, volatilityPct: 0 };
  }
  const mean = values.reduce((acc, item) => acc + item.value, 0) / values.length;
  const min = Math.min(...values.map((v) => v.value));
  const max = Math.max(...values.map((v) => v.value));
  const variance = values.reduce((acc, item) => acc + (item.value - mean) ** 2, 0) / values.length;
  const std = Math.sqrt(variance);

  const first = values[0];
  const last = values[values.length - 1];
  const hoursSpan = Math.max((last.t - first.t) / 3600000, 1 / 60);
  const pctMove = first.value !== 0 ? ((last.value - first.value) / first.value) * 100 : 0;
  const slopePerHour = pctMove / hoursSpan;

  const tail = values.slice(-Math.min(10, values.length));
  const tailMean = tail.reduce((acc, item) => acc + item.value, 0) / tail.length;
  const momentumRaw = tailMean !== 0 ? ((last.value - tailMean) / tailMean) * 1200 : 0;
  const momentum = clamp(momentumRaw, -100, 100);

  return {
    min,
    max,
    slopePerHour,
    momentum,
    strength: clamp(Math.abs(slopePerHour) * 26, 0, 100),
    volatilityPct: mean !== 0 ? (std / mean) * 100 : 0,
  };
}

function classifyDirection(deltaPct) {
  if (deltaPct > 0.08) return "up";
  if (deltaPct < -0.08) return "down";
  return "flat";
}

function directionLabel(code) {
  if (code === "up") return "ALCISTA";
  if (code === "down") return "BAJISTA";
  return "ESTABLE";
}

function forecastPrice(current, stats, hours) {
  const projectedPct = stats.slopePerHour * hours * 0.68;
  return current * (1 + projectedPct / 100);
}

function confidenceScore(stats, sampleCount) {
  const sampleFactor = clamp(sampleCount / 120, 0, 1);
  const volatilityPenalty = clamp(stats.volatilityPct * 3.2, 0, 35);
  return Math.round(clamp(50 + sampleFactor * 38 - volatilityPenalty, 18, 96));
}

function setTrendBadge(node, direction) {
  node.className = `trend-badge ${direction === "flat" ? "neutral" : direction}`;
  node.textContent = directionLabel(direction);
}

function renderTechnicalCard(prefix, stats, current) {
  const direction = classifyDirection(stats.slopePerHour);
  const trendBadge = ui[`${prefix}TrendBadge`];
  const momentumValue = ui[`${prefix}MomentumValue`];
  const momentumDot = ui[`${prefix}MomentumDot`];
  const strengthValue = ui[`${prefix}StrengthValue`];
  const strengthFill = ui[`${prefix}StrengthFill`];
  const volatility = ui[`${prefix}Volatility`];
  const support = ui[`${prefix}Support`];
  const resistance = ui[`${prefix}Resistance`];

  setTrendBadge(trendBadge, direction);
  momentumValue.textContent = `${stats.momentum >= 0 ? "+" : ""}${numberFormatter.format(stats.momentum)}`;
  momentumDot.style.left = `${clamp((stats.momentum + 100) / 2, 0, 100)}%`;
  strengthValue.textContent = `${numberFormatter.format(stats.strength)}%`;
  strengthFill.style.width = `${stats.strength}%`;
  volatility.textContent = `${numberFormatter.format(stats.volatilityPct)}%`;

  const supportValue = Math.min(stats.min, current);
  const resistanceValue = Math.max(stats.max, current);
  const quote = prefix === "binance" ? "USDT" : "USD";
  support.textContent = formatRate(supportValue, quote);
  resistance.textContent = formatRate(resistanceValue, quote);
}

function buildConfidenceRing(confidence) {
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const dash = (confidence / 100) * circumference;
  return `
    <div class="confidence-wrap">
      <svg viewBox="0 0 50 50" aria-hidden="true">
        <circle class="confidence-bg" cx="25" cy="25" r="${radius}"></circle>
        <circle class="confidence-fg" cx="25" cy="25" r="${radius}" style="stroke-dasharray:${dash} ${circumference}"></circle>
      </svg>
      <span class="confidence-label mono">${confidence}%</span>
    </div>
  `;
}

function renderForecastMiniGrid(message = "") {
  if (message) {
    ui.forecastMiniGrid.innerHTML = `<p class="mono forecast-empty">${message}</p>`;
    return;
  }

  ui.forecastMiniGrid.innerHTML = state.forecast.scenarios.map((scenario) => {
    const averageDeltaPct = (scenario.bcvDeltaPct + scenario.binanceDeltaPct) / 2;
    return `
      <article class="forecast-mini-card">
        <div class="forecast-mini-top">
          <strong>${scenario.label}</strong>
          <span class="forecast-mini-score mono">Confianza ${scenario.confidence}%</span>
        </div>
        <div class="forecast-mini-lines">
          <div class="forecast-mini-line">
            <span class="forecast-mini-label forecast-mini-label-bcv">BCV</span>
            <span class="direction-badge ${scenario.bcvDirection}">${directionLabel(scenario.bcvDirection)}</span>
          </div>
          <div class="forecast-mini-line">
            <span class="forecast-mini-label forecast-mini-label-binance">Binance</span>
            <span class="direction-badge ${scenario.binanceDirection}">${directionLabel(scenario.binanceDirection)}</span>
          </div>
          <div class="forecast-mini-line forecast-mini-line-variation">
            <span class="forecast-mini-label">Variación</span>
            <span class="forecast-mini-delta mono">${averageDeltaPct >= 0 ? "+" : ""}${numberFormatter.format(averageDeltaPct)}%</span>
          </div>
        </div>
      </article>
    `;
  }).join("");
}

function renderForecasts(bcvSeries, binanceSeries) {
  const horizons = [
    { label: "1H", hours: 1 },
    { label: "6H", hours: 6 },
    { label: "12H", hours: 12 },
    { label: "24H", hours: 24 },
  ];

  const bcvCurrent = state.rates.bcv.value;
  const binanceCurrent = state.rates.binance.value;
  if (!Number.isFinite(bcvCurrent) || !Number.isFinite(binanceCurrent)) {
    state.forecast.scenarios = [];
    renderForecastMiniGrid("Sin datos suficientes para estimar escenarios.");
    return;
  }

  const bcvStats = computeStats(bcvSeries);
  const binanceStats = computeStats(binanceSeries);
  state.forecast.scenarios = horizons.map((horizon) => {
    const bcvTarget = forecastPrice(bcvCurrent, bcvStats, horizon.hours);
    const binanceTarget = forecastPrice(binanceCurrent, binanceStats, horizon.hours);
    const bcvDeltaPct = ((bcvTarget - bcvCurrent) / bcvCurrent) * 100;
    const binanceDeltaPct = ((binanceTarget - binanceCurrent) / binanceCurrent) * 100;
    const bcvDirection = classifyDirection(bcvDeltaPct);
    const binanceDirection = classifyDirection(binanceDeltaPct);
    const confidence = Math.round((confidenceScore(bcvStats, bcvSeries.length) + confidenceScore(binanceStats, binanceSeries.length)) / 2);
    return {
      label: horizon.label,
      confidence,
      bcvTarget,
      binanceTarget,
      bcvDeltaPct,
      binanceDeltaPct,
      bcvDirection,
      binanceDirection,
    };
  });
  renderForecastMiniGrid();
}
function renderAiCard(bcvStats, binanceStats) {
  const avgConfidence = Math.round((confidenceScore(bcvStats, state.history.length) + confidenceScore(binanceStats, state.history.length)) / 2);
  const oldest = state.history[0]?.t ?? Date.now();
  const coveragePct = clamp(((Date.now() - oldest) / MAX_HISTORY_AGE_MS) * 100, 0, 100);

  let reliabilityLabel = "ALTA";
  let reliabilityClass = "high";
  if (avgConfidence < 70) {
    reliabilityLabel = "MEDIA";
    reliabilityClass = "medium";
  }
  if (avgConfidence < 50) {
    reliabilityLabel = "BAJA";
    reliabilityClass = "low";
  }

  ui.reliabilityBadge.textContent = `Confiabilidad: ${reliabilityLabel}`;
  ui.reliabilityBadge.className = `reliability-badge ${reliabilityClass}`;

  const bcvDirection = directionLabel(classifyDirection(bcvStats.slopePerHour));
  const binanceDirection = directionLabel(classifyDirection(binanceStats.slopePerHour));
  const bcv = state.rates.bcv.value;
  const binance = state.rates.binance.value;
  const spreadPct = Number.isFinite(bcv) && Number.isFinite(binance) && bcv !== 0
    ? ((binance - bcv) / bcv) * 100
    : 0;

  const bullets = [
    `La tendencia técnica se mantiene ${bcvDirection} en BCV y ${binanceDirection} en Binance.`,
    `Spread vigente de ${numberFormatter.format(spreadPct)}% entre referencia oficial y mercado P2P.`,
    `Volatilidad estimada: BCV ${numberFormatter.format(bcvStats.volatilityPct)}% | Binance ${numberFormatter.format(binanceStats.volatilityPct)}%.`,
    "Úsalo como lectura descriptiva del mercado; no implica una proyección exacta ni una instrucción de compra o venta.",
  ];

  ui.aiSummaryList.innerHTML = bullets.map((text) => `<li>${text}</li>`).join("");
  ui.aiRecords.textContent = integerFormatter.format(state.history.length);
  ui.aiCoverage.textContent = `${numberFormatter.format(coveragePct)}%`;
}

function runPredictions() {
  const periodData = downsample(getHistoryForPeriod("24H"), 400);
  const bcvSeries = periodData.map((point) => ({ t: point.t, value: point.bcv }));
  const binanceSeries = periodData.map((point) => ({ t: point.t, value: point.binance }));
  if (bcvSeries.length < 3 || binanceSeries.length < 3) {
    state.forecast.scenarios = [];
    renderForecastMiniGrid("Recolectando historial para estimar escenarios de forma informativa...");
    return;
  }

  const bcvStats = computeStats(bcvSeries);
  const binanceStats = computeStats(binanceSeries);
  renderForecasts(bcvSeries, binanceSeries);
  renderTechnicalCard("bcv", bcvStats, state.rates.bcv.value);
  renderTechnicalCard("binance", binanceStats, state.rates.binance.value);
  renderAiCard(bcvStats, binanceStats);
  ui.predictionTimestamp.textContent = `Actualizado: ${timeFormatter.format(new Date())}`;
}

async function updateData({ manual = false } = {}) {
  if (state.isLoading) return;
  startRefreshCycle(manual);
  const cycleResults = { bcv: null, binance: null };
  let completed = 0;

  const handleSuccess = (key, result) => {
    applyRefreshSourceSuccess(cycleResults, key, result);
  };

  const finalize = () => {
    completed += 1;
    if (completed < 2) return;
    closeRefreshCycle(cycleResults);
  };

  fetchBcvRate()
    .then((result) => {
      handleSuccess("bcv", result);
    })
    .catch((error) => {
      applyRefreshSourceError("bcv", error, "BCV sin respuesta");
    })
    .finally(finalize);

  fetchBinanceRate()
    .then((result) => {
      handleSuccess("binance", result);
    })
    .catch((error) => {
      applyRefreshSourceError("binance", error, "Binance sin respuesta");
    })
    .finally(finalize);
}

function setPeriod(period) {
  state.selectedPeriod = period;
  ui.periodButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.period === period);
  });
  renderCharts();
}

function bindEvents() {
  ui.themeToggle.addEventListener("click", () => setTheme(state.theme === "dark" ? "light" : "dark"));
  ui.refreshBtn.addEventListener("click", () => {
    void updateData({ manual: true });
  });

  ui.swapBtn.addEventListener("click", () => {
    state.converter.from = state.converter.from === "USDT" ? "VES" : "USDT";
    renderPresets();
    renderCalculator();
  });

  ui.amountInput.addEventListener("input", () => {
    state.converter.amountText = ui.amountInput.value;
    renderCalculator();
  });

  ui.periodButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setPeriod(button.dataset.period || "24H");
    });
  });

  ui.refreshPredictBtn.addEventListener("click", () => {
    runPredictions();
  });

  ui.navLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      const href = link.getAttribute("href") || "";
      if (!href.startsWith("#")) return;
      const target = document.getElementById(href.slice(1));
      if (!target) return;

      event.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      if (history.replaceState) history.replaceState(null, "", href);
      else window.location.hash = href;
      window.setTimeout(updateSidebarActiveLink, 120);
    });
  });

  window.addEventListener("scroll", updateSidebarActiveLink, { passive: true });
  window.addEventListener("resize", updateSidebarActiveLink);
  window.addEventListener("hashchange", updateSidebarActiveLink);
}

function bootstrapHistoryFromCurrent() {
  if (state.history.length > 0) return;
  if (!Number.isFinite(state.rates.bcv.value) || !Number.isFinite(state.rates.binance.value)) return;
  const now = Date.now();
  state.history.push(
    { t: now - 5 * 60 * 1000, bcv: state.rates.bcv.value * 0.998, binance: state.rates.binance.value * 1.002 },
    { t: now - 2 * 60 * 1000, bcv: state.rates.bcv.value * 1.001, binance: state.rates.binance.value * 0.999 },
  );
  writeHistory();
}

function initCharts() {
  ensureChartsInitialized();
}

async function init() {
  initTheme();
  bindEvents();
  state.history = readHistory();
  renderPresets();
  ui.amountInput.value = state.converter.amountText;
  renderPrimaryModules();
  bootstrapHistoryFromCurrent();
  updateSidebarActiveLink();

  void updateData();

  window.setInterval(() => {
    void updateData();
  }, UPDATE_INTERVAL_MS);
}

void init();

