<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-cream-1600.png">
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-ink-1600.png">
    <img src="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-ink-1600.png" alt="Vesper" width="360">
  </picture>
</p>

<p align="center">
  <strong>The open-source AI workspace</strong><br>
  Chat, Cowork, and Code with your own API keys or local models — on Windows, Android, and the terminal.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--or--later-3fb950?style=for-the-badge&labelColor=141413" alt="License: GPL-3.0-or-later"></a>
  <a href="https://github.com/ZStudio-lab/Vesper/releases/tag/v1.2.5"><img src="https://img.shields.io/badge/release-v1.2.5-7aa2ff?style=for-the-badge&labelColor=141413&logo=github&logoColor=white" alt="Latest release v1.2.5"></a>
  <a href="https://github.com/ZStudio-lab/Vesper/releases/tag/cli-v1.2.1"><img src="https://img.shields.io/badge/CLI-v1.2.1-d97757?style=for-the-badge&labelColor=141413&logo=windows-terminal&logoColor=white" alt="Vesper Code CLI v1.2.1"></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20Android-d97757?style=for-the-badge&labelColor=141413&logo=windows&logoColor=white" alt="Platforms: Windows and Android">
  <a href="https://github.com/ZStudio-lab/Vesper/stargazers"><img src="https://img.shields.io/github/stars/ZStudio-lab/Vesper?style=for-the-badge&labelColor=141413&color=7aa2ff&logo=github&logoColor=white" alt="GitHub stars"></a>
</p>

<p align="center">
  <a href="https://zstudio-lab.github.io/Vesper/"><strong>Website</strong></a> &nbsp;·&nbsp;
  <a href="https://zstudio-lab.github.io/Vesper/download.html"><strong>Download</strong></a> &nbsp;·&nbsp;
  <a href="https://zstudio-lab.github.io/Vesper/support/"><strong>Support &amp; Docs</strong></a> &nbsp;·&nbsp;
  <a href="source/"><strong>Source</strong></a> &nbsp;·&nbsp;
  <a href="branding/README.md"><strong>Brand assets</strong></a>
</p>

---

Vesper is a calm, native workspace for deep writing, engineering, and research — plus **Vesper Code CLI** for the terminal and **Vesper for Android**. Bring your own Anthropic, OpenAI, Gemini, DeepSeek, NVIDIA NIM, OpenRouter, Groq, or local Ollama models with zero wrapper fees and zero middleman servers.

Everything is free and open-source under the **GNU GPL v3.0 or later (GPL-3.0-or-later)**. Read every line, build it yourself, modify it freely, and share it under the same license.

## Quick start

