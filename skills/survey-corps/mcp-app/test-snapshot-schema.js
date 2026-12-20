"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const schema = require("./snapshot.schema.json");
const validate = require("./snapshot-validator");
const { testWorkUnit } = require("./test-work-unit-fixture");

const validSnapshots = [
  { view_id: "sc-task-view:empty-selection", state: "planned", work_unit: testWorkUnit({ roles: [] }) },
  { view_id: "sc-task-view:telemetry", state: "planned", work_unit: testWorkUnit({ roles: [], telemetry: { context: { input_tokens: 50, window_tokens: 100, observed_at_ms: 1765195200000 }, request_samples: [{ observed_at_ms: 1765195200000, retried: true }], final_disconnect_at_ms: 1765195200000 } }) },
  {
    view_id: "sc-task-view:full",
    state: "planned",
    work_unit: {
      work_unit_id: "full",
      target: "Snapshot schema test",
      reference_version: "test:v1",
      task_type: "功能开发",
      project_mcps: ["codegraph"],
      git: { repository: "kyojin", branch: "codex/sc-json-validation" },
      roles: ["dev", "cr", "qa"],
      execution_finished: true,
      scope: "One feature",
      environment: ["local Node.js"],
      verified_scope: ["snapshot schema"],
      evidence: ["test output"],
      metrics: { elapsed_ms: 0 },
    },
    role_details: {
      dev: {
        status: "pending",
        file_activity: { current: "D:/workspace/file.js" },
        subskills: [{ name: "tech-select", status: "completed", evidence: ["reviewed options"] }],
      },
      cr: { status: "pending" },
      qa: { status: "pending" },
    },
    handoffs: [{ work_unit_id: "full", reference_version: "test:v1", from: "dev", to: "cr", state: "ready_for_cr", handoff_result: "pending", files: ["src/app.js"] }],
    extension: { preserves: "forward compatibility" },
  },
];
for (const snapshot of validSnapshots) assert.equal(validate(snapshot), true, JSON.stringify(validate.errors));

const invalidSnapshots = [
  {},
  { view_id: " ", state: "planned", work_unit: testWorkUnit({ roles: [] }) },
  { view_id: "missing-state", work_unit: testWorkUnit({ roles: [] }) },
  { view_id: "missing-work-unit", state: "planned" },
  { view_id: "missing-work-unit-id", state: "planned", work_unit: { task_type: "功能开发", target: "Task", reference_version: "v1", roles: [] } },
  { view_id: "missing-target", state: "planned", work_unit: { task_type: "功能开发", work_unit_id: "unit", reference_version: "v1", roles: [] } },
  { view_id: "missing-reference-version", state: "planned", work_unit: { task_type: "功能开发", work_unit_id: "unit", target: "Task", roles: [] } },
  { view_id: "missing-roles", state: "planned", work_unit: testWorkUnit() },
  { view_id: "empty-work-unit-id", state: "planned", work_unit: { task_type: "功能开发", work_unit_id: "", target: "Task", reference_version: "v1", roles: [] } },
  { view_id: "empty-target", state: "planned", work_unit: { task_type: "功能开发", work_unit_id: "unit", target: " ", reference_version: "v1", roles: [] } },
  { view_id: "empty-reference-version", state: "planned", work_unit: { task_type: "功能开发", work_unit_id: "unit", target: "Task", reference_version: "", roles: [] } },
  { view_id: "scalar-roles", state: "planned", work_unit: testWorkUnit({ roles: "dev" }) },
  { view_id: "duplicate-roles", state: "planned", work_unit: testWorkUnit({ roles: ["dev", "dev"] }) },
  { view_id: "unknown-role", state: "planned", work_unit: testWorkUnit({ roles: ["future"] }) },
  { view_id: "mixed-case-role", state: "planned", work_unit: testWorkUnit({ roles: ["DEV"] }) },
  { view_id: "bad-role-state", state: "planned", work_unit: testWorkUnit({ roles: ["qa"] }), role_details: { qa: { status: "done" } } },
  { view_id: "bad-execution-finished", state: "blocked", work_unit: testWorkUnit({ roles: [], execution_finished: "true" }) },
  { view_id: "missing-task-type", state: "planned", work_unit: { work_unit_id: "unit", target: "Task", reference_version: "v1", roles: [] } },
  { view_id: "bad-task-type", state: "planned", work_unit: testWorkUnit({ roles: [], task_type: "Other" }) },
  { view_id: "bad-role-metrics", state: "planned", work_unit: testWorkUnit({ roles: [] }), role_details: { dev: { status: "pending", metrics: { elapsed_ms: -1 } } } },
  { view_id: "bad-subskill-status", state: "planned", work_unit: testWorkUnit({ roles: [] }), role_details: { dev: { status: "pending", subskills: [{ name: "optimize", status: "" }] } } },
  { view_id: "bad-file", state: "planned", work_unit: testWorkUnit({ roles: [] }), role_details: { dev: { status: "pending", file_activity: { current: "" } } } },
  { view_id: "bad-subskill", state: "planned", work_unit: testWorkUnit({ roles: [] }), role_details: { dev: { status: "pending", subskills: [{ name: "optimize" }] } } },
  { view_id: "bad-handoff", state: "planned", work_unit: testWorkUnit({ roles: [] }), handoffs: [{ from: "external", to: "qa" }] },
  { view_id: "bad-telemetry-sample", state: "planned", work_unit: testWorkUnit({ roles: [], telemetry: { request_samples: [{ observed_at_ms: 1765195200000, retried: "yes" }] } }) },
];
for (const snapshot of invalidSnapshots) assert.equal(validate(snapshot), false, JSON.stringify(snapshot));

