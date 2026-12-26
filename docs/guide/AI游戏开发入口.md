# AI 游戏开发入口

## 先决定玩家要做什么

收到设定、参考或讨论邀请，先说清想借鉴的具体体验、第一分钟的一次动作与回应、一次可能的误解、一次失败重试。列清已定内容和仍需取舍的部分。讨论阶段不自动开工。已经要求制作时，直接用已有决定推进。

非开放世界优先安排一条可跟随的主线。每个时刻只有一个最值得做的动作。把奖励先拿掉，检查这个动作本身是否有趣。允许多种打法。剧情可以边听边操作，靠事件向前走。停滞才在场内给暗示，成功就收回。手机第一眼看主体和可操作物，信息贴着对象出现，避免把游戏拆成网页卡片。

有成熟游戏或录像参考时，先找相隔一段时间的两个时刻。写清前一刻亲手争取了什么，放弃了什么，后一刻能做的事发生了什么变化。分开记下画面能证明的事实、推测与新题材的设计。例如护送失败也可能得到新线索，回城后可以追查。映射时保留代价、线索用途和失败后仍想尝试的理由。列出暂时没移植的机制。外观相似、能通关或跑了很多组合，都不能证明这个关系成立。

用同一开局只改一个动作，之后做同样的操作，比较后来可选的行动或世界反馈。在 qa/play.mjs 导出 `contrasts=[{left:'救援',right:'绕行',key:'可用路线'}]`。两条 cases 使用同一个 seed 和相同步数，只改一处 send、value 或 move，并在后续行动、等待或重开后分别对最后一步的同一业务字段写 expect。运行 text QA，报告保留决定步与两边的实际值。如果差别只在分数，继续问这笔分数后来能换来什么。测试能证明所测状态发生了改变，乐趣与可感知性仍需实玩。

如果所有组合都可玩，且能用单项数值比较，可在 qa/play.mjs 再导出 `choiceGrid`。例如 `export function choiceGrid(){return {metric:'到达人数',choices:[['桥','船'],['救援','抢修']],score:actions=>simulate(actions).arrivals}}`。每条路线从同一初态调用作品自己的规则，固定随机种子，返回越大越好的有限数值。text QA 最多枚举 65536 条组合，固定其他操作逐个检查。noEffect 指这一处对该指标完全没影响，alwaysBest 包含并列，strictlyBest 是每组都严格领先，neverBest 是从没拿到最高。报告供设计复核，不据此判定缺陷。分支会改变可选操作时用 contrasts，不要伪造不可达组合。

## 先看一条选型建议

doctor 的 advice 会显示现有依赖、优先入口和第一次验证。由 AI 结合作品决定，不自动安装、换引擎或要求开发者预选。已有 Three、Pixi 或其他渲染器先核实它实际负责的场景。新作品从最关键动作开始。原生画布负责简单交互，顺播优先原生视频，图层多看 Pixi，复杂 2D 场景可选 Phaser。3D 需求再核对 PlayCanvas、Babylon.js 或既有 LayaAir 工程所需的具体模块。标签只是线索，不能代替成本比较。

高负载先分清 CPU、重复解码、像素填充或批次开销。需要大量并行计算再考察成熟引擎的 WebGPU 后端。用同一场景比较目标机帧时、资源量、画面和回退。现有静态模块只验证了 Canvas 与 WebGL，未集成 Compute。修改已有入口优先于另造一套命令、编辑器或渲染后端。

## 一个任务用一个功能块

选型先用 `node tools/engine.mjs doctor --focus "任务"`。拿到入口、验收点后即可开始，`--expand` 只返回当前任务的步骤或一段说明。工程诊断另用 `--project PATH --full`。

