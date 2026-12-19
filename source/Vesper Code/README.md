<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-cream-1600.png">
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-ink-1600.png">
    <img src="https://raw.githubusercontent.com/ZStudio-lab/Vesper/main/branding/png/vesper-lockup-horizontal-ink-1600.png" alt="Vesper" width="300">
  </picture>
</p>

<h3 align="center">Vesper Code CLI</h3>

<p align="center">
  <strong>Terminal AI coding agent powered by Vesper Cowork.</strong><br>
  Free and open-source software under the GNU GPL v3.0 or later.
</p>

## Install

```bash
npm install -g vesper-code-cli
```

Then run:

```bash
vesper
```

Package page: https://www.npmjs.com/package/vesper-code-cli

Also available as a .NET tool on Windows: `dotnet tool install --global Vesper.Cli`.

Requires **Node.js 20+**. For the standalone Windows executable (no Node.js required), install from
[GitHub Releases](https://github.com/ZStudio-lab/Vesper/releases/tag/cli-v1.2.1) or use the
[PowerShell installer](https://zstudio-lab.github.io/Vesper/install.ps1).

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

GPL-3.0-or-later. See [LICENSE](LICENSE). Vesper Code is provided **WITHOUT ANY WARRANTY**.
