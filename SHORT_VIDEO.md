# Short video studio / 短视频创作

Modified distribution, 2026-12-17. Powered by ArcReel — https://github.com/ArcReel/ArcReel

[中文入门](website/docs/guide/getting-started.md) · [First cut](website/i18n/en/docusaurus-plugin-content-docs/current/guide/getting-started.md)

**0.1.0** · 首页可直接使用本地示例或导入视频。设置 → AI 能力查看已接入的协议、生成限制和可用空间。模型目录默认不联网更新，可在此手动检查，或在私有配置设置 `SHORTSTUDIO_CATALOG_SYNC=1` 开启每日检查。

Start from the local sample or import your footage. Open Settings → AI capabilities for supported inputs, service checks and available disk space. Catalog updates are off by default. Check manually or set `SHORTSTUDIO_CATALOG_SYNC=1` for daily updates.

## 中文

### 从创作到交付

一件作品默认制作一条完整视频。想换一种拍法就「再生成一版」，想在后面接一段新内容才「添加片段」。片段编号用于定位素材，V1、V2 是同一片段的不同生成结果。剪辑方案记录成片里实际出现的内容、顺序、剪点、字幕和配乐。方案名可以自定义，实际内容以方案中的片段列表为准。

创作页用 `?clip=E1U2` 定位已保存的片段，`review` 定位同一片段的候选版本。省略编号时沿用当前标签页的选择。新草稿在分配编号后才有片段链接。切换片段和候选时替换当前地址，后退直接回到上一页。链接只定位已保存的内容，不分享本机未保存的改动，也不授予访问权限。剪辑页保留 `tl` 时间线编号，时间点 `t` 只定位一次。作品状态、排序、资产范围、分类和制作任务筛选可随地址恢复。会话与任务调用用记录编号定位，搜索词、描述和对话正文不进入链接。

在创作描述下打开「人物设定」，可以逐段选取档案文字并改写，确认后追加到当前描述。角色参考图只提供视觉参考。文字设定不会自动拼进生成提示词，提交前检查最终提示词。取消不会更改档案或草稿。

在并排审片中，动作参考与作品画面分别加载。两路首帧都可用后才可以同步播放或定位。一侧失败或加载过久时，可单独重试该侧。切换片段、暂停或定位会取消上一次播放。

- 选择素材后核对参考图数量、动作片和声线。分析参考视频时，系统按引擎支持的帧数调整目标时长。没有音轨的动作片不能锁定原声。分析不到拍点时保留手写内容。
- 「时间点与动作」默认留在作品。每次生成前可以勾选将它追加到本次提示词，检查预览后再提交。来源链接不会自动追加。载入旧参数不会沿用发送许可。
- 对比版本时可切换单画面、并排审片和两倍放大。点击画面选择放大位置。在「任务与素材记录」中进入关联任务，再查看调用。
- 新建剪辑方案时跳过没有视频的草稿。打开「项目素材 → 片段」查看状态，补齐后点加号或拖到时间轴。移除仅影响当前方案，至少保留一段。移除再追加会重新使用素材，想恢复原剪点请直接撤销。
- 点预览下方的版本缩略图，再点「用此版剪辑」。有唯一匹配的单段剪辑时继续编辑。要换版本时，选「复制方案换版」并核对要换的位置，或选「仅剪此段」。副本保留原方案的剪点、字幕和配乐，过短的新素材可能无法容纳已有剪点。
- 「生成版本 → 片段另存为作品」复制保存的本段参数、素材、已生成的视频、个人审片备注和本段导出文件。剪辑方案和费用记录保留在原作品。全局人物继续共享，私有人物独立复制。
- 「项目素材」支持作品文件和资产库。图片以设定时长生成静帧视频，音频从播放位置加入配乐轨。拖动视频块可调整顺序，选中后拖动两端可修剪。分割使用播放位置，复制使用选中片段。撤销和重做在本次编辑期间有效。
- 在剪辑页点「新建剪辑方案」，按作品顺序添加勾选的视频，也可复制当前方案再修改。创作页「导出」可单独导出候选，或选择方案导出整片。
- 顶部「导出记录」按时间列出单段成片与剪辑 MP4，可预览、下载并查看文件大小。重新渲染会保留之前成功的 MP4，磁盘用量随版本累积。合计按文件大小计算，磁盘实际占用受硬链接和文件系统影响。已被旧版覆盖的文件无法追回。剪映草稿另行管理。
- 「编辑字幕」定位到所选片段或播放位置对应的片段。「预览字幕」控制播放器显示，导出时单独确认是否烧入。

打开 /app/shorts 进入「最近作品」。每件作品可以直接创作整条视频。顶部作品名用于切换和搜索，左上角图标或作品列表中的「最近作品」可回到首页。设置 → 通用 → 界面语言统一控制中文、英语、越南语和俄语。界面切换不会改写已有作品、提示词、对话或素材。用户内容、引擎原始返回和高级 Agent 模板保留来源语言。

首页、资产库、使用记录和设置共用全屏导航。桌面端的「设置」固定在左下角，窄屏在底部导航最右侧。

桌面和平板可点主导航顶部的按钮切换图标或图文模式。手动选择后，当前浏览器会在作品内外沿用该偏好。收起时，悬停或用键盘聚焦可查看功能名。手机保留带文字的底部导航。设置 → 通用 → 重置工作区布局会同时恢复主导航默认状态。

作品状态、资产范围和使用记录的单选筛选可用方向键操作，遵循系统减少动态效果偏好。作品卡片的更多菜单可打开当前作品的设置，返回时回到作品列表。左下角设置用于整个工作台。桌面端可搜索设置分类，窄屏可用顶部选择框切换。

