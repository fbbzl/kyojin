"use strict";
const { performance } = require("node:perf_hooks");
const { selectedRoles } = require("./workflow-policy");

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const record = value => object(value) ? value : {};
const initialElapsed = metrics => Number.isSafeInteger(record(metrics).elapsed_ms) && metrics.elapsed_ms >= 0 ? metrics.elapsed_ms : 0;
const stopwatch = metrics => ({ elapsed: initialElapsed(metrics), active: false });
function advance(timer, delta) {
  if (timer.active) timer.elapsed = Math.min(Number.MAX_SAFE_INTEGER, timer.elapsed + delta);
}
function withElapsed(value, timer) {
  return { ...record(value), metrics: { ...record(record(value).metrics), elapsed_ms: Math.floor(timer.elapsed) } };
}
function settle(previous, observed) {
  const entry = { observed: Math.max(previous.observed, observed), task: { ...previous.task }, roles: new Map([...previous.roles].map(([role, timer]) => [role, { ...timer }])) };
  const delta = Math.max(0, observed - previous.observed);
  for (const timer of [entry.task, ...entry.roles.values()]) { advance(timer, delta); timer.active = false; }
  return entry;
}

function createElapsedTracker({ now = () => performance.now(), maxViews = 128 } = {}) {
  if (!Number.isSafeInteger(maxViews) || maxViews < 1) throw new TypeError("maxViews must be a positive safe integer");
  const views = new Map();
  function observedTime() {
    const observed = now();
    if (!Number.isFinite(observed)) throw new TypeError("Elapsed clock must return a finite number");
    return observed;
  }
  function update(snapshot, acceptSnapshot, activeRole) {
    if (!object(snapshot) || typeof snapshot.view_id !== "string" || !snapshot.view_id.trim()) throw new TypeError("snapshot.view_id must be a non-empty string");
    if (arguments.length < 3) throw new TypeError("activeRole must be resolved explicitly");
    const selected = selectedRoles(snapshot.work_unit.roles);
    if (typeof acceptSnapshot !== "function") throw new TypeError("acceptSnapshot must be a function");
    if (activeRole !== null && !snapshot.work_unit.roles.includes(activeRole)) throw new TypeError("activeRole must be selected in work_unit.roles");
    const previous = views.get(snapshot.view_id);
    if (!previous && views.size >= maxViews) throw new RangeError(`SC elapsed timer capacity reached (${maxViews} views); restart the server or reuse an existing view_id`);
    const observed = observedTime();
    // Rejected transport output must not change either the elapsed value or activity.
    const entry = previous ? settle(previous, observed) : { observed, task: stopwatch(snapshot.work_unit.metrics), roles: new Map() };
    const details = record(snapshot.role_details), outputDetails = { ...details };
    for (const role of selected) {
      if (!entry.roles.has(role)) entry.roles.set(role, stopwatch(record(details[role]).metrics));
      const timer = entry.roles.get(role);
      timer.active = role === activeRole;
      outputDetails[role] = withElapsed(details[role], timer);
    }
    entry.task.active = activeRole !== null;
    const output = { ...snapshot, work_unit: withElapsed(snapshot.work_unit, entry.task), role_details: outputDetails };
    if (!acceptSnapshot(output)) return null;
    views.set(snapshot.view_id, entry);
    return output;
  }
  return { update };
}

module.exports = { createElapsedTracker };