- 文字改稿用 `node tools/qa/cli.mjs copy --project PATH`。在返回的表里只改 revision，同一命令加 `--edited FILE`。FILE 用返回的工程相对路径。每次新建修订目录，生成的修改计划不直接写回源码。另测超长文字和小屏遮挡。
- 节点绑定按对象选一种。玩法对象注册 nodes，用 g.node 查找。2D 骨骼挂点按同一姿态采样。3D 模型用资源编译清单和 scene.anchor。写清“模型节点绑定”即可跳过其他分支。
- 扫码试玩先用 `node tools/phone-preview.mjs interfaces`，再执行 `node tools/phone-preview.mjs PATH IP`。只在可信局域网指定本机 IP，生成二维码后需要用真机实玩。二维码使用 Python 和 OpenCV，服务 20 分钟后关闭。
- 左右手操作、音频剪辑、视频衔接、大地图和媒体打包也可直接用自然语言命中。先验证一条完整的动作路径，遇到具体问题再切换功能块。

## 写玩法只从一个入口开始

新工程先查 `node tools/engine.mjs doctor --focus game`。在项目目录按返回命令生成可双击的页面，替换命令中的引擎路径，允许使用 `work/quick` 这样的新子目录。加 `--expand` 可直接拿到入口代码与 HTML。示例目录仅提供模块，规则测试在 [play.mjs](../../examples/play-session/play.mjs)，示例页面由构建命令生成。

直接看 [可运行的规则](../../examples/play-session/rules.mjs) 和 [画面](../../examples/play-session/entry.mjs)。原生画布由 createGame 管理帧、暂停、可见性、分辨率预算，按配置接音频、双指和下载调度。节点可以是游戏数据、场景对象或视图。不同作品没有统一皮肤。

```js
import {createGame} from './src/game.mjs'
const game = createGame({
  canvas, ctx, controls:true, nodes:{hero,door}, initial:'find',
  states:{
    find:{
      focus:'door', hintAfter:3,
      update(g,dt){
        if (hero.walk(g.move,dt)) g.progress()
        if (hero.near(g.node('door'))) g.go('open')
      }
    },
    open:{on:{primary(g){ door.open(); g.go('inside') }}},
    inside:{enter(g){ g.after(.3, () => hero.lookAround()) }}
  },
  draw(g){ paintWorld(g.layout,g.cue) }
})
```

- 用 g.node(name) 取已登记对象，g.emit(name,value) 触发当前状态的 on 处理器。g.on、g.after、g.own 和 g.signal 绑定当前状态。切换时撤监听、计时和异步工作。在异步回调前保存当时的 signal，结束后先检查 aborted。enter 或 exit 中继续切换用 g.after(0,fn) 放在新状态的 enter。不可在 exit 安排下一状态的动作。
- 原生入口默认 60 Hz 固定步长，dt 和 after 用秒，g.ms 用毫秒。controls 开启后按 move、primary、secondary、swipe、pause 分工。移动用 g.move，出招由状态响应。主循环只开一个。用 g.fx.push 和 sample 画命中、收益飞行，实际奖励只在游戏逻辑结算一次。
- 已有主循环或无画面测试用 external:true，每次从外部调用 g.step(dt)。用 g.moveTo(x,y) 和 g.emit 输入动作。旧游戏可先接 createPlaySession 或 FrameMonitor。接外部渲染器时保留该引擎的循环。退出要 dispose。
- 给 createGame 传 cache 即接 cache.pipeline 的后台调度。音频传 audio.context 工厂或同一个 AudioContext，第一次真实触摸中直接恢复。SampleAudio 默认绑定，已有统一管理者可选 autoUnlock:false。音视频元素的播放授权另由对应播放器处理。保持玩家静音和手动暂停决定。

## 手机上先让动作说话

有 ctx 的原生 createGame 默认画手机控件。场景只声明当前可用的动作。没有出招时不显示出招键，退出暂停后恢复原布局。已有完整按键画面的项目用 ui:false 保留自己的绘制，controls:false 退出双指控制。已有 Pixi、视频或 3D 主循环可在现有 Canvas HUD 调 phoneTargets、phoneHit 和 drawPhoneUI，复用同一份布局与坐标。原有 DOM 语义按钮可以继续承载焦点、读屏和输入法。避免把视觉界面交给浏览器默认按钮。

