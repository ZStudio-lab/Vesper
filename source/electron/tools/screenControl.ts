import { BrowserWindow, desktopCapturer, screen } from 'electron';
import { execFile } from 'child_process';
import path from 'path';
import { McpToolInfo } from '../../shared/types';

export const BUILTIN_SCREEN_SERVER = 'screen_control';

export const SCREEN_CONTROL_TOOLS: McpToolInfo[] = [
  {
    serverName: BUILTIN_SCREEN_SERVER,
    name: 'screen_capture',
    description:
      'Capture a coordinatized screenshot (100px grid + (x,y) labels) of the primary Windows display, plus exact screen metrics and the AI cursor position.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    serverName: BUILTIN_SCREEN_SERVER,
    name: 'screen_click',
    description:
      'Move the AI cursor to (x, y) in screenshot coordinates and perform a click without displacing the user cursor.',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number', description: 'X pixel coordinate from screenshot left edge' },
        y: { type: 'number', description: 'Y pixel coordinate from screenshot top edge' },
        button: { type: 'string', enum: ['left', 'right', 'middle'] },
        clicks: { type: 'number', description: '1 for single click, 2 for double click' },
      },
      required: ['x', 'y'],
    },
  },
  {
    serverName: BUILTIN_SCREEN_SERVER,
    name: 'screen_move',
    description: 'Move the separate AI cursor to (x, y) in screenshot coordinates.',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['x', 'y'],
    },
  },
  {
    serverName: BUILTIN_SCREEN_SERVER,
    name: 'screen_drag',
    description: 'Drag using the AI cursor from (startX, startY) to (endX, endY) in screenshot coordinates.',
    inputSchema: {
      type: 'object',
      properties: {
        startX: { type: 'number' },
        startY: { type: 'number' },
        endX: { type: 'number' },
        endY: { type: 'number' },
      },
      required: ['startX', 'startY', 'endX', 'endY'],
    },
  },
  {
    serverName: BUILTIN_SCREEN_SERVER,
    name: 'screen_scroll',
    description: 'Scroll vertically at (x, y) in screenshot coordinates. Negative delta scrolls down, positive scrolls up.',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        delta: { type: 'number', description: 'Scroll clicks (e.g. -3 down, 3 up)' },
      },
      required: ['x', 'y', 'delta'],
    },
  },
  {
    serverName: BUILTIN_SCREEN_SERVER,
    name: 'screen_type',
    description: 'Type literal text into the currently focused window.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
      },
      required: ['text'],
    },
  },
  {
    serverName: BUILTIN_SCREEN_SERVER,
    name: 'screen_key',
    description:
      'Press a key or shortcut such as "enter", "escape", "tab", "ctrl+c", "ctrl+v", "alt+tab", or "win".',
    inputSchema: {
      type: 'object',
      properties: {
        keys: { type: 'string' },
      },
      required: ['keys'],
    },
  },
];

let lastCaptureMeta = {
  shotWidth: 1280,
  shotHeight: 720,
  physicalWidth: 1920,
  physicalHeight: 1080,
  dipWidth: 1280,
  dipHeight: 720,
  dpiScale: 1.5,
};

let aiCursorShotPos: { x: number; y: number } | null = null;
let aiCursorWindow: BrowserWindow | null = null;
let aiCursorReady = false;
let aiStopWindow: BrowserWindow | null = null;
let aiStopReady = false;

