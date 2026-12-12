[CmdletBinding()]
param(
  [int]$RetentionDays = 14
)

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = (Resolve-Path (Join-Path $ScriptDir '..\..')).Path
$BackupDir = Join-Path $RootDir 'infra\backups'
$EnvFile = Join-Path $RootDir '.env'

function Get-EnvValue([string]$Key) {
  $fromEnv = [Environment]::GetEnvironmentVariable($Key)
  if ($fromEnv) { return $fromEnv }
  if (-not (Test-Path $EnvFile)) { return $null }
  $match = Get-Content $EnvFile | Where-Object { $_ -match "^$([regex]::Escape($Key))=" } | Select-Object -Last 1
  if (-not $match) { return $null }
  return ($match.Split('=', 2)[1].Trim() -replace '^["'']|["'']$', '')
}

$PostgresUser = Get-EnvValue 'POSTGRES_USER'
if (-not $PostgresUser) { $PostgresUser = 'pisa' }
$PostgresDb = Get-EnvValue 'POSTGRES_DB'
if (-not $PostgresDb) { $PostgresDb = 'pisa_print' }

New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
$CurrentSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls $BackupDir /inheritance:r /grant:r "*${CurrentSid}:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw "No se pudieron restringir los permisos ACL en $BackupDir."
}

$Timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$BaseName = "${PostgresDb}_${Timestamp}"
$SqlFile = Join-Path $BackupDir "$BaseName.sql"
$ErrFile = Join-Path $BackupDir "$BaseName.err"
$ZipFile = Join-Path $BackupDir "$BaseName.zip"

try {
  $proc = Start-Process -FilePath 'docker' `
    -ArgumentList @('compose', 'exec', '-T', 'postgres', 'pg_dump', '-U', $PostgresUser, '-d', $PostgresDb, '--clean', '--if-exists') `
    -WorkingDirectory $RootDir `
    -RedirectStandardOutput $SqlFile `
    -RedirectStandardError $ErrFile `
    -Wait -NoNewWindow -PassThru

  if ($proc.ExitCode -ne 0) {
    $errText = if (Test-Path $ErrFile) { Get-Content $ErrFile -Raw } else { '' }
    throw "pg_dump fallo (exit $($proc.ExitCode)): $errText"
  }

  if (-not (Test-Path $SqlFile) -or (Get-Item $SqlFile).Length -eq 0) {
    throw 'El respaldo generado esta vacio.'
  }

  Compress-Archive -Path $SqlFile -DestinationPath $ZipFile -Force
}
finally {
  Remove-Item -Path $SqlFile, $ErrFile -Force -ErrorAction SilentlyContinue
}

$Cutoff = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -Path $BackupDir -Filter "${PostgresDb}_*.zip" -File |
  Where-Object { $_.LastWriteTime -lt $Cutoff } |
  Remove-Item -Force

Write-Host "Respaldo guardado: $ZipFile (retencion: $RetentionDays dias)"
