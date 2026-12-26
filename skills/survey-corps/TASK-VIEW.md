# SC 任务视图

本文件说明显式启动 sc 时如何提交任务快照。任务状态和角色执行协议以 [SKILL.md](SKILL.md) 及 [WORKFLOW-PROTOCOL.md](WORKFLOW-PROTOCOL.md) 为准；字段结构以 [snapshot.schema.json](mcp-app/snapshot.schema.json) 为准，阶段转换以 [workflow-state-machine.js](mcp-app/workflow-state-machine.js) 为准。

## 快照更新

首次构建快照前读取操作系统显示语言（Windows: (Get-UICulture).Name）；只接受 zh-CN、zh-Hans-CN、en、en-US、en-GB。无法读取或不受支持时停止。标题、摘要、风险等生成正文使用该语言；固定文案、代码、路径及证据原文保持原样。

每次调用提交完整的当前权威快照。摘要只写结论，证据只写定位；不复制源码、日志或历史快照。仅输出工具返回的 result.content 文本，不输出完整快照或 result。工具报错、未返回完整快照或工作单元/基线不匹配时停止交接。

每个 functions.exec 会话从当前已加载的同版本 Skill 目录读取 mcp-app/snapshot-update.js 和 snapshot-validator.js，目录必须明确由该 Skill 的位置给出，不从工作单元或其他路径推测。把 helper 源码保存到 store("sc-update")，验证器加载后传给 helper；在同一次会话只读一次。所有调用串行；同一编排动作的变更可合并，角色启动、交接或实际文件切换不得与其他动作合并。

```javascript
const helperDirectory = "<当前已加载的 survey-corps Skill 所在 mcp-app 绝对路径>";
const source = await tools.exec_command({ cmd: "Get-Content -Raw -Encoding UTF8 .\\snapshot-update.js", workdir: helperDirectory, login: false, max_output_tokens: 8192 });
if (source.exit_code !== 0) throw new Error("无法读取当前 Skill 的 snapshot-update.js；停止更新。");
const validatorSource = await tools.exec_command({ cmd: "Get-Content -Raw -Encoding UTF8 .\\snapshot-validator.js", workdir: helperDirectory, login: false, max_output_tokens: 32768 });
if (validatorSource.exit_code !== 0) throw new Error("无法读取当前快照校验器；停止更新。");
eval(validatorSource.output);
const validateSnapshot = globalThis.SurveyCorpsSnapshotValidator;
if (typeof validateSnapshot !== "function") throw new Error("当前快照校验器不可用；停止更新。");
store("sc-update", source.output);
const update = eval(load("sc-update"));
await update("sc-task-view:<work_unit_id>", change, completeAuthoritativeSnapshot, validateSnapshot);
```

helper 仅从明确提供的绝对 work_unit.project_root 读取 Git；未提供时保留调用方给出的 work_unit.git。helper 不执行遥测命令，提交前移除旧快照中的 `work_unit.telemetry`。不要手填遥测或会话 ID。

## 快照最小结构

下例展示首个、待处理需求工作单元的最小有效快照；结构以 schema 为准，运行时状态约束以状态机为准：

```yaml
view_id: "sc-task-view:unit-1"
state: planned
work_unit:
  work_unit_id: unit-1
  target: 确认需求范围
  task_type: 需求澄清
  roles: [req]
  reference_version: req-v1
role_details:
  req:
    status: pending
```