const AI_STOP_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
    user-select: none;
    font-family: "Segoe UI", system-ui, sans-serif;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px 6px 12px;
    border-radius: 999px;
    background: rgba(24, 24, 23, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    color: #F4F3EE;
    font-size: 12px;
    font-weight: 500;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: #D97757;
    animation: pulse 1.3s ease-in-out infinite;
    flex-shrink: 0;
  }
  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.8); }
  }
  .label {
    max-width: 155px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .stop {
    border: none;
    outline: none;
    cursor: pointer;
    padding: 4px 11px;
    border-radius: 999px;
    background: #DC2626;
    color: #FFFFFF;
    font-size: 11.5px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    transition: background 120ms ease;
  }
  .stop:hover {
    background: #EF4444;
  }
  .sq {
    width: 7px;
    height: 7px;
    border-radius: 1.5px;
    background: #FFFFFF;
    display: inline-block;
  }
</style>
</head>
<body>
  <div class="pill">
    <span class="dot"></span>
    <span class="label" id="lbl">Controlling screen</span>
    <button class="stop" id="btn" type="button"><span class="sq"></span>Stop</button>
  </div>
  <script>
    document.getElementById('btn').addEventListener('click', () => {
      window.vesper?.stopScreenControl?.();
    });
    window.__setHudStatus = (txt) => {
      document.getElementById('lbl').textContent = txt || 'Controlling screen';
    };
  </script>
</body>
</html>`;

const AI_CURSOR_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: transparent;
    pointer-events: none;
    user-select: none;
  }
  #cursor {
    position: fixed;
    left: 0;
    top: 0;
    transform: translate3d(-100px, -100px, 0);
    transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease;
    opacity: 0;
    will-change: transform;
  }
  #ripple {
    position: fixed;
    left: 0;
    top: 0;
    width: 28px;
    height: 28px;
    margin-left: -14px;
    margin-top: -14px;
    border-radius: 999px;
    border: 2.5px solid #D97757;
    background: rgba(217, 119, 87, 0.2);
    opacity: 0;
    transform: scale(0.4);
    pointer-events: none;
  }
  #ripple.pulse {
    animation: rippleAnim 480ms ease-out forwards;
  }
  @keyframes rippleAnim {
    0% { opacity: 0.95; transform: scale(0.35); }
    100% { opacity: 0; transform: scale(1.8); }
  }
  .tag {
    margin-left: 16px;
    margin-top: -4px;
    padding: 2px 7px;
    border-radius: 999px;
    background: rgba(24, 24, 24, 0.9);
    border: 1px solid rgba(217, 119, 87, 0.75);
    color: #fff;
    font-family: "Segoe UI", system-ui, sans-serif;
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.01em;
    white-space: nowrap;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  }
</style>
</head>
<body>
  <div id="ripple"></div>
  <div id="cursor">
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
      <path d="M4 3L19.5 11.2L12.6 13.4L9.8 20.2L4 3Z" fill="#D97757" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round"/>
    </svg>
    <div class="tag" id="tag">Vesper AI</div>
  </div>
  <script>
    const cursor = document.getElementById('cursor');
    const ripple = document.getElementById('ripple');
    const tag = document.getElementById('tag');
    window.__vesperCursor = {
      move(x, y, doPulse, label) {
        cursor.style.opacity = '1';
        cursor.style.transform = 'translate3d(' + x + 'px, ' + y + 'px, 0)';
        if (label) tag.textContent = label;
        if (doPulse) {
          ripple.style.left = x + 'px';
          ripple.style.top = y + 'px';
          ripple.classList.remove('pulse');
          void ripple.offsetWidth;
          ripple.classList.add('pulse');
        }
      },
      hide() {
        cursor.style.opacity = '0';
      }
    };
  </script>
</body>
</html>`;

async function ensureAiCursorWindow(): Promise<BrowserWindow | null> {
  if (aiCursorWindow && !aiCursorWindow.isDestroyed()) {
    if (!aiCursorWindow.isVisible()) aiCursorWindow.showInactive();
    return aiCursorWindow;
  }
  try {
    const display = screen.getPrimaryDisplay();
    const win = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      transparent: true,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      closable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.setIgnoreMouseEvents(true, { forward: true });
    win.setAlwaysOnTop(true, 'screen-saver');
    aiCursorReady = false;
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(AI_CURSOR_HTML)}`);
    aiCursorReady = true;
    if (!win.isDestroyed()) {
      win.showInactive();
    }
    win.on('closed', () => {
      aiCursorWindow = null;
      aiCursorReady = false;
    });
    aiCursorWindow = win;
    return win;
  } catch {
    return null;
  }
}

async function moveAiCursorOverlay(
  shotX: number,
  shotY: number,
  doPulse: boolean,
  label = 'Vesper AI'
): Promise<void> {
  const clampedX = Math.max(0, Math.min(lastCaptureMeta.shotWidth, shotX));
  const clampedY = Math.max(0, Math.min(lastCaptureMeta.shotHeight, shotY));
  aiCursorShotPos = { x: Math.round(clampedX), y: Math.round(clampedY) };

  const win = await ensureAiCursorWindow();
  if (!win || win.isDestroyed() || !aiCursorReady) return;
  const dipX = Math.round((clampedX / Math.max(1, lastCaptureMeta.shotWidth)) * lastCaptureMeta.dipWidth);
  const dipY = Math.round((clampedY / Math.max(1, lastCaptureMeta.shotHeight)) * lastCaptureMeta.dipHeight);
  const safeLabel = JSON.stringify(label);
  await win.webContents
    .executeJavaScript(`window.__vesperCursor?.move(${dipX}, ${dipY}, ${doPulse ? 'true' : 'false'}, ${safeLabel});`)
    .catch(() => {});
}

export async function showScreenStopHud(statusText = 'Controlling screen'): Promise<void> {
  try {
    const display = screen.getPrimaryDisplay();
    const width = 286;
    const height = 48;
    const x = display.bounds.x + Math.round((display.bounds.width - width) / 2);
    const y = display.bounds.y + 12;

    if (!aiStopWindow || aiStopWindow.isDestroyed()) {
      const win = new BrowserWindow({
        title: 'Vesper Screen Control',
        x,
        y,
        width,
        height,
        transparent: true,
        frame: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        closable: false,
        focusable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        webPreferences: {
          preload: path.join(__dirname, '..', 'preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      aiStopReady = false;
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(AI_STOP_HTML)}`);
      aiStopReady = true;
      win.on('closed', () => {
        aiStopWindow = null;
        aiStopReady = false;
      });
      aiStopWindow = win;
    }

    if (aiStopWindow && !aiStopWindow.isDestroyed()) {
      aiStopWindow.setOpacity(1);
      aiStopWindow.showInactive();
      if (aiStopReady) {
        await aiStopWindow.webContents
          .executeJavaScript(`window.__setHudStatus?.(${JSON.stringify(statusText)});`)
          .catch(() => {});
      }
    }
  } catch {
    // ignore HUD errors
  }
}

