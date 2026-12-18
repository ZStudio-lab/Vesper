# Vesper Code CLI installer for Windows (PowerShell 5.1+)
#
# Install with:
#   irm https://zstudio-lab.github.io/Vesper/install.ps1 | iex
#
# Downloads vesper.exe from the official GitHub release, verifies its SHA-256
# checksum, installs it to %LOCALAPPDATA%\Programs\Vesper Code, and adds that
# folder to your user PATH so the app is available as the "vesper" command.
#
# Vesper Code CLI is free software licensed under the GNU General Public
# License v3.0 or later (GPL-3.0-or-later). Source code is available at:
# https://github.com/ZStudio-lab/Vesper/tree/main/source
# Copyright (c) 2026 Vesper contributors.

param(
    [string]$Version = '1.2.1'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Repo = 'ZStudio-lab/Vesper'
$AssetName = 'vesper.exe'
$ExpectedHashes = @{
    '1.0.0' = '09FAB358279B24E118A41FA9C7761A1F102B39E89609C5A42EA95BBEC2EC2561'
    '1.1.1' = 'F308D0E07918E1E0766E8ABB995F5FC1ED6304F8D3286AF62F365323D4623513'
    '1.2.0' = '6B55876E23467B3EEA9653CE2C3847DEF4B9DD6BAD37AD0B34920E9C6140EF87'
    '1.2.1' = 'C8CD511021895F4CAE7D0A138AC4CFB7E471742F08FB78E183B9312E9B199A82'
}

function Test-PathEntry {
    param([string]$PathValue, [string]$Dir)
    if (-not $PathValue) { return $false }
    $target = $Dir.Trim().TrimEnd('\')
    foreach ($entry in ($PathValue -split ';')) {
        $candidate = $entry.Trim().Trim('"').TrimEnd('\')
        if ($candidate -and ($candidate -ieq $target)) { return $true }
    }
    return $false
}

try {
    if ([System.Environment]::OSVersion.Platform -ne [System.PlatformID]::Win32NT) {
        throw 'Vesper Code CLI is currently available for Windows only.'
    }
    if (-not [Environment]::Is64BitOperatingSystem) {
        throw 'Vesper Code CLI requires 64-bit Windows 10 or Windows 11.'
    }

    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    } catch {
        # Older .NET runtimes may already negotiate TLS 1.2 by default.
    }

    $localAppData = $env:LOCALAPPDATA
    if (-not $localAppData) {
        $localAppData = Join-Path $env:USERPROFILE 'AppData\Local'
    }
    $installDir = Join-Path $localAppData 'Programs\Vesper Code'
    $target = Join-Path $installDir $AssetName
    $tag = "cli-v$Version"
    $downloadUrl = "https://github.com/$Repo/releases/download/$tag/$AssetName"

    Write-Host ''
    Write-Host "  Vesper Code CLI v$Version installer" -ForegroundColor Cyan
    Write-Host '  Free & open-source software under GNU GPL v3.0 or later.'
    Write-Host ''

    if (Get-Process -Name 'vesper' -ErrorAction SilentlyContinue) {
        throw "Vesper is currently running. Close all running 'vesper' sessions and run the installer again."
    }

    if (-not (Test-Path -LiteralPath $installDir)) {
        New-Item -ItemType Directory -Path $installDir -Force | Out-Null
    }

    $tmp = Join-Path $env:TEMP ("vesper-code-$Version-" + [Guid]::NewGuid().ToString('N') + '.exe')
    Write-Host "  Downloading $downloadUrl"
    try {
        $client = New-Object System.Net.WebClient
        $client.Headers.Add('User-Agent', "VesperCodeInstaller/$Version")
        $client.DownloadFile($downloadUrl, $tmp)
        $client.Dispose()
    } catch {
        if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
        throw "Failed to download Vesper Code CLI v${Version}: $($_.Exception.Message)"
    }

    if ($ExpectedHashes.ContainsKey($Version)) {
        $actual = (Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash.ToUpperInvariant()
        $expected = $ExpectedHashes[$Version].ToUpperInvariant()
        if ($actual -ne $expected) {
            Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
            throw "Checksum verification failed for vesper.exe (expected $expected, got $actual). The download may be corrupted or tampered with."
        }
        Write-Host '  Verified SHA-256 checksum.'
    }

    try {
        Move-Item -LiteralPath $tmp -Destination $target -Force
    } catch {
        if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
        throw "Could not write $target. If Vesper is open, close it and try again. $($_.Exception.Message)"
    }

    Write-Host "  Installed to $target" -ForegroundColor Green

    $pathAdded = $false
    $envKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
    if ($null -ne $envKey) {
        try {
            $rawPath = [string]$envKey.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
            if (-not (Test-PathEntry -PathValue $rawPath -Dir $installDir)) {
                if ($rawPath -and $rawPath.Trim().Length -gt 0) {
                    $newPath = $rawPath.TrimEnd(';') + ';' + $installDir
                } else {
                    $newPath = $installDir
                }
                $envKey.SetValue('Path', $newPath, [Microsoft.Win32.RegistryValueKind]::ExpandString)
                $pathAdded = $true
            }
        } finally {
            $envKey.Close()
        }
    }

    $processPath = [Environment]::GetEnvironmentVariable('Path', 'Process')
    if (-not (Test-PathEntry -PathValue $processPath -Dir $installDir)) {
        if ($processPath) {
            $env:Path = $processPath.TrimEnd(';') + ';' + $installDir
        } else {
            $env:Path = $installDir
        }
    }

    if ($pathAdded) {
        Write-Host '  Added Vesper Code CLI to your user PATH.'
        try {
            if (-not ('VesperCodeInstaller.NativeMethods' -as [type])) {
                Add-Type -Namespace 'VesperCodeInstaller' -Name 'NativeMethods' -MemberDefinition @'
[DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam, uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);
'@
            }
            $result = [UIntPtr]::Zero
            [VesperCodeInstaller.NativeMethods]::SendMessageTimeout([IntPtr]0xffff, 0x001A, [UIntPtr]::Zero, 'Environment', 2, 5000, [ref]$result) | Out-Null
        } catch {
            # Best effort: new terminals pick up PATH changes after sign-in if broadcast fails.
        }
    } else {
        Write-Host '  Vesper Code CLI is already on your user PATH.'
    }

    Write-Host ''
    Write-Host "  Done! Type 'vesper' to start." -ForegroundColor Green
    Write-Host '  On first launch, sign in with GitHub to sync providers, models, and keys'
    Write-Host '  from your Vesper account.'
    Write-Host '  Docs: https://zstudio-lab.github.io/Vesper-Support/#cli-install'
    Write-Host ''
} catch {
    Write-Host ''
    Write-Host "  Installation failed: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host ''
    throw
}
