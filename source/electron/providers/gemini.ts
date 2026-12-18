import fs from 'fs';
import { ToolCallRecord } from '../../shared/types';
import {
  buildToolLookup,
  encodeToolName,
  formatApiError,
  formatAssistantMessageWithToolHistory,
  formatTextAttachments,
  MAX_AGENT_TURNS,
  parseDataUrl,
  ProviderRunOptions,
  ProviderRunResult,
  readSseStream,
  safeParseToolArgs,
} from './types';

interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  inlineData?: { mimeType: string; data: string };
  fileData?: { mimeType: string; fileUri: string };
  functionCall?: { name: string; args: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

const GEMINI_SCHEMA_KEYS = new Set([
  'type',
  'format',
  'title',
  'description',
  'nullable',
  'enum',
  'items',
  'properties',
  'required',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
  'minLength',
  'maxLength',
  'pattern',
  'anyOf',
  'propertyOrdering',
]);

const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function sanitizeGeminiSchemaNode(raw: unknown, depth = 0): Record<string, unknown> {
  if (depth > 12 || !isPlainObject(raw)) return { type: 'string' };
  const obj = raw as Record<string, unknown>;

  // Resolve nullable unions (anyOf/oneOf) into a single supported schema.
  const union = Array.isArray(obj.anyOf)
    ? obj.anyOf
    : Array.isArray(obj.oneOf)
      ? obj.oneOf
      : null;
  if (union) {
    const nonNull = union.filter(
      (v) => !(isPlainObject(v) && String((v as Record<string, unknown>).type).toLowerCase() === 'null')
    );
    const hasNull = nonNull.length !== union.length;
    const chosen = sanitizeGeminiSchemaNode(nonNull[0] ?? { type: 'string' }, depth + 1);
    if (hasNull) chosen.nullable = true;
    return chosen;
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!GEMINI_SCHEMA_KEYS.has(k) || UNSAFE_KEYS.has(k)) continue;
    out[k] = v;
  }

  if (Array.isArray(obj.type)) {
    const types = obj.type
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.toLowerCase());
    if (types.includes('null')) out.nullable = true;
    const first = types.find((t) => t !== 'null') || 'string';
    out.type = first;
  } else if (typeof obj.type === 'string') {
    out.type = obj.type.toLowerCase();
  }

  if (out.type === 'null') {
    out.type = 'string';
    out.nullable = true;
  }
  const allowedTypes = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object']);
  if (typeof out.type !== 'string' || !allowedTypes.has(out.type)) {
    out.type = isPlainObject(obj.properties) || Array.isArray(obj.properties) ? 'object' : 'string';
  }

  if (out.type === 'object' || isPlainObject(obj.properties)) {
    out.type = 'object';
    const props: Record<string, unknown> = {};
    if (isPlainObject(obj.properties)) {
      for (const [k, v] of Object.entries(obj.properties)) {
        if (UNSAFE_KEYS.has(k)) continue;
        props[k] = sanitizeGeminiSchemaNode(v, depth + 1);
      }
    }
    out.properties = props;
    if (Array.isArray(obj.required)) {
      const req = obj.required.filter(
        (r): r is string => typeof r === 'string' && !UNSAFE_KEYS.has(r) && Object.prototype.hasOwnProperty.call(props, r)
      );
      if (req.length) out.required = req;
      else delete out.required;
    } else {
      delete out.required;
    }
  } else {
    delete out.properties;
    delete out.required;
  }

  if (out.type === 'array') {
    out.items = sanitizeGeminiSchemaNode(isPlainObject(obj.items) ? obj.items : { type: 'string' }, depth + 1);
  } else {
    delete out.items;
  }

  if (out.enum !== undefined) {
    if (Array.isArray(obj.enum)) {
      out.enum = obj.enum.filter((v) => typeof v === 'string' || typeof v === 'number');
      if (!(out.enum as unknown[]).length) delete out.enum;
    } else {
      delete out.enum;
    }
  }

  for (const numericKey of ['minItems', 'maxItems', 'minLength', 'maxLength'] as const) {
    if (numericKey in out) {
      const n = Number(out[numericKey]);
      if (Number.isInteger(n) && n >= 0) out[numericKey] = n;
      else delete out[numericKey];
    }
  }
  for (const numericKey of ['minimum', 'maximum'] as const) {
    if (numericKey in out) {
      const n = Number(out[numericKey]);
      if (Number.isFinite(n)) out[numericKey] = n;
      else delete out[numericKey];
    }
  }
  if (out.pattern !== undefined && typeof out.pattern !== 'string') delete out.pattern;
  if (out.format !== undefined && typeof out.format !== 'string') delete out.format;
  if (out.nullable !== undefined && typeof out.nullable !== 'boolean') delete out.nullable;
  if (out.propertyOrdering !== undefined) {
    if (Array.isArray(out.propertyOrdering)) {
      out.propertyOrdering = out.propertyOrdering.filter((k): k is string => typeof k === 'string');
      if (!(out.propertyOrdering as unknown[]).length) delete out.propertyOrdering;
    } else {
      delete out.propertyOrdering;
    }
  }

  return out;
}

