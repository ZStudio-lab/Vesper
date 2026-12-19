<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-cream-1600.png">
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-ink-1600.png">
    <img src="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-ink-1600.png" alt="Vesper" width="300">
  </picture>
</p>

<h3 align="center">Vesper Code CLI (.NET tool)</h3>

<p align="center">
  <strong>Terminal AI coding agent powered by Vesper Cowork.</strong><br>
  Free and open-source software under the GNU GPL v3.0 or later.
</p>

## Install

```powershell
dotnet tool install --global Vesper.Cli
vesper
```

Package page: https://www.nuget.org/packages/Vesper.Cli — this is a lightweight .NET tool wrapper around the self-contained Windows x64 `vesper.exe` executable. Requires Windows 10/11 x64 and the .NET 8 runtime (or newer).

For the direct PowerShell installer see
[Vesper Code CLI install](https://zstudio-lab.github.io/Vesper-Support/#cli-install).
For Node.js on other platforms use `npm install -g vesper-code-cli`
(https://www.npmjs.com/package/vesper-code-cli).

## Features

- Signs in with the same GitHub account as Vesper Desktop and loads synced providers, models, preferences, and encrypted API keys.
- Automatically detects provider model list changes on startup, every 10 minutes, and on demand with `/models refresh`.
- Interactive chat, `-p` print mode, sessions, tools and permission modes, context compaction, plugins, export, and mouse-friendly scrolling.
- Works with Anthropic, OpenAI, Google Gemini, DeepSeek, NVIDIA NIM, OpenRouter, Groq, local Ollama, and custom OpenAI/Anthropic-compatible endpoints.
- Background update checks with a restart-to-update prompt.

## Links

- [Website](https://zstudio-lab.github.io/Vesper/)
- [Documentation](https://zstudio-lab.github.io/Vesper-Support/#cli-install)
- [Source code](https://github.com/ZStudio-lab/Vesper/tree/main/source/Vesper%20Code)
- [Releases](https://github.com/ZStudio-lab/Vesper/releases)

## License

GPL-3.0-or-later. See [LICENSE](https://github.com/ZStudio-lab/Vesper/blob/main/LICENSE). Vesper Code is provided **WITHOUT ANY WARRANTY**.