export function hideScreenControlOverlays(): void {
  aiCursorShotPos = null;
  if (aiStopWindow && !aiStopWindow.isDestroyed()) {
    aiStopWindow.hide();
  }
  if (aiCursorWindow && !aiCursorWindow.isDestroyed()) {
    aiCursorWindow.webContents.executeJavaScript('window.__vesperCursor?.hide();').catch(() => {});
    aiCursorWindow.hide();
  }
}

export function destroyAiCursorWindow(): void {
  if (aiCursorWindow && !aiCursorWindow.isDestroyed()) {
    aiCursorWindow.destroy();
  }
  aiCursorWindow = null;
  aiCursorReady = false;
  if (aiStopWindow && !aiStopWindow.isDestroyed()) {
    aiStopWindow.destroy();
  }
  aiStopWindow = null;
  aiStopReady = false;
}

function scaleCoord(x: number, y: number): { px: number; py: number } {
  const px = Math.round((x / Math.max(1, lastCaptureMeta.shotWidth)) * lastCaptureMeta.physicalWidth);
  const py = Math.round((y / Math.max(1, lastCaptureMeta.shotHeight)) * lastCaptureMeta.physicalHeight);
  return {
    px: Math.max(0, Math.min(lastCaptureMeta.physicalWidth - 1, px)),
    py: Math.max(0, Math.min(lastCaptureMeta.physicalHeight - 1, py)),
  };
}

function runPs(
  script: string,
  extraEnv?: Record<string, string>,
  signal?: AbortSignal
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Screen control stopped by user.'));
      return;
    }
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      {
        timeout: 15_000,
        maxBuffer: 20 * 1024 * 1024,
        windowsHide: true,
        signal,
        env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(signal?.aborted ? 'Screen control stopped by user.' : stderr?.trim() || err.message));
        } else {
          resolve(stdout.trim());
        }
      }
    );
  });
}

async function coordinatizeImage(
  pngBuffer: Buffer,
  cursorPos: { x: number; y: number } | null
): Promise<Buffer> {
  const b64In = pngBuffer.toString('base64');
  const cx = cursorPos ? cursorPos.x : -1;
  const cy = cursorPos ? cursorPos.y : -1;
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$raw = [Convert]::FromBase64String($env:VESPER_IMG_B64)
$msIn = New-Object System.IO.MemoryStream(,$raw)
$bmp = New-Object System.Drawing.Bitmap($msIn)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

$w = $bmp.Width
$h = $bmp.Height
$gridPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(72, 0, 220, 255), 1)
$font = New-Object System.Drawing.Font("Consolas", 9, [System.Drawing.FontStyle]::Bold)
$bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(175, 16, 16, 18))
$fgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 0, 235, 255))

