# SC Agent Tree MCP App

这是项目内、运行时零第三方依赖的 Node stdio MCP server。`snapshot.schema.json` 定义工具输入与快照结构校验规则；开发依赖 Ajv 用于生成独立校验器，插件运行不要求安装 Ajv。宿主按需启动 `server.js`，SC 状态更新通过 `show_sc_task_view` 传入当前 snapshot；Codex `thread` entrypoint 则以空参数调用同一工具。工具以 `_meta.ui.resourceUri` 绑定静态 `text/html;profile=mcp-app` resource，并以 `openai/ui` 的 `thread` entrypoint 声明 Codex 任务内入口。工具返回 `structuredContent.snapshot`；首次收到任务数据前额外返回 `structuredContent.empty_view=true`，UI bridge 据此保留加载态，不向任务快照写入内部标记。

任务视图支持简体中文和英文。界面优先使用本地 MCP 服务进程读取的操作系统区域设置，并忽略 Codex 界面语言；仅在系统区域设置不受支持时，才回退到 WebView 的 `navigator.languages` 和 `navigator.language`。中文显示简体中文，无匹配时显示英文。任务标题、摘要等由快照提供的文字沿用原文。

右上角以“工作模式 · 当前阶段”展示任务进度。`work_unit.task_type` 使用 `需求澄清`、`功能开发`、`受控重构`、`异常排查`、`缺陷修复`、`优化` 六个精确规范值，允许首尾空白，模式名称由界面本地化。缺失、未知和旧自由文本只展示通用状态，不从摘要、角色链或子技能猜测模式。

| 工作模式 | 正常阶段 |
| --- | --- |
| 需求澄清 | 澄清中 → 完成核验中 → 任务完成 |
| 功能开发 | 开发中 → 审查中 → 测试中 → 完成核验中 → 任务完成 |
| 受控重构 | 重构中 → 审查中 → 测试中 → 完成核验中 → 任务完成 |
| 异常排查 | 排查与修正中 → 审查中 → 测试中 → 完成核验中 → 任务完成 |
| 缺陷修复 | 修复中 → 审查中 → 测试中 → 完成核验中 → 任务完成 |
| 优化 | 优化建项中 → 优化实施中 → 优化复审中 → 测试中 → 完成核验中 → 任务完成 |

`confirmed` 和尚未启动 REQ 的 `planned` 显示“待开始”。需求澄清在 `planned` 且 REQ 合法运行时显示“澄清中”，REQ 显式 `passed` 后显示“完成核验中”。优化在 `ready_for_cr` 依参与 DEV 的显式 `pending` / `passed` 区分建项与复审，依据缺失时显示通用“审查中”。`qa_passed` 显示“完成核验中”，`workflow_ready` 和旧成功别名（含 `qa_success`）统一显示“任务完成”并使用现有成功色。等待、暂停、取消、失败和阻断沿用真实语义，`cr_blocked`、`qa_failed`、`qa_conditional` 下合法返修角色运行时显示“返修中”。长状态允许自然换行，保留既有字号、行高和右对齐。阶段映射只改变显示，工作流跳转、角色执行、耗时和完成门禁仍遵循现有协议。

这是 SC 任务视图的唯一渲染路径。项目不生成或打开本地 `visualizations` HTML，也不提供文本或其他替代视图。若 MCP tool 不可用或调用失败，SC 工作单元将进入 `blocked`，直到插件和 MCP Apps 能力恢复。`work_unit.execution_finished=true` 表示本轮执行已收尾，不改变工作流状态、完成门禁或计时终态；收尾时必须停止所有角色，恢复前清除此标记。结束后默认显示任务总结；缺少 `work_unit.summary` 时只以当前状态生成结论，不推断通过或风险关闭。

