# 神犬大黄狗 1.0 版本汇报

**从 0.5.1 升级到 1.0.0**　2026-12-21

这次更新围绕一条制作流程展开。先把模型和贴图导入并核验，再让场景里的物件正确运动和响应操作，最后在打包前检查候选素材。已有项目可逐项接入。运行时继续使用 JavaScript 和同一条 FrameHost 调度。

## 这一版交付了什么

| 开发任务 | 入口 | 适用边界 |
| --- | --- | --- |
| 制作一批模型 | `tools/asset-plan.mjs`、`tools/scene-compiler.mjs` | 核对来源、必要节点、材质、动作、挂点与面数，生成制作报告和运行文件。授权字段仍由创作者核实 |
| 让角色或道具动起来 | `openSceneAsset`、`mountSceneAsset`、`MotionClock`、`DampedSpring` | Three.js 由作品传入。支持骨骼、动作过渡和局部挂点，时间由宿主推进 |
| 防止穿透和误触 | `SweepWorld`、`PhysicsRelations`、`ActionBuffer` | 高速圆体与静态分段边界用连续碰撞，复合刚体和关节接入 Matter.js。输入缓存按通道只保留最近一次意图 |
| 表现寻路、搬运和交互 | `GridNavigation`、`StationContact`、`CarryTransfers`、`InteractionFeedback`、`createTracers` | 作品决定物品、规则和镜头。表现层只消费已发生的动作，不重复发奖或扣款 |
| 找出卡顿位置 | `FrameMonitor`、`FramePressure`、`ResidentCache` | 统计更新和绘制的中位数、P95、峰值，资源按预算释放。占用中的资源会等到归还后再淘汰 |
| 检查可上传内容 | `npm run audit:media`、`tools/pack.mjs` | 图片识别和视频探测在开发机上完成，异常会阻止正式打包 |

## 下载与升级

