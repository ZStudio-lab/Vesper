import { app } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { McpToolInfo } from '../../shared/types';
import { transcribeWithWhisperCpp } from './whisperCpp';

export const BUILTIN_VIDEO_SERVER = 'video';

export const VIDEO_EDIT_TOOLS: McpToolInfo[] = [
  {
    serverName: BUILTIN_VIDEO_SERVER,
    name: 'video_analyze',
    description:
      'Inspect a local video file (duration, resolution, fps, audio stream) and optionally detect silent/dead-air segments for exact millisecond editing.',
    inputSchema: {
      type: 'object',
      properties: {
        input_path: { type: 'string', description: 'Absolute path to the video file.' },
        detect_silences: {
          type: 'boolean',
          description: 'If true, detects silent segments (noise < -30dB for >= 0.6s) and returns their timestamps.',
        },
      },
      required: ['input_path'],
    },
  },
  {
    serverName: BUILTIN_VIDEO_SERVER,
    name: 'video_edit',
    description:
      'Edit a video in a single fast FFmpeg pass (GPU-accelerated when available) and output it as a playable Video Artifact. Supports trim, keep_ranges, cut_ranges, auto-silence removal, 9:16/1:1/4:5/16:9 reframing (crop or blur_pad), speed, audio mute/normalize, color grading, fades, text overlay, Whisper auto-captions burn-in, and MP4/WebM/GIF export.',
    inputSchema: {
      type: 'object',
      properties: {
        input_path: { type: 'string', description: 'Absolute path to the source video file.' },
        title: { type: 'string', description: 'Short title for the edited Video Artifact.' },
        start_sec: { type: 'number', description: 'Optional trim start time in seconds.' },
        end_sec: { type: 'number', description: 'Optional trim end time in seconds.' },
        keep_ranges: {
          type: 'array',
          description: 'Keep only these [{start, end}] second ranges and concatenate them.',
          items: {
            type: 'object',
            properties: { start: { type: 'number' }, end: { type: 'number' } },
            required: ['start', 'end'],
          },
        },
        cut_ranges: {
          type: 'array',
          description: 'Remove these [{start, end}] second ranges from the video.',
          items: {
            type: 'object',
            properties: { start: { type: 'number' }, end: { type: 'number' } },
            required: ['start', 'end'],
          },
        },
        remove_silences: {
          type: 'boolean',
          description: 'Automatically detect and remove dead-air/silent pauses.',
        },
        aspect_ratio: {
          type: 'string',
          enum: ['16:9', '9:16', '1:1', '4:5'],
          description: 'Target aspect ratio.',
        },
        reframe_mode: {
          type: 'string',
          enum: ['crop', 'blur_pad'],
          description: 'How to fit the target aspect ratio (center crop or blurred background pad).',
        },
        speed: {
          type: 'number',
          description: 'Playback speed multiplier (0.25 to 4.0).',
        },
        mute: { type: 'boolean', description: 'Mute audio track.' },
        normalize_audio: { type: 'boolean', description: 'Normalize loudness (loudnorm).' },
        color_grade: {
          type: 'string',
          enum: ['cinematic', 'vibrant', 'warm', 'bw'],
          description: 'Optional color preset.',
        },
        fade_in_sec: { type: 'number', description: 'Fade in duration in seconds.' },
        fade_out_sec: { type: 'number', description: 'Fade out duration in seconds.' },
        text_overlay: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            position: { type: 'string', enum: ['top', 'center', 'bottom'] },
          },
          required: ['text'],
        },
        auto_captions: {
          type: 'boolean',
          description: 'Transcribe speech with WhisperCpp and burn captions into the video.',
        },
        output_format: {
          type: 'string',
          enum: ['mp4', 'webm', 'gif'],
          description: 'Output container/format (default: mp4).',
        },
      },
      required: ['input_path'],
    },
  },
];

const FFMPEG_ZIP_URL =
  'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip';

let ffmpegSetupPromise: Promise<string | null> | null = null;
let cachedHwEncoder: string | null = null;

function findExeRecursive(dir: string, name: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.isFile() && e.name.toLowerCase() === name.toLowerCase()) {
      return path.join(dir, e.name);
    }
  }
  for (const e of entries) {
    if (e.isDirectory()) {
      const nested = findExeRecursive(path.join(dir, e.name), name);
      if (nested) return nested;
    }
  }
  return null;
}