角色严格串行，同时最多一个 `running`，不得跳过显式未完成的前序角色；缺失历史状态仍兼容。QA 常规运行须等选中的 CR 为 `passed`；仅 SC 协议中的独立测试资产限定返修可在 CR 为 `blocked` 时进行，修复后仍须复审再正式测试。服务端先校验含 `work_unit` 快照的状态与角色一致性，再按同一 `view_id` 校验合法阶段跳转；矛盾更新会在缓存和计时前拒绝，并保留上一份有效快照。首次快照建立基线，服务重启后重新建立基线；首次暂停/补材料须声明 `resume_state`。业务写入的暂停、等待、阻断和结束态不得残留 `running`，角色与整体状态须一并更新。直接渲染旧非法快照时不高亮、自动展开或播放交接动效，计时器也不启动活动时段，角色原始状态保持不变。`roles` 的数组和单角色标量按同一规则规范化校验。

任务和角色耗时由服务端在当前会话内自动统计：所选角色自身状态为 `running` 时累计，不根据任务总状态推断角色运行；等待用户、暂停、全局 blocked 或结束时停止，任务总值按活动时段并集计算，不叠加并行角色。状态变化或空参数恢复视图时结算，页面不轮询；任务耗时仅在任务结束后展示，角色耗时仅在 `passed` 后展示，角色其余四种状态均隐藏角色耗时；任务进行中、暂停、等待和阻断时隐藏任务耗时。未上报的任务暂停/结束无法自动识别。包含 object `work_unit` 的快照才创建或启动计时；旧纯 `{view_id,state}` 视图保持原样；已绑定任务仅允许纯暂停/等待控制，推进或结束必须发送完整快照。首次可以提供有效的 `metrics.elapsed_ms` 作为历史基线，后续回传不会重复累计。计时记录按 `view_id` 隔离，内存最多保存 128 个任务，满后明确拒绝新 ID；服务重启不会保留历史时段。旧累计 `total_tokens` 仅兼容透传。

## 上下文用量与请求重试

可选的 `work_unit.telemetry` 在顶栏 Git 分支右侧显示上下文比例长条和 Wi‑Fi 图标；总状态仍靠右，窄屏允许左侧内容自然换行。缺少 `telemetry` 的旧快照不增加任何界面内容。上下文用量仅接受同一主会话的最新 `input_tokens / window_tokens` 观测；最近 60 分钟内（含恰好 60 分钟前和当前时刻）的样本才显示比例。无效、未来或过期样本只显示空进度条，不显示「暂无数据」文字，也不保留旧比例；有效比例通过进度条显示，具体数值保留在悬停提示和辅助技术标签中。

Wi‑Fi 图标按最近 60 分钟内最近 10 次已结束的本会话请求判色。发生过重试的请求为 0–3 次时显示绿、4–7 次时显示黄、8–10 次时显示红。一个请求重试多次仍计一次。少于 10 个样本显示灰色，悬停提示样本数。设备处于离线状态或有晚于最近一次请求完成的已确认连接断开时，图标显示灰色带叉。浏览器恢复在线后取消设备离线提示，随后的请求完成可以确认会话连接恢复。旧快照的 `request_events` 继续兼容，其中已确认断连可以显示灰色带叉，旧重试事件无法提供完整请求样本。

采集器随快照更新，按 `CODEX_THREAD_ID` 绑定主会话。它在本机日志中按 turn UUID 关联模型请求完成标记与重试事件，每个完成标记生成一个 `{observed_at_ms, retried}` 样本。快照只接收 UTC 毫秒时间和布尔值，原始 ID 和日志正文留在本机。主会话请求重试可受客户端、网络或服务端影响，图标只描述采样结果。MCP 服务和页面不读会话记录，采集器不发起网络探测。

## Git 信息与角色表情

