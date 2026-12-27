# Start only local file storage and scanning, without touching the database or other projects.
$ErrorActionPreference = "Stop"
$LocalBackendRoot = Split-Path -Parent $PSScriptRoot
$LocalProjectRoot = Split-Path -Parent $LocalBackendRoot
$LocalPython = Join-Path $LocalBackendRoot ".venv\Scripts\python.exe"
Push-Location $LocalBackendRoot
try {
  $env:PYTHONPATH = $LocalBackendRoot
  & $LocalPython scripts/setup_local_storage.py prepare
  if ($LASTEXITCODE -ne 0) { throw "Local storage configuration failed." }
  Set-Location $LocalProjectRoot
  docker compose --env-file .env.private-storage -f docker-compose.private-storage.yml up -d --wait
  if ($LASTEXITCODE -ne 0) { throw "Private storage failed to start." }
  docker compose -f docker-compose.scanner.yml up -d --wait --wait-timeout 300
  if ($LASTEXITCODE -ne 0) { throw "Scanner failed to start." }
  Set-Location $LocalBackendRoot
  & $LocalPython scripts/setup_local_storage.py bootstrap
  if ($LASTEXITCODE -ne 0) { throw "Private bucket setup failed." }
  & $LocalPython scripts/setup_local_storage.py check
  if ($LASTEXITCODE -ne 0) { throw "Storage or scanner verification failed." }
  Write-Host "Private storage and scanner are ready."
  Write-Host "Restart the backend to load its new storage settings."
} finally { Pop-Location }
