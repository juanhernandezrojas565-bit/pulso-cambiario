import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import vm from "node:vm";

const APP_PATH = fileURLToPath(new URL("../../app.js", import.meta.url));
const APP_SOURCE = fs.readFileSync(APP_PATH, "utf8");

const TEST_EXPORT_BLOCK = `
globalThis.__pulsoTestExports = {
  state,
  ui,
  init,
  updateData,
  getUpdateIntervalMs() {
    return UPDATE_INTERVAL_MS;
  },
  getFunction(name) {
    switch (name) {
      case "parseLocaleNumber": return parseLocaleNumber;
      case "renderCalculator": return renderCalculator;
      case "renderPrimaryModules": return renderPrimaryModules;
      case "renderDeferredModules": return renderDeferredModules;
      case "renderPresets": return renderPresets;
      case "bootstrapHistoryFromCurrent": return bootstrapHistoryFromCurrent;
      case "updateSidebarActiveLink": return updateSidebarActiveLink;
      case "bindEvents": return bindEvents;
      default:
        throw new Error(\`Unknown function: \${name}\`);
    }
  },
  setFunction(name, value) {
    switch (name) {
      case "parseLocaleNumber":
        parseLocaleNumber = value;
        return;
      case "renderCalculator":
        renderCalculator = value;
        return;
      case "renderPrimaryModules":
        renderPrimaryModules = value;
        return;
      case "renderDeferredModules":
        renderDeferredModules = value;
        return;
      case "renderPresets":
        renderPresets = value;
        return;
      case "bootstrapHistoryFromCurrent":
        bootstrapHistoryFromCurrent = value;
        return;
      case "updateSidebarActiveLink":
        updateSidebarActiveLink = value;
        return;
      case "bindEvents":
        bindEvents = value;
        return;
      default:
        throw new Error(\`Unknown function: \${name}\`);
    }
  },
};
`;

const APP_UNDER_TEST_SOURCE = APP_SOURCE.replace(/\bvoid init\(\);\s*$/, `${TEST_EXPORT_BLOCK}\n`);

if (APP_UNDER_TEST_SOURCE === APP_SOURCE) {
  throw new Error("No se pudo preparar app.js para el arnes de pruebas");
}

class FakeClassList {
  constructor(initial = []) {
    this.classes = new Set(initial);
  }

  add(...names) {
    names.forEach((name) => this.classes.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.classes.delete(name));
  }

  contains(name) {
    return this.classes.has(name);
  }

  toggle(name, force) {
    if (force === true) {
      this.classes.add(name);
      return true;
    }
    if (force === false) {
      this.classes.delete(name);
      return false;
    }
    if (this.classes.has(name)) {
      this.classes.delete(name);
      return false;
    }
    this.classes.add(name);
    return true;
  }
}

class FakeElement {
  constructor(id = "") {
    this.id = id;
    this.textContent = "";
    this.innerHTML = "";
    this.value = "";
    this.disabled = false;
    this.dataset = {};
    this.style = {};
    this.attributes = new Map();
    this.listeners = new Map();
    this.classList = new FakeClassList(id === "statusMessage" ? ["hidden"] : []);
    this.className = "";
  }

  addEventListener(type, handler) {
    const handlers = this.listeners.get(type) || [];
    handlers.push(handler);
    this.listeners.set(type, handlers);
  }

  dispatch(type, event = {}) {
    const handlers = this.listeners.get(type) || [];
    handlers.forEach((handler) => handler(event));
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  querySelectorAll() {
    return [];
  }

  scrollIntoView() {}

  getContext() {
    return {};
  }
}

function createStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

function createDocument() {
  const ids = Array.from(new Set(
    Array.from(APP_SOURCE.matchAll(/document\.getElementById\("([^"]+)"\)/g), (match) => match[1]),
  ));
  const elements = new Map(ids.map((id) => [id, new FakeElement(id)]));
  const documentElement = new FakeElement("documentElement");

  return {
    document: {
      documentElement,
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, new FakeElement(id));
        return elements.get(id);
      },
      querySelectorAll() {
        return [];
      },
    },
    elements,
  };
}

export function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export function createFetchController() {
  const calls = [];
  const pendingByUrl = new Map();

  function queueRequest(url, options) {
    const request = { url, options, deferred: createDeferred() };
    calls.push(request);
    const pending = pendingByUrl.get(url) || [];
    pending.push(request);
    pendingByUrl.set(url, pending);
    return request;
  }

  return {
    calls,
    fetch(url, options) {
      return queueRequest(url, options).deferred.promise;
    },
    takeNext(url) {
      const pending = pendingByUrl.get(url) || [];
      if (!pending.length) {
        throw new Error(`No hay requests pendientes para ${url}`);
      }
      return pending.shift();
    },
    resolveJson(url, body, { ok = true, status = 200 } = {}) {
      const request = this.takeNext(url);
      request.deferred.resolve({
        ok,
        status,
        async json() {
          return body;
        },
      });
      return request;
    },
    reject(url, error = new Error("Request rejected")) {
      const request = this.takeNext(url);
      request.deferred.reject(error);
      return request;
    },
  };
}

export function createHarness({ storage = createStorage() } = {}) {
  const { document, elements } = createDocument();
  const fetchController = createFetchController();
  const idleCallbacks = [];
  const timeouts = [];
  const intervals = [];

  const windowObject = {
    location: { hash: "" },
    scrollY: 0,
    addEventListener() {},
    removeEventListener() {},
    requestIdleCallback(callback, options) {
      idleCallbacks.push({ callback, options });
      return idleCallbacks.length;
    },
    setTimeout(callback, delay = 0) {
      timeouts.push({ callback, delay });
      return timeouts.length;
    },
    clearTimeout() {},
    setInterval(callback, delay = 0) {
      intervals.push({ callback, delay });
      return intervals.length;
    },
    clearInterval() {},
  };

  const context = {
    console,
    Intl,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    JSON,
    Promise,
    Error,
    Map,
    Set,
    document,
    window: windowObject,
    localStorage: storage,
    history: { replaceState() {} },
    fetch: fetchController.fetch.bind(fetchController),
    getComputedStyle() {
      return {
        getPropertyValue() {
          return "";
        },
      };
    },
    Chart: function Chart() {
      this.options = { plugins: { legend: { labels: {} } }, scales: { x: { ticks: {} }, y: { ticks: {} } } };
      this.data = { labels: [], datasets: [{ data: [] }, { data: [] }] };
      this.update = () => {};
    },
  };

  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(APP_UNDER_TEST_SOURCE, context, { filename: APP_PATH });

  return {
    app: context.__pulsoTestExports,
    elements,
    fetchController,
    idleCallbacks,
    timeouts,
    intervals,
  };
}

export async function flushAsyncWork(turns = 3) {
  for (let index = 0; index < turns; index += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

export function wrapFunction(app, name, { callThrough = true } = {}) {
  const original = app.getFunction(name);
  const calls = [];

  app.setFunction(name, (...args) => {
    calls.push(args);
    if (callThrough) {
      return original(...args);
    }
    return undefined;
  });

  return {
    calls,
    get callCount() {
      return calls.length;
    },
  };
}