- 新作品可直接点「选择已有角色」，也可从「资产库 → 人物」进入。按角色名、描述或人物分类查找，无需先收藏。选中其他作品的角色后点「关联并使用」。仅支持文本的引擎可先关联，再切换引擎。独立的同名角色会保留，新增角色名附加序号。
- 在「管理参考图 → 人物档案与默认参考」保存默认面部、身形、声线和人物特征后，已关联的作品下次选用该角色时会使用更新后的资料。当前草稿不会自动换图。只想临时换图时，在人物卡片上勾选本次参考。旧收藏也可直接从目录选择。
- 备份时保留整个数据根目录，包括 studio-library 目录、旧关联表 studio-character-links.json 和数据库。每个作品保存自己的媒体副本，导入为其他作品时不会自动加入原共享组。
- 从描述开始时，选择「新作品」，填写作品名与画幅，输入创作描述，点击「生成视频」核对参数，再确认提交。
- 「再生成一版」保留前面的版本。要连接不同内容，保存后点「添加片段」。片段列表此时展开，资产应用按钮会显示片段序号。单段时可直接点预览下方的缩略图或顶部「生成版本」。
- 已有视频可以点「导入视频剪辑」，直接作为新内容进入剪辑，无需配置生成引擎。已有时间线不会自动重排，请检查未使用素材和时间线内容。
- 「设为当前版本」把原始生成版本设为当前剪辑素材，保留当前创作描述。「导出视频」或「导出此片段」只生成可下载文件，裁切和音轨选项只影响该文件。多段合并、字幕与配乐请从剪辑页导出。

### 选择版本和导出

- 创作页顶部「生成版本」列出当前片段的所有生成记录。点击「选用与导入历史」可以恢复曾作为剪辑素材的视频。两者独立编号。
- 点击「导出」下载当前剪辑素材，或选一个生成版本，下载已有成片。需要不同裁切或原声时，核对选项后单独导出，再点击对应下载按钮。
- 有多套方案时在剪辑页左上切换。右侧「方案中的片段」跳到对应位置，在「片段版本」中选择原始候选或某次导出，点「应用版本」。只更改这条时间线中的这一处。若新视频太短，先调整剪点和字幕。选「跟随创作页选用」可恢复联动。
- 拼接、字幕和配乐完成后保存剪辑，点右上「导出视频」，核对时间线、规格和字幕选项，完成后下载。导出范围为当前时间线。

### 使用记录

- 「总览与趋势」位于各页签上方，点击标题可以折叠。成功率和失败率只以成功和失败的调用为分母。取消数另列。人民币按「参考汇率」折算为美元，默认 1 美元兑 7 元人民币。调整后，历史总览、趋势、列表和排序一起更新，调用详情保留原始币种。未定价与订阅调用单列。
- 在「制作任务」看进度、调用次数和总费用，也能取消排队或审看结果。次数包含进行中的调用，合计只计已定价的终态调用。点「查看调用」按任务编号查看跨页、全时段的调用，包括重试。金额不受列表状态筛选影响。尚未调用模型的任务、纯本地导出等可能没有调用记录。重新提交产生新任务编号时，分别查看各自的记录。
- 四个页签左侧为标题及相关筛选，右侧可刷新或点「显示列」选择字段、前后移动、左右固定、排序或恢复默认。操作列默认固定在右侧，可取消。桌面拖动表头换序，点击数据列标题依次切换升序、降序和默认顺序。桌面上拖动表头分隔线调整宽度，也能聚焦分隔线后用左右方向键调整，双击可恢复单列宽度。窄屏自动切换为卡片。列设置及折叠状态按账号保存在本机浏览器。
- 「模型调用」按实际调用列出用量、费用和状态。点行内的「查看关联任务」打开对应的制作任务。制作任务和模型调用使用同一张关联片段的当前预览图。查看历史结果请打开对应版本。表格时间使用本地时区，精确到秒。打开有任务编号的调用详情，点「查看关联任务」可以单独定位该任务，再点「返回模型调用」回到原详情。
- 「构成」按作品、供应商或模型汇总符合筛选条件的生成调用与 AI 会话。点「查看模型调用」保留时间、作品、供应商、模型和媒体类型。查看 AI 会话时保留适用的筛选条件。

### 作品和资产分类

- 作品、人物、商品与穿搭、场景、道具、图片、视频和音频各有一套分类，名称可以重复。分类按账号保存到工作台数据目录，同一账号在另一台设备刷新即可读取。分类不改变素材的可见范围，也不复制文件。导出单个工程时不携带个人分类。
- 点「新建分类」选择上级，或在「管理分类」中点击对应行的文件夹加号创建子分类。同一上级内名称唯一，不同分支可以同名。原有分类保留在顶层。
- 点卡片的标签图标勾选一个或多个分类。桌面端可以把卡片拖到左边的分类上，原分类会保留。手机上点「全部」筛选，长按卡片进入多选。「批量选择 → 全选筛选结果」包含当前筛选中尚未展开的项目。半选表示只有部分内容在该分类内，保持不动即可保留原有归属。
- 「管理分类」可以调整同级顺序、重命名或更改上级。移动时下级随之保留。筛选上级会汇总所有下级，同一内容只显示和计数一次。勾选框仅表示直接归属。删除分类时，直属子分类按原顺序上移一级，更深层级保持原结构。若上移后重名，先改名或移动其中一个。作品和资产始终保留。没有归类的项目在「全部」中查看。分类数量会随搜索词、作品状态和资产范围变化。资产库仅匹配当前类型的名称和描述。选择自定义分类后在资产库新增档案，会自动归入该分类。

