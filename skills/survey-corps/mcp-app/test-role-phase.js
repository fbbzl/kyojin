"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { startServer } = require("./test-stdio-helper");
const { testWorkUnit } = require("./test-work-unit-fixture");

const template = require("./task-view-template").readTaskViewTemplate();
const script = template.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = { window: { addEventListener() {}, removeEventListener() {} } };
vm.runInNewContext(script.replace(/\}\)\(\);\s*$/, "window.serialUnits={roleStatus,roleStates,resolveActiveRole,roleNode,taskStatus,copyByLocale};})();"), context);
const { roleStatus, roleStates, resolveActiveRole, roleNode, taskStatus, copyByLocale } = context.window.serialUnits;
const roleStatusText = (value, locale = "zh-CN") => roleStatus(value, locale)?.label;
const activeRole = (details, state, roles) => resolveActiveRole({ view_id: "role-phase-test", state, work_unit: testWorkUnit({ roles }), role_details: details }, roles);

assert.equal(roleStatusText("running"), "进行中");
assert.throws(() => roleStatusText(" RUNNING "), /supported role status/);
assert.throws(() => roleStatusText("waiting"), /supported role status/);
const statuses = ["pending", "running", "passed", "blocked", "needs_user_confirm"];
assert.deepEqual(Object.keys(roleStates), statuses);
for (const [status, label] of Object.entries({pending:"待开始",running:"进行中",passed:"通过",blocked:"阻断",needs_user_confirm:"待用户确认"})) assert.equal(roleStatusText(status), label);
for (const status of ["completed", "failed", "preparing", "working", "active", "in_progress", "waiting_user", "skipped", "paused", "cancelled"]) assert.throws(() => roleStatusText(status), /supported role status/);
assert.throws(() => roleStatusText(undefined), /supported role status/);
assert.equal(roleStatusText("running", "en"), "In progress");
assert.throws(() => roleStatusText(" RUNNING ", "en"), /supported role status/);
assert.throws(() => roleStatusText(undefined, "en"), /supported role status/);
assert.doesNotMatch(template, /rolePhases|rolePhaseText/, "legacy role phase derivation must remain absent");
assert.match(template, /state=roleStatus\(detail\.status,locale\)/, "role wording must use the exact reported status and selected locale");

function roleElement(tagName) {
  const classes = new Set();
  return { tagName, children: [], dataset: {}, classList: { toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }, add(name) { classes.add(name); }, remove(name) { classes.delete(name); }, contains(name) { return classes.has(name); } },
    get textContent() { return this.children.map(node => node.textContent).join(""); },
    set textContent(value) { this.children = [{ textContent: value }]; },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute() {} };
}
context.document = { createElement: roleElement };
for (const role of ["req", "dev", "cr", "qa"]) {
  for (const [status, label] of [["pending", "待开始"], ["running", "进行中"], ["passed", "通过"], ["blocked", "阻断"], ["needs_user_confirm", "待用户确认"]]) {
    const card = roleNode(role, { status }, null, null, "zh-CN", copyByLocale["zh-CN"]);
    const [name, progress] = card.children[0].children;
    const stateNode = progress.children.find(node => node.className?.includes("sc-task-view__role-state"));
    assert.equal(name.children[0].textContent, role.toUpperCase(), "role titles must retain their role names");
    assert.equal(stateNode?.textContent, label, "role cards must render only a reported role status");
    assert.doesNotMatch(card.textContent, /预审中|测试准备中|等待审查通过|测试中|未知状态|状态未提供/, "role cards must not invent fallback status labels");
  }
  assert.throws(() => roleNode(role, { status: "preparing" }, null, null, "zh-CN", copyByLocale["zh-CN"]), /supported role status/);
  assert.throws(() => roleNode(role, {}, null, null, "zh-CN", copyByLocale["zh-CN"]), /supported role status/);
}
assert.equal(taskStatus({ state: "ready_for_qa", work_unit: testWorkUnit({ task_type: "功能开发", roles: ["dev", "cr", "qa"] }) }, "zh-CN", ["dev", "cr", "qa"], "qa"), "功能开发 · 测试中", "the global task stage is distinct from each role's status");
assert.throws(() => taskStatus({ state: "planned", work_unit: { roles: [] } }, "zh-CN", []), /supported task_type/);
assert.equal(taskStatus({ state: "dev_in_progress", work_unit: testWorkUnit({ task_type: "异常排查", roles: ["dev"] }) }, "zh-CN", ["dev"], "dev"), "异常排查 · 排查与修正中", "supported task types use their exact labels");
assert.throws(() => taskStatus({ state: "planned", work_unit: testWorkUnit({ task_type: "未支持类型", roles: [] }) }, "zh-CN", []), /supported task_type/);

