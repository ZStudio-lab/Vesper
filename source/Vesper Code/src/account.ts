import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DEFAULT_PROVIDERS } from '../../electron/defaults';
import { ModelInfo, ProviderConfig, ProviderId } from '../../shared/types';
import { normalizeModelInfo } from '../../shared/modelNaming';
import { CliAuthSession } from './auth';
import { loadLocalKeys } from './config';

const GIST_FILENAME = 'vesper-cloud-sync.json';
const GIST_DESCRIPTION = 'Vesper Desktop Cloud Sync (Private)';
const GITHUB_API = 'https://api.github.com';

export const ACCOUNT_REFRESH_INTERVAL_MS = 5 * 60_000;
export const MODEL_REFRESH_INTERVAL_MS = 10 * 60_000;

export type ProviderSource = 'account' | 'cache' | 'defaults';

export interface AccountPreferences {
  defaultProviderId?: ProviderId;
  defaultModel?: string;
  globalInstructions?: string;
}

export interface AccountSnapshot {
  providers: ProviderConfig[];
  keys: Partial<Record<ProviderId, string>>;
  defaultProviderId?: ProviderId;
  defaultModel?: string;
  globalInstructions?: string;
  source: ProviderSource;
  fetchedAt?: number;
  updatedAt?: number;
  gistId?: string;
  etag?: string;
}

export interface AccountSyncResult {
  found: boolean;
  notModified: boolean;
  snapshot: AccountSnapshot;
}

type RawProviderEntry = Omit<ProviderConfig, 'hasKey' | 'keyPreview'>;

interface AccountCacheFile {
  version: 1;
  gistId: string;
  etag?: string;
  fetchedAt: number;
  updatedAt?: number;
  providers: RawProviderEntry[];
  encryptedApiKeys?: string;
  preferences?: AccountPreferences;
}

interface AccountPayload {
  providers?: RawProviderEntry[];
  encryptedApiKeys?: string;
  preferences?: Partial<AccountPreferences>;
  updatedAt?: number;
}

interface LiveModelEntry {
  models: ModelInfo[];
  fetchedAt: number;
}

interface LiveModelsCacheFile {
  version: 1;
  providers: Record<string, LiveModelEntry>;
}

export interface ModelChange {
  providerId: ProviderId;
  providerName: string;
  added: ModelInfo[];
  removed: ModelInfo[];
}

export interface CatalogDiff {
  addedProviders: Array<{ id: ProviderId; name: string; modelCount: number }>;
  removedProviders: Array<{ id: ProviderId; name: string }>;
  modelChanges: ModelChange[];
  addedModels: number;
  removedModels: number;
  hasChanges: boolean;
}

function codeDir(): string {
  return path.join(os.homedir(), '.vesper-code');
}

function accountCachePath(): string {
  return path.join(codeDir(), 'account-cache.json');
}

function liveModelsCachePath(): string {
  return path.join(codeDir(), 'models-cache.json');
}

function ensureCodeDir(): void {
  try {
    fs.mkdirSync(codeDir(), { recursive: true });
  } catch {}
}

function stripProviderRuntimeFields(p: ProviderConfig): RawProviderEntry {
  const { hasKey: _hasKey, keyPreview: _keyPreview, ...rest } = p;
  return rest;
}

function deriveVaultKey(uid: string): Buffer {
  return crypto.createHash('sha256').update(`vesper-vault-v1:${uid}`, 'utf8').digest();
}

