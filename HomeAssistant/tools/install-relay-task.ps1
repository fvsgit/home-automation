# Registers a per-user Windows scheduled task that starts ha-local-relay.mjs at logon,
# hidden, restarting it if it exits. No admin rights needed.
#   Install:   powershell -File HomeAssistant\tools\install-relay-task.ps1
#   Remove:    Unregister-ScheduledTask -TaskName HA-Local-Relay -Confirm:$false
$node   = (Get-Command node).Source
$script = Join-Path $PSScriptRoot 'ha-local-relay.mjs'

$action    = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -Command `"& '$node' '$script'`""
$trigger   = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings  = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
              -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName 'HA-Local-Relay' -Force `
  -Description 'Loopback relay 127.0.0.1:8123 -> homeassistant.local:8123 for OpenCode MCP' `
  -Action $action -Trigger $trigger -Settings $settings -Principal $principal | Select-Object TaskName, State
Start-ScheduledTask -TaskName 'HA-Local-Relay'
