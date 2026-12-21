---
id: deployment
title: 部署、升级与恢复
sidebar_position: 1
---

# 部署、升级与恢复 {#deployment}

需要 Git、Docker 和带 `--wait` 的 Compose v2。首次源码构建需联网拉取依赖。使用向导还需要 Python 3.10+，可按系统改用 python3 或 py。

```sh
git clone https://github.com/qiujie8092916/ShortStudio.git
cd ShortStudio
python scripts/start_studio.py
```

向导在用户主目录的 `.shortstudio` 下创建 data 和 private.env，重复执行沿用已有设置。查看该私有文件中的 AUTH_USERNAME 和 AUTH_PASSWORD，然后打开 [本机工作台](http://127.0.0.1:8000/app/shorts)。只想生成配置可加 `--init-only`。

## 手动安装 {#manual}

也可在仓库外创建空数据目录，将仓库的 .env.example 复制到仓库外的 private.env。填写 STUDIO_DATA 绝对路径与 AUTH_PASSWORD 强密码。替换以下示例中的配置路径，后续操作始终使用相同配置。

```sh
docker compose --env-file /path/to/private.env -f compose.yaml config --quiet
docker compose --env-file /path/to/private.env -f compose.yaml up -d --build --wait
```

默认仅监听本机。端口占用时改 STUDIO_PORT。健康检查访问 `/health`。预构建镜像需等对应版本在 GHCR 发布后才可用，届时将命令中的 compose.yaml 换成 deploy/image/compose.yaml，去掉 `--build`，只选一种安装方式。

## 更新和恢复 {#restore}

停止写入并停服，备份整个 STUDIO_DATA、私有配置和外部媒体。用独立目录、端口和 Compose 项目名验证副本，再更新源码重建。回退时同时恢复旧代码及其匹配的数据。不要同时挂载同一个数据目录。域名访问请配置 HTTPS 反向代理、上传限制和流式响应。
