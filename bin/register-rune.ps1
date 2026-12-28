# Registers the Seznam Mail MCP server in OpenCode / Rune (stdio).
param([switch]$Unregister)

$ErrorActionPreference = 'Stop'
$config = Join-Path $env:USERPROFILE '.config\opencode\opencode.json'
$project = Split-Path -Parent $PSScriptRoot
$entryName = 'seznam-mail'
$mailUser = 'karel@nemamweb.cz'
$passFile = Join-Path $env:USERPROFILE '.config\opencode\secrets\seznam-mail.key'

$raw = Get-Content -LiteralPath $config -Raw -Encoding UTF8
$json = $raw | ConvertFrom-Json
$backup = "$config.bak-before-$entryName"
if (-not (Test-Path -LiteralPath $backup)) { Copy-Item -LiteralPath $config -Destination $backup -Force }

if (-not $json.mcp) { $json | Add-Member -NotePropertyName mcp -NotePropertyValue ([pscustomobject]@{}) -Force }
if (-not $json.mcp.servers) { $json.mcp | Add-Member -NotePropertyName servers -NotePropertyValue ([pscustomobject]@{}) -Force }

if ($Unregister) {
  $json.mcp.servers.PSObject.Properties.Remove($entryName)
  Write-Host "Removed $entryName from $config"
} else {
  $command = @(
    (Get-Command node -ErrorAction Stop).Source,
    (Join-Path $project 'src\main.js'),
    '--stdio'
  )
  $json.mcp.servers | Add-Member -NotePropertyName $entryName -NotePropertyValue ([pscustomobject]@{
    type = 'local'
    command = $command
    cwd = $project
    enabled = $true
    environment = [pscustomobject]@{
      SEZNAM_MAIL_USER = $mailUser
      SEZNAM_MAIL_PASS_FILE = $passFile
    }
  }) -Force
  Write-Host "Registered $entryName in $config"
}

$out = $json | ConvertTo-Json -Depth 100
[System.IO.File]::WriteAllText($config, $out + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Backup: $backup"