function decryptApiKeys(blob: string | undefined, uid: string): Partial<Record<ProviderId, string>> {
  if (!blob || !blob.includes('.')) return {};
  try {
    const [ivB64, combinedB64] = blob.split('.', 2);
    const iv = Buffer.from(ivB64, 'base64');
    const combined = Buffer.from(combinedB64, 'base64');
    if (combined.length <= 16) return {};
    const enc = combined.subarray(0, combined.length - 16);
    const tag = combined.subarray(combined.length - 16);
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveVaultKey(uid), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plain) as Record<string, unknown>;
    const out: Partial<Record<ProviderId, string>> = {};
    for (const [k, v] of Object.entries(parsed || {})) {
      if (typeof v === 'string' && v.trim()) out[k as ProviderId] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

function normalizeProviderModels(p: ProviderConfig): ProviderConfig {
  return {
    ...p,
    models: Array.isArray(p.models)
      ? p.models
          .map((m: any) => normalizeModelInfo(String(m?.id || '').trim(), p.id, m?.name))
          .filter((m: any) => m.id)
      : [],
  };
}

/**
 * Merges an account provider list onto the built-in catalog. Built-in
 * providers keep their defaults for any missing fields, custom providers are
 * appended, and every model gets normalized metadata.
 */
export function mergeProviderCatalog(savedProviders: unknown = []): ProviderConfig[] {
  const baseProviders: ProviderConfig[] = DEFAULT_PROVIDERS.map((p) => ({
    ...p,
    hasKey: false,
    keyPreview: '',
  }));
  const saved = (Array.isArray(savedProviders) ? savedProviders : []).filter(
    (p: any) => p && typeof p === 'object' && typeof p.id === 'string' && p.id.trim()
  ) as ProviderConfig[];

  const merged: ProviderConfig[] = baseProviders.map((def) => {
    const found = saved.find((p) => p.id === def.id);
    if (!found) return normalizeProviderModels(def);
    const models =
      Array.isArray(found.models) && found.models.length > 0 ? found.models : def.models;
    return normalizeProviderModels({
      ...def,
      ...found,
      models,
      hasKey: false,
      keyPreview: '',
    });
  });
  for (const sp of saved) {
    if (!merged.some((m) => m.id === sp.id)) {
      merged.push(normalizeProviderModels({ ...sp, hasKey: false, keyPreview: '' }));
    }
  }
  return merged;
}

function extractPreferences(raw: unknown): AccountPreferences | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const p = raw as Record<string, unknown>;
  const out: AccountPreferences = {};
  if (typeof p.defaultProviderId === 'string' && p.defaultProviderId.trim()) {
    out.defaultProviderId = p.defaultProviderId.trim() as ProviderId;
  }
  if (typeof p.defaultModel === 'string' && p.defaultModel.trim()) {
    out.defaultModel = p.defaultModel.trim();
  }
  if (typeof p.globalInstructions === 'string') {
    out.globalInstructions = p.globalInstructions;
  }
  return out;
}

function readAccountCache(): AccountCacheFile | null {
  try {
    const file = accountCachePath();
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<AccountCacheFile>;
    if (!raw || typeof raw !== 'object') return null;
    if (!Array.isArray(raw.providers)) return null;
    if (typeof raw.gistId !== 'string' || !raw.gistId) return null;
    return {
      version: 1,
      gistId: raw.gistId,
      etag: typeof raw.etag === 'string' ? raw.etag : undefined,
      fetchedAt: typeof raw.fetchedAt === 'number' ? raw.fetchedAt : 0,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : undefined,
      providers: raw.providers as RawProviderEntry[],
      encryptedApiKeys: typeof raw.encryptedApiKeys === 'string' ? raw.encryptedApiKeys : undefined,
      preferences: extractPreferences(raw.preferences),
    };
  } catch {
    return null;
  }
}

function writeAccountCache(cache: AccountCacheFile): void {
  try {
    ensureCodeDir();
    const target = accountCachePath();
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmp, target);
    try {
      fs.chmodSync(target, 0o600);
    } catch {}
  } catch {}
}

function readLiveModelsCache(): Record<string, LiveModelEntry> {
  try {
    const file = liveModelsCachePath();
    if (!fs.existsSync(file)) return {};
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<LiveModelsCacheFile>;
    const providers = raw?.providers;
    if (!providers || typeof providers !== 'object') return {};
    const out: Record<string, LiveModelEntry> = {};
    for (const [pid, entry] of Object.entries(providers)) {
      const e = entry as Partial<LiveModelEntry> | undefined;
      if (!e || !Array.isArray(e.models) || typeof e.fetchedAt !== 'number') continue;
      out[pid] = { models: e.models as ModelInfo[], fetchedAt: e.fetchedAt };
    }
    return out;
  } catch {
    return {};
  }
}

function writeLiveModelsCache(providers: Record<string, LiveModelEntry>): void {
  try {
    ensureCodeDir();
    const file: LiveModelsCacheFile = { version: 1, providers };
    fs.writeFileSync(liveModelsCachePath(), JSON.stringify(file, null, 2), 'utf8');
  } catch {}
}