for ($x = 100; $x -lt $w; $x += 100) {
  $g.DrawLine($gridPen, $x, 0, $x, $h)
  $lbl = "$x"
  $sz = $g.MeasureString($lbl, $font)
  $g.FillRectangle($bgBrush, $x + 2, 2, $sz.Width + 2, $sz.Height)
  $g.DrawString($lbl, $font, $fgBrush, $x + 3, 2)
}

for ($y = 100; $y -lt $h; $y += 100) {
  $g.DrawLine($gridPen, 0, $y, $w, $y)
  $lbl = "$y"
  $sz = $g.MeasureString($lbl, $font)
  $g.FillRectangle($bgBrush, 2, $y + 2, $sz.Width + 2, $sz.Height)
  $g.DrawString($lbl, $font, $fgBrush, 3, $y + 2)
}

for ($x = 200; $x -lt $w; $x += 200) {
  for ($y = 200; $y -lt $h; $y += 200) {
    $pt = "$x,$y"
    $sz = $g.MeasureString($pt, $font)
    $g.FillRectangle($bgBrush, $x + 3, $y + 3, $sz.Width + 2, $sz.Height)
    $g.DrawString($pt, $font, $fgBrush, $x + 4, $y + 3)
  }
}

$cx = ${cx}
$cy = ${cy}
if ($cx -ge 0 -and $cy -ge 0) {
  $cPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(235, 217, 119, 87), 2)
  $g.DrawEllipse($cPen, $cx - 10, $cy - 10, 20, 20)
  $g.DrawLine($cPen, $cx - 14, $cy, $cx + 14, $cy)
  $g.DrawLine($cPen, $cx, $cy - 14, $cx, $cy + 14)
  $cPen.Dispose()
}

$g.Dispose()
$gridPen.Dispose()
$font.Dispose()
$bgBrush.Dispose()
$fgBrush.Dispose()

$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]82)
$msOut = New-Object System.IO.MemoryStream
$bmp.Save($msOut, $codec, $ep)
[Convert]::ToBase64String($msOut.ToArray())
$msOut.Dispose()
$bmp.Dispose()
$msIn.Dispose()
`;
  const outB64 = await runPs(script, { VESPER_IMG_B64: b64In });
  return Buffer.from(outB64, 'base64');
}

async function getAccessibilityTreeSnapshot(
  shotW: number,
  shotH: number,
  physicalW: number,
  physicalH: number
): Promise<{
  foregroundWindow: string;
  elements: Array<{ name: string; type: string; x: number; y: number; w: number; h: number }>;
}> {
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName WindowsBase
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class VesperUIAWin {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
"@
[VesperUIAWin]::SetProcessDPIAware() | Out-Null

$fg = [VesperUIAWin]::GetForegroundWindow()
$fgTitle = ''
$items = @()
if ($fg -ne [IntPtr]::Zero) {
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($fg)
  if ($root -ne $null) {
    $fgTitle = [string]$root.Current.Name
    if ($fgTitle -eq 'Vesper Screen Control') {
      @{ foregroundWindow = ''; elements = @() } | ConvertTo-Json -Compress
      exit 0
    }
    $cond = New-Object System.Windows.Automation.OrCondition(
      [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button),
      [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit),
      [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::CheckBox),
      [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::RadioButton),
      [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::ComboBox),
      [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuItem),
      [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem),
      [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Hyperlink),
      [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::ListItem)
    )
    $found = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
    $scaleX = ${shotW} / [double][Math]::Max(1, ${physicalW})
    $scaleY = ${shotH} / [double][Math]::Max(1, ${physicalH})
    for ($i = 0; $i -lt $found.Count -and $items.Count -lt 45; $i++) {
      $el = $found.Item($i)
      if ($el.Current.IsOffscreen) { continue }
      $rect = $el.Current.BoundingRectangle
      if ($rect.IsEmpty -or $rect.Width -lt 4 -or $rect.Height -lt 4) { continue }
      $cx = [int][Math]::Round(($rect.Left + $rect.Width / 2.0) * $scaleX)
      $cy = [int][Math]::Round(($rect.Top + $rect.Height / 2.0) * $scaleY)
      if ($cx -lt 0 -or $cy -lt 0 -or $cx -gt ${shotW} -or $cy -gt ${shotH}) { continue }
      $name = ([string]$el.Current.Name).Trim()
      if ($name.Length -gt 48) { $name = $name.Substring(0, 48) }
      $ctype = ([string]$el.Current.ControlType.ProgrammaticName).Replace('ControlType.', '')
      if (-not $name -and $ctype -ne 'Edit') { continue }
      $items += @{
        name = $name
        type = $ctype
        x = $cx
        y = $cy
        w = [int][Math]::Round($rect.Width * $scaleX)
        h = [int][Math]::Round($rect.Height * $scaleY)
      }
    }
  }
}
@{ foregroundWindow = $fgTitle; elements = $items } | ConvertTo-Json -Compress -Depth 4
`;
  try {
    const out = await runPs(script);
    if (!out) return { foregroundWindow: '', elements: [] };
    const parsed = JSON.parse(out) as {
      foregroundWindow?: string;
      elements?:
        | Array<{ name: string; type: string; x: number; y: number; w: number; h: number }>
        | { name: string; type: string; x: number; y: number; w: number; h: number };
    };
    const list = Array.isArray(parsed.elements)
      ? parsed.elements
      : parsed.elements
        ? [parsed.elements]
        : [];
    return {
      foregroundWindow: parsed.foregroundWindow || '',
      elements: list,
    };
  } catch {
    return { foregroundWindow: '', elements: [] };
  }
}

