"use strict";
const assert = require("node:assert/strict");
const { testWorkUnit } = require("./test-work-unit-fixture");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { startServer } = require("./test-stdio-helper");

function readResource() {
  return new Promise((resolve, reject) => {
    const { server, complete } = startServer({
      onFailure: reject,
      onReply: reply => {
        assert.equal(reply.id, 1, "unexpected resource response");
        const html = reply.result.contents[0].text;
        complete();
        resolve(html);
      },
    });
    server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "ui://survey-corps/task-view" } })}\n`);
  });
}

function runBridge(script) {
  const messages = [];
  const rendered = [];
  const listeners = {};
  const root = { hidden: true };
  const loading = { hidden: false, textContent: "" };
  const documentElement = {};
  let nextRenderError;
  const systemLocale = Intl.DateTimeFormat().resolvedOptions().locale;
  const parent = { postMessage: message => messages.push(message) };
  const window = {
    parent,
    addEventListener: (name, callback) => { listeners[name] = callback; },
    renderSurveyCorpsTaskView: (element, snapshot, { systemLocale: locale }) => {
      assert.equal(element, root);
      assert.equal(locale, systemLocale);
      if (nextRenderError) {
        const error = nextRenderError;
        nextRenderError = undefined;
        throw error;
      }
      root.lang = locale.toLowerCase().startsWith("zh") ? "zh-CN" : "en";
      rendered.push({ snapshot, systemLocale: locale });
    },
  };
  window.renderSurveyCorpsTaskView.resolveLocale = locale => {
    if (!/^zh|^en/i.test(locale)) throw new RangeError("Task view requires a supported system locale");
    return /^zh/i.test(locale) ? "zh-CN" : "en";
  };
  vm.runInNewContext(script, { window, document: { documentElement, getElementById: id => id === "sc-task-view-loading" ? loading : root } });
  return { messages, rendered, documentElement, root, loading, failNextRender: error => { nextRenderError = error; }, receive: (data, source = parent) => listeners.message({ source, data }) };
}

const plain = value => JSON.parse(JSON.stringify(value));

function checkTelemetry(bridge, snapshot) {
  const legacy = { request_samples: [{ observed_at_ms: Date.now(), retried: true }] };
  const current = { context: { input_tokens: 20, window_tokens: 200, observed_at_ms: Date.now() } };
  const previous = { ...snapshot, work_unit: { ...snapshot.work_unit, telemetry: legacy } };
  const send = (source, meta) => {
    const params = { structuredContent: { snapshot: source }, _meta: meta };
    const before = plain(params);
    const count = bridge.rendered.length;
    bridge.receive({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params });
    assert.equal(bridge.rendered.length, count + 1);
    assert.deepEqual(plain(params), before, "display telemetry must not modify the tool result");
    return plain(bridge.rendered.at(-1).snapshot);
  };
  const meta = { "survey-corps/telemetry": current, unrelated: "private" };
  const expected = { ...snapshot, work_unit: { ...snapshot.work_unit, telemetry: current } };
  assert.deepEqual(send(snapshot, meta), expected, "only server telemetry is added to the displayed snapshot");
  assert.deepEqual(send(previous, meta), expected, "new samples replace all inline observations");
  for (const empty of [null, {}]) {
    assert.deepEqual(send(previous, { "survey-corps/telemetry": empty }), snapshot, "missing observations clear stale telemetry");
  }
  assert.deepEqual(send(previous), previous, "older results still render their inline telemetry");
}

async function main() {
  const systemLocale = Intl.DateTimeFormat().resolvedOptions().locale;
  const html = await readResource();
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  const renderer = ["snapshot-validator.js", "workflow-policy.js", "assets/sc-task-view.js"].map(file => fs.readFileSync(path.join(__dirname, file), "utf8")).join("\n");
  assert.equal(scripts.length, 2, "the resource must embed one renderer followed by one host bridge");
  assert.equal(scripts[0], renderer.replace(/<\/script/gi, "<\\/script"), "the MCP resource must execute the current renderer asset");
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc=/i, "the host iframe must not depend on relative script requests");
  const rendererWindow = { addEventListener() {} };
  const rendererContext = { window: rendererWindow };
  vm.runInNewContext(scripts[0], rendererContext);
  assert.equal(typeof rendererContext.SurveyCorpsSnapshotValidator, "function", "the shared snapshot validator must be available in the browser bundle");
  assert.equal(typeof rendererWindow.renderSurveyCorpsTaskView, "function", "the renderer must be available before the bridge initializes");
  const script = html.slice(html.lastIndexOf("<script>") + 8, html.lastIndexOf("</script>"));
  const failed = runBridge(script);
  assert.equal(failed.rendered.length, 0, "the app must not render an empty task before data arrives");
  assert.equal(failed.root.hidden, true, "the empty task view stays hidden while waiting");
  assert.equal(failed.loading.hidden, false, "the loading state stays visible while waiting");
  assert.deepEqual(plain(failed.messages[0]), {
    jsonrpc: "2.0", id: "sc-ui-init", method: "ui/initialize",
    params: {
      protocolVersion: "2026-01-26",
      appInfo: { name: "survey-corps-task-view", version: "0.1.5" },
      appCapabilities: {},
    },
  }, "ui/initialize must advertise the MCP App protocol contract");
  failed.receive({ jsonrpc: "2.0", id: "sc-ui-init", error: { code: -32602, message: "invalid params" } });
  assert.equal(failed.messages.length, 1, "initialization errors must not be acknowledged");
  failed.receive({ jsonrpc: "2.0", method: "ui/notifications/initialized" });
  failed.receive({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: {} } });
  assert.equal(failed.rendered.length, 0, "tool results must stay blocked after initialization failure");

  const ready = runBridge(script);
  assert.equal(ready.rendered.length, 0, "initialization must wait for the first task snapshot");
  const initializeResult = locale => ({ jsonrpc: "2.0", id: "sc-ui-init", result: { protocolVersion: "2026-01-26", hostContext: { locale } } });
  ready.receive(initializeResult("zh-CN"), {});
  assert.equal(ready.rendered.length, 0, "initialization does not render task data before a snapshot arrives");
  ready.receive(initializeResult("en-GB"));
  assert.deepEqual(plain(ready.messages[1]), { jsonrpc: "2.0", method: "ui/notifications/initialized" }, "successful initialization must be acknowledged");
  ready.receive({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: {} } });
  assert.equal(ready.rendered.length, 0, "a missing snapshot must not render");
  assert.equal(ready.loading.hidden, false, "the loading state remains after a missing snapshot");
  const firstSnapshot = { view_id: "sc-task-view:entry", state: "planned", work_unit: testWorkUnit({ roles: [] }) };
  ready.receive({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: { snapshot: firstSnapshot } } });
  assert.deepEqual(plain(ready.rendered[0]), { snapshot: firstSnapshot, systemLocale }, "the first received snapshot renders immediately using the system locale");
  assert.equal(ready.root.hidden, false, "the task view appears after its first snapshot");
  assert.equal(ready.loading.hidden, true, "the loading state disappears after its first snapshot");
  assert.equal(ready.documentElement.lang, systemLocale.toLowerCase().startsWith("zh") ? "zh-CN" : "en", "document language must follow the local process locale");
  const nextSnapshot = { view_id: "sc-task-view:demo", state: "dev_in_progress", work_unit: testWorkUnit({ roles: [] }) };
  ready.receive({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: { snapshot: nextSnapshot } } });
  assert.deepEqual(plain(ready.rendered[1]), { snapshot: nextSnapshot, systemLocale }, "each later snapshot renders as soon as it arrives");
  ready.failNextRender(new Error("explicit renderer error"));
  ready.receive({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: { snapshot: nextSnapshot } } });
  assert.equal(ready.rendered.length, 2, "a renderer failure must not rerender an earlier snapshot");
  assert.equal(ready.root.hidden, true, "a renderer failure must hide stale task content");
  assert.equal(ready.loading.hidden, false, "a renderer failure must expose the error state");
  assert.match(ready.loading.textContent, /explicit renderer error/, "a renderer failure must preserve its error message");
  ready.receive({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: { snapshot: nextSnapshot } } });
  assert.equal(ready.rendered.length, 3, "a later valid snapshot must render after a renderer failure");
  assert.equal(ready.root.hidden, false, "only the later valid snapshot may reveal the task view");
  assert.equal(ready.loading.hidden, true, "a later valid snapshot must dismiss the error state");
  ready.receive({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { result: { structuredContent: { snapshot: nextSnapshot } } } });
  assert.equal(ready.rendered.length, 3, "a malformed later result must not render a replacement snapshot");
  assert.equal(ready.root.hidden, true, "a malformed later result must hide stale task content");
  assert.equal(ready.loading.hidden, false, "a malformed later result must expose the error state");
  ready.receive({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { isError: true, content: [{ type: "text", text: "explicit tool error" }] } });
  assert.equal(ready.root.hidden, true, "an error result must not expose the previous task view");
  assert.equal(ready.loading.textContent, "explicit tool error", "an error result must show the actual tool error");
  ready.receive(initializeResult("zh-CN"));
  assert.equal(ready.rendered.length, 3, "repeated initialization cannot overwrite the initialized locale or rerender task data");
  checkTelemetry(ready, nextSnapshot);
  console.log("MCP App bridge contract test passed.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
