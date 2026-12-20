"use strict";
const assert = require("node:assert/strict");
const { testWorkUnit } = require("./test-work-unit-fixture");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const template = require("./task-view-template").readTaskViewTemplate();
const { resolveActivity } = require("./workflow-policy");
const script = template.match(/<script>([\s\S]*?)<\/script>/)[1];
let reduced = false;
const context = { window: { addEventListener() {}, removeEventListener() {} }, matchMedia: () => ({ matches: reduced }) };
// Exercise the actual private implementation without adding a production test API.
vm.runInNewContext(script.replace(/\}\)\(\);\s*$/, "window.testMotion={observeHandoff,animateHandoff};})();"), context);
const { observeHandoff, animateHandoff } = context.window.testMotion;
const selected = ["dev", "cr", "qa"];
const handoff = (id = "h1", fields = {}) => ({ handoff_id: id, from: "dev", to: "cr", handoff_result: "accepted", work_unit_id: "unit-a", reference_version: "test:v1", ...fields });
const snapshot = (handoffs = [], fields = {}) => ({ view_id: "sc-task-view:unit-a", state: "ready_for_cr", work_unit: testWorkUnit({ work_unit_id: "unit-a", target: "Review test task", reference_version: "test:v1" }), role_details: { cr: { status: "running" }, dev: { status: "passed" }, qa: { status: "pending" } }, handoffs, ...fields });
const activeRole = input => { const { active, error } = resolveActivity(input, selected); if (error) throw new TypeError(error); return active; };
const baseline = () => observeHandoff(undefined, snapshot(), selected, activeRole(snapshot()));
const observe = (previous, input) => observeHandoff(previous, input, selected, activeRole(input));
const empty = baseline();
const first = observe(undefined, snapshot([handoff()]));
assert.equal(first.event, null, "first mounting must only establish a history baseline");
assert.equal(observe(empty, snapshot([handoff()])).event.id, "h1", "one new accepted handoff may animate");
assert.equal(observe(first, snapshot([handoff()])).event, null, "an identical snapshot must not replay");
assert.equal(observe(undefined, snapshot([handoff()])).event, null, "a second root starts with a static baseline");
const otherTask = observe(first, snapshot([], { view_id: "sc-task-view:unit-b" }));
assert.equal(observe(otherTask, snapshot([handoff()])).event, null, "A -> B -> A must not replay restored history");

const pending = observe(empty, snapshot([handoff("h1", { handoff_result: "pending" })]));
assert.equal(pending.event, null);
const accepted = observe(pending, snapshot([handoff()]));
assert.equal(accepted.event.id, "h1", "the same final pending event can be accepted once");
const regressed = observe(accepted, snapshot([handoff("h1", { handoff_result: "pending" })]));
assert.equal(observe(regressed, snapshot([handoff()])).event, null, "accepted IDs remain consumed after history regression");
const stripped = observe(first, snapshot([]));
assert.equal(observe(stripped, snapshot([handoff()])).event, null, "removing and restoring an observed ID must not replay it");

