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

interface AnthropicContentBlock {
  type: 'text' | 'image' | 'thinking' | 'tool_use' | 'tool_result';
  text?: string;
  thinking?: string;
  signature?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: string | AnthropicContentBlock[];
  is_error?: boolean;
  source?: {
    type: 'base64';
    media_type: string;
    data: string;
  };
}

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicContentBlock[];
}

export async function runAnthropicStream(opts: ProviderRunOptions): Promise<ProviderRunResult> {
  const baseUrl = opts.baseUrl.replace(/\/+$/, '');
  const endpoint = baseUrl.endsWith('/v1') ? `${baseUrl}/messages` : `${baseUrl}/v1/messages`;
  const toolLookup = buildToolLookup(opts.tools);

  const apiMessages: AnthropicMessage[] = opts.messages.map((m) => {
    if (m.role === 'user') {
      const blocks: AnthropicContentBlock[] = [];
      for (const att of m.attachments || []) {
        if (att.kind === 'image' && att.dataUrl) {
          const parsed = parseDataUrl(att.dataUrl);
          if (parsed) {
            blocks.push({
              type: 'image',
              source: { type: 'base64', media_type: parsed.mimeType, data: parsed.base64 },
            });
          }
        } else if (att.kind === 'video') {
          const frames = att.frames?.length ? att.frames : att.dataUrl ? [att.dataUrl] : [];
          const sheets = frames.slice(0, 12);
          const dur = att.durationSec
            ? `${Math.floor(att.durationSec / 60)}:${String(Math.round(att.durationSec % 60)).padStart(2, '0')}`
            : 'unknown';
          const totalFrames = att.sampledFrames || sheets.length;
          blocks.push({
            type: 'text',
            text: `[VIDEO ATTACHMENT: "${att.name}" | Duration: ${dur} | ${totalFrames} chronological frames packed into ${sheets.length} numbered contact-sheet grid image(s) below. Each grid cell is labeled "#N M:SS" left-to-right, top-to-bottom. Analyze this as a continuous video using those numbered frames and timestamps—do not claim you cannot view videos.]`,
          });
          for (const frame of sheets) {
            const parsed = parseDataUrl(frame);
            if (parsed) {
              blocks.push({
                type: 'image',
                source: { type: 'base64', media_type: parsed.mimeType, data: parsed.base64 },
              });
            }
          }
        }
      }
      const combinedText = `${m.content}${formatTextAttachments(m.attachments)}`.trim();
      if (combinedText) {
        blocks.push({ type: 'text', text: combinedText });
      }
      return {
        role: 'user',
        content: blocks.length ? blocks : [{ type: 'text', text: ' ' }],
      };
    }
    return {
      role: 'assistant',
      content: formatAssistantMessageWithToolHistory(m),
    };
  });

  const toolDefs = opts.tools.map((t) => ({
    name: encodeToolName(t.serverName, t.name),
    description: `[${t.serverName}] ${t.description || t.name}`,
    input_schema: t.inputSchema || { type: 'object', properties: {} },
  }));

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let thinkingStart: number | null = null;
  let totalThinkingMs = 0;
  let finalCompleted = true;
  let finalStopReason: string | null = null;
  let finalTruncated = false;

  // Agentic MCP tool loop
  for (let turn = 0; turn < MAX_AGENT_TURNS; turn++) {
    if (opts.signal.aborted) break;
    const isFinalWrapUpTurn = turn === MAX_AGENT_TURNS - 1;

    const body: Record<string, unknown> = {
      model: opts.model,
      max_tokens: opts.thinkingEnabled ? Math.max(opts.thinkingBudget + 4096, 8192) : 8192,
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

    if (opts.systemPrompt?.trim()) {
      body.system = opts.systemPrompt.trim();
    }

    if (opts.thinkingEnabled) {
      body.thinking = {
        type: 'enabled',
        budget_tokens: Math.max(1024, Math.min(opts.thinkingBudget || 4096, 32000)),
      };
    } else if (toolDefs.length > 0) {
      body.temperature = 0.2;
    }

    if (toolDefs.length > 0 && !isFinalWrapUpTurn) {
      body.tools = toolDefs;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': opts.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
      signal: opts.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(formatApiError(res.status, errText));
    }

    const blockMap = new Map<
      number,
      { type: string; text: string; thinking: string; signature: string; id: string; name: string; inputJson: string }
    >();
    let stopReason: string | null = null;
    let sawMessageStop = false;

    for await (const evt of readSseStream(res, opts.signal)) {
      if (!evt.data || evt.data === '[DONE]') continue;
      let payload: Record<string, any>;
      try {
        payload = JSON.parse(evt.data);
      } catch {
        continue;
      }

      if (payload.type === 'error') {
        throw new Error(payload.error?.message || 'Anthropic stream error');
      }

      if (payload.type === 'message_start' && payload.message?.usage) {
        totalInputTokens += payload.message.usage.input_tokens || 0;
      } else if (payload.type === 'message_stop') {
        sawMessageStop = true;
      } else if (payload.type === 'message_delta') {
        if (payload.delta?.stop_reason) stopReason = payload.delta.stop_reason;
        if (payload.usage?.output_tokens) totalOutputTokens += payload.usage.output_tokens;
      } else if (payload.type === 'content_block_start') {
        const idx = payload.index as number;
        const cb = payload.content_block;
        blockMap.set(idx, {
          type: cb.type,
          text: cb.text || '',
          thinking: cb.thinking || '',
          signature: '',
          id: cb.id || '',
          name: cb.name || '',
          inputJson: '',
        });
        if (cb.type === 'thinking' && thinkingStart === null) {
          thinkingStart = Date.now();
        }
      } else if (payload.type === 'content_block_delta') {
        const idx = payload.index as number;
        const blk = blockMap.get(idx);
        const delta = payload.delta;
        if (!blk || !delta) continue;

        if (delta.type === 'thinking_delta' && delta.thinking) {
          blk.thinking += delta.thinking;
          opts.callbacks.onThinkingDelta(delta.thinking);
        } else if (delta.type === 'signature_delta' && delta.signature) {
          blk.signature += delta.signature;
        } else if (delta.type === 'text_delta' && delta.text) {
          if (thinkingStart !== null) {
            totalThinkingMs += Date.now() - thinkingStart;
            thinkingStart = null;
          }
          blk.text += delta.text;
          opts.callbacks.onTextDelta(delta.text);
        } else if (delta.type === 'input_json_delta' && delta.partial_json) {
          blk.inputJson += delta.partial_json;
        }
      } else if (payload.type === 'content_block_stop') {
        const blk = blockMap.get(payload.index as number);
        if (blk?.type === 'thinking' && thinkingStart !== null) {
          totalThinkingMs += Date.now() - thinkingStart;
          thinkingStart = null;
        }
      }
    }

    const assistantBlocks: AnthropicContentBlock[] = [];
    const toolUses: { id: string; encodedName: string; args: Record<string, unknown> }[] = [];

    for (const [, blk] of [...blockMap.entries()].sort((a, b) => a[0] - b[0])) {
      if (blk.type === 'thinking') {
        assistantBlocks.push({
          type: 'thinking',
          thinking: blk.thinking,
          ...(blk.signature ? { signature: blk.signature } : {}),
        });
      } else if (blk.type === 'text' && blk.text) {
        assistantBlocks.push({ type: 'text', text: blk.text });
      } else if (blk.type === 'tool_use') {
        const parsedArgs = safeParseToolArgs(blk.inputJson);
        assistantBlocks.push({
          type: 'tool_use',
          id: blk.id,
          name: blk.name,
          input: parsedArgs,
        });
        toolUses.push({ id: blk.id, encodedName: blk.name, args: parsedArgs });
      }
    }

    const completedNormally = sawMessageStop || stopReason !== null;
    finalStopReason = stopReason;
    finalTruncated = stopReason === 'max_tokens';

    if (stopReason !== 'tool_use' || toolUses.length === 0) {
      finalCompleted = completedNormally;
      break;
    }
    if (!sawMessageStop || !completedNormally || finalTruncated) {
      throw new Error(
        finalTruncated
          ? 'Response was truncated while generating a tool call.'
          : 'Response stream ended unexpectedly while generating a tool call.'
      );
    }

    apiMessages.push({ role: 'assistant', content: assistantBlocks });
    const toolResults: AnthropicContentBlock[] = [];

    for (const tu of toolUses) {
      const info = toolLookup.get(tu.encodedName);
      const record: ToolCallRecord = {
        id: tu.id,
        serverName: info?.serverName || 'mcp',
        toolName: info?.name || tu.encodedName,
        args: tu.args,
        status: 'running',
      };
      opts.callbacks.onToolCallStart(record);

      const execRes = await opts.callbacks.executeTool(tu.encodedName, tu.args);
      const updated: ToolCallRecord = {
        ...record,
        serverName: execRes.serverName,
        toolName: execRes.rawToolName,
        status: execRes.denied ? 'denied' : execRes.isError ? 'error' : 'completed',
        result: execRes.result,
        isError: execRes.isError,
      };
      opts.callbacks.onToolCallUpdate(updated);

      const resultContent: string | AnthropicContentBlock[] =
        execRes.images && execRes.images.length > 0
          ? [
              { type: 'text', text: execRes.result || '(screenshot captured)' },
              ...execRes.images
                .map((img) => parseDataUrl(img))
                .filter((p): p is { mimeType: string; base64: string } => Boolean(p))
                .map((p) => ({
                  type: 'image' as const,
                  source: { type: 'base64' as const, media_type: p.mimeType, data: p.base64 },
                })),
            ]
          : execRes.result || '(no output)';

      toolResults.push({
        type: 'tool_result',
        tool_use_id: tu.id,
        content: resultContent,
        is_error: execRes.isError,
      });
    }

    apiMessages.push({ role: 'user', content: toolResults });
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
