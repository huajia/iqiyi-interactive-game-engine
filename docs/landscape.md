# 原生横屏、旋转兜底与宿主菜单避让

## 按需启用横屏

`createLandscapeViewport` 把整块玩法画面、界面和输入坐标放在同一坐标系。默认不强制横屏；确实需要横屏的作品传 `landscape: true`。组件没有玩法、存档、音频或经营系统依赖，不创建动画循环。

它通过作品提供的官方桥请求 `Device.setScreenOrientation`。启用时请求 `landscape`，关闭时请求 `auto`。接口失败或窗口尚未横转时，竖屏容器内的整个画面顺时针旋转 90°。判断依据始终是实际窗口宽高；即使回执已经返回 `landscape`，也不能据此提前撤掉兜底。原生窗口变成横屏后撤掉旋转，避免二次转屏。

组件只提供顺时针旋转兜底。竖屏作品、左右可选转向、复杂嵌套变换及顶层 modal dialog 按作品另行处理。输入 surface 应填满 main 的逻辑画幅；普通 CSS 缩放和页面偏移有坐标换算，任意倾斜、透视或单独变换的子画布不在支持范围内。

## 接入现有画布与帧循环

```js
import { createLandscapeViewport, hostMenuLayout } from "../src/index.mjs";

// main 内包含场景画布、HUD 和需要一起旋转的普通界面。
// bridge 复用作品现有的 createCurrentPlatformBridge 或 createPlatformBridge。
const direction = createLandscapeViewport({
  main,
  surface: canvas,
  landscape: true,
  changed() {
    host.invalidate();
  },
});
direction.connect(bridge);

function resized() {
  // 先取消旧手势，再按新画幅重排、重绘。
  cancelInput();
  const { width, height } = direction.resize();
  resizeRenderer(width, height); // 沿用项目原有 DPR 策略。
  host.invalidate();
}
window.addEventListener("resize", resized);
resized();

canvas.addEventListener("pointerdown", (event) => {
  const p = direction.point(event.clientX, event.clientY);
  // Canvas 的命中区也使用这个逻辑坐标。
  hitTest(p.x, p.y);
});

// 如果原输入绑定输出屏幕坐标的摇杆向量及起点：
const logicalDrag = direction.drag(rawDrag);

// 设置切换前取消手势；玩家选择的保存由原存档系统负责。
cancelInput();
direction.setLandscape(false); // 请求 auto，允许自然竖屏。

// 场景卸载时：
window.removeEventListener("resize", resized);
direction.dispose(); // 撤销自有变换并忽略迟到的请求；不释放共享 bridge。
```

`point()` 将客户端坐标转成逻辑 CSS 像素；`clientPoint()` 做相反转换。`vector()` 转换方向，`drag()` 同时处理方向、起点和偏移；同一个输入只转换一次。`rect()` 将测得的 DOM 客户端矩形转回逻辑矩形。DOM 自带的点击派发、`elementFromPoint` 仍使用原始客户端坐标，不要再转一次。

`view()` 返回 `landscape`、`turn`、逻辑 `width/height`、最近请求的 `native` 状态和 `hostCapsule`。`native` 只作诊断，`turn` 才是当前实际兜底状态。桥接不可用时依然可以本地操作；桥自身应实现请求超时。主动再次调用 `setLandscape()` 可重试方向请求。退出组件不会自动更改宿主方向，作品如需恢复应在退出前通过原有平台适配请求 `auto`。

## 避开右上角深色菜单

宿主的「…｜×」菜单位于屏幕物理右上角。原生横屏时应留出右上角；顺时针兜底时，那个角对应逻辑左上角。

```js
const state = direction.view();
const safe = hostMenuLayout(state.width, state.height, {
  enabled: state.hostCapsule,
  turn: state.turn,
});

// safe.reserved：宿主占用矩形。画背景可以经过，作品按钮与命中区应避开。
// safe.x/y/width/height：整块弹窗可采用的保守内容区域。
// 菜单绘制平移后，其点击、拖动、滑动翻页也要使用同一内容偏移。
```

默认预留至少 148×58 CSS 像素，宽屏按物理宽度的 17.5% 增大。它是可调整的保守布局策略，并非官方 SDK 返回的菜单尺寸。`minWidth`、`menuHeight`、`widthRatio` 可按宿主调整；`insetTop/insetRight` 接受作品测得的物理安全区像素。超小容器可能没有足够内容空间，调用者应检查返回区域再决定布局。

`hostCapsule` 在官方桥存在或粗指针触屏环境中为真，普通桌面无桥时为假。其他容器可自行决定 `enabled`。页面和 CSS 坐标避让不能代替原生客户端实测，也不能用它拦截或模拟官方菜单的功能。

## 验证与限制

`node --test tests/landscape-viewport.test.mjs` 检查启用/关闭、原生尺寸变化、回执先到、接口失败、迟到回执、缩放后的坐标逆变换、拖动及菜单角区。安装浏览器开发依赖后，运行 `node --test tests/landscape-viewport.optional.mjs`，检查真实浏览器里的按钮点击、拖动和窗口切换。

组件测试和桌面官方回调夹具不代表爱奇艺实体设备认证。应另外核对客户端实际转屏、刘海安全区、胶囊尺寸、软键盘及弹层。已有作品需要显式接入，不会因更新引擎而全部自动强制横屏。
