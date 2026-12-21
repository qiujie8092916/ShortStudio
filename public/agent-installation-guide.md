# ShortStudio MCP

在客户端添加名为 shortstudio 的 Streamable HTTP 服务，地址为 {{BASE_URL}}/mcp。无需安装外部 Skills。远程连接使用 HTTPS。
在 {{BASE_URL}}/app/settings?section=access-tokens 创建令牌，用客户端的凭据存储设置 Authorization 请求头，值为 Bearer 后接空格和令牌。不要把令牌贴进聊天或提交到仓库。

先执行 initialize、tools/list 和 list_projects，确认服务名、工具清单和结构化作品列表。连接验证到此结束。
经用户授权创作时，使用 create_project 或已有作品名，先读 get_short_work 和 get_short_services。按工具返回的输入结构管理片段、保存草稿、提交生成和查询版本，确认选用或导出后刷新作品页。不要自动重试写入、生成或导出。仅使用当前实例实际列出的工具。