const WIN32_MOUSE_PREAMBLE = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName WindowsBase
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class VesperInput {
  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT pt);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr hWnd, ref POINT lpPoint);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static IntPtr MakeLParam(int x, int y) {
    return (IntPtr)(((y & 0xFFFF) << 16) | (x & 0xFFFF));
  }
}
"@
[VesperInput]::SetProcessDPIAware() | Out-Null
`;

function toSendKeysString(combo: string): string {
  const parts = combo.toLowerCase().split('+').map((s) => s.trim()).filter(Boolean);
  let mods = '';
  let key = '';
  for (const p of parts) {
    if (p === 'ctrl' || p === 'control') mods += '^';
    else if (p === 'alt') mods += '%';
    else if (p === 'shift') mods += '+';
    else key = p;
  }
  const map: Record<string, string> = {
    enter: '{ENTER}',
    return: '{ENTER}',
    tab: '{TAB}',
    esc: '{ESC}',
    escape: '{ESC}',
    backspace: '{BACKSPACE}',
    delete: '{DELETE}',
    del: '{DELETE}',
    up: '{UP}',
    down: '{DOWN}',
    left: '{LEFT}',
    right: '{RIGHT}',
    home: '{HOME}',
    end: '{END}',
    pageup: '{PGUP}',
    pagedown: '{PGDN}',
    space: ' ',
  };
  const mapped = map[key] || (key.length === 1 ? key : `{${key.toUpperCase()}}`);
  return `${mods}${mapped}`;
}

export async function runScreenControlTool(
  toolName: string,
  args: Record<string, unknown>,
  signal?: AbortSignal
): Promise<{ result: string; isError: boolean; images?: string[] }> {
  try {
    if (signal?.aborted) {
      hideScreenControlOverlays();
      return { result: 'Screen control stopped by user.', isError: true };
    }
    if (toolName === 'screen_capture') {
      const display = screen.getPrimaryDisplay();
      const physicalW = Math.round(display.bounds.width * display.scaleFactor);
      const physicalH = Math.round(display.bounds.height * display.scaleFactor);
      const targetW = Math.min(1280, physicalW);
      const targetH = Math.max(1, Math.round((targetW / Math.max(1, physicalW)) * physicalH));

      // Temporarily hide AI cursor & stop HUD overlays so they don't occlude underlying UI controls
      const hadOverlay = aiCursorWindow && !aiCursorWindow.isDestroyed();
      const hadStop = aiStopWindow && !aiStopWindow.isDestroyed() && aiStopWindow.isVisible();
      if (hadOverlay) aiCursorWindow!.setOpacity(0);
      if (hadStop) aiStopWindow!.setOpacity(0);
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: targetW, height: targetH },
      });
      if (hadOverlay) aiCursorWindow!.setOpacity(1);
      if (hadStop) aiStopWindow!.setOpacity(1);

      const primary = sources[0];
      if (!primary) {
        return { result: 'No screen source available for capture.', isError: true };
      }
      const size = primary.thumbnail.getSize();
      lastCaptureMeta = {
        shotWidth: size.width,
        shotHeight: size.height,
        physicalWidth: physicalW,
        physicalHeight: physicalH,
        dipWidth: display.bounds.width,
        dipHeight: display.bounds.height,
        dpiScale: display.scaleFactor,
      };

      const pngBuf = primary.thumbnail.toPNG();
      const [finalJpeg, uiaTree] = await Promise.all([
        coordinatizeImage(pngBuf, aiCursorShotPos).catch(() => primary.thumbnail.toJPEG(82)),
        getAccessibilityTreeSnapshot(size.width, size.height, physicalW, physicalH),
      ]);

      const dataUrl = `data:image/jpeg;base64,${finalJpeg.toString('base64')}`;
      const coordPayload = {
        screenshotWidth: size.width,
        screenshotHeight: size.height,
        physicalWidth: physicalW,
        physicalHeight: physicalH,
        dipWidth: display.bounds.width,
        dipHeight: display.bounds.height,
        dpiScale: display.scaleFactor,
        gridSpacingPx: 100,
        aiCursor: aiCursorShotPos,
        foregroundWindow: uiaTree.foregroundWindow,
        elements: uiaTree.elements,
        note: `Screenshot is coordinatized with a 100px grid. Prefer the exact (x, y) centers from 'elements' when clicking controls, or pass (x, y) in screenshot coordinates (0..${size.width}, 0..${size.height}).`,
      };
      return {
        result: JSON.stringify(coordPayload),
        isError: false,
        images: [dataUrl],
      };
    }

    if (toolName === 'screen_move') {
      const sx = Number(args.x || 0);
      const sy = Number(args.y || 0);
      await moveAiCursorOverlay(sx, sy, false, 'Vesper AI');
      return {
        result: `Moved AI cursor to (${Math.round(sx)}, ${Math.round(sy)}) in screenshot coordinates.`,
        isError: false,
      };
    }

    if (toolName === 'screen_click') {
      const sx = Number(args.x || 0);
      const sy = Number(args.y || 0);
      const { px, py } = scaleCoord(sx, sy);
      const rawButton = String(args.button || 'left').toLowerCase().trim();
      const button = rawButton === 'right' || rawButton === 'middle' ? rawButton : 'left';
      const clicks = Number(args.clicks || 1) >= 2 ? 2 : 1;
      await moveAiCursorOverlay(
        sx,
        sy,
        true,
        `AI · ${button === 'right' ? 'Right-click' : clicks === 2 ? 'Double-click' : 'Click'}`
      );
      const methodUsed = await runPs(`