export function getFfmpegPathIfPresent(): string | null {
  const binPath = path.join(app.getPath('userData'), 'bin', 'ffmpeg.exe');
  if (fs.existsSync(binPath)) return binPath;
  return null;
}

async function ensureFfmpegReady(): Promise<string> {
  const localBin = path.join(app.getPath('userData'), 'bin', 'ffmpeg.exe');
  if (fs.existsSync(localBin)) return localBin;

  // Check system PATH first
  const onPath = await new Promise<string | null>((resolve) => {
    execFile('where.exe', ['ffmpeg.exe'], { windowsHide: true }, (err, stdout) => {
      if (!err && stdout) {
        const first = stdout.trim().split(/\r?\n/)[0]?.trim();
        if (first && fs.existsSync(first)) return resolve(first);
      }
      resolve(null);
    });
  });
  if (onPath) return onPath;

  if (ffmpegSetupPromise) {
    const p = await ffmpegSetupPromise;
    if (p) return p;
    throw new Error('FFmpeg setup failed.');
  }

  ffmpegSetupPromise = (async () => {
    const binDir = path.join(app.getPath('userData'), 'bin');
    const tmpDir = path.join(app.getPath('userData'), 'tmp-ffmpeg');
    const zipPath = path.join(tmpDir, 'ffmpeg.zip');
    try {
      fs.mkdirSync(binDir, { recursive: true });
      fs.mkdirSync(tmpDir, { recursive: true });
      const res = await fetch(FFMPEG_ZIP_URL, {
        headers: { 'User-Agent': 'Vesper-Desktop' },
        redirect: 'follow',
      });
      if (!res.ok || !res.body) {
        throw new Error(`FFmpeg download failed (${res.status})`);
      }
      const tmpZip = `${zipPath}.part`;
      await pipeline(
        Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream),
        fs.createWriteStream(tmpZip)
      );
      fs.renameSync(tmpZip, zipPath);

      await new Promise<void>((resolve, reject) => {
        const safeZip = zipPath.replace(/'/g, "''");
        const safeOut = tmpDir.replace(/'/g, "''");
        execFile(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `Expand-Archive -Path '${safeZip}' -DestinationPath '${safeOut}' -Force`,
          ],
          { windowsHide: true, timeout: 120_000 },
          (err) => (err ? reject(err) : resolve())
        );
      });

      const found = findExeRecursive(tmpDir, 'ffmpeg.exe');
      if (!found) throw new Error('ffmpeg.exe not found inside archive');
      fs.copyFileSync(found, localBin);
      return localBin;
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup failures
      }
      ffmpegSetupPromise = null;
    }
  })();

  const result = await ffmpegSetupPromise;
  if (!result) throw new Error('Could not prepare FFmpeg.');
  return result;
}

function runFfmpeg(
  ffmpeg: string,
  args: string[],
  timeoutMs = 300_000
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    execFile(
      ffmpeg,
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 20 * 1024 * 1024 },
      (err, stdout, stderr) => {
        resolve({
          stdout: stdout || '',
          stderr: stderr || '',
          code: err && typeof (err as { code?: number }).code === 'number' ? (err as { code: number }).code : err ? 1 : 0,
        });
      }
    );
  });
}

async function probeVideoInfo(
  ffmpeg: string,
  inputPath: string
): Promise<{ durationSec: number; width: number; height: number; hasAudio: boolean }> {
  const { stderr } = await runFfmpeg(ffmpeg, ['-hide_banner', '-i', inputPath], 20_000);
  const durMatch = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(stderr);
  const durationSec = durMatch
    ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
    : 0;
  const resMatch = /Video:.*?,\s*(\d{2,5})x(\d{2,5})/.exec(stderr);
  const width = resMatch ? Number(resMatch[1]) : 1280;
  const height = resMatch ? Number(resMatch[2]) : 720;
  const hasAudio = /Audio:\s*/.test(stderr);
  return { durationSec, width, height, hasAudio };
}

