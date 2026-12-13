# 一张可以直接用的绑骨 SVG

打开[邮差](../examples/lantern/courier.svg)就能看到角色。骨架、权重、手脚的反向运动学控制点和动作存在这张图的 metadata 里。普通看图软件显示静态图，引擎读同一个文件播放动作。保留原始文件，清理 SVG 元数据会丢失绑骨信息。

## 从一张图开始

先在仓库根目录运行以下命令。出图、拆分、绑骨都在本地执行，不需要训练权重、在线生成服务或账号。安装依赖需要网络。

```sh
npm ci --ignore-scripts
python -m pip install -r tools/path-studio/requirements.txt
npx playwright install chromium
npm run actor -- work/my-actor.svg examples/lantern/flat.png
```

也可运行 `npm run path-studio`，打开 `http://127.0.0.1:43876`，在“单张角色图自动绑骨”中选择文件。默认导出 SVG。要在 Rigby 编辑器调整关节，可另选工程格式。

| 手里有什么 | 如何处理 |
| --- | --- |
| [普通 PNG](../examples/lantern/flat.png) | 试用自动拆分。程序从轮廓、肤色和位置推算头、身、上臂、前臂、手、腿和脚。无须画出肩肘分割线。[查看自动拆分生成的 SVG](../examples/lantern/inferred.svg)。 |
| 分层 SVG | 将上面命令末尾换成自己的文件名。顶层部件使用唯一名称，如 torso、head、L_upperarm、L_forearm、L_hand。展开描边、蒙版和渐变，使用实色填充。 |
| 想从参数直接出图 | 将末尾换成[邮差配置](../examples/lantern/courier.json)或[园丁配置](../examples/lantern/botanist.json)。省略配置时生成邮差。输出必须是新的文件名。 |

**普通图片自动拆分的适用范围**　单个正面大头角色、纯色或透明留边、双手和双脚清晰、平涂且有明显颜色区别。主体高度至少 175 像素，建议 500 像素以上。也接受 WebP 和 JPEG，压缩噪点可能影响分色。

平面图里的关节位置和被遮住的衣服只能估计。拆分和绑骨共用肩、肘、腕的位置。自动试摆会按估计臂长调整抬手幅度。程序保留可见的面部与衣服细节，用相互覆盖的衣料补足手臂。手中小物件可能和手并为一层，不能据此推断物件可拆卸。侧身、交叉抱臂、复杂花纹、遮挡和多人图请先分层。工具能导出文件只说明数据可生成，仍需看实际动作。

## 让角色动起来

[场景示例](../examples/lantern/play.mjs)用一个 FrameHost 驱动整幅画面，逐帧只更新时间和姿态。以下函数也可放到自己的绘制循环。取样时间以秒为单位。

```js
import { bindRiggedSvg } from "./src/rigby-svg.mjs"
const text = await (await fetch("./examples/lantern/courier.svg")).text()
const actor = bindRiggedSvg(text)
function draw(ctx, seconds) {
  const clip = actor.clips[0]
  actor.sample(clip.name, seconds % clip.duration)
  for (const part of actor.art.parts) {
    ctx.fillStyle = part.fill
    ctx.fill(part.path, part.rule)
  }
}
```

示例的招手动作驱动手腕目标。移动目标点时，上臂与前臂一起计算姿势。调用 `actor.sample(null, 0)` 复位。普通 SVG 编辑器可能把路径转成另一种格式，修改后请重新绑骨。其他工具不会自动理解本仓库的元数据约定。

## 等待时稳稳拿住，选定才递出

导出时的招手动作方便检查关节。实际演出可给手腕控制点传偏移量。用同一张邮差 SVG，下面三行分别演示三个时刻，实际绘制时每帧只调用一次。

```js
actor.sample(null, 0)                           // 放松站立
actor.sample(null, 0, { ik_hand_r: [24, -16] }) // 稳稳拿住
actor.sample(null, 0, { ik_hand_r: [42, -45] }) // 向外递出
```

第三个参数只接受根骨骼的直属 IK 目标，偏移相对本帧采样的位置，使用根骨骼局部单位，向右、向下为正。每帧重新计算，省略偏移就会复位。数值取自这张邮差图，换角色要检查肩高、臂长和手腕落点。[试玩代码](../examples/lantern/play.mjs)用 `letterPose` 在这些位置间平滑过渡。道具跟随实际解算出的手腕，手够不到时也不会从袖口飞出去。

## 从角色参数控制动作

[绘制模块](../src/paper-actor.mjs)提供两种示例轮廓 `courier` 和 `botanist`。使用 `pose` 选 idle、carry、wave、reach，使用 `mood` 选 smile、blink、focus、surprise。可设置六位十六进制色值 coat、accent、hair、skin，以及视线 look（−1 到 1）、头部倾角 tilt（度）、左右腕目标 left 和 right（256×288 角色坐标）。这些都是示例角色的参数，其他造型可导入自己的素材。

```js
import { paperActor, paintActor, wristPair, paintWristPair } from "./src/paper-actor.mjs"
const courier = paperActor({pose: "carry", look: 0.8})
paintActor(ctx, courier)
const pair = wristPair({distance: 164, release: 0})
if (pair.contact) paintWristPair(otherContext, pair)
```

`release` 从 0 到 1 让手腕分开。无法够到时 `contact` 为 false，单人姿势的 `misses` 会记录误差。这个双人绘制接口适用于参数角色。单图自动拆分不会生成两人对手戏。想重现一段特定的交接动作，需要为两人分别给出时间和接触点。

## 交付前看四处

先让角色站稳，再抬手、弯肘、拿住物件、放下。检查双肩到腋下、上臂到前臂、手腕到袖口、指尖到物件。连续衣料的深色轮廓放在所有相邻填色后方。袖子抬起后检查衣服是否露底或留下旧手。用播放器实际显示的尺寸再看一遍。
