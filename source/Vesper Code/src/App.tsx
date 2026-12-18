import fs from 'fs';
import os from 'os';
import path from 'path';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Text, useApp, useInput, useStdout } from 'ink';
import { v4 as uuidv4 } from 'uuid';
import { fetchProviderModels } from '../../electron/providers';
import { compactMessagesIfNeeded, estimateMessageTokens } from '../../electron/tools/compaction';
import { discoverClaudeMcpConfigs, discoverClaudePlugins, loadClaudeInstructions } from '../../electron/tools/claudeCompat';
import { spawnSync } from 'child_process';
import { getWorkspaceSnapshot } from '../../electron/tools/workspace';
import {
  Attachment,
  CloudUserInfo,
  Conversation,
  Message,
  ModelInfo,
  ProviderConfig,
  ProviderId,
  ToolCallRecord,
} from '../../shared/types';
import {
  ACCOUNT_REFRESH_INTERVAL_MS,
  AccountSnapshot,
  MODEL_REFRESH_INTERVAL_MS,
  clearAccountData,
  diffCatalogs,
  fetchAccountSnapshot,
  formatCatalogDiff,
  loadAccountBootstrap,
  modelCatalogSignature,
  saveLiveModelEntries,
} from './account';
import { ApprovalRequest, AskRequest, PlanState, preparePromptInput, runAgentTurn } from './agent';
import { clearCliSession, CliAuthSession, readCliSession, runGitHubCliLogin, verifyCliSession } from './auth';
import { getAutocompleteItems } from './autocomplete';
import { CheckpointManager } from './checkpoints';
import { copyTextToClipboard } from './clipboard';
import { formatCliError } from './errors';
import { getLayoutRect, MouseEventInfo, rectContainsCell, useTerminalMouse } from './useMouse';
import {
  EffortLevel,
  findSession,
  listSessions,
  loadClaudeSettingsFile,
  loadConfig,
  PermissionMode,
  pickDefaultModel,
  rankModelsForProvider,
  resolveModelAlias,
  saveApiKey,
  saveConfig,
  saveSession,
  VesperCodeConfig,
} from './config';
import {
  backspaceAtCursor,
  createInputState,
  deleteForwardAtCursor,
  deleteTokenBefore,
  deleteWordAfter,
  deleteWordBefore,
  insertTextAtCursor,
  InputState,
  killToEnd,
  killToStart,
  moveEnd,
  moveHome,
  moveLeft,
  moveLineUp,
  moveRight,
  moveToEnd,
  moveWordLeft,
  moveWordRight,
  undoInput,
  yankKillRing,
  yankPop,
} from './inputBuffer';
import { loadHierarchicalMemory, saveMemoryNote } from './toolsExtra';
import { CLI_VERSION } from './version';
import {
  canAutoUpdateCli,
  checkForCliUpdate,
  downloadCliUpdate,
  restartToApplyCliUpdate,
  CliUpdateReady,
} from './updater';

function setTerminalTitle(title: string) {
  try {
    process.title = title;
    if (process.stdout.isTTY) process.stdout.write(`\x1b]0;${title}\x07`);
  } catch {}
}

const VESPER_LOGO_FRAMES = [
  ["  ▄▄▄▄    ", "  ██▀██▄  ", "  ██       ", "▄█████▀▀   "],
  ["  ███▄    ", "  ██▀██▄  ", "  ██ ▀█▄  ", "▄██████▀▀  "],
  ["  ███▄    ", "  ██▀██▄  ", "  ██ ▄██▄ ", "▄█████▀▀▀ "],
];
const VESPER_LOGO_FINAL_FRAME = VESPER_LOGO_FRAMES.length - 1;
const VESPER_LOGO_ANIMATION_MS = 4000;
const VESPER_LOGO_SEQUENCE = [0, 1, 2, 1];
const VESPER_LOGO_STEP_MS = 120;

const CUTE_STATUS_VERBS = [
  { label: 'thinking...', color: '#F29D7E' },
  { label: 'processing...', color: '#7C8CFF' },
  { label: 'analyzing...', color: '#34D399' },
  { label: 'crafting...', color: '#D97757' },
  { label: 'reasoning...', color: '#F472B6' },
];

const VESPER_TIPS = [
  'Press ? for shortcuts',
  'Ctrl+S stashes/restores your draft',
  'Ctrl+G opens prompt in $EDITOR',
  '/compact summarizes long conversations',
  'Shift+Tab cycles permission modes',
  'Mouse wheel scrolls chat · click a message to copy · drag to select text',
];

const MOUSE_WHEEL_STEP = 3;

const graphemeSegmenter =
  typeof Intl !== 'undefined' && (Intl as any).Segmenter
    ? new (Intl as any).Segmenter(undefined, { granularity: 'grapheme' })
    : null;

const VESPER_LOGO_WIDTH = Math.max(...VESPER_LOGO_FRAMES.flat().map((l) => displayWidth(l)));

function splitGraphemes(s: string): string[] {
  if (!s) return [];
  if (graphemeSegmenter) {
    return Array.from(graphemeSegmenter.segment(s), (part: any) => part.segment as string);
  }
  return Array.from(s);
}

function charDisplayWidth(input: string): number {
  if (!input) return 0;
  let w = 0;
  for (const cp of Array.from(input)) {
    const code = cp.codePointAt(0) || 0;
    if (
      code === 0x200d ||
      (code >= 0xfe00 && code <= 0xfe0f) ||
      (code >= 0x0300 && code <= 0x036f) ||
      (code >= 0x1ab0 && code <= 0x1aff) ||
      (code >= 0x1dc0 && code <= 0x1dff) ||
      (code >= 0x20d0 && code <= 0x20ff) ||
      (code >= 0xfe20 && code <= 0xfe2f)
    ) {
      continue;
    }
    if (code < 32 || (code >= 0x7f && code < 0xa0)) continue;
    if (
      (code >= 0x1100 && code <= 0x115f) ||
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) ||
      (code >= 0x1f300 && code <= 0x1faff) ||
      (code >= 0x20000 && code <= 0x3fffd)
    ) {
      w += 2;
    } else {
      w += 1;
    }
  }
  return w;
}

function displayWidth(s: string): number {
  let w = 0;
  for (const g of splitGraphemes(s)) w += charDisplayWidth(g);
  return w;
}

function wrapText(text: string, maxWidth: number): string[] {
  const width = Math.max(1, Math.floor(maxWidth));
  const out: string[] = [];
  for (const rawLine of String(text ?? '').split('\n')) {
    if (rawLine.length === 0) {
      out.push('');
      continue;
    }
    let row = '';
    let rowW = 0;
    for (const g of splitGraphemes(rawLine)) {
      const gw = Math.max(0, charDisplayWidth(g));
      if (rowW > 0 && rowW + gw > width) {
        out.push(row);
        row = '';
        rowW = 0;
      }
      if (gw > width) {
        if (row.length > 0) {
          out.push(row);
          row = '';
          rowW = 0;
        }
        out.push(g);
        continue;
      }
      row += g;
      rowW += gw;
    }
    if (row.length > 0 || rawLine.length === 0) out.push(row);
  }
  return out.length ? out : [''];
}

function clipText(text: string, maxWidth: number): string {
  const width = Math.max(0, Math.floor(maxWidth));
  const s = String(text ?? '').replace(/\r?\n/g, ' ');
  if (width <= 0) return '';
  if (displayWidth(s) <= width) return s;
  if (width === 1) return '…';
  let out = '';
  let w = 0;
  const limit = width - 1;
  for (const g of splitGraphemes(s)) {
    const gw = Math.max(0, charDisplayWidth(g));
    if (w + gw > limit) break;
    out += g;
    w += gw;
  }
  return out + '…';
}

function clipTextEnd(text: string, maxWidth: number): string {
  const width = Math.max(0, Math.floor(maxWidth));
  const s = String(text ?? '').replace(/\r?\n/g, ' ');
  if (width <= 0) return '';
  if (displayWidth(s) <= width) return s;
  if (width === 1) return '…';
  let out = '';
  let w = 0;
  const limit = width - 1;
  const gs = splitGraphemes(s);
  for (let i = gs.length - 1; i >= 0; i--) {
    const gw = Math.max(0, charDisplayWidth(gs[i]));
    if (w + gw > limit) break;
    out = gs[i] + out;
    w += gw;
  }
  return '…' + out;
}

function pairLine(left: string, right: string, width: number): { left: string; right: string; gap: number } {
  const total = Math.max(0, Math.floor(width));
  let r = clipText(right, total);
  let rW = displayWidth(r);
  const lBudget = total - rW - (rW > 0 ? 1 : 0);
  let l = clipText(left, Math.max(0, lBudget));
  let lW = displayWidth(l);
  if (rW > total - lW - (lW > 0 ? 1 : 0)) {
    r = clipText(right, Math.max(0, total - lW - 1));
    rW = displayWidth(r);
  }
  const gap = Math.max(0, total - lW - rW);
  return { left: l, right: r, gap };
}

interface InputDisplaySegment {
  text: string;
  isCursor?: boolean;
  start?: number;
  end?: number;
}

interface ChatPoint {
  line: number;
  cell: number;
}

interface ChatLine {
  key: string;
  node: React.ReactNode;
  text: string;
  copyText?: string;
}

function compareChatPoints(a: ChatPoint, b: ChatPoint): number {
  if (a.line !== b.line) return a.line - b.line;
  return a.cell - b.cell;
}

/** Split a display line into before / selected / after by terminal cell columns. */
function splitLineByCells(
  text: string,
  startCell: number,
  endCell: number
): { before: string; selected: string; after: string } {
  let before = '';
  let selected = '';
  let after = '';
  let cell = 0;
  let lastRegion: 'before' | 'selected' | 'after' = 'before';
  for (const g of splitGraphemes(text)) {
    const gw = Math.max(0, charDisplayWidth(g));
    let region: 'before' | 'selected' | 'after';
    if (gw === 0) region = lastRegion;
    else if (cell < startCell) region = 'before';
    else if (cell >= endCell) region = 'after';
    else region = 'selected';
    if (region === 'before') before += g;
    else if (region === 'selected') selected += g;
    else after += g;
    lastRegion = region;
    cell += gw;
  }
  return { before, selected, after };
}

function normalizeSelection(a: ChatPoint, b: ChatPoint): { start: ChatPoint; end: ChatPoint } {
  return compareChatPoints(a, b) <= 0 ? { start: a, end: b } : { start: b, end: a };
}

function selectedTextFromLines(
  lines: ChatLine[],
  a: ChatPoint,
  b: ChatPoint,
  lineWidth: number
): string {
  if (!lines.length) return '';
  const { start, end } = normalizeSelection(a, b);
  const startLine = Math.max(0, Math.min(lines.length - 1, start.line));
  const endLine = Math.max(0, Math.min(lines.length - 1, end.line));
  const out: string[] = [];
  for (let li = startLine; li <= endLine; li += 1) {
    const lineText = lines[li]?.text ?? '';
    const fromCell = li === startLine ? Math.max(0, start.cell) : 0;
    const toCell = li === endLine ? Math.max(fromCell + 1, end.cell + 1) : Math.max(lineWidth, fromCell + 1);
    out.push(splitLineByCells(lineText, fromCell, toCell).selected.replace(/\s+$/, ''));
  }
  return out.join('\n').replace(/^\n+|\n+$/g, '');
}

/**
 * Map a click cell inside the wrapped input back to a text cursor offset.
 * Segments emitted by layoutInputLines carry their original string offsets.
 */
function inputCursorAtCell(rows: InputDisplaySegment[][], rowIdx: number, cell: number): number | null {
  const row = rows[rowIdx];
  if (!row) return null;
  const target = Math.max(0, Math.floor(cell));
  let col = 0;
  let last = row[0]?.start ?? 0;
  for (const seg of row) {
    if (seg.isCursor) {
      if (target <= col) return seg.start ?? last;
      last = seg.start ?? last;
      col += 1;
      continue;
    }
    let offset = seg.start ?? last;
    for (const g of splitGraphemes(seg.text)) {
      const gw = Math.max(0, charDisplayWidth(g));
      if (gw > 0 && target < col + gw) return offset;
      col += gw;
      offset += g.length;
      last = offset;
    }
    if (typeof seg.end === 'number') last = seg.end;
  }
  return last;
}

function modelAliasOf(m: any): string {
  const id = String(m?.id || '').toLowerCase();
  const name = String(m?.name || m?.shortName || '').toLowerCase();
  if (id.includes('opus') || name.includes('opus')) return 'opus';
  if (id.includes('sonnet') || name.includes('sonnet')) return 'sonnet';
  if (id.includes('haiku') || name.includes('haiku')) return 'haiku';
  if (id.includes('fable') || name.includes('fable')) return 'fable';
  if (id.includes('reasoner') || id.includes('deepseek-r1') || name.includes('reasoner')) return 'reasoner';
  const base = String(m?.shortName || m?.name || m?.id || '').trim();
  return base ? base.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '').slice(0, 12) : 'model';
}

function modelPricingOf(m: any): string {
  const id = String(m?.id || '').toLowerCase();
  const name = String(m?.name || '').toLowerCase();
  if (id.includes('opus-4-6') || id.includes('opus-4.6') || name.includes('opus 4.6')) return '$5/$25 per Mtok';
  if (id.includes('opus-4-5') || id.includes('opus-4.5') || name.includes('opus 4.5')) return '$5/$25 per Mtok';
  if (id.includes('sonnet-4-6') || id.includes('sonnet-4.6') || name.includes('sonnet 4.6')) return '$3/$15 per Mtok';
  if (id.includes('sonnet-4-5') || id.includes('sonnet-4.5') || name.includes('sonnet 4.5')) return '$3/$15 per Mtok';
  if (id.includes('haiku-4-5') || id.includes('haiku-4.5') || name.includes('haiku 4.5')) return '$1/$5 per Mtok';
  if (id.includes('opus')) return '$5/$25 per Mtok';
  if (id.includes('sonnet')) return '$3/$15 per Mtok';
  if (id.includes('haiku')) return '$1/$5 per Mtok';
  return '';
}

interface ErrorDisplayRow {
  text: string;
  style: 'title' | 'detail' | 'hint';
}

function buildErrorDisplayRows(raw: string, maxWidth: number): ErrorDisplayRow[] {
  const width = Math.max(4, Math.floor(maxWidth));
  const info = formatCliError(raw);
  const rows: ErrorDisplayRow[] = [];
  const titleWidth = Math.max(1, width - 2);
  wrapText(info.title, titleWidth).forEach((line, idx) => {
    rows.push({ text: `${idx === 0 ? '✖ ' : '  '}${line}`, style: 'title' });
  });
  if (info.detail && info.detail !== info.title) {
    wrapText(info.detail, Math.max(1, width - 2)).forEach((line) => {
      rows.push({ text: `  ${line}`, style: 'detail' });
    });
  }
  if (info.hint) {
    wrapText(`Hint: ${info.hint}`, Math.max(1, width - 2)).forEach((line) => {
      rows.push({ text: `  ${line}`, style: 'hint' });
    });
  }
  return rows;
}

function layoutInputLines(text: string, cursor: number, maxWidth: number): InputDisplaySegment[][] {
  const width = Math.max(1, Math.floor(maxWidth));
  const safeCursor = Math.max(0, Math.min(cursor, text.length));
  const logicalLines = text.split('\n');
  const rows: InputDisplaySegment[][] = [];
  let offset = 0;
  for (const line of logicalLines) {
    const lineStart = offset;
    const lineEnd = lineStart + line.length;
    const hasCursor = safeCursor >= lineStart && safeCursor <= lineEnd;
    const localCursor = hasCursor ? safeCursor - lineStart : -1;
    const tokens: Array<{
      text: string;
      isCursor?: boolean;
      width: number;
      start: number;
      end: number;
    }> = [];
    const pushChars = (str: string, baseOffset: number) => {
      let idx = lineStart + baseOffset;
      for (const g of splitGraphemes(str)) {
        tokens.push({ text: g, width: charDisplayWidth(g), start: idx, end: idx + g.length });
        idx += g.length;
      }
    };
    if (hasCursor) {
      const before = line.slice(0, localCursor);
      const after = line.slice(localCursor);
      pushChars(before, 0);
      tokens.push({
        text: '|',
        isCursor: true,
        width: 1,
        start: lineStart + localCursor,
        end: lineStart + localCursor,
      });
      pushChars(after, localCursor);
    } else {
      pushChars(line, 0);
    }
    let row: InputDisplaySegment[] = [];
    let rowW = 0;
    for (const tok of tokens) {
      const tw = Math.max(0, tok.width);
      if (tw > 0 && rowW > 0 && rowW + tw > width) {
        rows.push(row);
        row = [];
        rowW = 0;
      }
      if (tok.isCursor) {
        row.push({ text: '|', isCursor: true, start: tok.start, end: tok.end });
        rowW += tw;
      } else {
        const last = row[row.length - 1];
        if (last && !last.isCursor) {
          last.text += tok.text;
          last.end = tok.end;
        } else {
          row.push({ text: tok.text, start: tok.start, end: tok.end });
        }
        rowW += tw;
      }
    }
    rows.push(row.length ? row : [{ text: '' }]);
    offset = lineEnd + 1;
  }
  return rows.length ? rows : [[{ text: '' }]];
}

const SLASH_HELP = `Account & Session:
  /login, /logout, /clear, /compact [focus], /context, /rename <name>, /resume [id],
  /branch [name], /fork [name], /export [path], /rewind, /teleport, /remote-control
Modes, Models & Effort:
  /model (picker), /model list, /model <alias|id>, /models [refresh|<provider>], /provider [id], /effort <low|medium|high|max>, /plan, /btw <q>
Execution & Automation:
  /background <task>, /tasks, /batch <task>, /schedule, /loop <sec> <prompt>
Code Quality & Config:
  /diff, /review, /code-review, /security-review, /init, /memory, /mcp,
  /plugin, /reload-plugins, /permissions, /cost, /stats, /doctor, /debug, /feedback
Shortcuts:
  Shift+Tab (cycle mode) · Esc+Esc (rewind) · !<cmd> (shell) · Ctrl+S stash draft
  Ctrl+Enter / Ctrl+X Ctrl+S send queued + draft now
  Alt+O fast mode · Alt+T thinking on/off · Ctrl+Z suspend (fg resumes) · Ctrl+X Ctrl+K twice stop all bg
  Alt+Y cycle kill-ring · Ctrl+W delete to word · Alt+Delete delete token
  Mouse: wheel scrolls chat only · click message to copy · drag to select & copy · click input to move caret`.trim();

interface AssistantPhase {
  tools: ToolCallRecord[];
  text: string;
}

