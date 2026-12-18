import { app, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import { normalizeModelInfo } from '../shared/modelNaming';
import {
  AppSettings,
  Conversation,
  McpServerConfig,
  MemoryItem,
  Project,
  ProviderConfig,
  ProviderId,
  ScheduledTask,
  WritingStyle,
} from '../shared/types';
import { DEFAULT_PROVIDERS, DEFAULT_SETTINGS, DEFAULT_STYLES } from './defaults';

interface PersistedData {
  settings: AppSettings;
  providers: Omit<ProviderConfig, 'hasKey' | 'keyPreview'>[];
  conversations: Conversation[];
  projects: Project[];
  styles: WritingStyle[];
  memories: MemoryItem[];
  tasks: ScheduledTask[];
  deletedConversationIds?: string[];
}

interface SecretVault {
  encrypted: boolean;
  keys: Partial<Record<ProviderId, string>>;
  githubToken?: string;
}

interface McpFileSchema {
  mcpServers: Record<
    string,
    {
      transport?: 'stdio' | 'sse' | 'http';
      command?: string;
      args?: string[];
      env?: Record<string, string>;
      url?: string;
      headers?: Record<string, string>;
      enabled?: boolean;
      autoApprove?: boolean;
    }
  >;
}

function maskKey(key: string): string {
  if (!key) return '';
  if (key.length <= 10) return '••••••••';
  return `${key.slice(0, 6)}••••${key.slice(-4)}`;
}

const MCP_SECRET_PREFIX = 'enc:v1:';
const UNSAFE_MAP_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function sanitizeMcpMap(map: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!map || typeof map !== 'object') return out;
  for (const [k, v] of Object.entries(map as Record<string, unknown>)) {
    if (UNSAFE_MAP_KEYS.has(k) || typeof v !== 'string') continue;
    out[k] = v;
  }
  return out;
}

function decryptMcpMap(map: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!map || typeof map !== 'object') return out;
  const canDecrypt = safeStorage.isEncryptionAvailable();
  for (const [k, raw] of Object.entries(map as Record<string, unknown>)) {
    if (UNSAFE_MAP_KEYS.has(k) || typeof raw !== 'string') continue;
    if (raw.startsWith(MCP_SECRET_PREFIX)) {
      if (!canDecrypt) continue;
      try {
        out[k] = safeStorage.decryptString(
          Buffer.from(raw.slice(MCP_SECRET_PREFIX.length), 'base64')
        );
      } catch {
        // Skip corrupted/unavailable encrypted secret
      }
    } else {
      out[k] = raw;
    }
  }
  return out;
}

