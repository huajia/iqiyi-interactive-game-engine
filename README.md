# 手机互动游戏引擎

让 AI 从玩家要做的动作出发，选一组工具，改完就能复测。开发者决定体验和取舍。运行时按需导入，构建、诊断和试玩工具留在包外。

## 先试一个任务

使用 Node.js 24，执行 `npm ci`。视觉 QA 需要 `npx playwright install chromium`。媒体处理按需安装 FFmpeg，接缝分析使用 Python、OpenCV 与 NumPy，可用 QA_PYTHON 指定解释器。

```sh
node tools/engine.mjs doctor --focus "导出文字润色"
node tools/engine.mjs doctor --focus "2D 骨骼挂点" --expand
node tools/engine.mjs doctor --focus "横屏双指操作" --project PATH
```

PATH 指工程的 project.json。第一条只查建议，不写文件。默认返回入口和验收方法。加 `--expand` 只展开当前功能块，加 `--full` 查看工程依赖和完整诊断。AI 可直接从 [SKILL.md](.agents/skills/interactive-app/SKILL.md) 开始。

## 空目录起步

在试玩目录运行 `node ../engine/tools/engine.mjs bundle --starter quick`，将引擎路径换成实际位置。双击 quick/index.html，点主按键切换场景。生成的 quick/main.mjs 可直接改，已有同名目录不会被覆盖。

- 试玩目录无需安装依赖。复用引擎已有的构建工具。新示例改完 main.mjs 后执行返回的 refresh 命令，例如 `node ../engine/tools/engine.mjs bundle --refresh quick`。保留 HTML，构建成功后才替换未手改的示例脚本。旧示例或其他工程用 `bundle src/main.mjs dist/next.js` 另存脚本，再更新页面地址。只处理 JavaScript，未复制素材或执行发布 QA。
- 按返回的 `phone` 命令跑离线触摸预演。引擎需已安装开发依赖，并有 Playwright Chromium 或 Chrome。新示例用 `node ../engine/examples/phone-check.mjs quick/index.html primary=lit primary=wait`。改玩法后把参数换成自己的“控件 ID=点击后场景”，只给页面路径就查看首屏控件。脚本按 390×844 和 844×390 分别重开，逐步截到 work/phone-*。适用于首个画布全屏、使用 createGame 手机控件的静态页面。发布前仍需运行项目 QA。
- 入口中可写 `import {createGame} from '@engine/game'`。此短写由 bundle 解析到 src/game.mjs。用 `doctor --focus bundle --expand` 直接看示例代码。
- 任务用具体动作描述，例如 `doctor --focus "桃豆选稿和涨粉"`，本地验证运行 `node examples/role-draft-check.mjs`。Windows 自动化工具读取 doctor 原始 JSON 即可，避免经旧终端再次转码。

## 按任务取用

| 要做什么 | 从哪里开始 | 怎么验收 |
| --- | --- | --- |
| 讨论玩法 | 推演第一分钟，挑出玩家现在能做的一个动作 | 新手误解时，场内线索能否带他回到主线 |
| 做可玩的场景 | [规则](examples/play-session/rules.mjs) 与 [画面](examples/play-session/entry.mjs) 共用 createGame | 状态切换后旧事件、定时器和输入都失效 |
| 做手机操作 | HUD 大热区、双指分工、按压反馈与手势示意 | 小屏偏心点按、拖出取消、旋转往返 |
| 做战斗或成长 | impacts 记录实际变化，反馈层管数字和飞行动画 | 命中、本局、重新进入分别核对，重播不重复结算 |
| 改台词或绑定节点 | 用 doctor 选文字改稿、玩法节点、骨骼或模型挂点 | 检查漏改与占位符，切场或换姿态再查挂点 |
| 做影游 | 单播放器、预取、解码复用、剪辑接缝报告 | 对照每条分支的接管帧、音画与预滚 |
| 接角色对话 | [createRoleScene](src/taodou-scene.mjs) | 核对角色、审核、取消和回访，只提交被接受的结果 |
| 优化性能 | 自适应下载、首屏探针、帧负载与动态清晰度 | 对比首个可操作时间、重复解码、画面复制与静帧提交 |
| 引入渲染器 | 已有工程先查实际渲染器。选用 Pixi、Phaser、Babylon.js、PlayCanvas 或 LayaAir | 仅装所需模块，审计产物，实测真机帧时与恢复 |

## 让 AI 跑完一轮

```sh
node tools/engine.mjs preview --project PATH
node tools/engine.mjs qa --project PATH --focus text
node tools/engine.mjs qa --project PATH --focus visual
node tools/engine.mjs qa --project PATH --focus cuts
```

按改动选一条 QA。省略 focus 时按工程组合运行。规则用 [可复现的操作与断言](examples/play-session/play.mjs)，观感用 [真实交互路线](examples/play-session/journey.json)，视频剪辑提供 qa/cuts.json。预览和验证默认检查启动与旋转。缺少试玩路线时报告保留缺口。复现错误就修复并重测，玩家看不懂就补场内暗示，审美意见单独记录。

构建时先优化媒体，再生成哈希。普通 MP4 可无损前移索引，PNG 仅保留确实更小的结果。预览不生成上传包。音频恢复需要真实手势。桌面浏览器检查不能代替低端安卓与原生平台实测。

[接入与选型](docs/guide/AI游戏开发入口.md) · [章节索引](docs/sections.json) · [源码](src/index.mjs) · [开发工具](tools/engine.mjs)

运行 `npm test` 测试模块，`npm run build` 验证示例构建。文档维护使用 `npm run docs:index` 和 `npm run docs:check`。外部模块按各自许可使用，构建时保留相关声明。
