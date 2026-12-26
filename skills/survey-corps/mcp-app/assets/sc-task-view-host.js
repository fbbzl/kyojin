"use strict";
(() => {
  const systemLocale = __SC_SYSTEM_LOCALE__;
  const root = document.getElementById("sc-task-view-root");
  const loading = document.getElementById("sc-task-view-loading");
  const parentWindow = window.parent;
  const render = window.renderSurveyCorpsTaskView;
  if (!root || !loading || typeof render !== "function") throw new Error("Task view host markup or renderer is missing");

  let locale;
  try {
    locale = render.resolveLocale(systemLocale);
  } catch (error) {
    showError(error);
    return;
  }
  document.documentElement.lang = locale;
  loading.textContent = locale === "zh-CN" ? "正在加载任务视图…" : "Loading task view...";
  let ready = false;

  function showError(error) {
    loading.textContent = error instanceof Error ? error.message : String(error);
    loading.hidden = false;
    root.hidden = true;
  }

  function displaySnapshot(snapshot, meta) {
    const key = "survey-corps/telemetry";
    // Only legacy results without the server field may use inline observations.
    if (!Object.hasOwn(meta ?? {}, key)) return snapshot;
    const telemetry = meta[key];
    const work = { ...snapshot.work_unit };
    if (telemetry && typeof telemetry === "object" && !Array.isArray(telemetry) && Object.keys(telemetry).length) work.telemetry = telemetry;
    else delete work.telemetry;
    return { ...snapshot, work_unit: work };
  }

  function renderSnapshot(snapshot, meta) {
    render(root, displaySnapshot(snapshot, meta), { systemLocale });
    document.documentElement.lang = root.lang;
    root.hidden = false;
    loading.hidden = true;
  }

  window.addEventListener("message", event => {
    if (event.source !== parentWindow) return;
    const message = event.data;
    if (!message || message.jsonrpc !== "2.0") return;
    if (message.id === "sc-ui-init") {
      if (ready) return;
      if (message.error) return showError(new Error(message.error.message));
      if (!message.result || typeof message.result !== "object" || Array.isArray(message.result)) return showError(new Error("Task view initialization response is missing"));
      ready = true;
      parentWindow.postMessage({ jsonrpc: "2.0", method: "ui/notifications/initialized" }, "*");
      return;
    }
    if (message.method !== "ui/notifications/tool-result") return;
    if (!ready) return showError(new Error("Task view result arrived before initialization"));
    const result = message.params;
    try {
      if (!result || typeof result !== "object" || Array.isArray(result)) throw new TypeError("Task view tool result is missing");
      if (result.isError === true) {
        const detail = Array.isArray(result.content) ? result.content.filter(item => item?.type === "text").map(item => item.text).join("\n") : "";
        throw new Error(detail || "Task view tool call failed");
      }
      const snapshot = result.structuredContent?.snapshot;
      if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) throw new TypeError("Task view result requires a snapshot object");
      renderSnapshot(snapshot, result._meta);
    } catch (error) {
      showError(error);
    }
  });

  parentWindow.postMessage({
    jsonrpc: "2.0",
    id: "sc-ui-init",
    method: "ui/initialize",
    params: { protocolVersion: "2026-01-26", appInfo: { name: "survey-corps-task-view", version: "0.1.5" }, appCapabilities: {} },
  }, "*");
})();