| 场景 | 玩家先看到什么 | 接法 |
|---|---|---|
| 选择、探索、影游 | 正在变化的道具或人物，再到附近的动作 | hud.buttons(g) 返回带屏幕坐标的动作。spot:true 用小标记配大热区。文字作为对象的名字或选择的后果 |
| 移动、对战、运动 | 左手方向、右手出招，按下有反馈 | hud.move 与 hud.primary，副动作才开 secondary。只用滑动时保留 on.swipe。按下拖出原键松手取消 |
| 暂停、声音、重试 | 功能图标，主要动作可带简短动词 | pause、play、sound、retry、close、check、guard、strike。带字默认 face:'crest' 用徽章与短动词，face:'plate' 使用实色动作键。ui.palette 取作品主色，ui.paintIcon(ctx,target,ink) 返回 true 可绘制专属图案 |
| 第一次不会操作 | 目标附近一次点按、蓄力圈或移动轨迹 | hud.hint 的 kind 可取 tap、hold、drag、swipe。target 对应控件或传 x、y。dx、dy 表示移动量。hintAfter 用秒。玩家操作时收起，取得进展调用 g.progress()，进入新状态重置 |

```js
// 在当前状态里声明，引导不锁定玩法。
hud: {
  move: true,
  hint: {target:'move',kind:'drag',dx:76,dy:0},
  buttons: g => [{id:'inspect',spot:true,x:door.screenX,y:door.screenY}]
},
on: {inspect(g){ g.go('inside') }}
```

默认热区最短边至少 48 CSS 像素，主动作直径至少 60，带字键默认高 58。这些是本引擎的手机设计基线。小屏先减同时出现的动作，避免缩小按钮。静态键面只在样式、分辨率档或内容变化时重画，缓存上限 12 张小图，动摇杆与自定义图标实时绘制。画面 QA 报告包含原生控件和 Canvas 热区、遮挡、示意与缓存次数。网页按钮、说明文字命中后看截图复核，剧情对白与必要的功能说明照常保留。

## 让一次操作留下可核对的结果

用 g.impacts.record({id,target,group,at:g.ms,before,after,x,y,kind,direction,label}) 报告真实变化，坐标用命中时的屏幕位置。相同对象同一阶段、同类型同标签、间隔小于 320 毫秒时累计一笔。换怪或刷新后换 group。按实际差值计数，连击标记表示已合计的次数。damage、critical、loss、heal、gain 各有颜色和正负号。ui.avoid(g) 返回人脸、字幕等要避开的矩形。收益飞行沿用 g.fx，规则只结算一次。外部循环可直接用 createImpactNumbers。

文本用例按题材导出 loops 数组，步骤写 loop 与 expect。声明过的范围缺少断言会失败。

- instant 核对首次出手造成的真实变化，例如对方剩余数值。关掉声音再检查玩家能否看懂归属。
- round 核对本局投入之后下一次同类操作的不同结果。只看到升级按钮变色还不够。
- return 用 reopen:true 保存并销毁旧实例，再执行 create(seed,saveData)。模拟器提供 save()。核对本局重置和长期保留。没有跨局成长的短篇可只声明适用范围。内存回访仍需补实际存储与冷启动复测。

## 桃豆对话与短期记忆

选稿看 [一次生成两份备选](../../examples/role-draft.mjs)。普通对话用 reply，分支选稿用 draft。accept 只能做纯校验，禁止在校验回调里写存档、发奖励或改变进度。取消无法撤销调用方已经做出的外部改动。draft 的候选等玩家选定才提交。select 成功返回 accepted 后，turn 和 snapshot().turn 都是数字轮次。用作用域与 entryId 做去重键，一次性保存选中内容、进度和收益。退修用 discard，取消或迟到、格式不符、重复点击都不产生新结算。