for (const state of ["paused", "waiting", "blocked", "needs_user_confirm", "qa_passed", "workflow_ready", "done", "failed", "cancelled"]) {
  const stopped = observe(empty, snapshot([handoff()], { state, role_details: { dev: { status: "passed" }, cr: { status: "passed" }, qa: { status: "pending" } } }));
  assert.equal(stopped.event, null, state);
  assert.equal(observe(stopped, snapshot([handoff()])).event, null, `${state} must consume the accepted ID`);
}
for (const status of ["pending", "passed", "blocked", "needs_user_confirm"]) {
  const notRunning = observe(empty, snapshot([handoff()], { role_details: { dev: { status: "passed" }, cr: { status }, qa: { status: "pending" } } }));
  assert.equal(notRunning.event, null, String(status));
  assert.equal(observe(notRunning, snapshot([handoff()])).event, null, "later running must not backfill an animation");
}
for (const status of [undefined, "waiting", "paused", "preparing", "in_progress", "completed", " RUNNING "]) assert.throws(() => observe(empty, snapshot([handoff()], { role_details: { dev: { status: "passed" }, cr: { status }, qa: { status: "pending" } } })), /supported role status/, "invalid receiving role status must fail");
assert.throws(() => observe(empty, snapshot([handoff()], { role_details: { cr: { status: "running" } } })), /role_details\.dev is required/, "missing prior role history must fail");
for (const status of ["pending", "running", "blocked", "needs_user_confirm", undefined]) {
  const qaHandoff = handoff("qa-start", { from: "cr", to: "qa" });
  assert.throws(() => observe(empty, snapshot([qaHandoff], { role_details: { dev: { status: "passed" }, cr: { status }, qa: { status: "running" } } })), /only one active role|selected CR has passed|supported role status/, "QA handoff requires passed CR: " + String(status));
  const legal = snapshot([qaHandoff], { role_details: { dev: { status: "passed" }, cr: { status: "passed" }, qa: { status: "running" } } });
  assert.equal(observe(empty, legal).event?.to, "qa", "a fresh legal CR to QA handoff may animate");
}
assert.equal(observeHandoff(empty, snapshot([handoff("qa-only", { from: "dev", to: "qa" })], { role_details: { cr: { status: "passed" }, qa: { status: "running" } } }), ["dev", "qa"]).event, null, "omitted CR cannot authorize a QA handoff");
for (const status of ["running"]) {
  for (const role of ["dev", "qa"]) {
    assert.throws(() => observe(empty, snapshot([handoff()], { role_details: { dev: { status: "passed" }, qa: { status: "pending" }, cr: { status: "running" }, [role]: { status } } })), /only one active role/, role + " " + status + " conflicts with the receiving role");
  }
}
assert.equal(observe(empty, snapshot([handoff("h1", { handoff_result: "rejected" })])).event, null);
assert.equal(observe(empty, snapshot([handoff("h1", { handoff_result: "needs_revision" })])).event, null);
assert.equal(observe(empty, snapshot([handoff("", {})])).event, null, "legacy ID-less snapshots remain static");
assert.equal(observe(empty, snapshot([handoff("h1", { work_unit_id: "different" })])).event, null);
for (const work_unit_id of [undefined, "", "   "]) {
  const invalidUnit = observe(empty, snapshot([handoff("h1", { work_unit_id })]));
  assert.equal(invalidUnit.event, null, `explicit invalid work_unit_id ${String(work_unit_id)} must not animate`);
  assert.equal(observe(invalidUnit, snapshot([handoff()])).event, null, "correcting an accepted record must not backfill motion");
}
for (const work_unit_id of [42, null, {}, [], false]) assert.throws(() => observe(empty, snapshot([handoff("h1", { work_unit_id })])), /text values must be strings/);
assert.equal(observe(empty, snapshot([handoff("h1", { work_unit_id: "unit-a" })])).event.id, "h1");
const legacyUnit = handoff(); delete legacyUnit.work_unit_id;
assert.equal(observe(empty, snapshot([legacyUnit])).event, null, "missing work_unit_id cannot authorize a handoff animation");
assert.equal(observe(empty, snapshot([handoff("h1", { reference_version: "old" })])).event, null, "a different reference version cannot authorize a handoff animation");
assert.equal(observe(empty, snapshot([handoff("h1", { reference_version: undefined })])).event, null, "missing reference_version cannot authorize a handoff animation");
const legacyPending = { ...legacyUnit, handoff_result: "pending" };
const legacyPendingObservation = observe(empty, snapshot([legacyPending]));
assert.throws(() => observe(legacyPendingObservation, snapshot([handoff("h1", { work_unit_id: null })])), /text values must be strings/, "invalid identity must fail");
const explicitPending = observe(empty, snapshot([handoff("h1", { work_unit_id: "different", handoff_result: "pending" })]));
assert.equal(observe(explicitPending, snapshot([legacyUnit])).event, null, "explicit invalid-to-omitted history is a rewrite");
assert.equal(observe(explicitPending, snapshot([handoff()])).event, null, "correcting the unit while accepting is a history rewrite");
assert.equal(observe(empty, snapshot([handoff("h1", { to: "qa" })], { role_details: { dev: { status: "passed" }, cr: { status: "passed" }, qa: { status: "running" } } })).event, null, "a cross-role jump must stay static");
assert.equal(observeHandoff(empty, snapshot([handoff()]), ["dev", "qa"]).event, null, "unselected recipients cannot animate");
assert.equal(observe(empty, snapshot([handoff("h1"), handoff("h2")])).event, null, "a batch history append must stay static");
assert.equal(observe(first, snapshot([handoff(), handoff()])).event, null, "duplicate IDs cannot trigger motion");
assert.equal(observe(first, snapshot([handoff("different"), handoff("h2")])).event, null, "rewritten history cannot trigger motion");
const reverse = observe(first, snapshot([handoff(), handoff("h2", { from: "cr", to: "dev" })], { role_details: { dev: { status: "running" }, cr: { status: "pending" }, qa: { status: "pending" } } }));
assert.equal(reverse.event.to, "dev", "an adjacent return handoff remains observable");
for (const invalid of [null, {}, "history"]) {
  const sample = snapshot(); sample.handoffs = invalid;
  assert.throws(() => observe(first, sample), /handoffs must be an array/);
}
for (const invalid of [[null], [42], [[]]]) assert.throws(() => observe(first, snapshot(invalid)), /values must be objects/);
const omitted = observe(first, snapshot(undefined, { handoffs: undefined }));
assert.equal(observe(omitted, snapshot([handoff(), handoff("h2")])).event, null, "returning from an omitted history establishes a new static baseline");
assert.equal(observe(empty, snapshot([handoff()], { view_id: "" })).event, null);

