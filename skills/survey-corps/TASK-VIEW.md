# SC 任务视图

任务视图的渲染实现位于 [sc-task-view.js](mcp-app/assets/sc-task-view.js)，宿主消息桥位于 [sc-task-view-host.js](mcp-app/assets/sc-task-view-host.js)。[sc-task-view.html](mcp-app/assets/sc-task-view.html) 只保留页面结构、CSS、响应式布局及动效样式。[task-view-template.js](mcp-app/task-view-template.js) 将渲染和宿主 JS 嵌入模板，供 [server.js](mcp-app/server.js) 返回 MCP App resource，宿主无需加载相对脚本 URL。状态栏始终显示“工作模式 · 阶段”。缺少或不支持 `work_unit.task_type` 时拒绝快照。每个选中角色都必须在快照中有详情对象和合法 `status`。可选字段缺失时隐藏对应展示；已提供字段类型或结构非法、工具调用报错或快照无效时，显示错误并隐藏整个旧视图，不推断数据、不使用默认回退、不恢复旧快照或生成替代内容。未结束任务的详情只在角色被悬停、聚焦或点选时显示；点选可固定预览，再次点选该角色可解除固定，角色卡不会因活动状态自动展开。用户选择的展开状态仅在同一视图且角色仍存在时保留。遥测只读取当前快照，不读取浏览器在线状态或上次渲染缓存。文件活动只接受系统绝对路径；指定 `project_root` 后，根目录外的绝对操作路径会被拒绝。系统语言只接受明确支持的 `zh-CN`、`zh-Hans-CN`、`en`、`en-US` 和 `en-GB`。调整展示行为时直接修改 JS 并运行对应回归检查。

## 实现定位

| 展示能力 | JS 入口 | 回归检查（mcp-app 下） |
| --- | --- | --- |
| MCP App 初始化、结果接收与错误显隐 | `sc-task-view-host.js` | `test-app-bridge-contract.js`、`test-cr-contract.js` |
| 本地化、工作模式和阶段文案 | `resolveLocale`、`taskStatus`、`modeStage` | `test-role-phase.js`、`test-role-phase-behavior.js`、`test-ui-contract.js` |
| 活动角色、角色顺序、展开与焦点 | `resolveActiveRole`、`renderRoles`、`enforceSingleOpen` | `test-ui-contract.js`、`test-ui-behavior.js` |
| 详情、结束总结和键盘选择 | `isExecutionFinished`、`taskSummaryNode`、`bindRolePreview` | `test-task-conclusion.js`、`test-ui-behavior.js`、`test-pointer-exit-behavior.js` |
| 耗时、Git、项目 MCP 和遥测 | `renderTaskMetrics`、`renderGitInfo`、`renderProjectMcps`、`renderTaskTelemetry` | `test-elapsed-visibility.js`、`test-ui-contract.js`、`test-ui-behavior.js` |
| 操作文件、交接标签和动效 | `observeFileActivity`、`handoffFiles`、`observeHandoff`、`renderWorkflowMotion`、`roleEmoji` | `test-handoff-motion.js`、`test-handoff-motion-behavior.js`、`test-motion-contract.js` |

## 职责边界

视图只从输入快照派生界面，不授予角色权限，不改写权威状态、交接、计时或完成门禁。协议、字段来源及快照更新时机由 [SKILL.md](SKILL.md) 约束，结构校验由 [snapshot.schema.json](mcp-app/snapshot.schema.json) 定义。生成标题和摘要的语言属于编排者的数据责任，固定界面文案由 JS 本地化。

视图不猜测或读取本机项目配置，也不采集文件活动、Git 或会话日志。快照文本通过 `textContent` 输出。状态机、复验字段和 `resume_state` 不进入视图，逻辑 ID、项目名和完整交接记录也不作为独立面板展示。显示字段由 JS 显式选取，不遍历快照生成界面。

插件注册步骤见仓库根目录的 [README.md](../../README.md#任务视图插件的注册与更新)，宿主入口和唯一 MCP App 渲染通道由 [SKILL.md](SKILL.md) 说明。宿主的面板打开行为与实际视觉兼容性需要在对应客户端验证，页面 JS 无法控制宿主授权或强制展开面板。
