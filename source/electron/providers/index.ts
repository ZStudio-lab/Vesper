import { normalizeModelInfo } from '../../shared/modelNaming';
import { Message, MessageUsage, ModelInfo, ProviderConfig, ProviderId } from '../../shared/types';
import { runAnthropicStream } from './anthropic';
import { resolveGeminiBaseUrl, runGeminiStream } from './gemini';
import { runOpenAIStream } from './openai';
import { ProviderRunOptions, ProviderRunResult, ProviderStreamCallbacks } from './types';

const MAX_AUTO_CONTINUATIONS = 3;
const AUTO_CONTINUE_PROMPT =
  'Your previous response was cut off unexpectedly before it finished. Continue exactly where you left off. Do not repeat any text already written and do not add commentary about the interruption.';

async function invokeProviderStream(
  providerId: ProviderId,
  opts: ProviderRunOptions,
  apiFormat?: 'openai' | 'anthropic'
): Promise<ProviderRunResult> {
  if (apiFormat === 'anthropic' || providerId === 'anthropic' || providerId === 'custom-anthropic') {
    return runAnthropicStream(opts);
  }
  switch (providerId) {
    case 'gemini':
      return runGeminiStream(opts);
    case 'openrouter':
      return runOpenAIStream(opts, {
        'HTTP-Referer': 'https://vesper.desktop',
        'X-Title': 'Vesper',
      });
    default:
      return runOpenAIStream(opts);
  }
}

function mergeAttemptUsage(
  current: MessageUsage | undefined,
  next: MessageUsage | undefined
): MessageUsage | undefined {
  if (!current && !next) return undefined;
  const inputTokens = (current?.inputTokens || 0) + (next?.inputTokens || 0);
  const outputTokens = (current?.outputTokens || 0) + (next?.outputTokens || 0);
  return {
    ...(current || {}),
    ...(next || {}),
    inputTokens: inputTokens || undefined,
    outputTokens: outputTokens || undefined,
  };
}

