# Claude Code 2.1.352 动态提示清单

中文插件 v2.25.2 补齐了以下命令中的英文提示。表中的数量、名称和路径是示例，运行时取自 Claude Code 的实际输出。

## 随界面补丁生效

| 场景 | 英文提示或片段 | 中文显示 |
| --- | --- | --- |
| 命令或选项拼错 | `unknown command`、`unknown option`、`Did you mean` | 未知命令、未知选项、你想输入的是 `--version`？ |
| 参数缺失或冲突 | `missing required argument`、`argument missing`、`not specified`、`cannot be used with option` | 缺少必填参数、缺少参数、未指定必填选项、选项冲突 |
| 参数值不可用 | `is invalid. Allowed choices are` | 参数无效。可选值为 `text, json, stream-json` |
| 模型识别 | `doesn't recognize the model`、`assumes a context window of` | 无法识别模型，暂按指定的上下文窗口计算。保留模型名、token 数和设置链接 |
| 设置文件 | `Settings file not found` | 找不到设置文件，后接实际路径 |
| 登录状态 | `Not logged in` | 尚未登录。请运行 `claude auth login` 完成身份验证 |
| MCP 服务 | `No MCP servers configured`、`No MCP server named` | 未配置 MCP 服务器、找不到指定服务器，保留服务名和添加命令 |
| 插件与市场列表 | `Built-in plugins`、`Installed plugins`、`Status`、`Version`、`Read from`、`Scope`、`Source` | 内置插件、已安装插件、技能目录、启停和加载状态、版本、读取位置、作用域、来源、添加和重新启用方法 |
| 非交互输入 | `Input must be provided`、`Input contained only whitespace`、`requires` | 未提供输入、输入只有空白，以及 `--print`、流式 JSON、局部消息、消息重放、初始化和子代理转发的参数要求 |
| 后台 Agent 列表 | `requires an interactive terminal` | 需要交互式终端。管道或重定向中可用 `claude agents --json` |
| 远程控制 | `Remote Control`、`USAGE`、`OPTIONS`、`DESCRIPTION`、`NOTES` | 会话重连、并行数、工作树、无人值守权限、沙盒、账号与目录信任要求 |

## 会话内中文报告

从 v2.26.1 起，通过 Marketplace 安装并启用 `cc-zh-cn` 后，重启 Claude Code，在会话输入框使用下列命令。无需额外安装启动器，也不要求原生程序已经完成界面汉化。报告功能已在原生版 2.1.352 上验证。

| 在 Claude Code 中输入 | 用途 |
| --- | --- |
| `/zh doctor` | 查看实际的诊断信息、警告数量和修复建议 |
| `/zh plugin validate .` | 检查当前目录的插件或市场清单 |
| `/zh plugin validate "my plugin" --strict` | 校验含空格的目录，严格模式下警告也会导致失败 |
| `/zh plugin validate . --profile directory` | 查看哪些问题会导致插件目录拒收 |
| `/zh remote-control --help` | 查看远程控制帮助，不启动远程控制 |
| `/zh agents list` | 查看位置参数错误。列出 Agent 的正确终端命令是 `claude agents` 或 `claude agents --json` |

也可以用带插件名的写法，例如 `/cc-zh-cn:zh doctor`。单独输入 `/zh` 仍会切换语言。查看报告不会切换语言，在英文模式下也能临时读中文。

插件只接受上面这几类本地命令，实际调用当前安装的 Claude Code，并把中文结果显示在会话中。看到“Hook 已结束本次操作”表示插件已经在本地处理了这次输入。命令失败时，报告末尾会显示原退出码。英文界面或首次加载时，Claude Code 自己加的前缀可能仍为英文。

## 动态提示对照

会话内报告和终端启动器共用下面的翻译规则。按命令和整行识别数量、路径和状态，避免把 JSON 字段名和程序内部状态翻成中文。

| 命令 | 英文示例 | 中文示例 |
| --- | --- | --- |
| `claude doctor` | `Commit`、`Platform`、`Path`、`OK (bundled)`、`unknown` | 提交、平台、路径、正常（内置）、未知 |
| `claude doctor` | `5 warnings found` | 发现 5 条警告 |
| `claude plugin validate .` | `Validating plugin manifest`、`Found 1 error`、`Found 3 warnings` | 正在校验插件清单、发现 1 个错误、发现 3 条警告 |
| 插件清单检查 | `No manifest found`、`Unknown field`、`Invalid input` | 没有清单文件、未知字段、输入类型不符。保留字段名和原始类型 |
| 插件目录检查 | `README missing`、`License missing`、`No icon`、`Fix` | 缺少说明文档、许可证或图标，以及对应的修复建议。保留 `README_MISSING` 等检查代码 |
| 校验结果 | `Validation passed with warnings`、`Validation failed` | “校验通过，有警告”或“校验失败”，并说明 `--strict` 或 `--profile directory` 的影响 |
| `claude remote-control --help` | `w to toggle between same-dir and worktree` | 运行期间按 `w` 可在 `same-dir` 和 `worktree` 间切换 |
| 误输入 `claude agents list` | `too many arguments for 'agents'. Expected 0 arguments but got 1.` | `'agents' 不接受位置参数，实际传入了 1 个。` 正确用法为 `claude agents` 或 `claude agents --json` |

## 哪些地方仍可能有英文

- 在系统终端直接执行 `claude doctor` 等独立命令不会加载会话 Hook。只装了 Marketplace 插件时，请在会话中用 `/zh doctor` 等命令查看中文报告。原有 Bash 和 PowerShell 启动器继续支持在终端直接显示动态中文。
- 终端报告翻译不处理 `--json`、重定向到文件的报告和管道输出。错误前缀 `error:`、参数名、枚举值、路径和错误码保留原样。
- 此次清单覆盖已核对的本地命令。其他格式的校验详情、服务端返回的错误、第三方插件和 MCP 服务自行生成的消息仍可能使用英文。

## 回归验证

v2.26.1 用隔离的 Marketplace 安装验证了短命令和带插件名的命令。切到英文后，查看报告前后的原生程序和设置文件校验值都相同。插件校验、Agent 列表和登录状态的 JSON 与官方原版逐字节一致。

在 macOS arm64 上使用同一份官方 2.1.352 程序对照 v2.25.1 和 v2.25.2。59 组命令的退出状态一致，5 组 JSON 输出逐字节相同。常规帮助树的 58 页输出一致，另行核对了独立的远程控制帮助。切回英文后，原生程序的校验值与官方原包一致。
