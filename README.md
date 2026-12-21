# ShortStudio · 短视频创作工作台

[English](README.en.md) · [创作与自托管指南](SHORT_VIDEO.md)

从已有视频开始剪辑，或连接生成引擎，从一段描述开始创作。ShortStudio 把素材、生成版本、审片记录和成片放在一件作品里，方便你回来试另一种剪法。

![剪辑工作区，左侧为项目素材，中间为竖屏预览，右侧为片段属性，下方为多轨时间轴](docs/assets/shortstudio-editor.png)

[首次剪辑](website/docs/guide/getting-started.md) · [手动部署与恢复](website/docs/ops/deployment.md) · [AI 能力](website/docs/guide/providers.md) · [常见问题](website/docs/guide/faq.md)

## 开始使用

需要 Git、Docker 和带 `--wait` 的 Compose v2。首次源码构建需联网拉取依赖。使用向导还需要 Python 3.10+，可按系统改用 python3 或 py。

```sh
git clone https://github.com/qiujie8092916/ShortStudio.git
cd ShortStudio
python scripts/start_studio.py
```

向导在用户主目录的 `.shortstudio` 下创建 data 和 private.env，重复执行沿用已有设置。查看该私有文件中的 AUTH_USERNAME 和 AUTH_PASSWORD，然后打开 [本机工作台](http://127.0.0.1:8000/app/shorts)。只想生成配置可加 `--init-only`。

**0.1.0 · 首个独立版本** · 自托管 · 中文 / English / Русский / Tiếng Việt

首次登录点「打开示例」→「导入并剪辑」，剪短一秒，加一句字幕，导出 MP4。内置示例由本机生成，无需 GPU、模型或 API 密钥。也可直接导入 MP4、MOV 或 M4V（最大 200 MiB）。

<details>
<summary>首次登录的三种入口</summary>

![首次登录的三种入口](docs/assets/welcome-zh.png)

</details>

| 目标 | 准备 |
| --- | --- |
| 管理素材、剪辑、字幕、导出 | 工作台即可 |
| 文字辅助 | 兼容 /text 的服务 |
| 生成视频 | 按输入选择 tela 或 text-video-json，模型和费用另计 |

## 反馈与贡献

模型目录默认不自动联网。备份时包含数据目录、外部媒体和私有配置。报告问题前请核对「设置 → 关于」的诊断预览，移除素材、对话和密钥。参见[更新记录](CHANGELOG.md)和[贡献指南](CONTRIBUTING.md)。

## 来源与许可

ShortStudio 是基于 ArcReel 修改的独立短视频分支，重新设计了作品创作、资产管理、审片、剪辑与交付流程。上游发行镜像及剧集工作流文档不代表本分支。

Powered by ArcReel — https://github.com/ArcReel/ArcReel

Copyright © 2026 Pollo3470 and ArcReel contributors.

[GNU AGPL v3.0](LICENSE) · [NOTICE](NOTICE) · [LICENSES](LICENSES)
