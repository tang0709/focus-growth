@echo off
setlocal
cd /d "%~dp0"
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /main:FocusGrowth.GmailOAuthTool /out:FocusGrowthGmailOAuth.exe /r:System.Net.Http.dll /r:System.Web.dll /r:System.Web.Extensions.dll /r:System.Security.dll Core.cs GmailOAuth.cs GmailReadTransport.cs GmailOAuthTool.cs
exit /b %errorlevel%
