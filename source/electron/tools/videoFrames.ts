import { BrowserWindow } from 'electron';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

export interface VideoKeyframeResult {
  frames: string[];
  durationSec: number;
  sampledFrames?: number;
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
};

const PLAYER_HTML = `<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;background:#000">
<script>
window.__extractContactSheets = async function (hw) {
  const createVideoWorker = () => new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    const timer = setTimeout(() => reject(new Error('Video load timeout')), 20000);
    v.onloadeddata = () => { clearTimeout(timer); resolve(v); };
    v.onerror = () => { clearTimeout(timer); reject(new Error('Video decode error')); };
    v.src = '/video';
  });

  // Probe duration & resolution with a primary decoder first, then scale extra workers dynamically
  const primary = await createVideoWorker();
  const duration = Number.isFinite(primary.duration) && primary.duration > 0 ? primary.duration : 0;
  const srcW = primary.videoWidth || 1280;
  const srcH = primary.videoHeight || 720;

  // Target 1 frame/sec up to 45 frames (5 sets of 9 frames). Scale interval dynamically for longer videos.
  const maxFrames = 45;
  const totalFrames = duration > 1 ? Math.min(maxFrames, Math.max(1, Math.round(duration))) : 1;

  const desiredByTask = totalFrames <= 6 ? 1 : totalFrames <= 20 ? 2 : Math.min(4, Math.ceil(totalFrames / 12));
  const cpuLimit = Math.max(1, Math.min(4, Math.floor(((hw && hw.cpuCores) || 4) / 2)));
  const memLimit = hw && hw.freeMemGb < 1.5 ? 1 : hw && hw.freeMemGb < 3 ? 2 : 4;
  const sizeLimit = hw && hw.fileSizeMb > 300 ? 2 : 4;
  const workerCount = Math.max(1, Math.min(desiredByTask, cpuLimit, memLimit, sizeLimit));

  const extraSettled = workerCount > 1
    ? await Promise.allSettled(Array.from({ length: workerCount - 1 }, () => createVideoWorker()))
    : [];
  const workers = [
    primary,
    ...extraSettled.filter((r) => r.status === 'fulfilled').map((r) => r.value),
  ];
  const activeWorkers = workers.slice(0, Math.min(workers.length, totalFrames));

  const cellW = 360;
  const cellH = Math.max(160, Math.min(320, Math.round((cellW / srcW) * srcH)));
  const gap = 4;
  const batchSize = 9;
  const useFastSeek = duration > 15 && typeof primary.fastSeek === 'function';

  const seekTo = (video, t) => new Promise((resolve) => {
    if (Math.abs(video.currentTime - t) <= 0.04) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    }, 2500);
    const onSeeked = () => {
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked);
    if (useFastSeek) {
      video.fastSeek(Math.max(0, t));
    } else {
      video.currentTime = Math.max(0, t);
    }
  });

  // Capture all frames concurrently across activeWorkers
  const captured = new Array(totalFrames);
  let nextIdx = 0;

  await Promise.all(
    activeWorkers.map(async (video) => {
      const c = document.createElement('canvas');
      c.width = cellW;
      c.height = cellH;
      const cctx = c.getContext('2d');
      while (true) {
        const idx = nextIdx++;
        if (idx >= totalFrames) break;
        const t = totalFrames > 1 && duration > 0
          ? Math.max(0, Math.min(duration - 0.05, (duration * idx) / totalFrames))
          : 0;
        await seekTo(video, t);
        if (cctx) {
          cctx.drawImage(video, 0, 0, cellW, cellH);
          const bmp = await createImageBitmap(c);
          captured[idx] = { bmp, t };
        }
      }
    })
  );

  // Clean up video elements
  for (const v of workers) {
    v.removeAttribute('src');
    v.load();
  }

  // Pack into dynamic contact-sheet sets of up to 9 frames each (1x1, 2x1, 2x2, 3x2, 3x3)
  const sheets = [];
  let sampledFrames = 0;

  for (let start = 0; start < totalFrames; start += batchSize) {
    const end = Math.min(totalFrames, start + batchSize);
    const k = end - start;
    const cols = k <= 1 ? 1 : k <= 4 ? 2 : 3;
    const rows = Math.ceil(k / cols);

    const canvas = document.createElement('canvas');
    canvas.width = cols * cellW + (cols + 1) * gap;
    canvas.height = rows * cellH + (rows + 1) * gap;
    const ctx = canvas.getContext('2d');
    if (!ctx) break;

    ctx.fillStyle = '#141413';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 12px Consolas, "Courier New", monospace';
    ctx.textBaseline = 'top';

    for (let j = 0; j < k; j++) {
      const idx = start + j;
      const item = captured[idx];
      if (!item) continue;

      const c = j % cols;
      const r = Math.floor(j / cols);
      const ox = gap + c * (cellW + gap);
      const oy = gap + r * (cellH + gap);

      ctx.drawImage(item.bmp, ox, oy, cellW, cellH);
      item.bmp.close();

      const sec = Math.floor(item.t);
      const mins = Math.floor(sec / 60);
      const secs = String(sec % 60).padStart(2, '0');
      const label = '#' + (idx + 1) + ' ' + mins + ':' + secs;
      const metrics = ctx.measureText(label);
      const bw = Math.ceil(metrics.width) + 10;
      const bh = 17;

      ctx.fillStyle = 'rgba(16, 16, 18, 0.84)';
      ctx.fillRect(ox + 6, oy + 6, bw, bh);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, ox + 11, oy + 8);
      sampledFrames++;
    }

    sheets.push(canvas.toDataURL('image/jpeg', 0.76));
  }

  return {
    durationSec: Math.round(duration * 100) / 100,
    sampledFrames,
    frames: sheets,
  };
};
</script>
</body>
</html>`;