项目负责取得官方 Bridge、当前账号与分支的匿名隔离键，以及用户选中的 {id,name}。使用本地目录推荐角色前用 TaodouRoles.list 核对当时可用结果。每次进入角色场景新建实例。切账号、换角色、离开分支时 dispose。桃豆仅在对应平台环境可用，模拟回复不进入成品。

```js
import {createRoleScene} from './src/taodou-scene.mjs'
const actor = createRoleScene({bridge, scope, role, card, saved, accept:checkIdentity})
const r = await actor.reply({input, scene, topics, signal, voice:true})
if (r.status === 'accepted') {
  present(r.text)
  persist(actor.snapshot())
  if (r.audioUrl) queueVoice(r.audioUrl)
}
```

scope 由作品按账号和剧情分支隔离，角色身份另行加入存档校验。card 只放角色边界。默认上下文上限 1200 字符，最多 2000，最近的完整轮次和匹配话题优先。字符数与模型 token 数不同。自由输入先送官方内容检查，首次发送前 get 再核对姓名与编号。回复的一致性由作品的 checkIdentity 判断。cancel 立即结束等待，保留草稿，迟到回调不得写回。底层请求结束前同一桥接不会发送第二笔。语音无法播放时保留文字，切场停止语音。不补发、代选其他角色或推断玩家决定。固定选项应能独立推进，配音不要占用输入。

直接用 TaodouRoles 时，speak 接自己组好的 pe，send 自带短历史，避免两份历史叠加。重度叙事按需使用 createTavern 的 prepare、commit、forget 和 snapshot。复测入口为 tests/role-scene.test.mjs，覆盖取消、错人、审核、回访和拒绝。账号、原生生成与声音要在目标设备另测。

## 按改动选择证据

```powershell
node tools/engine.mjs doctor --project PATH
node tools/engine.mjs qa --project PATH --focus text
node tools/engine.mjs qa --project PATH --focus visual
node tools/engine.mjs qa --project PATH --focus cuts
node tools/engine.mjs qa --project PATH
```

PATH 是工程的 project.json。日常 preview、verify 和允许的 release 都执行首屏与旋转检查。qa 再跑小屏、平板、媒体解码、已声明的能力与路线。没有路线会记录缺口。仅执行文本迭代无需浏览器启动和截图。

| 需要判断 | 入口 | 如何验证 |
|---|---|---|
| 数值、节奏、胜负和分支 | text | 复用线上规则，创建 [qa/play.mjs](../../examples/play-session/play.mjs)，导出 create(seed) 和 cases。每一步断言状态或业务值。报告记录种子、输入、模拟时间和第一个差异。作品负责把 seed 交给自己的随机数生成器。 |
| 触控、构图、旋转、音画 | visual | [qa/journey.json](../../examples/play-session/journey.json) 用物理屏归一化坐标回放。每步等可见对象或 data 属性。createGame 自动写 data-scene、data-paused。双指、宿主、重试及更复杂路径可用 browserAdapter。 |
| 影游剪辑 | cuts | 用下节的真实边和预滚信息核对，每段同时保留段内候选切点。 |
| 未指定或混合问题 | 默认 | 有文本用例就连同画面一起跑。focus 也可传简短中文任务，纯数值类且有用例时走文本，画面或混合需求保留画面检查。 |

自动检查以源码调用、文件量和当前产物决定关注点。16 MiB、100 个文件、单文件 8 MiB 任一命中会增加资源检查，属于可调经验阈值。experience.tags 可补充 action、sports、map、3d、pixi、film。明确开放世界用 experience.openWorld。源码信号不算运行证据。报告在工程的 reports 配置目录下，automatic、text、edit 和业务 QA 分开保存。

AI 自己看有代表性的实战帧，先猜动作再读说明。证实的缺陷修复后复跑同一输入。看不懂就在犹豫点给动作或因果暗示。审美建议保留取舍。性能、打击感与真实客户端需对应证据。只看标题画面不能判断游玩观感。

