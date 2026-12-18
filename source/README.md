<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-cream-1600.png">
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-ink-1600.png">
    <img src="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-ink-1600.png" alt="Vesper" width="300">
  </picture>
</p>

<h3 align="center">Source code &amp; build scripts</h3>

This folder contains the source code and build scripts for **Vesper Desktop (Windows)**, **Vesper for Android**, **Vesper Code CLI**, and the helper installer scripts. See the [repository README](../README.md) for features, downloads, and the project overview.

Vesper is free software licensed under the **GNU General Public License v3.0 or later (GPL-3.0-or-later)**. See [LICENSE](LICENSE).

## Repository layout

| Path | Description |
| --- | --- |
| `electron/` | Electron main process, providers, MCP/tools, sync, and desktop services |
| `src/` | Windows desktop UI (React + Vite + Tailwind) |
| `shared/` | Shared TypeScript types and GitHub OAuth helpers |
| `android/` | Android app source (Kotlin + Jetpack Compose + Gradle) |
| `Vesper Code/` | Vesper Code CLI source (TypeScript + Ink + Bun build script) |
| `installer-dotnet/` | Small Windows web-bootstrap installer source (C# WinForms) |
| `build/` | NSIS installer hook script |
| `public/`, `resources/` | App icons and static assets |

## Not included

For security and repository hygiene, the following are **not** part of the open-source tree:

- Android release keystore (`*.jks`) and signing passwords
- GitHub OAuth client secret (set via environment variable or use your own OAuth app)
- Built binaries: `.exe`, `.apk`, `dist/`, `dist-electron/`, `release/`
- Installed dependencies: `node_modules/`, Android `.gradle/`, `app/build/`
- Local machine configuration: `android/local.properties`, `.env*`
- The private `Something/` folder and `.backup/` snapshots
- Signing CSRs and release/signing credentials

## Build from source

### Prerequisites

- **Node.js 20+** and npm for desktop and CLI
- **Bun** (`bun`) for building the standalone `vesper.exe` CLI
- **JDK 17** and **Android SDK Platform 35 / Build-Tools** for Android
- Windows for packaging the Windows installer; .NET Framework 4.x `csc.exe` for `VesperInstaller.exe`

### Windows desktop

```powershell
npm ci
npm run build          # Vite renderer + Electron TypeScript build
npm run dev            # Run in development
npm run package:win    # Build Windows installer into release/
```

### Vesper Code CLI

```powershell
cd "Vesper Code"
npm ci
npm run build
npm run build:exe      # Produces dist/vesper.exe using Bun
```

Run from source with `npm run dev` or `npm start`.

### Android

```powershell
cd android
$env:JAVA_HOME = "C:\path\to\jdk17"
$env:ANDROID_HOME = "C:\path\to\android-sdk"
.\gradlew.bat assembleRelease --offline
```

For a properly signed release APK, provide your own keystore through environment variables:

```powershell
$env:VESPER_KEYSTORE_PATH = "C:\path\to\your-release.jks"
$env:VESPER_KEYSTORE_PASSWORD = "your-store-password"
$env:VESPER_KEY_ALIAS = "your-key-alias"
$env:VESPER_KEY_PASSWORD = "your-key-password"
.\gradlew.bat assembleRelease --offline
```

If no keystore variables are set, release builds fall back to the local debug signing key (for testing only). Never commit a production keystore or its passwords.

### Windows web-bootstrap installer

```powershell
cd installer-dotnet
.\build.ps1
```

Output: `release\VesperInstaller.exe`.

## OAuth and API key configuration

Vesper does not ship with any model-provider API keys. Users add their own keys through Settings (BYOK), or use local Ollama.

For GitHub sign-in, the desktop app and CLI use the public client ID in `shared/githubAuth.ts`. The OAuth client secret is intentionally omitted. To build or run with GitHub sign-in enabled, create your own GitHub OAuth App (or use the project's app with a secret supplied locally) and set:

```powershell
$env:VESPER_GITHUB_CLIENT_ID = "your-client-id"
$env:VESPER_GITHUB_CLIENT_SECRET = "your-client-secret"
```

Android device-flow sign-in uses the public client ID in `android/app/src/main/java/com/vesper/android/network/GitHubSyncManager.kt` and does not use a client secret. You may replace it with your own OAuth App client ID for your builds.

## License

Copyright (c) 2026 Vesper contributors.

This program is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version**.

This program is distributed in the hope that it will be useful, but **WITHOUT ANY WARRANTY**; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the [GNU General Public License](LICENSE) for more details.