export function saveLiveModelEntries(
  entries: Array<{ providerId: ProviderId; models: ModelInfo[]; fetchedAt: number }>
): void {
  if (!entries.length) return;
  const cache = readLiveModelsCache();
  for (const entry of entries) {
    if (!entry.providerId || !Array.isArray(entry.models)) continue;
    cache[entry.providerId] = {
      models: entry.models,
      fetchedAt: entry.fetchedAt || Date.now(),
    };
  }
  writeLiveModelsCache(cache);
}

export function clearAccountData(): void {
  for (const file of [accountCachePath(), liveModelsCachePath()]) {
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch {}
  }
}

function applyLiveModels(
  providers: ProviderConfig[],
  liveCache: Record<string, LiveModelEntry>,
  accountStamp: number
): ProviderConfig[] {
  return providers.map((p) => {
    const entry = liveCache[p.id];
    if (!entry || !Array.isArray(entry.models) || !entry.models.length) return p;
    if (!(entry.fetchedAt > accountStamp)) return p;
    const models = entry.models
      .map((m: any) => normalizeModelInfo(String(m?.id || '').trim(), p.id, m?.name))
      .filter((m: any) => m.id);
    return models.length ? { ...p, models } : p;
  });
}

function snapshotFromCache(
  cache: AccountCacheFile,
  session: CliAuthSession | null | undefined,
  opts?: { source?: ProviderSource; fetchedAt?: number }
): AccountSnapshot {
  const providersBase = mergeProviderCatalog(cache.providers);
  const live = readLiveModelsCache();
  const accountStamp = cache.updatedAt || cache.fetchedAt || 0;
  const providers = applyLiveModels(providersBase, live, accountStamp);
  const accountKeys = session ? decryptApiKeys(cache.encryptedApiKeys, session.user.uid) : {};
  const keys: Partial<Record<ProviderId, string>> = { ...accountKeys, ...loadLocalKeys() };
  const prefs = cache.preferences || {};
  return {
    providers,
    keys,
    defaultProviderId: prefs.defaultProviderId,
    defaultModel: prefs.defaultModel,
    globalInstructions: prefs.globalInstructions,
    source: opts?.source || 'cache',
    fetchedAt: opts?.fetchedAt ?? cache.fetchedAt,
    updatedAt: cache.updatedAt,
    gistId: cache.gistId,
    etag: cache.etag,
  };
}

/**
 * Synchronous bootstrap used before the first render. Reads the last synced
 * account snapshot from disk (providers + encrypted keys) and falls back to
 * the built-in provider catalog when nothing has been synced yet.
 */
export function loadAccountBootstrap(session?: CliAuthSession | null): AccountSnapshot {
  const cache = readAccountCache();
  if (cache) return snapshotFromCache(cache, session);
  return {
    providers: mergeProviderCatalog([]),
    keys: loadLocalKeys(),
    source: 'defaults',
  };
}

async function githubError(res: Response, label: string): Promise<Error> {
  const body = await res.text().catch(() => '');
  const detail = body ? `: ${body.slice(0, 180)}` : '';
  return new Error(`${label} (${res.status})${detail}`);
}

/**
 * Fetches the provider list, preferences, and encrypted API keys from the
 * signed-in user's private Vesper cloud-sync gist (the same account data the
 * desktop app writes). Results are cached under ~/.vesper-code.
 */
