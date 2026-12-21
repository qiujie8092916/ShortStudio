# ShortStudio · 短视频创作工作台

[English](README.en.md) · [创作与自托管指南](SHORT_VIDEO.md) · [上游 ArcReel](https://github.com/ArcReel/ArcReel)

从已有视频开始剪辑，或连接生成引擎，从一段描述开始创作。ShortStudio 把素材、生成版本、审片记录和成片放在一件作品里，方便你回来试另一种剪法。

![剪辑工作区，左侧为项目素材，中间为竖屏预览，右侧为片段属性，下方为多轨时间轴](docs/assets/shortstudio-editor.png)

## 先剪一条短视频

1. 在「最近作品」新建作品，选择「导入视频」。导入和剪辑无需配置生成模型。
2. 在「剪辑」中选中视频块，拖动边缘调整起止时间。在「项目素材」加入图片或音乐。可手写字幕或导入 SRT。
3. 点击「导出视频」，核对画面尺寸、帧率和片段顺序。完成后在「导出记录」预览或下载 MP4。

| 想做什么 | 从哪里开始 |
| --- | --- |
| 换一个生成效果 | 「再生成一版」保留前面的结果，点缩略图切换，支持并排审片 |
| 接上另一段内容 | 「添加片段」或从项目素材拖入视频块 |
| 保留原剪法再试新版 | 「用此版剪辑」中选择「复制方案换版」，仅替换指定位置 |
| 将一段独立成片 | 直接导出，或在「生成版本」中将片段另存为作品 |
| 了解重试和成本 | 「使用记录」区分制作任务、模型调用和会话，费用取决于供应商与价格配置 |

## 使用 Docker Compose

克隆源码后，在仓库根目录执行后续命令。

```bash
git clone https://github.com/qiujie8092916/ShortStudio.git
cd ShortStudio
```

> 首次安装请使用独立的空数据目录和数据库。ShortStudio 独立维护，数据库和作品格式可能与 ArcReel 不同。请保留原有数据和备份，避免两个服务共用同一存储。仓库的 `main` 用于源码发布，推送代码不会自动发布容器镜像。

需要 Docker 与 Compose 插件。先在仓库外建立空数据目录和私有环境文件。以下示例中的路径与密码都要替换。

```dotenv
STUDIO_DATA=/absolute/path/to/studio-data
AUTH_USERNAME=admin
AUTH_PASSWORD=replace-with-a-unique-random-password
```

默认只显示本机版本，帮助随应用提供。如需在「设置 → 关于」检查更新，可在私有环境文件设置 `SHORTSTUDIO_RELEASE_REPO=owner/repository`，重新创建容器后生效。该页面只查询所指定公开仓库的 GitHub Releases，不会安装更新。

从本分支源码根目录运行，替换私有文件路径。

```sh
docker compose --env-file /path/to/private.env -f compose.studio.yaml config --quiet
docker compose --env-file /path/to/private.env -f compose.studio.yaml up -d --build
```

打开 [本机工作台](http://127.0.0.1:8000/app/shorts)。首次构建需要下载依赖。默认仅绑定本机，远程访问请按[部署说明](SHORT_VIDEO.md)配置认证和 HTTPS。

## 配置与数据

- 文字助手、视频生成和 CC Switch 读取器均为可选项。可配置多个引擎，各自的参考素材、音频和帧数限制见[配置指南](SHORT_VIDEO.md)。仓库不含模型权重或供应商凭据。
- 界面支持中文、英文、俄文和越南文。剪辑以连续视频拼接为主，图片作为静帧，音频放入配乐轨。
- 项目数据保存在仓库外。生成版本和历次 MP4 会占用磁盘。迁移前停写，完整备份数据与私有配置，用独立副本验证恢复。避免两个实例同时写入同一数据目录。
- 提交问题前请移除个人素材、账号、路径、密钥和会话内容。贡献前阅读 [CONTRIBUTING](CONTRIBUTING.md)。

## 来源与许可

ShortStudio 是基于 ArcReel 修改的独立短视频分支，重新设计了作品创作、资产管理、审片、剪辑与交付流程。上游发行镜像及剧集工作流文档不代表本分支。

Powered by ArcReel — https://github.com/ArcReel/ArcReel

Copyright © 2026 Pollo3470 and ArcReel contributors.

[GNU AGPL v3.0](LICENSE) · [NOTICE](NOTICE) · [LICENSES](LICENSES)
