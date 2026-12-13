# 从一个选择走到下一场

玩家把信交给园丁，下一场应该由园丁拿着信。把信留在手里，守灯人就得问玩家要凭证。《灯塔来信》把这两条路汇到同一座灯塔，分别检查角色、台词和可选动作。

## 写分支和交接

从[完整的四节点示例](../examples/lantern/story.mjs)开始。节点用对象键标识，状态是 `{ node, flags }`。同一地点可以按 flags 选择不同的 variants。每个选择有独立 id 和去向 to。条件使用 requires 和 unless，结果通过 add 和 remove 改变事实。outcomes 按顺序取第一条符合条件的结果。

```js
import { chooseStory, storyScene, planSceneWindow, checkStory } from "./src/story-flow.mjs"
import { story, start } from "./examples/lantern/story.mjs"
const send = chooseStory(story, start, "send")
console.log(send.caption, send.bridge)
console.log(storyScene(story, send.next).text)
console.log(planSceneWindow(story, start, {depth: 3}).files)
console.log(checkStory(story, start).findings)
```

`chooseStory` 只返回计划。确认玩家的决定后由作品提交一次。保留旧状态就可以回退。影响以后路线的事实都要放进 flags。只有节点和事实均相同时，遍历才合并路线。

- **反馈**　action 描述动作，feedback 写玩家可见的结果。有 movie 或 spoken 时保留原轨，caption 自动留空，避免压住原字幕。资源文件另列在 assets。
- **交接**　跨时空或因果容易断开时设 needsBridge，并用 bridge 交代人物、物品或时间去向。普通相邻镜头无需强加过场。结局标记为 end，失败使用 failure。只适用于成功的演出可以标记 successOnly。
- **画面**　同地点的切换建议 dissolve，换地点建议 black。作品可按实际镜头调整。示例使用程序画面，接口本身不包含视频解码器。

## 先准备首帧再切场

`planSceneWindow` 默认看当前场和后续两层，按状态展开可达分支并去重文件。默认最多 128 个状态，超出时标记 truncated。用 `createStoryTransition({load,ready,enter,timeout})` 接入作品播放器。

1. 调用 `prefetch(plan)`。load 收到文件名、signal 和 ahead 优先级，可将返回结果放入作品缓存。
2. 调用 `switchTo(result)`。正在显示的画面保持不变。ready 收到 result 以及 signal、load 和 current 优先级。等新图实际绘制完成，或视频解码并拿到真实首帧后，才完成这个 Promise。
3. 只有仍然有效的请求能进入 enter。在这里提交场景、启动新字幕时钟和显示新画面。新请求会取消旧请求。超时默认 12000 毫秒，失败时保留原状态并提供重试。卸载时调用 cancel，资源加载器应响应 signal。

[示例播放器](../examples/lantern/play.mjs)把下一场先画到离屏画布。可以把这段替换成自己的首帧等待逻辑。下载完成不能证明媒体已可显示。

## 检查选择是否兑现

`checkStory(graph,start)` 检查可达状态、缺失去向、空反馈、遗漏交接、事实矛盾和失败路径错误。默认上限 512 个状态。截断、无法到达的节点或错误都会让 passed 为 false。没有实走记录时 playbackChecked 为 false。

运行时用 `storyObservationId(选择前状态, 选择ID)` 作为键，实际记录目标 node、flags、提交次数 commits、已显示的动作或反馈 shown、衔接文字 bridge 和首帧先于时钟的 readyBeforeClock。把记录交给 `checkStory(graph,start,{observations})`。某条路线没走、重复提交、串线或缺少反馈都会报告。shown 的比较顺序为 action、movie、spoken、feedback，取首个有效值。

[浏览器测试](../tests/lantern.optional.mjs)从起点实际点击四条路线，覆盖六种状态与选择组合。记录检查不能判断演出是否好看，也不能证明玩家一定理解剧情。最后仍要回看入口、动作结果和下一场开头。

## 构建和预览爱奇艺影游示例

在仓库根目录用 Node.js 22.12 或更高版本运行 `npm ci --ignore-scripts`。改剧本时用 `npm run lantern` 打开源码版。检查提交给预览组件的文件时，依次运行以下命令。

```sh
npm run build:lantern
npm run view:lantern
```

打开终端给出的网址，选择“官方预览组件”。[项目配置](../examples/lantern/project.json)选择 `iqiyi` 目标，调用[共用构建工具](../tools/modern-build.mjs)比较压缩结果，把源码入口 `play.mjs` 打成 `play.js`。预览和 GitHub Pages 都读取 `dist/lantern/`。构建审计写入 `work/lantern-workflow/`。改完源码后，重新构建再刷新预览。

首次[本地预览](official-preview.md)需要联网取得固定版本的预览组件。预览在内存中生成 ZIP，构建命令不会生成正式交付包。构建报告里的大小用于预检，验收 20 MB 限制时用[画质插件](video-quality.md)检查最终 ZIP 的实际字节数。

### 自动走完四条路线

安装 Python 3.12 或更高版本，并让命令行能找到 FFmpeg 和 FFprobe。完成上一步构建后运行以下命令。

```sh
python -m pip install -r tools/qa/requirements.txt
npx playwright install chromium
npm run qa:lantern
```

[浏览器脚本](../examples/lantern/qa-browser.mjs)在官方预览组件和设备适配模式里点击交信、自己敲门两种选择，核对反馈和下一场能做的事，分别走到成功和错过船的结局。[测试配置](../examples/lantern/qa.json)指定设备尺寸。报告和截图在 `work/lantern-qa-chromium/index.html`。检查之后仍需在爱奇艺 App 实机确认播放、触控和性能。

### 换成自己的作品

先改 [story.mjs](../examples/lantern/story.mjs) 的条件、选项和结果，再把 [play.mjs](../examples/lantern/play.mjs) 的加载与首帧准备换成自己的播放器。把要发布的本地资源列入[构建脚本](../tools/build-lantern.mjs)的复制清单。同步调整浏览器脚本里的预期台词和结局。

准备正式交付时，按[工具箱](toolbox.md)安装强压缩和媒体验收依赖，提供与项目版本一致、记录实际验收结果的[发布记录](../tools/release-milestone.mjs)。运行 `npm run workflow -- release --project examples/lantern/project.json --milestone work/lantern-release.json`，输出到 `delivery/lantern.zip`。该命令不会上传作品。