export async function fetchAccountSnapshot(
  session: CliAuthSession,
  opts?: { signal?: AbortSignal }
): Promise<AccountSyncResult> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Vesper-Code',
  };
  const signal = opts?.signal;

  const listRes = await fetch(`${GITHUB_API}/gists?per_page=100`, { headers, signal });
  if (!listRes.ok) {
    throw await githubError(listRes, 'Failed to list account cloud sync');
  }
  const scopesHeader = listRes.headers.get('x-oauth-scopes');
  if (scopesHeader !== null) {
    const scopes = scopesHeader.split(/[,\s]+/).filter(Boolean);
    if (scopes.length > 0 && !scopes.includes('gist')) {
      throw new Error(
        'GitHub session lacks "gist" permission. Sign out and sign in again with GitHub.'
      );
    }
  }
  const gists = (await listRes.json()) as Array<{
    id: string;
    description?: string;
    files?: Record<string, { filename?: string }>;
  }>;
  const existing = gists.find(
    (g) => g.files?.[GIST_FILENAME] || g.description === GIST_DESCRIPTION
  );
  if (!existing) {
    return { found: false, notModified: false, snapshot: loadAccountBootstrap(session) };
  }

  const cached = readAccountCache();
  const detailHeaders: Record<string, string> = { ...headers };
  if (cached && cached.gistId === existing.id && cached.etag) {
    detailHeaders['If-None-Match'] = cached.etag;
  }
  const detailRes = await fetch(`${GITHUB_API}/gists/${existing.id}`, {
    headers: detailHeaders,
    signal,
  });
  if (detailRes.status === 304 && cached && cached.gistId === existing.id) {
    return {
      found: true,
      notModified: true,
      snapshot: snapshotFromCache(cached, session, {
        source: 'account',
        fetchedAt: Date.now(),
      }),
    };
  }
  if (!detailRes.ok) {
    throw await githubError(detailRes, 'Failed to fetch account cloud sync');
  }

  const detail = (await detailRes.json()) as {
    files?: Record<
      string,
      { content?: string; truncated?: boolean; raw_url?: string }
    >;
    updated_at?: string;
  };
  const fileInfo = detail.files?.[GIST_FILENAME];
  let content = fileInfo?.content;
  if (!content || fileInfo?.truncated) {
    const rawUrl =
      fileInfo?.raw_url ||
      `https://api.github.com/gists/${existing.id}`;
    const rawRes = await fetch(rawUrl, {
      headers: { ...headers, Accept: 'application/vnd.github.raw' },
      signal,
    });
    if (!rawRes.ok) {
      throw await githubError(rawRes, 'Failed to download account cloud sync');
    }
    content = await rawRes.text();
  }

  let payload: AccountPayload;
  try {
    payload = JSON.parse(content || '{}') as AccountPayload;
  } catch {
    throw new Error('Vesper account sync data is not valid JSON.');
  }
  if (!payload || typeof payload !== 'object') payload = {};

  const cachedForSameGist = cached && cached.gistId === existing.id ? cached : null;
  const rawProviders =
    Array.isArray(payload.providers) && payload.providers.length > 0
      ? payload.providers
      : cachedForSameGist?.providers || [];
  const providersBase = mergeProviderCatalog(rawProviders);
  const preferencesFromPayload =
    payload.preferences && typeof payload.preferences === 'object'
      ? extractPreferences(payload.preferences)
      : cachedForSameGist?.preferences;
  const preferences: AccountPreferences = preferencesFromPayload || {};

  const updatedAt =
    typeof payload.updatedAt === 'number'
      ? payload.updatedAt
      : detail.updated_at
        ? Date.parse(detail.updated_at) || undefined
        : undefined;
  const fetchedAt = Date.now();
  const encryptedApiKeys =
    typeof payload.encryptedApiKeys === 'string' ? payload.encryptedApiKeys : undefined;
  const etag = detailRes.headers.get('etag') || undefined;

  const nextCache: AccountCacheFile = {
    version: 1,
    gistId: existing.id,
    etag,
    fetchedAt,
    updatedAt,
    providers: providersBase.map(stripProviderRuntimeFields),
    encryptedApiKeys,
    preferences,
  };
  writeAccountCache(nextCache);

  const live = readLiveModelsCache();
  const providers = applyLiveModels(providersBase, live, updatedAt || fetchedAt);
  const accountKeys = decryptApiKeys(encryptedApiKeys, session.user.uid);
  const keys: Partial<Record<ProviderId, string>> = { ...accountKeys, ...loadLocalKeys() };

  return {
    found: true,
    notModified: false,
    snapshot: {
      providers,
      keys,
      defaultProviderId: preferences.defaultProviderId,
      defaultModel: preferences.defaultModel,
      globalInstructions: preferences.globalInstructions,
      source: 'account',
      fetchedAt,
      updatedAt,
      gistId: existing.id,
      etag,
    },
  };
}

