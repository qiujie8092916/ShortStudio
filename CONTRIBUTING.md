# 贡献指南

请先在独立的数据目录中复现问题。不要上传作品、诊断包、私人配置或真实供应商密钥。

## 本地开发环境

准备 Python 3.14、uv、Node.js 26.14+、pnpm。先按 README 创建私有配置。开发时在终端单独设置认证变量和独立的 ARCREEL_DATA_DIR。切勿共享正式库。

```sh
uv sync --locked
pnpm --dir frontend install --frozen-lockfile
pnpm --dir website install --frozen-lockfile
uv run uvicorn server.app:app --host 127.0.0.1 --port 1241
```

另开终端运行 `pnpm --dir frontend dev`.

## 测试

`uv run python scripts/gate.py --changed --full` 在 Linux 环境运行受影响域的完整检查。Windows 可使用 WSL2。使用独立测试目录，不连接付费服务。

## 文档维护

同步更新中英文。仅对核对过的源文件执行翻译登记。

```sh
node website/scripts/translation-lock.mjs status
pnpm --dir website check
pnpm --dir website build
```

## 工作流程

从 main 建立短期分支，向 ShortStudio 提交小范围 PR，附复现路径、测试结果和脱敏截图。保留版权、NOTICE、许可证和来源链接。

## 发版流程

版本由 version.json、pyproject.toml 与 frontend/package.json 共同记录。同步更新 uv.lock 与 CHANGELOG.md。合并源码不会发布镜像。发布前需在全新数据目录完成一次真实导入、剪辑、导出和重启验证。

问题反馈计划使用 Issues。开启后请选择安装、兼容性、故障或功能模板，不需要 Discussions。保留已有分支、标签与历史引用。不要在公开报告中粘贴原始日志、密钥、真实作品或完整配置。

维护者发布前还要核对 deploy/image/compose.yaml 的版本标签。确认 Pages 的部署源是 GitHub Actions、仓库具备包写入权限后，在 main 手动运行 Publish ShortStudio，按需选择 docs、image 或 both。全量测试通过才会发布。首次发布后确认 GHCR 包公开可拉取，在未登录的环境验证镜像和中英文文档链接。已发布的版本使用新版本号迭代，保留历史引用。
