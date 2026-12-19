#!/usr/bin/env node

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const repoRoot = path.resolve(__dirname, "..");
const configPath = path.join(__dirname, "upstream-compat.config.json");
const compatScriptPath = path.join(__dirname, "verify-upstream-compat.js");
const outputPath = path.join(repoRoot, "docs", "support-matrix.md");

function loadJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function runCompatMatrix() {
  const args = [compatScriptPath, "--json"];
  if (process.argv[2] === "--packages-dir" && process.argv[3]) args.push("--packages-dir", process.argv[3]);
  return JSON.parse(
    execFileSync("node", args, {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    })
  );
}

function renderRange(entry) {
  if (!entry || entry.unsupported) return "-";
  if (entry.floor && entry.ceiling) {
    const excluded = Array.isArray(entry.excluded) && entry.excluded.length > 0
      ? ` (不含未纳入本轮支持的 ${entry.excluded.join(", ")})`
      : "";
    return `${entry.floor} - ${entry.ceiling}${excluded}`;
  }
  return entry.floor || entry.ceiling || "-";
}

function renderRepresentativeStatus(representatives, resultMap) {
  if (!Array.isArray(representatives) || representatives.length === 0) {
    return "-";
  }

  return representatives
    .map((version) => {
      const result = resultMap.get(version);
      const symbol = result ? (result.status === "pass" ? "PASS" : "FAIL") : "N/A";
      return `${version} ${symbol}`;
    })
    .join(" · ");
}

function renderResidue(result) {
  if (!result || !result.residue || result.residue.length === 0) {
    return "-";
  }

  return result.residue.map((entry) => `${entry.kind}:${entry.id}`).join(", ");
}

function renderResult(status) {
  if (status === "pass") return "PASS";
  if (status === "fail") return "FAIL";
  if (status === "skip") return "SKIP";
  return status || "-";
}

function renderRuntime(result) {
  if (!result?.nativeVerification) return "-";
  const versionOutput = result.nativeVerification.versionOutput
    ? `, ${result.nativeVerification.versionOutput}`
    : "";
  return `${result.nativeVerification.detect || result.kind || "native"} ${result.nativeVerification.repack || "checked"}${versionOutput}`;
}

function renderDisplayAudit(result) {
  const audit = result?.displayAudit;
  if (!audit) return "-";
  if (audit.status === "pass") {
    return `PASS (${audit.commandCount} surfaces)`;
  }
  if (audit.status === "fail") {
    return `FAIL (${audit.issueCount} issues / ${audit.commandCount} surfaces)`;
  }
  return renderResult(audit.status);
}

function renderCoverageForChannel(tier, verification) {
  if (tier === "stable") return "完整链路已验证";
  if (tier === "experimental" && /display/i.test(verification || "")) return "native + 显示审计已验证";
  if (tier === "experimental") return "实验验证中";
  return "不承诺完整汉化";
}

function renderAction(tier, notes) {
  if (tier === "stable") return "完整证据";
  if (tier === "experimental") return "新版可本机自检";
  if (/不支持|unsupported|跳过/.test(notes || "")) return "仅 Layer 1~3";
  return "按备注降级";
}

