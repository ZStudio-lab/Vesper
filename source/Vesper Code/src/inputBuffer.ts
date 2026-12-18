export interface InputState {
  text: string;
  cursor: number;
  /** Most recent kill (for Ctrl+Y). */
  killRing: string;
  /** Older kills for Alt+Y cycling. */
  killRingHistory: string[];
  /** Index into killRingHistory for active yank cycle (-1 = none). */
  yankCycleIndex: number;
  /** Range replaced by the last yank/cycle, so Alt+Y can replace it. */
  lastYankRange: { start: number; end: number } | null;
  undoStack: Array<{ text: string; cursor: number }>;
}

export function createInputState(text = ''): InputState {
  return {
    text,
    cursor: text.length,
    killRing: '',
    killRingHistory: [],
    yankCycleIndex: -1,
    lastYankRange: null,
    undoStack: [],
  };
}

function pushUndo(s: InputState): Array<{ text: string; cursor: number }> {
  const next = [...s.undoStack, { text: s.text, cursor: s.cursor }];
  return next.length > 50 ? next.slice(next.length - 50) : next;
}

function pushKill(s: InputState, killed: string): { killRing: string; killRingHistory: string[] } {
  if (!killed) return { killRing: s.killRing, killRingHistory: s.killRingHistory };
  const nextHistory = [killed, ...s.killRingHistory.filter((k) => k !== killed)].slice(0, 30);
  return { killRing: killed, killRingHistory: nextHistory };
}

function clearYankState(s: InputState): Pick<InputState, 'yankCycleIndex' | 'lastYankRange'> {
  return { yankCycleIndex: -1, lastYankRange: null };
}

export function insertTextAtCursor(s: InputState, chunk: string): InputState {
  const nextText = s.text.slice(0, s.cursor) + chunk + s.text.slice(s.cursor);
  return {
    ...s,
    text: nextText,
    cursor: s.cursor + chunk.length,
    undoStack: pushUndo(s),
    ...clearYankState(s),
  };
}

export function backspaceAtCursor(s: InputState): InputState {
  if (s.cursor <= 0) return s;
  const prev = prevCharIndex(s.text, s.cursor);
  const nextText = s.text.slice(0, prev) + s.text.slice(s.cursor);
  return {
    ...s,
    text: nextText,
    cursor: prev,
    undoStack: pushUndo(s),
    ...clearYankState(s),
  };
}

export function deleteForwardAtCursor(s: InputState): InputState {
  if (s.cursor >= s.text.length) return s;
  const next = nextCharIndex(s.text, s.cursor);
  const nextText = s.text.slice(0, s.cursor) + s.text.slice(next);
  return {
    ...s,
    text: nextText,
    cursor: s.cursor,
    undoStack: pushUndo(s),
    ...clearYankState(s),
  };
}

function isWordChar(ch: string): boolean {
  return /[A-Za-z0-9_]/.test(ch);
}

function isPathTokenChar(ch: string): boolean {
  return /[A-Za-z0-9_]/.test(ch);
}

/** Option+Delete style: stop at token/path separators (/, _, ., -, space, etc.). */
export function deleteTokenBefore(s: InputState): InputState {
  let i = s.cursor;
  while (i > 0 && !isPathTokenChar(s.text[i - 1])) i--;
  while (i > 0 && isPathTokenChar(s.text[i - 1])) i--;
  if (i === s.cursor) return s;
  const killed = s.text.slice(i, s.cursor);
  return {
    ...s,
    text: s.text.slice(0, i) + s.text.slice(s.cursor),
    cursor: i,
    ...pushKill(s, killed),
    undoStack: pushUndo(s),
    ...clearYankState(s),
  };
}

export function moveHome(s: InputState): InputState {
  const lineStart = s.cursor > 0 ? s.text.lastIndexOf('\n', s.cursor - 1) + 1 : 0;
  return { ...s, cursor: lineStart };
}

export function moveEnd(s: InputState): InputState {
  const nl = s.text.indexOf('\n', s.cursor);
  return { ...s, cursor: nl === -1 ? s.text.length : nl };
}

export function moveToStart(s: InputState): InputState {
  return { ...s, cursor: 0 };
}

export function moveToEnd(s: InputState): InputState {
  return { ...s, cursor: s.text.length };
}

export function moveLineUp(s: InputState): InputState {
  const cursor = s.cursor;
  const lineStart = cursor > 0 ? s.text.lastIndexOf('\n', cursor - 1) + 1 : 0;
  if (lineStart === 0) return { ...s, cursor: 0 };
  const prevLineEnd = lineStart - 1;
  const prevLineStart = prevLineEnd > 0 ? s.text.lastIndexOf('\n', prevLineEnd - 1) + 1 : 0;
  const col = cursor - lineStart;
  const prevLineLen = prevLineEnd - prevLineStart;
  return { ...s, cursor: prevLineStart + Math.min(col, prevLineLen) };
}

export function moveLineDown(s: InputState): InputState {
  const cursor = s.cursor;
  const nextNl = s.text.indexOf('\n', cursor);
  if (nextNl === -1) return { ...s, cursor: s.text.length };
  const lineStart = cursor > 0 ? s.text.lastIndexOf('\n', cursor - 1) + 1 : 0;
  const col = cursor - lineStart;
  const nextLineStart = nextNl + 1;
  const nextLineEndNl = s.text.indexOf('\n', nextLineStart);
  const nextLineEnd = nextLineEndNl === -1 ? s.text.length : nextLineEndNl;
  return { ...s, cursor: nextLineStart + Math.min(col, nextLineEnd - nextLineStart) };
}

