# 中文化与 GenUI · 统一运营后台

独立于插件运行，使用原生浏览器界面、Worker 和 D1。可在本地用 Node.js 24 自带的 SQLite 验证同一套接收与统计代码。无前端构建、外部字体或第三方埋点 SDK。部署这个目录不会修改插件或启用用户统计。

## 先在本机试用

从仓库根目录运行。演示模式仅创建内存数据库，使用确定性模拟记录，没有外部请求，停止进程即清空。浏览器打开 [本机后台](http://127.0.0.1:8787/)。

```bash
node analytics/src/local.mjs --demo
```

需要本机接收测试时，先停止演示进程，再按以下示例启动。请固定保存 ID_SECRET，示例仅适合一次性验收。未设置 ADMIN_PASSWORD 时终端会生成临时管理密码。需跨重启保持登录时，固定本地 ADMIN_TOKEN 随机密钥和 ADMIN_PASSWORD，二者不可相同。真实模式仅监听本机回环地址，数据存放在 `analytics/.local/events.sqlite`。输入密码后选择今天作为截止日，默认截止昨天。

```bash
export ID_SECRET="$(openssl rand -hex 32)"
node analytics/src/local.mjs
```

另一终端使用含采集端的分支，在临时配置下模拟一次提交。此步骤不修改日常 Claude 配置。单独检出后台时运行最后两行即可，跨端用例将自动跳过。

```bash
export CLAUDE_CONFIG_DIR="$(mktemp -d)"
node plugin/scripts/usage.js installed bash web new
node plugin/scripts/usage.js enable http://127.0.0.1:8787
printf '%s' '{"session_id":"local-test","prompt":"hello"}' | node plugin/hooks/user-prompt-submit.js
node plugin/scripts/usage.js flush
node plugin/scripts/usage.js preview
node plugin/scripts/usage.js disable
unset CLAUDE_CONFIG_DIR
node --check analytics/public/app.js
node --test analytics/tests/*.test.mjs
```

测试验证请求字段、授权、乱序及重复请求、清理、精确日留存、GitHub 分页和令牌隔离。`metrics.mjs` 是逐安装计算的独立对照，`aggregate.mjs` 在数据库中完成生产汇总，测试用多种筛选组合对照全部指标。

## 项目切换和计数

登录后选择左上方的「中文化」或「GenUI」。浏览器只保存最近的项目偏好。用 `/?project=cczh` 或 `/?project=genui` 可直接进入对应项目。共用一个登录会话，切换时清空旧报表、旧导出和项目专属筛选，默认查看截至当天的数据。当天及最近几天的计数可能继续变化。

`GET /api/report` 与 `GET /api/github` 接受 `project=cczh` 或 `project=genui`，省略时查询中文化。未知项目直接拒绝。两个项目按仓库分别缓存 GitHub 公开指标。只为中文化统计安装脚本下载。

### GenUI

- 先应用 `0005_genui.sql`，再发布 Worker 和静态资源。仅新增 GenUI 表和索引，不更改现有安装、登录或管理密钥。已配置的后台不需要重新设置密码。
- GenUI 0.20.0 起默认开启，上报前在主人页面显示一次说明，支持立即关闭。旧版关闭或仅本机统计的选择保持不变。仅上报开启后新增的固定分类计数、插件版本、平台和随机安装标识。不发送会话、文本、表单、网址或用户 ID。
- `POST /v1/genui/days` 接收最多 16 KiB 的 UTF-8 JSON。计数项须在 `src/genui-keys.mjs` 的固定清单中，与 GenUI 的 `src/shared/usage.ts` 对齐。拒绝未知属性和非法计数。按 UTC 当天和前三天接收。服务端单独转换安装标识，按安装、UTC 日和版本仅保留计数总和更大的快照。每日清理超过 90 天的数据。
- 概览和回访按随机安装标识去重。跨版本使用的同一安装在总计中只出现一次，版本页可分别计入各版。0.20.0 起新增卡片可见与控件交互安装，后者要求同日同版本快照含卡片可见和交互记录。挂载可含回放，旧版交互数可能含空白点击。发送成功只表示调用完成。上述计数不等同于自然人数。仅可按平台与日期筛选，不推测安装来源。
- 回访以 90 天记录内首次看到卡片、且首次日期在所选区间的安装为准，按平台筛选。只统计已结束的 UTC 目标日，次日和第 7 天分别计算，近期可能补报。首次提示记录区分有旧版本痕迹的升级和未确定来源的首次观察，不据此推算新装。
- 只读本机演示使用中文化模拟记录，GenUI 无数据时显示接入说明。正式服务不写入示例。

## 中文化页面与口径

| 页面 | 可以回答的问题 |
| --- | --- |
| 使用概览 | 区间活跃、日活、滚动周活和月活、同期变化、每日趋势及使用频次 |
| 活跃与留存 | 首活当周的安装在第 1、3、7、14、30 天是否再次使用，同一安装多日使用占比 |
| 来源与激活 | 插件市场、README 和官网带来多少新装，哪些入口带来老用户升级，新装七日内是否激活和回访 |
| 版本与质量 | 哪类平台和版本发生启动兜底，缺少会话标记的活跃安装日有多少 |
| 运营简报 | 带截止日期、观察范围、样本与分母的摘要，支持复制。演示模式禁用复制 |
| GitHub 流量 | 仓库浏览、克隆、独立访客与各版本安装脚本累计下载，独立于插件样本 |
| 采集管理 | 接入状态、最早与最近记录、字段字典、验证与退出方法 |

- 只统计成功传回数据的安装。v2.27.0 起统计从手动开启改为默认开启，跨版本增长可能包含上报覆盖率提升。一个配置目录一个随机标识，无法跨设备去重，重装、重置和自动化可能影响结果。不可反推全量人数、付费数、真实消耗或地理分布。
- 以北京时间为界，7 / 14 / 30 / 42 天为含截止日在内的自然日窗口。环比对照相邻等长窗口。滚动周活与月活固定使用 7 / 30 天。日活相加得到活跃安装日。没有任何上报时显示空状态。最近几天允许补报，仍可能变化。
- 活跃要求中文模式有效提交。新装要求安装器确认无历史，或直接市场安装记录与运行版本和目录一致且安装、更新时间相同，并在安装当天开始统计。首次活跃也可能是存量安装。激活率分母只含截至观察日已满安装日到第 6 日的新增安装，分子为其中在这七天首次活跃的安装。渠道按第一次记录固定，不推测未知来源。
- D7 为首活后恰好第七个自然日有提交的安装数，除以已观察到该日的首活安装数。按首活周分组，边界按区间截断。来源页的 D7 留存只看七日内激活的新装。留存页看全部首活。选择 42 天可查看 D30。没有满期样本显示横线。
- 兜底占比为有兜底的安装日占有启动结果的安装日的比例。一天可能正常过也兜底过。每日版本按最后有效修订归类。系统、入口、方式可叠加筛选。导出保留筛选范围和演示标记。

### 升级归因

v2.29.0 起，首次来源和安装方式保持不变。升级日可附带 `upgrade`（升级方式）和 `upgrade_channel`（升级入口）。同日收到旧客户端的更高修订也保留已记录的升级。报表的 `summary.upgraded` 按区间内有升级记录的安装去重，`upgrades` 按最后一次升级的入口和方式拆分。顶部筛选与来源明细始终使用原始安装维度。一个安装在不同日期新装和升级，可能同时计入两个数字。没有升级记录不能推断该安装从未升级。

从 2.29 升级时，先在已有 0001 至 0005 的数据库应用 0006_quality.sql，再发布服务与插件。旧数据的异常类型、恢复标记和首次使用间隔保持空值。quality.usable 仅表示同日有普通提交和正常中文启动，无法证明每条回复都是中文。恢复按安装日计，仅以有原因记录的异常安装日为分母。

GenUI 0.21 起的 distribution 以区间内的安装标识去重，多种来源单列。entry.script 和 version.upgrade 为独立标记。GitHub 汇总接口的 npm 字段单独读取 npm 公开的 UTC 逐日下载数据，使用固定包名且不发送凭据。多次安装、自动构建等都可能产生下载，不代表用户人数，也不能推断市场入口。

从 2.26 升级时，先对已有数据库应用 `0003_upgrades.sql`，再发布 Worker 和静态页面，最后发布客户端。迁移只增加两列，原有记录保留空值，不回填来源。验证历史安装数、会话数及筛选结果后再上线插件。

## 部署到自己的 Cloudflare 账户

使用支持限流绑定的 Wrangler 4.36 或以上版本。生产与测试分开创建 D1、Worker 和密钥。先部署一个无密钥的实例，两个接口在完成配置前均拒绝服务。仅允许将 `public/` 当作静态目录。不要发布数据库、测试数据、源文件或本地配置。

```bash
cd analytics
cp wrangler.jsonc wrangler.local.jsonc
npx wrangler@4 login
npx wrangler@4 d1 create cczh-usage
# 在 wrangler.local.jsonc 填入上一步返回的 database_id
# 检查 Worker 名称和限流 namespace_id 在自己的账户中没有冲突
npx wrangler@4 d1 migrations apply cczh-usage --remote --config wrangler.local.jsonc
npx wrangler@4 deploy --config wrangler.local.jsonc
npx wrangler@4 secret put ID_SECRET --config wrangler.local.jsonc
```

ID_SECRET 应使用密码管理器生成的独立随机密钥，建议 32 随机字节的十六进制表示。它只用于统计安装标识，变更会切断安装历史。管理密码和管理密钥与它相互独立。

### 首次设置或更换管理员密码

在 `analytics/` 目录用 Bash 执行。先应用数据库迁移，已有后台需包含 `0004_admin.sql` 和 `0005_genui.sql`。用密码管理器生成独立的强密码。设置工具只从标准输入读取密码，生成独立随机管理密钥和密码校验值，临时文件应在操作结束后立即清理。下列步骤更换密码并让所有已有登录失效，不修改统计密钥。更新已有服务时保留已配置的变量。

```bash
(
  set -eu
  umask 077
  tmpdir="$(mktemp -d)"
  trap 'rm -f "$tmpdir/auth/login.sql" "$tmpdir/auth/secret.json"; rmdir "$tmpdir/auth" "$tmpdir" 2>/dev/null || true' EXIT
  read -rs -p '新管理密码 ' password
  printf '\n'
  printf '%s' "$password" | node prepare-login.mjs "$tmpdir/auth"
  unset password
  npx wrangler@4 d1 execute cczh-usage --remote --config wrangler.local.jsonc --file "$tmpdir/auth/login.sql"
  npx wrangler@4 deploy --config wrangler.local.jsonc --keep-vars --secrets-file "$tmpdir/auth/secret.json"
)
```

管理员在同一浏览器登录后，刷新或重新打开会自动恢复。会话有效期 90 天，访问时按天续期。退出登录立即撤销当前浏览器的会话，共用电脑请在离开前退出。连续 5 次密码错误后暂停新登录 15 分钟，已登录的会话和上报接口仍可使用。

服务仅支持单个管理员。Worker 的 ADMIN_TOKEN 作为随机密钥用于校验密码和会话，不能用于直接访问报表。D1 只保存密码校验值、登录限次状态、随机会话凭证的摘要和到期时间。生产站点使用 HTTPS，关闭旧版本预览网址。不要把密码、密钥、会话凭证或 GitHub 令牌写入插件。

可选 GitHub 集成默认关闭。在本地设 `GITHUB_ENABLED=1` 或在 Wrangler 私有副本设置 `"vars":{"GITHUB_ENABLED":"1"}` 并重新部署。打开 GitHub 页面时服务器按需请求固定仓库的公开元数据和发布附件。只有 Traffic 需要 `GH_TRAFFIC_TOKEN`，用 `wrangler secret put` 单独设置，只给目标仓库 Administration 读取权限。未配置或无权的项目显示不可用。令牌仅送往固定的 GitHub Traffic 路径，拒绝重定向。GitHub 的 UTC 日与插件的北京时间日分开呈现。仓库数据不写入安装表。

公开的 Star、Fork 和发布附件汇总单独存入 D1 的 `github_public` 表。页面在 15 分钟内复用最近一次成功的结果，点击「刷新」会重新请求 GitHub。请求失败时显示上次快照的时间，尚无快照时显示不可用。Traffic 单独按需查询，不写入缓存。即使还没有任何插件上报，也能查看 GitHub 数据。

## 接收与运维

- `POST /v1/days` 接收不超过 1024 字节的 UTF-8 JSON，需要 Content-Length。只允许 v1 字段，检查 UUID v4、枚举、版本、日期、计数范围和状态组合。拒绝未来日期和早于前三天的记录。写入前用 HMAC-SHA256 转换安装 ID，数据库不保存原始 ID、提示词、原始会话、路径或 IP。
- 每个安装每天只保留最新有效汇总。重复、旧修订或回退返回 204 且不累加，维度冲突及重复里程碑返回 409。调用者失败时可用相同版本重试。字段定义见 `src/events.mjs`。只在服务器处理聚合，管理 API 不返回标识。
- 同源 `POST /api/login` 提交包含 `password` 字段的 JSON，成功后由服务端设置 HttpOnly、Secure、SameSite=Strict 的会话 Cookie。`POST /api/logout` 撤销当前会话。浏览器脚本不存储密码或会话凭证。
- `GET /api/report?days=30&end=YYYY-MM-DD&channel=web` 和 `GET /api/github` 均要求有效会话，响应禁止缓存。首个接口另支持 os、method。Worker 每日北京时间 00:20 删除超出 90 个自然日的明细。另行核实提供商的连接日志、备份和恢复窗口。
- 写入端面向公开客户端，任何人都能模拟请求。限流绑定以网络出口地址临时限流，每个路径和接入点每分钟约 120 次，共享出口可能误伤。限流无法证明请求真实性。不要据此自动结算。出现异常时先关闭采集入口、保留管理员读取能力并检查时间分布和写入量。
- 费用取决于每日写入和索引更新、报表扫描、请求次数和数据库体积。举例按 1000 个参与安装每天各 3 次变化算，约 3000 次写请求、最多 1000 条新增日记录。30 天约 9 万次请求和 3 万条记录，尚未包含索引、重试、查询、未活跃安装与异常流量。上线前用小流量核对控制台用量并设预算告警。
- 发版前先用隔离配置验证一次新装、重复提交和退出。确认数据只到自有服务、密钥不会进前端、后台刷新正常、日志策略与公开说明一致，再在插件的 `usage-service.json` 填入 HTTPS 源地址。保持安装提示、退出方式与接收地址一致。停止服务时先撤下默认地址，再禁用接收接口。已启用的安装会保留旧地址，不随默认值改变。

参考 [Workers 限流](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)、[D1](https://developers.cloudflare.com/d1/)、[GitHub Traffic](https://docs.github.com/en/rest/metrics/traffic)。
