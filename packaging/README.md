# Vesper Package Distribution

Build definitions for distributing **Vesper Code CLI v1.2.1** through npm and NuGet.

## Packages

| Registry | Package | Command after install | Contents |
|---|---|---|---|
| npm | `vesper-code-cli@1.2.1` | `vesper` | Node.js ESM CLI bundle (`dist/vesper.mjs`) with `ink`, `react`, `chalk`, `uuid` dependencies |
| NuGet | `Vesper.Cli@1.2.1` | `vesper` (via `dotnet tool`) | Lightweight .NET 8 tool wrapper around the self-contained Windows x64 `vesper.exe` |

Both packages expose the command `vesper` and use the GPL-3.0-or-later license.

## npm package

Source lives in [`source/Vesper Code/`](../source/Vesper%20Code/).

```powershell
cd "source/Vesper Code"
npm ci
npm run build
npm pack --pack-destination ..\..\release
# Creates release\vesper-code-cli-1.2.1.tgz
```

Publish (requires an authenticated npm account with access to the unscoped package name):

```powershell
cd "source/Vesper Code"
npm publish --access public
```

Or with a granular/automation token:

```powershell
$env:NODE_AUTH_TOKEN = '<npm-token>'
npm publish --access public --//registry.npmjs.org/:_authToken=$env:NODE_AUTH_TOKEN
```

Install after publishing:

```powershell
npm install -g vesper-code-cli
vesper
```

## NuGet package

Build project: [`nuget/Vesper.Cli/`](nuget/Vesper.Cli/). It packs the Windows x64 `vesper.exe` from the `cli-v1.2.1` release under `tools/net8.0/any/vesper.exe` and a small C# launcher that runs it.

```powershell
# Put vesper.exe at release\vesper.exe first (or pass -VesperExe)
.\nuget\build.ps1
# Creates release\Vesper.Cli.1.2.1.nupkg
```

Publish (requires a nuget.org API key):

```powershell
dotnet nuget push release\Vesper.Cli.1.2.1.nupkg `
  --api-key $env:NUGET_API_KEY `
  --source https://api.nuget.org/v3/index.json
```

Install after publishing:

```powershell
dotnet tool install --global Vesper.Cli
vesper
```

## Notes

- Neither registry has credentials configured in this workspace, so the built packages are ready locally at:
  - `release/vesper-code-cli-1.2.1.tgz`
  - `release/Vesper.Cli.1.2.1.nupkg`
- The NuGet package contains the full self-contained `vesper.exe` (~116 MB uncompressed, ~56 MB package) and is Windows x64 only. On macOS/Linux use the npm package (`https://www.npmjs.com/package/vesper-code-cli` once published).
- Unscoped npm names `vesper`, `vesper-code`, and `vesper-cli` are already owned by unrelated projects; `vesper-code-cli` was available at build time. On NuGet, `Vesper.Cli` was available at build time.
