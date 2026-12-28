@echo off
setlocal
if "%SEZNAM_TUNNEL_ID%"=="" (
  echo ERROR: SEZNAM_TUNNEL_ID is not set. Run bin\tunnel-setup.ps1 first.
  exit /b 1
)
if "%SEZNAM_TUNNEL_API_KEY%"=="" (
  echo ERROR: SEZNAM_TUNNEL_API_KEY is not set. Run bin\tunnel-setup.ps1 first.
  exit /b 1
)
if "%SEZNAM_TUNNEL_CLIENT_BIN%"=="" set "SEZNAM_TUNNEL_CLIENT_BIN=%LOCALAPPDATA%\seznam-mail-mcp\tunnel-client\tunnel-client.exe"
if not exist "%SEZNAM_TUNNEL_CLIENT_BIN%" (
  echo ERROR: tunnel-client not found at %SEZNAM_TUNNEL_CLIENT_BIN%. Run bin\tunnel-setup.ps1.
  exit /b 1
)
if "%SEZNAM_MCP_URL%"=="" set "SEZNAM_MCP_URL=http://127.0.0.1:8767/mcp"
if "%SEZNAM_TUNNEL_HEALTH_PORT%"=="" set "SEZNAM_TUNNEL_HEALTH_PORT=8768"
"%SEZNAM_TUNNEL_CLIENT_BIN%" run ^
  --mcp.server-url "%SEZNAM_MCP_URL%" ^
  --control-plane.tunnel-id "%SEZNAM_TUNNEL_ID%" ^
  --control-plane.api-key "env:SEZNAM_TUNNEL_API_KEY" ^
  --health.listen-addr "127.0.0.1:%SEZNAM_TUNNEL_HEALTH_PORT%"
endlocal