const details = { dev: { status: "passed" }, cr: { status: "running" }, qa: { status: "pending" } };
assert.equal(activeRole(details, "ready_for_cr", ["dev", "cr", "qa"]), "cr");
details.qa = { status: "running" };
assert.throws(() => activeRole(details, "ready_for_cr", ["dev", "cr", "qa"]), /only one active role/);
details.qa = { status: "pending" };
details.cr = { status: "pending" };
details.dev = { status: "pending" };
assert.equal(activeRole(details, "dev_in_progress", ["dev", "cr", "qa"]), null, "task state must not infer an active role");
details.dev = {};
assert.throws(() => activeRole(details, "dev_in_progress", ["dev", "cr", "qa"]), /supported role status/, "missing role status must be rejected");
for (const status of ["pending", "running", "blocked", "needs_user_confirm", undefined]) {
  const gated = { dev: { status: "passed" }, cr: { status }, qa: { status: "running" } };
  const original = structuredClone(gated);
  assert.throws(() => activeRole(gated, "ready_for_qa", ["dev", "cr", "qa"]), /selected CR has passed|only one active role|supported role status/, "QA requires passed CR: " + String(status));
  assert.deepEqual(gated, original, "render gating must preserve authoritative role states");
}
const qaReady = { cr: { status: "passed" }, qa: { status: "running" } };
assert.equal(activeRole(qaReady, "ready_for_qa", ["cr", "qa"]), "qa");
assert.throws(() => activeRole({ qa: qaReady.qa }, "ready_for_qa", ["cr", "qa"]), /role_details\.cr is required|selected CR has passed/);
assert.throws(() => activeRole(qaReady, "ready_for_qa", ["qa"]), /selected CR has passed/);

const accepted = {
  view_id: "serial-status-regression",
  state: "ready_for_cr",
  work_unit: testWorkUnit({ work_unit_id: "serial-status-regression", target: "Serial status test", roles: ["dev", "cr", "qa"] }),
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
    assert.equal((await call({})).error?.code, -32602, "an empty call must not restore the previous snapshot");
    const snapshot = (await call({ snapshot: accepted })).result.structuredContent.snapshot;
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
      const input = { view_id: "strict-role-status", state: "planned", work_unit: testWorkUnit({ roles: [] }), role_details: { [role]: { status } } };
        assert.equal((await call({ snapshot: input })).error.code, -32602, role + " " + JSON.stringify(status));
      }
      for (const status of statuses) assert.equal((await call({ snapshot: { view_id: "strict-role-status", state: "planned", work_unit: testWorkUnit({ roles: [] }), role_details: { [role]: { status } } } })).error, undefined);
      assert.equal((await call({ snapshot: { view_id: "strict-role-status", state: "planned", work_unit: testWorkUnit({ roles: [] }), role_details: { [role]: {} } } })).error?.code, -32602);
    }
    await call({ snapshot: accepted });
    const illegalQa = ["pending", "running", "blocked", "needs_user_confirm", undefined].map(status => ({ ...structuredClone(accepted), role_details: { dev: { status: "passed" }, cr: { status }, qa: { status: "running", metrics: { elapsed_ms: 999999 } } } }));
    illegalQa.push({ ...structuredClone(accepted), role_details: { qa: { status: "running" } } });
    illegalQa.push({ ...structuredClone(accepted), view_id: "qa-without-selected-cr-array", work_unit: testWorkUnit({ ...accepted.work_unit, roles: ["dev", "qa"] }), role_details: qaReady });
    illegalQa.push({ ...structuredClone(accepted), view_id: "qa-without-selected-cr-scalar", work_unit: testWorkUnit({ ...accepted.work_unit, roles: " QA " }), role_details: qaReady });
    for (const input of illegalQa) {
      const reply = await call({ snapshot: input });
      assert.equal(reply.error?.code, -32602, "QA must not start before selected CR passes");
      assert.match(reply.error.message, /only one active role|QA can run only when selected CR has passed|roles must be an array|role_details[./](dev|cr|qa)|required property 'status'/);
      assert.equal((await call({})).error?.code, -32602, "empty calls must not restore prior state");
      const kept = (await call({ snapshot: accepted })).result.structuredContent.snapshot;
      assert.equal(kept.role_details.cr.status, "running", "invalid QA input must preserve cache");
      assert.equal(kept.role_details.qa.status, "pending");
      assert.equal(kept.role_details.qa.metrics.elapsed_ms, 0, "rejected QA input must not seed or start its timer");
    }
    const ready = { ...structuredClone(accepted), state: "ready_for_qa", role_details: { dev: { status: "passed" }, ...qaReady } };
    const startedQa = await call({ snapshot: ready });
    assert.equal(startedQa.error, undefined);
    assert.equal(startedQa.result.structuredContent.snapshot.role_details.qa.metrics.elapsed_ms, 0, "first legal QA activity must start from zero");
    console.log("Five-state role units, QA prerequisite, explicit snapshot requirement and rejected update isolation passed.");
  } finally {
    session.complete();
    for (const request of pending.values()) request.reject(new Error("test session ended"));
  }
}

serverContract().catch(error => { console.error(error); process.exitCode = 1; });
