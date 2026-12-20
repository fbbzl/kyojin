"use strict";
const assert = require("node:assert/strict");
const { createElapsedTracker } = require("./elapsed-tracker");
const { resolveActivity, workflowError } = require("./workflow-policy");
const { testWorkUnit } = require("./test-work-unit-fixture");

let time = 0;
const tracker = createElapsedTracker({ now: () => time });
function update(clock, snapshot, acceptSnapshot = () => true) {
  const activity = resolveActivity(snapshot);
  return clock.update(snapshot, acceptSnapshot, activity.error ? null : activity.active);
}
const sample = (view_id, state, statuses, metrics) => ({ view_id, state, work_unit: testWorkUnit({ work_unit_id: view_id, target: "Elapsed tracker test", roles: Object.keys(statuses), metrics }), role_details: Object.fromEntries(Object.entries(statuses).map(([role, status]) => [role, { status }])) });
const elapsed = snapshot => snapshot.work_unit.metrics.elapsed_ms;
const roleElapsed = (snapshot, role) => snapshot.role_details[role].metrics.elapsed_ms;
const initial = sample("serial", "planned", { req: "running", dev: "pending" });
const original = structuredClone(initial);
assert.equal(elapsed(update(tracker, initial)), 0);
assert.deepEqual(initial, original, "enhancement must not mutate the caller snapshot");
time = 1000;
let result = update(tracker, initial);
assert.equal(elapsed(result), 1000);
assert.equal(roleElapsed(result, "req"), 1000);
assert.equal(roleElapsed(result, "dev"), 0, "pending roles must not count another role's activity");
time = 1250;
result = update(tracker, sample("serial", "needs_user_confirm", { req: "running", dev: "pending" }));
assert.equal(elapsed(result), 1250);
time = 5250;
assert.equal(elapsed(update(tracker, result)), 1250, "global waiting freezes stale running roles");
result = update(tracker, sample("serial", "planned", { req: "passed", dev: "running" }));
time = 5750;
result = update(tracker, sample("serial", "workflow_ready", { req: "passed", dev: "running" }));
assert.equal(elapsed(result), 1750);
assert.equal(roleElapsed(result, "req"), 1250);
assert.equal(roleElapsed(result, "dev"), 500);
time = 9000;
assert.equal(elapsed(update(tracker, result)), 1750, "completion freezes stale active status");

for (const state of ["passed", "qa_success", "skipped"]) {
  let now = 0;
  const clock = createElapsedTracker({ now: () => now });
  const running = sample("end:" + state, "planned", { dev: "running" });
  update(clock, running); now = 100;
  const finished = update(clock, { ...running, state }); now = 500;
  assert.equal(elapsed(update(clock, finished)), 100, state + " must freeze task elapsed");
  assert.equal(roleElapsed(update(clock, finished), "dev"), 100);
}
const outOfOrder = sample("order", "dev_in_progress", { cr: "pending", dev: "running", qa: "pending" });
assert.match(workflowError(outOfOrder), /preceding role cr/);
update(tracker, outOfOrder); time += 50;
assert.equal(elapsed(update(tracker, outOfOrder)), 0, "out-of-order snapshots must not accrue time");
const repair = sample("repair", "cr_blocked", { cr: "blocked", dev: "passed", qa: "running" });
Object.assign(repair.work_unit, { work_unit_id: "repair", reference_version: "v1" });
repair.role_details.cr.blocker_type = "test_assets";
repair.handoffs = [{ work_unit_id: "repair", reference_version: "v1", from: "cr", to: "qa", state: "cr_blocked", handoff_result: "accepted", files: ["test.js"], decision: "Repair test asset only", next_action: "Return to CR before testing" }];
assert.equal(workflowError(repair), null);
checkRepairStop(repair);
update(tracker, repair); time += 25;
assert.equal(roleElapsed(update(tracker, repair), "qa"), 25, "scoped repair counts as QA work");
for (const change of [value => { value.handoffs = []; }, value => { value.handoffs[0].reference_version = "old"; }, value => { value.handoffs[0].files = []; }, value => { value.role_details.cr.blocker_type = "bug"; }]) {
  const invalid = structuredClone(repair); change(invalid);
  assert.ok(workflowError(invalid), "incomplete or stale repair handoffs must not authorize QA");
}

