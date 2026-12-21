# Coleta automática do Relógio de Ponto (São Luiz Archive)
# Lê os arquivos AFD*.txt / AUX*.txt dos relógios Topdata e manda ao Archive só as batidas novas.
# Roda pelo Agendador de Tarefas do Windows a cada 10 minutos (veja instalar.ps1).
# A chave fica no arquivo chave.txt, nesta mesma pasta (o mesmo valor do segredo PONTO_CHAVE no Supabase).

$ErrorActionPreference = 'Stop'
$Pasta  = '\\192.168.1.149\batidas ponto'
$Url    = 'https://biegtsflczhvnwtuqbru.supabase.co/functions/v1/ponto-receber'
$Aqui   = Split-Path -Parent $MyInvocation.MyCommand.Path
$Log    = Join-Path $Aqui 'coleta-ponto.log'
$Lote   = 3000
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Anotar($t) {
  $linha = '{0:dd/MM/yyyy HH:mm:ss}  {1}' -f (Get-Date), $t
  Add-Content -Path $Log -Value $linha -Encoding UTF8
  # guarda só as últimas 2000 linhas do log
  $todas = Get-Content $Log -Encoding UTF8
  if ($todas.Count -gt 2200) { $todas | Select-Object -Last 2000 | Set-Content $Log -Encoding UTF8 }
}

function Enviar($corpo) {
  $json = $corpo | ConvertTo-Json -Compress -Depth 4
  $bytes = [Text.Encoding]::UTF8.GetBytes($json)
  return Invoke-RestMethod -Method Post -Uri $Url -Headers @{ 'x-ponto-chave' = $script:Chave } -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 120
}

# lê o arquivo mesmo que o programa da Topdata esteja gravando nele
function LerLinhas($caminho) {
  $fs = [IO.File]::Open($caminho, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  try {
    $sr = New-Object IO.StreamReader($fs, [Text.Encoding]::GetEncoding(1252))
    $lista = New-Object System.Collections.Generic.List[string]
    while (($l = $sr.ReadLine()) -ne $null) { $lista.Add($l) }
    return ,$lista
  } finally { $fs.Close() }
}

try {
  $arqChave = Join-Path $Aqui 'chave.txt'
  if (-not (Test-Path $arqChave)) { Anotar 'ERRO: falta o arquivo chave.txt nesta pasta.'; exit 1 }
  $script:Chave = (Get-Content $arqChave -Raw).Trim()
  if (-not (Test-Path $Pasta)) { Anotar "ERRO: não consegui abrir a pasta $Pasta"; exit 1 }

  $status = (Enviar @{ acao = 'status' }).relogios
  $arquivos = Get-ChildItem -Path $Pasta -File | Where-Object { $_.Name -match '^(AFD|AUX)(\d{17})' }
  foreach ($f in $arquivos) {
    $null = $f.Name -match '^(AFD|AUX)(\d{17})'
    $serie = $Matches[2]
    $ult = 0
    if ($status -and $status.PSObject.Properties[$serie]) { $ult = [int64]$status.$serie }
    $linhas = LerLinhas $f.FullName
    if ($linhas.Count -lt 2) { continue }
    $cab = $linhas[0]
    $novas = New-Object System.Collections.Generic.List[string]
    for ($i = 1; $i -lt $linhas.Count; $i++) {
      $l = $linhas[$i]
      if ($l.Length -lt 10 -or $l.StartsWith('999999999')) { continue }
      $nsr = 0L
      if ([int64]::TryParse($l.Substring(0, 9), [ref]$nsr) -and $nsr -gt $ult) { $novas.Add($l) }
    }
    # relógio que ainda não está no Archive: manda só as últimas 20 mil linhas (o resto pode ser importado pela tela)
    if ($ult -eq 0 -and $novas.Count -gt 20000) { $novas = $novas.GetRange($novas.Count - 20000, 20000) }
    if ($novas.Count -eq 0) { continue }
    $gravadas = 0
    for ($i = 0; $i -lt $novas.Count; $i += $Lote) {
      $pedaco = $novas.GetRange($i, [Math]::Min($Lote, $novas.Count - $i)).ToArray()
      $r = Enviar @{ acao = 'enviar'; cabecalho = $cab; linhas = $pedaco }
      $gravadas += [int]$r.novas
    }
    Anotar ("{0}: {1} linha(s) nova(s), {2} batida(s) gravada(s)" -f $f.Name, $novas.Count, $gravadas)
  }
} catch {
  Anotar ("ERRO: " + $_.Exception.Message)
  exit 1
}
