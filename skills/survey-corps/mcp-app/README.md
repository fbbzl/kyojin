# SC Agent Tree MCP App

这是项目内、运行时零第三方依赖的 Node stdio MCP server。`snapshot.schema.json` 定义工具输入与快照结构校验规则；开发依赖 Ajv 用于生成独立校验器，插件运行不要求安装 Ajv。宿主按需启动 `server.js`，SC 状态更新通过 `show_sc_task_view` 传入当前 snapshot；Codex `thread` entrypoint 则以空参数调用同一工具。工具以 `_meta.ui.resourceUri` 绑定静态 `text/html;profile=mcp-app` resource，并以 `openai/ui` 的 `thread` entrypoint 声明 Codex 任务内入口。工具返回 `structuredContent.snapshot`；首次收到任务数据前额外返回 `structuredContent.empty_view=true`，UI bridge 据此保留加载态，不向任务快照写入内部标记。

任务视图渲染实现在 [sc-task-view.js](assets/sc-task-view.js)，由 [task-view-template.js](task-view-template.js) 嵌入 HTML 后随 MCP resource 返回，不依赖 iframe 解析相对脚本 URL。HTML 保留结构与 CSS，界面本地化及所有展示派生由 JS 执行。

## 任务视图行为

展示实现和回归检查的入口、协议与宿主边界见 [任务视图说明](../TASK-VIEW.md)。调查兵团的启动、授权、交接、状态和完成门禁见 [survey-corps Skill](../SKILL.md)。

任务视图只有一条渲染路径：`show_sc_task_view(snapshot) -> ui://survey-corps/task-view -> 宿主内嵌 iframe`。工具或 MCP App 不可用时，工作流阻断并等待能力恢复，不使用其他视图替代。展示不改变 SC 权威状态或门禁。

## 本地验证

下面的 `test-*.js` 是仓库内的自动化回归检查，覆盖快照结构、MCP 服务、状态约束和页面脚本的派生与交互。它们不是产品里的“任务视图测试”功能。仓库没有统一的 `test` script，按需直接运行相关检查。

```powershell
pnpm --dir .\skills\survey-corps\mcp-app install --frozen-lockfile
pnpm --dir .\skills\survey-corps\mcp-app check:snapshot-validator
node .\skills\survey-corps\mcp-app\test-snapshot-schema.js
node .\skills\survey-corps\mcp-app\test-server.js
node .\skills\survey-corps\mcp-app\test-collect-telemetry.js
node .\skills\survey-corps\mcp-app\test-elapsed-tracker.js
node .\skills\survey-corps\mcp-app\test-elapsed-integration.js
node .\skills\survey-corps\mcp-app\test-cr-contract.js
node .\skills\survey-corps\mcp-app\test-app-bridge-contract.js
node .\skills\survey-corps\mcp-app\test-thread-entrypoint-contract.js
node .\skills\survey-corps\mcp-app\test-plugin-structure.js
node .\skills\survey-corps\mcp-app\test-motion-contract.js
node .\skills\survey-corps\mcp-app\test-handoff-motion.js
node .\skills\survey-corps\mcp-app\test-handoff-motion-behavior.js
node .\skills\survey-corps\mcp-app\test-ui-contract.js
node .\skills\survey-corps\mcp-app\test-ui-behavior.js
node .\skills\survey-corps\mcp-app\test-protocol-boundaries.js
node .\skills\survey-corps\mcp-app\test-failure-detection.js
node .\tools\test-codex-lifecycle.js
```

仓库提供一行引导命令：`& ([scriptblock]::Create((irm https://raw.githubusercontent.com/fbbzl/kyojin/main/tools/codex-bootstrap.ps1))) -Action Install`。它会自动克隆或更新本地仓库，再调用 `tools/codex-sctask-view.ps1` 完成生命周期操作。`Install` 注册并验证插件，`Update` 验证当前代码并提示重载，`Uninstall -Confirm` 移除本仓库 marketplace 注册。本地脚本卸载不调用 Git，也不要求 Node 或插件源码完整；若需离线卸载，直接运行本地脚本。两个入口均支持 `-WhatIf` 和 `-Confirm`；引导脚本统一确认一次，拒绝或预演不更新仓库、不写入注册。注册前验证失败不会留下新注册，同名来源冲突会明确拒绝。脚本不删除插件源代码，也不能代替 Codex Desktop 的宿主重载操作。

