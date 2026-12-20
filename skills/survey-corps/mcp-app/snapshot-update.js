"use strict";

async (viewId, change, currentSnapshot, validateSnapshot) => {
  if (typeof viewId !== "string" || !viewId.trim()) throw new TypeError("viewId must be a non-empty string");
  if (typeof change !== "function") throw new TypeError("change must be a function");
  if (typeof validateSnapshot !== "function") throw new TypeError("The current snapshot schema validator is required");

  const isFullSnapshot = snapshot => snapshot?.view_id === viewId && validateSnapshot(snapshot);

  const isAbsoluteLocalDirectory = value => {
    if (typeof value !== "string" || !value || /\p{Cc}/u.test(value)) return false;
    const local = value.replaceAll("\\", "/");
    const absolute = /^[a-z]:\//i.test(local) || local.startsWith("/") && !local.startsWith("//");
    return absolute && !local.split("/").includes("..");
  };

  if (!isFullSnapshot(currentSnapshot)) throw new TypeError("A full authoritative snapshot is required for this viewId");
  const snapshot = JSON.parse(JSON.stringify(currentSnapshot));
  change(snapshot);
  if (!isFullSnapshot(snapshot)) {
    throw new TypeError("The change must preserve a full snapshot for this viewId");
  }

  const work = snapshot.work_unit;
  const projectRoot = work.project_root;
  if (projectRoot !== undefined) {
    if (!isAbsoluteLocalDirectory(projectRoot)) throw new TypeError("work_unit.project_root must be an absolute local directory path");
    const git = await tools.exec_command({
      cmd: "git rev-parse --show-toplevel --abbrev-ref HEAD",
      workdir: projectRoot,
      login: false,
      max_output_tokens: 512,
    });
    if (git.exit_code !== 0) throw new Error("Unable to read Git metadata from work_unit.project_root");
    const lines = git.output.trim().split(/\r?\n/);
    const repositoryRoot = lines[0]?.trim();
    const head = lines[1]?.trim();
    const repository = repositoryRoot?.split(/[\\/]/).filter(Boolean).at(-1);
    if (!repository) throw new Error("Git metadata did not contain a repository name");
    work.git = { repository, ...(head && head !== "HEAD" ? { branch: head } : {}) };
  }

  const directory = load("sc-telemetry-workdir");
  if (!isAbsoluteLocalDirectory(directory)) throw new TypeError("sc-telemetry-workdir must be set to an absolute local directory path");
  const sample = await tools.exec_command({
    cmd: "node --no-warnings ./collect-telemetry.js",
    workdir: directory,
    login: false,
    max_output_tokens: 1024,
  });
  if (sample.exit_code !== 0) throw new Error("Unable to collect telemetry from the current Skill directory");
  const telemetry = JSON.parse(sample.output);
  if (!telemetry || typeof telemetry !== "object" || Array.isArray(telemetry)) throw new TypeError("Telemetry collector must return an object");
  work.telemetry = telemetry;
  if (!validateSnapshot(snapshot)) {
    const error = validateSnapshot.errors?.[0];
    throw new TypeError("Telemetry collector output must satisfy the current snapshot schema" + (error ? `: ${error.instancePath} ${error.message}` : ""));
  }

  const now = Date.now(), cutoff = now - 3600000;
  const expired = time => Number.isSafeInteger(time) && (time < cutoff || time > now);
  if (expired(telemetry.context?.observed_at_ms)) delete telemetry.context;
  if (expired(telemetry.final_disconnect_at_ms)) delete telemetry.final_disconnect_at_ms;
  if (telemetry.request_samples) {
    telemetry.request_samples = telemetry.request_samples.filter(sample => !expired(sample.observed_at_ms));
    if (!telemetry.request_samples.length) delete telemetry.request_samples;
  }
  if (!Object.keys(telemetry).length) delete work.telemetry;

  const result = await tools.mcp__survey_corps_task_view__show_sc_task_view({ snapshot });
  for (const item of result.content) if (item.type === "text") text(item.text);
  if (result.isError) throw new Error("视图更新失败，停止交接；实际错误见工具返回。");
  const accepted = result.structuredContent?.snapshot;
  if (!isFullSnapshot(accepted) || accepted.work_unit.work_unit_id !== work.work_unit_id || accepted.work_unit.reference_version !== work.reference_version) {
    throw new Error("服务器未返回同一工作单元和基线的完整快照，停止交接。");
  }
};
