#!/usr/bin/env pwsh
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$PassThruArgs
)

$ErrorActionPreference = "SilentlyContinue"
$report = $null
$LauncherDir = Split-Path -Parent $PSCommandPath

$resolver = Join-Path $LauncherDir "resolve-runtime.js"
if (-not (Test-Path $resolver)) { $resolver = Join-Path $LauncherDir "../scripts/resolve-runtime.js" }
$pluginRoot = (& node $resolver | Out-String).Trim()
if ($pluginRoot -and $env:ZH_CN_LAUNCHER_DISPATCHED -ne "1" -and (Test-Path "$pluginRoot/bin/claude-launcher.ps1")) {
    $env:ZH_CN_LAUNCHER_DISPATCHED = "1"
    $env:ZH_CN_LAUNCHER_BIN_DIR = $LauncherDir
    & "$pluginRoot/bin/claude-launcher.ps1" @PassThruArgs
    exit $LASTEXITCODE
}
if ($env:ZH_CN_LAUNCHER_BIN_DIR) { $LauncherDir = $env:ZH_CN_LAUNCHER_BIN_DIR }
$oldPath = $env:PATH
try {
    $filtered = ($env:PATH -split ';' | Where-Object { $_ -ne $LauncherDir }) -join ';'
    $env:PATH = $filtered
    $realClaude = (Get-Command claude -ErrorAction SilentlyContinue).Source
} finally {
    $env:PATH = $oldPath
}

if (-not $realClaude) {
    Write-Error "[claude-code-zh-cn] real claude executable not found"
    exit 127
}

if ($pluginRoot -and (Test-Path "$pluginRoot/bun-binary-io.js")) {
    $detected = (& node "$pluginRoot/bun-binary-io.js" detect $realClaude | Out-String).Trim()
    if ($detected.StartsWith("native-bun:")) {
        $configRoot = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $env:USERPROFILE ".claude" }
        $stateRoot = Join-Path $configRoot "plugins/claude-code-zh-cn"
        $modeFile = Join-Path $stateRoot ".language-mode"
        if ((Test-Path $modeFile) -and ((Get-Content -LiteralPath $modeFile -Raw).Trim() -eq "en")) {
            if (Test-Path ($detected.Substring(11) + ".zh-cn-backup")) {
                & node "$pluginRoot/scripts/native-repair.js" restore $detected.Substring(11) $stateRoot | Out-Null
            }
        } elseif ($realClaude -like "*.exe" -and -not [Console]::IsOutputRedirected -and $PassThruArgs.Count -gt 0 -and
                  ($PassThruArgs[0] -in @("doctor", "remote-control") -or ($PassThruArgs[0] -eq "plugin" -and $PassThruArgs[1] -eq "validate") -or
                   ($PassThruArgs[0] -eq "agents" -and $PassThruArgs.Count -gt 1 -and -not [Console]::IsErrorRedirected)) -and
                  (Test-Path "$pluginRoot/scripts/terminal-report.js")) {
            $report = & node "$pluginRoot/scripts/terminal-report.js" select $detected.Substring(11) $stateRoot @PassThruArgs
            if ($LASTEXITCODE -ne 0) { $report = $null }
        } else {
            & node "$pluginRoot/scripts/native-repair.js" $detected.Substring(11) $stateRoot | Out-Null
        }
    }
}
$env:ZH_CN_REAL_CLAUDE = $realClaude
$env:PATH = $filtered
if ($report) {
    & node "$pluginRoot/scripts/terminal-report.js" $report $realClaude @PassThruArgs
    exit $LASTEXITCODE
}
& $realClaude @PassThruArgs
exit $LASTEXITCODE
