# 1.1 · 官方预览、横屏 QA 与 PixiJS 工场版

2026-12-24。此版本同步创作者平台的新预览与上传限制，新增横屏菜单遮挡检查，改用 PixiJS 8.24.0 工场版。

## 官方预览和上传限制

本地预览使用新版官方组件、校验器、ZIP 解码器、Cache 加载链和原样 Service Worker。来源 URL 与 SHA-256 固定；升级后使用独立缓存目录，无需登录或上传作品。

| 限制           | 1.1                       |
| -------------- | ------------------------- |
| ZIP            | 80 MiB，83,886,080 字节   |
| 解压后全部文件 | 200 MiB，209,715,200 字节 |
| 文件数量       | 2000                      |

预览、审计与打包共用策略。公开版补齐解压总量检查；超限时在强压缩前拒绝，并保留已有交付。来源为当日官方创建页脚本；文件格式与内容检查继续执行。接入见[官方预览](official-preview.md)。

## 横屏菜单遮挡 QA

预览新增“横屏 · 宿主菜单遮挡”。选择后使用当前设备的完整横屏画幅，右上角显示「…｜×」胶囊和保守避让区域，拦截该区域落向作品的触控。

爱奇艺目标的默认 QA 增加 `official-landscape`；只在横屏尺寸执行。自定义 `hostContainers` 时可显式加入这个名字。报告记录遮挡矩形、截图与实际覆盖路线，DOM 按钮与链接重叠时产生 `HOST_MENU_OCCLUSION`。Canvas 控件仍需真实操作路线和截图验收。

占位复用 `hostMenuLayout`：手机默认至少 148×58 CSS 像素，宽屏按宽度的 17.5% 增大。它是保守布局策略，不是 SDK 返回的真机尺寸。此模式使用官方加载与组件代码，横屏几何和胶囊由本地 QA 添加，不改玩家产物。作品接入见[横屏与菜单避让](landscape.md)。

## PixiJS 迁移

使用固定的 8.24.0 工场版和完整上游许可证。构建改为 `pixiWorkbenchPlugin()`，移除旧 npm `pixi.js@8.23.0` 依赖、`pixi.js/unsafe-eval` 导入和旧 `packageRoot` 参数。原 `pixiStaticPlugin` 名称保留为新版别名，旧参数会给出迁移错误。

工场版的普通脚本入口是 `window.WorkbenchPixi`。ESM 构建可继续 `import { Graphics } from 'pixi.js'`，由插件解析到固定文件。上传构建选择原有页面内图片解码路径，并继续通过动态执行、Worker 和内容检查。渲染沿用唯一 FrameHost。公开导出与使用示例见[Pixi 工场版](pixi-workbench.md)。

## 下载和验证

[独立引擎 ZIP](https://github.com/huajia/iqiyi-interactive-game-engine/releases/download/v1.1.0/shenquan-dahuanggou-engine-1.1.0.zip)只含引擎构件、工具、测试、文档与许可。GitHub 自动生成的源码快照保留仓库原有示例。

验证覆盖官方预览的本地加载和操作、手机和平板横竖屏、横屏遮挡的真实指针拦截、边界超出 1 字节、2001 文件拒绝，以及严格 CSP 下的 Pixi WebGL1 像素、图片、文字、粒子、单画布和暂停。完整工程测试与独立包检查分别执行。桌面验证不代表爱奇艺 App 原生客户端认证。
