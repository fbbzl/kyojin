"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const { startServer } = require("./test-stdio-helper");

// QA-SC-SERIAL-WORKFLOW: P1 UI and protocol contract.
// Oracle: one active role, ordered DEV -> CR -> QA; rejection retains last valid input.
const task = (viewId = "qa-serial-workflow") => ({
  view_id: viewId,
  state: "dev_in_progress",
  work_unit: { work_unit_id: "QA-SC-SERIAL-WORKFLOW", target: "Serial workflow behavior", reference_version: "test:v1", task_type: "功能开发", roles: ["dev", "cr", "qa"] },
  role_details: {
    dev: { status: "running" },
    cr: { status: "pending" },
    qa: { status: "pending" },
  },
});

function chromeBehavior() {
  const chrome = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  ].find(fs.existsSync);
  assert.ok(chrome, "Chrome is required for independent UI behavior validation");
  const template = require("./task-view-template").readTaskViewTemplate();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "sc-serial-workflow-"));
  const page = path.join(temp, "test.html");
  const harness = `<!doctype html><html><body><main id="root">${template}</main><script>
    const root=document.getElementById('root'), initial=${JSON.stringify(task())};
    window.onerror=message=>document.body.dataset.testError=String(message);
    const status=role=>root.querySelector('[data-sc-role="'+role+'"] .sc-task-view__role-state')?.textContent;
    const observe=()=>({
      active:[...root.querySelectorAll('[data-sc-role].is-active')].map(node=>node.dataset.scRole),
      open:[...root.querySelectorAll('[data-sc-role][open]')].map(node=>node.dataset.scRole),
      current:[...root.querySelectorAll('[data-sc-role][aria-current=step]')].map(node=>node.dataset.scRole)
    });
    const render=value=>window.renderSurveyCorpsTaskView(root,value,{systemLocale:'zh-CN'});
    const tryRender=value=>{try{render(value);return null;}catch(error){return error.message;}};
    const result={};
    const beforeInitial=JSON.stringify(initial);render(initial);
    result.dev={dev:status('dev'),cr:status('cr'),qa:status('qa'),...observe(),unchanged:beforeInitial===JSON.stringify(initial)};
    result.defaultPreviewEmpty=root.querySelector('[data-sc-preview-body]').childElementCount===0;
    initial.role_details.dev.phase='pre_review';
    initial.role_details.cr.phase='testing';
    initial.role_details.qa.phase='test_preparation';
    const beforePhase=JSON.stringify(initial);render(initial);
    result.phase={dev:status('dev'),cr:status('cr'),qa:status('qa'),...observe(),unchanged:beforePhase===JSON.stringify(initial)};
    const devNode=root.querySelector('[data-sc-role=dev]');devNode.open=false;
    const devSummary=devNode.querySelector(':scope > summary');devSummary.focus();render(initial);
    result.foldFocus={...observe(),focus:document.activeElement===root.querySelector('[data-sc-role=dev] > summary')};
    const crRunning=structuredClone(initial);
    crRunning.state='ready_for_cr';
    crRunning.role_details={dev:{status:'passed'},cr:{status:'running'},qa:{status:'pending'}};
    const beforeCr=JSON.stringify(crRunning);render(crRunning);
    result.cr={dev:status('dev'),cr:status('cr'),qa:status('qa'),...observe(),unchanged:beforeCr===JSON.stringify(crRunning)};
    const qaRunning=structuredClone(crRunning);
    qaRunning.state='ready_for_qa';
    qaRunning.role_details={dev:{status:'passed'},cr:{status:'passed'},qa:{status:'running'}};
    const beforeQa=JSON.stringify(qaRunning);render(qaRunning);
    result.qa={dev:status('dev'),cr:status('cr'),qa:status('qa'),...observe(),unchanged:beforeQa===JSON.stringify(qaRunning)};
    const conflict=structuredClone(qaRunning);
    conflict.role_details={dev:{status:'running'},cr:{status:'running'},qa:{status:'pending'}};
    const beforeConflict=JSON.stringify(conflict),beforeConflictDom=JSON.stringify(observe()),conflictError=tryRender(conflict);
    result.conflict={error:conflictError,...observe(),unchanged:beforeConflict===JSON.stringify(conflict),unchangedDom:beforeConflictDom===JSON.stringify(observe())};
    result.qaGate=[];
    for(const crStatus of ['pending','running','blocked','needs_user_confirm',undefined,'completed',' PASSED ']){
      const invalid=structuredClone(qaRunning);invalid.role_details.cr=crStatus===undefined?{}:{status:crStatus};
      const before=JSON.stringify(invalid),beforeDom=JSON.stringify(observe()),error=tryRender(invalid);
      result.qaGate.push({name:String(crStatus),error,...observe(),qa:status('qa'),unchanged:before===JSON.stringify(invalid),unchangedDom:beforeDom===JSON.stringify(observe())});
    }
    for(const roles of [['dev','qa'],['qa']]){
      const invalid=structuredClone(qaRunning);invalid.work_unit.roles=roles;
      const before=JSON.stringify(invalid),beforeDom=JSON.stringify(observe()),error=tryRender(invalid);
      result.qaGate.push({name:JSON.stringify(roles),error,...observe(),qa:status('qa'),unchanged:before===JSON.stringify(invalid),unchangedDom:beforeDom===JSON.stringify(observe())});
    }
    const missingCr=structuredClone(qaRunning);delete missingCr.role_details.cr;
    const beforeMissingCr=JSON.stringify(missingCr),beforeMissingCrDom=JSON.stringify(observe()),missingCrError=tryRender(missingCr);
    result.qaGate.push({name:'missing-cr-detail',error:missingCrError,...observe(),qa:status('qa'),unchanged:beforeMissingCr===JSON.stringify(missingCr),unchangedDom:beforeMissingCrDom===JSON.stringify(observe())});
    const missingStatus=structuredClone(qaRunning);delete missingStatus.role_details.qa.status;const beforeMissingStatus=JSON.stringify(observe()),missingStatusError=tryRender(missingStatus);
    result.missingStatus={error:missingStatusError,label:status('qa'),...observe(),unchangedDom:beforeMissingStatus===JSON.stringify(observe())};
    const missingTaskType=structuredClone(qaRunning);delete missingTaskType.work_unit.task_type;
    const beforeMissingTaskType=root.innerHTML;let missingTaskTypeError=null;try{render(missingTaskType);}catch(error){missingTaskTypeError={name:error.name,message:error.message};}
    result.missingTaskType={error:missingTaskTypeError,unchangedDom:beforeMissingTaskType===root.innerHTML};
    const scalar=structuredClone(initial);scalar.work_unit.roles=' DEV ';
    const scalarError=tryRender(scalar);
    result.scalarDev={error:scalarError,...observe()};
    result.terminals=[];
    for(const [state,label] of [['passed','任务完成'],['qa_success','任务完成'],['skipped','已跳过']]){const value=structuredClone(initial);value.state=state;value.role_details=state==='skipped'?{dev:{status:'pending'},cr:{status:'pending'},qa:{status:'pending'}}:{dev:{status:'passed'},cr:{status:'passed'},qa:{status:'passed'}};render(value);result.terminals.push({state,label:root.querySelector('[data-sc-field=state]').textContent,...observe(),shimmer:root.querySelectorAll('.is-status-running').length});}
    const skipped=structuredClone(initial);skipped.work_unit.roles=['cr','dev','qa'];skipped.role_details={cr:{status:'pending'},dev:{status:'running'},qa:{status:'pending'}};result.skippedError=tryRender(skipped);result.skippedPredecessor=observe();
    const repair={view_id:'repair',state:'cr_blocked',work_unit:{roles:['cr','qa'],work_unit_id:'repair',target:'Repair asset',reference_version:'v1',task_type:'功能开发'},role_details:{cr:{status:'blocked',blocker_type:'test_assets'},qa:{status:'running'}},handoffs:[{from:'cr',to:'qa',state:'cr_blocked',handoff_result:'accepted',work_unit_id:'repair',reference_version:'v1',files:['test.js'],decision:'Repair asset only',next_action:'CR review before testing'}]};render(repair);result.repair=observe();repair.handoffs[0].reference_version='old';result.staleRepairError=tryRender(repair);result.staleRepair=observe();
    const qaRepair=structuredClone(repair);qaRepair.state='qa_failed';qaRepair.work_unit.roles=['cr','dev','qa'];qaRepair.role_details={cr:{status:'pending'},dev:{status:'running'},qa:{status:'blocked'}};Object.assign(qaRepair.handoffs[0],{from:'qa',to:'dev',state:'qa_failed',reference_version:'v1'});
    result.qaRepairs=[];for(const roles of [['cr','dev','qa'],['dev','cr','qa'],['req','dev','cr','qa']])for(const state of ['qa_failed','qa_conditional','needs_revalidation'])for(const status of ['pending','blocked']){const value=structuredClone(qaRepair);value.work_unit.roles=roles;value.role_details.req={status:'passed'};value.state=state;value.resume_state='dev_in_progress';value.handoffs[0].state=state==='needs_revalidation'?'qa_failed':state;value.role_details.cr.status=status;render(value);result.qaRepairs.push(observe());}
    result.invalidRepairs=[];repair.handoffs[0].reference_version='v1';
    for(const source of [repair,qaRepair])for(const path of ['https://example.test/test.js','../test.js','src/../test.js','//server/share/test.js',...[10,127,128,159].map(code=>'src/test'+String.fromCharCode(code)+'.js')]){const value=structuredClone(source);value.handoffs[0].files=[path];const before=JSON.stringify(observe()),error=tryRender(value);result.invalidRepairs.push({error,unchangedDom:before===JSON.stringify(observe()),...observe()});}
    for(const roles of [['cr','dev','qa'],['dev','cr','qa'],['req','dev','cr','qa']])for(const state of ['qa_failed','qa_conditional','needs_revalidation'])for(const mutate of [v=>{v.handoffs=[];},v=>{v.handoffs.push({...v.handoffs[0],handoff_result:'pending'});},v=>{v.handoffs[0].reference_version='old';},v=>{v.handoffs[0].files=[];},v=>{v.role_details.qa.status='pending';},v=>{v.role_details.cr.status='passed';},v=>{v.state='needs_revalidation';v.resume_state='ready_for_qa';}]){const value=structuredClone(qaRepair);value.work_unit.roles=roles;value.role_details.req={status:'passed'};value.state=state;value.resume_state='dev_in_progress';value.handoffs[0].state=state==='needs_revalidation'?'qa_failed':state;mutate(value);const before=JSON.stringify(observe()),error=tryRender(value);result.invalidRepairs.push({error,unchangedDom:before===JSON.stringify(observe()),...observe()});}
    result.changedRequirements=[];for(const history of [{to:'cr',state:'qa_passed',reference_version:'v1'},{to:'dev',state:'qa_failed',reference_version:'v1'},{to:'dev',state:'qa_failed',work_unit_id:'other',reference_version:'v2'}]){const value=structuredClone(initial);value.state='needs_revalidation';value.resume_state='dev_in_progress';Object.assign(value.work_unit,{work_unit_id:'w1',reference_version:'v2'});value.handoffs=[{...qaRepair.handoffs[0],work_unit_id:'w1',...history}];render(value);result.changedRequirements.push(observe());}
    result.stoppedRepairs=[];
    for(const state of ['cr_blocked','qa_failed','qa_conditional','needs_revalidation'])for(const stop of ['paused','needs_user_confirm']){const source=structuredClone(state==='cr_blocked'?repair:qaRepair),active=state==='cr_blocked'?'qa':'dev';source.state=state;source.resume_state='dev_in_progress';source.handoffs[0].state=state==='needs_revalidation'?'qa_failed':state;const stopped=structuredClone(source);stopped.state=stop;stopped.role_details[active].status='pending';const stoppedError=tryRender(stopped);result.stoppedRepairs.push({phase:'stopped',activeRole:active,error:stoppedError,...observe()});const invalid=structuredClone(source);invalid.handoffs=[];const rejectedError=tryRender(invalid);result.stoppedRepairs.push({phase:'rejected',activeRole:active,error:rejectedError,...observe()});const resumedError=tryRender(source);result.stoppedRepairs.push({phase:'resumed',activeRole:active,error:resumedError,...observe()});}
    document.body.dataset.testResult=JSON.stringify(result);
  </script></body></html>`;
  fs.writeFileSync(page, harness, "utf8");
  const run = spawnSync(chrome, ["--headless=new", "--disable-gpu", "--no-sandbox",
    `--user-data-dir=${path.join(temp, "profile")}`, "--dump-dom",
    new URL(`file:///${page.replaceAll("\\", "/")}`).href],
  { encoding: "utf8", timeout: 30000, maxBuffer: 2 * 1024 * 1024 });
  assert.equal(run.status, 0, run.stderr || "Chrome serial workflow harness failed");
  const encoded = run.stdout.match(/data-test-result="([^"]+)"/)?.[1];
  assert.ok(encoded, "Chrome must return completed behavioral observations: " + (run.stdout.match(/data-test-error="([^"]*)"/)?.[1] || run.stderr || run.stdout.slice(-1000)));
  const result = JSON.parse(encoded.replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
  assert.deepEqual(result.dev, { dev: "进行中", cr: "待开始", qa: "待开始", active: ["dev"], open: [], current: ["dev"], unchanged: true });
  assert.equal(result.defaultPreviewEmpty, true, "an active role must not be previewed without explicit hover or focus");
  assert.deepEqual(result.phase, { dev: "进行中", cr: "待开始", qa: "待开始", active: ["dev"], open: [], current: ["dev"], unchanged: true });
  assert.deepEqual(result.foldFocus, { active: ["dev"], open: [], current: ["dev"], focus: true });
  assert.deepEqual(result.cr, { dev: "通过", cr: "进行中", qa: "待开始", active: ["cr"], open: [], current: ["cr"], unchanged: true });
  assert.deepEqual(result.qa, { dev: "通过", cr: "通过", qa: "进行中", active: ["qa"], open: [], current: ["qa"], unchanged: true });
  assert.deepEqual(result.conflict, { error: "Serial workflow permits only one active role: dev, cr", active: ["qa"], open: [], current: ["qa"], unchanged: true, unchangedDom: true });
  for(const item of result.qaGate) {
    assert.equal(item.unchanged, true, `${item.name}: rendering must not mutate the submitted snapshot`);
    assert.match(item.error, /snapshot.*(?:required property|allowed values)|selected CR has passed|only one active role/);
    assert.equal(item.unchangedDom, true, `${item.name}: rejected rendering must leave the prior DOM intact`);
    assert.deepEqual({active:item.active,open:item.open,current:item.current}, {active:["qa"],open:[],current:["qa"]});
    assert.equal(item.qa, "进行中");
  }
  assert.deepEqual(result.scalarDev, {error: "snapshot/work_unit/roles must be array", active: ["qa"], open: [], current: ["qa"]}, "renderer must reject scalar roles explicitly");
  assert.deepEqual(result.missingStatus, {error:"snapshot/role_details/qa must have required property 'status'", label:"进行中", active:["qa"], open:[], current:["qa"], unchangedDom:true}, "missing status must reject rendering before touching DOM");
  assert.deepEqual(result.missingTaskType, {error:{name:"TypeError",message:"snapshot/work_unit must have required property 'task_type'"},unchangedDom:true}, "missing task_type must reject rendering before touching DOM");
  for(const item of result.terminals)assert.deepEqual(item,{state:item.state,label:{passed:'功能开发 · 任务完成',qa_success:'功能开发 · 任务完成',skipped:'功能开发 · 已跳过'}[item.state],active:[],open:[],current:[],shimmer:0},'terminal DOM must suppress stale running activity');
  assert.match(result.skippedError,/preceding role cr/);
  assert.deepEqual(result.skippedPredecessor,{active:[],open:[],current:[]});
  assert.match(result.staleRepairError,/QA can run only/);
  assert.deepEqual(result.staleRepair,{active:["qa"],open:[],current:["qa"]});
  assert.deepEqual(result.repair,{active:['qa'],open:[],current:['qa']},'scoped repair remains visible as QA work');
  for(const item of result.qaRepairs)assert.deepEqual(item,{active:['dev'],open:[],current:['dev']},'bound QA rework may run DEV while CR approval is invalidated');
  for(const item of result.invalidRepairs){assert.ok(item.error,'invalid path or repair authority must reject rendering');assert.equal(item.unchangedDom,true,'rejected repair data must leave prior valid DOM intact');}
  for(const item of result.changedRequirements)assert.deepEqual(item,{active:['dev'],open:[],current:['dev']},'historical QA handoffs must not block a new requirement');
  for(const item of result.stoppedRepairs){const roles=item.phase==='resumed'?[item.activeRole]:[];assert.deepEqual({phase:item.phase,activeRole:item.activeRole,active:item.active,open:item.open,current:item.current},{phase:item.phase,activeRole:item.activeRole,active:roles,open:[],current:roles},'global stops suppress repair activity; only valid resume reactivates the role');if(item.phase==='rejected')assert.ok(item.error);else assert.equal(item.error,null);}
  console.log(`Serial workflow Chrome behavior passed; browser evidence: ${page}`);
}

async function stdioContract() {
  let id = 0;
  const pending = new Map();
  const session = startServer({ timeoutMs: 15000, onReply(reply) {
    const request = pending.get(reply.id);
    assert.ok(request, "unexpected stdio response");
    pending.delete(reply.id);
    request.resolve(reply);
  }, onFailure(error) {
    for (const request of pending.values()) request.reject(error);
    pending.clear();
    process.exitCode = 1;
  } });
  const call = async snapshot => {
    const requestId = ++id;
    const reply = await new Promise((resolve, reject) => {
      pending.set(requestId, { resolve, reject });
      const args = snapshot === undefined ? {} : { snapshot };
      session.server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: requestId, method: "tools/call",
        params: { name: "show_sc_task_view", arguments: args } }) + "\n");
    });
    return reply;
  };
  const expectAccepted = async snapshot => {
    const reply = await call(snapshot);
    assert.equal(reply.error, undefined, JSON.stringify(reply.error));
    return reply.result.structuredContent.snapshot;
  };
  const latest = async snapshot => (await expectAccepted(snapshot)).role_details;
  try {
    const dev = task();
    const acceptedDev = await expectAccepted(dev);
    assert.equal(acceptedDev.role_details.dev.status, "running");
    assert.equal(acceptedDev.role_details.cr.status, "pending");
    assert.equal(acceptedDev.role_details.qa.status, "pending");

    const cr = structuredClone(dev);
    cr.state = "ready_for_cr";
    cr.role_details = { dev: { status: "passed" }, cr: { status: "running" }, qa: { status: "pending" } };
    const acceptedCr = await expectAccepted(cr);
    assert.equal(acceptedCr.role_details.cr.status, "running");

    const qa = structuredClone(cr);
    qa.state = "ready_for_qa";
    qa.role_details = { dev: { status: "passed" }, cr: { status: "passed" }, qa: { status: "running" } };
    const acceptedQa = await expectAccepted(qa);
    assert.equal(acceptedQa.role_details.qa.status, "running");

    const conflict = structuredClone(qa);
    conflict.role_details.cr.status = "running";
    const rejectedConflict = await call(conflict);
    assert.equal(rejectedConflict.error?.code, -32602);
    assert.match(rejectedConflict.error.message, /only one active role/i);
    const stoppedQa = await expectAccepted({ ...qa, state: "needs_user_confirm", role_details: { ...qa.role_details, qa: { status: "needs_user_confirm" } } });
    const invalidStatuses = ["completed", "waiting", "not_started", "preparing", "in-progress", "in_progress", "working", "active", "started", "started_working", " RUNNING ", "running ", "", null, 42, false, {}, []];
    for (const status of invalidStatuses) {
      const invalid = structuredClone(qa);
      invalid.role_details.cr.status = status;
      const rejected = await call(invalid);
      assert.equal(rejected.error?.code, -32602, "invalid role status: " + JSON.stringify(status));
      assert.match(rejected.error.message, /status must be one of/i);
      assert.deepEqual(await latest(stoppedQa), stoppedQa.role_details, "rejection must retain the latest valid roles and elapsed metrics");
    }
    // Global stops halt repair activity; resuming still needs the bound handoff.
    const repair = { view_id: "stop-repair", state: "cr_blocked", work_unit: { roles: ["cr", "dev", "qa"], work_unit_id: "repair", target: "Repair asset", reference_version: "v1", task_type: "功能开发" }, role_details: { cr: { status: "blocked", blocker_type: "test_assets" }, dev: { status: "passed" }, qa: { status: "running" } }, handoffs: [{ from: "cr", to: "qa", state: "cr_blocked", handoff_result: "accepted", work_unit_id: "repair", reference_version: "v1", files: ["test.js"], decision: "Repair asset only", next_action: "CR review before testing" }] };
    for (const state of ["cr_blocked", "qa_failed", "qa_conditional", "needs_revalidation"]) for (const stop of ["paused", "needs_user_confirm"]) {
      const source = structuredClone(repair), active = state === "cr_blocked" ? "qa" : "dev";
      source.view_id += "-" + state + "-" + stop; source.state = state;
      if (active === "dev") {
        source.resume_state = "dev_in_progress";
        source.role_details = { cr: { status: "pending" }, dev: { status: "running" }, qa: { status: "blocked" } };
        Object.assign(source.handoffs[0], { from: "qa", to: "dev", state: state === "needs_revalidation" ? "qa_failed" : state });
      }
      await expectAccepted(source); await delay(60);
      const stopped = structuredClone(source); stopped.state = stop; stopped.role_details[active].status = "pending";
      const frozen = await expectAccepted(stopped);
      assert.ok(frozen.work_unit.metrics.elapsed_ms >= 20);
      assert.equal(frozen.work_unit.metrics.elapsed_ms, frozen.role_details[active].metrics.elapsed_ms);
      await delay(60);
      assert.equal((await call()).error?.code, -32602, "empty calls must not restore a stopped task");
      assert.deepEqual(await expectAccepted(stopped), frozen, "explicit stopped snapshots remain frozen");
      const invalid = { ...source, handoffs: [] }, rejected = await call(invalid);
      assert.equal(rejected.error?.code, -32602);
      assert.match(rejected.error.message, /QA can run only|preceding role|QA rework/);
      const malformed = structuredClone(stopped); malformed.role_details[active].status = "working";
      assert.match((await call(malformed)).error?.message, /status must be one of/);
      await delay(20);
      assert.equal((await call()).error?.code, -32602, "empty calls must not restore a stopped task");
      assert.deepEqual(await expectAccepted(stopped), frozen, "explicit stopped snapshots remain frozen after rejection");
      const resumed = await expectAccepted(source);
      assert.equal(resumed.role_details[active].status, "running");
      assert.deepEqual(resumed.role_details[active].metrics, frozen.role_details[active].metrics, "valid resume excludes the stopped interval");
      for (const role of source.work_unit.roles.filter(role => role !== active)) assert.deepEqual(resumed.role_details[role], frozen.role_details[role]);
      assert.deepEqual(resumed.work_unit, frozen.work_unit);
      await delay(60);
      const progressed = await expectAccepted(source);
      assert.ok(progressed.work_unit.metrics.elapsed_ms >= frozen.work_unit.metrics.elapsed_ms + 20);
      assert.ok(progressed.role_details[active].metrics.elapsed_ms >= frozen.role_details[active].metrics.elapsed_ms + 20);
      for (const role of source.work_unit.roles.filter(role => role !== active)) assert.deepEqual(progressed.role_details[role], frozen.role_details[role]);
      await expectAccepted(stopped);
    }
    console.log("Serial workflow stdio passed (DEV → CR → QA; strict status rejection).");
  } finally {
    session.complete();
  }
}

async function main() {
  chromeBehavior();
  await stdioContract();
}
main().catch(error => { console.error(error); process.exitCode = 1; });
