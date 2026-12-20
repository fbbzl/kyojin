"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const browser = [process.env.SC_BROWSER_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].filter(Boolean).find(fs.existsSync);
assert.ok(browser, "Chrome or Edge is required for the SC UI behavior regression test");

const template = require("./task-view-template").readTaskViewTemplate();
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "sc-ui-behavior-"));
const page = path.join(temp, "test.html");
const profile = path.join(temp, "chrome-profile");
const validFixture = input => ({
  view_id: "ui-behavior:fixture",
  state: "planned",
  work_unit: { work_unit_id: "ui-behavior:fixture", target: "UI behavior fixture", reference_version: "ui-behavior:v1", task_type: "功能开发", roles: [] },
  ...input,
  work_unit: { work_unit_id: "ui-behavior:fixture", target: "UI behavior fixture", reference_version: "ui-behavior:v1", task_type: "功能开发", roles: [], ...input?.work_unit },
});
const snapshot = {
  view_id: "sc-task-view:QA-SC-MOTION-001",
  state: "ready_for_cr",
  work_unit: { work_unit_id: "QA-SC-MOTION-001", target: "accordion rerender", reference_version: "748c46b", task_type: "功能开发", roles: ["req", "dev", "cr", "qa"] },
  role_details: { req: { status: "passed", progress: "25" }, dev: { status: "passed" }, cr: { status: "running", progress: 120 }, qa: { status: "pending", progress: -25 } },
  handoffs: [],
};
const harness = `<!doctype html><html><body><main id="root">${template}</main><script>
window.onerror=(message,source,line,column,error)=>document.body.dataset.scTestError=String(message)+" at "+line+":"+column+" "+error?.stack;
Object.defineProperty(navigator,'languages',{value:['zh-CN']});
const validFixture=${validFixture.toString()};
const render=(target,input,options={})=>window.renderSurveyCorpsTaskView(target,validFixture(input),{systemLocale:'zh-CN',...options});
const rejectSnapshot=(target,input,options={})=>{try{window.renderSurveyCorpsTaskView(target,input,{systemLocale:'zh-CN',...options});return null;}catch(error){return error?.name||'Error';}};
const rejection=(target,input,options={})=>rejectSnapshot(target,validFixture(input),options);
const rejected=(target,input,options={})=>rejection(target,input,options)!==null;
const root=document.getElementById("root");
try {
let toggleAdds=0,toggleRemoves=0;
const add=root.addEventListener.bind(root),remove=root.removeEventListener.bind(root);
root.addEventListener=(type,listener,options)=>{if(type==="toggle")toggleAdds++;return add(type,listener,options)};
root.removeEventListener=(type,listener,options)=>{if(type==="toggle")toggleRemoves++;return remove(type,listener,options)};
const snapshot=${JSON.stringify(snapshot)};
const openRoles=()=>[...root.querySelectorAll("details[data-sc-role][open]")].map(node=>node.dataset.scRole);
const hasProgress=role=>!!root.querySelector('details[data-sc-role="'+role+'"] [role="progressbar"]');
const stateRoot=root.cloneNode(true);stateRoot.removeAttribute('id');document.body.append(stateRoot);
const lifecycleSnapshot={view_id:'lifecycle:A',state:'dev_in_progress',work_unit:{roles:['req','dev']},role_details:{req:{status:'passed'},dev:{status:'running'}}};
const observeLifecycle=()=>({active:[...stateRoot.querySelectorAll('[data-sc-role].is-active')].map(n=>n.dataset.scRole),open:[...stateRoot.querySelectorAll('[data-sc-role][open]')].map(n=>n.dataset.scRole),current:[...stateRoot.querySelectorAll('[aria-current=step]')].map(n=>n.dataset.scRole)});
const lifecycleBefore=JSON.stringify(lifecycleSnapshot),lifecycle={stops:{},repairs:{}};
for(const state of ['needs_user_confirm','paused','waiting','blocked','qa_passed','workflow_ready','completed','complete','done','success','successful','succeeded','failed','cancelled','canceled']){const value={...lifecycleSnapshot,state,role_details:{req:{status:'passed'},dev:{status:'passed'}}};render(stateRoot,value);lifecycle.stops[state]=observeLifecycle();}
for(const state of ['cr_blocked','qa_failed','qa_conditional']){const repairFrom=state==='cr_blocked'?'cr':'qa',roles=state==='cr_blocked'?['req','dev','cr']:['req','dev','cr','qa'],value={view_id:'repair:'+state,state,work_unit:{work_unit_id:'repair',target:'Repair fixture',reference_version:'v1',roles},role_details:{req:{status:'passed'},dev:{status:'running'},cr:{status:state==='cr_blocked'?'blocked':'pending',blocker_type:'test_assets'},qa:{status:'blocked'}},handoffs:[{from:repairFrom,to:'dev',state,handoff_result:'accepted',work_unit_id:'repair',reference_version:'v1',files:['src/app.js'],decision:'Repair verified defect',next_action:'Return to CR before testing'}]};render(stateRoot,value);lifecycle.repairs[state]=observeLifecycle();}
lifecycle.phases={};
for(const [state,owner] of [['ready_for_cr','cr'],['ready_for_qa','qa']])for(const status of ['pending','running']){render(stateRoot,{view_id:'phase:'+state, state,work_unit:{roles:['dev','cr','qa']},role_details:{dev:{status:'passed'},cr:{status:owner==='qa'?'passed':'pending'},qa:{status:'pending'},[owner]:{status}}});lifecycle.phases[state+':'+status]={...observeLifecycle(),label:stateRoot.querySelector('[data-sc-field=state]').textContent};}
lifecycle.qaGate={};
for(const status of ['pending','running','blocked']){
  const input={view_id:'qa-gate:'+String(status),state:'ready_for_qa',work_unit:{roles:['dev','cr','qa']},role_details:{dev:{status:'passed'},cr:status===undefined?{}:{status},qa:{status:'running'}}};
  lifecycle.qaGate[String(status)]=rejection(stateRoot,input);
}
lifecycle.qaGate.unselectedCr=rejection(stateRoot,{view_id:'qa-gate:unselected-cr',state:'ready_for_qa',work_unit:{roles:['qa']},role_details:{cr:{status:'passed'},qa:{status:'running'}}});
render(stateRoot,lifecycleSnapshot);
stateRoot.querySelector('[data-sc-role=dev]').open=false;stateRoot.querySelector('[data-sc-role=req]').open=true;
render(stateRoot,lifecycleSnapshot);lifecycle.sameView=observeLifecycle();
stateRoot.querySelector('[data-sc-role=req]').open=false;
render(stateRoot,lifecycleSnapshot);lifecycle.manuallyClosed=observeLifecycle();
const switched={...lifecycleSnapshot,view_id:'lifecycle:B'};render(stateRoot,switched);lifecycle.newView=observeLifecycle();
stateRoot.querySelector('[data-sc-role=dev]').open=false;stateRoot.querySelector('[data-sc-role=req]').open=true;
render(stateRoot,{...switched,work_unit:{roles:['dev']}});lifecycle.removedSelection=observeLifecycle();
render(stateRoot,{...switched,state:'paused',role_details:{req:{status:'passed'},dev:{status:'passed'}}});lifecycle.paused=observeLifecycle();
render(stateRoot,switched);lifecycle.resumed=observeLifecycle();
lifecycle.unchanged=JSON.stringify(lifecycleSnapshot)===lifecycleBefore;
const focusSnapshot={...switched,role_details:{req:{status:'passed'},dev:{status:'running',subskills:[{name:'tech-select',status:'passed',summary:'方案记录'}]}}},focus={};
const focusRole=()=>stateRoot.querySelector('[data-sc-role=dev] > summary');
render(stateRoot,focusSnapshot);focusRole().focus();focus.initial=document.activeElement===focusRole();
render(stateRoot,focusSnapshot);focus.role=document.activeElement===focusRole();
focusSnapshot.role_details.dev.subskills.push({name:'refactor-with-goal',status:'passed',summary:'已更新记录'});render(stateRoot,focusSnapshot);focus.recordUpdate=document.activeElement===focusRole();
render(stateRoot,{...focusSnapshot,work_unit:{roles:[]}});focus.removedRole=!stateRoot.contains(document.activeElement);
render(stateRoot,focusSnapshot);focusRole().focus();render(stateRoot,{...focusSnapshot,view_id:'focus:new-task'});focus.newTask=!stateRoot.contains(document.activeElement);
const outside=document.createElement('button');document.body.append(outside);outside.focus();render(stateRoot,focusSnapshot);focus.outside=document.activeElement===outside;outside.remove();
stateRoot.remove();
render(root,snapshot);
const defaultPreview=root.__scPreviewRole;
root.querySelector('[data-sc-role="cr"] > summary').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
const initialToggleListeners=toggleAdds-toggleRemoves;
const initial=openRoles(),progress={req:hasProgress("req"),dev:hasProgress("dev"),cr:hasProgress("cr"),qa:hasProgress("qa")};
const waitingSnapshot=structuredClone(snapshot);waitingSnapshot.state="ready_for_qa";waitingSnapshot.role_details={req:{status:"passed"},dev:{status:"passed"},cr:{status:"pending"},qa:{status:"pending"}};render(root,waitingSnapshot);const waitingActive=[...root.querySelectorAll('details[data-sc-role].is-active')].map(node=>node.dataset.scRole);render(root,snapshot);
const finishedDev=structuredClone(waitingSnapshot);finishedDev.state="dev_in_progress";render(root,finishedDev);const finishedDevActive=[...root.querySelectorAll('details[data-sc-role].is-active')].map(node=>node.dataset.scRole);render(root,snapshot);
const flow={roles:[...root.querySelectorAll("details[data-sc-role]")].map(node=>node.dataset.scRole),titles:[...root.querySelectorAll("details[data-sc-role] summary .sc-task-view__role-name > span:first-child")].map(node=>node.textContent),lastRole:root.querySelector("[data-sc-roles]").lastElementChild?.dataset.scRole,extraExitNodes:root.querySelectorAll("[data-sc-exit], .sc-task-view__exit").length,exitTextCount:root.querySelector("[data-sc-roles]").textContent.split("任务出口").length-1,connectorCount:root.querySelectorAll("[data-sc-connector], .sc-task-view__connector").length,firstNode:root.querySelector("[data-sc-roles]").firstElementChild?.dataset.scRole};
const frameBorders={context:getComputedStyle(root.querySelector('[data-sc-root]')),preview:getComputedStyle(root.querySelector('[data-sc-role-preview]')),role:getComputedStyle(root.querySelector('[data-sc-role=cr]')),roleDivider:getComputedStyle(root.querySelector('[data-sc-role=cr] .sc-task-view__role-name')),previewDivider:getComputedStyle(root.querySelector('[data-sc-preview-body] .sc-task-view__detail'))};
const defaults={summary:root.querySelector('[data-sc-preview-summary]').textContent,summaryDom:root.querySelector('[data-sc-preview-summary]').childElementCount,bottomSummary:root.querySelectorAll('[data-sc-task-summary],.sc-task-view__task-summary').length,selected:root.querySelector('[data-sc-selected-roles]').textContent,contextRemoved:!root.querySelector('[data-sc-context]'),namesRemoved:!root.querySelector('[data-sc-agent-name]'),projectMcpsHidden:root.querySelector('[data-sc-project-mcps]').hidden,debugHidden:root.querySelector('[data-sc-play-animation]').hidden,autoMotion:root.querySelector('.sc-task-view').classList.contains('is-entering'),previewHeaders:root.querySelectorAll('.sc-task-view__preview-heading,.sc-task-view__preview-identity,[data-sc-preview-role],[data-sc-preview-state],[data-sc-preview-metrics]').length,frameBorders:{context:frameBorders.context.borderTopWidth,preview:frameBorders.preview.borderTopWidth,role:frameBorders.role.borderTopWidth,roleDivider:frameBorders.roleDivider.borderRightWidth,previewDivider:frameBorders.previewDivider.borderTopWidth},connectorGeometry:[...root.querySelectorAll('.sc-task-view__connector')].map(node=>({before:getComputedStyle(node,"::before").content,after:getComputedStyle(node,"::after").content,headTop:getComputedStyle(node,"::after").borderTopWidth}))};
root.querySelector('details[data-sc-role="cr"]').open=false;
root.querySelector('details[data-sc-role="req"]').open=true;
render(root,snapshot);
const sameSnapshot=openRoles();
const next=structuredClone(snapshot);next.state="ready_for_qa";next.role_details.cr.status="passed";next.role_details.qa.status="running";
render(root,next,{debug:true});
const changedActive=openRoles(),stateBefore=root.querySelector('[data-sc-field="state"]').textContent;
root.querySelector("[data-sc-play-animation]").click();
const afterReplay=openRoles(),stateAfter=root.querySelector('[data-sc-field="state"]').textContent;
const activeToggleListeners=toggleAdds-toggleRemoves;
const debugTrue={hidden:root.querySelector('[data-sc-play-animation]').hidden,replay:root.querySelector('details.is-active').classList.contains('is-manual-replay')};
render(root,next,{debug:'true'});
root.querySelector('[data-sc-play-animation]').click();
const debugString={hidden:root.querySelector('[data-sc-play-animation]').hidden,replay:!!root.querySelector('.is-manual-replay')};
render(root,next);
root.querySelector('[data-sc-play-animation]').click();
const debugDefault={hidden:root.querySelector('[data-sc-play-animation]').hidden,replay:!!root.querySelector('.is-manual-replay')};
render(root,next,{debug:false});root.querySelector('[data-sc-play-animation]').click();
const debugFalse={hidden:root.querySelector('[data-sc-play-animation]').hidden,replay:!!root.querySelector('.is-manual-replay')};
const snapshotDebug=structuredClone(next);snapshotDebug.debug=true;render(root,snapshotDebug);root.querySelector('[data-sc-play-animation]').click();
const debugInSnapshot={hidden:root.querySelector('[data-sc-play-animation]').hidden,replay:!!root.querySelector('.is-manual-replay')};
const supplied=structuredClone(next),payload='<img src=x onerror="window.qaInjected=true">';
supplied.state='completed';
supplied.work_unit={project_name:'kyojin',project_mcps:['codegraph','CodeGraph','filesystem'],target:'明确目标',task_type:'功能开发',roles:['dev','qa'],role_selection_reason:'仅实现和验收；此说明专门用于验证长文本始终在元数据值列内自然换行，且不会挤占左侧标签列。',summary:payload,scope:['当前任务视图'],acceptance:['QA 唯一出口'],environment:'Windows Chrome'};
const invalidProjectMcpRejected=rejected(root,{...supplied,work_unit:{...supplied.work_unit,project_mcps:[payload]}});
supplied.work_unit.metrics={elapsed_ms:90061000};
supplied.role_details.req.agent_name='req-agent';supplied.role_details.dev={status:'passed',agent_name:'dev-agent',metrics:{elapsed_ms:65000}};supplied.role_details.cr.agent_name='cr-agent';
supplied.role_details.qa={status:'passed',agent_name:payload};
supplied.state='ready_for_qa';
render(root,supplied);
supplied.state='completed';supplied.role_details.qa.status='passed';render(root,supplied);
const summary=root.querySelector('[data-sc-preview-summary]');
const metadata=root.querySelector('.sc-task-view__metadata'),taskTypeLabel=metadata.querySelector('dt'),taskTypeValue=metadata.querySelector('dd'),reasonValue=metadata.querySelector('[data-sc-field=role_selection_reason]'),metadataRect=metadata.getBoundingClientRect(),taskTypeLabelRect=taskTypeLabel.getBoundingClientRect(),taskTypeValueRect=taskTypeValue.getBoundingClientRect(),reasonValueRect=reasonValue.getBoundingClientRect(),metadataStyles=getComputedStyle(metadata),reasonStyles=getComputedStyle(reasonValue),metadataLayout={className:metadata.className,gridTemplateColumns:metadataStyles.gridTemplateColumns,alignItems:metadataStyles.alignItems,labelTextAlign:getComputedStyle(taskTypeLabel).textAlign,labelValueTopDelta:Math.abs(taskTypeLabelRect.top-taskTypeValueRect.top),valueStartsAfterLabel:taskTypeValueRect.left>=taskTypeLabelRect.right,reasonWraps:reasonValueRect.height>parseFloat(reasonStyles.lineHeight),reasonFits:reasonValueRect.right<=metadataRect.right+1};
const projectMcps=root.querySelector('[data-sc-project-mcps]'),provided={headerText:root.querySelector('.sc-task-view__header').innerText,taskType:root.querySelector('[data-sc-field=task_type]').textContent,selected:root.querySelector('[data-sc-selected-roles]').textContent,reason:root.querySelector('[data-sc-field=role_selection_reason]').textContent,summary:summary.querySelector('p').textContent,summaryTitle:summary.querySelector('h3')?.textContent,summaryInsideAside:summary.closest('[data-sc-role-preview]')===root.querySelector('[data-sc-role-preview]'),visibleSummaryCount:[...root.querySelectorAll('[data-sc-preview-summary]')].filter(n=>n.checkVisibility({visibilityProperty:true})).length,summaryAfterQA:!!(root.querySelector('[data-sc-role=qa]').compareDocumentPosition(summary)&Node.DOCUMENT_POSITION_FOLLOWING),roleCount:root.querySelectorAll('details[data-sc-role]').length,contextRemoved:!root.querySelector('[data-sc-context]'),namesRemoved:!root.querySelector('[data-sc-agent-name]'),projectMcps:{hidden:projectMcps.hidden,open:projectMcps.open,count:root.querySelector('[data-sc-project-mcp-count]').textContent,names:[...root.querySelectorAll('[data-sc-project-mcp-list] li')].map(node=>node.textContent)},injectedElements:root.querySelectorAll('img').length,metadataLayout};
provided.metrics={taskElapsed:root.querySelector('[data-sc-metric=task-elapsed]').textContent,devElapsed:root.querySelector('[data-sc-role=dev] > summary .sc-task-view__role-elapsed > span').textContent,roleMetricCount:root.querySelectorAll('[data-sc-role=dev] > summary .sc-task-view__role-elapsed > span').length};
const invalidMetrics=[];
for(const [owner,value] of [['task',-1],['task',1.5],['role',-1],['role',1.5]]){const input=validFixture(structuredClone(supplied));if(owner==='task')input.work_unit.metrics={elapsed_ms:value};else input.role_details.dev.metrics={elapsed_ms:value};invalidMetrics.push(rejection(root,input));}
delete supplied.work_unit.metrics;delete supplied.role_details.dev.metrics;render(root,supplied);
const missingMetrics=[root.querySelector('[data-sc-metric=task-elapsed]').textContent,...[...root.querySelectorAll('[data-sc-role=dev] > summary .sc-task-view__role-elapsed > span')].map(node=>node.textContent)];
supplied.work_unit.metrics={elapsed_ms:90061000};supplied.role_details.dev.metrics={elapsed_ms:65000};render(root,supplied);
delete supplied.role_details.qa.agent_name;delete supplied.work_unit.summary;delete supplied.work_unit.project_mcps;render(root,supplied);
const removed={headerText:root.querySelector('.sc-task-view__header').innerText,contextRemoved:!root.querySelector('[data-sc-context]'),namesRemoved:!root.querySelector('[data-sc-agent-name]'),projectMcpsHidden:root.querySelector('[data-sc-project-mcps]').hidden,summary:root.querySelector('[data-sc-preview-summary] .sc-task-view__summary-content')?.textContent||null,summaryTitle:root.querySelector('[data-sc-preview-summary] h3')?.textContent||null,summaryBodyNodes:root.querySelectorAll('[data-sc-preview-summary] section,[data-sc-preview-summary] p,[data-sc-preview-summary] ul,[data-sc-preview-summary] li').length};
const conclusionCases=[];
for(const item of [
  {name:'terminal-without-summary',state:'workflow_ready',finished:false,running:false,summary:null,expected:null},
  {name:'terminal-with-explicit-summary',state:'workflow_ready',finished:false,running:false,summary:'显式提供的任务结论',expected:'显式提供的任务结论'},
  {name:'verified-only',state:'workflow_ready',finished:false,running:false,summary:null,verified:['独立验证'],expected:'独立验证'},
  {name:'blocked-without-summary',state:'cr_blocked',finished:true,running:false,summary:null,expected:null},
  {name:'running-with-summary',state:'dev_in_progress',finished:false,running:true,summary:'尚未结束的明确摘要',expected:null},
]){
  const details={dev:{status:item.running?'running':'passed'},cr:{status:item.state==='cr_blocked'?'blocked':'passed'},qa:{status:'pending'}};
  const work_unit={roles:['dev','cr','qa'],execution_finished:item.finished};if(item.summary)work_unit.summary=item.summary;if(item.verified)work_unit.verified_scope=item.verified;
  const input={view_id:'conclusion:'+item.name,state:item.state,work_unit,role_details:details};
  render(root,input);
  const summary=root.querySelector('[data-sc-preview-summary] .sc-task-view__summary-content');
  let hover=null,focused=null;
  if(item.expected&&innerWidth>560){
    roleSummary('dev').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));hover={text:summary.textContent,owner:owner()};
    roleSummary('dev').dispatchEvent(new PointerEvent('pointerout',{bubbles:true,relatedTarget:document.body}));
    roleSummary('dev').focus();focused={text:summary.textContent,owner:owner()};roleSummary('dev').blur();
  }
  conclusionCases.push({name:item.name,visible:!!summary, text:summary?.textContent||'',expected:item.expected,hover,focused,bodyNodes:summary?.querySelectorAll('section,p,ul,li').length||0});
}
const roleCases={pending:'待开始',running:'进行中',passed:'通过',blocked:'阻断',needs_user_confirm:'待用户确认'};
supplied.state='ready_for_qa';supplied.work_unit.roles=['dev','cr','qa'];supplied.role_details.dev={status:'passed'};supplied.role_details.cr={status:'passed'};
const roleStatuses={};const roleStatusClasses={};for(const status of Object.keys(roleCases)){supplied.role_details.qa.status=status;render(root,supplied);const node=root.querySelector('[data-sc-role=qa] .sc-task-view__role-state');roleStatuses[status]=node.textContent;roleStatusClasses[status]=node.className;}
supplied.role_details.qa.status='passed';
const globalCases={confirmed:'待开始',planned:'待开始',dev_in_progress:'开发中',ready_for_cr:'审查中',cr_blocked:'审查阻断',ready_for_qa:'测试中',qa_failed:'测试失败',qa_conditional:'测试条件通过',qa_passed:'完成核验中',workflow_ready:'任务完成',passed:'任务完成',qa_success:'任务完成',completed:'任务完成',complete:'任务完成',done:'任务完成',success:'任务完成',successful:'任务完成',succeeded:'任务完成',failed:'失败',paused:'已暂停',waiting:'等待中',cancelled:'已取消',canceled:'已取消',needs_user_confirm:'等待用户确认',needs_revalidation:'需要重新验证',needs_revision:'需要修订',blocked:'已阻断'};
const globalStatuses={};const globalStatusClasses={};for(const state of Object.keys(globalCases)){supplied.state=state;render(root,supplied);const node=root.querySelector('[data-sc-field=state]');globalStatuses[state]=node.textContent;globalStatusClasses[state]=node.className;}
const unknown={global:rejection(root,{...supplied,state:payload}),role:rejection(root,{...supplied,role_details:{...supplied.role_details,qa:{...supplied.role_details.qa,status:payload}}}),img:root.querySelectorAll('img').length};
const prototypeFallbacks=[];for(const status of ['constructor','__proto__','toString'])prototypeFallbacks.push(rejection(root,{...supplied,role_details:{...supplied.role_details,qa:{...supplied.role_details.qa,status}}}));
const pendingBodies=[];for(const role of ['req','dev','cr','qa']){const pending=structuredClone(next),names={req:'align-with-visuals',dev:'tech-select',cr:'review-with-goal',qa:'test-with-goal'};for(const name of ['req','dev','cr','qa'])if(pending.work_unit.roles.includes(name))pending.role_details[name]={status:'pending'};pending.role_details[role]={status:'pending',summary:payload,evidence:[payload],risks:[payload],next_action:payload,metrics:{elapsed_ms:99},subskills:[{name:names[role],status:'pending',summary:payload}]};render(root,pending);const body=root.querySelector('[data-sc-role='+role+'] > [data-sc-detail-body]');pendingBodies.push({role,text:body.textContent,children:body.childElementCount,controls:body.querySelectorAll('summary,button,input,a').length});}
const boundaries=[];
const observe=()=>({roles:[...root.querySelectorAll('details[data-sc-role]')].map(n=>n.dataset.scRole),active:[...root.querySelectorAll('details.is-active')].map(n=>n.dataset.scRole),open:openRoles(),state:root.querySelector('[data-sc-field=state]').textContent});
for(const roles of [[],['dev','cr'],['qa','dev']]){const role_details=Object.fromEntries(roles.map(role=>[role,{status:'pending'}]));if(roles.includes('dev')&&roles.includes('cr'))role_details.dev.status='running';render(root,{view_id:'boundary:'+roles.join('-'),work_unit:{roles},role_details,state:'dev_in_progress'});boundaries.push(observe());}
const invalidRoles=[];for(const roles of ['qa',['invalid'],['dev','dev'],['qa','dev']])invalidRoles.push(rejection(root,{view_id:'invalid-roles:'+String(roles),state:'dev_in_progress',work_unit:{roles},role_details:{dev:{status:'running'},qa:{status:'pending'}}}));
render(root,{view_id:'excluded-role',state:'dev_in_progress',work_unit:{roles:['qa']},role_details:{qa:{status:'pending'}}});const excludedFallback=observe();
const invalidStates=[];for(const [index,state] of [null,[],{}, {toString:null},true,42,'__proto__','unknown-state'].entries())invalidStates.push(rejection(root,{view_id:'invalid:'+index,state,work_unit:{roles:['dev']},role_details:{dev:{status:'pending'}}}));
const invalidSnapshots=[undefined,null,[],{}, {view_id:'missing-state',work_unit:{roles:[]}}, {view_id:'missing-work-unit',state:'planned'}, {view_id:'missing-work-unit-id',state:'planned',work_unit:{target:'t',reference_version:'v1',roles:[]}}, {view_id:'missing-target',state:'planned',work_unit:{work_unit_id:'w',reference_version:'v1',roles:[]}}, {view_id:'missing-version',state:'planned',work_unit:{work_unit_id:'w',target:'t',roles:[]}}];
const contractFailures=invalidSnapshots.map(input=>rejectSnapshot(root,input));
const emptyViewInput={view_id:'empty-roles',state:'planned',work_unit:{roles:[]}};render(root,emptyViewInput);const emptyView=observe();
// SC-HIDE-MISSING, P1: blank detail fields disappear while supplied values and semantic state messages remain.
const missingData=[];
for(const [name,value] of [['zero',0],['false',false],['literal','未提供'],['malicious',payload],['absent'],['undefined',undefined],['null',null],['empty-string',''],['empty-array',[]],['mixed',[undefined,null,'','  ',0,false,'未提供',payload]]]){
  const work={roles:['dev']},detail={status:'passed'};
  if(name!=='absent'){for(const field of ['summary','evidence','risks','next_action'])detail[field]=value;if(typeof value==='string'&&value!==''){work.target=value;work.task_type='功能开发';work.role_selection_reason=value;}}
  const input={view_id:'missing-data:'+name,state:'dev_in_progress',work_unit:work,role_details:{dev:detail}};
  if(['zero','false','null','empty-array','mixed'].includes(name)){missingData.push({name,error:rejection(root,validFixture(input))});continue;}
  render(root,input);
  const body=root.querySelector('[data-sc-role=dev] > [data-sc-detail-body]'),headings=[...body.querySelectorAll(':scope > section > h3')];
  missingData.push({name,metadata:['target','task_type','role_selection_reason'].map(field=>root.querySelector('[data-sc-field='+field+']').textContent),headings:headings.map(node=>node.textContent),contents:headings.map(node=>({text:node.nextElementSibling.textContent,items:[...node.nextElementSibling.querySelectorAll('li')].map(item=>item.textContent),children:node.nextElementSibling.childElementCount})),injectedElements:root.querySelectorAll('img').length,executed:window.qaInjected===true});
}
const missingStateLabels=[];for(const status of [undefined,null,'']){const detail={subskills:[{name:'tech-select',status:'passed',summary:'有效记录'}]};if(status!==undefined)detail.status=status;const input={view_id:'role-status:'+String(status),state:'dev_in_progress',work_unit:{roles:['dev']},role_details:{dev:detail}};missingStateLabels.push({error:rejection(root,input)});}
const elapsedBoundaries=[];for(const elapsed of [0,1,999,1000]){const sample={view_id:'elapsed:'+elapsed,state:'completed',work_unit:{metrics:{elapsed_ms:elapsed},roles:[]}};render(root,sample);elapsedBoundaries.push(root.querySelector('[data-sc-metric=task-elapsed]').textContent);}
const realNow=Date.now,telemetryNow=Date.UTC(2026,11,8,12);Date.now=()=>telemetryNow;
const telemetryCases={};
const withoutTelemetry={view_id:'current-without-telemetry',state:'dev_in_progress',work_unit:{roles:[],git:{repository:'repo',branch:'main'}}};render(root,withoutTelemetry);
telemetryCases.withoutTelemetry={hidden:root.querySelector('[data-sc-telemetry]').hidden,branch:root.querySelector('[data-sc-git]').textContent,statusColumn:root.querySelector('[data-sc-field=state]').parentElement===root.querySelector('.sc-task-view__topbar')};
const samples=(retryCount)=>Array.from({length:10},(_,index)=>({observed_at_ms:telemetryNow-(9-index)*1000,retried:index<retryCount}));
const telemetrySnapshot={view_id:'telemetry:boundary',state:'dev_in_progress',work_unit:{roles:[],git:{repository:'repo',branch:'main'},telemetry:{context:{input_tokens:51,window_tokens:200,observed_at_ms:telemetryNow-3600000},request_samples:samples(3)}}};
render(root,telemetrySnapshot);
const pack=root.querySelector('[data-sc-request-pack]'),icon=root.querySelector('[data-sc-request-icon]'),usage=root.querySelector('[data-sc-context-usage]'),track=root.querySelector('[data-sc-usage-track]');
telemetryCases.boundary={fill:root.querySelector('[data-sc-usage-fill]').style.width,visibleText:usage.innerText.trim(),usageTooltip:usage.title,meterValue:track.getAttribute('aria-valuenow'),meterText:track.getAttribute('aria-valuetext'),state:pack.dataset.state,aria:icon.getAttribute('aria-label'),tooltip:icon.getAttribute('title'),branchBeforeUsage:root.querySelector('[data-sc-git]').compareDocumentPosition(usage)&Node.DOCUMENT_POSITION_FOLLOWING,usageBeforeIcon:usage.compareDocumentPosition(icon)&Node.DOCUMENT_POSITION_FOLLOWING};
telemetryCases.thresholds={};
for(const count of [0,3,4,7,8,10]){
 const sampleSnapshot={view_id:'telemetry:threshold:'+count,state:'dev_in_progress',work_unit:{roles:[],telemetry:{request_samples:samples(count)}}};
 render(root,sampleSnapshot);
 telemetryCases.thresholds[count]={state:root.querySelector('[data-sc-request-pack]').dataset.state,label:root.querySelector('[data-sc-request-icon]').getAttribute('aria-label')};
}
render(root,telemetrySnapshot);
Object.defineProperty(navigator,'onLine',{value:false,configurable:true});
window.dispatchEvent(new Event('offline'));
telemetryCases.offline={state:pack.dataset.state,aria:icon.getAttribute('aria-label'),x:getComputedStyle(root.querySelector('[data-sc-offline-x]')).display};
Object.defineProperty(navigator,'onLine',{value:true,configurable:true});
window.dispatchEvent(new Event('online'));
telemetryCases.online={state:pack.dataset.state,aria:icon.getAttribute('aria-label'),x:getComputedStyle(root.querySelector('[data-sc-offline-x]')).display};
const staleSnapshot=structuredClone(telemetrySnapshot);staleSnapshot.work_unit.telemetry.context.observed_at_ms=telemetryNow-3600001;render(root,staleSnapshot);
telemetryCases.expired={visibleText:usage.innerText.trim(),usageTooltip:usage.title,fill:root.querySelector('[data-sc-usage-fill]').style.width,trackDisplay:getComputedStyle(track).display,meterRole:track.getAttribute('role'),meterText:track.getAttribute('aria-valuetext'),iconState:root.querySelector('[data-sc-request-pack]').dataset.state};
render(root,{view_id:'telemetry:empty',state:'dev_in_progress',work_unit:{roles:[],telemetry:{}}});
telemetryCases.empty={context:usage.innerText.trim(),fill:root.querySelector('[data-sc-usage-fill]').style.width,trackDisplay:getComputedStyle(track).display,state:root.querySelector('[data-sc-request-pack]').dataset.state,aria:root.querySelector('[data-sc-request-icon]').getAttribute('aria-label'),tooltip:root.querySelector('[data-sc-request-icon]').getAttribute('title'),red:getComputedStyle(root.querySelector('[data-sc-request-icon]')).color};
render(root,{view_id:'telemetry:partial',state:'dev_in_progress',work_unit:{roles:[],telemetry:{request_samples:samples(0).slice(0,9)}}});
telemetryCases.partial={state:pack.dataset.state,aria:icon.getAttribute('aria-label')};
Date.now=()=>telemetryNow+2000;
const confirmedSnapshot={view_id:'telemetry:confirmed',state:'dev_in_progress',work_unit:{roles:[],telemetry:{request_samples:samples(3).map(sample=>({...sample,observed_at_ms:sample.observed_at_ms-1000})),final_disconnect_at_ms:telemetryNow+1000}}};render(root,confirmedSnapshot);
telemetryCases.confirmed={state:root.querySelector('[data-sc-request-pack]').dataset.state,label:root.querySelector('[data-sc-request-icon]').getAttribute('aria-label'),x:getComputedStyle(root.querySelector('[data-sc-offline-x]')).display,color:getComputedStyle(root.querySelector('[data-sc-request-icon]')).color};
window.dispatchEvent(new Event('online'));
telemetryCases.confirmedAfterOnline={state:pack.dataset.state,aria:icon.getAttribute('aria-label')};
confirmedSnapshot.work_unit.telemetry.request_samples.shift();confirmedSnapshot.work_unit.telemetry.request_samples.push({observed_at_ms:telemetryNow+2000,retried:false});
render(root,confirmedSnapshot);
telemetryCases.recovered={state:pack.dataset.state,aria:icon.getAttribute('aria-label')};
Date.now=realNow;
const result={missingData,missingStateLabels,pendingBodies,focus,lifecycle,boundaries,excludedFallback,invalidStates,invalidRoles,contractFailures,emptyView,defaultPreview,initial,sameSnapshot,changedActive,afterReplay,stateBefore,stateAfter,progress,waitingActive,finishedDevActive,flow,defaults,debugTrue,debugString,debugDefault,debugFalse,debugInSnapshot,provided,invalidMetrics,missingMetrics,elapsedBoundaries,telemetryCases,payload,invalidProjectMcpRejected,removed,roleCases,roleStatuses,roleStatusClasses,globalCases,globalStatuses,globalStatusClasses,unknown,prototypeFallbacks,toggleAdds,toggleRemoves,initialToggleListeners,activeToggleListeners};
document.body.dataset.scTestResult=JSON.stringify({...result,conclusionCases});
} catch(error) { document.body.dataset.scTestError=String(error)+" "+error?.stack; }
</script></body></html>`;

