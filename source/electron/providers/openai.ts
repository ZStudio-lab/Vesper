import fs from 'fs';
import { ToolCallRecord } from '../../shared/types';
import {
  buildToolLookup,
  encodeToolName,
  formatApiError,
  formatAssistantMessageWithToolHistory,
  formatTextAttachments,
  MAX_AGENT_TURNS,
  ProviderRunOptions,
  ProviderRunResult,
  readSseStream,
  safeParseToolArgs,
} from './types';

type OpenAIContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'video_url'; video_url: { url: string } };

interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | OpenAIContentPart[] | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

function supportsNativeVideoUrl(baseUrl: string, model: string): boolean {
  const lowerUrl = baseUrl.toLowerCase();
  if (lowerUrl.includes('api.openai.com')) return false;
  return /gemini|qwen.*(vl|omni)|nemotron.*omni|cosmos|internvl|minicpm-v/i.test(model);
}

function getNativeVideoDataUrl(att: {
  dataUrl?: string;
  filePath?: string;
  mimeType?: string;
  size?: number;
}): string | null {
  if (att.dataUrl && att.dataUrl.startsWith('data:video/')) {
    return att.dataUrl;
  }
  if (att.filePath) {
    try {
      if (fs.existsSync(att.filePath)) {
        const stat = fs.statSync(att.filePath);
        if (stat.size > 0 && stat.size <= 20 * 1024 * 1024) {
          const b64 = fs.readFileSync(att.filePath).toString('base64');
          return `data:${att.mimeType || 'video/mp4'};base64,${b64}`;
        }
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function summarizeVideoInBatches(
  endpoint: string,
  headers: Record<string, string>,
  model: string,
  attName: string,
  dur: string,
  totalFrames: number,
  sheets: string[],
  signal: AbortSignal,
  onProgress: (msg: string) => void
): Promise<string> {
  const summaries: string[] = [];
  for (let i = 0; i < sheets.length; i++) {
    if (signal.aborted) break;
    onProgress(`Analyzing video segment ${i + 1}/${sheets.length}...\n`);

    const segBody = {
      model,
      stream: false,
      max_tokens: 350,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `[VIDEO SEGMENT ${i + 1}/${sheets.length} of "${attName}" | Duration: ${dur}] Briefly describe the key visual events, on-screen text/UI, and actions with their #N M:SS timestamps in 2-4 concise sentences.`,
            },
            { type: 'image_url', image_url: { url: sheets[i] } },
          ],
        },
      ],
    };

    let attempt = 0;
    let segText = '';
    while (attempt < 2 && !signal.aborted) {
      attempt++;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(segBody),
        signal,
      });
      if (res.status === 429 && attempt < 2) {
        const errBody = await res.text().catch(() => '');
        const match = /try again in ([\d.]+)s/i.exec(errBody);
        const waitMs = match ? Math.min(15_000, Math.ceil(Number(match[1]) * 1000) + 400) : 4_000;
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      if (!res.ok) {
        const errBody = await res.text().catch(() => res.statusText);
        throw new Error(formatApiError(res.status, errBody));
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      segText = (data.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      break;
    }

    if (segText) {
      summaries.push(`Segment ${i + 1}/${sheets.length}: ${segText}`);
    }
    if (i < sheets.length - 1 && !signal.aborted) {
      await new Promise((r) => setTimeout(r, 1200));
    }
  }

  return `[VIDEO OBSERVATIONS FOR "${attName}" | Duration: ${dur} | ${totalFrames} frames analyzed in ${sheets.length} throttled segments:\n${summaries.join('\n')}\nUse these segment observations to answer the user directly—do not claim you cannot view videos.]`;
}

export async function runOpenAIStream(
  opts: ProviderRunOptions,
  extraHeaders?: Record<string, string>
): Promise<ProviderRunResult> {
  const baseUrl = opts.baseUrl.replace(/\/+$/, '');
  const endpoint = `${baseUrl}/chat/completions`;
  const toolLookup = buildToolLookup(opts.tools);
  const canSendNativeVideo = supportsNativeVideoUrl(baseUrl, opts.model);
  const lowerUrl = baseUrl.toLowerCase();

  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  if (opts.apiKey) {
    reqHeaders.Authorization = `Bearer ${opts.apiKey}`;
  }

  // Track if the latest user message has a multi-sheet video that might need throttled batching
  const lastUserMsg = [...opts.messages].reverse().find((m) => m.role === 'user');
  const multiSheetVideos = (lastUserMsg?.attachments || []).filter(
    (a) => a.kind === 'video' && (a.frames?.length || 0) > 1 && !(canSendNativeVideo && getNativeVideoDataUrl(a))
  );
  const shouldPreBatch = lowerUrl.includes('groq.com') && multiSheetVideos.length > 0;
  const batchedVideoNotes = new Map<string, string>();

  const runBatchingForVideos = async () => {
    for (const att of multiSheetVideos) {
      if (batchedVideoNotes.has(att.id)) continue;
      const sheets = (att.frames || []).slice(0, 12);
      const dur = att.durationSec
        ? `${Math.floor(att.durationSec / 60)}:${String(Math.round(att.durationSec % 60)).padStart(2, '0')}`
        : 'unknown';
      const totalFrames = att.sampledFrames || sheets.length;
      const note = await summarizeVideoInBatches(
        endpoint,
        reqHeaders,
        opts.model,
        att.name,
        dur,
        totalFrames,
        sheets,
        opts.signal,
        (msg) => opts.callbacks.onThinkingDelta(msg)
      );
      batchedVideoNotes.set(att.id, note);
    }
  };

  if (shouldPreBatch) {
    await runBatchingForVideos();
  }

  const buildApiMessages = (): OpenAIMessage[] => {
    const msgs: OpenAIMessage[] = [];
    if (opts.systemPrompt?.trim()) {
      msgs.push({ role: 'system', content: opts.systemPrompt.trim() });
    }

    for (const m of opts.messages) {
      if (m.role === 'user') {
        const hasVisuals = m.attachments?.some(
          (a) => (a.kind === 'image' && a.dataUrl) || (a.kind === 'video' && !batchedVideoNotes.has(a.id))
        );
        const videoBatchText = (m.attachments || [])
          .filter((a) => a.kind === 'video' && batchedVideoNotes.has(a.id))
          .map((a) => `\n\n${batchedVideoNotes.get(a.id)}`)
          .join('');
        const combinedText = `${m.content}${formatTextAttachments(m.attachments)}${videoBatchText}`.trim();
        if (hasVisuals) {
          const parts: OpenAIContentPart[] = [];
          if (combinedText) parts.push({ type: 'text', text: combinedText });
          for (const att of m.attachments || []) {
            if (att.kind === 'image' && att.dataUrl) {
              parts.push({ type: 'image_url', image_url: { url: att.dataUrl } });
            } else if (att.kind === 'video' && !batchedVideoNotes.has(att.id)) {
              const nativeVideoUrl = canSendNativeVideo ? getNativeVideoDataUrl(att) : null;
              if (nativeVideoUrl) {
                parts.push({ type: 'video_url', video_url: { url: nativeVideoUrl } });
                continue;
              }
              const frames = att.frames?.length ? att.frames : att.dataUrl ? [att.dataUrl] : [];
              const sheets = frames.slice(0, 12);
              const dur = att.durationSec
                ? `${Math.floor(att.durationSec / 60)}:${String(Math.round(att.durationSec % 60)).padStart(2, '0')}`
                : 'unknown';
              const totalFrames = att.sampledFrames || sheets.length;
              parts.push({
                type: 'text',
                text: `[VIDEO ATTACHMENT: "${att.name}" | Duration: ${dur} | ${totalFrames} chronological frames packed into ${sheets.length} numbered contact-sheet grid image(s) below. Each grid cell is labeled "#N M:SS" left-to-right, top-to-bottom. Analyze this as a continuous video using those numbered frames and timestamps—do not claim you cannot view videos.]`,
              });
              for (const frame of sheets) {
                parts.push({ type: 'image_url', image_url: { url: frame } });
              }
            }
          }
          msgs.push({ role: 'user', content: parts });
        } else {
          msgs.push({ role: 'user', content: combinedText || ' ' });
        }
      } else {
        msgs.push({ role: 'assistant', content: formatAssistantMessageWithToolHistory(m) });
      }
    }
    return msgs;
  };

  let apiMessages = buildApiMessages();

  const toolDefs = opts.tools.map((t) => ({
    type: 'function' as const,
    function: {
      name: encodeToolName(t.serverName, t.name),
      description: `[${t.serverName}] ${t.description || t.name}`,
      parameters: t.inputSchema || { type: 'object', properties: {} },
    },
  }));

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let thinkingStart: number | null = null;
  let totalThinkingMs = 0;

  const isReasoningModel = /^(o1|o3|o4|gpt-5|deepseek-r1)|nemotron|qwen.*thinking/i.test(opts.model);
  let retriedWithBatching = false;
  let finalCompleted = true;
  let finalStopReason: string | null = null;
  let finalTruncated = false;

  for (let turn = 0; turn < MAX_AGENT_TURNS; turn++) {
    if (opts.signal.aborted) break;
    const isFinalWrapUpTurn = turn === MAX_AGENT_TURNS - 1;
    let turnInputTokens = 0;
    let turnOutputTokens = 0;

    const body: Record<string, unknown> = {
      model: opts.model,
      stream: true,
      messages: isFinalWrapUpTurn
        ? [
            ...apiMessages,
            {
              role: 'user',
              content:
                'Summarize what you completed and verified so far, along with any remaining next steps.',
            },
          ]
        : apiMessages,
    };

    if (!opts.baseUrl.includes('localhost:11434')) {
      body.stream_options = { include_usage: true };
    }

    if (lowerUrl.includes('nvidia.com') && /nemotron|qwen/i.test(opts.model)) {
      body.chat_template_kwargs = { enable_thinking: Boolean(opts.thinkingEnabled) };
      body.max_tokens = opts.thinkingEnabled
        ? Math.min(16384, Math.max(2048, (opts.thinkingBudget || 4000) + 4096))
        : 4096;
    } else if (lowerUrl.includes('openrouter.ai') && isReasoningModel) {
      body.reasoning = opts.thinkingEnabled
        ? { max_tokens: Math.min(12000, Math.max(1024, opts.thinkingBudget || 4000)) }
        : { enabled: false };
    }

    if (opts.thinkingEnabled && isReasoningModel && /^(o1|o3|o4)/i.test(opts.model)) {
      body.reasoning_effort = opts.thinkingBudget >= 10000 ? 'high' : opts.thinkingBudget >= 4000 ? 'medium' : 'low';
    } else if (toolDefs.length > 0 && !isReasoningModel) {
      // Lower temperature on tool-using turns prevents cheap/small models from hallucinating paths or JSON
      body.temperature = 0.2;
    }

    if (toolDefs.length > 0 && !isFinalWrapUpTurn) {
      body.tools = toolDefs;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...extraHeaders,
    };
    if (opts.apiKey) {
      headers.Authorization = `Bearer ${opts.apiKey}`;
    }

    const reqController = new AbortController();
    const onParentAbort = () => reqController.abort();
    opts.signal.addEventListener('abort', onParentAbort, { once: true });
    const connectTimer = setTimeout(() => reqController.abort(new Error('Request timed out waiting for server response (90s)')), 90_000);

    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: reqController.signal,
      });
    } catch (err: unknown) {
      opts.signal.removeEventListener('abort', onParentAbort);
      const e = err as { message?: string; cause?: { code?: string; message?: string } };
      const causeMsg = e?.cause?.code || e?.cause?.message;
      if (causeMsg && !String(e?.message).includes(String(causeMsg))) {
        throw new Error(`${e?.message || 'Fetch failed'} (${causeMsg})`);
      }
      throw err;
    } finally {
      clearTimeout(connectTimer);
    }

    if (!res.ok) {
      opts.signal.removeEventListener('abort', onParentAbort);
      const errText = await res.text().catch(() => res.statusText);
      const isSizeOrImageLimit =
        res.status === 413 ||
        (res.status === 400 && /image|too many|limit|size|tokens/i.test(errText));
      if (turn === 0 && !retriedWithBatching && isSizeOrImageLimit && multiSheetVideos.length > 0) {
        retriedWithBatching = true;
        await runBatchingForVideos();
        apiMessages = buildApiMessages();
        turn--;
        continue;
      }
      throw new Error(formatApiError(res.status, errText));
    }

    let assistantText = '';
    const toolCallMap = new Map<number, { id: string; name: string; args: string }>();
    let insideThinkTag = false;
    let tagCarry = '';
    let sawDone = false;
    let finishReason: string | null = null;

    const emitTextWithThinkTags = (chunk: string) => {
      let data = tagCarry + chunk;
      tagCarry = '';

      while (data.length > 0) {
        if (!insideThinkTag) {
          const idx = data.indexOf('<think>');
          if (idx === -1) {
            // Check partial "<think>" prefix at end
            const lastLt = data.lastIndexOf('<');
            if (lastLt !== -1 && '<think>'.startsWith(data.slice(lastLt))) {
              const safe = data.slice(0, lastLt);
              if (safe) {
                assistantText += safe;
                opts.callbacks.onTextDelta(safe);
              }
              tagCarry = data.slice(lastLt);
              break;
            }
            assistantText += data;
            opts.callbacks.onTextDelta(data);
            break;
          } else {
            const before = data.slice(0, idx);
            if (before) {
              assistantText += before;
              opts.callbacks.onTextDelta(before);
            }
            insideThinkTag = true;
            if (thinkingStart === null) thinkingStart = Date.now();
            data = data.slice(idx + 7);
          }
        } else {
          const idx = data.indexOf('</think>');
          if (idx === -1) {
            const lastLt = data.lastIndexOf('<');
            if (lastLt !== -1 && '</think>'.startsWith(data.slice(lastLt))) {
              const safe = data.slice(0, lastLt);
              if (safe) opts.callbacks.onThinkingDelta(safe);
              tagCarry = data.slice(lastLt);
              break;
            }
            opts.callbacks.onThinkingDelta(data);
            break;
          } else {
            const inside = data.slice(0, idx);
            if (inside) opts.callbacks.onThinkingDelta(inside);
            insideThinkTag = false;
            if (thinkingStart !== null) {
              totalThinkingMs += Date.now() - thinkingStart;
              thinkingStart = null;
            }
            data = data.slice(idx + 8);
          }
        }
      }
    };

    try {
      for await (const evt of readSseStream(res, opts.signal)) {
        if (!evt.data) continue;
        if (evt.data === '[DONE]') {
          sawDone = true;
          continue;
        }
        let payload: Record<string, any>;
        try {
          payload = JSON.parse(evt.data);
        } catch {
          continue;
        }

        if (payload.error) {
          throw new Error(payload.error.message || JSON.stringify(payload.error));
        }

        if (payload.usage) {
          if (typeof payload.usage.prompt_tokens === 'number') {
            turnInputTokens = payload.usage.prompt_tokens;
          }
          if (typeof payload.usage.completion_tokens === 'number') {
            turnOutputTokens = payload.usage.completion_tokens;
          }
        }

        const choice = payload.choices?.[0];
        if (!choice) continue;
        if (typeof choice.finish_reason === 'string' && choice.finish_reason) {
          finishReason = choice.finish_reason;
        }
        const delta = choice.delta || {};

        const reasoningDelta = delta.reasoning_content ?? delta.reasoning;
        if (typeof reasoningDelta === 'string' && reasoningDelta.length > 0) {
          if (thinkingStart === null) thinkingStart = Date.now();
          opts.callbacks.onThinkingDelta(reasoningDelta);
        }

        if (typeof delta.content === 'string' && delta.content.length > 0) {
          if (thinkingStart !== null && !insideThinkTag) {
            totalThinkingMs += Date.now() - thinkingStart;
            thinkingStart = null;
          }
          emitTextWithThinkTags(delta.content);
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            let idx = typeof tc.index === 'number' ? tc.index : 0;
            const curr = toolCallMap.get(idx);
            // Guard against OpenAI-compatible providers emitting multiple tool calls with index 0
            if (tc.id && curr?.id && curr.id !== tc.id) {
              const matchEntry = [...toolCallMap.entries()].find(([, v]) => v.id === tc.id);
              idx = matchEntry ? matchEntry[0] : toolCallMap.size;
            }
            const existing = toolCallMap.get(idx) || {
              id: tc.id || `call_${idx}_${Date.now()}`,
              name: '',
              args: '',
            };
            if (tc.id) existing.id = tc.id;
            if (tc.function?.name) existing.name += tc.function.name;
            if (tc.function?.arguments !== undefined) {
              existing.args +=
                typeof tc.function.arguments === 'string'
                  ? tc.function.arguments
                  : JSON.stringify(tc.function.arguments);
            }
            toolCallMap.set(idx, existing);
          }
        }
      }
    } finally {
      opts.signal.removeEventListener('abort', onParentAbort);
    }
    totalInputTokens += turnInputTokens;
    totalOutputTokens += turnOutputTokens;
    const completedNormally = sawDone || finishReason !== null;
    finalStopReason = finishReason;
    finalTruncated = finishReason === 'length' || finishReason === 'max_tokens';

    if (tagCarry) {
      if (insideThinkTag) {
        opts.callbacks.onThinkingDelta(tagCarry);
      } else {
        assistantText += tagCarry;
        opts.callbacks.onTextDelta(tagCarry);
      }
    }

    const toolCalls = [...toolCallMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, tc]) => tc)
      .filter((tc) => tc.name);

    if (toolCalls.length > 0 && (!completedNormally || finalTruncated)) {
      throw new Error(
        finalTruncated
          ? 'Response was truncated while generating a tool call.'
          : 'Response stream ended unexpectedly while generating a tool call.'
      );
    }

    if (toolCalls.length === 0) {
      finalCompleted = completedNormally;
      break;
    }

    apiMessages.push({
      role: 'assistant',
      content: assistantText || null,
      tool_calls: toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: tc.args || '{}' },
      })),
    });

    const pendingImages: string[] = [];
    for (const tc of toolCalls) {
      const parsedArgs = safeParseToolArgs(tc.args);

      const info = toolLookup.get(tc.name);
      const record: ToolCallRecord = {
        id: tc.id,
        serverName: info?.serverName || 'mcp',
        toolName: info?.name || tc.name,
        args: parsedArgs,
        status: 'running',
      };
      opts.callbacks.onToolCallStart(record);

      const execRes = await opts.callbacks.executeTool(tc.name, parsedArgs);
      if (execRes.images?.length) pendingImages.push(...execRes.images);
      opts.callbacks.onToolCallUpdate({
        ...record,
        serverName: execRes.serverName,
        toolName: execRes.rawToolName,
        status: execRes.denied ? 'denied' : execRes.isError ? 'error' : 'completed',
        result: execRes.result,
        isError: execRes.isError,
      });

      apiMessages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: execRes.result || '(no output)',
      });
    }
    if (pendingImages.length > 0) {
      apiMessages.push({
        role: 'user',
        content: [
          { type: 'text', text: '[Latest screen capture from tool execution]' },
          ...pendingImages.map((url) => ({ type: 'image_url' as const, image_url: { url } })),
        ],
      });
    }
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
