# 中文插件使用统计

**自 v2.27.0 起默认开启。要关闭，在 Claude Code 输入 `/zh stats off`。** 这只影响本插件，不影响中文功能或 Claude Code 自身的设置。

| 在会话中输入 | 本地操作 |
| --- | --- |
| `/zh stats off` | 立即停止后续统计，清除本机标识、安装信息和待发记录，记住关闭选择 |
| `/zh stats` 或 `/zh stats status` | 查看开关、暂停状态和启用时的接收地址与待发天数 |
| `/zh stats on` | 重新开启。退出后重开会使用新标识，不补记关闭期间的活动 |

这些命令由本地 Hook 处理，不发给模型，不切换语言。插件市场也可使用 `/cc-zh-cn:zh stats off`。如果 Hook 无法工作，可使用下方终端命令。

## 首次使用和升级

新安装和未设置偏好的旧安装会在中文会话启动或恢复时看到说明。**此时还没有生成统计标识或发出统计请求**，可先输入 `/zh stats off`。首次普通提交才触发自动上报，之后会在启动、恢复和普通提交引起当天汇总变化时更新。不补报旧版本的活动。

已开启的安装沿用原接收地址。v2.26.x 关闭后留下的空统计目录视为已退出。旧版如果从未创建统计目录，执行关闭也不留痕，这种情况无法与从未设置偏好区分，会先显示新版提示。新版退出标记会保留到显式重开或删除该配置目录。