### 作品管理与任务

首页使用作品卡片，可搜索、排序、收藏、归档、重命名、复制、导入或导出工程包。收藏和归档只在当前账号的当前浏览器生效，归档的作品仍在工程目录内。移入回收站会影响其他使用者，请留意恢复期限。复制会临时在浏览器中打包工程，需要足够的内存和磁盘空间。打包前检查对话、人物、媒体和提示词。右上角查看当前运行和排队数量。打开「使用记录」切换制作任务、模型调用、AI 会话和构成。工作台首页默认所有作品，作品内默认当前作品，可以切换范围。队列中成功的工作台视频任务可直接点「审看候选版本」，打开对应片段的播放器。任务编号和调用费用分别由队列和账本管理。未定价的服务不能按免费估算。停止接收结果后，外部引擎可能仍在计算。

在设置的默认模型页检查本地服务。引擎偏好仅影响当前浏览器的新内容。首次保存后可添加片段。审片时选另一候选版进行对比，可核对参数、同步播放、逐帧定位、记录问题。备注按账号和候选版保存。媒体技术检查提供音画时长、低频波形和估算拍点，需人工试听和审片。选用处理版会把裁切或音轨处理结果写成新版本。历史按钮可恢复已选素材的旧版。

在人物参考图中设置默认面部、身形与人物档案。已有草稿保留原引用。项目文件支持视频最大 1 GiB，图片、音频最大 128 MiB。素材处理可截取画面、提取音频、裁剪、转换帧率，输出为新文件。单次选区最长 5 分钟。

### 从参考图到成片

- 新建资产时检查保存按钮旁的共享范围。从作品内新建图片、视频或音频时，默认仅当前作品可见。在「当前作品」筛选下新增其他类型也默认私有。其余入口默认共享。可在保存前调整范围。已有档案不受筛选影响。标志、插画等普通图片可以直接作为通用参考，与人物的面部、身形参考一起使用。文字会话不会自动收到这些图片。
- 在生成区查看当前片段的任务状态。停止接收后，推理服务仍可能继续计算。审片以媒体实测时长为准，尤其要核对末尾。选用原片后，到剪辑中设置出入点。
- 在时间线上选择片段，展开「原片审片标记」。点时间可跳到保留范围内的原片位置。剪掉的部分或处理版只保留标记供核对。片段和配乐修改请先保存再导出。
- 渲染成片前核对时间线时长、素材规格和作品导出规格。放大不会增加原始细节。若素材信息不全，请先查看原片。渲染后等下载入口就绪再下载。

- 在多台设备或多个窗口编辑同一片段时，保存会检查初始版本。发现冲突后，请先复制本地修改，再放弃本地暂存并刷新，核对另一端的改动。此保护覆盖工作台的片段草稿，不是多人实时协作。
- 服务重启后若生成任务缺少可接续的编号，请核对使用记录和引擎状态，避免重复提交。草稿目录采用作品名与时间线名。剪映草稿支持手写和分时字幕，旧草稿包需要重新导出才能包含新增的字幕轨。

### 专业配置

- 在「设置 → 供应商」里先选服务和渠道，再添加并启用密钥。密钥弹窗内的操作独立生效。计费倍率等页面级修改由底部的「保存」提交，「放弃修改」只撤销尚未提交的内容。
- 搜索已添加的模型时可以输入名称、模型 ID 或调用端点，再按启用状态筛选。远端模型发现需要可用凭证，仍可手动添加。自定义供应商在窄屏上按行显示模型，展开可编辑端点和能力参数。
- 「设置 → 默认模型」作用于全局。打开作品菜单里的「作品设置 → 模型」可单独覆盖支持的通道。保留「跟随全局」即可继续使用全局设置。
- 手机可用项目记忆上方的文件选择框切换文档。在项目文件中点选条目查看详情，点左上方的返回箭头重新浏览目录。

### 工作区和保存

短视频编辑器沿用主应用的 React 路由和鉴权。旧的 /shorts/index.html 书签会跳转到新界面。顶部点击作品名可以搜索并切换作品。左侧导航切换创作和整页资产库，右栏切换指令和 AI 会话。点右栏图钉「固定 AI 会话」，切到剪辑、用量或设置仍可继续聊天。预览右上角可进入专注审片，按 Esc 返回。作品切换后请先核对当前内容和未发送的内容。

拖动分隔线分别调节左栏、指令和会话的宽度。聚焦分隔线后可用方向键微调，按住 Shift 加快。双击或按 Enter 复位单栏，「设置 → 通用 → 重置工作区布局」还原默认面板和宽度，同时取消固定会话。偏好按账号保存在当前浏览器。窗口变窄时，工作台依次把左栏和指令移入抽屉，变宽后按偏好恢复。手机竖屏可上下拖动会话上边缘，点「展开会话」或「恢复分屏」。手机资产页将固定的会话收为可展开的底栏。小屏设置使用分类和列表选择器。

没有参考视频时点「查看候选」，有参考视频时可「并排审片」。列表分别显示候选时长、渲染耗时和已导出成片的规格。复用版本时检查上次导出的裁剪、时长和音轨选项，核对后方可再次导出。点击时间线的 BGM 条可直接编辑配乐。

作品编辑页沿用全应用的语言和主题。浏览器按用户、作品和片段在当前标签页暂存未保存内容。刷新或返回时会恢复。关闭标签页前请点「保存草稿」或 Ctrl / Cmd + S。暂存不能替代工程备份。

### 资产库与多角度参考

