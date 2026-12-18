"use strict";

async (viewId, change, initialSnapshot) => {
  if (typeof viewId !== "string" || !viewId.trim()) throw new TypeError("viewId must be a non-empty string");
  if (typeof change !== "function") throw new TypeError("change must be a function");

  const isFullSnapshot = snapshot => {
    const work = snapshot?.work_unit;
    return snapshot?.view_id === viewId && typeof snapshot.state === "string" && !!work && typeof work === "object" &&
      !Array.isArray(work) && ["work_unit_id", "target", "reference_version"].every(field => typeof work[field] === "string" && work[field].trim()) &&
      Array.isArray(work.roles) && work.roles.every(role => ["req", "dev", "cr", "qa"].includes(role)) && new Set(work.roles).size === work.roles.length;
  };

  const isAbsoluteLocalDirectory = value => {
    if (typeof value !== "string" || !value || /\p{Cc}/u.test(value)) return false;
    const local = value.replaceAll("\\", "/");
    const absolute = /^[A-Za-z]:\//i.test(local) || local.startsWith("/") && !local.startsWith("//");
    return absolute && !local.startsWith("//") && !local.split("/").includes("..");
  };

  const key = "sc-snapshot:" + viewId;
  const isInitial = initialSnapshot !== undefined;
  const source = isInitial ? initialSnapshot : load(key);
  if (!isFullSnapshot(source)) {
    throw new TypeError("A full authoritative snapshot for this viewId is required");
  }

  const before = JSON.stringify(source), snapshot = JSON.parse(before);
  change(snapshot);
  if (!isFullSnapshot(snapshot)) {
    throw new TypeError("The change must preserve a full snapshot for this viewId");
  }

  const work = snapshot.work_unit;
  const projectRoot = work.project_root;
  if (isAbsoluteLocalDirectory(projectRoot)) {
    try {
      const git = await tools.exec_command({
        cmd: "git rev-parse --show-toplevel --abbrev-ref HEAD",
        workdir: projectRoot,
        login: false,
        max_output_tokens: 512,
      });
      if (git.exit_code === 0) {
        const [repositoryRoot, head] = git.output.trim().split(/\r?\n/);
        const repository = repositoryRoot.split(/[\\/]/).filter(Boolean).at(-1);
        const branch = head !== "HEAD" ? head.trim() : "";
        if (repository || branch) work.git = { ...(repository ? { repository } : {}), ...(branch ? { branch } : {}) };
        else delete work.git;
      } else delete work.git;
    } catch {
      delete work.git;
    }
  } else delete work.git;

  const directory = load("sc-telemetry-workdir");
  if (isAbsoluteLocalDirectory(directory)) {
    let telemetry = {};
    try {
      const sample = await tools.exec_command({
        cmd: "node --no-warnings ./collect-telemetry.js",
        workdir: directory,
        login: false,
        max_output_tokens: 1024,
      });
      if (sample.exit_code === 0) {
        const collected = JSON.parse(sample.output);
        if (collected && typeof collected === "object" && !Array.isArray(collected)) telemetry = collected;
      }
    } catch {
      telemetry = {};
    }

    const now = Date.now(), cutoff = now - 3600000;
    const freshTime = value => Number.isSafeInteger(value) && value >= cutoff && value <= now;
    const context = telemetry.context;
    const requestSamples = Array.isArray(telemetry.request_samples)
      ? telemetry.request_samples.filter(sample => freshTime(sample?.observed_at_ms) && typeof sample.retried === "boolean")
        .sort((first, second) => first.observed_at_ms - second.observed_at_ms).slice(-10)
      : [];
    const disconnect = telemetry.final_disconnect_at_ms;
    const currentTelemetry = {
      ...(telemetry.context_invalidated !== true && context && freshTime(context.observed_at_ms) && Number.isSafeInteger(context.input_tokens) &&
        Number.isSafeInteger(context.window_tokens) && context.input_tokens >= 0 && context.window_tokens > 0 &&
        context.input_tokens <= context.window_tokens
        ? { context: { input_tokens: context.input_tokens, window_tokens: context.window_tokens, observed_at_ms: context.observed_at_ms } }
        : {}),
      ...(requestSamples.length ? { request_samples: requestSamples } : {}),
      ...(freshTime(disconnect) ? { final_disconnect_at_ms: disconnect } : {}),
    };
    if (Object.keys(currentTelemetry).length) work.telemetry = currentTelemetry;
    else delete work.telemetry;
  } else delete work.telemetry;

  if (!isInitial && load("sc-current-view") === viewId && JSON.stringify(snapshot) === before) return;

  store("sc-current-view", null);
  const result = await tools.mcp__survey_corps_task_view__show_sc_task_view({ snapshot });
  for (const item of result.content) if (item.type === "text") text(item.text);
  if (result.isError) throw new Error("视图更新失败，停止交接；实际错误见工具返回。");
  const accepted = result.structuredContent?.snapshot;
  if (!isFullSnapshot(accepted)) throw new Error("服务器未返回同一工作单元的完整快照；停止交接。");
  store(key, accepted);
  store("sc-current-view", viewId);
};
