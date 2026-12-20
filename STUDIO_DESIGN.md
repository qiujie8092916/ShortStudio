# 短视频工作台产品与技术设计 / Studio design

## 1 · 现有能力与取舍 / Inventory

| 任务 | 延用 | 收敛与补足 |
| --- | --- | --- |
| 找作品 | 项目存储、回收站、导入导出、收藏、归档 | 首页与作品共用导航与实时状态。作品名即切换入口 |
| 组织人物、商品、场景、道具 | 原项目的四类资料、旧全局收藏、原有多角度参考、组合、项目文件、资产媒体读取 | 一个目录、一套编辑和选用行为。保留企业级供应商素材操作的原生详情。按类型和名称提示可能重复项 |
| 整条创作 | 作品、指令、引擎能力、草稿、候选、AI 会话 | 单条默认，按需增加片段。文本引擎允许管理资产，明确提示参考限制 |
| 看进度与成本 | 队列、调用账本、统计、取消、用量明细、任务变化通知 | 一个使用记录入口。队列负责执行状态，账本负责实际调用与费用。取消排队与停止接收结果分开确认 |
| 审片、剪辑、导出 | 候选、采用历史、双画面、逐帧、时间线、字幕、配乐、导出规格 | 共享预览区域，保持草稿。原生分集和单元只作数据格式，避免把短剧步骤强加给短视频创作 |
| 管理环境 | 供应商、模型、存储、MCP、语言、界面偏好 | 设置专注配置，历史设置链接转到使用记录 |

## 2 · 创作者路径 / Creator workflow

打开工作台后可以继续上次作品，也可以用标题和画幅创建作品。首屏提供写描述、选已有角色和导入视频。打开资产时保留当前作品与目标片段，选用后回到指令。上传素材前不要求用户了解引擎协议。选择参考图后核对图号，切换模型时按实际能力校验。确认提交前不调用生成模型。等待期间可以查看其他页面。任务完成不强制跳转，点击记录再回到作品。

工作台层提供作品、资产库、使用记录和设置。进入作品后增加创作和剪辑。审片沿用创作播放器，导出靠近时间线与候选。AI 会话可以固定，抽屉不遮挡提交操作。亮色、暗色和系统主题共用语义颜色，预览保持深色。窄屏底部导航，弹窗内容独立滚动，焦点可见，关闭后返回原操作处。保持四语文案及原始用户内容。

## 3 · 数据与权责 / Data ownership

- 资产用稳定标识关联。名称可重名，不能作为共享依据。全局档案可独立存在，作品私有档案限当前作品。私有表示作品范围，继承部署原有的访问控制，不提供额外的用户隔离。
- 目录读取旧全局收藏、作品索引和已明确共享的人物组。浏览不写回工程。未关联的旧资料按来源隔离。显式采纳后保存主档案，保留旧版本。合并前展示两份资料、影响范围并选择主档案。合并保留旧文件与原始记录。
- 原始照片、视频、录音默认在作品内。只有用户明确选择的文件进入共享目录。档案管理参考视图、默认图和可复用描述。作品内临时勾选、组合和编排独立。归档不销毁已有引用。
- 媒体引用采用相对键。保留可移植的作品内媒体快照供现有引擎、脚本、导出、离线恢复使用。按内容校验，禁止跨根路径与链接穿透。备份覆盖数据根目录、数据库和远端媒体。共享关系不能仅由导入包内的声明建立。
- 修改需核对修订并按固定顺序获取锁，失败恢复正式元数据。工作台写入不触发自动跳页。切换作品或标签页时避免旧请求覆盖当前结果。队列与账本按任务 ID 关联，未定价不等于免费，一个任务可有多次调用，失败或取消可能没有调用。
- 验收覆盖空库、有历史数据、跨作品选用、隐私范围、同名对比、草稿保持、任务状态、键盘、触控尺寸、四语资源、离线恢复。不得在真实历史工程中执行自动生成或清理。

## English

Reuse the project store, legacy asset metadata, task queue, usage ledger, native timeline and export pipeline. The library, usage and settings keep their position across workspaces. Start with a whole video, select references or import existing footage, review candidates in the player, then edit and export. Active work is visible without changing pages. Project files and one-off choices are private to the work by default. A private scope inherits the deployment's existing project access model.

Use stable identifiers, explicit membership and version checks. Read old records in place. Compare duplicates and choose the winning profile explicitly. Keep previous records, project snapshots, saved drafts and rendered videos. Never infer shared identity from a matching name or imported metadata alone. Queue state and billable calls have different lifetimes. Check desktop and touch layouts, translations, conflict handling, historical references and isolated recovery before release.
