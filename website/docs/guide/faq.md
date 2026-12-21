---
id: faq
title: 常见问题
sidebar_position: 5
---

# 常见问题 {#faq}

## 启动或导入失败 {#startup}

检查 Docker 是否运行、端口是否占用、数据目录是否存在并可写。用部署时相同的私有配置运行 `docker compose --env-file /path/to/private.env logs --tail 50 studio`。导入失败时检查文件大小、浏览器解码能力与磁盘空间，可尝试 MP4 中的 H.264 和 AAC。

## 找不到成片或引擎 {#support}

先看制作任务是否完成，再回到对应作品的导出记录。AI 能力页没有引擎时仍可导入剪辑。反馈时附上设置 → 关于的诊断预览、复现步骤和预期结果。移除个人路径、素材、对话与密钥。若仓库尚未开放 Issues，请先保留脱敏报告。
