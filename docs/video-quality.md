# 视频画质与 ZIP 体积检查

`video-quality` 在本机对照母片逐帧评分，检查音轨变化和整个运行目录的压缩体积。它只写开发报告，不转码、不替换素材、不生成交付包。可以单独运行，也可以接入项目 QA。

## 准备清单

需要 Node.js 22.12+、Python 3.10+、FFprobe 和带有 `libvmaf`、`float_ssim` 的 FFmpeg。插件只用 Python 标准库。可用 `QA_PYTHON`、`QA_FFMPEG`、`QA_FFPROBE` 指定可执行文件，也支持 `FFMPEG` 和 `FFPROBE`。未设置时从 PATH 查找。

从[示例清单](../examples/video-quality.plan.json)开始，按实际文件修改路径。示例只演示配置，未附视频。使用同一次剪辑的高质量母片作为共同参考，确认母片、新版和旧版的画面内容相符。相同的时长和时间戳无法证明选对了片源。

| 字段                              | 填写方式                                                                                                       |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `schema`、`maxZipBytes`           | 版本为 1。预算填写最终 ZIP 的字节上限。例如 80 MiB 填 83886080。                                               |
| `archive`                         | 可选，已有 ZIP 相对项目根目录的路径，例如 `delivery/app.zip`。                                                 |
| `clips[].file`                    | 当前 MP4 相对运行目录的路径，用正斜杠分隔。每个文件只列一次。                                                  |
| `clips[].reference`、`previous`   | 母片必填，旧版可选。可填相对项目根目录的路径，或含 `path`、`rect`、`sha256` 的对象。两者都放在运行目录外。     |
| `clips[].rect`、`sha256`、`group` | 可选的当前画面范围、文件摘要和分组。摘要用小写十六进制。                                                       |
| `workers`                         | 并发视频数，1 到 8，默认 2。                                                                                   |
| `h264`、`faststart`               | 默认都为 true。检查当前视频编码和 MP4 的 moov 是否位于 mdat 前。faststart 与编码速度预设 fast 是两个独立选项。 |
| `audioChange`                     | 与旧版核对音轨元数据、数据包和时序。默认 `error`，允许变化时可设为 `review` 供人工听审。                       |
| `minimumGain`                     | 为改动过且有旧版的视频逐项检查新分减旧分。可选 `vmaf`、`p05`、`ssim`、`psnrY`。省略时要求前三项均不下降。      |

`rect` 按各自源文件像素填写 `[左, 上, 宽, 高]`。例如画面只显示 1280×720 正中间的 720×720 区域，填 `[280, 0, 720, 720]`。省略时比较整帧。插件将可见区域缩放到母片取景尺寸，核对帧数、时间戳、片长、宽高比和色彩标记。适用范围为单视频轨、固定取景、方形像素的 SDR MP4。遇到旋转、HDR、动态裁切或重剪，先准备相同显示条件和时间线的素材。

## 运行与读分

下列命令假设项目配置为 `project.json`，结构可参考[小岛配置](../examples/island/project.json)。`--plan` 相对项目的 `root` 解析。先检查路径和清单，再实际解码。

```sh
node tools/engine.mjs video-quality --project project.json --plan work/video-quality.plan.json --dry-run
node tools/engine.mjs video-quality --project project.json --plan work/video-quality.plan.json
```

在项目的 `reports` 目录下查看 `video-quality/report.md` 和 `video-quality/report.json`。命令失败时先核对错误和报告时间，防止误读旧报告。

- **VMAF** 表示相对母片的感知质量估计，不能解读为保留的画质百分比。**P05** 是片内逐帧 VMAF 的第 5 百分位，适合定位平均分掩盖的低分段。
- **SSIM** 衡量结构相似性，**PSNR-Y** 衡量亮度误差对应的信噪比。按报告中的秒数回看最低分和跌幅最大的帧，确认变化是否可见。
- 汇总按各段实际帧数加权。新旧对照只算成功测量且提供旧版的片段。未列入清单的 MP4 会单独列出，仍计入包体。
- **ZIP 体积** 优先使用已有成包。插件先逐文件核对路径、字节数和 SHA-256，再用整个 ZIP 的实际字节数计算余量。内容不一致会报错。未提供成包时只给出压缩估算，解压后体积单独展示。

## 接入自动验收

在项目配置的 `qa` 下添加 `"videoQuality": "work/video-quality.plan.json"`，保留原有 `qa.config`。运行 `node tools/engine.mjs qa --project project.json` 时一并检查。完整 QA 还需要[工具箱](toolbox.md)列出的依赖。未配置时普通 QA 保持原有行为。

自有 Node 工具可从 [video-quality.mjs](../tools/qa/video-quality.mjs) 导入 `videoQualityPlugin`，通过 `PluginRegistry.install` 安装。使用 `registry.get("video-quality")` 取得 `plan` 和 `audit`，参数为 `readProject` 返回的项目对象和可选清单路径。完成后释放注册表。

没有项目素材时可运行 `node --test tests/video-quality.test.mjs`。集成测试使用 FFmpeg 生成一秒测试画面和声音，需要 libx264、AAC 与上述评分依赖。缺少评分工具时请留意测试输出中的跳过项。