function buildMarkdown(config, compat) {
  const resultMap = new Map(compat.results.map((entry) => [entry.version, entry]));
  const npmStable = config.support?.npm?.stable || {};
  const macosInstaller = config.support?.macosOfficialInstaller || {};
  const macosExperimental = macosInstaller.experimental || {};
  const macosNativeExperimental = config.support?.macosNativeExperimental || null;
  const macosTier = macosInstaller.unsupported ? "unsupported" : "experimental";
  const macosWindow = macosInstaller.unsupported ? macosInstaller : macosExperimental;
  const macosVerification = macosInstaller.unsupported
    ? "-"
    : macosExperimental.verification ||
      renderRepresentativeStatus(macosExperimental.representatives, resultMap);
  const linuxUnsupported = config.support?.linuxOfficialInstaller || {};
  const linuxNativeExperimental = config.support?.linuxNativeExperimental || null;
  const windowsNpm = config.support?.windowsNpmPowerShell || {};
  const windowsNpmStable = windowsNpm.stable || {};
  const windowsNpmTier = windowsNpm.unsupported ? "unsupported" : "stable";
  const windowsNpmWindow = windowsNpm.unsupported ? windowsNpm : windowsNpmStable;
  const windowsNativeUnsupported = config.support?.windowsNativeExe || {};
  const windowsNativeExperimental = config.support?.windowsNativeExperimental || null;
  const lines = [
    "# Support Matrix",
    "",
    "> Generated from `scripts/upstream-compat.config.json` + `node scripts/verify-upstream-compat.js --json`.",
    "",
    "## Quick Decision",
    "",
    "| 安装方式 | 版本范围 | 状态 | 汉化效果 | 建议 |",
    "| --- | --- | --- | --- | --- |",
    `| npm global install | ${renderRange(npmStable)} | stable | ${renderCoverageForChannel(
      "stable"
    )} | ${renderAction("stable", npmStable.notes)} |`,
    `| macOS official installer | ${renderRange(macosWindow)} | ${macosTier} | ${renderCoverageForChannel(
      macosTier,
      macosVerification
    )} | ${renderAction(macosTier, macosWindow.notes)} |`,
    ...(macosNativeExperimental && macosNativeExperimental.unsupported !== true
      ? [
          `| macOS native binary | ${renderRange(
            macosNativeExperimental
          )} | experimental | ${renderCoverageForChannel(
            "experimental",
            macosNativeExperimental.verification
          )} | ${renderAction("experimental", macosNativeExperimental.notes)} |`,
        ]
      : []),
    `| Linux official installer (other shapes) | ${renderRange(linuxUnsupported)} | unsupported | ${renderCoverageForChannel(
      "unsupported"
    )} | ${renderAction("unsupported", linuxUnsupported.notes)} |`,
    ...(linuxNativeExperimental && linuxNativeExperimental.unsupported !== true
      ? [
          `| Linux native binary (x64 glibc) | ${renderRange(
            linuxNativeExperimental
          )} | experimental | ${renderCoverageForChannel(
            "experimental",
            linuxNativeExperimental.verification
          )} | 仅发布已验证版本 |`,
        ]
      : []),
    `| Windows / npm global install (PowerShell) | ${renderRange(
      windowsNpmWindow
    )} | ${windowsNpmTier} | ${renderCoverageForChannel(windowsNpmTier)} | ${renderAction(
      windowsNpmTier,
      windowsNpmWindow.notes
    )} |`,
    ...(windowsNativeExperimental && windowsNativeExperimental.unsupported !== true
      ? [
          `| Windows / native .exe | ${renderRange(
            windowsNativeExperimental
          )} | experimental | ${renderCoverageForChannel(
            "experimental",
            windowsNativeExperimental.verification
          )} | ${renderAction("experimental", windowsNativeExperimental.notes)} |`,
        ]
      : [
          `| Windows / native .exe / latest | ${renderRange(
            windowsNativeUnsupported
          )} | unsupported | ${renderCoverageForChannel("unsupported")} | ${renderAction(
            "unsupported",
            windowsNativeUnsupported.notes
          )} |`,
        ]),
    "",
    "## Tier Definition",
    "",
    "- 验证等级只表示公开证据和翻译覆盖程度，不是运行门禁。",
    "- `stable`：代表版本段已通过 compat matrix，且 npm 路径具备启动前自修复。",
    "- `experimental`：已有 native 运行和显示面证据；更高可识别版本也会先本机自检，已知文案继续中文，未知文案保留英文（平台范围见下表）。",
    "- Linux x64 glibc 未收录版本也可启动前本机验证（provisional）；不支持 arm64、musl，不代表未来版本全量兼容。",
    "- `unsupported`：该平台或二进制格式不执行原生 Layer 4；正式插件的 Layer 1~3 继续可用。",
    "",
    "## Current Support",
    "",
    "| Channel | Tier | Version window | Representative verification | Notes |",
    "| --- | --- | --- | --- | --- |",
    `| npm global install | stable | ${renderRange(npmStable)} | ${renderRepresentativeStatus(
      npmStable.representatives,
      resultMap
    )} | ${npmStable.notes || "-"} |`,
    `| macOS official installer | ${macosTier} | ${renderRange(
      macosWindow
    )} | ${macosVerification} | ${macosWindow.notes || "-"} |`,
    ...(macosNativeExperimental && macosNativeExperimental.unsupported !== true
      ? [
          `| macOS native binary | experimental | ${renderRange(
            macosNativeExperimental
          )} | ${macosNativeExperimental.verification || renderRepresentativeStatus(
            macosNativeExperimental.representatives,
            resultMap
          )} | ${macosNativeExperimental.notes || "-"} |`,
        ]
      : []),
    `| Linux official installer (other shapes) | unsupported | ${renderRange(linuxUnsupported)} | - | ${linuxUnsupported.notes || "-"} |`,
    ...(linuxNativeExperimental && linuxNativeExperimental.unsupported !== true
      ? [
          `| Linux native binary (x64 glibc) | experimental | ${renderRange(
            linuxNativeExperimental
          )} | ${linuxNativeExperimental.verification || renderRepresentativeStatus(
            linuxNativeExperimental.representatives,
            resultMap
          )} | ${linuxNativeExperimental.notes || "-"} |`,
        ]
      : []),
    `| Windows / npm global install (PowerShell) | ${windowsNpmTier} | ${renderRange(
      windowsNpmWindow
    )} | - | ${windowsNpmWindow.notes || "-"} |`,
    ...(windowsNativeExperimental && windowsNativeExperimental.unsupported !== true
      ? [
          `| Windows / native .exe | experimental | ${renderRange(
            windowsNativeExperimental
          )} | ${windowsNativeExperimental.verification || renderRepresentativeStatus(
            windowsNativeExperimental.representatives,
            resultMap
          )} | ${windowsNativeExperimental.notes || "-"} |`,
        ]
      : [
          `| Windows / native .exe / latest | unsupported | ${renderRange(
            windowsNativeUnsupported
          )} | - | ${windowsNativeUnsupported.notes || "-"} |`,
        ]),
    "",
    "## Compatibility Matrix",
    "",
    "| Version | Package shape | Result | Runtime | 汉化显示审计 | Patch count | Residue |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...compat.results.map(
      (result) =>
        `| ${result.version} | ${result.kind || "-"} | ${renderResult(result.status)} | ${renderRuntime(
          result
        )} | ${renderDisplayAudit(result)} | ${result.patchCount} | ${renderResidue(result)} |`
    ),
    "",
    `Summary: ${compat.summary.pass} pass / ${compat.summary.fail} fail`,
    "",
  ];

  return `${lines.join("\n")}\n`;
}

function main() {
  const config = loadJson(configPath);
  // 只对照已发布的 npm 验证记录。手动重建矩阵时仍执行真实验证。
  const recorded = process.argv.includes("--recorded");
  const compat = recorded ? loadJson(path.join(__dirname, "legacy-compat.json")) : runCompatMatrix();
  if (recorded) {
    const versions = compat.results.map(result => result.version);
    if (config.baseline.includeLatestFromNpm || JSON.stringify(versions) !== JSON.stringify(config.baseline.versions)
        || compat.results.some(result => result.status !== "pass" || result.displayAudit?.status !== "pass")
        || compat.summary.pass !== versions.length || compat.summary.fail !== 0) {
      throw Error("旧版验证记录与支持清单不符，请重新运行旧版验证");
    }
  }
  const markdown = buildMarkdown(config, compat);

  if (process.argv.includes("--check")) {
    if (fs.readFileSync(outputPath, "utf8").replace(/\r\n/g, "\n") !== markdown) throw Error("支持矩阵与验证记录不一致");
    return;
  }
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, markdown);
  process.stdout.write(`${outputPath}\n`);
}

main();
