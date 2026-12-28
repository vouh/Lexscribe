# LexScribe backend — local Windows start (PostgreSQL 18 + pure-Python psycopg).
# Usage (from repo root or backend/):
#   .\backend\scripts\dev.ps1
#   .\backend\scripts\dev.ps1 -Migrate   # alembic upgrade head first
#   .\backend\scripts\dev.ps1 -Port 8001

param(
  [switch]$Migrate,
  [int]$Port = 8001
)

$ErrorActionPreference = "Stop"
$BackendRoot = Split-Path -Parent $PSScriptRoot
Set-Location $BackendRoot

# Windows often blocks the psycopg C extension; force the Python implementation.
$env:PSYCOPG_IMPL = "python"

$PgBin = "C:\Program Files\PostgreSQL\18\bin"
if (Test-Path $PgBin) {
  $env:PATH = "$PgBin;$env:PATH"
} else {
  Write-Warning "PostgreSQL 18 bin not found at $PgBin — ensure libpq is on PATH."
}

$VenvPython = Join-Path $BackendRoot ".venv\Scripts\python.exe"
if (-not (Test-Path $VenvPython)) {
  Write-Error "Missing venv at .venv. Run: python -m venv .venv; .\.venv\Scripts\Activate.ps1; pip install -e `".[dev]`""
}

if (-not (Test-Path (Join-Path $BackendRoot ".env"))) {
  Write-Warning "No backend\.env found. Copy .env.example and set DATABASE_URL for lexscribe / lexscribe_user."
}

if ($Migrate) {
  Write-Host "Running alembic upgrade head..."
  & $VenvPython -m alembic upgrade head
}

& (Join-Path $PSScriptRoot 'start-local-email.ps1')

Write-Host "Starting uvicorn on http://127.0.0.1:$Port (docs: /docs)"
& $VenvPython -m uvicorn app.main:app --reload --host 127.0.0.1 --port $Port
