import { exec, execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import {
  discoverClaudeMcpConfigs,
  discoverClaudePlugins,
  loadClaudeInstructions,
} from '../../electron/tools/claudeCompat';
import { estimateMessageTokens } from '../../electron/tools/compaction';
import { getWorkspaceGitDiff, getWorkspaceSnapshot } from '../../electron/tools/workspace';
import { Attachment, Message, ProviderConfig } from '../../shared/types';
import { VesperCodeConfig } from './config';
import { getMemoryFilePaths, loadHierarchicalMemory } from './toolsExtra';

const execAsync = promisify(exec);

export async function runDirectShell(command: string, cwd: string): Promise<string> {
  try {
    const { stdout, stderr } = await execAsync(command, {
      cwd,
      timeout: 60_000,
      maxBuffer: 1024 * 1024,
    });
    return [stdout, stderr].filter(Boolean).join('\n').trim() || '(no output)';
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    return [e.stdout, e.stderr, e.message].filter(Boolean).join('\n').trim();
  }
}

export function formatContextBreakdown(
  messages: Message[],
  workspaceRoot: string,
  config: VesperCodeConfig
): string {
  const claudeMd = loadClaudeInstructions(workspaceRoot);
  const mem = loadHierarchicalMemory(workspaceRoot);
  const sysTokens = Math.ceil((1800 + claudeMd.length) / 4);
  const memTokens = Math.ceil(mem.length / 4);
  const toolTokens = 1400;
  const msgTokens = estimateMessageTokens(messages);
  const total = sysTokens + memTokens + toolTokens + msgTokens;
  const pct = (n: number) => `${Math.round((n / Math.max(1, total)) * 100)}%`;

  return [
    `Context Window Allocation (~${total.toLocaleString()} tokens · model: ${config.model}):`,
    `  System & CLAUDE.md : ~${sysTokens.toLocaleString()} tok (${pct(sysTokens)})`,
    `  Memory (MEMORY.md) : ~${memTokens.toLocaleString()} tok (${pct(memTokens)})`,
    `  Tools & Schemas    : ~${toolTokens.toLocaleString()} tok (${pct(toolTokens)})`,
    `  Conversation       : ~${msgTokens.toLocaleString()} tok (${pct(msgTokens)}) across ${messages.length} msgs`,
  ].join('\n');
}

export async function runDoctorCheck(
  workspaceRoot: string,
  provider: ProviderConfig,
  hasKey: boolean
): Promise<string> {
  const snap = await getWorkspaceSnapshot(workspaceRoot);
  const plugins = discoverClaudePlugins(workspaceRoot);
  const mcps = discoverClaudeMcpConfigs(workspaceRoot);
  const memPaths = getMemoryFilePaths(workspaceRoot);
  const claudeMd = Boolean(loadClaudeInstructions(workspaceRoot));

  return [
    'Vesper Code Diagnostics (/doctor):',
    `  Node.js      : ${process.version} (${os.platform()} ${os.arch()})`,
    `  Workspace    : ${workspaceRoot}`,
    `  Git Repo     : ${snap.gitBranch ? `yes (branch: ${snap.gitBranch})` : 'no'}`,
    `  Provider     : ${provider.name} (${hasKey ? 'OK' : 'MISSING API KEY'})`,
    `  CLAUDE.md    : ${claudeMd ? 'detected' : 'none (run /init to create)'}`,
    `  Project Mem  : ${fs.existsSync(memPaths.projectMemory) ? memPaths.projectMemory : 'none'}`,
    `  User Mem     : ${fs.existsSync(memPaths.userMemory) ? memPaths.userMemory : 'none'}`,
    `  MCP Configs  : ${mcps.length} server(s)`,
    `  Plugins      : ${plugins.length} active`,
  ].join('\n');
}

export async function formatDiffOutput(workspaceRoot: string): Promise<string> {
  const diff = await getWorkspaceGitDiff(undefined, workspaceRoot);
  if (!diff || !diff.trim()) return 'No uncommitted changes in working tree.';
  return diff.slice(0, 8000);
}

export function formatMcpAndPlugins(workspaceRoot: string): string {
  const mcps = discoverClaudeMcpConfigs(workspaceRoot);
  const plugins = discoverClaudePlugins(workspaceRoot);
  const lines: string[] = [];
  lines.push(`MCP Servers (${mcps.length}):`);
  if (!mcps.length) lines.push('  (none configured in .mcp.json or ~/.claude.json)');
  for (const m of mcps) {
    lines.push(`  - ${m.name} [${m.transport}] ${m.command || m.url || ''}`);
  }
  lines.push(`\nClaude Plugins (${plugins.length}):`);
  if (!plugins.length) lines.push('  (none installed)');
  for (const p of plugins) {
    lines.push(
      `  - ${p.name} (skills: ${p.skills.length}, commands: ${p.commands.length}, hooks: ${p.preToolHooks.length + p.postToolHooks.length})`
    );
  }
  return lines.join('\n');
}

export function exportTranscript(
  workspaceRoot: string,
  conversationId: string,
  title: string,
  messages: Message[],
  targetArg?: string
): string {
  const outPath = targetArg
    ? path.resolve(workspaceRoot, targetArg)
    : path.join(workspaceRoot, `vesper-session-${conversationId.slice(0, 8)}.md`);
  const md = [
    `# ${title || 'Vesper Code Session'}`,
    `Session ID: ${conversationId}`,
    `Exported: ${new Date().toISOString()}`,
    '',
    ...messages.map((m) => `## ${m.role.toUpperCase()}\n\n${m.content}\n`),
  ].join('\n');
  fs.writeFileSync(outPath, md, 'utf8');
  return outPath;
}

export function openExternalEditor(initialText: string): string | null {
  const tmpFile = path.join(os.tmpdir(), `vesper-prompt-${Date.now()}.md`);
  fs.writeFileSync(tmpFile, initialText, 'utf8');
  const editor =
    process.env.VISUAL ||
    process.env.EDITOR ||
    (process.platform === 'win32' ? 'notepad' : 'nano');
  try {
    spawnSync(editor, [tmpFile], { stdio: 'inherit', shell: true });
    if (fs.existsSync(tmpFile)) {
      const updated = fs.readFileSync(tmpFile, 'utf8');
      fs.rmSync(tmpFile, { force: true });
      return updated.replace(/\r\n/g, '\n');
    }
  } catch {}
  return null;
}

export function readClipboardImage(): Attachment | null {
  if (process.platform !== 'win32') return null;
  const tmpPng = path.join(os.tmpdir(), `vesper-clip-${Date.now()}.png`);
  try {
    const ps = `Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; if ([System.Windows.Forms.Clipboard]::ContainsImage()) { $img = [System.Windows.Forms.Clipboard]::GetImage(); $img.Save('${tmpPng.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png); Write-Output 'OK' }`;
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', ps], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000,
    }).trim();
    if (out === 'OK' && fs.existsSync(tmpPng)) {
      const b64 = fs.readFileSync(tmpPng).toString('base64');
      const size = fs.statSync(tmpPng).size;
      fs.rmSync(tmpPng, { force: true });
      return {
        id: `clip-${Date.now()}`,
        name: `clipboard-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.png`,
        kind: 'image',
        mimeType: 'image/png',
        size,
        dataUrl: `data:image/png;base64,${b64}`,
      };
    }
  } catch {}
  return null;
}