for (const role of ["req", "dev", "cr", "qa"]) {
  const snapshot = { view_id: `selected:${role}`, state: "planned", work_unit: testWorkUnit({ roles: [role] }), role_details: { [role]: { status: "pending" } } };
  assert.equal(validate(snapshot), true, `${role} has explicit role details and status`);
  for (const roleDetails of [undefined, {}, { [role]: {} }]) {
    const missing = { ...snapshot };
    if (roleDetails === undefined) delete missing.role_details;
    else missing.role_details = roleDetails;
    assert.equal(validate(missing), false, `${role} must include its role details and status`);
  }
  for (const status of [null, "", " ", "working"]) {
    assert.equal(validate({ ...snapshot, role_details: { [role]: { status } } }), false, `${role} rejects invalid status ${JSON.stringify(status)}`);
  }
}
const handoff = { work_unit_id: "unit", reference_version: "v1", from: "dev", to: "cr", state: "ready_for_cr", handoff_result: "pending" };
const handoffSnapshot = record => ({ view_id: "handoff", state: "planned", work_unit: testWorkUnit({ roles: [] }), handoffs: [record] });
for (const field of ["work_unit_id", "reference_version", "from", "to", "state", "handoff_result"]) {
  const incomplete = { ...handoff };
  delete incomplete[field];
  assert.equal(validate(handoffSnapshot(incomplete)), false, `handoff.${field} must be supplied`);
  for (const value of ["", " ", null, 42]) assert.equal(validate(handoffSnapshot({ ...handoff, [field]: value })), false, `handoff.${field} rejects ${JSON.stringify(value)}`);
}
for (const result of ["pending", "accepted", "needs_revision", "rejected"]) assert.equal(validate(handoffSnapshot({ ...handoff, handoff_result: result })), true, result);
assert.equal(validate(handoffSnapshot({ ...handoff, handoff_result: "passed" })), false, "unknown handoff results must be rejected");

assert.equal(schema.properties.view_id.type, "string");
assert.equal(schema.properties.work_unit.required.includes("roles"), true);
for (const field of ["work_unit_id", "target", "task_type", "reference_version"]) assert.equal(schema.properties.work_unit.required.includes(field), true, `work_unit.${field} must be required`);
assert.equal(schema.definitions.taskTelemetry.properties.request_samples.maxItems, 10);
assert.equal(validate(validSnapshots[0]), true, "a full snapshot may explicitly select no roles");
assert.doesNotMatch(fs.readFileSync(require.resolve("./snapshot-validator"), "utf8"), /require\(["']ajv\//, "generated validator must not load Ajv at runtime");
const validatorContext = vm.createContext({});
vm.runInContext(fs.readFileSync(require.resolve("./snapshot-validator"), "utf8"), validatorContext);
assert.equal(typeof validatorContext.SurveyCorpsSnapshotValidator, "function", "generated validator must expose the canonical snapshot schema to task update code");
console.log("Snapshot schema and standalone validator contract passed.");
