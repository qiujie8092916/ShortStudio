---
id: architecture
title: 架构与扩展
sidebar_position: 1
---

# 架构与扩展 {#architecture}

ShortStudio 由 React 工作台、FastAPI 服务与 Python 领域模块组成。开发环境见[贡献指南](./contributing.md)。

## 一次创作如何保存 {#overview}

`frontend/src/components/shorts` 按作品展示片段与版本。服务端在 `server/routers/generation/shorts.py` 处理草稿、服务状态和生成请求。扩展引擎时同时检查 `server/services/shorts.py` 的能力声明、输入验证与执行适配。模型、工具和文字会话分别授权。

剪辑方案只保存素材引用、入出点、字幕与混音参数。渲染任务生成独立交付文件。计费按模型调用统计，不能把素材导入或本地渲染算作模型生成。工程目录与数据库要一起备份。

## 开发边界 {#extensions}

存储格式和迁移编号延续上游约定。修改接口时同步更新服务端校验、前端类型、录制数据与真实浏览器流程。历史决策见 [ADR](https://github.com/qiujie8092916/ShortStudio/tree/main/docs/adr)，当前界面术语见 [GLOSSARY](https://github.com/qiujie8092916/ShortStudio/blob/main/GLOSSARY.md)。
