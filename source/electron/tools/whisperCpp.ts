import { app } from 'electron';
import { ChildProcess, execFile, spawn } from 'child_process';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';

const FALLBACK_ZIP_URL =
  'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip';
const MODEL_URL =
  'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin';

let setupPromise: Promise<{ exePath: string; serverPath: string | null; modelPath: string } | null> | null = null;
let serverProc: ChildProcess | null = null;
let serverPort = 0;
let serverStartPromise: Promise<number> | null = null;

function findFileRecursive(dir: string, targetNames: string[]): string | null {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  // Respect caller priority order (e.g. whisper-cli.exe before deprecated main.exe).
  for (const target of targetNames) {
    const lower = target.toLowerCase();
    for (const e of entries) {
      if (e.isFile() && e.name.toLowerCase() === lower) {
        return path.join(dir, e.name);
      }
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        const nested = findFileRecursive(path.join(dir, e.name), [target]);
        if (nested) return nested;
      }
    }
  }
  return null;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function downloadFile(url: string, destPath: string): Promise<void> {
  const res = await fetchWithTimeout(
    url,
    {
      headers: { 'User-Agent': 'Vesper-Desktop' },
      redirect: 'follow',
    },
    300_000
  );
  if (!res.ok || !res.body) {
    throw new Error(`Download failed (${res.status}) for ${url}`);
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.tmp`;
  try {
    const fileStream = fs.createWriteStream(tmpPath);
    await pipeline(
      Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream),
      fileStream
    );
    fs.renameSync(tmpPath, destPath);
  } catch (err) {
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

async function resolveWhisperZipUrl(): Promise<string> {
  try {
    const res = await fetchWithTimeout(
      'https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=8',
      { headers: { 'User-Agent': 'Vesper-Desktop' } },
      15_000
    );
    if (res.ok) {
      const releases = (await res.json()) as Array<{
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      }>;
      for (const rel of releases) {
        const asset = rel.assets?.find((a) => a.name === 'whisper-bin-x64.zip' && a.browser_download_url);
        if (asset?.browser_download_url) return asset.browser_download_url;
      }
    }
  } catch {
    // fallback
  }
  return FALLBACK_ZIP_URL;
}

async function ensureWhisperCppReady(
  downloadIfMissing = true
): Promise<{ exePath: string; serverPath: string | null; modelPath: string } | null> {
  if (process.platform !== 'win32') return null;

  const baseDir = path.join(app.getPath('userData'), 'whisper');
  const binDir = path.join(baseDir, 'bin');
  const modelPath = path.join(baseDir, 'models', 'ggml-tiny.bin');

  let exePath = findFileRecursive(binDir, ['whisper-cli.exe', 'main.exe']);
  let serverPath = findFileRecursive(binDir, ['whisper-server.exe']);
  if (exePath && fs.existsSync(modelPath) && fs.statSync(modelPath).size > 10_000_000) {
    return { exePath, serverPath, modelPath };
  }

  if (!downloadIfMissing) return null;
  if (setupPromise) return setupPromise;

  setupPromise = (async () => {
    try {
      if (!exePath) {
        const zipUrl = await resolveWhisperZipUrl();
        const zipPath = path.join(baseDir, 'whisper-bin-x64.zip');
        await downloadFile(zipUrl, zipPath);
        fs.mkdirSync(binDir, { recursive: true });
        await new Promise<void>((resolve, reject) => {
          const safeZip = zipPath.replace(/'/g, "''");
          const safeOut = binDir.replace(/'/g, "''");
          execFile(
            'powershell.exe',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              `Expand-Archive -LiteralPath '${safeZip}' -DestinationPath '${safeOut}' -Force`,
            ],
            { windowsHide: true, timeout: 60_000 },
            (err) => (err ? reject(err) : resolve())
          );
        });
        fs.rmSync(zipPath, { force: true });
        exePath = findFileRecursive(binDir, ['whisper-cli.exe', 'main.exe']);
        serverPath = findFileRecursive(binDir, ['whisper-server.exe']);
      }

      if (!fs.existsSync(modelPath) || fs.statSync(modelPath).size < 10_000_000) {
        await downloadFile(MODEL_URL, modelPath);
      }

      if (!exePath || !fs.existsSync(modelPath)) return null;
      return { exePath, serverPath, modelPath };
    } catch {
      return null;
    } finally {
      setupPromise = null;
    }
  })();

  return setupPromise;
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => (port ? resolve(port) : reject(new Error('No free port'))));
    });
    srv.on('error', reject);
  });
}

async function ensureWhisperServer(serverPath: string, modelPath: string): Promise<number> {
  if (serverProc && !serverProc.killed && serverPort > 0) {
    return serverPort;
  }
  if (serverStartPromise) return serverStartPromise;

  serverStartPromise = (async () => {
    const port = await getFreePort();
    const threads = String(Math.min(8, Math.max(2, os.cpus().length)));
    const proc = spawn(
      serverPath,
      [
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '-m',
        modelPath,
        '-t',
        threads,
        '-bo',
        '1',
        '-bs',
        '1',
        '-nt',
        '-sns',
        '-l',
        'auto',
      ],
      {
        cwd: path.dirname(serverPath),
        windowsHide: true,
        stdio: 'ignore',
      }
    );
    serverProc = proc;
    serverPort = port;
    const spawnState: { errorMessage: string | null } = { errorMessage: null };
    const getSpawnError = (): string | null => spawnState.errorMessage;
    proc.on('error', (err) => {
      spawnState.errorMessage = err.message;
      if (serverProc === proc) {
        serverProc = null;
        serverPort = 0;
      }
    });
    proc.on('exit', () => {
      if (serverProc === proc) {
        serverProc = null;
        serverPort = 0;
      }
    });

    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      if (getSpawnError()) break;
      if (proc.killed || proc.exitCode !== null) break;
      try {
        const res = await fetchWithTimeout(
          `http://127.0.0.1:${port}/`,
          { method: 'GET' },
          1_200
        );
        if (res.ok) {
          return port;
        }
      } catch {
        // waiting for server bind
      }
      await new Promise((r) => setTimeout(r, 80));
    }
    if (serverProc === proc) {
      serverProc = null;
      serverPort = 0;
    }
    try {
      if (!proc.killed) proc.kill();
    } catch {
      // ignore kill failure
    }
    const spawnError = getSpawnError();
    throw new Error(
      spawnError
        ? `Whisper server failed to start: ${spawnError}`
        : 'Whisper server failed to start in time'
    );
  })().finally(() => {
    serverStartPromise = null;
  });

  return serverStartPromise;
}