function node(dataset = {}, classes = []) {
  const target = new EventTarget(), values = new Set(classes);
  target.dataset = dataset;
  target.offsetWidth = 12;
  target.classList = { add: name => values.add(name), remove: name => values.delete(name), contains: name => values.has(name), toggle: (name, enabled) => enabled ? values.add(name) : values.delete(name) };
  return target;
}
const connector = node({ scConnectorFrom: "dev", scConnectorTo: "cr" });
const receiver = node({}, ["is-active"]);
const root = { querySelectorAll: () => [connector], querySelector: () => receiver };
animateHandoff(root, reverse.event);
assert.ok(connector.classList.contains("is-handoff-flow"));
assert.ok(connector.classList.contains("is-handoff-reverse"));
assert.ok(receiver.classList.contains("is-handoff-receiving"));
connector.dispatchEvent(new Event("animationend"));
assert.ok(!connector.classList.contains("is-handoff-flow"));
assert.ok(!connector.classList.contains("is-handoff-reverse"), "reverse arrow must reset when flow ends");
receiver.dispatchEvent(new Event("animationend"));
assert.ok(!receiver.classList.contains("is-handoff-receiving"));
assert.ok(receiver.classList.contains("is-active"), "handoff feedback must preserve the running pulse");
animateHandoff(root, reverse.event);
connector.dispatchEvent(new Event("animationcancel"));
assert.ok(!connector.classList.contains("is-handoff-reverse"), "reverse arrow must also reset on cancellation");
animateHandoff(root, reverse.event);
animateHandoff(root, null);
assert.ok(!connector.classList.contains("is-handoff-flow"));
assert.ok(!receiver.classList.contains("is-handoff-receiving"), "the next snapshot must clean up transient effects");
reduced = true;
const reducedObservation = observe(empty, snapshot([handoff()]));
animateHandoff(root, reducedObservation.event);
assert.ok(!connector.classList.contains("is-handoff-flow"));
assert.ok(!receiver.classList.contains("is-handoff-receiving"));
reduced = false;
assert.equal(observe(reducedObservation, snapshot([handoff()])).event, null, "leaving reduced motion must not replay the accepted ID");

console.log("SC handoff motion implementation units passed.");
