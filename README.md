<p align="center">
  <img src="assets/brand/logo.svg" width="112" height="112" alt="kyojin Logo：深绿底、米白色三重城墙与外凸城区俯视图">
</p>

<h1 align="center">kyojin</h1>

<p align="center"><strong>让 AI 协作遵循工程标准。</strong></p>
<p align="center">工程规范 · 角色 Skills · 协作任务视图</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#按任务选择-skill">Skills 导航</a> ·
  <a href="#工程规范">工程规范</a> ·
  <a href="#survey-corps-协作流程">协作流程</a> ·
  <a href="LICENSE">Apache-2.0</a>
</p>

kyojin 是团队共用的工程标准和 AI 协作 Skill 集合。`std/` 定义工程约束，`skills/` 定义需求、开发、审查与测试的职责和交接方式；Survey Corps（调查兵团）负责按任务选择角色，并通过 MCP App 展示协作状态。

## 项目组成

| 组成 | 解决的问题 | 入口 |
|---|---|---|
| 工程规范 | 同一团队的语言、框架和专项约束分散 | [std/](std/) |
| 角色 Skills | AI 执行任务时职责、交付物和完成依据不清 | [skills/](skills/) |
| Survey Corps | 多角色任务需要编排、交接和风险升级 | [协作协议](skills/survey-corps/SKILL.md) |
| 协作任务视图 | 查看当前参与角色、状态、证据和风险 | [任务视图说明](skills/survey-corps/TASK-VIEW.md) |

## 快速开始

### 安装到 Codex

将以下提示词粘贴给 Codex：

> 请从 `https://github.com/fbbzl/kyojin` 安装 `codex-install.json` 中声明的所有 Skills 和 MCP Apps，并按提示完成授权与重新加载。

[codex-install.json](codex-install.json) 是完整安装清单，声明 Skills 和 `survey-corps-task-view` 插件。安装需要用户授权，必要时重新加载或重启 Codex。完整 SC 流程要求宿主支持真实独立子代理；任务视图还要求支持本地 marketplace plugin 和 MCP Apps，并可调用 `show_sc_task_view`。

### 任务视图插件的注册与更新

任务视图插件 `survey-corps-task-view` 的注册、更新和卸载需要用户自行授权。本仓库不会改写 Codex 配置，也不会代为安装。

安装前请确认 Codex Desktop 支持本地 marketplace plugin 与 MCP Apps；随后由用户自行从仓库根目录的 `.agents/plugins/marketplace.json` 的 `source: { "source": "local", "path": "./skills/survey-corps/mcp-app" }` 选择 `survey-corps-task-view`。该 path 相对 marketplace root（仓库根）解析。安装配置使用 `node`、plugin cwd 和相对 `server.js`，不依赖本机绝对路径。不要使用 `codex mcp add` 注册同名 server；若用户配置中已有同名旧项，应先由用户自行移除或改名，避免冲突。

marketplace 将该插件标为 `AVAILABLE`、`ON_INSTALL` 和 `Productivity`；这些字段控制客户端的发现与安装流程，不构成运行时隔离保证。

仓库提供一行引导命令：`& ([scriptblock]::Create((irm https://raw.githubusercontent.com/fbbzl/kyojin/main/tools/codex-bootstrap.ps1))) -Action Install`。它会自动克隆或更新本地仓库，再调用 `tools/codex-sctask-view.ps1` 完成生命周期操作。`Install` 注册并验证插件，`Update` 验证当前代码并提示重载，`Uninstall -Confirm` 移除本仓库 marketplace 注册。本地脚本卸载不调用 Git，也不要求 Node 或插件源码完整；若需离线卸载，直接运行本地脚本。两个入口均支持 `-WhatIf` 和 `-Confirm`；引导脚本统一确认一次，拒绝或预演不更新仓库、不写入注册。注册前验证失败不会留下新注册，同名来源冲突会明确拒绝。脚本不删除插件源代码，也不能代替 Codex Desktop 的宿主重载操作。不同 Codex Desktop 版本仍需单独确认宿主面板的视觉渲染。

### 开始一个任务

安装后，可在对话中明确指定 Skill 和目标：

```text
使用 req，分析订单导出需求，明确权限、数据范围和验收标准。
```

```text
使用 cr，审查当前改动，重点检查 API 契约、安全和数据一致性。
```

需要完整协作时，用 `sc` 启动 Survey Corps：

```text
sc：为当前项目增加订单导出功能，先明确验收标准，再完成开发、审查和测试。
```

只需要工程规范时，可以直接阅读 `std/`，不必安装任务视图。先读 [general.std](std/general.std)，再按项目技术栈选择语言、框架和专项规范；安装 Skills 不等于已将这些规范复制到业务项目。