export async function warmupWhisperServer(allowDownload = false): Promise<void> {
  try {
    const ready = await ensureWhisperCppReady(allowDownload);
    if (ready?.serverPath) {
      await ensureWhisperServer(ready.serverPath, ready.modelPath);
    }
  } catch {
    // ignore warmup errors
  }
}

export function stopWhisperServer(): void {
  if (serverProc && !serverProc.killed) {
    try {
      serverProc.kill();
    } catch {
      // ignore
    }
  }
  serverProc = null;
  serverPort = 0;
}

function cleanTranscript(raw: string): string {
  return raw
    .replace(/\[BLANK_AUDIO\]/gi, '')
    .replace(/\(silence\)/gi, '')
    .replace(/\[music\]/gi, '')
    .replace(/\(music\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function debugAudioLog(...parts: unknown[]): void {
  const logPath = process.env.VESPER_AUDIO_DEBUG_LOG;
  if (!logPath) return;
  try {
    const line = `${new Date().toISOString()} ${parts
      .map((p) => (typeof p === 'string' ? p : JSON.stringify(p)))
      .join(' ')}\n`;
    fs.appendFileSync(logPath, line);
  } catch {
    // ignore debug log failures
  }
}

export async function transcribeWithWhisperCpp(
  audioBuf: Buffer,
  language = 'auto'
): Promise<{ text: string; engine: string } | null> {
  const t0 = Date.now();
  const ready = await ensureWhisperCppReady(true);
  debugAudioLog('whisper:start', { bytes: audioBuf.length, language, readyMs: Date.now() - t0, ready: ready ? { exe: ready.exePath, server: ready.serverPath, model: ready.modelPath } : null });
  if (!ready) return null;

  // Fast path: persistent in-memory whisper-server.exe (~100-250ms per request)
  if (ready.serverPath) {
    try {
      const port = await ensureWhisperServer(ready.serverPath, ready.modelPath);
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(audioBuf)], { type: 'audio/wav' }), 'dictation.wav');
      form.append('response_format', 'json');
      form.append('temperature', '0.0');
      form.append('language', language || 'auto');

      const res = await fetchWithTimeout(
        `http://127.0.0.1:${port}/inference`,
        {
          method: 'POST',
          body: form,
        },
        30_000
      );
      debugAudioLog('whisper:http', { port, status: res.status, ok: res.ok, ms: Date.now() - t0 });
      if (res.ok) {
        const data = (await res.json()) as { text?: string };
        const cleaned = cleanTranscript(data.text || '');
        debugAudioLog('whisper:http-json', { raw: JSON.stringify(data).slice(0, 300), cleaned, ms: Date.now() - t0 });
        if (cleaned) {
          return { text: cleaned, engine: 'Whisper.cpp (live)' };
        }
        return { text: '', engine: 'Whisper.cpp (live)' };
      }
      debugAudioLog('whisper:http-body', (await res.text()).slice(0, 300));
    } catch (err) {
      debugAudioLog('whisper:http-error', err instanceof Error ? err.message : String(err), 'ms', Date.now() - t0);
      // fallback to CLI if server fails
    }
  }

  // Fallback path: whisper-cli.exe with fast greedy decoding
  const wavPath = path.join(os.tmpdir(), `vesper-dict-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
  fs.writeFileSync(wavPath, audioBuf);

  try {
    const threads = String(Math.min(8, Math.max(2, os.cpus().length)));
    const stdout = await new Promise<string>((resolve, reject) => {
      debugAudioLog('whisper:cli-start', { exe: ready.exePath, wav: wavPath, ms: Date.now() - t0 });
      execFile(
        ready.exePath,
        ['-m', ready.modelPath, '-f', wavPath, '-t', threads, '-bo', '1', '-bs', '1', '-nt', '-sns', '-l', language || 'auto'],
        {
          cwd: path.dirname(ready.exePath),
          windowsHide: true,
          timeout: 30_000,
          maxBuffer: 4 * 1024 * 1024,
        },
        (err, out) => {
          debugAudioLog('whisper:cli-done', { err: err ? err.message : null, out: String(out || '').slice(0, 300), ms: Date.now() - t0 });
          if (err) reject(err);
          else resolve(out);
        }
      );
    });

    const cleaned = cleanTranscript(stdout);
    return { text: cleaned, engine: 'Whisper.cpp (tiny)' };
  } catch (err) {
    debugAudioLog('whisper:cli-error', err instanceof Error ? err.message : String(err), 'ms', Date.now() - t0);
    return null;
  } finally {
    fs.rmSync(wavPath, { force: true });
  }
}