for (const file of ["https://example.test/a.js", "../outside.js", "test/" + String.fromCharCode(10) + "a.js", "//server/share.js"]) {
  const invalid = structuredClone(repair); invalid.handoffs[0].files = [file];
  assert.ok(workflowError(invalid), "repair scopes require displayable local paths");
}
for (const roles of [["cr", "dev", "qa"], ["dev", "cr", "qa"], ["req", "dev", "cr", "qa"]]) for (const state of ["qa_failed", "qa_conditional", "needs_revalidation"]) {
  const returned = structuredClone(repair); returned.view_id = "returned:" + state; returned.state = state; returned.resume_state = "dev_in_progress";
  returned.work_unit.roles = roles;
  returned.role_details = { req: { status: "passed" }, cr: { status: "pending" }, dev: { status: "running" }, qa: { status: "blocked" } };
  Object.assign(returned.handoffs[0], { from: "qa", to: "dev", state: state === "needs_revalidation" ? "qa_failed" : state });
  assert.equal(workflowError(returned), null, "QA return must not reuse invalidated CR approval");
  checkRepairStop(returned);
  let now = 0; const returnedClock = createElapsedTracker({ now: () => now });
  update(returnedClock, returned); now = 25;
  assert.equal(roleElapsed(update(returnedClock, returned), "dev"), 25);
  for (const change of [v => { v.handoffs = []; }, v => { v.handoffs[0].reference_version = "old"; }, v => { v.handoffs[0].handoff_result = "pending"; }, v => { v.handoffs[0].files = []; }, v => { v.role_details.qa.status = "pending"; }, v => { v.role_details.cr.status = "needs_user_confirm"; }, v => { v.role_details.cr.status = "passed"; }, v => { v.state = "needs_revalidation"; v.resume_state = "ready_for_qa"; }]) {
    const invalid = structuredClone(returned); change(invalid); assert.ok(workflowError(invalid));
  }
}
const changedRequirement = { view_id: "changed-requirement", state: "needs_revalidation", resume_state: "dev_in_progress", work_unit: testWorkUnit({ roles: ["dev", "cr", "qa"], work_unit_id: "w1", target: "Revalidate changed requirement", reference_version: "v2" }), role_details: { dev: { status: "running" }, cr: { status: "pending" }, qa: { status: "pending" } } };
for (const history of [{ to: "sc", state: "qa_passed", reference_version: "v1" }, { to: "dev", state: "qa_failed", reference_version: "v1" }, { to: "dev", state: "qa_failed", work_unit_id: "other", reference_version: "v2" }]) {
  const source = { ...changedRequirement, handoffs: [{ ...repair.handoffs[0], from: "qa", work_unit_id: "w1", ...history }] };
  assert.equal(workflowError(source), null, "historical QA handoffs must not block a new requirement");
  let now = 0; const clock = createElapsedTracker({ now: () => now });
  update(clock, source); now = 100; assert.equal(roleElapsed(update(clock, source), "dev"), 100);
}
for (const code of [31, 32, 126, 127, 128, 159, 160]) {
  const value = structuredClone(repair); value.handoffs[0].files = ["src/a" + String.fromCharCode(code) + "b.js"];
  assert.equal(workflowError(value) === null, ![31, 127, 128, 159].includes(code), "control character boundary: " + code);
}

function checkRepairStop(source) {
  for (const state of ["paused", "needs_user_confirm", "waiting", "blocked", "completed"]) {
    let now = 0;
    const clock = createElapsedTracker({ now: () => now });
    update(clock, source); now = 100;
    const stoppedDetails = Object.fromEntries(Object.entries(source.role_details).map(([role, detail]) => [role, detail.status === "running" ? { ...detail, status: "pending" } : detail]));
    const stopped = { ...source, state, role_details: stoppedDetails };
    assert.equal(workflowError(stopped), null, "global stop must precede repair gates");
    const frozen = update(clock, stopped); now = 500;
    assert.deepEqual(update(clock, stopped), frozen, "stop freezes task and all role timers");
    assert.equal(elapsed(frozen), 100);
    assert.equal(elapsed(update(clock, source)), 100, "resume excludes stopped time");
    now = 550; assert.equal(elapsed(update(clock, source)), 150, "valid repair resumes timing");
    const invalid = structuredClone(source); invalid.handoffs = [];
    assert.ok(workflowError(invalid), "resume still requires a valid handoff");
  }
}

