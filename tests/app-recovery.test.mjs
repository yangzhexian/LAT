import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const fixtures = {
  api: `const call = (name, ...args) => globalThis.__appRecovery.api[name]?.(...args);
    export const ensureGateway = () => call("ensureGateway");
    export const invalidateGatewaySession = () => call("invalidateGatewaySession");
    export const getStatus = () => call("getStatus");
    export const getDownloadEnvironment = async model => call("getDownloadEnvironment", model) ?? {};
    export const loadModel = (model) => call("loadModel", model);
    export const setTelemetryInterval = async () => {};
    export const cancelDownload = async () => {};
    export const downloadModelStream = (...args) => call("downloadModelStream", ...args);
    export const selectDataDirectory = async () => {};
    export const setDataDirectory = async () => {};
    export const unloadModel = async () => {};`,
  selectionIntegration: `export const useSelectionIntegration = () => ({busy: false});`,
  mathjax: `export const mathJaxConfig = {};`,
  "better-react-mathjax": `export const MathJaxContext = ({children}) => children;`,
  "@tauri-apps/api/event": `export const listen = async (name, callback) => {
    globalThis.__appRecovery.listeners.set(name, callback);
    return () => globalThis.__appRecovery.listeners.delete(name);
  };`,
  TranslatorWorkspace: `import {useState} from "react";
    export function TranslatorWorkspace({status, setupContent, modelError}) {
      const [text, setText] = useState("");
      return <div data-ready={String(status.ready)} data-active-model={status.active_model}><textarea value={text} onChange={e => setText(e.target.value)} />{setupContent}<p role="alert">{modelError}</p></div>;
    }`,
};
const outfile = "artifacts/validation/app-recovery-test.mjs";
await build({ entryPoints: ["src/App.tsx"], outfile, bundle: true, platform: "node", format: "esm", packages: "external", jsx: "automatic", loader: {".css": "empty"}, plugins: [{
  name: "app-boundaries", setup(builder) {
    builder.onResolve({filter: /.*/}, ({path}) => {
      const key = Object.hasOwn(fixtures, path) ? path : path.split("/").at(-1);
      if (Object.hasOwn(fixtures, key)) return {path: key, namespace: "fixture"};
    });
    builder.onLoad({filter: /.*/, namespace: "fixture"}, ({path}) => ({contents: fixtures[path], loader: "tsx", resolveDir: resolve(".")}));
  },
}] });

test("gateway termination exposes reload action without unmounting the workspace", async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {url: "http://localhost"});
  Object.assign(globalThis, {window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true});
  window.__TAURI_INTERNALS__ = {};
  const React = await import("react");
  const {createRoot} = await import("react-dom/client");
  const {default: App} = await import(pathToFileURL(resolve(outfile)).href);
  const root = createRoot(document.getElementById("root"));
  const calls = [];
  globalThis.__appRecovery = { listeners: new Map(), api: {
    ensureGateway: async () => calls.push("connect"),
    invalidateGatewaySession: () => calls.push("invalidate"),
    getStatus: async () => ({ready: true, models: [{name: "hy-mt2-1.8b:q8_0"}], active_model: "hy-mt2-1.8b:q8_0", running_models: [{}]}),
    loadModel: async model => calls.push("load:" + model),
  }};
  try {
    await React.act(async () => root.render(React.createElement(App)));
    assert.equal(JSON.parse(localStorage.getItem("lat.settings.v1")).lastUsedModel, "hy-mt2-1.8b:q8_0");
    const source = document.querySelector("textarea");
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value").set.call(source, "Preserve my work");
      source.dispatchEvent(new dom.window.Event("input", {bubbles: true}));
    });
    await React.act(async () => globalThis.__appRecovery.listeners.get("gateway-terminated")());
    assert.equal(document.querySelector("textarea"), source);
    assert.equal(source.value, "Preserve my work");
    assert.match(document.querySelector('[role="alert"]').textContent, /断开/);
    assert.ok(document.querySelector(".enable-button"));
    assert.equal(document.querySelector('[data-ready]').dataset.ready, "false");
    await React.act(async () => document.querySelector(".enable-button").click());
    assert.equal(source.value, "Preserve my work");
    assert.equal(document.querySelector('[data-ready]').dataset.ready, "true");
    assert.deepEqual(calls, ["connect", "invalidate", "connect", "load:hy-mt2-1.8b:q8_0"]);
  } finally {
    await React.act(async () => root.unmount());
    assert.equal(globalThis.__appRecovery.listeners.size, 0);
    dom.window.close();
    delete globalThis.__appRecovery;
  }
});

const indexOptions = [
  {id: "index-translate-9b:q4_k_m", label: "Index-Translate 9B (Q4_K_M)", size_gib: 5.38, size_bytes: 5780090304},
  {id: "index-nativelong-9b-v1.1:q4_k_m", label: "Index-NativeLong v1.1 9B (Q4_K_M)", size_gib: 5.24, size_bytes: 5629108800},
].map(option => ({...option, parameter_size: "9B", quantization: "Q4_K_M", recommended_vram_gib: 10}));

