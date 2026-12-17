    "use strict";
    (() => {
      const copyByLocale={
        "zh-CN":{
          view:"SC 任务流程",gitInfo:"Git 信息",projectMcp:"项目 MCP",playAnimation:"播放动画",
          playAnimationLabel:"播放任务视图动画",workflow:"SC 到 QA 的主工作流程",taskType:"任务类型",
          roles:"参与角色",roleReason:"选择原因",taskElapsed:"累计耗时",taskDetails:"任务信息",currentFile:"当前操作文件",
          contextRange:(input,window)=>`上下文用量 · ${input} / ${window} 个 token`,
          deviceOffline:"当前设备离线",connectionDown:"已确认连接断开",
          requestAria:(state,retried,count)=>count<10?"过去 60 分钟内已观测 "+count+"/10 次完整请求，样本不足":
            "过去 60 分钟内最近 10 次已结束请求中，"+retried+" 次发生重试（"+
              (state==="green"?"低":state==="yellow"?"中":"高")+"）",
          roleElapsed:"耗时 ",rolesEmpty:"尚未选择",unknownStatus:"未知状态",missingStatus:"状态未提供",
          detailShortcut:"按 → 键进入右侧详情",summary:"摘要",evidence:"必要证据",risks:"风险",
          taskSummary:"任务总结",result:"结果",verified:"已验证",notes:"注意事项",
          unverifiedNote:text=>`未验证：${text}`,riskNote:text=>`风险：${text}`,
          roleSequence:labels=>labels.length?`${labels.join("、")} 顺序任务`:"角色顺序",
          handoffFiles:(from,to)=>`${from} → ${to} 交接文件`,
          conclusion:state=>`工作流结论：${state}`,
          incomplete:state=>`本轮执行已结束：${state}，工作流未完成`,
          timeUnits:["毫秒","秒","分","小时","天"]
        },
        en:{
          view:"SC task workflow",gitInfo:"Git information",projectMcp:"Project MCPs",playAnimation:"Play animation",
          playAnimationLabel:"Play task view animation",workflow:"SC to QA workflow",taskType:"Task type",
          roles:"Roles",roleReason:"Selection reason",taskElapsed:"Total elapsed",taskDetails:"Task details",currentFile:"Current file",
          contextRange:(input,window)=>`Context usage · ${input} / ${window} tokens`,
          deviceOffline:"Device is offline",connectionDown:"Connection confirmed down",
          requestAria:(state,retried,count)=>count<10?"Past 60 minutes: "+count+"/10 completed request samples; insufficient data":
            "Past 60 minutes, last 10 completed requests: "+retried+"/10 retried, "+
              (state==="green"?"low":state==="yellow"?"medium":"high")+" retry rate",
          roleElapsed:"Elapsed ",rolesEmpty:"None selected",unknownStatus:"Unknown status",missingStatus:"Status unavailable",
          detailShortcut:"Press the Right Arrow key to enter details",summary:"Summary",evidence:"Required evidence",risks:"Risks",
          taskSummary:"Task summary",result:"Result",verified:"Verified",notes:"Notes",
          unverifiedNote:text=>`Unverified: ${text}`,riskNote:text=>`Risk: ${text}`,
          roleSequence:labels=>labels.length?`Role order: ${labels.join(", ")}`:"Role order",
          handoffFiles:(from,to)=>`${from} → ${to} handoff files`,
          conclusion:state=>`Workflow outcome: ${state}`,
          incomplete:state=>`Execution ended with status “${state}”. The workflow is incomplete.`,
          timeUnits:[" ms"," s"," min"," h"," d"]
        }
      };
      function supportedLocale(value) {
        if (typeof value!=="string"||!value.trim()) return;
        try {
          const {language}=new Intl.Locale(value.trim());
          if (language==="zh") return "zh-CN";
          if (language==="en") return "en";
        } catch (error) {
          if (!(error instanceof RangeError)) throw error;
        }
      }
      function resolveLocale(systemLocale,preferences=globalThis.navigator) {
        const system=supportedLocale(systemLocale);
        if (system) return system;
        for (const locale of [...(preferences?.languages??[]),preferences?.language]) {
          const supported=supportedLocale(locale);
          if (supported) return supported;
        }
        return "en";
      }
      function localizeView(root,view,locale,copy) {
        root.lang=locale;
        view.setAttribute("aria-label",copy.view);
        root.querySelectorAll("[data-sc-copy]").forEach(node=>{ node.textContent=copy[node.dataset.scCopy]; });
        root.querySelectorAll("[data-sc-aria]").forEach(node=>{ node.setAttribute("aria-label",copy[node.dataset.scAria]); });
      }
      const completedState=["任务完成","Task complete","passed"],qaPassedState=["完成核验中","Verifying completion","passed"];
      const cancelledState=["已取消","Canceled","pending"];
      const taskStates={
        passed:completedState,qa_success:completedState,skipped:["已跳过","Skipped","pending"],
        completed:completedState,complete:completedState,done:completedState,success:completedState,
        successful:completedState,succeeded:completedState,failed:["失败","Failed","danger"],
        paused:["已暂停","Paused","waiting"],waiting:["等待中","Waiting","waiting"],
        cancelled:cancelledState,canceled:cancelledState,needs_user_confirm:["等待用户确认","Awaiting confirmation","waiting"],
        needs_revision:["需要修订","Revision needed","revision"],blocked:["已阻断","Blocked","danger"],
        confirmed:["已确认","Confirmed","completed"],planned:["计划","Planned","pending"],
        dev_in_progress:["开发中","In development","active"],ready_for_cr:["审查阶段","Code review","waiting"],
        cr_blocked:["审查阻断","Review blocked","danger"],ready_for_qa:["测试阶段","Testing","waiting"],
        qa_failed:["测试失败","Tests failed","danger"],qa_conditional:["测试条件通过","Conditional pass","revision"],
        qa_passed:qaPassedState,workflow_ready:completedState,
        needs_revalidation:["需要重新验证","Revalidation needed","revision"]
      };
      const roles=["req","dev","cr","qa"],roleLabels={req:"REQ",dev:"DEV",cr:"CR",qa:"QA"};
      const finishedStatuses=new Set(["completed","complete","done","success","successful","succeeded","passed","qa_passed","qa_success","workflow_ready","failed","cancelled","canceled","skipped"]);
      const stoppedStates=new Set(["needs_user_confirm","paused","waiting","blocked",...finishedStatuses]);
      const asObject=value=>value&&typeof value==="object"&&!Array.isArray(value)?value:{};
      const missing=value=>value===undefined||value===null||value==="";
      const asList=value=>Array.isArray(value)?value:missing(value)?[]:[value];
      const safeText=value=>missing(value)?"":typeof value==="object"?JSON.stringify(value):String(value);
      const labelIndex=locale=>locale==="zh-CN"?0:1;
      const stateText=(value,locale)=>typeof value==="string"&&Object.hasOwn(taskStates,value)?taskStates[value][labelIndex(locale)]:copyByLocale[locale].unknownStatus;
      const stateClass=value=>`sc-task-view__state--${typeof value==="string"&&Object.hasOwn(taskStates,value)?taskStates[value][2]:"unknown"}`;
      const normalizedStatus=value=>safeText(value).trim().toLowerCase().replace(/[ -]+/g,"_");
      const roleStates={
        pending:["待开始","Pending","pending"],running:["进行中","In progress","active"],
        passed:["通过","Passed","passed"],blocked:["阻断","Blocked","danger"],
        needs_user_confirm:["待用户确认","Awaiting confirmation","waiting"]
      };
      function roleStatus(value,locale) {
        if (typeof value==="string"&&Object.hasOwn(roleStates,value)) {
          const labels=roleStates[value];
          return {label:labels[labelIndex(locale)],tone:labels[2]};
        }
        const copy=copyByLocale[locale];
        return {label:missing(value)?copy.missingStatus:copy.unknownStatus,tone:"unknown"};
      }
      const optionalText=value=>typeof value==="string"?value.trim():"";
      const taskModes={
        "需求澄清":{name:["需求澄清","Requirements clarification"]},
        "功能开发":{name:["功能开发","Feature development"],implementation:["开发中","In development"]},
        "受控重构":{name:["受控重构","Controlled refactoring"],implementation:["重构中","Refactoring"]},
        "异常排查":{name:["异常排查","Issue investigation"],implementation:["排查与修正中","Investigating and correcting"]},
        "缺陷修复":{name:["缺陷修复","Bug fixing"],implementation:["修复中","Fixing"]},
        "优化":{name:["优化","Optimization"],implementation:["优化实施中","Implementing optimization"]}
      };
      function modeStage(input,mode,selectedRoles,activeRole) {
        const details=asObject(input.role_details),state=input.state;
        if (["cr_blocked","qa_failed","qa_conditional"].includes(state)&&activeRole) return ["返修中","Reworking"];
        if (state==="confirmed") return ["待开始","Pending"];
        if (state==="planned") {
          if (mode===taskModes["需求澄清"]&&selectedRoles.includes("req")) {
            if (asObject(details.req).status==="passed") return qaPassedState;
            if (activeRole==="req") return ["澄清中","Clarifying"];
          }
          return ["待开始","Pending"];
        }
        if (state==="dev_in_progress") return mode.implementation;
        if (state==="ready_for_cr") {
          if (mode===taskModes["优化"]&&selectedRoles.includes("dev")) {
            const implementationStatus=asObject(details.dev).status;
            if (implementationStatus==="pending") return ["优化建项中","Defining optimization"];
            if (implementationStatus==="passed") return ["优化复审中","Reviewing optimization"];
          }
          return ["审查中","Reviewing"];
        }
        if (state==="ready_for_qa") return ["测试中","Testing"];
      }
      function taskStatus(input,locale,selectedRoles,activeRole) {
        const type=optionalText(asObject(input.work_unit).task_type);
        const mode=Object.hasOwn(taskModes,type)?taskModes[type]:null;
        const stage=mode&&modeStage(input,mode,selectedRoles,activeRole);
        const phase=stage?stage[labelIndex(locale)]:stateText(input.state,locale);
        return {label:mode?`${mode.name[labelIndex(locale)]} · ${phase}`:phase,phase,mode:!!mode};
      }
      const validMetric=value=>Number.isSafeInteger(value)&&value>=0;
      function formatElapsed(value,[millisecond,second,minute,hour,day]) {
        if (!validMetric(value)) return "";
        if (value<1000) return `${value}${millisecond}`;
        let seconds=Math.floor(value/1000);
        const days=Math.floor(seconds/86400); seconds%=86400;
        const hours=Math.floor(seconds/3600); seconds%=3600;
        const minutes=Math.floor(seconds/60); seconds%=60;
        const pad=value=>String(value).padStart(2,"0");
        if (days) return `${days}${day} ${pad(hours)}${hour} ${pad(minutes)}${minute} ${pad(seconds)}${second}`;
        if (hours) return `${hours}${hour} ${pad(minutes)}${minute} ${pad(seconds)}${second}`;
        if (minutes) return `${minutes}${minute} ${pad(seconds)}${second}`;
        return `${seconds}${second}`;
      }
      function setElapsed(node,value,copy) {
        if (!node) return;
        const valid=validMetric(value);
        node.textContent=valid?formatElapsed(value,copy.timeUnits):"";
        node.classList.toggle("sc-task-view__placeholder",!valid);
      }
      function renderTaskMetrics(root,work,state,copy) {
        const metrics=asObject(work.metrics);
        setElapsed(root.querySelector('[data-sc-metric="task-elapsed"]'),metrics.elapsed_ms,copy);
        const finished=finishedStatuses.has(normalizedStatus(state));
        root.querySelector('[data-sc-metric="task-elapsed"]').hidden=!finished;
        root.querySelector('[data-sc-task-elapsed-label]').hidden=!finished;
      }
      const TELEMETRY_WINDOW_MS=3600000;
      const isFreshObservation=(value,now)=>validMetric(value)&&value<=8640000000000000&&
        value<=now&&now-value<=TELEMETRY_WINDOW_MS;
      const requestStatusByPack=new WeakMap();
      const refreshRequestStatuses=()=>{
        const now=Date.now();
        document.querySelectorAll("[data-sc-request-pack]").forEach(pack=>{
          const latest=requestStatusByPack.get(pack);
          if (latest) renderRequestStatus(pack,latest.telemetry,latest.copy,now);
        });
      };
      window.addEventListener("online",refreshRequestStatuses);
      window.addEventListener("offline",refreshRequestStatuses);
      function renderContextUsage(node,context,locale,copy,now) {
        const {input_tokens:input,window_tokens:window,observed_at_ms:observed}=asObject(context);
        const track=node.querySelector("[data-sc-usage-track]"),fill=node.querySelector("[data-sc-usage-fill]");
        if (!isFreshObservation(observed,now)||!validMetric(input)||!validMetric(window)||!window||input>window) {
          fill.style.width="0";
          track.setAttribute("aria-hidden","true");
          track.removeAttribute("role");
          track.removeAttribute("aria-valuenow");
          track.removeAttribute("aria-valuetext");
          track.removeAttribute("aria-valuemin");
          track.removeAttribute("aria-valuemax");
          track.removeAttribute("aria-label");
          node.removeAttribute("title");
          return;
        }
        const ratio=input/window,number=new Intl.NumberFormat(locale);
        const detail=copy.contextRange(number.format(input),number.format(window));
        const shown=new Intl.NumberFormat(locale,{style:"percent",maximumFractionDigits:1}).format(ratio);
        fill.style.width=`${ratio*100}%`;
        track.removeAttribute("aria-hidden");
        track.setAttribute("role","meter");
        track.setAttribute("aria-valuemin","0");
        track.setAttribute("aria-valuemax","100");
        track.setAttribute("aria-valuenow",`${ratio*100}`);
        track.setAttribute("aria-valuetext",shown);
        track.setAttribute("aria-label",detail);
        node.title=`${detail} (${shown})`;
      }
      function renderRequestStatus(pack,telemetry,copy,now) {
        const samples=Array.isArray(telemetry?.request_samples)?telemetry.request_samples.filter(sample=>
          sample&&isFreshObservation(sample.observed_at_ms,now)&&typeof sample.retried==="boolean"
        ).sort((first,second)=>first.observed_at_ms-second.observed_at_ms).slice(-10):[];
        const retried=samples.filter(sample=>sample.retried).length,count=samples.length;
        const legacyEvents=Array.isArray(telemetry?.request_events)?telemetry.request_events:[];
        const latestSample=samples.at(-1)?.observed_at_ms??-1;
        const isNewerDisconnect=value=>isFreshObservation(value,now)&&value>latestSample;
        const freshDisconnect=isNewerDisconnect(telemetry?.final_disconnect_at_ms)||
          legacyEvents.some(event=>event?.kind==="final_disconnect"&&isNewerDisconnect(event.observed_at_ms));
        const offline=navigator.onLine===false?copy.deviceOffline:freshDisconnect?copy.connectionDown:"";
        const state=offline?"offline":count<10?"unknown":retried<=3?"green":retried<=7?"yellow":"red";
        const aria=offline||copy.requestAria(state,retried,count);
        pack.dataset.state=state;
        const icon=pack.querySelector("[data-sc-request-icon]"),title=pack.querySelector("[data-sc-request-title]");
        icon.setAttribute("aria-label",aria);
        icon.setAttribute("title",aria);
        title.textContent=aria;
        pack.title=aria;
      }
      function renderTaskTelemetry(root,work,locale,copy) {
        const telemetry=work.telemetry,visible=telemetry!==null&&typeof telemetry==="object"&&!Array.isArray(telemetry);
        const container=root.querySelector("[data-sc-telemetry]"),context=root.querySelector("[data-sc-context-usage]"),pack=root.querySelector("[data-sc-request-pack]");
        container.hidden=!visible;
        if (visible) {
          const now=Date.now();
          renderContextUsage(context,telemetry.context,locale,copy,now);
          requestStatusByPack.set(pack,{telemetry,copy});
          renderRequestStatus(pack,telemetry,copy,now);
        } else {
          requestStatusByPack.delete(pack);
        }
      }
      function isExecutionFinished(work,state,selected,details) {
        return (finishedStatuses.has(normalizedStatus(state))||asObject(work).execution_finished===true)&&
          !selected.some(role=>asObject(details[role]).status==="running");
      }
      const projectMcpName=value=>{ const name=optionalText(value).toLowerCase(); return /^[a-z][a-z0-9._-]{0,63}$/.test(name)?name:""; };
      function renderGitInfo(root,work) {
        const git=asObject(work.git),node=root.querySelector("[data-sc-git]");
        const parts=[optionalText(git.repository),optionalText(git.branch)].filter(Boolean);
        node.hidden=!parts.length;
        node.textContent=parts.join(" · ");
      }
      function textElement(tag,text) {
        const node=document.createElement(tag);
        node.textContent=text;
        return node;
      }
      const listItems=values=>values.map(text=>textElement("li",text));
      function renderProjectMcps(root,work) {
        const mcps=[...new Set(asList(work.project_mcps).map(projectMcpName).filter(Boolean))];
        const section=root.querySelector("[data-sc-project-mcps]"),count=root.querySelector("[data-sc-project-mcp-count]"),list=root.querySelector("[data-sc-project-mcp-list]");
        section.hidden=!mcps.length;
        if (!mcps.length) { list.replaceChildren(); return; }
        count.textContent=`(${mcps.length})`;
        list.replaceChildren(...listItems(mcps));
      }
      function renderRootMetadata(root,work,selected,copy) {
        const selectedNode=root.querySelector("[data-sc-selected-roles]");
        selectedNode.replaceChildren(...selected.map((role,index)=>{
          const step=document.createElement("span"),label=textElement("span",roleLabels[role]);
          step.className="sc-task-view__selection-step";
          if (index) { const arrow=document.createElement("span"); arrow.className="sc-task-view__selection-arrow"; arrow.textContent=" → "; arrow.setAttribute("aria-hidden","true"); step.append(arrow); }
          label.className="sc-task-view__selection-role";
          step.append(label);
          return step;
        }));
        if (!selected.length) selectedNode.textContent=copy.rolesEmpty;
        selectedNode.classList.toggle("sc-task-view__placeholder",!selected.length);
        root.__scTaskSummary={
          result:optionalText(work.summary),verified:stringList(work.verified_scope),
          notes:[...stringList(work.unverified_scope).map(copy.unverifiedNote),...stringList(work.risks).map(copy.riskNote)]
        };
      }
      function taskSummaryNode(root,copy) {
        const summary=document.createElement("div"),data=root.__scTaskSummary;
        summary.className="sc-task-view__summary-content";
        const result=data.result||root.__scConclusionFallback||"";
        [[copy.result,result],[copy.verified,data.verified||[]],[copy.notes,data.notes||[]]].forEach(([label,value])=>{
          if (!value.length) return;
          const section=document.createElement("section"),content=document.createElement(Array.isArray(value)?"ul":"p");
          if (Array.isArray(value)) content.append(...listItems(value));
          else content.textContent=value;
          section.append(textElement("h4",label),content);
          summary.append(section);
        });
        const title=textElement("h3",copy.taskSummary);
        title.className="sc-task-view__summary-title";
        summary.prepend(title);
        return summary;
      }
      function acceptedRepair(snapshot, from, to) {
        const work = asObject(snapshot.work_unit), handoff = Array.isArray(snapshot.handoffs) ? asObject(snapshot.handoffs.at(-1)) : {};
        const state = normalizedStatus(snapshot.state), repairState = from === "qa" ? ["qa_failed", "qa_conditional"].includes(handoff.state) && (state === handoff.state || (state === "needs_revalidation" && snapshot.resume_state === "dev_in_progress")) : state === "cr_blocked" && handoff.state === "cr_blocked";
        return repairState &&
          typeof work.work_unit_id === "string" && work.work_unit_id.trim() !== "" && handoff.work_unit_id === work.work_unit_id &&
          typeof work.reference_version === "string" && work.reference_version.trim() !== "" && handoff.reference_version === work.reference_version &&
          handoff.from === from && handoff.to === to && handoff.handoff_result === "accepted" &&
          Array.isArray(handoff.files) && handoff.files.length > 0 && handoff.files.every(file => filePath(file)) &&
          typeof handoff.decision === "string" && handoff.decision.trim() !== "" && typeof handoff.next_action === "string" && handoff.next_action.trim() !== "";
      }
      function resolveActiveRole(details,state,selectedRoles,input={}) {
        if (stoppedStates.has(normalizedStatus(state))) return null;
        const active=selectedRoles.filter(role=>asObject(details[role]).status==="running");
        if (active.length!==1) return null;
        const repair=active[0]==="qa"&&asObject(details.cr).status==="blocked"&&asObject(details.cr).blocker_type==="test_assets"&&acceptedRepair(input,"cr","qa");
        if (active[0]==="qa"&&(!selectedRoles.includes("cr")||(asObject(details.cr).status!=="passed"&&!repair))) return null;
        const qaRepair=active[0]==="dev"&&selectedRoles.includes("qa")&&asObject(details.qa).status==="blocked"&&acceptedRepair(input,"qa","dev");
        const handoff=Array.isArray(input.handoffs)?asObject(input.handoffs.at(-1)):{},work=asObject(input.work_unit);
        const qaReturn=handoff.from==="qa"&&handoff.to==="dev"&&["qa_failed","qa_conditional"].includes(handoff.state)&&handoff.work_unit_id===work.work_unit_id&&handoff.reference_version===work.reference_version;
        const qaRework=active[0]==="dev"&&(["qa_failed","qa_conditional"].includes(normalizedStatus(state))||(normalizedStatus(state)==="needs_revalidation"&&(asObject(details.qa).status==="blocked"||qaReturn)));
        if (qaRework&&(!qaRepair||!selectedRoles.includes("cr")||!["pending","blocked"].includes(asObject(details.cr).status))) return null;
        for (const role of selectedRoles.slice(0,selectedRoles.indexOf(active[0]))) {
          const prior=asObject(details[role]).status;
          if (prior===undefined||prior===null||prior==="") return null;
          const retry=role==="cr"&&((qaRepair&&["pending","blocked"].includes(prior))||(prior==="blocked"&&(repair||(active[0]==="dev"&&acceptedRepair(input,role,active[0])))));
          if (prior!=="passed"&&!retry) return null;
        }
        return active[0];
      }
      function renderWorkflowMotion(root,selectedRoles,activeRole,state) {
        const frame=root.querySelector("[data-sc-lane-frame]");
        frame.toggleAttribute("hidden",!selectedRoles.length);
        const view=frame.closest(".sc-task-view"),taskState=normalizedStatus(state);
        view.classList.toggle("is-running",!!activeRole&&!finishedStatuses.has(taskState));
        view.classList.toggle("has-waiting-motion",taskState==="needs_user_confirm"||!stoppedStates.has(taskState));
        view.classList.toggle("has-blocked-motion",!["paused","waiting"].includes(taskState)&&!finishedStatuses.has(taskState));
      }
      function renderList(container,value) { const values=asList(value).map(safeText).filter(text=>text.trim()); container.replaceChildren(); if (!values.length) return false; const list=document.createElement("ul"); list.append(...listItems(values)); container.append(list); return true; }
      function detailField(body,label,value) {
        const section=document.createElement("section"),content=document.createElement("div");
        section.className="sc-task-view__detail-field";
        content.className="sc-task-view__detail-content";
        if (!renderList(content,value)) return;
        section.append(textElement("h3",label),content);
        body.append(section);
      }
      const subskillNames={req:["align-with-visuals","grill-with-docs"],dev:["tech-select","refactor-with-goal","bug-fix","bug-cause","guide-debug","optimize"],cr:["review-with-goal"],qa:["test-with-goal","guide-debug"]};
      const stringList=value=>Array.isArray(value)?value.map(optionalText).filter(Boolean):[];
      function selectRoleSubskills(role,value,active) {
        if (!Array.isArray(value)) return [];
        const skills=new Map();
        let running=null;
        for (const input of value) {
          const item=asObject(input),name=optionalText(item.name);
          if (!subskillNames[role].includes(name)) continue;
          if (!["goal","summary","question","result"].some(field=>optionalText(item[field]))&&!stringList(item.evidence).length) continue;
          const skill=skills.get(name)||{name,running:false};
          skills.set(name,skill);
          if (active&&item.status==="running") running=skill;
        }
        if (running) running.running=true;
        return [...skills.values()];
      }
      function previewRoleFor(root) {
        const selected=root.__scSelectedRoles||[];
        const canPreview=role=>selected.includes(role)&&root.__scRoleDetails?.[role]?.status!=="pending";
        if (root.__scSummaryInPreview) return canPreview(root.__scClickedRole)?root.__scClickedRole:null;
        const panel=root.querySelector("[data-sc-role-preview]");
        if (panel.contains(document.activeElement)&&canPreview(root.__scFocusedRole)) return root.__scFocusedRole;
        if (root.__scRoleDetails?.[root.__scHoveredRole]?.status==="pending") return root.__scPreviewRole;
        return [root.__scHoveredRole,root.__scFocusedRole,root.__scResolvedActiveRole,root.__scPreviewRole].find(canPreview)||null;
      }
      function cloneRoleDetail(source) {
        const copy=source.cloneNode(true);
        copy.querySelector("[data-sc-file-activity]")?.remove();
        copy.removeAttribute("data-sc-detail-body");
        copy.classList.remove("is-detail-revealing");
        return copy;
      }
      function filePath(value) {
        const path=optionalText(value),local=path.replaceAll(String.fromCharCode(92),"/");
        const relative=/^[a-z]:[/]$/i.test(local.slice(0,3))?local.slice(3):local;
        const invalid=relative.includes(":")||typeof value==="string"&&/\p{Cc}/u.test(value);
        return path&&!path.startsWith(String.fromCharCode(92))&&!local.startsWith("//")&&!local.endsWith("/")&&!invalid&&!relative.split("/").includes("..")?path:"";
      }
      function displayFilePath(value,projectRoot) {
        const path=filePath(value),local=path.replaceAll(String.fromCharCode(92),"/");
        const base=optionalText(projectRoot).replaceAll(String.fromCharCode(92),"/"),windows=/^[a-z]:[/]/i.test(base);
        if (!(windows||base.startsWith("/")&&!base.startsWith("//"))||!filePath(projectRoot.replace(/[\\/]+$/,"")+"/_")) return path;
        const prefix=base.replace(/[/]+$/,"")+"/";
        const inside=windows?local.toLowerCase().startsWith(prefix.toLowerCase()):local.startsWith(prefix);
        return inside?local.slice(prefix.length):path;
      }
      function setFileSlot(node,value,projectRoot) {
        const display=displayFilePath(value,projectRoot);
        if (node.textContent!==display) { node.textContent=display; node.scrollLeft=0; }
        node.title=value;
      }
      function observeFileActivity(previous,input,activeRole) {
        const raw=asObject(asObject(asObject(input.role_details)[activeRole]).file_activity),current=filePath(raw.current);
        if (!activeRole||stoppedStates.has(normalizedStatus(input.state))||!current) return null;
        const changed=previous?.viewId===input.view_id&&previous.role===activeRole&&previous.current!==current;
        return {viewId:input.view_id,role:activeRole,current,previous:filePath(raw.previous),next:filePath(raw.next),projectRoot:asObject(input.work_unit).project_root,changed,fromCurrent:changed?previous.current:""};
      }
      function renderFileActivity(root,role,changed=false) {
        root.__scFileMotionCleanup?.();
        root.__scFileMotionCleanup=undefined;
        const cleanups=[],activity=root.__scFileActivity;
        for (const strip of root.querySelectorAll("[data-sc-file-activity]")) {
          const owner=strip.closest("[data-sc-role]")?.dataset.scRole||role;
          const visible=!!activity&&activity.role===owner;
          strip.setAttribute("aria-hidden",String(!visible));
          strip.inert=!visible;
          for (const field of ["previous","current","next"]) {
            const node=strip.querySelector(`[data-sc-file-${field}]`),value=visible?activity[field]:"";
            setFileSlot(node,value,activity?.projectRoot);
          }
          if (visible&&changed&&!prefersReducedMotion()&&strip.checkVisibility({visibilityProperty:true})) {
            const oldTrack=strip.querySelector("[data-sc-file-track]"),track=oldTrack.cloneNode(true);
            track.classList.remove("is-file-switching");
            oldTrack.replaceWith(track);
            const previous=track.querySelector("[data-sc-file-previous]");
            setFileSlot(previous,activity.fromCurrent,activity.projectRoot);
            animateOnce(track,"is-file-switching",cleanups,()=>setFileSlot(previous,activity.previous,activity.projectRoot));
          }
        }
        root.__scFileMotionCleanup=()=>cleanups.forEach(cleanup=>cleanup());
      }
      function captureFileReading(root) {
        const node=document.activeElement,activity=root.__scFileActivity;
        if (!activity||!root.contains(node)||!node.matches("[data-sc-file-current]")||!node.checkVisibility({visibilityProperty:true})) return null;
        return {viewId:activity.viewId,role:activity.role,current:activity.current,scrollLeft:node.scrollLeft,inline:!!node.closest("[data-sc-role]")};
      }
      function restoreFileReading(root,reading) {
        const activity=root.__scFileActivity;
        if (!reading) return;
        if (!activity||["viewId","role","current"].some(key=>reading[key]!==activity[key])) {
          if (root.contains(document.activeElement)&&document.activeElement.matches("[data-sc-file-current]")) document.activeElement.blur();
          return;
        }
        const scope=reading.inline?`[data-sc-role="${reading.role}"]`:"[data-sc-role-preview]";
        const node=root.querySelector(`${scope} [data-sc-file-current]`);
        if (!node?.checkVisibility({visibilityProperty:true})||node.closest("[inert]")) return;
        node.focus({preventScroll:true});
        node.scrollLeft=reading.scrollLeft;
      }
      function renderPreviewSize(root,copy) {
        const finished=root.__scSummaryInPreview,role=previewRoleFor(root);
        const roles=finished?(root.__scSelectedRoles||[]).filter(selected=>root.__scRoleDetails?.[selected]?.status!=="pending"):[role].filter(Boolean);
        const copies=roles.map(selected=>root.querySelector(`[data-sc-role="${selected}"] > [data-sc-detail-body]`)).filter(Boolean).map(cloneRoleDetail);
        if (finished) copies.push(taskSummaryNode(root,copy));
        root.querySelector("[data-sc-preview-size]").replaceChildren(...copies);
      }
      function renderRolePreview(root,force=false,preserveFocus=true) {
        const panel=root.querySelector("[data-sc-role-preview]");
        const pendingHover=!root.__scSummaryInPreview&&root.__scRoleDetails?.[root.__scHoveredRole]?.status==="pending"&&!panel.contains(document.activeElement);
        panel.classList.toggle("is-pending-hover",pendingHover);
        const role=previewRoleFor(root);
        root.querySelectorAll("[data-sc-preview-link]").forEach(link=>{ link.hidden=pendingHover||link.closest("[data-sc-role]").dataset.scRole!==role; });
        if (!force&&role===root.__scPreviewRole) return;
        const body=root.querySelector("[data-sc-preview-body]");
        root.__scPreviewRole=role;
        renderPreviewSize(root,copyByLocale[root.lang]);
        renderFileActivity(root,role,force&&root.__scFileActivity?.changed);
        panel.classList.toggle("is-showing-summary",!role&&root.__scSummaryInPreview);
        if (!preserveFocus&&body.contains(document.activeElement)) document.activeElement.blur();
        root.__scRolePreviewMotionCleanup?.();
        root.__scRolePreviewMotionCleanup=undefined;
        if (!role) {
          if (root.__scSummaryInPreview) {
            body.replaceChildren();
            return;
          }
          const empty=document.createElement("p");
          empty.className="sc-task-view__preview-empty";
          empty.append(document.createElement("br"));
          body.replaceChildren(empty);
          return;
        }
        const source=root.querySelector(`[data-sc-role="${role}"] > [data-sc-detail-body]`),preview=cloneRoleDetail(source);
        body.replaceChildren(preview);
        if (force||prefersReducedMotion()||!body.checkVisibility({visibilityProperty:true})) return;
        const cleanups=[];
        animateOnce(body,"is-detail-revealing",cleanups);
        root.__scRolePreviewMotionCleanup=()=>cleanups.forEach(cleanup=>cleanup());
      }
      function bindRolePreview(root) {
        if (root.__scRolePreviewBound) return;
        const lane=root.querySelector("[data-sc-workspace]"),preview=root.querySelector("[data-sc-role-preview]");
        const roleFrom=target=>{ const node=target?.closest?.("[data-sc-role]"); return node&&lane.contains(node)?node.dataset.scRole:preview.contains(target)?root.__scPreviewRole:null; };
        const onPointerOver=event=>{ const role=roleFrom(event.target); if (!role||role===root.__scHoveredRole) return; root.__scHoveredRole=role; renderRolePreview(root); };
        const onPointerOut=event=>{
          const hoveredCard=root.querySelector(`[data-sc-role="${root.__scHoveredRole}"]`);
          const pendingHover=hoveredCard?.classList.contains("is-pending");
          const nextRole=event.relatedTarget?.closest?.("[data-sc-role]");
          if (lane.contains(event.relatedTarget)&&(!pendingHover||nextRole)) return;
          root.__scHoveredRole=null;
          renderRolePreview(root);
        };
        const clearPendingRoleSwitch=()=>{
          const pending=root.__scPendingRoleSwitch;
          if (!pending) return;
          document.removeEventListener("pointerup",onPointerEnd,true);
          document.removeEventListener("pointercancel",onPointerEnd,true);
          root.__scPendingRoleSwitch=null;
        };
        const onPointerDown=event=>{
          if (!event.isPrimary||event.button!==0) return;
          clearPendingRoleSwitch();
          if (!root.__scSummaryInPreview||!root.__scClickedRole) return;
          const target=event.target?.closest?.("[data-sc-role]"),focusedRole=roleFrom(document.activeElement);
          if (!target||!lane.contains(target)||target.classList.contains("is-pending")||target.dataset.scRole===root.__scClickedRole||focusedRole!==root.__scClickedRole) return;
          root.__scPendingRoleSwitch={from:root.__scClickedRole,to:target.dataset.scRole,pointerId:event.pointerId};
          document.addEventListener("pointerup",onPointerEnd,true);
          document.addEventListener("pointercancel",onPointerEnd,true);
        };
        const onPointerEnd=event=>{
          const pending=root.__scPendingRoleSwitch;
          if (!pending||pending.pointerId!==event.pointerId) return;
          requestAnimationFrame(()=>{
            if (root.__scPendingRoleSwitch!==pending) return;
            clearPendingRoleSwitch();
            if (root.__scClickedRole!==pending.from) return;
            root.__scClickedRole=null;
            root.querySelectorAll("details[data-sc-role]").forEach(node=>node.classList.remove("is-click-selected"));
            renderRolePreview(root);
          });
        };
        root.__scClearPendingRoleSwitch=clearPendingRoleSwitch;
        const onFocusIn=event=>{ const role=roleFrom(event.target); if (!role||role===root.__scFocusedRole) return; root.__scFocusedRole=role; renderRolePreview(root); };
        const onFocusOut=event=>{ const from=roleFrom(event.target),to=roleFrom(event.relatedTarget),card=event.target.closest?.("[data-sc-role]"),pending=root.__scPendingRoleSwitch,pointerSwitch=pending?.from===from&&pending.to===to; if (!from||card?.contains(event.relatedTarget)) return; if (from===to&&!(card&&root.__scSummaryInPreview&&root.__scClickedRole===from)) return; root.__scFocusedRole=to; if (root.__scSummaryInPreview&&root.__scClickedRole===from&&!pointerSwitch) root.__scClickedRole=null; renderRolePreview(root); };
        const onKeyDown=event=>{
          const card=event.target.closest?.("[data-sc-role]"),summary=card?.querySelector(":scope > summary");
          if (event.target===summary&&card.classList.contains("is-pending")&&event.key==="ArrowRight") {
            event.preventDefault();
            return;
          }
          if (event.target===summary&&root.__scSummaryInPreview) {
            if (event.key==="ArrowRight") {
              event.preventDefault();
              if (root.__scClickedRole!==card.dataset.scRole) summary.click();
            }
            return;
          }
          if (!preview.checkVisibility({visibilityProperty:true})||!root.querySelector("[data-sc-preview-body]").checkVisibility({visibilityProperty:true})) return;
          const controls=()=>[...preview.querySelectorAll("summary,button,a[href],input,select,textarea,[tabindex]")].filter(node=>node.tabIndex>=0&&node.checkVisibility({visibilityProperty:true}));
          if (event.target===summary&&(event.key==="ArrowRight"||(event.key==="Tab"&&!event.shiftKey))) {
            root.__scHoveredRole=null;
            root.__scFocusedRole=card.dataset.scRole;
            renderRolePreview(root);
            const target=controls()[0]||(event.key==="ArrowRight"?root.querySelector("[data-sc-preview-body]"):null);
            if (target) { event.preventDefault(); target.focus(); }
            return;
          }
          if (!preview.contains(event.target)) return;
          const focusable=controls(),first=focusable[0]||root.querySelector("[data-sc-preview-body]"),owner=root.querySelector(`[data-sc-role="${root.__scPreviewRole}"] > summary`);
          if (event.key==="Escape"||(event.key==="Tab"&&event.shiftKey&&event.target===first)) {
            event.preventDefault();
            owner?.focus();
          } else if (event.key==="Tab"&&!event.shiftKey&&event.target===focusable.at(-1)) {
            const next=root.__scSelectedRoles.slice(root.__scSelectedRoles.indexOf(root.__scPreviewRole)+1).find(role=>!root.querySelector(`[data-sc-role="${role}"]`).classList.contains("is-pending")),target=next?root.querySelector(`[data-sc-role="${next}"] > summary`):null;
            if (target) { event.preventDefault(); target.focus(); }
          }
        };
        const listeners=[
          ["pointerover",onPointerOver],["pointerout",onPointerOut],["pointerdown",onPointerDown],
          ["focusin",onFocusIn],["focusout",onFocusOut],
          ["keydown",onKeyDown]
        ];
        listeners.forEach(args=>lane.addEventListener(...args));
        root.__scRolePreviewBound=true;
        root.__scRolePreviewCleanup=()=>{
          listeners.forEach(args=>lane.removeEventListener(...args));
          clearPendingRoleSwitch();
          root.__scClearPendingRoleSwitch=null;
          root.__scRolePreviewBound=false;
        };
      }
      function roleEmoji(role,detail) {
        switch (detail.status) {
          case "running": return {symbol:"🔥",motion:""};
          case "passed": return {symbol:"🎉",motion:"is-celebrating"};
          case "pending":
          case "needs_user_confirm": return {symbol:"⌛",motion:"is-awaiting-user"};
          case "blocked": return ["cr","qa"].includes(role)&&detail.blocker_type==="bug"?{symbol:"🐞",motion:"is-blocked-bug"}:{symbol:"👻",motion:"is-blocked-ghost"};
          default: return {symbol:"🛠️",motion:""};
        }
      }
      function roleNode(role,detail,activeRole,openRole,locale,copy) {
        const node=document.createElement("details"),summary=document.createElement("summary"),name=document.createElement("span"),status=document.createElement("span"),body=document.createElement("div");
        const active=role===activeRole,state=roleStatus(detail.status,locale);
        node.className=`sc-task-view__node${active?" is-active":""}`;
        node.classList.toggle("is-pending",detail.status==="pending");
        node.open=role===openRole;
        node.dataset.scRole=role;
        if (active) node.setAttribute("aria-current","step");
        name.className="sc-task-view__role-name";
        name.append(textElement("span",roleLabels[role]));
        const decoration=roleEmoji(role,detail);
        const emoji=textElement("span",decoration.symbol);
        emoji.className="sc-task-view__role-emoji"+(decoration.motion?" "+decoration.motion:"");
        emoji.setAttribute("aria-hidden","true");
        const emojiBadge=document.createElement("span");
        emojiBadge.className="sc-task-view__role-emoji-badge";
        emojiBadge.append(emoji);
        name.append(emojiBadge);
        summary.setAttribute("aria-keyshortcuts","ArrowRight");
        summary.title=copy.detailShortcut;
        if (detail.status==="pending") {
          summary.setAttribute("aria-disabled","true");
          summary.tabIndex=-1;
        }
        status.className=`sc-task-view__role-state sc-task-view__state--${state.tone}`;
        status.textContent=state.label;
        status.classList.toggle("is-status-running",active);
        const link=document.createElement("span");
        link.className="sc-task-view__preview-link";
        link.dataset.scPreviewLink="";
        link.setAttribute("aria-hidden","true");
        link.hidden=true;
        const progress=document.createElement("span");
        progress.className="sc-task-view__role-progress";
        progress.append(status);
        if (detail.status==="passed") {
          const elapsed=textElement("span",copy.roleElapsed),value=document.createElement("span");
          elapsed.className="sc-task-view__role-elapsed";
          setElapsed(value,asObject(detail.metrics).elapsed_ms,copy);
          elapsed.append(value);
          progress.append(elapsed);
        }
        const skills=detail.status==="pending"?[]:selectRoleSubskills(role,detail.subskills,active);
        for (const selectedSkill of skills.length?skills:[null]) {
          const skill=document.createElement("span");
          skill.className="sc-task-view__role-subskill";
          skill.title=skill.textContent=selectedSkill?.name||"";
          skill.classList.toggle("is-status-running",selectedSkill?.running===true);
          progress.append(skill);
        }
        summary.append(name,progress,link);
        node.append(summary);
        body.className="sc-task-view__detail";
        body.dataset.scDetailBody="";
        if (detail.status==="pending") { node.append(body); return node; }
        detailField(body,copy.summary,detail.summary);
        detailField(body,copy.evidence,detail.evidence);
        detailField(body,copy.risks,detail.risks);
        node.append(body);
        return node;
      }
      function handoffFiles(input,from,to) {
        const work=asObject(input.work_unit),unit=optionalText(work.work_unit_id),version=optionalText(work.reference_version);
        if (!unit||!Array.isArray(input.handoffs)||finishedStatuses.has(normalizedStatus(input.state))||asObject(asObject(input.role_details)[from]).status==="pending") return [];
        const latest=input.handoffs.findLast(value=>{
          const item=asObject(value);
          return item.work_unit_id===unit&&(item.from===from&&item.to===to||item.from===to&&item.to===from);
        });
        if (latest?.from!==from||latest.to!==to||latest.handoff_result!=="accepted"||!Array.isArray(latest.files)) return [];
        if (version&&optionalText(latest.reference_version)&&latest.reference_version!==work.reference_version) return [];
        return [...new Set(latest.files.map(filePath).filter(Boolean))];
      }
      function renderHandoffFiles(connector,files,copy) {
        if (!files.length) { connector.setAttribute("aria-hidden","true"); return; }
        connector.classList.add("has-files");
        connector.setAttribute("role","group");
        connector.setAttribute("aria-label",copy.handoffFiles(roleLabels[connector.dataset.scConnectorFrom],roleLabels[connector.dataset.scConnectorTo]));
        const labels=document.createElement("span");
        labels.className="sc-task-view__connector-files";
        files.forEach(path=>{
          const label=textElement("span",path.replaceAll(String.fromCharCode(92),"/").split("/").at(-1));
          label.className="sc-task-view__connector-file";
          label.title=path;
          labels.append(label);
        });
        connector.append(labels);
      }
      function renderRoles(root,details,activeRole,openRole,selectedRoles,preserveFocus,input) {
        const box=root.querySelector("[data-sc-roles]"),fragment=document.createDocumentFragment();
        const locale=root.lang,copy=copyByLocale[locale];
        const focused=preserveFocus&&box.contains(document.activeElement)?document.activeElement:null;
        const focusedRole=focused?.closest("[data-sc-role]")?.dataset.scRole;
        if (!preserveFocus||!selectedRoles.includes(root.__scHoveredRole)) root.__scHoveredRole=null;
        if (!preserveFocus||!selectedRoles.includes(root.__scFocusedRole)||box.contains(document.activeElement)) root.__scFocusedRole=null;
        if (!preserveFocus||!selectedRoles.includes(root.__scClickedRole)) root.__scClickedRole=null;
        box.setAttribute("aria-label",copy.roleSequence(selectedRoles.map(role=>roleLabels[role])));
        selectedRoles.forEach((role,index)=>{
          if (index) { const connector=document.createElement("span"); connector.className="sc-task-view__connector"; connector.dataset.scConnectorFrom=selectedRoles[index-1]; connector.dataset.scConnectorTo=role; renderHandoffFiles(connector,handoffFiles(input,selectedRoles[index-1],role),copy); fragment.append(connector); }
          const node=roleNode(role,asObject(details[role]),activeRole,openRole,locale,copy);
          node.classList.toggle("is-click-selected",role===root.__scClickedRole);
          fragment.append(node);
        });
        box.replaceChildren(fragment);
        if (!focused?.matches("summary")) return;
        const target=box.querySelector(`[data-sc-role="${focusedRole}"] > summary`);
        if (target?.checkVisibility({visibilityProperty:true})) target.focus({preventScroll:true});
      }
      function enforceSingleOpen(root) { root.__scAccordionCleanup?.(); const onToggle=event=>{ const opened=event.target; if (!opened.matches?.("details[data-sc-role]")||!opened.open) return; root.querySelectorAll("details[data-sc-role][open]").forEach(node=>{ if (node!==opened) node.open=false; }); }; root.addEventListener("toggle",onToggle,true); root.__scAccordionCleanup=()=>root.removeEventListener("toggle",onToggle,true); }
      const prefersReducedMotion=()=>matchMedia("(prefers-reduced-motion:reduce)").matches;
      function bindRoleRipple(root) {
        root.__scRoleRippleMotionCleanup?.();
        if (root.__scRoleRippleBound) return;
        const onClick=event=>{
          const summary=event.target.closest?.("details[data-sc-role] > summary");
          if (!summary||!root.contains(summary)) return;
          if (summary.parentElement.classList.contains("is-pending")) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          const role=summary.parentElement.dataset.scRole;
          if (root.__scPendingRoleSwitch?.to===role) root.__scClearPendingRoleSwitch?.();
          root.__scClickedRole=root.__scSummaryInPreview&&root.__scClickedRole===role?null:role;
          root.querySelectorAll("details[data-sc-role]").forEach(node=>node.classList.toggle("is-click-selected",node.dataset.scRole===root.__scClickedRole));
          renderRolePreview(root);
          root.__scRoleRippleMotionCleanup?.();
          if (prefersReducedMotion()) return;
          const bounds=summary.getBoundingClientRect();
          const x=event.detail===0?bounds.width/2:Math.max(0,Math.min(bounds.width,event.clientX-bounds.left));
          const y=event.detail===0?bounds.height/2:Math.max(0,Math.min(bounds.height,event.clientY-bounds.top));
          const diameter=2*Math.hypot(Math.max(x,bounds.width-x),Math.max(y,bounds.height-y));
          const clip=document.createElement("span"),ripple=document.createElement("span");
          clip.className="sc-task-view__role-ripple-clip";
          clip.setAttribute("aria-hidden","true");
          ripple.className="sc-task-view__role-ripple";
          Object.assign(ripple.style,{left:`${x}px`,top:`${y}px`,width:`${diameter}px`,height:`${diameter}px`});
          const cleanup=()=>{
            ripple.removeEventListener("animationend",finish);
            ripple.removeEventListener("animationcancel",finish);
            clip.remove();
            if (root.__scRoleRippleMotionCleanup===cleanup) root.__scRoleRippleMotionCleanup=undefined;
          };
          const finish=event=>{ if (event.target===ripple) cleanup(); };
          ripple.addEventListener("animationend",finish);
          ripple.addEventListener("animationcancel",finish);
          root.__scRoleRippleMotionCleanup=cleanup;
          clip.append(ripple);
          summary.append(clip);
        };
        root.addEventListener("click",onClick);
        root.__scRoleRippleBound=true;
        root.__scRoleRippleCleanup=()=>{ root.removeEventListener("click",onClick); root.__scRoleRippleMotionCleanup?.(); root.__scRoleRippleBound=false; };
      }
      function bindDetailReveal(root) {
        root.__scDetailRevealCleanup?.();
        const selector="details[data-sc-role]",openStates=new WeakMap(),pending=new Map();
        root.querySelectorAll(selector).forEach(details=>openStates.set(details,details.open));
        const onToggle=event=>{
          const details=event.target;
          if (!details.matches?.(selector)) return;
          const wasOpen=openStates.get(details);
          openStates.set(details,details.open);
          const body=details.querySelector(":scope > [data-sc-detail-body]");
          if (!body) return;
          pending.get(body)?.forEach(cleanup=>cleanup());
          if (!details.open) [...pending].forEach(([target,cleanups])=>{ if (details.contains(target)) cleanups.forEach(cleanup=>cleanup()); });
          if (!details.open||wasOpen||prefersReducedMotion()||!details.checkVisibility({visibilityProperty:true})) return;
          const cleanups=[];
          animateOnce(body,"is-detail-revealing",cleanups,()=>pending.delete(body));
          pending.set(body,cleanups);
        };
        root.addEventListener("toggle",onToggle,true);
        root.__scDetailRevealCleanup=()=>{ root.removeEventListener("toggle",onToggle,true); [...pending.values()].forEach(cleanups=>cleanups.forEach(cleanup=>cleanup())); };
      }
      function animateOnce(node,className,cleanups,onFinish) { if (!node) return; node.classList.remove(className); void node.offsetWidth; node.classList.add(className); const finish=event=>{ if (event&&event.target!==node) return; node.classList.remove(className); node.removeEventListener("animationend",finish); node.removeEventListener("animationcancel",finish); onFinish?.(); }; node.addEventListener("animationend",finish); node.addEventListener("animationcancel",finish); cleanups.push(finish); }
      function observeHandoff(previous,input,selectedRoles,activeRole=resolveActiveRole(asObject(input.role_details),input.state,selectedRoles,input)) {
        const viewId=optionalText(input.view_id),sameView=!!viewId&&previous?.viewId===viewId;
        const seen=new Set(sameView?previous.seen:[]),records=Array.isArray(input.handoffs)?input.handoffs.map(value=>{
          const item=asObject(value);
          return {id:optionalText(item.handoff_id),from:optionalText(item.from),to:optionalText(item.to),hasUnit:Object.hasOwn(item,"work_unit_id"),unit:optionalText(item.work_unit_id),result:optionalText(item.handoff_result)};
        }):null;
        const before=sameView?previous.records:null,candidate=records?.at(-1);
        const unchanged=(first,second)=>first.id===second.id&&first.from===second.from&&first.to===second.to&&first.hasUnit===second.hasUnit&&first.unit===second.unit&&first.result===second.result;
        const appended=before&&records&&records.length===before.length+1&&before.every((item,index)=>unchanged(item,records[index]));
        const accepted=before&&records&&records.length===before.length&&candidate?.result==="accepted"&&before.at(-1)?.result==="pending"&&before.every((item,index)=>unchanged(index===records.length-1?{...item,result:"accepted"}:item,records[index]));
        const ids=records?.map(item=>item.id).filter(Boolean)||[],unique=new Set(ids).size===ids.length;
        const fromIndex=selectedRoles.indexOf(candidate?.from),toIndex=selectedRoles.indexOf(candidate?.to);
        const valid=unique&&candidate?.id&&!seen.has(candidate.id)&&candidate.result==="accepted"&&fromIndex>=0&&toIndex>=0&&Math.abs(fromIndex-toIndex)===1&&(!candidate.hasUnit||(candidate.unit&&candidate.unit===optionalText(asObject(input.work_unit).work_unit_id)));
        const event=(appended||accepted)&&valid&&activeRole===candidate.to?candidate:null;
        records?.forEach(item=>{ if (item.id&&item.result==="accepted") seen.add(item.id); });
        // A restored or rewritten history becomes a baseline, never a replay queue.
        return {viewId,records,seen,event};
      }
      function animateHandoff(root,event) {
        root.__scHandoffMotionCleanup?.();
        root.__scHandoffMotionCleanup=undefined;
        if (!event||prefersReducedMotion()) return;
        const connectors=[...root.querySelectorAll("[data-sc-connector-from]")],connector=connectors.find(node=>node.dataset.scConnectorFrom===event.from&&node.dataset.scConnectorTo===event.to)||connectors.find(node=>node.dataset.scConnectorFrom===event.to&&node.dataset.scConnectorTo===event.from);
        if (!connector) return;
        const cleanups=[],reverse=connector.dataset.scConnectorFrom!==event.from;
        connector.classList.toggle("is-handoff-reverse",reverse);
        animateOnce(connector,"is-handoff-flow",cleanups,()=>connector.classList.remove("is-handoff-reverse"));
        animateOnce(root.querySelector(`[data-sc-role="${event.to}"]`),"is-handoff-receiving",cleanups);
        root.__scHandoffMotionCleanup=()=>cleanups.forEach(cleanup=>cleanup());
      }
      function bindAnimationControls(root) { if (root.__scAnimationButtonBound) return; const button=root.querySelector("[data-sc-play-animation]"); if (!button) return; const onClick=()=>{ if (!root.__scDebugMode) return; root.__scManualMotionCleanup?.(); root.__scManualMotionCleanup=undefined; if (prefersReducedMotion()) return; const cleanups=[]; animateOnce(root.querySelector("details.is-active"),"is-manual-replay",cleanups); root.__scManualMotionCleanup=()=>cleanups.forEach(cleanup=>cleanup()); }; button.addEventListener("click",onClick); root.__scAnimationButtonBound=true; root.__scAnimationButtonCleanup=()=>button.removeEventListener("click",onClick); }
      window.renderSurveyCorpsTaskView=(root,snapshot,options)=>{
        if (!(root instanceof Element)) throw new TypeError("root must be a DOM element");
        const locale=resolveLocale(asObject(options).systemLocale),copy=copyByLocale[locale];
        const view=root.matches(".sc-task-view")?root:root.querySelector(".sc-task-view");
        localizeView(root,view,locale,copy);
        const input=asObject(snapshot),work=asObject(input.work_unit),details=asObject(input.role_details),state=input.state;
        const fileReading=captureFileReading(root);
        const selectedRoles=[...new Set(asList(work.roles).filter(value=>typeof value==="string").map(value=>value.trim().toLowerCase()).filter(value=>roles.includes(value)))];
        const activeRole=resolveActiveRole(details,state,selectedRoles,input),userOpenRole=root.querySelector("details[data-sc-role][open]")?.dataset.scRole;
        const sameView=root.__scViewId===input.view_id,openRole=sameView&&root.__scResolvedActiveRole===activeRole&&(userOpenRole===undefined||selectedRoles.includes(userOpenRole))?userOpenRole:activeRole;
        const values={target:work.target,task_type:work.task_type,role_selection_reason:work.role_selection_reason};
        Object.entries(values).forEach(([name,value])=>root.querySelectorAll(`[data-sc-field="${name}"]`).forEach(node=>{ node.textContent=safeText(value); node.classList.toggle("sc-task-view__placeholder",missing(value)); }));
        const status=root.querySelector('[data-sc-field="state"]');
        const taskState=taskStatus(input,locale,selectedRoles,activeRole),stateLabel=taskState.phase;
        if (status) {
          status.textContent=taskState.label;
          status.className=`sc-task-view__status ${stateClass(state)}`;
          status.toggleAttribute("data-sc-mode",taskState.mode);
        }
        renderGitInfo(root,work);
        renderProjectMcps(root,work);
        renderRootMetadata(root,work,selectedRoles,copy);
        root.__scSelectedRoles=selectedRoles;
        root.__scRoleDetails=details;
        const summaryInPreview=isExecutionFinished(work,state,selectedRoles,details);
        if (root.__scSummaryInPreview!==summaryInPreview) root.__scClickedRole=null;
        root.__scSummaryInPreview=summaryInPreview;
        renderTaskMetrics(root,work,state,copy);
        renderTaskTelemetry(root,work,locale,copy);
        root.__scDebugMode=asObject(options).debug===true;
        const playButton=root.querySelector("[data-sc-play-animation]");
        if (playButton) playButton.hidden=!root.__scDebugMode;
        if (!root.__scDebugMode) { root.__scManualMotionCleanup?.(); root.__scManualMotionCleanup=undefined; }
        root.__scFileActivity=observeFileActivity(root.__scFileActivity,input,activeRole);
        root.__scResolvedActiveRole=activeRole;
        renderWorkflowMotion(root,selectedRoles,activeRole,state);
        const executionFinished=work.execution_finished===true;
        root.__scConclusionFallback=executionFinished&&!finishedStatuses.has(normalizedStatus(state))?copy.incomplete(stateLabel):copy.conclusion(stateLabel);
        view.classList.toggle("is-finished",root.__scSummaryInPreview);
        root.querySelector("[data-sc-preview-summary]").replaceChildren(...(root.__scSummaryInPreview?[taskSummaryNode(root,copy)]:[]));
        bindRolePreview(root);
        bindRoleRipple(root);
        renderRoles(root,details,activeRole,openRole,selectedRoles,sameView,input);
        const fileBody=activeRole&&root.querySelector(`[data-sc-role="${activeRole}"] > [data-sc-detail-body]`);
        if (fileBody) {
          const inline=root.querySelector("[data-sc-role-preview] > [data-sc-file-activity]").cloneNode(true);
          inline.querySelector("[data-sc-file-track]").classList.remove("is-file-switching");
          fileBody.prepend(inline);
        }
        renderRolePreview(root,true,sameView);
        restoreFileReading(root,fileReading);
        const observation=observeHandoff(root.__scHandoffObservation,input,selectedRoles,activeRole);
        root.__scHandoffObservation=observation;
        animateHandoff(root,observation.event);
        root.__scViewId=input.view_id;
        enforceSingleOpen(root);
        bindDetailReveal(root);
        bindAnimationControls(root);
      };
    })();
