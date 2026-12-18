import { spawn } from 'child_process';

export interface ClipboardResult {
  ok: boolean;
  error?: string;
}

interface RunResult {
  ok: boolean;
  error?: string;
}

function runClipboardCommand(
  command: string,
  args: string[],
  input: string,
  timeoutMs = 10000
): Promise<RunResult> {
  return new Promise((resolve) => {
    let settled = false;
    let stderr = '';
    const done = (result: RunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(command, args, {
        stdio: ['pipe', 'ignore', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      resolve({ ok: false, error: (err as Error)?.message || String(err) });
      return;
    }
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {}
      done({ ok: false, error: `${command} timed out` });
    }, timeoutMs);
    child.on('error', (err) => done({ ok: false, error: err.message }));
    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        if (stderr.length < 600) stderr += String(chunk);
      });
    }
    child.on('close', (code) => {
      if (code === 0) done({ ok: true });
      else done({ ok: false, error: stderr.trim() || `${command} exited with code ${code}` });
    });
    try {
      child.stdin?.on('error', () => {});
      child.stdin?.end(input, 'utf8');
    } catch (err) {
      done({ ok: false, error: (err as Error)?.message || String(err) });
    }
  });
}

const WINDOWS_SET_CLIPBOARD_SCRIPT = [
  "$ErrorActionPreference='Stop'",
  '$reader=[System.IO.StreamReader]::new([Console]::OpenStandardInput(),[System.Text.Encoding]::UTF8)',
  '$t=$reader.ReadToEnd()',
  'try { Set-Clipboard -Value $t } catch { Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Clipboard]::SetText($t) }',
].join('; ');

async function copyOnWindows(text: string): Promise<RunResult> {
  const viaPowerShell = await runClipboardCommand(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      WINDOWS_SET_CLIPBOARD_SCRIPT,
    ],
    text,
    12000
  );
  if (viaPowerShell.ok) return viaPowerShell;
  const viaClip = await runClipboardCommand('clip.exe', [], text, 5000);
  if (viaClip.ok) return viaClip;
  return { ok: false, error: viaPowerShell.error || viaClip.error || 'Clipboard unavailable' };
}

/** Copy plain text to the OS clipboard. Never throws. */
export async function copyTextToClipboard(text: string): Promise<ClipboardResult> {
  const value = String(text ?? '');
  if (!value) return { ok: false, error: 'Nothing to copy.' };
  try {
    if (process.platform === 'win32') {
      const res = await copyOnWindows(value);
      return res.ok ? { ok: true } : { ok: false, error: res.error || 'Clipboard copy failed.' };
    }
    if (process.platform === 'darwin') {
      const res = await runClipboardCommand('pbcopy', [], value, 5000);
      return res.ok ? { ok: true } : { ok: false, error: res.error || 'Clipboard copy failed.' };
    }
    const candidates: Array<[string, string[]]> = [
      ['wl-copy', []],
      ['xclip', ['-selection', 'clipboard']],
      ['xsel', ['--clipboard', '--input']],
    ];
    let lastError = 'No clipboard utility found.';
    for (const [cmd, args] of candidates) {
      const res = await runClipboardCommand(cmd, args, value, 4000);
      if (res.ok) return { ok: true };
      lastError = res.error || lastError;
      if (!/ENOENT/i.test(lastError)) break;
    }
    return { ok: false, error: lastError };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || String(err) };
  }
}