## 注册（需用户自行授权）

本仓库不会改写 Codex 配置，也不会代为安装。安装前请确认 Codex Desktop 支持本地 marketplace plugin 与 MCP Apps；随后由用户自行从仓库根目录的 `.agents/plugins/marketplace.json` 的 `source: { "source": "local", "path": "./skills/survey-corps/mcp-app" }` 选择 `survey-corps-task-view`。该 path 相对 marketplace root（仓库根）解析。安装配置使用 `node`、plugin cwd 和相对 `server.js`，不依赖本机绝对路径。不要使用 `codex mcp add` 注册同名 server；若用户配置中已有同名旧项，应先由用户自行移除或改名，避免冲突。

marketplace 将该插件标为 `AVAILABLE`、`ON_INSTALL` 和 `Productivity`；这些字段控制客户端的发现与安装流程，不构成运行时隔离保证。

注册的具体配置键由客户端版本决定；状态更新时调用 `show_sc_task_view`，参数为 `{ "snapshot": <当前 SC 快照> }`。`snapshot.view_id` 必填，对同一工作单元固定为 `sc-task-view:<work_unit_id>`；它是逻辑标识，不是路径或资源 URI，也不在 UI 中展示。入口空参调用 `{}` 会恢复当前 server 会话最近一次收到的快照；首次收到快照前返回 `{ snapshot: { view_id: "sc-task-view:empty", state: "unknown" }, empty_view: true }`。`empty_view` 属于响应信封，不属于 snapshot；后续恢复或业务快照省略此字段。MCP App 资源 URI 为 `ui://survey-corps/task-view`。标准 `ui.resourceUri` 负责关联 HTML resource；Codex 专用的 `openai/ui.thread` entrypoint 负责让宿主把该 App 暴露为当前任务的侧栏入口。该入口仅声明可供用户在任务内容 tab 手动打开，不保证更新工具调用后自动展开右侧面板。

角色顺序由编排者写入 `work_unit.roles`；展示行为的实现入口见[任务视图说明](../TASK-VIEW.md#实现定位)。缓存更新、同值跳过、强制重显与短确认输出见 [SC 快照更新与输出](../SKILL.md#快照更新与输出)。节省来自减少重复调用与上下文输出，不改变完整快照协议或真实文件切换上报。

## 安全与边界

- 请求帧上限为 256 KiB，输入及加入耗时后的快照上限为 200 KiB（均按 UTF-8 字节计算，快照预算为响应封装预留空间）。超限会拒绝且不改变缓存和计时记录。快照仅接受 JSON object，`view_id` 必须是非空字符串；含 `work_unit` 的任务快照必须带有已知字符串 `state` 和 `roles`；纯视图快照仍可不带 `state`。显示字段由 JS 显式选取，快照文本以 `textContent` 输出。
- 内部通过纯 `transition(previous, SNAPSHOT_RECEIVED)` 校验一致性与阶段跳转；唯一更新入口 `dispatch(event, applySnapshot)` 在容量检查和同步计时、预算处理成功后提交，回调失败或抛错不提交状态，异步回调与重入会明确拒绝。输入快照协议不变；工具输出在 `structuredContent` 增加可选 `empty_view` 标记。
- server 本身不联网、不写入磁盘，快照仅在当前 server 进程内缓存最近一份，另保存最多 128 个任务的计时记录，无轮询或后台服务；marketplace 元数据不是运行时隔离保证。
- 工具展示不改变 SC 权威状态、交接或完成门禁。
- 此插件曾在当前验证环境完成注册与工具调用检查。不同 Codex Desktop 版本仍需单独确认宿主面板的视觉渲染。