### 让当前 AI 或指定 CLI 复核

先看本次报告的 id、实际输入与截图。将报告和选定截图列为 evidence，每项有唯一 key 与工程相对路径 file。用 `tools/qa/review.mjs` 的 `triage(review,run)` 检查反馈。run 包含 id、evidence、instructions。review 包含相同 id、reviewer 和 items，每项提供 kind、observation 和 evidence 键数组。bug 要复现并修复，confusion 在场内补示意，taste 保留取舍，risk 补证据。

只有明确选择外部评审时才调用 `reviewWithCLI(run,{root,executable,args})`。用绝对路径指定可信的可执行程序，模型参数由调用方提供。程序从标准输入读取 JSON 并向标准输出返回 review。失败直接报告，不换模型。复测先核对产物和证据与本次运行一致。

## 影游衔接与打包

提供 qa/cuts.json，或指定 qa.cuts。root 可用工程相对路径，clips 指向最终播放文件。edges 来自真实剧情图，含重试、选项等关系。例子中的第二段含 0.4 秒预滚，按实际播放时长换算接管帧。in、out 是片内秒数，out 不包含。固定帧率素材优先。

```json
{
  "root":"dist",
  "clips":{
    "a":{"file":"film/a.mp4","phrases":[[0.3,1.4,0,"你听见了吗"]],"speech":true},
    "b":{"file":"film/b.mp4","span":12,"overlap":0.4}
  },
  "edges":[{"from":"a","to":"b","kind":"continuous"}]
}
```

为需要转写的片段加 `speech: true`。安装 faster-whisper、NumPy 和 FFmpeg，设置 QA_WHISPER_SMALL 指向本机已备好的 small 模型目录及 QA_PYTHON 指向解释器。使用版本唯一的目录名作为缓存版本。运行 cuts 时自动逐词对帧，不联网下载权重。没有配置模型时仍可复用已有转写，缺失的语音证据需单独核对。

continuous 检查连续动作。cut、choice、retry、blend 等保留证据。报告提供接管前后帧、预滚采样、热图、变化区域与台词帧。可读入 edit/words 下按媒体 SHA-256 命名的本地转写 JSON，字段为 sha256、model、words，词条格式为词、开始秒、结束秒。存在独立人声可指定 audio。叠化、游戏遮罩和玩家提前触发还要看实际合成。相似度只用于定位，不自动改台词或剪片。

构建先 prepareAsset(source,{work})，再依据返回的 Buffer 写入、生成大小、文件名、哈希与清单。planVersionedAssets 已自动执行。普通 MP4/M4A 尾置索引经 FFmpeg 流复制前移，核对逐流内容和时长等属性。PNG 仅在压缩变小且解压字节一致时替换。原片保留。自定义构建的散装视频在 preview/release 后段补检查，检测到内容寻址或清单绑定时必须前移到自定义构建生成清单之前。片段式封装、加密包和嵌入数据在封装前处理。原有 JS 压缩候选与 ZIP 存储、Deflate、可用的强压缩缓存继续比大小。降低码率、分辨率和改台词属于内容决定。

## 需要时再打开的能力

| 遇到的问题 | 复用入口与边界 |
|---|---|
| 2D 原生和 Pixi | createGame 或已有 FrameHost。createPixiLayer 静止时跳过绘制，状态变化后 invalidate，不开独立 ticker。 |
| 3D 场景 | 先复用已有渲染器。正交地图用 partitionTerrain 与 visibleTerrain，按三角形完整包围范围裁剪，透视镜头用后端视锥。移动、传送、镜头转向分开测。 |
| 资源与视频 | createMediaCache 默认自适应，显式并发或外部调度按项目约定。createDecodePool 以版本和解码参数为键，闲置预算独立于在用资源。createVideoTrack 预取字节，单元素切段。叠化确实同时用两路时单独复核。 |
| 低端设备 | FrameMonitor 统计提交间隔、CPU 与输入到画面响应。AdaptiveQuality 观察持续压力降档、稳定后恢复。渲染降档不降低玩法更新频率。GPU 和真机不能靠桌面推断。 |
| 可选引擎 | 从 [插件与实测样例](../../tools/qa/verify-mobile-engines.mjs) 只取所选工厂。loadMobileRenderer(registry,kind,factories,options) 延迟创建，现有实例用 mobileRendererPlugin。资源、主循环、销毁各有一个所有者。 |