/**
 * Convenience loader for non-interactive mode: try the account, fall back to
 * the cached/default catalog when offline or when no sync exists.
 */
export async function resolveAccountSnapshot(
  session: CliAuthSession | null,
  opts?: { signal?: AbortSignal }
): Promise<AccountSnapshot> {
  if (!session) return loadAccountBootstrap(null);
  try {
    const res = await fetchAccountSnapshot(session, opts);
    if (res.found) return res.snapshot;
  } catch {}
  return loadAccountBootstrap(session);
}

function modelIdKey(models: ModelInfo[] | undefined): string {
  return (models || [])
    .map((m) => String(m?.id || ''))
    .sort()
    .join('\u0000');
}

export function diffCatalogs(previous: ProviderConfig[], next: ProviderConfig[]): CatalogDiff {
  const prevMap = new Map(previous.map((p) => [p.id, p]));
  const nextMap = new Map(next.map((p) => [p.id, p]));
  const addedProviders: CatalogDiff['addedProviders'] = [];
  const removedProviders: CatalogDiff['removedProviders'] = [];
  const modelChanges: ModelChange[] = [];
  let addedModels = 0;
  let removedModels = 0;

  for (const p of next) {
    if (!prevMap.has(p.id)) {
      addedProviders.push({ id: p.id, name: p.name, modelCount: p.models.length });
    }
  }
  for (const p of previous) {
    if (!nextMap.has(p.id)) {
      removedProviders.push({ id: p.id, name: p.name });
    }
  }

  for (const p of next) {
    const prev = prevMap.get(p.id);
    if (!prev) continue;
    const prevIds = new Set((prev.models || []).map((m) => m.id));
    const nextIds = new Set((p.models || []).map((m) => m.id));
    const added = (p.models || []).filter((m) => !prevIds.has(m.id));
    const removed = (prev.models || []).filter((m) => !nextIds.has(m.id));
    if (added.length || removed.length) {
      addedModels += added.length;
      removedModels += removed.length;
      modelChanges.push({
        providerId: p.id,
        providerName: p.name || p.id,
        added,
        removed,
      });
    }
  }

  return {
    addedProviders,
    removedProviders,
    modelChanges,
    addedModels,
    removedModels,
    hasChanges:
      addedProviders.length > 0 ||
      removedProviders.length > 0 ||
      modelChanges.length > 0,
  };
}

function formatModelNames(models: ModelInfo[], limit = 4): string {
  const names = models.map((m) => (m.name || m.id || '').trim()).filter(Boolean);
  if (!names.length) return '';
  if (names.length <= limit) return names.join(', ');
  return `${names.slice(0, limit).join(', ')} +${names.length - limit} more`;
}

export function formatCatalogDiff(diff: CatalogDiff): string {
  const lines: string[] = [];
  if (diff.addedProviders.length) {
    lines.push(
      `  Providers added: ${diff.addedProviders
        .map((p) => `${p.name} (${p.id})${p.modelCount ? ` · ${p.modelCount} models` : ''}`)
        .join(', ')}`
    );
  }
  if (diff.removedProviders.length) {
    lines.push(
      `  Providers removed: ${diff.removedProviders
        .map((p) => `${p.name} (${p.id})`)
        .join(', ')}`
    );
  }
  for (const ch of diff.modelChanges) {
    const parts: string[] = [];
    if (ch.added.length) {
      parts.push(`+${ch.added.length} added (${formatModelNames(ch.added)})`);
    }
    if (ch.removed.length) {
      parts.push(`-${ch.removed.length} removed (${formatModelNames(ch.removed)})`);
    }
    if (parts.length) lines.push(`  ${ch.providerName}: ${parts.join(', ')}`);
  }
  return lines.join('\n');
}

export function modelCatalogSignature(providers: ProviderConfig[]): string {
  return providers
    .map((p) =>
      [
        p.id,
        p.name,
        p.enabled ? '1' : '0',
        p.baseUrl,
        p.requiresKey ? '1' : '0',
        p.isCustom ? '1' : '0',
        (p.models || [])
          .map((m) => `${m.id}:${m.name || ''}`)
          .sort()
          .join(','),
      ].join('|')
    )
    .join('\n');
}
