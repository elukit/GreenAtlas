# ---------------------------------------------------------------------------
# SMVDU Green Atlas - Windows desktop build script (x64, x86, ARM64)
#
# Usage (from the ga-app folder, in PowerShell):
#   .\build-windows.ps1              # x64 only (fast)
#   .\build-windows.ps1 all          # x64 + x86 (32-bit) + ARM64
#
# Requirements: Node.js 20+, Rust (MSVC toolchain), Visual Studio Build Tools
# with the "Desktop development with C++" workload. For the 32-bit and ARM64
# targets also install those toolchains:
#   rustup target add i686-pc-windows-msvc aarch64-pc-windows-msvc
# ---------------------------------------------------------------------------
$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

$mode = if ($args.Count -gt 0) { $args[0] } else { 'x64' }

if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
    throw 'Rust/cargo not found. Install from https://rustup.rs first.'
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw 'Node.js/npm not found. Install Node 20+ first.'
}
if (-not (Test-Path 'node_modules')) {
    npm ci
}

# Signed releases set TAURI_SIGNING_PRIVATE_KEY so updater artifacts (.sig + latest.json)
# are produced. Local builds without a key use tauri.unsigned.json, which disables
# createUpdaterArtifacts so the bundle step does not fail looking for a private key.
$unsignedArgs = @()
if (-not $env:TAURI_SIGNING_PRIVATE_KEY) {
    Write-Host 'TAURI_SIGNING_PRIVATE_KEY not set - building without updater artifacts.'
    $unsignedArgs = @('--config', 'src-tauri/tauri.unsigned.json')
}

function Build-Target {
    param([string]$Target, [string]$Bundles)

    if ($Target) {
        rustup target add $Target | Out-Null
        Write-Host "==> Building $Target ($Bundles)"
        npm run tauri build -- --target $Target --bundles $Bundles @unsignedArgs
    } else {
        Write-Host "==> Building host x64 ($Bundles)"
        npm run tauri build -- --bundles $Bundles @unsignedArgs
    }
}

Build-Target -Target '' -Bundles 'nsis,msi'

if ($mode -eq 'all') {
    Build-Target -Target 'i686-pc-windows-msvc' -Bundles 'nsis,msi'
    Build-Target -Target 'aarch64-pc-windows-msvc' -Bundles 'nsis'
}

Write-Host ''
Write-Host 'Build finished. Installers:'
Get-ChildItem -Path 'src-tauri\target' -Recurse -Include *.exe, *.msi -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -like '*\bundle\*' } |
    ForEach-Object { Write-Host ("  " + $_.FullName) }