Phaser 保留声音管理器、场景与循环，观察 prestep 到 postrender。Babylon.js 使用硬件缩放。PlayCanvas 设置 RESOLUTION_FIXED 后按物理像素调整设备。LayaAir 3D 在已初始化的 Laya 命名空间挂舞台组件，使用 Config3D.pixelRatio，要求默认分辨率模式，检查内置渲染目标。三者共用画质策略。低画质下优先保留主角、交互物和字的清晰度。避免同时开启另一个动态分辨率控制器。

### 外部引擎只选静态模块

Pixi 继续走 [工场版](../pixi-workbench.md)。其余四个引擎在构建时用 `python -B tools/install-mobile-engine.py phaser` 安装相应的已固定版本源码。可选 phaser、babylon、playcanvas、layaair。给 compactRuntime 的 profile 加 renderer 字段，作品使用 `import Engine from 'mobile-engine'`，只装一个。独立 esbuild 环境使用 tools/static-renderer.mjs 的 staticRendererPlugin(kind)。外层 loadMobileRenderer 只控制实例生命周期。[可运行的四个工厂](../../tools/qa/mobile-renderer-fixture.mjs) 是集成验证用法。

| 模块 | 静态构建范围 |
|---|---|
| Phaser | Core、图形、图片、精灵、文字和声音。使用 new Engine.Session，场景引用 this.session。去掉从文本执行场景和脚本插件的加载器 |
| Babylon.js | WebGL、Scene、FreeCamera、CreateBox、材质及纹理等选定导出。关闭运行时脚本、Native 和依赖 Worker 的 Basis、KTX 加载器。提前转换纹理。自定义着色器替换用 @slot(1) |
| PlayCanvas | AppBase、AppOptions、WebglGraphicsDevice，按需注册 Render、Camera、Light。避免带入全量 Application 的脚本、压缩解码和点云后台线程 |
| LayaAir | TypeScript 源码构建 3D WebGL，走页内加载。原始场景 JSON 在构建时用 tools/renderer-names.mjs 的 convertLayaData 转字段，值保持原文。自定义序列化仍需单独验证 |

目标是手机触控，未带入外接手柄协议。构建只替换选中库的内部名字与对应静态键，保留作品源码、系统接口与第三方许可。别名清单在 work/renderer-aliases 下。旧代码引用上游 API 时按清单迁移，字符串事件也需核对。碰撞、动态执行、Worker 或未兼容内容仍拦截。原包和远端脚本不能当回退。通过 node tools/qa/verify-mobile-engines.mjs 加所选名称验证，或装齐后无参运行。它对同一构建做发布规则审计和严格内容安全策略下的 Chrome 实跑。完整作品另做发布检查、权限与设备实测。触屏集成验证运行 node --test tests/phone-play.test.mjs。

核对上游可从 [Chrome 自动播放策略](https://developer.chrome.com/blog/autoplay/)、[Phaser 声音管理器](https://github.com/phaserjs/phaser/blob/master/src/sound/webaudio/WebAudioSoundManager.js)、[Babylon.js](https://github.com/BabylonJS/Babylon.js/releases)、[PlayCanvas](https://api.playcanvas.com/engine/classes/GraphicsDevice.html)、[LayaAir](https://github.com/layabox/LayaAir/blob/v3.4.5/src/layaAir/Config3D.ts) 开始。
