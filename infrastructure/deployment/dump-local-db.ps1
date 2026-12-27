# Dump the local PostgreSQL 18 database to backups/lexscribe.sql for restoring on the VPS.
# Reads DATABASE_URL from backend/.env.local or backend/.env (same precedence as the app).
# Usage (any folder):  powershell -ExecutionPolicy Bypass -File infrastructure\deployment\dump-local-db.ps1
$ErrorActionPreference = "Stop"
$env:PATH = "C:\Program Files\PostgreSQL\18\bin;$env:PATH"
$root = Resolve-Path "$PSScriptRoot\..\.."

$url = $null
foreach ($name in ".env.local", ".env") {
  $file = Join-Path $root "backend\$name"
  if (-not $url -and (Test-Path $file)) {
    $line = Get-Content $file | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -Last 1
    if ($line) { $url = ($line -split '=', 2)[1].Trim().Trim('"').Trim("'") }
  }
}
if (-not $url) { $url = "postgresql://lexscribe:lexscribe@localhost:5432/lexscribe"; Write-Host "No DATABASE_URL in backend env files; using app default." }

# postgresql+psycopg://user:pass@host:port/db -> parts (pg_dump does not understand the +psycopg driver suffix)
if ($url -notmatch '^postgres(?:ql)?(?:\+\w+)?://([^:@/]+)(?::([^@]*))?@([^:/]+)(?::(\d+))?/([^?]+)') {
  Write-Error "Could not parse DATABASE_URL"; exit 1
}
$user = [uri]::UnescapeDataString($Matches[1])
$env:PGPASSWORD = [uri]::UnescapeDataString("$($Matches[2])")
$dbHost = $Matches[3]
$port = if ($Matches[4]) { $Matches[4] } else { "5432" }
$db = $Matches[5]
Write-Host "Dumping database '$db' as '$user' on ${dbHost}:$port ..."

$out = Join-Path $root "backups\lexscribe.sql"
New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
# Plain SQL without owners/grants so it restores under the VPS role name.
pg_dump -h $dbHost -p $port -U $user -d $db --no-owner --no-privileges --clean --if-exists -f $out
if ($LASTEXITCODE -ne 0) { Write-Error "pg_dump failed (exit $LASTEXITCODE)"; exit $LASTEXITCODE }
Write-Host "Wrote $out ($([math]::Round((Get-Item $out).Length / 1KB)) KB)"
