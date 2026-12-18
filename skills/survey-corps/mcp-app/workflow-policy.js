"use strict";
(() => {

const ROLES = new Set(["req", "dev", "cr", "qa"]);
const STOPPED = new Set(["needs_user_confirm", "paused", "waiting", "blocked", "passed", "qa_success", "skipped", "qa_passed", "workflow_ready", "completed", "complete", "done", "success", "successful", "succeeded", "failed", "cancelled", "canceled"]);
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const record = value => object(value) ? value : {};
const status = value => typeof value === "string" ? value.trim().toLowerCase().replace(/[ -]+/g, "_") : "";
function selectedRoles(value) {
  if (!Array.isArray(value)) throw new TypeError("work_unit.roles must be an array");
  if (value.some(role => typeof role !== "string" || !ROLES.has(role))) throw new TypeError("work_unit.roles must contain lowercase supported role names");
  if (new Set(value).size !== value.length) throw new TypeError("work_unit.roles must not contain duplicate roles");
  return [...value];
}
function validateWorkUnit(value) {
  if (!object(value)) throw new TypeError("work_unit must be an object");
  for (const field of ["work_unit_id", "target", "reference_version"]) {
    if (typeof value[field] !== "string" || !value[field].trim()) throw new TypeError("work_unit." + field + " must be a non-empty string");
  }
  return selectedRoles(value.roles);
}

function filePath(value) {
  const path=(typeof value === "string" ? value.trim() : ""),local=path.replaceAll(String.fromCharCode(92),"/");
  const relative=/^[a-z]:[/]$/i.test(local.slice(0,3))?local.slice(3):local;
  const invalid=relative.includes(":")||typeof value==="string"&&/\p{Cc}/u.test(value);
  return path&&!path.startsWith(String.fromCharCode(92))&&!local.startsWith("//")&&!local.endsWith("/")&&!invalid&&!relative.split("/").includes("..")?path:"";
}

function acceptedRepair(snapshot, from, to) {
  const work = record(snapshot.work_unit), handoff = Array.isArray(snapshot.handoffs) ? record(snapshot.handoffs.at(-1)) : {};
  const state = status(snapshot.state), repairState = from === "qa" ? ["qa_failed", "qa_conditional"].includes(handoff.state) && (state === handoff.state || (state === "needs_revalidation" && snapshot.resume_state === "dev_in_progress")) : state === "cr_blocked" && handoff.state === "cr_blocked";
  return repairState &&
    typeof work.work_unit_id === "string" && work.work_unit_id.trim() !== "" && handoff.work_unit_id === work.work_unit_id &&
    typeof work.reference_version === "string" && work.reference_version.trim() !== "" && handoff.reference_version === work.reference_version &&
    handoff.from === from && handoff.to === to && handoff.handoff_result === "accepted" &&
    Array.isArray(handoff.files) && handoff.files.length > 0 && handoff.files.every(file => filePath(file)) &&
    typeof handoff.decision === "string" && handoff.decision.trim() !== "" && typeof handoff.next_action === "string" && handoff.next_action.trim() !== "";
}

function workflowError(snapshot, selected = selectedRoles(record(snapshot.work_unit).roles)) {
  const details = record(snapshot.role_details), active = selected.filter(role => record(details[role]).status === "running");
  if (active.length > 1) return "Serial workflow permits only one active role: " + active.join(", ");
  if (STOPPED.has(status(snapshot.state))) return active.length ? status(snapshot.state) + " cannot retain a running role" : null;
  if (!active.length) return null;
  const repair = active[0] === "qa" && record(details.cr).status === "blocked" && record(details.cr).blocker_type === "test_assets" && acceptedRepair(snapshot, "cr", "qa");
  if (active[0] === "qa" && (!selected.includes("cr") || (record(details.cr).status !== "passed" && !repair))) return "QA can run only when selected CR has passed or accepted test-asset repair is scoped";
  const qaRepair = active[0] === "dev" && selected.includes("qa") && record(details.qa).status === "blocked" && acceptedRepair(snapshot, "qa", "dev");
  const handoff = Array.isArray(snapshot.handoffs) ? record(snapshot.handoffs.at(-1)) : {}, work = record(snapshot.work_unit);
  const qaReturn = handoff.from === "qa" && handoff.to === "dev" && ["qa_failed", "qa_conditional"].includes(handoff.state) && handoff.work_unit_id === work.work_unit_id && handoff.reference_version === work.reference_version;
  const qaRework = active[0] === "dev" && (["qa_failed", "qa_conditional"].includes(status(snapshot.state)) || (status(snapshot.state) === "needs_revalidation" && (record(details.qa).status === "blocked" || qaReturn)));
  if (qaRework && (!qaRepair || !selected.includes("cr") || !["pending", "blocked"].includes(record(details.cr).status))) return "QA rework requires a scoped accepted handoff and invalidated CR approval";
  for (const role of selected.slice(0, selected.indexOf(active[0]))) {
    const prior = record(details[role]).status;
    // Missing historical status remains readable; explicit unfinished predecessors cannot be skipped.
    const retry = role === "cr" && ((qaRepair && ["pending", "blocked"].includes(prior)) || (prior === "blocked" && (repair || (active[0] === "dev" && acceptedRepair(snapshot, role, active[0])))));
    if (prior !== undefined && prior !== null && prior !== "" && prior !== "passed" && !retry) return "Serial workflow requires preceding role " + role + " to pass or hand off a scoped repair";
  }
  return null;
}

function resolveActivity(snapshot, selected = selectedRoles(record(snapshot.work_unit).roles), requireHistory = false) {
  const error = workflowError(snapshot, selected);
  if (error) return { active: null, error };
  if (STOPPED.has(status(snapshot.state))) return { active: null, error: null };
  const active = selected.find(role => record(record(snapshot.role_details)[role]).status === "running") || null;
  if (requireHistory && active) {
    const details = record(snapshot.role_details);
    for (const role of selected.slice(0, selected.indexOf(active))) {
      if (record(details[role]).status === undefined) return { active: null, error: null };
    }
  }
  return { active, error: null };
}

const policy = { ROLES: [...ROLES], acceptedRepair, filePath, object, record, resolveActivity, selectedRoles, status, validateWorkUnit, workflowError };
if (typeof module === "object" && module.exports) module.exports = policy;
else globalThis.SurveyCorpsWorkflowPolicy = policy;
})();
