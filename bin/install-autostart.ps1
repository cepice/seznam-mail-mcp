# Installs (or removes) a hidden Startup launcher for the Seznam Mail MCP server
# and its own OpenAI tunnel client. The launcher starts the MCP server first on
# 127.0.0.1:8767 and then the tunnel (variant B, separate tunnel).
# Usage:
#   powershell -ExecutionPolicy Bypass -File bin\install-autostart.ps1
#   powershell -ExecutionPolicy Bypass -File bin\install-autostart.ps1 -Uninstall
param(
  [switch]$Uninstall,
  [switch]$WithTunnel
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$startup = [Environment]::GetFolderPath('Startup')
$launcherShortcut = Join-Path $startup 'Seznam-Mail-ChatGPT.lnk'

if ($Uninstall) {
  if (Test-Path -LiteralPath $launcherShortcut) {
    Remove-Item -LiteralPath $launcherShortcut -Force
    Write-Host "Removed: $launcherShortcut"
  }
  Write-Host 'Autostart disabled.'
  exit 0
}

$vbs = Join-Path $project 'bin\start-stack.vbs'
if (-not (Test-Path -LiteralPath $vbs)) { throw "Missing $vbs" }

$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($launcherShortcut)
$sc.TargetPath = "$env:SystemRoot\System32\wscript.exe"
$sc.Arguments = '"' + $vbs + '"'
$sc.WorkingDirectory = $project
$sc.WindowStyle = 7
$sc.Description = 'Seznam Mail MCP server + OpenAI tunnel (hidden startup)'
$sc.Save()
Write-Host "Installed autostart launcher: $launcherShortcut"
Write-Host 'The MCP server listens on 127.0.0.1:8767 only; the tunnel is outbound-only.'
