"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { testWorkUnit } = require("./test-work-unit-fixture");

const appDocument = require("./task-view-template").readTaskViewTemplate();
const appTemplate = ["sc-task-view.html", "sc-task-view.js"].map(file => fs.readFileSync(path.join(__dirname, "assets", file), "utf8")).join("\n");
const workflowPolicy = fs.readFileSync(path.join(__dirname, "workflow-policy.js"), "utf8");
const skillPath = path.join(__dirname, "..", "SKILL.md");
const taskViewPath = path.join(__dirname, "..", "TASK-VIEW.md");
const workflowProtocolPath = path.join(__dirname, "..", "WORKFLOW-PROTOCOL.md");
const repositoryRoot = path.resolve(__dirname, "..", "..", "..");
const isSourceTree = fs.existsSync(path.join(repositoryRoot, ".agents", "plugins", "marketplace.json"));
assert.ok(!isSourceTree || fs.existsSync(skillPath), "repository Skill is missing from the source tree");
assert.ok(!isSourceTree || fs.existsSync(taskViewPath), "task view contract is missing from the source tree");
assert.ok(!isSourceTree || fs.existsSync(workflowProtocolPath), "workflow protocol reference is missing from the source tree");
const skill = isSourceTree ? fs.readFileSync(skillPath, "utf8") : null;
const taskView = isSourceTree ? fs.readFileSync(taskViewPath, "utf8") : null;
const workflowProtocol = isSourceTree ? fs.readFileSync(workflowProtocolPath, "utf8") : null;
const script = appDocument.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = { window: { addEventListener() {}, removeEventListener() {} } };
vm.runInNewContext(script.replace(/\}\)\(\);\s*$/, "window.statusContract={resolveLocale,copyByLocale,stateClass,taskStatus,renderGitInfo,resolveActiveRole,renderWorkflowMotion,renderRootMetadata,taskSummaryNode,roleEmoji,validateSnapshotForView,filePath,absoluteFilePath,observeFileActivity,handoffFiles,displayFilePath,setFileSlot,previewRoleFor};})();"), context, { timeout: 1000 });
const { resolveLocale, copyByLocale, stateClass, taskStatus, renderGitInfo, resolveActiveRole, renderWorkflowMotion, renderRootMetadata, taskSummaryNode, roleEmoji, validateSnapshotForView, filePath, absoluteFilePath, observeFileActivity, handoffFiles, displayFilePath, setFileSlot, previewRoleFor } = context.window.statusContract;
const zh = copyByLocale["zh-CN"];
const featureStatus = (state, locale = "zh-CN") => taskStatus({state, work_unit: testWorkUnit({roles: []})}, locale, [], null);
const activityInput=(current,view_id="files",state="dev_in_progress")=>({view_id,state,work_unit:testWorkUnit({roles:["dev"]}),role_details:{dev:{status:"running",file_activity:{previous:"D:/workspace/kyojin/src/a.js",current,next:"D:/workspace/kyojin/test/c.js"}}}});
const firstActivity=observeFileActivity(null,activityInput("D:/workspace/kyojin/src/b.js"),"dev");
assert.equal(firstActivity.changed,false,"first file observation must remain static");
assert.equal(observeFileActivity(firstActivity,activityInput("D:/workspace/kyojin/src/b.js"),"dev").changed,false,"same file refresh must not roll again");
assert.equal(observeFileActivity(firstActivity,activityInput("D:/workspace/kyojin/test/c.js"),"dev").changed,true,"a same-task same-role file change must roll once");
for (const previous of [undefined,"D:/workspace/kyojin/src/stale.js"]) {
  const input=activityInput("D:/workspace/kyojin/src/c.js");
  input.role_details.dev.file_activity.previous=previous;
  const activity=observeFileActivity(firstActivity,input,"dev");
  assert.equal(activity.previous,previous,"the displayed previous path comes from the current snapshot");
  assert.equal(Object.hasOwn(activity,"fromCurrent"),false,"rendering must not substitute a previous snapshot's current path");
}
assert.equal(appTemplate.includes("setFileSlot(previous,activity.fromCurrent"),false,"file transition must not display an old snapshot value");
assert.equal(observeFileActivity(firstActivity,activityInput("D:/workspace/kyojin/test/c.js","other"),"dev").changed,false,"changing task must not replay a file roll");
assert.equal(observeFileActivity({...firstActivity,role:"cr"},activityInput("D:/workspace/kyojin/test/c.js"),"dev").changed,false,"changing active roles must not replay a file roll");
assert.throws(()=>observeFileActivity(firstActivity,activityInput(""),"dev"),/absolute local file path/,"an invalid current path must be rejected");
assert.throws(()=>observeFileActivity(firstActivity,activityInput("test/c.js"),"dev"),/absolute local file path/,"relative file activity must be rejected");
assert.equal(observeFileActivity(firstActivity,activityInput("D:/workspace/kyojin/test/c.js"),null),null,"no legitimate active role may show an operation");
for (const state of ["paused","waiting","blocked","needs_user_confirm","workflow_ready","skipped"]) assert.equal(observeFileActivity(firstActivity,activityInput("D:/workspace/kyojin/test/c.js","files",state),"dev"),null,"stopped and finished states must hide file activity");
for (const path of [undefined,null,{},42,"","  ","../secret","src/../secret","C:private","C:/src/../secret","/src/../secret","//server/share","C:/folder/","file:///private","https://example.test/file","src/line\nfile"]) assert.equal(filePath(path),"","only local paths without traversal, UNC, schemes or controls may be displayed");
for (const path of ["src/file.js","D:/workspace/kyojin/src/file.js","D:\\workspace\\kyojin\\src\\file.js","/workspace/kyojin/src/file.js"]) assert.equal(filePath(path),path,"the shared path parser retains handoff path support");
for (const path of ["D:/workspace/kyojin/src/file.js","D:\\workspace\\kyojin\\src\\file.js","/workspace/kyojin/src/file.js"]) assert.equal(absoluteFilePath(path),path,"file activity accepts absolute local paths");
assert.equal(absoluteFilePath("src/file.js"),"");
assert.equal(filePath(String.fromCharCode(92,92)+"server/share"),"","UNC paths are outside the local reporting contract");
for (const [value,root,expected] of [["D:/workspace/kyojin/skills/dev/SKILL.md","D:/workspace/kyojin","skills/dev/SKILL.md"],["d:/WORKSPACE/KYOJIN/src/File.js","D:/workspace/kyojin/","src/File.js"],["D:\\workspace\\kyojin\\src\\file.js","D:/workspace/kyojin","src/file.js"],["/workspace/project/src/file.js","/workspace/project/","src/file.js"],["D:/workspace/kyojin/skills/file.js","D:/workspace/kyojin","skills/file.js"],["D:/file.js","D:/","file.js"],["/file.js","/","file.js"]]) assert.equal(displayFilePath(value,root),expected,"only explicit root descendants become project paths");
assert.throws(()=>displayFilePath("skills/file.js","D:/workspace/kyojin"),/absolute local file path/);
for (const [value,root] of [["/workspace/Project/file.js","/workspace/project"],["D:/workspace/kyojin-other/file.js","D:/workspace/kyojin"],["D:/work/src/file.js","D:/workspace"]]) assert.throws(()=>displayFilePath(value,root),/within project_root/,"absolute paths outside an explicit project root must be rejected");
assert.equal(displayFilePath("D:/work/src/file.js",undefined),"D:/work/src/file.js","omitted root preserves the supplied path");
for (const root of ["","project","D:","../project","D:/workspace/../kyojin","https://example.test/project","//server/project",String.fromCharCode(92,92)+"server/project","D:/work"+String.fromCharCode(10)]) assert.throws(()=>displayFilePath("D:/work/src/file.js",root),/absolute local directory path/,"invalid explicit roots must be rejected");
for (const root of [null,{}]) assert.throws(() => displayFilePath("D:/work/src/file.js",root), /text values must be strings/);
const pathNode={textContent:"",title:"",scrollLeft:0,removeAttribute(name){delete this[name];}};
setFileSlot(pathNode,"D:/work/src/file.js","D:/work");assert.equal(pathNode.textContent,"src/file.js");assert.equal(pathNode.title,"D:/work/src/file.js");
pathNode.scrollLeft=18;setFileSlot(pathNode,"D:/work/src/file.js","D:/work");assert.equal(pathNode.scrollLeft,18,"unchanged display preserves horizontal reading");
setFileSlot(pathNode,"D:/work/src/file.js","D:/");assert.equal(pathNode.textContent,"work/src/file.js");assert.equal(pathNode.scrollLeft,0,"changed root refreshes display");
const rooted=activityInput("D:/work/src/file.js");rooted.work_unit={project_root:"D:/work"};const rootedActivity=observeFileActivity(null,rooted,"dev");rooted.work_unit.project_root="D:/";assert.equal(observeFileActivity(rootedActivity,rooted,"dev").changed,false,"root display changes do not change actual file identity");
const transfer = fields => ({work_unit_id:"unit",reference_version:"v1",state:"planned",from:"req",to:"dev",handoff_result:"accepted",files:["docs/需求.md"],...fields});
const transferred = (records,unit="unit") => Array.from(handoffFiles({state:"planned",work_unit:{work_unit_id:unit,reference_version:"v1"},role_details:{req:{status:"passed"}},handoffs:records},"req","dev"));
assert.deepEqual(transferred([transfer({})]),["docs/需求.md"]);
assert.deepEqual(transferred([transfer({files:[" docs/a.md ","docs/a.md","D:/work/b.js"]})]),["docs/a.md","docs/a.md","D:/work/b.js"],"handoff rendering must preserve repeated file entries");
for (const files of [["docs/a.md",null],["docs/a.md","../secret"],"docs/a.md",null]) assert.throws(() => transferred([transfer({files})]), /files|paths/);
for (const fields of [{work_unit_id:undefined},{work_unit_id:"other"},{reference_version:undefined},{reference_version:"v2"},{handoff_result:"pending"},{handoff_result:"rejected"},{from:"dev",to:"req"},{files:undefined}]) assert.deepEqual(transferred([transfer(fields)]),[]);
for (const fields of [{handoff_result:"pending"},{handoff_result:"needs_revision"},{from:"dev",to:"req"},{files:[]}]) assert.deepEqual(transferred([transfer({}),transfer(fields)]),[],"latest pair record suppresses stale forward files");
assert.deepEqual(transferred([transfer({}),transfer({work_unit_id:"other",files:["other.md"]})]),["docs/需求.md"],"another task does not replace the current task handoff");
assert.deepEqual(transferred([transfer({})],""),[]);
const reviewTransfer=fields=>transfer({from:"cr",to:"qa",...fields}),reviewFiles=(records,status,version)=>Array.from(handoffFiles({state:"ready_for_cr",work_unit:{work_unit_id:"unit",reference_version:version},role_details:{cr:{status}},handoffs:records},"cr","qa"));
assert.deepEqual(reviewFiles([reviewTransfer({reference_version:"v1"})],"pending","v1"),[],"pending CR must not expose a previous CR-to-QA delivery");
for(const status of ["passed","blocked"])assert.deepEqual(reviewFiles([reviewTransfer({reference_version:"v1"})],status,"v1"),["docs/需求.md"],"handoff labels require the current reference version");
assert.deepEqual(reviewFiles([reviewTransfer({reference_version:"v2"})],"passed","v2"),["docs/需求.md"]);
assert.deepEqual(reviewFiles([reviewTransfer({reference_version:"v1"})],"passed","v2"),[],"an explicit version mismatch must hide obsolete files");
assert.deepEqual(reviewFiles([reviewTransfer({reference_version:"v2"}),reviewTransfer({reference_version:"v1"})],"passed","v2"),[],"a mismatched latest delivery must not fall back to an older matching record");
assert.deepEqual(reviewFiles([reviewTransfer({reference_version:"v2"})],"passed"),[],"missing current baseline cannot expose a delivery");
assert.deepEqual(reviewFiles([reviewTransfer({})],"passed","v2"),[],"missing handoff baseline cannot expose a delivery");
for(const state of ["completed","complete","done","success","successful","succeeded","passed","qa_passed","qa_success","workflow_ready","failed","cancelled","canceled","skipped"," COMPLETED "])assert.deepEqual(Array.from(handoffFiles({state,work_unit:{work_unit_id:"unit",reference_version:"v1"},role_details:{req:{status:"passed"}},handoffs:[transfer({})]},"req","dev")),[],state+" must hide delivery labels after task termination");
for(const state of ["dev_in_progress","paused","needs_user_confirm","blocked"])assert.deepEqual(Array.from(handoffFiles({state,work_unit:{work_unit_id:"unit",reference_version:"v1"},role_details:{req:{status:"passed"}},handoffs:[transfer({})]},"req","dev")),["docs/需求.md"],state+" must retain an otherwise eligible delivery");
assert.equal(filePath(" src/<img onerror=alert(1)>.js "),"src/<img onerror=alert(1)>.js","path text must remain literal for textContent output");
assert.ok(appTemplate.includes("node.textContent=display;")&&appTemplate.includes("node.title=value;"),"file rows keep literal display and full-path tooltip separate");
assert.ok(appTemplate.includes("if (node.textContent!==display)"),"same-file refresh must preserve horizontal reading position");
assert.ok(appTemplate.includes("height:26px;")&&appTemplate.includes("height:11px;")&&appTemplate.includes("transform:translateY(-3.5px);"),"file window must show larger partial neighbors around one full current row");
assert.match(appTemplate, /file-activity \{[^}]*box-sizing:content-box;[^}]*height:26px;[^}]*border:2px solid var\(--line\); border-radius:6px;[^}]*font-size:11px; line-height:11px;/, "the border must sit outside the taller file window without shrinking its eleven-pixel text");
assert.ok(appTemplate.includes("animation:sc-file-switch 220ms ease-out 1;"),"file changes must use one finite short CSS animation");
assert.match(appTemplate, /file-slot \{[^}]*padding:0 8px;/, "file rows must retain eight-pixel horizontal breathing room");
const assertSkillMatch = (pattern, message) => { if (skill) assert.match(skill, pattern, message); };
const assertSkillDoesNotMatch = (pattern, message) => { if (skill) assert.doesNotMatch(skill, pattern, message); };
const assertTaskViewMatch = (pattern, message) => { if (taskView) assert.match(taskView, pattern, message); };
const assertWorkflowMatch = (pattern, message) => { if (workflowProtocol) assert.match(workflowProtocol, pattern, message); };
const fence = String.fromCharCode(96).repeat(3);
const snapshotExample = taskView?.match(new RegExp("## 快照最小结构[\\s\\S]*?" + fence + "yaml\\r?\\n([\\s\\S]*?)\\r?\\n" + fence))?.[1] || "";
const workUnitExample = snapshotExample.match(/^work_unit:\r?\n([\s\S]*?)(?=^[^\s#][^:\r\n]*:)/m)?.[1] || "";

const gitNode = {};
const gitRoot = { querySelector: () => gitNode };
const gitPayload = '<img src=x onerror="alert(1)">';
const gitWork = { git: { repository: " kyojin ", branch: gitPayload } };
renderGitInfo(gitRoot, gitWork);
assert.equal(gitNode.textContent, `kyojin · ${gitPayload}`, "Git display must contain only literal repository and branch names");
assert.equal(gitNode.hidden, false);
for (const git of [undefined, {}, { repository: "  ", branch: " " }]) {
  renderGitInfo(gitRoot, { git });
  assert.equal(gitNode.hidden, true, "missing or invalid Git metadata must hide the whole row");
  assert.equal(gitNode.textContent, "", "rerender must clear stale Git information");
}
for (const git of [null, [], "main", { repository: 42, branch: {} }, { repository: "kyojin", extra: true }]) assert.throws(() => validateSnapshotForView({view_id:"git:invalid",state:"planned",work_unit:testWorkUnit({roles:[],git})}), /snapshot/);
renderGitInfo(gitRoot, { git: { branch: "main" } });
assert.equal(gitNode.textContent, "main", "partial metadata must not invent a prefix or missing repository");
renderGitInfo(gitRoot, { git: { repository: " kyojin ", branch: " codex/sc-git-animated-emoji " } });
assert.equal(gitNode.textContent, "kyojin · codex/sc-git-animated-emoji");
renderGitInfo(gitRoot, { git: { repository: "kyojin" } });
assert.equal(gitNode.textContent, "kyojin");
assert.match(appTemplate, /<header[^>]*>\s*<div class="sc-task-view__topbar">\s*<div class="sc-task-view__header-left">\s*<p[^>]*\bdata-sc-git\b[^>]*\bhidden\b[^>]*>[\s\S]*?data-sc-telemetry[\s\S]*?data-sc-field="state"/, "Git, optional telemetry and global state must share the first header row in that order");
assert.match(appTemplate, /\.sc-task-view\.is-running details\.is-active \.sc-task-view__role-emoji \{ animation:sc-fire-flicker var\(--emoji-period\)/, "only the resolved active role of an unfinished task may animate its fire");
assert.match(appTemplate, /@keyframes sc-fire-flicker \{[^\r\n]*scale\(\.96,1\.04\)[^\r\n]*scale\(1\.04,\.96\)/, "running fire must visibly deform through each shared period");
for (const [pseudo,motion] of [["before","sc-flame-tongue"],["after","sc-fire-sparks"]]) assert.match(appTemplate, new RegExp('is-running details\\.is-active \\.sc-task-view__role-emoji::'+pseudo+' \\{[^}]*position:absolute;[^}]*pointer-events:none;[^}]*animation:'+motion+' var\\(--emoji-period\\)'), "fire tongue and sparks must share the existing activity gate and period");
assert.match(appTemplate, /@keyframes sc-fire-sparks \{[^\r\n]*translate\(2px,-9px\)/, "fixed sparks must visibly rise without a particle system");
assert.match(appTemplate, /emoji\.setAttribute\("aria-hidden","true"\)/, "the emoji must remain decorative");
assert.match(appTemplate, /\.sc-task-view__role-emoji \{[^}]*font-size:18px;/, "role emoji must use the larger eighteen-pixel size in its existing position");
for (const role of ["req","dev","cr","qa"]) {
  for (const blocker_type of [undefined,null,"bug","BUG"," bug ","test_assets",{},true]) {
    const detail={status:"blocked",blocker_type,summary:"Bug reported"},before=JSON.stringify(detail);
    const bug=["cr","qa"].includes(role)&&blocker_type==="bug",emoji=roleEmoji(role,detail);
    const assetBlock=role==="cr"&&blocker_type==="test_assets";
    assert.equal(emoji?.symbol,bug?"🐞":assetBlock?"👻":undefined);assert.equal(emoji?.motion,bug?"is-blocked-bug":assetBlock?"is-blocked-ghost":undefined);
    assert.equal(JSON.stringify(detail),before,"emoji derivation must preserve the authoritative detail");
  }
  for (const [status,symbol,motion] of [["passed","🎉","is-celebrating"],["needs_user_confirm","⌛","is-awaiting-user"],["pending","⌛","is-awaiting-user"],["running","🔥",""]]) {
    const emoji=roleEmoji(role,{status,blocker_type:"bug"});assert.equal(emoji.symbol,symbol);assert.equal(emoji.motion,motion);
  }
  assert.throws(() => roleEmoji(role,{}), /supported role status/, "missing role status must be rejected");
  assert.throws(() => roleEmoji(role,{status:"BLOCKED"}), /supported role status/);
}
assert.match(appTemplate, /has-blocked-motion \.sc-task-view__role-emoji\.is-blocked-ghost \{ animation:sc-ghost-float var\(--emoji-period\)/, "explicit CR test-asset blockers must use the shared gentle float period");
assert.match(appTemplate, /@media \(prefers-reduced-motion:no-preference\) \{ \.sc-task-view\.has-blocked-motion \.sc-task-view__role-emoji\.is-blocked-ghost::before \{[^}]*position:absolute;[^}]*pointer-events:none;[^}]*animation:sc-ghost-tongue var\(--emoji-period\)/, "ghost tongues must reuse the blocker gate and disappear under reduced motion");
assert.match(appTemplate, /@keyframes sc-ghost-tongue \{ 0%,20%,85%,100% \{ transform:scaleY\(0\); \} 40%,65% \{ transform:scaleY\(1\); \} \}/, "the tongue must extend and retract continuously within the existing period");
assert.match(appTemplate, /has-blocked-motion \.sc-task-view__role-emoji\.is-blocked-bug \{ animation:sc-bug-crawl var\(--emoji-period\)/, "explicit CR and QA bugs must use the shared crawl period");
assert.match(appTemplate, /\.sc-task-view\.has-waiting-motion \.sc-task-view__role-emoji\.is-awaiting-user \{[^}]*animation:sc-hourglass-flip var\(--emoji-period\) ease-in-out var[(]--emoji-delay[)] infinite/, "waiting hourglasses must animate independently of running-role activity");
assert.match(appTemplate, /@keyframes sc-hourglass-flip \{ 0%,70% \{ transform:rotate\(0\); \} 100% \{ transform:rotate\(180deg\); \} \}/, "the hourglass must pause between flips");
for (const [role,period,delay] of [["req","2.4s","-.3s"],["dev","2.9s","-1.1s"],["cr","3.4s","-2s"],["qa","3.9s","-2.8s"]]) {
  assert.ok(appTemplate.includes(`details[data-sc-role="${role}"] { --emoji-period:${period}; --emoji-delay:${delay}; }`), "each role must use its own celebration period and negative phase");
}
assert.match(appTemplate, /role-emoji[.]is-celebrating [{] animation:sc-role-celebrate var[(]--emoji-period[)] ease-out var[(]--emoji-delay[)] infinite;/, "passed roles must celebrate continuously on their local period and phase");
assert.match(appTemplate, /animation:sc-confetti-burst var[(]--emoji-period[)] ease-out var[(]--emoji-delay[)] infinite;/, "confetti must share its emoji period and phase");
assert.match(appTemplate, /36%,100% [{] opacity:0; transform:translate[(]var[(]--burst-x[)],-65%[)]/, "each burst must finish within the first 36 percent and rest for the remainder");
assert.ok(appTemplate.includes(".sc-task-view__detail-field, .sc-task-view__summary-content > section { min-width:0; padding:10px 12px; border:2px solid var(--line); border-radius:6px; }"), "detail and summary groups must share lightweight bordered sections");
assert.ok(appTemplate.includes(".sc-task-view__detail { display:grid; gap:16px;"), "inline detail groups must use a vertical grid gap");
assert.ok(!appTemplate.includes(".sc-task-view__detail-field + .sc-task-view__detail-field"), "detail spacing must not combine sibling margins and grid gaps");
assert.doesNotMatch(appTemplate, /animateRolePasses|__scRoleStatuses|__scRolePassMotionCleanup|className==="is-celebrating"/, "state-driven celebration must remove obsolete one-shot lifecycle management");

const laneFrame = { toggleAttribute: (name, value) => { assert.equal(name, "hidden"); laneFrame.hidden = value; }, closest: selector => { assert.equal(selector, ".sc-task-view"); return { classList: { toggle: (name, value) => { const field={"is-running":"running","has-waiting-motion":"waiting","has-blocked-motion":"blocked"}[name];assert.ok(field);laneFrame[field]=value; } } }; } };
const laneRoot = { querySelector: () => laneFrame };
const selectedRoles = ["dev", "cr", "qa"];
const validDetails = { dev: { status: "running" }, cr: { status: "pending" }, qa: { status: "pending" } };
renderWorkflowMotion(laneRoot, selectedRoles, resolveActiveRole({state:"dev_in_progress",work_unit:{roles:selectedRoles},role_details:validDetails}, selectedRoles), "dev_in_progress");
assert.equal(laneFrame.waiting, true, "pending hourglasses may flip while another role works");
assert.equal(resolveActiveRole({state:"dev_in_progress",work_unit:{roles:selectedRoles},role_details:validDetails}, selectedRoles), "dev", "pending hourglasses must not change the sole active role");
for (const [state, details, expected] of [
  ["dev_in_progress", validDetails, true],
  ["planned", { dev: { status: "pending" }, cr: { status: "pending" }, qa: { status: "pending" } }, false],
  ["ready_for_qa", { dev: { status: "passed" }, cr: { status: "passed" }, qa: { status: "running" } }, true],
]) {
  renderWorkflowMotion(laneRoot, selectedRoles, resolveActiveRole({state,work_unit:{roles:selectedRoles},role_details:details}, selectedRoles), state);
  assert.equal(laneFrame.hidden, false, "selected role chains retain their frame");
  assert.equal(laneFrame.running, expected, `${state} must not invent workflow activity`);
}
for (const state of ["paused", "waiting", "blocked", "needs_user_confirm", "completed", "workflow_ready", "skipped", "passed", "qa_success"]) {
  assert.throws(() => resolveActiveRole({state,work_unit:{roles:selectedRoles},role_details:validDetails}, selectedRoles), /cannot retain a running role/, `${state} cannot conceal a running role`);
}
assert.throws(
  () => resolveActiveRole({state:"ready_for_cr",work_unit:{roles:selectedRoles},role_details:{dev:{status:"running"},cr:{status:"running"},qa:{status:"pending"}}}, selectedRoles),
  /Serial workflow permits only one active role/,
  "simultaneously running roles are invalid workflow input"
);
assert.throws(
  () => resolveActiveRole({state:"ready_for_qa",work_unit:{roles:selectedRoles},role_details:{dev:{status:"passed"},cr:{status:"pending"},qa:{status:"running"}}}, selectedRoles),
  /QA can run only when selected CR has passed/,
  "an active role cannot skip an explicitly pending predecessor"
);
assert.throws(() => resolveActiveRole({state:"ready_for_qa",work_unit:{roles:selectedRoles},role_details:{cr:{status:"passed"},qa:{status:"running"}}}, selectedRoles), /role_details.dev is required/, "missing historical role status must be rejected");
renderWorkflowMotion(laneRoot, [], null, "planned");
assert.equal(laneFrame.hidden, true, "an empty role selection must not show an empty frame");
assert.equal(laneFrame.running, false);
for (const [state, expected] of [["needs_user_confirm", true], ["dev_in_progress", true], ["paused", false], ["waiting", false], ["blocked", false], ["cancelled", false], ["workflow_ready", false], ["completed", false], ["skipped", false]]) {
  renderWorkflowMotion(laneRoot, selectedRoles, null, state);
  assert.equal(laneFrame.waiting, expected, state + " must preserve the waiting animation gate");
  assert.equal(laneFrame.running, false, "waiting motion must not invent an active role");
}
for (const [state, expected] of [["blocked",true],["cr_blocked",true],["qa_failed",true],["needs_user_confirm",true],["paused",false],["waiting",false],["cancelled",false],["canceled",false],["completed",false],["workflow_ready",false],["skipped",false]]) {
  renderWorkflowMotion(laneRoot,selectedRoles,null,state);assert.equal(laneFrame.blocked,expected,state+" blocker motion gate");
  assert.equal(laneFrame.running,false,"blocker animation must not invent role activity");
}
assert.match(appTemplate, /<svg[^>]*data-sc-lane-frame hidden aria-hidden="true" focusable="false"[^>]*><rect><\/rect><\/svg>\s*<div class="sc-task-view__roles"/, "the decorative frame must sit outside the role sequence");
assert.match(appTemplate, /lane-frame \{[^}]*pointer-events:none/, "the frame must not intercept card or detail interactions");
assert.match(appTemplate, /\.sc-task-view__workspace \{[^}]*padding-left:8px/, "the workspace must reserve the frame's left gutter inside the context boundary");
assert.match(appTemplate, /lane-frame rect \{[^}]*stroke:var\(--line\); stroke-width:2px; stroke-dasharray:6px 6px/, "the workflow frame must use the opaque line color and a two-pixel dashed stroke");
assert.match(appTemplate, /@keyframes sc-lane-flow \{ from \{ stroke-dashoffset:0; \} to \{ stroke-dashoffset:-12px; \} \}/, "the dashes must travel one seamless period without rotating the frame");
assert.match(appTemplate, /\.sc-task-view\.is-running \.sc-task-view__lane-frame rect \{ animation:sc-lane-flow 1\.2s linear infinite;/, "only the outer dashed frame uses the faster 1.2-second period");
assert.match(appTemplate, /\.sc-task-view\.is-running \.sc-task-view__selection-arrow::before[^}]*animation:sc-preview-flow var\(--motion-period\) linear infinite/, "selection arrow shimmer must reuse the shared activity gate and existing left-to-right effect");
assert.match(appTemplate, /selection-role \{[^}]*border:2px solid var\(--line\); border-radius:6px/, "selection labels must use compact two-pixel rounded frames");
assert.match(appTemplate, /selection-arrow \{[^}]*height:2px;[^}]*font-size:0; line-height:0/, "selection shafts must use fixed geometry rather than font baselines");
assert.match(appTemplate, /selection-arrow::before \{[^}]*top:0;[^}]*height:2px/, "the highlight must share the two-pixel shaft's vertical extent");
assert.match(appTemplate, /selection-arrow::after \{[^}]*right:0; top:50%;[^}]*transform:translateY\(-50%\)/, "the arrow tip must share the shaft centerline and its right endpoint");
assert.doesNotMatch(appTemplate, /(?:\[data-sc-selected-roles\]|selection-step) \{[^}]*gap:/, "selection arrows must touch both adjoining label borders");
assert.match(appTemplate, /selection-arrow \{[^}]*flex:0 0 22px/, "arrow lengths must remain fixed on both wide and narrow screens");
assert.match(appTemplate, /@media \(max-width:560px\) \{ \.sc-task-view \[data-sc-selected-roles\] \{ grid-column:1\/-1; \} \}/, "narrow role chains must span the metadata below their label without shrinking typography");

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
const selection = selectionNode("dd"), metadataNodes = new Map(["target", "task_type", "role_selection_reason"].map(name => [`[data-sc-field="${name}"]`, selectionNode("dd")]));
const selectionRoot = { querySelector: selector => selector === "[data-sc-selected-roles]" ? selection : metadataNodes.get(selector) };
for (const summaryText of [undefined,"","   "]) {
  renderRootMetadata(selectionRoot,{summary:summaryText},[],zh);
  assert.equal(taskSummaryNode(selectionRoot,zh), null, "missing or blank summary data must not create a summary region");
}
renderRootMetadata(selectionRoot,{summary:"暂无总结"},[],zh);
const explicitSummary=taskSummaryNode(selectionRoot,zh);
assert.ok(explicitSummary, "an authored summary creates the summary region");
assert.equal(explicitSummary.children.length,2);
assert.equal(explicitSummary.children[0].textContent,"任务总结");
assert.equal(explicitSummary.children[1].children[1].textContent,"暂无总结");
for (const [selected, text] of [[[], ""], [["cr"], "CR"], [["cr", "dev", "qa"], "CR → DEV → QA"], [["req", "dev", "cr", "qa"], "REQ → DEV → CR → QA"], [[], ""]]) {
  const work = { roles: selected, summary: "保留结果", next_action: "权威下一步" }, before = JSON.stringify(work);
  renderRootMetadata(selectionRoot, work, selected, zh);
  assert.equal(selection.textContent, text, "selection must retain the declared role order and clear stale nodes");
  assert.equal(JSON.stringify(work), before, "metadata rendering must not mutate its snapshot");
  if (!selected.length) continue;
  assert.equal(selection.children.length, selected.length);
  assert.deepEqual(selection.children.map(step => step.children.at(-1).className), selected.map(() => "sc-task-view__selection-role"));
  assert.deepEqual(selection.children.map(step => step.children.length), selected.map((_, index) => index ? 2 : 1), "arrows must only separate adjacent role labels");
  for (const step of selection.children.slice(1)) assert.equal(step.children[0].attributes["aria-hidden"], "true", "decorative arrows must not imply handoff controls");
}

assert.match(appTemplate, /font:13px\/1\.6 "Segoe UI Variable","Microsoft YaHei UI","Microsoft YaHei","PingFang SC",system-ui,sans-serif/, "task view body copy must prefer readable system CJK sans-serif fonts");
assert.doesNotMatch(appTemplate, /font:13px\/1\.5 ui-monospace/, "task view body copy must not default to a monospace font");
assert.match(appTemplate, /const roles=\["req","dev","cr","qa"\]/, "task flow must retain the canonical role set");
assert.match(appTemplate, /selectedRoles\.forEach\(\(role,index\)=>/, "task flow must render selected roles in declared order");
assert.doesNotMatch(appTemplate, /data-sc-exit|sc-task-view__exit|QA · 唯一任务出口/, "QA exit must not render a separate node or retain its styles");
assert.ok(appTemplate.includes('name.append(textElement("span",roleLabels[role]));'), "role titles must use the plain role label without a QA exit suffix");
assert.match(appTemplate, /<aside[^>]*data-sc-role-preview[\s\S]*?<div class="sc-task-view__preview-summary" data-sc-preview-summary><\/div>[\s\S]*?<\/aside>/, "task summary must use the same aside and start with no summary DOM");
assert.doesNotMatch(appTemplate, /data-sc-task-summary|sc-task-view__task-summary/, "the removed bottom summary must not remain in DOM or styles");
assert.ok(appTemplate.includes(".sc-task-view.is-finished .sc-task-view__role-preview { grid-template-rows:minmax(0,1fr); }"), "completed summaries and role previews must share a single grid row at every width");
assert.ok(appTemplate.includes(".sc-task-view.is-finished .sc-task-view__role-preview > .sc-task-view__file-activity { display:none; }"), "completed previews must not regain an empty file strip when a role is hovered");
assert.doesNotMatch(appTemplate, /is-showing-summary[^}]*\{[^}]*(?:grid-template-rows|padding-bottom)|@media[^}]*is-finished[^}]*grid-template-rows/, "summary switching must not change grid tracks or compensate for scaled file strip borders");
  assert.match(appTemplate, /const summary=root\.__scSummaryInPreview\?taskSummaryNode\(root,copy\):null/, "only supplied summary data may populate the summary");
assert.match(appTemplate, /finishedStatuses\.has\(normalizedStatus\(state\)\)\|\|work\.execution_finished===true/, "explicit execution completion must expose a conclusion for any workflow result");
assert.match(appTemplate, /\[\[copy\.result,data\.result\],\[copy\.verified,data\.verified\],\[copy\.notes,data\.notes\]\]/, "summary must use only supplied snapshot fields");
assert.doesNotMatch(appTemplate, /任务上下文|data-sc-context-panel|sc-task-view__context-panel/, "the task context panel must be removed from the view");
assert.doesNotMatch(appTemplate, /SC TASK FLOW|<h2\b/, "the redundant visual task-flow title must not render");
assert.match(appTemplate, /<dl class="sc-task-view__metadata">[\s\S]*?<dt data-sc-copy="taskType"><\/dt><dd data-sc-field="task_type">[\s\S]*?<dt data-sc-copy="roles"><\/dt><dd data-sc-selected-roles>[\s\S]*?<dt data-sc-copy="roleReason"><\/dt><dd data-sc-field="role_selection_reason">/, "required task metadata must remain in the stable label-value list");
assert.match(appTemplate, /data-sc-metric="task-elapsed"/, "task metadata must expose measured elapsed time");

assert.match(appTemplate,/data-sc-git[\s\S]*?data-sc-telemetry[\s\S]*?data-sc-request-icon[\s\S]*?data-sc-field="state"/,"branch metadata precedes optional usage and Wi-Fi indicators while status remains in the top bar");
assert.match(appTemplate,/const TELEMETRY_WINDOW_MS=3600000/,"context freshness and event counts use a fixed 60-minute window");
assert.match(appTemplate, /request_samples[\s\S]*?final_disconnect_at_ms/, "read complete request samples and explicit disconnect evidence");
assert.match(appTemplate,/class="sc-task-view__request-pack" data-sc-request-pack hidden/,"request status must stay absent until telemetry supplies an observation");
assert.doesNotMatch(appTemplate,/data-state="unknown"/,"the template must not synthesize a network state before telemetry arrives");
assert.match(appTemplate, /过去 60 分钟内已观测.*样本不足/, "disclose observation window and incomplete samples");
assert.doesNotMatch(appTemplate,/sc-task-view__request-(?:track|mark)|relay-line|usage-ring/,"the header must not add a second event chart or context ring");
assert.match(appTemplate, /function formatElapsed\(value,\[[^\]]+\]\)/, "elapsed time must use a deterministic formatter with localized units");
assert.match(appTemplate, /const validMetric=value=>Number\.isSafeInteger\(value\)&&value>=0/, "metrics must reject missing, fractional and negative values");
assert.match(appTemplate, /elapsed\.className="sc-task-view__role-elapsed"/, "completed role elapsed must render inside its role card");
assert.doesNotMatch(appTemplate, /data-sc-preview-role|data-sc-preview-state|data-sc-preview-metrics|sc-task-view__preview-heading|sc-task-view__preview-identity|sc-task-view__role-metrics/, "the detail preview must not retain its removed header or duplicate metrics");
assert.match(appTemplate, /function renderTaskMetrics\(root,work,state,copy\) \{[^}]*const visible=finishedStatuses\.has\(normalizedStatus\(state\)\)&&hasElapsed;/, "task elapsed must render only when supplied and the task is terminal");
assert.match(appTemplate, /root\.__scSummaryInPreview=summaryInPreview;\s*renderTaskMetrics\(root,work,state,copy\);/, "task metrics must be refreshed on every snapshot with its current status");
if (taskView) {
  assert.equal((workUnitExample.match(/^  [a-z_]+:/gm) || []).length, 5, "minimal snapshot example must keep only the five required work_unit fields");
  for (const field of ["work_unit_id", "target", "task_type", "roles", "reference_version"]) assert.match(workUnitExample, new RegExp("^  " + field + ":", "m"), "minimal snapshot example must include " + field);
}
assert.doesNotMatch(snapshotExample, /\nwork_unit\.metrics:/, "snapshot example must not document task metrics as a root-level dotted key");
assertTaskViewMatch(/服务端累计每个角色用时.*视图不计时或推算/, "the server owns elapsed time and the view must not invent it");
assertSkillMatch(/work_unit\.roles 只列本轮执行的角色，不沿用历史角色链/, "role selection must be scoped to the current work unit");
assertSkillMatch(/已登记 Bug 默认从 dev 开始/, "registered bugs must start from DEV unless a requirement remains unclear");
assertSkillMatch(/先成功提交[^。\r\n]*status=running[^。\r\n]*快照，再通知 subagent 执行/, "the role timer must start before subagent work begins");
assertSkillMatch(/发送方创建 pending；接收方独占填写 accepted、needs_revision 或 rejected。needs_revision 后由发送方补齐同一记录并重新设为 pending/,"handoff decisions and same-record resubmission must have distinct owners");
assert.match(appTemplate, /border-radius:8px/, "task view must use a restrained rounded outer surface");
assert.match(appTemplate, /border-radius:6px/, "cards must use restrained rounded corners");
assert.match(appTemplate, /transition:box-shadow 160ms ease/, "cards must use short hover transitions");
assert.match(appTemplate, /prefers-reduced-motion:reduce/, "transitions must respect reduced motion");
assert.match(appTemplate, /\.sc-task-view__metadata \{[^}]*grid-template-columns:6em minmax\(0,1fr\);[^}]*align-items:baseline/, "task metadata must use a fixed label column and a baseline-aligned value column");
assert.match(appTemplate, /\.sc-task-view__metadata dd \{[^}]*min-width:0;[^}]*margin:0;[^}]*overflow-wrap:anywhere/, "long metadata values must stay inside the value column");
assert.doesNotMatch(appTemplate, /sc-task-view__eyebrow|data-sc-field="project_name"|data-sc-field="view_id"|SURVEY CORPS \/|view_id:input\.view_id/, "the top metadata row and its project/view identifiers must not render");
assert.doesNotMatch(appTemplate, /SC \/ WORK UNIT/, "the work unit eyebrow must not render");
assert.match(appTemplate, /\.sc-task-view__topbar \{[^}]*grid-template-columns:minmax\(0,1fr\) fit-content\(75%\);[^}]*align-items:start/, "the top row must reserve a wrapping Git column and an independent right status column");
assert.match(appTemplate, /\.sc-task-view__status \{[^}]*grid-column:2; justify-self:end/, "the status must remain on the right even without Git metadata");
assert.match(appTemplate, /\.sc-task-view__status \{[^}]*font-size:33[.]8px; line-height:31[.]2px;/, "the global status must use 33.8px type without increasing its fixed 31.2px line height");
assert.match(appTemplate, /\.sc-task-view__status \{[^}]*padding:6px 12px;/, "ordinary status must retain the original layout space using padding alone");
assert.doesNotMatch(appTemplate, /\.sc-task-view__status::after/, "the global status must not render a rectangular outline");
assert.doesNotMatch(appTemplate, /details\[data-sc-role\] > summary::before/, "clickable role summaries must not render a blue left accent");
assert.match(appTemplate, /details\[data-sc-role\]\.is-click-selected > summary::before \{[^}]*inset:-2px; border-radius:6px; box-shadow:inset 3px 0 0 var\(--active\); pointer-events:none/, "only the explicitly clicked role may show the static three-pixel blue crescent");
assert.match(appTemplate, /bindRoleRipple\(root\);\s*renderRoles\(root,/, "snapshot rerender must clear transient click feedback before replacing role cards");
assert.match(appTemplate, /<span class="sc-task-view__status" data-sc-field="state" aria-live="polite"><\/span>/, "the renderer must populate the live region with the current localized status");
assert.match(appTemplate, /data-sc-field="state" aria-live="polite">[^<]*<\/span>[\s\S]*?<\/div>[\s\S]*?header-controls/, "debug controls must remain outside the Git and status row");
assert.match(appTemplate, /<details class="sc-task-view__project-mcps" data-sc-project-mcps hidden>[\s\S]*?data-sc-copy="projectMcp"[\s\S]*?data-sc-project-mcp-list/, "project MCP names must render as a default-collapsed left header section with a localized title");
assert.match(appTemplate, /function renderProjectMcps\(root,work\)[\s\S]*?work\.project_mcps[\s\S]*?section\.hidden=true[\s\S]*?list\.replaceChildren\(\.\.\.listItems\(mcps\)\)/, "project MCPs must be supplied by the snapshot, hidden when absent, and rendered as text only");
assert.match(appTemplate, /function textElement\(tag,text\)[\s\S]*?node\.textContent=text[\s\S]*?const listItems=values=>values\.map\(text=>textElement\("li",text\)\)/, "shared text and list helpers must preserve literal output");
assert.ok(appTemplate.includes('if (!/^[a-z][a-z0-9._-]{0,63}$/i.test(name)) throw new TypeError("Task view project MCP name is invalid");'), "project MCP names must retain supplied case and reject unsafe identifiers");
assert.doesNotMatch(appTemplate, /new Set\(work\.project_mcps|navigator\.onLine|requestStatusByPack|refreshRequestStatuses/, "the renderer must preserve listed MCPs and use current snapshot telemetry only");
assertTaskViewMatch(/project_mcps 仅列当前项目已初始化且本会话可用的 MCP 名称/, "snapshot contract must declare explicit project MCP names");
assertTaskViewMatch(/不得猜测名称.*搜索本机配置/, "project MCP display must not scan local host configuration");
assert.doesNotMatch(appTemplate, /@media \(max-width:560px\)[^\r\n]*\.sc-task-view__(?:header|topbar) \{/, "narrow screens must retain the same two-column Git and status layout");
assert.match(appTemplate, /header-controls:has\(> button\[hidden\]\) \{ display:none; \}/, "hidden debug controls must not reserve an empty toolbar row");
assertTaskViewMatch(/项目名、项目根目录及已启用的项目 MCP 必须由编排者明确提供.*不得猜测名称/, "the snapshot contract must keep project metadata provenance explicit");
assert.doesNotMatch(appTemplate, /data-sc-field="project_name"/, "project names must stay out of the rendered fields");
assert.doesNotMatch(appTemplate, /data-sc-agent-name|sc-task-view__agent-name/, "subagent names must not render in role cards");
assert.match(appTemplate, /data-sc-play-animation[^>]*\bhidden\b/, "animation replay is a hidden debug control by default");
assert.doesNotMatch(appTemplate, /data-sc-subskill|data-sc-preview-subskill|sc-task-view__subskills|sc-task-view__size-subskill|subskillNode|renderSubskills|syncPreviewSubskills/, "detail views must not retain removed subskill DOM, controls or mirror logic");
assert.doesNotMatch(appTemplate, /data-sc-subskill-submit|data-sc-subskill-approve|data-sc-subskill-choice/, "subskill records must not imply a reply or approval channel");
assert.doesNotMatch(appTemplate, /data-sc-tree-gate|回到 SC|data-sc-state-reference|sc-task-view__console|data-sc-events|Session log/, "nonessential or post-QA views must not be rendered");
assert.match(workflowPolicy, /active = selected\.filter\(role => details\[role\]\.status === "running"\)/, "activity must be resolved only from selected roles");
assert.match(appTemplate, /node\.open=role===openRole/, "role expansion must follow the preserved or newly resolved open role");
assert.match(appTemplate, /const active=role===activeRole/, "role cards must compare against one resolved active role");
assert.match(appTemplate, /querySelectorAll\("details\[data-sc-role\]\[open\]"\).*if \(node!==opened\) node\.open=false/, "opening one role must close every other role");
assert.match(appTemplate, /userOpenRole=root\.querySelector\("details\[data-sc-role\]\[open\]"\)\?\.dataset\.scRole/, "rerender must capture the user's currently open role before replacing nodes");
assert.match(appTemplate, /sameView&&selectedRoles\.includes\(userOpenRole\)\?userOpenRole:null/, "only a still-selected user-opened role may remain expanded");
assert.doesNotMatch(appTemplate, /__scResolvedActiveRole/, "the renderer must not retain a resolved active role between snapshots");
assert.doesNotMatch(appTemplate, /const stateRole=/, "task state must never supply a fallback active role");
// SC validation regressions: terminal activity, ordered progress and scoped test-asset repair.
const repairInput={state:"cr_blocked",work_unit:{roles:["cr","dev","qa"],work_unit_id:"repair",reference_version:"v1"},role_details:{cr:{status:"blocked",blocker_type:"test_assets"},dev:{status:"passed"},qa:{status:"running"}},handoffs:[{from:"cr",to:"qa",state:"cr_blocked",handoff_result:"accepted",work_unit_id:"repair",reference_version:"v1",files:["test.js"],decision:"Repair asset only",next_action:"CR review before testing"}]};
const activity=input=>resolveActiveRole(input,input.work_unit.roles);
assert.equal(activity(repairInput),"qa","a bound test-asset repair may run without formal-test permission");
for(const mutate of [v=>{v.handoffs=[];},v=>{v.handoffs[0].reference_version="old";},v=>{v.role_details.cr.blocker_type="bug";}]){const value=structuredClone(repairInput);mutate(value);assert.throws(()=>activity(value),/QA can run only when selected CR has passed/,"invalid repair authority must reject the snapshot");}
assert.throws(()=>activity({state:"dev_in_progress",work_unit:{roles:["cr","dev"]},role_details:{cr:{status:"pending"},dev:{status:"running"}}}),/preceding role cr/,"an explicit pending predecessor cannot be skipped");
for(const [state,label] of [["passed","任务完成"],["qa_success","任务完成"],["skipped","已跳过"]]){assert.equal(featureStatus(state),"功能开发 · "+label);assert.throws(()=>resolveActiveRole({state,work_unit:{roles:selectedRoles},role_details:validDetails},selectedRoles),/cannot retain a running role/,"terminal state cannot suppress stale running activity");}
assertSkillMatch(/CR 首次通过前，QA 保持 pending；获授权的[^。\r\n]*独立测试资产返修[^。\r\n]*除外。CR 通过后，QA 可转 running/,"only scoped asset repair may precede CR approval");
for (const [state, label, tone] of [["paused", "已暂停", "waiting"], ["waiting", "等待中", "waiting"], ["failed", "失败", "danger"], ["cancelled", "已取消", "pending"], ["canceled", "已取消", "pending"], ["complete", "任务完成", "passed"], ["done", "任务完成", "passed"], ["successful", "任务完成", "passed"]]) {
  assert.equal(featureStatus(state), "功能开发 · "+label, `${state} must display its supported global state label`);
  assert.equal(stateClass(state), `sc-task-view__state--${tone}`, `${state} must use its supported global state tone`);
}
assert.doesNotMatch(appTemplate, /roleStatusLabels|roleStatusTones|isActiveRoleStatus|roleStatusLabel|roleStatusTone/, "obsolete role-state helper layers must remain removed");

const statusRenderCases = [];
function assertTaskStatus(input, expected, locale = "zh-CN") {
  input = {...input, work_unit:testWorkUnit(input.work_unit)};
  const selected = input.work_unit.roles;
  const active = resolveActiveRole(input, selected);
  const before = JSON.stringify(input);
  const result = taskStatus(input, locale, selected, active);
  assert.equal(result, expected);
  assert.equal(JSON.stringify(input), before, "status presentation must preserve the authoritative snapshot");
  statusRenderCases.push({ input: { view_id: "status-test", ...structuredClone(input) }, expected, locale });
}
for (const [mode, implementation, englishMode, englishImplementation] of [
  ["功能开发", "开发中", "Feature development", "In development"],
  ["受控重构", "重构中", "Controlled refactoring", "Refactoring"],
  ["异常排查", "排查与修正中", "Issue investigation", "Investigating and correcting"],
  ["缺陷修复", "修复中", "Bug fixing", "Fixing"],
  ["优化", "优化实施中", "Optimization", "Implementing optimization"],
]) {
  for (const [state, phase] of [
    ["confirmed", "待开始"], ["planned", "待开始"], ["dev_in_progress", implementation],
    ["ready_for_cr", mode === "优化" ? "优化复审中" : "审查中"],
    ["ready_for_qa", "测试中"], ["qa_passed", "完成核验中"], ["workflow_ready", "任务完成"],
  ]) {
    assertTaskStatus({ state, work_unit: { task_type: mode, roles: ["dev", "cr", "qa"] }, role_details: { dev: { status: "passed" }, cr: { status: "passed" }, qa: { status: "passed" } } }, `${mode} · ${phase}`);
  }
  assertTaskStatus({ state: "dev_in_progress", work_unit: { task_type: mode, roles: ["dev"] }, role_details: { dev: { status: "running" } } }, `${englishMode} · ${englishImplementation}`, "en");
}
for (const [status, phase] of [["pending", "待开始"], ["running", "澄清中"], ["passed", "完成核验中"]]) {
  assertTaskStatus({ state: "planned", work_unit: { task_type: "需求澄清", roles: ["req"] }, role_details: { req: { status } } }, `需求澄清 · ${phase}`);
}
assertTaskStatus({ state: "planned", work_unit: { task_type: "需求澄清", roles: ["req"] }, role_details: { req: { status: "running" } } }, "Requirements clarification · Clarifying", "en");
assertTaskStatus({ state: "workflow_ready", work_unit: { task_type: "需求澄清", roles: ["req"] }, role_details: { req: { status: "passed" } } }, "需求澄清 · 任务完成");
assertTaskStatus({ state: "planned", work_unit: { task_type: "需求澄清", roles: [] }, role_details: { req: { status: "passed" } } }, "需求澄清 · 待开始");
for (const [devStatus, phase] of [["pending", "优化建项中"], ["passed", "优化复审中"]]) {
  assertTaskStatus({ state: "ready_for_cr", work_unit: { task_type: "优化", roles: ["cr", "dev", "qa"] }, role_details: { cr: { status: "running" }, dev: { status: devStatus }, qa: { status: "pending" } } }, `优化 · ${phase}`);
}
for (const devStatus of ["running", "blocked", "needs_user_confirm"]) {
  assert.throws(() => taskStatus({ state: "ready_for_cr", work_unit: { task_type: "优化", roles: ["cr", "dev", "qa"] }, role_details: { cr: { status: "running" }, dev: { status: devStatus }, qa: { status: "pending" } } }, "zh-CN", ["cr", "dev", "qa"], "cr"), /optimization review requires DEV pending or passed/);
}
assert.throws(() => assertTaskStatus({ state: "ready_for_cr", work_unit: { task_type: "优化", roles: ["cr", "dev", "qa"] }, role_details: { cr: { status: "running" }, dev: {}, qa: { status: "pending" } } }, ""), /role_details.dev.status/);
assertTaskStatus({ state: "ready_for_cr", work_unit: { task_type: "优化", roles: ["cr"] }, role_details: { cr: { status: "running" }, dev: { status: "passed" } } }, "优化 · 审查中");
for (const [state, pendingRole, phase] of [["ready_for_cr", "cr", "审查中"], ["ready_for_qa", "qa", "测试中"]]) {
  assertTaskStatus({ state, work_unit: { task_type: "缺陷修复", roles: [pendingRole] }, role_details: { [pendingRole]: { status: "pending" } } }, `缺陷修复 · ${phase}`);
}
assert.throws(() => taskStatus({ state: "ready_for_cr", work_unit: { roles: [] } }, "zh-CN", [], null), /supported task_type/);
for (const task_type of [null, [], ["功能开发"], {}, 42, "", "旧修复任务", "缺陷修复 extra", "constructor", "__proto__", "<img src=x onerror=alert(1)>"]) {
  assert.throws(() => taskStatus({ state: "ready_for_cr", work_unit: { task_type } }, "zh-CN", [], null), /supported task_type/);
}
assertTaskStatus({ state: "dev_in_progress", work_unit: { task_type: "缺陷修复", roles: [] } }, "缺陷修复 · 修复中");
assert.throws(() => taskStatus({work_unit:testWorkUnit({roles:[]})}, "zh-CN", [], null), /supported task state/);
for (const [state, phase] of [
  ["needs_user_confirm", "等待用户确认"], ["paused", "已暂停"], ["waiting", "等待中"],
  ["blocked", "已阻断"], ["cancelled", "已取消"], ["failed", "失败"],
  ["needs_revision", "需要修订"], ["needs_revalidation", "需要重新验证"],
  ["cr_blocked", "审查阻断"], ["qa_failed", "测试失败"], ["qa_conditional", "测试条件通过"],
]) {
  assertTaskStatus({ state, work_unit: { task_type: "受控重构", roles: [] } }, `受控重构 · ${phase}`);
}
assert.throws(() => assertTaskStatus({ state: "obsolete_state", work_unit: { task_type: "受控重构", roles: [] } }, ""), /supported task state/);
for (const state of ["passed", "completed", "complete", "done", "success", "successful", "succeeded", "qa_success", "workflow_ready"]) {
  assert.equal(featureStatus(state, "en"), "Feature development · Task complete");
  assert.equal(stateClass(state), "sc-task-view__state--passed");
  assertTaskStatus({ state, work_unit: { task_type: "功能开发", roles: [] } }, "功能开发 · 任务完成");
}
assert.equal(featureStatus("qa_passed"), "功能开发 · 完成核验中");
assertTaskStatus({ state: "qa_passed", work_unit: { task_type: "功能开发", roles: [] } }, "Feature development · Verifying completion", "en");
assertTaskStatus({ state: "cr_blocked", work_unit: { task_type: "缺陷修复", roles: [], execution_finished: true } }, "缺陷修复 · 审查阻断");
const assetRepairStatus = structuredClone(repairInput);
assetRepairStatus.work_unit.task_type = "缺陷修复";
assertTaskStatus(assetRepairStatus, "缺陷修复 · 返修中");
const unboundRepairStatus = structuredClone(assetRepairStatus);
unboundRepairStatus.handoffs = [];
assert.throws(() => assertTaskStatus(unboundRepairStatus, ""), /QA can run only when selected CR has passed/, "an unbound active QA snapshot must be rejected instead of rendered with a generic blocked status");
for (const state of ["qa_failed", "qa_conditional"]) {
  const repair = structuredClone(assetRepairStatus);
  repair.state = state;
  repair.work_unit.roles = ["dev", "cr", "qa"];
  repair.role_details = { dev: { status: "running" }, cr: { status: "pending" }, qa: { status: "blocked" } };
  Object.assign(repair.handoffs[0], { from: "qa", to: "dev", state });
  assertTaskStatus(repair, "缺陷修复 · 返修中");
  repair.handoffs = [];
  assert.throws(() => assertTaskStatus(repair, ""), /QA rework requires a scoped accepted handoff/, "unscoped QA rework must be rejected instead of rendered with a generic state label");
}

// Keep the public renderer's status path intact while isolating unrelated panel DOM work.
const isolatedStatusDependencies = [
  "renderGitInfo", "renderProjectMcps", "renderRootMetadata", "renderTaskMetrics", "renderTaskTelemetry",
  "renderWorkflowMotion", "taskSummaryNode", "bindRolePreview", "bindRoleRipple", "renderRoles",
  "renderRolePreview", "restoreFileReading", "animateHandoff", "enforceSingleOpen", "bindDetailReveal", "bindAnimationControls",
];
class StatusRoot {
  constructor() {
    this.hidden = true;
    this.status = { textContent: "", className: "" };
    this.classList = { toggle() {} };
  }
  matches() { return true; }
  setAttribute() {}
  querySelectorAll() { return []; }
  querySelector(selector) {
    if (selector === '[data-sc-field="state"]') return this.status;
    if (selector === "[data-sc-preview-summary]") return { replaceChildren() {} };
    return null;
  }
}
const statusRenderContext = { window: { addEventListener() {}, removeEventListener() {} }, Element: StatusRoot, document: { activeElement: null } };
const statusRenderScript = script.replace(/\}\)\(\);\s*$/, `${isolatedStatusDependencies.map(name => `${name}=()=>{};`).join("\n")}\n})();`);
vm.runInNewContext(statusRenderScript, statusRenderContext, { timeout: 1000 });
const statusRoot = new StatusRoot();
for (const { input, expected, locale } of statusRenderCases) {
  const before = JSON.stringify(input);
  const renderInput = JSON.parse(JSON.stringify(input));
  statusRenderContext.window.renderSurveyCorpsTaskView(statusRoot, renderInput, { systemLocale: locale });
  assert.equal(statusRoot.status.textContent, expected, "the public renderer must use the resolved mode and phase");
  assert.equal(JSON.stringify(input), before, "the public renderer must preserve snapshot state and role details");
}
statusRenderContext.window.renderSurveyCorpsTaskView(statusRoot, { view_id: "valid-terminal", state: "workflow_ready", work_unit: testWorkUnit({ roles: [] }) }, { systemLocale: "zh-CN" });
assert.equal(statusRoot.status.className, "sc-task-view__status sc-task-view__state--passed", "a valid terminal snapshot receives its semantic status class");
const validDomState = { text: statusRoot.status.textContent, className: statusRoot.status.className };
assert.throws(() => statusRenderContext.window.renderSurveyCorpsTaskView(statusRoot, { view_id: "bad", state: "workflow_ready", work_unit: testWorkUnit({ task_type: "受控重构", roles: "DEV" }), role_details: { dev: { status: "passed" } } }, { systemLocale: "zh-CN" }), /snapshot\/work_unit\/roles must be array/);
assert.throws(() => statusRenderContext.window.renderSurveyCorpsTaskView(new StatusRoot(), { view_id: "missing-role", state: "workflow_ready", work_unit: testWorkUnit({ roles: ["dev"] }) }, { systemLocale: "zh-CN" }), /role_details/, "selected role details must be supplied");
assert.throws(() => statusRenderContext.window.renderSurveyCorpsTaskView(statusRoot, { view_id: "missing-locale", state: "workflow_ready", work_unit: testWorkUnit({ roles: [] }) }, {}), /supported system locale/);
const missingType = testWorkUnit({ roles: [] });
delete missingType.task_type;
assert.throws(() => statusRenderContext.window.renderSurveyCorpsTaskView(statusRoot, { view_id: "valid-terminal", state: "workflow_ready", work_unit: missingType }, { systemLocale: "zh-CN" }), /task_type/);
for (const task_type of [null, [], {}, 42]) {
  assert.throws(() => statusRenderContext.window.renderSurveyCorpsTaskView(statusRoot, { view_id: "invalid-task-type", state: "workflow_ready", work_unit: testWorkUnit({ task_type, roles: [] }) }, { systemLocale: "zh-CN" }), /task_type must be string/);
}
assert.throws(() => statusRenderContext.window.renderSurveyCorpsTaskView(statusRoot, { view_id: "unsupported-task-type", state: "workflow_ready", work_unit: testWorkUnit({ task_type: "未知任务", roles: [] }) }, { systemLocale: "zh-CN" }), /task_type must be equal to one of the allowed values/);
assert.deepEqual({ text: statusRoot.status.textContent, className: statusRoot.status.className }, validDomState, "rejected renderer inputs must leave the previous DOM untouched");
assert.match(appTemplate, /\.sc-task-view__status \{[^}]*white-space:normal; overflow-wrap:anywhere/, "mode statuses must wrap within the shared topbar column");

assert.match(appTemplate, /detailField\(body,copy\.summary,detail\.summary\).*detailField\(body,copy\.evidence,detail\.evidence\).*detailField\(body,copy\.risks,detail\.risks\)/s, "role cards retain summary, evidence and risks");
assert.doesNotMatch(appTemplate, /detailField\(body,"下一步"/, "role details must omit the next-action field on desktop and narrow screens");
assert.doesNotMatch(appTemplate, /\["下一步",data\.next\]|next:stringList\(work\.next_action\)/, "task summaries must omit the complete next-action section and its presentation data");
assert.match(appTemplate, /\[\[copy\.result,data\.result\],\[copy\.verified,data\.verified\],\[copy\.notes,data\.notes\]\]/, "task summaries retain only supplied result, verified scope and notes");
assert.match(appTemplate, /\.sc-task-view__role-subskill \{[^}]*min-height:1\.6em;[^}]*overflow:hidden;[^}]*text-overflow:ellipsis;[^}]*white-space:nowrap/, "each subskill name retains a clipped single-line row");
assert.match(appTemplate, /function selectRoleSubskills\(role,value,active\)/, "left-card subskill lists stay independent of detail DOM");
assert.match(appTemplate, /skill\.title=skill\.textContent=selectedSkill\.name/, "each subskill name exposes its full value in a tooltip");
assert.match(appTemplate, /for \(const selectedSkill of skills\)/, "only supplied valid subskill records render; no blank placeholder row is generated");
assert.doesNotMatch(appTemplate, /skills\.length\?skills:\[null\]/, "missing subskills must not create a fallback row");
assert.match(appTemplate, /return value\.map\(input=>/, "every subskill record is rendered in supplied order");
assert.doesNotMatch(appTemplate, /const skills=new Map\(\)/, "subskill records are not merged by name");
assert.doesNotMatch(appTemplate, /data-sc-field="resume_state"|data-sc-state-reference|复验入口/, "minimal UI must not render the state machine or resume_state");
assertTaskViewMatch(/视图不读取本机配置.*也不渲染状态机、resume_state/, "task view contract must keep the state machine and resume_state out of the UI");
assertSkillDoesNotMatch(/视图必须展示.*resume_state/, "skill must not require resume_state rendering");
assertTaskViewMatch(/handoffs 仅作为权威交接记录/, "the snapshot contract must keep handoffs authoritative");
assertSkillMatch(/编排者须在设置接收角色为 running 前.*核对当前工作单元最新交接.*标记为 accepted。前置条件满足后.*先成功提交.*快照，再通知 subagent 执行。视图和状态机.*不证明普通交接已接受，也不授予执行权/,"ordinary handoff acceptance must be an orchestrator prerequisite");
assertTaskViewMatch(/handoff_result=needs_revision 不改任务 state 或角色 status，也不要求 resume_state/,"handoff material revision must not change task resume state");
assertTaskViewMatch(/也不渲染.*完整交接记录/, "full handoff records must remain outside the minimal view");
assertSkillDoesNotMatch(/handoffs?.*(session log|Session log|逐条展示其自身)/, "skill must not require handoff or session-log rendering");
assert.match(appTemplate, /if \(index\) \{ const connector=document\.createElement\("span"\);.*dataset\.scConnectorFrom=selectedRoles\[index-1\]; connector\.dataset\.scConnectorTo=role/s, "decorative connectors must connect roles only, without an arrow from task context");
assert.match(appTemplate, /\.sc-task-view__workspace \{ display:grid; grid-template-columns:minmax\(0,1fr\) minmax\(0,3fr\);/, "desktop workspace must place a quarter-width role lane left of its detail preview");
assert.match(appTemplate, /data-sc-workspace>[\s\S]*?data-sc-roles[\s\S]*?data-sc-role-preview/, "the role lane must precede the right-side detail preview");
assert.match(appTemplate, /details\[data-sc-role\] \{ position:relative; width:100%;/, "role cards must fill the one-quarter-width desktop role lane");
assert.match(appTemplate, /details\[data-sc-role\] > \[data-sc-detail-body\] \{ display:none; \}/, "desktop role details must render in the shared preview");
assert.match(appTemplate, /function detailField\(body,label,value\) \{[\s\S]*?if \(!renderList\(content,value\)\) return;[\s\S]*?body\.append\(section\);/, "empty or whitespace-only detail fields must not create blank sections");
assert.match(appTemplate, /sc-task-view__workspace \{[^}]*align-items:stretch;/, "desktop columns must share the height of one natural grid row");
assert.match(appTemplate, /sc-task-view__role-lane \{[^}]*align-self:stretch;/, "the role lane must stretch to the shared row height");
assert.match(appTemplate, /sc-task-view__role-preview \{[^}]*grid-template-rows:auto auto;[^}]*align-self:stretch;[^}]*margin-block:-8px;/, "the right panel must stretch with the shared row and align with the role frame's eight-pixel outer edge");
assert.match(appTemplate, /sc-task-view__lane-frame \{[^}]*top:-8px;[^}]*height:calc\(100% \+ 16px\)/, "the dashed role frame must extend eight pixels beyond its lane on each vertical edge");
assert.doesNotMatch(appTemplate, /positionRolePreview|preview-owner-offset|owner\.offsetTop/, "the right panel must not use the selected role card's vertical offset");
assert.match(appTemplate, /link\.hidden=pendingHover\|\|link\.closest\("\[data-sc-role\]"\)\.dataset\.scRole!==role/, "all role-to-preview ownership lines must hide with the pending-role preview and restore for its current owner");
assert.match(appTemplate, /sc-task-view__preview-body \{[^}]*align-self:start;/, "the visible detail body must retain its natural height");
assert.doesNotMatch(appTemplate, /sc-task-view__detail-content:empty/, "empty detail content must not reserve artificial height");
assert.match(appTemplate, /html, body, \.sc-task-view, \.sc-task-view \* \{[^}]*scrollbar-width:none;/, "the iframe and all SC descendants hide native scrollbar rails");
assert.match(appTemplate, /html::-webkit-scrollbar, body::-webkit-scrollbar, \.sc-task-view::-webkit-scrollbar, \.sc-task-view \*::-webkit-scrollbar \{[^}]*display:none;/, "Chromium and WebKit scrollbar rails must remain invisible");
const previewState = {
  __scSelectedRoles: ["req", "dev", "cr"],
  __scRoleDetails: { req: { status: "passed" }, dev: { status: "running" }, cr: { status: "passed" } },
  __scHoveredRole: "req",
  __scFocusedRole: "dev",
  querySelector: () => ({ contains: () => false }),
};
context.document = { activeElement: {} };
assert.equal(previewRoleFor(previewState), "req", "an unfinished task previews the hovered role first");
assert.equal(previewRoleFor({ ...previewState, __scClickedRole: "cr" }), "cr", "an explicit click keeps its role in the preview");
assert.equal(previewRoleFor({ ...previewState, __scHoveredRole: null }), "dev", "focus previews a role without a hovered role");
assert.equal(previewRoleFor({ ...previewState, __scHoveredRole: null, __scFocusedRole: null }), null, "no role is previewed without an explicit hover or focus");
const finishedPreview = { ...previewState, __scSummaryInPreview: true };
assert.equal(previewRoleFor(finishedPreview), null, "a finished task defaults to its summary despite hover or focus");
assert.equal(previewRoleFor({ ...finishedPreview, __scClickedRole: "cr" }), "cr", "explicit selection keeps a finished role visible");
assert.equal(previewRoleFor({ ...finishedPreview, __scClickedRole: "qa" }), null, "a removed selection returns to the finished summary");
assert.match(appTemplate, /function bindRolePreview\(root\)[\s\S]*?pointerover[\s\S]*?focusin[\s\S]*?focusout/, "role preview must respond to pointer and keyboard focus");
assert.match(appTemplate, /data-sc-preview-body tabindex="-1"/, "the independent detail region must be focusable when it has no subskill controls");
assert.doesNotMatch(appTemplate, /按 → 进入详情，Shift\+Tab 返回角色卡/, "the requested keyboard instruction must not render");
assert.match(appTemplate, /setAttribute\("aria-keyshortcuts","ArrowRight"\)/, "the keyboard route must remain available to assistive technology");
assert.match(appTemplate, /event\.key==="ArrowRight"\|\|\(event\.key==="Tab"&&!event\.shiftKey\)/, "in-progress keyboard users must retain a direct route from role cards into the preview");
assert.match(appTemplate, /event\.key==="Tab"&&event\.shiftKey&&event\.target===first/, "Shift+Tab at the first preview control must return to its owning role");
const pointerOutBody = appTemplate.match(/const onPointerOut=event=>\{([\s\S]*?)\r?\n        \};/)?.[1];
assert.ok(pointerOutBody, "the role pointer-out handler must remain available for behavior checks");
const pointerOutHarness = { window: {}, root: null, lane: { contains: target => target?.insideLane === true }, renderRolePreview: () => { pointerOutHarness.renders++; }, renders: 0 };
const pointerOutCards = {
  cr: { dataset: { scRole: "cr" }, classList: { contains: () => false } },
  qa: { dataset: { scRole: "qa" }, classList: { contains: name => name === "is-pending" } },
};
pointerOutHarness.root = {
  __scHoveredRole: null,
  querySelector: selector => pointerOutCards[selector.match(/data-sc-role="([^"]+)"/)?.[1]] || null,
};
vm.runInNewContext(`window.pointerOut = event => {${pointerOutBody}\n};`, pointerOutHarness, { timeout: 1000 });
const workspaceGap = { insideLane: true, closest: () => null };
pointerOutHarness.root.__scHoveredRole = "cr";
pointerOutHarness.window.pointerOut({ relatedTarget: workspaceGap });
assert.equal(pointerOutHarness.root.__scHoveredRole, "cr", "a started role keeps its preview when the pointer crosses a workspace gap");
assert.equal(pointerOutHarness.renders, 0, "crossing a workspace gap from a started role does not rerender the preview");
pointerOutHarness.root.__scHoveredRole = "qa";
pointerOutHarness.window.pointerOut({ relatedTarget: workspaceGap });
assert.equal(pointerOutHarness.root.__scHoveredRole, null, "a pending role clears hover when the pointer enters a role-free workspace area");
assert.equal(pointerOutHarness.renders, 1, "leaving a pending role for a workspace gap restores the preview");
assert.match(appTemplate, /@media \(max-width:560px\)[^\r\n]*\.sc-task-view__role-preview, \.sc-task-view__preview-link \{ display:none; \}/, "narrow layouts must hide the independent detail and its link");
assert.match(appTemplate, /details\[data-sc-role\] > \[data-sc-detail-body\] \{ display:grid; \}/, "narrow layouts must render role details inline");
assert.match(appTemplate, /sc-task-view__role-preview \{[^}]*align-self:stretch;[^}]*justify-self:end; width:calc\(90% \+ 27px\);[^}]*margin-block:-8px;/, "the preview must preserve its right edge and width while sharing the role frame's vertical bounds");
assert.match(appTemplate, /@media \(max-width:560px\)[^\r\n]*sc-task-view__role-preview \{ margin-block:0; \}/, "narrow layouts must clear desktop frame-alignment margins");
assert.match(appTemplate, /preview-content \.sc-task-view__detail \{[^}]*padding:20px 0;/, "desktop field frames must share the file strip width without horizontal detail padding");
assert.match(appTemplate, /\.sc-task-view__preview-content \.sc-task-view__detail \{[^}]*align-content:start;/, "desktop role details must begin at the top of the preview");
assert.match(appTemplate, /sc-task-view__detail \{ display:grid; gap:16px; padding:12px 0;/, "inline field frames must share the file strip width");
assert.match(appTemplate, /data-sc-preview-size inert aria-hidden="true"/, "natural-size reserve copies must be inert and absent from the accessible tree");
assert.match(appTemplate, /sc-task-view__preview-size \{[^}]*visibility:hidden; pointer-events:none/, "size reserve copies must never display or intercept a pointer");
assert.match(appTemplate, /function cloneRoleDetail\(source\)/, "visible and natural-size detail copies share one clone helper");
assert.match(appTemplate, /function renderPreviewSize\(root,copy\) \{\s*const finished=root\.__scSummaryInPreview,role=previewRoleFor\(root\);[\s\S]*?const roles=finished\?root\.__scSelectedRoles\.filter\(selected=>root\.__scRoleDetails\?\.\[selected\]\?\.status!=="pending"\):\[role\]\.filter\(Boolean\);/, "finished size reserves must include every non-pending role, while active tasks measure only the current preview");
assert.match(appTemplate, /const copies=roles\.map\(selected=>root\.querySelector\(`\[data-sc-role="\$\{selected\}"\] > \[data-sc-detail-body\]`\)\)\.filter\(Boolean\)\.map\(cloneRoleDetail\);/, "each eligible role contributes its natural-size detail clone");
assert.match(appTemplate, /const summary=finished\?taskSummaryNode\(root,copy\):null;\s*if \(summary\) copies\.push\(summary\);/, "only an authored summary contributes to the finished preview height");
assert.match(appTemplate, /root\.querySelector\("\[data-sc-preview-size\]"\)\.replaceChildren\(\.\.\.copies\);/, "all size reserves replace the contents of one hidden preview-size container");
const rolePreviewRenderBody = appTemplate.match(/function renderRolePreview\(root,force=false,preserveFocus=true\) \{([\s\S]*?)\r?\n      \}\r?\n      function bindRolePreview/)?.[1];
assert.ok(rolePreviewRenderBody, "the shared role preview renderer must remain available for panel identity checks");
assert.match(rolePreviewRenderBody, /const body=root\.querySelector\("\[data-sc-preview-body\]"\);[\s\S]*?body\.replaceChildren\(preview\);/, "switching roles replaces content inside the same preview body");
assert.match(appTemplate, /renderPreviewSize\(root,copyByLocale\[root\.lang\]\);/, "preview sizing must refresh when pointer or keyboard changes its owning role");
const focusOutBody = appTemplate.match(/const onFocusOut=event=>\{([\s\S]*?)\};/)?.[1];
assert.ok(focusOutBody, "the role focus-out handler must remain available for behavior checks");
const roleCard = { contains: target => target?.roleCard === roleCard };
const cardTarget = { role: "cr", roleCard, closest: selector => selector === "[data-sc-role]" ? roleCard : null };
const cardChild = { role: "cr", roleCard, closest: selector => selector === "[data-sc-role]" ? roleCard : null };
const previewDetail = { role: "cr", closest: () => null };
const focusOutHarness = { window: {}, root: { __scSummaryInPreview: true, __scClickedRole: "cr", __scFocusedRole: "cr" }, roleFrom: target => target?.role || null, renderRolePreview: () => { focusOutHarness.renders++; }, renders: 0 };
vm.runInNewContext(`window.focusOut = event => {${focusOutBody}};`, focusOutHarness, { timeout: 1000 });
focusOutHarness.window.focusOut({ target: cardTarget, relatedTarget: cardChild });
assert.equal(focusOutHarness.root.__scClickedRole, "cr", "focus moving within the selected role card must preserve its preview");
assert.equal(focusOutHarness.renders, 0, "focus moving within the selected role card does not rerender the preview");
focusOutHarness.window.focusOut({ target: cardTarget, relatedTarget: previewDetail });
assert.equal(focusOutHarness.root.__scClickedRole, null, "leaving a selected role must restore the finished task summary");
assert.equal(focusOutHarness.renders, 1, "leaving the selected role rerenders the summary once");
focusOutHarness.root.__scSummaryInPreview = false;
focusOutHarness.root.__scClickedRole = "cr";
focusOutHarness.window.focusOut({ target: cardTarget, relatedTarget: previewDetail });
assert.equal(focusOutHarness.root.__scClickedRole, "cr", "leaving a selected role only clears the preview in the finished state");
assert.equal(focusOutHarness.renders, 1, "non-finished focus changes retain their existing same-role behavior");
const keyDownBody = appTemplate.match(/const onKeyDown=event=>\{([\s\S]*?)\r?\n        \};/)?.[1];
const roleFromBody = appTemplate.match(/const roleFrom=target=>\{([\s\S]*?)\};/)?.[1];
assert.ok(keyDownBody&&roleFromBody, "keyboard and focus-out handlers must remain available for path behavior checks");
function createKeyboardHarness(summaryInPreview) {
  const root={__scSummaryInPreview:summaryInPreview,__scClickedRole:null,__scFocusedRole:null,__scHoveredRole:null,__scPreviewRole:"cr",__scSelectedRoles:["cr","qa"]};
  const document={activeElement:null},roleCards={};
  let handlers=null,focusOutCount=0,previewRenderCount=0,previewControlFocusCount=0;
  const lane={contains:node=>Object.values(roleCards).some(item=>item.card===node)};
  const focus=target=>{
    const previous=document.activeElement;
    document.activeElement=target;
    if (previous&&previous!==target) { focusOutCount++; handlers.onFocusOut({target:previous,relatedTarget:target}); }
  };
  const createRole=role=>{
    const card={dataset:{scRole:role},classList:{contains:()=>false},contains:target=>target?.roleCard===card};
    const summary={roleCard:card,tabIndex:0,closest:selector=>selector==="[data-sc-role]"?card:null,click:()=>{root.__scClickedRole=root.__scSummaryInPreview&&root.__scClickedRole===role?null:role;},focus:()=>focus(summary)};
    card.querySelector=()=>summary;
    roleCards[role]={card,summary};
    return summary;
  };
  const crSummary=createRole("cr"),qaSummary=createRole("qa");
  const previewBody={checkVisibility:()=>true,closest:()=>null,focus:()=>focus(previewBody)};
  const previewControl={tabIndex:0,checkVisibility:()=>true,closest:()=>null,focus:()=>{previewControlFocusCount++;focus(previewControl);}};
  const preview={checkVisibility:()=>true,querySelectorAll:()=>[previewControl],contains:target=>target===previewBody||target===previewControl};
  Object.assign(root,{querySelector:selector=>selector==="[data-sc-preview-body]"?previewBody:roleCards[selector.match(/data-sc-role="([^"]+)"/)?.[1]]?.card||null});
  const harness={window:{},root,lane,preview,document,renderRolePreview:()=>{previewRenderCount++;}};
  vm.runInNewContext(`const roleFrom=target=>{${roleFromBody}};const onFocusOut=event=>{${focusOutBody}};const onKeyDown=event=>{${keyDownBody}};window.keyboardHandlers={onFocusOut,onKeyDown};`,harness,{timeout:1000});
  handlers=harness.window.keyboardHandlers;
  document.activeElement=crSummary;
  return {root,document,crSummary,qaSummary,previewControl,handlers,focus,get focusOutCount(){return focusOutCount;},get previewRenderCount(){return previewRenderCount;},get previewControlFocusCount(){return previewControlFocusCount;}};
}
const keyboardEvent=(target,key,shiftKey=false)=>({target,key,shiftKey,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}});
const finishedKeyboard=createKeyboardHarness(true),finishedArrow=keyboardEvent(finishedKeyboard.crSummary,"ArrowRight");
finishedKeyboard.handlers.onKeyDown(finishedArrow);
assert.equal(finishedArrow.defaultPrevented,true,"finished ArrowRight selects a role without allowing a browser-side focus jump");
assert.equal(finishedKeyboard.root.__scClickedRole,"cr","finished ArrowRight still selects the focused role");
assert.equal(finishedKeyboard.document.activeElement,finishedKeyboard.crSummary,"finished ArrowRight keeps focus on the selected role card");
assert.equal(finishedKeyboard.previewControlFocusCount,0,"finished ArrowRight never focuses a removable preview control");
const finishedTab=keyboardEvent(finishedKeyboard.crSummary,"Tab");
finishedKeyboard.handlers.onKeyDown(finishedTab);
assert.equal(finishedTab.defaultPrevented,false,"finished Tab retains the browser's normal focus order");
finishedKeyboard.focus(finishedKeyboard.qaSummary);
assert.equal(finishedKeyboard.document.activeElement,finishedKeyboard.qaSummary,"normal Tab focus survives the summary rerender");
assert.equal(finishedKeyboard.root.__scClickedRole,null,"leaving a finished role card through Tab restores the task summary");
assert.equal(finishedKeyboard.focusOutCount,1,"the real focus-out handler runs after the finished Tab path");
assert.equal(finishedKeyboard.previewControlFocusCount,0,"finished Tab never redirects focus into the preview");
const runningKeyboard=createKeyboardHarness(false),runningArrow=keyboardEvent(runningKeyboard.crSummary,"ArrowRight");
runningKeyboard.handlers.onKeyDown(runningArrow);
assert.equal(runningArrow.defaultPrevented,true,"in-progress ArrowRight keeps its direct preview route");
assert.equal(runningKeyboard.document.activeElement,runningKeyboard.previewControl,"in-progress ArrowRight still focuses the first preview control");
assert.equal(runningKeyboard.root.__scFocusedRole,"cr","the running preview retains its focused role");
assert.equal(runningKeyboard.focusOutCount,1,"the in-progress key route still invokes focus-out when entering its preview");
assert.equal(runningKeyboard.previewControlFocusCount,1,"the in-progress route focuses its preview control once");
assert.match(appTemplate, /source=root\.querySelector[\s\S]*?preview=cloneRoleDetail\(source\)/, "visible preview uses the same natural-size clone");
assert.match(appTemplate, /copy\.removeAttribute\("data-sc-detail-body"\)/, "natural-size and visible copies drop their source detail marker");
assert.match(appTemplate, /sc-task-view__preview-link \{[^}]*height:2px; background:var\(--focus\); box-shadow:0 0 4px/, "the preview owner must connect to the detail with a thin softly highlighted line");
assert.doesNotMatch(appTemplate, /sc-task-view__preview-link::after/, "the horizontal ownership line must have no arrowhead");
assert.match(appTemplate, /link\.hidden=pendingHover\|\|link\.closest\("\[data-sc-role\]"\)\.dataset\.scRole!==role/, "all ownership links must hide with a pending hover and otherwise follow the current preview owner");
assert.doesNotMatch(appTemplate, /details\[data-sc-role\]:hover \{[^}]*transform:/, "role hover must not move its hit target");
assert.match(appTemplate, /@keyframes sc-preview-reveal \{ from \{ opacity:0; \} to \{ opacity:1; \} \}/, "preview switching must fade without moving its content");
assertWorkflowMatch(/handoff_id 可选；若已分配.*从 pending 经 needs_revision、重新 pending 到 accepted 均沿用该 ID/,"handoff identity must remain stable when the optional ID is assigned");
assertWorkflowMatch(/顶层 state=needs_revision 表示当前阶段产物需按原范围与基线修订，停止运行角色并用 resume_state 恢复/,"task-level revision must have a distinct resumable meaning");
assertWorkflowMatch(/handoff_result=needs_revision 只要求补齐或澄清交接材料，任务 state 和角色 status 不变/,"handoff material revision must not restart role work");
assertWorkflowMatch(/额外取证、修改或测试时，按相应返修或复验门禁执行/,"role work must follow its repair or revalidation gate");

for (const tone of ["pending", "active", "completed", "passed", "danger", "waiting", "revision"]) assert.match(appTemplate, new RegExp(`sc-task-view__state--${tone} \\{[^}]*color:`), `${tone} must define a semantic status color`);
assert.doesNotMatch(appTemplate, /state--unknown|--unknown|sc-task-view__empty/, "unknown or missing values must not receive placeholder styling");
assert.doesNotMatch(appTemplate, /\.sc-task-view__placeholder/, "missing metadata must not create styled placeholder rows");
assert.match(appTemplate, /sc-task-view__connector::before/, "role connectors must retain an explicit vertical stem");
assert.match(appTemplate, /sc-task-view__connector::after/, "role connectors must render a downward arrowhead");
assert.match(appTemplate, /sc-task-view__connector::after \{[^}]*border-top:7px solid currentColor/, "connector arrowhead must be a filled downward triangle");
assert.doesNotMatch(appTemplate, /sc-task-view__progress|role="progressbar"|任务进度：|progress-label/, "role cards must not render progress bars or percentages");
assert.match(appTemplate, /--motion-period:1\.8s;/, "persistent motion must share the approved 1.8 second period");
assert.match(appTemplate, /\.sc-task-view details\[data-sc-role\]\.is-active \{[^}]*border-color:var\(--role-accent\);[^}]*animation:sc-running-pulse var\(--motion-period\) ease-in-out infinite/, "active role cards must retain a visible persistent running animation");
assert.match(appTemplate, /@keyframes sc-running-pulse/, "the running role animation must be defined");
assert.equal(featureStatus("workflow_ready"), "功能开发 · 任务完成", "workflow_ready must present completion without changing its state semantics");

assert.equal(resolveLocale("en-GB"), "en", "an explicitly supported English system locale selects English copy");
assert.equal(resolveLocale("zh-Hans-CN"), "zh-CN", "an explicitly supported Simplified Chinese locale selects Chinese copy");
assert.throws(() => resolveLocale("en-CA"), /supported system locale/, "unsupported English regions must not select a fallback copy");
assert.throws(() => resolveLocale("zh-Hant-TW"), /supported system locale/, "Traditional Chinese must not select Simplified Chinese fallback copy");
assert.throws(() => resolveLocale("to-String"), /supported system locale/, "inherited object properties must not become locale mappings");
assert.throws(() => resolveLocale(undefined), /supported system locale/, "missing system locale must not fall back");
assert.throws(() => resolveLocale("fr-CA"), /supported system locale/, "unsupported system locale must not fall back");
assert.equal(featureStatus("dev_in_progress", "en"), "Feature development · In development");
assert.throws(() => featureStatus("obsolete_state", "en"), /supported task state/);

console.log(skill ? "SC minimal task-flow UI contract passed." : "SC minimal task-flow UI contract passed (repository Skill checks skipped outside the source tree).");
