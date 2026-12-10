"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

async function main() {
  const skillPath = path.join(__dirname, "..", "SKILL.md");
  if (!fs.existsSync(skillPath)) {
    assert.ok(!fs.existsSync(path.resolve(__dirname, "../../..", ".agents/plugins/marketplace.json")), "source Skill is missing");
    console.log("Snapshot helper test skipped outside the source tree.");
    return;
  }
  const skill = fs.readFileSync(skillPath, "utf8"), fence = String.fromCharCode(96).repeat(3);
  const example = skill.split("### 快照更新与输出")[1].split(fence + "javascript")[1].split(fence)[0];
  const saved = new Map(), calls = [], gitCalls = [], output = [];
  let mode = "ok", gitMode = "ok", branch = "codex/snapshot-update-test";
  let telemetryMode = "ok", collectedTelemetry = {}, observedNow = Date.now();
  const telemetryCalls = [];
  const copy = value => JSON.parse(JSON.stringify(value));
  const context = vm.createContext({
    store: (key, value) => saved.set(key, copy(value)), load: key => saved.get(key), text: value => output.push(value),
    Date: { now: () => observedNow },
    tools: {
      exec_command: async args => {
        if (args.cmd === "node --no-warnings ./collect-telemetry.js") {
          telemetryCalls.push({ ...args });
          if (telemetryMode === "throw") throw new Error("collector unavailable");
          return telemetryMode === "error"
            ? { exit_code: 1, output: "collector unavailable" }
            : { exit_code: 0, output: JSON.stringify(collectedTelemetry) };
        }
        if (args.cmd !== "git rev-parse --show-toplevel --abbrev-ref HEAD") throw new Error("unexpected command");
        gitCalls.push({ ...args });
        if (gitMode === "throw" || (gitMode === "project-throw" && args.workdir)) throw new Error("git unavailable");
        return gitMode === "error" || (gitMode === "project-error" && args.workdir)
          ? { exit_code: 128, output: "not a git repository" }
          : { exit_code: 0, output: "D:/workspace/kyojin\n" + branch + "\n" };
      },
      mcp__survey_corps_task_view__show_sc_task_view: async ({ snapshot }) => {
        calls.push(copy(snapshot));
        if (mode === "throw") throw new Error("transport failed");
        if (mode === "error") return { isError: true, content: [{ type: "text", text: "rejected" }] };
        const accepted = copy(snapshot);
        accepted.work_unit.metrics = { elapsed_ms: calls.length };
        if (mode === "mismatch") accepted.view_id = "other";
        return { content: [{ type: "text", text: "updated" }], structuredContent: { snapshot: accepted } };
      },
    },
  });
  vm.runInContext(example.slice(0, example.indexOf("// 后续调用")), context);
  const update = vm.runInContext("eval(load('sc-update'))", context);
  collectedTelemetry = {
    context: { input_tokens: 82, window_tokens: 100, observed_at_ms: observedNow - 1000 },
    request_samples: Array.from({ length: 10 }, (_, index) => ({ observed_at_ms: observedNow - 2000 + index, retried: false })),
  };
  const originalContext = copy(collectedTelemetry.context);
  const initial = { view_id: "A", state: "dev_in_progress", work_unit: { roles: ["dev"], project_root: "D:/project/root", git: { repository: "kyojin", branch: "main" } }, role_details: { dev: { status: "running", file_activity: { current: "D:/work/a.js" } } }, handoffs: [{ handoff_id: "history" }] };
  const original = copy(initial);
  await update("A", () => {}, initial);
  assert.equal(telemetryCalls[0].workdir, "D:/project/root/skills/survey-corps/mcp-app", "the helper must locate the repository collector when its directory cache is missing");
  assert.equal(saved.get("sc-telemetry-workdir"), telemetryCalls[0].workdir, "a successful fallback collector path must be cached");
  assert.deepEqual(calls[0].work_unit.telemetry.context, collectedTelemetry.context, "the helper must include a fresh context observation");
  assert.equal(calls[0].work_unit.telemetry.request_samples.length, 10, "the helper must include fresh request samples");
  assert.deepEqual(calls[0].work_unit.git, { repository: "kyojin", branch: "codex/snapshot-update-test" }, "the helper must replace stale Git metadata from command output");
  assert.equal(gitCalls[0].workdir, initial.work_unit.project_root, "the helper must read Git from an explicitly configured project root");
  for (let i = 0; i < 4; i++) await update("A", () => {});
  assert.equal(calls.length, 1, "same-view no-ops must not call the MCP tool");
  assert.deepEqual(output, ["updated"], "no-ops must produce neither confirmations nor snapshot output");
  assert.deepEqual(initial, original, "the caller's initial snapshot must remain unchanged");
  await update("A", value => { value.role_details.dev.file_activity.current = "D:/work/b.js"; value.role_details.dev.summary = "changed"; });
  assert.equal(calls.length, 2, "one action must send its changed fields together");
  assert.deepEqual(calls[1].work_unit.git, calls[0].work_unit.git, "Git metadata must survive full snapshot updates");
  assert.deepEqual(calls[1].handoffs, initial.handoffs, "full history must survive updates");
  assert.equal(calls[1].work_unit.metrics.elapsed_ms, 1, "updates must use the server-accepted cache");
  await update("A", value => { value.state = "needs_user_confirm"; value.role_details.dev.status = "needs_user_confirm"; });
  assert.equal(calls.length, 3, "state transitions must not be skipped");
  const other = { ...copy(initial), view_id: "B" };
  await update("B", () => {}, other);
  await update("A", () => {});
  assert.equal(calls.length, 5, "returning to a cached view must still show that view");
  await update("A", () => {}, saved.get("sc-snapshot:A"));
  assert.equal(calls.length, 6, "explicit restore or server restart must allow a forced send");
  for (const failure of ["error", "mismatch", "throw"]) {
    mode = failure;
    const before = copy(saved.get("sc-snapshot:A")), count = calls.length;
    await assert.rejects(update("A", value => { value.role_details.dev.summary = "unaccepted"; }));
    assert.deepEqual(saved.get("sc-snapshot:A"), before, "failed updates must not overwrite accepted state");
    assert.equal(saved.get("sc-current-view"), null, "failure must invalidate no-op suppression");
    mode = "ok";
    await update("A", () => {});
    assert.equal(calls.length, count + 2, "a retry must send even unchanged cached state");
  }
  const count = calls.length;
  await assert.rejects(update("missing", () => {}));
  await assert.rejects(update("wrong", () => {}, initial));
  assert.equal(calls.length, count, "missing or mismatched caches must fail before calling the tool");
  branch = "codex/branch-only-change";
  await update("A", () => {});
  assert.equal(calls.length, count + 1, "a branch-only change must send a snapshot update");
  assert.equal(calls.at(-1).work_unit.git.branch, branch);
  gitMode = "project-error";
  const fallbackGitCallCount = gitCalls.length;
  await update("A", value => { value.role_details.dev.summary = "fallback to session directory"; });
  assert.equal(gitCalls.length, fallbackGitCallCount + 2, "a failed project-root Git read must retry in the session directory");
  assert.equal(gitCalls.at(-2).workdir, initial.work_unit.project_root);
  assert.equal(Object.hasOwn(gitCalls.at(-1), "workdir"), false, "the Git retry must use the session working directory");
  assert.equal(calls.at(-1).work_unit.git.branch, branch, "the fallback read must populate the current branch");
  for (const failure of ["error", "throw"]) {
    gitMode = failure;
    const failedReadCount = gitCalls.length;
    await update("A", value => { value.work_unit.git = { repository: "stale", branch: "old" }; value.role_details.dev.summary = "git failed: " + failure; });
    assert.equal(gitCalls.length, failedReadCount + 2, "a failed project-root and session Git read must both be observed");
    assert.equal(Object.hasOwn(calls.at(-1).work_unit, "git"), false, "a failed Git command must clear stale metadata");
  }
  telemetryMode = "ok";
  collectedTelemetry = {};
  await update("A", value => { value.role_details.dev.summary = "empty telemetry sample"; });
  assert.deepEqual(calls.at(-1).work_unit.telemetry.context, originalContext, "an empty telemetry collection must retain a still-fresh context observation");
  assert.equal(calls.at(-1).work_unit.telemetry.request_samples.length, 10, "an empty collection must retain fresh request samples");
  telemetryMode = "throw";
  await update("A", value => { value.role_details.dev.summary = "failed telemetry sample"; });
  assert.equal(calls.at(-1).work_unit.telemetry.request_samples.length, 10, "collector failure must retain fresh request samples");
  telemetryMode = "ok";
  collectedTelemetry = { context_invalidated: true };
  await update("A", value => { value.role_details.dev.summary = "compacted context"; });
  assert.equal(Object.hasOwn(calls.at(-1).work_unit.telemetry, "context"), false, "compaction must clear the previous context observation");
  assert.equal(Object.hasOwn(calls.at(-1).work_unit.telemetry, "context_invalidated"), false, "the internal compaction marker must not reach the snapshot");
  assert.equal(calls.at(-1).work_unit.telemetry.request_samples.length, 10, "context compaction must retain fresh request samples");
  observedNow += 3600001;
  collectedTelemetry = {};
  await update("A", value => { value.role_details.dev.summary = "expired telemetry"; });
  assert.equal(Object.hasOwn(calls.at(-1).work_unit, "telemetry"), false, "an empty collection must remove telemetry after all observations expire");
  const noData = copy(initial);
  noData.view_id = "C";
  telemetryMode = "ok";
  await update("C", () => {}, noData);
  assert.equal(Object.hasOwn(calls.at(-1).work_unit, "telemetry"), false, "the first empty collection must leave telemetry absent");
  const unavailableCutoff = observedNow - 3600001, freshSample = { observed_at_ms: observedNow - 1000, retried: true };
  for (const [id, projectRoot, context] of [
    ["D", undefined, { input_tokens: 40, window_tokens: 100, observed_at_ms: unavailableCutoff }],
    ["E", "relative/project", { input_tokens: 41, window_tokens: 100, observed_at_ms: observedNow - 1000 }],
  ]) {
    saved.delete("sc-telemetry-workdir");
    const unavailable = { ...copy(initial), view_id: id, work_unit: { ...copy(initial.work_unit), project_root: projectRoot, telemetry: { context, request_samples: [{ observed_at_ms: unavailableCutoff, retried: false }, freshSample] } } };
    const beforeTelemetryCalls = telemetryCalls.length;
    await update(id, () => {}, unavailable);
    const cleaned = calls.at(-1).work_unit.telemetry;
    assert.equal(telemetryCalls.length, beforeTelemetryCalls, id + " must not try collecting without a usable collector directory");
    assert.equal(saved.has("sc-telemetry-workdir"), false, id + " must leave the absent collector cache uninitialized");
    assert.deepEqual(cleaned.request_samples, [freshSample], id + " must remove expired samples and preserve fresh ones");
    if (id === "D") assert.equal(Object.hasOwn(cleaned, "context"), false, "an expired context must be removed when the collector path is absent");
    else assert.deepEqual(cleaned.context, context, "a fresh context must be retained when project_root is invalid");
  }
  console.log("Snapshot helper regression passed: no-op, full updates, switching, force, cache and failure handling.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
