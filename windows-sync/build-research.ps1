param([Parameter(Mandatory=$true)][string]$OutputDirectory,[switch]$BuildSyntheticTests)
$ErrorActionPreference='Stop'
$destination=[IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $destination | Out-Null
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$sources=@(Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.cs' -File | ForEach-Object FullName)
$references=@('/nologo','/codepage:65001','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.Net.Http.dll','/r:System.Web.Extensions.dll','/r:System.Web.dll','/r:System.Security.dll')
& $compiler @references /target:winexe /main:FocusGrowth.ResearchProgram ("/out:"+ (Join-Path $destination 'FocusGrowthResearch.exe')) @sources
if($LASTEXITCODE -ne 0){throw 'Research companion compilation failed'}
if($BuildSyntheticTests){
 $tests=Join-Path $PSScriptRoot 'tests'
 $engine=Join-Path $tests 'ResearchTests.cs'
 $fixture=Join-Path $tests 'ResearchBrowserFixture.cs'
 & $compiler @references /target:exe /main:ResearchTests ("/out:"+ (Join-Path $destination 'ResearchTests.exe')) @sources $engine
 if($LASTEXITCODE -ne 0){throw 'Research transaction test compilation failed'}
 & $compiler @references /target:exe /main:ResearchBrowserFixture ("/out:"+ (Join-Path $destination 'ResearchBrowserFixture.exe')) @sources $engine $fixture
 if($LASTEXITCODE -ne 0){throw 'Research browser fixture compilation failed'}
}
