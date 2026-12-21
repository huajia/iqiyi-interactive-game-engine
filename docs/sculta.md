# 用 Sculta 脚本生成 3D 模型

[Sculta](https://github.com/wrong-nebula/sculta) 是 wrong-nebula 独立开发的开源建模项目，可以在开发机上把一段文本变成模型。本仓库提供引擎适配器和示例。可以先看 PNG 确认外观，再把 GLB 交给支持 glTF 的工具，或让自己的渲染器读取静态网格。小岛示例和普通构建都不依赖 Sculta。

## 安装和试跑

在仓库根目录使用 Node.js 24 和 npm。将可选的 [sculta-3d 0.4.6](https://www.npmjs.com/package/sculta-3d/v/0.4.6) 安装到独立目录。校验命令会核对版本和[锁文件](../tools/sculta.lock.json)中每个文件的 SHA-256。编译时也会执行校验。

```sh
npm install --prefix work/sculta-deps --no-save --ignore-scripts --no-audit --no-fund sculta-3d@0.4.6
node tools/check-dependencies.mjs sculta
node tools/sculta-model.mjs examples/sculta/beacon.sculta work/beacon
```

[信标示例](../examples/sculta/beacon.sculta) 包含六个部件。成功后在 `work/beacon` 查看 `preview.png`、`model.glb`、`mesh.json` 和记录部件信息的 `model-info.json`。再次导出请指定新目录。脚本无效或输出目录已经存在时，工具会退出并保留已有成果。

## 在制作脚本中调用

从仓库根目录下的 ES 模块调用 [compileSculta](../tools/sculta-model.mjs)。

```js
import { readFile } from "node:fs/promises"
import { compileSculta } from "./tools/sculta-model.mjs"

const script = await readFile("examples/sculta/beacon.sculta", "utf8")
const { mesh, observation } = await compileSculta(script, { size: 512, view: "iso" })
for (const part of mesh.parts) {
  console.log(part.name, part.indices.length / 3, observation.parts[part.name].watertight)
}
```

返回的 `glb`、`png` 为二进制 Buffer。预览尺寸范围为 16 到 2048 像素。脚本使用厘米，导出网格以米为单位，Y 轴向上。信标底座直径应为 0.048 米。

[静态网格转换器](../tools/sculta-mesh.mjs)会展开层级与变换，修正镜像的三角形绕序和法线，保留部件名、基础色和 UV。需要材质、蒙皮、动画或挂点时，可改用 [1.0 场景工具](release-1.0.md)。制作工具和 WASM 依赖应留在开发侧。

安装依赖后可运行 `node --test tests/sculta-model.test.mjs`，检查尺寸、拓扑、重复部件变换和导出失败时的行为。

## 跟进上游更新

长期使用请直接关注 [wrong-nebula/sculta](https://github.com/wrong-nebula/sculta)，从原作者的 GitHub 仓库获取新版本、语法文档和更新说明。这里的 0.4.6 仅表示本次适配验证所用的版本。

如果单独使用 Sculta，按上游说明安装和更新即可。使用本仓库的适配器时，校验器会拒绝未经匹配的版本。升级适配器时，请同步核对包版本、文件哈希和导出格式，再跑上面的测试，确认网格单位、部件和预览图仍符合预期。
