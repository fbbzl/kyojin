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
  const copy = value => JSON.parse(JSON.stringify(value));
  const context = vm.createContext({
    store: (key, value) => saved.set(key, copy(value)), load: key => saved.get(key), text: value => output.push(value),
    tools: {
      exec_command: async args => {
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
  const initial = { view_id: "A", state: "dev_in_progress", work_unit: { roles: ["dev"], project_root: "D:/project/root", git: { repository: "kyojin", branch: "main" } }, role_details: { dev: { status: "running", file_activity: { current: "D:/work/a.js" } } }, handoffs: [{ handoff_id: "history" }] };
  const original = copy(initial);
  await update("A", () => {}, initial);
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
  console.log("Snapshot helper regression passed: no-op, full updates, switching, force, cache and failure handling.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
