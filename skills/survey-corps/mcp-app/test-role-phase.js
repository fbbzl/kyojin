"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { startServer } = require("./test-stdio-helper");

const template = require("./task-view-template").readTaskViewTemplate();
const script = template.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = { window: { addEventListener() {}, removeEventListener() {} } };
vm.runInNewContext(script.replace(/\}\)\(\);\s*$/, "window.serialUnits={roleStatus,roleStates,resolveActiveRole,roleNode,taskStatus,copyByLocale};})();"), context);
const { roleStatus, roleStates, resolveActiveRole, roleNode, taskStatus, copyByLocale } = context.window.serialUnits;
const roleStatusText = (value, locale = "zh-CN") => roleStatus(value, locale).label;

assert.equal(roleStatusText("running"), "进行中");
assert.equal(roleStatusText(" RUNNING "), "未知状态");
assert.equal(roleStatusText("waiting"), "未知状态");
const statuses = ["pending", "running", "passed", "blocked", "needs_user_confirm"];
assert.deepEqual(Object.keys(roleStates), statuses);
for (const [status, label] of Object.entries({pending:"待开始",running:"进行中",passed:"通过",blocked:"阻断",needs_user_confirm:"待用户确认"})) assert.equal(roleStatusText(status), label);
for (const status of ["completed", "failed", "preparing", "working", "active", "in_progress", "waiting_user", "skipped", "paused", "cancelled"]) assert.equal(roleStatusText(status), "未知状态");
assert.equal(roleStatusText(undefined), "状态未提供");
assert.equal(roleStatusText("running", "en"), "In progress");
assert.equal(roleStatusText(" RUNNING ", "en"), "Unknown status");
assert.equal(roleStatusText(undefined, "en"), "Status unavailable");
assert.doesNotMatch(template, /rolePhases|rolePhaseText/, "legacy role phase derivation must remain absent");
assert.match(template, /state=roleStatus\(detail\.status,locale\)/, "role wording must use the exact reported status and selected locale");

function roleElement(tagName) {
  return { tagName, children: [], dataset: {}, classList: { toggle() {} },
    get textContent() { return this.children.map(node => node.textContent).join(""); },
    set textContent(value) { this.children = [{ textContent: value }]; },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute() {} };
}
context.document = { createElement: roleElement };
for (const role of ["req", "dev", "cr", "qa"]) {
  for (const [status, label] of [["pending", "待开始"], ["running", "进行中"], ["passed", "通过"], ["blocked", "阻断"], ["needs_user_confirm", "待用户确认"], ["preparing", "未知状态"], [undefined, "状态未提供"]]) {
    const card = roleNode(role, { status }, null, null, "zh-CN", copyByLocale["zh-CN"]);
    const [name, progress] = card.children[0].children;
    const stateNode = progress.children.find(node => node.className?.includes("sc-task-view__role-state"));
    assert.equal(name.children[0].textContent, role.toUpperCase(), "role titles must retain their role names");
    assert.equal(stateNode.textContent, label, "role cards must render the reported role status without derived phase labels");
    assert.doesNotMatch(card.textContent, /预审中|测试准备中|等待审查通过|测试中/, "role cards must not invent phase labels");
  }
}
assert.equal(taskStatus({ state: "ready_for_qa", work_unit: { task_type: "功能开发" } }, "zh-CN", ["dev", "cr", "qa"], "qa").label, "功能开发 · 测试中", "the global task stage is distinct from each role's status");

const details = { dev: { status: "passed" }, cr: { status: "running" }, qa: { status: "pending" } };
assert.equal(resolveActiveRole(details, "ready_for_cr", ["dev", "cr", "qa"]), "cr");
details.qa = { status: "running" };
assert.equal(resolveActiveRole(details, "ready_for_cr", ["dev", "cr", "qa"]), null, "multiple active roles must not be highlighted");
details.qa = { status: "pending" };
details.cr = { status: "pending" };
details.dev = {};
assert.equal(resolveActiveRole(details, "dev_in_progress", ["dev", "cr", "qa"]), null, "task state must not infer an active role");
for (const status of ["pending", "running", "blocked", "needs_user_confirm", undefined]) {
  const gated = { dev: { status: "passed" }, cr: { status }, qa: { status: "running" } };
  const original = structuredClone(gated);
  assert.equal(resolveActiveRole(gated, "ready_for_qa", ["dev", "cr", "qa"]), null, "QA requires passed CR: " + String(status));
  assert.deepEqual(gated, original, "render gating must preserve authoritative role states");
}
const qaReady = { cr: { status: "passed" }, qa: { status: "running" } };
assert.equal(resolveActiveRole(qaReady, "ready_for_qa", ["cr", "qa"]), "qa");
assert.equal(resolveActiveRole({ qa: qaReady.qa }, "ready_for_qa", ["cr", "qa"]), null, "missing CR details must suppress QA");
assert.equal(resolveActiveRole(qaReady, "ready_for_qa", ["qa"]), null, "unselected passed CR must not authorize QA");
assert.equal(resolveActiveRole({ dev: {}, cr: { status: "passed" }, qa: { status: "running" } }, "ready_for_qa", ["dev", "cr", "qa"]), null, "missing prior role history must suppress the active-role highlight");

