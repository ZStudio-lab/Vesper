# VesperInstaller (Windows web installer)

Tiny WinForms bootstrapper (~54 KB) that downloads the latest `Vesper.Setup.<version>.exe` from
GitHub Releases and runs it silently (`/S`).

## Build

Do **not** run `dotnet build VesperInstaller.cs` — file-based .NET apps do not reference
WinForms/System.Drawing and NuGet restore also needs space on `C:`.

Build offline with the built-in .NET Framework compiler instead:

```powershell
.\build.ps1
```

Output: `..\release\VesperInstaller.exe` (icon embedded, fallback URL pointing at the current
`v1.3.1` release).

Manual equivalent:

```powershell
C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:winexe /optimize+ `
  /win32icon:..\release\.icon-ico\icon.ico /out:..\release\VesperInstaller.exe `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll VesperInstaller.cs
```
