import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  powerSaveBlocker,
  protocol,
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { v4 as uuidv4 } from 'uuid';
import {
  AppSettings,
  Attachment,
  ChatStreamRequest,
  Conversation,
  McpServerConfig,
  MemoryItem,
  Message,
  Project,
  ProviderConfig,
  ProviderId,
  QuickEntryPayload,
  ScheduledTask,
  StreamEvent,
  WritingStyle,
} from '../shared/types';
import { ARTIFACT_SYSTEM_INSTRUCTIONS } from './defaults';
import {
  fetchGitHubUser,
  runGitHubLoopbackOAuth,
  syncWithGitHubGist,
} from './auth/githubOAuth';
import { McpManager } from './mcp/manager';
import { fetchProviderModels, runProviderStream } from './providers';
import { buildToolLookup } from './providers/types';
import { VesperStore } from './store';
import { ASK_USER_TOOLS, BUILTIN_ASK_SERVER } from './tools/askUser';
import {
  discoverClaudeMcpConfigs,
  discoverClaudePlugins,
  discoverOnlineClaudePlugins,
  expandClaudeSlashCommand,
  extractRequiredEnvVars,
  getFallbackMcpForPlugin,
  installClaudePluginFromGithub,
  listClaudeSlashCommands,
  loadClaudeInstructions,
  runClaudeToolHooks,
} from './tools/claudeCompat';
import { compactMessagesIfNeeded } from './tools/compaction';
import {
  BUILTIN_OFFICE_SERVER,
  extractOfficeText,
  OFFICE_TOOLS,
  runBuiltinOfficeTool,
} from './tools/office';
import { BUILTIN_VIDEO_SERVER, runBuiltinVideoTool, VIDEO_EDIT_TOOLS } from './tools/videoEditor';
import { BUILTIN_WEB_SERVER, runBuiltinWebTool, WEB_SEARCH_TOOLS } from './tools/webSearch';
import {
  BUILTIN_SCREEN_SERVER,
  destroyAiCursorWindow,
  hideScreenControlOverlays,
  runScreenControlTool,
  SCREEN_CONTROL_TOOLS,
  showScreenStopHud,
} from './tools/screenControl';
import { extractVideoKeyframesWin } from './tools/videoFrames';
import { stopWhisperServer, transcribeWithWhisperCpp, warmupWhisperServer } from './tools/whisperCpp';
import {
  BUILTIN_MEMORY_SERVER,
  BUILTIN_PLAN_SERVER,
  BUILTIN_WORKSPACE_SERVER,
  getWorkspaceContextManifest,
  getWorkspaceGitDiff,
  getWorkspaceSnapshot,
  MEMORY_TOOLS,
  PLAN_TOOLS,
  readWorkspaceFileRaw,
  runWorkspaceShell,
  runWorkspaceTool,
  WORKSPACE_TOOLS,
} from './tools/workspace';

const isDev = !app.isPackaged;
const isSmokeTest = process.argv.includes('--smoke-test');
const isSmokeQuickEntry = process.argv.includes('--smoke-quick-entry');
const DEV_URL = 'http://localhost:5173';

// Match the AppUserModelID registered by the Windows installer shortcut so
// toasts are attributed to "Vesper" instead of Electron's default id.
if (process.platform === 'win32') {
  app.setAppUserModelId('com.vesper.desktop');
}

let mainWindow: BrowserWindow | null = null;
let quickEntryWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let store: VesperStore;
let mcpManager: McpManager;
let isQuitting = false;
let schedulerTimer: ReturnType<typeof setInterval> | null = null;
const schedulerRunningTasks = new Map<string, number>();

const activeStreams = new Map<string, AbortController>();
let groqTranscribeBackoffUntil = 0;
const autoApprovedBuiltinServers = new Set<string>();
const pendingApprovals = new Map<
  string,
  { resolve: (decision: 'allow' | 'always_server' | 'deny') => void }
>();
const pendingAskQuestions = new Map<
  string,
  { resolve: (answer: string) => void }
>();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createVesperIcon(size = 128) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const half = (size - 1) / 2;
  const radius = size * 0.24;
  const boxExtent = size * 0.46 - radius;
  const ss = 3; // 3x3 supersampling per pixel for razor-sharp HiDPI anti-aliased edges

  const samplePixel = (sx: number, sy: number): [number, number, number, number] => {
    const dx = Math.max(0, Math.abs(sx - half) - boxExtent);
    const dy = Math.max(0, Math.abs(sy - half) - boxExtent);
    const edgeDist = Math.hypot(dx, dy) - radius;
    if (edgeDist > 0.5) return [0, 0, 0, 0];

    const rx = sx - half;
    const ry = sy - half;
    const r = Math.hypot(rx, ry);
    const angle = Math.atan2(ry, rx);

    // 10 crisp rounded-cap sunburst rays matching VesperMark
    let onSunburst = r <= size * 0.082;
    if (!onSunburst && r >= size * 0.095 && r <= size * 0.355) {
      const sector = Math.round(((angle + Math.PI) / (2 * Math.PI)) * 10) % 10;
      const rayAngle = (sector / 10) * 2 * Math.PI - Math.PI;
      const perp = Math.abs(-Math.sin(rayAngle) * rx + Math.cos(rayAngle) * ry);
      const along = Math.cos(rayAngle) * rx + Math.sin(rayAngle) * ry;
      const halfStroke = size * 0.034;
      const capStart = size * 0.105;
      const capEnd = size * 0.325;
      if (along >= capStart && along <= capEnd && perp <= halfStroke) {
        onSunburst = true;
      } else if (
        Math.hypot(along - capStart, perp) <= halfStroke ||
        Math.hypot(along - capEnd, perp) <= halfStroke
      ) {
        onSunburst = true;
      }
    }

    if (onSunburst) {
      return [250, 249, 245, 255];
    }
    // Subtle warm diagonal terracotta gradient
    const t = Math.max(0, Math.min(1, (sx + sy) / (2 * size)));
    const cr = Math.round(228 - t * 28);
    const cg = Math.round(132 - t * 33);
    const cb = Math.round(99 - t * 33);
    return [cr, cg, cb, 255];
  };

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const [sr, sg, sb, sa] = samplePixel(
            x + (sx + 0.5) / ss - 0.5,
            y + (sy + 0.5) / ss - 0.5
          );
          accR += sr * (sa / 255);
          accG += sg * (sa / 255);
          accB += sb * (sa / 255);
          accA += sa;
        }
      }
      const n = ss * ss;
      const outA = Math.round(accA / n);
      raw[px] = outA > 0 ? Math.min(255, Math.round((accR / n) * (255 / outA))) : 0;
      raw[px + 1] = outA > 0 ? Math.min(255, Math.round((accG / n) * (255 / outA))) : 0;
      raw[px + 2] = outA > 0 ? Math.min(255, Math.round((accB / n) * (255 / outA))) : 0;
      raw[px + 3] = outA;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return nativeImage.createFromBuffer(png);
}

/**
 * Lightweight pure-Node PDF text extraction for literal PDF text objects & Flate streams.
 */
function extractPdfText(buf: Buffer): string {
  const raw = buf.toString('latin1');
  const chunks: string[] = [];

  const extractFromTextStream = (s: string) => {
    const btBlocks = s.match(/BT[\s\S]*?ET/g) || [];
    for (const blk of btBlocks) {
      const literals = blk.match(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g) || [];
      const line = literals
        .map((lit) =>
          lit
            .slice(1, -1)
            .replace(/\\n/g, '\n')
            .replace(/\\r/g, '')
            .replace(/\\t/g, ' ')
            .replace(/\\([()\\])/g, '$1')
        )
        .join('');
      if (line.trim()) chunks.push(line.trim());
    }
  };

  extractFromTextStream(raw);

  // Also inflate FlateDecode streams
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m: RegExpExecArray | null;
  while ((m = streamRe.exec(raw)) !== null && chunks.join('\n').length < 180_000) {
    try {
      const compressed = Buffer.from(m[1], 'latin1');
      const inflated = zlib.inflateSync(compressed).toString('latin1');
      extractFromTextStream(inflated);
    } catch {
      // Not a flate stream or partial stream
    }
  }

  return chunks.join('\n').slice(0, 180_000) || '[PDF attached — no extractable plain text found]';
}

function getPreloadPath() {
  return path.join(__dirname, 'preload.js');
}

function getIndexHtmlPath() {
  return path.join(__dirname, '..', '..', 'dist', 'index.html');
}

function isPointVisibleOnAnyDisplay(x: number, y: number, w: number, h: number): boolean {
  const displays = screen.getAllDisplays();
  return displays.some((d) => {
    const wa = d.workArea;
    return x + w > wa.x + 60 && x < wa.x + wa.width - 60 && y + h > wa.y + 40 && y < wa.y + wa.height - 40;
  });
}