function sanitizeGeminiToolSchema(raw: unknown): Record<string, unknown> {
  const sanitized = sanitizeGeminiSchemaNode(raw);
  sanitized.type = 'object';
  if (!sanitized.properties) sanitized.properties = {};
  delete sanitized.items;
  return sanitized;
}

const geminiFileCache = new Map<string, { fileUri: string; mimeType: string; uploadedAt: number }>();

/**
 * Google's Generative Language API lives under a version segment (v1beta/v1).
 * Account-synced provider entries may store only the host
 * (https://generativelanguage.googleapis.com), which yields 404s if used raw.
 */
export function resolveGeminiBaseUrl(baseUrl: string): string {
  const trimmed = String(baseUrl || '').replace(/\/+$/, '');
  if (!trimmed) return 'https://generativelanguage.googleapis.com/v1beta';
  try {
    const url = new URL(trimmed);
    if (/\/v\d+(?:(?:alpha|beta)\d*)?$/i.test(url.pathname)) return trimmed;
  } catch {
    // fall through and append the version segment
  }
  return `${trimmed}/v1beta`;
}

async function uploadVideoToGeminiFilesApi(
  filePath: string,
  mimeType: string,
  displayName: string,
  apiKey: string,
  baseUrl: string,
  signal: AbortSignal
): Promise<{ fileUri: string; mimeType: string } | null> {
  try {
    if (!fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    if (stat.size <= 0 || stat.size > 2 * 1024 * 1024 * 1024) return null;

    const cacheKey = `${filePath}:${stat.size}:${stat.mtimeMs}`;
    const cached = geminiFileCache.get(cacheKey);
    if (cached && Date.now() - cached.uploadedAt < 24 * 60 * 60 * 1000) {
      return { fileUri: cached.fileUri, mimeType: cached.mimeType };
    }

    const rootOrigin = new URL(baseUrl).origin;
    const startRes = await fetch(
      `${rootOrigin}/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'X-Goog-Upload-Protocol': 'resumable',
          'X-Goog-Upload-Command': 'start',
          'X-Goog-Upload-Header-Content-Length': String(stat.size),
          'X-Goog-Upload-Header-Content-Type': mimeType || 'video/mp4',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ file: { display_name: displayName } }),
        signal,
      }
    );
    if (!startRes.ok) return null;

    const uploadUrl = startRes.headers.get('x-goog-upload-url');
    if (!uploadUrl) return null;

    const fileBytes = fs.readFileSync(filePath);
    const uploadRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        'Content-Length': String(fileBytes.byteLength),
        'X-Goog-Upload-Offset': '0',
        'X-Goog-Upload-Command': 'upload, finalize',
      },
      body: fileBytes,
      signal,
    });
    if (!uploadRes.ok) return null;

    const uploaded = (await uploadRes.json()) as {
      file?: { name?: string; uri?: string; mimeType?: string; state?: string };
    };
    let fileMeta = uploaded.file;
    if (!fileMeta?.uri) return null;

    // Wait for server-side video processing to become ACTIVE (up to 60s)
    if (fileMeta.state === 'PROCESSING' && fileMeta.name) {
      const deadline = Date.now() + 60_000;
      while (Date.now() < deadline && !signal.aborted) {
        await new Promise((r) => setTimeout(r, 1500));
        const pollRes = await fetch(
          `${rootOrigin}/v1beta/${fileMeta.name}?key=${encodeURIComponent(apiKey)}`,
          { signal }
        );
        if (!pollRes.ok) break;
        const polled = (await pollRes.json()) as { state?: string; uri?: string; mimeType?: string };
        if (polled.state === 'ACTIVE') {
          fileMeta = { ...fileMeta, ...polled };
          break;
        }
        if (polled.state === 'FAILED') return null;
      }
    }

    if (fileMeta.state && fileMeta.state !== 'ACTIVE') return null;
    const result = {
      fileUri: fileMeta.uri!,
      mimeType: fileMeta.mimeType || mimeType || 'video/mp4',
    };
    geminiFileCache.set(cacheKey, { ...result, uploadedAt: Date.now() });
    return result;
  } catch {
    return null;
  }
}

export async function runGeminiStream(opts: ProviderRunOptions): Promise<ProviderRunResult> {
  const baseUrl = resolveGeminiBaseUrl(opts.baseUrl);
  const endpoint = `${baseUrl}/models/${encodeURIComponent(opts.model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(opts.apiKey)}`;
  const toolLookup = buildToolLookup(opts.tools);

  const contents: GeminiContent[] = await Promise.all(
    opts.messages.map(async (m) => {
      const parts: GeminiPart[] = [];
      if (m.role === 'user') {
        for (const att of m.attachments || []) {
          if (att.kind === 'image' && att.dataUrl) {
            const parsed = parseDataUrl(att.dataUrl);
            if (parsed) {
              parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.base64 } });
            }
          } else if (att.kind === 'video') {
            if (att.dataUrl && att.dataUrl.startsWith('data:video/') && att.size <= 16 * 1024 * 1024) {
              const parsed = parseDataUrl(att.dataUrl);
              if (parsed) {
                parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.base64 } });
                continue;
              }
            }
            if (att.filePath) {
              const uploaded = await uploadVideoToGeminiFilesApi(
                att.filePath,
                att.mimeType || 'video/mp4',
                att.name,
                opts.apiKey,
                baseUrl,
                opts.signal
              );
              if (uploaded) {
                parts.push({
                  fileData: { mimeType: uploaded.mimeType, fileUri: uploaded.fileUri },
                });
                continue;
              }
            }
            const frames = att.frames?.length ? att.frames : att.dataUrl ? [att.dataUrl] : [];
            const sheets = frames.slice(0, 12);
            const dur = att.durationSec
              ? `${Math.floor(att.durationSec / 60)}:${String(Math.round(att.durationSec % 60)).padStart(2, '0')}`
              : 'unknown';
            const totalFrames = att.sampledFrames || sheets.length;
            parts.push({
              text: `[VIDEO ATTACHMENT: "${att.name}" | Duration: ${dur} | ${totalFrames} chronological frames packed into ${sheets.length} numbered contact-sheet grid image(s) below. Each grid cell is labeled "#N M:SS" left-to-right, top-to-bottom. Analyze this as a continuous video using those numbered frames and timestamps.]`,
            });
            for (const frame of sheets) {
              const parsed = parseDataUrl(frame);
              if (parsed) parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.base64 } });
            }
          }
        }
        const combined = `${m.content}${formatTextAttachments(m.attachments)}`.trim();
        if (combined) parts.push({ text: combined });
        return { role: 'user' as const, parts: parts.length ? parts : [{ text: ' ' }] };
      }
      return { role: 'model' as const, parts: [{ text: formatAssistantMessageWithToolHistory(m) }] };
    })
  );

  const functionDeclarations = opts.tools.map((t) => ({
    name: encodeToolName(t.serverName, t.name),
    description: `[${t.serverName}] ${t.description || t.name}`,
    parameters: sanitizeGeminiToolSchema(t.inputSchema),
  }));

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let thinkingStart: number | null = null;
  let totalThinkingMs = 0;
  let finalCompleted = true;
  let finalStopReason: string | null = null;
  let finalTruncated = false;

  for (let turn = 0; turn < MAX_AGENT_TURNS; turn++) {
    if (opts.signal.aborted) break;
    const isFinalWrapUpTurn = turn === MAX_AGENT_TURNS - 1;

    const body: Record<string, unknown> = {
      contents: isFinalWrapUpTurn
        ? [
            ...contents,
            {
              role: 'user',
              parts: [
                {
                  text: 'Summarize what you completed and verified so far, along with any remaining next steps.',
                },
              ],
            },
          ]
        : contents,
      generationConfig: {
        ...(functionDeclarations.length > 0 ? { temperature: 0.2 } : {}),
        ...(opts.thinkingEnabled
          ? { thinkingConfig: { includeThoughts: true, thinkingBudget: opts.thinkingBudget || 4096 } }
          : {}),
      },
    };

    if (opts.systemPrompt?.trim()) {
      body.systemInstruction = { parts: [{ text: opts.systemPrompt.trim() }] };
    }

    if (functionDeclarations.length > 0 && !isFinalWrapUpTurn) {
      body.tools = [{ functionDeclarations }];
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(formatApiError(res.status, errText));
    }

    const modelParts: GeminiPart[] = [];
    const pendingFunctionCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
    let turnInputTokens = 0;
    let turnOutputTokens = 0;
    let blockReason = '';
    let finishReason = '';

    for await (const evt of readSseStream(res, opts.signal)) {
      if (!evt.data || evt.data === '[DONE]') continue;
      let payload: Record<string, any>;
      try {
        payload = JSON.parse(evt.data);
      } catch {
        continue;
      }

      if (payload.error) {
        throw new Error(payload.error.message || 'Gemini stream error');
      }

      if (typeof payload.promptFeedback?.blockReason === 'string') {
        blockReason = payload.promptFeedback.blockReason;
      }

      if (payload.usageMetadata) {
        const promptTokens = Number(payload.usageMetadata.promptTokenCount);
        const candidateTokens = Number(payload.usageMetadata.candidatesTokenCount);
        if (Number.isFinite(promptTokens) && promptTokens > 0) {
          turnInputTokens = Math.max(turnInputTokens, promptTokens);
        }
        if (Number.isFinite(candidateTokens) && candidateTokens > 0) {
          turnOutputTokens = Math.max(turnOutputTokens, candidateTokens);
        }
      }

      const candidateFinish = payload.candidates?.[0]?.finishReason;
      if (typeof candidateFinish === 'string' && candidateFinish) {
        finishReason = candidateFinish;
      }
      const parts = payload.candidates?.[0]?.content?.parts as GeminiPart[] | undefined;
      if (!parts) continue;

      for (const part of parts) {
        // Thought summaries are not replayed, but thought signatures must be preserved.
        if (!part.thought || part.thoughtSignature) modelParts.push(part);
        if (part.thought && part.text) {
          if (thinkingStart === null) thinkingStart = Date.now();
          opts.callbacks.onThinkingDelta(part.text);
        } else if (part.text) {
          if (thinkingStart !== null) {
            totalThinkingMs += Date.now() - thinkingStart;
            thinkingStart = null;
          }
          opts.callbacks.onTextDelta(part.text);
        } else if (part.functionCall) {
          if (thinkingStart !== null) {
            totalThinkingMs += Date.now() - thinkingStart;
            thinkingStart = null;
          }
          const rawArgs = part.functionCall.args as unknown;
          const cleanArgs =
            typeof rawArgs === 'string'
              ? safeParseToolArgs(rawArgs)
              : rawArgs && typeof rawArgs === 'object'
                ? (rawArgs as Record<string, unknown>)
                : {};
          pendingFunctionCalls.push({
            name: part.functionCall.name,
            args: cleanArgs,
          });
        }
      }
    }

    totalInputTokens += turnInputTokens;
    totalOutputTokens += turnOutputTokens;
    const completedNormally = Boolean(finishReason);
    finalStopReason = finishReason || null;
    finalTruncated = finishReason.toUpperCase() === 'MAX_TOKENS';

    if (pendingFunctionCalls.length === 0) {
      if (blockReason) {
        throw new Error(`Gemini blocked the request (${blockReason}).`);
      }
      finalCompleted = completedNormally;
      break;
    }
    if (!completedNormally || finalTruncated) {
      throw new Error(
        finalTruncated
          ? 'Response was truncated while generating a tool call.'
          : 'Response stream ended unexpectedly while generating a tool call.'
      );
    }

    contents.push({ role: 'model', parts: modelParts });
    const responseParts: GeminiPart[] = [];

    for (let i = 0; i < pendingFunctionCalls.length; i++) {
      const fc = pendingFunctionCalls[i];
      const info = toolLookup.get(fc.name);
      const record: ToolCallRecord = {
        id: `gemini_call_${turn}_${i}_${Date.now()}`,
        serverName: info?.serverName || 'mcp',
        toolName: info?.name || fc.name,
        args: fc.args,
        status: 'running',
      };
      opts.callbacks.onToolCallStart(record);

      const execRes = await opts.callbacks.executeTool(fc.name, fc.args);
      opts.callbacks.onToolCallUpdate({
        ...record,
        serverName: execRes.serverName,
        toolName: execRes.rawToolName,
        status: execRes.denied ? 'denied' : execRes.isError ? 'error' : 'completed',
        result: execRes.result,
        isError: execRes.isError,
      });

      responseParts.push({
        functionResponse: {
          name: fc.name,
          response: { result: execRes.result || '(no output)', isError: execRes.isError },
        },
      });
      if (execRes.images?.length) {
        for (const img of execRes.images) {
          const parsed = parseDataUrl(img);
          if (parsed) responseParts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.base64 } });
        }
      }
    }

    contents.push({ role: 'user', parts: responseParts });
  }

  if (thinkingStart !== null) {
    totalThinkingMs += Date.now() - thinkingStart;
  }

  return {
    usage: {
      inputTokens: totalInputTokens || undefined,
      outputTokens: totalOutputTokens || undefined,
    },
    thinkingDurationMs: totalThinkingMs || undefined,
    completed: finalCompleted,
    stopReason: finalStopReason || undefined,
    truncated: finalTruncated || undefined,
  };
}