[纯引擎下载包](https://github.com/huajia/iqiyi-interactive-game-engine/releases/download/v1.0.0/shenquan-dahuanggou-engine-1.0.0.zip)提供源码、类型声明、工具、测试、依赖锁和许可。仓库中原有的两个游戏保持原样，独立引擎包不含游戏、关卡、角色图、示例工程或预览成品。GitHub 自动生成的 Source code 对应仓库快照，需要纯引擎时请选择带版本号的引擎 ZIP。

建议用 Node.js 24 和 npm。运行 `npm ci --ignore-scripts`，再运行 `npm test`。按需从 `src/index.mjs` 或具体模块导入。只做 2D 的入口不必加载 Three.js。复合物理需要由宿主注入 Matter.js。

已有项目主要核对三点。

1. 绘制回调返回 `false` 表示这一次没有提交画面。正常绘制仍可返回 `undefined`。没有画面的帧不会消耗正在等待的输入计时。
2. 静态 Sculta 网格接口继续可用。需要完整层级、贴图和动画时走场景接口，传入 `scene: true` 可让 `compileSculta` 同时返回场景数据。
3. 运行正式打包前先安装下文的媒体检查依赖。使用 AV1 的作品需要重新编码。已发布作品没有被自动迁移。

## 批量制作与运行

从已有 GLB 开始可以直接编译。Sculta 脚本需要额外安装锁定的建模工具。下面的路径由项目自行提供，输出使用新的目录。

```sh
node tools/scene-compiler.mjs assets/model.glb work/model
npm install --prefix work/sculta-deps --no-save --ignore-scripts --no-audit --no-fund sculta-3d@0.4.6
npm run models:compile -- assets/models.json work/models
```

清单顶层是 `schema: 1` 和 `assets` 数组。每项包含唯一的 `id`、相对清单目录的 `source`、`license` 和 `attribution`。用 `require.parts`、`require.materials`、`require.clips` 指定必需项，用 `options.attachments` 和 `options.requiredAnchors` 指定挂点。若有一项失败，整批不会写入目标目录。只有 `runtime/` 中被作品选用的资源需要进入作品，`maker/`、缓存和报告留在制作端。

场景接口读取单内置缓冲的 GLB 2.0 三角形网格、节点变换、镜像、UV、基础色、金属粗糙度与法线贴图，支持内嵌 PNG、JPEG、WebP，每顶点四权重蒙皮和 STEP、LINEAR 动画。变形目标、外链纹理、压缩几何与三次样条需要在导出前转换。自动减面只用于未蒙皮静态几何。相同静态部件可按空间分组绘制，需独立运动时关闭批处理。

```js
import { openSceneAsset } from './src/index.mjs'

const model = await openSceneAsset(THREE, 'assets/model/scene.json', { signal })
scene.add(model.root)
// 在现有更新回调里调用 model.update(deltaSeconds)
// 在卸载时取消 signal 并调用 model.dispose()
```

操作计时从 `monitor.input(key)` 开始，在玩法接受动作时调用 `monitor.applied(key)`，取消时用 `monitor.cancel(key)`。耗时截止到绘制函数返回，真实屏幕显示延迟仍需在目标设备上测量。不要缓存或重放支付、授权、广告和发奖操作。

## 图片文字和视频编码检查

正式打包前检查磁盘上的候选目录。安装 Python 3.13、FFmpeg 和 FFprobe，将两个可执行文件加入 PATH。OCR 使用开发机的 CPU，使用 RapidOCR 安装包内的三个模型，先校验 SHA-256。模型、识别结果和开发依赖均留在玩家包外。图片无需发往识别服务。

```sh
python -m pip install -r tools/qa/requirements.txt
node tools/qa/media-audit.mjs dist work/media-report.json
```

把 `dist` 换成实际构建目录。检查结果必须写在候选目录外。指定 Python 解释器可设置 `QA_PYTHON`。命令遇到错误返回非零状态。独立检查不生成 ZIP，不需要发布授权文件。正式运行 `tools/pack.mjs` 时自动复查，打包授权、大小、文件类型、内容和哈希校验仍然生效。

| 输入 | 检查与定位 |
| --- | --- |
| PNG、JPEG、WebP、GIF | 解码每一帧。透明图合成到明暗底色，大图分块，识别到目标文字写入文件名、帧号、词和位置 |
| SVG | 解析文本节点，再在本机栅格化检查轮廓。纯路径绘制的双横货币图标还会核对笔形 |
| 内嵌内容 | 检查支持的图片 data URL、内嵌 MP4 和声明 MIME 的 Base64 媒体对象 |
| 视频流 | FFprobe 检查各视频轨，编码为 AV1 或标签为 av01 即拒绝。优先导出 H.264、yuv420p 像素格式，音频用 AAC-LC |

图片匹配会归一化全半角、大小写和空白。命中 `game`（含 `GAME OVER` 和包含它的词）、`￥`、`¥` 或 `$` 时报告 `IMAGE_TEXT_FORBIDDEN`。报告里两种人民币符号统一显示为 `¥`。这是项目发布规则，不代表平台官方新增了同一条规则。检查美元符号的范围是图片内容，保留程序里的合法语法。

`VIDEO_AV1_FORBIDDEN` 表示视频编码需要更换。缺少 OCR 依赖、模型损坏、图像或内嵌内容无法完成审查时，检查会失败。打开报告的 `findings` 查找文件和帧号，修正源素材后重新构建。帧号从 0 开始，栅格图坐标以像素计，SVG 的 OCR 坐标对应栅格化结果。正式打包在 ZIP 旁写入 `.encoding.json`，清单里的 `contentAudit` 记录检查状态和帧数。

OCR 可能漏掉很小、遮挡、艺术化或低对比度的字，也可能把装饰图形误读成文字。请复核价格标签、标题和关键画面。运行时动态绘制的文字、任意自定义编码、视频帧内文字和声音内容没有做 OCR。单独做静态结构审计不能替代这一步。

## 验收与限制

- `npm test` 覆盖构件行为。模型测试使用程序生成的最小几何体，验证层级、镜像、材质、骨骼挂点、动作切换、合批、预算和失败回退。
- 装好媒体依赖并运行 `python tools/install-strong-zip-deps.py` 后，执行 `npm run test:media`。测试会调用真实打包器，检查混合大小写 JPEG、透明 PNG、带货币符号的 WebP、路径 SVG、GIF 后续帧、内嵌数据和 AV1 拒绝路径。普通图片配 H.264 视频必须成功打包。
- 这份报告记录开发机上的自动化结果。没有据此推算手机帧率，也不能替代目标客户端的登录、存储和原生交互验收。
