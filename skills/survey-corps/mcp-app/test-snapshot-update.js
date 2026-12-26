"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const validateSnapshot = require("./snapshot-validator");

async function main() {
  const taskViewPath = path.join(__dirname, "..", "TASK-VIEW.md");
  const taskView = fs.readFileSync(taskViewPath, "utf8");
  const helperPath = path.join(__dirname, "snapshot-update.js");
  const helperSource = fs.readFileSync(helperPath, "utf8");
  assert.match(taskView, /snapshot-update\.js/);
  assert.doesNotMatch(taskView, /\{\} 仅恢复服务端|fallbackDirectory|existingTelemetry\.request_samples/);

  const calls = [], gitCalls = [], output = [];
  let mode = "ok", gitMode = "ok";
  const branch = "codex/snapshot-update-test", observedNow = Date.now();
  const copy = value => JSON.parse(JSON.stringify(value));
  const context = vm.createContext({
    text: value => output.push(value),
    tools: {
      exec_command: async args => {
        assert.equal(args.cmd, "git rev-parse --show-toplevel --abbrev-ref HEAD", "the helper must not run the telemetry collector");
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
        if (mode === "wrong-unit") accepted.work_unit.work_unit_id = "other";
        if (mode === "wrong-version") accepted.work_unit.reference_version = "other";
        return { content: [{ type: "text", text: "updated" }], structuredContent: { snapshot: accepted } };
      },
    },
  });
  const updater = vm.runInContext(helperSource, context);
  const update = (viewId, change, snapshot) => updater(viewId, change, snapshot, validateSnapshot);
  const initial = {
    view_id: "A", state: "dev_in_progress",
    work_unit: { work_unit_id: "A", target: "change", task_type: "功能开发", roles: ["dev"], reference_version: "v1", project_root: "D:/project/root", git: { repository: "stale", branch: "main" }, telemetry: { context: { input_tokens: 1, window_tokens: 100, observed_at_ms: observedNow - 1 }, request_samples: [{ observed_at_ms: observedNow - 1, retried: true }] } },
    role_details: { dev: { status: "running", file_activity: { current: "D:/work/a.js" } } }, handoffs: [{ handoff_id: "history", work_unit_id: "A", reference_version: "v1", from: "req", to: "dev", state: "planned", handoff_result: "accepted" }],
  };
  const original = copy(initial);
  await update("A", () => {}, initial);
  assert.equal(gitCalls.length, 1, "only Git metadata requires a command");
  assert.equal(gitCalls[0].workdir, initial.work_unit.project_root, "Git reads only the explicit project root");
  assert.equal(Object.hasOwn(calls[0].work_unit, "telemetry"), false, "legacy observations must not be sent to MCP");
  assert.deepEqual(calls[0].work_unit.git, { repository: "kyojin", branch });
  assert.deepEqual(initial, original, "the caller's snapshot must remain unchanged");
  assert.deepEqual(output, ["updated"]);

  await assert.rejects(update("A", () => {}), /full authoritative snapshot is required/, "an omitted snapshot must not restore the cached view");
  const current = copy(calls[0]);
  current.role_details.dev.summary = "new authoritative snapshot";
  await update("A", () => {}, current);
  assert.deepEqual(calls[1], current, "same-view updates must send the supplied snapshot even with an empty change callback");
  await update("A", value => { value.role_details.dev.file_activity.current = "D:/work/b.js"; value.role_details.dev.summary = "changed"; }, current);
  assert.equal(calls.length, 3, "one action sends its changes together");
  assert.deepEqual(calls[2].handoffs, initial.handoffs, "full current history remains in the snapshot");

  const withoutRoot = copy(current);
  delete withoutRoot.work_unit.project_root;
  withoutRoot.work_unit.git = { repository: "caller", branch: "explicit" };
  const beforeNoRoot = gitCalls.length;
  await update("A", value => { value.work_unit.telemetry = copy(initial.work_unit.telemetry); }, withoutRoot);
  assert.equal(gitCalls.length, beforeNoRoot, "without a project root no commands are needed");
  assert.equal(Object.hasOwn(calls.at(-1).work_unit, "telemetry"), false, "the change callback cannot supply display observations");
  assert.deepEqual(calls.at(-1).work_unit.git, withoutRoot.work_unit.git, "without project_root the helper preserves caller-provided Git data");

  const failureCount = calls.length;
  for (const [name, mutate] of [
    ["Git metadata", value => { value.work_unit.git.extra = true; }],
    ["telemetry", value => { value.work_unit.telemetry.extra = true; }],
  ]) {
    const invalid = copy(initial), gitCount = gitCalls.length;
    mutate(invalid);
    await assert.rejects(update("A", () => {}, invalid), /full authoritative snapshot/, `${name} must satisfy the current snapshot schema before updating`);
    assert.equal(gitCalls.length, gitCount, `${name} schema errors must stop before reading Git`);
    assert.equal(calls.length, failureCount, `${name} schema errors must stop before rendering`);
  }
  await assert.rejects(update("wrong", () => {}, initial), /full authoritative snapshot/);
  const incomplete = copy(initial);
  delete incomplete.work_unit.task_type;
  await assert.rejects(update("A", () => {}, incomplete), /full authoritative snapshot/);
  await assert.rejects(update("A", value => { delete value.work_unit.task_type; }, initial), /preserve a full snapshot/);
  await assert.rejects(update("A", value => { delete value.role_details.dev.status; }, initial), /preserve a full snapshot/);
  assert.equal(calls.length, failureCount, "missing or mismatched snapshots fail before calling the tool");

  for (const failure of ["error", "mismatch", "wrong-unit", "wrong-version", "throw"]) {
    mode = failure;
    const count = calls.length;
    await assert.rejects(update("A", () => {}, current));
    assert.equal(calls.length, count + 1, "a failed update must not trigger a second render");
    await assert.rejects(update("A", () => {}), /full authoritative snapshot/);
    assert.equal(calls.length, count + 1, "no snapshot may be recovered after failure");
  }
  mode = "ok";

  gitMode = "error";
  const failedGitCount = gitCalls.length;
  const failedGitViewCount = calls.length;
  await assert.rejects(update("A", value => { value.work_unit.git = { repository: "old", branch: "old" }; value.role_details.dev.summary = "Git unavailable"; }, current), /Unable to read Git metadata/);
  assert.equal(gitCalls.length, failedGitCount + 1, "a failed project Git read is not retried elsewhere");
  assert.equal(calls.length, failedGitViewCount, "a failed project Git read must stop before rendering");
  gitMode = "throw";
  await assert.rejects(update("A", () => {}, current), /git unavailable|git metadata/);
  assert.equal(calls.length, failedGitViewCount, "a thrown project Git read must stop before rendering");
  gitMode = "ok";
  const invalidRootViewCount = calls.length;
  await assert.rejects(update("A", value => { value.work_unit.project_root = "relative/path"; value.role_details.dev.summary = "invalid root"; }, current), /absolute local directory/);
  assert.equal(calls.length, invalidRootViewCount, "an invalid project root must stop before rendering");

  console.log("Snapshot update helper passed: explicit snapshots, same-view updates and no fallback data.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