## 按任务选择 Skill

| 当前任务 | Skill | 主要产出 |
|---|---|---|
| 克隆项目并初始化 CodeGraph | [clone-project](skills/clone-project/SKILL.md) | 新仓库副本与 `codegraph init` 执行结果 |
| 需求不清、需要定义边界 | [req](skills/req/SKILL.md) | 用户场景、业务契约与验收标准 |
| 实现已确认的需求 | [dev](skills/dev/SKILL.md) | 实现、开发验证与恢复输入 |
| 审查代码或设计 | [cr](skills/cr/SKILL.md) | 带证据的审查项与复审结论 |
| 测试、反馈分流与 Bug 复测 | [qa](skills/qa/SKILL.md) | 测试证据、Bug 记录与验收结论 |
| 编排多角色工程任务 | [survey-corps](skills/survey-corps/SKILL.md) | 角色选择、交接与任务状态 |
| 为一个目标增加独立反证审查 | [consensus-goal](skills/consensus-goal/SKILL.md) | 独立审查意见与证据缺口 |
| 从项目代码生成 API 文档 | [create-apidocs](skills/create-apidocs/SKILL.md) | 按实际接口契约生成的文档 |
| 精修 README 或技术文档 | [humanity-tech-docs](skills/humanity-tech-docs/SKILL.md) | 事实核对与语言修订 |
| 评估 Skill 质量 | [skill-eval](skills/skill-eval/SKILL.md) | 证据化评分与最小改进项 |

每个 Skill 以带 YAML frontmatter 的 `SKILL.md` 为入口，适用条件和依赖以对应文件为准。`humanity-tech-docs` 另需安装 `technical-writer-voice` 和 `humanizer`；这些依赖不包含在本仓库中。

[subskills/](skills/subskills/) 提供角色内的专项能力，包括视觉对齐、技术选型、根因分析、用户引导式排查、行为保持重构、目标审查与目标测试。部分子技能有明确前置条件，例如 `bug-fix` 只接收 QA 已登记且可复现的 Bug，`optimize` 只接收 CR 明确交回的优化项。

## Survey Corps 协作流程

SC 按任务选择最小必要角色链。典型的需求到交付路径是：

```text
REQ 明确需求 → DEV 实现 → CR 审查 → QA 测试
                  ↑          │         │
                  └──── 修订后重新交接 ──┘
```

REQ、DEV、CR、QA 分别负责需求、实现、静态审查和独立测试。SC 流程中的参与角色必须由真实独立子代理执行；涉及代码改动时，链路必须包含 CR 和 QA。单角色任务不必启动完整 SC 流程。

任务视图随明确的编排动作更新，显示实际参与角色及其状态、摘要、证据、风险和执行耗时。视图通过 MCP App 在宿主内呈现，不使用后台轮询；它不替代权威交接记录或验收结论。视图工具不可用时，SC 流程会阻断，需恢复插件能力后继续。

协议见 [Survey Corps Skill](skills/survey-corps/SKILL.md)，展示实现见 [任务视图说明](skills/survey-corps/TASK-VIEW.md)。

### 任务视图插件的运行边界

- 每次调用 `show_sc_task_view` 都必须提交完整当前快照 `{ "snapshot": <当前 SC 快照> }`；空参、缺少工作单元或纯视图调用返回参数错误，不恢复 server 缓存。MCP App 资源 URI 为 `ui://survey-corps/task-view`；Codex 专用的 `openai/ui.thread` entrypoint 负责让宿主把该 App 暴露为当前任务的侧栏入口。该入口仅声明可供用户在任务内容 tab 手动打开，不保证更新工具调用后自动展开右侧面板。
- 请求帧上限为 256 KiB，输入及加入耗时后的快照上限为 200 KiB（均按 UTF-8 字节计算，快照预算为响应封装预留空间）。超限会拒绝且不会改变流程状态与计时记录。快照仅接受 JSON object，`view_id` 必须是非空字符串，其余必填字段见 [snapshot.schema.json](skills/survey-corps/mcp-app/snapshot.schema.json)。
- 插件 0.1.5 支持 MCP `2025-06-18` 和 `2025-11-25`。每次有效更新时，服务端按宿主传入的 `_meta.threadId` 只读采集当前主会话的上下文用量和请求重试情况，通过工具结果 `_meta` 交给视图。宿主未传会话标识或没有可用样本时隐藏对应指标。请同步更新插件和 Skill，旧版插件不会自动采集。
- server 本身不联网、不写入磁盘；仅在当前 server 进程内保存流程状态与计时记录，不缓存快照用于缺参恢复，也不启动后台服务。

