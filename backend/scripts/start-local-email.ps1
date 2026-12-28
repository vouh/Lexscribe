# Run the local queue, Windows-compatible worker and scheduler.
$ErrorActionPreference = "Stop"
$EmailBackendRoot = Split-Path -Parent $PSScriptRoot
$EmailProjectRoot = Split-Path -Parent $EmailBackendRoot
$EmailPython = Join-Path $EmailBackendRoot '.venv\Scripts\python.exe'
$EmailLogs = Join-Path $EmailProjectRoot 'tmp'
New-Item -ItemType Directory -Force -Path $EmailLogs | Out-Null

docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop, then run this script again.' }
docker compose -f (Join-Path $EmailProjectRoot 'docker-compose.email.yml') up -d --wait --wait-timeout 60
if ($LASTEXITCODE -ne 0) { throw 'The local email queue could not start. Check whether port 6379 is already in use.' }

foreach ($EmailService in @('worker', 'beat')) {
  $EmailMarker = if ($EmailService -eq 'worker') { '--hostname=lexscribe-local@' } else { 'lexscribe-email-beat' }
  $EmailExisting = Get-CimInstance Win32_Process | Where-Object {
    $_.ExecutablePath -eq $EmailPython -and $_.CommandLine -like "*$EmailMarker*"
  }
  if ($EmailExisting) { Write-Host "Email $EmailService is already running."; continue }
  if ($EmailService -eq 'beat') {
    $EmailBeatPidFile = Join-Path $EmailLogs 'lexscribe-email-beat.pid'
    if (Test-Path -LiteralPath $EmailBeatPidFile) {
      $EmailBeatProcessId = (Get-Content -LiteralPath $EmailBeatPidFile -Raw).Trim()
      if ($EmailBeatProcessId -match '^\d+$' -and (Get-Process -Id ([int]$EmailBeatProcessId) -ErrorAction SilentlyContinue)) {
        Write-Host 'The email scheduler PID is still running; no duplicate was started.'
        continue
      }
      Remove-Item -LiteralPath $EmailBeatPidFile
    }
  }
  $EmailArgs = @('-m', 'celery', '-A', 'app.workers.celery_app:celery_app', $EmailService, '--loglevel=info')
  if ($EmailService -eq 'worker') {
    $EmailArgs += @('--pool=solo', '--hostname=lexscribe-local@%h')
  } else {
    $EmailArgs += @('--schedule=../tmp/lexscribe-email-beat', '--pidfile=../tmp/lexscribe-email-beat.pid')
  }
  $EmailProcess = Start-Process -FilePath $EmailPython -ArgumentList $EmailArgs -WorkingDirectory $EmailBackendRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $EmailLogs "email-$EmailService.stdout.log") `
    -RedirectStandardError (Join-Path $EmailLogs "email-$EmailService.stderr.log")
  Write-Host "Started email $EmailService (process $($EmailProcess.Id))."
}
