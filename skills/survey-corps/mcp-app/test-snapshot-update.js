"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

async function main() {
  const skillPath = path.join(__dirname, "..", "SKILL.md");
  const skill = fs.readFileSync(skillPath, "utf8");
  const helperPath = path.join(__dirname, "snapshot-update.js");
  const helperSource = fs.readFileSync(helperPath, "utf8");
  assert.match(skill, /snapshot-update\.js/);
  assert.doesNotMatch(skill, /\{\} 仅恢复服务端|fallbackDirectory|existingTelemetry\.request_samples/);

  const saved = new Map(), calls = [], gitCalls = [], telemetryCalls = [], output = [];
  let mode = "ok", gitMode = "ok", telemetryMode = "ok", branch = "codex/snapshot-update-test";
  let collectedTelemetry = {}, observedNow = Date.now();
  const copy = value => JSON.parse(JSON.stringify(value));
  const sourceDirectory = path.resolve(__dirname);
  const context = vm.createContext({
    store: (key, value) => saved.set(key, copy(value)),
    load: key => saved.get(key),
    text: value => output.push(value),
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
        if (gitMode === "throw") throw new Error("git unavailable");
        return gitMode === "error"
          ? { exit_code: 128, output: "not a git repository" }
          : { exit_code: 0, output: "D:/workspace/kyojin\n" + branch + "\n" };
      },
      mcp__survey_corps_task_view__show_sc_task_view: async ({ snapshot }) => {
        calls.push(copy(snapshot));
        if (mode === "throw") throw new Error("transport failed");
        if (mode === "error") return { isError: true, content: [{ type: "text", text: "rejected" }] };
        const accepted = copy(snapshot);
        if (mode === "mismatch") accepted.view_id = "other";
        return { content: [{ type: "text", text: "updated" }], structuredContent: { snapshot: accepted } };
      },
    },
  });
  const update = vm.runInContext(helperSource, context);
  saved.set("sc-telemetry-workdir", sourceDirectory);
  collectedTelemetry = {
    context: { input_tokens: 82, window_tokens: 100, observed_at_ms: observedNow - 1000 },
    request_samples: Array.from({ length: 10 }, (_, index) => ({ observed_at_ms: observedNow - 2000 + index, retried: false })),
    request_events: [{ kind: "final_disconnect", observed_at_ms: observedNow - 500 }],
  };
  const initial = {
    view_id: "A", state: "dev_in_progress",
    work_unit: { work_unit_id: "A", target: "change", roles: ["dev"], reference_version: "v1", project_root: "D:/project/root", git: { repository: "stale", branch: "main" }, telemetry: { context: { input_tokens: 1, window_tokens: 100, observed_at_ms: observedNow - 1 }, request_samples: [{ observed_at_ms: observedNow - 1, retried: true }] } },
    role_details: { dev: { status: "running", file_activity: { current: "D:/work/a.js" } } }, handoffs: [{ handoff_id: "history" }],
  };
  const original = copy(initial);
  await update("A", () => {}, initial);
  assert.equal(telemetryCalls[0].workdir, sourceDirectory, "collector reads only the explicitly supplied Skill directory");
  assert.equal(gitCalls[0].workdir, initial.work_unit.project_root, "Git reads only the explicit project root");
  assert.deepEqual(calls[0].work_unit.telemetry.context, collectedTelemetry.context);
  assert.equal(calls[0].work_unit.telemetry.request_samples.length, 10);
  assert.equal(Object.hasOwn(calls[0].work_unit.telemetry, "request_events"), false, "legacy event data must not be used as a fallback");
  assert.deepEqual(calls[0].work_unit.git, { repository: "kyojin", branch });
  assert.deepEqual(initial, original, "the caller's snapshot must remain unchanged");
  assert.deepEqual(saved.get("sc-snapshot:A"), calls[0]);
  assert.deepEqual(output, ["updated"]);

  await update("A", () => {});
  assert.equal(calls.length, 1, "same-view no-ops may use the same-view accepted cache for deduplication");
  await update("A", value => { value.role_details.dev.file_activity.current = "D:/work/b.js"; value.role_details.dev.summary = "changed"; });
  assert.equal(calls.length, 2, "one action sends its changes together");
  assert.deepEqual(calls[1].handoffs, initial.handoffs, "full current history remains in the snapshot");

  const other = copy(initial); other.view_id = "B"; other.work_unit.work_unit_id = "B";
  await update("B", () => {}, other);
  const countBeforeReturn = calls.length;
  await update("A", value => { value.role_details.dev.summary = "A is current"; });
  assert.equal(calls.length, countBeforeReturn + 1, "same-view cache can support an explicit update after switching views");
  await update("A", () => {}, saved.get("sc-snapshot:A"));
  assert.equal(calls.length, countBeforeReturn + 2, "an explicitly supplied full snapshot forces a send");

  const failureCount = calls.length;
  await assert.rejects(update("missing", () => {}), /full authoritative snapshot/);
  await assert.rejects(update("wrong", () => {}, initial), /full authoritative snapshot/);
  assert.equal(calls.length, failureCount, "missing or mismatched snapshots fail before calling the tool");

  for (const failure of ["error", "mismatch", "throw"]) {
    mode = failure;
    const before = copy(saved.get("sc-snapshot:A"));
    await assert.rejects(update("A", value => { value.role_details.dev.summary = "unaccepted"; }));
    assert.deepEqual(saved.get("sc-snapshot:A"), before, "failed updates preserve the last accepted cache");
    assert.equal(saved.get("sc-current-view"), null, "failure invalidates no-op suppression");
    mode = "ok";
    await update("A", () => {});
  }

  gitMode = "error";
  const failedGitCount = gitCalls.length;
  await update("A", value => { value.work_unit.git = { repository: "old", branch: "old" }; value.role_details.dev.summary = "Git unavailable"; });
  assert.equal(gitCalls.length, failedGitCount + 1, "a failed project Git read is not retried elsewhere");
  assert.equal(Object.hasOwn(calls.at(-1).work_unit, "git"), false, "failed Git data is omitted");
  gitMode = "ok";
  await update("A", value => { value.work_unit.project_root = "relative/path"; value.role_details.dev.summary = "invalid root"; });
  assert.equal(gitCalls.at(-1).workdir, "D:/project/root", "an invalid project root does not trigger an alternate-directory read");
  assert.equal(Object.hasOwn(calls.at(-1).work_unit, "git"), false);

  telemetryMode = "ok"; collectedTelemetry = {};
  await update("A", value => { value.role_details.dev.summary = "no new observations"; });
  assert.equal(Object.hasOwn(calls.at(-1).work_unit, "telemetry"), false, "empty samples remove prior telemetry rather than retaining it");
  telemetryMode = "throw";
  await update("A", value => { value.role_details.dev.summary = "collector failed"; });
  assert.equal(Object.hasOwn(calls.at(-1).work_unit, "telemetry"), false, "collector failure omits telemetry");
  telemetryMode = "ok"; collectedTelemetry = { context_invalidated: true, context: { input_tokens: 50, window_tokens: 100, observed_at_ms: observedNow - 1000 } };
  await update("A", value => { value.role_details.dev.summary = "context compacted"; });
  assert.equal(Object.hasOwn(calls.at(-1).work_unit, "telemetry"), false, "compaction does not reuse old observations");

  saved.delete("sc-telemetry-workdir");
  const beforeTelemetryCalls = telemetryCalls.length;
  await update("A", value => { value.role_details.dev.summary = "collector path absent"; });
  assert.equal(telemetryCalls.length, beforeTelemetryCalls, "an absent collector path is not searched elsewhere");
  assert.equal(Object.hasOwn(calls.at(-1).work_unit, "telemetry"), false);

  console.log("Snapshot update helper passed: explicit snapshots, same-view updates, no-op deduplication, and no fallback data.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