// QA role-subskills-auto-height, P1: every valid record retains its input order and running state.
const roleLineCases = [
  {"name":"active-running-priority","status":"running","skills":[{"name":"tech-select","status":"running","summary":"执行记录"},{"name":"refactor-with-goal","status":"passed","summary":"历史记录"}],"active":true,"texts":["tech-select","refactor-with-goal"],"runningIndex":0},
  {"name":"active-last-running","status":"running","skills":[{"name":"tech-select","status":"running","summary":"首项"},{"name":"bug-fix","status":"running","summary":"后项"},{"name":"optimize","status":"completed","summary":"历史"}],"active":true,"texts":["tech-select","bug-fix","optimize"],"runningIndices":[0,1]},
  {"name":"active-exact-running","status":"running","skills":[{"name":"tech-select","status":"running","summary":"精确状态"},{"name":"refactor-with-goal","status":" RUNNING ","summary":"非精确状态"}],"active":true,"texts":["tech-select","refactor-with-goal"],"runningIndex":0},
  {"name":"active-without-running-record","status":"running","skills":[{"name":"tech-select","status":"preparing","summary":"非运行状态"},{"name":"refactor-with-goal","status":"passed","summary":"后项"}],"active":true,"texts":["tech-select","refactor-with-goal"],"runningIndex":-1},
  {"name":"passed-history","status":"passed","skills":[{"name":"tech-select","status":"running","summary":"旧进行中"},{"name":"refactor-with-goal","status":"passed","summary":"已完成"}],"active":false,"texts":["tech-select","refactor-with-goal"],"runningIndex":-1},
  {"name":"stopped-history","state":"completed","status":"running","reject":"TypeError","skills":[{"name":"tech-select","status":"running","summary":"旧执行"},{"name":"refactor-with-goal","status":"passed","summary":"后项"}],"active":false,"texts":["tech-select","refactor-with-goal"],"runningIndex":-1},
  {"name":"conflicting-activity-history","status":"running","conflict":true,"reject":"TypeError","skills":[{"name":"tech-select","status":"running","summary":"执行"},{"name":"refactor-with-goal","status":"passed","summary":"后项"}],"active":false,"texts":["tech-select","refactor-with-goal"],"runningIndex":-1},
  {"name":"pending-blank","status":"pending","skills":[{"name":"tech-select","status":"running","summary":"不得展示"}],"active":false,"texts":[],"runningIndex":-1},
  {"name":"invalid-record-filter","status":"running","skills":[null,"tech-select",{},{"name":"test-with-goal","summary":"错误所属"},{"name":"constructor","summary":"非法名称"},{"name":"tech-select","status":"running","evidence":["有效证据"]},{"name":"refactor-with-goal","status":"running","goal":42,"summary":{"bad":true},"options":["不足以成有效记录"]}],"active":true,"texts":["tech-select"],"runningIndex":0,"reject":"TypeError"},
  {"name":"no-valid-record","status":"passed","skills":[{"name":"tech-select","status":"running","summary":"  ","evidence":[null," "]}],"active":false,"texts":[],"runningIndex":-1,"reject":"TypeError"},
  {"name":"missing-records","status":"passed","active":false,"texts":[],"runningIndex":-1},
  {"name":"nonarray-records","status":"passed","skills":{"name":"tech-select","summary":"不可视为数组"},"active":false,"texts":[],"runningIndex":-1,"reject":"TypeError"},
  {"name":"missing-role-status-history","skills":[{"name":"tech-select","summary":"已有记录"}],"active":false,"texts":["tech-select"],"runningIndex":-1,"reject":"TypeError"},
  {"name":"long-name","status":"running","skills":[{"name":"refactor-with-goal","summary":"长名称","status":"running"}],"active":true,"texts":["refactor-with-goal"],"runningIndex":0},
  {"name":"req-history","role":"req","status":"passed","skills":[{"name":"align-with-visuals","summary":"对齐记录","status":"passed"}],"active":false,"texts":["align-with-visuals"],"runningIndex":-1},
  {"name":"cr-history","role":"cr","status":"passed","skills":[{"name":"review-with-goal","summary":"审查记录","status":"passed"},{"name":"review-with-goal","status":"passed","summary":"后轮审查记录"}],"active":false,"texts":["review-with-goal","review-with-goal"],"runningIndex":-1},
  {"name":"qa-active","role":"qa","status":"running","skills":[{"name":"test-with-goal","summary":"测试记录","status":"running"},{"name":"test-with-goal","status":"passed","summary":"测试历史仍仅同一名称"}],"active":true,"texts":["test-with-goal","test-with-goal"],"runningIndex":0},
  {"name":"guided-debugging","role":"dev","status":"blocked","skills":[{"name":"guide-debug","status":"waiting_user","summary":"等待用户回传只读检查结果"}],"active":false,"texts":["guide-debug"],"runningIndex":-1},
  {"name":"qa-guided-debugging","role":"qa","status":"blocked","crStatus":"passed","skills":[{"name":"guide-debug","status":"waiting_user","summary":"等待用户回传环境复现证据"}],"active":false,"texts":["guide-debug"],"runningIndex":-1},
  {"name":"duplicate-prior-running","status":"running","skills":[{"name":"tech-select","status":"running","summary":"前轮执行"},{"name":"tech-select","status":"completed","summary":"后轮完成"}],"active":true,"texts":["tech-select","tech-select"],"runningIndex":0},
  {"name":"duplicate-empty-running","status":"running","skills":[{"name":"tech-select","status":"running"},{"name":"tech-select","status":"completed","summary":"有效完成"}],"active":true,"texts":["tech-select","tech-select"],"runningIndex":0},
  {"name":"duplicate-last-running","status":"running","skills":[{"name":"tech-select","status":"completed","summary":"前轮完成"},{"name":"tech-select","status":"running","summary":"后轮执行"}],"active":true,"texts":["tech-select","tech-select"],"runningIndex":1},
  {"name":"unknown-subskill-static","status":"running","skills":[{"name":"tech-select","status":"unknown","summary":"未知状态记录"}],"active":true,"texts":["tech-select"],"runningIndex":-1},
  {"name":"unknown-role-static","status":"unknown","reject":"TypeError","skills":[{"name":"tech-select","status":"running","summary":"旧活动记录"}],"active":false,"texts":["tech-select"],"runningIndex":-1},
  {"name":"running-no-data-static","status":"running","active":true,"texts":[],"runningIndex":-1},
  {"name":"global-blocked-static","state":"blocked","status":"running","reject":"TypeError","skills":[{"name":"tech-select","status":"running","summary":"已停止"}],"active":false,"texts":["tech-select"],"runningIndex":-1},
  {"name":"role-blocked-static","status":"blocked","skills":[{"name":"tech-select","status":"running","summary":"阻断角色"}],"active":false,"texts":["tech-select"],"runningIndex":-1},
  {"name":"qa-gated-static","role":"qa","status":"pending","crStatus":"pending","skills":[],"active":false,"texts":[],"runningIndex":-1}
];

