---
id: providers
title: AI 能力与联网
sidebar_position: 3
---

# AI 能力与联网 {#providers}

## 先确认需要什么 {#choose}

在「设置 → 供应商」接入账号或填写 API Key。OpenAI 支持选择已登录的 Codex 连接并点击「获取模型」。刷新后保留启停设置。打开「设置 → 默认模型」，分别选择文本和图片模型。Codex Image 支持文生图。作品已设置专用模型时优先使用作品配置。

## 配置和费用 {#configure}

参考跟拍使用 Tela。在「供应商」添加自定义供应商，选择 Tela，填写地址和密钥。服务不要求密钥时勾选「该供应商无需密钥」。获取并启用视频模型，在「默认模型」检查连接并为新草稿选择引擎。偏好按账号保存。Docker Desktop 访问宿主机可用 host.docker.internal。可在模型详情绑定价格，未定价仍可生成。

目录默认使用随包数据。手动检查或设置 `SHORTSTUDIO_CATALOG_SYNC=1` 会访问 GitHub 上的 ArcReel 模型目录。模型调用可能发送素材并产生费用，提交前核对输入和最终提示词。「制作任务」追踪进度，「模型调用」显示实际请求和重试。一次任务可对应零次或多次调用。