从任一工具点「资产库」进入同一整页资产库。顶部显示当前内容和已选图数。切换人物、商品与穿搭、场景、道具、图片、视频、音频或项目文件，点卡片上的「用于作品」或「用于片段」返回创作描述，核对后保存。只想浏览时用左上角返回原工具。场景和道具共用一个参考位。项目文件可指定图片用途、动作视频或独立声线。

在人物卡片点「管理参考图」。沿用已有主图和外观，补充图片可按面部、身形分别导入，填写正面、侧面或背面等角度。支持批量上传。点击「保存档案」后回到人物卡片，勾选本作品或当前片段要用的照片。移除关联会保留底层文件和历史记录。

人物、商品、场景和道具档案在「全部」下新建时默认共享，可以选择「仅当前作品」。私有表示作品范围，同一部署内能访问该作品的用户仍可查看。项目文件中的原始媒体默认留在作品内，确认「加入全局资产库」后才能在其他作品中选用。已关联作品保留媒体快照。临时勾选不更新档案，中央的参考图预览不代表已生成视频。

同类同名资产会提示「对比同名资产」。核对默认图、描述、关联作品后选择主档案，再确认合并。原档案在归档中保留，已保存草稿和成片不自动替换。如果同一作品同时引用两份资料，请保持独立，避免破坏旧文稿绑定。归档隐藏新选择，不删除文件。在「作品高级工具」中仍能使用上游的作品级素材工具。

每次提交最多 6 张图片，包括商品和场景。主参考按形象、面部、穿搭、场景顺序排列，补充图片排在其后，可以前移。更换图片后请检查图号与指令是否一致。「插入提纲」会按当前顺序列出图片用途。提交前在「核对生成」对照缩略图和图号。文字会话可选择把规格和图号加入上下文，图片只交给支持参考图的视频引擎。

旧片段缺失图片分组时，打开或载入参数会按文件路径识别人物和已有外观，无法匹配的图片按原顺序显示为历史图。只有主动保存才会写回作品。

点击「收藏参考组合」可保存当前选中的形象、面部、补充图、商品、场景和独立声线，并补充文字说明。使用「跨作品复用」选择来源、预览并确认后，媒体会复制到目标工程，说明会附加到编辑框。复制不会同步后续改动，也不会创建或覆盖同名人物。音轨和图片引用次序请在提交前确认。使用有权处理的素材。共享前检查 source/shorts/library、组合记录及文字会话。

### 从 CC Switch 导入

管理员用配置的工作台地址登录，在「设置 → MCP 服务」或「设置 → 提示词模板 → 个人提示词」点击「从 CC Switch 导入」。勾选后预览、改名或编辑提示词，确认后逐项保存副本。一次最多选 100 项。同名项不会被覆盖。工作台不会回写 CC Switch，也不会自动同步后续修改。

- MCP 支持 stdio 和 Streamable HTTP。SSE 和疑似包含凭据的参数或地址会提示手动处理。环境变量和请求头只保留待填字段名。检查命令、路径、运行依赖和敏感内容后再确认。导入的服务默认停用，需自行补全并启用。
- 提示词以当前账号的个人模板保存。可在会话或创作描述中点「提示词」手动插入，保留草稿，发送或保存仍由你操作。请先移除敏感信息。不会修改系统模板、记忆或自动执行其中的指令。
- 自行部署时，使用独立的 32 字节随机二进制密钥文件，限制为工作台和本机读取进程可读。服务开启登录鉴权，设置 SHORT_CC_ORIGIN 为本机工作台来源（如 http://127.0.0.1:8000），SHORT_CC_KEY_FILE 指向同一密钥的只读挂载。不要将数据库或整个用户目录挂载到容器。
- 在安装 CC Switch 的电脑运行 `python scripts/cc_switch_bridge.py --origin http://127.0.0.1:8000 --key-file <私钥文件>`，按实际来源替换端口。默认只读打开用户目录下的 .cc-switch/cc-switch.db，可用 --database 指定。读取进程只监听回环地址，默认端口 18769，若指定 --port 请同步配置 SHORT_CC_PORT。仅在来源、签名、请求体和 45 秒有效期均匹配时返回数据。移动端不能发起本机读取。

#### 使用域名

将服务端 SHORT_CC_ORIGIN 和创作者电脑的 --origin 同时设为同一 HTTPS 来源（如 https://studio.example.org，不含路径和结尾斜线）。连接器脚本与 cc_switch_approval.html 保存在同一目录。服务器和本机读取器需使用同一份私密二进制密钥。只与可信的自托管站点配对。域名模式下，管理员在设置页点「连接本机」，浏览器弹出本机授权窗口，检查来源与列表后允许一次。选中条目后再次在本机核对即将发送的详情。返回站点预览并确认才写入账号。取消不写入。手机或其他设备可使用已保存的副本。导入不提供远程运行创作者电脑上命令的能力。

只向外提供工作台的 HTTPS 入口。读取器端口保持回环监听。反向代理需保留请求 Origin 和浏览器窗口间的通信能力。禁止弹窗或强制隔离 opener 的站点策略会使授权失败。短期请求失效后请重新发起。

### 文字会话和剪辑

在「加入上下文」中选择当前指令、规格、拍点、相邻片段或人物设定，点击「加入输入框预览」后先检查发送框，手动发送。默认只返回文字。可切换到「自动编辑草稿」，确认发送后只允许更新本页的描述和拍点，未保存时可立即撤销。等待回复期间手动改稿会阻止自动覆盖。生成、外发、导出、删除均须由用户发起。工程助手具有独立的工具权限，请单独检查其配置。作品备忘保存在浏览器内，主动加入后才随文字发给服务。

