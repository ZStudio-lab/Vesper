# Builds the NuGet dotnet tool package for Vesper Code CLI.
# Usage:
#   .\build.ps1
#   .\build.ps1 -VesperExe "C:\path\to\vesper.exe" -OutputDir "C:\path\to\out"

param(
    [string]$VesperExe = '',
    [string]$OutputDir = ''
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

if (-not $VesperExe) {
    $candidates = @(
        (Join-Path $root 'release\vesper.exe'),
        (Join-Path $root 'Vesper Code\dist\vesper.exe')
    )
    $VesperExe = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
}
if (-not $VesperExe -or -not (Test-Path -LiteralPath $VesperExe)) {
    throw 'vesper.exe not found. Build it with "npm run build:exe" in Vesper Code or pass -VesperExe.'
}
if (-not $OutputDir) {
    $OutputDir = Join-Path $root 'release'
}
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$project = Join-Path $PSScriptRoot 'Vesper.Cli\Vesper.Cli.csproj'
$resolvedExe = (Resolve-Path -LiteralPath $VesperExe).Path
Write-Host "Packing Vesper.Cli with $resolvedExe"
dotnet pack $project -c Release -o $OutputDir "-p:VesperExePath=$resolvedExe" --nologo
if ($LASTEXITCODE -ne 0) { throw "dotnet pack failed with exit code $LASTEXITCODE" }

Get-ChildItem $OutputDir -Filter 'Vesper.Cli.*.nupkg' | Sort-Object LastWriteTime -Descending | Select-Object -First 1 |
    ForEach-Object { Write-Host "Built $($_.FullName) ($($_.Length) bytes)" }
