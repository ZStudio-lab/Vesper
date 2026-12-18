# Builds VesperInstaller.exe offline using the .NET Framework C# compiler.
# No NuGet restore or dotnet SDK required.
# Usage: .\build.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $PSScriptRoot 'VesperInstaller.cs'
$out = Join-Path $root 'release\VesperInstaller.exe'
$icon = Join-Path $root 'release\.icon-ico\icon.ico'
if (-not (Test-Path $icon)) { $icon = Join-Path $root 'resources\icon.ico' }

$cscCandidates = @(
    (Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'),
    (Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe')
)
$csc = $cscCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $csc) {
    throw 'Could not find the .NET Framework C# compiler (csc.exe). Enable .NET Framework 4.x or install the .NET Framework Developer Pack.'
}

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $out) | Out-Null
$args = @(
    '/nologo',
    '/target:winexe',
    '/optimize+',
    "/win32icon:$icon",
    "/out:$out",
    '/r:System.Windows.Forms.dll',
    '/r:System.Drawing.dll',
    $source
)
& $csc @args
if ($LASTEXITCODE -ne 0) { throw "csc failed with exit code $LASTEXITCODE" }
Write-Host "Built $out ($((Get-Item $out).Length) bytes)"