剪辑页顶部「导出规格」设置本作品全部时间线的成片短边（720 或 1080）和输出帧率（24、25 或 30）。旧工程默认 1080 和 30。确认前先应用编辑，等待已有渲染结束。设置只影响后续渲染，素材尺寸或帧率不同会放大、缩小或转换帧率。版本卡区分请求帧数、实际时长和导出规格。

片段可设置尾帧定格、整段字幕以及配乐起点、入出点、音量与淡入淡出。可手写或导入 UTF-8 SRT 分时字幕，时间相对剪辑后的片段起点，每段最多 300 条，每条最多 180 字，按时间顺序排列且不重叠。分时字幕优先于整段手写字幕，手写字幕覆盖该片段原字幕。无本地识别服务时请手动处理，不会自动下载模型。可下载 SRT 或通过 MP4 渲染烧入。手写字幕不写入剪映草稿。带自定义字幕的新修订需要本版本读取。超出时间线的配乐会在截断处自动淡出。


「AI 会话」请求独立的文字服务。可先将当前内容的文字加入编辑框，核对后发送。仅发送本轮文字和本会话最近五轮问答。回复可填入指令框，确认保存后才会改动作品。历史按用户保存在工程 source/shorts 目录，分享工程前请检查。输入框按用户、作品和会话在当前标签页暂存，Ctrl / Cmd + Enter 可发送。原工程 Agent 从会话面板单独进入，工具权限独立。

服务端可设置 SHORT_TEXT_URL、SHORT_TEXT_LABEL、SHORT_TEXT_KEY。文字服务在本机监听，用独立随机密钥认证。使用示例适配器时，请先在宿主机登录支持相关隔离选项的 Codex CLI，运行 `python scripts/shorts_text_provider.py --token-file <密钥文件>`。密钥文件仅含 32 字节随机数的 64 位十六进制表示，置于仓库和工程之外。默认地址为 http://127.0.0.1:18768，Docker Desktop 可通过 host.docker.internal 访问。工作台要启用登录保护，仅在可信网络内使用。文字会经 CLI 发送到模型服务商，有权使用该工作台的用户可消耗该账户用量。不要将密钥粘贴到会话。

时间线中点选视频片段后，可改变播放顺序、修改入出点和原声音量、设定下一切点的转场，或从该处放置已上传的配乐。每次修改生成新修订。版本卡上可直接下载已采用的各版成片。用量详情分别显示请求规格、实测产出和已记录的最近一次版本导出。独立时间线的成片以剪辑页的导出记录为准。

1. 从 /app/shorts 打开已有作品，或在「新作品」输入名称、选择画幅。工作台复用项目创建和空白脚本接口。单个作品无需选择分集。新片段保存后成为原项目的视频单元。人物、会话、剪辑与用量页有独立入口，剪辑页只显示时间线及渲染操作。在「资产」页选择人物、商品与穿搭、场景或道具。旧作品不支持商品实体时，仍可直接导入穿搭参考图。
2. 可选导入商品或造型图片。来源地址只记录出处，不自动访问网站。要让模型使用图片，在创作描述中按核对页的实际顺序引用。切换创作类型可插入场景提纲。
3. 参考跟拍可将带声音的视频转换成 24 fps 动作片，查看 40 ms 窗内的低频峰值。峰值只供定位，请试听并校正。标记单独存档，模型实际收到的动作说明以创作描述为准。原声锁定使用同一动作文件的音轨，不能与独立声线共用。
4. 检查本机服务，核对实际提示、帧数、种子与素材后再提交。排队时可以取消，运行中只保证请求停止接收，远端可能仍在计算。无报价时显示未定价。
5. 先核对原声、身份和连续性。选用和导出可以独立操作，设为当前版本会保留草稿描述。想沿用旧参数时另行载入并保存。
6. 项目 source/shorts 目录包含草稿、输入、输出和渲染记录，导出或共享工程时应一并检查这些文件。不要将真实项目、凭据、模型或运行日志提交到代码仓库。

### Text conversations and timeline edits

The optional text service receives the editable message and up to five preceding exchanges. By default, replies are applied manually. An optional edit mode can change the unsaved description and timing notes after the user confirms the request. Conversation history is stored per user inside the project. Check it before sharing a project. The original agent has separate tool permissions. Configure SHORT_TEXT_URL, SHORT_TEXT_LABEL and SHORT_TEXT_KEY on the server. The provider accepts a bearer-authenticated POST to /text containing alternating role and text objects and returns a text field. For the optional Codex CLI adapter, sign in on the host and run `python scripts/shorts_text_provider.py --token-file <path>` with a separate random 32-byte lowercase hex key outside the repository and projects. The adapter listens on loopback port 18768. Model requests use the host account and send text to its provider. Require authentication and restrict access to trusted users.

Select a clip to reorder, trim, mix source sound, add a transition or place uploaded music. Changes append timeline revisions. Download exports directly from the render card. Call details separate generated duration from the latest exported duration.

## 兼容范围

新作品统一使用单作品格式（内部标识 ad）及参考视频单元（reference_video）。无需先准备参考片。此分支已移除原有的分集规划、剧本规划与确认、宫格生成、分镜图批量生成和对应的编辑界面、助手工具与执行入口。旧工程中的人物、音频、脚本、镜头、版本和用量仍依赖原格式，保留共享的读写与历史记录结构。首页只列出参考视频类作品，其他模式仅提示数量并保留原文件。工作台导入会在写入作品前拒绝其他模式的工程包。未完成的旧规划、分镜图与宫格任务无法在此版本继续。请先使用项目与数据库副本验证兼容性，避免让两个版本同时写入一个数据目录。

