# Contributing

## 快速开始

1. Fork 或创建功能分支
2. 修改代码
3. 跑本地校验
4. 提交 PR

## 本地校验

提交 PR 前跑这一条：

```bash
bash scripts/preflight.sh
```

它串起来的是普通贡献者和 PR 应该跑的本地 preflight。普通贡献者不需要 GitHub CLI、tag 或 GitHub Release：

| 检查 | 本地命令覆盖 |
| --- | --- |
| shell / JavaScript 语法 | `bash -n`、`node --check` |
| payload/source guard | `node scripts/check-payload-sources.js --base origin/main` |
| PR auto-close guard | PR 描述使用 `Related to #123`，不要让 GitHub 在合并 PR 时自动关 issue |
| support-boundary | `node scripts/check-support-boundary.js` |
| 全量 tests | `node --test tests/*.test.js` |
| upstream compat | 支持矩阵生成器调用一次 `node scripts/verify-upstream-compat.js --json`，验证失败会终止预检 |
| translation sentinel | npm 拉取当前支持窗口最后一个版本，patch 后跑 `check-translation-sentinels.js` |
| support-matrix drift | 重新生成 `docs/support-matrix.md`，再跑 `git diff --exit-code` |

如果要对齐 GitHub PR 里的 base SHA：

```bash
bash scripts/preflight.sh --base <base-sha>
```

如果只是本地临时验证、没有 PR diff，可以跳过 payload/source guard：

```bash
bash scripts/preflight.sh --skip-payload-source
```

CI 也会显式传 `--skip-release-state`，兼容旧命令写法；release-state 本身默认就是跳过的：

```bash
bash scripts/preflight.sh --base <base-sha> --skip-release-state
```

每个 PR 都会执行分支保护要求的 `test`。CI 按改动范围选择检查。多种文件一起修改时，采用覆盖全部改动的检查范围。

| 改动范围 | 自动检查 |
| --- | --- |
| 仅官网、普通文档、根目录 Markdown 或许可证 | PR 描述、支持范围、文档统计、贡献指南、中文帮助样例、官网脚本和生成数据 |
| 仅统计后台或其测试 | 检查 PR 描述、后台脚本和数据库行为，跳过插件安装 |
| 测试文件或生成的支持矩阵 | 完整预检和两套 Windows 安装测试 |
| 等待动词、提示、插件命令说明或中文输出样式 | 上述预检和安装测试，另在三个平台分别验证当前支持的最高版本 |
| 会话报告、通知、使用统计、设置或原生验证脚本等常规改动 | 完整预检和安装测试，各平台验证原生基线中最早的版本和当前最高版本 |
| 追加原生支持版本及配套的翻译、版本号和文档 | 完整预检和安装测试，各平台验证原最高版本及全部新增版本。改动旧版本范围、依赖或检查规则时执行全量验证 |
| 补丁引擎、安装器、启动器、单独修改全局翻译表、CI 配置和未识别的路径 | 完整预检、Windows 安装测试、三平台全部原生基线和升级验证 |

在 `changes` 任务中可以查看本次选择的版本。混合改动会保留涉及的官网和统计后台检查。macOS 的原生基线从 `2.1.242` 开始。合并后不重复运行整套 CI，每周日北京时间 03:37 和手动运行 `CI` 时做全量回归，跳过仅适用于 PR 的文件对照。

每日上游检查只查询一次版本号，三个平台都已验证该版本时停止。手动运行 `Native Latest Candidate` 可强制复验。机器人从主分支新建适配 PR 后会对该单次提交触发范围检查。

## payload 文件维护

以下文件在根目录和 `plugin/` 下各保留一份，发布时必须保持一致：

- `patch-cli.sh`
- `patch-cli.js`
- `cli-translations.json`
- `bun-binary-io.js`
- `compute-patch-revision.sh`
- `scripts/patch-bytecode.js` → `plugin/scripts/patch-bytecode.js`

规则：

- 根目录文件是编辑源头，`plugin/` 下同名文件只是安装包 payload 镜像
- 不要单独手改 `plugin/cli-translations.json`、`plugin/patch-cli.js` 等镜像文件
- 要改翻译表，就改根目录 `cli-translations.json`
- 要改 patch 逻辑，就改根目录 `patch-cli.js` / `patch-cli.sh`
- 修改根目录源文件后，运行：

```bash
bash scripts/sync-payload.sh
```

CI 有两道检查：

- `scripts/check-payload-sources.js`：检查 PR 是否只改了 `plugin/` 镜像而没改源文件，或改了源文件但忘记同步镜像；失败时会列出不该手改的文件和应该改哪里
- `tests/plugin-payload.test.js`：检查根目录源文件和 `plugin/` 镜像内容完全一致

这两道检查只影响本地校验和 CI，不改变 `install.sh`、`plugin/hooks/session-start` 或用户现有安装流程。

## 原生安装流程验证

候选版本先运行 `scripts/verify-upstream-compat.js`，通过后更新支持清单。CI 对字节码版本额外传入 `--verify-install`，在隔离用户目录及官方程序副本上检查完整安装、诊断、重复安装和卸载；未进入 Linux 支持清单的版本不能用此步骤宣称安装成功。

## 发布状态校验

维护者发布闸门只在发布收尾时显式开启。版本还没打 tag / GitHub Release 的 PR 或发版准备分支，先跑普通 preflight，不要打开这个开关。

发布后用 full preflight 带上 release-state：

```bash
bash scripts/preflight.sh --release-state
```

也可以单独运行：

```bash
node scripts/verify-release-state.js --github-repo taekchef/claude-code-zh-cn
```

该检查会读取 `plugin/manifest.json` 和 `CHANGELOG.md` 顶部版本，确认两者一致，并确认同名 `vX.Y.Z` Git tag 与 GitHub Release 都存在。它依赖 GitHub CLI：

```bash
gh release view vX.Y.Z --json tagName,url
```

输出中的 `MISSING` 表示对应 tag/release 确实缺失；`ERROR` 表示 GitHub CLI、网络或权限导致状态无法确认，需要修复环境后重跑。

如果当前目录无法自动推断 GitHub 仓库，可以显式指定：

```bash
node scripts/verify-release-state.js --github-repo taekchef/claude-code-zh-cn
```

## 翻译数据规则

- `verbs/zh-CN.json` 是 spinner verbs 的唯一数据源
- `tips/zh-CN.json` 是 spinner tips 的唯一数据源
- `settings-overlay.json` 不重复存储 verbs / tips 的实际内容

改动这三个文件后，运行：

```bash
node scripts/verify-settings-sources.js
```

## 支持矩阵

- `npm` 安装：稳定支持
- `macOS 官方安装器`：实验性支持
- `Linux x64 glibc 原生二进制`：实验性支持已验证的 `2.1.220`、`2.1.242`、`2.1.252`、`2.1.260`、`2.1.263`；完整版本清单以[支持矩阵](./docs/support-matrix.md)为准
- `Linux ARM64 / musl / 其他原生形态`：暂不支持 CLI Patch
