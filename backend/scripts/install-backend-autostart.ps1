# Start the local API at Windows sign-in and recover supervisor failures.
$ErrorActionPreference = 'Stop'
$BackendRoot = Split-Path -Parent $PSScriptRoot
$BackendPython = Join-Path $BackendRoot '.venv\Scripts\pythonw.exe'
$BackendWatchdog = Join-Path $PSScriptRoot 'backend_watchdog.py'
$BackendAccount = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$BackendAction = New-ScheduledTaskAction -Execute $BackendPython -Argument ('"' + $BackendWatchdog + '"') -WorkingDirectory $BackendRoot
$BackendTrigger = New-ScheduledTaskTrigger -AtLogOn -User $BackendAccount
$BackendSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
$BackendPrincipal = New-ScheduledTaskPrincipal -UserId $BackendAccount -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'LexScribe Backend' -Action $BackendAction -Trigger $BackendTrigger -Settings $BackendSettings -Principal $BackendPrincipal -Description 'Keep the LexScribe development API on port 8001 running while signed in.' -Force | Out-Null
Start-ScheduledTask -TaskName 'LexScribe Backend'
Get-ScheduledTask -TaskName 'LexScribe Backend' | Select-Object TaskName,State