function encryptMcpMap(map: Record<string, string> | undefined): Record<string, string> | undefined {
  if (!map) return undefined;
  const canEncrypt = safeStorage.isEncryptionAvailable();
  const entries: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(map)) {
    if (UNSAFE_MAP_KEYS.has(k) || typeof v !== 'string' || !v) continue;
    if (canEncrypt) {
      try {
        entries.push([k, MCP_SECRET_PREFIX + safeStorage.encryptString(v).toString('base64')]);
        continue;
      } catch {
        // Fall through to plaintext when OS encryption unexpectedly fails
      }
    }
    entries.push([k, v]);
  }
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export class VesperStore {
  private userDataDir: string;
  private dataPath: string;
  private secretsPath: string;
  private mcpConfigPath: string;
  private data: PersistedData;
  private apiKeys: Partial<Record<ProviderId, string>> = {};
  private githubToken: string | null = null;
  private mcpConfigs: McpServerConfig[] = [];

  constructor() {
    this.userDataDir = app.getPath('userData');
    this.dataPath = path.join(this.userDataDir, 'vesper-data.json');
    this.secretsPath = path.join(this.userDataDir, 'vesper-secrets.json');
    this.mcpConfigPath = path.join(this.userDataDir, 'vesper_config.json');

    this.ensureDir();
    this.data = this.loadData();
    const loadedSecrets = this.loadSecrets();
    this.apiKeys = loadedSecrets.keys;
    this.githubToken = loadedSecrets.githubToken;
    this.mcpConfigs = this.loadMcpConfigs();
  }

  private ensureDir() {
    if (!fs.existsSync(this.userDataDir)) {
      fs.mkdirSync(this.userDataDir, { recursive: true });
    }
  }

  private atomicWrite(filePath: string, content: string) {
    this.ensureDir();
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, content, 'utf-8');
    fs.renameSync(tmp, filePath);
  }

  private loadData(): PersistedData {
    try {
      if (fs.existsSync(this.dataPath)) {
        const raw = JSON.parse(fs.readFileSync(this.dataPath, 'utf-8')) as Partial<PersistedData>;
        const mergedProviders = DEFAULT_PROVIDERS.map((def) => {
          const saved = raw.providers?.find((p) => p.id === def.id);
          if (!saved) return def;
          return {
            ...def,
            enabled: saved.enabled ?? def.enabled,
            baseUrl: saved.baseUrl || def.baseUrl,
            models: saved.models?.length
              ? saved.models.map((m) => normalizeModelInfo(m.id, def.id, m.name))
              : def.models,
          };
        });
        const extraCustom = (raw.providers || [])
          .filter((p) => !DEFAULT_PROVIDERS.some((d) => d.id === p.id))
          .map((p) => ({
            ...p,
            isCustom: true,
            models: (p.models || []).map((m) => normalizeModelInfo(m.id, p.id, m.name)),
          }));
        return {
          settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) },
          providers: [...mergedProviders, ...extraCustom],
          conversations: Array.isArray(raw.conversations) ? raw.conversations : [],
          projects: Array.isArray(raw.projects) ? raw.projects : [],
          styles: raw.styles?.length ? raw.styles : DEFAULT_STYLES,
          memories: Array.isArray(raw.memories) ? raw.memories : [],
          tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
          deletedConversationIds: Array.isArray(raw.deletedConversationIds)
            ? raw.deletedConversationIds
            : [],
        };
      }
    } catch (err) {
      console.error('Failed to load vesper-data.json:', err);
    }
    return {
      settings: { ...DEFAULT_SETTINGS },
      providers: DEFAULT_PROVIDERS.map(({ hasKey: _h, keyPreview: _k, ...rest }) => rest),
      conversations: [],
      projects: [],
      styles: [...DEFAULT_STYLES],
      memories: [],
      tasks: [],
      deletedConversationIds: [],
    };
  }

  private saveData() {
    this.atomicWrite(this.dataPath, JSON.stringify(this.data, null, 2));
  }

  private loadSecrets(): { keys: Partial<Record<ProviderId, string>>; githubToken: string | null } {
    try {
      if (!fs.existsSync(this.secretsPath)) return { keys: {}, githubToken: null };
      const vault = JSON.parse(fs.readFileSync(this.secretsPath, 'utf-8')) as SecretVault;
      const out: Partial<Record<ProviderId, string>> = {};
      const canDecrypt = Boolean(vault.encrypted) && safeStorage.isEncryptionAvailable();
      for (const [k, val] of Object.entries(vault.keys || {})) {
        if (!val) continue;
        if (canDecrypt) {
          try {
            out[k as ProviderId] = safeStorage.decryptString(Buffer.from(val, 'base64'));
          } catch {
            // Skip corrupted/unavailable encrypted entry
          }
        } else if (!vault.encrypted) {
          out[k as ProviderId] = val;
        }
      }
      let githubToken: string | null = null;
      if (vault.githubToken) {
        if (canDecrypt) {
          try {
            githubToken = safeStorage.decryptString(Buffer.from(vault.githubToken, 'base64'));
          } catch {
            githubToken = null;
          }
        } else if (!vault.encrypted) {
          githubToken = vault.githubToken;
        }
      }
      return { keys: out, githubToken };
    } catch {
      return { keys: {}, githubToken: null };
    }
  }

  private saveSecrets() {
    const canEncrypt = safeStorage.isEncryptionAvailable();
    const encryptedKeys: Partial<Record<ProviderId, string>> = {};
    for (const [k, val] of Object.entries(this.apiKeys)) {
      if (!val) continue;
      if (canEncrypt) {
        encryptedKeys[k as ProviderId] = safeStorage.encryptString(val).toString('base64');
      } else {
        encryptedKeys[k as ProviderId] = val;
      }
    }
    let encryptedGithub: string | undefined;
    if (this.githubToken) {
      encryptedGithub = canEncrypt
        ? safeStorage.encryptString(this.githubToken).toString('base64')
        : this.githubToken;
    }
    const vault: SecretVault = {
      encrypted: canEncrypt,
      keys: encryptedKeys,
      ...(encryptedGithub ? { githubToken: encryptedGithub } : {}),
    };
    this.atomicWrite(this.secretsPath, JSON.stringify(vault, null, 2));
  }

  public getGitHubToken(): string | null {
    return this.githubToken;
  }

  public setGitHubToken(token: string | null) {
    this.githubToken = token ? token.trim() : null;
    this.saveSecrets();
  }

  private loadMcpConfigs(): McpServerConfig[] {
    try {
      if (!fs.existsSync(this.mcpConfigPath)) {
        this.atomicWrite(this.mcpConfigPath, JSON.stringify({ mcpServers: {} }, null, 2));
        return [];
      }
      const parsed = JSON.parse(fs.readFileSync(this.mcpConfigPath, 'utf-8')) as McpFileSchema;
      return Object.entries(parsed.mcpServers || {})
        .filter(([name]) => !UNSAFE_MAP_KEYS.has(name))
        .map(([name, cfg]) => ({
          name,
          transport: cfg.transport || (cfg.url ? 'sse' : 'stdio'),
          command: cfg.command,
          args: Array.isArray(cfg.args) ? cfg.args.filter((a): a is string => typeof a === 'string') : [],
          env: decryptMcpMap(cfg.env),
          url: cfg.url,
          headers: decryptMcpMap(cfg.headers),
          enabled: cfg.enabled !== false,
          autoApprove: cfg.autoApprove ?? false,
        }));
    } catch {
      return [];
    }
  }

  private saveMcpConfigs() {
    const mcpServers: McpFileSchema['mcpServers'] = {};
    for (const cfg of this.mcpConfigs) {
      if (UNSAFE_MAP_KEYS.has(cfg.name)) continue;
      const env = encryptMcpMap(cfg.env);
      const headers = encryptMcpMap(cfg.headers);
      mcpServers[cfg.name] = {
        transport: cfg.transport,
        ...(cfg.command ? { command: cfg.command } : {}),
        ...(cfg.args?.length ? { args: cfg.args } : {}),
        ...(env ? { env } : {}),
        ...(cfg.url ? { url: cfg.url } : {}),
        ...(headers ? { headers } : {}),
        enabled: cfg.enabled,
        autoApprove: cfg.autoApprove,
      };
    }
    this.atomicWrite(this.mcpConfigPath, JSON.stringify({ mcpServers }, null, 2));
  }

  public isEncryptionAvailable(): boolean {
    return safeStorage.isEncryptionAvailable();
  }

  public getSettings(): AppSettings {
    return this.data.settings;
  }

  public updateSettings(partial: Partial<AppSettings>): AppSettings {
    this.data.settings = { ...this.data.settings, ...partial };
    this.saveData();
    return this.data.settings;
  }

  public getProviders(): ProviderConfig[] {
    return this.data.providers.map((p) => {
      const key = this.apiKeys[p.id];
      const hasKey = !p.requiresKey || Boolean(key && key.trim().length > 0);
      return {
        ...p,
        hasKey,
        keyPreview: key ? maskKey(key) : undefined,
      };
    });
  }

  public getProviderRaw(id: ProviderId): { config: ProviderConfig; apiKey: string } | null {
    const found = this.getProviders().find((p) => p.id === id);
    if (!found) return null;
    return { config: found, apiKey: this.apiKeys[id] || '' };
  }

  public setProviderApiKey(id: ProviderId, apiKey: string): ProviderConfig[] {
    if (!apiKey.trim()) {
      delete this.apiKeys[id];
    } else {
      this.apiKeys[id] = apiKey.trim();
    }
    this.saveSecrets();
    return this.getProviders();
  }

  public updateProvider(
    id: ProviderId,
    updates: Partial<Pick<ProviderConfig, 'enabled' | 'baseUrl' | 'models'>>
  ): ProviderConfig[] {
    this.data.providers = this.data.providers.map((p) =>
      p.id === id ? { ...p, ...updates } : p
    );
    this.saveData();
    return this.getProviders();
  }

  public getAllApiKeys(): Partial<Record<ProviderId, string>> {
    return { ...this.apiKeys };
  }

  public mergeApiKeys(incoming: Partial<Record<ProviderId, string>>) {
    let changed = false;
    for (const [k, v] of Object.entries(incoming)) {
      const pid = k as ProviderId;
      const val = typeof v === 'string' ? v.trim() : '';
      if (val && this.apiKeys[pid] !== val) {
        this.apiKeys[pid] = val;
        changed = true;
      }
    }
    if (changed) this.saveSecrets();
  }

  public getProvidersRaw(): Omit<ProviderConfig, 'hasKey' | 'keyPreview'>[] {
    return this.data.providers.map((p) => ({ ...p }));
  }

  public mergeProvidersRaw(incoming: Omit<ProviderConfig, 'hasKey' | 'keyPreview'>[]) {
    if (!incoming.length) return;
    const updated = this.data.providers.map((local) => {
      const rem = incoming.find((r) => r.id === local.id);
      if (!rem) return local;
      return {
        ...local,
        enabled: rem.enabled ?? local.enabled,
        baseUrl: rem.baseUrl || local.baseUrl,
        models: rem.models?.length ? rem.models : local.models,
      };
    });
    const extras = incoming.filter(
      (r) => (r.isCustom || String(r.id).startsWith('custom-')) && !updated.some((l) => l.id === r.id)
    );
    this.data.providers = [...updated, ...extras.map((e) => ({ ...e, isCustom: true }))];
    this.saveData();
  }

  public addCustomProvider(
    cfg: Omit<ProviderConfig, 'hasKey' | 'keyPreview'>,
    apiKey?: string
  ): ProviderConfig[] {
    this.data.providers = [...this.data.providers, { ...cfg, isCustom: true }];
    if (apiKey && apiKey.trim()) {
      this.apiKeys[cfg.id] = apiKey.trim();
      this.saveSecrets();
    }
    this.saveData();
    return this.getProviders();
  }

  public deleteCustomProvider(id: ProviderId): ProviderConfig[] {
    this.data.providers = this.data.providers.filter((p) => p.id !== id);
    if (this.apiKeys[id]) {
      delete this.apiKeys[id];
      this.saveSecrets();
    }
    this.saveData();
    return this.getProviders();
  }

  public getConversations(): Conversation[] {
    return [...this.data.conversations].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public getDeletedConversationIds(): string[] {
    return this.data.deletedConversationIds || [];
  }

  public mergeDeletedConversationIds(ids: string[]) {
    const merged = Array.from(new Set([...(this.data.deletedConversationIds || []), ...ids])).slice(-2000);
    const deadSet = new Set(merged);
    this.data.deletedConversationIds = merged;
    this.data.conversations = this.data.conversations.filter((c) => !deadSet.has(c.id));
    this.saveData();
  }

  public upsertConversation(conv: Conversation): Conversation[] {
    if (this.data.deletedConversationIds?.includes(conv.id)) {
      return this.getConversations();
    }
    const idx = this.data.conversations.findIndex((c) => c.id === conv.id);
    if (idx >= 0) {
      this.data.conversations[idx] = conv;
    } else {
      this.data.conversations.unshift(conv);
    }
    this.saveData();
    return this.getConversations();
  }

  public deleteConversation(id: string): Conversation[] {
    this.data.conversations = this.data.conversations.filter((c) => c.id !== id);
    const nextTombstones = [...(this.data.deletedConversationIds || []), id];
    this.data.deletedConversationIds = Array.from(new Set(nextTombstones)).slice(-2000);
    this.saveData();
    return this.getConversations();
  }

  public getProjects(): Project[] {
    return [...this.data.projects].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public upsertProject(proj: Project): Project[] {
    const idx = this.data.projects.findIndex((p) => p.id === proj.id);
    if (idx >= 0) {
      this.data.projects[idx] = proj;
    } else {
      this.data.projects.unshift(proj);
    }
    this.saveData();
    return this.getProjects();
  }

  public deleteProject(id: string): Project[] {
    this.data.projects = this.data.projects.filter((p) => p.id !== id);
    this.data.conversations = this.data.conversations.map((c) =>
      c.projectId === id ? { ...c, projectId: null } : c
    );
    this.saveData();
    return this.getProjects();
  }

  public getStyles(): WritingStyle[] {
    return this.data.styles;
  }

  public upsertStyle(style: WritingStyle): WritingStyle[] {
    const idx = this.data.styles.findIndex((s) => s.id === style.id);
    if (idx >= 0) {
      this.data.styles[idx] = style;
    } else {
      this.data.styles.push(style);
    }
    this.saveData();
    return this.data.styles;
  }

  public deleteStyle(id: string): WritingStyle[] {
    this.data.styles = this.data.styles.filter((s) => s.id !== id || s.isBuiltin);
    this.saveData();
    return this.data.styles;
  }

  public getMemories(): MemoryItem[] {
    return [...this.data.memories].sort((a, b) => b.createdAt - a.createdAt);
  }

  public upsertMemory(mem: MemoryItem): MemoryItem[] {
    const idx = this.data.memories.findIndex((m) => m.id === mem.id);
    if (idx >= 0) this.data.memories[idx] = mem;
    else this.data.memories.unshift(mem);
    this.saveData();
    return this.getMemories();
  }

  public deleteMemory(id: string): MemoryItem[] {
    this.data.memories = this.data.memories.filter((m) => m.id !== id);
    this.saveData();
    return this.getMemories();
  }

  public getTasks(): ScheduledTask[] {
    return [...this.data.tasks].sort((a, b) => b.createdAt - a.createdAt);
  }

  public upsertTask(task: ScheduledTask): ScheduledTask[] {
    const idx = this.data.tasks.findIndex((t) => t.id === task.id);
    if (idx >= 0) this.data.tasks[idx] = task;
    else this.data.tasks.unshift(task);
    this.saveData();
    return this.getTasks();
  }

  public deleteTask(id: string): ScheduledTask[] {
    this.data.tasks = this.data.tasks.filter((t) => t.id !== id);
    this.saveData();
    return this.getTasks();
  }

  public getMcpConfigs(): McpServerConfig[] {
    return this.mcpConfigs;
  }

  public setMcpConfigs(configs: McpServerConfig[]): McpServerConfig[] {
    this.mcpConfigs = configs;
    this.saveMcpConfigs();
    return this.mcpConfigs;
  }

  public getMcpConfigPath(): string {
    return this.mcpConfigPath;
  }

  public importClaudeDesktopMcp(): { imported: number; configs: McpServerConfig[]; sourcePath: string } {
    const appData = process.env.APPDATA || app.getPath('appData');
    const claudePath = path.join(appData, 'Claude', 'claude_desktop_config.json');
    if (!fs.existsSync(claudePath)) {
      return { imported: 0, configs: this.mcpConfigs, sourcePath: claudePath };
    }
    const parsed = JSON.parse(fs.readFileSync(claudePath, 'utf-8')) as McpFileSchema;
    const entries = Object.entries(parsed.mcpServers || {});
    let imported = 0;
    const existingNames = new Set(this.mcpConfigs.map((c) => c.name));
    for (const [name, cfg] of entries) {
      const next: McpServerConfig = {
        name,
        transport: cfg.transport || (cfg.url ? 'sse' : 'stdio'),
        command: cfg.command,
        args: Array.isArray(cfg.args) ? cfg.args.filter((a): a is string => typeof a === 'string') : [],
        env: sanitizeMcpMap(cfg.env),
        url: cfg.url,
        headers: sanitizeMcpMap(cfg.headers),
        enabled: true,
        autoApprove: false,
      };
      if (existingNames.has(name)) {
        this.mcpConfigs = this.mcpConfigs.map((c) => (c.name === name ? next : c));
      } else {
        this.mcpConfigs.push(next);
        existingNames.add(name);
      }
      imported++;
    }
    this.saveMcpConfigs();
    return { imported, configs: this.mcpConfigs, sourcePath: claudePath };
  }
}