可选角色字段 `file_activity={previous?,current,next?}` 仅消费真实操作上报的系统绝对路径（盘符根路径或 POSIX 根路径），兼容旧仓库相对路径；拒绝 UNC、URL、控制字符和 `..` 路径段，不由视图拼接工作区路径。可选 `work_unit.project_root` 由编排者提供真实系统绝对根目录；文件位于该明确根目录内时，三槽文本显示项目级路径，悬停 title 仍保留原完整路径。Windows 盘符路径比较不区分大小写并兼容两种分隔符，POSIX 区分大小写；未知、非法根目录及根外文件保留原安全路径，不按仓库短名猜根。根目录变化只更新显示，不改写实际文件身份或补播滚动。子代理在文件切换前消息上报，完成清除 current，由编排者立即刷新快照；不从 mtime、摘要猜测或轮询。右侧详情顶部固定三位文件条仅对应当前预览的合法活动角色，前后各露半行、当前完整一行，长路径可横向滚动，未知项留白；窄屏在活动角色内联详情顶部复用同源文件条；停止或预览其他角色清空留位。同任务同角色 current 切换仅向上滚动一次 220ms，初载、同值、换任务/角色与减少动态偏好不补播。

快照更新 helper 通过本地 `git rev-parse --show-toplevel --abbrev-ref HEAD` 读取 `work_unit.git.repository` 和 `branch`；有效的绝对 `work_unit.project_root` 优先作为工作目录，该目录无法运行 Git 时退回会话工作目录。只写入仓库目录名和非 detached 分支名，不保存本机完整路径、远端 URL 或秘密信息。读取只在快照更新时发生，不轮询；Git 命令失败时隐藏 Git 信息，不回退到模型生成的值。视图在最左上角、项目 MCP 上方显示仓库名和分支名，以“ · ”连接，不加 Git 前缀；旧 `commit`、`dirty` 字段兼容保留但不展示。它与靠右的总状态共用同一顶栏，宽窄屏均保持左右布局。缺失、空白或类型无效的名称隐藏，均无效或仅有旧字段时隐藏该内容，状态仍靠右；长文本在左列自然换行，不覆盖状态。项目 MCP 和调试按钮位于后续工具行，均无内容时不占空行。UI 和 MCP server 只渲染快照中的 Git 信息。

角色精确为 `running` 时，角色名旁显示 🔥，仅在该角色为合法活动角色时播放所属角色周期的燃烧动效：火焰轻微非均匀摆动，固定 CSS 火舌变化、火星上升；任务停止、非法活动快照和减少动态偏好下静止。表情标记为装饰，不改变状态文字或交互，也不采集或推测 token 用量。

角色状态精确为 `pending` 或 `needs_user_confirm` 时改用 ⌛，在所属角色周期的前 70% 静止，随后翻转；该等待动效不依赖角色运行高亮，任务进行中的非活动待开始角色也可播放，仅提示等待、不表示执行或改变门禁。总状态为 `needs_user_confirm` 时仍播放，`paused`、`waiting`、`blocked`、取消或结束及减少动态偏好下静止；这一停止规则仅指沙漏，不限制下述阻断角色提示。右上总状态字号为 33.8px、行高固定为 31.2px，保留同一顶栏的右对齐布局。

角色精确为 `passed` 时展示 🎉 并持续间歇庆祝：全部角色表情（沙漏、火焰、幽灵、Bug、礼炮）按 REQ、DEV、CR、QA 分别使用 2.4、2.9、3.4、3.9 秒周期及不同负延迟错相，各自伪元素沿用所属角色时序，不影响卡片呼吸、状态文字、连线和外框周期；炮身和两个固定 CSS 彩带共用所属角色的周期与相位，每轮前 36% 轻微后坐、向右上喷射并散开消失，余下时间静止。历史加载、同状态刷新与任务完成后仍持续；退出 `passed` 或移除角色即停止。减少动态偏好下图案静止且不生成彩带装饰；不新增快照字段、计时器、canvas、动态粒子系统或依赖。彩带仅为角色名内的两个装饰伪元素，不占布局，不再维护一次性通过历史或动画监听。