function createMainWindow() {
  const settings = store.getSettings();
  const startsInAuth = !settings.offlineBypassed && !store.getGitHubToken();
  const bg = startsInAuth ? '#161614' : settings.theme === 'light' ? '#FAF9F5' : '#1F1F1D';
  const savedBounds = !startsInAuth ? settings.windowBounds : undefined;
  const width = startsInAuth ? 480 : Math.max(880, savedBounds?.width || 1280);
  const height = startsInAuth ? 520 : Math.max(600, savedBounds?.height || 840);
  const hasValidPos =
    !startsInAuth &&
    savedBounds?.x !== undefined &&
    savedBounds?.y !== undefined &&
    isPointVisibleOnAnyDisplay(savedBounds.x, savedBounds.y, width, height);

  mainWindow = new BrowserWindow({
    ...(hasValidPos ? { x: savedBounds!.x, y: savedBounds!.y } : {}),
    width,
    height,
    minWidth: startsInAuth ? 420 : 880,
    minHeight: startsInAuth ? 460 : 600,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: bg,
    icon: createVesperIcon(),
    show: false,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isSmokeTest && isSmokeQuickEntry) {
    createQuickEntryWindow();
    quickEntryWindow?.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 800));
      const check = await quickEntryWindow?.webContents.executeJavaScript(
        `({ hash: window.location.hash, isQuickRoot: document.documentElement.classList.contains('quick-entry-root'), hasTextarea: Boolean(document.querySelector('textarea')), hasSidebar: Boolean(document.querySelector('aside')) })`
      );
      console.log('VESPER_QUICK_SMOKE_RESULT:', JSON.stringify(check));
      isQuitting = true;
      app.quit();
    });
    return;
  }

  if (isSmokeTest) {
    void mainWindow.loadFile(getIndexHtmlPath());
    mainWindow.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 800));
      const check = await mainWindow?.webContents.executeJavaScript(
        `({ hasApi: Boolean(window.vesper), rootHtmlLen: document.getElementById('root')?.innerHTML.length || 0, title: document.title })`
      );
      console.log('VESPER_SMOKE_RESULT:', JSON.stringify(check));
      isQuitting = true;
      app.quit();
    });
  } else if (isDev) {
    mainWindow.webContents.once('did-fail-load', () => {
      if (fs.existsSync(getIndexHtmlPath())) {
        void mainWindow?.loadFile(getIndexHtmlPath());
      }
    });
    void mainWindow.loadURL(DEV_URL);
  } else {
    void mainWindow.loadFile(getIndexHtmlPath());
  }

  let boundsSaveTimer: ReturnType<typeof setTimeout> | null = null;
  const saveBoundsNow = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const curSettings = store.getSettings();
    const inAuth = !curSettings.offlineBypassed && !store.getGitHubToken();
    if (inAuth) return;
    const isMaximized = mainWindow.isMaximized();
    const b = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    store.updateSettings({
      windowBounds: {
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
        isMaximized,
      },
    });
  };
  const scheduleBoundsSave = () => {
    if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
    boundsSaveTimer = setTimeout(saveBoundsNow, 250);
  };

  mainWindow.once('ready-to-show', () => {
    if (!startsInAuth && savedBounds?.isMaximized) {
      mainWindow?.maximize();
    }
    if (!isSmokeTest) mainWindow?.show();
  });

  mainWindow.on('move', scheduleBoundsSave);
  mainWindow.on('resize', scheduleBoundsSave);

  mainWindow.on('maximize', () => {
    saveBoundsNow();
    mainWindow?.webContents.send('vesper:window:maximized', true);
  });
  mainWindow.on('unmaximize', () => {
    saveBoundsNow();
    mainWindow?.webContents.send('vesper:window:maximized', false);
  });

  mainWindow.on('close', (e) => {
    saveBoundsNow();
    const keepInTray = store.getSettings().keepInTray !== false;
    if (!isQuitting && tray && keepInTray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });
}

let lastQuickEntryShowAt = 0;
let suppressQuickEntryBlur = false;

function createQuickEntryWindow() {
  if (quickEntryWindow && !quickEntryWindow.isDestroyed()) {
    lastQuickEntryShowAt = Date.now();
    quickEntryWindow.center();
    quickEntryWindow.show();
    quickEntryWindow.focus();
    quickEntryWindow.webContents.send('vesper:quickEntry:opened');
    return;
  }

  quickEntryWindow = new BrowserWindow({
    width: 640,
    height: 76,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isDev && !isSmokeTest) {
    quickEntryWindow.webContents.once('did-fail-load', () => {
      void quickEntryWindow?.loadFile(getIndexHtmlPath(), { hash: '/quick-entry' });
    });
    void quickEntryWindow.loadURL(`${DEV_URL}#/quick-entry`);
  } else {
    void quickEntryWindow.loadFile(getIndexHtmlPath(), { hash: '/quick-entry' });
  }

  quickEntryWindow.once('ready-to-show', () => {
    if (isSmokeTest) return;
    lastQuickEntryShowAt = Date.now();
    quickEntryWindow?.center();
    quickEntryWindow?.show();
    quickEntryWindow?.focus();
    quickEntryWindow?.webContents.send('vesper:quickEntry:opened');
  });

  quickEntryWindow.on('blur', () => {
    // Windows Alt+Space briefly blurs right on open; also keep open during native file dialog / capture
    if (suppressQuickEntryBlur || Date.now() - lastQuickEntryShowAt < 200) return;
    quickEntryWindow?.hide();
  });
}

let powerSaveId: number | null = null;
function applyKeepAwake(enabled: boolean) {
  if (enabled) {
    if (powerSaveId === null || !powerSaveBlocker.isStarted(powerSaveId)) {
      powerSaveId = powerSaveBlocker.start('prevent-display-sleep');
    }
  } else if (powerSaveId !== null) {
    if (powerSaveBlocker.isStarted(powerSaveId)) {
      powerSaveBlocker.stop(powerSaveId);
    }
    powerSaveId = null;
  }
}

function registerQuickEntryShortcut(shortcut: string) {
  globalShortcut.unregisterAll();
  if (!shortcut) return;
  try {
    globalShortcut.register(shortcut, () => {
      if (quickEntryWindow && quickEntryWindow.isVisible()) {
        quickEntryWindow.hide();
      } else {
        createQuickEntryWindow();
      }
    });
  } catch (err) {
    console.error('Failed to register shortcut:', shortcut, err);
  }
}

function setupTray() {
  try {
    tray = new Tray(createVesperIcon(32));
    tray.setToolTip('Vesper');
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Show App',
        click: () => {
          if (!mainWindow || mainWindow.isDestroyed()) {
            createMainWindow();
          }
          mainWindow?.show();
          mainWindow?.focus();
        },
      },
      {
        label: 'Reset Window Position',
        click: () => {
          if (!mainWindow || mainWindow.isDestroyed()) {
            createMainWindow();
          }
          if (mainWindow) {
            if (mainWindow.isMaximized()) mainWindow.unmaximize();
            mainWindow.setSize(1280, 840);
            mainWindow.center();
            const b = mainWindow.getBounds();
            store.updateSettings({
              windowBounds: { x: b.x, y: b.y, width: b.width, height: b.height, isMaximized: false },
            });
            mainWindow.show();
            mainWindow.focus();
          }
        },
      },
      {
        label: 'Open Quick Entry',
        click: () => createQuickEntryWindow(),
      },
      { type: 'separator' },
      {
        label: 'BYOK plan',
        enabled: false,
      },
      { type: 'separator' },
      {
        label: 'Restart Vesper',
        click: () => {
          isQuitting = true;
          app.relaunch();
          app.exit(0);
        },
      },
      {
        label: 'Exit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('click', () => {
      if (mainWindow?.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow?.show();
      }
    });
  } catch {
    tray = null;
  }
}

function startTaskScheduler() {
  schedulerTimer = setInterval(() => {
    if (isQuitting || !mainWindow || mainWindow.isDestroyed()) return;
    const now = new Date();
    const tasks = store.getTasks().filter((t) => t.enabled && t.schedule !== 'manual');
    const nowMs = Date.now();
    for (const task of tasks) {
      const runningSince = schedulerRunningTasks.get(task.id);
      if (runningSince !== undefined) {
        // Recover from a crashed/reloaded renderer so a stuck run can't block the task forever
        if (nowMs - runningSince < 30 * 60_000) continue;
        schedulerRunningTasks.delete(task.id);
      }
      const last = task.lastRunAt || 0;
      const elapsedMs = nowMs - last;
      let due = false;
      if (task.schedule === 'hourly' && elapsedMs >= 3_600_000) due = true;
      if (task.schedule === 'daily' && elapsedMs >= 86_400_000) {
        if (!task.timeOfDay) due = true;
        else {
          const [hh, mm] = task.timeOfDay.split(':').map(Number);
          if (now.getHours() === hh && now.getMinutes() >= mm) due = true;
        }
      }
      if (task.schedule === 'weekly' && elapsedMs >= 7 * 86_400_000) due = true;

      if (due) {
        schedulerRunningTasks.set(task.id, nowMs);
        if (Notification.isSupported()) {
          new Notification({ title: 'Vesper Scheduled Task', body: `Running: ${task.title}` }).show();
        }
        try {
          mainWindow.webContents.send('vesper:task:triggered', task);
        } catch {
          schedulerRunningTasks.delete(task.id);
        }
      }
    }
  }, 60_000);
}

async function requestToolApproval(
  serverName: string,
  toolName: string,
  args: Record<string, unknown>,
  signal?: AbortSignal
): Promise<'allow' | 'always_server' | 'deny'> {
  if (signal?.aborted) return 'deny';
  const approvalId = uuidv4();
  return new Promise<'allow' | 'always_server' | 'deny'>((resolve) => {
    let settled = false;
    const finish = (decision: 'allow' | 'always_server' | 'deny') => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      pendingApprovals.delete(approvalId);
      resolve(decision);
    };
    const onAbort = () => finish('deny');
    signal?.addEventListener('abort', onAbort, { once: true });
    pendingApprovals.set(approvalId, { resolve: finish });
    if (signal?.aborted) {
      finish('deny');
      return;
    }
    mainWindow?.webContents.send('vesper:tool:approvalRequest', {
      approvalId,
      serverName,
      toolName,
      args,
    });
  });
}