const seeded = sample("seeded", "planned", { dev: "running" }, { elapsed_ms: 2000 });
seeded.role_details.dev.metrics = { elapsed_ms: 1500 };
assert.equal(elapsed(update(tracker, seeded)), 2000);
time += 1000;
result = update(tracker, seeded);
assert.equal(elapsed(result), 3000, "replayed seeds must never reset cumulative elapsed");
assert.equal(roleElapsed(result, "dev"), 2500);
time -= 500;
assert.equal(elapsed(update(tracker, seeded)), 3000, "clock rollback must not subtract elapsed");
time += 500;
assert.equal(elapsed(update(tracker, seeded)), 3000, "a rolled-back clock must not count a repeated interval");

for (const missing of [undefined, null, ""]) {
  const explicitQa = sample("explicit-qa:" + String(missing), "dev_in_progress", { dev: missing, cr: "passed", qa: "running" });
  assert.match(workflowError(explicitQa), /role_details.dev.status/, "missing predecessor status must invalidate the snapshot");
  explicitQa.role_details.dev.status = "passed";
  update(tracker, explicitQa);
  time += 25;
  result = update(tracker, explicitQa);
  assert.equal(roleElapsed(result, "dev"), 0, "task state must not start DEV without running status");
  assert.equal(roleElapsed(result, "qa"), 25);
  assert.equal(elapsed(result), 25);
}
for (const role of ["req", "dev", "cr", "qa"]) {
  const running = sample("running:" + role, "planned", role === "qa" ? { cr: "passed", qa: "running" } : { [role]: "running" });
  update(tracker, running);
  time += 25;
  assert.equal(roleElapsed(update(tracker, running), role), 25, "each selected running role must count");
  running.role_details[role].status = "pending";
  update(tracker, running);
  time += 25;
  assert.equal(elapsed(update(tracker, running)), 25, "leaving running settles and freezes the interval");
}
for (const status of ["pending", "running", "blocked", "needs_user_confirm", undefined]) {
  const gated = sample("gated-qa:" + String(status), "ready_for_qa", { cr: status, qa: "running" });
  const original = structuredClone(gated);
  update(tracker, gated);
  time += 50;
  result = update(tracker, gated);
  assert.equal(elapsed(result), 0, "QA must not count before CR passes: " + String(status));
  assert.equal(roleElapsed(result, "qa"), 0);
  assert.equal(roleElapsed(result, "cr"), 0, "conflicting running roles must not count");
  assert.deepEqual(gated, original, "gating must not rewrite the caller's role states");
  gated.role_details.cr.status = "passed";
  update(tracker, gated);
  time += 25;
  assert.equal(roleElapsed(update(tracker, gated), "qa"), 25, "CR passing opens QA timing from that observation only");
}
const unselectedCr = sample("qa-unselected-cr", "ready_for_qa", { cr: "passed", qa: "running" });
unselectedCr.work_unit.roles = ["qa"];
update(tracker, unselectedCr);
time += 50;
assert.equal(elapsed(update(tracker, unselectedCr)), 0, "an unselected CR must not authorize QA");
const missingCr = sample("qa-missing-cr", "ready_for_qa", { qa: "running" });
missingCr.work_unit.roles = ["cr", "qa"];
update(tracker, missingCr);
time += 50;
assert.equal(elapsed(update(tracker, missingCr)), 0, "missing CR details must not authorize QA");
const conflict = sample("conflict", "planned", { req: "running", dev: "running" });
update(tracker, conflict);
time += 50;
assert.equal(elapsed(update(tracker, conflict)), 0, "multiple active roles must not start task timing");
for (const value of [undefined, null, "", " RUNNING ", "RUNNING", "passed", "blocked", "needs_user_confirm", "preparing", "in_progress", "working", "active", "started", "started_working"]) {
  const idle = sample("not-running:" + String(value), "dev_in_progress", { dev: value });
  update(tracker, idle);
  time += 25;
  assert.equal(elapsed(update(tracker, idle)), 0, "only running starts a timer: " + String(value));
}
const explicitPending = sample("pending", "dev_in_progress", { dev: "pending" });
update(tracker, explicitPending);
time += 25;
assert.equal(elapsed(update(tracker, explicitPending)), 0, "pending role status must not start a timer");
const unknown = sample("unknown", "mystery", { dev: "mystery" });
update(tracker, unknown);
time += 25;
assert.equal(elapsed(update(tracker, unknown)), 0, "unknown status must not invent an activity interval");
for (const state of ["cr_blocked", "qa_failed", "qa_conditional"]) {
  const revision = sample("revision:" + state, state, { dev: "running" });
  if (state !== "cr_blocked") {
    Object.assign(revision.work_unit, { roles: ["dev", "cr", "qa"], work_unit_id: "repair", reference_version: "v1" });
    Object.assign(revision.role_details, { cr: { status: "pending" }, qa: { status: "blocked" } });
    revision.handoffs = [{ ...repair.handoffs[0], from: "qa", to: "dev", state }];
  }
  update(tracker, revision);
  time += 100;
  result = update(tracker, revision);
  assert.equal(elapsed(result), 100, "explicit repair activity must count under " + state);
  assert.equal(roleElapsed(result, "dev"), 100);
  revision.role_details.dev.status = "pending";
  update(tracker, revision);
  time += 100;
  assert.equal(elapsed(update(tracker, revision)), 100, "repair state alone must not invent activity");
}
const malformed = sample("malformed", "planned", { dev: "pending" }, { elapsed_ms: -1 });
malformed.role_details.dev.metrics = { elapsed_ms: 2.5 };
assert.equal(elapsed(update(tracker, malformed)), 0);
assert.equal(roleElapsed(update(tracker, malformed), "dev"), 0);