桌面任务信息框保持右边缘对齐上下文，在原列宽 90% 基础上向左扩展 27px，归属线缩短 27px，窄屏完成总结仍为 100% 宽。桌面左右列共享同一自动网格行，角色栏与右侧信息框分别按自然内容高度排版，行高动态取两侧内容较大值，较短侧随行伸展，使信息框与左侧参与角色虚线框的上下边缘对齐；较多或较高的角色卡、较长的角色详情或任务总结均可决定该行高度。左侧虚线框向栏外扩展 8px，右侧面板按该边界伸展，不随选中卡片位置下移。窄屏继续纵向堆叠，并保留结束态总结原间距。结束态选中角色失去焦点后恢复任务总结。待开始角色悬停时，桌面右侧预览与所有角色到预览框的归属线同时隐藏；预览恢复后只显示当前预览角色的归属线。角色详情的摘要、必要证据、风险，以及任务总结的结果、已验证、注意事项，各组复用现有 section，以 2px 边框、6px 圆角和内距独立包住标题与正文，纵向排列，不增加包装、折叠或动画。结束态快照应提供真实 `work_unit.summary` 与验证范围；缺少 summary 时以当前任务状态生成简短结论，不推断通过或风险关闭。显式 `work_unit.execution_finished=true` 表示本轮执行已结束，可在可恢复的阻断状态展示结论，但不改变工作流状态、完成门禁或计时规则；编排者须先停止角色，仍有角色 running 时视图隐藏总结。恢复执行前清除此标记。桌面端结束后默认显示任务总结。点击角色卡或按 Enter、空格选中角色，右侧持续显示该角色详情。结束态按右方向键选中角色并保持焦点在角色卡；Tab 按正常顺序移动焦点，离开已选角色卡后右侧恢复任务总结。任务进行中按右方向键进入右侧详情，有可聚焦的详情控件时 Tab 可进入；Shift+Tab 或 Escape 返回角色卡。悬停或移动焦点不会改变当前显示，再次激活已选角色可返回总结。同一任务刷新时保留仍有效的选中角色，切换任务或进入、退出结束态时清除选择。窄屏角色详情仍在各角色卡内展开，任务总结继续显示。旧快照缺失字段仍兼容；用户明确填写的字面“暂无总结”按有效内容显示。

角色精确为 `blocked` 时默认显示 👻，以所属角色周期小幅上下漂浮并渐伸、收回固定 CSS 舌头；仅 CR/QA 的 `role_details.<role>.blocker_type` 精确为 `bug` 时显示 🐞，沿同一周期小幅左右爬动、间歇停顿。原因缺省、未知或其他类型均回退普通阻断，不扫描摘要文字。`bug` 仅影响表情；CR 的 `test_assets` 按 SC 协议参与限定返修门禁，表情仍为普通阻断；总状态 `blocked`、`cr_blocked`、`qa_failed` 下仍提示，真正暂停、取消、结束及减少动态偏好下静止。

左侧全部参与角色卡由一个 2px 圆角虚线框包围，右侧任务详情不在框内。框随角色链自然高度变化；任务未结束且存在唯一合法活动角色时，虚线段以 1.2 秒周期沿固定外框路径匀速流动，否则静止，减少动态偏好下同样静止。未选择角色时隐藏框；装饰层不接收指针或焦点，不改变卡片、流转箭头和详情归属线的布局，也不新增依赖、轮询或 JavaScript 帧循环。

上下文的“参与角色”沿用 `work_unit.roles` 的有效去重原序，以紧凑 2px 圆角标签和向右箭头展示。22px 长、2px 粗的水平箭杆及箭尖贴住两侧标签边框，亮条与箭杆对齐。窄屏将角色链放在字段名下一整行，跨满元数据两列，保留标签字号、内距和箭头长度，其他字段位置不变。任务未结束且有唯一合法活动角色时，箭头复用现有 1.8 秒流光，从左至右经过；停止、非法活动或减少动态偏好下静止。它仅标识所选链的排列方向，不代表真实角色交接，也不新增快照字段或动画管理器。

## 交接文件与动效

角色间箭头可读取可选 `handoff.files` 字符串数组：仅取 `work_unit_id` 明确匹配当前任务、该相邻角色对最近一条交接；它须按展示顺序正向且 `handoff_result=accepted`，否则不回退显示旧文件。文件只由交接方明确上报，不解析摘要、证据或当前操作文件；路径校验并按完整值去重，箭头中部紧凑标签逐行显示文件名，悬停显示完整路径。无文件保留原箭头；标签可被辅助技术读取，长名称省略且不超出角色栏，不改变状态或交接动效。