const visualHarness = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main id="root">${template}</main><script>
window.onerror=(message,source,line,column,error)=>parent.postMessage({scVisualError:String(message)+" at "+line+":"+column+" "+error?.stack},'*');
Object.defineProperty(navigator,'languages',{value:['zh-CN'],configurable:true});
const validFixture=${validFixture.toString()};
const render=(target,input,options={})=>window.renderSurveyCorpsTaskView(target,validFixture(input),{systemLocale:'zh-CN',...options});
const rejectSnapshot=(target,input,options={})=>{try{window.renderSurveyCorpsTaskView(target,input,{systemLocale:'zh-CN',...options});return null;}catch(error){return error?.name||'Error';}};
const rejection=(target,input,options={})=>rejectSnapshot(target,validFixture(input),options);
const rejected=(target,input,options={})=>rejection(target,input,options)!==null;
const root=document.getElementById('root'),snapshot=${JSON.stringify(snapshot)};
snapshot.role_details.cr.status='passed';
// The same fixtures run at exact 360/960 iframe widths; observed DOM is the oracle.
const lineRoot=root.cloneNode(true);lineRoot.removeAttribute('id');document.body.append(lineRoot);
const lineCases=${JSON.stringify(roleLineCases)},roleLines=[];
for(const item of lineCases){
  document.activeElement?.blur();const role=item.role||'dev';
  // A narrow desktop embed exercises real clipping with the longest allowed name.
  lineRoot.style.width=item.name==='long-name'&&innerWidth>560?'560px':'';lineRoot.style.maxWidth='100%';
  const input={view_id:'role-line:'+item.name,state:item.state||'dev_in_progress',work_unit:{roles:['req','dev','cr','qa']},role_details:{req:{status:'passed'},dev:{status:'passed'},cr:{status:'passed'},qa:{status:'pending'}}};
  const detail={metrics:{elapsed_ms:1000},subskills:item.skills,next_action:'ROLE_NEXT_SHOULD_NOT_RENDER'};if(Object.hasOwn(item,'status'))detail.status=item.status;input.role_details[role]=detail;if(item.conflict)input.role_details.cr.status='running';if(item.crStatus)input.role_details.cr.status=item.crStatus;
  const before=JSON.stringify(input);if(item.reject){roleLines.push({name:item.name,error:rejection(lineRoot,validFixture(input))});continue;}render(lineRoot,input);
  const card=lineRoot.querySelector('[data-sc-role='+role+']'),summary=card.querySelector(':scope > summary'),body=card.querySelector(':scope > [data-sc-detail-body]');
  const lines=[...summary.querySelectorAll('.sc-task-view__role-subskill')].map(line=>{const styles=getComputedStyle(line),rect=line.getBoundingClientRect(),previous=line.previousElementSibling;return {text:line.textContent,title:line.title,children:line.childElementCount,below:!previous||rect.top>=previous.getBoundingClientRect().bottom-1,height:rect.height,lineHeight:parseFloat(styles.lineHeight),whiteSpace:styles.whiteSpace,overflow:styles.overflow,textOverflow:styles.textOverflow,animation:styles.animationName,color:styles.color,gradient:styles.backgroundImage,shimmer:line.classList.contains('is-status-running'),clipped:line.scrollWidth>line.clientWidth,fits:rect.right<=summary.getBoundingClientRect().right+1};});
  roleLines.push({name:item.name,lines,count:lines.length,removedUI:lineRoot.querySelectorAll('[data-sc-subskills],[data-sc-subskill],[data-sc-preview-subskill],[data-sc-subskill-field]').length,controls:body.querySelectorAll('details,summary,button,input,select,a').length,active:card.classList.contains('is-active'),unchanged:before===JSON.stringify(input),headings:[...body.querySelectorAll(':scope > section > h3')].map(node=>node.textContent),nextAbsent:!lineRoot.textContent.includes('ROLE_NEXT_SHOULD_NOT_RENDER')});
}
// QA role-subskills-auto-height: updates replace the authoritative list without retaining removed history.
const laneSample=scope=>{const lane=scope.querySelector('.sc-task-view__role-lane').getBoundingClientRect(),last=scope.querySelector('[data-sc-roles]').lastElementChild.getBoundingClientRect(),frame=scope.querySelector('[data-sc-lane-frame]').getBoundingClientRect(),preview=scope.querySelector('[data-sc-role-preview]').getBoundingClientRect();return {height:lane.height,end:lane.bottom-last.bottom,frameEnd:frame.bottom-lane.bottom,previewVisible:preview.width>0,previewTopDelta:preview.top-frame.top,previewBottomDelta:preview.bottom-frame.bottom};};
const listHeights=[],heightPool=['tech-select','refactor-with-goal','bug-fix','bug-cause','optimize'].map((name,index)=>({name,status:'passed',summary:'历史记录'+index}));
const heightSpecs=[{key:'zero',skills:[]},{key:'one',skills:heightPool.slice(0,1)},{key:'three',skills:heightPool.slice(0,3)},{key:'five',skills:heightPool},{key:'duplicates',skills:[...heightPool,...heightPool]},{key:'shrink-one',skills:heightPool.slice(0,1)},{key:'remove-all',skills:[]},{key:'reorder',skills:[heightPool[4],heightPool[1],heightPool[0]]},{key:'nonarray-update',reject:'TypeError',skills:{name:'tech-select',summary:'不得保留'}}];
for(const item of heightSpecs){
  document.activeElement?.blur();lineRoot.style.width='';const input={view_id:'height:updates',state:'dev_in_progress',work_unit:{roles:['req','dev','cr','qa']},role_details:{req:{status:'passed'},dev:{status:'running',subskills:item.skills},cr:{status:'pending'},qa:{status:'pending'}}},before=JSON.stringify(input);if(item.reject){listHeights.push({key:item.key,error:rejection(lineRoot,input)});continue;}render(lineRoot,input);
  if(innerWidth>560)lineRoot.querySelector('[data-sc-role=dev] > summary').focus();
  const card=lineRoot.querySelector('[data-sc-role=dev]'),summary=card.querySelector(':scope > summary'),summaryRect=summary.getBoundingClientRect(),link=summary.querySelector('[data-sc-preview-link]').getBoundingClientRect(),workspace=lineRoot.querySelector('[data-sc-workspace]'),preview=lineRoot.querySelector('[data-sc-role-preview]'),previewRect=preview.getBoundingClientRect(),contextRect=lineRoot.querySelector('[data-sc-root]').getBoundingClientRect(),columns=getComputedStyle(workspace).gridTemplateColumns.split(' ').map(parseFloat),viewSize=()=>{const box=lineRoot.querySelector('.sc-task-view').getBoundingClientRect();return [box.width,box.height];},initial=viewSize();
  const borderWidths=node=>['Top','Right','Bottom','Left'].map(side=>getComputedStyle(node)['border'+side+'Width']);let interaction=null;
  if(innerWidth>560){const other=lineRoot.querySelector('[data-sc-role=cr] > summary');other.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));const hovered=viewSize();other.dispatchEvent(new PointerEvent('pointerout',{bubbles:true,relatedTarget:document.body}));other.focus();const focused=viewSize();other.blur();interaction={hovered,focused,returned:viewSize()};}
  listHeights.push({key:item.key,lane:laneSample(lineRoot),names:[...summary.querySelectorAll('.sc-task-view__role-subskill')].map(node=>node.textContent),summaryHeight:summaryRect.height,unchanged:before===JSON.stringify(input),initial,interaction,linkCenter:innerWidth>560?Math.abs(link.top+link.height/2-summaryRect.top-summaryRect.height/2):null,arrowCenters:[...lineRoot.querySelectorAll('.sc-task-view__connector')].map(node=>{const box=node.getBoundingClientRect(),previous=node.previousElementSibling.getBoundingClientRect(),next=node.nextElementSibling.getBoundingClientRect();return [Math.abs(box.left+box.width/2-previous.left-previous.width/2),Math.abs(box.left+box.width/2-next.left-next.width/2)];}),previewWidth:innerWidth>560?previewRect.width:null,expectedPreviewWidth:innerWidth>560?columns[1]*.9+27:null,rightDelta:innerWidth>560?Math.abs(previewRect.right-contextRect.right):null,borders:[borderWidths(card),borderWidths(preview),borderWidths(lineRoot.querySelector('[data-sc-root]'))],fits:document.documentElement.scrollWidth<=innerWidth});
}

document.activeElement?.blur();lineRoot.style.width='';const interaction={view_id:'role-line:interaction',state:'dev_in_progress',work_unit:{roles:['dev','cr'],summary:'完成',next_action:'任务总结后续'},role_details:{dev:{status:'running',next_action:'ROLE_NEXT_SHOULD_NOT_RENDER',subskills:[{name:'tech-select',status:'running',summary:'方案'},{name:'refactor-with-goal',status:'passed',summary:'完整历史记录'}]},cr:{status:'passed',next_action:'ROLE_NEXT_SHOULD_NOT_RENDER',subskills:[{name:'review-with-goal',status:'passed',summary:'审查记录'}]}}};
const interactionBefore=JSON.stringify(interaction);render(lineRoot,interaction);
const roleSummary=role=>lineRoot.querySelector('[data-sc-role='+role+'] > summary'),owner=()=>lineRoot.querySelector('[data-sc-preview-link]:not([hidden])')?.closest('[data-sc-role]').dataset.scRole,geometry=()=>{const rect=lineRoot.querySelector('.sc-task-view').getBoundingClientRect();return [rect.width,rect.height];};
 let lineInteraction=null;if(innerWidth>560){const frameDelta=()=>{const frame=lineRoot.querySelector('[data-sc-lane-frame]').getBoundingClientRect(),preview=lineRoot.querySelector('[data-sc-role-preview]').getBoundingClientRect();return [Math.abs(preview.top-frame.top),Math.abs(preview.bottom-frame.bottom)];};roleSummary('dev').focus();roleSummary('cr').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));const hovered={owner:owner(),frameDelta:frameDelta(),focus:document.activeElement===roleSummary('dev')};roleSummary('cr').dispatchEvent(new PointerEvent('pointerout',{bubbles:true,relatedTarget:document.body}));const returned=owner();roleSummary('cr').focus();const focused={owner:owner(),frameDelta:frameDelta(),focus:document.activeElement===roleSummary('cr')};lineInteraction={hovered,returned,focused};}
