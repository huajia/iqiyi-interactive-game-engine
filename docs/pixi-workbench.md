# PixiJS 8.24.0 工场版

使用爱奇艺提供的 [8.24.0 工场版](https://play.iqiyi.com/pixi-824-guide-2a4010a2/index.html?v=2)。它提供静态绘制实现，不依赖动态生成 JavaScript。原始引擎、完整许可证和来源摘要保存在 `vendor/pixi-workbench/`；构建前同时核对引擎和许可证的 SHA-256。

## 构建接入

在工程根目录的构建脚本中安装插件。插件把 `pixi.js` 导入解析到固定的工场版，不依赖 npm 的同名包。

```js
import { build } from "esbuild";
import { pixiWorkbenchPlugin } from "./tools/pixi-workbench-build.mjs";

await build({
  entryPoints: ["play.mjs"],
  outfile: "dist/app.js",
  bundle: true,
  format: "iife",
  plugins: [pixiWorkbenchPlugin()],
});
```

爱奇艺上传产物继续经过 `compactRuntime` 和 `release-audit`，处理既有的变量、正则和内容规则。上面的普通 esbuild 命令只演示模块接线。完整许可证随发行提供，放在根目录 `v/LICENSES.txt` 保留；是否随 ZIP 上传由具体工程的平台打包合同决定。

玩法代码沿用具名导入，渲染交给现有唯一的 `FrameHost`：

```js
import { WebGLRenderer, Container, Graphics } from "pixi.js";
import { FrameHost, PluginRegistry, pixiRendererPlugin } from "./src/index.mjs";

const renderer = new WebGLRenderer();
await renderer.init({ width: 390, height: 844, preferWebGLVersion: 1 });
const stage = new Container();
stage.addChild(new Graphics().circle(150, 80, 36).fill(0x52e1b4));
document.body.appendChild(renderer.canvas);

const plugins = new PluginRegistry();
plugins.install(pixiRendererPlugin({ renderer, stage, ownsRenderer: true }));
const host = new FrameHost({ draw: () => plugins.get("renderer").draw() });
host.start();
// 离开场景时先 host.dispose()，再 plugins.dispose()，并清理场景资源。
```

已有宿主直接调用适配器的 `draw`、`resize` 和清理接口。不要再启动 Pixi 的 Application 或共享 Ticker 动画循环。

## 从旧版迁移

- 删除旧的 npm `pixi.js@8.23.0` 依赖和 `pixi.js/unsafe-eval` 导入。
- 构建改用 `pixiWorkbenchPlugin()`，不再传入旧的 `packageRoot`。旧 `pixiStaticPlugin` 导入保留为新版函数别名，传旧参数会给出明确迁移错误。
- 工场版公开 `WebGLRenderer`、`Container`、`Graphics`、`Sprite`、`Text`、`TextStyle`、`Texture`、`RenderTexture`、`Assets`、`Particle`、`ParticleContainer`、`Matrix`、`Point`、`Rectangle`、`Application`、`Ticker`、`VERSION` 和 `createApplication`。它不是 npm 完整导出的替代品；未公开的滤镜和子路径需另行核对。
- 直接在普通网页引入[官方文件](https://static.iqiyi.com/lequ/pixi/8.24.0.js)时，全局入口为 `window.WorkbenchPixi`。离线使用需同时保存官方 `LICENSES.txt`。爱奇艺上传使用上述构建路径。

## 平台处理与验证

官方原文件不作修改。上传构建只移除可选图片解码 Worker，并选用官方已有的页面内 `loadImageBitmap` / Image 解码路径。构建还对三个工具正则采用等价字符集合、对两个字符串转义调用采用回调写法；这是语义保持的构建转换，不编码业务文字或放宽最终内容检查。绘制、着色器及粒子实现来自 8.24.0 工场版。

```sh
node --test tests/pixi-workbench.test.mjs
node --test tests/pixi-workbench.optional.mjs
```

浏览器检查覆盖严格 CSP 下的 WebGL1 真实像素、图形、文字、图片加载、Sprite、粒子、单画布、共享帧调度和暂停。默认测试还核对上游摘要、许可证、旧入口拒绝及正则转换的等价性。桌面结果不代表爱奇艺 App 原生客户端认证。
