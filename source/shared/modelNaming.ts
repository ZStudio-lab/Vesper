import { ModelInfo, ModelTier, ProviderId } from './types';

const KNOWN_ALIASES: Record<
  string,
  { name: string; shortName: string; tier: ModelTier; tagline?: string; contextWindow?: number }
> = {
  'claude-opus-4-5': {
    name: 'Claude Opus 4.5',
    shortName: 'Opus 4.5',
    tier: 'flagship',
    tagline: 'Most capable for complex work',
    contextWindow: 200000,
  },
  'claude-sonnet-4-5': {
    name: 'Claude Sonnet 4.5',
    shortName: 'Sonnet 4.5',
    tier: 'balanced',
    tagline: 'Best for everyday tasks & code',
    contextWindow: 200000,
  },
  'claude-haiku-4-5': {
    name: 'Claude Haiku 4.5',
    shortName: 'Haiku 4.5',
    tier: 'fast',
    tagline: 'Fastest for quick answers',
    contextWindow: 200000,
  },
  'claude-opus-4-1': {
    name: 'Claude Opus 4.1',
    shortName: 'Opus 4.1',
    tier: 'flagship',
    tagline: 'Deep analysis & architecture',
    contextWindow: 200000,
  },
  'claude-3-7-sonnet': {
    name: 'Claude 3.7 Sonnet',
    shortName: '3.7 Sonnet',
    tier: 'balanced',
    tagline: 'Hybrid reasoning',
    contextWindow: 200000,
  },
  'gpt-5': {
    name: 'GPT-5',
    shortName: 'GPT-5',
    tier: 'flagship',
    tagline: 'Flagship reasoning & coding',
    contextWindow: 400000,
  },
  'gpt-4.1': {
    name: 'GPT-4.1',
    shortName: 'GPT-4.1',
    tier: 'balanced',
    tagline: '1M context · sharp instruction following',
    contextWindow: 1047576,
  },
  'gpt-4o': {
    name: 'GPT-4o',
    shortName: 'GPT-4o',
    tier: 'balanced',
    tagline: 'Fast omni-modal',
    contextWindow: 128000,
  },
  o3: {
    name: 'OpenAI o3',
    shortName: 'o3',
    tier: 'reasoning',
    tagline: 'Deliberative multi-step reasoning',
    contextWindow: 200000,
  },
  'o4-mini': {
    name: 'OpenAI o4-mini',
    shortName: 'o4-mini',
    tier: 'reasoning',
    tagline: 'Fast STEM & code reasoning',
    contextWindow: 200000,
  },
  'gemini-2.5-pro': {
    name: 'Gemini 2.5 Pro',
    shortName: 'Gemini 2.5 Pro',
    tier: 'flagship',
    tagline: '1M context · deep reasoning',
    contextWindow: 1048576,
  },
  'gemini-2.5-flash': {
    name: 'Gemini 2.5 Flash',
    shortName: 'Gemini 2.5 Flash',
    tier: 'fast',
    tagline: '1M context · low-latency thinking',
    contextWindow: 1048576,
  },
  'gemini-2.5-flash-lite': {
    name: 'Gemini 2.5 Flash-Lite',
    shortName: 'Flash-Lite',
    tier: 'fast',
    tagline: 'Ultra-lightweight & fast',
    contextWindow: 1048576,
  },
  'deepseek-r1': {
    name: 'DeepSeek R1',
    shortName: 'DeepSeek R1',
    tier: 'reasoning',
    tagline: 'Open-weights chain-of-thought',
    contextWindow: 128000,
  },
  'deepseek-v3': {
    name: 'DeepSeek V3',
    shortName: 'DeepSeek V3',
    tier: 'balanced',
    tagline: 'General & coding',
    contextWindow: 128000,
  },
};

function stripModelNoise(rawId: string): string {
  // Remove provider route prefix like "anthropic/" or "models/"
  let s = rawId.replace(/^[a-z0-9_-]+\//i, '');
  // Remove ":free", ":beta", ":latest", ":extended"
  s = s.replace(/:(free|beta|latest|extended|thinking)$/i, '');
  // Remove trailing YYYYMMDD or -preview-MM-DD
  s = s.replace(/-\d{8}$/, '').replace(/-preview(-\d{2}-\d{2})?$/i, '');
  return s;
}

function titleCaseTokens(slug: string): string {
  // Handle Ollama tags like "qwen2.5-coder:7b" -> "Qwen 2.5 Coder · 7B"
  const [base, tag] = slug.split(':');
  const words = base
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => {
      if (/^(gpt|r1|v3|xl|llm|vl)$/i.test(w)) return w.toUpperCase();
      if (/^\d/.test(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    });
  // Rejoin version numbers like "Claude Opus 4 5" -> "Claude Opus 4.5" when two single digits appear
  const joined = words
    .join(' ')
    .replace(/\b(\d)\s+(\d)\b/g, '$1.$2')
    .replace(/GPT\s+(\d)/g, 'GPT-$1');
  if (tag) {
    return `${joined} · ${tag.toUpperCase()}`;
  }
  return joined;
}

export function inferTier(id: string): ModelTier {
  const lower = id.toLowerCase();
  if (/\b(o1|o3|o4|r1|qwq|reason|thinking)\b/.test(lower)) return 'reasoning';
  if (/\b(opus|pro|gpt-5|ultra|405b|235b)\b/.test(lower)) return 'flagship';
  if (/\b(haiku|mini|flash|lite|nano|7b|8b|3b|1b)\b/.test(lower)) return 'fast';
  return 'balanced';
}

export function normalizeModelInfo(
  rawId: string,
  providerId: ProviderId,
  rawDisplayName?: string
): ModelInfo {
  const cleanKey = stripModelNoise(rawId).toLowerCase();
  const known = KNOWN_ALIASES[cleanKey];

  const cleanName = known?.name || (rawDisplayName ? stripModelNoise(rawDisplayName) : titleCaseTokens(stripModelNoise(rawId)));
  const shortName = known?.shortName || cleanName.replace(/^(Claude|OpenAI|Google)\s+/i, '');
  const tier = known?.tier || inferTier(rawId);

  return {
    id: rawId,
    name: cleanName,
    shortName,
    tier,
    tagline: known?.tagline,
    providerId,
    contextWindow: known?.contextWindow,
    supportsVision: /claude|gpt-4o|gpt-4\.1|gpt-5|o4|gemini|vision|llava|gemma3|qwen2\.5vl/i.test(rawId),
    supportsThinking: /opus-4|sonnet-4|haiku-4-5|3-7-sonnet|o1|o3|o4|r1|qwq|2\.5|3\.|thinking/i.test(rawId),
    supportsTools: !/deepseek-r1$/i.test(cleanKey),
  };
}

export function formatContextWindow(tokens?: number): string | null {
  if (!tokens) return null;
  if (tokens >= 1000000) return `${Math.round(tokens / 100000) / 10}M`;
  return `${Math.round(tokens / 1000)}K`;
}

export const TIER_LABELS: Record<ModelTier, string> = {
  flagship: 'Flagship',
  balanced: 'Balanced',
  fast: 'Fast',
  reasoning: 'Reasoning',
};
