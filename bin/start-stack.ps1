# Starts the Seznam Mail MCP stack in the background (no console windows).
# 1) MCP server on http://127.0.0.1:8767/mcp (stdio is used by OpenCode, this HTTP copy is for the ChatGPT tunnel)
# 2) OpenAI Secure MCP Tunnel client for the separate "Seznam Mail" tunnel (variant B)
# Logs: ..\logs
$ErrorActionPreference = 'Continue'
$project = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $project 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir 'stack.log'
$mcpUrl = 'http://127.0.0.1:8767/mcp'
$healthUrl = 'http://127.0.0.1:8767/healthz'
$tunnelHealthPort = '8768'
$tunnelHealthUrl = 'http://127.0.0.1:8768/readyz'

function Write-Log([string]$Message) {
  Add-Content -LiteralPath $logFile -Value ('{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message)
}

function Test-Health([string]$Url) {
  try {
    $r = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 2
    return ($r.StatusCode -eq 200)
  } catch { return $false }
}

# --- MCP server (HTTP) ---
if (-not (Test-Health $healthUrl)) {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }
  if (Test-Path -LiteralPath $node) {
    $env:SEZNAM_MAIL_USER = [Environment]::GetEnvironmentVariable('SEZNAM_MAIL_USER', 'User')
    Start-Process -FilePath $node -ArgumentList ('"' + (Join-Path $project 'src\main.js') + '" --http') -WorkingDirectory $project -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'mcp.out.log') -RedirectStandardError (Join-Path $logDir 'mcp.err.log')
    Write-Log 'MCP server starting'
    $deadline = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $deadline -and -not (Test-Health $healthUrl)) { Start-Sleep -Milliseconds 500 }
  } else {
    Write-Log "node not found at $node"
  }
}
if (Test-Health $healthUrl) { Write-Log 'MCP server healthy on 127.0.0.1:8767' } else { Write-Log 'MCP server not reachable on 127.0.0.1:8767' }

# --- Tunnel client (variant B: separate tunnel) ---
$tunnelId = [Environment]::GetEnvironmentVariable('SEZNAM_TUNNEL_ID', 'User')
$apiKey = [Environment]::GetEnvironmentVariable('SEZNAM_TUNNEL_API_KEY', 'User')
$bin = [Environment]::GetEnvironmentVariable('SEZNAM_TUNNEL_CLIENT_BIN', 'User')
if (-not $bin) { $bin = Join-Path $env:LOCALAPPDATA 'seznam-mail-mcp\tunnel-client\tunnel-client.exe' }
if (-not $tunnelId -or -not $apiKey -or -not (Test-Path -LiteralPath $bin)) {
  Write-Log 'tunnel not configured (SEZNAM_TUNNEL_ID / SEZNAM_TUNNEL_API_KEY / tunnel-client); skipping'
  return
}
if (Test-Health $tunnelHealthUrl) {
  Write-Log 'tunnel client already running (127.0.0.1:8768 ready)'
} else {
  $env:SEZNAM_TUNNEL_API_KEY = $apiKey
  $argList = @(
    'run',
    '--mcp.server-url', $mcpUrl,
    '--control-plane.tunnel-id', $tunnelId,
    '--control-plane.api-key', 'env:SEZNAM_TUNNEL_API_KEY',
    '--health.listen-addr', ('127.0.0.1:' + $tunnelHealthPort)
  )
  Start-Process -FilePath $bin -ArgumentList $argList -WorkingDirectory $project -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'tunnel.out.log') -RedirectStandardError (Join-Path $logDir 'tunnel.err.log')
  Write-Log 'tunnel client starting'
}
