param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
$destination=[IO.Path]::GetFullPath($OutputDirectory)
$zip=Join-Path $destination 'FocusGrowth-Mail-Manual-Candidate.zip'
if(Test-Path -LiteralPath $zip){throw 'Candidate ZIP already exists; use an empty output directory.'}
$temp=Join-Path ([IO.Path]::GetTempPath()) ('FG-mail-build-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $destination,$temp | Out-Null
Push-Location $repo
try{
  & node --test tests/mail-review.test.js tests/mail-pipeline.test.js tests/mail-runner.test.js tests/mail-manual.test.js tests/mail-gpt-direct.test.js
  if($LASTEXITCODE -ne 0){throw 'Node test failed'}
  foreach($f in @('sync.js','mail-review.js','mail-review-core.js','mail-gpt-direct.js','mail-review/worker.js','mail-review/pipeline.js')){& node --check $f;if($LASTEXITCODE -ne 0){throw 'JS syntax check failed'}}
  $build=Join-Path $temp 'build'
  & (Join-Path $PSScriptRoot 'build-mail.ps1') -OutputDirectory $build -RunOfflineTests
  $package=Join-Path $temp 'candidate'
  $web=Join-Path $package 'web'
  New-Item -ItemType Directory -Force -Path $package,$web | Out-Null
  foreach($f in @('FocusGrowthSyncV04.exe','FocusGrowthGmailOAuth.exe','MailPreflight.exe')){Copy-Item -LiteralPath (Join-Path $build $f) -Destination $package}
  foreach($f in @('index.html','sync.js','preparation.js','device-session.js','mail-review.js','mail-review-core.js')){Copy-Item -LiteralPath (Join-Path $repo $f) -Destination $web}
  Copy-Item -LiteralPath (Join-Path $repo 'mail-review-core.js') -Destination $package
  # Explicit allowlist: never package local reports, credentials, tests' private stores or exports.
  $mail=Join-Path $package 'mail-review';New-Item -ItemType Directory -Force -Path $mail | Out-Null
  foreach($f in @('analysis-prompt.md','analysis.schema.json','calendar.js','codex-runner.js','gmail-source.js','native-source.js','pipeline.js','privacy.js','scheduler.js','synthetic-source.js','validation.js','worker.js','MANUAL-RUNBOOK.md')){Copy-Item -LiteralPath (Join-Path $repo ('mail-review\'+$f)) -Destination $mail}
  Compress-Archive -Path (Join-Path $package '*') -DestinationPath $zip
  Get-FileHash -LiteralPath $zip -Algorithm SHA256
  Write-Output 'Candidate build passed offline tests. This script does not install, authorize, read real mail or modify any existing runtime.'
}finally{Pop-Location;Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue}
