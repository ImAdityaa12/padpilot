# Runs the Tauri CLI with the environment this project needs on Windows:
# - builds into a folder without spaces (windres fails on paths like "Gamepad Controller")
# - puts WinLibs MinGW on PATH when the GNU Rust toolchain is used
param([Parameter(ValueFromRemainingArguments = $true)] $TauriArgs)

if (-not $env:CARGO_TARGET_DIR -and (Get-Location).Path -match ' ') {
  $env:CARGO_TARGET_DIR = Join-Path $env:LOCALAPPDATA 'padpilot-target'
}

$winlibs = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages') -Directory -Filter 'BrechtSanders.WinLibs*' -ErrorAction SilentlyContinue |
  Select-Object -First 1
if ($winlibs) {
  $env:PATH = (Join-Path $winlibs.FullName 'mingw64\bin') + ';' + $env:PATH
}

npx tauri @TauriArgs
exit $LASTEXITCODE