async function detectSilences(
  ffmpeg: string,
  inputPath: string,
  durationSec: number
): Promise<Array<{ start: number; end: number }>> {
  const { stderr } = await runFfmpeg(
    ffmpeg,
    ['-hide_banner', '-i', inputPath, '-af', 'silencedetect=noise=-30dB:d=0.6', '-f', 'null', '-'],
    60_000
  );
  const silences: Array<{ start: number; end: number }> = [];
  let curStart: number | null = null;
  for (const line of stderr.split(/\r?\n/)) {
    const s = /silence_start:\s*([\d.]+)/.exec(line);
    if (s) curStart = Number(s[1]);
    const e = /silence_end:\s*([\d.]+)/.exec(line);
    if (e && curStart !== null) {
      silences.push({ start: curStart, end: Number(e[1]) });
      curStart = null;
    }
  }
  if (curStart !== null && durationSec > curStart) {
    silences.push({ start: curStart, end: durationSec });
  }
  return silences;
}

async function detectBestH264Encoder(ffmpeg: string): Promise<string> {
  if (cachedHwEncoder) return cachedHwEncoder;
  for (const enc of ['h264_nvenc', 'h264_amf', 'h264_qsv']) {
    const res = await runFfmpeg(
      ffmpeg,
      ['-hide_banner', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=0.1', '-c:v', enc, '-f', 'null', '-'],
      8_000
    );
    if (res.code === 0) {
      cachedHwEncoder = enc;
      return enc;
    }
  }
  cachedHwEncoder = 'libx264';
  return 'libx264';
}

function buildAtempoChain(speed: number): string {
  const filters: string[] = [];
  let s = Math.max(0.25, Math.min(4.0, speed));
  while (s > 2.0) {
    filters.push('atempo=2.0');
    s /= 2.0;
  }
  while (s < 0.5) {
    filters.push('atempo=0.5');
    s /= 0.5;
  }
  filters.push(`atempo=${s.toFixed(4)}`);
  return filters.join(',');
}

function invertRanges(
  cuts: Array<{ start: number; end: number }>,
  durationSec: number
): Array<{ start: number; end: number }> {
  const sorted = [...cuts]
    .map((c) => ({ start: Math.max(0, c.start), end: Math.min(durationSec, c.end) }))
    .filter((c) => c.end > c.start)
    .sort((a, b) => a.start - b.start);

  const keeps: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  for (const c of sorted) {
    if (c.start > cursor + 0.05) {
      keeps.push({ start: cursor, end: c.start });
    }
    cursor = Math.max(cursor, c.end);
  }
  if (durationSec > cursor + 0.05) {
    keeps.push({ start: cursor, end: durationSec });
  }
  return keeps;
}

export interface VideoEditArtifactResult {
  outputPath: string;
  title: string;
  durationSec: number;
  sizeBytes: number;
  encoder: string;
  format: string;
}

function resolveVideoInputPath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (fs.existsSync(trimmed)) return trimmed;
  for (const dir of [app.getPath('videos'), app.getPath('downloads'), app.getPath('desktop')]) {
    const candidate = path.join(dir, path.basename(trimmed));
    if (fs.existsSync(candidate)) return candidate;
  }
  return trimmed;
}

function cleanupOldEditedVideos(outDir: string) {
  try {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const f of fs.readdirSync(outDir)) {
      const p = path.join(outDir, f);
      const st = fs.statSync(p);
      if (st.isFile() && st.mtimeMs < cutoff) fs.rmSync(p, { force: true });
    }
  } catch {
    // Ignore cleanup errors
  }
}

