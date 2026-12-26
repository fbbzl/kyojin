---
name: survey-corps
description: "Coordinate engineering tasks across the smallest necessary role chain, with evidence-based handoffs and escalation for high-risk changes. The shorthand sc starts this workflow."
metadata:
  version: 3.0.19
---

# 调查兵团

调查兵团负责跨角色编排和交接，使用最小角色链并让结论绑定当前范围、基线、环境和证据；不替代 req、dev、cr、qa 的专业判断。

## 启动与角色选择

用户明确说“启动 sc”“运行 sc”或等价表达时，启动本流程，不论任务需要几个角色。sc 只授权流程，不授权扩展用户要求的范围。

未显式启动时，需要多角色、明确交接、公共契约评估或风险升级才编排；其余单角色任务直接使用对应 Skill。先核对任务和仓库上下文，只在目标、权限、环境或风险影响决策时询问。

只读取和启动已选角色的本体 Skill。代码改动场景必须包含 cr 和 qa，并在最终代码基线上完成审查和测试。

| 情形 | 角色链 | 按需从属 Skill |
| --- | --- | --- |
| 需求或影响不明 | req，收敛后按场景继续 | 有文档且有高风险歧义时用 grill-with-docs；视觉化能消歧时用 align-with-visuals |
| 已确认的功能或行为变更 | dev -> cr -> qa | — |
| 受控重构 | dev -> cr -> qa | refactor-with-goal、test-with-goal |
| 未登记异常 | dev（调查） -> cr -> qa | guide-debug、test-with-goal |
| 已登记缺陷 | dev -> cr -> qa | bug-fix、bug-cause、guide-debug、test-with-goal |
| 性能、容量、成本或资源效率优化 | cr（建项） -> dev -> cr（复审） -> qa | optimize |

已登记 Bug 默认从 dev 开始。只有需求歧义会改变方案或验收，或高风险任务的需求或验收未确认时，才前置 req。场景重叠按缺陷修复、量化优化、受控重构、功能变更排序；混合目标拆分工作单元。

## 角色执行与交接

选定角色都必须由独立、真实的 subagent 执行。当前代理只负责编排、收发交接和汇总，不代办角色工作；subagent 能力不可用、交接证据无法回收或角色无法独立接单时，标记 blocked 并说明恢复条件，不以当前代理内联执行或顺序模拟替代。

同一工作单元最多一个角色 running。先停止上一角色并记录结论，再按[交接协议](WORKFLOW-PROTOCOL.md#状态交接与复验)接单，不能跳过未完成的前序角色。发送方创建 pending；接收方独占填写 accepted、needs_revision 或 rejected。needs_revision 后由发送方补齐同一记录并重新设为 pending；编排者不得代填。等待不算执行；无法推进时角色置为 blocked，注明原因及解除条件；需要用户决策时置为 needs_user_confirm，获确认后再恢复。

work_unit.roles 只列本轮执行的角色，不沿用历史角色链；复审复用原角色。创建或唤醒 subagent 后只允许核验交接；接单期间保持 pending 或 blocked，不准备、取证、修改或测试。除首个角色外，编排者须在设置接收角色为 running 前，核对当前工作单元最新交接已由该接收角色标记为 accepted。前置条件满足后先成功提交该角色 status=running 的快照，再通知 subagent 执行。视图和状态机只校验或展示快照，不证明普通交接已接受，也不授予执行权。

CR 首次通过前，QA 保持 pending；获授权的[独立测试资产返修](WORKFLOW-PROTOCOL.md#返修)除外。CR 通过后，QA 可转 running 开展常规测试准备、异常复现和正式测试。

## 工作单元与证据

各角色共享 work_unit_id、目标 target、本轮 roles 和当前基线 reference_version。只记录影响结论的验收、环境、风险、已验证和未验证范围；证据引用真实路径和行号、命令及结果、测试或事件 ID，时效性证据注明观察时间和有效期。摘要、证据、交接和快照不得包含密码、Token、密钥或未经授权的个人敏感信息。

同基线缺材料时暂停交接，按协议补齐。基线变化或证据失效时停止沿用受影响的结论，按[复验规则](WORKFLOW-PROTOCOL.md#状态交接与复验)处理。

## 任务视图

显式启动 sc 后，立即按[任务视图说明](TASK-VIEW.md#快照更新)为当前工作单元提交首个快照。唯一展示路径为 show_sc_task_view(snapshot) -> ui://survey-corps/task-view -> 宿主内嵌 iframe；禁止本地 HTML、文本、Markdown、Mermaid 等替代视图。

- 工具缺失、MCP App 无法加载或调用失败时，将工作单元置为 blocked，停止角色启动和交接；报告实际错误及恢复条件。只有插件和 MCP Apps 已启用、工具在可用的新会话中可调用后才能重试。
- 编排者在角色启动、交接、状态、风险、证据变化及实际操作文件切换时串行提交完整快照。遥测由 MCP 服务端按请求采集，编排者不采集或填入快照。视图仅展示，不改变状态、交接和完成门禁。
- `view_id` 固定为 `sc-task-view:<work_unit_id>`，不是路径或文件名。
- 全局 blocked 的合法来源包括已确认的 P0/P1、未授权执行、任务视图 MCP 不可用、subagent 不可用或交接证据无法回收。

## 高风险与完成门禁

新模块、公共 API、数据库或迁移、权限、缓存/MQ、金额/事务、不兼容变化和不可逆操作均属高风险。按[高风险门槛](WORKFLOW-PROTOCOL.md#高风险门槛)确认方案后才可实施；确认 P0/P1 立即冻结受影响操作。

编排者核验所有选定角色及交接已完成、验收退出标准满足、当前范围未关闭的阻断项和高风险项为零，才可进入 workflow_ready。代码改动还须回收同一最终工作单元、基线、范围和适用环境下的 CR 明确通过及 QA conclusion=pass、交接状态 qa_passed；相关修改后重做受影响的审查和测试。未运行、条件通过、证据不足或用户接受风险均不能替代通过。按[收尾规则](WORKFLOW-PROTOCOL.md#收尾)报告。

代码同步、发布预检、生产发布和部署后观察由用户或授权方负责，不属于完成门禁。