function waitForRetry(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs a provider stream and automatically requests the missing remainder when
 * generation stops abruptly (network drop, idle timeout, clean EOF without a
 * provider completion marker or token/limit truncation).
 *
 * Normal stops (finish_reason=stop, stop_reason=end_turn/tool_use, Gemini STOP,
 * OpenAI [DONE], user abort) are returned as-is and never retried.
 */
export async function runProviderStream(
  providerId: ProviderId,
  opts: ProviderRunOptions,
  apiFormat?: 'openai' | 'anthropic'
): Promise<ProviderRunResult> {
  let combinedUsage: MessageUsage | undefined;
  let combinedThinkingMs = 0;
  let continuationText = '';
  let lastResult: ProviderRunResult | null = null;

  for (let attempt = 0; attempt <= MAX_AUTO_CONTINUATIONS; attempt++) {
    if (opts.signal.aborted) {
      return lastResult
        ? {
            ...lastResult,
            usage: combinedUsage ?? lastResult.usage,
            thinkingDurationMs: combinedThinkingMs || lastResult.thinkingDurationMs,
          }
        : { completed: true };
    }

    let attemptText = '';
    let attemptHasToolCall = false;
    const hasContinuationContext = continuationText.trim().length > 0;
    const attemptMessages: Message[] =
      attempt === 0 || !hasContinuationContext
        ? opts.messages
        : [
            ...opts.messages,
            {
              id: `auto-continue-assistant-${attempt}-${Date.now()}`,
              role: 'assistant',
              content: continuationText,
              createdAt: Date.now(),
            },
            {
              id: `auto-continue-user-${attempt}-${Date.now()}`,
              role: 'user',
              content: AUTO_CONTINUE_PROMPT,
              createdAt: Date.now(),
            },
          ];

    const attemptCallbacks: ProviderStreamCallbacks = {
      ...opts.callbacks,
      onTextDelta: (delta) => {
        attemptText += delta;
        opts.callbacks.onTextDelta(delta);
      },
      onToolCallStart: (toolCall) => {
        attemptHasToolCall = true;
        opts.callbacks.onToolCallStart(toolCall);
      },
    };

    let result: ProviderRunResult;
    try {
      result = await invokeProviderStream(
        providerId,
        { ...opts, messages: attemptMessages, callbacks: attemptCallbacks },
        apiFormat
      );
    } catch (err) {
      if (opts.signal.aborted) throw err;
      if (attemptText) continuationText += attemptText;
      const errMsg = err instanceof Error ? err.message : String(err);
      const interruptedBeforeText =
        /stream|timed out|timeout|econnreset|etimedout|socket|network|fetch failed|terminated|premature|unexpectedly|connection/i.test(
          errMsg
        );
      const canRetry =
        attempt < MAX_AUTO_CONTINUATIONS &&
        !attemptHasToolCall &&
        (attemptText.trim().length > 0 || continuationText.trim().length > 0 || interruptedBeforeText);
      if (!canRetry) throw err;
      await waitForRetry(300);
      continue;
    }

    if (result.usage) combinedUsage = mergeAttemptUsage(combinedUsage, result.usage);
    if (result.thinkingDurationMs) combinedThinkingMs += result.thinkingDurationMs;
    lastResult = result;
    if (attemptText) continuationText += attemptText;

    const needsContinuation = result.completed === false || result.truncated === true;
    if (!needsContinuation) {
      return {
        ...result,
        usage: combinedUsage ?? result.usage,
        thinkingDurationMs: combinedThinkingMs || result.thinkingDurationMs,
        completed: true,
        truncated: false,
      };
    }

    const canContinue =
      attempt < MAX_AUTO_CONTINUATIONS &&
      !opts.signal.aborted &&
      !attemptHasToolCall &&
      (continuationText.trim().length > 0 || (attempt === 0 && attemptText.trim().length === 0));

    if (!canContinue) {
      if (result.truncated) {
        return {
          ...result,
          usage: combinedUsage ?? result.usage,
          thinkingDurationMs: combinedThinkingMs || result.thinkingDurationMs,
          completed: true,
          truncated: true,
        };
      }
      if (attemptHasToolCall) {
        return {
          ...result,
          usage: combinedUsage ?? result.usage,
          thinkingDurationMs: combinedThinkingMs || result.thinkingDurationMs,
        };
      }
      throw new Error(
        'The response stream ended unexpectedly before completion. Please try again.'
      );
    }
    await waitForRetry(300);
  }

  if (lastResult) {
    return {
      ...lastResult,
      usage: combinedUsage ?? lastResult.usage,
      thinkingDurationMs: combinedThinkingMs || lastResult.thinkingDurationMs,
    };
  }
  throw new Error('The response stream ended unexpectedly before completion.');
}

export async function fetchProviderModels(
  provider: ProviderConfig,
  apiKey: string,
  signal?: AbortSignal
): Promise<ModelInfo[]> {
  const baseUrl = provider.baseUrl.replace(/\/+$/, '');

  if (provider.id === 'ollama') {
    const rootUrl = baseUrl.replace(/\/v1$/, '');
    const res = await fetch(`${rootUrl}/api/tags`, { signal });
    if (!res.ok) throw new Error(`Ollama unreachable (${res.status})`);
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    return (data.models || []).map((m) => normalizeModelInfo(m.name, 'ollama'));
  }

  if (provider.id === 'gemini') {
    const geminiBaseUrl = resolveGeminiBaseUrl(baseUrl);
    const res = await fetch(`${geminiBaseUrl}/models?key=${encodeURIComponent(apiKey)}`, { signal });
    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText);
      throw new Error(`Gemini models failed (${res.status}): ${text}`);
    }
    const data = (await res.json()) as {
      models?: Array<{ name: string; displayName?: string; supportedGenerationMethods?: string[] }>;
    };
    const filtered = (data.models || [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => {
        const id = m.name.replace(/^models\//, '');
        return normalizeModelInfo(id, 'gemini', m.displayName);
      });
    return filtered.length ? filtered : provider.models;
  }

  if (provider.apiFormat === 'anthropic' || provider.id === 'anthropic' || provider.id === 'custom-anthropic') {
    const endpoint = baseUrl.endsWith('/v1') ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
    const res = await fetch(endpoint, {
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText);
      throw new Error(`Anthropic models failed (${res.status}): ${text}`);
    }
    const data = (await res.json()) as { data?: Array<{ id: string; display_name?: string }> };
    const mapped = (data.data || []).map((m) =>
      normalizeModelInfo(m.id, provider.id, m.display_name)
    );
    return mapped.length ? mapped : provider.models;
  }

  if (provider.id === 'perplexity') {
    return provider.models;
  }

  const endpoint = baseUrl.endsWith('/v1') ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
  const res = await fetch(endpoint, {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    signal,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`Model fetch failed (${res.status}): ${text}`);
  }
  const data = (await res.json()) as { data?: Array<{ id: string; name?: string }> };
  const list = (data.data || []).slice(0, 120).map((m) =>
    normalizeModelInfo(m.id, provider.id, m.name)
  );
  return list.length ? list : provider.models;
}
