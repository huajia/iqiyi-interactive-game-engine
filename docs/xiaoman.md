# 小满客栈 · 今夜谁值班

[在线试玩](https://huajia.github.io/iqiyi-interactive-game-engine/xiaoman/)　·　[示例源码](../examples/xiaoman)　·　[共用分支接口](story-flow.md)

## 试玩和控制

使用 Node.js 22.12 或更新版本，在仓库根目录执行以下命令。

```sh
npm ci --ignore-scripts
npm run xiaoman
```

按住画面下方的印章往右拖，小橘会抱住鸡腿。拉回中间，再靠近几次，看看它藏在哪儿。回中松手取消，选中一侧松手盖章。新问题刚出现时轻点只预览，明确横滑可以立即选择。印章一次只能盖一张，三张盖完自动换场，停多久都行。

也可以用键盘。左右方向键选择，空格或回车逐张盖章，Esc 暂停和继续。结局时按左键改最后一手，右键重新值夜。进度保存在浏览器本地，关闭存储仍可玩完当前一局。

## 手指移动时

- [main.mjs](../examples/xiaoman/main.mjs) 把指针转换成画布坐标。按下时记住场景和阅读保护状态，松开时检查手势。暂停、取消和失去指针捕获会清掉当次输入。
- [acting.mjs](../examples/xiaoman/acting.mjs) 根据动作 ID、靠近程度和退回次数安排表演。[cat.mjs](../examples/xiaoman/cat.mjs) 画身体、耳朵、爪子和手里的东西，[comic.mjs](../examples/xiaoman/comic.mjs) 画眼神、表情和汗滴。这些预览不会写进剧情。
- 整幅画面由一个 [FrameHost](../src/frame-host.mjs) 更新和绘制。角色直接用 Canvas 绘制，音效用 Web Audio 合成。[tempo.mjs](../examples/xiaoman/tempo.mjs) 根据前两次点击推测第三拍。合拍只增加声光反馈。

## 选择落定后

改 [rounds.mjs](../examples/xiaoman/rounds.mjs) 可以调整选择条件、反馈和道具。同一批三张单据逐张记录进度，盖完才推进一次剧情。轮到掌柜睡着时，同一个场景按之前的选择显示不同版本。

| 之前的决定 | 小橘带回来的物件 | 接下来能做什么 |
| --- | --- | --- |
| 准他睡 | 闭关牌 | 挂我门上，或挂全店门口 |
| 扣鸡腿 | 罚单存根 | 我认罚，或全店查岗 |

[分支引擎](../src/story-flow.mjs) 用节点和已发生的事实选出可用动作。存档只记录选择序列、盖章进度、已见结局和静音偏好。恢复时重放选择，重新计算当前场景。

## 构建和验证

```sh
node --test tests/xiaoman.test.mjs
npm run build:xiaoman
npm run view:xiaoman
```

[项目配置](../examples/xiaoman/project.json) 使用共用构建和审计流程，输出到 `dist/xiaoman/`。GitHub Pages 将这个目录放在 `/xiaoman/`，与《灯塔来信》和《养一个岛》分开。准备本地预览组件时，按[官方预览说明](official-preview.md)操作。

[逻辑测试](../tests/xiaoman.test.mjs) 遍历八个结局，检查错误分支、重复试探、提前点击和节奏反馈。安装[浏览器测试依赖](story-flow.md#自动走完四条路线)后运行 `npm run qa:xiaoman`。[自动试玩](../examples/xiaoman/qa-browser.mjs) 分别走准睡和罚单两条代表路线，核对后续选项与结局。截图和报告在 `work/xiaoman-qa-chromium/`。这些结果仅覆盖桌面浏览器与本地预览组件。
