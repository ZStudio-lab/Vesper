import { apiStatusDetail, apiStatusTitle, htmlToPlainText, isGenericHttpErrorText } from '../../shared/apiErrors';
import { Attachment, McpToolInfo, Message, MessageUsage, ToolCallRecord } from '../../shared/types';

export interface ProviderStreamCallbacks {
  onThinkingDelta: (delta: string) => void;
  onTextDelta: (delta: string) => void;
  onToolCallStart: (toolCall: ToolCallRecord) => void;
  onToolCallUpdate: (toolCall: ToolCallRecord) => void;
  executeTool: (
    toolName: string,
    args: Record<string, unknown>
  ) => Promise<{
    result: string;
    isError: boolean;
    denied?: boolean;
    images?: string[];
    serverName: string;
    rawToolName: string;
  }>;
}

export interface ProviderRunOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  messages: Message[];
  systemPrompt?: string;
  thinkingEnabled: boolean;
  thinkingBudget: number;
  tools: McpToolInfo[];
  signal: AbortSignal;
  callbacks: ProviderStreamCallbacks;
}

export interface ProviderRunResult {
  usage?: MessageUsage;
  thinkingDurationMs?: number;
  /** True when the provider signalled a normal completion (stop, tool_use, [DONE], etc.). */
  completed?: boolean;
  /** Provider-specific stop/finish reason when reported. */
  stopReason?: string;
  /** True when generation hit a token/length limit and can be continued. */
  truncated?: boolean;
}

/**
 * Encodes server + tool name into a single valid function identifier across Anthropic, OpenAI & Gemini.
 */
export function encodeToolName(serverName: string, toolName: string): string {
  const cleanServer = serverName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanTool = toolName.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `mcp__${cleanServer}__${cleanTool}`.slice(0, 64);
}

export const MAX_AGENT_TURNS = 24;

export function buildToolLookup(tools: McpToolInfo[]): Map<string, McpToolInfo> {
  const map = new Map<string, McpToolInfo>();
  for (const t of tools) {
    map.set(encodeToolName(t.serverName, t.name), t);
    // Fallback by raw tool name in case smaller/local models drop the server prefix
    if (!map.has(t.name)) {
      map.set(t.name, t);
    }
  }
  return map;
}

export function safeParseToolArgs(raw: string | undefined | null): Record<string, unknown> {
  if (!raw || typeof raw !== 'string') return {};
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    // Attempt light recovery: extract first {...} object and strip trailing commas
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const candidate = trimmed
        .slice(firstBrace, lastBrace + 1)
        .replace(/,\s*([}\]])/g, '$1');
      try {
        const parsed = JSON.parse(candidate);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : {};
      } catch {
        return {};
      }
    }
    return {};
  }
}

export function formatTextAttachments(attachments?: Attachment[]): string {
  if (!attachments?.length) return '';
  const textParts = attachments
    .filter((a) => a.kind === 'text' && a.textContent !== undefined)
    .map((a) => `\n\n<attached_file name="${a.name}">\n${a.textContent}\n</attached_file>`);
  return textParts.join('');
}

export function formatAssistantMessageWithToolHistory(m: Message): string {
  const text = m.content || '';
  if (!m.toolCalls || m.toolCalls.length === 0) return text || ' ';
  const toolLines = m.toolCalls.map((tc) => {
    const argsStr = JSON.stringify(tc.args || {}).slice(0, 400);
    const resStr =
      tc.result !== undefined
        ? tc.result.slice(0, 3500) + (tc.result.length > 3500 ? '\n... (truncated)' : '')
        : '(no output)';
    return `[Tool ${tc.toolName} (${tc.status}) args=${argsStr}]\n${resStr}`;
  });
  return `<previous_tool_outputs>\n${toolLines.join('\n---\n')}\n</previous_tool_outputs>\n\n${text}`.trim();
}

export function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

function extractJsonErrorText(parsed: unknown): string {
  if (typeof parsed === 'string') return parsed;
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      const found = extractJsonErrorText(item);
      if (found) return found;
    }
    return '';
  }
  if (!parsed || typeof parsed !== 'object') return '';
  const obj = parsed as Record<string, unknown>;
  const error = obj.error;
  if (typeof error === 'string' && error.trim()) return error;
  if (error && typeof error === 'object') {
    const nested = extractJsonErrorText(error);
    if (nested) return nested;
  }
  for (const key of ['message', 'detail', 'error_description', 'msg', 'description']) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return '';
}

