# Changelog

本项目的版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)：

- **主版本号**：不兼容的架构变更（比如需要完全重写安装流程）
- **次版本号**：新增功能或显著改进（比如新增 patch、新增翻译）
- **修订号**：Bug 修复和小调整（比如修正一条翻译）

## [2.30.1] - 2026-12-26

### 改进

- 三平台 native latest 自动 closeout 跟进 Claude Code `2.1.358`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.30.1`，合并后可按发布流程创建 `v2.30.1`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.30.0] - 2026-12-21

### 新增

- 中文启动脚本失效时，每个自然日只记录首次失败的分类。当天稍后成功启动会单独记为恢复，方便区分短暂异常和持续故障。
- 有新装凭据时，按天数区间统计安装到首次普通提交的间隔。继续沿用原有统计设置，不上传报错原文、命令、路径或具体时间。

### 改进

- 统计服务支持汇总 GenUI 新增的卡片操作机会、实际操作、结果和安装方式。可分别查看 npm 的公开下载次数和插件的使用量。

## [2.29.0] - 2026-12-20

### 新增

- 使用统计可识别直接从插件市场安装的来源。老用户升级时单独记录升级入口和方式，保留原来的首次来源和安装标识。
- 运营后台的「来源与激活」分别展示新装和升级，支持筛选插件市场来源、查看升级入口及导出 CSV。

### 改进

- 脚本安装时创建的市场注册不会重复算作市场新装。相同版本重装、关闭统计后重新开启均不算新装。安装路径、注册时间和插件清单留在本机。

## [2.28.1] - 2026-12-19

### 改进

- 为 Claude Code `2.1.353` 的帮助补上中文说明，解释系统提示词、文件下载示例、子代理消息、输入建议和插件来源。命令选项、示例文件名和消息字段保持原样。

### 修复

- 修复帮助检查把换行后的命令选项、文件示例和消息字段误判为漏译的问题。相邻的英文说明仍会报告。

## [2.28.0] - 2026-12-19

### 新增

- 支持 Claude Code `2.1.353` 的 macOS arm64、Linux x64 glibc 和 Windows x64 官方原生版。沿用原有命令即可显示中文诊断和插件校验提示，无需另装 `node-lief`。
- 插件按运行平台和实际 Claude Code 版本离线匹配中文补丁。只用 Marketplace 安装的用户也可以在升级或降级 CC 后自动切换，无需另装启动器。

### 改进

- 补齐插件迁移、搜索、停用范围、仓库信任和沙盒设置等新版提示。修复 `claude doctor` 在构建更新后漏译提交号标签的问题，提交号保持原值。
- 更新主命令和 `agents` 帮助中 `--strict-mcp-config` 的中文说明，明确仍会使用内置 MCP 服务器。
- 相同规则只打包一次。发布新规则时，历史版本继续使用已验证的引擎和译表。未收录的原生版本保留临时副本自检。
- Windows 用户级 Marketplace 插件在退出后核对官方文件指纹，再处理受支持的程序。部分旧版仍依赖 node-lief。

## [2.27.2] - 2026-12-19

### 修复

- 修复 macOS 和 Linux 远程安装后，临时目录被清理导致 Claude Code 无法加载插件的问题。遇到 `cache-miss` 的用户请重新运行 README 中的安装命令。
- 使用统计的后台发送进程会沿用网络代理和直连例外设置。代理不可用时保留待发记录，关闭统计的选择保持不变。

## [2.27.1] - 2026-12-19

### 新增

- 仅通过 Marketplace 安装的用户也能在终端直接运行 `claude doctor`、`claude plugin validate .` 和 `claude remote-control --help`，查看中文诊断字段、校验结论和快捷键说明。无需添加 `/zh` 前缀或安装启动器。[查看支持范围](./docs/dynamic-cli-2.1.352.md#直接用原来的终端命令)

### 改进

- 官方原生版 2.1.352 在 macOS arm64、Linux x64 glibc 和 Windows x64 上按完整文件指纹识别，无需额外安装 `node-lief`。安装或更新后，正常启动一次 Claude Code，等插件加载完成再退出。Windows 在程序退出后处理。
- 保留与 JSON 共用的错误详情、状态值和计数用词。原有会话中文报告和启动器仍会按整行翻译这些内容。

### 修复

- Windows 遇到文件占用时保留原程序，下次正常退出时重试。中断的临时副本随修复锁回收。

## [2.27.0] - 2026-12-19

### 新增

- 在 Claude Code 中输入 `/zh stats off` 关闭本插件统计，`/zh stats` 查看状态和接收地址，`/zh stats on` 重新开启。命令在本机处理，不改变语言。启动前也可设置 `CCZH_TELEMETRY=0` 暂停。

### 改进

- **[使用统计](./docs/usage-statistics.md)改为默认开启。** 未设置偏好的新装和升级用户会在中文会话启动时收到提示。首次普通提交后才自动发送随机安装标识、版本、系统、来源及每日使用汇总。默认服务保留最近 90 个自然日的日记录，不上传对话、代码或密钥。
- 关闭后清除本机标识和待发记录，在同一配置目录内升级或重装仍保持关闭。保留可识别的旧版退出选择和已配置的自建接收地址。
- 后台和简报标明统计范围的变化，避免把覆盖率提高误读为用户增长。

## [2.26.1] - 2026-12-19

### 新增

- 纯 Marketplace 安装可在原生 Claude Code 2.1.352 会话中输入 `/zh doctor`、`/zh plugin validate .`、`/zh remote-control --help` 等命令查看[中文报告](./docs/dynamic-cli-2.1.352.md#会话内中文报告)，无需额外安装启动器。

### 改进

- 查看报告不切换语言，英文模式下也可临时使用。校验失败时显示原命令的退出码。原有终端命令、脚本入口和 JSON 用法不变。
- 三平台验证增加原版程序上的四类会话报告检查。

### 修复

- 补齐 Hook 结束提示、自定义服务地址相关的远程控制诊断，以及插件缺少描述时的提示。
- 修复 Windows 下插件校验因终端符号不同漏翻错误数、警告和校验结论的问题，保留 PowerShell 和 Git Bash 各自的符号。

## [2.26.0] - 2026-12-18

### 新增

- 新增[自愿使用统计](./docs/usage-statistics.md)，默认关闭。手动开启后按天发送安装来源、版本、平台、中文启动和使用情况等汇总。可以预览待发数据或随时关闭，不发送提示词、回复、代码或原始会话 ID。
- 新增独立的[运营后台](./analytics/README.md)，供维护者查看活跃安装、留存、渠道激活、版本分布和 GitHub 统计。后台和管理密钥不随插件安装。

### 改进

- README 和官网的安装命令会在首次安装时在本机标记来源。升级、延迟授权和未参与统计的安装不计入当日新增。

## [2.25.2] - 2026-12-18

### 新增

- 补入 29 条界面翻译和 33 个原生程序显示片段，覆盖命令参数报错、模型上下文窗口、MCP、登录、插件列表、非交互输入和远程控制帮助。详见[动态提示清单](./docs/dynamic-cli-2.1.352.md)。

### 改进

- 在已验证的 Claude Code 2.1.352 中文启动器中，按终端报告的完整行翻译诊断警告数、插件校验结果、目录收录建议和远程控制快捷键。保留路径、参数、错误码和修复命令。

### 修复

- 补齐 `claude agents` 多传位置参数时的报错。终端报告翻译跳过重定向和 JSON 输出，保留原退出状态。

## [2.25.1] - 2026-12-18

### 新增

- 通过 Claude Code 2.1.352 在 macOS arm64、Windows x64 和 Linux x64 glibc 上的原生安装与启动验证。
- 新增 256 条界面翻译，涵盖多仓库差异、分支审查、云端记忆迁移、登录过期、上传仓库确认、MCP 参数规则和托管插件重定向。

### 改进

- 补齐 `claude doctor` 的环境信息、登录状态和修复建议，以及 macOS 文件监听服务内存和 Shell 启动耗时提示。
- macOS arm64 上的 2.1.352 比上一版插件多替换 256 处，58 个命令帮助页输出保持一致。版本、路径、参数等技术信息保留原值。

## [2.25.0] - 2026-12-18

### 新增

- 新增 251 条界面翻译，包括 /config 的 15 项设置、/project 用量归属、MCP 事件订阅，以及插件安装、校验、评测和后台会话的命令帮助。
- 补入 17 个 Claude Code 版本在 macOS、Linux 和 Windows 上的 51 条验证记录，三个平台的已验证上限均保留为 2.1.351。

### 改进

- 为旧版原生程序的 167 条文案提供短译。仅在完整译文放不下时使用，空间仍不足时保留原文。
- 在 macOS arm64 上复查 2.1.351 的 58 个命令帮助页，其中 23 页补充了中文。感谢 @soul-cat 和 @hjkl950217 提供翻译和 Windows 安装修复。

### 修复

- Windows 上识别 ClawGod 的独立启动脚本，跳过对错误目标的安装和界面补丁，诊断时提示如何恢复官方入口。
- 探测 npm 全局目录时忽略标准错误流中的配置警告，保留命令退出状态和标准输出。

## [2.24.0] - 2026-12-17

### 新增

- 新增 50 条命令帮助翻译，涵盖会话恢复、插件评测、受限模式、MCP 连接状态和信任提示，保留命令参数和示例。
- 识别 Claude Code 2.1.345 和 2.1.351 使用的两种 Bun AOT 文字表，支持读取分段的 macOS 和 Windows 原生安装包。

### 改进

- 原生兼容性验证逐版本清理临时安装包、npm 下载缓存和验证副本，保留显式指定的离线样本。
- 新格式通过文字索引追加中文，不覆盖原文池，也不改动机器指令。继续检查启动、中文帮助、重复安装和卸载还原。

### 修复

- 解决第三方插件使用保留前缀导致的校验错误。插件标识改为 `cc-zh-cn`，市场名、仓库名和语言切换命令保持不变。
- 安装脚本在刷新市场前迁移本插件的用户级安装记录和设置，保留停用状态。修复只迁走设置、列表里却找不到插件的情况。

## [2.23.0] - 2026-10-10

### 新增

- 补齐授权说明、项目权限、插件与 MCP 帮助、后台会话等 120 条界面翻译，主表由 2194 条增至 2314 条；动词和提示继续使用各自唯一数据源。
- 保存五个官方安装包的全量文案候选与 84 项重点决策，供后续逐个用户流程补译。

### 改进

- macOS arm64 原生 2.1.285、2.1.286、2.1.295 定点汉化技能授权、按键提示、权限原因与长帮助；保留技能名、目录、命令参数、四组 MCP 命令示例及内部确认值。
- 补齐额度分析标题、聊天设置展示字段和代码审查工具名称；命令库生成的可选值、默认值、预设值、环境变量标签及三处插件安装范围说明改为中文，保留模型说明、快捷键上下文和参数枚举。
- 显示模块复用一次精确匹配处理翻译，减少大模块的重复扫描；写入前逐模块检查语法，避免延迟加载的页面漏过帮助启动自检。
- 窄槽采用经核对的完整短译，原文与译文相同的品牌、按键和命令不再被误计为容量不足；保留取消状态哨兵及协议字符串。

### 修复

- 修复原生程序执行 /chinese 时先写回英文备份、随后提取失败导致已有汉化消失的问题；中英文切换统一使用现有修复器，失败保留程序和备份并报告具体原因（#260）。
- 诊断核对程序、备份和翻译规则回执；缺少 .patched-version 时仍能识别有效补丁，避免“需要汉化”与“已有部分汉化”的矛盾（#260）。

### 验证边界

- 本轮原生交互验收在 Mac arm64 临时副本完成；Windows、Linux 尚未验证本轮交互效果，完整产品覆盖仍为部分汉化。
- macOS 2.1.287–2.1.294 不因相邻版本通过而自动纳入；Issue #260 保留供报告者复测。

## [2.22.0] - 2026-10-05

### 新增

- 安装器自动安装 node-lief：检测到原生 CLI 缺少该依赖时，install.sh / install.ps1 自动执行 `npm install -g node-lief@1.3.2`，不再要求用户手动安装（#258）。
- 离线自动安装：把 `npm pack node-lief@1.3.2` 产出的 node-lief-1.3.2.tgz 放到安装脚本同目录或 `deps/` 下（或用 `ZH_CN_NODE_LIEF_TGZ` 指定路径），安装器优先从本地包离线安装，无网络也能启用 CLI Patch（#243）；`docs/offline-install.md` 补充该轻量替代方案。

### 修复

- 修正 `plugin/scripts/install-json-helper.js` 的 build-overlay 引用路径，使其在插件目录布局下可独立运行（根目录副本不受影响）。

## [2.21.3] - 2026-10-05

### 修复

- 补齐 `/code-review`、`/diff`、`/fast`、`/claude-api`、`/dataviz`、`/deep-research` 的新版菜单说明；保留参数、技术标识与技能原文中的条件语义。
- `/english`、`/en` 的命令说明改为中文，不修改命令及语言切换 Hook 契约。
- 动态工作流菜单标签与 Ctrl+Y 恢复删文提示改为中文；工作流标签仅在已验证的显示结构中替换，不改内部类型标识。

## [2.21.2] - 2026-10-05

### 修复

- 补齐实际 slash 菜单中 `/design`、`/design-sync`、`/doctor`、`/fewer-permission-prompts`、`/plugin-authoring` 的英文说明。匹配 2.1.289 完整原文，处理引号差异和窄槽短译，不修改命令名。
- 五项均通过隔离副本真实 TTY 菜单验证；增加真实占位预算回归，保留原有状态栏与趣味 spinner。

## [2.21.1] - 2026-10-05

### 修复

- 补齐 Windows native 2.1.289 实际状态栏中的动态短语：权限模式、切换/中断提示、代理入口和模型强度；保留 `shift+tab`、模型标识与 `/effort` 等按键及参数。
- 对已验证 SHA-256 的 Windows 构建，五个显示模块在原有源码占位内使用 UTF-8 源码路径，解决常量池已命中却仍显示英文的问题；模块锚点、字节预算和启动自检任何一项失败时不替换目标程序。
- 源码回退模块继续使用主翻译表中的精选译文，避免模型选择和菜单等已汉化界面回退为英文；隔离副本验证帮助页与真实终端模式切换。
- `/model` 的默认值、强度与按键操作提示恢复中文；模型 ID 与来自用户或供应商的自定义描述保持原样。

### 验证边界

- 实际验证仅限 Windows x64 Claude Code 2.1.289 的已记录构建；其余版本继续采用原有字节码池方案，不推断未来版本的完整覆盖。
- 动态供应商模型描述、其他帮助说明及真实请求中的权限确认仍需分别验收；详见本机验证记录。

## [2.21.0] - 2026-10-04

### 翻译覆盖

- 增补 Claude Code 2.1.289 的 Windows 终端帮助、模型选择及交互短语，主表 2194 条；字节码窄槽使用独立短译文，保留主表原有措辞与协议字符串。
- 跟进真实终端截图：补齐新版内置命令菜单的变更原文、状态栏短句、计费标签及 Hook 拦截提示；隔离副本原位替换从 1312 处增至 1324 处。同一会话内切换语言仍需重启才更新 EXE 界面。
- Windows 2.1.289 副本通过版本、11 个帮助显示面与原生补丁自检；显示覆盖仍为部分汉化，未覆盖条目见本地测试报告。

### 自维护与切换

- 安装器、Hook、doctor 统一使用原生修复器的补丁指纹；已生效时清除同目标的过期等待记录，并拒绝用损坏备份重复 patch。
- Windows 安装元数据以无 BOM UTF-8 保存源码目录，避免中文路径被 ASCII 写成问号而破坏后续更新检查。
- Windows 备用安装补齐 `UserPromptSubmit` 语言切换 Hook 及 4 个仅在不覆盖用户命令时注册的 slash 命令入口；卸载时只清理本插件所有的入口。中英文选择跨会话保存，在下次启动前通过校验备份及互斥锁执行修复或还原。
- doctor 新增 Layer 4 细分状态及语言模式字段，保留既有字段和退出码。

### 支持边界

- 仅将已验证的 Windows x64 native 2.1.289 收录到本地支持矩阵；macOS/Linux 支持窗口不变。
- 不改变 Claude Code 自动更新设置；未知未来版本仍须本机自检，失败保持原版。

## [2.20.0] - 2026-09-30

### 翻译覆盖

- 会话内 slash 命令描述批量落地（`uiTranslations` 2150 → 2172）：
  - 收录新增命令：`/design` 系列、`/teleport`、`/ultraplan`、`/ultrareview`、`/web-setup`、`/cloud-plugins`、`/list-agents`、`/heapdump`、`/rate-limit-options`、`/bash`、`/memory`、`/output-style`、`/agents`。
  - 修复超占位预算的死词条：`/permissions`、`/model`、`/copy`、`/mcp`、`/stop`、`/chrome`、`/tui`、`/brief`、`/radio`、`/stickers`、`/install*`、`/plugin`、`/schedule`、`/claude-code` 等。
  - 快捷键提示面板碎片：`! for shell mode`、`/keybindings to customize`、` to undo`、`/model` 前缀、auto mode 切换提示等。
- 精选措辞与池占位预算冲突的条目（如 `/betas`、`/mcp`、`/permissions`、`/stop` 等）采用双轨制：主表保留测试守护的精选措辞（legacy JS 路径无预算约束），池内经 `POOL_TRANSLATIONS` 用预算内短译文覆盖。

## [2.19.1] - 2026-09-30

### 修复

- 补齐主 `--help` 帮助屏的池占位适配：`--safe-mode` 在字节码池中为三段拼接碎片，按段翻译；`--include-hook-events`、`--disable-slash-commands`、`--brief` 使用池内精确常量对应译文。
- `--betas` 的精选译文（37 字符）超过池占位预算（60B narrow），池内改用预算内短译文，主表措辞保留。

## [2.19.0] - 2026-09-30

### 翻译覆盖

- 补齐主 `claude --help` 的 flag 描述翻译（40 条，`uiTranslations` 2130 → 2148）：`--bg`、`--bare`、`--safe-mode`、`--restricted`、`--cloud`、`--effort`、`--model`、`--output-format`、`--permission-prompts`、`--tmux` 等新增与改写文案。
- 修复 15 条因译文超过字节码占位预算而从未生效的旧词条（按补丁器 UTF-16 占位规则收紧译文，如 `--chrome`、`--debug`、`--fork-session`、`--output-format` 等）。

### 说明

- 字节码补丁为原位替换：译文（UTF-16）必须装入原字符串占位，narrow 存储的 ASCII 原文预算为原文字符数的一半；本批译文全部按预算写入。
## [2.18.0] - 2026-09-30

### 翻译覆盖

- 补齐 Claude Code `2.1.266`–`2.1.285` 期间改版与新增的界面文案 26 条（`uiTranslations` 2104 → 2130）：
  - 快捷键提示面板改版后的碎片与整行字面量（shell 模式、详细输出、粘贴图片、任务面板、暂存提示词、切换模型、`ctrl+j` / `shift + ⏎` 换行、终端键位安装提示等）。
  - auto mode 引导与确认对话（默认权限模式披露、环境学习邀请）。
  - 用量额度 / 团队预算提示、`/rewind` 撤销提示、模型切换建议等。
- 已知边界：更新横幅（"Updated to latest…"）、auto mode 一次性披露横幅和 "1 more notice hidden" 为运行时拼装或动态数据，不在字节码常量池内，现有补丁机制暂无法覆盖。

## [2.17.2] - 2026-09-30

### 改进

- 三平台 native latest 自动 closeout 跟进 Claude Code `2.1.285`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.17.2`，合并后可按发布流程创建 `v2.17.2`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.17.1] - 2026-09-18