从 v2.26.0 起，默认接收服务由本项目维护者 [taekchef](https://github.com/taekchef) 运营，使用 Cloudflare Workers 和 D1，地址为 `https://cczh-usage.taekchef.workers.dev`。维护者用汇总数据了解活跃安装、留存、来源和版本质量。服务端对安装标识做 HMAC 转换，管理后台需要口令，只展示聚合结果。每天北京时间 00:20 清理超过最近 90 个自然日的日记录。该周期适用于业务表，Cloudflare 的连接处理和备份有独立的保留机制。变更默认地址不会迁移已经启用的安装。

## 在终端中控制

标准脚本安装后，macOS / Linux / WSL 可运行以下命令。Windows PowerShell 将脚本路径换成 `"$HOME\.claude\plugins\claude-code-zh-cn\scripts\usage.js"`。市场版请使用实际安装目录的 `scripts/usage.js`。

```bash
node "$HOME/.claude/plugins/claude-code-zh-cn/scripts/usage.js" status
node "$HOME/.claude/plugins/claude-code-zh-cn/scripts/usage.js" preview
node "$HOME/.claude/plugins/claude-code-zh-cn/scripts/usage.js" disable
```

需要从终端手动开启时，执行对应命令。当天新安装时手动执行 `enable` 会立即尝试发送安装日汇总。

```bash
node "$HOME/.claude/plugins/claude-code-zh-cn/scripts/usage.js" enable
```

```powershell
node "$HOME\.claude\plugins\claude-code-zh-cn\scripts\usage.js" enable
```

自建服务可显式传 `enable https://your-host.example`，本机开发可传 `enable http://127.0.0.1:8787`，请勿使用陌生人提供的地址。仅允许源地址，拒绝凭据、路径、参数和非回环明文连接。切换端点需要先关闭。

- `status` 查看状态、目标地址和待传天数。`preview` 预览最近汇总并遮蔽安装标识。`flush` 手动补传未确认记录。
- `disable` 等同于 `/zh stats off`。已发出或正在传输的请求无法撤回。脚本卸载时尽力清理本地记录并保留退出选择。市场版请先关闭再卸载。
- 在启动 Claude Code 的环境中设置 `CCZH_TELEMETRY=0`（例如 `CCZH_TELEMETRY=0 claude`，PowerShell 先运行 `$env:CCZH_TELEMETRY="0"`）可暂停本进程的统计。设置 `DISABLE_TELEMETRY` 或 `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` 为任意非空值，或 `DO_NOT_TRACK=1` 也有效。CI、dry run 和内部技能翻译调用同样跳过。这些设置不会删除本机队列。要永久关闭请用 `/zh stats off`。
- 配置目录默认为 `~/.claude`，支持 `CLAUDE_CONFIG_DIR`。其中 `.cczh-usage/install.json` 暂存脚本安装来源、类型、日期、待确认的升级方式及入口，以及启动提示的目标地址、日期和启动标记，不含标识。启用上报后 `consent.json` 保存本机去重密钥、安装标识与最多四个自然日的状态。过期记录不再发送，下一次有效写入清理。关闭后仅保留无标识的 `disabled` 标记，删除它和目录会重置偏好。

从 v2.30.0 起，中文启动异常按当天第一次失败分类为找不到运行环境、启动失败、退出异常、返回格式异常或未知。当日失败后再次正常启动才记录恢复，不发送报错文本。可核实安装日期时，仅在首次普通提交时发送间隔分组（当天、次日、第 2–6 天、7 天及以上）。按北京时间自然日计算，不发送安装时间。没有提交的自动启用安装不会计入，无法据此推算所有下载的转化率。

## 代理和直连

后台发送进程依次使用 `HTTPS_PROXY`、`ALL_PROXY`、`HTTP_PROXY` 中第一个非空的代理配置，遵循 `NO_PROXY` 指定的直连例外。同名变量优先读取小写形式。代理不可用时保留待发记录，不自动改为直连。回环地址的本地 HTTP 接收器始终直连。

支持环境代理的 Node.js 使用内置 HTTPS 客户端。较旧的 Node.js 或 SOCKS 代理需要系统提供 curl。代理配置和认证信息不写入统计记录。可用 `/zh stats` 查看待发天数。

## 具体发送什么

启用后，插件将日汇总以 JSON 发至指定服务的 `POST /v1/days`。本机使用随机 UUID v4，在同一配置目录内稳定。标识可关联多天，属于假名化统计。网络提供者和接收端可能看到连接 IP，默认服务用它限流，不将它写入统计表。自建服务的保留期和日志策略由相应运营者决定。

| 字段 | 含义 |
| --- | --- |
| v / install_id / day / rev | 协议版本 1、随机安装 ID、北京时间日期、同日递增的版本号 |
| method / channel | 首次确认的安装方式和来源。脚本入口为 readme、web、community、partner，直接通过插件市场安装为 market，未确认的字段为 unknown |
| upgrade / upgrade_channel | 仅在观察到升级的当天携带。方式为 bash、powershell、market 或 unknown，入口沿用 channel 的取值 |
| version / os | 当天最后观察到的插件版本和平台大类。WSL 单列 |
| fresh | 首次脚本安装或有明确安装日期的直接市场新装，当天开始统计。排除升级、次日及以后才开始统计的安装和证据不足的安装 |
| ready / fallback | 中文启动或恢复返回有效上下文、或 JS 入口发生兜底。两者可在同一天均为 1 |
| fallback_reason / recovered | 当天首次启动异常的固定类别，是否在之后成功启动。没有异常时省略 |
| first_delay | 有记录的安装日到首次普通提交的间隔分组。仅在首次提交且有依据时发送 |
| active / first_active | 中文模式下观察到普通提交、开启统计后第一次这类提交。剔除空输入、斜杠命令和已识别的子代理 |
| sessions / sid_gap | 有提交的会话数，每日最多 5000。会话 ID 仅在本机按日加密散列去重，缺失时仅标记缺口 |

不传提示词、回复、代码、工作目录、项目名、原始会话 ID、API Key、Provider 或端点配置。Hook 只把事件类型、可选会话 ID 和固定的故障类别 交给统计模块，采集异常不会改变 Hook 输出。每次汇总变化后在独立进程异步发送，失败在后续使用时重试。

## 插件市场与老用户升级

从 v2.29.0 起，首次来源与升级入口分别统计。比如最初用官网脚本安装，后来用 README 命令升级，首次来源仍为官网，本次升级入口为 GitHub README。老用户第一次开始统计时，不能确认的历史来源仍显示为未知。

- 直接从插件市场安装时，在本机核对本插件的注册目录、版本、安装和更新时间。运行目录必须与注册一致，并排除脚本安装留下的插件副本。安装与更新时间相同且在当天开始统计，才会记作市场新装。缺少时间时只识别方式。注册路径、时间戳和清单不上传。
- 脚本在覆盖文件前比较插件版本，安装成功后只在本机暂存升级信息。仅更新模式也能记录升级。已经开启统计的安装还会比较前后运行的插件版本。首次观察到市场插件时，晚于安装时间的更新记录可用来识别既有安装的更新，但不能还原最初来源。
- 升级归入首次观察到升级的北京时间日期。新装当天仍按新装计。同一统计区间内，同一安装多次升级只按最后一次升级的入口归类。历史记录不会被回填，首次来源与安装标识不会因升级改变。
- 关闭统计期间不记录升级。首次自动上报仍需先显示提示，再由普通提交触发。自建服务请先应用后台数据库迁移并更新接收端，再分发新版插件。

## 指标边界

活跃按安装去重，可能包含自动化。一人多机、重新开启或清空配置后重装可能重复。首次活跃可能是老用户刚升级。v2.27.0 起默认设置改变，上报覆盖率提高可能造成活跃数跳升，请按版本和同一统计范围比较。关闭统计、离线、旧版、缺失 Hook、锁竞争等都会造成漏计。来源标记随复制命令传播，不能用作支付归因。首次安装的脚本入口用 `CCZH_INSTALL_SOURCE=community bash install.sh` 或 `.\install.ps1 -InstallSource community` 指定。没有明确标记就保留未知。不会读取浏览历史或回传关闭期间的活动。

## 本地验证

运行 `node --test tests/usage.test.js`。测试仅使用临时配置目录和回环接收器。