不要直接覆盖旧安装的代码目录，旧文件残留会使已移除的工具重新出现。请从本分支干净构建。

## 自托管 / Docker Compose

使用仓库外的独立数据目录和私有环境文件。先创建空目录，将 STUDIO_DATA 设为该目录的绝对路径，并设置 AUTH_PASSWORD。不要将密钥或工程放入镜像构建上下文。默认只监听 127.0.0.1:8000。可选 STUDIO_PORT 和 STUDIO_BIND 修改映射，域名访问建议保留本机绑定并由 HTTPS 反向代理转发。需支持长连接、流式响应和媒体上传。

Create an empty directory outside the checkout. Set STUDIO_DATA to its absolute path and AUTH_PASSWORD to a strong private password in a separate environment file. The base service binds to loopback by default. For an existing installation, use a separate copy first.

```sh
docker compose --env-file /path/to/private.env -f compose.yaml config --quiet
docker compose --env-file /path/to/private.env -f compose.yaml up -d --build --wait
```

如需连接器，在环境文件中另设 SHORT_CC_ORIGIN 和 SHORT_CC_KEY。前者是浏览器打开工作台时的完整来源，后者是服务器上独立随机密钥文件的绝对路径。可用 Python 的 secrets.token_bytes(32) 生成 32 字节随机文件。不要把密钥放在网址中。先按上文启动本机读取器，再使用下面的组合配置。未配置密钥时省略整个扩展文件，其他功能仍可使用。

The optional overlay mounts only the shared reader key. Set SHORT_CC_KEY to its server-side path and SHORT_CC_ORIGIN to the exact browser origin. Keep the database on the computer running CC Switch.

```sh
docker compose --env-file /path/to/private.env -f compose.yaml -f compose.connector.yaml up -d --build --wait
```

### 存储和迁移 / Data layout

- STUDIO_DATA 绑定至 /app/projects。数据库、运行数据、作品和历史版本在同一根目录下。每个作品位于 projects/<id>/ 下，包含 source/shorts、reference_videos、versions、edit_timelines 和 renders 等。媒体记录使用相对路径。
- 迁移前停止写入，备份整个目录和独立的私有配置。恢复到新目录并使用相同镜像验证媒体、版本和登录，确认后再切换。不要同时运行两个写入同一目录的实例。
- server/services/studio_media.py 集中处理可见媒体、文件解析和工作目录。当前后端需要普通文件路径，编码器和版本管理仍使用本地文件。网络存储需先验证文件锁、原子替换和数据库要求。未实现直接读写对象存储。
- Stop writers before copying the full data root. Preserve relative paths and versions. Restore into a separate directory and verify it before switching. The current adapter requires filesystem access. Object storage would need a separate adapter and local staging for codecs.

## Configuration / 服务配置

Set SHORT_VIDEO_ENGINES on the server as a JSON object and restart the application. Each key identifies one administratively configured local service. The browser cannot supply arbitrary destinations. In Docker Desktop use host.docker.internal for a service on the host. For native installations use 127.0.0.1. No model files or external services are installed by this feature.

```json
{
  "local": {"label":"Local video","adapter":"tela","url":"http://127.0.0.1:8765"},
  "text": {"label":"Text video","adapter":"text-video-json","model":"example","url":"http://127.0.0.1:8766"}
}
```

Both adapters use POST /v1/videos, poll GET /v1/videos/{id}, and read MP4 bytes from /content under the same job. The optional status check uses GET /v1/models. The tela adapter accepts ordered images, video, and audio data URIs. The text-video-json adapter sends prompt, size, seconds, seed and an optional model, rejecting reference inputs and sound. It is an example contract for compatible services. Optional engine grid configuration, for example `"grid":{"fps":30,"minimum":30,"maximum":300,"step":15}`, describes the installed backend. The default grid is 24 fps and 9 through 721 frames in steps of 8. Motion input uses 24 fps. The grid describes native output and does not retime footage. Other job lifecycles or sampling protocols require an adapter. The server validates the grid before enqueue and again before dispatch.

Short video pages use shared theme styles. Unsaved drafts are recoverable within the same browser tab. Named reference sets copy selected images and voice audio between projects only after confirmation. Review private assets and chat histories before sharing. Timeline output settings are per project. Short edges of 720 or 1080 and rates of 24, 25 or 30 fps are supported. Clip captions follow the edit revision and appear in playback, SRT downloads and burned MP4 renders. Older readers may reject revisions containing custom captions. They are not included in editing drafts. The settings page retains the provider and assistant configuration.

## English workflow

Use another take for a variation and add a clip to extend the story. Pick a thumbnail and choose **Edit this take**. Resume an existing edit, replace one occurrence in a copy, or edit the clip alone. **Save clip as a project** copies saved inputs, videos, personal notes and clip exports. Billing stays in the original project.

Project media provides clips, stills and music. Set the still duration before adding an image. Music starts at the playhead. Drag a clip to move it, drag its edges to trim, or split at the playhead. Undo and redo are local to the current editing session.

Export one take or select an edit for the whole video. Export history retains successful MP4 renders, including the previous file when you render again. File totals show logical sizes. Monitor free space as exports accumulate. Previously overwritten videos cannot be recovered. Draft packages have a separate lifecycle.

A project can contain one standalone clip or several clips. Each clip has a stable ID within the project and can have multiple takes. The number shown in the list is its current position. A timeline selects and trims clips for a particular export.