### 改进

- 三平台 native latest 自动 closeout 跟进 Claude Code `2.1.276`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.17.1`，合并后可按发布流程创建 `v2.17.1`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.17.0] - 2026-09-16

### 改进

- 原生 Claude Code 接入启动前汉化：通过安装器配置一次启动入口后，普通升级和同版本重装在下次 `claude` 启动时自动检测并修复，无需重新安装插件。
- 安装器与 Unix 会话 Hook 共用补丁事务；验证副本后才替换实际程序，通过文件指纹识别更新、备份和规则变更，保护运行中的文件与并发更新。
- Linux x64 glibc 未收录版本也能按程序结构进行本机验证；发布支持清单仍仅记录已验证版本，不增加 arm64 / musl 支持。
- 启动器从正式插件安装记录选择当前版本，市场更新后在下一次启动使用新规则，并尊重停用设置；启动前不请求网络。
- 三平台新版检查成功后自动生成适配 PR，并显式运行分支 CI；不自动合并或发布。

### 修复

- 移除以禁用 Claude Code 自动更新维持汉化的安装提示和开关。
- Windows 原生程序已被占用时明确提示关闭占用窗口后再次启动，不再要求重复安装插件。

## [2.16.1] - 2026-09-14

### 修复
- 增强安装同步 CC Switch 时，先读取并合并已有通用配置，保留插件启用开关、用户字段和嵌套配置；无效 JSON 拒绝写入。Node.js 内置 SQLite 和 sqlite3 两条路径均覆盖回归测试。
- 原生字节码补丁保护多行粘贴、图片等协议占位符，避免粘贴正文被当成普通标记文本。

### 改进
- 补全文案：展开提示、退出对话框、后台任务、目标状态和上下文压缩提示；保护被程序逻辑消费的通知前缀。
- 完整 shell 安装器在缺少 sqlite3 时明确提示 CC Switch 通用配置未同步，包括静默更新场景。

### 新增
- 内网离线安装指南：准备便携 Node.js、原生处理依赖和本地插件市场，说明禁止 Node.js、系统兼容性及离线模型服务的边界。

## [2.16.0] - 2026-09-09

### 新增

- macOS arm64、Windows x64、Linux x64 glibc native 支持窗口从 `2.1.263` 扩展到 `2.1.265`：
  - 三平台全链路验证（extract / 字节码常量池 patch / repack / `--version` 启动自检 / 11 个稳定显示面的运行审计）；macOS 在本机验证，Linux 与 Windows 通过 `native-latest-candidate` workflow 验证。
  - 实测翻译：macOS `1,151` 处、Windows / Linux `1,145` 处（`2.1.263` 分别为 `1,139` / `1,133`）；`2.1.265` 相对 `2.1.263` 新增的上游文案有 12 条已被现有词条命中。
- 支持矩阵、README 徽章与窗口表、安装包支持清单、`plugin/support-window.json` 由配置同步生成。

### 翻译覆盖

- `2.1.265` 的运行边界通过，展示文案覆盖为 PARTIAL（232 个警告，集中在各命令 `--help` 的长描述文本）：未收录的新文案以及译文超过原占位长度的条目继续保留英文，不代表完整界面已汉化。

### 验证

- macOS `2.1.265` 本机离线 `verify-upstream-compat.js --native-macos-arm64` PASS（native 1151、display runtime 11/11、coverage PARTIAL 232）。
- Linux / Windows `2.1.265` 通过 `native-latest-candidate` workflow（run [34284732129](https://github.com/taekchef/claude-code-zh-cn/actions/runs/34284732129)）验证全部 PASS，证据 artifact 已归档。
- 全量 `node --test tests/*.test.js` 与 `preflight` 通过。

## [2.15.1] - 2026-09-09

### 修复

- 字节码容器里的 spinner 完成态与进度词（`Churned`、`Thought`、`still thinking` 等）此前仍显示英文：主表为兼容 Layer 4 的源码内容替换不能收录这些裸词，补丁引擎现内置一组仅在主表缺省时生效的补充词表，按常量池整串匹配替换；主表同词优先，`skipPatch` 保护条目仍然跳过。
- 感谢 [@hjkl950217](https://github.com/hjkl950217) 在 [#240](https://github.com/taekchef/claude-code-zh-cn/pull/240) 补全完成态动词覆盖；维护者合入前补齐 `skipPatch` 保护与回归用例。

## [2.15.0] - 2026-09-08

### 新增

- 支持新版 Claude Code 的字节码界面汉化：已在 macOS arm64、Windows x64、Linux x64 glibc 验证 `2.1.242`、`2.1.252`、`2.1.260`、`2.1.263`。其中 `2.1.252` 对应 #236 的用户反馈，`2.1.263` 是本次发布时核对的最新版本。
- 感谢 [@hjkl950217](https://github.com/hjkl950217) 在 [#238](https://github.com/taekchef/claude-code-zh-cn/pull/238) 提供字节码常量池原地翻译方案和初始验证。保留原作者提交，并补齐两种字符串布局及三个系统的安装流程。

### 改进

- 安装器和会话 Hook 共用字节码补丁引擎，复用现有翻译表；只修改 Bun 数据内能完整容纳译文的字符串占位，保留偏移、相邻数据及 `skipPatch` 保护条目。
- 候选验证包含实际启动、11 个稳定显示面、零命中保护、重复补丁和原始文件还原；CI 另运行完整安装、诊断、重复安装和卸载检查。
- 同步支持矩阵、安装包支持清单及安装说明；Linux 仅对明确列出的 x64 glibc 版本启用，不扩大到 arm64、musl 或未验证版本。

### 修复

- 先在副本上完成补丁和启动自检，macOS 重新签名并验证后才替换；零命中或帮助界面仍无中文时不记录成功。
- 统一使用现有 `.zh-cn-backup` 备份，卸载会校验版本并还原原始程序；更新后的程序不会被旧版本备份覆盖。
- 诊断工具同时核对版本、文件校验值与翻译规则，避免仅凭备份存在就显示已汉化；补丁引擎变更也会触发重新汉化。
- 区分计划批准与拒绝提示，避免两种结果被翻译成相同的不完整句子。
- Windows 独占写入检查及安装、卸载共用的文件替换步骤等待短暂占用释放，修复启动自检后安装或卸载被文件锁中止；持续占用时仍停止写入并保留原程序。
- 合入作者补充的 `Press Enter` 多片段提示修复，以及插件市场、浏览器操作、通知、共享状态等显示文案翻译。

### 翻译覆盖

- `2.1.263` 实测 macOS 翻译 1,139 处，Windows / Linux 翻译 1,133 处。运行检查通过，中文覆盖仍为部分覆盖：超过原占位长度的译文及未收录新文案保留英文，不代表所有界面已完整汉化。

## [2.14.0] - 2026-09-01

### 新增

- macOS arm64 与 Windows x64 native 支持窗口上限从 `2.1.237` 扩展到 `2.1.241`（#236）：
  - `2.1.238` - `2.1.241` 四个版本全链路验证（extract / patch 1715-1717 处 / repack / `--version` 启动自检 / 11 个稳定显示面运行审计）；macOS 在本机验证，Windows 在 windows-2022 runner 上验证。
  - 确认官方构建从 `2.1.242` 起全平台（macOS / Windows / Linux）改为 Bun bytecode 编译容器，界面文字进入编译后的字节码，Layer 4（UI 硬编码 patch）不适用；插件按 #234 的检测安全跳过并提示。

### 改进

- `doctor` 对 bytecode 容器与超窗版本的回退建议不再硬编码 `2.1.112`，改为从支持窗口取本平台已验证的最高版本（当前 native 为 `2.1.241`），把"多降 130 个小版本"的建议修正为最小回退；旧 npm 形态 `2.1.112` 仍作为"翻译最完整"的备选保留。
- README「native binary 说明」段补充 `2.1.242` 起 bytecode 边界与应对方式；支持矩阵、徽章由生成脚本同步更新。

### 验证

- macOS `2.1.238` - `2.1.241` 本机离线 `verify-upstream-compat.js --native-macos-arm64` 全部 PASS（coverage PARTIAL 39，与 2.1.237 的 PARTIAL 29 同性质，为上游新增未翻译文案）。
- Windows `2.1.238` - `2.1.241` 通过 `native-latest-candidate` workflow（windows-2022）逐版本验证全部 PASS，证据 artifact 已归档；PR CI 的 `windows-native-compat` 会复验全部 representatives。
- 全量 preflight 通过。

## [2.13.0] - 2026-08-20

### 新增

- Claude Code `2.1.233`/`2.1.237` 动态界面汉化（#229）：
  - `Running…` 进行中占位文案及其动态 fallback；
  - `/goal` 状态卡片：`/goal active`、`Goal achieved`、`Goal could not be achieved`、`Goal not yet met… continuing`、Goal 标题与 turn/token 统计；
  - `(ctrl+o to expand)` 展开提示与可见的 `… +N lines` 折叠行数；
  - Waiting for API response、上下文占用/压缩提示、remoting 连接/重连、FleetView 任务状态、`/rewind` 回滚提示、remote-control 恢复提示等约 19 类残留文案。
- thinking 状态词 patch 改为按**结构**匹配（函数名与阈值常量用通配符），兼容上游 minify 改名（2.1.237 的 `BYS` → `I8w`），spinner 不再残留 `almost done thinking` 等英文；effort 等级值保持不翻译。
- `zh-cn-setup` 可从 `known_marketplaces.json` / marketplace checkout 定位完整源码安装入口，不再依赖当前工作目录；Windows 手动 patch 指引拆为 `Set-Location` + `.\install.ps1 -UpdateOnly` 两行，并提醒扩展名必须是 `.ps1`。
- 新增 `translations-quality` 守门测试：禁止 `CJK + ing` 中英混拼动词条目；新增 thinking 改名场景回归测试（含真实 2.1.237 `I8w` 函数原文的端到端用例）。

### 改进

- Windows `session-start.ps1` 遵循 `CLAUDE_CONFIG_DIR` 配置目录；JS 临时脚本改用 UTF-8 无 BOM 写入；settings.json 缺失时自动初始化为 `{}` 再合并。
- 跨平台 CI 稳定性：高风险文本门禁统一 CRLF/LF 后再匹配；PowerShell 执行型测试仅在 Windows 运行；README 支持窗口同步比较时统一换行、写回保留原换行风格，避免 Windows checkout 被误判 stale。
- `bun-binary-io` extract 拒绝写入符号链接输出路径；`verify-release-state` 支持从 git remote 解析仓库、可用 `CCZH_GH_COMMAND` 覆盖 gh 命令。

### 修复

- `[Pasted text #N +M lines]` 粘贴附件协议字符串不再被翻译（避免附件正文丢失）；自动修复旧补丁产生的 `[Pasted text #N +M 行]` 损坏格式；用户可见的 `+N lines` 摘要单独汉化为「行」，两类字符串互不影响。
- spinner 动词「焯水ing」→「焯水中」，与全表 `XX中` 格式一致。
- Hook 计数文案词序修正：输出「已运行 N 个 X Hook」。

### 验证

- PR CI 全绿（#229）：`test`、`linux-native-compat`、`windows-native-compat`、`windows-install-smoke`（windows-2022 / windows-2025-vs2026）。
- 用真实 `claude.exe`（2.1.237）提取的 `I8w` 函数原文端到端验证：英文残留全部消除、中文注入、函数名与阈值常量原样保留，内部判断逻辑不变。

## [2.12.2] - 2026-08-20

### 改进

- macOS arm64 与 Windows x64 native 支持窗口同步跟进 Claude Code `2.1.237`，插件版本推进到 `2.12.2`。

### 验证

- macOS 与 Windows 的 extract / patch（1603 处）/ repack / codeSignature / `--version` 全链路通过，11 个稳定显示面运行审计通过；新增 help 文案仍有 29 条未翻译警告，不影响运行兼容性，也不代表完整中文覆盖。
- `CI preflight`

## [2.12.1] - 2026-08-17

### 新增

- Windows native 支持窗口上限从 `2.1.224` 扩展到 `2.1.233`。2.1.233 与 2.1.224/2.1.226 结构同源（2.1.227+ 上游将 Bun 入口模块从 `/claude` 改名为 `/cli`，已在 2.11.1 适配），patch 规则兼容。
- 新增 5 条 CLI 硬编码翻译（2.1.233 实测均命中）：
  - `+${t} lines`（折叠的粘贴文本行数提示）→ `+${t} 行`
  - `run in background`（`ctrl+b` 后台运行提示）→ `运行到后台`
  - `(timeout ${...})` 与 `(${...} · timeout ${...})`（任务运行进度里的超时提示）→ `(超时 ${...})` / `(${...} · 超时 ${...})`
  - `Shell cwd was reset to ${...}`（命令结束后 cwd 重置提示）→ `Shell 已将 cwd 重置为 ${...}`

### 验证

- 对 `@anthropic-ai/claude-code-win32-x64@2.1.233` 本机离线 `verify-upstream-compat.js --native-windows-x64` 全链路通过：extract / patch（1610 处有效 patch）/ repack / codeSignature / `--version` 启动自检，display runtime 11/11，coverage PARTIAL 24（PARTIAL 为上游新增 CLI help 文案未翻译，与 2.1.226 同性质，不代表 patch 失败）。

## [2.12.0] - 2026-08-16

### 新增

- **`/chinese` / `/english` 会话内语言切换**（Prompt Intercept 模式，零 API 调用）：
  - `/chinese`（别名 `/zh`）：合并中文语言设置 + 187 个 spinner 动词 + 41 条提示，并重新 patch CLI 硬编码文字
  - `/english`（别名 `/en`）：移除插件注入的中文设置，并从 `.zh-cn-backup` 还原 CLI 原文
  - 切换结果直接显示给用户，Claude 不消耗 token；需要界面文案完全生效时重启 Claude Code
- 插件内置 4 个命令 stub（`/chinese`、`/english`、`/zh`、`/en`），`/help` 可发现
- 新增 `UserPromptSubmit` hook（Node 跨平台入口，timeout 120s）
- standalone 备用 Hook 模式同样注入 `/chinese` `/english` 切换入口

## [2.11.1] - 2026-08-15

### 修复

- 支持 Claude Code 2.1.227+ 的 native 二进制：上游将 Bun 入口模块从 `/claude`（或 `src/entrypoints/cli.js`）改名为 `/cli`（PE 下为 `B:/~BUN/root/cli`，Mach-O 下为 `/$bunfs/root/cli`），导致提取时报 `claude module not found in binary` 并安全跳过 Layer 4（#219）。现在三种历史命名都能识别。

### 验证

- 新增 `/cli` 模块命名的 extract 回归测试（三种平台形态）。
- 对真实 2.1.232 二进制端到端验证：Windows x64 PE 与 macOS arm64 Mach-O 的 extract、1605 处有效 patch、语法校验、repack 全部通过；macOS 侧补丁后二进制 `--version` 启动自检通过，`--help` 输出中文。

## [2.11.0] - 2026-08-14

### 新增

- Claude Code 2.1.226 展示文案本地化（#218，作者 @MapleEve）：新增 26 条已评审的用户可见翻译；unknown-model 自动压缩警告改为整函数锚定的结构化 patch（保留全部动态值、设置/环境变量标识与控制流）；`mark bad` 快捷键提示按精确 `{chord:"b",action:...}` 结构局部汉化，不影响原始 action 值。
- 支持 Claude Code 2.1.224 Windows native（#214，作者 @hjkl950217）：新增 teamMemory 数量分支与 hook 状态行 active 分支的结构化 patch 规则，Windows native 支持窗口扩展到 `2.1.113 - 2.1.224`。
- 状态栏 ToolActivity 本地化：`Thinking`/`Thought` 状态词与时长拼接、mem-search 记忆搜索、searching/editing/publishing/recalling 等 11 组进行中/完成动词、tool/agent 数量名词、git 提交/推送/PR 动作、Hook 运行状态行、team 记忆摘要。
- `/config` 剩余配置项与 16 条高频内置命令描述本地化（`config`、`cd`、`usage`、`review`、`fork`、`subtask` 等，命令名保持英文）。
- 命令执行错误模板本地化：`failed with exit code N`、`was killed with ... (...)`、`timed out after N milliseconds`。
- `zh-cn-setup` skill 增强为统一覆盖检查入口；新增可选工具 `cc-switch-descriptions.js`（把 CC Switch 数据库中已翻译 skill 的英文描述同步为中文，默认只读预览，`--apply` 写入前先备份）；skill-i18n 支持 `ZH_CN_SKILL_I18N_EXTRA_ROOTS` 额外扫描根目录；Node 支持 `node:sqlite` 时不再依赖系统 `sqlite3` CLI。

### 修复

- `install.ps1 -UpdateOnly` 在 install-json-helper 分支下写 overlay 临时文件前未创建 `TmpDir`，导致合并设置失败。
- zh-cn-setup 在 Windows 上给出错误的 CLI patch 恢复指引：native 不能在运行中热改 `claude.exe`，改为提示完全退出 Claude Code 后从源码目录运行 `install.ps1 -UpdateOnly`。
- 状态栏搜索/读取摘要的数量名词（`searching for 1 pattern` 等）因 JSX 数组结构未替换而残留英文；`Thought 28秒` 状态词与时长之间残留 `for`，改为全角括号拼接。
- 移除翻译表中完全重复的条目（`Manage Claude Code plugins`）；合并后翻译表为 2065 条。

### 验证

- 根目录与 `plugin/` payload 逐文件一致；`node --check`、patch-cli、翻译表 schema/quality/派生计数、plugin-payload 测试通过；CI 复验 `windows-native-compat` 对 2.1.224 转绿后合并。

## [2.10.2] - 2026-08-09

### 修复

- 收紧 native 候选验证：执行外部候选的任务改为只读且不保留 Git 凭据，`node-lief` 固定为 1.3.2；失败报告与支持证据仅上传产物，不再由候选任务直接写 Issue 或 PR。
- 远程 Release 安装把已校验提交的本地快照注册进插件市场，并阻止 SessionStart 回到可变仓库自动更新；发现新版本时只提示重跑固定 Release 安装器。
- 上游包缓存必须是当前用户私有目录；原生 JS 提取拒绝跟随符号链接，临时输出改用私有随机目录。
- GitHub 令牌通过标准输入传给 curl 请求头，不再出现在进程参数；设置文件原子替换保持仅当前用户可读写权限。

### 验证

- 新增共享缓存、符号链接、令牌参数、固定快照市场和设置权限回归测试；CI 权限契约同步覆盖 macOS 与 Windows native 候选流程。

## [2.10.1] - 2026-08-05

### 修复

- 修复插件市场安装与 SessionStart 将 `spinnerVerbs` 写成数组、导致 Claude Code 跳过整个 `settings.json` 的问题；现在始终写入包含 `mode` 和 `verbs` 的合法对象。
- 已被旧版本写入数组的设置会在下次 SessionStart 或增强安装时无损迁移为对象，保留用户原有动词；旧安装缓存与 Windows PowerShell 路径同步修复。

### 验证

- 新增对象输出、旧数组迁移、缓存修复和 CC Switch 识别回归测试；合法的用户自定义对象继续原样保留。

## [2.10.0] - 2026-08-02

### 改进

- 为 `/status` 和设置页的 7 个高频术语保留英文对照，方便按英文教程定位；`Session name` 与 `Session ID` 分别译为“会话名称（Session name）”和“会话 ID（Session ID）”，不再混淆两个字段。
- README 补充临时切回英文、重新启用和卸载入口，并优化长文档的导航与标题层级。

### 修复

- doctor 正确识别远程安装记录的 GitHub `owner/repo` 来源，不再把合法仓库名误报为不存在的本地路径；真实缺失的本地源码路径仍会告警。

### 验证

- Claude Code 2.1.220 Linux x64 原生包完成 1492 处 patch；7 个中英并列词条全部命中，ELF 回写后逐字读回一致。
- 翻译质量、翻译结构、插件 payload、CLI patch 与 doctor 相关回归测试通过。

## [2.9.0] - 2026-08-02

### 新增

- Linux x64 glibc 原生版 CLI Patch 首批支持 Claude Code 2.1.220；补丁器可从 ELF `.bun` section 提取、回写并校验内嵌 JavaScript。
- Ubuntu CI 直接安装官方 Linux 原生包，验证 patch 后二进制可启动、版本正确且 11 项显示审计通过。

### 修复

- 纯 Linux 不再被安装器误提示为“请切换到 WSL”；Fedora/NVM 等原生安装会按 Linux 支持窗口处理。

### 验证

- `node-lief` 1.3.2 对官方 `@anthropic-ai/claude-code-linux-x64@2.1.220` 完成提取、1492 处替换、语法检查、ELF 回写和逐字 round-trip。
- Linux ARM64 与 musl 尚未纳入已发布支持窗口。

## [2.8.0] - 2026-08-02

### 新增

- **翻译表新增 112 条 UI 文案**（1895 → 2007），覆盖此前未翻译的面向用户界面文字，包括：
  - 会话/认证消息：`Sign-in failed`、`Your session has expired. Please run /login to sign in again.`、`Login successful` 等
  - 使用量/额度：`Usage credits`、`You're out of usage credits`、`Buy usage credits` 等
  - 云会话/规划：`Cloud sessions`、`Plan ready for review`、`Open in Claude Code on the web` 等
  - 权限安全注释：`Note: may discard uncommitted changes`、`Note: will restart the computer` 等
  - Hook/工具反馈：`Hook cancelled`、`Blocked by hook`、`MCP tool returned an error` 等
  - 引导提示：`Check the Claude Code changelog for updates`、`Let Claude decide`、`Available commands` 等

### 验证

- 对 2.1.211 binary 提取的 JS 做真实 patch 验证：110/112 命中，语法校验通过，代码逻辑字符串未被误伤。
- translations-quality / translations-schema / doc-derived-counts / patch-cli 测试全绿。

## [2.7.0] - 2026-07-31

### 新增

- **插件市场安装成为推荐的主力入口**（macOS / Linux / Windows 通用）：`claude plugin marketplace add` + `claude plugin install` 两条命令即可安装，不再需要 clone 仓库或运行本地安装脚本。(#201)
- **spinner 动词/提示数据随插件包分发**：`verbs/zh-CN.json`、`tips/zh-CN.json`、`settings-overlay.json` 纳入 `plugin/` payload 同步（由 `sync-payload.sh` / `check-payload-sources.js` 守护）。纯插件市场安装后 session-start hook 可直接读取内置数据。
- **跨平台增强安装 skill `zh-cn-setup`**：封装首次安装后需要人工确认的步骤——补齐缺失的 spinner 配置、检测并同步 CC Switch 通用配置（需授权）、报告 CLI patch 状态。不调用 `claude plugin install/update`，避免“插件装自己”循环。

### 改进

- **session-start hook 首次自补齐**：纯插件市场安装（没有 install 脚本预生成的 `.settings-overlay-cache.json`）时，hook 从插件内置 verbs/tips 现场构建 overlay，**只补齐 settings 中缺失的 spinner 配置，绝不覆盖用户已有的手动配置**。`build-overlay.js` 共享模块被 bash hook、PowerShell hook 和 setup skill 三处复用，单一数据源。
- **Windows PowerShell hook 不再无条件改写 settings**：cache 路径保持原合并语义；无 cache 时走与 bash 版一致的“仅缺失补齐”逻辑。

### 修复

- 修正纯 `claude plugin install` 安装后 spinner 动词/提示为空（中文化残缺）的根因：数据未随插件包分发且无 cache。

### 验证

- 新增 `build-overlay` 模块单元测试（9 例）、setup.js 集成测试（7 例）、纯插件市场安装自补齐与“不覆盖已有配置”回归测试（2 例）。
- 扩展 `plugin-payload` 测试覆盖 verbs/tips/settings-overlay 三对镜像。
- 345 个测试全绿，preflight 全绿。

## [2.6.1] - 2026-07-26

### 修复

- Windows 上 `session-start.ps1` 在 stdout 被重定向时按系统代码页（如 CP936）输出，导致注入 Claude 的中文上下文变成乱码。脚本改为 UTF-8 with BOM 存储（兼容 Windows PowerShell 5.1 按代码页解析无 BOM 脚本的行为），并显式将 stdout 设为无 BOM 的 UTF-8，与 Node 包装器的 UTF-8 解码对齐。(#190)

### 验证

- 新增 Windows 回归测试，同时覆盖 `powershell.exe`（5.1）和 `pwsh.exe`（7，若存在），断言 stdout 不含 BOM、可被严格 UTF-8 解码、中文上下文正确、无替代字符 `�`；并接入 Windows CI。

## [2.6.0] - 2026-07-10

### 新增

- 增加正式 marketplace / plugin 清单，安装器优先通过 Claude Code 插件管理器注册并验证；旧版 CLI 或注册失败时，使用一套不会重复加载的独立 Hook 兜底。
- macOS arm64 与 Windows x64 native 不再用版本号做运行硬门禁：高于已知下限的可识别版本走本机 provisional 自检，已知文案继续中文，新文案保持英文。

### 改进

- 插件状态移到持久数据目录，避免正式插件缓存随版本替换后丢失 patch 记录和设置修复信息。
- native 候选验证把“运行安全”与“中文覆盖”分开：展示文案残留只记为 partial，不再把可用版本判成整套失败。
- 纯上游兼容证据只更新支持矩阵，不再强制提升插件版本或创建 Release；插件代码、翻译或 manifest 真正变化时才发新版。
- 正式安装态由 Claude Code 插件管理器更新；独立兜底安装只做限时 Release 检查并提示手动更新，不在 SessionStart 中途覆盖自身。
- 正式插件校验失败转入独立兜底时，会先停用未确认的官方入口并留下可重试标记；下一次安装可恢复正式注册，但同一会话周期不会加载两套 Hook。

### 修复

- native 补丁改为事务流程：提取、替换、重打包或真实 `--version` 自检任一步失败，都会保留或恢复原文件，Claude Code 本体继续可用。
- Windows SessionStart 不再尝试改写已被系统锁定的运行中 `claude.exe`，而是保持原版可用并留下可操作的安装交接；macOS native 自动修复增加跨进程锁，避免并发会话同时改写二进制。
- 正式插件的 SessionStart 更新增加 20 秒内部超时；插件管理器卡住时只记更新失败，不再拖住会话启动。
- npm `cli.js` 写回改用进程唯一临时文件和可回滚替换，SessionStart 对 native / npm 共用跨进程锁，避免并发 Hook 混写同一个 CLI 文件。
- 卸载只移除本插件的正式注册、备用 Hook 和设置，不再因命令文案碰巧含插件名而误删用户 Hook。

### 验证

- 正式插件清单通过 `claude plugin validate --strict`，并在隔离配置中完成 marketplace add / install / list 验证。
- 新增跨版本线 native 文案部分覆盖、失败回滚、正式注册/备用 Hook 互斥、精准卸载和版本清单一致性回归测试。

## [2.5.1] - 2026-07-09

### 改进

- macOS / Windows native latest 跟进 Claude Code `2.1.205`：双平台验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.5.1`，合并后可按发布流程创建 `v2.5.1`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.5.0] - 2026-07-03

### 新增

- **npm 路径优雅降级闭环**：`patch-cli.js` 新增 `--backup` / `--status` / `--log` 参数，统一实现「备份 → patch → 语法校验 → 失败放弃写入」。re-patch 一律从同版本备份恢复干净基底，杜绝 patch 叠 patch；patch 结果必须通过 JS 语法校验（vm.Script + `node --check` 兜底，兼容 ESM）才落盘，未验证的新版本自动降级为部分翻译或保持英文，CLI 绝不会坏。
- **错误可见性**：去掉 stderr 静默，patch 失败写入插件目录 `patch.log`（自动截断），doctor 读取并在报告中提示最近的校验失败。
- 回归测试：新增 `tests/graceful-degradation.test.js` 覆盖备份恢复、版本变更刷新备份、partial/noop/error 状态、ESM 语法校验等场景。

### 改进

- **版本口径统一**：取消用户可见的 stable / experimental 双轨叫法，统一为「已验证版本」，语义从安全门禁改为翻译完整度（依赖降级闭环保证未验证版本可用）。内部 JSON schema key 保持不变以兼容旧版插件。
- **README 精简**：540 行精简到约 380 行；重复多次的排除版本列表改为统一链接 [docs/support-matrix.md](docs/support-matrix.md)；生成脚本（badges / 支持范围 / 安装建议）同步简化。
- **patch revision 收敛**：`manifest.json` 移出指纹输入（插件版本号变化不再触发无谓 re-patch），JS / shell / PowerShell 各实现输入统一。
- CI：native candidate 验证失败不再开草稿 PR 刷屏，改为汇总到单一跟踪 Issue（幂等追加评论）。

### 修复

- npm 托管 re-patch 不再在已 patch 的 `cli.js` 上叠加二次 patch。
- `mktemp` 依赖移除，受限环境下状态文件创建不再失败。

## [2.4.62] - 2026-06-24

### 改进

- macOS / Windows native latest 自动 closeout 跟进 Claude Code `2.1.190`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.62`，合并后可按发布流程创建 `v2.4.62`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.61] - 2026-06-21

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.185`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.61`，合并后可按发布流程创建 `v2.4.61`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.60] - 2026-06-19

### 改进

- macOS / Windows native latest 自动 closeout 跟进 Claude Code `2.1.183`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.60`，合并后可按发布流程创建 `v2.4.60`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.59] - 2026-06-17

### 改进

- macOS / Windows native latest 自动 closeout 跟进 Claude Code `2.1.179`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.59`，合并后可按发布流程创建 `v2.4.59`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.58] - 2026-06-16

### 改进

- macOS / Windows native latest 自动 closeout 跟进 Claude Code `2.1.178`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.58`，合并后可按发布流程创建 `v2.4.58`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.57] - 2026-06-15

### 改进

- 补充 Claude Code `2.1.177` 的 `/effort` 思考强度选择界面和动态 workflow 界面翻译，覆盖选择器标题、速度/智能提示、workflow 空状态、运行确认、后台运行提示和冲突提示；同时补齐信任弹窗快捷键、主界面 Agent 入口和取消提示等公共可见残留。

### 验证

- `node --test tests/payload-source-guard.test.js tests/plugin-payload.test.js tests/patch-cli.test.js tests/translations-quality.test.js tests/translations-schema.test.js tests/doc-derived-counts.test.js`
- `node scripts/check-translation-sentinels.js /private/tmp/claude-2.1.177.workflow-effort.patched.js`
- `/private/tmp/claude-2.1.177.workflow-effort.binary --version`

## [2.4.56] - 2026-06-15

### 改进

- Windows native latest 自动跟进 Claude Code `2.1.177`：在 Windows runner 完成 extract / patch / repack / `--version` + 11 个稳定显示面审计后，同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.56`。

### 验证

- `Native Latest Candidate workflow 27534895290`
- `CI preflight`

## [2.4.55] - 2026-06-13

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.177`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.55`，合并后可按发布流程创建 `v2.4.55`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.54] - 2026-06-12

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.175`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.54`，合并后可按发布流程创建 `v2.4.54`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.53] - 2026-06-11

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.173`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.53`，合并后可按发布流程创建 `v2.4.53`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.52] - 2026-06-09

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.170`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.52`，合并后可按发布流程创建 `v2.4.52`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.51] - 2026-06-09

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.169`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.51`，合并后可按发布流程创建 `v2.4.51`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.50] - 2026-06-07

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.168`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.50`，合并后可按发布流程创建 `v2.4.50`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.49] - 2026-06-06

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.167`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.49`，合并后可按发布流程创建 `v2.4.49`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.48] - 2026-06-05

### 修复

- 补齐 Claude Code `2.1.163` 中 `/` slash command 菜单、命令说明和 prompt command 描述的中文翻译；命令名、参数、配置 key、工具名和 model-facing prompt 正文保持原文，避免改变执行语义。
- 新增 upstream guard 和回归测试，锁定新增 `/` 命令说明不再漏翻。

### 验证

- `node --test tests/translations-quality.test.js tests/patch-cli.test.js tests/upstream-compat.test.js`
- `node scripts/verify-upstream-compat.js --baseline '["2.1.163"]' --latest-version 2.1.163 --native-macos-arm64 --skip-latest --packages-dir /private/tmp/cczh-compat-packages --json`

## [2.4.47] - 2026-06-05

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.165`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.47`，合并后可按发布流程创建 `v2.4.47`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.46] - 2026-06-05

### 改进

- Windows x64 native published support window 跟进 Claude Code `2.1.162`：基于 pinned Windows runner 的 PE extract / patch / repack / `--version` / display audit 证据，同步支持窗口、README / support matrix 派生产物。
- install / doctor 输出明确区分 Claude Code 本体自动升级和中文插件自动更新，避免用户把 `DISABLE_AUTOUPDATER` 误认为由本插件兜底。

### 验证

- `CI workflow 26960843688`
- `Native Latest Candidate workflow 26960840309`
- `node --test tests/doctor.test.js tests/install-smoke.test.js tests/support-window-generation.test.js`

## [2.4.45] - 2026-06-04

### 修复

- 新增 Windows PowerShell 诊断入口 `doctor.ps1`，并随插件 payload 安装到 `plugin/bin/doctor.ps1`，避免 Windows 用户按维护者回复运行诊断时找不到脚本。
- README 和没汉化 issue 模板补充 Windows 对应的 `doctor.ps1 --json` 命令，减少 Windows 用户只填“无”的情况。

### 验证

- `node --test tests/plugin-payload.test.js tests/payload-source-guard.test.js tests/doctor.test.js`
- `node --check scripts/zh-cn-doctor.js`
- `node --check plugin/scripts/zh-cn-doctor.js`

## [2.4.44] - 2026-06-04

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.162`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.44`，合并后可按发布流程创建 `v2.4.44`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.43] - 2026-06-04

### 修复

- 卸载脚本现在会清理本插件写入的 `enabledPlugins`、`extraKnownMarketplaces` 和 settings hooks，避免卸载后 Claude Code 继续尝试执行已删除的 Hook。
- 兼容 `${CLAUDE_PLUGIN_ROOT}/hooks/...` 这类插件随包 Hook 占位符，并让 Bash / PowerShell 的 `jq` fallback 使用同一清理范围。

### 验证

- `node --test tests/node-only-runtime.test.js tests/install-json-helper.test.js`
- `bash scripts/preflight.sh --skip-release-state`
- `CI workflow 26928293326`

## [2.4.42] - 2026-06-03

### 改进

- Windows x64 native published support window 跟进 Claude Code `2.1.160` / `2.1.161`：基于 pinned Windows runner 的 PE extract / patch / repack / `--version` / display audit 证据，同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.42`。

### 验证

- `Native Latest Candidate workflow 26806852039`
- `Native Latest Candidate workflow 26871231090`

## [2.4.41] - 2026-06-03

### 改进

- Windows x64 native published support window 跟进 Claude Code `2.1.159`：基于 pinned Windows runner 的 PE extract / patch / repack / `--version` / display audit 证据，同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.41`。

### 验证

- `Native Latest Candidate workflow 26735357996`
- `node --test tests/support-window-generation.test.js tests/readme-support-window-sync.test.js tests/doc-derived-counts.test.js tests/support-matrix-generation.test.js`
- `bash scripts/preflight.sh --base origin/main --skip-release-state`

## [2.4.40] - 2026-06-03

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.161`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.40`，合并后可按发布流程创建 `v2.4.40`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.39] - 2026-06-02

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.160`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.39`，合并后可按发布流程创建 `v2.4.39`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.38] - 2026-06-01

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.159`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.38`，合并后可按发布流程创建 `v2.4.38`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.37] - 2026-06-01

### 修复

- 修复单引号字符串里的 `/goal` 描述匹配：`Set a goal \u2014 keep working until the condition is met` 这类 escaped Unicode 文案现在会被正确汉化，覆盖 PR #99 Codex review 指出的漏网路径。
- 补齐同一批 slash / prompt command 菜单里的后续英文描述：`/batch`、`/claude-in-chrome`、`/fewer-permission-prompts`、`/simplify`、`/schedule`、`/run`、`/run-skill-generator`，并加入 upstream guard 防止回归。

### 验证

- `node --test tests/patch-cli.test.js`
- `bash scripts/preflight.sh --skip-release-state`

## [2.4.36] - 2026-05-31

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.158`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.36`，合并后可按发布流程创建 `v2.4.36`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.35] - 2026-05-29

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.156`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.35`，合并后可按发布流程创建 `v2.4.35`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.34] - 2026-05-29

### 修复

- 补齐 `/exit`、`/feedback`、`/focus`、`/goal` 等 slash command 菜单描述的中文翻译，覆盖 issue #80 后续截图里仍残留的英文。
- 新增 `/fast` 动态模板翻译规则，支持 `Opus 4.6`、`Opus 4.8` 等不同上游模型名，避免只命中特定旧版本文案。
- 扩展 upstream guard，把这些 slash 菜单描述纳入跨版本兼容检查，避免后续版本再次漏掉。

### 验证

- `node --test tests/patch-cli.test.js tests/translations-quality.test.js tests/translations-schema.test.js tests/upstream-compat.test.js`
- `bash scripts/preflight.sh --skip-release-state`

## [2.4.33] - 2026-05-28

### 修复

- Windows x64 native `.exe` experimental 支持窗口扩展到 Claude Code `2.1.153`，跟进 issue #80 reporter 在 `v2.4.32` 下仍落在本机自验证路径的问题。
- 补齐 issue #80 截图里暴露的 2.1.153 可见英文残留：model 切换提示、JetBrains 插件提示、`/simplify`、`/advisor`、`/background` 和 `/clear` 描述，并加入 upstream guard 防止 native 验证只看版本窗口、漏看新文案。

### 验证

- Native Latest Candidate workflow `26559956813` 的 Windows native candidate job 通过，artifact 为 `windows-native-latest-candidate-2.1.153`。
- `node --test tests/patch-cli.test.js tests/translations-quality.test.js tests/upstream-compat.test.js`

## [2.4.32] - 2026-05-28

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.153`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.32`，合并后可按发布流程创建 `v2.4.32`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.31] - 2026-05-28

### 修复

- CC Switch 同步逻辑在写入 `common_config_claude` 的同时，会为 Claude 供应商启用通用配置写入，避免切换到其他模型/供应商后中文设置再次被覆盖。
- `doctor` 会检查 Claude 供应商是否启用了通用配置写入；当通用配置已包含中文设置但 provider 未启用时，会明确提示需要重新运行安装器或在 CC Switch 中勾选写入通用配置。

### 验证

- `node --test tests/node-only-runtime.test.js tests/doctor.test.js tests/install-smoke.test.js`
- `node --test tests/*.test.js`
- `bash scripts/preflight.sh`

## [2.4.30] - 2026-05-28

### 新增

- native 安装器新增“软门禁 + 本机自验证”：当 macOS / Windows native 版本高于当前已发布支持窗口、但仍在同一 minor 版本线内时，安装时可尝试 extract / patch / repack / `--version` 自验证，通过才启用 CLI Patch。
- provisional native patch marker 会明确写入 `provisional`、平台和原始二进制 hash；doctor 会把它显示为“本机自验证，尚未纳入已发布支持窗口”，避免把本机临时通过误报成公开支持。

### 修复

- 已明确排除的 native 版本仍保持跳过，不会因为同 minor 软门禁被拿去 provisional patch。

### 验证

- `node --test tests/install-smoke.test.js tests/doctor.test.js tests/session-start-hook.test.js tests/plugin-payload.test.js tests/payload-source-guard.test.js`
- `bash -n install.sh plugin/hooks/session-start`
- `node --check scripts/zh-cn-doctor.js`
- `node --check plugin/scripts/zh-cn-doctor.js`
- `git diff --check`

## [2.4.29] - 2026-05-28

### 修复

- Windows x64 native `.exe` experimental 支持窗口扩展到 Claude Code `2.1.152`，用于解决 issue #80 中 Windows 用户安装后 CLI Patch 被跳过、主界面仍为英文的问题；`2.1.151` 仍保留在未纳入支持列表中。
- macOS arm64 native experimental 支持窗口同步推进到 Claude Code `2.1.152`，吸收本轮 native latest 自动验证结果，避免 `v2.4.29` 被拆成重复 release。
- README、support matrix 和插件支持窗口同步更新 native `2.1.152` 支持边界，并新增回归测试防止 issue #80 的版本再次从生成窗口中丢失。

### 验证

- `node --test tests/support-window-generation.test.js tests/readme-support-window-sync.test.js tests/native-candidate-promotion.test.js`
- `NODE_PATH=/private/tmp/cczh-node-lief/node_modules npm_config_cache=/private/tmp/cczh-npm-cache node scripts/verify-upstream-compat.js --baseline 2.1.152 --skip-latest --native-macos-arm64 --json`
- GitHub Actions native candidate run `26530183703`：Windows native candidate 和 macOS native candidate 均通过。

## [2.4.28] - 2026-05-27

### 修复

- 修复 `install.ps1` 的 CC Switch 提示文案在 Windows PowerShell 中因中文弯引号被当作字符串分隔符，导致 `Write-Host -ForegroundColor` 参数绑定失败的问题。
- 新增 `install.ps1` 弯引号守门测试，避免后续 PowerShell 文案再次触发同类解析问题。
- 新增 PR 自动关闭关键词守门，避免 PR 描述里的 `Fixes #...` / `Closes #...` 在 reporter 复测前误关 issue。

### 验证

- `node --test tests/install-smoke.test.js`
- `env NPM_CONFIG_CACHE=/private/tmp/cczh-npm-cache bash scripts/preflight.sh --skip-release-state`

## [2.4.27] - 2026-05-27

### 新增

- 安装器检测到 CC Switch 的 Claude 通用配置缺少中文设置时，会先询问用户是否同意同步；同意后才会备份并写入 CC Switch 本地数据库，拒绝则保留手动处理路径。
- `doctor` 新增 CC Switch 通用配置只读检查，可提示用户重新运行安装器并授权同步，或在 CC Switch 中手动重新提取通用配置。

### 修复

- `doctor` 兼容当前 `spinnerVerbs: { mode, verbs }` 结构，不再把 187 个 spinner 动词误判为 2 个字段。

### 验证

- `node --test tests/doctor.test.js tests/node-only-runtime.test.js`
- `node --test tests/plugin-payload.test.js tests/payload-source-guard.test.js tests/install-json-helper.test.js`
- `env NPM_CONFIG_CACHE=/private/tmp/cczh-npm-cache bash scripts/preflight.sh --skip-release-state`

## [2.4.26] - 2026-05-27

### 修复

- Windows native `.exe` 版本检测新增回退：当二进制内嵌 JS 头部读不到 `// Version:` 时，会继续读取 npm 包 `package.json`，必要时再执行 `claude.exe --version`。这可以避免 issue #70 里 Windows + `claude 2.1.150` 被误判为 `unknown`，导致已验证版本仍跳过 CLI Patch。
- README 的 `node-lief` 依赖说明改为明确区分 native experimental 与旧版 npm `cli.js` 路径，避免支持边界守门误报。

### 验证

- `node --test tests/bun-binary-io.test.js tests/plugin-payload.test.js`
- `node --test tests/support-boundary-guard.test.js`
- `npm_config_cache=/private/tmp/cczh-npm-cache bash scripts/preflight.sh --skip-release-state`

## [2.4.25] - 2026-05-26

### 新增

- Windows x64 native `.exe` 纳入 experimental CLI Patch 支持窗口，已验证版本与 macOS native 窗口对齐；未验证 latest 仍会安全跳过。
- `install.ps1` 支持按 `windowsNativeExperimental` 支持窗口执行 PE/Bun extract / patch / repack，并写入 native patch marker。
- CI 新增 Windows native compat lane，native latest candidate workflow 也会产出 Windows native 验证 artifact。

### 修复

- doctor 诊断不再把 macOS native 支持窗口误用于 Windows `.exe`，并会校验 native marker 的版本、二进制 hash 与 patch 规则 revision。

### 验证

- `node --test tests/bun-binary-io.test.js tests/install-smoke.test.js tests/doctor.test.js tests/upstream-compat.test.js tests/support-boundary-guard.test.js tests/support-matrix-generation.test.js tests/readme-support-window-sync.test.js tests/native-latest-workflow.test.js tests/plugin-payload.test.js tests/payload-source-guard.test.js tests/preflight.test.js`
- `bash scripts/preflight.sh --skip-release-state`

## [2.4.24] - 2026-05-26

### 新增

- 新增 `./doctor.sh` 和安装后的 `~/.claude/plugins/claude-code-zh-cn/bin/doctor` 诊断入口，可检查插件目录、settings、Claude 安装形态、CLI 版本、patch 记录和 Layer 4 状态，并给出下一步命令。
- 诊断脚本支持 `--json`，方便 issue 反馈或脚本化收集安装状态。

### 修复

- 诊断脚本遇到损坏的插件 `manifest.json` 时不再直接崩溃，会输出可读的 fail 检查。
- npm CLI Patch 状态现在会检查 folder trust、approval、`/btw` 三个高风险英文探针，避免只看一个 sentinel 导致误报已 patch。

### 验证

- `node --test tests/doctor.test.js tests/plugin-payload.test.js tests/payload-source-guard.test.js tests/preflight.test.js`

## [2.4.23] - 2026-05-25

### 新增

- 新增远程安装与卸载引导脚本，发布后会作为 GitHub Release Asset 提供 `curl | bash` 安装入口。
- SessionStart 自动更新现在支持 remote 安装记录的 GitHub repo slug，可继续从最新 Release 拉取并更新插件。
- 新增 Release Asset 上传 workflow，发布 Release 后自动注入 tag / commit 并上传 remote 安装脚本。

### 验证

- `node --test tests/remote-bootstrap.test.js tests/remote-auto-update.test.js`
- `bash scripts/preflight.sh --skip-release-state`

## [2.4.22] - 2026-05-25

### 修复

- 补齐 issue #70 反馈的 native UI 残留英文：权限确认面板标题、`Waiting…` 状态、Yes / No 选项、`don’t ask again` 前缀授权文案，以及紧凑时长单位现在会显示中文。

### 验证

- `node --test tests/patch-cli.test.js`
- `NODE_PATH=/private/tmp/cczh-node-lief/node_modules node scripts/verify-upstream-compat.js --baseline 2.1.150 --skip-latest --native-macos-arm64 --json`

## [2.4.21] - 2026-05-24

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.150`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.21`，合并后可按发布流程创建 `v2.4.21`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.20] - 2026-05-22

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.148`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.20`，合并后可按发布流程创建 `v2.4.20`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.19] - 2026-05-21

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.146`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.19`，合并后可按发布流程创建 `v2.4.19`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.18] - 2026-05-21

### 修复

- 补齐 Claude Code help 面中 `--mcp-config`、`--permission-mode`、`mcp list` 等半中半英文案，避免短片段翻译后留下 `Load MCP 服务器 from JSON files` 这类混杂显示。
- 加强 native display audit：现在会抓到含中文行里的英文残留短句，不再因为一行里已经有中文就直接放过。

### 验证

- `node --test tests/upstream-compat.test.js`
- `node --test tests/translations-quality.test.js`
- `PATH=/Users/changfenhuang/.nvm/versions/node/v24.13.0/bin:$PATH npm_config_cache=/private/tmp/cczh-npm-cache-latest node scripts/verify-upstream-compat.js --baseline 2.1.145 --skip-latest --native-macos-arm64 --packages-dir /private/tmp/cczh-latest-packages --json`

## [2.4.17] - 2026-05-20

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.145`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.17`，合并后可按发布流程创建 `v2.4.17`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.16] - 2026-05-19

### 改进

- macOS native latest 自动 closeout 跟进 Claude Code `2.1.144`：验证通过后同步支持窗口、README / support matrix 派生产物，并把插件版本推进到 `2.4.16`，合并后可按发布流程创建 `v2.4.16`。

### 验证

- `Native Latest Candidate workflow`
- `CI preflight`

## [2.4.15] - 2026-05-17

### 改进

- 恢复 native latest 自动 closeout 的发布准备链路：Claude Code latest 通过 macOS native 验证并产生真实支持窗口变化后，会自动补 `plugin/manifest.json`、`CHANGELOG.md`，再创建带新插件版本号的 draft PR
- Native latest workflow 新增 no-op 闸门：如果 latest 已经被当前支持窗口覆盖，只写 Actions summary，不再重复升版本或开空 PR
- Native latest 候选失败时会自动生成接手报告并开草稿修复 PR，避免维护者只能从邮件和 artifact 手工捞线索

### 验证

- `node --test tests/*.test.js`
- `node --test tests/native-latest-workflow.test.js tests/native-failure-handoff.test.js tests/preflight.test.js`
- `npm_config_cache=/private/tmp/cczh-npm-cache-release-closeout bash scripts/preflight.sh --base origin/main --skip-release-state`

## [2.4.14] - 2026-05-17

### 改进

- macOS native experimental 支持窗口扩展到已验证的 Claude Code `2.1.143`，同步 README、support matrix 和插件支持窗口派生产物

### 验证

- `bash scripts/preflight.sh --base origin/main --skip-release-state`

## [2.4.13] - 2026-05-17

### 改进

- macOS native experimental 支持窗口扩展到已验证的 Claude Code `2.1.141`，同步 README、support matrix 和插件支持窗口派生产物
- Windows install smoke CI 改为 `windows-2022` + `windows-2025-vs2026` 双通道，提前覆盖 GitHub runner 迁移，避免 `windows-latest` 自动切换带来发布前意外

### 修复

- 补齐 Claude Code `2.1.141` 新增 `agents` help 文案翻译，避免 native latest display audit 因英文漏出阻断推广
- 补齐 Claude Code `2.1.142` / `2.1.143` 新增 `agents --help` 选项说明翻译，避免新版 agents help 表面残留英文

### 验证

- `npm_config_cache=/private/tmp/cczh-npm-cache-v2413 bash scripts/preflight.sh --skip-release-state`

## [2.4.12] - 2026-05-14

### 修复

- 补齐 Claude Code 跳过权限检查模式启动安全警告的整段中文翻译，避免只翻译标题、正文仍显示英文

### 验证

- `node --test tests/patch-cli.test.js`

## [2.4.11] - 2026-05-14

### 修复

- 修复 macOS native binary repack 后如果 `codesign` 或签名校验失败仍可能继续写入成功状态的问题；现在重签和 `codesign --verify --strict` 都是硬门槛，失败会直接阻断 native CLI Patch，避免用户启动时遇到 `zsh: killed`
- 修复 SessionStart 自动重 patch 路径在 repack / codesign 失败后未恢复 native 备份的问题，避免留下已改写但不可启动的二进制
- Native candidate 推广流程新增 codesign 校验要求，防止未通过签名验证的候选版本进入支持窗口

### 验证

- `node --test tests/bun-binary-io.test.js tests/native-candidate-promotion.test.js`
- `node --test tests/session-start-hook.test.js`
- `PATH=/Users/changfenhuang/.nvm/versions/node/v24.13.0/bin:$PATH /Users/changfenhuang/.nvm/versions/node/v24.13.0/bin/node scripts/verify-upstream-compat.js --baseline 2.1.140 --skip-latest --native-macos-arm64 --fixtures-dir /private/tmp/cczh-native-fixtures --json`

## [2.4.10] - 2026-05-13

### 修复

- 修复 Claude Code `2.1.139` native binary 中过去式状态动词数组使用 `Saut\xE9ed` 转义写法时绕过 CLI Patch，导致对话结束后显示 `Cooked 19s` 等英文状态的问题

### 验证

- `node --test tests/patch-cli.test.js`
- `node --test tests/*.test.js`
- `node scripts/verify-upstream-compat.js`

## [2.4.9] - 2026-05-12

### 新增

- 新增 macOS native latest candidate 验证通过后的自动 closeout PR 流程：验证成功后可自动推广支持窗口、同步 README / support matrix / 派生计数，并打开 `codex/native-latest-<version>` 收口 PR
- 新增 `scripts/promote-native-candidate.js`，推广前校验 candidate JSON 的 native package、patch、display audit、支持窗口边界，失败时输出可操作的阻断原因
- 新增 native latest 文本差异报告，自动对比上一版与本次 latest 的上游 JS 字符串变化，并把 Markdown 报告写入 Actions summary 和 artifact，方便维护者检查新增 / 删除英文文案

### 改进

- Native latest workflow 新增 push 级别的轻量 contract 验证，避免只在手动 / 定时 macOS 验证时才发现流程脚本问题
- 同步 macOS native `2.1.138` 和 `2.1.139` closeout 结果到 source-of-truth config、support matrix 和 README，保持自动推广产物、支持矩阵和公开说明一致
- Native latest 验证新增新版本 package 解析保护，确保 macOS native candidate 下载 `@anthropic-ai/claude-code-darwin-arm64` 平台包，而不是误用 generic wrapper 包

### 修复

- 修复 native latest workflow 的验证依赖链路，避免 contract 验证失败时仍继续执行 macOS verify、promotion 和 closeout PR 创建
- 修复 upstream text diff 跳过或截断带 `${...}` 插值、嵌套模板字符串的问题，避免用户可见英文文案漏出翻译审查
- 补齐 Claude Code `2.1.139` 新增 plugin component inventory help 文案翻译

### 验证

- `node --test tests/*.test.js`
- `npm_config_cache=/private/tmp/cczh-npm-cache bash scripts/preflight.sh --base origin/main --skip-release-state`

## [2.4.8] - 2026-05-09

### 改进

- macOS native experimental 支持窗口扩展到已验证的 Claude Code `2.1.138`，覆盖 `2.1.124`、`2.1.126`、`2.1.128`、`2.1.129`、`2.1.131 - 2.1.133`、`2.1.136 - 2.1.138`
- 补齐新版顶层 help / auto-mode help 中的 project、plugin-dir、plugin-url、auto-mode defaults 文案翻译

### 验证

- `node --test tests/translations-quality.test.js`
- `NODE_PATH=/private/tmp/cczh-node-lief/node_modules npm_config_cache=/private/tmp/cczh-npm-cache node scripts/verify-upstream-compat.js --config /private/tmp/cczh-native-candidate.config.json --baseline 2.1.124,2.1.126,2.1.128,2.1.129,2.1.131,2.1.132,2.1.133,2.1.136,2.1.137,2.1.138 --skip-latest --native-macos-arm64 --packages-dir /private/tmp/cczh-native-packages --json`

## [2.4.7] - 2026-05-09

### 修复

- 修复从旧 release tag 自动更新时，如果发布包里还没有 `scripts/install-json-helper.js`，SessionStart staged auto-update 会因归档路径不存在而失败的问题
- Windows SessionStart 自动更新不再把 `scripts/install-json-helper.js` 当成 staged release 必需文件，旧发布包会继续走安装脚本 fallback 完成更新

### 验证

- `node --test tests/session-start-hook.test.js`
- `npm_config_cache=/private/tmp/cczh-npm-cache bash scripts/preflight.sh --base origin/main --skip-release-state`

## [2.4.6] - 2026-05-09

### 改进

- macOS native experimental 支持窗口扩展到已验证的 Claude Code `2.1.133`，并明确 `2.1.124 - 2.1.132` 未纳入本轮支持，避免把未验证 latest 误报为稳定支持
- SessionStart 中文上下文新增“机器配置保护”，生成或修改 `settings.json`、`statusLine`、Hook、MCP、工具参数等机器可读内容时保留 key、命令、路径、`subagent_type` 等原文

### 修复

- CLI Patch 现在跳过模型内部 prompt contract 片段，避免 `/statusline`、memory、环境说明等内部 prompt 被半中文化后影响工具调用或 subagent 设置流程
- `/statusline` 内置 setup agent 和 Agent 任务 prompt 新增路径保护，要求工具调用使用 `~/.zshrc`、`~/.claude/settings.json` 等 `~` 路径，避免第三方模型猜测 `/Users/...` 绝对路径后卡在权限流程
- 补齐 Claude Code `2.1.133` 新增 help 文案翻译，同时保持模型协议文本不被误 patch

### 验证

- `npm_config_cache=/private/tmp/cczh-npm-cache bash scripts/preflight.sh`
- `npm_config_cache=/private/tmp/cczh-npm-cache npm_config_prefix=/private/tmp/cczh-node-lief node scripts/verify-upstream-compat.js --baseline 2.1.133 --skip-latest --native-macos-arm64 --json`

## [2.4.5] - 2026-05-08

### 改进

- CI 改为通过 `scripts/preflight.sh` 统一执行 PR 维护检查，减少本地和远端检查口径分叉
- 新增 macOS native latest candidate workflow，可手动或定时验证最新 native 候选版本，并只上传 JSON 结果，不自动扩大支持窗口
- 安装脚本改用共享 Node helper 处理 settings JSON 合并和 patch revision，减少对 Python / 大环境变量的依赖
- README 新增“30 秒怎么选”，把 old npm、macOS native experimental、latest / next、Windows PowerShell 的使用建议放在快速开始入口

### 修复

- 自动更新打包现在包含 `scripts/install-json-helper.js`，避免更新包缺少安装 helper
- 卸载脚本只删除带有本插件标记的 launcher，遇到用户自定义 launcher 会保留并提示
- Windows 安装脚本会检查 install-json-helper 执行失败，避免 helper 异常时静默继续

### 验证

- `node --test tests/*.test.js`
- `npm_config_cache=/private/tmp/cczh-npm-cache bash scripts/preflight.sh --base origin/main --skip-release-state`

## [2.4.4] - 2026-05-08

### 修复

- 修复 launcher 启动第三方 wrapper 时仍把 `~/.claude/bin` 留在子进程 PATH 里，导致 cmux 这类 wrapper 内部再次调用 `claude` 时重新进入本插件 launcher，循环追加参数并最终触发 `Argument list too long`
- Windows launcher 同步传递过滤后的 PATH，避免同类 wrapper 递归
- Windows 安装脚本的 launcher 注入判断改为只看当前 `claude` 的本地 npm `cli.js` 布局，不再用全局 npm fallback 决定是否注入 PATH

### 验证

- 新增 cmux-style wrapper 回归测试：第三方 wrapper 继承的 PATH 不再包含本插件 launcher 目录，也不会重新进入 launcher
- 新增 Windows launcher / install.ps1 防回归检查
- `node --test tests/launcher.test.js tests/install-smoke.test.js`

## [2.4.3] - 2026-05-07

### 修复

- 加强第三方 wrapper 兼容修复：即使机器上同时存在全局 npm Claude，只要当前 PATH 命中的 `claude` 不是 npm `cli.js` 安装，也不会注入本插件 launcher
- launcher 安装判断现在只看当前实际 `claude` 命令本身，不再用 `npm root -g` 兜底结果决定 PATH 注入，避免 cmux 等第三方 wrapper 再次被串联

### 验证

- 新增混合安装回归测试：第三方 wrapper + 全局 npm Claude 共存时仍跳过 launcher 注入
- `node --test tests/launcher.test.js`

## [2.4.2] - 2026-05-07

### 修复

- 修复第三方 Claude wrapper（例如 cmux）场景下，安装脚本仍注入 `~/.claude/bin/claude` launcher，导致启动时报 `Argument list too long` 的问题
- 非 npm `cli.js` 安装方式现在会跳过 npm 启动前自修复，并清理本插件旧的 launcher PATH 注入，避免第三方 wrapper 和本插件 launcher 串联

### 验证

- 新增第三方 wrapper 回归测试：不支持的安装方式会移除旧 launcher 和 profile 注入
- `node --test tests/*.test.js`

## [2.4.1] - 2026-05-07

### 修复

- 修复 README / AGENTS / CLAUDE 里的翻译条数、spinner 数量、patch 数量和 native 支持窗口容易漂移的问题；这些数字现在会从源文件、支持配置和 support matrix 自动校验
- 修复 README 支持系统和安装建议区块可能与 `scripts/upstream-compat.config.json` 不一致的问题，避免公开文档和真实支持窗口说法分叉

### 改进

- `preflight.sh` 新增 README support window 和 doc-derived counts 检查，发布前会直接拦住手改数字、漏同步支持口径的情况
- support boundary guard 改为复用配置渲染的 README 支持片段，减少硬编码文案维护

### 验证

- `node scripts/sync-doc-derived-counts.js --check`
- `node scripts/sync-readme-support-window.js --check`
- `node --test tests/*.test.js`

## [2.4.0] - 2026-04-30

### 新增

- 新增 macOS arm64 native binary experimental 支持通道，已验证 Claude Code `2.1.113`、`2.1.114`、`2.1.116 - 2.1.123` 可完成 extract / patch / repack / 临时 `--version`
- 新增 `plugin/support-window.json` 运行时支持窗口，由 `scripts/upstream-compat.config.json` 生成，避免安装脚本和 Hook 分散硬编码版本
- 新增 `scripts/generate-plugin-support-window.js`，并纳入 preflight 漂移检查
- 新增显示面审计：compat 验证会真实运行顶层和关键子命令 help，阻断用户可见自然语言漏翻，同时保留命令、flag、JSON、MCP 等不该翻译的结构

### 改进

- `verify-upstream-compat.js` 增加 native package 形态识别和 `--native-macos-arm64` 验证模式
- `install.sh` 和 `session-start` 改为按已验证 native 版本窗口启用 CLI Patch，未验证 native 版本继续安全跳过
- native patch marker 改为包含版本、二进制 hash 和 patch 规则指纹，减少重复 patch 和升级误判
- support matrix 和 README 区分 legacy stable、macOS native experimental、Windows/Linux native unsupported，并用“快速决策 + 汉化显示审计”降低用户理解成本
- 补齐 macOS native 已验证窗口内的顶层命令、plugin、MCP、auth、auto-mode、doctor、install、update、ultrareview 等稳定显示面文案

### 验证

- `node scripts/verify-upstream-compat.js --baseline 2.1.113,2.1.114,2.1.116,2.1.117,2.1.118,2.1.119,2.1.120,2.1.121,2.1.122 --skip-latest --native-macos-arm64 --json`：`9 pass / 0 fail / 0 skip`，各版本显示审计 `11/11`
- `node scripts/verify-upstream-compat.js --baseline 2.1.123 --skip-latest --native-macos-arm64 --json`：`2.1.123 PASS(native 1334, display 11/11)`
- `node scripts/verify-upstream-compat.js --baseline 2.1.112 --skip-latest --json`：`2.1.112 PASS(display 11/11)`
- `node --test tests/support-window-generation.test.js`
- `node --test tests/upstream-compat.test.js`
- `node --test tests/session-start-hook.test.js`
- `node --test tests/install-smoke.test.js`

## [2.3.6] - 2026-04-29

### 修复

- 修复 Windows PowerShell 首次安装时新建 `settings.json` 带 BOM，导致 Node 解析 JSON 失败的问题

### 验证

- 新增 Windows PowerShell install smoke，在 `windows-latest` 上验证旧 npm `cli.js` 形态会真实执行 CLI Patch
- 验证 Windows native `.exe` / `2.1.113+` 会明确跳过 CLI Patch，不会误写成功标记
- GitHub Actions：`windows-install-smoke` 和 `test` 均通过

## [2.3.5] - 2026-04-29

### 新增

- 新增支持边界 guard，固定 stable CLI Patch 支持窗口为 `2.1.92 - 2.1.112`，并拦截 `2.1.113+` / `latest` 等越界口径
- 新增 payload 源文件 guard，防止只改 `plugin/` 镜像或改了根源文件却忘记同步发布 payload
- 新增真实上游文案 guard，用真实上游样本校验高风险英文、必翻文案和动态模板形态
- 补充 unsupported-version smoke check，验证超出支持边界的版本会被明确跳过，不会误走 CLI Patch

### 验证

- `node scripts/check-support-boundary.js`
- `node scripts/check-payload-sources.js --base origin/main`
- `node --test tests/*.test.js`
- `node scripts/verify-upstream-compat.js --json`

## [2.3.4] - 2026-04-27

### 新增

- 新增 Windows PowerShell 原生安装/卸载脚本：`install.ps1`、`uninstall.ps1`
- 新增 Windows 版 Hook 和 launcher 包装：`session-start.ps1`、`notification.ps1`、`.cmd` 包装器和 PowerShell launcher
- Windows npm `cli.js` 形态纳入 stable 支持窗口；Windows native `.exe` / latest 继续明确标为 unsupported CLI Patch
- 补充 65 条 Claude Code UI 翻译，覆盖 transcript、thinking、computer-use、rewind 等新文案

### 改进

- Windows 自动更新链路改为走 `install.ps1 -UpdateOnly -SkipBanner`，不再依赖 `bash install.sh --update-only`
- Release archive / session-start 自动更新导出内容补齐 `install.ps1`
- 新增 settings 数据源检查，防止 `settings-overlay.json` 重新混入 spinner verbs / tips 重复数据
- CI 升级到 Node 24 版本的 GitHub Actions
- 补充维护者说明和 lessons 文档，方便后续 review / release 延续同一套判断口径

### 贡献

- 感谢 @Cec1c 贡献 Windows PowerShell 安装链路、Windows Hook / launcher 适配，以及新 UI 翻译补充

### 验证

- `node --test tests/*.test.js`
- `node scripts/verify-upstream-compat.js --json`
- `node scripts/generate-support-matrix.js`

## [2.3.3] - 2026-04-22

### 改进

- 稳定支持窗口从 `2.1.92 - 2.1.110` 扩到 `2.1.92 - 2.1.112`
- README 和 support matrix 明确说明：Claude Code `2.1.113+` / npm latest 已切换为 native binary wrapper，当前旧 CLI Patch 逻辑暂不支持
- macOS 官方安装器指定旧版本口径改为 `experimental`：`2.1.110`、`2.1.111`、`2.1.112` 已用临时 native 二进制验证 extract / patch / repack / `--version`
- `install.sh` 和 `session-start` 保留官方安装器 native patch 处理方法，但只对已验证旧版本窗口开放；`2.1.113+` / latest 会明确跳过
- README 补充官方安装器指定旧版本的命令、native patch 处理方法和 `node-lief` 依赖，同时说明稳定 CLI Patch 仍推荐 npm pinned 安装方式

### 验证

- `node --test tests/*.test.js`

## [2.3.2] - 2026-04-16

### 修复

- 修复一批斜杠命令描述未命中的问题，补齐 `/update-config`、`/claude-api`、`/model`、`/fast` 等命令说明在当前 Claude Code bundle 中的真实字面量形态
- `patch-cli.js` 现在会在真实字符串 token 内处理单引号和模板字符串，避免误改注释、正则字面量等非目标源码上下文
- 修复带英文撇号的单引号字面量漏翻问题，例如 `Copy Claude's last response...`

### 验证

- `node --test tests/*.test.js`

## [2.3.1] - 2026-04-14

### 修复

- 补发正式 release，使 GitHub release/tag 与当前 `main` 一致
- 纳入 `v2.3.0` 之后补上的 CI 兼容修复：launcher 测试 fixture 现在显式提供 `bash` 和 `env`
- 稳定支持窗口从 `2.1.92 - 2.1.104` 扩到 `2.1.92 - 2.1.107`，并同步 support matrix 与 README

### 说明

- `v2.3.0` 对应提交 `8312a1e`，当时还不包含后续 3 个修正提交
- `v2.3.1` 对应当前 `main`，完整包含路线图实现、CI 修复和 `2.1.107` 验证结果

### 验证

- `node --test tests/*.test.js`

## [2.3.0] - 2026-04-14

### 新增

- npm 路径新增启动前自修复 launcher：`claude` 首次启动前会先检查 `.patched-version` 和关键探针，必要时先 patch 再 exec
- 新增 `scripts/upstream-compat.config.json`、`scripts/verify-upstream-compat.js`、`scripts/check-translation-sentinels.js`、`scripts/generate-support-matrix.js`
- 新增 `docs/support-matrix.md` 派生文档，支持边界改为由配置文件 + compat 验收结果生成

### 改进

- 特殊 patch 规则从单版本字符串修补收敛为模板家族：覆盖 `for`、`/btw`、folder trust、approval dialog 等高风险段
- CI 新增 upstream compat、sentinel、support matrix 漂移检查
- README 支持口径改为 `stable / experimental / unsupported`，不再写“支持最新版”

### 修复

- 修复 npm 更新后第一次启动可能先掉回关键英文的问题：launcher 现在会在 exec 前补 patch，失败时降级 warning + 继续启动
- 修复一批高风险碎片依赖：`Enter to`、` to save `、` to edit this plan in ` 等已迁移到精确句子或结构化 patch
- 危险碎片基线从 10 条降到 5 条，保留项仅剩 ` or `、` back`、` navigate · `、` to get started`、` to reference files or lines in your input`

### 验证

- `bash -n install.sh uninstall.sh plugin/bin/claude-launcher plugin/hooks/session-start plugin/profile/claude-code-zh-cn.sh`
- `node --check patch-cli.js plugin/patch-cli.js scripts/check-translation-sentinels.js scripts/verify-upstream-compat.js scripts/generate-support-matrix.js`
- `node --test tests/*.test.js`
- `node scripts/verify-upstream-compat.js`
- `node scripts/check-translation-sentinels.js <patched-cli>`
- `node scripts/generate-support-matrix.js`

## [2.2.2] - 2026-04-13

### 改进

- 继续收敛普通界面文案，不改动 `Agent` / `Skill` / `Hook` 术语边界
- 统一一批 `Enter` / `Esc` 提示语，减少 `回车` 与 `Enter` 混用
- 收紧 `sandbox`、`plugin`、`/clear`、`think-back` 相关高曝光提示的表达

### 修复

- `Use /clear ...` 改为更自然的中文提示，不再保留直译痕迹
- `unix domain socket` 相关说明文案缩短并统一语气
- `sandbox` 失败说明改成更自然的提示型表达
- `plugin - Manage installed plugins` 等菜单文案收紧为更接近 UI 标题的表达

### 验证

- `bash scripts/sync-payload.sh`
- `node --test tests/*.test.js`：`25/25` 通过

## [2.2.1] - 2026-04-13

### 改进

- `install.sh` 现在会在安装完成时输出真实的 CLI Patch 状态摘要，不再把“已跳过”误显示成“已启用”
- README 收紧了支持边界和 Layer 4 描述：明确不支持的安装方式会只启用 Layer 1~3
- `/btw`、`API 密钥`、`插件市场`、`Unix domain socket`、`沙盒`、`Enter to ...` 等高曝光文案统一术语和表达
- 新增 `tests/translations-quality.test.js`，锁住高曝光术语和半中半英回归

### 修复

- helper 返回 `unknown` 时，不再错误 fallback 到另一份 npm 安装；对应回归用例已补齐
- native path 缺少 `node-lief` 依赖时，`session-start` 会静默跳过 re-patch 且保持合法 JSON 输出
- 修复一批半中半英和直译感较重的 UI 词条，减少 `marketplace` / `Enter` / `API key` 这类残留

### 验证

- `bash -n install.sh uninstall.sh plugin/hooks/session-start plugin/hooks/notification compute-patch-revision.sh plugin/compute-patch-revision.sh scripts/sync-payload.sh`
- `node --check bun-binary-io.js plugin/bun-binary-io.js plugin/patch-cli.js tests/*.test.js`
- `node --test tests/*.test.js`：`25/25` 通过

## [2.2.0] - 2026-04-13

### 新增

- 新增 GitHub Actions CI：自动执行 shell 语法检查、JavaScript 语法检查和全量测试
- 新增 `compute-patch-revision.sh` / `plugin/compute-patch-revision.sh`，统一计算 patch 规则指纹
- 新增 `tests/node-only-runtime.test.js`，验证无 Python 3 时的安装、卸载和 notification hook 行为
- 新增 `tests/translations-schema.test.js`，校验翻译表基础结构
- 新增 `scripts/sync-payload.sh`，显式同步根目录 payload 文件到 `plugin/`
- 新增 `CONTRIBUTING.md`，补齐本地校验和 payload 维护说明

### 改进

- runtime 收敛为 Node-only：`install.sh`、`uninstall.sh`、`notification hook` 不再依赖 Python 3
- `bun-binary-io.js` / `plugin/bun-binary-io.js` 的 `loadNodeLief()` 只保留 `require()` + `npm root -g` 两级探测
- README 版本 badge 改为 GitHub Release 动态 badge
- `CLAUDE.md` 更新为当前翻译条目和项目结构说明
- `settings.json` 备份从无限累积改为自动裁剪，只保留最近 5 份时间戳备份

### 修复

- 修复 `codesign` 的命令注入风险：改用 `execFileSync` 传参调用
- `codesign` 失败时输出 warning，不再静默吞掉
- `notification` hook 的 JSON 解析改为 Node 实现，移除 Python bare `except`
- 增补 `bun-binary-io` 检测测试：覆盖 npm 布局、unknown、ELF、symlink resolve、依赖检查
- `tests/plugin-payload.test.js` 纳入 `compute-patch-revision.sh`，避免 payload 漂移

### 验证

- `bash -n install.sh uninstall.sh plugin/hooks/session-start plugin/hooks/notification compute-patch-revision.sh plugin/compute-patch-revision.sh scripts/sync-payload.sh`
- `node --check bun-binary-io.js plugin/bun-binary-io.js plugin/patch-cli.js tests/*.test.js`
- `node --test tests/*.test.js`：`20/20` 通过
- `HOME=$(mktemp -d ...) ZH_CN_SKIP_BANNER=1 bash ./install.sh` 连续执行 6 次后，`settings.json.zh-cn-backup.*` 保留数量为 `5`

## [2.1.0] - 2026-04-12

### 新增

- **macOS 官方安装器实验性支持**：新增 native binary backend，支持检测、提取、写回和卸载恢复
- 新增 `bun-binary-io.js` / `plugin/bun-binary-io.js`，统一处理官方安装器的 Bun 原生二进制
- `install.sh` 自动检测安装类型：`npm` / `native-bun`
- `session-start` 对原生二进制新增自动重 patch 逻辑
- 新增测试：
  - `tests/bun-binary-io.test.js`
  - `tests/session-start-hook.test.js` 的 native 升级回归用例

### 修复

- 修复官方安装器 binary 识别失败：Bun trailer 不再要求必须位于 EOF
- 修复 native 升级后自动重 patch 的回滚风险：旧 backup 不再覆盖新版本 binary
- `uninstall.sh` 优先按当前实际运行目标恢复 native backup，避免混合安装场景误判

### 验证

- `node --test tests/*.test.js`：`11/11` 通过
- macOS 官方安装器隔离验证：
  - 安装、patch、卸载恢复通过
  - 从 `2.1.92` 升级到 `2.1.101` 通过

## [2.0.5] - 2026-04-11

### 修复

- `fetch_failed` 状态名改为 `export_failed`（实际是 git archive 导出失败，不是 fetch）
- 没有新版本时写入 `noop` 状态到 `.last-update-status`，避免旧状态误导诊断
- CHANGELOG v2.0.4 日期修正（04-09 → 04-11）

## [2.0.4] - 2026-04-11

### 新增

- **插件自动更新**：session-start hook 自动检测已发布的 Release tag，同步安装态（Codex 协作）
  - 只跟随已发布 Release，不跟随 main 未发布 commit
  - 使用 `git archive` 提取 release 文件到 staging 目录，不修改源码工作树
  - 限频检查（默认 6 小时间隔，可通过 `ZH_CN_UPDATE_CHECK_INTERVAL_SECONDS` 配置）
  - 支持通过 `ZH_CN_DISABLE_AUTO_UPDATE=1` 禁用
- install.sh 重构为函数式结构，新增 `--update-only` 参数支持 hook 触发的更新
- 失败状态记录：自动更新失败时写入 `.last-update-status`（区分 fetch_failed / staging_invalid / install_failed / ok）
- 版本号格式校验：只接受语义化版本号（X.Y.Z 或 X.Y.Z-suffix），防止注入
- git fetch 超时保护：15 秒超时，macOS 使用后台进程 fallback

### 修复

- `git fetch --tags` 无超时保护导致 session 启动卡住（加 timeout 15 + macOS fallback）
- 自动更新失败时完全静默（新增 `.last-update-status` 状态文件记录失败阶段）
- 版本号未做格式校验直接拼入 JSON（新增 `validate_semver()` 白名单校验）

### 变化

- 新增测试 2 条：更新失败时返回合法 JSON、成功时写入 `.last-update-status`
- 测试总数：4 → 9（含原有 patch-cli 和 plugin-payload 测试）

## [2.0.3] - 2026-04-09

### 修复

- **修复 SyntaxError 导致 Claude Code 无法启动**：batch3 新增的 46 条短翻译（`Type`、`Error:`、`Run` 等）在双引号内匹配到代码标识符，导致 `TypeError` → `类型Error`、`SuppressedError` → `Suppressed错误`。删除危险翻译后恢复正常。
- patch-cli.js 重写：新增 `scanDoubleQuotedLiterals()` 安全解析器，防止翻译匹配到代码标识符（Codex 协作）
- 自动重 patch 机制改进：使用 PATCH_REVISION（SHA256）检测插件规则变更（Codex 协作）
- 添加基础测试（Codex 协作）

### 变化

- 翻译条目：1509 → 1463（删除 46 条危险的短翻译）
- patch 覆盖：1485 → 1443 处

## [2.0.2] - 2026-04-09

### 新增

- 翻译表从 759 条扩展到 **1509 条**（+750 条），patch 覆盖从 746 提升到 **1485 处**
- 新增覆盖：对话框提示和确认消息（"Do you want to allow..."、"Would you like to..."等）
- 新增覆盖：状态消息（加载中、连接中、验证中、搜索中等 40+ 条）
- 新增覆盖：Agent/计划模式 UI 文本（计划审批、用户拒绝/批准、退出计划模式等）
- 新增覆盖：Hook 相关提示（Hook 配置禁用、Hook 返回阻断错误、Hook 受策略限制等）
- 新增覆盖：会话管理界面（恢复会话、加载会话、传送会话等）
- 新增覆盖：插件/市场操作提示（添加市场、加载插件、安装确认等）
- 新增覆盖：统计页面标签（活跃天数、最长会话、最长连续等）
- 新增覆盖：快捷键和导航提示（Type to filter、Tab to switch focus等）
- 新增覆盖：/compact 压缩对话相关翻译（26 条）
- 新增覆盖：/btw 和 /clear 完整提示翻译
- 新增覆盖：8 条完整 Press 句子翻译（替代短翻译 "Press "）

### 修复

- 修复 SyntaxError 导致 Claude Code 无法启动：batch3 新增的 46 条短翻译（`Type`、`Error:`、`Run` 等）在双引号内匹配到代码标识符，导致 `TypeError` → `类型Error`、`SuppressedError` → `Suppressed错误`（本会话修复：删除危险翻译；Codex 协作：重写 patch-cli.js 字符串解析器增加防护层）
- 自动重 patch 机制改进：使用 PATCH_REVISION（SHA256）检测插件规则变更，而非仅检测版本号（Codex 协作）
- patch-cli.js 重写：新增 `scanDoubleQuotedLiterals()` 安全解析器，防止翻译匹配到代码标识符（Codex 协作）
- 添加基础测试（patch-cli.test.js、plugin-payload.test.js、session-start-hook.test.js）（Codex 协作）

## [2.0.1] - 2026-04-08

### 修复

- 修复 /btw 提示翻译缺失：原翻译表只覆盖了短标签，未覆盖完整提示句子
- 修复 "Press up to edit queued messages" 部分翻译问题：移除短翻译 "Press " → "按 "，改为完整句子翻译
- 移除导致部分翻译的短通用翻译 "Press "，新增 8 条完整 "Press ..." 句子翻译
- 新增覆盖：/btw 完整提示、导航键说明、多行消息快捷键、安装完成提示等
- 翻译表从 753 条优化为 **759 条**（去重后），patch 总数从 738 提升至 **746 处**
- 修复重复翻译条目（"Auto-allow mode:" 和 "built-in (macOS)" 各去重一条）

## [2.0.0] - 2026-04-08

### 重大更新

- 翻译表从 322 条扩展到 **753 条**（+431 条），patch 总数达 **738 处**
- 新增覆盖：所有 createElement 渲染的用户可见 UI 文字（提示、说明、状态、警告等）
- 新增覆盖：首次启动安全检查提示（"安全检查：这是你自己创建或信任的项目吗？"）
- 新增覆盖：配置说明、Hook 说明、Agent 创建提示、Marketplace 操作提示等
- patch-cli.js 新增拆分字符串 patch（minifier 在 ' 处拆分的字符串）
- 兼容 2.1.92 / 2.1.94 / 2.1.96 三个版本

## [1.3.1] - 2026-04-08

### 新增

- 翻译表从 310 条扩展到 **322 条**（+12 条）
- 新增覆盖：权限对话框（"此命令需要批准"、"我信任这些设置"等）
- 新增覆盖：接受条款提示（Help improve Claude ON/OFF）
- 新增覆盖：系统辅助功能提示、插件安装提示

### 修复

- 兼容 2.1.92 和 2.1.94：同时保留 `Answering...` 和 `Answering…` 两条翻译
- 版本号和文档与实际翻译数同步

## [1.3.0] - 2026-04-08

### 新增

- 翻译表从 136 条扩展到 **310 条**（+174 条），patch 总数从 139 提升到 **313**
- 新增覆盖：设置页面（主题、权限、通知、思考模式、自动更新等 20+ 项）
- 新增覆盖：MCP 管理页面（项目/用户/本地/企业/内置 MCP、工具查看等）
- 新增覆盖：Agent 管理页面（用户/项目/本地/托管/插件/内置 Agent、编辑/删除等）
- 新增覆盖：对话框选项（恢复对话、worktree 管理、远程控制、GitHub Actions 等）
- 新增覆盖：状态消息（验证会话、获取日志、切换分支等）
- 安全过滤：27 条短通用词和标识符子串被排除（Save、Cancel、Continue、Theme、Model 等）

## [1.2.4] - 2026-04-07

### 修复

- **patch-cli.js 重写**：抛弃段解析器，改为逐条正则匹配方案
  - 旧段解析器无法安全区分正则字面量和除法运算符，导致 `"application/json"` 等字符串中的 `/` 被吞掉（文件损坏），或 8689 个正则内的 `"` 干扰字符串配对（90/136 翻译失败）
  - 新方案对每条翻译构建 `/"...en..."/g` 正则，在双引号字符串内替换
  - 正则字面量中的 `"` 通过 offset 检查排除（`/"Error"/` 不会被误改）
  - 在 Claude Code 2.1.92 原始文件上实测：139 处 patch（136 条翻译 + 3 条特殊 patch），全部生效
  - 已知局限：不翻译反引号模板中的文本；正则/除法歧义无法完全消除，但对 2.1.92 实测无标识符污染

## [1.2.3] - 2026-04-07

### 改进

- 翻译表从 63 条恢复到 **136 条**：重新验证 v2.1.92 中实际存在的字符串
- 移除 72 条危险短通用词（Error、Cancel、Continue 等会污染代码标识符）
- 移除 350 条 v2.1.92 中已不存在的过时翻译
- 新增覆盖：欢迎页、登录流程、计划模式、MCP 设置、权限管理等 UI 文字

## [1.2.2] - 2026-04-07

### 修复

- **段解析器重写**：修复 v1.2.1 段解析器的两个致命 bug：
  - Bug #1：解析器处理单引号 `'` 时，把 `We're` 中的撇号当成字符串开始，导致从文件头部就失步，把 3327 个代码段误判为字符串
  - Bug #2：正则表达式字面量中的 `"` 导致引号配对失步
  - 修复：只处理双引号 `"`（混淆后的 cli.js 几乎只用双引号作为字符串引号）
- **翻译表精简**：从 488 条精简到 63 条——移除 v2.1.92 中不存在的 350 条过时翻译 + 72 条危险短通用词
- **计数修复**：只在实际改变文件内容时才输出非零计数，no-op 条目（en===zh）不计入
- **写入保护**：如果 patch 后文件和原始文件完全一致，不执行写入操作

## [1.2.1] - 2026-04-07

### 修复

- **紧急修复**：v1.2.0 的全局字符串替换会污染 JS 代码标识符（如 `TypeError → Type错误`、`toLowerCase → to低erCase`），导致 Claude Code 无法启动
- 新增 `patch-cli.js`，使用 JS 源码段解析器，只替换字符串字面量内的文字
- 移除危险翻译（短通用词和标识符子串）

## [1.2.0] - 2026-04-07

### 新增

- **UI 文字全量中文化**：569 条 cli.js 硬编码英文翻译为中文
  - 状态消息（加载中…、运行中…、搜索中…、处理中…等）
  - 按钮文字（接受、取消、继续、保存、禁用、启用等）
  - 错误提示（错误：、网络错误、未知错误等）
  - 设置页面（设置、模型、主题、语言、权限等）
  - 导航和快捷键说明
  - 对话框和确认提示
  - 权限请求（允许、拒绝）
  - 计划模式、Agent、MCP 等高级功能 UI
- `cli-translations.json` 翻译对照表（英文→中文，JSON 格式易于维护）
- Windows (WSL) 兼容性：install.sh 自动检测 WSL 环境
- Windows (WSL) 兼容性：patch-cli.sh 处理 NTFS 上 renameSync 限制

### 改进

- patch-cli.sh 改为从 `cli-translations.json` 读取翻译，不再硬编码
- 翻译按字符串长度降序替换，避免短字符串先被替换导致长字符串匹配失败
- README 更新：Windows/WSL 使用说明，覆盖表简化
- install.sh 添加 WSL 环境检测提示

## [1.1.0] - 2026-04-03

### 新增

- Hook 运行提示中文化（5 条）：运行预压缩 Hook…、运行压缩后 Hook…、运行会话启动 Hook…、运行停止 Hook…、运行 ${event} Hook
- Hook 计数中文化（2 条）：1 个 Hook…、3 个 Hook…
- 后台代理提示中文化（1 条）：所有后台代理已停止
- /compact 压缩对话提示中文化（1 条）：压缩对话中…
- CLI Patch 总数从 7 提升至 17

### 改进

- Hook 相关术语保留英文（Hook 而非"钩子"），与 API、PR 等技术术语处理一致
- README 覆盖表新增 Hook 运行提示、Hook 计数、后台代理提示、/compact 提示

## [1.0.0] - 2026-03-29

### 首个正式版本

- AI 回复语言 → 中文（`language: Chinese`）
- 187 个趣味 Spinner 动词翻译（光合作用中、蹦迪中、搞事情中…）
- 41 条中文 Spinner 提示
- 会话启动 Hook — 中文上下文注入
- 通知 Hook — 6 条中文翻译（频率限制、Token 限额、会话过期等）
- Chinese Output Style
- CLI Patch（内容匹配，跨版本稳定）：
  - 回复耗时动词（8 个：琢磨了、忙活了、烘焙了…）
  - 时间单位中文化（天、时、分、秒）
  - 去掉耗时连接符（"Worked for" → 空格）
  - /btw 提示中文化
  - /clear 提示中文化
  - Tip 前缀 → 💡
- 自动重 patch 机制 — Claude Code 更新后首次会话自动修复
- install.sh 一键安装
- uninstall.sh 精准卸载（不丢用户配置）
- 版本校验的备份机制
