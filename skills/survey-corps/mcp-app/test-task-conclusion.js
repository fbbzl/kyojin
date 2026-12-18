"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const html = require("./task-view-template").readTaskViewTemplate();
const schema = JSON.parse(fs.readFileSync(path.join(root, "snapshot.schema.json"), "utf8"));

assert.equal(schema.properties.work_unit.properties.execution_finished.type, "boolean");

const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = { window: { addEventListener() {}, removeEventListener() {} } };
vm.runInNewContext(script.replace(/\}\)\(\);\s*$/, "window.conclusionUnits={isExecutionFinished,previewRoleFor,renderRootMetadata,taskSummaryNode,copyByLocale,stateText};})();"), context, { timeout: 1000 });
const { isExecutionFinished, previewRoleFor, renderRootMetadata, taskSummaryNode, copyByLocale, stateText } = context.window.conclusionUnits;
const zh = copyByLocale["zh-CN"];

for (const state of ["completed", "complete", "done", "success", "successful", "succeeded", "passed", "qa_passed", "qa_success", "workflow_ready", "failed", "cancelled", "canceled", "skipped", " QA-PASSED "]) {
  assert.equal(isExecutionFinished({}, state, ["dev"], { dev: { status: "passed" } }), true, state + " exposes the summary");
  assert.equal(isExecutionFinished({}, state, ["dev"], { dev: { status: "running" } }), false, "selected running roles suppress the summary: " + state);
}
for (const state of ["planned", "dev_in_progress", "ready_for_cr", "cr_blocked", "qa_failed", "needs_user_confirm", "paused", "waiting", "blocked", "unknown"]) {
  assert.equal(isExecutionFinished({}, state, [], {}), false, state + " is still an unfinished execution");
  assert.equal(isExecutionFinished({ execution_finished: true }, state, [], {}), true, "explicit completion preserves " + state);
  assert.equal(isExecutionFinished({ execution_finished: true }, state, ["dev"], { dev: { status: "running" } }), false, "explicit completion cannot hide an active selected role");
}
assert.equal(isExecutionFinished({}, "completed", ["dev"], { dev: { status: "passed" }, qa: { status: "running" } }), true, "unselected roles do not control summary visibility");

const previewRoot = {
  __scSummaryInPreview: true,
  __scSelectedRoles: ["dev", "cr", "qa"],
  __scRoleDetails: { dev: { status: "passed" }, cr: { status: "blocked" }, qa: { status: "pending" }, req: { status: "passed" } },
  __scHoveredRole: "dev",
  __scFocusedRole: "cr",
  __scResolvedActiveRole: "dev",
  querySelector: () => ({ contains: () => false })
};
assert.equal(previewRoleFor(previewRoot), null, "ended tasks default to the summary despite hover or focus");
for (const role of ["dev", "cr"]) {
  previewRoot.__scClickedRole = role;
  assert.equal(previewRoleFor(previewRoot), role, "explicit clicks may preview selected nonpending roles");
}
for (const role of ["req", "qa", "invalid", "", null, undefined]) {
  previewRoot.__scClickedRole = role;
  assert.equal(previewRoleFor(previewRoot), null, "invalid, unselected or pending role clicks retain the summary: " + String(role));
}

function selectionNode(tagName) {
  return { tagName, children: [], attributes: {}, classList: { toggle() {} },
    get textContent() { return this.children.map(node => node.textContent).join(""); },
    set textContent(value) { this.children = [{ textContent: value }]; },
    append(...nodes) { this.children.push(...nodes); },
    prepend(...nodes) { this.children.unshift(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute(name, value) { this.attributes[name] = value; } };
}
context.document = { createElement: selectionNode };
const selection = selectionNode("dd"), summaryRoot = { querySelector: () => selection };
renderRootMetadata(summaryRoot, { summary: "保留作者原文", verified_scope: ["已检查返回值"], unverified_scope: ["未运行远端环境"], risks: ["保留已知限制"] }, [], zh);
let summary = taskSummaryNode(summaryRoot, zh);
assert.equal(summary.children[1].textContent, "结果保留作者原文", "authored summaries render directly from the snapshot");
assert.equal(summary.children[2].textContent, "已验证已检查返回值");
assert.equal(summary.children[3].textContent, "注意事项未验证：未运行远端环境风险：保留已知限制");

for (const state of ["completed", "failed", "cancelled", "cr_blocked", "qa_failed"]) {
  renderRootMetadata(summaryRoot, {}, [], zh);
  summary = taskSummaryNode(summaryRoot, zh);
  assert.equal(summary, null, "missing summary must not synthesize a conclusion from status: " + state);
}
renderRootMetadata(summaryRoot, {}, [], zh);
summary = taskSummaryNode(summaryRoot, zh);
assert.equal(summary, null, "missing summary must leave the summary region empty");

console.log("Task conclusion behavior contract passed.");
