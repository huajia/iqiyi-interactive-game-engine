# 神犬大黄狗 · 互动影游引擎

**用 JavaScript 制作爱奇艺互动影游和浏览器小游戏。** 引擎能记住玩家的选择，提前加载下一场，在切场前显示选择的结果，还能逐帧检查视频压缩后的画质。项目由社区独立开发，与爱奇艺官方无隶属关系。

## 1.1 更新了什么

- 新增“横屏 · 宿主菜单遮挡”预览与 QA，检查右上角菜单覆盖和触控。
- 同步新版[官方预览组件](docs/official-preview.md)，本地预览仍无需登录或上传。
- 接入 [PixiJS 8.24.0 工场版](docs/pixi-workbench.md)，移除旧版 npm 依赖和动态函数适配代码。
- ZIP 上限提高到 80 MiB，解压后上限为 200 MiB，最多 2000 个文件；预览、审计与打包统一校验。

[阅读 1.1 版本汇报](docs/release-1.1.md) · [下载 1.1 独立引擎 ZIP](https://github.com/huajia/iqiyi-interactive-game-engine/releases/download/v1.1.0/shenquan-dahuanggou-engine-1.1.0.zip) · [查看 1.1 Release](https://github.com/huajia/iqiyi-interactive-game-engine/releases/tag/v1.1.0)

## 1.0 更新了什么

1.0 把建模、动作、碰撞和打包检查整理成可单独接入的构件。项目仍然可以沿用原来的 JavaScript、Canvas 或 WebGL 渲染方式。

| 制作时遇到的问题 | 1.0 提供的能力 |
| --- | --- |
| 导入后部件错位、纹理丢失 | 读取 GLB 节点层级、旋转和矩阵，保留 UV、材质、骨骼和动画，按清单检查缺少的部件与挂点 |
| 高速物体穿过边界、连续点按容易漏掉 | 连续圆体碰撞、复合刚体、约束和按通道保存的短时输入 |
| 道具搬运、命中反馈和镜头动作反复重写 | 搬运动画、批量射线、弹簧、时间轴和交互反馈 |
| 不知道卡顿发生在哪一步 | 记录更新、绘制和输入到提交绘制的耗时，复用静态实例并按预算管理缓存 |
| 图片里的文字、视频内部编码难检查 | 正式打包前离线识别图片上的 `game`、`￥`、`¥`、`$`，按视频流拦截 AV1 |

[阅读 1.0 版本汇报和迁移说明](docs/release-1.0.md) · [下载纯引擎 ZIP](https://github.com/huajia/iqiyi-interactive-game-engine/releases/download/v1.0.0/shenquan-dahuanggou-engine-1.0.0.zip) · [查看发布记录](https://github.com/huajia/iqiyi-interactive-game-engine/releases/tag/v1.0.0)

纯引擎 ZIP 只提供构件、制作与检查工具、必要依赖说明和测试。想试玩《灯塔来信》和《养一个岛》，可以继续使用下方的原有入口。

## 用爱奇艺 App 扫码体验三部作品

**请用爱奇艺 App 内的「扫一扫」扫下方二维码。** 点击二维码可放大。点击封面会打开分享页，网页里无法直接游玩。

<table>
<tr>
  <td align="center"><a href="https://m.iqiyi.com/m5/interactive/channel.html?shareId=NzUzNDQ0MjkzMjY2NDU3MA%3D%3D&amp;tvid=7534442932664570&amp;type=0&amp;rpage=sharepage_new&amp;v=MTg0MjQ5MTAyNQ%3D%3D&amp;social_platform=wechat_friend"><img src="docs/images/iqiyi-anxin.png" width="180" alt="安欣的潜入:狂飙 封面"><br><strong>安欣的潜入:狂飙</strong></a></td>
  <td align="center"><a href="https://m.iqiyi.com/m5/interactive/channel.html?shareId=NDg1NjgxMzM1ODczNDU3MA%3D%3D&amp;tvid=4856813358734570&amp;type=0&amp;rpage=sharepage_new&amp;v=MTg0MjQ5MTAyNQ%3D%3D&amp;social_platform=wechat_friend"><img src="docs/images/iqiyi-panda.png" width="180" alt="熊猫有忧虑 封面"><br><strong>熊猫有忧虑</strong></a></td>
  <td align="center"><a href="https://m.iqiyi.com/m5/interactive/channel.html?shareId=NzI3MDUzMDM3MTI5NDU3MA%3D%3D&amp;tvid=7270530371294570&amp;type=0&amp;rpage=sharepage_new&amp;v=MTg0MjQ5MTAyNQ%3D%3D&amp;social_platform=wechat_friend"><img src="docs/images/iqiyi-suwuming.png" width="180" alt="狠狠控制苏无名 封面"><br><strong>狠狠控制苏无名</strong></a></td>
</tr>
<tr>
  <td align="center"><a href="docs/images/qr-anxin.png"><img src="docs/images/qr-anxin.png" width="180" alt="用爱奇艺 App 扫码玩《安欣的潜入:狂飙》"></a></td>
  <td align="center"><a href="docs/images/qr-panda.png"><img src="docs/images/qr-panda.png" width="180" alt="用爱奇艺 App 扫码玩《熊猫有忧虑》"></a></td>
  <td align="center"><a href="docs/images/qr-suwuming.png"><img src="docs/images/qr-suwuming.png" width="180" alt="用爱奇艺 App 扫码玩《狠狠控制苏无名》"></a></td>
</tr>
</table>

## 在浏览器试玩开源示例

**[玩《灯塔来信》](https://huajia.github.io/iqiyi-interactive-game-engine/lantern/)**　·　[玩《养一个岛》](https://huajia.github.io/iqiyi-interactive-game-engine/)　·　[查看示例源码](examples/lantern)　·　[下载最新源码](https://github.com/huajia/iqiyi-interactive-game-engine/archive/refs/heads/main.zip)

[![灯塔来信。邮差拿着一封信站在码头，远处是即将点亮的灯塔。](docs/images/lantern.png)](https://huajia.github.io/iqiyi-interactive-game-engine/lantern/)

### 玩家刚交出去的信，下一场还在谁手里？

先把信交给园丁，再重玩一次，选自己去敲门。两条路都通往灯塔。第一次，园丁已经拿着信等在门前。第二次，守灯人会向你要凭证。试完可以直接改[这四个剧情节点](examples/lantern/story.mjs)。

| 玩家遇到的问题 | 开发时怎么处理 |
| --- | --- |
| 明明选了另一条路，人物却说着同样的话 | [分支与衔接](docs/story-flow.md)按玩家实际拥有的物件、已发生的事件选场景和反应。分支汇合时仍保留差异。 |
| 点了选项就换场，看不出刚才做成了什么 | 先显示动作和后果，需要时再交代去向。有对白的镜头保留原字幕。用[实走检查](tests/lantern.optional.mjs)查漏反馈、重复提交和串线。 |
| 新画面没出来，字幕已经走了 | [切场预加载](src/story-flow.mjs)提前准备可达分支。等新场景首帧能画出来再交接，过期的请求不能把玩家拉回上一条路。 |
| 想补一个递信、招手的小动作，没必要再做一段视频 | 把角色做成[一张绑好骨骼的 SVG](docs/paper-actor.md)，随动作、表情和手腕位置实时绘制。 |
| 视频压小后，想知道具体哪几秒变糊 | [画质插件](docs/video-quality.md)按显示区域逐帧对照母片，列出低分时间、退步片段和音轨变化。 |
| 最终 ZIP 限 20 MB，想知道还剩多少空间 | 提供最终 ZIP，插件逐文件核对后按整个压缩包的实际字节计算余量。没打包时会明确标为估算。 |

## 一张图里带着骨骼

[邮差 SVG](examples/lantern/courier.svg) 和 [园丁 SVG](examples/lantern/botanist.svg) 各自包含画面、骨骼、权重和试摆动作。普通看图软件能打开，引擎读取同一个文件就能播放，不需要配套 JSON。绘制与自动绑骨在本机运行，不调用生成式模型。

已有分层 SVG 可以直接绑骨。手里只有[平面 PNG](examples/lantern/flat.png) 时，可以试用[自动拆分结果](examples/lantern/inferred.svg)。不需要在原图上画肩线或肘线。适合正面、轮廓清楚、双手双脚可见的平涂 Q 版角色。关节和被挡住的衣服由程序估算，复杂遮挡仍需手工校正。

## 在本机跑一遍

安装 Node.js 22.12 或更高版本，推荐 Node 24。第一次在仓库根目录运行以下命令。

```sh
npm ci --ignore-scripts
npm run lantern
```

浏览器会打开《灯塔来信》。改[剧本](examples/lantern/story.mjs)可以试不同条件，改[播放器](examples/lantern/play.mjs)可以接自己的画面和声音。这个短例子使用程序绘制的场景和真实绑骨 SVG。接入视频时，首帧是否已解码由你的播放器提供。

### 用爱奇艺预览组件检查构建结果

```sh
npm run build:lantern
npm run view:lantern
```

打开终端里的地址，选择“官方预览组件”。首次使用需要联网。预览直接读取构建结果，无须登录或上传。安装[自动检查所需的依赖](docs/story-flow.md#自动走完四条路线)后，运行 `npm run qa:lantern`，检查横竖屏下四条路线的选择反馈、后续选项和结局。

[构建、替换素材与打包说明](docs/story-flow.md#构建和预览爱奇艺影游示例)　·　[项目配置](examples/lantern/project.json)　·　[本地预览的适用范围](docs/official-preview.md)

### 从一张图做一个角色

要用一张 PNG 做出带骨骼的 SVG，再安装以下开发依赖。也可用 `npm run path-studio` 打开图形界面。

```sh
python -m pip install -r tools/path-studio/requirements.txt
npx playwright install chromium
npm run actor -- work/my-actor.svg examples/lantern/flat.png
```

## 继续做自己的作品

- [《养一个岛》完整示例](docs/island.md)包含 48×48 生境、24 种动物、地形编辑、存档和背景音乐。运行 `npm run dev` 在本地试玩。
- [能力地图](docs/capabilities.md)按任务列出 117 个运行时模块，涵盖帧调度、资源、动画、输入、存储和平台适配。可从 [src](src) 单独引入。
- [本地预览](docs/official-preview.md)可以切换手机、平板和横竖屏。桌面浏览器能检查交互和布局，原生客户端的解码、权限与性能还要上机验证。
- [Sculta 接入工具](docs/sculta.md)可以把文本脚本导出为 GLB、预览图和静态网格。**Sculta 由 wrong-nebula 独立开发**，这里提供适配器和示例，验证版本为 0.4.6。长期使用请到[原作者的 GitHub](https://github.com/wrong-nebula/sculta)获取新版本和升级说明。
- [开发经验](docs/experience/开发经验参考.md)记录常见的制作与验收问题。每个故事的节奏、美术和玩家动机仍需要创作者自己判断。

## 测试、许可与维护

`npm test` 运行常规测试，`npm run build` 构建小岛，`npm run build:lantern` 构建并检查影游示例。可选依赖与浏览器测试见[开发工具箱](docs/toolbox.md)。

本仓库原创代码和自有示例素材采用 [MIT](LICENSE)。三部爱奇艺作品及其封面仅作展示，相关权利归各自权利人，未随示例授权。Rigby2D、Little City 等组件保留[各自许可](THIRD_PARTY_NOTICES.md)。[查看正式版本](https://github.com/huajia/iqiyi-interactive-game-engine/releases)。欢迎提交可复现的 Issue 和范围明确的 PR，维护方式见[贡献说明](CONTRIBUTING.md)。

## 文档导航

<details>
<summary>展开全部指南、章节位置与检索词</summary>

### 版本汇报

| 文档与路径 | 摘要：何时看 | 快速定位 | 检索词 |
|---|---|---|---|
| [release-1.1.md](docs/release-1.1.md) | 官方预览与 80 MiB 上传限制、横屏菜单遮挡 QA、PixiJS 8.24.0 工场版及迁移和下载。 | `官方预览和上传限制` L5–16；`横屏菜单遮挡 QA` L17–24；`PixiJS 迁移` L25–30；`下载和验证` L31–36 | 1.1、Release、80 MiB、200 MiB、2000、横屏、宿主菜单、Pixi |
| [release-1.0.md](docs/release-1.0.md) | 1.0 的交付内容、升级步骤、批量模型制作、图片文字与 AV1 视频检查及测试边界。 | `这一版交付了什么` L7–17；`下载与升级` L18–29；`批量制作与运行` L30–54；`图片文字和视频编码检查` L55–78；`验收与限制` L79–84 | 1.0、升级、引擎包、OCR、AV1、GLB、帧耗时 |

### 运行与适配

| 文档与路径 | 摘要：何时看 | 快速定位 | 检索词 |
|---|---|---|---|
| [landscape.md](docs/landscape.md) | 可选原生横屏请求、旋转兜底、触控逆坐标与右上角宿主菜单避让。 | `按需启用横屏` L3–10；`接入现有画布与帧循环` L11–59；`避开右上角深色菜单` L60–79；`验证与限制` L80–85 | 横屏、旋转、触控、安全区、官方菜单 |

### 互动影游

| 文档与路径 | 摘要：何时看 | 快速定位 | 检索词 |
|---|---|---|---|
| [story-flow.md](docs/story-flow.md) | 用《灯塔来信》检查分支衔接和选择反馈，构建后在爱奇艺预览组件中走完四条路线。 | `写分支和交接` L5–24；`先准备首帧再切场` L25–34；`检查选择是否兑现` L35–42；`构建和预览爱奇艺影游示例` L43–73 | 剧情、衔接、选择、预加载、首帧、QA |
| [paper-actor.md](docs/paper-actor.md) | 从参数、分层图或单张角色图生成带骨骼的 SVG，并在画布播放。 | `从一张图开始` L5–27；`让角色动起来` L28–47；`交付前看四处` L74–77 | 人物、拆图、SVG、Rigby、绑骨、IK |

### 工具接入

| 文档与路径 | 摘要：何时看 | 快速定位 | 检索词 |
|---|---|---|---|
| [video-quality.md](docs/video-quality.md) | 逐帧比较可见画面，定位低分时刻，核对音轨和最终 ZIP 大小。 | `准备清单` L5–24；`运行与读分` L25–40；`接入自动验收` L41–48 | 画质、VMAF、SSIM、FFmpeg、ZIP、video-quality |
| [sculta.md](docs/sculta.md) | 接入 wrong-nebula 的 Sculta，用信标示例导出模型、预览图和网格。 | `安装和试跑` L5–16；`在制作脚本中调用` L17–37；`跟进上游更新` L38–43 | Sculta、3D、建模、GLB、网格 |
| [official-preview.md](docs/official-preview.md) | 官方网页预览组件、ZIP校验和Service Worker在本地运行，无须登录上传，自动QA与iPhone/iPad横竖屏。 | `使用` L7–23；`实际复用的代码` L24–36；`自动 QA` L43–62；`范围` L63–68 | 官方预览、本地预览、Service Worker、ZIP、iPhone、iPad、QA |
| [platform-capability-warnings.md](docs/platform-capability-warnings.md) | 爱奇艺目标能力范围与IndexedDB启动读取预警，包外报告及源码位置，保留通用浏览器目标。 | `何时启用` L3–16；`IndexedDB启动风险` L17–26；`报告与范围` L27–37 | IndexedDB、权限、启动卡顿、预警、warnings、iqiyi |
| [startup-performance.md](docs/startup-performance.md) | 引擎启动分段诊断、重复尺寸过滤、起始画质、分批准备、位图快照与经典脚本按需加载。 | `公共引擎更新` L3–22；`经典脚本按需加载` L23–45；`开发侧启动采集` L46–63；`验证边界` L64–69 | 启动、首屏、FCP、长任务、initialLevel、分片、位图、取消 |
| [content-data-and-updates.md](docs/content-data-and-updates.md) | 文字与声音AES封装、Vite资源版本清单、安全更新提示与小岛真实接入。 | `文字与声音数据` L3–30；`内容地址与更新检测` L31–56 | AES、Base64、版本、缓存、声音、台词、release.json、Vite、资源更新 |
| [toolbox.md](docs/toolbox.md) | 路径工坊、QA、文案、音频循环、素材处理、构建审计与ZIP压缩 | `安装与可选依赖` L5–23；`音频裁切与循环` L56–113；`路径工坊与 SVG 绑骨` L114–123 | QA、循环音、音频、路径工坊、压缩 |
| [tools.md](docs/tools.md) | 资源租约、静态 Pixi、字体子集与开发检查 | `PixiJS 8.24.0 工场版` L24–27；`字体子集与缺字` L28–48 | Pixi、字体、插件 |

### 能力与边界

| 文档与路径 | 摘要：何时看 | 快速定位 | 检索词 |
|---|---|---|---|
| [capabilities.md](docs/capabilities.md) | 117 个运行时模块的源码分类、可选适配器和验证边界 | `全部运行时模块` L14–127；`对几个容易低估或高估的点` L128–137 | 骨骼、地形、物理、Fake Worker、能力 |

### 架构与边界

| 文档与路径 | 摘要：何时看 | 快速定位 | 检索词 |
|---|---|---|---|
| [architecture.md](docs/architecture.md) | 调度、生命周期、插件、渲染与验证范围 | `内核与可选适配器` L11–18；`生命周期与共享资源` L19–24 | 生命周期、插件、引用计数 |

### 完整示例

| 文档与路径 | 摘要：何时看 | 快速定位 | 检索词 |
|---|---|---|---|
| [island.md](docs/island.md) | 养一个岛48×48生境模式：源码、美术、运行与改造入口 | `本次公开范围` L3–10；`从哪里读代码` L23–34 | 小岛、示例、3D |

### 许可证

| 文档与路径 | 摘要：何时看 | 快速定位 | 检索词 |
|---|---|---|---|
| [dependency-licenses.json](docs/dependency-licenses.json) | 已锁 npm 开发依赖的版本、来源和许可证清单 | L1–743 | MIT、MPL、依赖、授权 |

### 开发经验

| 文档与路径 | 摘要：何时看 | 快速定位 | 检索词 |
|---|---|---|---|
| [开发经验参考.md](docs/experience/开发经验参考.md) | 开发经验参考：项目中的问题、处理方法和验证边界 | L1–83 | 经验、开发、开发经验参考 |
| [统一绘制与首屏资源规范.md](docs/experience/统一绘制与首屏资源规范.md) | 统一绘制与首屏资源规范：项目中的问题、处理方法和验证边界 | L1–86 | 经验、开发、统一绘制与首屏资源规范 |
| [作品变体与无默认外观规范.md](docs/experience/作品变体与无默认外观规范.md) | 作品变体与无默认外观规范：项目中的问题、处理方法和验证边界 | L1–94 | 经验、开发、作品变体与无默认外观规范 |
| [内置输入法与横屏接入.md](docs/experience/内置输入法与横屏接入.md) | 内置输入法与横屏接入：项目中的问题、处理方法和验证边界 | L1–35 | 经验、开发、内置输入法与横屏接入 |
| [图集与自适应画质.md](docs/experience/图集与自适应画质.md) | 图集与自适应画质：项目中的问题、处理方法和验证边界 | L1–88 | 经验、开发、图集与自适应画质 |
| [透视贴片与合成缓存.md](docs/experience/透视贴片与合成缓存.md) | 透视贴片与合成缓存：项目中的问题、处理方法和验证边界 | L1–37 | 经验、开发、透视贴片与合成缓存 |
| [加密与压缩边界.md](docs/experience/加密与压缩边界.md) | 加密与压缩边界：项目中的问题、处理方法和验证边界 | L1–53 | 经验、开发、加密与压缩边界 |

### 开发工具

| 文档与路径 | 摘要：何时看 | 快速定位 | 检索词 |
|---|---|---|---|
| [pixi-workbench.md](docs/pixi-workbench.md) | PixiJS 8.24.0 工场版的本地来源、构建、单帧调度、旧版迁移与平台验收。 | `构建接入` L5–44；`从旧版迁移` L45–51；`平台处理与验证` L52–62 | Pixi、WorkbenchPixi、8.24.0、pixiWorkbenchPlugin、CSP、Worker、FrameHost |

## 搜索与维护

```powershell
rg -n -F "循环" docs tools/qa
rg -n -F "暂停" docs src
node tools/docs-index.mjs --write   # 修改文档后同步 README、章节行号与内容哈希
node tools/docs-index.mjs --check   # 查漏索引、失效行号、本地链接和根目录散落文档
```

新增文档先在 docs/catalog.json 填写摘要、检索词和常用章节，再执行 --write。修改已有文档也要执行；日常命令提示索引过期；release 与独立 docs:check 会拒绝过期索引。README 的导航表由工具生成，修改摘要请改 catalog，不手填行号。

代码入口：src/ 按需能力；tools/engine.mjs 工作模式；tools/qa/ 开发验收；examples/ 接入例子。docs/ 下的资料与 QA 依赖、报告不进作品上传包。

</details>

## Star 趋势

如果这些构件帮你完成了项目，欢迎给[这个仓库](https://github.com/huajia/iqiyi-interactive-game-engine)点一颗 Star。

[![神犬大黄狗的 GitHub Star 历史趋势](https://api.star-history.com/svg?repos=huajia/iqiyi-interactive-game-engine&type=Date)](https://www.star-history.com/#huajia/iqiyi-interactive-game-engine&Date)

图表由 [Star History](https://www.star-history.com/) 提供，显示累计星标数。
