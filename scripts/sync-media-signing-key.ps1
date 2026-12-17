<#
.SYNOPSIS
  Securely syncs MEDIA_SIGNING_KEY across Cloudflare Workers, Fly.io, and Firebase Secret Manager
  without echoing or storing the secret in command-line arguments, logs, or git.
  Delegates raw UTF-8 (no-BOM) stdin piping to scripts/sync-media-signing-key.mjs.
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/sync-media-signing-key.ps1 -Generate -ApplyCloudflare -ApplyFly -StageFly -VerifyLive
#>
[CmdletBinding()]
param(
  [switch]$Generate,
  [switch]$Prompt,
  [switch]$ApplyCloudflare,
  [switch]$ApplyFly,
  [switch]$StageFly,
  [switch]$ApplyFirebase,
  [switch]$VerifyLive,
  [string]$FlyApp = 'campusmate-backend-502731779521',
  [string]$FirebaseProject = 'campusmate-7f1ab'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not ($Generate -or $Prompt)) {
  throw 'Specify either -Generate (create a fresh 32-byte random hex key) or -Prompt (enter an existing key interactively).'
}

function ConvertFrom-SecureToPlain([Security.SecureString]$sec) {
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

$mjsScript = Join-Path $PSScriptRoot 'sync-media-signing-key.mjs'
$nodeArgs = @($mjsScript)
if ($Generate) { $nodeArgs += '--generate' } else { $nodeArgs += '--stdin' }
if ($ApplyCloudflare) { $nodeArgs += '--cloudflare' }
if ($ApplyFly) { $nodeArgs += '--fly' }
if ($StageFly) { $nodeArgs += '--stage-fly' }
if ($ApplyFirebase) { $nodeArgs += '--firebase' }
if ($VerifyLive) { $nodeArgs += '--verify-live' }
$nodeArgs += @('--fly-app', $FlyApp, '--firebase-project', $FirebaseProject)

if ($Generate) {
  & node @nodeArgs
  exit $LASTEXITCODE
}

$secretValue = $null
try {
  $sec = Read-Host -Prompt 'Enter MEDIA_SIGNING_KEY (min 32 chars, input hidden)' -AsSecureString
  $secretValue = (ConvertFrom-SecureToPlain $sec).Trim()
  if ($secretValue.Length -lt 32) { throw 'MEDIA_SIGNING_KEY must be at least 32 characters.' }
  $secretValue | & node @nodeArgs
  exit $LASTEXITCODE
} finally {
  $secretValue = $null
  [GC]::Collect()
}
