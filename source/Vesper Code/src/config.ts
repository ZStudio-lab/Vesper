import fs from 'fs';
import os from 'os';
import path from 'path';
import { DEFAULT_PROVIDERS } from '../../electron/defaults';
import { Conversation, ModelInfo, ProviderConfig, ProviderId } from '../../shared/types';

export type PermissionMode = 'ask' | 'auto-edits' | 'plan' | 'full-auto';

export type EffortLevel = 'low' | 'medium' | 'high' | 'max';

export interface VesperCodeConfig {
  providerId: ProviderId;
  model: string;
  permissionMode: PermissionMode;
  effort: EffortLevel;
  trustedFolders: string[];
  allowedTools: string[];
  disallowedTools: string[];
  autoCompact: boolean;
  webSearchEnabled: boolean;
  thinkingEnabled: boolean;
  thinkingBudget: number;
}

const CODE_DIR = path.join(os.homedir(), '.vesper-code');
const CONFIG_PATH = path.join(CODE_DIR, 'config.json');
const KEYS_PATH = path.join(CODE_DIR, 'keys.json');
const SESSIONS_DIR = path.join(CODE_DIR, 'sessions');

function ensureDirs() {
  fs.mkdirSync(CODE_DIR, { recursive: true });
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

const ENV_KEY_MAP: Partial<Record<ProviderId, string[]>> = {
  anthropic: ['ANTHROPIC_API_KEY'],
  openai: ['OPENAI_API_KEY'],
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  xai: ['XAI_API_KEY', 'GROK_API_KEY'],
  deepseek: ['DEEPSEEK_API_KEY'],
  groq: ['GROQ_API_KEY'],
  mistral: ['MISTRAL_API_KEY'],
  perplexity: ['PERPLEXITY_API_KEY', 'PPLX_API_KEY'],
  openrouter: ['OPENROUTER_API_KEY'],
  together: ['TOGETHER_API_KEY'],
  fireworks: ['FIREWORKS_API_KEY'],
  cerebras: ['CEREBRAS_API_KEY'],
  nvidia: ['NVIDIA_API_KEY', 'NVIDIA_NIM_API_KEY'],
  'custom-openai': ['VESPER_OPENAI_API_KEY'],
  'custom-anthropic': ['VESPER_ANTHROPIC_API_KEY'],
};

/**
 * Loads API keys stored locally by Vesper Code (~/.vesper-code/keys.json) and
 * from environment variables. Account-synced keys are merged separately by
 * the account loader; the desktop app's local secrets are never read.
 */
export function loadLocalKeys(): Partial<Record<ProviderId, string>> {
  const keys: Partial<Record<ProviderId, string>> = {};

  // 1. ~/.vesper-code/keys.json
  if (fs.existsSync(KEYS_PATH)) {
    try {
      const saved = JSON.parse(fs.readFileSync(KEYS_PATH, 'utf8'));
      if (saved && typeof saved === 'object') Object.assign(keys, saved);
    } catch {}
  }

  // 2. Environment variables (highest priority)
  for (const [pid, envNames] of Object.entries(ENV_KEY_MAP)) {
    for (const envName of envNames || []) {
      const val = process.env[envName];
      if (val && val.trim()) {
        keys[pid as ProviderId] = val.trim();
        break;
      }
    }
  }

  return keys;
}

export function saveApiKey(providerId: ProviderId, apiKey: string): void {
  ensureDirs();
  let current: Partial<Record<ProviderId, string>> = {};
  if (fs.existsSync(KEYS_PATH)) {
    try {
      current = JSON.parse(fs.readFileSync(KEYS_PATH, 'utf8'));
    } catch {}
  }
  current[providerId] = apiKey.trim();
  fs.writeFileSync(KEYS_PATH, JSON.stringify(current, null, 2), 'utf8');
}

/**
 * Provider model lists returned by APIs are often alphabetical and include
 * non-chat models (embeddings, rerankers, safety classifiers, TTS) or retired
 * completion models. Picking index 0 blindly made provider switches land on
 * models that immediately fail (e.g. nvidia's first entry was a 404 starcoder).
 * Rank chat-capable models first, with a known-good preference per provider.
 */
const PREFERRED_DEFAULT_MODELS: Record<string, string[]> = {
  nvidia: [
    'nvidia/nemotron-3.5-lightning-30b-a3b',
    'nvidia/nemotron-3.5-super-vl-120b-a12b',
    'nvidia/nemotron-3-ultra-550b-a55b',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    'nvidia/nemotron-3.5-bolt-e4b',
    'qwen/qwen4-35b-a3b',
    'minimaxai/minimax-m3.1-flash',
    'moonshotai/kimi-k3.1-pro',
    'z-ai/glm-5.3-flash',
    'stepfun-ai/step-5-preview',
    'thinkingmachines/inkling-2-small',
    'thinkingmachines/inkling-2-mini',
    'poolside/laguna-xs-2.1',
  ],
};

const NON_CHAT_MODEL_RE =
  /(?:^|[^a-z0-9])(embed|embedding|embedqa|rerank|reranker|classifier|classify|guard|safety|pii|detector|decide|decider|decision|clip|nvclip|translate|translation|ocr|tts|whisper|transcribe|speech|audio|reward|calibrat(?:e|ion)|moderation|riva|nemoretriever)(?:[^a-z0-9]|$)/i;
const CHAT_FAMILY_RE =
  /(?:^|[^a-z0-9])(nemotron|llama|deepseek|qwen|gpt|claude|gemini|gemma|mistral|mixtral|kimi|moonshot|minimax|glm|laguna|step|inkling|grok|command|phi|granite|codestral|codellama)(?:[^a-z0-9]|$)/i;
const LEGACY_COMPLETION_RE =
  /(?:^|[^a-z0-9])(starcoder2?|codegen|davinci|curie|babbage|ada)(?:[^a-z0-9]|$)/i;
const CHAT_HINT_RE = /(?:^|[^a-z0-9])(instruct|chat|reasoning|reasoner|it)(?:[^a-z0-9]|$)/i;

function modelSelectionScore(m: ModelInfo, preferredIndex: Map<string, number>): number {
  const id = String(m.id || '');
  const text = `${id} ${m.name || ''} ${m.shortName || ''}`;
  let score = 0;
  const preferred = preferredIndex.get(id);
  if (preferred !== undefined) score += 1_000_000 - preferred * 10_000;
  if (NON_CHAT_MODEL_RE.test(text)) score -= 200;
  if (LEGACY_COMPLETION_RE.test(text)) score -= 25;
  if (CHAT_FAMILY_RE.test(text)) score += 20;
  if (CHAT_HINT_RE.test(text)) score += 10;
  return score;
}

export function rankModelsForProvider(
  providerId: string | undefined,
  models: ModelInfo[] | undefined
): ModelInfo[] {
  const list = Array.isArray(models) ? models : [];
  if (list.length <= 1) return list.slice();
  const preferred = PREFERRED_DEFAULT_MODELS[String(providerId || '')] || [];
  const preferredIndex = new Map(preferred.map((id, idx) => [id, idx]));
  return list
    .map((m, index) => ({ m, index, score: modelSelectionScore(m, preferredIndex) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.m);
}

export function pickDefaultModel(
  provider: Pick<ProviderConfig, 'id' | 'models'> | undefined | null
): string {
  if (!provider) return '';
  const ranked = rankModelsForProvider(provider.id, provider.models);
  return ranked[0]?.id || provider.models?.[0]?.id || '';
}

export function loadConfig(preloaded?: {
  providers?: ProviderConfig[];
  keys?: Partial<Record<ProviderId, string>>;
  defaultProviderId?: ProviderId;
  defaultModel?: string;
}): VesperCodeConfig {
  const providers = preloaded?.providers?.length
    ? preloaded.providers
    : DEFAULT_PROVIDERS.map((p) => ({ ...p, hasKey: false, keyPreview: '' }));
  const keys = preloaded?.keys || loadLocalKeys();

  // Pick the account default, else the first provider with a configured key,
  // else the first available provider, else anthropic.
  const hasUsableKey = (p: ProviderConfig) =>
    p.id === 'ollama' || p.requiresKey === false || Boolean(keys[p.id]);
  const preferredId = preloaded?.defaultProviderId;
  const preferredProvider = preferredId
    ? providers.find((p) => p.id === preferredId)
    : undefined;
  let fallbackProvider: ProviderId =
    preferredProvider?.id ||
    providers.find((p) => p.enabled !== false)?.id ||
    providers[0]?.id ||
    'anthropic';
  const fallbackConfig = providers.find((p) => p.id === fallbackProvider);
  if (!fallbackConfig || !hasUsableKey(fallbackConfig)) {
    const withKey =
      providers.find((p) => p.enabled !== false && hasUsableKey(p)) ||
      providers.find((p) => hasUsableKey(p));
    if (withKey) fallbackProvider = withKey.id;
  }

  const prov = providers.find((p) => p.id === fallbackProvider) || providers[0];
  const preferredModel = preloaded?.defaultModel;
  const preferredModelValid =
    prov && preferredModel && prov.models?.some((m) => m.id === preferredModel);
  const fallbackModel =
    (preferredModelValid ? preferredModel : undefined) ||
    pickDefaultModel(prov) ||
    preferredModel ||
    'claude-sonnet-4-5';

  const defaults: VesperCodeConfig = {
    providerId: fallbackProvider,
    model: fallbackModel,
    permissionMode: 'ask',
    effort: 'high',
    trustedFolders: [],
    allowedTools: [],
    disallowedTools: [],
    autoCompact: true,
    webSearchEnabled: true,
    thinkingEnabled: true,
    thinkingBudget: 10000,
  };

  if (!fs.existsSync(CONFIG_PATH)) {
    return defaults;
  }
  try {
    const saved = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    const merged = { ...defaults, ...saved } as VesperCodeConfig;
    // If saved provider no longer exists in the account provider list, fall back safely.
    if (!providers.some((p) => p.id === merged.providerId)) {
      merged.providerId = defaults.providerId;
      merged.model = defaults.model;
    } else {
      const savedProvider = providers.find((p) => p.id === merged.providerId);
      const models = savedProvider?.models || [];
      if (models.length > 0 && !models.some((m) => m.id === merged.model)) {
        // Repair legacy saves where a display name was stored instead of a model ID.
        const resolved = resolveModelAlias(merged.model, savedProvider);
        if (models.some((m) => m.id === resolved)) {
          merged.model = resolved;
        } else {
          const preferredModel = preloaded?.defaultModel;
          merged.model =
            (preferredModel && models.some((m) => m.id === preferredModel)
              ? preferredModel
              : undefined) ||
            pickDefaultModel(savedProvider) ||
            models[0].id;
        }
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function saveConfig(partial: Partial<VesperCodeConfig>, base?: VesperCodeConfig): VesperCodeConfig {
  ensureDirs();
  let saved: Partial<VesperCodeConfig> = {};
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      saved = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    }
  } catch {}
  const next = { ...(base || {}), ...saved, ...partial } as VesperCodeConfig;
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export function loadClaudeSettingsFile(workspaceRoot: string): {
  source?: string;
  model?: string;
  baseUrl?: string;
  apiKey?: string;
} {
  const candidates = [
    path.join(workspaceRoot, '.claude', 'settings.json'),
    path.join(os.homedir(), '.claude', 'settings.json'),
  ];
  for (const p of candidates) {
    if (!fs.existsSync(p)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
      const env = (raw.env || {}) as Record<string, string>;
      return {
        source: path.relative(workspaceRoot, p) || '.claude\\settings.json',
        model: raw.model || env.ANTHROPIC_MODEL || undefined,
        baseUrl: env.ANTHROPIC_BASE_URL || undefined,
        apiKey: env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_API_KEY || undefined,
      };
    } catch {}
  }
  return {};
}

export function saveSession(conv: Conversation): void {
  ensureDirs();
  const file = path.join(SESSIONS_DIR, `${conv.id}.json`);
  fs.writeFileSync(file, JSON.stringify(conv, null, 2), 'utf8');
}

export function listSessions(workspaceFolder?: string): Conversation[] {
  ensureDirs();
  try {
    const files = fs.readdirSync(SESSIONS_DIR).filter((f) => f.endsWith('.json'));
    const items: Conversation[] = [];
    for (const f of files) {
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(SESSIONS_DIR, f), 'utf8')) as Conversation;
        if (!workspaceFolder || parsed.workspaceFolder === workspaceFolder) {
          items.push(parsed);
        }
      } catch {}
    }
    return items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
}

export function findSession(idOrName: string, workspaceFolder?: string): Conversation | null {
  const all = listSessions(workspaceFolder);
  const q = idOrName.trim().toLowerCase();
  return (
    all.find((s) => s.id.toLowerCase() === q || s.id.toLowerCase().startsWith(q)) ||
    all.find((s) => (s.title || '').toLowerCase().includes(q)) ||
    null
  );
}

/**
 * Normalized key for matching user-typed model names against catalog entries:
 * case-insensitive and ignoring spaces, punctuation, and provider prefixes.
 * E.g. "Nemotron 3.5 Lightning 30B A3b", "nvidia/nemotron-3.5-lightning-30b-a3b"
 * and "Nemotron 3.5 Lightning 30b A 3b" all collapse to the same key.
 */
function compactModelKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function modelMatchKeys(m: { id: string; name?: string; shortName?: string }): string[] {
  const keys = new Set<string>();
  const id = String(m.id || '');
  const shortId = id.includes('/') ? id.slice(id.lastIndexOf('/') + 1) : id;
  for (const candidate of [id, shortId, m.name || '', m.shortName || '']) {
    const key = compactModelKey(candidate);
    if (key) keys.add(key);
  }
  return [...keys];
}

export function resolveModelAlias(input: string, provider?: ProviderConfig): string {
  const q = input.trim();
  const lower = q.toLowerCase();
  const models = provider?.models || [];
  if (!q) return pickDefaultModel(provider) || q;
  if (lower === 'default') return pickDefaultModel(provider) || q;

  const exact = models.find(
    (m) =>
      m.id.toLowerCase() === lower ||
      (m.name || '').trim().toLowerCase() === lower ||
      (m.shortName || '').trim().toLowerCase() === lower
  );
  if (exact) return exact.id;

  // Match ignoring case, spaces, punctuation, and provider prefix (so display
  // names like "Nemotron 3.5 Lightning 30B A3b" resolve to their real model ID).
  const compactQuery = compactModelKey(q);
  if (compactQuery) {
    const compact = models.find((m) => modelMatchKeys(m).includes(compactQuery));
    if (compact) return compact.id;
  }

  if (lower === 'sonnet' || lower === 'claude-sonnet') {
    return models.find((m) => m.id.toLowerCase().includes('sonnet') || (m.name || '').toLowerCase().includes('sonnet'))?.id || 'claude-sonnet-4-5';
  }
  if (lower === 'opus' || lower === 'claude-opus') {
    return models.find((m) => m.id.toLowerCase().includes('opus') || (m.name || '').toLowerCase().includes('opus'))?.id || 'claude-opus-4-1';
  }
  if (lower === 'haiku' || lower === 'claude-haiku') {
    return models.find((m) => m.id.toLowerCase().includes('haiku') || (m.name || '').toLowerCase().includes('haiku'))?.id || 'claude-haiku-4-5';
  }

  const byName = models.find((m) => (m.name || '').toLowerCase().includes(lower));
  if (byName) return byName.id;
  const byShortName = models.find((m) => (m.shortName || '').toLowerCase().includes(lower));
  if (byShortName) return byShortName.id;
  const partial = models.find((m) => m.id.toLowerCase().includes(lower));
  if (partial) return partial.id;

  return q;
}
