import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { CLI_VERSION } from './version';

const RELEASES_API = 'https://api.github.com/repos/ZStudio-lab/Vesper/releases?per_page=100';

export interface CliUpdateInfo {
  version: string;
  downloadUrl: string;
  assetName: string;
  digest?: string;
  releaseUrl?: string;
}

export interface CliUpdateReady {
  version: string;
  filePath: string;
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  digest?: string | null;
}

interface GitHubRelease {
  tag_name?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

function parseStrictSemver(value: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/i.exec(String(value || '').trim());
  if (!match) return null;
  return [parseInt(match[1], 10), parseInt(match[2], 10), parseInt(match[3], 10)];
}

export function compareSemver(a: string, b: string): number {
  const pa = parseStrictSemver(a);
  const pb = parseStrictSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    const diff = pa[i] - pb[i];
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * Auto-update only applies to the standalone Windows executable. Running from
 * source via node/tsx must never replace the node binary.
 */
export function canAutoUpdateCli(): boolean {
  if (process.platform !== 'win32') return false;
  if (process.env.VESPER_DISABLE_UPDATER === '1') return false;
  const base = path.basename(process.execPath || '').toLowerCase().replace(/\.exe$/, '');
  return base === 'vesper';
}

/**
 * Checks GitHub releases for the newest non-draft, non-prerelease `cli-vX.Y.Z`
 * release whose version is strictly newer than the running CLI version.
 */
export async function checkForCliUpdate(
  currentVersion = CLI_VERSION
): Promise<CliUpdateInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(RELEASES_API, {
      headers: {
        'User-Agent': 'Vesper-Code',
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const releases = (await res.json()) as GitHubRelease[];
    if (!Array.isArray(releases)) return null;

    const cliReleases = releases
      .filter((rel) => {
        if (!rel || rel.draft || rel.prerelease) return false;
        const tag = String(rel.tag_name || '');
        return /^cli-v\d+\.\d+\.\d+$/i.test(tag);
      })
      .map((rel) => ({
        rel,
        version: String(rel.tag_name || '').replace(/^cli-v/i, ''),
      }))
      .filter((x) => parseStrictSemver(x.version) !== null)
      .sort((a, b) => compareSemver(b.version, a.version));

    const latest = cliReleases[0];
    if (!latest) return null;
    if (compareSemver(latest.version, currentVersion) <= 0) return null;

    const exeAssets = (latest.rel.assets || []).filter(
      (a) => typeof a.browser_download_url === 'string' && /\.exe$/i.test(String(a.name || ''))
    );
    const asset =
      exeAssets.find((a) => String(a.name || '').toLowerCase() === 'vesper.exe') ||
      exeAssets.find((a) => /vesper.*\.exe$/i.test(String(a.name || ''))) ||
      exeAssets[0];
    if (!asset?.browser_download_url) return null;

    return {
      version: latest.version,
      downloadUrl: asset.browser_download_url,
      assetName: asset.name || 'vesper.exe',
      digest: asset.digest || undefined,
      releaseUrl: latest.rel.html_url,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadCliUpdate(info: CliUpdateInfo): Promise<CliUpdateReady> {
  const dir = path.join(os.tmpdir(), 'vesper-code-update');
  fs.mkdirSync(dir, { recursive: true });
  const safeVersion = info.version.replace(/[^0-9a-zA-Z._-]/g, '-');
  const filePath = path.join(dir, `vesper-${safeVersion}.exe`);

  const res = await fetch(info.downloadUrl, {
    headers: { 'User-Agent': 'Vesper-Code' },
    redirect: 'follow',
  });
  if (!res.ok) {
    throw new Error(`Update download failed (${res.status}).`);
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length < 1024 * 1024) {
    throw new Error('Downloaded update is unexpectedly small.');
  }

  const expected = String(info.digest || '').trim();
  if (/^sha256:[0-9a-f]{64}$/i.test(expected)) {
    const actualHex = crypto.createHash('sha256').update(bytes).digest('hex');
    const expectedHex = expected.slice('sha256:'.length).toLowerCase();
    if (actualHex.toLowerCase() !== expectedHex) {
      throw new Error('Update checksum verification failed.');
    }
  }

  const tmpPath = `${filePath}.download`;
  fs.writeFileSync(tmpPath, bytes);
  try {
    fs.renameSync(tmpPath, filePath);
  } catch {
    fs.copyFileSync(tmpPath, filePath);
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup failure
    }
  }
  return { version: info.version, filePath };
}

function psQuote(value: string): string {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Spawns a detached helper that waits for this process to exit, swaps the
 * downloaded executable into place, relaunches it with the same arguments and
 * working directory, then cleans up the temporary update files.
 */
export function restartToApplyCliUpdate(ready: CliUpdateReady): boolean {
  if (!canAutoUpdateCli()) return false;
  const execPath = process.execPath;
  const updateDir = path.dirname(ready.filePath);
  const helperPath = path.join(updateDir, 'apply-vesper-update.ps1');
  const cwd = process.cwd();
  const args = process.argv.slice(2);
  const argList = args.map((a) => psQuote(a)).join(', ');
  const script = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    `$pidToWait = ${process.pid}`,
    `$target = ${psQuote(execPath)}`,
    `$source = ${psQuote(ready.filePath)}`,
    `$cwd = ${psQuote(cwd)}`,
    '$deadline = (Get-Date).AddSeconds(20)',
    'while ((Get-Date) -lt $deadline) {',
    '  if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }',
    '  Start-Sleep -Milliseconds 200',
    '}',
    'Start-Sleep -Milliseconds 250',
    '$copied = $false',
    'for ($i = 0; $i -lt 60; $i++) {',
    '  try {',
    '    Copy-Item -LiteralPath $source -Destination $target -Force -ErrorAction Stop',
    '    $copied = $true',
    '    break',
    '  } catch { Start-Sleep -Milliseconds 250 }',
    '}',
    'if ($copied) {',
    '  Start-Sleep -Milliseconds 250',
    `  $updArgs = @(${argList})`,
    '  if ($updArgs.Count -gt 0) {',
    '    Start-Process -FilePath $target -ArgumentList $updArgs -WorkingDirectory $cwd',
    '  } else {',
    '    Start-Process -FilePath $target -WorkingDirectory $cwd',
    '  }',
    '}',
    'Remove-Item -LiteralPath $source -Force -ErrorAction SilentlyContinue',
    `Remove-Item -LiteralPath ${psQuote(helperPath)} -Force -ErrorAction SilentlyContinue`,
    '',
  ].join('\r\n');

  try {
    fs.writeFileSync(helperPath, `\uFEFF${script}`, 'utf8');
    const child = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-WindowStyle',
        'Hidden',
        '-File',
        helperPath,
      ],
      {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }
    );
    child.unref();
    return true;
  } catch {
    try {
      fs.unlinkSync(helperPath);
    } catch {
      // ignore
    }
    return false;
  }
}