## 工程规范

从通用基线开始，再叠加实际使用的语言、框架与专项规范。

完整框架目录及扩展规则见 [规范导航](std/README.md)；来源和适用范围记录在各 `.std` 文件中。

语言规范统一放在 `std/{语言}/{语言}.std`，框架规范放在 `std/{语言}/framework/{框架}/{框架}.std`。国内外框架使用相同目录规则，按项目实际采用情况逐项补充，不预建空规范。React、Vue、Angular 与 NestJS 当前归入 TypeScript，Flutter 归入 Dart；跨语言框架只维护一份规范，由其他语言规范交叉引用。新增框架规范需写明适用基线、继承规范、特有约束及验证方式。

| 类别 | 规范 |
|---|---|
| 通用与协作 | [通用原则](std/general.std)、[Git](std/git.std) |
| 后端与系统语言 | [Java](std/java/java.std)、[Kotlin](std/kotlin/kotlin.std)、[Scala](std/scala/scala.std)、[Python](std/python/python.std)、[PHP](std/php/php.std)、[Go](std/go/go.std)、[Rust](std/rust/rust.std)、[C#](std/csharp/csharp.std)、[C++](std/cpp/cpp.std) |
| 前端与跨端 | [前端通用](std/frontend.std)、[TypeScript](std/typescript/typescript.std)、[React](std/typescript/framework/react/react.std)、[Vue](std/typescript/framework/vue/vue.std)、[Angular](std/typescript/framework/angular/angular.std)、[Flutter](std/dart/framework/flutter/flutter.std) |
| 后端框架 | [Spring](std/java/framework/spring/spring.std)、[FastAPI](std/python/framework/fastapi/fastapi.std)、[Django](std/python/framework/django/django.std)、[Laravel](std/php/framework/laravel/laravel.std)、[Symfony](std/php/framework/symfony/symfony.std)、[ThinkPHP](std/php/framework/thinkphp/thinkphp.std)、[NestJS](std/typescript/framework/nestjs/nestjs.std) |
| 专项 | [API 设计](std/api-design.std)、[数据库](std/database.std)、[安全](std/security.std)、[日志](std/logging.std)、[DevOps](std/devops.std) |

规则冲突时，按以下优先级处理：

```text
项目规则 / 用户指令 / AGENTS.md > std/ > 通用工程常识
```

## 仓库结构

```text
kyojin/
├── std/                       # 通用、语言、框架与专项规范
│   ├── general.std            # 跨语言共同基线
│   ├── java/java.std          # Java 语言规范
│   ├── java/framework/spring/ # Spring 框架规范
│   └── …                      # 其他语言及其 framework 子目录
├── skills/                    # 角色与专项 Skills
│   ├── survey-corps/mcp-app/   # 协作任务视图插件
│   ├── subskills/             # 角色内专项能力
│   └── validate-skills.ps1    # Skill 结构与链接校验
├── .agents/plugins/           # 本地 marketplace 清单
├── tools/                     # 插件安装与生命周期工具
├── assets/brand/              # Logo 素材
├── codex-install.json         # 完整安装清单
├── AGENTS.md                  # 本仓库 Agent 规则
└── LICENSE                    # Apache License 2.0
```

## 维护与贡献

- 跨语言规则放在 `std/general.std`，语言规则放在 `std/{语言}/{语言}.std`，框架规则放在 `std/{语言}/framework/{框架}/{框架}.std`；跨语言专项规范保留在 `std/` 根目录。
- 新增 Skill 时，保持一个目录对应一个 `SKILL.md` 的结构，写明适用条件、交付物与验证依据。
- 修改 Skill 后，在仓库根目录运行结构校验：

```powershell
pwsh -File skills/validate-skills.ps1
```

修改任务视图或安装工具时，还应运行 `skills/survey-corps/mcp-app` 下的全部回归检查。它们覆盖快照结构、MCP 服务、状态约束和页面脚本的派生与交互，按名称顺序运行；仓库没有统一的 `test` script。结构校验不替代行为测试。

```powershell
pnpm --dir .\skills\survey-corps\mcp-app install --frozen-lockfile
pnpm --dir .\skills\survey-corps\mcp-app check:snapshot-validator
Get-ChildItem .\skills\survey-corps\mcp-app\test-*.js | ForEach-Object { node $_ }
node .\tools\test-codex-lifecycle.js
```

该插件运行时不依赖第三方包；开发依赖 Ajv 只用于生成独立校验器。

## 许可证

本项目采用 [Apache License 2.0](LICENSE)。