Open a saved clip with `?clip=E1U2`. The optional `review` identifies a take of that clip. Links take precedence over the current tab's last selection. New drafts receive a link when assigned an ID. Switching clips or takes replaces the current history entry. A link does not grant access or share unsaved edits. The editor keeps the timeline ID (`tl`) and consumes an optional seek time (`t`) once. Links also preserve shelf, sort, asset scope, category and production task filters. Conversations and calls use record IDs. Search text, prompts and chat messages stay out of links.

Open Character notes below the description to select and edit excerpts. Only confirmed excerpts are appended to the description. Check the final prompt before generation. Cancelling leaves the profile and draft intact.

In side-by-side review, playback and seeking become available once both first frames are ready. Retry a failed or slow track without reloading the other. Switching clips, pausing or seeking cancels a pending start.

Timing notes stay in the project by default. Opt in per generation to append them to the prompt and check the final text before submission. Restoring a version does not restore consent. Compare takes side by side or switch views at the same playhead position. Tap a location to magnify it at 2×. Version details link to the corresponding production task and model calls.

New studio timelines omit drafts without video. Append omitted clips once video is available. For a separate cut, use New edit. Name the cut and check the selected videos. Clips start in project order and existing timelines retain their edits. Removing a clip preserves the source but drops its local edits from the current revision. Keep at least one clip. Edit captions opens the selected or current clip. Caption preview and burn-in are independent.

The home page and project workspace share full-screen navigation. Settings is at the bottom left on desktop and at the right end of the bottom navigation on narrow screens.

Use the top control in the navigation rail to switch between icons and labels on desktop and tablets. This browser remembers an explicit choice across pages. Hover or focus an icon for its label. Phones keep labeled bottom navigation. Resetting the workspace layout in General also resets the rail.

Use arrow keys on segmented filters for videos, assets and usage. Selection motion respects reduced motion preferences. Open video settings from the card menu and return to the gallery. The main Settings link opens studio preferences. Find a category using search on desktop or the top picker on smaller screens.

Choose an existing character from the new video screen or the character gallery. Search by character name, description or category and choose **Link and use**. Shared profiles include reference views, default face, body and voice, and character traits. Changes apply on the next selection. Saved drafts and finished videos keep their references. For a one-time change, select images on the character card. Existing favorites and project assets appear in the same directory. A project-only profile stays visible to everyone with access to that project. Raw footage is project-scoped until you explicitly share it. Compare matching records before selecting a primary profile. Merged originals remain archived. The reference board previews source media before generation.

Back up the entire data root, including the database, `studio-library` and the legacy `studio-character-links.json`. Each project keeps local media references. Importing a project under a new ID does not enroll it in the original group.

Open Usage from the navigation or activity indicator for queued jobs, generated media, AI sessions and analytics. The home page covers all videos. Inside a video the initial scope is that video. Choose Review candidate on a completed studio render in the queue to open that version. Unknown prices do not imply free use.

Use the gallery to search, sort, rename, copy and transfer projects. Favorites and archives are local to the account and browser. Deletion affects the project itself. Check the trash retention period before removing anything. A copy uses an archive in browser memory. Review private content before sharing. Filter tasks by status or work. Stopping a request may leave the engine running. Check local services and choose a default engine for new drafts in model settings.

Choose default face and body images in the character profile. Project files accept videos up to 1 GiB and images or audio up to 128 MiB. Extract a frame or audio, crop, trim or convert frame rates into new files. Selections are limited to five minutes. Compare two candidates, listen and step through them, then save timestamped notes. Technical checks and estimated beats still require human review. Choosing a processed result creates a version.

Chat defaults to text replies. Optional draft editing can update only the unsaved description and timing notes after confirmation. You can undo the edit while the draft remains unchanged. Browser notes are included only on request. The separate project agent has its own permissions. Timed captions support manual entry or UTF-8 SRT import with up to 300 non-overlapping cues per clip and 180 characters per cue. Times start at the edited clip's beginning. The studio does not download models automatically.

Assets opens one full gallery from any tool. Use the back button to return without selecting. Apply a card to return to the draft, then review and save. Manage reference images on a character card, label each face or body angle, then select images for the video or the active clip. The character can hold up to 60 additional views. Review the numbered thumbnails before rendering. The studio accepts up to six images per request including product and scene references. Switching assets can change picture numbers. Existing legacy shots retain their original image order. Restore the default panels under Settings → General.

Pin the conversation from the right panel to keep it visible across tools. Drag a divider or focus it and use the arrow keys. Double-click or press Enter to reset one divider. Layout preferences are local to the current browser and account. On smaller screens, the library and instructions move into drawers. On phones, resize the conversation vertically or expand it. Choose a settings category and then a provider from the compact lists. Select a music clip on the timeline to edit it. Review the previous export options before exporting again.

Open /app/shorts to select an existing work or create one by title and aspect ratio. Dedicated project tools open the assistant, asset pages, usage and timeline without the series navigation or script planning interface. The gallery provides access to people, products, scenes, props and project files. Single-video projects use the original project and blank script endpoints. There is no new database migration. Test with a copy of the data first. Only reference-video projects appear in the selector. Series planning, script approval, grid and storyboard image generation have been removed. Finish pending legacy jobs before switching.

Choose the interface language in Settings → General. Chinese, English, Vietnamese and Russian share the same project data. The home screen lists recent videos. Start with one video, compare generated versions, then choose Add clip only when you need more footage. Import for editing opens an existing video without generation. Use this version selects a source for editing. Export video creates a separate download with the chosen crop and audio. Review timing and sound before confirming. Export a complete edit with captions and music from the timeline.

### Select versions and export

Open generated takes in the creator to review every run for a clip. Selections and imports have their own history. Export lets you download the current source or select a take, download an existing output or create a new one.