const selection = sample("selection", "planned", { dev: "running", qa: "running" });
selection.work_unit.roles = ["dev"];
update(tracker, selection);
time += 20;
result = update(tracker, selection);
assert.equal(roleElapsed(result, "dev"), 20);
assert.equal(result.role_details.qa.metrics, undefined, "unselected roles must not get a timer");
selection.work_unit.roles = [];
update(tracker, selection);
time += 100;
selection.work_unit.roles = ["dev"];
assert.equal(roleElapsed(update(tracker, selection), "dev"), 20, "deselection stops the role until reselected");

let suppressionTime = 0;
const suppressed = createElapsedTracker({ now: () => suppressionTime });
const staleRunning = sample("explicit-stop", "planned", { dev: "running" });
suppressed.update(staleRunning, () => true, "dev");
suppressionTime = 100;
assert.equal(elapsed(suppressed.update(staleRunning, () => true, null)), 100);
suppressionTime = 500;
assert.equal(elapsed(suppressed.update(staleRunning, () => true, null)), 100, "explicit null activity must suppress stale running status");

let capacityTime = 0;
const bounded = createElapsedTracker({ now: () => capacityTime, maxViews: 1 });
const active = sample("kept", "planned", { dev: "running" });
update(bounded, active);
assert.throws(() => update(bounded, sample("extra", "planned", {})), /capacity reached/);
capacityTime = 500;
assert.equal(update(bounded, sample("kept", "paused", { dev: "pending" }), () => false), null);
capacityTime = 1000;
assert.equal(elapsed(update(bounded, active)), 1000, "rejected output must not pause the accepted task");
const paused = sample("kept", "paused", { dev: "pending" });
assert.equal(elapsed(update(bounded, paused)), 1000, "an explicit full stop settles the current interval");
capacityTime = 5000;
assert.equal(elapsed(update(bounded, paused)), 1000, "resubmitting a full stop cannot accrue elapsed time");
update(bounded, active);
capacityTime = 5500;
const completed = sample("kept", "completed", { dev: "running" });
assert.equal(update(bounded, completed, () => false), null);
capacityTime = 6000;
assert.equal(elapsed(update(bounded, active)), 2000, "rejected output must not change active intervals");
update(bounded, completed);
capacityTime = 9000;
assert.equal(roleElapsed(update(bounded, sample("kept", "planned", { dev: "pending" })), "dev"), 2000, "full completion stops role and task timers");

const saturated = createElapsedTracker({ now: () => time });
const maximum = sample("max", "planned", { dev: "running" }, { elapsed_ms: Number.MAX_SAFE_INTEGER });
update(saturated, maximum);
time += 100;
assert.equal(elapsed(update(saturated, maximum)), Number.MAX_SAFE_INTEGER, "elapsed must stay inside the schema integer range");
assert.equal(elapsed(update(createElapsedTracker({ now: () => time }), initial)), 0, "a new server session has no unsaved history");
console.log("SC elapsed tracker unit tests passed.");
