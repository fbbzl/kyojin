"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const html = fs.readFileSync(path.join(root, "assets", "sc-task-view.html"), "utf8");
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
summaryRoot.__scConclusionFallback = zh.conclusion(stateText("failed", "zh-CN"));
let summary = taskSummaryNode(summaryRoot, zh);
assert.equal(summary.children[1].textContent, "结果保留作者原文", "authored summaries take precedence over status fallbacks");
assert.equal(summary.children[2].textContent, "已验证已检查返回值");
assert.equal(summary.children[3].textContent, "注意事项未验证：未运行远端环境风险：保留已知限制");

for (const [state, fallback, expected] of [
  ["completed", zh.conclusion, "工作流结论：任务完成"],
  ["failed", zh.conclusion, "工作流结论：失败"],
  ["cancelled", zh.conclusion, "工作流结论：已取消"],
  ["cr_blocked", zh.incomplete, "本轮执行已结束：审查阻断，工作流未完成"],
  ["qa_failed", zh.incomplete, "本轮执行已结束：测试失败，工作流未完成"]
]) {
  renderRootMetadata(summaryRoot, {}, [], zh);
  summaryRoot.__scConclusionFallback = fallback(stateText(state, "zh-CN"));
  summary = taskSummaryNode(summaryRoot, zh);
  assert.equal(summary.textContent, "任务总结结果" + expected, "fallback retains the actual status without inventing evidence: " + state);
  assert.equal(summary.children.length, 2, "empty verified and notes groups must be absent");
}
renderRootMetadata(summaryRoot, {}, [], zh);
summaryRoot.__scConclusionFallback = "";
summary = taskSummaryNode(summaryRoot, zh);
assert.equal(summary.textContent, "任务总结", "missing summary and fallback must not invent success, verification or risk conclusions");
assert.equal(summary.children.length, 1, "empty groups must not render placeholders");

console.log("Task conclusion behavior contract passed.");
