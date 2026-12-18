#!/usr/bin/env pwsh
# claude-code-zh-cn Windows 卸载脚本 (PowerShell)
# 精准移除插件注入的设置，保留用户其他配置
# 移植自 uninstall.sh — 适配 Windows 原生环境

param(
    [switch]$SkipBanner = $false
)

$ErrorActionPreference = "Stop"

$SettingsFile = "$env:USERPROFILE\.claude\settings.json"
$PluginDst = if ($env:CLAUDE_PLUGIN_ROOT) {
    $env:CLAUDE_PLUGIN_ROOT
} else {
    "$env:USERPROFILE\.claude\plugins\claude-code-zh-cn"
}
$LauncherBinDir = if ($env:ZH_CN_LAUNCHER_BIN_DIR) {
    $env:ZH_CN_LAUNCHER_BIN_DIR
} else {
    "$env:USERPROFILE\.claude\bin"
}
$LauncherFile = "$LauncherBinDir\claude.cmd"
$LauncherPs1File = "$LauncherBinDir\claude.ps1"
$OfficialPluginId = "cc-zh-cn@claude-code-zh-cn"
$OfficialMarketplaceName = "claude-code-zh-cn"

if (-not $SkipBanner) {
    Write-Host ""
    Write-Host "=== Claude Code 中文本地化插件 卸载 ===" -ForegroundColor Blue
    Write-Host ""
}

function Remove-LauncherFile {
    param([string]$Target)
    if (-not (Test-Path $Target)) { return $false }

    $content = ""
    try {
        $content = [System.IO.File]::ReadAllText($Target, [System.Text.Encoding]::UTF8)
    } catch {}

    if ($content -match "claude-code-zh-cn") {
        Remove-Item $Target -Force -ErrorAction SilentlyContinue
        return $true
    }

    if (-not $SkipBanner) {
        Write-Host "检测到自定义 launcher，未自动删除：$Target" -ForegroundColor Yellow
    }
    return $false
}

# 1. 移除 launcher
$removedLauncher = $false
if (Remove-LauncherFile $LauncherFile) {
    $removedLauncher = $true
}
if (Remove-LauncherFile $LauncherPs1File) {
    $removedLauncher = $true
}
if ($removedLauncher -and (Test-Path "$LauncherBinDir/resolve-runtime.js")) { Remove-Item "$LauncherBinDir/resolve-runtime.js" -Force }
# 清理空目录
if (Test-Path $LauncherBinDir) {
    $remaining = Get-ChildItem $LauncherBinDir -ErrorAction SilentlyContinue
    if (-not $remaining) {
        Remove-Item $LauncherBinDir -Force -ErrorAction SilentlyContinue
    }
}
if ($removedLauncher) {
    Write-Host "已移除 launcher" -ForegroundColor Green
}

# 2. 从用户 PATH 中移除 launcher 目录
$currentUserPath = [Environment]::GetEnvironmentVariable("PATH", "User")
if ((-not (Test-Path $LauncherBinDir)) -and $currentUserPath -like "*$LauncherBinDir*") {
    $newPath = ($currentUserPath -split ';' | Where-Object {
        $_ -ne $LauncherBinDir -and $_ -ne "$LauncherBinDir\"
    }) -join ';'
    [Environment]::SetEnvironmentVariable("PATH", $newPath, "User")
    Write-Host "已从用户 PATH 移除 launcher 目录" -ForegroundColor Green
}

function Find-RealClaudeForPlugin {
    if ($env:ZH_CN_REAL_CLAUDE -and (Get-Command $env:ZH_CN_REAL_CLAUDE -ErrorAction SilentlyContinue)) {
        return $env:ZH_CN_REAL_CLAUDE
    }

    $oldPath = $env:PATH
    try {
        $env:PATH = ($env:PATH -split ';' | Where-Object { $_ -ne $LauncherBinDir }) -join ';'
        $found = Get-Command claude -ErrorAction SilentlyContinue
        if ($found) { return $found.Source }
        return $null
    } finally {
        $env:PATH = $oldPath
    }
}

