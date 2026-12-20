---
name: survey-corps
description: "Coordinate engineering tasks across the smallest necessary role chain, with evidence-based handoffs and escalation for high-risk changes. The shorthand sc starts this workflow."
metadata:
  version: 3.0.17
---

# 调查兵团

调查兵团负责跨角色编排和交接，使用最小角色链并让结论绑定当前范围、基线、环境和证据；不替代 req、dev、cr、qa 的专业判断。

## 启动与角色选择

用户明确说“启动 sc”“运行 sc”或等价表达时，启动本流程，不论任务需要几个角色。sc 只授权流程，不授权扩展用户要求的范围。

未明确启动 sc 时，仅在需要两个及以上角色、明确交接、公共契约评估或风险升级时启动；单角色任务直接使用对应 Skill。读取任务和必要的仓库上下文后选择最小角色链；只有目标、权限、环境或风险会改变决策时才询问用户。

只读取和启动已选角色的本体 Skill。代码改动场景必须包含 cr 和 qa，并在最终代码基线上完成审查和测试。

| 情形 | 角色链 | 按需从属 Skill |
| --- | --- | --- |
| 需求或影响不明 | req，收敛后按场景继续 | 有文档且有高风险歧义时用 grill-with-docs；视觉化能消歧时用 align-with-visuals |
| 已确认的功能或行为变更 | dev -> cr -> qa | — |
| 受控重构 | dev -> cr -> qa | refactor-with-goal、test-with-goal |
| 未登记异常 | dev（调查） -> cr -> qa | guide-debug、test-with-goal |
| 已登记缺陷 | dev -> cr -> qa | bug-fix、bug-cause、guide-debug、test-with-goal |
| 性能、容量、成本或资源效率优化 | cr（建项） -> dev -> cr（复审） -> qa | optimize |

用户提出请求本身不构成启动 req 的理由；只有会改变方案或验收的需求歧义才需要前置它。已登记 Bug 默认从 dev 开始。按缺陷修复、量化优化、受控重构、功能变更确定重叠场景的主链路；混合目标拆分工作单元。

## 角色执行与交接

选定角色都必须由独立、真实的 subagent 执行。当前代理只负责编排、收发交接和汇总，不代办角色工作；subagent 能力不可用、交接证据无法回收或角色无法独立接单时，标记 blocked 并说明恢复条件，不以当前代理内联执行或顺序模拟替代。

同一工作单元按角色链串行执行，最多一个角色为 running；不得跳过未完成的前序角色。等待上游结论时先停止当前角色。交接由接收方填写 handoff_result，编排者不得代填。角色通常按 pending -> running -> passed 推进；无法继续时设为 blocked 并写明原因和解除条件，需要用户决策时设为 needs_user_confirm，获确认后再恢复。

每个工作单元的 work_unit.roles 只列本轮执行的角色，不沿用历史角色链；CR 复审更新原角色卡。显式启动 sc 时，可以先创建 subagent 并保持角色 pending；接单期间不做准备、取证、修改或测试。交接和前置门禁满足后，授予角色执行权前，先把角色更新为 running 并成功提交快照，再授予执行权。

CR 未通过时 QA 保持 pending，不得做常规测试准备、异常复现或正式测试；仅可按 [返修协议](WORKFLOW-PROTOCOL.md#返修) 修复 CR 限定的独立测试资产。工作流状态、角色状态和 handoff_result 分别记录，不互相推断或替代。

## 工作单元与证据

每个活跃角色共享稳定的 work_unit_id、目标 target、本轮角色 roles 和当前基线 reference_version。按需记录环境、验收、已验证/未验证范围、风险和证据；证据给出真实路径或行号、命令及结果、测试或事件 ID，不猜测 URL。只记录会影响执行或结论的信息，不补空字段。摘要、证据、交接与视图不得包含密码、Token、密钥或未经授权的个人敏感信息。

结论以观察和证据为依据，注明验证边界。基线变化或证据失效时进入 needs_revalidation，不得复用受影响的下游结论；同一基线下仅缺材料时暂停交接并用 needs_revision 补齐。交接字段及状态例外见 [工作流协议](WORKFLOW-PROTOCOL.md)。

## 任务视图

显式启动 sc 后，必须立即为当前任务调用 show_sc_task_view(snapshot)。唯一展示路径为 show_sc_task_view(snapshot) -> ui://survey-corps/task-view -> 宿主内嵌 iframe；不得创建或使用本地 HTML、文本、Markdown、Mermaid 等替代视图。

- 工具缺失、MCP App 无法加载或调用失败时，将工作单元置为 blocked，停止角色启动和交接；报告实际错误及恢复条件。只有插件和 MCP Apps 已启用、工具在可用的新会话中可调用后才能重试。
- 每次角色启动、交接、状态、风险、证据变化或实际当前操作文件切换后，都用同一工具提交完整的当前权威快照。视图调用成功前不得授予角色执行权；错误或无效快照不得降级展示。
- view_id 始终为稳定逻辑 ID sc-task-view:<work_unit_id>，不是路径或文件名。角色选择、快照结构、更新方法和可选字段规则见 [任务视图说明](TASK-VIEW.md)。
- 全局 blocked 的合法来源包括 P0/P1、未授权执行、任务视图 MCP 不可用、subagent 能力不可用或交接证据无法回收。视图仅供展示，不改变状态、交接或完成门禁。

## 高风险与完成门禁

高风险包括新模块、公共 API、数据库或迁移、权限、缓存/MQ、金额/事务、不兼容变化和不可逆操作。需求或验收未确认时前置 req；实施前先确认包含范围、契约/数据/安全影响、恢复路径和裁决者的方案协议。详细证据与 P0/P1 处理见 [工作流协议](WORKFLOW-PROTOCOL.md#高风险门槛)。

只有选定角色和交接均完成、当前范围内所有阻断项为零，才可宣布工作流完成。代码改动场景还要求独立 subagent 的 cr 明确通过，qa 的 conclusion=pass 且状态为 qa_passed；审查与测试须绑定相同最终 work_unit_id、reference_version、范围和环境，相关改动后的结论须重新验证。未通过、未运行、条件通过或证据不足都不能满足门禁。返修、复验及最终报告格式见 [工作流协议](WORKFLOW-PROTOCOL.md#完成与返修闭环)。

代码同步、发布预检、生产发布和部署后观察由用户或授权方负责；若这些操作改变基线，进入 needs_revalidation。
