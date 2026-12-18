import { v4 as uuidv4 } from 'uuid';
import { Message, ProviderId } from '../../shared/types';
import { runProviderStream } from '../providers';

const compactionCache = new Map<string, { summary: string; savedTokens: number }>();

export function estimateMessageTokens(messages: Message[]): number {
  let chars = 0;
  let mediaCount = 0;
  for (const m of messages) {
    chars += (m.content || '').length;
    for (const tc of m.toolCalls || []) {
      chars += JSON.stringify(tc.args || {}).length + Math.min(3500, (tc.result || '').length);
    }
    for (const att of m.attachments || []) {
      if (att.kind === 'text' && att.textContent) {
        chars += att.textContent.length;
      } else if (att.kind === 'image') {
        mediaCount += 1;
      } else if (att.kind === 'video') {
        mediaCount += Math.max(1, att.frames?.length || 1);
      }
    }
  }
  return Math.round(chars / 4) + mediaCount * 1100;
}

/**
 * Strips heavy binary image/video payloads and oversized text attachments from older user turns
 * while keeping the most recent media-bearing turn intact.
 */
export function pruneOldMedia(messages: Message[], keepLatestMediaTurns = 1): Message[] {
  const mediaTurnIndices: number[] = [];
  messages.forEach((m, idx) => {
    if (
      m.role === 'user' &&
      m.attachments?.some((a) => a.kind === 'image' || a.kind === 'video' || (a.textContent && a.textContent.length > 4000))
    ) {
      mediaTurnIndices.push(idx);
    }
  });
  const keepSet = new Set(mediaTurnIndices.slice(-keepLatestMediaTurns));

  return messages.map((m, idx) => {
    if (m.role !== 'user' || !m.attachments?.length || keepSet.has(idx)) {
      return m;
    }
    const notes: string[] = [];
    const prunedAtts = m.attachments.map((att) => {
      if (att.kind === 'image' || att.kind === 'video') {
        notes.push(`[Earlier ${att.kind} attachment omitted to save tokens: ${att.name}]`);
        return { ...att, dataUrl: undefined, frames: undefined };
      }
      if (att.kind === 'text' && att.textContent && att.textContent.length > 4000) {
        notes.push(`[Earlier file truncated to save tokens: ${att.name}]`);
        return { ...att, textContent: att.textContent.slice(0, 2000) + '\n... (truncated from older turn)' };
      }
      return att;
    });
    return {
      ...m,
      content: notes.length ? `${m.content}\n${notes.join('\n')}`.trim() : m.content,
      attachments: prunedAtts,
    };
  });
}

function buildFallbackSummary(older: Message[]): string {
  const lines: string[] = [];
  for (const m of older) {
    const role = m.role === 'user' ? 'User' : 'Assistant';
    const text = (m.content || '').replace(/\s+/g, ' ').trim().slice(0, 220);
    const tools = (m.toolCalls || []).map((t) => t.toolName).join(', ');
    if (text || tools) {
      lines.push(`- ${role}: ${text}${tools ? ` [tools: ${tools}]` : ''}`);
    }
  }
  return lines.slice(-24).join('\n');
}

export async function compactMessagesIfNeeded(opts: {
  conversationId: string;
  messages: Message[];
  providerId: ProviderId;
  apiFormat?: 'openai' | 'anthropic';
  apiKey: string;
  baseUrl: string;
  model: string;
  force?: boolean;
  tokenThreshold?: number;
  keepRecentCount?: number;
}): Promise<{ messages: Message[]; didCompact: boolean; savedTokens: number; summary?: string }> {
  const keepRecent = opts.keepRecentCount ?? 6;
  const threshold = opts.tokenThreshold ?? 18_000;

  // Always prune heavy media from older turns first (free instant savings)
  const pruned = pruneOldMedia(opts.messages, 1);
  const estBefore = estimateMessageTokens(opts.messages);
  const estPruned = estimateMessageTokens(pruned);

  if (pruned.length <= keepRecent + 1) {
    return { messages: pruned, didCompact: false, savedTokens: Math.max(0, estBefore - estPruned) };
  }

  if (!opts.force && estPruned < threshold && pruned.length <= 14) {
    return { messages: pruned, didCompact: false, savedTokens: Math.max(0, estBefore - estPruned) };
  }

  const older = pruned.slice(0, pruned.length - keepRecent);
  const recent = pruned.slice(pruned.length - keepRecent);
  const cacheKey = `${opts.conversationId}:${older[older.length - 1]?.id || older.length}`;

  let summary = compactionCache.get(cacheKey)?.summary;
  if (!summary) {
    const transcript = older
      .map((m) => {
        const who = m.role === 'user' ? 'User' : 'Assistant';
        const body = (m.content || '').slice(0, 1200);
        const tools = (m.toolCalls || [])
          .map((t) => `${t.toolName}(${JSON.stringify(t.args || {}).slice(0, 120)})`)
          .join('; ');
        return `${who}: ${body}${tools ? `\n  Tools: ${tools}` : ''}`;
      })
      .join('\n\n')
      .slice(0, 24_000);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);
    let generated = '';
    try {
      await runProviderStream(
        opts.providerId,
        {
          apiKey: opts.apiKey,
          baseUrl: opts.baseUrl,
          model: opts.model,
          messages: [
            {
              id: uuidv4(),
              role: 'user',
              content: `Compress this conversation history into concise bullet points preserving user goals, key decisions, file paths, code/tool results, and open questions:\n\n${transcript}`,
              createdAt: Date.now(),
            },
          ],
          systemPrompt:
            'You are a lossless context compactor. Output ONLY concise, high-signal bullet points (max 350 words).',
          thinkingEnabled: false,
          thinkingBudget: 0,
          tools: [],
          signal: controller.signal,
          callbacks: {
            onThinkingDelta: () => {},
            onTextDelta: (d) => {
              generated += d;
            },
            onToolCallStart: () => {},
            onToolCallUpdate: () => {},
            executeTool: async () => ({ result: '', isError: true, serverName: '', rawToolName: '' }),
          },
        },
        opts.apiFormat
      );
    } catch {
      // Fall back to extractive summary below
    } finally {
      clearTimeout(timer);
    }

    summary = generated.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() || buildFallbackSummary(older);
  }

  const summaryMsg: Message = {
    id: `compacted-${older[older.length - 1]?.id || 'history'}`,
    role: 'user',
    content: `<compacted_conversation_history>\n${summary}\n</compacted_conversation_history>`,
    createdAt: older[older.length - 1]?.createdAt || Date.now(),
  };

  const compacted = [summaryMsg, ...recent];
  const estAfter = estimateMessageTokens(compacted);
  const savedTokens = Math.max(0, estBefore - estAfter);
  compactionCache.set(cacheKey, { summary, savedTokens });

  return { messages: compacted, didCompact: true, savedTokens, summary };
}