function Test-OfficialRegistrationAbsent {
    param([string]$ClaudeCli)
    if (-not $ClaudeCli) { return $false }

    try {
        $marketplaceOutput = & $ClaudeCli plugin marketplace list --json 2>$null
        if ($LASTEXITCODE -ne 0) { return $false }
        $pluginOutput = & $ClaudeCli plugin list --json 2>$null
        if ($LASTEXITCODE -ne 0) { return $false }

        $marketplaces = @(($marketplaceOutput -join "`n") | ConvertFrom-Json)
        $plugins = @(($pluginOutput -join "`n") | ConvertFrom-Json)
        foreach ($marketplace in $marketplaces) {
            if ($marketplace -and [string]$marketplace.name -eq $OfficialMarketplaceName) { return $false }
        }
        foreach ($plugin in $plugins) {
            if ($plugin -and [string]$plugin.id -in @($OfficialPluginId, "claude-code-zh-cn@claude-code-zh-cn") -and [string]$plugin.scope -eq "user") { return $false }
        }
        return $true
    } catch {
        return $false
    }
}

function Remove-OfficialPluginRegistration {
    $claudeCli = Find-RealClaudeForPlugin
    if (-not $claudeCli) { return }

    try { & $claudeCli plugin uninstall "claude-code-zh-cn@claude-code-zh-cn" --scope user *> $null } catch {}
    try { & $claudeCli plugin uninstall $OfficialPluginId --scope user *> $null } catch {}
    try { & $claudeCli plugin marketplace remove --scope user $OfficialMarketplaceName *> $null } catch {}

    if (Test-OfficialRegistrationAbsent $claudeCli) {
        Write-Host "官方插件注册已移除并验证" -ForegroundColor Green
    } else {
        Write-Host "官方插件 CLI 卸载未能完整验证；将继续精确清理本插件设置，不影响其他插件。" -ForegroundColor Yellow
    }
}

Remove-OfficialPluginRegistration