| Platform | Download | Requirements |
| --- | --- | --- |
| **Windows Desktop** | [VesperInstaller.exe](https://github.com/ZStudio-lab/Vesper/releases/download/v1.2.5/VesperInstaller.exe) · [Vesper.Setup.1.2.5.exe](https://github.com/ZStudio-lab/Vesper/releases/download/v1.2.5/Vesper.Setup.1.2.5.exe) | Windows 10/11 x64 |
| **Android** | [Vesper-1.2.5-android.apk](https://github.com/ZStudio-lab/Vesper/releases/download/v1.2.5/Vesper-1.2.5-android.apk) | Android 6.0+ |
| **Vesper Code CLI** | PowerShell install below · [npm `vesper-code-cli`](https://www.npmjs.com/package/vesper-code-cli) · [NuGet `Vesper.Cli`](https://www.nuget.org/packages/Vesper.Cli) | Windows 10/11 x64 |

### Vesper Code CLI

```powershell
irm https://zstudio-lab.github.io/Vesper/install.ps1 | iex
vesper
```

The installer downloads `vesper.exe` v1.2.1, verifies its SHA-256 checksum, installs it to `%LOCALAPPDATA%\Programs\Vesper Code\vesper.exe`, and adds that folder to your user PATH. No administrator rights required.

Or install from a package registry:

```bash
npm install -g vesper-code-cli
vesper
```

```powershell
dotnet tool install --global Vesper.Cli
vesper
```

## Features

### Desktop — Chat, Cowork & Code

- **One workspace, three modes** — Chat, Cowork, and Code share projects, files, and your encrypted key vault.
- **Quick Entry** — press `Alt + Space` from anywhere on Windows to summon a lightweight floating bar.
- **Artifacts & Workspaces** — draft documents, diagrams, and interactive prototypes beside the conversation.
- **BYOK models** — connect Anthropic, OpenAI, Gemini, DeepSeek, NVIDIA NIM, OpenRouter, Groq, or custom OpenAI/Anthropic-compatible endpoints; run 100% offline with Ollama.
- **Non-hijacking Screen Control** — a separate Vesper AI Cursor, coordinatized screenshots, Windows UI Automation tree, and an on-screen Stop button without touching your physical mouse.
- **Real-time Whisper.cpp speech** — local dictation with a live waveform, mic meter, device switcher, and language selector.
- **Video, Office & plugins** — FFmpeg video artifacts, Word/Excel/PowerPoint creation and inspection, plus Claude Plugins and MCP connectors.
- **Private by architecture** — provider keys encrypted locally on your device, optional GitHub cloud sync, explicit approval before tools run, and automatic `/compact` context compression.

### Android

- Native **Kotlin + Jetpack Compose** client for Android 6.0+.
- Refactored home screen with a model pill, focused composer, 2×2 Quick Start cards, and **Vesper's choice**.
- Quick Entry home-screen widget, Web Search, voice dictation, and encrypted API key sync across devices.
- Adaptive launcher icon with themed monochrome support.

### Vesper Code CLI

- Terminal coding agent powered by Vesper Cowork — built with TypeScript, Ink, and Bun.
- Signs in with the same GitHub account as Vesper Desktop and loads synced providers, models, preferences, and encrypted keys.
- Automatically detects provider model changes on startup, every 10 minutes, and on demand with `/models refresh`.
- Interactive chat, `-p` print mode, sessions, tools & permission modes, context compaction, plugins, export, mouse-friendly scrolling, and copy.
- Background update checks with a restart-to-update prompt (`Alt+U` or click).

### Bring your own keys

| Provider | Highlights |
| --- | --- |
| **Anthropic** | Claude Opus, Sonnet, and Haiku with extended thinking and vision |
| **OpenAI** | GPT and reasoning models, multimodal chat, voice dictation |
| **Google Gemini** | Long-context documents, PDFs, and visual references |
| **DeepSeek** | Reasoner and Chat with collapsible thought traces |
| **NVIDIA NIM** | Nemotron, Llama, and Qwen on accelerated NIM inference |
| **OpenRouter / Groq** | Multi-model catalogs and high-speed inference |
| **Ollama (local)** | 100% on-device models with zero external requests |
| **Custom providers** | Any OpenAI-compatible or Anthropic-compatible endpoint |

## Open source

The repository contains the website plus the complete open-source tree under [`source/`](source/):

| Path | Contents |
| --- | --- |
| [`source/electron/`](source/electron/) · [`source/src/`](source/src/) · [`source/shared/`](source/shared/) | Windows desktop app (Electron + React + TypeScript) |
| [`source/android/`](source/android/) | Android app (Kotlin + Jetpack Compose) |
| [`source/Vesper Code/`](source/Vesper%20Code/) | Vesper Code CLI (TypeScript + Ink + Bun) |
| [`source/installer-dotnet/`](source/installer-dotnet/) | Windows web-bootstrap installer (C# WinForms) |
| [`branding/`](branding/) | Official Vesper wing logo, app icons, and social preview |
| [`install.ps1`](install.ps1) | Vesper Code CLI PowerShell installer |
| [`index.html`](index.html) · [`download.html`](download.html) | Official website and download pages (GitHub Pages) |
| [`support/`](support/) | Setup guide and documentation (formerly Vesper-Support) |

The open-source tree contains **source code and build scripts only**. Release binaries, signing keys/keystores, OAuth client secrets, local build outputs, and private folders are intentionally excluded.

### Build from source

```powershell
git clone https://github.com/ZStudio-lab/Vesper.git
cd Vesper/source

# Windows desktop
npm ci
npm run build
npm run package:win

# Vesper Code CLI
cd "Vesper Code"
npm ci
npm run build
npm run build:exe

# Android
cd ../android
./gradlew assembleRelease
```

Full prerequisites, OAuth environment variables (`VESPER_GITHUB_CLIENT_ID`, `VESPER_GITHUB_CLIENT_SECRET`), Android keystore environment variables, and installer build steps are documented in [`source/README.md`](source/README.md).

## Contributing

Contributions are welcome — bug reports, UI polish, provider integrations, docs, and Android/desktop improvements. Open an issue or pull request, keep commits focused, and never commit keys, keystores, secrets, or build artifacts. By contributing you agree your changes are licensed under GPL-3.0-or-later.

## Credits

Built by **Zerith** and the Vesper contributors.

Inspired by the open-source community and the tools that came before it — with thanks to [OpenCode](https://opencode.ai), Claude Desktop, and the wider AI ecosystem. Ecosystem credits: [OpenCode](https://opencode.ai), [DeepSeek](https://www.deepseek.com), and [NVIDIA](https://www.nvidia.com).

## License

Copyright &copy; 2026 Vesper contributors.

Vesper is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version**. It is distributed in the hope that it will be useful, but **WITHOUT ANY WARRANTY**; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See [LICENSE](LICENSE) for the full terms. Third-party dependencies remain under their own licenses.

<p align="center">
  <img src="branding/png/vesper-mark-coral-1024.png" alt="Vesper wing mark" width="38">
</p>

<p align="center">
  <em>Software is better when it's built in the open.</em>
</p>