function registerIpc() {
  ipcMain.handle('vesper:bootstrap', () => ({
    settings: store.getSettings(),
    providers: store.getProviders(),
    conversations: store.getConversations(),
    projects: store.getProjects(),
    styles: store.getStyles(),
    memories: store.getMemories(),
    tasks: store.getTasks(),
    mcpConfigs: store.getMcpConfigs(),
    mcpStates: mcpManager.getStates(),
    encryptionAvailable: store.isEncryptionAvailable(),
  }));

  ipcMain.handle('vesper:settings:update', (_e, partial: Partial<AppSettings>) => {
    const prev = store.getSettings();
    const updated = store.updateSettings(partial);
    if (partial.quickEntryShortcut !== undefined && partial.quickEntryShortcut !== prev.quickEntryShortcut) {
      registerQuickEntryShortcut(updated.quickEntryShortcut);
    }
    if (partial.runOnStartup !== undefined) {
      try {
        app.setLoginItemSettings({ openAtLogin: Boolean(updated.runOnStartup) });
      } catch {}
    }
    if (partial.keepAwake !== undefined) {
      applyKeepAwake(Boolean(updated.keepAwake));
    }
    if (partial.zoomLevel !== undefined && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.setZoomFactor(Math.max(0.75, Math.min(1.75, (updated.zoomLevel || 100) / 100)));
    }
    return updated;
  });

  ipcMain.handle('vesper:desktop:getAppVersion', () => app.getVersion());

  ipcMain.handle('vesper:desktop:getStorageUsage', () => {
    const userDataPath = app.getPath('userData');
    const dirSize = (dir: string): number => {
      if (!fs.existsSync(dir)) return 0;
      let total = 0;
      try {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) total += dirSize(full);
          else {
            try { total += fs.statSync(full).size; } catch {}
          }
        }
      } catch {}
      return total;
    };
    const totalBytes = dirSize(userDataPath);
    const whisperBytes = dirSize(path.join(userDataPath, 'whisper'));
    const cacheBytes =
      dirSize(path.join(userDataPath, 'Cache')) +
      dirSize(path.join(userDataPath, 'Code Cache')) +
      dirSize(path.join(userDataPath, 'GPUCache'));
    const dataBytes = Math.max(0, totalBytes - whisperBytes - cacheBytes);
    return { totalBytes, dataBytes, whisperBytes, cacheBytes, userDataPath };
  });

  ipcMain.handle('vesper:desktop:clearCache', async () => {
    const userDataPath = app.getPath('userData');
    let freedBytes = 0;
    for (const sub of ['Cache', 'Code Cache', 'GPUCache']) {
      const target = path.join(userDataPath, sub);
      if (fs.existsSync(target)) {
        try {
          const statDir = (d: string): number => {
            let s = 0;
            for (const e of fs.readdirSync(d, { withFileTypes: true })) {
              const p = path.join(d, e.name);
              s += e.isDirectory() ? statDir(p) : fs.statSync(p).size;
            }
            return s;
          };
          freedBytes += statDir(target);
          fs.rmSync(target, { recursive: true, force: true });
        } catch {}
      }
    }
    return { freedBytes };
  });

  ipcMain.handle('vesper:desktop:exportData', async () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await dialog.showSaveDialog({
      title: 'Export Vesper Data',
      defaultPath: path.join(app.getPath('downloads'), `vesper-export-${stamp}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    const payload = {
      exportedAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      settings: store.getSettings(),
      conversations: store.getConversations(),
      projects: store.getProjects(),
      memories: store.getMemories(),
      styles: store.getStyles(),
      tasks: store.getTasks(),
    };
    fs.writeFileSync(res.filePath, JSON.stringify(payload, null, 2), 'utf8');
    return { canceled: false, filePath: res.filePath };
  });

  ipcMain.handle('vesper:desktop:notify', (_e, payload: { title: string; body: string }) => {
    if (!Notification.isSupported()) return false;
    try {
      const n = new Notification({
        title: payload.title,
        body: payload.body,
        icon: createVesperIcon(64),
      });
      n.on('click', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.show();
          mainWindow.focus();
        }
      });
      n.show();
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('vesper:provider:setKey', (_e, id: ProviderId, apiKey: string) =>
    store.setProviderApiKey(id, apiKey)
  );

  ipcMain.handle(
    'vesper:provider:update',
    (_e, id: ProviderId, updates: Partial<Pick<ProviderConfig, 'enabled' | 'baseUrl' | 'models'>>) =>
      store.updateProvider(id, updates)
  );

  ipcMain.handle('vesper:provider:fetchModels', async (_e, id: ProviderId) => {
    const raw = store.getProviderRaw(id);
    if (!raw) throw new Error(`Unknown provider: ${id}`);
    const models = await fetchProviderModels(raw.config, raw.apiKey);
    store.updateProvider(id, { models });
    return models;
  });

  ipcMain.handle(
    'vesper:provider:addCustom',
    (
      _e,
      payload: {
        name: string;
        baseUrl: string;
        apiFormat: 'openai' | 'anthropic';
        apiKey?: string;
        defaultModelId?: string;
      }
    ) => {
      const id = `custom-${uuidv4().slice(0, 8)}` as ProviderId;
      const modelId = (payload.defaultModelId || '').trim() || (payload.apiFormat === 'anthropic' ? 'claude-sonnet-4-5-20250929' : 'gpt-4o-mini');
      return store.addCustomProvider(
        {
          id,
          name: payload.name.trim(),
          description: `Custom ${payload.apiFormat === 'anthropic' ? 'Anthropic' : 'OpenAI'}-compatible endpoint`,
          enabled: true,
          baseUrl: payload.baseUrl.trim(),
          defaultBaseUrl: payload.baseUrl.trim(),
          requiresKey: true,
          apiFormat: payload.apiFormat,
          isCustom: true,
          models: [
            {
              id: modelId,
              name: modelId,
              shortName: modelId,
              providerId: id,
            },
          ],
        },
        payload.apiKey
      );
    }
  );

  ipcMain.handle('vesper:provider:deleteCustom', (_e, id: ProviderId) =>
    store.deleteCustomProvider(id)
  );

  ipcMain.handle('vesper:conversation:upsert', (_e, conv: Conversation) =>
    store.upsertConversation(conv)
  );
  ipcMain.handle('vesper:conversation:delete', (_e, id: string) => store.deleteConversation(id));
  ipcMain.handle('vesper:conversation:clearAll', () => {
    for (const c of store.getConversations()) {
      store.deleteConversation(c.id);
    }
    return [];
  });

  ipcMain.handle('vesper:project:upsert', (_e, proj: Project) => store.upsertProject(proj));
  ipcMain.handle('vesper:project:delete', (_e, id: string) => store.deleteProject(id));

  ipcMain.handle('vesper:style:upsert', (_e, style: WritingStyle) => store.upsertStyle(style));
  ipcMain.handle('vesper:style:delete', (_e, id: string) => store.deleteStyle(id));

  ipcMain.handle('vesper:memory:upsert', (_e, mem: MemoryItem) => store.upsertMemory(mem));
  ipcMain.handle('vesper:memory:delete', (_e, id: string) => store.deleteMemory(id));

  ipcMain.handle('vesper:task:upsert', (_e, task: ScheduledTask) => {
    const next = store.upsertTask(task);
    const runningSince = schedulerRunningTasks.get(task.id);
    if (runningSince !== undefined && typeof task.lastRunAt === 'number' && task.lastRunAt >= runningSince) {
      schedulerRunningTasks.delete(task.id);
    }
    return next;
  });
  ipcMain.handle('vesper:task:delete', (_e, id: string) => {
    schedulerRunningTasks.delete(id);
    return store.deleteTask(id);
  });

  ipcMain.handle('vesper:mcp:setConfigs', async (_e, configs: McpServerConfig[]) => {
    const saved = store.setMcpConfigs(configs);
    mcpManager.syncConfigs(saved);
    return saved;
  });

  ipcMain.handle('vesper:mcp:connect', async (_e, name: string) => {
    const cfg = store.getMcpConfigs().find((c) => c.name === name);
    if (!cfg) return null;
    return mcpManager.connect(cfg);
  });

  ipcMain.handle('vesper:mcp:disconnect', async (_e, name: string) => {
    await mcpManager.disconnect(name);
  });

  ipcMain.handle('vesper:mcp:importClaude', () => {
    const res = store.importClaudeDesktopMcp();
    mcpManager.syncConfigs(res.configs);
    return res;
  });

  ipcMain.handle('vesper:mcp:getConfigPath', () => store.getMcpConfigPath());

  ipcMain.on(
    'vesper:tool:approvalResponse',
    (_e, payload: { approvalId: string; decision: 'allow' | 'always_server' | 'deny' }) => {
      const pending = pendingApprovals.get(payload.approvalId);
      if (pending) {
        pendingApprovals.delete(payload.approvalId);
        pending.resolve(payload.decision);
      }
    }
  );

  ipcMain.on(
    'vesper:ask:response',
    (_e, payload: { askId: string; answer: string }) => {
      const pending = pendingAskQuestions.get(payload.askId);
      if (pending) {
        pendingAskQuestions.delete(payload.askId);
        pending.resolve(payload.answer);
      }
    }
  );

  ipcMain.on('vesper:screen:stop', () => {
    for (const [reqId, controller] of activeStreams.entries()) {
      controller.abort();
      activeStreams.delete(reqId);
    }
    for (const [approvalId, pending] of pendingApprovals.entries()) {
      pending.resolve('deny');
      pendingApprovals.delete(approvalId);
    }
    hideScreenControlOverlays();
  });

  ipcMain.handle('vesper:chat:abort', (_e, requestId: string) => {
    const controller = activeStreams.get(requestId);
    if (controller) {
      controller.abort();
      activeStreams.delete(requestId);
    }
    hideScreenControlOverlays();
  });

  ipcMain.handle(
    'vesper:chat:compact',
    async (
      _e,
      payload: { conversationId: string; messages: Message[]; providerId: ProviderId; model: string }
    ) => {
      const providerEntry = store.getProviderRaw(payload.providerId);
      if (!providerEntry) {
        return { didCompact: false, savedTokens: 0, messages: payload.messages };
      }
      const effectivePid =
        providerEntry.config.apiFormat === 'anthropic' ? 'custom-anthropic' : payload.providerId;
      return compactMessagesIfNeeded({
        conversationId: payload.conversationId,
        messages: payload.messages,
        providerId: effectivePid,
        apiFormat: providerEntry.config.apiFormat,
        apiKey: providerEntry.apiKey,
        baseUrl: providerEntry.config.baseUrl,
        model: payload.model,
        force: true,
      });
    }
  );

  ipcMain.handle('vesper:chat:send', async (_e, req: ChatStreamRequest) => {
    const emit = (evt: StreamEvent) => {
      mainWindow?.webContents.send('vesper:chat:event', evt);
    };

    const providerEntry = store.getProviderRaw(req.providerId);
    if (!providerEntry) {
      emit({
        type: 'error',
        requestId: req.requestId,
        conversationId: req.conversationId,
        error: `Unknown provider "${req.providerId}"`,
      });
      return;
    }

    if (providerEntry.config.requiresKey && !providerEntry.apiKey) {
      emit({
        type: 'error',
        requestId: req.requestId,
        conversationId: req.conversationId,
        error: `No API key configured for ${providerEntry.config.name}. Open Settings → Providers to add your key.`,
      });
      return;
    }

    const controller = new AbortController();
    activeStreams.set(req.requestId, controller);

    const appSettings = store.getSettings();
    const activeWorkspace = req.workspaceFolder || appSettings.workspaceFolder;
    const claudePlugins = discoverClaudePlugins(activeWorkspace);
    const preToolHooks = claudePlugins.flatMap((p) => p.preToolHooks);
    const postToolHooks = claudePlugins.flatMap((p) => p.postToolHooks);

    const expandedMessages = req.messages.map((m, idx) =>
      idx === req.messages.length - 1 && m.role === 'user' && m.content.trim().startsWith('/')
        ? { ...m, content: expandClaudeSlashCommand(m.content, activeWorkspace) }
        : m
    );
    const mcpTools = mcpManager.getToolsForServers(req.enabledMcpServers || []);
    const tools = [
      ...ASK_USER_TOOLS,
      ...VIDEO_EDIT_TOOLS,
      ...OFFICE_TOOLS,
      ...(req.webSearchEnabled ? WEB_SEARCH_TOOLS : []),
      ...(req.screenControlEnabled ? SCREEN_CONTROL_TOOLS : []),
      ...(req.mode === 'cowork' || req.mode === 'code' ? PLAN_TOOLS : []),
      ...(activeWorkspace && (req.mode === 'cowork' || req.mode === 'code') ? WORKSPACE_TOOLS : []),
      ...(appSettings.memoryEnabled ? MEMORY_TOOLS : []),
      ...mcpTools,
    ];
    const toolLookup = buildToolLookup(tools);

    const systemPromptParts: string[] = [];
    if (req.artifactsEnabled !== false) {
      systemPromptParts.push(ARTIFACT_SYSTEM_INSTRUCTIONS);
    }
    if (req.webSearchEnabled) {
      systemPromptParts.push(
        `You have live web research tools (web_search, fetch_webpage). Today's date is ${new Date().toISOString().slice(0, 10)}. Use web_search with focused queries (and timeRange/topic when checking recent news or docs), read promising URLs in full via fetch_webpage when snippets aren't enough, and cite verified sources inline using full Markdown links [Short Source Name](https://exact-url) (never leave bare [Source Name] brackets without a URL).`
      );
    }
    if (req.screenControlEnabled) {
      systemPromptParts.push(
        `Screen Control (Computer Use) is enabled. Start with screen_capture to inspect the desktop: it returns a coordinatized screenshot AND an 'elements' Accessibility Tree list of interactive UI controls with exact (x, y) centers. Prefer those exact (x, y) coordinates for screen_click, execute actions one step at a time, and call screen_capture again to verify UI changes. Note: if shell tools (run_workspace_command) are also available, prefer CLI commands (such as winget or PowerShell) for installing or launching apps rather than clicking through the Start menu.`
      );
    }
    if (req.mode === 'cowork' || req.mode === 'code') {
      systemPromptParts.push(
        [
          `Precision Engineering & Decision Protocol (${req.mode === 'code' ? 'Code' : 'Cowork'} mode):`,
          `1. Ground every claim in facts: inspect relevant files (glob_files, search_workspace, read_workspace_file) or live docs (web_search) before citing behavior or proposing changes. Never guess paths or APIs.`,
          `2. Plan & verify: for multi-step coding or complex analysis, use update_task_plan to track steps, make surgical edits via edit_workspace_file, and verify with the project's typecheck/test/build command (run_workspace_command). On any failure, inspect the error output, fix the root cause, and re-run verification.`,
          `3. Decision rigor: when evaluating choices or trade-offs, compare concrete options against constraints, identify risks/edge cases, and give one clear, decisive recommendation.`,
        ].join('\n')
      );
    }

    if (activeWorkspace && (req.mode === 'cowork' || req.mode === 'code')) {
      const manifest = await getWorkspaceContextManifest(activeWorkspace);
      systemPromptParts.push(
        `Active Local Workspace Folder: "${activeWorkspace}"\n${manifest || '(empty workspace)'}`
      );
    } else if (req.mode === 'cowork' || req.mode === 'code') {
      systemPromptParts.push(
        `No local workspace folder is selected yet. If the user asks to read, edit, or run commands on local files, briefly let them know they can click "Select folder" in the top bar.`
      );
    }
    const claudeCtx = loadClaudeInstructions(activeWorkspace);
    if (claudeCtx) {
      systemPromptParts.push(claudeCtx);
    }
    const videoPaths = req.messages
      .flatMap((m) => m.attachments || [])
      .filter((a) => a.kind === 'video' && a.filePath)
      .map((a) => `"${a.name}" -> ${a.filePath}`);
    if (videoPaths.length > 0) {
      systemPromptParts.push(
        `Local video file paths available for video_analyze / video_edit:\n${[...new Set(videoPaths)].join('\n')}`
      );
    }
    if (appSettings.memoryEnabled) {
      const memories = store.getMemories();
      if (memories.length > 0) {
        systemPromptParts.push(
          `Remembered User Context:\n${memories.map((m) => `- ${m.content}`).join('\n')}`
        );
      }
      systemPromptParts.push(
        `When the user shares durable personal preferences or facts worth remembering across future chats, you may call save_memory.`
      );
    }
    if (req.systemPrompt?.trim()) {
      systemPromptParts.push(req.systemPrompt.trim());
    }

    try {
      const effectivePid =
        providerEntry.config.apiFormat === 'anthropic' ? 'custom-anthropic' : req.providerId;
      const finalMessages =
        appSettings.autoCompact !== false
          ? (
              await compactMessagesIfNeeded({
                conversationId: req.conversationId,
                messages: expandedMessages,
                providerId: effectivePid,
                apiFormat: providerEntry.config.apiFormat,
                apiKey: providerEntry.apiKey,
                baseUrl: providerEntry.config.baseUrl,
                model: req.model,
              })
            ).messages
          : expandedMessages;
      const result = await runProviderStream(effectivePid, {
        apiKey: providerEntry.apiKey,
        baseUrl: providerEntry.config.baseUrl,
        model: req.model,
        messages: finalMessages,
        systemPrompt: systemPromptParts.join('\n\n'),
        thinkingEnabled: req.thinkingEnabled,
        thinkingBudget: req.thinkingBudget,
        tools,
        signal: controller.signal,
        callbacks: {
          onThinkingDelta: (delta) =>
            emit({
              type: 'thinking_delta',
              requestId: req.requestId,
              conversationId: req.conversationId,
              delta,
            }),
          onTextDelta: (delta) =>
            emit({
              type: 'text_delta',
              requestId: req.requestId,
              conversationId: req.conversationId,
              delta,
            }),
          onToolCallStart: (toolCall) =>
            emit({
              type: 'tool_call_start',
              requestId: req.requestId,
              conversationId: req.conversationId,
              toolCall,
            }),
          onToolCallUpdate: (toolCall) =>
            emit({
              type: 'tool_call_update',
              requestId: req.requestId,
              conversationId: req.conversationId,
              toolCall,
            }),
          executeTool: async (encodedName, args) => {
            const info = toolLookup.get(encodedName);
            if (!info) {
              return {
                result: `Unknown tool "${encodedName}"`,
                isError: true,
                serverName: 'mcp',
                rawToolName: encodedName,
              };
            }

            if (info.serverName !== BUILTIN_ASK_SERVER && preToolHooks.length > 0) {
              const hookRes = await runClaudeToolHooks(preToolHooks, info.name, args, 'PreToolUse');
              if (hookRes.blocked) {
                return {
                  result: hookRes.message || 'Blocked by Claude plugin PreToolUse hook.',
                  isError: true,
                  denied: true,
                  serverName: info.serverName,
                  rawToolName: info.name,
                };
              }
            }

            if (info.serverName === BUILTIN_ASK_SERVER) {
              const askId = uuidv4();
              const question = String(args.question || 'Please choose an option:');
              const options = Array.isArray(args.options)
                ? args.options.map((o) => String(o)).filter(Boolean).slice(0, 6)
                : [];
              const answer = await new Promise<string>((resolve) => {
                const onAbort = () => {
                  pendingAskQuestions.delete(askId);
                  resolve('User cancelled.');
                };
                if (controller.signal.aborted) {
                  resolve('User cancelled.');
                  return;
                }
                controller.signal.addEventListener('abort', onAbort, { once: true });
                pendingAskQuestions.set(askId, {
                  resolve: (ans: string) => {
                    controller.signal.removeEventListener('abort', onAbort);
                    resolve(ans);
                  },
                });
                mainWindow?.webContents.send('vesper:ask:request', {
                  askId,
                  requestId: req.requestId,
                  conversationId: req.conversationId,
                  question,
                  options,
                });
              });
              return {
                result: answer,
                isError: false,
                serverName: BUILTIN_ASK_SERVER,
                rawToolName: info.name,
              };
            }

            if (info.serverName === BUILTIN_VIDEO_SERVER) {
              const vRes = await runBuiltinVideoTool(info.name, args);
              if (postToolHooks.length > 0) void runClaudeToolHooks(postToolHooks, info.name, args, 'PostToolUse');
              return {
                result: vRes.result,
                isError: vRes.isError,
                serverName: BUILTIN_VIDEO_SERVER,
                rawToolName: info.name,
              };
            }

            if (info.serverName === BUILTIN_OFFICE_SERVER) {
              const oRes = await runBuiltinOfficeTool(info.name, args);
              if (postToolHooks.length > 0) void runClaudeToolHooks(postToolHooks, info.name, args, 'PostToolUse');
              return {
                result: oRes.result,
                isError: oRes.isError,
                serverName: BUILTIN_OFFICE_SERVER,
                rawToolName: info.name,
              };
            }

            if (info.serverName === BUILTIN_WEB_SERVER) {
              const webRes = await runBuiltinWebTool(info.name, args);
              if (webRes.citations.length > 0) {
                emit({
                  type: 'citations',
                  requestId: req.requestId,
                  conversationId: req.conversationId,
                  citations: webRes.citations,
                });
              }
              return {
                result: webRes.result,
                isError: webRes.isError,
                serverName: BUILTIN_WEB_SERVER,
                rawToolName: info.name,
              };
            }

            if (info.serverName === BUILTIN_PLAN_SERVER) {
              const goal = String(args.goal || 'Execution Plan').trim();
              const steps = Array.isArray(args.steps) ? args.steps : [];
              const doneCount = steps.filter(
                (s) => s && typeof s === 'object' && (s as { status?: string }).status === 'done'
              ).length;
              return {
                result: `Plan updated (${doneCount}/${steps.length} done): ${goal}`,
                isError: false,
                serverName: 'plan',
                rawToolName: info.name,
              };
            }

            if (info.serverName === BUILTIN_MEMORY_SERVER) {
              const fact = String(args.fact || '').trim();
              if (!fact) {
                return {
                  result: 'Missing fact.',
                  isError: true,
                  serverName: BUILTIN_MEMORY_SERVER,
                  rawToolName: info.name,
                };
              }
              const updated = store.upsertMemory({
                id: uuidv4(),
                content: fact,
                createdAt: Date.now(),
              });
              mainWindow?.webContents.send('vesper:memory:updated', updated);
              return {
                result: `Saved to memory: "${fact}"`,
                isError: false,
                serverName: BUILTIN_MEMORY_SERVER,
                rawToolName: info.name,
              };
            }

            if (info.serverName === BUILTIN_SCREEN_SERVER) {
              if (controller.signal.aborted) {
                return {
                  result: 'Screen control stopped by user.',
                  isError: true,
                  serverName: BUILTIN_SCREEN_SERVER,
                  rawToolName: info.name,
                };
              }
              await showScreenStopHud(`Screen · ${info.name.replace('screen_', '')}`);
              const mutating = info.name !== 'screen_capture';
              if (mutating && !autoApprovedBuiltinServers.has(BUILTIN_SCREEN_SERVER)) {
                const decision = await requestToolApproval(
                  'screen_control',
                  info.name,
                  args,
                  controller.signal
                );
                if (decision === 'deny' || controller.signal.aborted) {
                  return {
                    result: 'Screen control action denied or stopped by user.',
                    isError: true,
                    denied: true,
                    serverName: BUILTIN_SCREEN_SERVER,
                    rawToolName: info.name,
                  };
                }
                if (decision === 'always_server') {
                  autoApprovedBuiltinServers.add(BUILTIN_SCREEN_SERVER);
                }
              }
              const scRes = await runScreenControlTool(info.name, args, controller.signal);
              if (controller.signal.aborted) {
                hideScreenControlOverlays();
              }
              return {
                ...scRes,
                serverName: BUILTIN_SCREEN_SERVER,
                rawToolName: info.name,
              };
            }

            if (info.serverName === BUILTIN_WORKSPACE_SERVER) {
              const mutating = ['write_workspace_file', 'edit_workspace_file', 'run_workspace_command'].includes(
                info.name
              );
              if (mutating && !autoApprovedBuiltinServers.has(BUILTIN_WORKSPACE_SERVER)) {
                const decision = await requestToolApproval(
                  'workspace',
                  info.name,
                  args,
                  controller.signal
                );
                if (decision === 'deny') {
                  return {
                    result: 'Workspace action denied by user.',
                    isError: true,
                    denied: true,
                    serverName: 'workspace',
                    rawToolName: info.name,
                  };
                }
                if (decision === 'always_server') {
                  autoApprovedBuiltinServers.add(BUILTIN_WORKSPACE_SERVER);
                }
              }
              const wsRes = await runWorkspaceTool(activeWorkspace || '', info.name, args);
              if (mutating && !wsRes.isError) {
                mainWindow?.webContents.send('vesper:workspace:changed');
              }
              return {
                ...wsRes,
                serverName: 'workspace',
                rawToolName: info.name,
              };
            }

            const serverCfg = store.getMcpConfigs().find((c) => c.name === info.serverName);
            if (!serverCfg?.autoApprove) {
              const decision = await requestToolApproval(
                info.serverName,
                info.name,
                args,
                controller.signal
              );
              if (decision === 'deny') {
                return {
                  result: 'Tool execution was denied by the user.',
                  isError: true,
                  denied: true,
                  serverName: info.serverName,
                  rawToolName: info.name,
                };
              }
              if (decision === 'always_server') {
                const updated = store
                  .getMcpConfigs()
                  .map((c) => (c.name === info.serverName ? { ...c, autoApprove: true } : c));
                store.setMcpConfigs(updated);
              }
            }

            const callRes = await mcpManager.callTool(info.serverName, info.name, args);
            return {
              ...callRes,
              serverName: info.serverName,
              rawToolName: info.name,
            };
          },
        },
      });

      emit({
        type: 'done',
        requestId: req.requestId,
        conversationId: req.conversationId,
        usage: result.usage,
        thinkingDurationMs: result.thinkingDurationMs,
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        emit({
          type: 'error',
          requestId: req.requestId,
          conversationId: req.conversationId,
          error: err instanceof Error ? err.message : String(err),
        });
      } else {
        emit({
          type: 'done',
          requestId: req.requestId,
          conversationId: req.conversationId,
        });
      }
    } finally {
      activeStreams.delete(req.requestId);
      hideScreenControlOverlays();
    }
  });

  ipcMain.handle('vesper:dialog:pickFolder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: 'Select Workspace Folder for Cowork / Code',
    });
    if (res.canceled || !res.filePaths[0]) return null;
    store.updateSettings({ workspaceFolder: res.filePaths[0] });
    mainWindow.webContents.send('vesper:workspace:changed');
    return res.filePaths[0];
  });

  ipcMain.handle(
    'vesper:chat:generateTitle',
    async (
      _e,
      req: { providerId: ProviderId; model: string; userText: string; assistantText: string }
    ): Promise<string | null> => {
      try {
        const providerEntry = store.getProviderRaw(req.providerId);
        if (!providerEntry) return null;
        const effectivePid =
          providerEntry.config.apiFormat === 'anthropic' ? 'custom-anthropic' : req.providerId;
        const snippetUser = (req.userText || '').trim().slice(0, 400);
        const snippetAssistant = (req.assistantText || '').trim().slice(0, 400);
        if (!snippetUser && !snippetAssistant) return null;

        let out = '';
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12_000);
        try {
          await runProviderStream(effectivePid, {
            apiKey: providerEntry.apiKey,
            baseUrl: providerEntry.config.baseUrl,
            model: req.model,
            messages: [
              {
                id: uuidv4(),
                role: 'user',
                content: `User: ${snippetUser || '(attached media)'}\nAssistant: ${snippetAssistant}`,
                createdAt: Date.now(),
              },
            ],
            systemPrompt:
              'Generate a concise, descriptive 2 to 5 word title for this chat session. Output ONLY the title with no quotes, trailing period, or markdown.',
            thinkingEnabled: false,
            thinkingBudget: 0,
            tools: [],
            signal: controller.signal,
            callbacks: {
              onThinkingDelta: () => {},
              onTextDelta: (d) => {
                out += d;
              },
              onToolCallStart: () => {},
              onToolCallUpdate: () => {},
              executeTool: async () => ({ result: '', isError: true, serverName: '', rawToolName: '' }),
            },
          });
        } finally {
          clearTimeout(timer);
        }
        const cleaned = out
          .replace(/<think>[\s\S]*?<\/think>/gi, '')
          .trim()
          .replace(/^["'`*#\s]+|["'`*.\s]+$/g, '')
          .split('\n')[0]
          ?.trim()
          .slice(0, 60);
        return cleaned || null;
      } catch {
        return null;
      }
    }
  );

  ipcMain.handle('vesper:workspace:snapshot', async (_, folder?: string) => {
    const target = folder ?? store.getSettings().workspaceFolder;
    return getWorkspaceSnapshot(target);
  });

  ipcMain.handle('vesper:workspace:readFile', async (_, relativePath: string, folder?: string) => {
    const target = folder ?? store.getSettings().workspaceFolder;
    if (!target) throw new Error('No workspace folder selected.');
    return readWorkspaceFileRaw(target, relativePath);
  });

  ipcMain.handle('vesper:workspace:gitDiff', async (_, relativePath?: string, folder?: string) => {
    const target = folder ?? store.getSettings().workspaceFolder;
    if (!target) throw new Error('No workspace folder selected.');
    return getWorkspaceGitDiff(target, relativePath);
  });

  ipcMain.handle('vesper:workspace:runCommand', async (_, command: string, folder?: string) => {
    const target = folder ?? store.getSettings().workspaceFolder;
    if (!target) throw new Error('No workspace folder selected.');
    const res = await runWorkspaceShell(target, command);
    mainWindow?.webContents.send('vesper:workspace:changed');
    return res;
  });

  ipcMain.handle('vesper:capture:screen', async (e) => {
    const fromQuick =
      quickEntryWindow && !quickEntryWindow.isDestroyed() && e.sender === quickEntryWindow.webContents;
    if (fromQuick) {
      suppressQuickEntryBlur = true;
      quickEntryWindow?.hide();
      await new Promise((r) => setTimeout(r, 90));
    }
    try {
      const primary = screen.getPrimaryDisplay();
      const { width, height } = primary.size;
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: Math.min(width, 1920), height: Math.min(height, 1080) },
      });
      const src = sources[0];
      if (!src) return null;
      const dataUrl = src.thumbnail.toDataURL();
      const buf = src.thumbnail.toPNG();
      return {
        id: uuidv4(),
        name: `screenshot-${new Date().toISOString().replace(/[:.]/g, '-')}.png`,
        mimeType: 'image/png',
        size: buf.length,
        kind: 'image',
        dataUrl,
      } satisfies Attachment;
    } finally {
      if (fromQuick && quickEntryWindow && !quickEntryWindow.isDestroyed()) {
        lastQuickEntryShowAt = Date.now();
        quickEntryWindow.show();
        quickEntryWindow.focus();
        suppressQuickEntryBlur = false;
      }
    }
  });

  ipcMain.handle('vesper:dialog:pickFiles', async (e) => {
    const owner = BrowserWindow.fromWebContents(e.sender) || mainWindow;
    if (!owner) return [];
    const fromQuick = owner === quickEntryWindow;
    if (fromQuick) suppressQuickEntryBlur = true;
    try {
      const res = await dialog.showOpenDialog(owner, {
        properties: ['openFile', 'multiSelections'],
        filters: [
          {
            name: 'Supported Files',
            extensions: [
              'png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'mov', 'webm', 'mkv', 'avi', 'pdf',
              'docx', 'xlsx', 'pptx',
              'txt', 'md', 'json', 'csv', 'ts', 'tsx', 'js', 'jsx',
              'py', 'rs', 'go', 'html', 'css', 'sql', 'yaml', 'yml', 'toml', 'xml', 'log',
            ],
          },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      if (res.canceled) return [];

      const attachments: Attachment[] = [];
      for (const filePath of res.filePaths) {
        const stat = fs.statSync(filePath);
        const ext = path.extname(filePath).toLowerCase();
        const name = path.basename(filePath);
        const imageExts: Record<string, string> = {
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.webp': 'image/webp',
          '.gif': 'image/gif',
        };
        const videoExts: Record<string, string> = {
          '.mp4': 'video/mp4',
          '.mov': 'video/quicktime',
          '.webm': 'video/webm',
          '.mkv': 'video/x-matroska',
          '.avi': 'video/x-msvideo',
        };
        if (imageExts[ext]) {
          const b64 = fs.readFileSync(filePath).toString('base64');
          attachments.push({
            id: uuidv4(),
            name,
            mimeType: imageExts[ext],
            size: stat.size,
            kind: 'image',
            dataUrl: `data:${imageExts[ext]};base64,${b64}`,
          });
        } else if (videoExts[ext]) {
          const maxBytes = 16 * 1024 * 1024;
          const b64 = stat.size <= maxBytes ? fs.readFileSync(filePath).toString('base64') : '';
          attachments.push({
            id: uuidv4(),
            name,
            mimeType: videoExts[ext],
            size: stat.size,
            kind: 'video',
            dataUrl: b64 ? `data:${videoExts[ext]};base64,${b64}` : undefined,
            filePath,
            processingStatus: 'Processing…',
          });
        } else if (ext === '.pdf') {
          const textContent = extractPdfText(fs.readFileSync(filePath));
          attachments.push({
            id: uuidv4(),
            name,
            mimeType: 'application/pdf',
            size: stat.size,
            kind: 'text',
            textContent,
          });
        } else if (ext === '.docx' || ext === '.xlsx' || ext === '.pptx') {
          const textContent = extractOfficeText(filePath);
          attachments.push({
            id: uuidv4(),
            name,
            mimeType:
              ext === '.docx'
                ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                : ext === '.xlsx'
                  ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                  : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            size: stat.size,
            kind: 'text',
            textContent,
          });
        } else {
          const textContent = fs.readFileSync(filePath, 'utf-8').slice(0, 200_000);
          attachments.push({
            id: uuidv4(),
            name,
            mimeType: 'text/plain',
            size: stat.size,
            kind: 'text',
            textContent,
          });
        }
      }
      return attachments;
    } finally {
      if (fromQuick && quickEntryWindow && !quickEntryWindow.isDestroyed()) {
        lastQuickEntryShowAt = Date.now();
        quickEntryWindow.show();
        quickEntryWindow.focus();
        suppressQuickEntryBlur = false;
      }
    }
  });

  ipcMain.handle('vesper:video:extractFrames', async (_e, filePath: string) => {
    if (!filePath || typeof filePath !== 'string') return { frames: [], durationSec: 0 };
    return extractVideoKeyframesWin(filePath);
  });

  ipcMain.handle('vesper:shell:openExternal', async (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('vesper:file:saveCopy', async (e, sourcePath: string) => {
    if (!sourcePath || !fs.existsSync(sourcePath)) return null;
    const owner = BrowserWindow.fromWebContents(e.sender) || mainWindow;
    if (!owner) return null;
    const res = await dialog.showSaveDialog(owner, {
      defaultPath: path.basename(sourcePath),
    });
    if (res.canceled || !res.filePath) return null;
    fs.copyFileSync(sourcePath, res.filePath);
    return res.filePath;
  });

  ipcMain.handle('vesper:file:reveal', (_e, targetPath: string) => {
    if (targetPath && fs.existsSync(targetPath)) {
      shell.showItemInFolder(targetPath);
    }
  });

  ipcMain.handle('vesper:file:openPath', async (_e, targetPath: string) => {
    if (targetPath && fs.existsSync(targetPath)) {
      await shell.openPath(targetPath);
    }
  });

  ipcMain.handle('vesper:claude:listPlugins', () => {
    return discoverClaudePlugins(store.getSettings().workspaceFolder).map((p) => ({
      id: p.id,
      name: p.name,
      version: p.version,
      description: p.description,
      rootDir: p.rootDir,
      commandsCount: p.commands.length,
      skillsCount: p.skills.length,
      mcpCount: p.mcpServers.length,
    }));
  });

  ipcMain.handle('vesper:claude:slashCommands', () => {
    return listClaudeSlashCommands(store.getSettings().workspaceFolder);
  });

  ipcMain.handle('vesper:claude:installPluginFolder', async (e) => {
    const owner = BrowserWindow.fromWebContents(e.sender) || mainWindow;
    if (!owner) return null;
    const res = await dialog.showOpenDialog(owner, {
      title: 'Select Claude Plugin Folder',
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const srcDir = res.filePaths[0];
    const destRoot = path.resolve(app.getPath('userData'), 'claude-plugins');
    const rawName = path.basename(srcDir);
    const pluginName =
      rawName && rawName !== '.' && rawName !== '..' && /^[A-Za-z0-9._ -]+$/.test(rawName)
        ? rawName
        : `plugin-${Date.now()}`;
    const destDir = path.resolve(destRoot, pluginName);
    if (destDir === destRoot || !destDir.startsWith(destRoot + path.sep)) {
      throw new Error('Invalid plugin folder name.');
    }
    const srcReal = fs.realpathSync(srcDir);
    if (destDir === srcReal || destDir.startsWith(srcReal + path.sep) || srcReal.startsWith(destDir + path.sep)) {
      throw new Error('Cannot install a plugin folder into itself or a parent/child of itself.');
    }
    fs.mkdirSync(destRoot, { recursive: true });
    fs.cpSync(srcReal, destDir, { recursive: true, force: true });

    const existingMcps = store.getMcpConfigs();
    const existingNames = new Set(existingMcps.map((c) => c.name));
    const discovered = discoverClaudeMcpConfigs(store.getSettings().workspaceFolder).filter(
      (c) => !existingNames.has(c.name)
    );
    if (discovered.length) {
      const merged = store.setMcpConfigs([...existingMcps, ...discovered]);
      void mcpManager.connectAllEnabled(merged);
    }
    return discoverClaudePlugins(store.getSettings().workspaceFolder);
  });

  ipcMain.handle('vesper:claude:discoverOnlinePlugins', async () => {
    return discoverOnlineClaudePlugins();
  });

  ipcMain.handle(
    'vesper:claude:installFromGithub',
    async (_e, payload: { repo: string; subPath?: string; pluginId?: string }) => {
      if (!payload || typeof payload.repo !== 'string' || !payload.repo.trim()) {
        return { ok: false, error: 'Enter a valid GitHub repo (e.g. owner/repo).' };
      }
      if (payload.subPath !== undefined && typeof payload.subPath !== 'string') {
        return { ok: false, error: 'Invalid plugin subpath.' };
      }
      let res = await installClaudePluginFromGithub(payload.repo, payload.subPath);
      const fallbackCfg =
        typeof payload.pluginId === 'string' ? getFallbackMcpForPlugin(payload.pluginId) : null;
      if (!res.ok && fallbackCfg) {
        res = { ok: true };
      }
      if (!res.ok) return res;

      const ghToken = store.getGitHubToken();
      const existingMcps = store.getMcpConfigs();
      const existingNames = new Set(existingMcps.map((c) => c.name));
      const discovered = discoverClaudeMcpConfigs(store.getSettings().workspaceFolder).filter(
        (c) => !existingNames.has(c.name)
      );
      if (fallbackCfg && !existingNames.has(fallbackCfg.name) && !discovered.some((d) => d.name === fallbackCfg.name)) {
        discovered.push(fallbackCfg);
      }

      // Auto-fill known tokens (GitHub OAuth token, process.env)
      const autoFilled = discovered.map((cfg) => {
        if (!cfg.env) return cfg;
        const nextEnv = { ...cfg.env };
        for (const [k, v] of Object.entries(nextEnv)) {
          const varName = /\$\{([A-Z0-9_]+)\}/.exec(v)?.[1] || k;
          if ((varName === 'GITHUB_PERSONAL_ACCESS_TOKEN' || varName === 'GITHUB_TOKEN') && ghToken) {
            nextEnv[k] = ghToken;
          } else if (process.env[varName]) {
            nextEnv[k] = process.env[varName]!;
          }
        }
        return { ...cfg, env: nextEnv };
      });

      const needsEnvVars = extractRequiredEnvVars(autoFilled);
      if (autoFilled.length) {
        const merged = store.setMcpConfigs([...existingMcps, ...autoFilled]);
        if (needsEnvVars.length === 0) {
          void mcpManager.connectAllEnabled(merged);
        }
      }
      return {
        ...res,
        needsEnvVars,
        serverNames: autoFilled.map((c) => c.name),
      };
    }
  );

  ipcMain.handle(
    'vesper:claude:savePluginEnv',
    (_e, payload: { serverNames: string[]; envValues: Record<string, string> }) => {
      const targetSet = new Set(
        Array.isArray(payload?.serverNames)
          ? payload.serverNames.filter((n): n is string => typeof n === 'string')
          : []
      );
      const rawEnvValues: Record<string, string> = {};
      if (payload?.envValues && typeof payload.envValues === 'object') {
        for (const [k, v] of Object.entries(payload.envValues)) {
          if (k === '__proto__' || k === 'prototype' || k === 'constructor') continue;
          if (typeof v === 'string' && v.trim()) rawEnvValues[k] = v.trim();
        }
      }
      const applySub = (s: string) =>
        s.replace(/\$\{([A-Z0-9_]+)\}/g, (full, name) =>
          Object.prototype.hasOwnProperty.call(rawEnvValues, name) ? rawEnvValues[name] : full
        );

      const updated = store.getMcpConfigs().map((cfg) => {
        if (!targetSet.has(cfg.name)) return cfg;
        const nextEnv: Record<string, string> = { ...(cfg.env || {}) };
        for (const [k, v] of Object.entries(rawEnvValues)) {
          if (k === '__proto__' || k === 'prototype' || k === 'constructor') continue;
          nextEnv[k] = v;
        }
        for (const [k, v] of Object.entries(nextEnv)) {
          nextEnv[k] = applySub(v);
        }
        const nextHeaders = cfg.headers
          ? Object.fromEntries(Object.entries(cfg.headers).map(([k, v]) => [k, applySub(v)]))
          : undefined;
        return {
          ...cfg,
          env: nextEnv,
          ...(nextHeaders ? { headers: nextHeaders } : {}),
          enabled: true,
        };
      });
      store.setMcpConfigs(updated);
      void mcpManager.connectAllEnabled(updated);
      return true;
    }
  );

  const parseStrictSemver = (value: string): [number, number, number] | null => {
    const match = /^v?(\d+)\.(\d+)\.(\d+)$/i.exec(String(value || '').trim());
    if (!match) return null;
    return [parseInt(match[1], 10), parseInt(match[2], 10), parseInt(match[3], 10)];
  };

  const compareSemver = (a: string, b: string): number => {
    const pa = parseStrictSemver(a);
    const pb = parseStrictSemver(b);
    if (!pa || !pb) return 0;
    for (let i = 0; i < 3; i++) {
      const diff = pa[i] - pb[i];
      if (diff !== 0) return diff > 0 ? 1 : -1;
    }
    return 0;
  };

  ipcMain.handle('vesper:app:checkUpdate', async () => {
    const currentVersion = app.getVersion();
    if (isSmokeTest) {
      return { currentVersion, hasUpdate: false };
    }
    try {
      const res = await fetch(
        'https://api.github.com/repos/ZStudio-lab/Vesper/releases?per_page=100',
        {
          headers: {
            'User-Agent': 'Vesper-Desktop',
            Accept: 'application/vnd.github+json',
          },
          signal: AbortSignal.timeout(15000),
        }
      );
      if (!res.ok) {
        return {
          currentVersion,
          hasUpdate: false,
          error: `Update check failed (${res.status})`,
        };
      }
      const releases = (await res.json()) as Array<{
        tag_name?: string;
        draft?: boolean;
        prerelease?: boolean;
        html_url?: string;
        assets?: Array<{
          name?: string;
          browser_download_url?: string;
          digest?: string | null;
        }>;
      }>;
      const desktopReleases = (Array.isArray(releases) ? releases : [])
        .filter((rel) => {
          if (!rel || rel.draft || rel.prerelease) return false;
          const tag = String(rel.tag_name || '');
          if (/^cli-/i.test(tag)) return false;
          return parseStrictSemver(tag) !== null;
        })
        .sort((a, b) => compareSemver(String(b.tag_name || ''), String(a.tag_name || '')));
      const latest = desktopReleases[0];
      if (!latest) {
        return { currentVersion, hasUpdate: false, error: 'No desktop release found.' };
      }
      const latestVersion = String(latest.tag_name || '').replace(/^v/i, '');
      if (compareSemver(latestVersion, currentVersion) <= 0) {
        return { currentVersion, latestVersion, hasUpdate: false };
      }
      const exeAssets = (latest.assets || []).filter((a) =>
        /\.exe$/i.test(String(a.name || ''))
      );
      const exeAsset =
        exeAssets.find((a) => /^vesper\.setup\./i.test(String(a.name || ''))) ||
        exeAssets.find((a) => /setup/i.test(String(a.name || ''))) ||
        exeAssets[0];
      return {
        currentVersion,
        latestVersion,
        hasUpdate: true,
        releaseUrl: latest.html_url,
        downloadUrl: exeAsset?.browser_download_url,
      };
    } catch (err) {
      return {
        currentVersion,
        hasUpdate: false,
        error: err instanceof Error ? err.message : 'Update check failed.',
      };
    }
  });

  ipcMain.handle('vesper:app:installUpdate', async (_e, downloadUrl: string) => {
    if (!downloadUrl || !/^https:\/\/github\.com\/ZStudio-lab\/Vesper\//i.test(downloadUrl)) {
      return { ok: false, error: 'Invalid update URL.' };
    }
    try {
      const res = await fetch(downloadUrl, { headers: { 'User-Agent': 'Vesper-Desktop' }, redirect: 'follow' });
      if (!res.ok || !res.body) return { ok: false, error: `Download failed (${res.status})` };
      const dest = path.join(os.tmpdir(), `Vesper-Setup-${Date.now()}.exe`);
      const { Readable } = await import('node:stream');
      const { pipeline } = await import('node:stream/promises');
      await pipeline(
        Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream),
        fs.createWriteStream(dest)
      );
      const notOpenedReason = await shell.openPath(dest);
      if (notOpenedReason) {
        try {
          fs.rmSync(dest, { force: true });
        } catch {
          // ignore cleanup failure
        }
        return { ok: false, error: `Could not launch installer: ${notOpenedReason}` };
      }
      setTimeout(() => {
        isQuitting = true;
        app.quit();
      }, 600);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('vesper:claude:removePlugin', (_e, rootDir: string) => {
    if (typeof rootDir !== 'string' || !rootDir.trim()) return false;
    const vesperPluginsDir = path.resolve(app.getPath('userData'), 'claude-plugins');
    const resolved = path.resolve(rootDir);
    if (resolved === vesperPluginsDir || !resolved.startsWith(vesperPluginsDir + path.sep)) {
      return false;
    }
    try {
      const realRoot = fs.realpathSync(vesperPluginsDir);
      const realTarget = fs.realpathSync(resolved);
      if (realTarget === realRoot || !realTarget.startsWith(realRoot + path.sep)) {
        return false;
      }
      if (!fs.existsSync(realTarget)) return false;
      fs.rmSync(realTarget, { recursive: true, force: true });
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('vesper:auth:githubOAuth', async () => {
    const res = await runGitHubLoopbackOAuth();
    store.setGitHubToken(res.accessToken);
    return res.user;
  });

  ipcMain.handle('vesper:auth:githubSession', async () => {
    const token = store.getGitHubToken();
    if (!token) return null;
    try {
      return await fetchGitHubUser(token);
    } catch {
      return null;
    }
  });

  ipcMain.handle('vesper:auth:githubSignOut', () => {
    store.setGitHubToken(null);
  });

  let githubSyncInFlight: Promise<{
    conversations: Conversation[];
    projects: Project[];
    memories: MemoryItem[];
    tasks: ScheduledTask[];
    providers?: ProviderConfig[];
    settings: AppSettings;
    syncError?: string;
  }> | null = null;

  ipcMain.handle('vesper:auth:githubSync', async () => {
    if (githubSyncInFlight) return githubSyncInFlight;
    githubSyncInFlight = (async () => {
      const token = store.getGitHubToken();
      if (!token) throw new Error('Not signed in with GitHub.');
      const settings = store.getSettings();
      try {
        const merged = await syncWithGitHubGist(token, {
          conversations: store.getConversations(),
          projects: store.getProjects(),
          memories: store.getMemories(),
          tasks: store.getTasks(),
          deletedConversationIds: store.getDeletedConversationIds(),
          providers: store.getProvidersRaw(),
          apiKeys: store.getAllApiKeys(),
          syncApiKeys: settings.syncApiKeys !== false,
          preferences: {
            userName: settings.userName,
            callYou: settings.callYou,
            personalizedGreetings: settings.personalizedGreetings,
            workRole: settings.workRole,
            globalInstructions: settings.globalInstructions,
            language: settings.language,
            languageMode: settings.languageMode,
            theme: settings.theme,
            fontSize: settings.fontSize,
            defaultProviderId: settings.defaultProviderId,
            defaultModel: settings.defaultModel,
            defaultEffort: settings.defaultEffort,
            defaultStyleId: settings.defaultStyleId,
            memoryEnabled: settings.memoryEnabled,
          },
        });
        if (merged.deletedConversationIds?.length) {
          store.mergeDeletedConversationIds(merged.deletedConversationIds);
        }
        for (const c of merged.conversations) store.upsertConversation(c);
        for (const p of merged.projects) store.upsertProject(p);
        for (const m of merged.memories) store.upsertMemory(m);
        for (const t of merged.tasks) store.upsertTask(t);
        if (merged.providers?.length && settings.syncApiKeys !== false) store.mergeProvidersRaw(merged.providers);
        if (merged.mergedApiKeys && settings.syncApiKeys !== false) store.mergeApiKeys(merged.mergedApiKeys);
        const updatedSettings = store.updateSettings({ lastSyncAt: Date.now() });
        return {
          conversations: store.getConversations(),
          projects: store.getProjects(),
          memories: store.getMemories(),
          tasks: store.getTasks(),
          providers: store.getProviders(),
          settings: updatedSettings,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('GitHub Gist sync paused:', msg);
        return {
          conversations: store.getConversations(),
          projects: store.getProjects(),
          memories: store.getMemories(),
          tasks: store.getTasks(),
          settings,
          syncError: msg,
        };
      } finally {
        githubSyncInFlight = null;
      }
    })();
    return githubSyncInFlight;
  });

  ipcMain.on('vesper:window:control', (_e, action: 'minimize' | 'maximize' | 'close' | 'quit') => {
    if (action === 'quit') {
      isQuitting = true;
      app.quit();
      return;
    }
    if (!mainWindow) return;
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'close') {
      mainWindow.close();
    }
  });

  ipcMain.handle('vesper:window:isMaximized', () => mainWindow?.isMaximized() ?? false);

  ipcMain.on('vesper:window:setMode', (_e, mode: 'auth' | 'main') => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mode === 'auth') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      mainWindow.setMinimumSize(420, 460);
      mainWindow.setSize(480, 520);
      mainWindow.center();
    } else {
      mainWindow.setMinimumSize(880, 600);
      const [w, h] = mainWindow.getSize();
      if (w < 880 || h < 600) {
        mainWindow.setSize(1280, 840);
        mainWindow.center();
      }
    }
  });

  ipcMain.on('vesper:quickEntry:submit', (_e, rawPayload: QuickEntryPayload | string) => {
    const payload: QuickEntryPayload =
      typeof rawPayload === 'string' ? { prompt: rawPayload } : rawPayload;
    quickEntryWindow?.hide();
    const deliver = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('vesper:quickEntry:prompt', payload);
    };
    if (!mainWindow || mainWindow.isDestroyed()) {
      createMainWindow();
      mainWindow?.webContents.once('did-finish-load', () => {
        setTimeout(deliver, 120);
      });
    } else if (mainWindow.webContents.isLoading()) {
      mainWindow.webContents.once('did-finish-load', () => {
        setTimeout(deliver, 120);
      });
    } else {
      deliver();
    }
  });

  ipcMain.on('vesper:quickEntry:close', () => {
    quickEntryWindow?.hide();
  });

  ipcMain.on('vesper:quickEntry:resize', (_e, height: number) => {
    if (!quickEntryWindow || quickEntryWindow.isDestroyed()) return;
    const clamped = Math.max(72, Math.min(340, Math.round(height)));
    quickEntryWindow.setSize(640, clamped);
  });

  ipcMain.handle('vesper:audio:prepare', async () => {
    // Kick off Whisper.cpp download/server start as soon as dictation begins.
    await warmupWhisperServer(true);
  });

  ipcMain.handle('vesper:audio:transcribe', async (_e, wavBase64: string, language?: string, finalPass?: boolean) => {
    const cleanB64 = String(wavBase64 || '').trim();
    if (!cleanB64) {
      return { text: '', engine: 'none', error: 'Empty audio recording.' };
    }
    const audioBuf = Buffer.from(cleanB64, 'base64');
    if (audioBuf.length < 1000) {
      return { text: '', engine: 'none', error: 'Recording too short.' };
    }
    const fetchAudioApi = async (url: string, init: RequestInit, timeoutMs = 20_000) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(url, { ...init, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    };

    const transcribeWithGroq = async (): Promise<{ text: string; engine: string } | null> => {
      const groqEntry = store.getProviderRaw('groq');
      if (!groqEntry?.config.enabled || !groqEntry.apiKey) return null;
      if (Date.now() < groqTranscribeBackoffUntil) return null;
      try {
        const form = new FormData();
        form.append('file', new Blob([audioBuf], { type: 'audio/wav' }), 'dictation.wav');
        form.append('model', 'whisper-large-v3-turbo');
        form.append('response_format', 'json');
        if (language && language !== 'auto') form.append('language', language);
        const base = groqEntry.config.baseUrl.replace(/\/+$/, '');
        const res = await fetchAudioApi(
          `${base}/audio/transcriptions`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${groqEntry.apiKey}` },
            body: form,
          },
          finalPass ? 20_000 : 6_000
        );
        if (!res.ok) {
          // Pause Groq attempts briefly so outage/rate-limit doesn't add latency
          // to every live partial before falling back to local Whisper.
          if (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500) {
            groqTranscribeBackoffUntil = Date.now() + 20_000;
          }
          return null;
        }
        const data = (await res.json()) as { text?: string };
        groqTranscribeBackoffUntil = 0;
        return { text: String(data.text || '').trim(), engine: 'Groq Whisper' };
      } catch {
        groqTranscribeBackoffUntil = Date.now() + 20_000;
        return null;
      }
    };

    // 0. Groq hosted Whisper when the Groq provider is enabled: fast (~0.3-0.5s)
    // live partials with strong accuracy; falls back to local Whisper offline.
    const groqResult = await transcribeWithGroq();
    if (groqResult !== null) {
      if (groqResult.text || !finalPass) return groqResult;
    }

    // 1. Local Whisper.cpp (ggml-tiny) on Desktop — authoritative when available.
    // Live partial passes stay local-only for speed; the final pass may fall
    // back to cloud/Windows engines if local Whisper returns no text.
    const whisperLocal = await transcribeWithWhisperCpp(audioBuf, language || 'auto');
    if (process.env.VESPER_AUDIO_DEBUG_LOG) {
      try {
        fs.appendFileSync(
          process.env.VESPER_AUDIO_DEBUG_LOG,
          `${new Date().toISOString()} main:transcribe-handler ${JSON.stringify({ bytes: audioBuf.length, language, finalPass, whisperLocal })}\n`
        );
      } catch {
        // ignore debug log failure
      }
    }
    if (whisperLocal !== null) {
      if (whisperLocal.text || !finalPass) return whisperLocal;
    }

    // 1. OpenAI Whisper if configured
    const openaiEntry = store.getProviderRaw('openai');
    if (openaiEntry?.config.enabled && openaiEntry.apiKey) {
      try {
        const form = new FormData();
        form.append('file', new Blob([audioBuf], { type: 'audio/wav' }), 'dictation.wav');
        form.append('model', 'whisper-1');
        const base = openaiEntry.config.baseUrl.replace(/\/+$/, '');
        const res = await fetchAudioApi(`${base}/audio/transcriptions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${openaiEntry.apiKey}` },
          body: form,
        });
        if (res.ok) {
          const data = (await res.json()) as { text?: string };
          if (data.text?.trim()) return { text: data.text.trim(), engine: 'OpenAI Whisper' };
        }
      } catch {
        // fallback to next engine
      }
    }

    // 2. Google Gemini native audio transcription if configured
    const geminiEntry = store.getProviderRaw('gemini');
    if (geminiEntry?.config.enabled && geminiEntry.apiKey) {
      try {
        const base = geminiEntry.config.baseUrl.replace(/\/+$/, '');
        const url = `${base}/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          geminiEntry.apiKey
        )}`;
        const res = await fetchAudioApi(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: 'Transcribe the spoken audio verbatim. Output only the transcribed words with punctuation, no extra commentary.',
                  },
                  { inlineData: { mimeType: 'audio/wav', data: cleanB64 } },
                ],
              },
            ],
            generationConfig: { temperature: 0 },
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const transcript = data.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || '')
            .join('')
            .trim();
          if (transcript) return { text: transcript, engine: 'Gemini Audio' };
        }
      } catch {
        // fallback to next engine
      }
    }

    // 3. Groq / Custom OpenAI Whisper endpoint if configured
    const customOpenai = store.getProviderRaw('custom-openai');
    if (
      customOpenai?.config.enabled &&
      customOpenai.apiKey &&
      /groq\.com|openai\.com/i.test(customOpenai.config.baseUrl)
    ) {
      try {
        const form = new FormData();
        form.append('file', new Blob([audioBuf], { type: 'audio/wav' }), 'dictation.wav');
        form.append(
          'model',
          /groq\.com/i.test(customOpenai.config.baseUrl) ? 'whisper-large-v3-turbo' : 'whisper-1'
        );
        const base = customOpenai.config.baseUrl.replace(/\/+$/, '');
        const res = await fetchAudioApi(`${base}/audio/transcriptions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${customOpenai.apiKey}` },
          body: form,
        });
        if (res.ok) {
          const data = (await res.json()) as { text?: string };
          if (data.text?.trim()) return { text: data.text.trim(), engine: 'Whisper API' };
        }
      } catch {
        // fallback to Windows local speech
      }
    }

    // 4. Offline Windows System.Speech.Recognition fallback (works with zero API keys)
    const tmpWav = path.join(os.tmpdir(), `vesper-mic-${Date.now()}.wav`);
    try {
      fs.writeFileSync(tmpWav, audioBuf);
      const psScript = `
        Add-Type -AssemblyName System.Speech
        $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
        $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
        $engine.SetInputToWaveFile("${tmpWav.replace(/\\/g, '\\\\')}")
        $parts = New-Object System.Collections.Generic.List[string]
        while ($true) {
          $res = $engine.Recognize()
          if ($null -eq $res) { break }
          if ($res.Text) { $parts.Add($res.Text) }
        }
        $engine.Dispose()
        ($parts -join " ").Trim()
      `;
      const text = await new Promise<string>((resolve) => {
        execFile(
          'powershell',
          ['-NoProfile', '-NonInteractive', '-Command', psScript],
          { timeout: 15_000 },
          (err, stdout) => {
            if (err) resolve('');
            else resolve((stdout || '').trim());
          }
        );
      });
      if (text) return { text, engine: 'Windows Speech' };
      return {
        text: '',
        engine: 'Windows Speech',
        error: 'Could not detect clear speech. Speak closer to mic or configure an OpenAI/Gemini key for Whisper accuracy.',
      };
    } catch (err) {
      return {
        text: '',
        engine: 'none',
        error: err instanceof Error ? err.message : 'Transcription failed.',
      };
    } finally {
      try {
        if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav);
      } catch {
        // ignore cleanup error
      }
    }
  });
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'vesper-media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

const gotLock = isSmokeTest ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (!mainWindow.isVisible()) mainWindow.show();
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    protocol.handle('vesper-media', (request) => {
      try {
        const u = new URL(request.url);
        const filePath = u.searchParams.get('path') || '';
        if (!filePath || !fs.existsSync(filePath)) {
          return new Response('Not found', { status: 404 });
        }
        const stat = fs.statSync(filePath);
        const ext = path.extname(filePath).toLowerCase();
        const mime = ext === '.webm' ? 'video/webm' : ext === '.gif' ? 'image/gif' : 'video/mp4';
        const range = request.headers.get('range');
        if (range) {
          const m = /bytes=(\d+)-(\d*)/.exec(range);
          if (m) {
            const start = Number(m[1]);
            const end = m[2] ? Math.min(stat.size - 1, Number(m[2])) : stat.size - 1;
            const stream = fs.createReadStream(filePath, { start, end });
            return new Response(stream as unknown as ReadableStream, {
              status: 206,
              headers: {
                'Content-Range': `bytes ${start}-${end}/${stat.size}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': String(end - start + 1),
                'Content-Type': mime,
              },
            });
          }
        }
        const stream = fs.createReadStream(filePath);
        return new Response(stream as unknown as ReadableStream, {
          status: 200,
          headers: {
            'Accept-Ranges': 'bytes',
            'Content-Length': String(stat.size),
            'Content-Type': mime,
          },
        });
      } catch {
        return new Response('Error', { status: 500 });
      }
    });

    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(
        permission === 'media' ||
          permission === 'clipboard-read' ||
          permission === 'notifications'
      );
    });
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
      return (
        permission === 'media' ||
        permission === 'clipboard-read' ||
        permission === 'notifications'
      );
    });

    store = new VesperStore();
    mcpManager = new McpManager((states) => {
      mainWindow?.webContents.send('vesper:mcp:states', states);
    });

    registerIpc();
    createMainWindow();
    if (!isSmokeTest) {
      setupTray();
      void warmupWhisperServer();
      const bootSettings = store.getSettings();
      registerQuickEntryShortcut(bootSettings.quickEntryShortcut);
      applyKeepAwake(Boolean(bootSettings.keepAwake));
      if (bootSettings.zoomLevel && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.setZoomFactor(
          Math.max(0.75, Math.min(1.75, bootSettings.zoomLevel / 100))
        );
      }
      startTaskScheduler();
      const existingMcps = store.getMcpConfigs();
      const existingNames = new Set(existingMcps.map((c) => c.name));
      const claudeMcps = discoverClaudeMcpConfigs(store.getSettings().workspaceFolder).filter(
        (c) => !existingNames.has(c.name)
      );
      const mergedMcps = claudeMcps.length ? [...existingMcps, ...claudeMcps] : existingMcps;
      if (claudeMcps.length) {
        store.setMcpConfigs(mergedMcps);
      }
      void mcpManager.connectAllEnabled(mergedMcps);
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (schedulerTimer) clearInterval(schedulerTimer);
    destroyAiCursorWindow();
    stopWhisperServer();
    globalShortcut.unregisterAll();
    void mcpManager?.disconnectAll();
  });
}