const inlineNextAbsent=[...lineRoot.querySelectorAll('[data-sc-role] > [data-sc-detail-body] > section > h3')].every(node=>node.textContent!=='下一步');
const previewNextAbsent=!lineRoot.querySelector('[data-sc-preview-body]').textContent.includes('ROLE_NEXT_SHOULD_NOT_RENDER');
document.activeElement?.blur();interaction.state='completed';interaction.role_details.dev.status='passed';render(lineRoot,interaction);
const summaryNextAbsent=![...lineRoot.querySelectorAll('[data-sc-preview-summary] h4')].some(node=>node.textContent==='下一步')&&!lineRoot.querySelector('[data-sc-preview-summary]').textContent.includes('任务总结后续')&&!lineRoot.querySelector('[data-sc-preview-size]').textContent.includes('任务总结后续');
const lineSummary={inlineNextAbsent,previewNextAbsent,summaryNextAbsent,authorityRetained:interactionBefore.includes('ROLE_NEXT_SHOULD_NOT_RENDER')&&interaction.role_details.dev.next_action==='ROLE_NEXT_SHOULD_NOT_RENDER'&&interaction.work_unit.next_action==='任务总结后续',scrollWidth:document.documentElement.scrollWidth};
// QA summary-remove-next-action: valid next-action strings stay out of the presentation.
const groupBoxStyle=node=>{const style=getComputedStyle(node);return {borders:["Top","Right","Bottom","Left"].map(side=>[style["border"+side+"Width"],style["border"+side+"Style"],style["border"+side+"Color"]]),radius:style.borderRadius,padding:style.padding};};
const summaryRemoval=[],summaryCases=[{name:'mixed-string',work:{summary:'保留结果',verified_scope:['保留验证'],unverified_scope:['保留未验证'],risks:['保留风险'],next_action:'SUMMARY_NEXT_STRING'}},{name:'mixed-array',reject:'TypeError',work:{summary:'保留结果',verified_scope:['保留验证'],unverified_scope:['保留未验证'],risks:['保留风险'],next_action:['SUMMARY_NEXT_ARRAY_A','SUMMARY_NEXT_ARRAY_B']}},{name:'only-next-string',work:{next_action:'SUMMARY_NEXT_STRING'}},{name:'only-next-array',reject:'TypeError',work:{next_action:['SUMMARY_NEXT_ARRAY_A','SUMMARY_NEXT_ARRAY_B']}},{name:'verified-only',work:{verified_scope:['独立验证']}},{name:'empty',work:{}},{name:'whitespace',work:{summary:'   '}},{name:'literal-summary',work:{summary:'暂无总结'}},{name:'unsafe-summary',work:{summary:'<img src=x onerror=window.qaSummaryInjected=true>'}},{name:'entity-summary',work:{summary:'&lt;img&gt; &amp; &quot; &#39;'}}];
for(const item of summaryCases){
  document.activeElement?.blur();const input={view_id:'summary-removal:'+item.name,state:'completed',work_unit:{roles:['dev','cr'],...item.work},role_details:{dev:{status:'passed',summary:'开发摘要',next_action:'ROLE_NEXT_SHOULD_NOT_RENDER'},cr:{status:'passed',summary:'审查摘要'}}},before=JSON.stringify(input);if(item.reject){summaryRemoval.push({name:item.name,error:rejection(lineRoot,input)});continue;}render(lineRoot,input);
  const summary=lineRoot.querySelector('[data-sc-preview-summary] .sc-task-view__summary-content'),reserve=lineRoot.querySelector('[data-sc-preview-size] .sc-task-view__summary-content'),sections=summary?[...summary.querySelectorAll(':scope > section')]:[],initial=geometry(),visible=!!summary&&summary.checkVisibility({visibilityProperty:true});let hover=null;
  if(innerWidth>560){roleSummary('dev').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));hover={owner:owner(),size:geometry()};roleSummary('dev').dispatchEvent(new PointerEvent('pointerout',{bubbles:true,relatedTarget:document.body}));}
  roleSummary('dev').focus();const focused=geometry();roleSummary('dev').blur();
  const content=summary?.textContent||'',reserved=reserve?.textContent||'';
  summaryRemoval.push({name:item.name,unchanged:before===JSON.stringify(input),groupStyles:sections.map(groupBoxStyle),reserveGroupStyles:reserve?[...reserve.querySelectorAll(':scope > section')].map(groupBoxStyle):[],labels:sections.map(node=>node.querySelector('h4').textContent),values:sections.map(node=>[...node.querySelectorAll('p,li')].map(content=>content.textContent)),fallback:summary?.querySelector(':scope > .sc-task-view__placeholder')?.textContent||null,title:summary?.querySelector('h3')?.textContent||null,contentText:content,generatedConclusion:content.includes('工作流结论')||content.includes('本轮执行已结束'),bodyNodes:summary?.querySelectorAll('section,p,ul,li').length||0,injectedElements:summary?.querySelectorAll('img,script,svg').length||0,nextAbsent:![...(summary?.querySelectorAll('h4')||[])].some(node=>node.textContent==='下一步')&&!content.includes('SUMMARY_NEXT_')&&!reserved.includes('SUMMARY_NEXT_'),copiesEqual:summary?.outerHTML===reserve?.outerHTML,initial,hover,focused,restored:geometry(),summaryVisible:visible&&summary.checkVisibility({visibilityProperty:true}),fits:document.documentElement.scrollWidth<=innerWidth});
}
lineRoot.remove();
// QA role detail partitions: visible geometry and natural-size copies share the same contract.
const layoutRoot=root.cloneNode(true);layoutRoot.removeAttribute('id');document.body.append(layoutRoot);const partitions=[];
for(const kind of ['short','empty','long']){
  document.activeElement?.blur();const text=kind==='long'?'长文内容 '.repeat(180):'短摘要',detail={status:'running',subskills:[{name:'tech-select',status:'running',summary:'SUBSKILL_BODY_SHOULD_NOT_RENDER'}]};if(kind!=='empty')Object.assign(detail,{summary:text,evidence:[kind==='long'?'A'.repeat(650):'必要证据'],risks:[kind==='long'?'风险内容 '.repeat(110):'风险']});
  const input={view_id:'partitions:'+kind,state:'dev_in_progress',work_unit:{roles:['req','dev','cr','qa'],summary:'任务结果',next_action:'任务下一步'},role_details:{req:{status:'passed',summary:'较长历史 '.repeat(40)},dev:detail,cr:{status:'passed'},qa:{status:'pending'}}},before=JSON.stringify(input);render(layoutRoot,input);
  const card=layoutRoot.querySelector('[data-sc-role=dev]');if(innerWidth<=560)card.open=true;else card.querySelector(':scope > summary').focus();
  const body=innerWidth>560?layoutRoot.querySelector('[data-sc-preview-body] .sc-task-view__detail'):card.querySelector(':scope > [data-sc-detail-body]'),style=getComputedStyle(body),rect=body.getBoundingClientRect(),fields=[...body.querySelectorAll(':scope > section')],boxes=fields.map(node=>node.getBoundingClientRect()),previewRect=layoutRoot.querySelector('[data-sc-role-preview]').getBoundingClientRect();
  const dimensions=node=>{const style=getComputedStyle(node);return {display:style.display,columns:style.gridTemplateColumns,align:style.alignContent,rowGap:style.rowGap,columnGap:style.columnGap,padding:style.padding};};
  const reserve=innerWidth>560?layoutRoot.querySelector('[data-sc-preview-size]').children[0]:null;
  const frameRect=layoutRoot.querySelector('[data-sc-lane-frame]').getBoundingClientRect();partitions.push({kind,lane:laneSample(layoutRoot),previewFrameDeltas:innerWidth>560?[previewRect.top-frameRect.top,previewRect.bottom-frameRect.bottom]:null,previewHeight:previewRect.height,unchanged:before===JSON.stringify(input),count:fields.length,groupStyles:fields.map(groupBoxStyle),reserveGroupStyles:reserve?[...reserve.querySelectorAll(':scope > section')].map(groupBoxStyle):null,headings:fields.map(node=>node.querySelector('h3').textContent),titleSizes:fields.map(node=>getComputedStyle(node.querySelector('h3')).fontSize),bodySize:style.fontSize,layout:dimensions(body),reserve:reserve?dimensions(reserve):null,boxes:boxes.map(box=>({x:box.left-rect.left,y:box.top-rect.top,width:box.width,height:box.height})),height:rect.height,centerTop:boxes.length?boxes[0].top-rect.top-parseFloat(style.paddingTop):null,centerBottom:boxes.length?rect.bottom-parseFloat(style.paddingBottom)-Math.max(...boxes.map(box=>box.bottom)):null,empty:fields.map(node=>{const content=node.querySelector('.sc-task-view__detail-content');return {text:content.textContent,height:content.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(content).lineHeight)};}),fits:body.scrollWidth<=body.clientWidth+1&&body.scrollHeight<=body.clientHeight+1&&document.documentElement.scrollWidth<=innerWidth,copyWidths:reserve?[...reserve.children].map(node=>node.getBoundingClientRect().width):null,pendingSections:layoutRoot.querySelector('[data-sc-role=qa] > [data-sc-detail-body]').childElementCount,noSubskillBody:!layoutRoot.textContent.includes('SUBSKILL_BODY_SHOULD_NOT_RENDER')});
}
const dynamicLanes=[];
for(const roles of [['dev'],['dev','cr'],['dev','cr','qa'],['req','dev','cr','qa']]){
  document.activeElement?.blur();const roleDetails=Object.fromEntries(roles.map((role,index)=>[role,{status:index<roles.indexOf('dev')?'passed':'pending'}]));roleDetails.dev={status:'running',summary:'角色链动态对齐 '.repeat(120),evidence:['角色内容保持自然高度 '.repeat(60)],risks:['连接段吸收可用余量 '.repeat(60)],subskills:[{name:'tech-select',status:'running'}]};
  const input={view_id:'dynamic-lane:'+roles.length,state:'dev_in_progress',work_unit:{roles},role_details:roleDetails},before=JSON.stringify(input);render(layoutRoot,input);
  if(innerWidth>560)layoutRoot.querySelector('[data-sc-role=dev] > summary').focus();
  const lane=layoutRoot.querySelector('.sc-task-view__role-lane').getBoundingClientRect(),preview=layoutRoot.querySelector('[data-sc-role-preview]').getBoundingClientRect(),frame=layoutRoot.querySelector('[data-sc-lane-frame]').getBoundingClientRect(),cards=[...layoutRoot.querySelectorAll('[data-sc-role]')],last=cards.at(-1).getBoundingClientRect(),owner=layoutRoot.querySelector('[data-sc-role=dev]').getBoundingClientRect(),connectors=[...layoutRoot.querySelectorAll('.sc-task-view__connector')].map(node=>node.getBoundingClientRect());
  const laneContentHeight=cards.reduce((height,node)=>height+node.getBoundingClientRect().height,0)+connectors.reduce((height,rect)=>height+rect.height,0),previewNaturalHeight=layoutRoot.querySelector('[data-sc-preview-size]').getBoundingClientRect().height;
  dynamicLanes.push({roles,activeRole:layoutRoot.__scPreviewRole,previewMargin:getComputedStyle(layoutRoot.querySelector('[data-sc-role-preview]')).marginBlockStart,laneTop:lane.top,ownerTop:owner.top,previewTop:preview.top,previewBottom:preview.bottom,frameTop:frame.top,frameBottom:frame.bottom,unchanged:before===JSON.stringify(input),laneHeight:lane.height,laneContentHeight,previewNaturalHeight,previewFrameDeltas:[preview.top-frame.top,preview.bottom-frame.bottom],lastCardDelta:lane.bottom-last.bottom,frameEnd:frame.bottom-lane.bottom,previewHeight:preview.height,cardHeights:cards.map(node=>node.getBoundingClientRect().height),cardGrow:cards.map(node=>getComputedStyle(node).flexGrow),connectorHeights:connectors.map(rect=>rect.height),scrollWidth:document.documentElement.scrollWidth});
}
const leftTallInput={view_id:'dynamic-lane:left-tall',state:'completed',work_unit:{roles:['dev','cr'],summary:'简短总结'},role_details:{dev:{status:'passed',subskills:['tech-select','refactor-with-goal','bug-fix','bug-cause','guide-debug','optimize'].map(name=>({name,status:'passed',summary:'已完成'}))},cr:{status:'passed',summary:'简短审查'}}};
render(layoutRoot,leftTallInput);
const leftTallWorkspace=layoutRoot.querySelector('[data-sc-workspace]'),leftTallLane=layoutRoot.querySelector('.sc-task-view__role-lane'),leftTallPreviewNode=layoutRoot.querySelector('[data-sc-role-preview]'),leftTallInlineStyles={workspaceAlignItems:leftTallWorkspace.style.alignItems,laneAlignSelf:leftTallLane.style.alignSelf,previewAlignSelf:leftTallPreviewNode.style.alignSelf};
leftTallWorkspace.style.alignItems='start';leftTallLane.style.alignSelf='start';leftTallPreviewNode.style.alignSelf='start';void leftTallWorkspace.offsetHeight;
const leftTallNaturalLane=leftTallLane.getBoundingClientRect(),leftTallNaturalPreview=leftTallPreviewNode.getBoundingClientRect();
leftTallWorkspace.style.alignItems=leftTallInlineStyles.workspaceAlignItems;leftTallLane.style.alignSelf=leftTallInlineStyles.laneAlignSelf;leftTallPreviewNode.style.alignSelf=leftTallInlineStyles.previewAlignSelf;void leftTallWorkspace.offsetHeight;
const leftTallFrame=layoutRoot.querySelector('[data-sc-lane-frame]').getBoundingClientRect(),leftTallPreview=leftTallPreviewNode.getBoundingClientRect(),leftTallLaneFrame=leftTallLane.getBoundingClientRect();
const leftTall={naturalLaneHeight:leftTallNaturalLane.height,naturalPreviewHeight:leftTallNaturalPreview.height,laneHeight:leftTallLaneFrame.height,panelHeight:leftTallPreview.height,frameDeltas:[leftTallPreview.top-leftTallFrame.top,leftTallPreview.bottom-leftTallFrame.bottom]};
document.activeElement?.blur();render(layoutRoot,{view_id:'summary:typography',state:'completed',work_unit:{roles:[],summary:'任务结果',next_action:'任务下一步'}});const summaryTypography={title:getComputedStyle(layoutRoot.querySelector('.sc-task-view__summary-title')).fontSize,heading:getComputedStyle(layoutRoot.querySelector('[data-sc-preview-summary] h4')).fontSize,body:getComputedStyle(layoutRoot.querySelector('[data-sc-preview-summary] p')).fontSize};layoutRoot.remove();
// QA role-fill-pulse: sample actual CSS animation frames without changing the shared clock contract.
const pulseRoot=root.cloneNode(true);pulseRoot.removeAttribute('id');document.body.append(pulseRoot);const pulseFrames=[],pulseStatics=[],pulseCanvas=document.createElement('canvas');pulseCanvas.width=pulseCanvas.height=1;const pulseContext=pulseCanvas.getContext('2d');
const pulseRgb=css=>{pulseContext.clearRect(0,0,1,1);pulseContext.fillStyle=css;pulseContext.fillRect(0,0,1,1);return [...pulseContext.getImageData(0,0,1,1).data].slice(0,3);};
const pulseInput=role=>{const input={view_id:'pulse:'+role,state:role==='qa'?'ready_for_qa':role==='cr'?'ready_for_cr':'dev_in_progress',work_unit:{roles:['req','dev','cr','qa']},role_details:{req:{status:'passed'},dev:{status:'passed'},cr:{status:'passed'},qa:{status:'pending'}}};input.role_details[role]={status:'running',subskills:[{name:{req:'align-with-visuals',dev:'tech-select',cr:'review-with-goal',qa:'test-with-goal'}[role],status:'passed',summary:'静态历史'}]};return input;};
const pulseObserve=card=>{const style=getComputedStyle(card);return {background:pulseRgb(style.backgroundColor),border:pulseRgb(style.borderTopColor),shadow:style.boxShadow};};
for(const role of ['req','dev','cr','qa']){
  const input=pulseInput(role),before=JSON.stringify(input);render(pulseRoot,input);const card=pulseRoot.querySelector('[data-sc-role='+role+']'),animation=card.getAnimations().find(item=>item.animationName==='sc-running-pulse'),style=getComputedStyle(card);let low,high,end;
  if(animation){animation.pause();animation.currentTime=0;low=pulseObserve(card);animation.currentTime=900;high=pulseObserve(card);animation.currentTime=1800;end=pulseObserve(card);}else low=high=end=pulseObserve(card);
  pulseFrames.push({role,active:card.classList.contains('is-active'),unchanged:before===JSON.stringify(input),animation:style.animationName,duration:animation?.effect.getTiming().duration??null,base:pulseRgb(style.getPropertyValue('--panel-active')),text:pulseRgb(getComputedStyle(card.querySelector('.sc-task-view__role-name > span')).color),muted:pulseRgb(getComputedStyle(card.querySelector('.sc-task-view__role-subskill')).color),historyAnimation:getComputedStyle(card.querySelector('.sc-task-view__role-subskill')).animationName,low,high,end});
  input.state='blocked';input.role_details[role].status='blocked';render(pulseRoot,input);pulseStatics.push({name:'stopped-'+role,error:null,active:pulseRoot.querySelectorAll('.is-active').length});
}
for(const kind of ['invalid-status','conflicting-running','qa-before-cr']){const role=kind==='qa-before-cr'?'qa':'dev',input=pulseInput(role);if(kind==='invalid-status')input.role_details.dev.status='working';if(kind==='conflicting-running')input.role_details.cr.status='running';if(kind==='qa-before-cr')input.role_details.cr.status='pending';pulseStatics.push({name:kind,error:rejection(pulseRoot,input)});}pulseRoot.remove();
const roleInputs={pending:'pending',not_started:'pending',running:'active',preparing:'active',in_progress:'active',working:'active',active:'active',started:'active',started_working:'active',completed:'completed',complete:'completed',done:'completed',success:'completed',successful:'completed',succeeded:'completed',passed:'passed',qa_passed:'passed',qa_success:'passed',workflow_ready:'passed',failed:'danger',blocked:'danger',paused:'waiting',cancelled:'pending',canceled:'pending',skipped:'pending',waiting:'waiting',waiting_user:'waiting',needs_user_confirm:'waiting',needs_revision:'revision',constructor:'unknown',['__proto__']:'unknown',toString:'unknown',unrecognized:'unknown'};
const canonicalRoleTones={pending:'pending',running:'active',passed:'passed',blocked:'danger',needs_user_confirm:'waiting'};
const roleTones=Object.fromEntries(Object.keys(canonicalRoleTones).map(status=>[status,canonicalRoleTones[status]]));
const globalTones={confirmed:'completed',planned:'pending',dev_in_progress:'active',ready_for_cr:'waiting',cr_blocked:'danger',ready_for_qa:'waiting',qa_failed:'danger',qa_conditional:'revision',qa_passed:'passed',workflow_ready:'passed',passed:'passed',qa_success:'passed',completed:'passed',complete:'passed',done:'passed',success:'passed',successful:'passed',succeeded:'passed',failed:'danger',paused:'waiting',waiting:'waiting',cancelled:'pending',canceled:'pending',needs_user_confirm:'waiting',needs_revalidation:'revision',needs_revision:'revision',blocked:'danger'};
const sample=node=>({className:node.className,color:getComputedStyle(node).color,shimmer:node.classList.contains('is-status-running')});
const roleColors=Object.create(null),globalColors=Object.create(null),activeRoleMotion=Object.create(null);
for(const status of Object.keys(roleTones)){snapshot.role_details.qa={status,subskills:[{name:'test-with-goal',status,summary:'QA 记录'}]};render(root,snapshot);roleColors[status]=sample(root.querySelector('[data-sc-role=qa] > summary .sc-task-view__role-state'));}
for(const state of Object.keys(globalTones)){snapshot.state=state;render(root,snapshot);globalColors[state]=sample(root.querySelector('[data-sc-field=state]'));}
// QA plain-global-status, P1: state changes update one static live text without calendar layers.
const plainStatusRoot=root.cloneNode(true);plainStatusRoot.removeAttribute('id');document.body.append(plainStatusRoot);
const plainStatuses=[];
for(const [view_id,state] of [['plain:A','planned'],['plain:A','planned'],['plain:A','dev_in_progress'],['plain:A','ready_for_cr'],['plain:A','completed'],['plain:A','done'],['plain:B','planned'],['plain:B','blocked']]){
  const input={view_id,state,work_unit:{roles:[],git:{repository:'kyojin',branch:'codex/plain-status'}}},before=JSON.stringify(input);render(plainStatusRoot,input);
  const node=plainStatusRoot.querySelector('[data-sc-field=state]'),git=plainStatusRoot.querySelector('[data-sc-git]'),style=getComputedStyle(node);
  plainStatuses.push({text:node.textContent,tone:node.className,children:node.childElementCount,live:node.getAttribute('aria-live'),liveRegions:plainStatusRoot.querySelectorAll('[data-sc-field=state][aria-live], [data-sc-field=state] [aria-live]').length,animation:style.animationName,animations:node.getAnimations({subtree:true}).length,pseudos:['::before','::after'].map(pseudo=>getComputedStyle(node,pseudo).content),border:style.borderTopWidth,height:node.getBoundingClientRect().height,git:git.textContent,nonOverlapping:git.getBoundingClientRect().right<=node.getBoundingClientRect().left,unchanged:before===JSON.stringify(input)});
}
// Mode wording is checked through the public renderer against the agreed workflow stages.
const modeStatuses=[];
const modeRejected=[];
const recordModeStatus=(input,expected,expectedActive=[])=>{
  const before=JSON.stringify(input);
  render(plainStatusRoot,input,{systemLocale:'zh-CN'});
  const node=plainStatusRoot.querySelector('[data-sc-field=state]');
  modeStatuses.push({expected,expectedActive,text:node.textContent,tone:node.className.split('--').at(-1),active:[...plainStatusRoot.querySelectorAll('[data-sc-role].is-active')].map(card=>card.dataset.scRole),unchanged:before===JSON.stringify(input)});
};
for(const [task_type,implementation] of [['功能开发','开发中'],['受控重构','重构中'],['异常排查','排查与修正中'],['缺陷修复','修复中'],['优化','优化实施中']]){
  const input={view_id:'mode:'+task_type,work_unit:{task_type,roles:['dev','cr','qa']}};
  for(const [state,stage,details,active] of [
    ['dev_in_progress',implementation,{dev:{status:'running'},cr:{status:'pending'},qa:{status:'pending'}},['dev']],
    ['ready_for_cr',task_type==='优化'?'优化复审中':'审查中',{dev:{status:'passed'},cr:{status:'pending'},qa:{status:'pending'}},[]],
    ['ready_for_qa','测试中',{dev:{status:'passed'},cr:{status:'passed'},qa:{status:'pending'}},[]],
    ['qa_passed','完成核验中',{dev:{status:'passed'},cr:{status:'passed'},qa:{status:'passed'}},[]],
    ['workflow_ready','任务完成',{dev:{status:'passed'},cr:{status:'passed'},qa:{status:'passed'}},[]]
  ])recordModeStatus({...input,state,role_details:details},task_type+' · '+stage,active);
}
for(const [status,stage] of [['pending','待开始'],['running','澄清中'],['passed','完成核验中']]){
  recordModeStatus({view_id:'mode:req',state:'planned',work_unit:{task_type:'需求澄清',roles:['req']},role_details:{req:{status}}},'需求澄清 · '+stage,status==='running'?['req']:[]);
}
recordModeStatus({view_id:'mode:req',state:'workflow_ready',work_unit:{task_type:'需求澄清',roles:['req']},role_details:{req:{status:'passed'}}},'需求澄清 · 任务完成');
for(const [status,stage] of [['pending','优化建项中'],['passed','优化复审中']]){
  const dev=status===undefined?{}:{status};recordModeStatus({view_id:'mode:optimization',state:'ready_for_cr',work_unit:{task_type:'优化',roles:['cr','dev','qa']},role_details:{cr:{status:'running'},dev,qa:{status:'pending'}}},'优化 · '+stage,['cr']);
}
modeRejected.push(['missing-optimization-status',rejection(plainStatusRoot,{view_id:'mode:optimization',state:'ready_for_cr',work_unit:{task_type:'优化',roles:['cr','dev','qa']},role_details:{cr:{status:'running'},dev:{},qa:{status:'pending'}}})]);
const missingTaskTypeInput=validFixture({view_id:'mode:missing-task-type',state:'ready_for_cr',work_unit:{roles:[]}});delete missingTaskTypeInput.work_unit.task_type;
const beforeMissingTaskType=plainStatusRoot.innerHTML,missingTaskType=rejectSnapshot(plainStatusRoot,missingTaskTypeInput),missingTaskTypeUnchanged=beforeMissingTaskType===plainStatusRoot.innerHTML;
const invalidTaskType=rejection(plainStatusRoot,{view_id:'mode:invalid-task-type',state:'ready_for_cr',work_unit:{task_type:'旧缺陷修复任务',roles:[]}});
const modeRepair={view_id:'mode:repair',state:'cr_blocked',work_unit:{task_type:'缺陷修复',roles:['cr','dev','qa'],work_unit_id:'repair',reference_version:'v1'},role_details:{cr:{status:'blocked',blocker_type:'test_assets'},dev:{status:'passed'},qa:{status:'running'}},handoffs:[{from:'cr',to:'qa',state:'cr_blocked',handoff_result:'accepted',work_unit_id:'repair',reference_version:'v1',files:['test.js'],decision:'Repair asset only',next_action:'CR review before testing'}]};
// Accepted CR to QA repair must use the canonical CR passed gate before QA runs.
modeRepair.role_details.cr.status='passed';recordModeStatus(modeRepair,'缺陷修复 · 返修中',['qa']);
modeRejected.push(['cr_blocked',rejection(plainStatusRoot,{...modeRepair,role_details:{...modeRepair.role_details,cr:{status:'blocked',blocker_type:'test_assets'}},handoffs:[]})]);
for(const state of ['qa_failed','qa_conditional']){
  const input=structuredClone(modeRepair);
  input.state=state;
  input.role_details={dev:{status:'running'},cr:{status:'pending'},qa:{status:'blocked'}};
  Object.assign(input.handoffs[0],{from:'qa',to:'dev',state});
  recordModeStatus(input,'缺陷修复 · 返修中',['dev']);
  modeRejected.push([state,rejection(plainStatusRoot,{...input,handoffs:[]})]);
}
plainStatusRoot.remove();
snapshot.state='ready_for_qa';snapshot.role_details.qa={status:'running',subskills:[{name:'test-with-goal',status:'running',summary:'QA 记录'}]};render(root,snapshot);{const role=root.querySelector('[data-sc-role=qa]'),roleStyles=getComputedStyle(role),state=role.querySelector(':scope > summary .sc-task-view__role-state'),skillState=role.querySelector(':scope > summary .sc-task-view__role-subskill');activeRoleMotion.running={active:role.classList.contains('is-active'),animation:roleStyles.animationName,borderColor:roleStyles.borderTopColor,statusMarked:state.classList.contains('is-status-running'),statusAnimation:getComputedStyle(state).animationName,statusDuration:getComputedStyle(state).animationDuration,statusGradient:getComputedStyle(state).backgroundImage,subskillAnimation:getComputedStyle(skillState).animationName,subskillMarked:skillState.classList.contains('is-status-running')};}
const invalidActivityStatuses=[];for(const status of ['preparing','in_progress','working','active','started','started_working'])invalidActivityStatuses.push([status,rejection(root,{...snapshot,role_details:{...snapshot.role_details,qa:{status}}})]);
snapshot.state='ready_for_qa';snapshot.role_details.qa={status:'running'};render(root,snapshot,{debug:true});root.querySelector('[data-sc-play-animation]').click();
const connectors=[...root.querySelectorAll('.sc-task-view__connector')].map(node=>{const stem=getComputedStyle(node,'::before'),head=getComputedStyle(node,'::after');return {width:node.offsetWidth,height:node.offsetHeight,stemWidth:stem.width,stemHeight:stem.height,headTransform:head.transform,left:head.borderLeftWidth,right:head.borderRightWidth,top:head.borderTopWidth,bottom:head.borderBottomWidth,topColor:head.borderTopColor,leftColor:head.borderLeftColor,rightColor:head.borderRightColor,color:getComputedStyle(node).color,hidden:node.getAttribute('aria-hidden'),next:node.nextElementSibling.dataset.scRole,animation:getComputedStyle(node).animationName};});
const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches,view=root.querySelector('.sc-task-view'),active=root.querySelector('details.is-active');
const topbar=root.querySelector('.sc-task-view__topbar'),git=root.querySelector('[data-sc-git]'),status=root.querySelector('[data-sc-field=state]'),topbarRect=topbar.getBoundingClientRect(),gitRect=git.getBoundingClientRect(),statusRect=status.getBoundingClientRect();
const statusLayout={sameParent:git.parentElement.parentElement===topbar&&status.parentElement===topbar,topOffset:Math.abs(statusRect.top-topbarRect.top),rightOffset:Math.abs(statusRect.right-topbarRect.right),gitVisible:!git.hidden,gitLeftOffset:Math.abs(gitRect.left-topbarRect.left),gitTopOffset:Math.abs(gitRect.top-statusRect.top),nonOverlapping:gitRect.right<=statusRect.left,height:statusRect.height,fontSize:getComputedStyle(status).fontSize,lineHeight:getComputedStyle(status).lineHeight,eyebrowCount:root.querySelectorAll('.sc-task-view__root > .sc-task-view__muted').length,titleCount:root.querySelectorAll('h2').length};
document.body.append(lineRoot);const emojiTiming=[];
for(const status of ['pending','passed','blocked','needs_user_confirm','running'])for(const role of ['req','dev','cr','qa']){
  const roles=['req','dev','cr','qa'],details=Object.fromEntries(roles.map((name,index)=>[name,{status:index<roles.indexOf(role)?'passed':index===roles.indexOf(role)?status:'pending'}]));if(role==='qa'&&status==='running')details.cr.status='passed';const state=status==='blocked'?'blocked':status==='needs_user_confirm'?'needs_user_confirm':'dev_in_progress';const error=rejection(lineRoot,{view_id:'emoji:timing',state,work_unit:{roles},role_details:details});if(error){emojiTiming.push({role,status,error});continue;}render(lineRoot,{view_id:'emoji:timing',state,work_unit:{roles},role_details:details});const emoji=lineRoot.querySelector('[data-sc-role='+role+'] .sc-task-view__role-emoji');emojiTiming.push({role,status,layers:emoji?['','::before','::after'].map(pseudo=>{const style=getComputedStyle(emoji,pseudo||null);return {name:style.animationName,duration:style.animationDuration,delay:style.animationDelay};}):[]});
}
// QA SC-HANDOFF-FILES, P1: only explicit current-task accepted forward delivery is displayed.
const connectorFiles=[],delivery={work_unit_id:'handoff:unit',reference_version:'v1',handoff_id:'delivery:1',state:'planned',from:'req',to:'dev',handoff_result:'accepted',files:['D:/workspace/requirements.md']};
const deliveryCases=[
  {key:'absent',records:[],expected:[]},
  {key:'single',records:[delivery],expected:['D:/workspace/requirements.md']},
  {key:'multiple',records:[{...delivery,files:['D:/workspace/requirements.md','D:/workspace/requirements.md','D:/workspace/'+ 'long-name-'.repeat(12)+'.md','D:/other/requirements.md','D:/workspace/<img onerror=window.qaHandoffInjected=true>.md']}],expected:['D:/workspace/requirements.md','D:/workspace/requirements.md','D:/workspace/'+ 'long-name-'.repeat(12)+'.md','D:/other/requirements.md','D:/workspace/<img onerror=window.qaHandoffInjected=true>.md']},
  {key:'latest',records:[delivery,{...delivery,handoff_id:'delivery:2',files:['/tmp/latest.md']}],expected:['/tmp/latest.md']},
  ...['pending','needs_revision','rejected'].map(handoff_result=>({key:handoff_result,records:[delivery,{...delivery,handoff_id:'delivery:2',handoff_result}],expected:[]})),
  {key:'reverse',records:[delivery,{...delivery,handoff_id:'delivery:2',from:'dev',to:'req'}],expected:[]},
  {key:'empty',records:[delivery,{...delivery,handoff_id:'delivery:2',files:[]}],expected:[]},
  {key:'missing',records:[delivery,{...delivery,handoff_id:'delivery:2',files:undefined}],expected:[]},
  {key:'foreign',records:[{...delivery,work_unit_id:'other:unit'}],expected:[]},
  {key:'unowned',reject:'TypeError',records:[{...delivery,work_unit_id:undefined}],expected:[]},
  {key:'reordered',records:[delivery],roles:['dev','req','cr','qa'],expected:[]}
];
for(const item of deliveryCases){
  const input={view_id:'handoff:files',state:'ready_for_cr',work_unit:{work_unit_id:'handoff:unit',reference_version:'v1',roles:item.roles||['req','dev','cr','qa']},role_details:{req:{status:'passed'},dev:{status:'passed'},cr:{status:'running'},qa:{status:'pending'}},handoffs:item.records},before=JSON.stringify(input);
  if(item.reject){connectorFiles.push({key:item.key,error:rejection(lineRoot,input)});continue;}render(lineRoot,input);
  const node=lineRoot.querySelector('.sc-task-view__connector'),box=node.getBoundingClientRect(),labels=node.querySelector('.sc-task-view__connector-files'),labelBox=labels?.getBoundingClientRect(),head=getComputedStyle(node,'::after'),previous=node.previousElementSibling.getBoundingClientRect(),next=node.nextElementSibling.getBoundingClientRect();
  connectorFiles.push({key:item.key,lane:laneSample(lineRoot),expected:item.expected,roles:[...lineRoot.querySelectorAll('[data-sc-role]')].map(n=>n.dataset.scRole),unchanged:before===JSON.stringify(input),names:[...node.querySelectorAll('.sc-task-view__connector-file')].map(n=>n.textContent),paths:[...node.querySelectorAll('.sc-task-view__connector-file')].map(n=>n.title),group:node.getAttribute('role'),accessible:!node.closest('[aria-hidden=true]'),ariaLabel:node.getAttribute('aria-label'),fit:[...node.querySelectorAll('.sc-task-view__connector-file')].every(n=>{const r=n.getBoundingClientRect();return r.left>=box.left-.1&&r.right<=box.right+.1&&getComputedStyle(n).textOverflow==='ellipsis';}),center:[Math.abs(box.left+box.width/2-previous.left-previous.width/2),Math.abs(box.left+box.width/2-next.left-next.width/2)],middle:labelBox?Math.abs(labelBox.top+labelBox.height/2-box.top-box.height/2):null,above:labelBox?labelBox.top-box.top:null,below:labelBox?box.bottom-labelBox.bottom:null,head:{top:head.borderTopWidth,bottom:head.bottom,left:head.left},oldWidth:box.width,oldMinHeight:getComputedStyle(node).minHeight,injected:node.querySelectorAll('img,script,svg').length,executed:window.qaHandoffInjected===true,overflow:document.documentElement.scrollWidth>innerWidth});
}
const fileActivity=[],fileInput=current=>({view_id:'file:behavior',state:'dev_in_progress',work_unit:{roles:['dev','cr']},role_details:{dev:{status:'running',summary:'文件活动摘要',evidence:['文件活动证据'],risks:['文件活动风险'],file_activity:{previous:'D:/workspace/kyojin/src/A.js',current,next:'D:/workspace/kyojin/test/C.js'}},cr:{status:'pending'}}});
const reviewDelivery={...delivery,from:'cr',to:'qa',reference_version:'v1'},handoffFreshness=[];
for(const item of [{key:'pending',status:'pending',version:'v1',recordVersion:'v1',expected:false},{key:'passed',status:'passed',version:'v1',recordVersion:'v1',expected:true},{key:'blocked-repair',status:'blocked',version:'v1',recordVersion:'v1',expected:true},{key:'missing-status',reject:'TypeError',version:'v1',recordVersion:'v1',expected:false},{key:'matching',status:'passed',version:'v2',recordVersion:'v2',expected:true},{key:'mismatch',status:'passed',version:'v2',recordVersion:'v1',expected:false},{key:'latest-mismatch',status:'passed',version:'v2',recordVersion:'v1',older:true,expected:false},{key:'legacy-work-version',status:'passed',version:'v1',recordVersion:'v2',expected:false},{key:'legacy-delivery-version',status:'passed',version:'v2',recordVersion:'v2',expected:true}]){
  const crDetail={};if(item.status==='blocked')crDetail.blocker_type='test_assets';if(item.status!==undefined)crDetail.status=item.status;const input={view_id:'handoff:freshness',state:'ready_for_cr',work_unit:{work_unit_id:'handoff:unit',reference_version:item.version,roles:['cr','qa']},role_details:{cr:crDetail,qa:{status:'pending'}},handoffs:[...(item.older?[{...reviewDelivery,reference_version:'v2'}]:[]),{...reviewDelivery,reference_version:item.recordVersion}]},before=JSON.stringify(input);if(item.reject){handoffFreshness.push({key:item.key,error:rejection(lineRoot,input)});continue;}render(lineRoot,input);
  handoffFreshness.push({key:item.key,expected:item.expected,paths:[...lineRoot.querySelectorAll('.sc-task-view__connector-file')].map(n=>n.title),unchanged:before===JSON.stringify(input)});
}
const terminalHandoffs=[];
for(const state of ['ready_for_qa','completed','complete','done','success','successful','succeeded','passed','qa_passed','qa_success','workflow_ready','failed','cancelled','canceled','skipped','paused','needs_user_confirm','blocked','ready_for_qa']){
  const input={view_id:'handoff:terminal',state,work_unit:{work_unit_id:'handoff:unit',target:'Handoff fixture',reference_version:'v1',roles:['cr','qa']},role_details:{cr:{status:'passed'},qa:{status:'passed'}},handoffs:[reviewDelivery]},before=JSON.stringify(input);render(lineRoot,input);terminalHandoffs.push({state,paths:[...lineRoot.querySelectorAll('.sc-task-view__connector-file')].map(n=>n.title),roles:lineRoot.querySelectorAll('[data-sc-role]').length,arrows:lineRoot.querySelectorAll('.sc-task-view__connector').length,unchanged:before===JSON.stringify(input)});
}
const fileStrip=()=>innerWidth<=560?lineRoot.querySelector('[data-sc-role=dev] [data-sc-file-activity]'):lineRoot.querySelector('[data-sc-role-preview] > [data-sc-file-activity]');
const selectFileRole=()=>{const card=lineRoot.querySelector('[data-sc-role=dev]');if(innerWidth<=560)card.open=true;card.querySelector(':scope > summary').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));};
const fileSample=key=>{const strip=fileStrip(),fileFocused=document.activeElement?.matches('[data-sc-file-current]')||false;if(!strip)return {key,inlineAbsent:true,fileFocused};const box=strip.getBoundingClientRect(),style=getComputedStyle(strip),top=box.top+parseFloat(style.borderTopWidth),bottom=box.bottom-parseFloat(style.borderBottomWidth),track=strip.querySelector('[data-sc-file-track]');return {key,inlineAbsent:false,fileFocused,frame:{height:box.height,borders:['Top','Right','Bottom','Left'].map(side=>style['border'+side+'Width']),radius:style.borderRadius,font:style.fontSize},flat:{perspective:style.perspective,style:getComputedStyle(track).transformStyle,matrix:Array.from(new DOMMatrixReadOnly(getComputedStyle(track).transform).toFloat64Array()),slots:[...track.children].map(node=>({transform:getComputedStyle(node).transform,height:node.getBoundingClientRect().height,text:node.textContent}))},fields:[...(innerWidth<=560?lineRoot.querySelector('[data-sc-role=dev] > [data-sc-detail-body]'):lineRoot.querySelector('[data-sc-preview-body]')).querySelectorAll('.sc-task-view__detail-field')].map(node=>{const r=node.getBoundingClientRect();return [r.left-box.left,r.right-box.right];}),hidden:strip.getAttribute('aria-hidden'),inert:strip.inert,current:strip.querySelector('[data-sc-file-current]').textContent,animation:getComputedStyle(track).animationName,duration:getComputedStyle(track).animationDuration,clips:[...track.children].map(node=>{const r=node.getBoundingClientRect();return Math.max(0,Math.min(r.bottom,bottom)-Math.max(r.top,top));}),injected:strip.querySelectorAll('img,script,svg').length};};
render(lineRoot,fileInput('D:/workspace/kyojin/src/B.js'));selectFileRole();fileActivity.push(fileSample('initial'));
render(lineRoot,fileInput('D:/workspace/kyojin/src/B.js'));fileActivity.push(fileSample('same'));
render(lineRoot,fileInput('D:/workspace/kyojin/src/<img onerror=alert(1)>.js'));fileActivity.push(fileSample('switch'));
const switched=fileStrip().querySelector('[data-sc-file-track]'),fileFrames=[];
if(!reduced){const animations=switched.getAnimations();for(const time of [0,110,220]){animations.forEach(animation=>{animation.pause();animation.currentTime=time;});const m=new DOMMatrixReadOnly(getComputedStyle(switched).transform);fileFrames.push({time,matrix:[m.m11,m.m22,m.m23,m.m32,m.m33,m.m42,m.m43]});}}
switched.dispatchEvent(new AnimationEvent('animationcancel',{bubbles:true}));fileActivity.push(fileSample('cancel'));
fileStrip().querySelector('[data-sc-file-current]').focus();const stopped=fileInput('D:/workspace/kyojin/src/B.js');stopped.state='paused';stopped.role_details.dev.status='passed';render(lineRoot,stopped);fileActivity.push(fileSample('stop'));
const empty=fileInput('D:/workspace/kyojin/src/B.js');delete empty.role_details.dev.file_activity;render(lineRoot,empty);fileActivity.push(fileSample('empty'));lineRoot.remove();
document.body.append(lineRoot);const absoluteFiles=[],slash=String.fromCharCode(92);
const absoluteCases=[['drive','D:/workspace/kyojin/src/Abc_gjpqy_中文.js',true],['backslash','D:'+slash+'workspace'+slash+'kyojin'+slash+'src'+slash+'Abc_gjpqy_中文.js',true],['posix','/workspace/kyojin/src/Abc_gjpqy_中文.js',true],['legacy','src/legacy.js',false],['literal','D:/workspace/<img onerror=window.qaFileInjected=true>.js',true],['no-neighbors','D:/workspace/only.js',true],['url','https://example.test/file.js',false],['unc',slash+slash+'server'+slash+'share'+slash+'file.js',false],['traversal','D:/workspace/../secret.js',false],['control','D:/workspace/file'+String.fromCharCode(10)+'.js',false],['drive-relative','D:relative.js',false]];
for(const [key,current,valid] of absoluteCases){
   const input=fileInput(current);input.view_id='absolute:'+key;input.role_details.dev.file_activity=key==='no-neighbors'?{current}:{previous:'/workspace/previous.js',current,next:'D:/workspace/next.js'};const before=JSON.stringify(input);if(!valid){absoluteFiles.push({key,error:rejection(lineRoot,input)});continue;}render(lineRoot,input);selectFileRole();
  const strip=fileStrip(),node=strip?.querySelector('[data-sc-file-current]'),sample=fileSample(key);
  absoluteFiles.push({key,expected:valid?current:'',current:node?.textContent||'',title:node?.title||'',slots:strip?[...strip.querySelector('[data-sc-file-track]').children].map(n=>n.textContent):[],clips:sample.clips||[],unchanged:before===JSON.stringify(input),injected:strip?.querySelectorAll('img,script,svg').length||0,executed:window.qaFileInjected===true});
}
const projectFiles=[];
for(const [key,projectRoot,prefix] of [['windows','d:'+slash+'WORKSPACE'+slash+'kyojin'+slash,'D:/workspace/kyojin/'],['posix','/workspace/kyojin','/workspace/kyojin/']]){
   const input=fileInput(prefix+'src/B.js');input.view_id='project:'+key;input.work_unit.project_root=projectRoot;input.role_details.dev.file_activity={previous:prefix+'src/A.js',current:prefix+'src/B.js',next:prefix+'test/C.js'};const before=JSON.stringify(input);render(lineRoot,input);selectFileRole();
  projectFiles.push({key,prefix,slots:[...fileStrip().querySelector('[data-sc-file-track]').children].map(n=>[n.textContent,n.title]),unchanged:before===JSON.stringify(input)});
}
const rooted=fileInput('D:/workspace/kyojin/src/B.js');rooted.view_id='project:update';rooted.work_unit.project_root='D:/workspace';rooted.role_details.dev.file_activity={previous:'D:/workspace/kyojin/src/A.js',current:'D:/workspace/kyojin/src/B.js',next:'D:/workspace/kyojin/test/C.js'};render(lineRoot,rooted);selectFileRole();fileStrip().querySelector('[data-sc-file-current]').focus();rooted.work_unit.project_root='D:/workspace/kyojin';render(lineRoot,rooted);
const projectUpdates=[],projectSample=key=>{const track=fileStrip().querySelector('[data-sc-file-track]');return {key,slots:[...track.children].map(n=>[n.textContent,n.title]),focused:document.activeElement===track.children[1],animation:getComputedStyle(track).animationName};};projectUpdates.push(projectSample('same-current'));
rooted.role_details.dev.file_activity.current='D:/workspace/kyojin/src/C.js';render(lineRoot,rooted);projectUpdates.push(projectSample('switch'));fileStrip().querySelector('[data-sc-file-track]').dispatchEvent(new AnimationEvent('animationend',{bubbles:true}));projectUpdates.push(projectSample('end'));
rooted.role_details.dev.file_activity.current='D:/workspace/kyojin/src/D.js';render(lineRoot,rooted);fileStrip().querySelector('[data-sc-file-track]').dispatchEvent(new AnimationEvent('animationcancel',{bubbles:true}));projectUpdates.push(projectSample('cancel'));
const clickSelection=[],clickInput={view_id:'click:A',state:'dev_in_progress',work_unit:{roles:['dev','cr']},role_details:{dev:{status:'running'},cr:{status:'passed'}}};
const clickSummary=role=>lineRoot.querySelector('[data-sc-role='+role+'] > summary'),clickSample=key=>clickSelection.push({key,selected:[...lineRoot.querySelectorAll('[data-sc-role].is-click-selected')].map(n=>n.dataset.scRole),preview:lineRoot.__scPreviewRole,edges:[...lineRoot.querySelectorAll('[data-sc-role] > summary')].map(n=>{const s=getComputedStyle(n,'::before');return {content:s.content,shadow:s.boxShadow,animation:s.animationName};})});
render(lineRoot,clickInput);clickSample('default');clickSummary('cr').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));clickSample('hover');
clickSummary('dev').click();clickSample('click-dev');clickSummary('cr').click();clickSample('click-cr');render(lineRoot,clickInput);clickSample('same-view');clickSummary('cr').click();clickSample('deselect');
render(lineRoot,{...clickInput,view_id:'click:B'});clickSample('new-view');clickSummary('dev').click();render(lineRoot,{...clickInput,view_id:'click:B',work_unit:{roles:['cr']}});clickSample('removed');
lineRoot.remove();
// Exercise locale selection when system and webview preferences conflict.
const localeRoot=root.cloneNode(true);
localeRoot.removeAttribute('id');
document.body.append(localeRoot);
const localizedTask={
  view_id:'locale',state:'dev_in_progress',
  work_unit:{roles:['dev','cr'],git:{repository:'kyojin',branch:'codex/sc-system-locale'},target:'修正 <sample> label'},
  role_details:{dev:{status:'running',summary:'Preserve 原文'},cr:{status:'pending'}}
};
const localizedBefore=JSON.stringify(localizedTask);
const localeResults=[];
for(const [scenario,host,languages,language] of [
  ['systemChineseWebviewEnglish','zh-CN',['en-US'],'en-US'],
  ['systemEnglishWebviewChinese','en-GB',['zh-CN'],'zh-CN'],
  ['missingSystem',undefined,['fr-FR','zh-Hans'],'fr-FR'],
  ['invalidSystem','not a locale',[],'zh-CN'],
  ['unsupported','es-MX',['fr-FR'],'fr-FR'],
  ['unsupportedRegion','en-CA',['en-US'],'en-US']
]){
  Object.defineProperty(navigator,'languages',{value:languages,configurable:true});
  Object.defineProperty(navigator,'language',{value:language,configurable:true});
  if(!host||!['zh-CN','zh-Hans-CN','en','en-US','en-GB'].includes(host)){localeResults.push({scenario,error:rejection(localeRoot,validFixture(localizedTask),{systemLocale:host})});continue;}
  render(localeRoot,localizedTask,{systemLocale:host});
  const section=localeRoot.querySelector('.sc-task-view');
  const body=section.querySelector('[data-sc-role=dev] > [data-sc-detail-body]');
  localeResults.push({
    scenario,english:section.matches(':lang(en)'),chinese:section.matches(':lang(zh-CN)'),
    status:section.querySelector('[data-sc-field=state]').textContent,
    role:section.querySelector('[data-sc-role=dev] .sc-task-view__role-state').textContent,
    headings:[...body.querySelectorAll('h3')].map(node=>node.textContent),
    summary:body.querySelector('li').textContent,
    target:section.querySelector('[data-sc-field=target]').textContent,
    a11y:section.querySelector('[data-sc-role-preview]').getAttribute('aria-label'),
    unchanged:localizedBefore===JSON.stringify(localizedTask)
  });
}
render(localeRoot,{...localizedTask,state:'needs_user_confirm',role_details:{dev:{status:'passed'},cr:{status:'pending'}}},{systemLocale:'zh-CN'});
const localeStatus=localeRoot.querySelector('[data-sc-field=state]');
const localeGit=localeRoot.querySelector('[data-sc-git]');
const localeBar=localeStatus.parentElement.getBoundingClientRect();
const statusBox=localeStatus.getBoundingClientRect();
const gitBox=localeGit.getBoundingClientRect();
const localeLayout={
  visible:gitBox.width>0&&statusBox.width>0,
  fits:gitBox.right<=statusBox.left+1&&statusBox.right<=localeBar.right+1&&localeStatus.scrollWidth<=localeStatus.clientWidth+1
};
localeRoot.remove();
const telemetryLayout=(()=>{
  const fixture=root.cloneNode(true);
  fixture.removeAttribute('id');
  document.body.append(fixture);
  const now=Date.now(),input={view_id:'layout:telemetry',state:'dev_in_progress',work_unit:{roles:[],git:{repository:'repo',branch:'codex/'+('branch-segment-'.repeat(12))},telemetry:{context:{input_tokens:50,window_tokens:100,observed_at_ms:now},request_samples:Array.from({length:10},(_,index)=>({observed_at_ms:now-index*1000,retried:false}))}}};
  render(fixture,input);
  const section=fixture.querySelector('.sc-task-view');
  const box=selector=>section.querySelector(selector).getBoundingClientRect();
  const branch=section.querySelector('[data-sc-git]');
  const usage=section.querySelector('[data-sc-context-usage]');
  const headerLeft=box('.sc-task-view__header-left'),topbar=box('.sc-task-view__topbar'),status=box('[data-sc-field=state]'),wifi=box('[data-sc-request-icon]');
  const observed={fits:section.scrollWidth<=section.clientWidth,viewportFits:section.getBoundingClientRect().right<=innerWidth,columnsSeparate:headerLeft.right<=status.left+1,statusAtRight:Math.abs(status.right-topbar.right)<2,usageBeforeWifi:usage.getBoundingClientRect().right<=wifi.left+1,branchBeforeUsage:!!(branch.compareDocumentPosition(usage)&Node.DOCUMENT_POSITION_FOLLOWING),viewport:innerWidth};
  fixture.remove();
  return observed;
})();
const modeLayouts=[];
const modeLayoutRoot=root.cloneNode(true);
modeLayoutRoot.removeAttribute('id');document.body.append(modeLayoutRoot);
for(const [systemLocale,task_type,state,expected] of [
  ['zh-CN','异常排查','dev_in_progress','异常排查 · 排查与修正中'],
  ['en-GB','异常排查','dev_in_progress','Issue investigation · Investigating and correcting'],
  ['zh-CN','需求澄清','qa_passed','需求澄清 · 完成核验中'],
  ['en-GB','需求澄清','qa_passed','Requirements clarification · Verifying completion']
]){
  const input={view_id:'layout:mode',state,work_unit:{task_type,roles:[],git:{repository:'kyojin',branch:'codex/'+('branch-segment-'.repeat(12))},telemetry:{context:{input_tokens:50,window_tokens:100,observed_at_ms:Date.now()}}}},before=JSON.stringify(input);
  render(modeLayoutRoot,input,{systemLocale});
  const section=modeLayoutRoot.querySelector('.sc-task-view'),status=section.querySelector('[data-sc-field=state]'),left=section.querySelector('.sc-task-view__header-left').getBoundingClientRect(),bar=status.parentElement.getBoundingClientRect(),box=status.getBoundingClientRect();
  modeLayouts.push({expected,text:status.textContent,visible:box.width>0&&box.height>0,fits:section.scrollWidth<=section.clientWidth&&status.scrollWidth<=status.clientWidth+1&&status.scrollHeight<=status.clientHeight+1,viewportFits:section.getBoundingClientRect().right<=innerWidth+1,columnsSeparate:left.right<=box.left+1,statusAtRight:Math.abs(box.right-bar.right)<2,telemetryVisible:!section.querySelector('[data-sc-telemetry]').hidden,unchanged:before===JSON.stringify(input)});
}
modeLayoutRoot.remove();
const idle=root.querySelector('[data-sc-role=req]');const result={modeStatuses,modeRejected,modeLayouts,invalidTaskType,missingTaskType,missingTaskTypeUnchanged,invalidActivityStatuses,localeResults,localeLayout,telemetryLayout,terminalHandoffs,handoffFreshness,clickSelection,plainStatuses,projectFiles,projectUpdates,connectorFiles,absoluteFiles,emojiTiming,fileActivity,fileFrames,roleLines,listHeights,pulseFrames,pulseStatics,lineInteraction,lineSummary,summaryRemoval,partitions,dynamicLanes,leftTall,summaryTypography,roleTones,globalTones,roleColors,globalColors,activeRoleMotion,connectors,statusLayout,reduced,viewAnimation:getComputedStyle(view).animationName,activeAnimation:getComputedStyle(active,'::before').animationName,idleAnimation:getComputedStyle(idle,'::before').animationName,replay:active.classList.contains('is-manual-replay'),viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth};parent.postMessage({scVisualResult:result},'*');
</script></body></html>`;

function readChromeResult(pagePath, profilePath, width, reduced = false) {
  const args = ["--headless=new", "--disable-gpu", "--no-sandbox", `--user-data-dir=${profilePath}`, `--window-size=${Math.max(width,600)},900`, "--virtual-time-budget=2000", "--dump-dom"];
  if (reduced) args.push("--force-prefers-reduced-motion");
  args.push(new URL(`file:///${pagePath.replaceAll("\\", "/")}`).href);
  const run = spawnSync(browser, args, { encoding: "utf8", timeout: 30000 });
  assert.equal(run.status, 0, run.stderr || "Browser visual-state test failed");
  const encoded = run.stdout.match(/data-sc-test-result="([^"]+)"/)?.[1];
  const visualError=run.stdout.match(/data-sc-visual-error="([^"]+)"/)?.[1];
  assert.ok(encoded, "Browser did not emit the visual-state result"+(visualError?": "+visualError:""));
  return JSON.parse(encoded.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"));
}