test("download and installed-model controls preserve the exact Index variant across refresh and activation", async t => {
  for (const target of indexOptions) {
    for (const mode of ["download", "installed"]) {
      await t.test(target.id + " from " + mode, async () => {
        const dom = new JSDOM('<div id="root"></div>', {url: "http://localhost"});
        Object.assign(globalThis, {window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true});
        const React = await import("react");
        const {createRoot} = await import("react-dom/client");
        const {default: App} = await import(pathToFileURL(resolve(outfile)).href);
        let root = createRoot(document.getElementById("root"));
        const previous = indexOptions.find(option => option !== target);
        localStorage.setItem("lat.settings.v1", JSON.stringify({lastUsedModel: previous.id}));
        const installed = new Set(mode === "installed" ? [previous.id, target.id] : [previous.id]);
        const calls = [];
        let configured = previous.id;
        let active = null;
        let finishLoad;
        globalThis.__appRecovery = {listeners: new Map(), api: {
          getStatus: async () => ({
            ready: !!active, active_model: active, running_models: active ? [{name: active}] : [],
            runtime: {installed: true, verified: true}, model: {verified: installed.has(configured)}, resolved_model: configured,
            models: indexOptions.filter(option => installed.has(option.id)).map(option => ({name: option.id, label: option.label, size: option.size_bytes})),
          }),
          getDownloadEnvironment: async () => ({status: "ready", models: indexOptions, recommended_model: previous.id}),
          downloadModelStream: async (model, emit) => {
            calls.push(["download", model]);
            installed.add(model);
            configured = model;
            emit({type: "download", status: "complete"});
            return "complete";
          },
          loadModel: model => {
            calls.push(["load", model]);
            return new Promise(resolve => { finishLoad = () => { active = model; resolve(); }; });
          },
        }};
        try {
          await React.act(async () => root.render(React.createElement(App)));
          if (mode === "download") {
            await React.act(async () => document.querySelector(".download-card > summary").click());
            const picker = document.getElementById("download-model");
            await React.act(async () => {
              picker.value = target.id;
              picker.dispatchEvent(new window.Event("change", {bubbles: true}));
            });
            await React.act(async () => document.querySelector(".service-pill button").click());
            assert.equal(picker.selectedOptions[0].value, target.id);
            assert.equal(picker.selectedOptions[0].textContent, target.label + "，" + target.size_gib + " GiB");
            await React.act(async () => document.querySelector(".download-button").click());
          } else {
            await React.act(async () => document.querySelector(".model-selection-card > summary").click());
            const targetCard = [...document.querySelectorAll(".model-card")].find(card => card.querySelector("strong").textContent === target.label);
            assert.equal(targetCard.querySelector("small").textContent, target.size_gib + " GiB，GGUF");
            await React.act(async () => targetCard.click());
            await React.act(async () => document.querySelector(".service-pill button").click());
            assert.equal(document.querySelector(".model-selection-card summary strong").textContent, target.label);
            assert.equal(document.querySelector(".model-selection-card summary small").textContent, target.size_gib + " GiB，GGUF");
            await React.act(async () => document.querySelector(".enable-button").click());
          }
          assert.deepEqual(calls, mode === "download" ? [["download", target.id], ["load", target.id]] : [["load", target.id]]);
          assert.equal(document.querySelector(".model-transition-note").textContent, target.label);
          assert.equal(JSON.parse(localStorage.getItem("lat.settings.v1")).lastUsedModel, previous.id, "a pending activation cannot change the remembered model");
          await React.act(async () => finishLoad());
          assert.equal(document.querySelector("[data-ready]").dataset.activeModel, target.id);
          assert.equal(document.querySelector(".select-screen"), null);
          assert.equal(JSON.parse(localStorage.getItem("lat.settings.v1")).lastUsedModel, target.id);

          async function coldStart() {
            await React.act(async () => root.unmount());
            active = null;
            configured = previous.id;
            root = createRoot(document.getElementById("root"));
            await React.act(async () => root.render(React.createElement(App)));
          }
          const loadCount = calls.length;
          await coldStart();
          assert.equal(document.querySelector(".model-selection-card summary strong").textContent, target.label);
          assert.equal(calls.length, loadCount, "preselection does not load a model");
          await React.act(async () => document.querySelector(".model-selection-card > summary").click());
          const otherCard = [...document.querySelectorAll(".model-card")].find(card => card.querySelector("strong").textContent === previous.label);
          await React.act(async () => otherCard.click());
          assert.equal(JSON.parse(localStorage.getItem("lat.settings.v1")).lastUsedModel, target.id);
          globalThis.__appRecovery.api.loadModel = async () => { throw new Error("load failed"); };
          await React.act(async () => document.querySelector(".enable-button").click());
          assert.equal(JSON.parse(localStorage.getItem("lat.settings.v1")).lastUsedModel, target.id);
          installed.delete(target.id);
          await coldStart();
          assert.equal(document.querySelector(".model-selection-card summary strong").textContent, previous.label);
        } finally {
          await React.act(async () => root.unmount());
          dom.window.close();
          delete globalThis.__appRecovery;
        }
      });
    }
  }
});