const accepted = {
  view_id: "serial-status-regression",
  state: "ready_for_cr",
  work_unit: { work_unit_id: "serial-status-regression", roles: ["dev", "cr", "qa"] },
  role_details: { dev: { status: "passed" }, cr: { status: "running", summary: "CR active" }, qa: { status: "pending" } },
};
const conflict = structuredClone(accepted);
conflict.role_details.qa.status = "running";

async function serverContract() {
  let requestId = 0;
  const pending = new Map();
  const session = startServer({ timeoutMs: 5000, onReply(reply) {
    const request = pending.get(reply.id);
    assert.ok(request, "unexpected stdio response");
    pending.delete(reply.id);
    request.resolve(reply);
  } });
  const request = (method, params) => {
    const id = ++requestId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      session.server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  };
  const call = args => request("tools/call", { name: "show_sc_task_view", arguments: args });
  try {
    const first = await call({ snapshot: accepted });
    assert.equal(first.error, undefined);
    const rejected = await call({ snapshot: conflict });
    assert.equal(rejected.error.code, -32602);
    assert.match(rejected.error.message, /only one active role/);
    const restored = await call({});
    const snapshot = restored.result.structuredContent.snapshot;
    assert.equal(snapshot.state, accepted.state);
    assert.equal(snapshot.role_details.cr.status, "running");
    assert.equal(snapshot.role_details.cr.summary, "CR active");
    assert.equal(snapshot.role_details.qa.status, "pending");
    const tools = await request("tools/list", {});
    const snapshotSchema = tools.result.tools[0].inputSchema.properties.snapshot;
    const schema = snapshotSchema.properties.role_details.properties;
    const invalidStatuses = [null, "", " RUNNING ", "RUNNING", "in-progress", "preparing", "working", "active", "started", "started_working", "completed", "waiting", "waiting_user", "failed", "paused", "cancelled", "skipped", 0, false, {}, []];
    assert.deepEqual(snapshotSchema.definitions.roleStatus.enum, statuses);
    for (const role of ["req", "dev", "cr", "qa"]) {
      assert.equal(schema[role].$ref, "#/definitions/roleDetail", role + " must reuse the role-detail definition");
      for (const status of invalidStatuses) {
        const input = { view_id: "strict-role-status", role_details: { [role]: { status } } };
        assert.equal((await call({ snapshot: input })).error.code, -32602, role + " " + JSON.stringify(status));
      }
      for (const status of statuses) assert.equal((await call({ snapshot: { view_id: "strict-role-status", role_details: { [role]: { status } } } })).error, undefined);
      assert.equal((await call({ snapshot: { view_id: "strict-role-status", role_details: { [role]: {} } } })).error, undefined);
    }
    await call({ snapshot: accepted });
    const illegalQa = ["pending", "running", "blocked", "needs_user_confirm", undefined].map(status => ({ ...structuredClone(accepted), role_details: { dev: { status: "passed" }, cr: { status }, qa: { status: "running", metrics: { elapsed_ms: 999999 } } } }));
    illegalQa.push({ ...structuredClone(accepted), role_details: { qa: { status: "running" } } });
    illegalQa.push({ ...structuredClone(accepted), view_id: "qa-without-selected-cr-array", work_unit: { roles: ["dev", "qa"] }, role_details: qaReady });
    illegalQa.push({ ...structuredClone(accepted), view_id: "qa-without-selected-cr-scalar", work_unit: { roles: " QA " }, role_details: qaReady });
    for (const input of illegalQa) {
      const reply = await call({ snapshot: input });
      assert.equal(reply.error?.code, -32602, "QA must not start before selected CR passes");
      assert.match(reply.error.message, /only one active role|QA can run only when selected CR has passed/);
      const kept = (await call({})).result.structuredContent.snapshot;
      assert.equal(kept.role_details.cr.status, "running", "invalid QA input must preserve cache");
      assert.equal(kept.role_details.qa.status, "pending");
      assert.equal(kept.role_details.qa.metrics.elapsed_ms, 0, "rejected QA input must not seed or start its timer");
    }
    const ready = { ...structuredClone(accepted), state: "ready_for_qa", role_details: { dev: { status: "passed" }, ...qaReady } };
    const startedQa = await call({ snapshot: ready });
    assert.equal(startedQa.error, undefined);
    assert.equal(startedQa.result.structuredContent.snapshot.role_details.qa.metrics.elapsed_ms, 0, "first legal QA activity must start from zero");
    console.log("Five-state role units, QA prerequisite and rejected snapshot cache/timer preservation passed.");
  } finally {
    session.complete();
    for (const request of pending.values()) request.reject(new Error("test session ended"));
  }
}

serverContract().catch(error => { console.error(error); process.exitCode = 1; });
