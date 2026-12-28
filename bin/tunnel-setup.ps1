# Downloads (or reuses) the OpenAI tunnel-client, then stores the separate "Seznam Mail"
# tunnel settings as user-scoped environment variables. Never prints the API key.
param(
  [switch]$SkipDownload,
  [switch]$NoPrompt,
  [string]$MailUser = 'karel@nemamweb.cz'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$toolsDir = Join-Path $env:LOCALAPPDATA 'seznam-mail-mcp'
$clientDir = Join-Path $toolsDir 'tunnel-client'
$assetPattern = '^tunnel-client-v[0-9.]+-windows-amd64\.zip$'

New-Item -ItemType Directory -Force -Path $toolsDir | Out-Null

if (-not $SkipDownload) {
  $existing = Get-ChildItem -LiteralPath $clientDir -Filter 'tunnel-client.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
  $reuse = $false
  if ($existing) {
    $oldBin = [Environment]::GetEnvironmentVariable('TUNNEL_CLIENT_BIN', 'User')
    if ($oldBin -and (Test-Path -LiteralPath $oldBin) -and ((Resolve-Path -LiteralPath $oldBin).Path -ne $existing.FullName)) {
      $reuse = $true
      Write-Host "Reusing verified tunnel-client from the OpenCode bridge: $oldBin"
      $bin = Get-Item -LiteralPath $oldBin
    }
  }
  if (-not $reuse) {
    Write-Host 'Resolving latest tunnel-client release...'
    $release = Invoke-RestMethod -Uri 'https://api.github.com/repos/openai/tunnel-client/releases/latest' -Headers @{ 'User-Agent' = 'seznam-mail-mcp' }
    $zipAsset = $release.assets | Where-Object { $_.name -match $assetPattern } | Select-Object -First 1
    $sumAsset = $release.assets | Where-Object { $_.name -eq 'SHA256SUMS.txt' } | Select-Object -First 1
    if (-not $zipAsset -or -not $sumAsset) { throw 'Release assets not found.' }

    $zip = Join-Path $toolsDir $zipAsset.name
    $sums = Join-Path $toolsDir 'SHA256SUMS.txt'
    Invoke-WebRequest -Uri $sumAsset.browser_download_url -OutFile $sums -UseBasicParsing

    $checksums = @{}
    foreach ($line in (Get-Content -LiteralPath $sums)) {
      if ($line -match '^([0-9a-fA-F]{64})\s+(.+)$') { $checksums[$Matches[2].Trim()] = $Matches[1].ToLowerInvariant() }
    }
    if (-not $checksums.ContainsKey($zipAsset.name)) { throw "No SHA256 entry for $($zipAsset.name) in SHA256SUMS.txt." }
    $expected = $checksums[$zipAsset.name]

    $maxAttempts = 3
    $verified = $false
    for ($attempt = 1; $attempt -le $maxAttempts -and -not $verified; $attempt++) {
      Write-Host "Downloading $($zipAsset.name) (attempt $attempt/$maxAttempts)..."
      Invoke-WebRequest -Uri $zipAsset.browser_download_url -OutFile $zip -UseBasicParsing
      $actual = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($actual -eq $expected) { $verified = $true } else { Write-Warning "Checksum mismatch, retrying..."; Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue }
    }
    if (-not $verified) { throw "SHA256 verification failed for $($zipAsset.name). Download aborted." }
    Write-Host "Verified $($zipAsset.name) (SHA256 OK)."

    if (Test-Path -LiteralPath $clientDir) { Remove-Item -LiteralPath $clientDir -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $clientDir | Out-Null
    Expand-Archive -LiteralPath $zip -DestinationPath $clientDir -Force
    $bin = Get-ChildItem -LiteralPath $clientDir -Filter 'tunnel-client.exe' -Recurse | Select-Object -First 1
  }
} else {
  $bin = Get-ChildItem -LiteralPath $clientDir -Filter 'tunnel-client.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
}
if (-not $bin) {
  Write-Warning 'tunnel-client.exe was not found. Re-run without -SkipDownload.'
} else {
  [Environment]::SetEnvironmentVariable('SEZNAM_TUNNEL_CLIENT_BIN', $bin.FullName, 'User')
  Write-Host "tunnel-client: $($bin.FullName)"
}

if (-not [Environment]::GetEnvironmentVariable('SEZNAM_MAIL_USER', 'User')) {
  [Environment]::SetEnvironmentVariable('SEZNAM_MAIL_USER', $MailUser, 'User')
}
[Environment]::SetEnvironmentVariable('SEZNAM_MCP_URL', 'http://127.0.0.1:8767/mcp', 'User')
[Environment]::SetEnvironmentVariable('SEZNAM_TUNNEL_HEALTH_PORT', '8768', 'User')

if (-not $NoPrompt) {
  Write-Host ''
  Write-Host 'Create a SEPARATE tunnel for this server at https://platform.openai.com/settings/organization/tunnels'
  Write-Host '(name it e.g. "Seznam Mail"; do not reuse the OpenCode tunnel).'
  Write-Host 'Create a RESTRICTED runtime key with Tunnels Read + Use at https://platform.openai.com/settings/organization/api-keys'

  $id = ''
  for ($attempt = 1; $attempt -le 3 -and -not $id; $attempt++) {
    $raw = (Read-Host 'Paste tunnel_id (tunnel_...)').Trim().Trim('"').Trim("'")
    if ($raw -match 'tunnel_[A-Za-z0-9_-]+') { $raw = $Matches[0] }
    if ($raw -match '^tunnel_[A-Za-z0-9_-]+$') { $id = $raw } else { Write-Warning 'That does not look like a tunnel_id: expected tunnel_ followed by letters/digits. Try again.' }
  }
  if (-not $id) { throw 'No valid tunnel_id entered.' }

  $plain = ''
  for ($attempt = 1; $attempt -le 3 -and -not $plain; $attempt++) {
    $key = Read-Host 'Paste runtime API key' -AsSecureString
    $candidate = [System.Net.NetworkCredential]::new('', $key).Password
    if ($candidate) { $candidate = $candidate.Trim() }
    if ($candidate.Length -ge 10) { $plain = $candidate } else { Write-Warning 'Runtime key looks invalid. Try again.' }
  }
  if (-not $plain) { throw 'No valid runtime key entered.' }

  [Environment]::SetEnvironmentVariable('SEZNAM_TUNNEL_ID', $id, 'User')
  [Environment]::SetEnvironmentVariable('SEZNAM_TUNNEL_API_KEY', $plain, 'User')
  $plain = $null
  Write-Host 'Stored SEZNAM_TUNNEL_ID and SEZNAM_TUNNEL_API_KEY as user-scoped environment variables (not printed).'
}
Write-Host ''
Write-Host 'Next: powershell -ExecutionPolicy Bypass -File bin\install-autostart.ps1'
Write-Host 'Then add the connector in ChatGPT (see NAVOD-ChatGPT.md).'
