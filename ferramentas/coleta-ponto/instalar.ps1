# Cria a tarefa "Coleta Relogio de Ponto" no Agendador do Windows: roda a coleta a cada 10 minutos.
# Rode uma vez, no PowerShell, dentro desta pasta:  powershell -ExecutionPolicy Bypass -File .\instalar.ps1
$Aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$Script = Join-Path $Aqui 'coleta-ponto.ps1'
$acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Script`"" -WorkingDirectory $Aqui
$quando = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10)
$config = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 9)
Register-ScheduledTask -TaskName 'Coleta Relogio de Ponto' -Action $acao -Trigger $quando -Settings $config -Description 'São Luiz Archive: manda as batidas novas dos relógios a cada 10 min' -Force | Out-Null
Write-Host 'Pronto: a tarefa "Coleta Relogio de Ponto" roda a cada 10 minutos. O resultado fica em coleta-ponto.log.'
