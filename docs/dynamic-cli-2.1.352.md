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

## 通过中文启动器在终端中显示

以下提示由数量、路径和共用词拼成。启动器只识别特定命令生成的完整行，避免把 JSON 的字段名和程序内部状态翻成中文。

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

- 第二张表仅适用于已验证且已完成中文补丁的原生版 2.1.352，通过 Bash 启动器或直接找到原生 `.exe` 的 PowerShell 启动器运行。直接执行原生程序、只通过插件市场安装而未使用启动器、通过 `.cmd` 入口或其他版本运行，都可能看到原句。
- 终端报告翻译不处理 `--json`、重定向到文件的报告和管道输出。错误前缀 `error:`、参数名、枚举值、路径和错误码保留原样。
- 此次清单覆盖已核对的本地命令。其他格式的校验详情、服务端返回的错误、第三方插件和 MCP 服务自行生成的消息仍可能使用英文。

## 回归验证

在 macOS arm64 上使用同一份官方 2.1.352 程序对照 v2.25.1 和 v2.25.2。59 组命令的退出状态一致，5 组 JSON 输出逐字节相同。常规帮助树的 58 页输出一致，另行核对了独立的远程控制帮助。切回英文后，原生程序的校验值与官方原包一致。
