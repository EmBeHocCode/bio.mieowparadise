# Run on the Azure host after extracting a reviewed release to the current folder.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$bioAppRoot = 'C:\Apps\MeowBioAdmin\current'
$bioDataRoot = 'C:\ProgramData\MeowBioAdmin'
$bioTaskName = 'MeowBioAdmin'
if (!(Test-Path -LiteralPath "$bioAppRoot\server\admin\server.mjs")) { throw 'Admin release is missing.' }
if (Get-ScheduledTask -TaskName $bioTaskName -ErrorAction SilentlyContinue) { throw 'Task exists. Use the documented update procedure.' }
if (Get-NetTCPConnection -State Listen -LocalPort 9108 -ErrorAction SilentlyContinue) { throw 'Port 9108 is already in use.' }
New-Item -ItemType Directory -Path $bioDataRoot -Force | Out-Null
# Local Service: S-1-5-19. Secrets/uploads never inherit access from web source.
& icacls.exe $bioDataRoot /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-19:(OI)(CI)M' | Out-Null
if ($LASTEXITCODE) { throw 'Cannot restrict data directory.' }
& icacls.exe $bioAppRoot /grant '*S-1-5-19:(OI)(CI)RX' /T /Q | Out-Null
if ($LASTEXITCODE) { throw 'Cannot allow service to read code.' }
$bioAction = New-ScheduledTaskAction -Execute 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe' -Argument '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File C:\Apps\MeowBioAdmin\current\deploy\run-admin.ps1' -WorkingDirectory $bioAppRoot
$bioPrincipal = New-ScheduledTaskPrincipal -UserId 'S-1-5-19' -LogonType ServiceAccount -RunLevel Limited
$bioSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $bioTaskName -Action $bioAction -Trigger (New-ScheduledTaskTrigger -AtStartup) -Principal $bioPrincipal -Settings $bioSettings -Description 'Meow Bio owner CMS. Loopback only, data kept outside releases.' | Out-Null
Start-ScheduledTask -TaskName $bioTaskName
Write-Output 'Created isolated MeowBioAdmin task. Verify /health before adding the Caddy hostname.'