# 3. 从 settings.json 精准移除插件注入的设置项
if (Test-Path $SettingsFile) {
    if (Get-Command node -ErrorAction SilentlyContinue) {
        $env:ZH_CN_SETTINGS = $SettingsFile
        $env:ZH_CN_PLUGIN_DST = $PluginDst
        node -e @"
const fs=require('fs');
const settingsFile=process.env.ZH_CN_SETTINGS;
const pluginRoot=process.env.ZH_CN_PLUGIN_DST||'';

function isObject(value){
  return value&&typeof value==='object'&&!Array.isArray(value);
}

function readSettings(file){
  const raw=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
  return raw.trim()?JSON.parse(raw):{};
}

function normalizePath(value){
  return String(value||'').replace(/\\/g,'/').replace(/\/+$/,'');
}

const pluginRootNormalized=normalizePath(pluginRoot);
let settings=readSettings(settingsFile);
if(!isObject(settings)) settings={};
const legacyLocalRegistrationPresent=
  (isObject(settings.enabledPlugins)&&Object.prototype.hasOwnProperty.call(settings.enabledPlugins,'claude-code-zh-cn@local-zh-cn'))||
  (isObject(settings.extraKnownMarketplaces)&&Object.prototype.hasOwnProperty.call(settings.extraKnownMarketplaces,'local-zh-cn'));

let changed=false;
for(const k of ['language','spinnerTipsEnabled','spinnerTipsOverride','spinnerVerbs']){
  if(Object.prototype.hasOwnProperty.call(settings,k)){
    delete settings[k];
    changed=true;
  }
}

if(isObject(settings.enabledPlugins)){
  for(const pluginId of ['cc-zh-cn@claude-code-zh-cn', 'claude-code-zh-cn@claude-code-zh-cn','claude-code-zh-cn@local-zh-cn']){
    if(Object.prototype.hasOwnProperty.call(settings.enabledPlugins,pluginId)){
      delete settings.enabledPlugins[pluginId];
      changed=true;
    }
  }
  if(Object.keys(settings.enabledPlugins).length===0) delete settings.enabledPlugins;
}

if(isObject(settings.extraKnownMarketplaces)){
  for(const marketplaceName of ['claude-code-zh-cn','local-zh-cn']){
    if(Object.prototype.hasOwnProperty.call(settings.extraKnownMarketplaces,marketplaceName)){
      delete settings.extraKnownMarketplaces[marketplaceName];
      changed=true;
    }
  }
  if(Object.keys(settings.extraKnownMarketplaces).length===0) delete settings.extraKnownMarketplaces;
}

function hookBelongsToPlugin(hook){
  if(!isObject(hook)) return false;
  const normalized=normalizePath(hook.command);
  const args=Array.isArray(hook.args)?hook.args:[];
  const knownHookSuffixes=[
    '/hooks/session-start',
    '/hooks/notification',
    '/hooks/user-prompt-submit',
    '/hooks/session-start.js',
    '/hooks/notification.js',
    '/hooks/user-prompt-submit.js',
    '/hooks/session-start.cmd',
    '/hooks/notification.cmd',
    '/hooks/session-start.ps1',
    '/hooks/notification.ps1',
    '/hooks-handlers/session-start.js',
    '/hooks-handlers/notification.js'
  ];
  if(normalized.indexOf('ZH_CN_STANDALONE_HOOK=1')!==-1) return true;
  if((normalized==='node'||normalized.endsWith('/node')||normalized.endsWith('/node.exe'))&&args.indexOf('--standalone')!==-1){
    const script=normalizePath(args[0]);
    if(pluginRootNormalized&&knownHookSuffixes.some(function(suffix){return script===pluginRootNormalized+suffix})) return true;
  }
  if(legacyLocalRegistrationPresent&&normalized.indexOf('CLAUDE_PLUGIN_ROOT')!==-1&&knownHookSuffixes.some(function(suffix){return normalized.indexOf(suffix)!==-1})) return true;
  if(pluginRootNormalized&&knownHookSuffixes.some(function(suffix){return normalized.indexOf(pluginRootNormalized+suffix)!==-1})) return true;
  return normalized.indexOf('/local-zh-cn/')!==-1&&knownHookSuffixes.some(function(suffix){return normalized.indexOf(suffix)!==-1});
}

function cleanHookEntry(entry){
  if(!isObject(entry)||!Array.isArray(entry.hooks)){
    return {entry:entry,changed:false,keep:true};
  }

  const hooks=entry.hooks.filter(function(hook){return !hookBelongsToPlugin(hook)});
  if(hooks.length===entry.hooks.length){
    return {entry:entry,changed:false,keep:true};
  }
  if(hooks.length===0){
    return {changed:true,keep:false};
  }
  return {entry:Object.assign({},entry,{hooks:hooks}),changed:true,keep:true};
}

if(isObject(settings.hooks)){
  for(const eventName of Object.keys(settings.hooks)){
    const entries=settings.hooks[eventName];
    if(!Array.isArray(entries)) continue;
    const nextEntries=[];
    let eventChanged=false;
    for(const entry of entries){
      const result=cleanHookEntry(entry);
      if(result.changed) eventChanged=true;
      if(result.keep) nextEntries.push(result.entry);
    }
    if(eventChanged){
      changed=true;
      if(nextEntries.length>0) settings.hooks[eventName]=nextEntries;
      else delete settings.hooks[eventName];
    }
  }
  if(Object.keys(settings.hooks).length===0){
    delete settings.hooks;
    changed=true;
  }
}

if(changed) fs.writeFileSync(settingsFile,JSON.stringify(settings,null,2)+'\n');
"@
        Remove-Item Env:\ZH_CN_SETTINGS -ErrorAction SilentlyContinue
        Remove-Item Env:\ZH_CN_PLUGIN_DST -ErrorAction SilentlyContinue
        Write-Host "已从 settings.json 移除中文设置（保留其他配置）" -ForegroundColor Green
    } elseif (Get-Command jq -ErrorAction SilentlyContinue) {
        $tempFile = "$SettingsFile.tmp"
        $jqFilter = @'
def normalize_path:
  tostring | gsub("\\\\"; "/") | sub("/+$"; "");

def plugin_hook($legacyLocalRegistration):
  if type != "object" then false
  else
    ((.command? // "") | normalize_path) as $command |
    (.args? // []) as $args |
    ($pluginRoot | normalize_path) as $root |
    (($args[0]? // "") | normalize_path) as $script |
    (($command | contains("ZH_CN_STANDALONE_HOOK=1")) or
    ((($command == "node") or ($command | endswith("/node")) or ($command | endswith("/node.exe"))) and
      ($args | type) == "array" and ($args | index("--standalone")) != null and ($root | length) > 0 and
      (($script == ($root + "/hooks/session-start.js")) or ($script == ($root + "/hooks/notification.js")) or ($script == ($root + "/hooks/user-prompt-submit.js")))) or
    ($legacyLocalRegistration and ($command | contains("CLAUDE_PLUGIN_ROOT")) and
      (($command | contains("/hooks/session-start")) or ($command | contains("/hooks/notification")) or ($command | contains("/hooks/user-prompt-submit")))) or
    (($root | length) > 0 and
      (($command | contains($root + "/hooks/session-start")) or
       ($command | contains($root + "/hooks/notification")) or
       ($command | contains($root + "/hooks/user-prompt-submit")) or
       ($command | contains($root + "/hooks-handlers/session-start.js")) or
       ($command | contains($root + "/hooks-handlers/notification.js")))) or
    (($command | contains("/local-zh-cn/")) and
      (($command | contains("/hooks/session-start")) or
       ($command | contains("/hooks/notification")) or
       ($command | contains("/hooks/user-prompt-submit")) or
       ($command | contains("/hooks-handlers/session-start.js")) or
       ($command | contains("/hooks-handlers/notification.js")))))
  end;

def clean_hook_entry($legacyLocalRegistration):
  if type == "object" and (.hooks | type) == "array" then
    (.hooks |= map(select((plugin_hook($legacyLocalRegistration) | not))))
    | select((.hooks | length) > 0)
  else
    .
  end;

(((.enabledPlugins | type) == "object" and (.enabledPlugins | has("claude-code-zh-cn@local-zh-cn"))) or
 ((.extraKnownMarketplaces | type) == "object" and (.extraKnownMarketplaces | has("local-zh-cn")))) as $legacyLocalRegistration
| del(.language, .spinnerTipsEnabled, .spinnerTipsOverride, .spinnerVerbs)
| if (.enabledPlugins | type) == "object" then
    .enabledPlugins |= del(."cc-zh-cn@claude-code-zh-cn", ."claude-code-zh-cn@claude-code-zh-cn", ."claude-code-zh-cn@local-zh-cn")
    | if (.enabledPlugins | length) == 0 then del(.enabledPlugins) else . end
  else . end
| if (.extraKnownMarketplaces | type) == "object" then
    .extraKnownMarketplaces |= del(."claude-code-zh-cn", ."local-zh-cn")
    | if (.extraKnownMarketplaces | length) == 0 then del(.extraKnownMarketplaces) else . end
  else . end
| if (.hooks | type) == "object" then
    .hooks |= with_entries(
      if (.value | type) == "array" then
        (.value | map(clean_hook_entry($legacyLocalRegistration))) as $next |
        if ($next == .value) then .
        elif ($next | length) > 0 then .value = $next
        else empty
        end
      else .
      end
    )
    | if (.hooks | length) == 0 then del(.hooks) else . end
  else . end
'@
        jq --arg pluginRoot $PluginDst $jqFilter $SettingsFile | Out-File -FilePath $tempFile -Encoding utf8 -NoNewline
        Move-Item $tempFile $SettingsFile -Force
        Write-Host "已从 settings.json 移除中文设置（保留其他配置）" -ForegroundColor Green
    } else {
        Write-Host "请手动编辑 $SettingsFile 移除以下字段：" -ForegroundColor Yellow
        Write-Host "  - language"
        Write-Host "  - spinnerTipsEnabled"
        Write-Host "  - spinnerTipsOverride"
        Write-Host "  - spinnerVerbs"
        Write-Host "  - 本插件写入的 hooks / enabledPlugins / extraKnownMarketplaces 项"
    }
}

# 4. 还原 cli.js（从备份恢复）
$RESTORED = $false

# 试 npm 全局 claude
$claudeBin = (Get-Command claude -ErrorAction SilentlyContinue).Source
$nativeHelper = Join-Path $PSScriptRoot "bun-binary-io.js"
$bytecodeHelper = Join-Path $PSScriptRoot "scripts\patch-bytecode.js"
$nativeRepairHelper = Join-Path $PSScriptRoot "scripts\native-repair.js"
if ($claudeBin -and (Test-Path $nativeHelper)) {
    $detected = ((node $nativeHelper detect $claudeBin 2>$null) | Out-String).Trim()
    if ($detected.StartsWith("native-bun:")) { $claudeBin = $detected.Substring(11) }
}
if ($claudeBin -and (Test-Path "${claudeBin}.zh-cn-backup")) {
    if (Test-Path -LiteralPath $nativeRepairHelper) {
        $restoreResult = (& node $nativeRepairHelper restore $claudeBin $PluginDst | Out-String).Trim() | ConvertFrom-Json
    } else {
        $restoreResult = (& node $bytecodeHelper restore $claudeBin | Out-String).Trim() | ConvertFrom-Json
    }
    if ($LASTEXITCODE -ne 0) { throw "原生程序还原失败；插件与备份已保留，请关闭 Claude Code 后重试。" }
    if ($restoreResult.restored) {
        Write-Host "已还原原生二进制" -ForegroundColor Green
    } elseif ($restoreResult.preservedCurrent) {
        Write-Host "Claude Code 已由上游更新；保留当前程序，不用旧备份覆盖" -ForegroundColor Yellow
    }
    $RESTORED = $true
}

if (-not $RESTORED) {
    $cliFile = ""
    try {
        $npmRoot = (npm root -g 2>$null).Trim()
        $cliFile = Join-Path $npmRoot "@anthropic-ai\claude-code\cli.js"
    } catch {}

    if (-not $cliFile -or -not (Test-Path $cliFile)) {
        if ($claudeBin) {
            $cliDir = Split-Path -Parent $claudeBin
            $cliFile = Join-Path $cliDir "..\lib\node_modules\@anthropic-ai\claude-code\cli.js"
            $cliFile = [System.IO.Path]::GetFullPath($cliFile)
        }
    }

    if ($cliFile -and (Test-Path "${cliFile}.zh-cn-backup")) {
        Copy-Item "${cliFile}.zh-cn-backup" $cliFile -Force
        Remove-Item "${cliFile}.zh-cn-backup" -Force
        Write-Host "已还原 cli.js" -ForegroundColor Green
    } elseif ($cliFile -and (Test-Path $cliFile)) {
        Write-Host "cli.js 没有备份文件，建议运行以下命令还原：" -ForegroundColor Yellow
        Write-Host "  npm install -g @anthropic-ai/claude-code"
    }
}

# 还原 skill/插件命令说明为英文（必须在移除插件目录前，否则 restore.js 已不存在）
if ((Test-Path "$PluginDst/skill-i18n/restore.js") -and (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "还原 skill/插件命令说明为英文..." -ForegroundColor Blue
    & node "$PluginDst/skill-i18n/restore.js" --all 2>$null | Out-Null
}

# 5. 仅移除本插件安装的用户 slash 命令，不碰同名的用户自定义命令。
$commandRoot = Join-Path $env:USERPROFILE ".claude\commands"
$ownedText = "This command is handled by the claude-code-zh-cn UserPromptSubmit hook"
foreach ($name in @("chinese", "english", "zh", "en")) {
    $commandFile = Join-Path $commandRoot ($name + ".md")
    if ((Test-Path -LiteralPath $commandFile) -and
        [System.IO.File]::ReadAllText($commandFile, [System.Text.Encoding]::UTF8).Contains($ownedText)) {
        Remove-Item -LiteralPath $commandFile -Force
    }
}

# 6. 移除插件目录
if ((Test-Path "$PluginDst\scripts\usage.js") -and (Get-Command node -ErrorAction SilentlyContinue)) {
    try { & node "$PluginDst\scripts\usage.js" uninstall 2>$null | Out-Null } catch {}
}
if (Test-Path $PluginDst) {
    Remove-Item -Recurse -Force $PluginDst
    Write-Host "已移除插件目录" -ForegroundColor Green
}

# 7. 清理 settings.json 备份
$backupPattern = "$env:USERPROFILE\.claude\settings.json.zh-cn-backup.*"
Get-ChildItem $backupPattern -ErrorAction SilentlyContinue | Remove-Item -Force
if ((Get-ChildItem $backupPattern -ErrorAction SilentlyContinue).Count -gt 0) {
    Write-Host "已清理 settings.json 备份" -ForegroundColor Green
}

if (-not $SkipBanner) {
    Write-Host ""
    Write-Host "=== 卸载完成！===" -ForegroundColor Green
    Write-Host "重启 Claude Code 即可恢复英文界面"
}
