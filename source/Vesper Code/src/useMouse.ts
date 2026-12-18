import { useEffect, useRef } from 'react';
import fs from 'fs';
import { useStdin } from 'ink';

export interface MouseEventInfo {
  /** 0=left, 1=middle, 2=right, 3=release/none, 64=wheel up, 65=wheel down */
  button: number;
  /** 1-based terminal column (SGR 1006 precision) */
  col: number;
  /** 1-based terminal row (SGR 1006 precision) */
  row: number;
  release: boolean;
  isMotion: boolean;
  wheelUp: boolean;
  wheelDown: boolean;
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
}

export interface CellRect {
  /** 0-based cell column from the frame's left edge */
  x: number;
  /** 0-based cell row from the frame's top edge */
  y: number;
  width: number;
  height: number;
}

export const MOUSE_ENABLE_SEQUENCE = '\x1b[?1000h\x1b[?1002h\x1b[?1006h';
export const MOUSE_DISABLE_SEQUENCE = '\x1b[?1006l\x1b[?1002l\x1b[?1000l';

function decodeSgrMouse(b: number, col: number, row: number, final: string): MouseEventInfo {
  const low = b & 3;
  const wheel = (b & 64) !== 0;
  const isMotion = (b & 32) !== 0;
  const release = final === 'm' || (!wheel && !isMotion && low === 3);
  let button: number;
  if (wheel) {
    button = low === 0 ? 64 : low === 1 ? 65 : low === 2 ? 66 : 67;
  } else {
    button = low;
  }
  return {
    button,
    col,
    row,
    release,
    isMotion,
    wheelUp: wheel && low === 0,
    wheelDown: wheel && low === 1,
    shift: (b & 4) !== 0,
    alt: (b & 8) !== 0,
    ctrl: (b & 16) !== 0,
  };
}

/**
 * Incremental SGR (1006) mouse sequence parser. Chunks may split a sequence;
 * non-mouse bytes are ignored so normal keyboard input keeps flowing to Ink.
 */
export function createSgrMouseParser(
  onEvent: (evt: MouseEventInfo) => void
): (chunk: string) => void {
  let buffer = '';
  return (chunk: string) => {
    if (!chunk) return;
    buffer += chunk;
    if (buffer.length > 8192) buffer = buffer.slice(-128);
    while (buffer.length > 0) {
      const start = buffer.indexOf('\x1b[<');
      if (start === -1) {
        // Keep only a suffix that could be the beginning of a mouse sequence.
        let keep = 0;
        for (let k = Math.min(3, buffer.length); k >= 1; k--) {
          if ('\x1b[<'.startsWith(buffer.slice(-k))) {
            keep = k;
            break;
          }
        }
        buffer = keep > 0 ? buffer.slice(-keep) : '';
        return;
      }
      if (start > 0) buffer = buffer.slice(start);
      const match = buffer.match(/^\x1b\[<(\d+);(\d+);(\d+)([Mm])/);
      if (!match) {
        if (buffer.length > 64) {
          buffer = buffer.slice(3);
          continue;
        }
        return;
      }
      buffer = buffer.slice(match[0].length);
      const b = Number(match[1]);
      const col = Number(match[2]);
      const row = Number(match[3]);
      if (!Number.isFinite(b) || !Number.isFinite(col) || !Number.isFinite(row)) continue;
      if (col <= 0 || row <= 0) continue;
      onEvent(decodeSgrMouse(b, col, row, match[4]));
    }
  };
}

/** Absolute cell rectangle of an Ink host node using its computed Yoga layout. */
export function getLayoutRect(node: any): CellRect | null {
  if (!node || !node.yogaNode) return null;
  const width = Math.round(Number(node.yogaNode.getComputedWidth?.() ?? 0));
  const height = Math.round(Number(node.yogaNode.getComputedHeight?.() ?? 0));
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  let x = 0;
  let y = 0;
  let cur: any = node;
  let guard = 0;
  while (cur && guard < 64) {
    guard += 1;
    const yn = cur.yogaNode;
    if (yn) {
      const left = Number(yn.getComputedLeft?.() ?? 0);
      const top = Number(yn.getComputedTop?.() ?? 0);
      if (Number.isFinite(left)) x += left;
      if (Number.isFinite(top)) y += top;
    }
    cur = cur.parentNode || null;
  }
  return { x: Math.round(x), y: Math.round(y), width, height };
}

/** Test a 1-based SGR mouse cell against a 0-based frame rectangle. */
export function rectContainsCell(rect: CellRect, col: number, row: number): boolean {
  const x = col - 1;
  const y = row - 1;
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
}

export function useTerminalMouse(
  enabled: boolean,
  onMouse: (evt: MouseEventInfo) => void,
  options?: { stdout?: NodeJS.WriteStream }
) {
  const onMouseRef = useRef(onMouse);
  onMouseRef.current = onMouse;
  const { internal_eventEmitter } = useStdin() as any;
  const stdout = options?.stdout || process.stdout;
  const stdoutRef = useRef(stdout);
  stdoutRef.current = stdout;

  useEffect(() => {
    if (!enabled) return;
    const stream = stdoutRef.current;
    const writeToTerminal = (seq: string) => {
      try {
        stream.write(seq);
      } catch {}
    };
    const restoreOnExit = () => {
      try {
        const fd = (stream as any)?.fd;
        if (typeof fd === 'number') fs.writeSync(fd, MOUSE_DISABLE_SEQUENCE);
        else stream.write(MOUSE_DISABLE_SEQUENCE);
      } catch {}
    };
    const onSigInt = () => {
      restoreOnExit();
      process.exit(130);
    };
    const onSigTerm = () => {
      restoreOnExit();
      process.exit(143);
    };

    writeToTerminal(MOUSE_ENABLE_SEQUENCE);
    process.on('exit', restoreOnExit);
    process.on('SIGINT', onSigInt);
    process.on('SIGTERM', onSigTerm);

    const parse = createSgrMouseParser((evt) => {
      onMouseRef.current(evt);
    });
    const handleInput = (chunk: unknown) => {
      const text = typeof chunk === 'string' ? chunk : Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk ?? '');
      // Always feed the incremental parser: a mouse report may be split across
      // stdin chunks (for example the ESC[< prefix in one read and the
      // coordinates in the next). Non-mouse bytes are discarded internally.
      parse(text);
    };
    internal_eventEmitter?.on('input', handleInput);

    return () => {
      internal_eventEmitter?.off('input', handleInput);
      process.off('exit', restoreOnExit);
      process.off('SIGINT', onSigInt);
      process.off('SIGTERM', onSigTerm);
      writeToTerminal(MOUSE_DISABLE_SEQUENCE);
    };
  }, [enabled, internal_eventEmitter]);
}