function prevCharIndex(text: string, index: number): number {
  if (index <= 0) return 0;
  const code = text.charCodeAt(index - 1);
  if (code >= 0xdc00 && code <= 0xdfff && index >= 2) {
    const high = text.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) return index - 2;
  }
  return index - 1;
}

function nextCharIndex(text: string, index: number): number {
  if (index >= text.length) return text.length;
  const code = text.charCodeAt(index);
  if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
    const low = text.charCodeAt(index + 1);
    if (low >= 0xdc00 && low <= 0xdfff) return index + 2;
  }
  return index + 1;
}

export function moveLeft(s: InputState): InputState {
  return { ...s, cursor: prevCharIndex(s.text, s.cursor) };
}

export function moveRight(s: InputState): InputState {
  return { ...s, cursor: nextCharIndex(s.text, s.cursor) };
}

export function moveWordLeft(s: InputState): InputState {
  let i = s.cursor;
  while (i > 0 && /\s/.test(s.text[i - 1])) i--;
  while (i > 0 && !/\s/.test(s.text[i - 1])) i--;
  return { ...s, cursor: i };
}

export function moveWordRight(s: InputState): InputState {
  let i = s.cursor;
  while (i < s.text.length && /\s/.test(s.text[i])) i++;
  while (i < s.text.length && !/\s/.test(s.text[i])) i++;
  return { ...s, cursor: i };
}

export function deleteWordBefore(s: InputState): InputState {
  // Ctrl+W: delete back to whitespace.
  let i = s.cursor;
  while (i > 0 && /\s/.test(s.text[i - 1])) i--;
  while (i > 0 && !/\s/.test(s.text[i - 1])) i--;
  if (i === s.cursor) return s;
  const killed = s.text.slice(i, s.cursor);
  return {
    ...s,
    text: s.text.slice(0, i) + s.text.slice(s.cursor),
    cursor: i,
    ...pushKill(s, killed),
    undoStack: pushUndo(s),
    ...clearYankState(s),
  };
}

export function deleteWordAfter(s: InputState): InputState {
  const next = moveWordRight(s);
  if (next.cursor === s.cursor) return s;
  const killed = s.text.slice(s.cursor, next.cursor);
  return {
    ...s,
    text: s.text.slice(0, s.cursor) + s.text.slice(next.cursor),
    cursor: s.cursor,
    ...pushKill(s, killed),
    undoStack: pushUndo(s),
    ...clearYankState(s),
  };
}

export function killToStart(s: InputState): InputState {
  const lineStart = s.cursor > 0 ? s.text.lastIndexOf('\n', s.cursor - 1) + 1 : 0;
  if (lineStart === s.cursor) return s;
  const killed = s.text.slice(lineStart, s.cursor);
  return {
    ...s,
    text: s.text.slice(0, lineStart) + s.text.slice(s.cursor),
    cursor: lineStart,
    ...pushKill(s, killed),
    undoStack: pushUndo(s),
    ...clearYankState(s),
  };
}

export function killToEnd(s: InputState): InputState {
  const nl = s.text.indexOf('\n', s.cursor);
  const lineEnd = nl === -1 ? s.text.length : nl;
  if (lineEnd === s.cursor) return s;
  const killed = s.text.slice(s.cursor, lineEnd);
  return {
    ...s,
    text: s.text.slice(0, s.cursor) + s.text.slice(lineEnd),
    cursor: s.cursor,
    ...pushKill(s, killed),
    undoStack: pushUndo(s),
    ...clearYankState(s),
  };
}

export function yankKillRing(s: InputState): InputState {
  if (!s.killRing) return s;
  const nextText = s.text.slice(0, s.cursor) + s.killRing + s.text.slice(s.cursor);
  return {
    ...s,
    text: nextText,
    cursor: s.cursor + s.killRing.length,
    undoStack: pushUndo(s),
    lastYankRange: { start: s.cursor, end: s.cursor + s.killRing.length },
    yankCycleIndex: 0,
  };
}

export function yankPop(s: InputState): InputState {
  // Alt+Y cycles through kill ring after a yank/cycle.
  if (!s.lastYankRange || s.killRingHistory.length === 0) return s;
  const nextIndex = (s.yankCycleIndex + 1) % s.killRingHistory.length;
  const replacement = s.killRingHistory[nextIndex] || '';
  const { start, end } = s.lastYankRange;
  const nextText = s.text.slice(0, start) + replacement + s.text.slice(end);
  return {
    ...s,
    text: nextText,
    cursor: start + replacement.length,
    undoStack: pushUndo(s),
    lastYankRange: { start, end: start + replacement.length },
    yankCycleIndex: nextIndex,
  };
}

export function undoInput(s: InputState): InputState {
  if (!s.undoStack.length) return s;
  const last = s.undoStack[s.undoStack.length - 1];
  return {
    ...s,
    text: last.text,
    cursor: Math.min(last.cursor, last.text.length),
    undoStack: s.undoStack.slice(0, -1),
  };
}
