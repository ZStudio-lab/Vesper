# Vesper

**Fast, private, open-source AI workspace for Windows & Android, plus Vesper Code CLI for the terminal.**

Vesper is free software licensed under the **GNU General Public License v3.0 or later (GPL-3.0-or-later)**. See [LICENSE](LICENSE).

- **Website:** https://zstudio-lab.github.io/Vesper/
- **Download (Windows & Android):** https://zstudio-lab.github.io/Vesper/download.html
- **Source code & build scripts:** [`source/`](source/)
- **Open-source & build documentation:** https://zstudio-lab.github.io/Vesper-Support/#opensource
- **Desktop v1.2.5:** https://github.com/ZStudio-lab/Vesper/releases/tag/v1.2.5
- **Vesper Code CLI v1.2.1:** https://github.com/ZStudio-lab/Vesper/releases/tag/cli-v1.2.1
- **Vesper Code CLI docs:** https://zstudio-lab.github.io/Vesper-Support/#cli-install

## Install Vesper Code CLI (Windows PowerShell)

```powershell
irm https://zstudio-lab.github.io/Vesper/install.ps1 | iex
```

The installer downloads `vesper.exe` v1.2.1, verifies its SHA-256 checksum, installs it to
`%LOCALAPPDATA%\Programs\Vesper Code\vesper.exe`, and adds that folder to your user PATH so the
app is available as the `vesper` command. Then run:

```powershell
vesper
```

## Open source

The repository contains the website plus the complete open-source tree under [`source/`](source/):

- Windows desktop app (Electron + React + TypeScript)
- Android app (Kotlin + Jetpack Compose)
- Vesper Code CLI (TypeScript + Ink + Bun)
- Windows installer scripts

The open-source tree contains **source code and build scripts only**. Release binaries, signing keys,
keystores, OAuth client secrets, local build outputs, and private/internal folders are not committed.
Build instructions are in [`source/README.md`](source/README.md).

## License

Copyright &copy; 2026 Vesper contributors.

Vesper is free software: you can redistribute it and/or modify it under the terms of the GNU General
Public License as published by the Free Software Foundation, either version 3 of the License, or (at
your option) any later version. It is distributed in the hope that it will be useful, but **WITHOUT
ANY WARRANTY**; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR
PURPOSE. See [LICENSE](LICENSE) for details.