${WIN32_MOUSE_PREAMBLE}
$px = ${px}; $py = ${py}
$btn = '${button}'; $clicks = ${clicks}
$handled = $false

if ($btn -eq 'left' -and $clicks -eq 1) {
  try {
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    $el = [System.Windows.Automation.AutomationElement]::FromPoint([System.Windows.Point]::new($px, $py))
    $cur = $el
    for ($depth = 0; $depth -lt 6 -and $cur -ne $null -and -not $handled; $depth++) {
      try { $cur.SetFocus() } catch {}
      $p = $null
      if ($cur.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) {
        ([System.Windows.Automation.InvokePattern]$p).Invoke()
        $handled = $true
        "uia-invoke"
      } elseif ($cur.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$p)) {
        ([System.Windows.Automation.TogglePattern]$p).Toggle()
        $handled = $true
        "uia-toggle"
      } elseif ($cur.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) {
        ([System.Windows.Automation.SelectionItemPattern]$p).Select()
        $handled = $true
        "uia-select"
      } elseif ($cur.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$p)) {
        $ec = [System.Windows.Automation.ExpandCollapsePattern]$p
        if ($ec.Current.ExpandCollapseState -eq [System.Windows.Automation.ExpandCollapseState]::Expanded) { $ec.Collapse() } else { $ec.Expand() }
        $handled = $true
        "uia-expand"
      } else {
        $cur = $walker.GetParent($cur)
      }
    }
  } catch {}
}

