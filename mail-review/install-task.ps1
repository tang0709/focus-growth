param([Parameter(Mandatory=$true)][string]$CompanionPath)
$ErrorActionPreference='Stop'
$resolved=(Resolve-Path -LiteralPath $CompanionPath).Path
if([IO.Path]::GetFileName($resolved) -ne 'FocusGrowthSyncV04.exe'){throw 'Expected reviewed companion executable'}
$action=New-ScheduledTaskAction -Execute $resolved -Argument '--background' -WorkingDirectory ([IO.Path]::GetDirectoryName($resolved))
$daily=New-ScheduledTaskTrigger -Daily -At '08:00'
$login=New-ScheduledTaskTrigger -AtLogOn -User ([Security.Principal.WindowsIdentity]::GetCurrent().Name)
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 5) -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$task=New-ScheduledTask -Action $action -Trigger @($daily,$login) -Settings $settings -Principal $principal -Description 'Focus Growth companion. The mail engine runs once at 08:00 in its selected IANA zone, catches up after startup, and serializes explicit retry/manual requests. No 15/60-minute mailbox scan.'
Register-ScheduledTask -TaskName 'FocusGrowthMailDaily' -InputObject $task -Force | Out-Null
$check=Get-ScheduledTask -TaskName 'FocusGrowthMailDaily'
if($check.Actions.Execute -ne $resolved -or -not $check.Settings.StartWhenAvailable){throw 'Task readback mismatch'}
Write-Output 'Daily/logon task installed. Mail still requires separate native approval and enablement.'
