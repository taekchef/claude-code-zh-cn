# 自愿使用统计

**统计默认关闭。** 安装和升级都不会自动开启，跳过邀请不影响中文化功能。只有执行 `enable` 后才生成随机安装标识并发送日汇总，不会补传开启前的使用活动。

从 v2.26.0 起，默认接收服务由本项目维护者 [taekchef](https://github.com/taekchef) 运营，使用 Cloudflare Workers 和 D1，地址为 `https://cczh-usage.taekchef.workers.dev`。维护者用汇总数据了解活跃安装、留存、来源和版本质量。服务端对安装标识做 HMAC 转换，管理后台需要口令，只展示聚合结果。每天北京时间 00:20 清理超过最近 90 个自然日的日记录。该周期适用于业务表，Cloudflare 的连接处理和备份有独立的保留机制。变更默认地址不会迁移已同意的安装。

## 如何检查与控制

标准脚本安装后，macOS / Linux / WSL 可运行以下命令。Windows PowerShell 将脚本路径换成 `"$HOME\.claude\plugins\claude-code-zh-cn\scripts\usage.js"`。市场版请使用实际安装目录的 `scripts/usage.js`。

```bash
node "$HOME/.claude/plugins/claude-code-zh-cn/scripts/usage.js" status
node "$HOME/.claude/plugins/claude-code-zh-cn/scripts/usage.js" preview
node "$HOME/.claude/plugins/claude-code-zh-cn/scripts/usage.js" disable
```

仅在同意下述采集范围时，执行对应的开启命令。当天新安装的用户开启后会立即尝试发送安装日汇总。

```bash
node "$HOME/.claude/plugins/claude-code-zh-cn/scripts/usage.js" enable
```

```powershell
node "$HOME\.claude\plugins\claude-code-zh-cn\scripts\usage.js" enable
```

自建服务可显式传 `enable https://your-host.example`，本机开发可传 `enable http://127.0.0.1:8787`，请勿使用陌生人提供的地址。仅允许源地址，拒绝凭据、路径、参数和非回环明文连接。切换端点需要先关闭。

- `status` 查看状态、目标地址和待传天数。`preview` 预览最近汇总并遮蔽安装标识。`flush` 手动补传未确认记录。
- `disable` 清除本机同意状态、随机标识、安装标记与待传队列。已发出或正在传输的请求无法撤回。以后重开会生成新标识。脚本卸载时尽力执行清理，市场版请先关闭后卸载。
- 设置 `DISABLE_TELEMETRY` 或 `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` 为任意非空值，或 `DO_NOT_TRACK=1`，将暂停本进程采集与发送。CI、dry run、内部技能翻译调用同样跳过。它们不删除本地队列。
- 首次脚本安装只在配置目录 `.cczh-usage/install.json` 留下入口、脚本类型和北京时间日期，不包含标识。授权后改用 `consent.json` 保存密钥、安装标识与最多四个自然日的状态。配置目录默认为 `~/.claude`，支持 `CLAUDE_CONFIG_DIR`。过期记录不再发送，下一次有效写入清理。若卸载清理失败，可删除该目录。

## 具体发送什么

启用后，插件将日汇总以 JSON 发至指定服务的 `POST /v1/days`。本机使用随机 UUID v4，在同一配置目录内稳定。标识可关联多天，属于假名化统计。网络提供者和接收端可能看到连接 IP，默认服务用它限流，不将它写入统计表。自建服务的保留期和日志策略由相应运营者决定。

| 字段 | 含义 |
| --- | --- |
| v / install_id / day / rev | 协议版本 1、随机安装 ID、北京时间日期、同日递增的版本号 |
| method / channel | 首次脚本类型和入口。仅识别 readme、web、community、partner，其他均为 unknown |
| version / os | 当天最后观察到的插件版本和平台大类。WSL 单列 |
| fresh | 安装前未发现旧目录或注册记录，成功安装并于当天授权。排除更新、晚授权和未知安装 |
| ready / fallback | 中文启动或恢复返回有效上下文、或 JS 入口发生兜底。两者可在同一天均为 1 |
| active / first_active | 中文模式下观察到普通提交、授权后第一次这类提交。剔除空输入、斜杠命令和已识别的子代理 |
| sessions / sid_gap | 有提交的会话数，每日最多 5000。会话 ID 仅在本机按日加密散列去重，缺失时仅标记缺口 |

不传提示词、回复、代码、工作目录、项目名、原始会话 ID、API Key、Provider 或端点配置。Hook 只把事件类型和可选会话 ID 交给统计模块，采集异常不会改变 Hook 输出。每次汇总变化后在独立进程异步发送，失败在后续使用时重试。

## 指标边界

活跃按安装去重，可能包含自动化。一人多机、重新授权或清空配置后重装可能重复。首次活跃可能是老用户刚同意。无授权、离线、旧版、缺失 Hook、锁竞争等都会造成漏计。来源标记随复制命令传播，不能用作支付归因。首次安装的脚本入口用 `CCZH_INSTALL_SOURCE=community bash install.sh` 或 `.\install.ps1 -InstallSource community` 指定。没有明确标记就保留未知。不会读取浏览历史或回传未授权时期的活动。

## 本地验证

运行 `node --test tests/usage.test.js`。测试仅使用临时配置目录和回环接收器。