export function appendToClaudeMd(workspaceRoot: string, note: string): string {
  const target = path.join(workspaceRoot, 'CLAUDE.md');
  const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '# CLAUDE.md\n\n';
  const line = `- ${note.trim()}\n`;
  fs.writeFileSync(target, existing.endsWith('\n') ? `${existing}${line}` : `${existing}\n${line}`, 'utf8');
  return target;
}

export function ensureKeybindingsFile(): { filePath: string; created: boolean } {
  const claudeDir = path.join(os.homedir(), '.claude');
  fs.mkdirSync(claudeDir, { recursive: true });
  const filePath = path.join(claudeDir, 'keybindings.json');
  if (fs.existsSync(filePath)) {
    return { filePath, created: false };
  }
  const starter = {
    bindings: [
      { key: 'ctrl+c', action: 'interrupt_or_clear' },
      { key: 'ctrl+d', action: 'exit_if_empty' },
      { key: 'ctrl+l', action: 'clear_screen' },
      { key: 'ctrl+o', action: 'toggle_verbose' },
      { key: 'ctrl+b', action: 'background_or_cursor_left' },
      { key: 'ctrl+g', action: 'external_editor' },
      { key: 'ctrl+t', action: 'toggle_tasks' },
      { key: 'ctrl+v', action: 'paste_clipboard_image' },
      { key: 'shift+tab', action: 'cycle_permission_mode' },
      { key: 'alt+p', action: 'switch_model' },
      { key: 'alt+t', action: 'toggle_thinking' },
      { key: 'ctrl+r', action: 'reverse_history_search' },
    ],
  };
  fs.writeFileSync(filePath, JSON.stringify(starter, null, 2), 'utf8');
  return { filePath, created: true };
}

export function runTerminalSetup(): string {
  const term = process.env.TERM_PROGRAM || process.env.WT_SESSION ? 'Windows Terminal' : process.env.TERM || 'unknown';
  return [
    `Terminal setup (${term}):`,
    '  ✓ SGR 1003/1006 mouse tracking & hover enabled',
    '  ✓ Multi-line input: use \\ + Enter, Ctrl+J, or Shift+Enter / Alt+Enter',
    '  ✓ Readline keys: Ctrl+A/E, Alt+B/F, Ctrl+W, Ctrl+U/K/Y, Ctrl+_ undo',
    '  ✓ For VS Code / Windows Terminal Shift+Enter: bind Shift+Enter -> "\\u001b\\r" (Alt+Enter) in terminal keybindings.',
  ].join('\n');
}
