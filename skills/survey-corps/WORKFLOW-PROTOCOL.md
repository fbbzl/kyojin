# SC 工作流协议

只在高风险门槛、暂停/复验、新工作单元或 CR/QA 返修涉及相应细节时阅读。本文件补充 [SKILL.md](SKILL.md) 的最小角色链、交接和完成门禁。

## 状态、交接与复验

代码改动主链状态为 confirmed -> planned -> dev_in_progress -> ready_for_cr -> ready_for_qa -> qa_passed -> workflow_ready。优化先由 planned -> ready_for_cr 进行前置审查，再进入 dev_in_progress，实施后回到 ready_for_cr。REQ-only 工作在 planned 完成需求交付后进入 workflow_ready。

全局 blocked 只用于 P0/P1、未授权执行、任务视图 MCP 不可用、subagent 能力不可用或交接证据无法回收。CR 阻断用 cr_blocked；QA 失败或有条件通过用 qa_failed 或 qa_conditional，均不得进入完成状态。state 表示工作流阶段，角色 status 表示执行状况，handoff_result 表示交接是否接收。

基线或证据因需求、实现、配置、依赖、迁移、契约、权限、安全、数据、测试证据或环境变化而失效时进入 needs_revalidation，并以 resume_state 指明最早失效的已支持阶段（dev_in_progress、ready_for_cr 或 ready_for_qa）。同一基线下只需补充或澄清材料时，交接设 needs_revision，不改工作流状态。等待用户执行外部检查时，角色为 blocked，子技能状态为 waiting_user；这不等于 needs_user_confirm。

交接记录至少包含以下字段；接收方更新同一记录的 handoff_result：

```yaml
handoff:
  work_unit_id: unit-1
  from: dev
  to: cr
  state: ready_for_cr
  handoff_result: pending
  reference_version: code-v1
```

同一交接从 pending 变为 accepted 时保留 handoff_id；返工使用新 ID。可选 files 只列交接方明确提供的路径，不从摘要、证据或操作文件推断。返修交接必须提供与当前工作单元和基线一致的非空 work_unit_id、reference_version，非空 files 路径列表、decision 和 next_action。files 拒绝 URL、UNC、控制字符和 .. 路径段。

如需新角色或重新澄清需求，创建新的 work_unit_id 与 view_id，记录来源单元、需求版本和失效证据。先停止旧单元运行角色并置为 pending，再标记旧单元 cancelled。新单元从 confirmed -> planned 按本轮链路重新过门禁；不得通过修改既有角色链或用 REQ 作为同单元复验阶段恢复。

## 返修

QA 只能在 CR 通过后开展正常测试准备、异常复现和正式测试。CR 因独立测试资产受阻时：

- CR 保持 blocked 和 blocker_type=test_assets，在交接中限定文件、原因和解除条件；交 QA 的记录使用 from=cr、to=qa、state=cr_blocked、handoff_result=accepted。
- QA 接受该交接后，只修复指定独立测试资产，不正式测试、不出验收结论；资产改变后回 CR 复审。优化链的前置 CR 阻断交 DEV 处理时遵循同一限定返修规则，接收方为 DEV。
- CR 复审前须能观察到获授权的限定返修；基线变化后，旧交接不授权新基线。

QA 交 DEV 返修时，QA 保持 blocked，交接状态为 qa_failed 或 qa_conditional；旧 CR 的 passed 在实现基线变化后失效。DEV 修复后更新基线并进入 ready_for_cr，CR 复审通过后才回到 QA。仅恢复测试环境或数据且 CR 证据仍有效时，QA 可直接复测。返修后复测原失败及受影响回归。

问题按资产归属：业务实现、配置、契约和实现单元测试交 DEV；独立测试资产、fixture、测试预言机、测试环境和测试数据由 QA 处理或协调。CR 未通过时，仅限定独立测试资产返修例外可启动 QA；其他测试不得提前进行。

## 高风险门槛

高风险范围包括新模块、公共 API、数据库或迁移、权限、缓存/MQ、金额/事务、不兼容变化和不可逆操作。需求或验收未确认时先由 REQ 收敛。实施前建立最小方案协议，包含 protocol_id、版本、范围、契约/数据/安全影响、恢复路径、裁决者和状态 draft | needs_user_confirm | confirmed | invalidated；未到 confirmed 不实施。

对受影响项目按当前基线提供可核验证据；未触及的项目说明影响判断，不伪造通过：

| 项目 | 最低证据 |
| --- | --- |
| 功能与契约 | 已确认验收、API 和业务行为影响 |
| 质量与测试 | DEV 的构建/静态检查/实现单元测试；QA 的独立主路径、边界和受影响回归 |
| 安全与数据 | 权限与输入输出边界、数据不变量、迁移或补偿 |

P0 是已发生或迫近的生产中断、重大安全事件或数据损坏；P1 是已发生或迫近的关键契约、权限或核心流程失效。确认 P0/P1 后冻结受影响操作，记录 event_id、影响、责任人、证据和恢复条件；修复后从最早失效环节重新验证。

## 完成与返修闭环

编排者在全部门禁满足后才进入 workflow_ready。代码改动场景要求 CR 和 QA 由独立真实 subagent 完成；CR 明确通过，QA conclusion=pass 且交接状态为 qa_passed；两者绑定相同最终工作单元、基线、范围和适用环境，最后一次相关修改后已重做受影响审查与测试。当前范围内 CR 阻断、高风险项、QA 阻断 Bug 和其他角色阻断均须为零，验收退出标准全部满足。无代码改动时完成实际所选角色及其适用门禁。

CR 未通过时，实现或单元测试问题回 DEV，再由 CR 复审；独立测试资产按上文限定交 QA 修复。QA 未通过时按资产归属返修；代码、配置或契约改变后必须经 ready_for_cr -> ready_for_qa；只恢复测试环境/数据且 CR 证据仍有效时可直接复测。

缺少权限、环境、依赖或关键决策，或连续两轮修复对同一阻断没有实质进展时，停止尝试，记录阻断证据、已尝试动作和恢复条件，只能报告工作流未完成。用户暂停或取消也不算通过。最终报告列出最终基线、CR 与 QA 通过证据和未关闭阻断数量（必须为 0）；无代码改动时列出所选角色的完成证据和未关闭阻断数量。同步、发布和运行观察不是完成门禁；若操作改变代码基线，进入 needs_revalidation。