每个已选角色在 role_details 中都须有合法状态：pending、running、passed、blocked 或 needs_user_confirm。编排者显式维护 state；handoffs 仅作为权威交接记录。暂停、等待用户、全局 blocked 或结束时，同一快照停止所有运行角色。cr_blocked、qa_failed 和 qa_conditional 是[限定返修](WORKFLOW-PROTOCOL.md#返修)阶段，允许获授权的返修角色 running。首次快照的顶层 state 为暂停、等待、全局 blocked、needs_user_confirm 或 needs_revision 时须给出 resume_state，已有会话按原阶段恢复；handoff_result=needs_revision 不改任务 state 或角色 status，也不要求 resume_state。

可选字段按需提供，不填空值。每轮结束前停止运行角色，填写 work_unit.summary、verified_scope、unverified_scope 及 execution_finished=true；该标记仅表示本轮收尾，不代表工作流通过，恢复前清除。

项目名、项目根目录及已启用的项目 MCP 必须由编排者明确提供；不得猜测名称、搜索本机配置或填写未验证的工具。project_mcps 仅列当前项目已初始化且本会话可用的 MCP 名称。若明确提供 project_root，它必须是本地绝对路径；Git 或操作文件路径不符合 helper/schema 约束时停止快照更新。

### 操作文件

`role_details.<role>.file_activity={previous?,current,next?}` 只记录真实操作。subagent 在开始或切换文件前报告；同文件不重复上报，操作结束后移除整个 file_activity，next 只填已确定路径。只接受本地绝对路径，拒绝 UNC、URL、控制字符和 `..` 段；指定 project_root 时不得越出项目根。不扫描文件时间或从摘要推断。

### 计时与遥测

只认角色自身显式 status=running 的时段；服务端累计每个角色用时及其并集作为任务用时，视图不计时或推算。等待、暂停、全局阻断及结束会停止计时；首次快照可提供实测基线，后续值不覆盖服务端记录。

服务端只在内存保留最多 128 个 view，重启后重新建立基线。从插件 0.1.5 起，每次有效更新时服务端用宿主提供的 `params._meta.threadId` 定位当前主会话。它只读访问本地 `CODEX_HOME`（默认 `~/.codex`）下的会话记录和 `logs_2.sqlite`，不轮询、不联网。缺少有效标识、无法唯一确认主会话或找不到可用观测时，隐藏相应指标，不阻断快照更新。不要用项目路径、最近会话或进程的 `CODEX_THREAD_ID` 推断归属。

只采用过去 60 分钟内的观测；上下文输入量与窗口取自同一条记录，压缩后待新观测恢复。网络图标反映最近最多 10 次已完成请求的重试情况，不代表实时网速。请求日志不可用时仍可展示上下文。结果仅通过 `result._meta["survey-corps/telemetry"]` 传给视图，不在 `content` 或 `structuredContent.snapshot` 中返回遥测，不输出会话标识、请求内容或原始日志。旧版内联遥测仍校验，但新服务不使用或回传它。

## 实现定位

渲染位于 [sc-task-view.js](mcp-app/assets/sc-task-view.js)，宿主消息桥位于 [sc-task-view-host.js](mcp-app/assets/sc-task-view-host.js)；HTML 只保留结构和样式。[task-view-template.js](mcp-app/task-view-template.js) 将资源嵌入模板，由 server.js 返回 MCP App。错误和字段可选性以 schema、状态机和 [任务视图测试](mcp-app/test-ui-contract.js) 为准。

| 展示能力 | JS 入口 | 回归检查（mcp-app 下） |
| --- | --- | --- |
| MCP App 初始化、结果接收与错误显隐 | sc-task-view-host.js | test-app-bridge-contract.js、test-cr-contract.js |
| 本地化、工作模式和阶段文案 | resolveLocale、taskStatus、modeStage | test-role-phase.js、test-role-phase-behavior.js、test-ui-contract.js |
| 活动角色、角色顺序、展开与焦点 | resolveActiveRole、renderRoles、enforceSingleOpen | test-ui-contract.js、test-ui-behavior.js |
| 详情、结束总结和键盘选择 | isExecutionFinished、taskSummaryNode、bindRolePreview | test-task-conclusion.js、test-ui-behavior.js、test-pointer-exit-behavior.js |
| 耗时、Git、项目 MCP 和遥测 | renderTaskMetrics、renderGitInfo、renderProjectMcps、renderTaskTelemetry | test-elapsed-visibility.js、test-ui-contract.js、test-ui-behavior.js |
| 操作文件、交接标签和动效 | observeFileActivity、handoffFiles、observeHandoff、renderWorkflowMotion、roleEmoji | test-handoff-motion.js、test-handoff-motion-behavior.js、test-motion-contract.js |

## 职责边界

视图从快照和当次工具结果中的遥测派生界面，不授予角色权限，也不改变状态、交接、计时或完成门禁。缺少可选字段时隐藏相应展示；字段非法、快照无效或工具报错时显示错误并隐藏整个旧视图，不推断、不回退或恢复旧数据。

前端视图不读取本机配置，不采集文件活动、Git 或会话日志，也不渲染状态机、resume_state、逻辑 ID、项目名或完整交接记录。快照文本使用 textContent。宿主打开面板和实际视觉兼容性须在对应客户端验证。

插件注册见根目录 [README.md](../../README.md#任务视图插件的注册与更新)。
