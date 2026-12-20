# SC 工作流协议

首次交接或切换阶段时查阅状态与交接规则；返修、高风险和收尾按需查阅对应章节。角色链、全局阻断和完成条件见 [SKILL.md](SKILL.md)。

## 状态交接与复验

代码改动：`confirmed -> planned -> dev_in_progress -> ready_for_cr -> ready_for_qa -> qa_passed -> workflow_ready`。优化在 planned 后先进入 ready_for_cr 建项，通过后交 DEV 实施，再回 ready_for_cr 复审。

只做需求澄清时，REQ 在 planned 下将需求与验收标准交编排者，完成后标记 passed；编排者核验后进入 workflow_ready。无需 DEV 或虚构 handoff。

任务 state、角色 status 和交接结果 handoff_result 分别记录。顶层 state=needs_revision 表示当前阶段产物需按原范围与基线修订，停止运行角色并用 resume_state 恢复；handoff_result=needs_revision 只要求补齐或澄清交接材料，任务 state 和角色 status 不变。等待用户执行外部检查时角色为 blocked，子技能为 waiting_user；仅需回传证据时不要求用户作决策。

以下是快照 `handoffs` 中的一条普通交接记录。发送方提交 pending，接收方核对工作单元、基线、职责、授权和证据后更新同一记录：

```yaml
work_unit_id: unit-1
from: dev
to: cr
state: ready_for_cr
handoff_result: pending
reference_version: code-v1
```

- `accepted`：接收方接受交接。handoff_id 可选；若已分配，同一交接从 pending 经 needs_revision、重新 pending 到 accepted 均沿用该 ID。独立返工或重新派发交接使用新 ID。
- `needs_revision`：同基线交接材料缺失或可澄清，退回发送方补齐或澄清；角色状态与任务阶段不变。发送方沿用同一记录，重新设为 pending 后交接收方复审。需要额外取证、修改或测试时，按相应返修或复验门禁执行。
- `rejected`：职责、授权或结论不可接受。接收方在 decision 中说明原因、next_action 中写明解除条件；停止交接，编排者按原因重新派发或请求裁决。未解除不得执行，未授权执行优先全局阻断。

基线或证据失效进入 needs_revalidation，resume_state 指向最早失效阶段（dev_in_progress、ready_for_cr 或 ready_for_qa）。已完成的限定返修改变基线时，按下节直接回到 ready_for_cr。

新增角色或重新澄清需求时，保留旧单元历史；仅对未完成单元停止运行角色、将其置为 pending 并将任务记为 cancelled。新建 work_unit_id 和 view_id，关联来源单元、需求版本及失效证据，从 confirmed -> planned 开始。不得在原单元修改角色链或用 REQ 作为复验阶段。

## 返修

常规交接的 files 可选，仅由发送方提供。限定返修必须以最新一条交接为准：工作单元和基线与当前一致，接收方已 accepted，decision、next_action 和 files 非空，列明原因、解除条件和限定文件。路径拒绝 URL、UNC、控制字符和 `..` 段。旧交接不授权新基线。

- CR 阻断：任务及交接 state=cr_blocked，CR 保持 blocked。业务实现、配置、契约和实现单元测试交 DEV（含优化前置审查）；仅独立测试资产及其配置、fixture 或测试预言机问题标记 CR 的 blocker_type=test_assets，交 QA。QA 接受后仅可修复指定资产，不得正式测试或出验收结论。
- QA 未通过：QA 保持 blocked，交接 state=qa_failed 或 qa_conditional。按资产归属返修；交 DEV 时任务保持对应阶段，或用 needs_revalidation 且 resume_state=dev_in_progress。DEV 开始返修前在同一快照将旧 CR 通过状态改为 pending 或保留实际 blocked。

限定返修期间仅接单角色 running。完成后先停止返修角色，更新基线。代码（含测试资产）、配置或契约变化必须经 ready_for_cr 复审，通过后再进入 ready_for_qa 复测原失败及受影响回归。CR 阻断后须有实际返修记录才能复审。仅恢复测试环境或数据由 QA 处理或协调，且 CR 证据仍有效时可直接回 ready_for_qa。

## 高风险门槛

方案协议记录 protocol_id、版本、范围、契约/数据/安全影响、恢复路径、裁决者和状态（draft、needs_user_confirm、confirmed、invalidated）。待裁决时任务置为 needs_user_confirm，协议为 confirmed 才能实施。

对受影响项目按当前基线提供可核验证据；未触及的项目说明影响判断，不伪造通过：

| 项目 | 最低证据 |
| --- | --- |
| 功能与契约 | 已确认验收、API 和业务行为影响 |
| 质量与测试 | DEV 的构建/静态检查/实现单元测试；QA 的独立主路径、边界和受影响回归 |
| 安全与数据 | 权限与输入输出边界、数据不变量、迁移或补偿 |

P0 是已发生或迫近的生产中断、重大安全事件或数据损坏；P1 是已发生或迫近的关键契约、权限或核心流程失效。确认 P0/P1 后冻结受影响操作，记录 event_id、影响、责任人、证据和恢复条件；修复后从最早失效环节重新验证。

## 收尾
- 缺少权限、环境、依赖或关键决策，或连续两轮修复同一阻断无实质进展时，停止尝试，报告工作流未完成、阻断证据、已尝试动作和恢复条件。暂停或取消也不算通过。
- 通过[完成门禁](SKILL.md#高风险与完成门禁)后报告最终基线、已验证及未验证范围、所选角色的完成证据和未关闭阻断数（0）。代码改动必须分别列出 CR 与 QA 通过证据。
