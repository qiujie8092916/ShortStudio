---
id: providers
title: AI 能力与联网
sidebar_position: 3
---

# AI 能力与联网 {#providers}

## 先确认需要什么 {#choose}

在设置 → AI 能力查看存储、协议与连接状态。检查连接不会提交生成。文字助手需要兼容的 `/health` 和 `/text` 服务。视频服务使用 `/v1/models` 和异步 `/v1/videos` 接口。仅文本生成选 `text-video-json`，有参考图、动作或音频时选支持相应输入的 `tela` 服务。在线只表示探测成功。

## 配置和费用 {#configure}

展开「配置本机服务」，选择协议、主机与端口。管理员将示例合并到服务器 private.env，填写实际密钥并重新运行部署命令。Docker Desktop 访问宿主机用 host.docker.internal。供应商和默认模型不会自动变成跟拍引擎。默认引擎按浏览器保存。

目录默认使用随包数据。手动检查或设置 `SHORTSTUDIO_CATALOG_SYNC=1` 会访问 GitHub 上的 ArcReel 模型目录。模型调用可能发送素材并产生费用，提交前核对输入和最终提示词。「制作任务」追踪进度，「模型调用」显示实际请求和重试。一次任务可对应零次或多次调用。
