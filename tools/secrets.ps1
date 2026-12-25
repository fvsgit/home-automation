# Local secret store for agents (Windows DPAPI): encrypted for THIS Windows user on THIS PC, kept OUTSIDE the repo
# in %LOCALAPPDATA%\home-automation\secrets\<name>.dpapi. Never commit the folder, never print a secret into chat/issues/logs.
#
# Use (dot-source it, then):
#   . .\tools\secrets.ps1
#   Set-LocalSecret -Name fritzbox -FromFile <path from the request_secret tool>   # stores, then deletes that file
#   $pw = Get-LocalSecret -Name fritzbox                                             # plain text in memory only
#   Get-LocalSecretNames
# Names in use: fritzbox (FRITZ!Box password), homeassistant-user, homeassistant-password.
$script:SecretDir = Join-Path $env:LOCALAPPDATA 'home-automation\secrets'

function Set-LocalSecret {
  param([Parameter(Mandatory)][string]$Name, [string]$FromFile, [string]$Value)
  New-Item -ItemType Directory -Force $script:SecretDir | Out-Null
  if ($FromFile) { $plain = (Get-Content -Raw -LiteralPath $FromFile).TrimEnd("`r", "`n") } else { $plain = $Value }
  if (-not $plain) { throw 'empty secret' }
  ConvertTo-SecureString $plain -AsPlainText -Force | ConvertFrom-SecureString |
    Set-Content -Encoding ascii (Join-Path $script:SecretDir "$Name.dpapi")
  if ($FromFile) { Remove-Item -LiteralPath $FromFile -Force }
}

function Get-LocalSecret {
  param([Parameter(Mandatory)][string]$Name)
  $f = Join-Path $script:SecretDir "$Name.dpapi"
  if (-not (Test-Path $f)) { throw "no stored secret '$Name' (ask the owner via the request_secret tool, then Set-LocalSecret)" }
  $s = ConvertTo-SecureString (Get-Content $f)
  [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
}

function Get-LocalSecretNames {
  if (Test-Path $script:SecretDir) { Get-ChildItem $script:SecretDir -Filter *.dpapi | ForEach-Object { $_.BaseName } }
}
