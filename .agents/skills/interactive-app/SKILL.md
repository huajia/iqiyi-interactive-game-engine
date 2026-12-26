---
name: interactive-app
description: 为手机互动游戏选型、完善参考设定、实现玩法、改稿、绑定节点、处理媒体和试玩复测。用户提到本引擎、手机触控、影游、帧率或游戏 QA 时使用。
---

用具体动作选型。例如在引擎根目录执行 `node tools/engine.mjs doctor --focus "桃豆选稿和涨粉"`。Windows PowerShell 管道末尾加 `| ConvertFrom-Json`。选稿验证直接跑 `node examples/role-draft-check.mjs`。已有脚本想先试玩，用 `--focus bundle`。已有工程加 `--project PATH`，PATH 是 project.json。先用返回的一项建议。需要步骤才加 `--expand`，排查依赖时加 `--full`。不要依次打开全部手册。

- 给了参考，先推演玩家的首次动作、反馈、误解和重试。只讨论时到这里为止。确认制作后，以主线串起行动，故事和操作并行。
- “导出文字润色”走改稿块。“文本试玩”走规则模拟。“节点绑定”说明玩法、骨骼或模型。命中后按同一块的检查收尾。
- 改规则优先 `node tools/engine.mjs qa --project PATH --focus text`。涉及观感与手感，构建后用 visual 或完整 qa。按真实输入验证首个动作、主线、停滞提示、失败重试和恢复。
- 复现缺陷后修复并复跑。同一处看不懂就补场内暗示。审美建议留作取舍。报告区分已测、待复核和未覆盖，桌面模拟不能证明手机性能。
