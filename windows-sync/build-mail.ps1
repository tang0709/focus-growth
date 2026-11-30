param([Parameter(Mandatory=$true)][string]$OutputDirectory,[switch]$RunSyntheticTests,[switch]$RunOfflineTests)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
$destination=[IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $destination | Out-Null
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$sources=@(Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.cs' -File | ForEach-Object FullName)
$references=@('/nologo','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.Net.Http.dll','/r:System.Web.Extensions.dll','/r:System.Web.dll','/r:System.Security.dll')
function Compile([string]$Main,[string]$Name,[string]$Kind='exe',[string]$Extra='') {
 $arguments=$references+@("/target:$Kind","/main:$Main","/out:$(Join-Path $destination $Name)")+$sources
 if($Extra){$arguments+= $Extra}
 & $compiler @arguments
 if($LASTEXITCODE -ne 0){throw "Compilation failed: $Main"}
}
Compile 'FocusGrowth.ContinuousProgram' 'FocusGrowthSyncV04.exe' 'winexe'
Compile 'FocusGrowth.GmailOAuthTool' 'FocusGrowthGmailOAuth.exe'
Compile 'FocusGrowth.MailPreflightTool' 'MailPreflight.exe'
Compile 'FocusGrowth.MailFirstReviewTool' 'MailFirstReview.exe'
if($RunSyntheticTests -or $RunOfflineTests){
 $testList=@(@('MailNativeTests','mail-native'),@('MailRuntimeTests','mail-runtime'),@('MailCloudTests','mail-cloud'),@('MailDirectInboxTests','mail-direct-inbox'),@('PlanReconcileTests','plan-reconcile'),@('OAuthTests','gmail-oauth'))
 if($RunSyntheticTests){$testList+=,@('MailE2ETests','mail-e2e')}
 foreach($test in $testList){
  Compile $test[0] ($test[0]+'.exe') 'exe' (Join-Path $repo ('tests\'+$test[1]+'.test.cs'))
  $data=Join-Path $destination ('test-'+$test[1]+'-'+[Guid]::NewGuid().ToString('N'))
  & (Join-Path $destination ($test[0]+'.exe')) $data $repo
  if($LASTEXITCODE -ne 0){throw "Synthetic test failed: $($test[0])"}
 }
}