if (-not $handled) {
  $pt = New-Object VesperInput+POINT
  $pt.X = $px; $pt.Y = $py
  $hwnd = [VesperInput]::WindowFromPoint($pt)
  if ($hwnd -ne [IntPtr]::Zero) {
    $root = [VesperInput]::GetAncestor($hwnd, 2)
    if ($root -ne [IntPtr]::Zero) { [VesperInput]::SetForegroundWindow($root) | Out-Null }
    $cpt = New-Object VesperInput+POINT
    $cpt.X = $px; $cpt.Y = $py
    [VesperInput]::ScreenToClient($hwnd, [ref]$cpt) | Out-Null
    $lp = [VesperInput]::MakeLParam($cpt.X, $cpt.Y)
    [VesperInput]::PostMessage($hwnd, 0x0200, [IntPtr]::Zero, $lp) | Out-Null
    if ($btn -eq 'right') {
      [VesperInput]::PostMessage($hwnd, 0x0204, [IntPtr]2, $lp) | Out-Null
      Start-Sleep -Milliseconds 25
      [VesperInput]::PostMessage($hwnd, 0x0205, [IntPtr]::Zero, $lp) | Out-Null
    } elseif ($btn -eq 'middle') {
      [VesperInput]::PostMessage($hwnd, 0x0207, [IntPtr]16, $lp) | Out-Null
      Start-Sleep -Milliseconds 25
      [VesperInput]::PostMessage($hwnd, 0x0208, [IntPtr]::Zero, $lp) | Out-Null
    } else {
      for ($i = 0; $i -lt $clicks; $i++) {
        $msgDown = if ($i -eq 1) { 0x0203 } else { 0x0201 }
        [VesperInput]::PostMessage($hwnd, $msgDown, [IntPtr]1, $lp) | Out-Null
        Start-Sleep -Milliseconds 25
        [VesperInput]::PostMessage($hwnd, 0x0202, [IntPtr]::Zero, $lp) | Out-Null
        if ($i -eq 0 -and $clicks -gt 1) { Start-Sleep -Milliseconds 40 }
      }
    }
    "win32-postmessage"
  } else {
    "no-target"
  }
}
`);
      if (methodUsed === 'no-target') {
        return {
          result: `No clickable UI element or window found at (${Math.round(sx)}, ${Math.round(sy)}). Call screen_capture to inspect updated coordinates.`,
          isError: true,
        };
      }
      return {
        result: `AI cursor clicked ${button} (${clicks}x) at (${Math.round(sx)}, ${Math.round(sy)}) via ${methodUsed || 'cursor-free'} without moving user cursor.`,
        isError: false,
      };
    }

    if (toolName === 'screen_drag') {
      const sx1 = Number(args.startX || 0);
      const sy1 = Number(args.startY || 0);
      const sx2 = Number(args.endX || 0);
      const sy2 = Number(args.endY || 0);
      const start = scaleCoord(sx1, sy1);
      const end = scaleCoord(sx2, sy2);
      await moveAiCursorOverlay(sx1, sy1, true, 'AI · Drag');
      await runPs(`