function extractHtmlTagText(html: string, tags: string[]): string {
  for (const tag of tags) {
    const match = html.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, 'i'));
    if (match?.[1]) {
      const text = htmlToPlainText(match[1]).replace(/\s+/g, ' ').trim();
      if (text) return text;
    }
  }
  return '';
}

function extractHtmlErrorText(html: string): string {
  const title = extractHtmlTagText(html, ['title']);
  const heading = extractHtmlTagText(html, ['h1', 'h2']);
  const primary = title || heading;
  const skipLower = new Set([title.toLowerCase(), heading.toLowerCase()].filter(Boolean));
  const lines = htmlToPlainText(html)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .filter((line) => !skipLower.has(line.toLowerCase()))
    .filter(
      (line) =>
        !/^(nginx|apache|openresty|cloudflare|just a moment\.{0,3}|attention required!?|please enable cookies.*|performance (&|and) security by cloudflare.*)$/i.test(
          line
        )
    );
  if (lines.length > 0) return lines.join(' ');
  if (
    primary &&
    !isGenericHttpErrorText(primary) &&
    !/^(just a moment\.{0,3}|attention required!?.*|cloudflare.*|please enable cookies.*|access denied.*)$/i.test(
      primary
    )
  ) {
    return primary;
  }
  return '';
}

function sanitizeErrorDetail(input: string): string {
  let msg = String(input ?? '').trim();
  if (!msg) return '';
  if (/<\/?[a-z][^>]*>/i.test(msg)) {
    msg = htmlToPlainText(msg).replace(/\s+/g, ' ').trim();
  }
  // Strip noisy organization IDs, billing upsells, request metadata and edge IDs.
  msg = msg
    .replace(/\s*in organization `[^`]+`/gi, '')
    .replace(/\s*service tier `[^`]+`/gi, '')
    .replace(/\s*Need more tokens\?.*$/i, '')
    .replace(/\s*Visit https?:\/\/\S+.*$/i, '')
    .replace(/\s*(?:Cloudflare )?Ray ID:\s*\S+.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!msg || isGenericHttpErrorText(msg)) return '';
  if (msg.length > 480) msg = `${msg.slice(0, 479).trimEnd()}…`;
  return msg;
}

export function formatApiError(status: number, rawText: string): string {
  const raw = String(rawText ?? '').trim();
  let detail = '';
  if (raw) {
    let parsed: unknown;
    let isJson = false;
    try {
      parsed = JSON.parse(raw);
      isJson = true;
    } catch {
      isJson = false;
    }
    if (isJson) {
      detail = sanitizeErrorDetail(extractJsonErrorText(parsed));
    } else if (/<!doctype\s+html|<html\b|<head\b|<body\b|<title\b|<h1\b|<\/[a-z][^>]*>/i.test(raw)) {
      detail = sanitizeErrorDetail(extractHtmlErrorText(raw));
    } else {
      detail = sanitizeErrorDetail(raw);
    }
  }
  return `${apiStatusTitle(status)} (${status}): ${detail || apiStatusDetail(status)}`;
}

export async function* readSseStream(
  response: Response,
  signal: AbortSignal,
  idleTimeoutMs = 90_000
): AsyncGenerator<{ event?: string; data: string }> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let currentEvent: string | undefined;

  const readWithTimeout = async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onAbort: (() => void) | undefined;
    try {
      return await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => {
          if (signal.aborted) {
            reject(new Error('Stream aborted'));
            return;
          }
          timer = setTimeout(
            () =>
              reject(
                new Error(
                  `Stream timed out after ${Math.round(idleTimeoutMs / 1000)}s of inactivity`
                )
              ),
            idleTimeoutMs
          );
          onAbort = () => {
            void reader.cancel().catch(() => undefined);
            reject(new Error('Stream aborted'));
          };
          signal.addEventListener('abort', onAbort, { once: true });
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
      if (onAbort) signal.removeEventListener('abort', onAbort);
    }
  };

  let dataLines: string[] = [];

  try {
    while (!signal.aborted) {
      const { value, done } = await readWithTimeout();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (line === '') {
          if (dataLines.length > 0) {
            yield { event: currentEvent, data: dataLines.join('\n') };
            dataLines = [];
          }
          currentEvent = undefined;
          continue;
        }
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          const data = line.slice(5).replace(/^ /, '');
          dataLines.push(data);
        }
      }
    }

    // Flush a final event even when the stream does not end with a trailing blank line.
    buffer += decoder.decode();
    if (buffer) {
      for (const line of buffer.split(/\r?\n/)) {
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).replace(/^ /, ''));
        }
      }
    }
    if (dataLines.length > 0) {
      yield { event: currentEvent, data: dataLines.join('\n') };
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore reader cancel errors
    }
  }
}