function App({
  workspaceRoot,
  initialPrompt,
  resumeLatest,
  initialSessionId,
  overrideProvider,
  overrideModel,
  overridePermissionMode,
  allowedTools = [],
  disallowedTools = [],
  systemPromptOverride,
  appendSystemPrompt,
}: {
  workspaceRoot: string;
  initialPrompt?: string;
  resumeLatest?: boolean;
  initialSessionId?: string;
  overrideProvider?: ProviderId;
  overrideModel?: string;
  overridePermissionMode?: PermissionMode;
  allowedTools?: string[];
  disallowedTools?: string[];
  systemPromptOverride?: string;
  appendSystemPrompt?: string;
}) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const [acIndex, setAcIndex] = useState(0);
  const [logoFrame, setLogoFrame] = useState(0);
  const [logoAnimating, setLogoAnimating] = useState(false);
  const [trustCursor, setTrustCursor] = useState(0);
  const [authStatus, setAuthStatus] = useState<'checking' | 'signed-out' | 'signed-in'>('checking');
  const [authUser, setAuthUser] = useState<CloudUserInfo | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginUrl, setLoginUrl] = useState<string | null>(null);
  const loginAbortRef = useRef<AbortController | null>(null);
  const [dims, setDims] = useState(() => ({
    cols: Math.max(20, stdout?.columns || 80),
    rows: Math.max(4, stdout?.rows || 24),
  }));
  const dimsRef = useRef(dims);
  useEffect(() => {
    let active = true;
    void verifyCliSession()
      .then((session) => {
        if (!active) return;
        if (session) {
          sessionRef.current = session;
          setAuthUser(session.user);
          setAuthStatus('signed-in');
        } else {
          sessionRef.current = null;
          setAuthStatus('signed-out');
        }
      })
      .catch(() => {
        if (active) {
          sessionRef.current = null;
          setAuthStatus('signed-out');
        }
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    return () => {
      try {
        loginAbortRef.current?.abort();
      } catch {}
    };
  }, []);
  useEffect(() => {
    if (!stdout) return;
    const onResize = () => {
      const cols = Math.max(20, stdout.columns || 80);
      const rows = Math.max(4, stdout.rows || 24);
      if (dimsRef.current.cols === cols && dimsRef.current.rows === rows) return;
      dimsRef.current = { cols, rows };
      // Terminal resizes can reflow old frame lines into scrollback. Reset to
      // a clean main-screen viewport before Ink draws the resized frame.
      try {
        if (stdout.isTTY) stdout.write('\x1b[2J\x1b[3J\x1b[H');
      } catch {}
      setDims({ cols, rows });
    };
    onResize();
    stdout.on('resize', onResize);
    return () => { stdout.off('resize', onResize); };
  }, [stdout]);
  const termWidth = Math.max(10, dims.cols - 2);
  const termRows = Math.max(3, dims.rows - 1);
  const divider = '-'.repeat(termWidth);
  const isHomeDir =
    path.resolve(workspaceRoot).toLowerCase() === path.resolve(os.homedir()).toLowerCase();

  const bootRef = useRef<{ session: CliAuthSession | null; snapshot: AccountSnapshot } | undefined>(undefined);
  if (!bootRef.current) {
    const session = readCliSession();
    bootRef.current = { session, snapshot: loadAccountBootstrap(session) };
  }
  const boot = bootRef.current;
  const claudeFile = useRef<ReturnType<typeof loadClaudeSettingsFile> | undefined>(undefined);
  if (!claudeFile.current) claudeFile.current = loadClaudeSettingsFile(workspaceRoot);
  const [providers, setProviders] = useState<ProviderConfig[]>(boot.snapshot.providers);
  const providersRef = useRef<ProviderConfig[]>(boot.snapshot.providers);
  const [keys, setKeys] = useState<Partial<Record<ProviderId, string>>>(boot.snapshot.keys);
  const keysRef = useRef<Partial<Record<ProviderId, string>>>(boot.snapshot.keys);
  const [loadedConfig] = useState<VesperCodeConfig>(() =>
    loadConfig({
      providers: boot.snapshot.providers,
      keys: boot.snapshot.keys,
      defaultProviderId: boot.snapshot.defaultProviderId,
      defaultModel: boot.snapshot.defaultModel,
    })
  );
  const [config, setConfig] = useState<VesperCodeConfig>(() => {
    const base = { ...loadedConfig };
    if (overrideProvider) base.providerId = overrideProvider;
    if (overrideModel) {
      base.model = resolveModelAlias(
        overrideModel,
        boot.snapshot.providers.find((p) => p.id === base.providerId) || boot.snapshot.providers[0]
      );
    }
    if (overridePermissionMode) base.permissionMode = overridePermissionMode;
    return base;
  });
  const configRef = useRef(config);
  const sessionRef = useRef<CliAuthSession | null>(boot.session);
  const accountInfoRef = useRef({
    source: boot.snapshot.source,
    fetchedAt: boot.snapshot.fetchedAt,
    updatedAt: boot.snapshot.updatedAt,
    gistId: boot.snapshot.gistId,
    etag: boot.snapshot.etag,
    globalInstructions: boot.snapshot.globalInstructions,
    defaultProviderId: boot.snapshot.defaultProviderId,
    defaultModel: boot.snapshot.defaultModel,
  });
  const baseConfig = loadedConfig;
  const [trusted, setTrusted] = useState<boolean>(() => {
    const trustedFolders = baseConfig.trustedFolders || [];
    return trustedFolders.some(f => path.resolve(f) === path.resolve(workspaceRoot));
  });
  const commitProviders = useCallback((next: ProviderConfig[]) => {
    providersRef.current = next;
    setProviders(next);
  }, []);
  const commitKeys = useCallback((next: Partial<Record<ProviderId, string>>) => {
    keysRef.current = next;
    setKeys(next);
  }, []);
  const persistConfig = useCallback(
    (partial: Partial<VesperCodeConfig>): VesperCodeConfig => {
      const next = saveConfig(partial, configRef.current);
      configRef.current = next;
      setConfig(next);
      return next;
    },
    []
  );

  const [inputState, setInputState] = useState<InputState>(createInputState(initialPrompt || ''));
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [promptHistory, setPromptHistory] = useState<string[]>([]);
  const [chatScroll, setChatScroll] = useState(0);
  const [busy, setBusy] = useState(false);
  const [busyTick, setBusyTick] = useState(0);
  const [tipIdx, setTipIdx] = useState(0);
  const [streamThinking, setStreamThinking] = useState('');
  const [streamText, setStreamText] = useState('');
  const [streamTools, setStreamTools] = useState<ToolCallRecord[]>([]);
  const [streamPhases, setStreamPhases] = useState<AssistantPhase[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [entries, setEntries] = useState<Array<{ id: string; kind: 'user' | 'assistant' | 'system' | 'error' | 'model-set'; text: string; tools?: ToolCallRecord[]; phases?: AssistantPhase[]; modelHighlight?: string }>>([]);
  const [conversationId, setConversationId] = useState(() => uuidv4());
  const [sessionTitle, setSessionTitle] = useState('Vesper Code Session');
  const [cliUpdate, setCliUpdate] = useState<{
    status: 'idle' | 'downloading' | 'ready';
    version?: string;
    filePath?: string;
  }>({ status: 'idle' });
  const [plan, setPlan] = useState<PlanState | null>(null);
  const [bgTasks, setBgTasks] = useState<{ id: string; label: string; status: 'running' | 'done' | 'error'; output?: string; startedAt: number }[]>([]);
  const [sessionTokens, setSessionTokens] = useState<{ in: number; out: number }>({ in: 0, out: 0 });
  const [fastMode, setFastMode] = useState(false);
  const [queuedMessages, setQueuedMessages] = useState<string[]>([]);
  const queuedMessagesRef = useRef<string[]>([]);
  useEffect(() => { queuedMessagesRef.current = queuedMessages; }, [queuedMessages]);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [sessionCursor, setSessionCursor] = useState(0);
  const [reverseSearchOpen, setReverseSearchOpen] = useState(false);
  const [reverseQuery, setReverseQuery] = useState('');
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modelPickerIdx, setModelPickerIdx] = useState(0);
  const [verboseMode, setVerboseMode] = useState(false);
  const [showTaskList, setShowTaskList] = useState(true);
  const [pastedImages, setPastedImages] = useState<Attachment[]>([]);
  const [pendingApproval, setPendingApproval] = useState<ApprovalRequest & { resolve: (v: 'allow' | 'always' | 'deny') => void } | null>(null);
  const [pendingAsk, setPendingAsk] = useState<AskRequest & { resolve: (v: string) => void } | null>(null);
  const [askCustomInput, setAskCustomInput] = useState('');
  const [askHoverIdx, setAskHoverIdx] = useState(0);
  const [approvalHover, setApprovalHover] = useState<'allow' | 'always' | 'deny'>('allow');
  const [rewindOpen, setRewindOpen] = useState(false);
  const [rewindHoverIdx, setRewindHoverIdx] = useState(-1);
  const [copyNotice, setCopyNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [chatSelection, setChatSelection] = useState<{ anchor: ChatPoint; focus: ChatPoint } | null>(null);

  // Mouse + layout refs. Ink exposes the computed Yoga rect for every <Box>,
  // which lets SGR 1006 cell coordinates hit-test rows and buttons precisely.
  const chatRef = useRef<any>(null);
  const shortcutsRef = useRef<any>(null);
  const inputBoxRef = useRef<any>(null);
  const loginButtonRef = useRef<any>(null);
  const trustNoRef = useRef<any>(null);
  const trustYesRef = useRef<any>(null);
  const currentSessionRef = useRef<any>(null);
  const updatePromptRef = useRef<any>(null);
  const savedRowRefs = useRef<Record<number, any>>({});
  const acRowRefs = useRef<Record<number, any>>({});
  const modelRowRefs = useRef<Record<number, any>>({});
  const rewindRowRefs = useRef<Record<number, any>>({});
  const askRowRefs = useRef<Record<number, any>>({});
  const approvalAllowRef = useRef<any>(null);
  const approvalAlwaysRef = useRef<any>(null);
  const approvalDenyRef = useRef<any>(null);
  const copyNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    anchor: ChatPoint;
    focus: ChatPoint;
    clickText?: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (copyNoticeTimerRef.current) clearTimeout(copyNoticeTimerRef.current);
    };
  }, []);

  const abortRef = useRef<AbortController | null>(null);
  const bgAbortRefs = useRef<Map<string, AbortController>>(new Map());
  const loopTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const alwaysAllowedRef = useRef<Set<string>>(new Set());
  const checkpointRef = useRef<CheckpointManager>(new CheckpointManager());
  const lastEscAtRef = useRef<number>(0);
  const ctrlXChordRef = useRef<{ active: boolean; at: number }>({ active: false, at: 0 });
  const ctrlXCtrlKAtRef = useRef<number>(0);
  const stashedDraftRef = useRef<{ state: InputState; pastedImages: Attachment[] } | null>(null);
  const drainingQueueRef = useRef(false);
  const ranInitialRef = useRef(false);
  const historyDraftRef = useRef<InputState | null>(null);
  const lastAccountErrorNotifiedRef = useRef<string | null>(null);
  const noGistNoticeRef = useRef(false);
  const refreshInFlightRef = useRef<{
    promise: Promise<void>;
    includeModels: boolean;
    manual: boolean;
  } | null>(null);

  const activeProvider =
    providers.find((p) => p.id === config.providerId) || providers[0];
  const activeModelInfo = activeProvider.models.find((m) => m.id === config.model);
  const activeModelName = (activeModelInfo?.name || config.model || '').trim() || config.model;
  const activeKey =
    keys[activeProvider.id] ||
    (activeProvider.id === 'anthropic' ? claudeFile.current.apiKey || '' : '');
  const hasKey =
    Boolean(activeKey) ||
    activeProvider.id === 'ollama' ||
    activeProvider.requiresKey === false;

  const setInput = useCallback((val: string | ((prev: InputState) => InputState)) => {
    setInputState((prev) => typeof val === 'function' ? val(prev) : createInputState(val));
  }, []);

  const getCursorLineInfo = useCallback((s: InputState) => {
    const text = s.text;
    const cursor = s.cursor;
    const beforeCursor = text.slice(0, cursor);
    const lines = beforeCursor.split('\n');
    const lineIndex = lines.length - 1;
    const lineStart = cursor - lines[lineIndex].length;
    const lineEnd = lineStart + text.slice(lineStart).split('\n')[0].length;
    const column = cursor - lineStart;
    const totalLines = text.split('\n').length;
    return { lineIndex, lineStart, lineEnd, column, totalLines };
  }, []);

  const appendSystem = useCallback((text: string, kind: 'system' | 'error' = 'system') => {
    setEntries((prev) => [...prev, { id: uuidv4(), kind, text }]);
  }, []);

  const reconcileAfterProvidersChange = useCallback(
    (
      nextProviders: ProviderConfig[],
      nextKeys: Partial<Record<ProviderId, string>>,
      preferred?: { defaultProviderId?: ProviderId; defaultModel?: string }
    ): string | null => {
      const cur = configRef.current;
      const messages: string[] = [];
      const partial: Partial<VesperCodeConfig> = {};
      const hasUsable = (p: ProviderConfig) =>
        p.id === 'ollama' || Boolean(nextKeys[p.id]) || p.requiresKey === false;
      let provider = nextProviders.find((p) => p.id === cur.providerId);
      if (!provider) {
        const prefId = preferred?.defaultProviderId || accountInfoRef.current.defaultProviderId;
        const preferredProvider = prefId
          ? nextProviders.find((p) => p.id === prefId && p.enabled !== false && hasUsable(p))
          : undefined;
        provider =
          preferredProvider ||
          nextProviders.find((p) => p.enabled !== false && hasUsable(p)) ||
          nextProviders.find((p) => hasUsable(p)) ||
          nextProviders.find((p) => p.enabled !== false) ||
          nextProviders[0];
        if (!provider) return null;
        const prefModel = preferred?.defaultModel || accountInfoRef.current.defaultModel;
        const model =
          provider.models.find((m) => m.id === prefModel)?.id ||
          pickDefaultModel(provider) ||
          cur.model;
        partial.providerId = provider.id;
        partial.model = model;
        messages.push(
          `Switched to ${provider.name} (${provider.id}) because ${cur.providerId} is no longer available.`
        );
      } else if (provider.models.length > 0 && !provider.models.some((m) => m.id === cur.model)) {
        const aliasResolved = resolveModelAlias(cur.model, provider);
        if (provider.models.some((m) => m.id === aliasResolved)) {
          // Saved model was a display name; repair it to the real ID.
          partial.model = aliasResolved;
        } else {
          const prefModel = preferred?.defaultModel || accountInfoRef.current.defaultModel;
          const fallback =
            provider.models.find((m) => m.id === prefModel)?.id || pickDefaultModel(provider);
          if (fallback && fallback !== cur.model) {
            partial.model = fallback;
            const fallbackName =
              provider.models.find((m) => m.id === fallback)?.name || fallback;
            messages.push(
              `Model "${cur.model}" is no longer available for ${provider.name}. Switched to ${fallbackName}.`
            );
          }
        }
      }
      if (Object.keys(partial).length > 0) persistConfig(partial);
      return messages.length ? messages.join(' ') : null;
    },
    [persistConfig]
  );

  const refreshAccountAndModels = useCallback(
    async (opts?: {
      manual?: boolean;
      includeModels?: boolean;
      startup?: boolean;
    }): Promise<void> => {
      const inFlight = refreshInFlightRef.current;
      if (inFlight) {
        await inFlight.promise.catch(() => {});
        // A manual check that overlaps another manual check is already covered.
        if (
          opts?.manual &&
          inFlight.manual &&
          (inFlight.includeModels || !opts?.includeModels)
        ) {
          return;
        }
        // Periodic account/model timers are satisfied by a refresh that already
        // fetched the same (or newer) data while they were waiting.
        if (!opts?.manual && !opts?.startup) {
          if (!opts?.includeModels || inFlight.includeModels) return;
        }
      }
      const session = sessionRef.current;
      if (!session) {
        if (opts?.manual) {
          appendSystem('Sign in to sync providers and models from your Vesper account.', 'error');
        }
        return;
      }
      const manual = Boolean(opts?.manual);
      const startup = Boolean(opts?.startup);

      const run = (async () => {
        // 1. Providers, preferences and encrypted keys from the account's gist.
        try {
          const res = await fetchAccountSnapshot(session, {
            signal: AbortSignal.timeout(15000),
          });
          if (!res.found) {
            if (manual || startup || !noGistNoticeRef.current) {
              const using =
                accountInfoRef.current.source === 'cache' ? 'cached' : 'default';
              appendSystem(
                `No provider sync found in your Vesper account yet. Using ${using} providers.` +
                  (manual
                    ? ''
                    : ' Providers are uploaded when cloud sync is enabled in a Vesper app signed in to this account.')
              );
              noGistNoticeRef.current = true;
            }
          } else {
            noGistNoticeRef.current = false;
            lastAccountErrorNotifiedRef.current = null;
            const previousSource = accountInfoRef.current.source;
            const snap = res.snapshot;
            const beforeProviders = providersRef.current;
            const beforeKeys = keysRef.current;
            accountInfoRef.current = {
              source: snap.source,
              fetchedAt: snap.fetchedAt,
              updatedAt: snap.updatedAt,
              gistId: snap.gistId,
              etag: snap.etag,
              globalInstructions: snap.globalInstructions,
              defaultProviderId: snap.defaultProviderId,
              defaultModel: snap.defaultModel,
            };
            const diff = diffCatalogs(beforeProviders, snap.providers);
            const providersSigChanged =
              modelCatalogSignature(beforeProviders) !== modelCatalogSignature(snap.providers);
            if (providersSigChanged) commitProviders(snap.providers);
            if (JSON.stringify(beforeKeys) !== JSON.stringify(snap.keys)) commitKeys(snap.keys);
            if (providersSigChanged) {
              const reconcileMsg = reconcileAfterProvidersChange(snap.providers, snap.keys, {
                defaultProviderId: snap.defaultProviderId,
                defaultModel: snap.defaultModel,
              });
              if (reconcileMsg) appendSystem(reconcileMsg);
            }
            const activeAfter =
              snap.providers.find((p) => p.id === configRef.current.providerId) ||
              snap.providers[0];
            const activeSummary = `Active: ${activeAfter?.name || 'none'} (${activeAfter?.id || 'n/a'}). Use /provider to list/switch, /model to pick a model, /models refresh to check updates.`;
            if (previousSource === 'defaults') {
              // First sync from a fresh install/default catalog: report what was
              // loaded rather than diffing the account against built-in defaults.
              appendSystem(
                `Loaded ${snap.providers.length} providers from your Vesper account. ${activeSummary}`
              );
            } else if (diff.hasChanges) {
              appendSystem(
                `Providers updated from your Vesper account (${snap.providers.length} providers).\n${formatCatalogDiff(diff)}`
              );
            } else if (manual || startup) {
              appendSystem(
                `Loaded ${snap.providers.length} providers from your Vesper account. ${activeSummary}`
              );
            } else if (providersSigChanged) {
              appendSystem(
                `Provider settings updated from your Vesper account (${snap.providers.length} providers).`
              );
            }
          }
        } catch (err) {
          const msg = (err as Error)?.message || String(err);
          const using =
            accountInfoRef.current.source === 'cache' ? 'cached' : 'default';
          if (manual || startup || lastAccountErrorNotifiedRef.current !== msg) {
            appendSystem(
              `Could not sync providers from your Vesper account: ${msg}. Using ${using} providers.`
            );
            lastAccountErrorNotifiedRef.current = msg;
          }
        }

        // 2. Poll each configured provider for its currently available models.
        if (!opts?.includeModels) return;
        const providersNow = providersRef.current;
        const keysNow = keysRef.current;
        const candidates = providersNow.filter((p) => {
          if (p.enabled === false) return false;
          if (p.id === 'perplexity') return false;
          return p.id === 'ollama' || Boolean(keysNow[p.id]) || p.requiresKey === false;
        });
        if (!candidates.length) {
          if (manual) appendSystem('No providers with configured keys to check for model updates.');
          return;
        }
        const settled = await Promise.all(
          candidates.map(async (p) => {
            try {
              const models = await fetchProviderModels(
                p,
                keysNow[p.id] || '',
                AbortSignal.timeout(12000)
              );
              return { provider: p, ok: true as const, models };
            } catch (err) {
              return {
                provider: p,
                ok: false as const,
                error: (err as Error)?.message || String(err),
              };
            }
          })
        );
        const now = Date.now();
        const okResults = settled.filter(
          (r): r is { provider: ProviderConfig; ok: true; models: ModelInfo[] } =>
            r.ok && Array.isArray(r.models) && r.models.length > 0
        );
        if (okResults.length) {
          saveLiveModelEntries(
            okResults.map((r) => ({
              providerId: r.provider.id,
              models: r.models,
              fetchedAt: now,
            }))
          );
        }
        const modelKey = (models: ModelInfo[]) =>
          (models || [])
            .map((m) => m.id)
            .sort()
            .join('\u0000');
        const byId = new Map(okResults.map((r) => [r.provider.id, r.models]));
        const before = providersRef.current;
        let changed = false;
        const nextList = before.map((p) => {
          const fetched = byId.get(p.id);
          if (!fetched) return p;
          if (modelKey(fetched) === modelKey(p.models)) return p;
          changed = true;
          return { ...p, models: fetched };
        });
        if (changed) {
          const diff = diffCatalogs(before, nextList);
          commitProviders(nextList);
          const reconcileMsg = reconcileAfterProvidersChange(nextList, keysRef.current, {});
          if (reconcileMsg) appendSystem(reconcileMsg);
          if (diff.hasChanges) {
            appendSystem(`Model updates detected.\n${formatCatalogDiff(diff)}`);
          }
        } else if (manual) {
          const failed = settled.filter((r) => !r.ok);
          const checkedCount = okResults.length;
          const failText = failed.length
            ? ` ${failed.length} provider${failed.length === 1 ? '' : 's'} could not be checked.`
            : '';
          appendSystem(
            `Checked ${checkedCount} provider model list${checkedCount === 1 ? '' : 's'}: no model changes.${failText}`
          );
        }
      })();

      const entry: {
        promise: Promise<void>;
        includeModels: boolean;
        manual: boolean;
      } = {
        promise: Promise.resolve(),
        includeModels: Boolean(opts?.includeModels),
        manual,
      };
      entry.promise = run.finally(() => {
        if (refreshInFlightRef.current === entry) refreshInFlightRef.current = null;
      });
      refreshInFlightRef.current = entry;
      try {
        await entry.promise;
      } catch {}
    },
    [appendSystem, commitKeys, commitProviders, persistConfig, reconcileAfterProvidersChange]
  );

  const beginLogin = useCallback(async () => {
    if (loginBusy) return;
    setLoginError(null);
    setLoginUrl(null);
    setLoginBusy(true);
    const ctrl = new AbortController();
    loginAbortRef.current = ctrl;
    try {
      const session = await runGitHubCliLogin({
        signal: ctrl.signal,
        onAuthUrl: (url) => {
          if (!ctrl.signal.aborted) setLoginUrl(url);
        },
      });
      if (ctrl.signal.aborted) return;
      sessionRef.current = session;
      noGistNoticeRef.current = false;
      lastAccountErrorNotifiedRef.current = null;
      setAuthUser(session.user);
      setAuthStatus('signed-in');
      setLoginError(null);
      setLoginUrl(null);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setLoginError((err as Error)?.message || String(err));
      }
    } finally {
      if (loginAbortRef.current === ctrl) loginAbortRef.current = null;
      setLoginBusy(false);
    }
  }, [loginBusy]);

  const entriesFromMessages = useCallback(
    (msgs: Message[]) =>
      msgs.map((m) => ({
        id: uuidv4(),
        kind: (m.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        text: m.content || '',
        tools: m.toolCalls,
      })),
    []
  );

  const loadSavedSession = useCallback(
    (conv: Conversation) => {
      setConversationId(conv.id);
      setSessionTitle(conv.title || 'Resumed Session');
      setMessages(conv.messages);
      setEntries(entriesFromMessages(conv.messages));
      setChatScroll(0);
      appendSystem(`Resumed session "${conv.title}" (${conv.messages.length} messages).`);
    },
    [appendSystem, entriesFromMessages]
  );

  const runQueuedMessages = useCallback(
    async (draftAlso = false) => {
      if (drainingQueueRef.current) return;
      const draft = draftAlso ? inputState.text.trim() : '';
      if (busy) {
        if (draft) {
          setQueuedMessages((prev) => [...prev, draft]);
          setInputState(createInputState(''));
          appendSystem('Draft queued. It will run after the current response finishes.');
        } else if (queuedMessages.length > 0) {
          appendSystem('Queued messages will run after the current response finishes.');
        }
        return;
      }
      const queue = [...queuedMessages];
      if (draft) queue.push(draft);
      if (!queue.length) return;
      if (draftAlso) setInputState(createInputState(''));
      const [next, ...rest] = queue;
      drainingQueueRef.current = true;
      setQueuedMessages(rest);
      try {
        await sendPrompt(next, { fromQueue: true });
      } finally {
        drainingQueueRef.current = false;
        if (queuedMessagesRef.current.length > 0) {
          setTimeout(() => { void runQueuedMessagesRef.current(false); }, 0);
        }
      }
    },
    [busy, inputState.text, queuedMessages, appendSystem]
  );

  const runQueuedMessagesRef = useRef<(draftAlso?: boolean) => Promise<void>>(async () => {});
  runQueuedMessagesRef.current = runQueuedMessages;

  const sendPrompt = useCallback(
    async (rawText: string, opts?: { fromQueue?: boolean }) => {
      const trimmed = rawText.trim();
      if (!trimmed) return;
      if (busy && !opts?.fromQueue) {
        setQueuedMessages((prev) => {
          const next = [...prev, trimmed];
          appendSystem(`Queued (#${next.length}). It will run after the current response. Up (row 1) pulls queue back for edit.`);
          return next;
        });
        return;
      }
      if (busy) return;

      if (trimmed.startsWith('!')) {
        const shellCmd = trimmed.slice(1).trim();
        if (!shellCmd) return;
        setPromptHistory((prev) => [...prev.slice(-49), trimmed]);
        setHistoryIdx(-1);
        setEntries((prev) => [...prev, { id: uuidv4(), kind: 'user', text: trimmed }]);
        const out = await runDirectShell(shellCmd, workspaceRoot);
        appendSystem(out || '(no output)');
        return;
      }

      if (trimmed.startsWith('#')) {
        const note = trimmed.slice(1).trim();
        if (!note) return;
        setEntries((prev) => [...prev, { id: uuidv4(), kind: 'user', text: trimmed }]);
        const target = appendToClaudeMd(workspaceRoot, note);
        appendSystem(`Memorized in ${target}: "${note}"`);
        return;
      }

      if (trimmed.startsWith('/')) {
        const [cmd, ...rest] = trimmed.split(/\s+/);
        const arg = rest.join(' ').trim();

        if (cmd === '/exit' || cmd === '/quit') {
          exit();
          return;
        }
        if (cmd === '/logout') {
          clearCliSession();
          clearAccountData();
          sessionRef.current = null;
          noGistNoticeRef.current = false;
          lastAccountErrorNotifiedRef.current = null;
          const reset = loadAccountBootstrap(null);
          commitProviders(reset.providers);
          commitKeys(reset.keys);
          accountInfoRef.current = {
            source: reset.source,
            fetchedAt: reset.fetchedAt,
            updatedAt: reset.updatedAt,
            gistId: reset.gistId,
            etag: reset.etag,
            globalInstructions: reset.globalInstructions,
            defaultProviderId: reset.defaultProviderId,
            defaultModel: reset.defaultModel,
          };
          setAuthUser(null);
          setAuthStatus('signed-out');
          setLoginError(null);
          setLoginUrl(null);
          setLoginBusy(false);
          setEntries([]);
          setMessages([]);
          setConversationId(uuidv4());
          setSessionTitle('Vesper Code Session');
          setInputState(createInputState(''));
          setChatScroll(0);
          return;
        }
        if (cmd === '/login') {
          const who = authUser?.displayName || authUser?.email || 'your GitHub account';
          appendSystem(`Already signed in as ${who}. Use /logout to switch accounts.`);
          return;
        }
        if (cmd === '/keybindings') {
          const res = ensureKeybindingsFile();
          appendSystem(`${res.created ? 'Created' : 'Opened'} ${res.filePath} (customizable shortcuts & chords).`);
          return;
        }
        if (cmd === '/terminal-setup') {
          appendSystem(runTerminalSetup());
          return;
        }
        if (cmd === '/help') {
          appendSystem(SLASH_HELP);
          return;
        }
        if (cmd === '/clear') {
          setConversationId(uuidv4());
          setSessionTitle('Vesper Code Session');
          setMessages([]);
          setEntries([]);
          setChatScroll(0);
          appendSystem('Cleared conversation.');
          return;
        }
        if (cmd === '/status' || cmd === '/context' || cmd === '/cost' || cmd === '/stats' || cmd === '/doctor' || cmd === '/debug') {
          const tokens = estimateMessageTokens(messages);
          appendSystem([
            `Session: ${sessionTitle}`,
            `Account: ${authUser?.displayName || 'Signed in'}${authUser?.email ? ` <${authUser.email}>` : ''}`,
            `Provider sync: ${
              accountInfoRef.current.source === 'account'
                ? 'Vesper account'
                : accountInfoRef.current.source === 'cache'
                  ? 'Vesper account (cached)'
                  : 'built-in defaults'
            }${
              accountInfoRef.current.fetchedAt
                ? ` · checked ${new Date(accountInfoRef.current.fetchedAt).toLocaleTimeString()}`
                : ''
            }`,
            `Messages: ${messages.length}`,
            `Session tokens: in=${sessionTokens.in.toLocaleString()} · out=${sessionTokens.out.toLocaleString()} · context=~${tokens.toLocaleString()} (${activeProvider.name} · ${activeModelName}).`,
            `Workspace: ${workspaceRoot}`,
            `Provider:    ${activeProvider.name} (${hasKey ? 'key configured' : 'NO KEY'})`,
            `Model:       ${activeModelName}${activeModelName !== config.model ? ` (${config.model})` : ''}`,
            `Effort:      ${config.effort || 'high'}`,
            `Auto-compact: ${config.autoCompact ? 'on' : 'off'}`,
            `Web search:  ${config.webSearchEnabled ? 'on' : 'off'}`,
            `Thinking:    ${config.thinkingEnabled ? 'on' : 'off'} (budget: ${config.thinkingBudget || 'auto'})`,
            `Permissions: ${config.permissionMode}`,
            `Pasted images: ${pastedImages.length}`,
            `Queued: ${queuedMessages.length}`,
            `Background tasks: ${bgTasks.length}`,
          ].join('\n'));
          return;
        }
        if (cmd === '/provider' || cmd === '/providers') {
          if (!arg) {
            const lines = providers.map((p) => {
              const active = p.id === config.providerId ? ' (active)' : '';
              const enabled = p.enabled === false ? ' [disabled]' : '';
              const has = keys[p.id] || p.id === 'ollama' || p.requiresKey === false;
              return `  - ${p.id}  ${p.name} ${has ? '[key]' : '[no-key]'}${enabled}${active}`;
            });
            appendSystem(
              `Providers (${providers.length}):
${lines.join('\n')}

Use /provider <id|name|partial> to switch. /provider <id> <key> to set key.`
            );
            return;
          }
          const argParts = arg.split(/\s+/).filter(Boolean);
          const q = (argParts[0] || '').toLowerCase();
          const found =
            providers.find((p) => p.id.toLowerCase() === q) ||
            providers.find((p) => p.name.toLowerCase() === q) ||
            providers.find((p) => p.id.toLowerCase().includes(q) || p.name.toLowerCase().includes(q));
          if (!found) {
            appendSystem('Unknown provider "' + arg + '". Use /provider to list available providers.', 'error');
            return;
          }
          let keySaved = false;
          if (argParts.length > 1) {
            const keyValue = argParts.slice(1).join(' ').trim();
            saveApiKey(found.id, keyValue);
            commitKeys({ ...keysRef.current, [found.id]: keyValue });
            keySaved = true;
            appendSystem(`Saved API key for ${found.name} (${found.id}).`);
          }
          const nextModel = found.id === config.providerId
            ? config.model
            : (found.models.find((m) => m.id === config.model)?.id || pickDefaultModel(found) || config.model);
          persistConfig({ providerId: found.id, model: nextModel });
          const has =
            keySaved ||
            Boolean(keys[found.id]) ||
            found.id === 'ollama' ||
            found.requiresKey === false;
          const nextModelName = found.models.find((m) => m.id === nextModel)?.name || nextModel;
          appendSystem('Switched to ' + found.name + ' (' + found.id + ')' + (has ? '' : ' - no API key configured') + '. Model: ' + nextModelName);
          return;
        }
        if (cmd === '/model') {
          const modelAlias = (m: any) => {
            const id = String(m?.id || '').toLowerCase();
            const name = String(m?.name || m?.shortName || '').toLowerCase();
            if (id.includes('opus') || name.includes('opus')) return 'opus';
            if (id.includes('sonnet') || name.includes('sonnet')) return 'sonnet';
            if (id.includes('haiku') || name.includes('haiku')) return 'haiku';
            if (id.includes('fable') || name.includes('fable')) return 'fable';
            if (id.includes('reasoner') || id.includes('deepseek-r1') || name.includes('reasoner')) return 'reasoner';
            const base = String(m?.shortName || m?.name || m?.id || '').trim();
            return base ? base.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '').slice(0, 12) : 'model';
          };
          const modelPricing = (m: any): string => {
            const id = String(m?.id || '').toLowerCase();
            const name = String(m?.name || '').toLowerCase();
            if (id.includes('opus-4-6') || id.includes('opus-4.6') || name.includes('opus 4.6')) return '$5/$25 per Mtok';
            if (id.includes('opus-4-5') || id.includes('opus-4.5') || name.includes('opus 4.5')) return '$5/$25 per Mtok';
            if (id.includes('sonnet-4-6') || id.includes('sonnet-4.6') || name.includes('sonnet 4.6')) return '$3/$15 per Mtok';
            if (id.includes('sonnet-4-5') || id.includes('sonnet-4.5') || name.includes('sonnet 4.5')) return '$3/$15 per Mtok';
            if (id.includes('haiku-4-5') || id.includes('haiku-4.5') || name.includes('haiku 4.5')) return '$1/$5 per Mtok';
            if (id.includes('opus')) return '$5/$25 per Mtok';
            if (id.includes('sonnet')) return '$3/$15 per Mtok';
            if (id.includes('haiku')) return '$1/$5 per Mtok';
            return '';
          };
          const formatModelLine = (m: any, selected: boolean, aliasOverride?: string) => {
            const alias = (aliasOverride || modelAlias(m)).trim();
            const name = String(m?.name || m?.id || '').trim();
            const tagline = String(m?.tagline || '').trim();
            const pricing = modelPricing(m);
            const details = [name, tagline, pricing].filter(Boolean).join(' · ');
            return `${selected ? '❯' : ' '} ${alias.padEnd(10, ' ')} ${details}`.trimEnd();
          };
          const renderModelList = (models: any[]) => {
            const rawList = Array.isArray(models) ? models : [];
            const list = rankModelsForProvider(activeProvider.id, rawList as ModelInfo[]);
            const current = configRef.current.model;
            const defaultModel: any = list[0];
            const lines: string[] = [];
            const defaultSelected = !current || current === defaultModel?.id;
            const defaultName = String(defaultModel?.name || defaultModel?.id || 'auto').trim();
            const defaultPricing = defaultModel ? modelPricing(defaultModel) : '';
            const defaultTail = [`Use the default model (currently ${defaultName})`, defaultPricing].filter(Boolean).join(' · ');
            lines.push(`${defaultSelected ? '❯' : ' '} default    ${defaultTail}`);
            const seen = new Set<string>();
            for (const m of list.slice(0, 30)) {
              const id = String(m?.id || '');
              if (!id || seen.has(id)) continue;
              seen.add(id);
              lines.push(formatModelLine(m, id === current));
            }
            return lines.join('\n');
          };
          if (!arg) {
            const pickerList = rankModelsForProvider(activeProvider.id, activeProvider.models);
            const currentIdx = pickerList.findIndex((m: any) => m.id === config.model);
            setModelPickerIdx(currentIdx >= 0 ? currentIdx : 0);
            setModelPickerOpen(true);
            return;
          }
          if (arg.trim().toLowerCase() === 'list') {
            if (hasKey) {
              try {
                const fetched = await fetchProviderModels(
                  activeProvider,
                  activeKey,
                  AbortSignal.timeout(12000)
                );
                if (fetched.length > 0) {
                  saveLiveModelEntries([
                    { providerId: activeProvider.id, models: fetched, fetchedAt: Date.now() },
                  ]);
                  const before = providersRef.current;
                  const nextList = before.map((p) =>
                    p.id === activeProvider.id ? { ...p, models: fetched } : p
                  );
                  commitProviders(nextList);
                  const diff = diffCatalogs(before, nextList);
                  const reconcileMsg = reconcileAfterProvidersChange(
                    nextList,
                    keysRef.current,
                    {}
                  );
                  if (reconcileMsg) appendSystem(reconcileMsg);
                  const changeNote = diff.hasChanges
                    ? `\nModel list changed:\n${formatCatalogDiff(diff)}`
                    : '';
                  appendSystem(
                    `Models for ${activeProvider.name}:${changeNote}

${renderModelList(fetched)}

Use /model to open the picker, or /model <alias|name|id> to switch.`
                  );
                  return;
                }
              } catch {}
            }
            appendSystem(
              `Models for ${activeProvider.name}:
${renderModelList(activeProvider.models as any[])}

Use /model to open the picker, or /model <alias|name|id> to switch.`
            );
            return;
          }
          const isDefault = arg.trim().toLowerCase() === 'default';
          const resolved = isDefault
            ? pickDefaultModel(activeProvider) || config.model
            : resolveModelAlias(arg, activeProvider);
          const resolvedInfo = activeProvider.models.find((m) => m.id === resolved);
          // A display-style name (contains whitespace) that matched no catalog
          // entry must not be saved as a raw model ID; that would send a bad
          // model name to the provider API and fail with 404.
          if (!isDefault && !resolvedInfo && /\s/.test(arg.trim())) {
            appendSystem(
              `No model matching "${arg.trim()}" for ${activeProvider.name}. Use /model to pick from the list, or /model list to view models.`,
              'error'
            );
            return;
          }
          persistConfig({ model: resolved });
          const resolvedName = resolvedInfo?.name || resolved;
          setEntries((prev) => [
            ...prev,
            { id: uuidv4(), kind: 'user', text: trimmed },
            {
              id: uuidv4(),
              kind: 'model-set',
              text: isDefault
                ? '(default) and saved as your default for new sessions'
                : 'and saved as your default for new sessions',
              modelHighlight: resolvedName,
            },
          ]);
          return;
        }
        if (cmd === '/models') {
          const q = arg.trim().toLowerCase();
          if (q === 'refresh' || q === 'check' || q === 'sync') {
            await refreshAccountAndModels({ manual: true, includeModels: true });
            return;
          }
          if (!q || q === 'list') {
            const lines = providers.map((p) => {
              const active = p.id === config.providerId ? ' (active)' : '';
              const has =
                Boolean(keys[p.id]) || p.id === 'ollama' || p.requiresKey === false;
              return `  - ${p.id}: ${p.models.length} models${has ? '' : ' [no-key]'}${active}`;
            });
            appendSystem(
              `Models by provider (${providers.length} providers):
${lines.join('\n')}

Use /models <provider> to list its models, /model to open the picker, or /models refresh to check your account and provider APIs for model updates.`
            );
            return;
          }
          const found =
            providers.find((p) => p.id.toLowerCase() === q) ||
            providers.find((p) => p.name.toLowerCase() === q) ||
            providers.find(
              (p) => p.id.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
            );
          if (!found) {
            appendSystem(`Unknown provider "${arg.trim()}". Use /models to list providers.`, 'error');
            return;
          }
          const modelLines = found.models.length
            ? found.models
                .map(
                  (m) =>
                    `  - ${m.name || m.id}${m.id && m.id !== m.name ? ` (${m.id})` : ''}`
                )
                .join('\n')
            : '  (no models)';
          appendSystem(
            `Models for ${found.name} (${found.id}) · ${found.models.length}:
${modelLines}`
          );
          return;
        }
        if (cmd === '/resume') {
          const target = arg ? findSession(arg, workspaceRoot) : listSessions(workspaceRoot)[0];
          if (!target) {
            appendSystem('No matching saved session found.');
            return;
          }
          loadSavedSession(target);
          return;
        }
        if (cmd === '/compact') {
          if (messages.length < 4) {
            appendSystem('Conversation is already short; nothing to compact.');
            return;
          }
          const effectivePid: ProviderId =
            activeProvider.apiFormat === 'anthropic' ? 'custom-anthropic' : activeProvider.id;
          try {
            const res = await compactMessagesIfNeeded({
              conversationId,
              messages,
              providerId: effectivePid,
              apiFormat: activeProvider.apiFormat,
              apiKey: activeKey,
              baseUrl: activeProvider.baseUrl,
              model: config.model,
              force: true,
            });
            if (res.didCompact) {
              setMessages(res.messages);
              appendSystem(`Compacted context — saved ~${res.savedTokens.toLocaleString()} tokens.`);
            } else {
              appendSystem('Context is already compact.');
            }
          } catch (err) {
            appendSystem((err as Error)?.message || String(err), 'error');
          }
          return;
        }
        if (cmd === '/tasks') {
          if (!bgTasks.length) {
            appendSystem('No background tasks in this session.');
            return;
          }
          appendSystem(
            bgTasks
              .map(
                (t) =>
                  `[${t.status}] ${t.id.slice(0, 6)} · ${t.label}${t.output ? `
    ${t.output.slice(0, 120)}` : ''}`
              )
              .join('\n')
          );
          return;
        }
        if (cmd === '/background') {
          if (!arg) {
            appendSystem('Usage: /background <task prompt>', 'error');
            return;
          }
          if (!hasKey) {
            appendSystem(`No API key configured for ${activeProvider.name}.`, 'error');
            return;
          }
          const taskId = uuidv4();
          const bgCtrl = new AbortController();
          bgAbortRefs.current.set(taskId, bgCtrl);
          setBgTasks((prev) => [
            ...prev,
            { id: taskId, label: arg, status: 'running', startedAt: Date.now() },
          ]);
          appendSystem(`Started background task [${taskId.slice(0, 6)}]: ${arg}`);
          let bgOut = '';
          void runAgentTurn({
            conversationId: taskId,
            messages: [{ id: uuidv4(), role: 'user', content: arg, createdAt: Date.now() }],
            workspaceRoot,
            provider: activeProvider,
            apiKey: activeKey,
            model: config.model,
            permissionMode: config.permissionMode,
            alwaysAllowedTools: alwaysAllowedRef.current,
            autoCompact: false,
            webSearchEnabled: config.webSearchEnabled,
            thinkingEnabled: false,
            thinkingBudget: 2048,
            signal: bgCtrl.signal,
            callbacks: {
              onThinkingDelta: () => {},
              onTextDelta: (d) => { bgOut += d; },
              onToolCallStart: () => {},
              onToolCallUpdate: () => {},
              onPlanUpdate: () => {},
              onAskUser: async () => 'Proceed',
              onRequestApproval: async () => 'allow',
            },
          })
            .then(() => {
              bgAbortRefs.current.delete(taskId);
              setBgTasks((prev) =>
                prev.map((t) => (t.id === taskId ? { ...t, status: 'done', output: bgOut } : t))
              );
            })
            .catch((err) => {
              bgAbortRefs.current.delete(taskId);
              const aborted = (err as Error)?.name === 'AbortError';
              setBgTasks((prev) =>
                prev.map((t) =>
                  t.id === taskId
                    ? {
                        ...t,
                        status: 'error',
                        output: aborted ? 'Stopped by user.' : formatCliError(err).title,
                      }
                    : t
                )
              );
            });
          return;
        }
        if (cmd === '/loop') {
          if (arg === 'stop') {
            if (loopTimerRef.current) {
              clearInterval(loopTimerRef.current);
              loopTimerRef.current = null;
              appendSystem('Stopped /loop.');
            } else {
              appendSystem('No active /loop running.');
            }
            return;
          }
          const sec = Number(rest[0]);
          const loopPrompt = rest.slice(1).join(' ').trim();
          if (!Number.isFinite(sec) || sec < 5 || !loopPrompt) {
            appendSystem('Usage: /loop <seconds>=5+ <prompt>  (or /loop stop)', 'error');
            return;
          }
          if (loopTimerRef.current) clearInterval(loopTimerRef.current);
          appendSystem(`Scheduled /loop every ${sec}s: "${loopPrompt}" (/loop stop to cancel)`);
          loopTimerRef.current = setInterval(() => {
            void sendPrompt(loopPrompt);
          }, sec * 1000);
          return;
        }
        if (cmd === '/teleport' || cmd === '/remote-control' || cmd === '/schedule') {
          appendSystem(
            `${cmd} is linked to Vesper Desktop cloud sync & scheduler. Open Vesper Desktop to manage cloud/scheduled tasks.`
          );
          return;
        }
        if (cmd === '/feedback') {
          appendSystem('Report issues or feedback at https://github.com/ZStudio-lab/Vesper/issues');
          return;
        }
        if (cmd === '/effort') {
          const validEffort: EffortLevel[] = ['low', 'medium', 'high', 'max'];
          const budgets: Record<string, number> = { low: 2048, medium: 6000, high: 12000, max: 24000 };
          const level = arg.trim().toLowerCase() as EffortLevel;
          if (!validEffort.includes(level)) {
            appendSystem(`Current effort: ${config.effort || 'high'} (thinking budget ${config.thinkingBudget}). Usage: /effort <low|medium|high|max>`, 'error');
            return;
          }
          persistConfig({ effort: level, thinkingBudget: budgets[level] });
          appendSystem(`Effort set to ${level} (thinking budget ${budgets[level]} tokens).`);
          return;
        }
        if (cmd === '/permissions') {
          const order: PermissionMode[] = ['ask', 'auto-edits', 'plan', 'full-auto'];
          const target = arg.trim().toLowerCase() as PermissionMode;
          let nextMode: PermissionMode;
          if (order.includes(target)) nextMode = target;
          else if (!target) nextMode = order[(order.indexOf(config.permissionMode) + 1) % order.length];
          else {
            appendSystem('Usage: /permissions <ask|auto-edits|plan|full-auto>', 'error');
            return;
          }
          persistConfig({ permissionMode: nextMode });
          appendSystem(`Permission mode set to ${nextMode}.`);
          return;
        }
        if (cmd === '/plan') {
          const nextMode: PermissionMode = config.permissionMode === 'plan' ? 'ask' : 'plan';
          persistConfig({ permissionMode: nextMode });
          appendSystem(nextMode === 'plan' ? 'Plan mode on (read-only).' : 'Plan mode off.');
          return;
        }
        if (cmd === '/key') {
          const parts = arg.split(/\s+/).filter(Boolean);
          if (!parts.length) {
            appendSystem('Usage: /key <providerId> <apiKey>');
            return;
          }
          const pid = parts[0].toLowerCase();
          const found = providers.find((p) => p.id.toLowerCase() === pid || p.name.toLowerCase() === pid || p.id.toLowerCase().includes(pid));
          if (!found) {
            appendSystem(`Unknown provider "${parts[0]}". Use /provider to list providers.`, 'error');
            return;
          }
          const keyVal = parts.slice(1).join(' ').trim();
          if (!keyVal) {
            appendSystem(`Usage: /key ${found.id} <apiKey>`);
            return;
          }
          saveApiKey(found.id, keyVal);
          commitKeys({ ...keysRef.current, [found.id]: keyVal });
          appendSystem(`Saved API key for ${found.name} (${found.id}).`);
          return;
        }
        if (cmd === '/rename') {
          const name = arg.trim();
          if (!name) {
            appendSystem('Usage: /rename <session name>', 'error');
            return;
          }
          setSessionTitle(name);
          appendSystem(`Session renamed to "${name}".`);
          return;
        }
        if (cmd === '/export') {
          const target = path.resolve(workspaceRoot, arg || `vesper-session-${conversationId.slice(0, 8)}.md`);
          const md = [`# ${sessionTitle}`, '', ...messages.map((m) => `## ${m.role}\n\n${m.content || ''}\n`)].join('\n');
          try {
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.writeFileSync(target, md, 'utf8');
            appendSystem(`Exported conversation to ${target}`);
          } catch (e) {
            appendSystem(`Export failed: ${String(e)}`, 'error');
          }
          return;
        }
        if (cmd === '/diff') {
          const out = await runDirectShell('git diff', workspaceRoot);
          appendSystem(out.trim() ? out.slice(0, 12000) : 'No uncommitted changes.');
          return;
        }
        if (cmd === '/memory') {
          if (arg.trim()) {
            appendSystem(saveMemoryNote(workspaceRoot, arg.trim(), 'project'));
          } else {
            const mem = loadHierarchicalMemory(workspaceRoot);
            appendSystem(mem || 'No memory saved yet. Use /memory <note> to save one.');
          }
          return;
        }
        if (cmd === '/rewind') {
          if (!checkpointRef.current.list().length) {
            appendSystem('No checkpoints to rewind.');
            return;
          }
          setRewindHoverIdx(0);
          setRewindOpen(true);
          return;
        }
        if (cmd === '/branch' || cmd === '/fork') {
          const newId = uuidv4();
          const baseTitle = sessionTitle === 'Vesper Code Session' ? 'Vesper Code Session' : sessionTitle;
          const title = arg.trim() || `${baseTitle} (${cmd === '/fork' ? 'fork' : 'branch'})`;
          const conv: Conversation = {
            id: newId,
            title,
            projectId: null,
            starred: false,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            messages: messages.map((m) => ({ ...m })),
            providerId: activeProvider.id,
            model: config.model,
            thinkingEnabled: config.thinkingEnabled,
            thinkingBudget: config.thinkingBudget,
            styleId: 'default',
            webSearchEnabled: config.webSearchEnabled,
            artifactsEnabled: false,
            mode: 'cowork',
            workspaceFolder: workspaceRoot,
          };
          setConversationId(newId);
          setSessionTitle(title);
          saveSession(conv);
          appendSystem(`${cmd === '/fork' ? 'Forked' : 'Branched'} into new session "${title}".`);
          return;
        }
        if (cmd === '/init') {
          const target = path.join(workspaceRoot, 'CLAUDE.md');
          if (fs.existsSync(target)) {
            appendSystem(`CLAUDE.md already exists at ${target}.`);
            return;
          }
          const content = `# CLAUDE.md\n\nProject notes and conventions for ${path.basename(workspaceRoot)}.\n\n## Build & Test\n\n- Describe build/test commands here.\n`;
          fs.writeFileSync(target, content, 'utf8');
          appendSystem(`Created ${target}. Edit it to add project instructions.`);
          return;
        }
        if (cmd === '/mcp') {
          const configs = discoverClaudeMcpConfigs(workspaceRoot);
          appendSystem(
            configs.length
              ? 'MCP servers:\n' + configs.map((c: any) => `  - ${c.name}${c.command ? ` (${c.command})` : c.url ? ` (${c.url})` : ''}`).join('\n')
              : 'No MCP servers configured.'
          );
          return;
        }
        if (cmd === '/plugin' || cmd === '/reload-plugins') {
          const plugins = discoverClaudePlugins(workspaceRoot);
          if (!plugins.length) {
            appendSystem('No Claude plugins found.');
            return;
          }
          appendSystem(
            `Plugins (${plugins.length}):\n` +
              plugins.map((p) => `  - ${p.name}${p.version ? ` v${p.version}` : ''} · ${p.commands.length} command(s), ${p.skills.length} skill(s)`).join('\n')
          );
          return;
        }
        if (cmd === '/btw') {
          if (!arg.trim()) {
            appendSystem('Usage: /btw <question>', 'error');
            return;
          }
          if (!hasKey) {
            appendSystem(`No API key found for ${activeProvider.name}.`, 'error');
            return;
          }
          appendSystem(`/btw ${arg}`);
          let sideText = '';
          try {
            await runAgentTurn({
              conversationId,
              messages: [{ id: uuidv4(), role: 'user', content: arg, createdAt: Date.now() }],
              workspaceRoot,
              provider: activeProvider,
              apiKey: activeKey,
              model: config.model,
              permissionMode: config.permissionMode,
              alwaysAllowedTools: alwaysAllowedRef.current,
              autoCompact: false,
              webSearchEnabled: config.webSearchEnabled,
              thinkingEnabled: false,
              thinkingBudget: 2048,
              signal: new AbortController().signal,
              callbacks: {
                onThinkingDelta: () => {},
                onTextDelta: (d) => { sideText += d; },
                onToolCallStart: () => {},
                onToolCallUpdate: () => {},
                onPlanUpdate: () => {},
                onAskUser: async () => 'Proceed',
                onRequestApproval: async () => 'allow',
              },
            });
            appendSystem(sideText.trim() || '(no response)');
          } catch (err) {
            appendSystem((err as Error)?.message || String(err), 'error');
          }
          return;
        }
      }

      if (!hasKey) {
          appendSystem(
            `No API key found for ${activeProvider.name}. Run /key ${activeProvider.id} <your-key> or set env var.`,
            'error'
          );
          return;
        }

        let effectiveRaw = trimmed;
        if (trimmed === '/review' || trimmed === '/code-review') {
          effectiveRaw =
            'Review the current uncommitted git diff and recent changes for bugs, edge cases, regressions, and code quality issues. Provide specific, actionable feedback.';
        } else if (trimmed === '/security-review') {
          effectiveRaw =
            'Audit the current repository and uncommitted diff for security vulnerabilities, secret leaks, unsafe patterns, and compliance issues. Be thorough.';
        } else if (trimmed.startsWith('/batch ')) {
          effectiveRaw = `Coordinate a parallelized multi-file batch refactor using spawn_subagent where appropriate. Task: ${trimmed.slice('/batch '.length).trim()}`;
        }

        setPromptHistory((prev) => [...prev.slice(-49), trimmed]);
        setHistoryIdx(-1);

        const expanded = preparePromptInput(effectiveRaw, workspaceRoot);
        const userMsg: Message = {
          id: uuidv4(),
          role: 'user',
          content: expanded,
          attachments: pastedImages.length ? pastedImages : undefined,
          createdAt: Date.now(),
        };
        if (pastedImages.length) setPastedImages([]);
        const turnIdx = checkpointRef.current.list().length + 1;
        checkpointRef.current.beginTurn(turnIdx, trimmed, messages.length);

        const nextMessages = [...messages, userMsg];
        setMessages(nextMessages);
        setEntries((prev) => [...prev, { id: userMsg.id, kind: 'user', text: trimmed }]);

        setBusy(true);
        setStreamThinking('');
        setStreamText('');
        setStreamTools([]);
        setStreamPhases([]);
        setChatScroll(0);

        const ctrl = new AbortController();
        abortRef.current = ctrl;
        let accThinking = '';
        let accText = '';
        let accTools: ToolCallRecord[] = [];
        let accPhases: AssistantPhase[] = [{ tools: [], text: '' }];

        try {
          const res = await runAgentTurn({
            conversationId,
            messages: nextMessages,
            workspaceRoot,
            provider: activeProvider,
            apiKey: activeKey,
            model: config.model,
            permissionMode: config.permissionMode,
            alwaysAllowedTools: alwaysAllowedRef.current,
            allowedTools: allowedTools.length ? allowedTools : config.allowedTools,
            disallowedTools: disallowedTools.length ? disallowedTools : config.disallowedTools,
            autoCompact: config.autoCompact,
            webSearchEnabled: config.webSearchEnabled,
            thinkingEnabled: fastMode ? false : config.thinkingEnabled,
            thinkingBudget: fastMode ? 0 : config.thinkingBudget,
            globalInstructions: accountInfoRef.current.globalInstructions,
            systemPromptOverride,
            appendSystemPrompt,
            checkpointManager: checkpointRef.current,
            signal: ctrl.signal,
            callbacks: {
              onThinkingDelta: (d) => {
                accThinking += d;
                setStreamThinking(accThinking);
              },
              onTextDelta: (d) => {
                accText += d;
                setStreamText(accText);
                const last = accPhases[accPhases.length - 1];
                last.text += d;
                setStreamPhases([...accPhases]);
              },
              onToolCallStart: (tc) => {
                accTools = [...accTools, tc];
                setStreamTools(accTools);
                const last = accPhases[accPhases.length - 1];
                if (last.text.trim()) {
                  accPhases = [...accPhases, { tools: [tc], text: '' }];
                } else {
                  last.tools = [...last.tools, tc];
                }
                setStreamPhases([...accPhases]);
              },
              onToolCallUpdate: (tc) => {
                accTools = accTools.map((t) => (t.id === tc.id ? tc : t));
                setStreamTools(accTools);
                accPhases = accPhases.map((ph) => ({
                  ...ph,
                  tools: ph.tools.map((t) => (t.id === tc.id ? tc : t)),
                }));
                setStreamPhases([...accPhases]);
              },
              onPlanUpdate: (p) => setPlan(p),
              onAskUser: (req) =>
                new Promise<string>((resolve) => {
                  setAskCustomInput('');
                  setPendingAsk({ ...req, resolve });
                }),
              onRequestApproval: (req) =>
                new Promise<'allow' | 'always' | 'deny'>((resolve) => {
                  setPendingApproval({ ...req, resolve });
                }),
            },
          });

          const inTokens = res.usage?.inputTokens || estimateMessageTokens(nextMessages);
          const outTokens = res.usage?.outputTokens || Math.ceil(accText.length / 4);
          setSessionTokens((prev) => ({ in: prev.in + inTokens, out: prev.out + outTokens }));
          const assistantMsg: Message = {
            id: uuidv4(),
            role: 'assistant',
            content: accText,
            thinking: accThinking || undefined,
            toolCalls: accTools.length ? accTools : undefined,
            usage: res.usage,
            createdAt: Date.now(),
          };

          const baseMsgs = res.compactedMessages || nextMessages;
          const finalMsgs = [...baseMsgs, assistantMsg];
          setMessages(finalMsgs);
          setEntries((prev) => [
            ...prev,
            {
              id: assistantMsg.id,
              kind: 'assistant',
              text: accText,
              tools: accTools.length ? accTools : undefined,
              phases: accPhases.filter((p) => p.tools.length > 0 || p.text.trim().length > 0),
            },
          ]);

          const titleToSave =
            sessionTitle === 'Vesper Code Session' ? trimmed.slice(0, 60) : sessionTitle;
          setSessionTitle(titleToSave);
          const conv: Conversation = {
            id: conversationId,
            title: titleToSave,
            projectId: null,
            starred: false,
            createdAt: nextMessages[0]?.createdAt || Date.now(),
            updatedAt: Date.now(),
            messages: finalMsgs,
            providerId: activeProvider.id,
            model: config.model,
            thinkingEnabled: config.thinkingEnabled,
            thinkingBudget: config.thinkingBudget,
            styleId: 'default',
            webSearchEnabled: config.webSearchEnabled,
            artifactsEnabled: false,
            mode: 'cowork',
            workspaceFolder: workspaceRoot,
          };
          saveSession(conv);
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') {
            appendSystem('Interrupted.', 'error');
          } else {
            appendSystem((err as Error)?.message || String(err), 'error');
          }
        } finally {
          abortRef.current = null;
          setBusy(false);
          setStreamThinking('');
          setStreamText('');
          setStreamTools([]);
        }
      },
      [
        busy,
        config,
        activeProvider,
        activeKey,
        hasKey,
        messages,
        conversationId,
        sessionTitle,
        workspaceRoot,
        providers,
        allowedTools,
        disallowedTools,
        systemPromptOverride,
        appendSystemPrompt,
        bgTasks,
        sessionTokens,
        loadSavedSession,
        exit,
        appendSystem,
        fastMode,
        pastedImages,
        persistConfig,
        authUser,
        refreshAccountAndModels,
        reconcileAfterProvidersChange,
        commitProviders,
        commitKeys,
      ]
  );

  const sendPromptRef = useRef<(text: string, opts?: { fromQueue?: boolean }) => Promise<void>>(async () => {});
  sendPromptRef.current = sendPrompt;

  useEffect(() => {
    if (!trusted || authStatus !== 'signed-in' || ranInitialRef.current) return;
    ranInitialRef.current = true;
    if (initialSessionId) {
      const target = findSession(initialSessionId, workspaceRoot);
      if (target) loadSavedSession(target);
    } else if (resumeLatest) {
      const latest = listSessions(workspaceRoot)[0];
      if (latest) loadSavedSession(latest);
    }
    if (initialPrompt && initialPrompt.trim()) {
      setInputState((prev) => (prev.text === initialPrompt ? createInputState('') : prev));
      void sendPromptRef.current(initialPrompt);
    }
  }, [trusted, authStatus]);

  const acItems = useMemo(
    () =>
      !busy && !pendingApproval && !pendingAsk && !rewindOpen
        ? getAutocompleteItems({
            input: inputState.text,
            workspaceRoot,
            providers,
            activeProvider,
            keys,
          })
        : [],
    [busy, pendingApproval, pendingAsk, rewindOpen, inputState.text, workspaceRoot, providers, activeProvider, keys]
  );

  useEffect(() => {
    if (acIndex !== 0) setAcIndex(0);
  }, [inputState.text]);

  useEffect(() => {
    if (!modelPickerOpen) return;
    const maxIdx = rankModelsForProvider(activeProvider.id, activeProvider.models).length - 1;
    if (maxIdx < 0 && modelPickerIdx !== 0) setModelPickerIdx(0);
    else if (maxIdx >= 0 && modelPickerIdx > maxIdx) setModelPickerIdx(maxIdx);
  }, [modelPickerOpen, activeProvider.id, activeProvider.models, modelPickerIdx]);

  useEffect(() => {
    if (!busy && !drainingQueueRef.current && queuedMessages.length > 0) {
      void runQueuedMessages(false);
    }
  }, [busy, queuedMessages.length, runQueuedMessages]);

  useEffect(() => {
    if (authStatus !== 'signed-in' || !sessionRef.current) return;
    void refreshAccountAndModels({ includeModels: true, startup: true });
    const accountTimer = setInterval(() => {
      void refreshAccountAndModels({ includeModels: false });
    }, ACCOUNT_REFRESH_INTERVAL_MS);
    const modelsTimer = setInterval(() => {
      void refreshAccountAndModels({ includeModels: true });
    }, MODEL_REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(accountTimer);
      clearInterval(modelsTimer);
    };
  }, [authStatus, refreshAccountAndModels]);

  useEffect(() => {
    const name = sessionTitle && sessionTitle !== 'Vesper Code Session' ? sessionTitle : '';
    setTerminalTitle(name ? `${name} — Vesper` : '✶ Vesper');
  }, [sessionTitle]);

  useEffect(() => {
    if (!canAutoUpdateCli()) return;
    let cancelled = false;
    let busy = false;
    const runCheck = async () => {
      if (cancelled || busy) return;
      busy = true;
      try {
        const info = await checkForCliUpdate(CLI_VERSION);
        if (!info || cancelled) return;
        setCliUpdate((prev) =>
          prev.status === 'ready' && prev.version === info.version
            ? prev
            : { status: 'downloading', version: info.version }
        );
        const ready = await downloadCliUpdate(info);
        if (cancelled) return;
        setCliUpdate({
          status: 'ready',
          version: ready.version,
          filePath: ready.filePath,
        });
      } catch {
        if (!cancelled) {
          setCliUpdate((prev) => (prev.status === 'ready' ? prev : { status: 'idle' }));
        }
      } finally {
        busy = false;
      }
    };
    const firstTimer = setTimeout(() => void runCheck(), 2500);
    const interval = setInterval(() => void runCheck(), 6 * 60 * 60 * 1000);
    return () => {
      cancelled = true;
      clearTimeout(firstTimer);
      clearInterval(interval);
    };
  }, []);

  const applyCliUpdate = useCallback(() => {
    const ready: CliUpdateReady | null =
      cliUpdate.status === 'ready' && cliUpdate.version && cliUpdate.filePath
        ? { version: cliUpdate.version, filePath: cliUpdate.filePath }
        : null;
    if (!ready) return;
    const spawned = restartToApplyCliUpdate(ready);
    if (!spawned) {
      appendSystem('Could not start the update helper. Try running the installer manually.', 'error');
      return;
    }
    exit();
  }, [appendSystem, cliUpdate, exit]);

  useEffect(() => {
    if (!trusted || authStatus !== 'signed-in') return;
    setLogoFrame(0);
    setLogoAnimating(true);
    const startedAt = Date.now();
    const id = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      if (elapsed >= VESPER_LOGO_ANIMATION_MS) {
        setLogoFrame(VESPER_LOGO_FINAL_FRAME);
        setLogoAnimating(false);
        clearInterval(id);
        return;
      }
      const step = Math.floor(elapsed / VESPER_LOGO_STEP_MS) % VESPER_LOGO_SEQUENCE.length;
      setLogoFrame(VESPER_LOGO_SEQUENCE[step]);
    }, VESPER_LOGO_STEP_MS);
    return () => {
      clearInterval(id);
      setLogoAnimating(false);
    };
  }, [trusted, authStatus]);

  useEffect(() => {
    if (!busy) return;
    setTipIdx(Math.floor(Math.random() * VESPER_TIPS.length));
    const id = setInterval(() => {
      setBusyTick((t) => t + 1);
    }, 900);
    return () => clearInterval(id);
  }, [busy]);

  function showCopyNotice(text: string, error = false) {
    setCopyNotice({ text, error });
    if (copyNoticeTimerRef.current) clearTimeout(copyNoticeTimerRef.current);
    copyNoticeTimerRef.current = setTimeout(() => {
      copyNoticeTimerRef.current = null;
      setCopyNotice(null);
    }, 2200);
  }

  function copyToClipboard(text: string, okLabel = 'Copied message') {
    if (!text) return;
    void copyTextToClipboard(text)
      .then((res) => {
        if (res.ok) showCopyNotice(okLabel);
        else {
          showCopyNotice('Copy failed', true);
          appendSystem(`Clipboard copy failed: ${res.error || 'clipboard unavailable'}.`, 'error');
        }
      })
      .catch((err) => {
        showCopyNotice('Copy failed', true);
        appendSystem(`Clipboard copy failed: ${(err as Error)?.message || String(err)}.`, 'error');
      });
  }

  function rectHasCell(node: any, evt: MouseEventInfo): boolean {
    const rect = getLayoutRect(node);
    return Boolean(rect && rectContainsCell(rect, evt.col, evt.row));
  }

  function scrollChatByWheel(evt: MouseEventInfo) {
    if (authStatus !== 'signed-in' || !trusted || sessionsOpen) return;
    if (dragRef.current?.active) return;
    const rect = getLayoutRect(chatRef.current);
    if (!rect || !rectContainsCell(rect, evt.col, evt.row)) return;
    const delta = evt.wheelUp ? MOUSE_WHEEL_STEP : -MOUSE_WHEEL_STEP;
    setChatScroll((s) => Math.max(0, Math.min(maxChatScroll, s + delta)));
  }

  function moveChatDrag(evt: MouseEventInfo) {
    const drag = dragRef.current;
    if (!drag?.active) return;
    if (authStatus !== 'signed-in' || !trusted || sessionsOpen) return;
    const rect = getLayoutRect(chatRef.current);
    if (!rect || visibleChatLines.length === 0) return;
    const relRow = Math.max(
      0,
      Math.min(visibleChatLines.length - 1, evt.row - 1 - rect.y)
    );
    const cell = Math.max(
      0,
      Math.min(Math.max(0, termWidth - 1), evt.col - 1 - rect.x)
    );
    const point: ChatPoint = { line: visibleChatStart + relRow, cell };
    if (compareChatPoints(point, drag.anchor) !== 0) drag.moved = true;
    drag.focus = point;
    if (drag.moved) setChatSelection({ anchor: drag.anchor, focus: point });
  }

  function finishChatDrag() {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    setChatSelection(null);
    if (!drag.active) return;
    if (drag.moved) {
      const selected = selectedTextFromLines(chatLines, drag.anchor, drag.focus, termWidth);
      if (selected.trim()) {
        copyToClipboard(selected, 'Copied selection');
        return;
      }
    }
    if (drag.clickText) copyToClipboard(drag.clickText, 'Copied message');
  }

  function onMouseEvent(evt: MouseEventInfo) {
    if (evt.isMotion && !evt.wheelUp && !evt.wheelDown) {
      moveChatDrag(evt);
      return;
    }
    if (evt.wheelUp || evt.wheelDown) {
      scrollChatByWheel(evt);
      return;
    }
    if (evt.button !== 0) return;
    if (evt.release) {
      // Use the mouse-up cell as the final selection endpoint so drags that end
      // without a preceding motion report still copy the exact released text.
      if (dragRef.current?.active) moveChatDrag(evt);
      finishChatDrag();
      return;
    }

    // Left press: precise hit-testing follows the rendered frame.
    if (authStatus === 'checking') return;
    if (authStatus === 'signed-out') {
      if (!loginBusy && rectHasCell(loginButtonRef.current, evt)) void beginLogin();
      return;
    }
    if (!trusted) {
      if (rectHasCell(trustYesRef.current, evt)) {
        setTrustCursor(1);
        const existing = Array.isArray(config.trustedFolders) ? config.trustedFolders : [];
        const nextTrusted = existing.some((f) => path.resolve(f) === path.resolve(workspaceRoot))
          ? existing
          : [...existing, workspaceRoot];
        persistConfig({ trustedFolders: nextTrusted });
        setTrusted(true);
        return;
      }
      if (rectHasCell(trustNoRef.current, evt)) {
        setTrustCursor(0);
        exit();
        return;
      }
      return;
    }
    if (sessionsOpen) {
      for (const [key, node] of Object.entries(savedRowRefs.current)) {
        if (node && rectHasCell(node, evt)) {
          const session = listSessions(workspaceRoot).slice(0, 12)[Number(key)];
          if (session) loadSavedSession(session);
          setSessionsOpen(false);
          return;
        }
      }
      if (rectHasCell(currentSessionRef.current, evt)) {
        setSessionsOpen(false);
      }
      return;
    }
    if (pendingApproval) {
      const decide = (d: 'allow' | 'always' | 'deny') => {
        if (d === 'always') alwaysAllowedRef.current.add(pendingApproval.toolName);
        pendingApproval.resolve(d);
        setPendingApproval(null);
      };
      if (rectHasCell(approvalAllowRef.current, evt)) { decide('allow'); return; }
      if (rectHasCell(approvalAlwaysRef.current, evt)) { decide('always'); return; }
      if (rectHasCell(approvalDenyRef.current, evt)) { decide('deny'); return; }
      return;
    }
    if (pendingAsk) {
      const finishAsk = (answer: string) => {
        pendingAsk.resolve(answer);
        setPendingAsk(null);
        setAskCustomInput('');
        setAskHoverIdx(0);
      };
      for (const [key, node] of Object.entries(askRowRefs.current)) {
        if (node && rectHasCell(node, evt)) {
          const option = pendingAsk.options[Number(key)];
          if (option !== undefined) finishAsk(option);
          return;
        }
      }
      return;
    }
    if (rewindOpen) {
      const cps = checkpointRef.current.list().slice(0, 9);
      for (const [key, node] of Object.entries(rewindRowRefs.current)) {
        if (node && rectHasCell(node, evt)) {
          const cp = cps[Number(key)];
          if (!cp) return;
          const result = checkpointRef.current.rewindTo(workspaceRoot, messages, cp.turnIndex, 'both');
          setMessages(result.nextMessages);
          setEntries(entriesFromMessages(result.nextMessages));
          setRewindOpen(false);
          setRewindHoverIdx(-1);
          appendSystem(`Rewound to turn ${cp.turnIndex}: ${cp.label} (${result.restoredFiles.length} file(s) restored).`);
          return;
        }
      }
      return;
    }
    if (modelPickerOpen) {
      for (const [key, node] of Object.entries(modelRowRefs.current)) {
        if (node && rectHasCell(node, evt)) {
          const m: any = pickerShownModels[Number(key)];
          if (m?.id) {
            persistConfig({ model: m.id });
            appendSystem(`Switched model to ${m.name || m.id}.`);
            setModelPickerOpen(false);
          }
          return;
        }
      }
      return;
    }
    if (reverseSearchOpen) return;
    if (showShortcuts) {
      if (rectHasCell(shortcutsRef.current, evt)) setShowShortcuts(false);
      return;
    }
    if (cliUpdate.status === 'ready' && rectHasCell(updatePromptRef.current, evt)) {
      applyCliUpdate();
      return;
    }

    // Autocomplete suggestions: click runs a command or inserts an argument.
    for (const [key, node] of Object.entries(acRowRefs.current)) {
      if (node && rectHasCell(node, evt)) {
        const item = acItems[Number(key)];
        if (!item) return;
        const rawTrim = inputState.text.trim();
        const exactTyped = item.insertText.trim() === rawTrim || item.label === rawTrim;
        if (item.executeOnEnter || exactTyped) {
          const submitText = item.executeOnEnter ? item.insertText : rawTrim;
          setInputState(createInputState(''));
          setHistoryIdx(-1);
          setChatScroll(0);
          historyDraftRef.current = null;
          void sendPromptRef.current(submitText);
        } else {
          setInputState(createInputState(item.insertText));
          setHistoryIdx(-1);
          historyDraftRef.current = null;
        }
        return;
      }
    }

    // Input box: click places the text caret at the exact cell.
    if (inputBoxRef.current && rectHasCell(inputBoxRef.current, evt)) {
      const rect = getLayoutRect(inputBoxRef.current);
      if (rect) {
        const rowIdx = evt.row - 1 - rect.y;
        const textCell = Math.max(0, evt.col - 1 - rect.x - 2);
        const cursor = inputCursorAtCell(inputRows, rowIdx, textCell);
        if (cursor !== null) {
          setInputState((prev) => ({ ...prev, cursor }));
          if (historyIdx !== -1) setHistoryIdx(-1);
        }
      }
      return;
    }

    // Chat press: begin a potential drag-select; a plain click copies the
    // whole message on release.
    if (chatRef.current && !dragRef.current) {
      const rect = getLayoutRect(chatRef.current);
      if (rect && rectContainsCell(rect, evt.col, evt.row)) {
        const relRow = evt.row - 1 - rect.y;
        if (relRow >= 0 && relRow < visibleChatLines.length) {
          const cell = Math.max(0, Math.min(Math.max(0, termWidth - 1), evt.col - 1 - rect.x));
          const absLine = visibleChatStart + relRow;
          const anchor: ChatPoint = { line: absLine, cell };
          dragRef.current = {
            active: true,
            moved: false,
            anchor,
            focus: anchor,
            clickText: chatLines[absLine]?.copyText,
          };
          setChatSelection(null);
        }
      }
    }
  }

  useInput((ch, key) => {
    // SGR 1006 mouse reports can share a stdin chunk with keyboard input.
    // Strip them before Ink's parsed input reaches the editor; useMouse still
    // receives the raw chunk via Ink's internal input emitter.
    if (typeof ch === 'string' && (ch.includes('[<') || /^;\d+(?:;\d+){0,2}[Mm]?$/.test(ch))) {
      const withoutMouse = ch.replace(/\x1b?\[<\d+;\d+;\d+[Mm]/g, '');
      if (!withoutMouse) return;
      if (/^(?:\[<?\d*(?:;\d*){0,2}[Mm]?|;\d+(?:;\d+){0,2}[Mm]?)$/.test(withoutMouse)) return;
      if (withoutMouse !== ch) ch = withoutMouse;
    }
    const now = Date.now();
    const enterPressed = key.return || ch === '\r' || ch === '\n';
    const editInput = (fn: (prev: InputState) => InputState) => {
      setInputState(fn);
      if (historyIdx !== -1) setHistoryIdx(-1);
    };

    // --- Mandatory GitHub sign-in gate ---
    if (authStatus !== 'signed-in') {
      if (key.ctrl && ch === 'c') {
        try {
          loginAbortRef.current?.abort();
        } catch {}
        exit();
        return;
      }
      if (authStatus === 'signed-out') {
        if (loginBusy) {
          if (key.escape) loginAbortRef.current?.abort();
          return;
        }
        if (enterPressed) {
          void beginLogin();
          return;
        }
        if (key.escape) exit();
      }
      return;
    }

    // --- Trust / safety screen ---
    if (!trusted) {
      if (key.upArrow || key.downArrow || key.leftArrow || key.rightArrow || key.tab) {
        setTrustCursor((prev) => (prev === 0 ? 1 : 0));
        return;
      }
      if (enterPressed || ch === 'y' || ch === 'Y') {
        if (trustCursor === 1 || ch === 'y' || ch === 'Y') {
          const existing = Array.isArray(config.trustedFolders) ? config.trustedFolders : [];
          const nextTrusted = existing.some((f) => path.resolve(f) === path.resolve(workspaceRoot))
            ? existing
            : [...existing, workspaceRoot];
          persistConfig({ trustedFolders: nextTrusted });
          setTrusted(true);
        } else {
          exit();
        }
        return;
      }
      if (ch === 'n' || ch === 'N' || key.escape || (key.ctrl && ch === 'c')) {
        exit();
      }
      return;
    }

    // --- Permission approval prompt ---
    if (pendingApproval) {
      const req = pendingApproval;
      const decide = (d: 'allow' | 'always' | 'deny') => {
        if (d === 'always') alwaysAllowedRef.current.add(req.toolName);
        req.resolve(d);
        setPendingApproval(null);
      };
      if (ch === 'y' || ch === 'Y') { decide('allow'); return; }
      if (ch === 'a' || ch === 'A') { decide('always'); return; }
      if (ch === 'n' || ch === 'N' || key.escape) { decide('deny'); return; }
      if (key.leftArrow) {
        setApprovalHover((h) => (h === 'allow' ? 'always' : h === 'always' ? 'deny' : 'allow'));
        return;
      }
      if (key.rightArrow) {
        setApprovalHover((h) => (h === 'allow' ? 'deny' : h === 'deny' ? 'always' : 'allow'));
        return;
      }
      if (enterPressed) { decide(approvalHover); return; }
      return;
    }

    // --- Ask-user prompt ---
    if (pendingAsk) {
      const ask = pendingAsk;
      const finishAsk = (answer: string) => {
        ask.resolve(answer);
        setPendingAsk(null);
        setAskCustomInput('');
        setAskHoverIdx(0);
      };
      const optCount = ask.options.length;
      if (key.escape) { finishAsk(ask.options[0] || ''); return; }
      if (key.upArrow) { setAskHoverIdx((i) => (optCount ? (i - 1 + optCount) % optCount : 0)); return; }
      if (key.downArrow) { setAskHoverIdx((i) => (optCount ? (i + 1) % optCount : 0)); return; }
      if (enterPressed) {
        const typed = askCustomInput.trim();
        if (typed) finishAsk(typed);
        else finishAsk(ask.options[askHoverIdx] || ask.options[0] || '');
        return;
      }
      if (key.backspace || key.delete) {
        setAskCustomInput((s) => s.slice(0, -1));
        return;
      }
      if (ch && !key.ctrl && !key.meta) {
        if (/^[1-9]$/.test(ch) && !askCustomInput) {
          const idx = Number(ch) - 1;
          if (idx < optCount) { finishAsk(ask.options[idx]); return; }
        }
        const clean = ch.replace(/[\r\n]+/g, ' ').replace(/\x1b/g, '');
        if (clean) setAskCustomInput((s) => s + clean);
        return;
      }
      return;
    }

    // --- Rewind checkpoint picker ---
    if (rewindOpen) {
      const cps = checkpointRef.current.list().slice(0, 9);
      const doRewind = (idx: number) => {
        const cp = cps[idx];
        if (!cp) return;
        const result = checkpointRef.current.rewindTo(workspaceRoot, messages, cp.turnIndex, 'both');
        setMessages(result.nextMessages);
        setEntries(entriesFromMessages(result.nextMessages));
        setRewindOpen(false);
        setRewindHoverIdx(-1);
        appendSystem(`Rewound to turn ${cp.turnIndex}: ${cp.label} (${result.restoredFiles.length} file(s) restored).`);
      };
      if (key.escape) { setRewindOpen(false); setRewindHoverIdx(-1); return; }
      if (key.upArrow) { setRewindHoverIdx((i) => (cps.length ? (i <= 0 ? cps.length - 1 : i - 1) : -1)); return; }
      if (key.downArrow) { setRewindHoverIdx((i) => (cps.length ? (i + 1) % cps.length : -1)); return; }
      if (/^[1-9]$/.test(ch)) { doRewind(Number(ch) - 1); return; }
      if (enterPressed) { doRewind(rewindHoverIdx >= 0 ? rewindHoverIdx : 0); return; }
      return;
    }

    // --- Model picker ---
    if (modelPickerOpen) {
      const models = rankModelsForProvider(activeProvider.id, activeProvider.models);
      if (key.escape) { setModelPickerOpen(false); return; }
      if (key.upArrow) { setModelPickerIdx((i) => (models.length ? (i - 1 + models.length) % models.length : 0)); return; }
      if (key.downArrow) { setModelPickerIdx((i) => (models.length ? (i + 1) % models.length : 0)); return; }
      if (enterPressed) {
        const m: any = models[Math.min(modelPickerIdx, Math.max(0, models.length - 1))];
        if (m?.id) {
          persistConfig({ model: m.id });
          appendSystem(`Switched model to ${m.name || m.id}.`);
        }
        setModelPickerOpen(false);
        return;
      }
      return;
    }

    // --- Sessions list ---
    if (sessionsOpen) {
      const saved = listSessions(workspaceRoot).slice(0, 12);
      if (key.escape) { setSessionsOpen(false); return; }
      if (key.upArrow) { setSessionCursor((i) => (saved.length ? (i - 1 + saved.length) % saved.length : 0)); return; }
      if (key.downArrow) { setSessionCursor((i) => (saved.length ? (i + 1) % saved.length : 0)); return; }
      if (enterPressed) {
        const s = saved[Math.min(sessionCursor, Math.max(0, saved.length - 1))];
        if (s) loadSavedSession(s);
        setSessionsOpen(false);
        return;
      }
      return;
    }

    // --- Reverse search ---
    if (reverseSearchOpen) {
      if (key.escape || (key.ctrl && ch === 'r')) { setReverseSearchOpen(false); return; }
      if (enterPressed) {
        const match = promptHistory
          .slice()
          .reverse()
          .find((p) => !reverseQuery || p.toLowerCase().includes(reverseQuery.toLowerCase()));
        if (match) {
          setInputState(createInputState(match));
          setHistoryIdx(-1);
          historyDraftRef.current = null;
        }
        setReverseSearchOpen(false);
        return;
      }
      if (key.backspace || key.delete) { setReverseQuery((q) => q.slice(0, -1)); return; }
      if (key.upArrow || key.downArrow) return;
      if (ch && !key.ctrl && !key.meta) {
        if (ch.includes('\x1b') || ch === '\r' || ch === '\n') return;
        if (ch.length === 1 && ch < ' ') return;
        setReverseQuery((q) => q + ch);
        return;
      }
      return;
    }

    // --- Shortcuts overlay ---
    if (showShortcuts) {
      if (key.escape || ch === '?' || enterPressed) setShowShortcuts(false);
      return;
    }

    // --- Ctrl+C: interrupt busy / clear input / exit ---
    if (key.ctrl && ch === 'c') {
      if (busy) {
        abortRef.current?.abort();
      } else if (inputState.text) {
        setInputState(createInputState(''));
        setHistoryIdx(-1);
        historyDraftRef.current = null;
      } else {
        exit();
      }
      return;
    }

    // --- Ctrl+X chord ---
    if (key.ctrl && ch === 'x') {
      ctrlXChordRef.current = { active: true, at: now };
      return;
    }
    if (ctrlXChordRef.current.active) {
      const fresh = now - ctrlXChordRef.current.at <= 1500;
      ctrlXChordRef.current = { active: false, at: 0 };
      if (fresh && key.ctrl) {
        if (ch === 'k') {
          if (now - ctrlXCtrlKAtRef.current <= 1500) {
            ctrlXCtrlKAtRef.current = 0;
            if (bgAbortRefs.current.size === 0) {
              appendSystem('No background tasks to stop.');
            } else {
              for (const [, c] of bgAbortRefs.current) { try { c.abort(); } catch {} }
              bgAbortRefs.current.clear();
              appendSystem('Stopped all background tasks.');
            }
          } else {
            ctrlXCtrlKAtRef.current = now;
            appendSystem('Press Ctrl+X Ctrl+K again to stop all background tasks.');
          }
          return;
        }
        if (ch === 's') {
          if (inputState.text.trim()) {
            const draft = inputState.text;
            setInputState(createInputState(''));
            setHistoryIdx(-1);
            void sendPromptRef.current(draft);
          }
          if (busy) abortRef.current?.abort();
          else void runQueuedMessagesRef.current(false);
          return;
        }
        if (ch === 'u') {
          editInput((prev) => undoInput(prev));
          return;
        }
        if (ch === 'e') {
          appendSystem('Use Ctrl+G to open drafts in an external editor when configured.');
          return;
        }
      }
    }

    // --- Escape: interrupt busy, else double-Esc opens rewind ---
    if (key.escape) {
      if (busy) {
        abortRef.current?.abort();
        return;
      }
      if (now - lastEscAtRef.current <= 600 && checkpointRef.current.list().length > 0) {
        lastEscAtRef.current = 0;
        setRewindHoverIdx(0);
        setRewindOpen(true);
      } else {
        lastEscAtRef.current = now;
      }
      return;
    }

    // --- Shift+Tab: cycle permission mode ---
    if (key.tab && key.shift) {
      const order: PermissionMode[] = ['ask', 'auto-edits', 'plan', 'full-auto'];
      const idx = order.indexOf(config.permissionMode);
      const next = order[(idx + 1) % order.length];
      persistConfig({ permissionMode: next });
      appendSystem(`Permission mode: ${next}`);
      return;
    }

    // --- Ctrl combos ---
    if (key.ctrl) {
      if (ch === 'o') { setVerboseMode((v) => !v); return; }
      if (ch === 't') { setShowTaskList((v) => !v); return; }
      if (ch === 'r') {
        setReverseQuery('');
        setReverseSearchOpen((v) => !v);
        return;
      }
      if (ch === 's') {
        if (stashedDraftRef.current) {
          const st = stashedDraftRef.current;
          stashedDraftRef.current = null;
          setInputState(st.state);
          setPastedImages(st.pastedImages);
          appendSystem('Draft restored.');
        } else if (inputState.text) {
          stashedDraftRef.current = { state: inputState, pastedImages };
          setInputState(createInputState(''));
          setPastedImages([]);
          appendSystem('Draft stashed. Press Ctrl+S to restore.');
        }
        return;
      }
      if (ch === 'z') {
        try { process.kill(process.pid, 'SIGTSTP'); } catch {}
        return;
      }
      if (key.backspace || key.delete) { editInput((prev) => deleteWordBefore(prev)); return; }
      if (ch === 'a') { editInput((prev) => moveHome(prev)); return; }
      if (ch === 'e') { editInput((prev) => moveEnd(prev)); return; }
      if (ch === 'w') { editInput((prev) => deleteWordBefore(prev)); return; }
      if (ch === 'u') { editInput((prev) => killToStart(prev)); return; }
      if (ch === 'k') { editInput((prev) => killToEnd(prev)); return; }
      if (ch === 'y') { editInput((prev) => yankKillRing(prev)); return; }
      if (ch === 'd') {
        if (!inputState.text) exit();
        else editInput((prev) => deleteForwardAtCursor(prev));
        return;
      }
      if (ch === '_' || ch === '\x1f') { editInput((prev) => undoInput(prev)); return; }
      if (key.leftArrow) { editInput((prev) => moveWordLeft(prev)); return; }
      if (key.rightArrow) { editInput((prev) => moveWordRight(prev)); return; }
      if (enterPressed) {
        if (inputState.text.trim()) {
          const draft = inputState.text;
          setInputState(createInputState(''));
          setHistoryIdx(-1);
          historyDraftRef.current = null;
          void sendPromptRef.current(draft);
        }
        if (busy) abortRef.current?.abort();
        return;
      }
      return;
    }

    // --- Meta / Alt combos ---
    if (key.meta) {
      if (ch.toLowerCase() === 'u' && cliUpdate.status === 'ready') {
        applyCliUpdate();
        return;
      }
      if (ch.toLowerCase() === 't') {
        const next = !configRef.current.thinkingEnabled;
        persistConfig({ thinkingEnabled: next });
        appendSystem(`Thinking ${next ? 'on' : 'off'}.`);
        return;
      }
      if (ch.toLowerCase() === 'o') {
        const next = !fastMode;
        setFastMode(next);
        appendSystem(`Fast mode ${next ? 'on' : 'off'}.`);
        return;
      }
      if (ch.toLowerCase() === 'y') { editInput((prev) => yankPop(prev)); return; }
      if (key.backspace || key.delete) { editInput((prev) => deleteTokenBefore(prev)); return; }
      if (key.leftArrow) { editInput((prev) => moveWordLeft(prev)); return; }
      if (key.rightArrow) { editInput((prev) => moveWordRight(prev)); return; }
      if (ch === 'b') { editInput((prev) => moveWordLeft(prev)); return; }
      if (ch === 'f') { editInput((prev) => moveWordRight(prev)); return; }
      if (ch === 'd') { editInput((prev) => deleteWordAfter(prev)); return; }
      return;
    }

    // --- Page scroll ---
    if (key.pageUp) { setChatScroll((s) => s + Math.max(1, termRows - 8)); return; }
    if (key.pageDown) { setChatScroll((s) => Math.max(0, s - Math.max(1, termRows - 8))); return; }

    // --- Enter: accept autocomplete or submit ---
    if (enterPressed) {
      if (acItems.length > 0) {
        const idx = Math.min(Math.max(0, acIndex), acItems.length - 1);
        const item = acItems[idx];
        if (item) {
          const rawTrim = inputState.text.trim();
          const exactTyped = item.insertText.trim() === rawTrim || item.label === rawTrim;
          if (item.executeOnEnter || exactTyped) {
            const submitText = item.executeOnEnter ? item.insertText : rawTrim;
            setInputState(createInputState(''));
            setHistoryIdx(-1);
            setChatScroll(0);
            historyDraftRef.current = null;
            void sendPromptRef.current(submitText);
            return;
          }
          setInputState(createInputState(item.insertText));
          return;
        }
      }
      const raw = inputState.text;
      if (raw.trim()) {
        setInputState(createInputState(''));
        setHistoryIdx(-1);
        setChatScroll(0);
        historyDraftRef.current = null;
        void sendPromptRef.current(raw);
      }
      return;
    }

    // --- Tab: accept autocomplete ---
    if (key.tab) {
      if (acItems.length > 0) {
        const idx = Math.min(Math.max(0, acIndex), acItems.length - 1);
        const item = acItems[idx];
        if (item) {
          setInputState(createInputState(item.insertText));
          setHistoryIdx(-1);
          historyDraftRef.current = null;
        }
      }
      return;
    }

    // --- Up: autocomplete, queued messages, multiline movement, or history ---
    if (key.upArrow) {
      if (acItems.length > 0) {
        setAcIndex((i) => (i <= 0 ? acItems.length - 1 : i - 1));
        return;
      }
      if (!inputState.text && queuedMessages.length > 0) {
        const restored = queuedMessages.join('\n');
        const count = queuedMessages.length;
        setQueuedMessages([]);
        setInputState(createInputState(restored));
        appendSystem(`Pulled ${count} queued message(s) back for edit.`);
        return;
      }
      if (
        historyIdx < 0 &&
        inputState.cursor > 0 &&
        inputState.text.lastIndexOf('\n', inputState.cursor - 1) !== -1
      ) {
        setInputState((prev) => moveLineUp(prev));
        return;
      }
      if (promptHistory.length > 0) {
        if (historyIdx < 0) historyDraftRef.current = inputState;
        const nextIdx = historyIdx <= 0 ? promptHistory.length - 1 : historyIdx - 1;
        setHistoryIdx(nextIdx);
        setInputState(createInputState(promptHistory[nextIdx] || ''));
      }
      return;
    }

    // --- Down: autocomplete, history, multiline, or end of text ---
    if (key.downArrow) {
      if (acItems.length > 0) {
        setAcIndex((i) => (i + 1) % acItems.length);
        return;
      }
      if (historyIdx >= 0) {
        if (historyIdx < promptHistory.length - 1) {
          const nextIdx = historyIdx + 1;
          setHistoryIdx(nextIdx);
          setInputState(createInputState(promptHistory[nextIdx] || ''));
        } else {
          setHistoryIdx(-1);
          const draft = historyDraftRef.current;
          historyDraftRef.current = null;
          setInputState(draft ? { ...draft, cursor: draft.text.length } : createInputState(''));
        }
        return;
      }
      // While typing, Down jumps to the end of the text.
      if (inputState.cursor !== inputState.text.length) {
        setInputState((prev) => moveToEnd(prev));
      }
      return;
    }

    if (key.leftArrow) {
      if (!inputState.text && acItems.length === 0) {
        setSessionCursor(0);
        setSessionsOpen(true);
        return;
      }
      editInput((prev) => moveLeft(prev));
      return;
    }
    if (key.rightArrow) { editInput((prev) => moveRight(prev)); return; }
    // Ink reports the common Backspace byte (\x7f) as `key.delete`; treat both as
    // backward deletion so Backspace works in Windows Terminal and legacy consoles.
    if (key.backspace || key.delete) { editInput((prev) => backspaceAtCursor(prev)); return; }

    // --- Printable characters / paste ---
    if (ch && !key.ctrl && !key.meta) {
      if (ch === '?' && !inputState.text) {
        setShowShortcuts(true);
        return;
      }
      const unpasted = ch.replace(/\x1b\[200~/g, '').replace(/\x1b\[201~/g, '');
      if (unpasted.includes('\x1b') || /^\[\d+;\d+R$/.test(unpasted)) return;
      if (unpasted.length === 1 && unpasted < ' ' && unpasted !== '\t') return;
      const clean = unpasted.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
      if (!clean) return;
      editInput((prev) => insertTextAtCursor(prev, clean));
      historyDraftRef.current = null;
      setHistoryIdx(-1);
    }
  });

  useTerminalMouse(true, onMouseEvent, {
    stdout: (stdout || process.stdout) as NodeJS.WriteStream,
  });

  const chatLines = useMemo<ChatLine[]>(() => {
    const lines: ChatLine[] = [];
    const wrap = (txt: string, maxW: number): string[] => wrapText(txt, maxW);

    const renderPhase = (ph: AssistantPhase, prefix: string, copyText?: string) => {
      if (ph.tools.length > 0) {
        if (!verboseMode && ph.tools.length > 1) {
          const last = ph.tools[ph.tools.length - 1];
          const badge = formatToolBadge(last);
          const head = clipText(`• ${badge.label}`, termWidth);
          const tail = clipText(
            ` (${badge.detail}) · ${ph.tools.length} actions (Ctrl+O to expand)`,
            Math.max(0, termWidth - displayWidth(head))
          );
          lines.push({
            key: `${prefix}-ph-sum`,
            text: `${head}${tail}`,
            copyText,
            node: (
              <Text wrap="truncate-end">
                <Text color={badge.color} bold>{head}</Text>
                <Text dimColor>{tail}</Text>
              </Text>
            ),
          });
        } else {
          ph.tools.forEach((tc, ti) => {
            const badge = formatToolBadge(tc);
            const icon = tc.status === 'running' ? '◐' : '●';
            const head = clipText(`${icon} ${badge.label}`, termWidth);
            const tail = clipText(
              ` (${badge.detail})`,
              Math.max(0, termWidth - displayWidth(head))
            );
            lines.push({
              key: `${prefix}-t-${ti}`,
              text: `${head}${tail}`,
              copyText,
              node: (
                <Text wrap="truncate-end">
                  <Text color={tc.status === 'running' ? 'yellow' : tc.isError ? 'red' : badge.color} bold>
                    {head}
                  </Text>
                  <Text dimColor>{tail}</Text>
                </Text>
              ),
            });
          });
        }
      }
      if (ph.text.trim()) {
        const wrapped = wrap(ph.text, Math.max(1, termWidth - 2));
        wrapped.forEach((wLine, wi) => {
          lines.push({
            key: `${prefix}-txt-${wi}`,
            text: (wi === 0 ? '• ' : '  ') + wLine,
            copyText,
            node: (
              <Text wrap="truncate-end">
                {wi === 0 ? <Text color="#D97757">• </Text> : <Text>  </Text>}
                {wLine}
              </Text>
            ),
          });
        });
      }
    };

    entries.forEach((e) => {
      if (e.kind === 'user') {
        wrap(`❯ ${e.text}`, termWidth).forEach((l, li) =>
          lines.push({
            text: l,
            key: `${e.id}-u-${li}`,
            copyText: e.text,
            node: <Text wrap="truncate-end" bold color="white">{l}</Text>,
          })
        );
      } else if (e.kind === 'model-set') {
        const prefixText = '  • Set model to ';
        const prefixW = displayWidth(prefixText);
        const highlightShown = clipText(String(e.modelHighlight || ''), Math.max(0, termWidth - prefixW));
        const restBudget = Math.max(0, termWidth - prefixW - displayWidth(highlightShown));
        const restShown = clipText(e.text ? ` ${e.text}` : '', restBudget);
        lines.push({
          key: `${e.id}-ms`,
          text: `${prefixText}${highlightShown}${restShown}`,
          copyText: `${String(e.modelHighlight || '')} ${e.text || ''}`.trim(),
          node: (
            <Text wrap="truncate-end">
              <Text dimColor>{prefixText}</Text>
              <Text color="#7C8CFF">{highlightShown}</Text>
              <Text dimColor>{restShown}</Text>
            </Text>
          ),
        });
      } else if (e.kind === 'system') {
        wrap(e.text, termWidth).forEach((l, li) =>
          lines.push({
            text: l,
            key: `${e.id}-s-${li}`,
            copyText: e.text,
            node: <Text wrap="truncate-end" color="cyan">{l}</Text>,
          })
        );
      } else if (e.kind === 'error') {
        const errorRows = buildErrorDisplayRows(e.text, termWidth);
        const copyText = errorRows.map((row) => row.text).join('\n');
        errorRows.forEach((row, ri) => {
          const color =
            row.style === 'title' ? '#F87171' : row.style === 'detail' ? '#FCA5A5' : undefined;
          lines.push({
            text: row.text,
            key: `${e.id}-e-${ri}`,
            copyText,
            node: (
              <Text
                wrap="truncate-end"
                bold={row.style === 'title'}
                color={color}
                dimColor={row.style === 'hint'}
              >
                {row.text}
              </Text>
            ),
          });
        });
      } else if (e.kind === 'assistant') {
        const phases =
          e.phases && e.phases.length > 0
            ? e.phases
            : [{ tools: e.tools || [], text: e.text }];
        const phaseText = phases
          .map((ph) => ph.text.trim())
          .filter(Boolean)
          .join('\n\n');
        const copyText = e.text?.trim() ? e.text : phaseText || e.text || '';
        phases.forEach((ph, pi) => renderPhase(ph, `${e.id}-p-${pi}`, copyText));
      }
      lines.push({ text: '', key: `${e.id}-sp`, node: <Text> </Text> });
    });

    if (busy) {
      streamPhases.forEach((ph, pi) => renderPhase(ph, `stream-${pi}`));
    }
    return lines;
  }, [entries, busy, streamPhases, verboseMode, termWidth]);

  if (authStatus === 'checking') {
    return (
      <Box flexDirection="column" paddingX={1} width={dims.cols} height={termRows} overflowY="hidden">
        <Text dimColor wrap="truncate-end">{divider}</Text>
        <Box marginTop={termRows > 5 ? 1 : 0} flexDirection="column">
          <Text bold color="#D97757" wrap="truncate-end">✶ Vesper Code</Text>
          <Text dimColor wrap="truncate-end">Checking account session…</Text>
        </Box>
      </Box>
    );
  }

  if (authStatus === 'signed-out') {
    const compact = termRows < 20 || termWidth < 64;
    const tight = termRows < 13 || termWidth < 42;
    const cardWidth = Math.max(12, Math.min(termWidth, 64));
    const innerWidth = Math.max(8, cardWidth - 4);
    const errorRows = loginError
      ? buildErrorDisplayRows(loginError, tight ? termWidth : innerWidth).slice(0, tight ? 1 : compact ? 3 : 5)
      : [];
    if (tight) {
      return (
        <Box flexDirection="column" paddingX={1} width={dims.cols} height={termRows} overflowY="hidden">
          <Text dimColor wrap="truncate-end">{divider}</Text>
          <Text wrap="truncate-end">
            <Text bold color="#D97757">✶ Vesper Code</Text>
            <Text dimColor> · GitHub sign-in required</Text>
          </Text>
          {loginBusy ? (
            <Text color="#F29D7E" bold wrap="truncate-end">◌ Waiting for GitHub authorization…</Text>
          ) : (
            <Box ref={loginButtonRef} flexShrink={0}>
              <Text bold color="#7C8CFF" wrap="truncate-end">❯ Continue with GitHub</Text>
            </Box>
          )}
          {loginError && !loginBusy && errorRows[0] && (
            <Text bold color="#F87171" wrap="truncate-end">{errorRows[0].text}</Text>
          )}
          <Text dimColor wrap="truncate-end">
            {loginBusy ? 'Complete sign-in in your browser · Esc cancel · Ctrl+C exit' : 'Enter sign in · Ctrl+C exit'}
          </Text>
        </Box>
      );
    }
    return (
      <Box flexDirection="column" paddingX={1} width={dims.cols} height={termRows} overflowY="hidden">
        <Text dimColor wrap="truncate-end">{divider}</Text>
        <Box marginTop={compact ? 0 : 1} flexDirection="column" flexShrink={0}>
          <Text bold color="#D97757" wrap="truncate-end">✶ Vesper Code</Text>
          {!compact && (
            <Text dimColor wrap="truncate-end">Terminal AI coding agent · v{CLI_VERSION}</Text>
          )}
        </Box>
        <Box marginTop={compact ? 0 : 1} flexDirection="column" flexShrink={0} width={termWidth}>
          <Text bold color="white" wrap="truncate-end">Sign in to continue</Text>
          {compact ? (
            <Text dimColor wrap="truncate-end">GitHub sign-in required.</Text>
          ) : (
            <Text dimColor wrap="truncate-end">
              A GitHub account is required. Use the same GitHub sign-in as Vesper Desktop.
            </Text>
          )}
        </Box>
        <Box
          marginTop={compact ? 0 : 1}
          width={cardWidth}
          borderStyle="round"
          borderColor={loginError ? '#F87171' : '#D97757'}
          paddingX={1}
          flexDirection="column"
          flexShrink={0}
        >
          {loginBusy ? (
            <>
              <Text color="#F29D7E" bold wrap="truncate-end">◌ Waiting for GitHub authorization…</Text>
              <Text dimColor wrap="truncate-end">Complete sign-in in your browser.</Text>
              {!compact && loginUrl && (
                <Text dimColor wrap="truncate-end">
                  {clipText(`Browser blocked? ${loginUrl}`, innerWidth)}
                </Text>
              )}
              <Text dimColor wrap="truncate-end">Esc cancel · Ctrl+C exit</Text>
            </>
          ) : (
            <>
              <Box ref={loginButtonRef} flexShrink={0}>
                <Text bold color="#7C8CFF" wrap="truncate-end">❯ Continue with GitHub</Text>
              </Box>
              {!compact && (
                <Text dimColor wrap="truncate-end">Opens github.com in your default browser.</Text>
              )}
              {loginError &&
                errorRows.map((row, idx) => (
                  <Text
                    key={idx}
                    wrap="truncate-end"
                    bold={row.style === 'title'}
                    color={row.style === 'title' ? '#F87171' : row.style === 'detail' ? '#FCA5A5' : undefined}
                    dimColor={row.style === 'hint'}
                  >
                    {clipText(row.text, innerWidth)}
                  </Text>
                ))}
              <Text dimColor wrap="truncate-end">Enter sign in · Ctrl+C exit</Text>
            </>
          )}
        </Box>
        {!compact && (
          <Box marginTop={1} flexDirection="column" flexShrink={0} width={termWidth}>
            <Text dimColor wrap="truncate-end">
              {clipText(
                `Session saved locally: ${path.join(os.homedir(), '.vesper-code', 'auth.json')}`,
                termWidth
              )}
            </Text>
          </Box>
        )}
      </Box>
    );
  }

  if (!trusted) {
    const compact = termRows < 24 || termWidth < 70;
    return (
      <Box flexDirection="column" paddingX={1} paddingTop={compact ? 0 : 1} width={dims.cols} height={termRows} overflowY="hidden">
        <Text dimColor wrap="truncate-end">{divider}</Text>
        <Box marginTop={compact ? 0 : 1} flexDirection="column">
          <Text bold color="yellow">Accessing workspace:</Text>
          <Box marginTop={compact ? 0 : 1}>
            <Text bold wrap="wrap">{workspaceRoot}</Text>
          </Box>
          <Box marginTop={compact ? 0 : 1} flexDirection="column">
            <Text wrap="wrap">
              {compact
                ? 'Quick safety check: trust this folder? Vesper Code can read, edit, and run files here.'
                : "Quick safety check: Is this a project you created or one you trust? (Like your own code, a well-known open source project, or work from your team). If not, take a moment to review what's in this folder first."}
            </Text>
            {!compact && (
              <Box marginTop={1}>
                <Text wrap="wrap">
                  Vesper Code'll be able to read, edit, and execute files here.
                  {isHomeDir ? ' This is your home folder, so Yes lasts for this session only.' : ''}
                </Text>
              </Box>
            )}
            {compact && isHomeDir && <Text dimColor wrap="wrap">Home folder: trust lasts for this session only.</Text>}
          </Box>
          <Box marginTop={compact ? 0 : 1} flexDirection="column">
            <Box ref={trustNoRef} flexShrink={0}>
              <Text color={trustCursor === 0 ? '#7C8CFF' : 'white'} bold={trustCursor === 0}>
                {trustCursor === 0 ? '❯ ' : '  '}No, exit
              </Text>
            </Box>
            <Box ref={trustYesRef} flexShrink={0}>
              <Text color={trustCursor === 1 ? '#7C8CFF' : 'white'} bold={trustCursor === 1}>
                {trustCursor === 1 ? '❯ ' : '  '}Yes, I trust this folder
              </Text>
            </Box>
          </Box>
          <Box marginTop={compact ? 0 : 1}>
            <Text dimColor wrap="truncate-end">Enter confirm · Esc cancel · resize/fullscreen supported</Text>
          </Box>
        </Box>
      </Box>
    );
  }

  if (sessionsOpen) {
    const allSessions = listSessions(workspaceRoot);
    const saved = allSessions.slice(0, 12);
    const now = Date.now();
    const recent = allSessions.filter(
      (s) => now - (s.updatedAt || s.createdAt || 0) < 24 * 60 * 60 * 1000
    ).length;
    const fmtAgo = (ts?: number) => {
      const ms = Math.max(0, now - (ts || now));
      const m = Math.floor(ms / 60000);
      if (m < 1) return 'now';
      if (m < 60) return `${m}m`;
      const h = Math.floor(m / 60);
      if (h < 24) return `${h}h`;
      return `${Math.floor(h / 24)}d`;
    };
    const roomy = termRows >= 20;
    const fixedRows = roomy ? 16 : 13;
    const listBudget = Math.max(0, termRows - fixedRows);
    const shownCount = saved.length === 0 ? 0 : Math.max(0, Math.min(saved.length, listBudget));
    let savedStart = 0;
    if (saved.length > shownCount && shownCount > 0) {
      savedStart = Math.max(
        0,
        Math.min(sessionCursor - Math.floor(shownCount / 2), saved.length - shownCount)
      );
    }
    const visibleSaved = saved.slice(savedStart, savedStart + shownCount);
    const headerRightWidth = Math.max(0, termWidth - VESPER_LOGO_WIDTH - 2);
    return (
      <Box flexDirection="column" width={dims.cols} height={termRows} paddingX={1} overflowY="hidden">
        <Box flexDirection="row" gap={2} marginBottom={1} flexShrink={0} width={termWidth}>
          <Box flexDirection="column" width={VESPER_LOGO_WIDTH} flexShrink={0}>
            {(VESPER_LOGO_FRAMES[VESPER_LOGO_FRAMES.length - 1] || []).map((line, i) => (
              <Text key={i} color="#D97757" bold>{line}</Text>
            ))}
          </Box>
          <Box flexDirection="column" width={headerRightWidth} flexShrink={0}>
            <Text wrap="truncate-end"><Text bold color="white">Vesper</Text> <Text dimColor>v{CLI_VERSION}</Text></Text>
            <Text dimColor wrap="truncate-end">
              {clipText(`New sessions: ${activeModelName} · ${config.effort || 'high'} effort · ${workspaceRoot}`, headerRightWidth)}
            </Text>
            <Text dimColor wrap="truncate-end">
              {clipText(`${recent} recent · ${allSessions.length} saved`, headerRightWidth)}
            </Text>
          </Box>
        </Box>

        <Text dimColor wrap="truncate-end">  enter to open · esc to return · ctrl+c to exit</Text>
        {roomy && <Text> </Text>}

        <Text bold color="#7C8CFF" wrap="truncate-end">❯ Current session</Text>
        <Box ref={currentSessionRef} height={1} width={termWidth} overflowY="hidden" flexShrink={0}>
          <Text wrap="truncate-end">
            <Text dimColor>  </Text>
            <Text color="#F29D7E">✻ </Text>
            <Text color="white" bold>{(sessionTitle || 'current session').slice(0, 24).padEnd(24, ' ')}</Text>
            <Text dimColor>{busy ? 'running…' : queuedMessages.length > 0 ? `queued (${queuedMessages.length})` : 'ready'}</Text>
          </Text>
        </Box>

        {roomy && <Text> </Text>}
        <Text bold wrap="truncate-end">  Saved sessions</Text>
        {saved.length === 0 ? (
          listBudget >= 1 ? (
            <Text dimColor wrap="truncate-end">    No saved sessions in this workspace.</Text>
          ) : null
        ) : (
          visibleSaved.map((s, idx) => {
            const realIdx = savedStart + idx;
            const active = realIdx === sessionCursor;
            const title = (s.title || 'Untitled').slice(0, 40).padEnd(40, ' ');
            const meta = `${s.messages?.length || 0} msgs`;
            const age = fmtAgo(s.updatedAt || s.createdAt).padStart(4, ' ');
            return (
              <Box
                key={s.id}
                ref={(el) => {
                  savedRowRefs.current[realIdx] = el;
                }}
                height={1}
                width={termWidth}
                overflowY="hidden"
                flexShrink={0}
              >
                <Text wrap="truncate-end" color={active ? '#7C8CFF' : undefined} bold={active}>
                  {active ? '❯ ' : '  '}<Text color={active ? '#F29D7E' : 'gray'}>· </Text>
                  <Text color={active ? 'white' : 'gray'}>{title}</Text>
                  <Text dimColor> {meta.padEnd(10, ' ')} {age}</Text>
                </Text>
              </Box>
            );
          })
        )}

        {roomy && <Text> </Text>}
        <Text dimColor wrap="truncate-end">{divider}</Text>
        <Text wrap="truncate-end"><Text color="#7C8CFF" bold>❯ </Text><Text dimColor>select a session to resume</Text></Text>
        <Text dimColor wrap="truncate-end">{divider}</Text>
        <Text dimColor wrap="truncate-end">
          {'  '}{'▶▶'} {config.permissionMode === 'full-auto' ? 'auto mode' : config.permissionMode} · enter to open · esc to return · ? for shortcuts
        </Text>
      </Box>
    );
  }

  const inputWidth = Math.max(1, termWidth - 2);
  const inputRows: InputDisplaySegment[][] =
    inputState.text.length > 0
      ? layoutInputLines(inputState.text, inputState.cursor, inputWidth)
      : [[{ text: '' }]];
  const inputLineCount = Math.max(1, inputRows.length);
  const headerLines = 5 + (claudeFile.current.model ? 1 : 0) + (!hasKey ? 1 : 0);

  const bottomHidden = Boolean(pendingApproval || pendingAsk || rewindOpen);
  const statusRows = busy ? 2 : acItems.length > 0 ? Math.min(6, acItems.length) : 1;
  const bottomReserved = bottomHidden
    ? 0
    : statusRows +
      3 +
      inputLineCount +
      (pastedImages.length > 0 ? 1 : 0) +
      (cliUpdate.status === 'ready' ? 1 : 0);

  const panelInnerWidth = Math.max(1, termWidth - 4);
  const availableForPanelsAndChat = Math.max(0, termRows - headerLines - bottomReserved);
  // Keep a little chat visible when there is room; otherwise panels may use everything.
  let panelBudget = Math.max(
    0,
    availableForPanelsAndChat - Math.min(2, Math.max(0, availableForPanelsAndChat - 4))
  );

  let planPanel = false;
  let planShownSteps: Array<{ title: string; status: string }> = [];
  let planHeight = 0;
  if (plan && showTaskList && panelBudget >= 4) {
    const maxSteps = Math.max(0, Math.min(plan.steps.length, panelBudget - 4));
    planShownSteps = plan.steps.slice(0, maxSteps);
    planPanel = true;
    planHeight = 4 + planShownSteps.length;
    panelBudget -= planHeight;
  }

  const SHORTCUT_ROWS = [
    'Ctrl+S stash/restore draft · Ctrl+G / Ctrl+X Ctrl+E open · Ctrl+X Ctrl+U / Ctrl+_ / Ctrl+Shift+- undo',
    'Ctrl+Enter or Ctrl+X Ctrl+S send queued + draft now · Up (row 1, queued) pull queued messages back for edit',
    'Alt+O fast mode · Alt+T thinking on/off · Ctrl+Z suspend (fg resumes) · Ctrl+X Ctrl+K twice stop all background subagents',
    'Alt+Y cycle kill-ring after Ctrl+Y · Ctrl+W delete to whitespace · Option/Alt+Delete delete token/path segment',
    'Mouse: wheel scrolls chat only · click message to copy · drag to select & copy · click input to move caret',
  ];
  let shortcutRows: string[] = [];
  let shortcutsHeight = 0;
  if (showShortcuts && panelBudget >= 3) {
    const maxRows = Math.max(1, Math.min(SHORTCUT_ROWS.length, panelBudget - 2));
    shortcutRows = SHORTCUT_ROWS.slice(0, maxRows);
    shortcutsHeight = shortcutRows.length + 2;
    panelBudget -= shortcutsHeight;
  }

  let reverseRowsShown = 0;
  let reverseHeight = 0;
  if (reverseSearchOpen && panelBudget >= 4) {
    reverseRowsShown = Math.min(2, panelBudget - 3);
    reverseHeight = 3 + reverseRowsShown;
    panelBudget -= reverseHeight;
  }

  const pickerModels = rankModelsForProvider(activeProvider.id, activeProvider.models);
  let pickerShownModels: any[] = [];
  let pickerStartIdx = 0;
  let modelPickerHeight = 0;
  if (modelPickerOpen && panelBudget >= 4) {
    const maxModels = Math.max(0, Math.min(pickerModels.length, panelBudget - 4));
    if (maxModels > 0 && pickerModels.length > maxModels) {
      pickerStartIdx = Math.max(
        0,
        Math.min(modelPickerIdx - Math.floor(maxModels / 2), pickerModels.length - maxModels)
      );
    }
    pickerShownModels = pickerModels.slice(pickerStartIdx, pickerStartIdx + maxModels);
    modelPickerHeight = 4 + pickerShownModels.length;
    panelBudget -= modelPickerHeight;
  }

  const rewindCps = checkpointRef.current.list().slice(0, 9);
  let rewindShownCps: typeof rewindCps = [];
  let rewindHeight = 0;
  if (rewindOpen && panelBudget >= 4) {
    const maxCps = Math.max(0, Math.min(rewindCps.length, panelBudget - 4));
    rewindShownCps = rewindCps.slice(0, maxCps);
    rewindHeight = 4 + rewindShownCps.length;
    panelBudget -= rewindHeight;
  }

  let approvalShown = false;
  let approvalContentRows = 0;
  let approvalHeight = 0;
  if (pendingApproval && panelBudget >= 4) {
    approvalContentRows = Math.max(1, Math.min(3, panelBudget - 3));
    approvalHeight = 3 + approvalContentRows;
    approvalShown = true;
    panelBudget -= approvalHeight;
  }

  let askShownOptions: string[] = [];
  let askHeight = 0;
  let askPanelShown = false;
  if (pendingAsk && panelBudget >= 5) {
    const maxOpts = Math.max(0, Math.min(pendingAsk.options.length, panelBudget - 5));
    askShownOptions = pendingAsk.options.slice(0, maxOpts);
    askHeight = 5 + askShownOptions.length;
    askPanelShown = true;
    panelBudget -= askHeight;
  }

  const overlayHeight =
    planHeight +
    shortcutsHeight +
    reverseHeight +
    modelPickerHeight +
    rewindHeight +
    approvalHeight +
    askHeight;
  const chatViewportHeight = Math.max(
    0,
    termRows - headerLines - bottomReserved - overlayHeight
  );
  const maxChatScroll = Math.max(0, chatLines.length - chatViewportHeight);
  const effectiveScroll = Math.min(chatScroll, maxChatScroll);
  const visibleChatEnd = Math.max(0, chatLines.length - effectiveScroll);
  const visibleChatStart = Math.max(0, visibleChatEnd - chatViewportHeight);
  const visibleChatLines = chatLines.slice(visibleChatStart, visibleChatEnd);
  const normalizedChatSelection = chatSelection
    ? normalizeSelection(chatSelection.anchor, chatSelection.focus)
    : null;

  const headerRightWidth = Math.max(0, termWidth - VESPER_LOGO_WIDTH - 2);
  return (
    <Box flexDirection="column" width={dims.cols} height={termRows} paddingX={1} overflowY="hidden">
      <Box flexDirection="column" flexShrink={0}>
        <Box flexDirection="row" gap={2} marginBottom={1} flexShrink={0} width={termWidth}>
          <Box flexDirection="column" width={VESPER_LOGO_WIDTH} flexShrink={0}>
            {(VESPER_LOGO_FRAMES[logoFrame] || VESPER_LOGO_FRAMES[VESPER_LOGO_FINAL_FRAME]).map(
              (line, i) => (
                <Text key={i} color={logoAnimating ? '#F29D7E' : '#D97757'} bold>
                  {line}
                </Text>
              )
            )}
          </Box>
          <Box flexDirection="column" width={headerRightWidth} flexShrink={0}>
            <Text wrap="truncate-end"><Text bold color="white">Vesper</Text> <Text dimColor>v{CLI_VERSION}</Text></Text>
            <Text dimColor wrap="truncate-end">
              {clipText(`${activeModelName} · BYOK (${activeProvider.name})`, headerRightWidth)}
            </Text>
            <Text dimColor wrap="truncate-end">{clipText(workspaceRoot, headerRightWidth)}</Text>
          </Box>
        </Box>

        {claudeFile.current.model && (
          <Box flexShrink={0}>
            <Text dimColor wrap="truncate-end">
              {clipText(`| Using ${claudeFile.current.model} (from ${claudeFile.current.source}) · /model`, termWidth)}
            </Text>
          </Box>
        )}

        {!hasKey && (
          <Box flexShrink={0}>
            <Text color="yellow" wrap="truncate-end">
              {clipText(`[!] No key for ${activeProvider.name}. Run: /key ${activeProvider.id} YOUR_API_KEY`, termWidth)}
            </Text>
          </Box>
        )}
      </Box>

      {chatViewportHeight > 0 && (
        <Box
          ref={chatRef}
          flexDirection="column"
          height={chatViewportHeight}
          width={termWidth}
          flexShrink={0}
          overflowY="hidden"
        >
          {visibleChatLines.map((l, idx) => {
            const absLine = visibleChatStart + idx;
            let node: React.ReactNode = l.node;
            if (
              normalizedChatSelection &&
              compareChatPoints(normalizedChatSelection.start, normalizedChatSelection.end) !== 0 &&
              absLine >= normalizedChatSelection.start.line &&
              absLine <= normalizedChatSelection.end.line
            ) {
              const startCell =
                absLine === normalizedChatSelection.start.line
                  ? normalizedChatSelection.start.cell
                  : 0;
              const endCell =
                absLine === normalizedChatSelection.end.line
                  ? normalizedChatSelection.end.cell + 1
                  : Math.max(termWidth, startCell + 1);
              const seg = splitLineByCells(l.text, startCell, endCell);
              if (seg.selected) {
                node = (
                  <Text wrap="truncate-end">
                    {seg.before}
                    <Text backgroundColor="#7C8CFF" color="#0B1020" bold>
                      {seg.selected}
                    </Text>
                    {seg.after}
                  </Text>
                );
              }
            }
            return (
              <Box key={l.key} flexShrink={0} height={1} width={termWidth} overflowY="hidden">
                {node}
              </Box>
            );
          })}
        </Box>
      )}

      {planPanel && plan && (
        <Box width={termWidth} borderStyle="single" borderColor="gray" paddingX={1} flexDirection="column" marginBottom={1} flexShrink={0}>
          <Text bold wrap="truncate-end">{clipText(plan.goal, panelInnerWidth)}</Text>
          {planShownSteps.map((s, idx) => (
            <Text
              key={idx}
              wrap="truncate-end"
              color={s.status === 'done' ? 'green' : s.status === 'in_progress' ? 'yellow' : 'gray'}
            >
              {clipText(`${s.status === 'done' ? '✓' : s.status === 'in_progress' ? '▸' : '⬜'} ${s.title}`, panelInnerWidth)}
            </Text>
          ))}
        </Box>
      )}

      {showShortcuts && shortcutsHeight > 0 && (
        <Box ref={shortcutsRef} flexDirection="column" marginBottom={1} width={termWidth} flexShrink={0}>
          <Text color="yellow" bold wrap="truncate-end">Shortcuts (press ? or Esc or click to close)</Text>
          {shortcutRows.map((row, idx) => (
            <Text key={idx} dimColor wrap="truncate-end">{clipText(row, termWidth)}</Text>
          ))}
        </Box>
      )}

      {reverseSearchOpen && reverseRowsShown > 0 && (() => {
        const match = promptHistory
          .slice()
          .reverse()
          .find((p) => !reverseQuery || p.toLowerCase().includes(reverseQuery.toLowerCase())) ||
          '(no matching prompt)';
        return (
          <Box width={termWidth} borderStyle="round" borderColor="cyan" paddingX={1} flexDirection="column" marginBottom={1} flexShrink={0}>
            <Text bold color="cyan" wrap="truncate-end">
              {clipText('(reverse-i-search) `' + reverseQuery + '`: ', panelInnerWidth)}
            </Text>
            {reverseRowsShown >= 2 && (
              <Text wrap="truncate-end">{clipText(match, panelInnerWidth)}</Text>
            )}
          </Box>
        );
      })()}

      {modelPickerOpen && modelPickerHeight > 0 && (
        <Box width={termWidth} borderStyle="round" borderColor="#D97757" paddingX={1} flexDirection="column" marginBottom={1} flexShrink={0}>
          <Text bold color="#D97757" wrap="truncate-end">
            {clipText(
              `Switch Model (${activeProvider.name}) · ${Math.min(modelPickerIdx + 1, pickerModels.length)}/${pickerModels.length}`,
              panelInnerWidth
            )}
          </Text>
          {pickerShownModels.map((m: any, idx) => {
            const alias = modelAliasOf(m);
            const selected = pickerStartIdx + idx === modelPickerIdx;
            const label = alias.padEnd(10, ' ');
            const detail = [
              String(m?.name || m?.id || '').trim(),
              String(m?.tagline || '').trim(),
              modelPricingOf(m),
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <Box
                key={m?.id || idx}
                ref={(el) => {
                  modelRowRefs.current[idx] = el;
                }}
                height={1}
                width={panelInnerWidth}
                overflowY="hidden"
                flexShrink={0}
              >
                <Text color={selected ? '#7C8CFF' : 'white'} bold={selected} wrap="truncate-end">
                  {clipText(`${selected ? '❯ ' : '  '}${label} ${detail}`, panelInnerWidth)}
                </Text>
              </Box>
            );
          })}
        </Box>
      )}

      {rewindOpen && rewindHeight > 0 && (
        <Box width={termWidth} borderStyle="round" borderColor="cyan" paddingX={1} flexDirection="column" marginBottom={1} flexShrink={0}>
          <Text bold color="cyan" wrap="truncate-end">
            {clipText('Rewind Checkpoint (press 1-9 or click to restore, Esc to cancel)', panelInnerWidth)}
          </Text>
          {rewindShownCps.map((cp, idx) => {
            const hovered = rewindHoverIdx === idx;
            return (
              <Box
                key={cp.turnIndex}
                ref={(el) => {
                  rewindRowRefs.current[idx] = el;
                }}
                height={1}
                width={panelInnerWidth}
                overflowY="hidden"
                flexShrink={0}
              >
                <Text color={hovered ? '#7C8CFF' : 'white'} bold={hovered} wrap="truncate-end">
                  {clipText(`${hovered ? '❯ ' : '  '}[${idx + 1}] Turn ${cp.turnIndex}: ${cp.label} (${cp.files.length} file snapshot(s))`, panelInnerWidth)}
                </Text>
              </Box>
            );
          })}
        </Box>
      )}

      {approvalShown && pendingApproval && (
        <Box width={termWidth} borderStyle="round" borderColor="yellow" paddingX={1} flexDirection="column" marginBottom={1} flexShrink={0}>
          <Text bold color="yellow" wrap="truncate-end">
            {clipText(`Permission required: ${pendingApproval.toolName}`, panelInnerWidth)}
          </Text>
          {approvalContentRows >= 3 && (
            <Text dimColor wrap="truncate-end">
              {clipText(JSON.stringify(pendingApproval.args), panelInnerWidth)}
            </Text>
          )}
          {approvalContentRows >= 2 && (() => {
            const allowText = '[y] Allow once';
            const denyText = '[n] Deny';
            const fullAlways = `[a] Always allow ${pendingApproval.toolName}`;
            const compactAlways = '[a] Always allow';
            const fullButtons = `${allowText}   ${fullAlways}   ${denyText}`;
            const alwaysShown = displayWidth(fullButtons) <= panelInnerWidth ? fullAlways : compactAlways;
            const buttonsText = `${allowText}   ${alwaysShown}   ${denyText}`;
            if (displayWidth(buttonsText) > panelInnerWidth) {
              return <Text wrap="truncate-end">{clipText(buttonsText, panelInnerWidth)}</Text>;
            }
            return (
              <Box flexDirection="row" flexShrink={0} height={1} width={panelInnerWidth} overflowY="hidden">
                <Box ref={approvalAllowRef} flexShrink={0}>
                  <Text color={approvalHover === 'allow' ? '#7C8CFF' : 'white'} bold={approvalHover === 'allow'}>
                    {allowText}
                  </Text>
                </Box>
                {'   '}
                <Box ref={approvalAlwaysRef} flexShrink={0}>
                  <Text color={approvalHover === 'always' ? '#7C8CFF' : 'white'} bold={approvalHover === 'always'}>
                    {alwaysShown}
                  </Text>
                </Box>
                {'   '}
                <Box ref={approvalDenyRef} flexShrink={0}>
                  <Text color={approvalHover === 'deny' ? '#7C8CFF' : 'white'} bold={approvalHover === 'deny'}>
                    {denyText}
                  </Text>
                </Box>
              </Box>
            );
          })()}
        </Box>
      )}

      {askPanelShown && pendingAsk && (
        <Box width={termWidth} borderStyle="round" borderColor="cyan" paddingX={1} flexDirection="column" marginBottom={1} flexShrink={0}>
          <Text bold color="cyan" wrap="truncate-end">
            {clipText(pendingAsk.question, panelInnerWidth)}
          </Text>
          {askShownOptions.map((opt, idx) => {
            const hovered = askHoverIdx === idx;
            return (
              <Box
                key={idx}
                ref={(el) => {
                  askRowRefs.current[idx] = el;
                }}
                height={1}
                width={panelInnerWidth}
                overflowY="hidden"
                flexShrink={0}
              >
                <Text color={hovered ? '#7C8CFF' : 'white'} bold={hovered} wrap="truncate-end">
                  {clipText(`${hovered ? '❯ ' : '  '}[${idx + 1}] ${opt}`, panelInnerWidth)}
                </Text>
              </Box>
            );
          })}
          {(() => {
            const prefixText = `Press 1-${pendingAsk.options.length || 1}, click, or type answer: `;
            const shownPrefix = clipText(prefixText, panelInnerWidth);
            const answerShown = clipTextEnd(
              askCustomInput,
              Math.max(0, panelInnerWidth - displayWidth(shownPrefix))
            );
            return (
              <Text dimColor wrap="truncate-end">{shownPrefix}{answerShown}</Text>
            );
          })()}
        </Box>
      )}

      {!bottomHidden && (
        <Box flexDirection="column" flexShrink={0} width={termWidth}>
          {busy ? (
            <Box flexDirection="column" flexShrink={0}>
              {(() => {
                const cur = CUTE_STATUS_VERBS[busyTick % CUTE_STATUS_VERBS.length];
                const dots = ['.', '*', '+', '*'][busyTick % 4];
                return (
                  <>
                    <Box height={1} width={termWidth} overflowY="hidden" flexShrink={0}>
                      <Text color={cur.color} wrap="truncate-end">
                        {dots} {cur.label}
                      </Text>
                    </Box>
                    <Box height={1} width={termWidth} overflowY="hidden" flexShrink={0}>
                      <Text dimColor wrap="truncate-end">
                        {clipText(`  · Tip: ${VESPER_TIPS[tipIdx]}`, termWidth)}
                      </Text>
                    </Box>
                  </>
                );
              })()}
            </Box>
          ) : acItems.length > 0 ? (
            <Box flexDirection="column" flexShrink={0}>
              {(() => {
                const winSize = 6;
                const safeIdx = Math.min(acIndex, acItems.length - 1);
                const start = Math.max(0, Math.min(safeIdx - 2, acItems.length - winSize));
                const visible = acItems.slice(start, start + winSize);
                const maxLabel = Math.max(1, Math.min(24, termWidth - 2));
                const descBudget = Math.max(0, termWidth - 2 - maxLabel - 1);
                return visible.map((item, i) => {
                  const realIdx = start + i;
                  const active = realIdx === safeIdx;
                  const padLabel = item.label.padEnd(maxLabel, ' ').slice(0, maxLabel);
                  const descShown = descBudget > 0 ? clipText(item.description, descBudget) : '';
                  return (
                    <Box
                      key={`${item.label}-${realIdx}`}
                      ref={(el) => {
                        acRowRefs.current[realIdx] = el;
                      }}
                      height={1}
                      width={termWidth}
                      overflowY="hidden"
                      flexShrink={0}
                    >
                      <Text wrap="truncate-end">
                        <Text color={active ? '#7C8CFF' : 'gray'} bold={active}>
                          {active ? '❯ ' : '  '}
                          {padLabel}
                        </Text>
                        <Text color={active ? '#7C8CFF' : 'gray'} dimColor={!active}>
                          {descShown ? ` ${descShown}` : ''}
                        </Text>
                      </Text>
                    </Box>
                  );
                });
              })()}
            </Box>
          ) : (() => {
            const statusPair = pairLine(
              `providers: ${providers.length} | /provider to switch`,
              `${config.effort || 'high'} /effort`,
              termWidth
            );
            return (
              <Box height={1} width={termWidth} overflowY="hidden" flexShrink={0}>
                <Text dimColor wrap="truncate-end">
                  {statusPair.left}{' '.repeat(statusPair.gap)}{statusPair.right}
                </Text>
              </Box>
            );
          })()}
          {cliUpdate.status === 'ready' && (
            <Box
              ref={updatePromptRef}
              height={1}
              width={termWidth}
              overflowY="hidden"
              flexShrink={0}
            >
              <Text wrap="truncate-end">
                <Text color="#34D399" bold>↻ Restart to update</Text>
                <Text dimColor> v{cliUpdate.version} downloaded · Alt+U or click</Text>
              </Text>
            </Box>
          )}
          <Box height={1} width={termWidth} overflowY="hidden" flexShrink={0}>
            <Text dimColor wrap="truncate-end">{divider}</Text>
          </Box>
          {pastedImages.length > 0 && (
            <Box height={1} width={termWidth} overflowY="hidden" flexShrink={0}>
              <Text color="#34D399" wrap="truncate-end">
                {clipText(pastedImages.map((img, i) => `[Image #${i + 1}: ${img.name}]`).join('  '), termWidth)}
              </Text>
            </Box>
          )}
          <Box ref={inputBoxRef} flexDirection="column" flexShrink={0} width={termWidth}>
            {inputState.text.length > 0 ? (
              inputRows.map((segments, ri) => (
                <Box
                  key={`input-row-${ri}`}
                  flexDirection="row"
                  flexShrink={0}
                  height={1}
                  width={termWidth}
                  overflowY="hidden"
                >
                  <Text bold color="white">{ri === 0 ? '❯ ' : '  '}</Text>
                  {segments.map((seg, si) =>
                    seg.isCursor ? (
                      <Text key={si} color="#D97757">|</Text>
                    ) : (
                      <Text key={si} color="white">{seg.text}</Text>
                    )
                  )}
                </Box>
              ))
            ) : (
              <Box flexDirection="row" flexShrink={0} height={1} width={termWidth} overflowY="hidden">
                <Text bold color="white">❯ </Text>
                <Text dimColor wrap="truncate-end">
                  {clipText('Try "fix typecheck errors"  (Left: past sessions | Right: accept)', inputWidth)}
                </Text>
              </Box>
            )}
          </Box>
          <Box height={1} width={termWidth} overflowY="hidden" flexShrink={0}>
            <Text dimColor wrap="truncate-end">{divider}</Text>
          </Box>
          {(() => {
            const permText =
              config.permissionMode === 'ask'
                ? 'permissions: ask (shift+tab to cycle)'
                : config.permissionMode === 'plan'
                  ? '|| plan mode on (shift+tab to cycle)'
                  : '>> ' +
                    (config.permissionMode === 'full-auto' ? 'auto mode on' : 'auto-edits on') +
                    ' (shift+tab to cycle)';
            const permColor =
              config.permissionMode === 'ask'
                ? undefined
                : config.permissionMode === 'plan'
                  ? 'cyan'
                  : 'yellow';
            const rightStatus =
              `${copyNotice ? `${copyNotice.error ? '! ' : '✓ '}${copyNotice.text} · ` : ''}` +
              `${busy ? 'esc to interrupt · ' : ''}` +
              `${effectiveScroll > 0 ? `scroll +${effectiveScroll} · ` : ''}` +
              `${verboseMode ? 'verbose · ' : ''}` +
              `${config.thinkingEnabled ? 'thinking: on' : 'thinking: off'}`;
            const footerPair = pairLine(permText, rightStatus, termWidth);
            return (
              <Box height={1} width={termWidth} overflowY="hidden" flexShrink={0}>
                <Text wrap="truncate-end">
                  {config.permissionMode === 'ask' ? (
                    <Text dimColor>{footerPair.left}</Text>
                  ) : (
                    <Text color={permColor as any}>{footerPair.left}</Text>
                  )}
                  {' '.repeat(footerPair.gap)}
                  <Text dimColor>{footerPair.right}</Text>
                </Text>
              </Box>
            );
          })()}
        </Box>
      )}
    </Box>
  );
}

// Helper functions
function formatToolBadge(tc: ToolCallRecord) {
  const args = tc.args as Record<string, unknown>;
  const map: Record<string, { label: string; color: string; detail: string }> = {
    read_file: { label: 'Read', color: '#7C8CFF', detail: String(args.path || '') },
    write_file: { label: 'Write', color: '#34D399', detail: String(args.path || '') },
    edit_file: { label: 'Edit', color: '#F29D7E', detail: String(args.path || '') },
    run_command: { label: 'Run', color: '#D97757', detail: String(args.command || '') },
    glob: { label: 'Glob', color: '#F472B6', detail: String(args.pattern || '') },
    task_tool: { label: 'Task', color: '#A78BFA', detail: String(args.description || '').slice(0, 30) },
    web_search: { label: 'Search', color: '#22D3EE', detail: String(args.query || '').slice(0, 30) },
    apply_patch: { label: 'Patch', color: '#FBBF24', detail: String(args.path || '') },
    list_dir: { label: 'List', color: '#7C8CFF', detail: String(args.path || '') },
    todo_write: { label: 'Todo', color: '#34D399', detail: '' },
  };
  return map[tc.toolName] || { label: tc.toolName, color: '#7C8CFF', detail: '' };
}

async function runDirectShell(cmd: string, cwd: string): Promise<string> {
  try {
    const { spawnSync } = await import('child_process');
    const r = spawnSync(cmd, { shell: true, cwd, encoding: 'utf8', maxBuffer: 1024 * 1024, timeout: 30000 });
    return (r.stdout || '') + (r.stderr ? '\n' + r.stderr : '');
  } catch (e) {
    return String(e);
  }
}


function appendToClaudeMd(root: string, note: string): string {
  const fs = require("fs");
  const path = require("path");
  const target = path.join(root, 'CLAUDE.md');
  const entry = `\n- ${new Date().toISOString().slice(0, 10)}: ${note}\n`;
  fs.appendFileSync(target, entry, 'utf8');
  return target;
}

function ensureKeybindingsFile() {
  const fs = require("fs");
  const path = require("path");
  const file = path.join(process.cwd(), '.vesper-keybindings.json');
  const created = !fs.existsSync(file);
  if (created) {
    fs.writeFileSync(file, JSON.stringify({
      version: 1,
      bindings: {}
    }, null, 2));
  }
  return { filePath: file, created };
}

function runTerminalSetup(): string {
  return `Terminal setup:
- Mouse: wheel scrolls only the chat viewport (header, input and footer stay fixed).
- Click a chat message to copy it; drag across chat lines for a precise text selection; click the input row to move the caret.
- Uses SGR 1006 mouse reporting with button-drag tracking; the terminal mode is restored when Vesper exits.
- Windows Terminal: enable Settings > Interaction > Send mouse input (on by default).
- VS Code Terminal: supported (SGR 1006); Shift+drag keeps native terminal selection available.`;
}

export { App };