视图保留活动角色的呼吸高亮，并为真实交接增加单次 650ms 连线流光、随后 420ms 接收卡片提亮。编排者为每次新建的 `handoffs` 记录填写当前任务的 `work_unit_id`，并生成同任务内唯一、稳定的 `handoff_id`；`from`、`to` 使用小写角色名，同一次 `pending -> accepted` 保留 ID，新的返工交接使用新 ID。此字段是兼容扩展，已有快照无需迁移，没有 ID 时只展示静态交接状态。

同一根元素持续展示同一 `view_id` 时，只检测末尾新加一条 `accepted` 或末尾同条 `pending -> accepted`；其余历史身份和接收结果须不变。角色状态仅接受 `pending`、`running`、`passed`、`blocked`、`needs_user_confirm` 五个精确值；缺省仅显示缺信息，不推断运行。子技能状态保持独立契约。同一快照必须提供唯一活动接收角色显式 `status=running`，交接双方须为当前选中链的相邻角色；若交接包含 `work_unit_id`，必须匹配当前任务。正向向下、逆向返工向上，箭头和流光方向一致；跨多角色、批量历史更新保持静态。

首次加载、第二根元素初次展示、切换任务后返回、相同快照刷新、历史替换不重播。已接受 ID 去重；暂停、等待、阻断、结束、接收角色未运行、减少动态偏好下首次出现的已接受记录也会消耗 ID，恢复后不补播。手动展开、键盘焦点、所选角色和静态状态不受动效影响。每次快照清理上一段瞬时动画，减少动态偏好禁用全部动画和过渡；不新增依赖、定时器、后台轮询或持久化记录。

角色和子技能详情保留原生 `details` 交互，仅在折叠项新打开时，对直属内容播放 180ms 渐显和轻微位移；关闭即时收起。首次快照、刷新后保留的展开项不重播，减少动态偏好下直接展示内容；过渡不改变角色互斥、焦点、运行呼吸或交接动效。

## 本地验证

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

角色顺序由编排者写入 `work_unit.roles`，视图保留该原序；缓存更新、同值跳过、强制重显与短确认输出见 [SC 快照更新与输出](../SKILL.md#快照更新与输出)。节省来自减少重复调用与上下文输出，不改变完整快照协议或真实文件切换上报。

## 安全与边界

- 请求帧上限为 256 KiB，输入及加入耗时后的快照上限为 200 KiB（均按 UTF-8 字节计算，快照预算为响应封装预留空间）。超限会拒绝且不改变缓存和计时记录。快照仅接受 JSON object，`view_id` 必须是非空字符串；含 `work_unit` 的任务快照必须带有已知字符串 `state` 和 `roles`；纯视图快照仍可不带 `state`。所有快照值由原模板以 `textContent` 输出。
- 内部通过纯 `transition(previous, SNAPSHOT_RECEIVED)` 校验一致性与阶段跳转；唯一更新入口 `dispatch(event, applySnapshot)` 在容量检查和同步计时、预算处理成功后提交，回调失败或抛错不提交状态，异步回调与重入会明确拒绝。输入快照协议不变；工具输出在 `structuredContent` 增加可选 `empty_view` 标记。
- 角色卡只展示 `work_unit.roles` 中的有效参与角色；未选择角色时不生成角色卡。角色名称标记不在视图中展示。
- server 本身不联网、不写入磁盘，快照仅在当前 server 进程内缓存最近一份，另保存最多 128 个任务的计时记录，无轮询或后台服务；marketplace 元数据不是运行时隔离保证。
- 工具展示不改变 SC 权威状态、交接或完成门禁。
- 已在当前验证环境完成 MCP App 注册与工具调用验收；`show_sc_task_view` 状态更新调用成功并返回 `structuredContent.snapshot`。不同 Codex Desktop 版本仍需单独确认宿主面板的视觉渲染。