export async function runBuiltinVideoTool(
  toolName: string,
  args: Record<string, unknown>
): Promise<{
  result: string;
  isError: boolean;
  artifact?: VideoEditArtifactResult;
}> {
  try {
    const inputPath = resolveVideoInputPath(String(args.input_path || ''));
    if (!inputPath || !fs.existsSync(inputPath)) {
      return { result: `Video file not found: "${inputPath}"`, isError: true };
    }

    const ffmpeg = await ensureFfmpegReady();
    const info = await probeVideoInfo(ffmpeg, inputPath);

    if (toolName === 'video_analyze') {
      const silences = args.detect_silences
        ? await detectSilences(ffmpeg, inputPath, info.durationSec)
        : undefined;
      return {
        result: JSON.stringify(
          {
            inputPath,
            durationSec: Math.round(info.durationSec * 100) / 100,
            resolution: `${info.width}x${info.height}`,
            hasAudio: info.hasAudio,
            ...(silences ? { silences } : {}),
          },
          null,
          2
        ),
        isError: false,
      };
    }

    if (toolName !== 'video_edit') {
      return { result: `Unknown video tool "${toolName}"`, isError: true };
    }

    const outDir = path.join(app.getPath('userData'), 'edited-videos');
    fs.mkdirSync(outDir, { recursive: true });
    cleanupOldEditedVideos(outDir);
    const format = (String(args.output_format || 'mp4').toLowerCase() as 'mp4' | 'webm' | 'gif');
    const outPath = path.join(outDir, `vesper-edit-${Date.now()}.${format}`);
    const title = String(args.title || `Edited ${path.basename(inputPath, path.extname(inputPath))}`);

    const startSec = typeof args.start_sec === 'number' ? Math.max(0, args.start_sec) : undefined;
    const endSec = typeof args.end_sec === 'number' ? Math.min(info.durationSec || 99999, args.end_sec) : undefined;

    let keepRanges = Array.isArray(args.keep_ranges)
      ? (args.keep_ranges as Array<{ start: number; end: number }>).filter((r) => r.end > r.start)
      : undefined;

    const cutRanges = Array.isArray(args.cut_ranges)
      ? (args.cut_ranges as Array<{ start: number; end: number }>)
      : [];

    if (args.remove_silences && info.hasAudio) {
      const silences = await detectSilences(ffmpeg, inputPath, info.durationSec);
      cutRanges.push(...silences);
    }

    if (!keepRanges && cutRanges.length > 0 && info.durationSec > 0) {
      keepRanges = invertRanges(cutRanges, info.durationSec);
    }

    const speed = typeof args.speed === 'number' && args.speed !== 1 ? Math.max(0.25, Math.min(4.0, args.speed)) : 1;
    const mute = Boolean(args.mute) || format === 'gif';
    const normalizeAudio = Boolean(args.normalize_audio) && !mute && info.hasAudio;
    const aspectRatio = typeof args.aspect_ratio === 'string' ? args.aspect_ratio : undefined;
    const reframeMode = args.reframe_mode === 'blur_pad' ? 'blur_pad' : 'crop';
    const colorGrade = typeof args.color_grade === 'string' ? args.color_grade : undefined;
    const fadeInSec = typeof args.fade_in_sec === 'number' && args.fade_in_sec > 0 ? args.fade_in_sec : 0;
    const fadeOutSec = typeof args.fade_out_sec === 'number' && args.fade_out_sec > 0 ? args.fade_out_sec : 0;
    const overlay = args.text_overlay as { text?: string; position?: string } | undefined;
    const autoCaptions = Boolean(args.auto_captions) && info.hasAudio;

    const needsReencode =
      Boolean(keepRanges?.length) ||
      speed !== 1 ||
      normalizeAudio ||
      Boolean(aspectRatio) ||
      Boolean(colorGrade) ||
      fadeInSec > 0 ||
      fadeOutSec > 0 ||
      Boolean(overlay?.text) ||
      autoCaptions ||
      format !== 'mp4';

    // Fast -c copy path for simple trim / mute
    if (!needsReencode) {
      const copyArgs = ['-y'];
      if (startSec !== undefined) copyArgs.push('-ss', String(startSec));
      if (endSec !== undefined) copyArgs.push('-to', String(endSec));
      copyArgs.push('-i', inputPath, '-c:v', 'copy');
      if (mute) copyArgs.push('-an');
      else if (info.hasAudio) copyArgs.push('-c:a', 'copy');
      copyArgs.push('-movflags', '+faststart', outPath);

      const res = await runFfmpeg(ffmpeg, copyArgs);
      if (res.code !== 0 || !fs.existsSync(outPath)) {
        return { result: `FFmpeg copy failed: ${res.stderr.slice(-500)}`, isError: true };
      }
      const outInfo = await probeVideoInfo(ffmpeg, outPath);
      const sizeBytes = fs.statSync(outPath).size;
      return {
        result: `Edited video saved (${Math.round(outInfo.durationSec * 10) / 10}s, ${(sizeBytes / (1024 * 1024)).toFixed(2)} MB, stream-copy).`,
        isError: false,
        artifact: {
          outputPath: outPath,
          title,
          durationSec: outInfo.durationSec,
          sizeBytes,
          encoder: 'stream-copy',
          format,
        },
      };
    }

    // Optional WhisperCpp auto-captions (.srt)
    let srtPath: string | null = null;
    if (autoCaptions) {
      const wavPath = path.join(outDir, `cap-${Date.now()}.wav`);
      await runFfmpeg(ffmpeg, ['-y', '-i', inputPath, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath], 60_000);
      if (fs.existsSync(wavPath)) {
        try {
          const wavBuf = fs.readFileSync(wavPath);
          const transcript = await transcribeWithWhisperCpp(wavBuf);
          const transcriptText = transcript?.text?.trim();
          if (transcriptText) {
            const words = transcriptText.split(/\s+/);
            const dur = Math.max(1, info.durationSec);
            const chunkSize = 6;
            const chunks: string[] = [];
            for (let i = 0; i < words.length; i += chunkSize) {
              chunks.push(words.slice(i, i + chunkSize).join(' '));
            }
            const step = dur / Math.max(1, chunks.length);
            const fmtSrt = (sec: number) => {
              const h = Math.floor(sec / 3600);
              const m = Math.floor((sec % 3600) / 60);
              const s = Math.floor(sec % 60);
              const ms = Math.floor((sec % 1) * 1000);
              return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
            };
            const srtBody = chunks
              .map((line, i) => `${i + 1}\n${fmtSrt(i * step)} --> ${fmtSrt((i + 1) * step)}\n${line}\n`)
              .join('\n');
            srtPath = path.join(outDir, `cap-${Date.now()}.srt`);
            fs.writeFileSync(srtPath, srtBody, 'utf-8');
          }
        } finally {
          try { fs.rmSync(wavPath, { force: true }); } catch { /* ignore */ }
        }
      }
    }

    // Build single-pass filter_complex
    const filterParts: string[] = [];
    let vLabel = '0:v';
    let aLabel = info.hasAudio && !mute ? '0:a' : '';

    if (keepRanges && keepRanges.length > 0) {
      const segV: string[] = [];
      const segA: string[] = [];
      keepRanges.forEach((r, idx) => {
        filterParts.push(`[0:v]trim=start=${r.start}:end=${r.end},setpts=PTS-STARTPTS[v${idx}]`);
        segV.push(`[v${idx}]`);
        if (aLabel) {
          filterParts.push(`[0:a]atrim=start=${r.start}:end=${r.end},asetpts=PTS-STARTPTS[a${idx}]`);
          segA.push(`[a${idx}]`);
        }
      });
      if (aLabel) {
        const pairs = segV.map((v, i) => `${v}${segA[i]}`).join('');
        filterParts.push(`${pairs}concat=n=${keepRanges.length}:v=1:a=1[vc][ac]`);
        vLabel = 'vc';
        aLabel = 'ac';
      } else {
        filterParts.push(`${segV.join('')}concat=n=${keepRanges.length}:v=1:a=0[vc]`);
        vLabel = 'vc';
      }
    }

    const vChain: string[] = [];
    if (speed !== 1) {
      vChain.push(`setpts=${(1 / speed).toFixed(4)}*PTS`);
    }

    if (aspectRatio) {
      const targetDims: Record<string, [number, number]> = {
        '9:16': [1080, 1920],
        '1:1': [1080, 1080],
        '4:5': [1080, 1350],
        '16:9': [1920, 1080],
      };
      const [tw, th] = targetDims[aspectRatio] || [1280, 720];
      if (reframeMode === 'blur_pad') {
        if (vChain.length) {
          filterParts.push(`[${vLabel}]${vChain.join(',')}[vpre]`);
          vLabel = 'vpre';
          vChain.length = 0;
        }
        filterParts.push(
          `[${vLabel}]split=2[bg][fg];` +
          `[bg]scale=${tw}:${th}:force_original_aspect_ratio=increase,crop=${tw}:${th},boxblur=20:5[bgb];` +
          `[fg]scale=${tw}:${th}:force_original_aspect_ratio=decrease[fgf];` +
          `[bgb][fgf]overlay=(W-w)/2:(H-h)/2[vrf]`
        );
        vLabel = 'vrf';
      } else {
        vChain.push(`scale=${tw}:${th}:force_original_aspect_ratio=increase,crop=${tw}:${th}`);
      }
    }

    if (colorGrade === 'cinematic') vChain.push('eq=contrast=1.12:saturation=0.92:brightness=-0.02');
    else if (colorGrade === 'vibrant') vChain.push('eq=contrast=1.08:saturation=1.28');
    else if (colorGrade === 'warm') vChain.push('colorbalance=rs=0.06:gs=0.02:bs=-0.05');
    else if (colorGrade === 'bw') vChain.push('hue=s=0');

    if (fadeInSec > 0) vChain.push(`fade=t=in:st=0:d=${fadeInSec}`);
    if (fadeOutSec > 0 && info.durationSec > fadeOutSec) {
      const st = Math.max(0, info.durationSec - fadeOutSec);
      vChain.push(`fade=t=out:st=${st}:d=${fadeOutSec}`);
    }

    if (overlay?.text) {
      const safeTxt = overlay.text.replace(/[:'\\]/g, '\\$&');
      const yExpr = overlay.position === 'top' ? '40' : overlay.position === 'center' ? '(h-text_h)/2' : 'h-text_h-50';
      vChain.push(
        `drawtext=text='${safeTxt}':fontcolor=white:fontsize=36:box=1:boxcolor=black@0.55:boxborderw=10:x=(w-text_w)/2:y=${yExpr}`
      );
    }

    if (srtPath) {
      const escSrt = srtPath.replace(/\\/g, '/').replace(/:/g, '\\:');
      vChain.push(`subtitles='${escSrt}':force_style='FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2,Alignment=2'`);
    }

    if (vChain.length > 0) {
      filterParts.push(`[${vLabel}]${vChain.join(',')}[vout]`);
      vLabel = 'vout';
    }

    if (aLabel) {
      const aChain: string[] = [];
      if (speed !== 1) aChain.push(buildAtempoChain(speed));
      if (normalizeAudio) aChain.push('loudnorm=I=-16:TP=-1.5:LRA=11');
      if (fadeInSec > 0) aChain.push(`afade=t=in:st=0:d=${fadeInSec}`);
      if (aChain.length > 0) {
        filterParts.push(`[${aLabel}]${aChain.join(',')}[aout]`);
        aLabel = 'aout';
      }
    }

    const encoder = format === 'mp4' ? await detectBestH264Encoder(ffmpeg) : format === 'webm' ? 'libvpx-vp9' : 'gif';
    const ffArgs = ['-y'];
    if (!keepRanges && startSec !== undefined) ffArgs.push('-ss', String(startSec));
    if (!keepRanges && endSec !== undefined) ffArgs.push('-to', String(endSec));
    ffArgs.push('-i', inputPath);

    if (filterParts.length > 0) {
      const mapLabel = (label: string) => (label.startsWith('0:') ? label : `[${label}]`);
      ffArgs.push('-filter_complex', filterParts.join(';'));
      ffArgs.push('-map', mapLabel(vLabel));
      if (aLabel) ffArgs.push('-map', mapLabel(aLabel));
    } else {
      ffArgs.push('-map', '0:v');
      if (aLabel) ffArgs.push('-map', '0:a');
    }

    if (format === 'mp4') {
      ffArgs.push('-c:v', encoder);
      if (encoder === 'libx264') ffArgs.push('-preset', 'veryfast', '-crf', '22');
      else ffArgs.push('-b:v', '4M');
      if (aLabel) ffArgs.push('-c:a', 'aac', '-b:a', '128k');
      else ffArgs.push('-an');
      ffArgs.push('-movflags', '+faststart', '-pix_fmt', 'yuv420p');
    } else if (format === 'webm') {
      ffArgs.push('-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-deadline', 'realtime');
      if (aLabel) ffArgs.push('-c:a', 'libopus');
      else ffArgs.push('-an');
    } else {
      ffArgs.push('-an');
    }

    ffArgs.push(outPath);

    const execRes = await runFfmpeg(ffmpeg, ffArgs);
    if (srtPath) {
      try { fs.rmSync(srtPath, { force: true }); } catch { /* ignore */ }
    }

    if (execRes.code !== 0 || !fs.existsSync(outPath)) {
      return { result: `Video edit failed: ${execRes.stderr.slice(-600)}`, isError: true };
    }

    const outInfo = await probeVideoInfo(ffmpeg, outPath);
    const sizeBytes = fs.statSync(outPath).size;
    return {
      result: `Edited video created (${Math.round(outInfo.durationSec * 10) / 10}s, ${(sizeBytes / (1024 * 1024)).toFixed(2)} MB, encoder: ${encoder}). Path: ${outPath}`,
      isError: false,
      artifact: {
        outputPath: outPath,
        title,
        durationSec: outInfo.durationSec,
        sizeBytes,
        encoder,
        format,
      },
    };
  } catch (err) {
    return {
      result: `Video tool error: ${err instanceof Error ? err.message : String(err)}`,
      isError: true,
    };
  }
}
