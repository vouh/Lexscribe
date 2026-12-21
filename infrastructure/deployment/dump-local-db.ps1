# Dump the local PostgreSQL 18 database to backups/lexscribe.sql for restoring on the VPS.
# Usage (repo root):  .\infrastructure\deployment\dump-local-db.ps1 [-User lexscribe_user] [-Db lexscribe]
param(
  [string]$User = "lexscribe_user",
  [string]$Db = "lexscribe",
  [string]$DbHost = "localhost",
  [int]$Port = 5432
)
$ErrorActionPreference = "Stop"
$env:PATH = "C:\Program Files\PostgreSQL\18\bin;$env:PATH"
$root = Resolve-Path "$PSScriptRoot\..\.."
$out = Join-Path $root "backups\lexscribe.sql"
New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
# Plain SQL without owners/grants so it restores under the VPS role name.
pg_dump -h $DbHost -p $Port -U $User -d $Db --no-owner --no-privileges --clean --if-exists -f $out
Write-Host "Wrote $out ($([math]::Round((Get-Item $out).Length / 1KB)) KB)"