try {
  fs.writeFileSync(page, harness, "utf8");
  const run = spawnSync(browser, ["--headless=new", "--disable-gpu", "--no-sandbox", `--user-data-dir=${profile}`, "--window-size=360,900", "--dump-dom", new URL(`file:///${page.replaceAll("\\", "/")}`).href], { encoding: "utf8", timeout: 30000 });
  assert.equal(run.status, 0, run.stderr || "Browser behavior test failed");
  const encoded = run.stdout.match(/data-sc-test-result="([^"]+)"/)?.[1];
  assert.ok(encoded, "Browser did not emit the SC behavior result: "+(run.stdout.match(/data-sc-test-error="([^"]+)"/i)?.[1]||run.stdout.slice(-3000)));
  const result = JSON.parse(encoded.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"));
  for(const [scenario,preserved] of Object.entries(result.focus)) assert.equal(preserved,true,scenario+' must retain valid same-task focus without stealing focus for removed, hidden or unrelated controls');
  for(const [state,observed] of Object.entries(result.lifecycle.stops)) {
    assert.deepEqual(observed.active,[],state+' must suppress stale running activity');
    assert.deepEqual(observed.current,[],state+' must remove the active accessibility marker');
  }
  for(const [state,observed] of Object.entries(result.lifecycle.repairs)) assert.deepEqual(observed.active,['dev'],state+' must retain explicit repair activity');
  for(const [key,value] of Object.entries(result.lifecycle.phases)){const [state,status]=key.split(':');assert.equal(value.label,state==='ready_for_cr'?'功能开发 · 审查中':'功能开发 · 测试中');assert.deepEqual(value.active,status==='running'?[state==='ready_for_cr'?'cr':'qa']:[],key+' must expose only the actual executing owner');}
  for(const [key,value] of Object.entries(result.lifecycle.qaGate)) assert.equal(value,'TypeError',key+' must reject QA activity until selected CR has exactly passed');
  assert.deepEqual(result.lifecycle.sameView.open,['req'],'same task must preserve a valid manual selection');
  assert.deepEqual(result.lifecycle.manuallyClosed.open,[],'same task must preserve manually collapsed cards');
  for(const field of ['newView','removedSelection','resumed']) assert.deepEqual(result.lifecycle[field].open,[],field+' must not auto-expand the current active role');
  assert.deepEqual(result.lifecycle.paused,{active:[],open:[],current:[]},'pausing must clear activity and automatic expansion');
  assert.equal(result.lifecycle.unchanged,true,'rendering must not mutate the authoritative snapshot');
  assert.deepEqual(result.boundaries.map(item=>[item.roles,item.active,item.open]), [[[],[],[]],[['dev','cr'],['dev'],[]],[['qa','dev'],[],[]]], "selected roles determine activity while expansion remains user-selected");
  assert.deepEqual(result.excludedFallback.active, [], "global state cannot activate an excluded role");
  assert.ok(result.invalidStates.every(state=>state==='TypeError'), "malformed and unknown states must be rejected");
  assert.ok(result.invalidRoles.every(error=>error==='TypeError'), "invalid role selections must be rejected");
  assert.ok(result.contractFailures.every(error=>error==='TypeError'), "missing snapshot fields must be rejected");
  assert.deepEqual(result.emptyView.roles, [], "empty snapshots must not invent participants");
  assert.equal(result.defaultPreview, null, "initial rendering must not select the active role as an implicit preview");
  assert.deepEqual(result.flow, { roles: ["req", "dev", "cr", "qa"], titles: ["REQ", "DEV", "CR", "QA"], lastRole: "qa", extraExitNodes: 0, exitTextCount: 0, connectorCount: 3, firstNode: "req" }, "role connectors must begin between the first and second role");
  assert.equal(result.defaults.connectorGeometry.length, 3, "only transitions between role cards must have connectors");
  assert.ok(result.defaults.connectorGeometry.every(({before,after,headTop})=>before!=="none"&&after!=="none"&&parseFloat(headTop)>0), "connectors must expose a visible stem and solid downward arrowhead in the browser");
  const {connectorGeometry,...defaultValues}=result.defaults;
  assert.deepEqual(defaultValues, { summary: "", summaryDom:0, bottomSummary:0, selected: "REQ → DEV → CR → QA", contextRemoved: true, namesRemoved: true, projectMcpsHidden: true, debugHidden: true, autoMotion: false, previewHeaders:0, frameBorders:{context:"2px",preview:"2px",role:"2px",roleDivider:"2px",previewDivider:"0px"} }, "task frames keep 2px borders and the preview has no header or top content divider");
  assert.deepEqual(result.debugTrue, { hidden: false, replay: true }, "strict debug true must expose and enable replay");
  for (const mode of [result.debugString, result.debugDefault, result.debugFalse, result.debugInSnapshot]) assert.deepEqual(mode, { hidden: true, replay: false }, "only options.debug true may enable replay; nondebug programmatic clicks must not replay");
  assert.equal(result.provided.headerText.includes("SURVEY CORPS"), false, "header must omit the removed metadata row");
  assert.equal(result.provided.headerText.includes("kyojin"), false, "project metadata must not render in the header");
  assert.equal(result.provided.headerText.includes("sc-task-view:"), false, "view identifiers must not render in the header");
  assert.equal(result.provided.taskType, "功能开发");
  assert.equal(result.provided.selected, "DEV → QA", "selection must come from the orchestrator rather than all cards");
  assert.deepEqual(result.provided.metrics,{taskElapsed:"1天 01小时 01分 01秒",devElapsed:"1分 05秒",roleMetricCount:1},"elapsed time must retain its units and each role must have one metric");
  assert.deepEqual(result.telemetryCases.withoutTelemetry,{hidden:true,branch:"repo · main",statusColumn:true},"missing optional telemetry must leave current header data visible");
const wifiLabel=(count,level)=>"过去 60 分钟内最近 10 次已结束请求中，"+count+" 次发生重试（"+level+"）";
  const resultByRetry={0:["green","低"],3:["green","低"],4:["yellow","中"],7:["yellow","中"],8:["red","高"],10:["red","高"]};
  for (const [count,[state,level]] of Object.entries(resultByRetry)){
    assert.deepEqual(result.telemetryCases.thresholds[count],{state,label:wifiLabel(count,level)});
  }
  assert.deepEqual(result.telemetryCases.boundary,{
    fill:"25.5%",visibleText:"",usageTooltip:"上下文用量 · 51 / 200 个 token (25.5%)",meterValue:"25.5",meterText:"25.5%",
    state:"green",aria:wifiLabel(3,"低"),tooltip:wifiLabel(3,"低"),branchBeforeUsage:4,usageBeforeIcon:4,
  });
  assert.deepEqual(result.telemetryCases.offline,{state:"green",aria:wifiLabel(3,"低"),x:"none"},"browser network events must not replace the latest snapshot telemetry");
  assert.deepEqual(result.telemetryCases.online,{state:"green",aria:wifiLabel(3,"低"),x:"none"});
  assert.deepEqual(result.telemetryCases.expired,{visibleText:"",usageTooltip:"",fill:"0px",trackDisplay:"block",meterRole:null,meterText:null,iconState:"green"});
  assert.deepEqual(result.telemetryCases.empty,{context:"",fill:"0px",trackDisplay:"block",aria:null,tooltip:null,red:"rgb(155, 168, 184)"});
  assert.deepEqual(result.telemetryCases.partial,{state:"unknown",aria:"过去 60 分钟内已观测 9/10 次完整请求，样本不足"});
  assert.deepEqual(result.telemetryCases.confirmed,{state:"offline",label:"已确认连接断开",x:"inline",color:"rgb(155, 168, 184)"});
  assert.deepEqual(result.telemetryCases.confirmedAfterOnline,{state:"offline",aria:"已确认连接断开"});
  assert.deepEqual(result.telemetryCases.recovered,{state:"green",aria:wifiLabel(2,"低")});

  assert.deepEqual(result.invalidMetrics,Array(4).fill('TypeError'),"negative and fractional elapsed time must reject the entire snapshot");
  assert.ok(result.missingMetrics.every(value=>value===''),"a missing optional elapsed metric must remain blank");
  const missingDataExpected={literal:["未提供"],malicious:[result.payload],absent:[],undefined:[],null:[],"empty-string":[],"empty-array":[]};
  assert.deepEqual(result.missingData.map(item=>item.name),["zero","false","literal","malicious","absent","undefined","null","empty-string","empty-array","mixed"],"all missing-data boundary scenarios must execute");
  assert.deepEqual(result.missingData.filter(item=>item.error).map(item=>[item.name,item.error]),[["zero","TypeError"],["false","TypeError"],["null","TypeError"],["empty-array","TypeError"],["mixed","TypeError"]],"invalid field types must be rejected instead of coerced or filtered");
  for(const item of result.missingData.filter(item=>!item.error)){
    const items=missingDataExpected[item.name],metadata=typeof item.name==='string'&&["literal","malicious"].includes(item.name)?items[0]:"";
    const expectedMetadata=['literal','malicious'].includes(item.name)?[item.name==='literal'?'未提供':result.payload,'功能开发',item.name==='literal'?'未提供':result.payload]:['UI behavior fixture','功能开发',''];
    assert.deepEqual(item.metadata,expectedMetadata,item.name+" must render only explicitly supplied metadata and never fill missing fields from prior data");
    assert.deepEqual(item.headings,items.length?["摘要","必要证据","风险"]:[],item.name+" renders only detail headings with supplied content");
    assert.deepEqual(item.contents,Array.from({length:items.length?3:0},()=>({text:items.join(""),items,children:items.length?1:0})),item.name+" must suppress empty fields while preserving supplied text");
    assert.equal(item.injectedElements,0,item.name+" must use textContent instead of interpreting HTML");
    assert.equal(item.executed,false,item.name+" must not execute supplied HTML");
  }
  assert.deepEqual(result.missingStateLabels,Array(3).fill({error:'TypeError'}),"omitted, null and empty selected role statuses must be rejected");
  assert.deepEqual(result.elapsedBoundaries,["0毫秒","1毫秒","999毫秒","1秒"],"subsecond elapsed values must preserve measured precision");
  assert.deepEqual(result.provided.projectMcps, { hidden:false, open:false, count:"(3)", names:["codegraph","CodeGraph","filesystem"] }, "project MCPs must preserve supplied order, case and repeated entries");
  assert.equal(result.provided.reason, "仅实现和验收；此说明专门用于验证长文本始终在元数据值列内自然换行，且不会挤占左侧标签列。");
  assert.equal(result.provided.metadataLayout.className, "sc-task-view__metadata");
  assert.match(result.provided.metadataLayout.gridTemplateColumns, /^78px /, "metadata must reserve a stable first column for labels");
  assert.equal(result.provided.metadataLayout.alignItems, "baseline");
  assert.equal(result.provided.metadataLayout.labelTextAlign, "right");
  assert.ok(result.provided.metadataLayout.labelValueTopDelta<=1, "metadata labels and values must align on their first baseline");
  assert.equal(result.provided.metadataLayout.valueStartsAfterLabel, true);
  assert.equal(result.provided.metadataLayout.reasonWraps, true, "long metadata must wrap in the value column");
  assert.equal(result.provided.metadataLayout.reasonFits, true, "long metadata must not overflow the value column");
  assert.equal(result.provided.summaryTitle,"任务总结","the summary title must render inside its content");
  assert.equal(result.provided.summary, result.payload, "task summary must preserve supplied text safely");
  assert.equal(result.provided.summaryInsideAside, true); assert.equal(result.provided.visibleSummaryCount,1,"terminal summary must be unique in the same aside");
  assert.equal(result.provided.summaryAfterQA, true);
  assert.equal(result.provided.roleCount, 2, "task summary must not create an extra flow card");
  assert.equal(result.provided.contextRemoved, true);
  assert.equal(result.provided.namesRemoved, true);
  assert.equal(result.provided.injectedElements, 0, "task summary and project MCPs must not inject HTML");
  assert.deepEqual(result.removed, { headerText: "功能开发 · 任务完成", contextRemoved: true, namesRemoved: true, projectMcpsHidden: true, summary: null, summaryTitle: null, summaryBodyNodes: 0 }, "an absent task summary produces no generated conclusion or placeholder");
  assert.deepEqual(result.conclusionCases.map(item=>[item.name,item.visible,item.text]),[
    ['terminal-without-summary',false,''],
    ['terminal-with-explicit-summary',true,'任务总结结果显式提供的任务结论'],
    ['verified-only',true,'任务总结已验证独立验证'],
    ['blocked-without-summary',false,''],
    ['running-with-summary',false,''],
  ],"the task summary contains only explicitly supplied summary and verified data");
  assert.ok(result.conclusionCases.every(item=>!item.text.includes('工作流结论')&&!item.text.includes('本轮执行已结束')),"the renderer must not synthesize a conclusion from terminal state or snapshot history");
  for(const item of result.conclusionCases.filter(item=>item.expected&&item.hover)){
    assert.equal(item.hover.text,item.text,item.name+' keeps the conclusion visible during hover');
    assert.equal(item.hover.owner,undefined,item.name+' prevents hover from taking over the preview');
    assert.equal(item.focused.text,item.text,item.name+' keeps the conclusion visible during keyboard focus');
    assert.equal(item.focused.owner,undefined,item.name+' prevents focus from taking over the preview');
  }
  assert.deepEqual(result.roleStatuses, result.roleCases, "all supported role statuses must display Chinese");
  assert.notEqual(result.roleStatusClasses.running, result.roleStatusClasses.passed, "running and completed roles must use different semantic color classes");
  assert.notEqual(result.roleStatusClasses.passed, result.roleStatusClasses.blocked, "completed and failed roles must use different semantic color classes");
  assert.ok(Object.entries(result.globalStatuses).every(([state,label])=>label==='功能开发 · '+result.globalCases[state]), "all supported global statuses must display Chinese without codes");
  assert.notEqual(result.globalStatusClasses.qa_passed, result.globalStatusClasses.qa_failed, "passed and failed workflow states must use different semantic color classes");
  assert.deepEqual(result.unknown, { global: "TypeError", role: "TypeError", img: 0 }, "unknown states and role statuses must be rejected without fallback wording");
  assert.deepEqual(result.prototypeFallbacks, Array(3).fill('TypeError'), "prototype property names must be rejected as role statuses");
  assert.deepEqual(result.pendingBodies,["req","dev","cr","qa"].map(role=>({role,text:"",children:0,controls:0})),"pending bodies suppress supplied fields, metrics, subskills and controls");
  assert.deepEqual(result.initial, [], "initial render must not auto-expand the resolved CR role");
  assert.deepEqual(result.sameSnapshot, ["req"], "same snapshot must preserve the user's REQ selection");
  assert.deepEqual(result.changedActive, ["req"], "a current user-opened role remains open when activity changes");
  assert.deepEqual(result.afterReplay, ["req"], "animation replay must not change the accordion");
  assert.equal(result.stateAfter, result.stateBefore, "animation replay must not change task state");
  assert.ok(result.initialToggleListeners>0, "initial render must bind the native detail handlers");
  assert.equal(result.activeToggleListeners, result.initialToggleListeners, "rerender must retain the initial toggle listener count without duplicate bindings");
  assert.deepEqual(result.progress, {req:false,dev:false,cr:false,qa:false}, "role cards must not render progress bars or percentages");
  assert.deepEqual(result.waitingActive, [], "waiting workflow states must not mark a role as actively animating");
  assert.deepEqual(result.finishedDevActive, [], "a completed DEV status must suppress a stale global in-progress fallback");
  const toneColors={pending:"rgb(149, 163, 181)",active:"rgb(70, 184, 238)",completed:"rgb(39, 201, 176)",passed:"rgb(75, 216, 130)",danger:"rgb(237, 117, 137)",waiting:"rgb(233, 200, 92)",revision:"rgb(236, 155, 79)",unknown:"rgb(255, 255, 255)"};
  const groupStyleExpected={borders:Array.from({length:4},()=>["2px","solid","rgb(75, 88, 105)"]),radius:"6px",padding:"10px 12px"};
  for(const mode of [{width:320,reduced:false},{width:960,reduced:false},{width:320,reduced:true}]) {
    const srcdoc=visualHarness.replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");
    // A fixed iframe viewport avoids Chrome's desktop-window minimum width.
    const wrapper=`<!doctype html><html><body><script>window.addEventListener('message',event=>{if(event.source===document.querySelector('iframe').contentWindow){if(event.data.scVisualResult)document.body.dataset.scTestResult=JSON.stringify(event.data.scVisualResult);if(event.data.scVisualError)document.body.dataset.scVisualError=event.data.scVisualError}});</script><iframe style="border:0;width:${mode.width}px;height:900px" srcdoc="${srcdoc}"></iframe></body></html>`;
    fs.writeFileSync(page,wrapper,"utf8");
    const observed=readChromeResult(page,path.join(temp,`visual-${mode.width}-${mode.reduced}`),mode.width,mode.reduced);
    assert.deepEqual(observed.telemetryLayout,{fits:true,viewportFits:true,columnsSeparate:true,statusAtRight:true,usageBeforeWifi:true,branchBeforeUsage:true,viewport:mode.width},"topbar telemetry follows Git without displacing the right-aligned status or overflowing the viewport");
    assert.equal(observed.viewport,mode.width,"responsive cases must run at the exact requested iframe viewport");
  assert.deepEqual(observed.localeResults.map(item=>item.error?[item.scenario,item.error]:[item.scenario,item.english,item.chinese]),[
      ["systemChineseWebviewEnglish",false,true],["systemEnglishWebviewChinese",true,false],["missingSystem","RangeError"],
      ["invalidSystem","RangeError"],["unsupported","RangeError"],["unsupportedRegion","RangeError"]
    ],"the renderer requires an explicit supported system locale and never falls back to webview language");
    for(const item of observed.localeResults.filter(item=>!item.error)){
      const expected=item.english
        ? {status:"Feature development · In development",role:"In progress",headings:["Summary"],a11y:"Task details"}
        : {status:"功能开发 · 开发中",role:"进行中",headings:["摘要"],a11y:"任务信息"};
      const {scenario,english,chinese,...content}=item;
      assert.deepEqual(content,{...expected,summary:"Preserve 原文",target:"修正 <sample> label",unchanged:true},scenario+" localizes interface labels while preserving authored text");
    }
    assert.deepEqual(observed.localeLayout,{visible:true,fits:true},"long English status and Git info fit together at each viewport");
    assert.equal(observed.modeStatuses.length,34,"supported modes and valid repair cases must all execute");
    assert.deepEqual(observed.modeRejected,[['missing-optimization-status','TypeError'],['cr_blocked','TypeError'],['qa_failed','TypeError'],['qa_conditional','TypeError']]);
    assert.equal(observed.invalidTaskType,'TypeError');
    assert.equal(observed.missingTaskType,'TypeError','missing task_type must reject rendering');
    assert.equal(observed.missingTaskTypeUnchanged,true,'missing task_type must leave the valid DOM intact');
    assert.ok(observed.invalidActivityStatuses.every(([,error])=>error==='TypeError'));
    for(const {expected,expectedActive,tone,...actual} of observed.modeStatuses){
      assert.deepEqual(actual,{text:expected,active:expectedActive,unchanged:true},expected+' follows the agreed phase and activity');
      if(expected.endsWith('任务完成'))assert.equal(tone,'passed','mode completion uses the success color');
    }
    assert.equal(observed.modeLayouts.length,4);
    for(const {expected,...actual} of observed.modeLayouts)assert.deepEqual(actual,{text:expected,visible:true,fits:true,viewportFits:true,columnsSeparate:true,statusAtRight:true,telemetryVisible:true,unchanged:true},expected+' fits beside long Git and telemetry metadata at '+mode.width+'px');
    assert.equal(observed.handoffFreshness.length,9);for(const item of observed.handoffFreshness){if(item.key==='missing-status'){assert.equal(item.error,'TypeError');continue;}assert.deepEqual(item.paths,item.expected?['D:/workspace/requirements.md']:[],item.key+' renders only a current eligible delivery');assert.equal(item.unchanged,true,'handoff filtering preserves authoritative history');}
    assert.equal(observed.terminalHandoffs.length,19);for(const item of observed.terminalHandoffs){assert.deepEqual(item.paths,['ready_for_qa','paused','needs_user_confirm','blocked'].includes(item.state)?['D:/workspace/requirements.md']:[],item.state+' applies terminal-only delivery hiding');assert.equal(item.roles,2);assert.equal(item.arrows,1,'terminal transitions keep the role chain arrows');assert.equal(item.unchanged,true,'terminal hiding preserves delivery history');}
    assert.deepEqual(observed.clickSelection.map(item=>[item.key,item.selected]),[['default',[]],['hover',[]],['click-dev',['dev']],['click-cr',['cr']],['same-view',['cr']],['deselect',[]],['new-view',[]],['removed',[]]],"click selection is unique, can be cleared, persists only within the same view and clears for removed roles");
    assert.deepEqual(observed.clickSelection.map(item=>[item.key,item.preview]),[['default',null],['hover','cr'],['click-dev','dev'],['click-cr','cr'],['same-view','cr'],['deselect','cr'],['new-view',null],['removed',null]],"an explicit click controls active-task preview until it is cleared or its role is removed");
    for(const item of observed.clickSelection)for(const [index,edge] of item.edges.entries()){const selected=item.selected.length&&index===(item.selected[0]==='dev'?0:1);assert.equal(edge.content,selected?'""':'none',item.key+' shows the crescent only for the clicked role');assert.equal(edge.animation,'none','selected crescent remains static even with reduced motion');if(selected)assert.match(edge.shadow,/3px 0px 0px 0px inset/);}
    assert.equal(observed.roleLines.length,roleLineCases.length,"all subskill-name cases execute at each viewport");
    for(const [index,item] of observed.roleLines.entries()){
      const expected=roleLineCases[index];assert.equal(item.name,expected.name);
      if(expected.reject){assert.equal(item.error,expected.reject,expected.name+' must reject contradictory or unknown role status');continue;}
      const expectedTexts=expected.texts;assert.deepEqual(item.lines.map(line=>line.text),expectedTexts,item.name+" preserves every valid supplied name in order");assert.equal(item.count,expectedTexts.length,item.name+" renders every supplied valid record without a blank row");
      assert.equal(item.removedUI,0,item.name+" has no subskill area in inline, preview or size copies");assert.equal(item.controls,0,item.name+" details contain only task fields");assert.equal(item.active,expected.active,item.name+" uses the existing role activity gate");
      assert.equal(item.unchanged,true,item.name+" keeps authoritative snapshots unchanged");
      for(const [lineIndex,line] of item.lines.entries()){
        const running=(expected.runningIndices||[expected.runningIndex]).includes(lineIndex);assert.equal(line.title,expectedTexts[lineIndex],item.name+" exposes each full tooltip");assert.equal(line.children,0,item.name+" keeps safe text");assert.equal(line.below,true,item.name+" stacks rows below status or the preceding row");assert.ok(line.height>0&&line.height<=line.lineHeight+1,item.name+" reserves one line per record even when blank");
        assert.equal(line.whiteSpace,"nowrap");assert.equal(line.overflow,"hidden");assert.equal(line.textOverflow,"ellipsis");assert.equal(line.shimmer,running,item.name+" marks each current running record");assert.equal(line.animation,running&&!mode.reduced?"sc-status-shimmer":"none",item.name+" respects activity gates and reduced motion");
        if(running&&!mode.reduced){assert.equal(line.color,"rgba(0, 0, 0, 0)");for(const color of ["rgb(155, 168, 184)","rgb(232, 237, 243)","rgb(255, 255, 255)"])assert.ok(line.gradient.includes(color),item.name+" uses neutral name shimmer colors");for(const color of ["rgb(70, 184, 238)","rgb(185, 226, 255)"])assert.ok(!line.gradient.includes(color),item.name+" avoids status blue in names");}
        else{assert.equal(line.color,"rgb(155, 168, 184)",item.name+" keeps the default muted name color");assert.equal(line.gradient,"none");}assert.equal(line.fits,true,item.name+" keeps each row inside the role card");
      }
      assert.equal(item.nextAbsent,true,item.name+" suppresses role next-action text");
      assert.deepEqual(item.headings,[],item.name+" omits empty detail fields and next action");
      if(expected.name==="long-name"&&mode.width===960)assert.equal(item.lines[0].clipped,true,"the longest allowed DEV name exercises real clipping in the desktop role lane");
    }
    const pulseAccents={req:[189,155,234],dev:[75,216,130],cr:[233,200,92],qa:[237,117,137]},pulseDistance=(left,right)=>Math.hypot(...left.map((value,index)=>value-right[index])),pulseLuminance=rgb=>rgb.map(value=>{value/=255;return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;}).reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0),pulseContrast=(text,background)=>(pulseLuminance(text)+.05)/(pulseLuminance(background)+.05);
    assert.deepEqual(observed.pulseFrames.map(item=>item.role),["req","dev","cr","qa"]);
    for(const item of observed.pulseFrames){assert.equal(item.active,true);assert.equal(item.unchanged,true);assert.deepEqual(item.base,[16,25,35]);assert.deepEqual(item.low.border,pulseAccents[item.role]);assert.deepEqual(item.high.border,item.low.border);assert.deepEqual(item.end.background,item.low.background);assert.equal(item.historyAnimation,"none");
      if(mode.reduced){assert.equal(item.animation,"none");assert.equal(item.duration,null);assert.deepEqual(item.low.background,item.base);assert.deepEqual(item.high.background,item.base);}
      else{assert.equal(item.animation,"sc-running-pulse");assert.equal(item.duration,1800);for(const [frame,weight] of [[item.low,.03],[item.high,.08]])for(const [index,value] of frame.background.entries())assert.ok(Math.abs(value-(item.base[index]*(1-weight)+pulseAccents[item.role][index]*weight))<=1,item.role+" uses the approved faint character tint");assert.ok(pulseDistance(item.low.background,item.high.background)>0,item.role+" has a visible low/high fill change");assert.ok(pulseDistance(item.high.background,item.base)<pulseDistance(item.high.border,item.base)*.12,item.role+" fill stays substantially weaker than its border");assert.notEqual(item.low.shadow,item.high.shadow,"fill retains the existing border glow cycle");}
      for(const frame of [item.low,item.high]){assert.ok(pulseContrast(item.text,frame.background)>=7,item.role+" role label remains readable");assert.ok(pulseContrast(item.muted,frame.background)>=4.5,item.role+" historical names remain readable");}
    }
    assert.deepEqual(observed.pulseStatics.map(item=>item.name),["stopped-req","stopped-dev","stopped-cr","stopped-qa","invalid-status","conflicting-running","qa-before-cr"]);for(const item of observed.pulseStatics){if(item.name.startsWith('stopped-')){assert.equal(item.error,null);assert.equal(item.active,0,'explicit blocked status stops activity');}else assert.equal(item.error,'TypeError',item.name+' must reject invalid or conflicting activity');}
    const emojiTimes={req:['2.4s','-0.3s'],dev:['2.9s','-1.1s'],cr:['3.4s','-2s'],qa:['3.9s','-2.8s']};
    assert.equal(observed.emojiTiming.length,20);
    for(const item of observed.emojiTiming){if(item.error){assert.equal(item.error,'TypeError',item.role+' '+item.status+' contradictory state is rejected');continue;}if(item.status==='blocked'){assert.deepEqual(item.layers,[],item.role+' blocked status without an explicit blocker type has no substitute icon');continue;}for(const layer of item.layers){if(mode.reduced)assert.equal(layer.name,'none',item.role+' respects reduced motion');else if(layer.name!=='none')assert.deepEqual([layer.duration,layer.delay],emojiTimes[item.role],item.role+' '+item.status+' uses its own emoji period and phase');}if(!mode.reduced&&item.status==='pending')assert.notEqual(item.layers[0].name,'none',item.role+' pending hourglass animates');}
    assert.deepEqual(observed.fileActivity.map(item=>item.key),['initial','same','switch','cancel','stop','empty']);
    for(const item of observed.fileActivity){if(item.key==='stop'){assert.equal(item.fileFocused,false,'paused file activity leaves no file focus');if(mode.width<=560){assert.equal(item.inlineAbsent,true,'paused narrow roles have no inline file strip');continue;}}assert.equal(item.inlineAbsent,false,item.key+' must retain an observable file strip');assert.equal(item.injected,0,'file paths remain safe literal text');if(['stop','empty'].includes(item.key)){assert.equal(item.hidden,'true');assert.equal(item.inert,true);assert.equal(item.current,'');}else{assert.deepEqual(item.frame,{height:30,borders:['2px','2px','2px','2px'],radius:'6px',font:'11px'},item.key+' keeps the compact bordered file frame and full current row');assert.equal(item.hidden,'false');assert.equal(item.inert,false);assert.equal(item.animation,item.key==='switch'&&!mode.reduced?'sc-file-switch':'none');if(item.key==='switch'&&!mode.reduced)assert.equal(item.duration,'0.22s');if(['initial','same','cancel'].includes(item.key)){const f=item.flat;assert.equal(f.perspective,'none');assert.equal(f.style,'flat');assert.deepEqual(f.matrix,[1,0,0,0,0,1,0,0,0,0,1,0,0,-3.5,0,1]);assert.equal(f.slots.length,3);for(const [index,slot] of f.slots.entries()){assert.equal(slot.transform,'none');assert.ok(Math.abs(slot.height-11)<.02,'flat text rows retain full unwarped height');if(index===1)assert.ok(Math.abs(item.clips[index]-11)<.02,'current row is fully visible');else if(slot.text)assert.ok(item.clips[index]>0&&item.clips[index]<11,'real neighbor is partly visible without requiring an exact fraction');}assert.equal(item.fields.length,3);for(const edges of item.fields)assert.ok(edges.every(delta=>Math.abs(delta)<.1),'detail fields and file frame share both edges');}}if(item.key==='switch')assert.equal(item.current,'D:/workspace/kyojin/src/<img onerror=alert(1)>.js');}
    assert.equal(observed.connectorFiles.length,13,'all declared handoff boundaries are observed');
    for(const item of observed.connectorFiles){
      if(['unowned'].includes(item.key)){assert.equal(item.error,'TypeError',item.key+' must reject malformed handoff records');continue;}
      assert.equal(item.unchanged,true);assert.deepEqual(item.paths,item.expected,item.key+' preserves every entry from the current accepted delivery');
      assert.deepEqual(item.names,item.expected.map(value=>value.replaceAll(String.fromCharCode(92),'/').split('/').at(-1)));
      assert.deepEqual(item.roles,item.key==='reordered'?['dev','req','cr','qa']:['req','dev','cr','qa'],'handoff labels never reorder roles');
      assert.ok(item.center.every(delta=>delta<=1),'file label and arrow stay centered between cards');assert.equal(item.head.top,'7px');assert.equal(item.head.bottom,'3px');
      assert.equal(item.fit,true);assert.equal(item.overflow,false);assert.equal(item.injected,0);assert.equal(item.executed,false);
      if(item.expected.length){assert.equal(item.group,'group');assert.equal(item.accessible,true);assert.equal(item.ariaLabel,'REQ → DEV 交接文件');assert.ok(item.middle<=4,'label stack remains at the arrow middle');assert.ok(item.above>=10&&item.below>=16,'upper stem and lower arrow head remain visible');}
      else{assert.equal(item.group,null);assert.equal(item.accessible,false);assert.equal(item.oldWidth,12);assert.equal(item.oldMinHeight,mode.width<=560?'24px':'36px');}
    }
    assert.equal(observed.absoluteFiles.length,11);
    for(const item of observed.absoluteFiles){
      if(['legacy','url','unc','traversal','control','drive-relative'].includes(item.key)){assert.equal(item.error,'TypeError',item.key+' must reject malformed local file paths');continue;}
      assert.equal(item.current,item.expected,item.key+' renders the complete supplied path');assert.equal(item.title,item.expected,'tooltip retains the complete supplied path');assert.equal(item.unchanged,true);assert.equal(item.injected,0);assert.equal(item.executed,false);
      if(item.expected){assert.ok(Math.abs(item.clips[1]-11)<.02,'absolute current row remains complete and planar');if(item.key==='no-neighbors')assert.deepEqual(item.slots,['',item.expected,'']);else{assert.deepEqual(item.slots,['/workspace/previous.js',item.expected,'D:/workspace/next.js']);assert.ok(item.clips[0]>0&&item.clips[0]<11&&item.clips[2]>0&&item.clips[2]<11,'real absolute neighbors remain partly visible');}}
    }
    assert.deepEqual(observed.projectFiles.map(item=>item.key),['windows','posix']);
    for(const item of observed.projectFiles){assert.equal(item.unchanged,true);assert.deepEqual(item.slots,['src/A.js','src/B.js','test/C.js'].map(display=>[display,item.prefix+display]),item.key+' displays project paths with original absolute tooltips');}
    assert.deepEqual(observed.projectUpdates.map(item=>item.key),['same-current','switch','end','cancel']);
    for(const item of observed.projectUpdates){const current=item.key==='same-current'?'B':item.key==='cancel'?'D':'C',previous='A';assert.deepEqual(item.slots,[['src/'+previous+'.js','D:/workspace/kyojin/src/'+previous+'.js'],['src/'+current+'.js','D:/workspace/kyojin/src/'+current+'.js'],['test/C.js','D:/workspace/kyojin/test/C.js']],item.key+' consistently formats only explicitly supplied file paths');assert.equal(item.animation,item.key==='switch'&&!mode.reduced?'sc-file-switch':'none');if(item.key==='same-current')assert.equal(item.focused,true,'project root changes preserve same-file focus');}
    for(const item of [...observed.listHeights.filter(item=>!item.error),...observed.connectorFiles.filter(item=>!item.error),...observed.partitions]){if(mode.width>560&&item.lane.previewVisible){assert.ok(Math.abs(item.lane.previewTopDelta)<=1,'the detail panel top aligns with the shared role frame');assert.ok(Math.abs(item.lane.previewBottomDelta)<=1,'the detail panel bottom aligns with the shared role frame');}else assert.ok(Math.abs(item.lane.end)<=1,'narrow role lane ends with its final role');assert.ok(Math.abs(item.lane.frameEnd-8)<=1,'dashed frame follows the role lane');}
    for(const item of observed.dynamicLanes){assert.equal(item.unchanged,true,'dynamic lane rendering leaves its snapshot unchanged');assert.ok(Math.abs(item.frameEnd-8)<=1,'the dashed frame follows the role lane');assert.ok(item.scrollWidth<=mode.width,'dynamic role counts do not cause horizontal overflow');assert.ok(item.cardHeights.every(height=>height>0)&&item.cardGrow.every(value=>value==='0'),'role cards keep natural content height');if(mode.width>560){assert.ok(item.previewFrameDeltas.every(delta=>Math.abs(delta)<=1),'the detail panel shares both edges with the role frame');assert.ok(item.connectorHeights.every(height=>Math.abs(height-36)<=1),'multi-role connectors keep their compact natural height');}else if(item.roles.length===1){assert.ok(Math.abs(item.laneHeight-item.cardHeights[0])<=1,'a single role keeps its natural card height');assert.equal(item.connectorHeights.length,0,'a single role has no artificial connector');}else{assert.ok(Math.abs(item.lastCardDelta)<=1,'narrow role lane ends with its final card');assert.ok(item.connectorHeights.every(height=>Math.abs(height-24)<=1),'narrow layout retains compact fixed connectors');}}
    if(mode.width>560){for(const item of observed.partitions)assert.ok(item.previewFrameDeltas.every(delta=>Math.abs(delta)<=1),item.kind+' details align with both shared role-frame edges');assert.ok(observed.partitions[2].height>observed.partitions[0].height+1,'long detail content expands its own panel naturally');assert.ok(observed.partitions[0].previewHeight<observed.partitions[2].previewHeight,'the panel height follows the selected detail instead of the longest unrelated role');assert.ok(observed.dynamicLanes.at(-1).previewNaturalHeight>observed.dynamicLanes.at(-1).laneContentHeight,'long right-side details determine the shared height when they exceed the role lane');assert.ok(observed.leftTall.naturalLaneHeight>observed.leftTall.naturalPreviewHeight+1,'the taller left role lane is measured against the right summary at natural size');assert.ok(observed.leftTall.panelHeight>=observed.leftTall.naturalLaneHeight-1,'the shared panel height follows the taller natural role lane');assert.ok(observed.leftTall.frameDeltas.every(delta=>Math.abs(delta)<=1),'the taller role lane and summary panel share both edges');}
    assert.equal(observed.fileFrames.length,mode.reduced?0:3);
    if(!mode.reduced){const [start,middle,end]=observed.fileFrames;assert.deepEqual(observed.fileFrames.map(frame=>frame.time),[0,110,220]);assert.deepEqual(start.matrix,[1,1,0,0,1,7.5,0]);assert.deepEqual(end.matrix,[1,1,0,0,1,-3.5,0]);assert.ok(middle.matrix[5]<7.5&&middle.matrix[5]>-3.5,'220ms transition moves upward between the two planar endpoints');for(const frame of observed.fileFrames)assert.deepEqual(frame.matrix.filter((_,index)=>index!==5),[1,1,0,0,1,0],'file movement never introduces 3D rotation');}
  const heightNames={zero:[],one:["tech-select"],three:["tech-select","refactor-with-goal","bug-fix"],five:["tech-select","refactor-with-goal","bug-fix","bug-cause","optimize"],duplicates:["tech-select","refactor-with-goal","bug-fix","bug-cause","optimize","tech-select","refactor-with-goal","bug-fix","bug-cause","optimize"],"shrink-one":["tech-select"],"remove-all":[],reorder:["optimize","refactor-with-goal","tech-select"],"nonarray-update":[]};
    assert.deepEqual(observed.listHeights.map(item=>item.key),Object.keys(heightNames));
    for(const item of observed.listHeights){if(item.key==='nonarray-update'){assert.equal(item.error,'TypeError','malformed subskill updates must fail');continue;}assert.deepEqual(item.names,heightNames[item.key],item.key+" replaces the entire current list in order");assert.equal(item.unchanged,true);assert.equal(item.fits,true);assert.deepEqual(item.borders,Array.from({length:3},()=>["2px","2px","2px","2px"]));for(const centers of item.arrowCenters)assert.ok(centers.every(delta=>delta<=1),item.key+" keeps vertical arrows centered between role cards");if(mode.width>560){assert.ok(item.linkCenter<=1.1,item.key+" keeps the ownership line centered on a variable-height summary");assert.ok(Math.abs(item.previewWidth-item.expectedPreviewWidth)<=1);assert.ok(item.rightDelta<=1);for(const size of Object.values(item.interaction))assert.equal(size[0],item.initial[0],item.key+" hover/focus preserves the task view width");}else{assert.equal(item.interaction,null);assert.equal(item.linkCenter,null);}}
    const heights=Object.fromEntries(observed.listHeights.map(item=>[item.key,item.summaryHeight]));assert.ok(heights.one>=heights.zero-1);assert.ok(heights.three>heights.one+1,"three records grow the role header naturally");assert.ok(heights.five>heights.three+1,"five names continue to grow the header");assert.ok(heights.duplicates>heights.five+1,"repeated records retain their own role-header rows");assert.ok(Math.abs(heights["shrink-one"]-heights.one)<=1);assert.ok(Math.abs(heights["remove-all"]-heights.zero)<=1);
    assert.deepEqual({...observed.lineSummary,scrollWidth:undefined},{inlineNextAbsent:true,previewNextAbsent:true,summaryNextAbsent:true,authorityRetained:true,scrollWidth:undefined},"role and task-summary next actions disappear while authoritative next-action data remains");
    assert.ok(observed.lineSummary.scrollWidth<=mode.width,"name lines and summary must not cause horizontal overflow");
    assert.deepEqual(observed.summaryRemoval.map(item=>item.name),["mixed-string","mixed-array","only-next-string","only-next-array","verified-only","empty","whitespace","literal-summary","unsafe-summary","entity-summary"]);
    for(const item of observed.summaryRemoval){
      if(['mixed-array','only-next-array'].includes(item.name)){assert.equal(item.error,'TypeError',item.name+' must reject an invalid next-action type');continue;}
      const hasSummary=!['only-next-string','only-next-array','empty','whitespace'].includes(item.name);
      assert.equal(item.unchanged,true,item.name+" retains authoritative next actions");assert.equal(item.nextAbsent,true,item.name+" omits next-action title and values in visible and reserve summaries");assert.equal(item.copiesEqual,true,item.name+" keeps visible and natural-size summary content identical");assert.equal(item.summaryVisible,hasSummary,item.name+" shows a summary only when authored summary data exists");assert.equal(item.fits,true);assert.equal(item.title,hasSummary?"任务总结":null,item.name+" adds a title only when summary content exists");assert.equal(item.injectedElements,0,item.name+" renders supplied summary text safely");assert.equal(item.fallback,null,item.name+" must not generate fallback text");assert.equal(item.generatedConclusion,false,item.name+" must not synthesize workflow conclusions");assert.deepEqual(item.groupStyles,Array.from({length:item.labels.length},()=>groupStyleExpected),item.name+" boxes every supplied group on all four sides");assert.deepEqual(item.reserveGroupStyles,item.groupStyles,item.name+" keeps hidden sizing group styles synchronized");
      if(item.name.startsWith("mixed-")){assert.equal(item.groupStyles.length,3);assert.deepEqual(item.labels,["结果","已验证","注意事项"]);assert.deepEqual(item.values,[["保留结果"],["保留验证"],["未验证：保留未验证","风险：保留风险"]]);}
      else if(item.name==="verified-only"){assert.deepEqual(item.labels,["已验证"]);assert.deepEqual(item.values,[["独立验证"]]);}else if(item.name==="entity-summary"){assert.deepEqual(item.labels,["结果"]);assert.deepEqual(item.values,[["&lt;img&gt; &amp; &quot; &#39;"]],"transport decoding must preserve literal entity text without recursive decoding");}else if(item.name==="literal-summary"||item.name==="unsafe-summary"){assert.deepEqual(item.labels,["结果"]);assert.deepEqual(item.values,[[item.name==="literal-summary"?"暂无总结":"<img src=x onerror=window.qaSummaryInjected=true>"]],item.name+" preserves explicit user text");}else{assert.deepEqual(item.labels,[]);assert.deepEqual(item.values,[]);assert.equal(item.bodyNodes,0,item.name+" leaves the absent summary body empty");assert.equal(item.contentText,"",item.name+" leaves no generated summary text");}
      assert.deepEqual(item.focused,item.initial,item.name+" focus does not resize the view");assert.deepEqual(item.restored,item.initial,item.name+" returning to the summary does not resize the view");if(mode.width>560){assert.equal(item.hover.owner,undefined);assert.deepEqual(item.hover.size,item.initial,item.name+" role hover cannot replace the conclusion or resize the task view");}else assert.equal(item.hover,null);
    }
    if(mode.width>560){const item=observed.lineInteraction;assert.equal(item.hovered.owner,"cr");assert.ok(item.hovered.frameDelta.every(delta=>delta<=1),'running hover keeps the detail panel aligned with the shared role frame');assert.equal(item.hovered.focus,true);assert.equal(item.returned,"dev");assert.equal(item.focused.owner,"cr");assert.ok(item.focused.frameDelta.every(delta=>delta<=1),'running focus keeps the detail panel aligned with the shared role frame');assert.equal(item.focused.focus,true);}
    else assert.equal(observed.lineInteraction,null,"narrow cards retain their inline detail interaction");
    assert.deepEqual(observed.partitions.map(item=>item.kind),["short","empty","long"]);
    for(const item of observed.partitions){
      const expectedCount=item.kind==="empty"?0:3;
      assert.equal(item.unchanged,true);assert.equal(item.count,expectedCount);assert.deepEqual(item.groupStyles,Array.from({length:expectedCount},()=>groupStyleExpected),item.kind+" renders only non-empty detail groups");if(mode.width>560)assert.deepEqual(item.reserveGroupStyles,item.groupStyles,"detail sizing copies retain all group box styles");else assert.equal(item.reserveGroupStyles,null);assert.deepEqual(item.headings,expectedCount?["摘要","必要证据","风险"]:[]);assert.deepEqual(item.titleSizes,Array.from({length:expectedCount},()=>"13px"));assert.equal(item.bodySize,"13px");assert.equal(item.pendingSections,0);assert.equal(item.noSubskillBody,true);assert.equal(item.fits,true,item.kind+" content grows naturally without overflow");
      if(item.kind==="empty"){assert.deepEqual(item.empty,[]);assert.equal(item.centerTop,null);assert.equal(item.centerBottom,null);}
      else {
        const [summary,evidence,risk]=item.boxes;
        if(mode.width>560){assert.deepEqual(item.layout,item.reserve,"visible and size copies use identical grid metrics");assert.equal(item.layout.display,"grid");assert.equal(item.layout.align,"start");assert.equal(item.layout.rowGap,"24px");assert.equal(item.layout.columnGap,"24px");assert.equal(item.layout.padding,"20px 0px");for(const box of [evidence,risk]){assert.ok(Math.abs(summary.x-box.x)<=1,"desktop fields share one left edge");assert.ok(Math.abs(summary.width-box.width)<=1,"desktop fields share one column width");}assert.ok(Math.abs(evidence.y-summary.y-summary.height-24)<=1,"evidence follows summary with the approved gap");assert.ok(Math.abs(risk.y-evidence.y-evidence.height-24)<=1,"risk follows evidence with the approved gap");assert.ok(item.centerTop<=1,item.kind+" starts the complete field group at the top");for(const [index,box] of item.boxes.entries())assert.ok(Math.abs(box.width-item.copyWidths[index])<=1,"reserve fields retain visible field widths");if(item.kind==="short")assert.ok(item.centerBottom<=8,"short details do not reserve empty space below their fields");}
        else{assert.equal(item.layout.display,"grid");assert.equal(item.layout.rowGap,"16px");assert.equal(item.layout.columnGap,"16px");assert.equal(item.reserve,null);assert.ok(Math.abs(summary.x-evidence.x)<=1&&Math.abs(summary.x-risk.x)<=1);assert.ok(evidence.y>=summary.y+summary.height&&risk.y>=evidence.y+evidence.height,"narrow fields form one natural column");}
      }
    }
    assert.ok(observed.partitions[2].height>observed.partitions[0].height,"long text expands the detail instead of clipping");assert.deepEqual(observed.summaryTypography,{title:"13px",heading:"11px",body:"13px"},"role title changes do not change task-summary typography");
    assert.deepEqual(observed.plainStatuses.map(item=>item.text),['功能开发 · 待开始','功能开发 · 待开始','功能开发 · 开发中','功能开发 · 审查中','功能开发 · 任务完成','功能开发 · 任务完成','功能开发 · 待开始','功能开发 · 已阻断'],"initial render, repeats, changes, aliases and view switches publish the current wording");
    assert.deepEqual(observed.plainStatuses.map(item=>item.tone.split('--').at(-1)),['pending','pending','active','waiting','passed','passed','pending','danger'],"static global status retains semantic colors across all updates");
    for(const item of observed.plainStatuses){assert.equal(item.children,0,"the global status contains only its current text");assert.equal(item.live,'polite');assert.equal(item.liveRegions,1,"only one current status is announced");assert.equal(item.animation,'none');assert.equal(item.animations,0,"status updates never create an outgoing animation");assert.deepEqual(item.pseudos,['none','none'],"status has no binder holes or decorative frame");assert.equal(item.border,'0px');assert.ok(item.height>=43.2,"mode-prefixed status retains a readable topbar height");assert.equal(item.git,'kyojin · codex/plain-status');assert.equal(item.nonOverlapping,true,"Git and status retain separate columns");assert.equal(item.unchanged,true);}
    assert.equal(observed.statusLayout.sameParent,true,"Git and global status share the same topbar");
    assert.ok(observed.statusLayout.topOffset<=1,"global status aligns to the top of the topbar");
    assert.ok(observed.statusLayout.rightOffset<=1,"global status stays right aligned even without Git metadata");
    if(observed.statusLayout.gitVisible){assert.ok(observed.statusLayout.gitLeftOffset<=1,"Git stays at the left edge of the topbar");assert.ok(observed.statusLayout.gitTopOffset<=1,"Git and global status align at the top");assert.equal(observed.statusLayout.nonOverlapping,true,"Git and global status do not overlap");}
    assert.equal(observed.statusLayout.fontSize,"33.8px","global status must use the approved 33.8px type");assert.equal(observed.statusLayout.lineHeight,"31.2px","global status must retain the approved 31.2px line height");assert.ok(observed.statusLayout.height>=43.2,"mode-prefixed status preserves a readable box height");
    assert.equal(observed.statusLayout.eyebrowCount,0,"work unit eyebrow must not render");
    assert.equal(observed.statusLayout.titleCount,0,"the redundant task-flow title must not render");
    for(const [status,tone] of Object.entries(observed.roleTones)) {
      for(const item of [observed.roleColors[status]]) {
        assert.ok(item.className.includes(`sc-task-view__state--${tone}`), `${status} must carry the ${tone} semantic class`);
        assert.equal(item.color,status==="running"&&!mode.reduced?"rgba(0, 0, 0, 0)":toneColors[tone],`${status} must retain its semantic color or running text gradient`);
        assert.equal(item.shimmer,status==="running",`${status} must shimmer only for the valid running role`);
      }
    }
    for(const [state,tone] of Object.entries(observed.globalTones)) assert.equal(observed.globalColors[state].color,toneColors[tone],`${state} must render the ${tone} workflow color`);
    assert.deepEqual(observed.connectors.map(item=>item.next),["dev","cr","qa"],"downward connectors must connect adjacent roles and omit the task-context arrow");
    for(const item of observed.connectors) {
      assert.ok(item.width>=8&&item.height>=22,"arrowheads must fit inside visible connectors");
      assert.equal(item.stemWidth,"2px");assert.ok(parseFloat(item.stemHeight)>0);
      assert.equal(item.left,"4px");assert.equal(item.right,"4px");assert.equal(item.top,"7px");assert.equal(item.bottom,"0px");
      assert.equal(item.topColor,item.color);assert.equal(item.leftColor,"rgba(0, 0, 0, 0)");assert.equal(item.rightColor,"rgba(0, 0, 0, 0)");
      assert.equal(item.headTransform,"matrix(1, 0, 0, 1, -4, 0)","the larger solid arrowhead must remain centered on its vertical stem without rotation");
      assert.equal(item.hidden,"true","decorative arrows must remain hidden from assistive technologies");
      assert.equal(item.animation,"none","workflow connectors must not animate automatically");
    }
    assert.equal(observed.reduced,mode.reduced,"reduced-motion test must use the intended browser preference");
    assert.equal(observed.replay,!mode.reduced,"manual replay must respect reduced motion");
    assert.equal(observed.viewAnimation,"none","opening a task view must not animate when no role is actively working");
    for(const [status,motion] of Object.entries(observed.activeRoleMotion)) {
      assert.equal(motion.active,status === "running",`${status} activity must require exact running`);
      assert.equal(motion.statusMarked,status === "running");
      assert.equal(motion.statusAnimation,!mode.reduced&&status==="running"?"sc-status-shimmer":"none");
      if(!mode.reduced&&status==="running"){assert.equal(motion.statusDuration,"1.8s","left-card shimmer retains the shared effect period");for(const color of ["rgb(70, 184, 238)","rgb(185, 226, 255)","rgb(255, 255, 255)"])assert.ok(motion.statusGradient.includes(color),"running status retains its original blue shimmer");}
      assert.equal(motion.subskillAnimation,!mode.reduced&&status==="running"?"sc-status-shimmer":"none","left-name shimmer obeys the role activity gate");
      assert.equal(motion.subskillMarked,status==="running");
      if(status === "running") assert.equal(motion.borderColor,toneColors.danger,`${status} QA must use its character accent on the border`);
      assert.equal(motion.animation,mode.reduced || status !== "running"?"none":"sc-running-pulse",`${status} must ${mode.reduced?"disable":"retain"} its persistent running animation`);
    }
    assert.equal(observed.activeAnimation,"none","role cards must not render a rotating geometric border");
    assert.equal(observed.idleAnimation,"none","idle role borders must remain static");
    assert.ok(observed.scrollWidth<=observed.viewport,"role states and arrow connectors must not cause horizontal overflow");
  }
  console.log("SC task view browser behavior regression passed.");
} finally {
  console.log('Browser evidence retained: '+temp);
}