Choose a timeline in the editor. Select a clip to seek to it, pick the original take or a previous export and apply the version. The change affects only that occurrence. Shorten trims or subtitles first if they exceed the new duration. Select Follow creator selection to resume following the project. Save the edit and use Export video to render and download the active timeline with the desired subtitles and soundtrack.

### Usage

Collapse Overview and trends above the tabs. The success and failure rates exclude cancellations and pending calls. Use Columns to select, move, sort or pin fields on either side and to reset each table. Actions start pinned on the right. Drag headers to reorder. Click a data header to cycle through ascending, descending and default order. Drag a header divider or use its arrow keys to resize. Narrow layouts show cards. These preferences are saved per account in this browser.

Use Production tasks to follow progress, cancel queued work or review a result. View calls shows retries under the same task ID across all dates and pages. The queue shows call counts and estimated USD totals. Change the local reference rate (initially 7 CNY per USD) to recalculate reports and sorting. The original charge is available in the call details. Totals exclude pending, unpriced and subscription calls and stay constant when filtering by status. Model calls lists each attempt with its duration and cost. Use the linked task action on a row or inside its details. Both tables use the linked clip’s current preview. Tables show timestamps in local time with the year and seconds. From a record with a task ID, open the linked task and return to the same detail. Breakdown groups matching calls and AI sessions. Open model calls to keep the date range, project, provider, model and media filters. AI sessions retain applicable filters.

### Organizing videos and assets

Videos and each asset type have separate categories. Names can repeat across types. Categories belong to your account and sync through the server when you refresh. They do not change asset visibility or copy files. Personal categories are separate from project exports.

- Choose a parent when creating a category or use the folder plus button in Manage categories. Names must be unique among siblings. Existing categories stay at the top level.
- Use a card’s tag button to assign one or more categories. Drag cards onto a category on desktop. On touch screens, long press a card to start a selection. Selecting all results includes matching items beyond the visible page. A mixed checkbox preserves each item's membership unless changed.
- Use Manage categories to rename a category, reorder siblings or move a whole branch. Parent filters include all descendants and count each item once. Checkboxes show direct membership only. Deleting a parent promotes its immediate children in order and keeps deeper branches intact. Resolve name conflicts by moving or renaming a category first. All items are preserved. Items without a category appear under All. Counts reflect the current search and filters. Asset search uses names and descriptions within the active type. New assets created in a custom category join it automatically.

### From references to a final cut

- Check visibility next to Save when adding an asset. Images, videos and audio added inside a work default to private. Other assets default to private under the current-work filter and shared elsewhere. You can change visibility before saving. Filtering does not change existing records. Use a logo or illustration as a general reference alongside face and body references. Text chat does not receive these images automatically.
- Check the current clip's task status during generation. Stopping receipt may leave the engine running. Review the actual duration and check the last frames. After choosing the original, set the in and out points in the editor.
- Select a clip and expand its source review markers. Click a time to seek within the retained part of an original. Markers outside the trim range and those on processed versions are for reference only. Save clip and music changes before export.
- Before rendering, compare the timeline duration and source specifications with the project's output settings. Enlarging a video adds no detail. Check the original if measurements are missing. Wait for the download action to appear after rendering.

- The studio checks the original clip revision when saving. On conflict, copy your local edits, discard the local draft and refresh to review the other edit. This covers clip drafts across tabs and devices.
- A task without a resumable job ID may fail after a restart. Check the engine and usage before submitting again. Editable draft folders include the video and timeline names. Export old packages again to include manual and timed caption tracks.
- The studio import dialog rejects projects outside reference-video mode before committing any files. Unsupported projects already on disk stay intact. The home screen reports their count.

### Advanced configuration

- Choose a provider and channel in Settings. Changes in the credential dialog take effect independently. The page footer saves or discards pending edits such as a billing multiplier. Discarding the form does not undo changes already saved in a dialog.
- Search installed models by name, ID, or endpoint and filter by enabled status. Activate a credential before remote discovery on built-in providers, or add models manually. On narrow screens, expand a custom provider model to edit its endpoint and capabilities.
- Use Default models for global choices. In a work’s settings, override individual channels or keep the global defaults.
- On a phone, switch project memory files with the picker above the editor. In the file browser, use the back arrow in the detail view to return to the directory tree.

### Optional CC Switch imports

Sign in as an administrator on the host at the configured loopback origin. Choose MCP services or personal prompts under Settings, select entries and review them before importing. Stdio and Streamable HTTP services start disabled. Supply required credentials manually. Prompt copies are inserted into drafts on request. The importer never writes to the source database.

Run `python scripts/cc_switch_bridge.py --origin http://127.0.0.1:8000 --key-file <key-file>` on the host using the actual local origin. Enable authentication and set SHORT_CC_ORIGIN and SHORT_CC_KEY_FILE on the server. Share only the private 32-byte random binary key, read-only. Use --database for a different CC Switch database location. If changing the reader port from 18769, set both --port and SHORT_CC_PORT.

For HTTPS, configure the exact same origin on both sides, without a path or trailing slash. Keep cc_switch_approval.html beside the reader. Allow the local popup to communicate with its opener. Review the site and list in the first popup, then review selected details on the computer before sharing them with the site. Saving the reviewed copy requires a separate confirmation. Never expose the reader port through a reverse proxy.

## Validation

Run the project's documented gate and the focused tests in tests/unit/test_short_video.py and tests/unit/test_short_workspace.py. Use an isolated project and authenticated session for browser verification. Check that the production project remains unchanged until the new deployment is accepted. See LICENSE and NOTICE for upstream licensing and attribution.