${WIN32_MOUSE_PREAMBLE}
$pt = New-Object VesperInput+POINT
$pt.X = ${start.px}; $pt.Y = ${start.py}
$hwnd = [VesperInput]::WindowFromPoint($pt)
if ($hwnd -ne [IntPtr]::Zero) {
  $c1 = New-Object VesperInput+POINT; $c1.X = ${start.px}; $c1.Y = ${start.py}
  $c2 = New-Object VesperInput+POINT; $c2.X = ${end.px}; $c2.Y = ${end.py}
  [VesperInput]::ScreenToClient($hwnd, [ref]$c1) | Out-Null
  [VesperInput]::ScreenToClient($hwnd, [ref]$c2) | Out-Null
  $lp1 = [VesperInput]::MakeLParam($c1.X, $c1.Y)
  $lp2 = [VesperInput]::MakeLParam($c2.X, $c2.Y)
  [VesperInput]::PostMessage($hwnd, 0x0201, [IntPtr]1, $lp1) | Out-Null
  Start-Sleep -Milliseconds 45
  [VesperInput]::PostMessage($hwnd, 0x0200, [IntPtr]1, $lp2) | Out-Null
  Start-Sleep -Milliseconds 45
  [VesperInput]::PostMessage($hwnd, 0x0202, [IntPtr]::Zero, $lp2) | Out-Null
}
`);
      await moveAiCursorOverlay(sx2, sy2, false, 'Vesper AI');
      return {
        result: `AI cursor dragged from (${Math.round(sx1)}, ${Math.round(sy1)}) to (${Math.round(sx2)}, ${Math.round(sy2)}) without moving user cursor.`,
        isError: false,
      };
    }

    if (toolName === 'screen_scroll') {
      const sx = Number(args.x || 0);
      const sy = Number(args.y || 0);
      const { px, py } = scaleCoord(sx, sy);
      const wheel = Math.round(Number(args.delta || -3) * 120);
      await moveAiCursorOverlay(sx, sy, true, 'AI · Scroll');
      await runPs(`
${WIN32_MOUSE_PREAMBLE}
$pt = New-Object VesperInput+POINT
$pt.X = ${px}; $pt.Y = ${py}
$hwnd = [VesperInput]::WindowFromPoint($pt)
if ($hwnd -ne [IntPtr]::Zero) {
  $wp = [IntPtr]((${wheel} -band 0xFFFF) -shl 16)
  $lp = [VesperInput]::MakeLParam(${px}, ${py})
  [VesperInput]::PostMessage($hwnd, 0x020A, $wp, $lp) | Out-Null
}
`);
      return {
        result: `AI cursor scrolled (${args.delta}) at (${Math.round(sx)}, ${Math.round(sy)}) without moving user cursor.`,
        isError: false,
      };
    }

    if (toolName === 'screen_type') {
      const text = String(args.text || '');
      const b64 = Buffer.from(text, 'utf8').toString('base64');
      await runPs(`
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$txt = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64}'))
$setDirect = $false
try {
  $focused = [System.Windows.Automation.AutomationElement]::FocusedElement
  if ($focused -ne $null) {
    $vp = $null
    if ($focused.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vp)) {
      $valPat = [System.Windows.Automation.ValuePattern]$vp
      if (-not $valPat.Current.IsReadOnly) {
        $valPat.SetValue($txt)
        $setDirect = $true
      }
    }
  }
} catch {}
if (-not $setDirect) {
  $escaped = $txt -replace '([+^%~(){}\\[\\]])', '{$1}'
  [System.Windows.Forms.SendKeys]::SendWait($escaped)
}
`);
      return { result: `Typed ${text.length} character(s).`, isError: false };
    }

    if (toolName === 'screen_key') {
      const combo = String(args.keys || '').trim();
      const lower = combo.toLowerCase();
      if (lower === 'win' || lower === 'super') {
        await runPs(`
${WIN32_MOUSE_PREAMBLE}
[VesperInput]::keybd_event(0x5B, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 40
[VesperInput]::keybd_event(0x5B, 0, 2, [UIntPtr]::Zero)
`);
      } else if (lower.startsWith('win+') || lower.startsWith('super+')) {
        const sub = lower.split('+')[1]?.trim() || '';
        const vk = sub.length === 1 ? sub.toUpperCase().charCodeAt(0) : 0;
        if (vk > 0) {
          await runPs(`
${WIN32_MOUSE_PREAMBLE}
[VesperInput]::keybd_event(0x5B, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 25
[VesperInput]::keybd_event(${vk}, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 25
[VesperInput]::keybd_event(${vk}, 0, 2, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 25
[VesperInput]::keybd_event(0x5B, 0, 2, [UIntPtr]::Zero)
`);
        }
      } else {
        const sk = toSendKeysString(combo).replace(/'/g, "''");
        await runPs(`
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait('${sk}')
`);
      }
      return { result: `Pressed key "${combo}".`, isError: false };
    }

    return { result: `Unknown screen_control tool: ${toolName}`, isError: true };
  } catch (err) {
    return {
      result: err instanceof Error ? err.message : String(err),
      isError: true,
    };
  }
}