export async function extractVideoKeyframesWin(filePath: string): Promise<VideoKeyframeResult> {
  if (!filePath || !fs.existsSync(filePath)) {
    return { frames: [], durationSec: 0, sampledFrames: 0 };
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return { frames: [], durationSec: 0, sampledFrames: 0 };
  }
  if (!stat.isFile() || stat.size <= 0) {
    return { frames: [], durationSec: 0, sampledFrames: 0 };
  }

  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_BY_EXT[ext] || 'video/mp4';

  const server = http.createServer((req, res) => {
    if (req.url === '/video') {
      const range = req.headers.range;
      if (range) {
        const match = /bytes=(\d+)-(\d*)/.exec(range);
        if (match) {
          const start = Number(match[1]);
          const end = match[2] ? Math.min(stat.size - 1, Number(match[2])) : stat.size - 1;
          if (start >= stat.size || start > end) {
            res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
            res.end();
            return;
          }
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Type': mime,
          });
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
      res.writeHead(200, {
        'Accept-Ranges': 'bytes',
        'Content-Length': stat.size,
        'Content-Type': mime,
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(PLAYER_HTML);
  });

  let win: BrowserWindow | null = null;
  try {
    const port = await new Promise<number>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') resolve(addr.port);
        else reject(new Error('Failed to bind local video server'));
      });
    });

    win = new BrowserWindow({
      show: false,
      width: 640,
      height: 480,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        backgroundThrottling: false,
      },
    });

    const hwBudget = {
      cpuCores: os.cpus().length || 4,
      freeMemGb: Math.round((os.freemem() / (1024 * 1024 * 1024)) * 10) / 10,
      fileSizeMb: Math.round((stat.size / (1024 * 1024)) * 10) / 10,
    };
    await win.loadURL(`http://127.0.0.1:${port}/`);
    const result = (await win.webContents.executeJavaScript(
      `window.__extractContactSheets(${JSON.stringify(hwBudget)})`
    )) as VideoKeyframeResult;

    const frames = Array.isArray(result?.frames)
      ? result.frames.filter((f): f is string => typeof f === 'string' && f.startsWith('data:image/'))
      : [];
    return {
      frames,
      durationSec: typeof result?.durationSec === 'number' ? result.durationSec : 0,
      sampledFrames: typeof result?.sampledFrames === 'number' ? result.sampledFrames : frames.length,
    };
  } catch {
    return { frames: [], durationSec: 0, sampledFrames: 0 };
  } finally {
    if (win && !win.isDestroyed()) {
      win.destroy();
    }
    server.close();
  }
}
