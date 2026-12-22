import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Brain,
  Briefcase,
  Check,
  Cloud,
  Code2,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Heart,
  Info,
  LogIn,
  LogOut,
  Monitor,
  Palette,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { normalizeModelInfo } from '../../shared/modelNaming';
import {
  AppSettings,
  CloudUserInfo,
  Conversation,
  LanguageMode,
  McpServerConfig,
  McpServerState,
  MemoryItem,
  ProviderConfig,
  ProviderId,
} from '../../shared/types';
import { LANGUAGE_MODE_OPTIONS, SUPPORTED_LANGUAGES } from '../utils/i18n';
import { DotLoader } from './DotLoader';
import { VesperAbout } from './VesperAbout';
import { VesperMark } from './VesperMark';

export type SettingsSection =
  | 'account'
  | 'providers'
  | 'appearance'
  | 'memory'
  | 'capabilities'
  | 'notifications'
  | 'privacy'
  | 'wellbeing'
  | 'mcp'
  | 'code'
  | 'desktop'
  | 'about';

interface SettingsModalProps {
  initialTab: SettingsSection;
  settings: AppSettings;
  cloudUser: CloudUserInfo | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  onSyncNow: () => Promise<void>;
  onOpenAuthGate: () => void;
  onSignOutCloud: () => Promise<void>;
  providers: ProviderConfig[];
  memories: MemoryItem[];
  conversations: Conversation[];
  mcpConfigs: McpServerConfig[];
  mcpStates: McpServerState[];
  encryptionAvailable: boolean;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onSetProviderKey: (id: ProviderId, key: string) => Promise<void>;
  onUpdateProvider: (
    id: ProviderId,
    updates: Partial<Pick<ProviderConfig, 'enabled' | 'baseUrl' | 'models'>>
  ) => Promise<void>;
  onFetchModels: (id: ProviderId) => Promise<void>;
  onAddCustomProvider: (payload: {
    name: string;
    baseUrl: string;
    apiFormat: 'openai' | 'anthropic';
    apiKey?: string;
    defaultModelId?: string;
  }) => Promise<void>;
  onDeleteCustomProvider: (id: ProviderId) => Promise<void>;
  onUpsertMemory: (mem: MemoryItem) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onClearAllConversations: () => Promise<void>;
  onPickWorkspaceFolder: () => Promise<void>;
  onSaveMcpConfigs: (configs: McpServerConfig[]) => Promise<void>;
  onConnectMcp: (name: string) => Promise<void>;
  onDisconnectMcp: (name: string) => Promise<void>;
  onImportClaudeMcp: () => Promise<{ imported: number; sourcePath: string }>;
  onCheckForUpdate: () => Promise<{
    currentVersion: string;
    latestVersion?: string;
    hasUpdate: boolean;
    releaseUrl?: string;
    downloadUrl?: string;
    error?: string;
  }>;
  onInstallAppUpdate: (downloadUrl: string) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

const MCP_PRESETS = [
  {
    name: 'filesystem',
    desc: 'Read & write local files safely',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', 'C:\\'],
  },
  {
    name: 'sequential-thinking',
    desc: 'Structured multi-step reasoning',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-sequential-thinking'],
  },
  {
    name: 'fetch',
    desc: 'Fetch web pages & convert to Markdown',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-fetch'],
  },
  {
    name: 'memory',
    desc: 'Persistent knowledge graph MCP server',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-memory'],
  },
];

function parseMcpArgs(input: string): string[] {
  const args: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let inToken = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === '\\' && i + 1 < input.length && (input[i + 1] === quote || input[i + 1] === '\\')) {
        current += input[++i];
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      inToken = true;
    } else if (/\s/.test(ch)) {
      if (inToken || current) {
        args.push(current);
        current = '';
        inToken = false;
      }
    } else {
      current += ch;
      inToken = true;
    }
  }
  if (inToken || current) args.push(current);
  return args;
}

const NAV_ITEMS: Array<{
  id: SettingsSection;
  label: string;
  icon: React.FC<{ className?: string }>;
  dividerAfter?: boolean;
}> = [
  { id: 'account', label: 'Account', icon: User },
  { id: 'providers', label: 'BYOK & Keys', icon: CreditCard, dividerAfter: true },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'memory', label: 'Memory', icon: Sparkles },
  { id: 'capabilities', label: 'Capabilities', icon: Briefcase },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'privacy', label: 'Privacy', icon: Shield },
  { id: 'wellbeing', label: 'Wellbeing', icon: Heart, dividerAfter: true },
  { id: 'mcp', label: 'Plugins', icon: Plug },
  { id: 'code', label: 'Code', icon: Code2, dividerAfter: true },
  { id: 'desktop', label: 'Desktop app', icon: Monitor },
  { id: 'about', label: 'About', icon: Info },
];

const SECTION_META: Record<SettingsSection, { title: string; subtitle: string }> = {
  account: {
    title: 'Account',
    subtitle: 'Profile, cloud sync and how Vesper addresses you.',
  },
  providers: {
    title: 'Providers',
    subtitle: 'Connect and manage model providers, API keys and custom endpoints.',
  },
  appearance: {
    title: 'Appearance',
    subtitle: 'Customize theme, fonts, layout and accessibility.',
  },
  memory: {
    title: 'Memory',
    subtitle: 'Personalize what Vesper remembers about you.',
  },
  capabilities: {
    title: 'Capabilities',
    subtitle: 'Tools, voice, web search and advanced model features.',
  },
  notifications: {
    title: 'Notifications',
    subtitle: 'Choose what Vesper tells you and when.',
  },
  privacy: {
    title: 'Privacy',
    subtitle: 'Control local data, sync and what leaves this device.',
  },
  wellbeing: {
    title: 'Wellbeing',
    subtitle: 'Pacing and break reminders for healthier sessions.',
  },
  mcp: {
    title: 'Plugins',
    subtitle: 'Connect MCP servers and manage Vesper extensions.',
  },
  code: {
    title: 'Code',
    subtitle: 'Workspace, terminal and coding defaults.',
  },
  desktop: {
    title: 'Desktop app',
    subtitle: 'Window, shortcuts, storage and update behavior.',
  },
  about: {
    title: 'About',
    subtitle: 'Version, licenses and credits.',
  },
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab,
  settings,
  cloudUser,
  syncStatus,
  onSyncNow,
  onOpenAuthGate,
  onSignOutCloud,
  providers,
  memories,
  conversations,
  mcpConfigs,
  mcpStates,
  encryptionAvailable,
  onUpdateSettings,
  onSetProviderKey,
  onUpdateProvider,
  onFetchModels,
  onAddCustomProvider,
  onDeleteCustomProvider,
  onUpsertMemory,
  onDeleteMemory,
  onClearAllConversations,
  onPickWorkspaceFolder,
  onSaveMcpConfigs,
  onConnectMcp,
  onDisconnectMcp,
  onImportClaudeMcp,
  onCheckForUpdate,
  onInstallAppUpdate,
  onClose,
}) => {
  const [section, setSection] = useState<SettingsSection>(initialTab);
  const [navSearch, setNavSearch] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [keyDrafts, setKeyDrafts] = useState<Partial<Record<ProviderId, string>>>({});
  const [showKey, setShowKey] = useState<Partial<Record<ProviderId, boolean>>>({});
  const [baseUrlDrafts, setBaseUrlDrafts] = useState<Partial<Record<ProviderId, string>>>({});
  const [customModelDrafts, setCustomModelDrafts] = useState<Partial<Record<ProviderId, string>>>({});
  const [fetchingId, setFetchingId] = useState<ProviderId | null>(null);
  const [providerMsg, setProviderMsg] = useState<Partial<Record<ProviderId, string>>>({});
  const [selectedProviderId, setSelectedProviderId] = useState<ProviderId | null>(null);
  const [addingCustomProvider, setAddingCustomProvider] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customFormat, setCustomFormat] = useState<'openai' | 'anthropic'>('openai');
  const [customBaseUrl, setCustomBaseUrl] = useState('http://localhost:1234/v1');
  const [customKey, setCustomKey] = useState('');
  const [customModelId, setCustomModelId] = useState('');

  const [newMemoryText, setNewMemoryText] = useState('');
  const [mcpConfigPath, setMcpConfigPath] = useState('');
  const [addingMcp, setAddingMcp] = useState(false);
  const [mcpName, setMcpName] = useState('');
  const [mcpTransport, setMcpTransport] = useState<'stdio' | 'sse' | 'http'>('stdio');
  const [mcpCommand, setMcpCommand] = useState('npx');
  const [mcpArgs, setMcpArgs] = useState('-y @modelcontextprotocol/server-filesystem C:\\');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpNotice, setMcpNotice] = useState('');
  const [customProviderMsg, setCustomProviderMsg] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [appVersion, setAppVersion] = useState('');
  const [updateState, setUpdateState] = useState<'idle' | 'checking' | 'uptodate' | 'available' | 'error'>('idle');
  const [updateInfo, setUpdateInfo] = useState<{
    latestVersion?: string;
    downloadUrl?: string;
    releaseUrl?: string;
    error?: string;
    installing?: boolean;
    notice?: string;
  } | null>(null);
  const [showShortcutsSub, setShowShortcutsSub] = useState(false);
  const [showStorageSub, setShowStorageSub] = useState(false);
  const [showReportSub, setShowReportSub] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{
    totalBytes: number;
    dataBytes: number;
    whisperBytes: number;
    cacheBytes: number;
    userDataPath: string;
  } | null>(null);
  const [cacheNotice, setCacheNotice] = useState('');
  const [exportNotice, setExportNotice] = useState('');

  useEffect(() => {
    void window.vesper.getMcpConfigPath().then(setMcpConfigPath);
    void window.vesper.getAppVersion().then(setAppVersion).catch(() => {});
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const filteredNav = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    if (!q) return NAV_ITEMS;
    return NAV_ITEMS.filter((i) => i.label.toLowerCase().includes(q));
  }, [navSearch]);

  const vaultId = '02431b58-c395-433e-8df0-0b28bb48af8b';

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      onUpdateSettings({ avatarDataUrl: String(reader.result) });
    };
    reader.onerror = () => console.error('Failed to read avatar image');
    reader.readAsDataURL(file);
  };

  const handleSaveKey = async (id: ProviderId) => {
    const val = keyDrafts[id] ?? '';
    try {
      await onSetProviderKey(id, val);
      setKeyDrafts((prev) => ({ ...prev, [id]: '' }));
      setProviderMsg((prev) => ({ ...prev, [id]: val.trim() ? 'Key encrypted & saved' : 'Key cleared' }));
      setTimeout(() => setProviderMsg((prev) => ({ ...prev, [id]: undefined })), 2200);
    } catch (err) {
      setProviderMsg((prev) => ({
        ...prev,
        [id]: err instanceof Error ? err.message : String(err),
      }));
    }
  };

  const handleFetch = async (id: ProviderId) => {
    setFetchingId(id);
    setProviderMsg((prev) => ({ ...prev, [id]: undefined }));
    try {
      await onFetchModels(id);
      setProviderMsg((prev) => ({ ...prev, [id]: 'Models refreshed!' }));
    } catch (err) {
      setProviderMsg((prev) => ({
        ...prev,
        [id]: err instanceof Error ? err.message : String(err),
      }));
    } finally {
      setFetchingId(null);
    }
  };

  const handleCheckForUpdate = async () => {
    setUpdateState('checking');
    setUpdateInfo(null);
    const res = await onCheckForUpdate();
    if (res.error) {
      setUpdateState('error');
      setUpdateInfo({ error: res.error });
    } else if (res.hasUpdate && res.latestVersion) {
      setUpdateState('available');
      setUpdateInfo({
        latestVersion: res.latestVersion,
        downloadUrl: res.downloadUrl,
        releaseUrl: res.releaseUrl,
      });
    } else {
      setUpdateState('uptodate');
      setUpdateInfo({ latestVersion: res.latestVersion || res.currentVersion || appVersion });
    }
  };

  const handleInstallUpdateFromSettings = async () => {
    if (!updateInfo?.downloadUrl) return;
    setUpdateInfo((prev) => (prev ? { ...prev, installing: true, error: undefined, notice: undefined } : prev));
    const res = await onInstallAppUpdate(updateInfo.downloadUrl);
    if (!res.ok) {
      setUpdateState('error');
      setUpdateInfo((prev) => ({
        ...(prev || {}),
        installing: false,
        error: res.error || 'Could not start the update.',
      }));
    } else {
      setUpdateInfo((prev) =>
        prev ? { ...prev, installing: false, notice: 'Installer launched. Vesper will restart.' } : prev
      );
    }
  };

  const handleAddCustomModel = async (p: ProviderConfig) => {
    const modelId = (customModelDrafts[p.id] || '').trim();
    if (!modelId || p.models.some((m) => m.id === modelId)) return;
    try {
      await onUpdateProvider(p.id, {
        models: [...p.models, normalizeModelInfo(modelId, p.id)],
      });
      setCustomModelDrafts((prev) => ({ ...prev, [p.id]: '' }));
    } catch (err) {
      setProviderMsg((prev) => ({
        ...prev,
        [p.id]: err instanceof Error ? err.message : String(err),
      }));
    }
  };

  const handleAddMcp = async () => {
    if (!mcpName.trim()) {
      setMcpNotice('Server name is required.');
      return;
    }
    const next: McpServerConfig = {
      name: mcpName.trim(),
      transport: mcpTransport,
      command: mcpTransport === 'stdio' ? mcpCommand.trim() : undefined,
      args: mcpTransport === 'stdio' ? parseMcpArgs(mcpArgs) : undefined,
      url: mcpTransport !== 'stdio' ? mcpUrl.trim() : undefined,
      enabled: true,
      autoApprove: false,
    };
    const updated = [...mcpConfigs.filter((c) => c.name !== next.name), next];
    try {
      await onSaveMcpConfigs(updated);
      setMcpNotice('');
      setAddingMcp(false);
      setMcpName('');
      void onConnectMcp(next.name).catch((err) =>
        setMcpNotice(err instanceof Error ? err.message : String(err))
      );
    } catch (err) {
      setMcpNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleInstallPreset = async (preset: (typeof MCP_PRESETS)[number]) => {
    const next: McpServerConfig = {
      name: preset.name,
      transport: 'stdio',
      command: preset.command,
      args: preset.args,
      enabled: true,
      autoApprove: false,
    };
    const updated = [...mcpConfigs.filter((c) => c.name !== next.name), next];
    try {
      await onSaveMcpConfigs(updated);
      setMcpNotice('');
      void onConnectMcp(next.name).catch((err) =>
        setMcpNotice(err instanceof Error ? err.message : String(err))
      );
    } catch (err) {
      setMcpNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const ToggleSwitch: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({
    checked,
    onChange,
  }) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
        checked ? 'bg-[var(--accent)]' : 'bg-[var(--bg-hover)] border border-[var(--border-default)]'
      }`}
    >
      <div
        className={`w-4 h-4 rounded-full transition-transform ${
          checked ? 'translate-x-4 bg-[var(--on-accent)]' : 'translate-x-0 bg-white'
        }`}
      />
    </button>
  );

  return (
    <div className="absolute inset-0 z-40 flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* OpenCode-style preferences navigation column */}
        <aside className="w-[252px] shrink-0 overflow-y-auto px-4 py-5 select-none">
          <div className="flex items-center justify-between px-2">
            <button
              onClick={onClose}
              aria-label="Close settings"
              title="Close settings"
              className="flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to app
            </button>
            <button
              onClick={onClose}
              className="v-icon-btn"
              title="Close preferences (Esc)"
              aria-label="Close preferences"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative mt-5 mb-3">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              value={navSearch}
              onChange={(e) => setNavSearch(e.target.value)}
              placeholder="Search preferences"
              className="w-full bg-transparent border border-transparent focus:border-[var(--border-default)] rounded-lg pl-7 pr-2 py-1.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition-colors"
            />
          </div>

          <nav className="space-y-0.5" aria-label="Settings sections">
            {filteredNav.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <React.Fragment key={item.id}>
                  <button
                    onClick={() => setSection(item.id)}
                    data-active={active}
                    aria-current={active ? 'page' : undefined}
                    className="v-nav-item"
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                  {item.dividerAfter && !navSearch && (
                    <div className="my-2 mx-2 border-t border-[var(--border-subtle)]" />
                  )}
                </React.Fragment>
              );
            })}
          </nav>

          <div className="mt-8 px-2 flex items-center gap-2 text-[10.5px] font-mono text-[var(--text-faint)]">
            <VesperMark size={14} />
            <span>VESPER · GPL-3.0-OR-LATER</span>
          </div>
        </aside>

        {/* Preferences content */}
        <div className="flex-1 min-w-0 overflow-y-auto">
          <div className="v-settings-scope w-full max-w-[780px] px-8 py-8">
            <div className="mb-6">
              <h1 className="text-[20px] font-semibold tracking-[-0.02em] leading-tight text-[var(--text-primary)]">
                {SECTION_META[section].title}
              </h1>
              <p className="text-[13px] text-[var(--text-muted)] mt-1.5">
                {SECTION_META[section].subtitle}
              </p>
            </div>
            <div className="space-y-6">
              {section === 'account' && (
                <>
                  <div>
                    <h2 className="text-[15.5px] font-semibold text-[var(--text-primary)] mb-2">
                      Profile
                    </h2>

                    <div className="divide-y divide-[var(--border-subtle)]/60">
                      {/* Profile Photo */}
                      <div className="py-4 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                            Profile photo
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                            PNG, JPEG, or WebP, up to 10MB.
                          </div>
                        </div>
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleAvatarUpload}
                          className="hidden"
                        />
                        <button
                          onClick={() => avatarInputRef.current?.click()}
                          className="w-9 h-9 rounded-full bg-[var(--accent)] text-[var(--on-accent)] text-[13.5px] flex items-center justify-center font-semibold overflow-hidden hover:opacity-90 shrink-0"
                          title="Upload profile photo"
                        >
                          {settings.avatarDataUrl ? (
                            <img
                              src={settings.avatarDataUrl}
                              alt="Profile"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            (settings.userName || 'V').slice(0, 1).toUpperCase()
                          )}
                        </button>
                      </div>

                      {/* Full name */}
                      <div className="py-4 flex items-center justify-between gap-4">
                        <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                          Full name
                        </div>
                        <input
                          value={settings.userName}
                          onChange={(e) => onUpdateSettings({ userName: e.target.value })}
                          className="w-56 rounded-lg border border-[var(--border-subtle)]/80 bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none focus:border-[var(--border-strong)]"
                        />
                      </div>

                      {/* What should Vesper call you */}
                      <div className="py-4 flex items-center justify-between gap-4">
                        <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                          What should Vesper call you?
                        </div>
                        <input
                          value={settings.callYou || settings.userName}
                          onChange={(e) => onUpdateSettings({ callYou: e.target.value })}
                          className="w-56 rounded-lg border border-[var(--border-subtle)]/80 bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none focus:border-[var(--border-strong)]"
                        />
                      </div>

                      {/* Personalized greetings */}
                      <div className="py-4 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                            Personalized greetings
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                            Greet you by name in this browser or app.
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={settings.personalizedGreetings}
                          onChange={(v) => onUpdateSettings({ personalizedGreetings: v })}
                        />
                      </div>

                      {/* Work description */}
                      <div className="py-4 flex items-center justify-between gap-4">
                        <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                          What best describes your work?
                        </div>
                        <select
                          value={settings.workRole || 'Software engineer'}
                          onChange={(e) => onUpdateSettings({ workRole: e.target.value })}
                          className="rounded-lg bg-transparent hover:bg-[var(--bg-hover)] px-2.5 py-1.5 text-[13px] text-[var(--text-primary)] outline-none cursor-pointer text-right"
                        >
                          <option className="bg-[var(--bg-elevated)]">Software engineer</option>
                          <option className="bg-[var(--bg-elevated)]">Designer</option>
                          <option className="bg-[var(--bg-elevated)]">Researcher</option>
                          <option className="bg-[var(--bg-elevated)]">Product manager</option>
                          <option className="bg-[var(--bg-elevated)]">Student</option>
                          <option className="bg-[var(--bg-elevated)]">Writer</option>
                          <option className="bg-[var(--bg-elevated)]">Other</option>
                        </select>
                      </div>

                      {/* Vault ID */}
                      <div className="py-4 flex items-center justify-between gap-4">
                        <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                          Organization ID
                        </div>
                        <button
                          onClick={() => {
                            void navigator.clipboard.writeText(vaultId);
                            setCopiedId(true);
                            setTimeout(() => setCopiedId(false), 1500);
                          }}
                          className="flex items-center gap-2 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-mono"
                        >
                          <span>{vaultId}</span>
                          {copiedId ? (
                            <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Cloud Sync section */}
                  <div className="pt-2">
                    <h2 className="text-[15.5px] font-semibold text-[var(--text-primary)]">
                      GitHub Cloud Sync
                    </h2>
                    <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                      Sync chats, projects, memories, tasks, and encrypted API keys via a private GitHub Gist.
                    </p>

                    <div className="mt-3 py-3 flex items-center justify-between gap-4 border-b border-[var(--border-subtle)]/50">
                      <div>
                        <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                          Sync API keys &amp; custom providers
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                          AES-256-GCM encrypted in your private Gist so keys carry over to Android &amp; new PCs
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={settings.syncApiKeys !== false}
                        onChange={(v) => onUpdateSettings({ syncApiKeys: v })}
                      />
                    </div>

                    <div className="mt-3 py-3 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                          Automatic Gist sync
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                          {cloudUser
                            ? syncStatus === 'syncing'
                              ? 'Syncing with GitHub Gist…'
                              : syncStatus === 'error'
                                ? 'Sync error'
                                : settings.cloudSyncEnabled
                                  ? `On · ${cloudUser.email}`
                                  : 'Off'
                            : 'Off (Offline local mode)'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        {cloudUser ? (
                          <>
                            <button
                              onClick={() => void onSyncNow()}
                              disabled={syncStatus === 'syncing'}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                              />
                              Sync now
                            </button>
                            <ToggleSwitch
                              checked={settings.cloudSyncEnabled}
                              onChange={(v) => onUpdateSettings({ cloudSyncEnabled: v })}
                            />
                          </>
                        ) : (
                          <button
                            onClick={onOpenAuthGate}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-primary)]"
                          >
                            <LogIn className="w-3.5 h-3.5" />
                            Set up
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Devices & sessions */}
                  <div className="pt-2">
                    <div className="flex items-center justify-between gap-4 mb-3">
                      <h2 className="text-[15.5px] font-semibold text-[var(--text-primary)]">
                        Where you&apos;re logged in
                      </h2>
                      {cloudUser && (
                        <button
                          onClick={() => void onSignOutCloud()}
                          className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-primary)]"
                        >
                          Log out
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-[1.6fr_1.3fr_0.9fr_0.9fr] gap-3 text-[11.5px] text-[var(--text-muted)] pb-2 border-b border-[var(--border-subtle)]/60">
                      <div>Device</div>
                      <div>Account</div>
                      <div>Sync status</div>
                      <div>Last synced</div>
                    </div>

                    <div className="grid grid-cols-[1.6fr_1.3fr_0.9fr_0.9fr] gap-3 items-center py-3 text-[12.5px] text-[var(--text-secondary)]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[var(--text-primary)] truncate">
                          Vesper Desktop (Wi...
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10.5px] font-medium shrink-0">
                          Current
                        </span>
                      </div>
                      <div className="truncate">
                        {cloudUser ? cloudUser.displayName || cloudUser.email : 'Local BYOK (Offline)'}
                      </div>
                      <div className="truncate">
                        {cloudUser ? (syncStatus === 'error' ? 'Error' : 'Connected') : 'Offline'}
                      </div>
                      <div className="truncate">
                        {settings.lastSyncAt
                          ? new Date(settings.lastSyncAt).toLocaleTimeString([], {
                              hour: 'numeric',
                              minute: '2-digit',
                            })
                          : '—'}
                      </div>
                    </div>
                  </div>
                </>
              )}

            {section === 'providers' && (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">
                      BYOK Providers &amp; API Keys
                    </h2>
                    <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
                      Click any provider below to enter its API key or add custom endpoints.
                    </p>
                  </div>
                  <span className="flex items-center gap-1.5 text-[12px] text-[var(--success)]">
                    <ShieldCheck className="w-4 h-4" />
                    {encryptionAvailable ? 'Windows DPAPI Encrypted' : 'Local Vault'}
                  </span>
                </div>

                {/* Named Provider Buttons Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {providers
                    .filter((p) => !p.isCustom && p.id !== 'custom-openai' && p.id !== 'custom-anthropic')
                    .map((p) => {
                      const active = selectedProviderId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setAddingCustomProvider(false);
                            setSelectedProviderId(active ? null : p.id);
                          }}
                          className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-colors ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                p.hasKey ? 'bg-[var(--success)]' : 'bg-[var(--text-muted)]/40'
                              }`}
                            />
                            <span className="text-[13px] font-medium truncate">{p.name}</span>
                          </div>
                          <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                            {p.hasKey ? `${p.models.length}` : 'Key'}
                          </span>
                        </button>
                      );
                    })}
                </div>

                {/* Custom Providers (Additive) */}
                <div className="pt-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[13px] font-semibold text-[var(--text-secondary)]">
                      Custom Providers
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProviderId(null);
                        setAddingCustomProvider((v) => !v);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Custom Provider
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {providers
                      .filter((p) => p.isCustom || p.id === 'custom-openai' || p.id === 'custom-anthropic')
                      .map((p) => {
                        const active = selectedProviderId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setAddingCustomProvider(false);
                              setSelectedProviderId(active ? null : p.id);
                            }}
                            className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-colors ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  p.hasKey ? 'bg-[var(--success)]' : 'bg-[var(--text-muted)]/40'
                                }`}
                              />
                              <span className="text-[13px] font-medium truncate">{p.name}</span>
                            </div>
                            <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                              {p.apiFormat === 'anthropic' ? 'Anthropic' : 'OpenAI'}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Add Custom Provider Form */}
                {addingCustomProvider && (
                  <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-elevated)] p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                        New Custom Provider
                      </h3>
                      <button
                        type="button"
                        onClick={() => setAddingCustomProvider(false)}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        placeholder="Provider name (e.g. LM Studio, vLLM)"
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--accent)]"
                      />
                      <select
                        value={customFormat}
                        onChange={(e) => setCustomFormat(e.target.value as 'openai' | 'anthropic')}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--accent)]"
                      >
                        <option value="openai">OpenAI-Compatible</option>
                        <option value="anthropic">Anthropic-Compatible</option>
                      </select>
                      <input
                        value={customBaseUrl}
                        onChange={(e) => setCustomBaseUrl(e.target.value)}
                        placeholder="Base URL (e.g. http://localhost:1234/v1)"
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--accent)]"
                      />
                      <input
                        type="password"
                        value={customKey}
                        onChange={(e) => setCustomKey(e.target.value)}
                        placeholder="API Key (optional for local)"
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        value={customModelId}
                        onChange={(e) => setCustomModelId(e.target.value)}
                        placeholder="Default model ID (optional)"
                        className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="button"
                        disabled={!customName.trim() || !customBaseUrl.trim()}
                        onClick={async () => {
                          setCustomProviderMsg('');
                          try {
                            await onAddCustomProvider({
                              name: customName,
                              baseUrl: customBaseUrl,
                              apiFormat: customFormat,
                              apiKey: customKey,
                              defaultModelId: customModelId,
                            });
                            setCustomName('');
                            setCustomKey('');
                            setCustomModelId('');
                            setAddingCustomProvider(false);
                          } catch (err) {
                            setCustomProviderMsg(err instanceof Error ? err.message : String(err));
                          }
                        }}
                        className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] text-[13px] font-medium hover:bg-[var(--accent-hover)] disabled:opacity-40"
                      >
                        Add Provider
                      </button>
                    </div>
                    {customProviderMsg && (
                      <div className="text-[12px] text-[var(--danger)]">{customProviderMsg}</div>
                    )}
                  </div>
                )}

                {/* Focused Editor for Clicked Provider */}
                {selectedProviderId && (() => {
                  const p = providers.find((item) => item.id === selectedProviderId);
                  if (!p) return null;
                  const baseDraft = baseUrlDrafts[p.id] ?? p.baseUrl;
                  return (
                    <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-5 space-y-4">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2.5">
                            <h3 className="text-[15.5px] font-semibold text-[var(--text-primary)]">
                              {p.name}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                p.hasKey
                                  ? 'bg-[var(--success-soft)] text-[var(--success)]'
                                  : 'bg-[var(--warning-soft)] text-[var(--warning)]'
                              }`}
                            >
                              {p.hasKey ? (p.keyPreview ? `Key: ${p.keyPreview}` : 'Ready') : 'No Key'}
                            </span>
                          </div>
                          <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
                            {p.description}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {p.isCustom && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await onDeleteCustomProvider(p.id);
                                  setSelectedProviderId(null);
                                } catch (err) {
                                  setProviderMsg((prev) => ({
                                    ...prev,
                                    [p.id]: err instanceof Error ? err.message : String(err),
                                  }));
                                }
                              }}
                              className="p-1.5 rounded-lg text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                              title="Remove custom provider"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                          <ToggleSwitch
                            checked={p.enabled}
                            onChange={(v) => void onUpdateProvider(p.id, { enabled: v })}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {p.requiresKey && (
                          <div className="space-y-1">
                            <label className="text-[11.5px] font-medium text-[var(--text-muted)]">
                              API Key
                            </label>
                            <div className="flex items-center gap-1.5">
                              <div className="relative flex-1">
                                <input
                                  autoFocus
                                  type={showKey[p.id] ? 'text' : 'password'}
                                  value={keyDrafts[p.id] ?? ''}
                                  onChange={(e) =>
                                    setKeyDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                                  }
                                  placeholder={p.hasKey ? 'Replace existing key…' : 'Paste API key…'}
                                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-3 pr-8 py-2 text-[13px] outline-none focus:border-[var(--accent)]"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowKey((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                                  }
                                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                                >
                                  {showKey[p.id] ? (
                                    <EyeOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                              <button
                                onClick={() => void handleSaveKey(p.id)}
                                className="px-3 py-2 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] text-[12.5px] font-medium hover:bg-[var(--accent-hover)] shrink-0"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="space-y-1">
                          <label className="text-[11.5px] font-medium text-[var(--text-muted)]">
                            Base URL
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              value={baseDraft}
                              onChange={(e) =>
                                setBaseUrlDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                              }
                              className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--accent)]"
                            />
                            {baseDraft !== p.baseUrl && (
                              <button
                                onClick={() => void onUpdateProvider(p.id, { baseUrl: baseDraft })}
                                className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[12.5px] font-medium hover:bg-[var(--bg-hover)]"
                              >
                                Apply
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[12px] text-[var(--text-muted)]">
                            {p.models.length} models:
                          </span>
                          {p.models.slice(0, 4).map((m) => (
                            <span
                              key={m.id}
                              className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] text-[11.5px] text-[var(--text-secondary)]"
                            >
                              {m.shortName || m.name}
                            </span>
                          ))}
                          {p.models.length > 4 && (
                            <span className="text-[11.5px] text-[var(--text-muted)]">
                              +{p.models.length - 4}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            value={customModelDrafts[p.id] ?? ''}
                            onChange={(e) =>
                              setCustomModelDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleAddCustomModel(p);
                            }}
                            placeholder="Add model ID…"
                            className="w-32 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[12px] outline-none"
                          />
                          <button
                            onClick={() => void handleAddCustomModel(p)}
                            className="p-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]"
                            title="Add model ID"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => void handleFetch(p.id)}
                            disabled={fetchingId === p.id}
                            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12px] font-medium"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${fetchingId === p.id ? 'animate-spin' : ''}`}
                            />
                            Fetch
                          </button>
                        </div>
                      </div>
                      {providerMsg[p.id] && (
                        <div className="text-[12px] text-[var(--accent)]">{providerMsg[p.id]}</div>
                      )}
                    </div>
                  );
                })()}
              </>
            )}

            {section === 'appearance' && (
              <>
                <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">General</h2>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">Theme</div>
                    <div className="flex gap-1.5">
                      {(['system', 'light', 'dark'] as const).map((mode) => (
                        <button
                          key={mode}
                          onClick={() => onUpdateSettings({ theme: mode })}
                          className={`px-3 py-1.5 rounded-lg border text-[12.5px] capitalize ${
                            settings.theme === mode
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                              : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">Interface font</div>
                    <select
                      value={settings.interfaceFont || 'system'}
                      onChange={(e) =>
                        onUpdateSettings({
                          interfaceFont: e.target.value as 'system' | 'inter' | 'serif',
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value="system">Default · System</option>
                      <option value="inter">Inter</option>
                      <option value="serif">Vesper Serif</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">Response font</div>
                    <select
                      value={settings.responseFont || 'serif'}
                      onChange={(e) =>
                        onUpdateSettings({
                          responseFont: e.target.value as 'serif' | 'sans' | 'mono',
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value="serif">Vesper Serif</option>
                      <option value="sans">Clean Sans</option>
                      <option value="mono">Monospace</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">Transcript width</div>
                    <select
                      value={settings.transcriptWidth || 'narrow'}
                      onChange={(e) =>
                        onUpdateSettings({
                          transcriptWidth: e.target.value as 'narrow' | 'standard' | 'wide',
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value="narrow">Narrow</option>
                      <option value="standard">Standard</option>
                      <option value="wide">Wide</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">Zoom</div>
                    <select
                      value={settings.zoomLevel || 100}
                      onChange={(e) => onUpdateSettings({ zoomLevel: Number(e.target.value) })}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      {[80, 90, 100, 110, 125, 150].map((z) => (
                        <option key={z} value={z}>
                          {z}%
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">Chat text size</div>
                    </div>
                    <div className="flex gap-1.5">
                      {(['sm', 'md', 'lg'] as const).map((sz) => (
                        <button
                          key={sz}
                          onClick={() => onUpdateSettings({ fontSize: sz })}
                          className={`px-3 py-1.5 rounded-lg border text-[12.5px] uppercase ${
                            settings.fontSize === sz
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                              : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <h3 className="text-[15px] font-semibold text-[var(--text-primary)] pt-5">
                  Accessibility
                </h3>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">Motion</div>
                    <select
                      value={settings.motionPreference || 'system'}
                      onChange={(e) =>
                        onUpdateSettings({
                          motionPreference: e.target.value as 'system' | 'reduced' | 'full',
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value="system">System</option>
                      <option value="reduced">Reduced</option>
                      <option value="full">Full</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">Contrast</div>
                    <select
                      value={settings.contrastPreference || 'system'}
                      onChange={(e) =>
                        onUpdateSettings({
                          contrastPreference: e.target.value as 'system' | 'high',
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value="system">System</option>
                      <option value="high">High</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">Popups</div>
                    <select
                      value={settings.popupBehavior || 'auto-dismiss'}
                      onChange={(e) =>
                        onUpdateSettings({
                          popupBehavior: e.target.value as 'auto-dismiss' | 'stay-open',
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value="auto-dismiss">Auto-dismiss</option>
                      <option value="stay-open">Stay open</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Dynamic conversations (virtualization)
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Render long threads efficiently. Press Ctrl+K to jump anywhere.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.virtualizedConversations !== false}
                      onChange={(v) => onUpdateSettings({ virtualizedConversations: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Scroll to the bottom on send
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Turn this off to stay where you are reading.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.scrollToBottomOnSend !== false}
                      onChange={(v) => onUpdateSettings({ scrollToBottomOnSend: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">Language</div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Choose interface and AI response language.
                      </div>
                    </div>
                    <select
                      value={settings.language || 'English'}
                      onChange={(e) => onUpdateSettings({ language: e.target.value })}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      {SUPPORTED_LANGUAGES.map((l) => (
                        <option key={l.name} value={l.name}>
                          {l.nativeName} ({l.name})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="py-3.5 space-y-2.5">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">Language mode</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {LANGUAGE_MODE_OPTIONS.map((opt) => {
                        const active = (settings.languageMode || 'ui_and_ai') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            onClick={() =>
                              onUpdateSettings({ languageMode: opt.id as LanguageMode })
                            }
                            className={`text-left p-3 rounded-xl border transition-colors ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]'
                            }`}
                          >
                            <div
                              className={`text-[13px] font-medium ${
                                active ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {opt.label}
                            </div>
                            <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                              {opt.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </>
            )}

            {section === 'memory' && (
              <>
                <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">
                  Your Vesper &amp; Memory
                </h2>

                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Persistent Memory
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        Remember your preferences, stack, and context across chats.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.memoryEnabled}
                      onChange={(v) => onUpdateSettings({ memoryEnabled: v })}
                    />
                  </div>

                  <div className="py-4 space-y-2">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Global custom instructions
                    </div>
                    <textarea
                      value={settings.globalInstructions || ''}
                      onChange={(e) => onUpdateSettings({ globalInstructions: e.target.value })}
                      rows={3}
                      placeholder="Optional instructions applied to every chat (e.g. 'Always prefer TypeScript and concise answers')..."
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-[13px] outline-none focus:border-[var(--border-strong)]"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex gap-2">
                    <input
                      value={newMemoryText}
                      onChange={(e) => setNewMemoryText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newMemoryText.trim()) {
                          void onUpsertMemory({
                            id: uuidv4(),
                            content: newMemoryText.trim(),
                            createdAt: Date.now(),
                          });
                          setNewMemoryText('');
                        }
                      }}
                      placeholder="Add a memory fact..."
                      className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-[13px] outline-none"
                    />
                    <button
                      onClick={() => {
                        if (!newMemoryText.trim()) return;
                        void onUpsertMemory({
                          id: uuidv4(),
                          content: newMemoryText.trim(),
                          createdAt: Date.now(),
                        });
                        setNewMemoryText('');
                      }}
                      className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] text-[13px] font-medium"
                    >
                      Remember
                    </button>
                  </div>

                  {memories.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5"
                    >
                      <span className="flex items-center gap-2 text-[13px]">
                        <Brain className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                        {m.content}
                      </span>
                      <button
                        onClick={() => void onDeleteMemory(m.id)}
                        className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            {section === 'capabilities' && (
              <>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">Artifacts</div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Open code, documents, and designs in their own side window next to chat.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.defaultArtifactsEnabled !== false}
                      onChange={(v) => onUpdateSettings({ defaultArtifactsEnabled: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Charts and diagrams in chat
                    </div>
                    <ToggleSwitch
                      checked={settings.chartsInChat !== false}
                      onChange={(v) => onUpdateSettings({ chartsInChat: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Create and edit files
                    </div>
                    <ToggleSwitch
                      checked={settings.createEditFiles !== false}
                      onChange={(v) => onUpdateSettings({ createEditFiles: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Use the internet while making files
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Allow package managers and web lookup when building deliverables.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.useInternetMakingFiles !== false}
                      onChange={(v) => onUpdateSettings({ useInternetMakingFiles: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Show token &amp; speed stats
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Display output token count and tok/s speed beneath replies.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.showUsageStats}
                      onChange={(v) => onUpdateSettings({ showUsageStats: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Auto-compact context to save costs
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Prunes old media payloads and summarizes older turns automatically (or type /compact).
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.autoCompact !== false}
                      onChange={(v) => onUpdateSettings({ autoCompact: v })}
                    />
                  </div>
                </div>

                <h3 className="text-[15px] font-semibold text-[var(--text-primary)] pt-5">Voice</h3>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Hold to record
                    </div>
                    <ToggleSwitch
                      checked={Boolean(settings.holdToRecord)}
                      onChange={(v) => onUpdateSettings({ holdToRecord: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">Style</div>
                    <select
                      value={settings.ttsStyle || 'buttery'}
                      onChange={(e) =>
                        onUpdateSettings({
                          ttsStyle: e.target.value as 'buttery' | 'crisp' | 'warm' | 'neutral',
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value="buttery">Buttery</option>
                      <option value="crisp">Crisp</option>
                      <option value="warm">Warm</option>
                      <option value="neutral">Neutral</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">Speed</div>
                    <select
                      value={settings.ttsSpeed || 'normal'}
                      onChange={(e) =>
                        onUpdateSettings({
                          ttsSpeed: e.target.value as 'slow' | 'normal' | 'fast',
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value="slow">Slow</option>
                      <option value="normal">Normal</option>
                      <option value="fast">Fast</option>
                    </select>
                  </div>
                </div>

                <h3 className="text-[15px] font-semibold text-[var(--text-primary)] pt-5 flex items-center gap-2">
                  Computer use
                  <span className="px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10.5px] font-normal text-[var(--text-muted)]">
                    Beta
                  </span>
                </h3>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Enable computer use
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Vesper can inspect your screen and interact via UI Automation &amp; AI cursor.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(settings.defaultScreenControlEnabled)}
                      onChange={(v) => onUpdateSettings({ defaultScreenControlEnabled: v })}
                    />
                  </div>
                </div>

                <h3 className="text-[15px] font-semibold text-[var(--text-primary)] pt-5">Advanced</h3>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Connectors in new chats
                    </div>
                    <select
                      value={settings.connectorsInNewChats || 'needed'}
                      onChange={(e) =>
                        onUpdateSettings({
                          connectorsInNewChats: e.target.value as 'needed' | 'always' | 'ask',
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value="needed">Only when a chat needs them</option>
                      <option value="always">Always active</option>
                      <option value="ask">Ask before connecting</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Suggest connectors when they&apos;d help
                    </div>
                    <ToggleSwitch
                      checked={settings.suggestConnectors !== false}
                      onChange={(v) => onUpdateSettings({ suggestConnectors: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Switch models when a message is flagged
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        When off, the session pauses on provider errors instead of retrying.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.switchModelOnFlag !== false}
                      onChange={(v) => onUpdateSettings({ switchModelOnFlag: v })}
                    />
                  </div>
                </div>
              </>
            )}

            {section === 'notifications' && (
              <>
                <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">
                  Push notifications
                </h2>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Finished responses
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        Notify when a model finishes replying while Vesper is in the background.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(settings.notifyFinishedResponses)}
                      onChange={(v) => onUpdateSettings({ notifyFinishedResponses: v })}
                    />
                  </div>

                  <div className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Questions and permission requests in chats
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        Notify when Ask tool or workspace approval is waiting for your input.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.notifyQuestionsPermissions !== false}
                      onChange={(v) => onUpdateSettings({ notifyQuestionsPermissions: v })}
                    />
                  </div>

                  <div className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Scheduled background tasks
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        Notify when scheduled tasks run in the background.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.notificationsEnabled !== false}
                      onChange={(v) => onUpdateSettings({ notificationsEnabled: v })}
                    />
                  </div>
                </div>
              </>
            )}

            {section === 'privacy' && (
              <>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Location metadata
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        Uses approximate region to improve local formatting and search relevance.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(settings.locationMetadata)}
                      onChange={(v) => onUpdateSettings({ locationMetadata: v })}
                    />
                  </div>

                  <div className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Local-only storage
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        All chats, projects, memories, and API keys stay encrypted on your disk.
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[var(--success-soft)] text-[var(--success)] text-[12px] font-medium">
                      Active
                    </span>
                  </div>
                </div>

                <h3 className="text-[15px] font-semibold text-[var(--text-primary)] pt-5">
                  Your data
                </h3>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Export data
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        {exportNotice || 'Download all conversations, memories, and preferences as JSON.'}
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        try {
                          const res = await window.vesper.exportAllData();
                          if (!res.canceled && res.filePath) {
                            setExportNotice(`Saved to ${res.filePath}`);
                          }
                        } catch (err) {
                          setExportNotice(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
                        }
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[13px]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export data
                    </button>
                  </div>

                  <div className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Memory preferences
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        {memories.length} saved memory items.
                      </div>
                    </div>
                    <button
                      onClick={() => setSection('memory')}
                      className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[13px]"
                    >
                      Manage
                    </button>
                  </div>

                  <div className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Delete all local chats
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        Permanently delete all {conversations.length} saved chats.
                      </div>
                    </div>
                    {confirmClear ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setConfirmClear(false)}
                          className="px-2.5 py-1 rounded-lg text-[12.5px] text-[var(--text-secondary)]"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => {
                            void onClearAllConversations();
                            setConfirmClear(false);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[var(--danger)] text-white text-[12.5px] font-medium hover:opacity-90"
                        >
                          Confirm Delete
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmClear(true)}
                        className="px-3 py-1.5 rounded-lg border border-[var(--danger)]/40 text-[var(--danger)] hover:bg-[var(--danger)]/10 text-[13px]"
                      >
                        Delete...
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}

            {section === 'wellbeing' && (
              <>
                <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">
                  Time and focus
                </h2>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Break reminders
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        Get a gentle nudge to take a break from Vesper.
                      </div>
                    </div>
                    <select
                      value={settings.breakReminderMinutes || 0}
                      onChange={(e) =>
                        onUpdateSettings({ breakReminderMinutes: Number(e.target.value) })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value={0}>Off</option>
                      <option value={30}>Every 30 min</option>
                      <option value={45}>Every 45 min</option>
                      <option value={60}>Every 60 min</option>
                      <option value={90}>Every 90 min</option>
                    </select>
                  </div>

                  <div className="py-4 space-y-3">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Quiet hours
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        Mute notifications on selected days of the week.
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((dayLabel, idx) => {
                        const activeDays = settings.quietHoursDays || [];
                        const isQuiet = activeDays.includes(idx);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              const next = isQuiet
                                ? activeDays.filter((d) => d !== idx)
                                : [...activeDays, idx].sort();
                              onUpdateSettings({ quietHoursDays: next });
                            }}
                            className={`w-8 h-8 rounded-full text-[12px] font-medium transition-colors ${
                              isQuiet
                                ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                            }`}
                          >
                            {dayLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <h3 className="text-[15px] font-semibold text-[var(--text-primary)] pt-5">
                  Reflect
                </h3>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Your report
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        Look back on what you used Vesper for and how you worked with it.
                      </div>
                    </div>
                    <button
                      onClick={() => setShowReportSub((v) => !v)}
                      className="px-3.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[13px]"
                    >
                      {showReportSub ? 'Hide' : 'View'}
                    </button>
                  </div>
                </div>

                {showReportSub && (
                  <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 grid grid-cols-3 gap-3">
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)] uppercase">Chats</div>
                      <div className="text-[20px] font-semibold text-[var(--text-primary)]">
                        {conversations.length}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)] uppercase">Messages</div>
                      <div className="text-[20px] font-semibold text-[var(--text-primary)]">
                        {conversations.reduce((acc, c) => acc + c.messages.length, 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)] uppercase">Memories</div>
                      <div className="text-[20px] font-semibold text-[var(--text-primary)]">
                        {memories.length}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {section === 'mcp' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">
                      Plugins &amp; MCP Servers
                    </h2>
                    <p className="text-[12px] text-[var(--text-muted)] font-mono mt-0.5">
                      {mcpConfigPath || 'vesper_config.json'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={async () => {
                        try {
                          const res = await onImportClaudeMcp();
                          setMcpNotice(
                            res.imported > 0
                              ? `Imported ${res.imported} server(s) from Claude Desktop!`
                              : `No servers found at ${res.sourcePath}`
                          );
                        } catch (err) {
                          setMcpNotice(err instanceof Error ? err.message : String(err));
                        }
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[12.5px]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Import Claude MCP
                    </button>
                    <button
                      onClick={() => setAddingMcp(true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] text-[12.5px] font-medium"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Server
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {MCP_PRESETS.map((preset) => {
                    const installed = mcpConfigs.some((c) => c.name === preset.name);
                    return (
                      <div
                        key={preset.name}
                        className="flex items-center justify-between p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                      >
                        <div>
                          <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                            {preset.name}
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)]">{preset.desc}</div>
                        </div>
                        <button
                          onClick={() => void handleInstallPreset(preset)}
                          disabled={installed}
                          className={`px-3 py-1 rounded-lg text-[12px] font-medium ${
                            installed
                              ? 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                              : 'bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]'
                          }`}
                        >
                          {installed ? 'Added' : 'Install'}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {mcpNotice && (
                  <div className="px-4 py-2 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-[13px]">
                    {mcpNotice}
                  </div>
                )}

                {addingMcp && (
                  <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-4 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        value={mcpName}
                        onChange={(e) => setMcpName(e.target.value)}
                        placeholder="Server name"
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none"
                      />
                      <select
                        value={mcpTransport}
                        onChange={(e) => setMcpTransport(e.target.value as 'stdio' | 'sse' | 'http')}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none"
                      >
                        <option value="stdio">Local stdio command</option>
                        <option value="sse">Remote SSE URL</option>
                        <option value="http">Remote Streamable HTTP URL</option>
                      </select>
                    </div>
                    {mcpTransport === 'stdio' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          value={mcpCommand}
                          onChange={(e) => setMcpCommand(e.target.value)}
                          placeholder="Command"
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] font-mono outline-none"
                        />
                        <input
                          value={mcpArgs}
                          onChange={(e) => setMcpArgs(e.target.value)}
                          placeholder="Arguments"
                          className="sm:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] font-mono outline-none"
                        />
                      </div>
                    ) : (
                      <input
                        value={mcpUrl}
                        onChange={(e) => setMcpUrl(e.target.value)}
                        placeholder="https://example.com/mcp"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] font-mono outline-none"
                      />
                    )}
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setAddingMcp(false)}
                        className="px-3 py-1.5 rounded-lg text-[12.5px] text-[var(--text-secondary)]"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => void handleAddMcp()}
                        className="px-4 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--on-accent)] text-[12.5px] font-medium"
                      >
                        Save &amp; Connect
                      </button>
                    </div>
                  </div>
                )}

                {mcpConfigs.map((cfg) => {
                  const st = mcpStates.find((s) => s.name === cfg.name);
                  const status = st?.status || 'disconnected';
                  return (
                    <div
                      key={cfg.name}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[14px]">{cfg.name}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                status === 'connected'
                                  ? 'bg-[var(--success-soft)] text-[var(--success)]'
                                  : status === 'error'
                                    ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                                    : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                              }`}
                            >
                              {status}
                            </span>
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)] font-mono truncate">
                            {cfg.transport === 'stdio'
                              ? `${cfg.command} ${(cfg.args || []).join(' ')}`
                              : cfg.url}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {status === 'connected' ? (
                            <button
                              onClick={() =>
                                void onDisconnectMcp(cfg.name).catch((err) =>
                                  setMcpNotice(err instanceof Error ? err.message : String(err))
                                )
                              }
                              className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] text-[12px]"
                            >
                              Disconnect
                            </button>
                          ) : (
                            <button
                              onClick={() =>
                                void onConnectMcp(cfg.name).catch((err) =>
                                  setMcpNotice(err instanceof Error ? err.message : String(err))
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--on-accent)] text-[12px]"
                            >
                              Connect
                            </button>
                          )}
                          <button
                            onClick={() =>
                              void onSaveMcpConfigs(mcpConfigs.filter((c) => c.name !== cfg.name)).catch(
                                (err) => setMcpNotice(err instanceof Error ? err.message : String(err))
                              )
                            }
                            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {st?.error && <div className="text-[12px] text-[var(--danger)]">{st.error}</div>}
                    </div>
                  );
                })}
              </div>
            )}

            {section === 'code' && (
              <>
                <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">
                  Code &amp; Cowork Workspace
                </h2>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Active workspace folder
                      </div>
                      <div className="text-[12.5px] text-[var(--text-muted)] font-mono truncate">
                        {settings.workspaceFolder || 'None selected'}
                      </div>
                    </div>
                    <button
                      onClick={() => void onPickWorkspaceFolder()}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[13px] shrink-0"
                    >
                      <FolderOpen className="w-4 h-4 text-[var(--accent)]" />
                      Select Folder
                    </button>
                  </div>
                </div>
              </>
            )}

            {section === 'desktop' && (
              <>
                <div className="divide-y divide-[var(--border-subtle)]/70 border-y border-[var(--border-subtle)]/70">
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Desktop app version
                    </div>
                    <div className="text-[13px] font-mono text-[var(--text-muted)]">
                      {appVersion}
                    </div>
                  </div>

                  <div className="py-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-[14px] font-medium text-[var(--text-primary)]">
                          Software updates
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                          {updateState === 'idle'
                            ? 'Check GitHub for the latest Windows release.'
                            : updateState === 'checking'
                              ? 'Checking for updates…'
                              : updateState === 'uptodate'
                                ? `You're up to date (v${updateInfo?.latestVersion || appVersion}).`
                                : updateState === 'available'
                                  ? `Vesper v${updateInfo?.latestVersion} is available.`
                                  : updateInfo?.error || 'Could not check for updates.'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={updateState === 'checking'}
                        onClick={() => void handleCheckForUpdate()}
                        className="px-3.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[13px] font-medium inline-flex items-center gap-2 disabled:opacity-60 shrink-0"
                      >
                        {updateState === 'checking' && <DotLoader variant="three" size={14} />}
                        <span>{updateState === 'checking' ? 'Checking' : 'Check for update'}</span>
                      </button>
                    </div>
                    {updateState === 'available' && updateInfo && (
                      <div className="flex flex-wrap items-center gap-2 pl-0.5">
                        {updateInfo.downloadUrl && (
                          <button
                            type="button"
                            disabled={Boolean(updateInfo.installing)}
                            onClick={() => void handleInstallUpdateFromSettings()}
                            className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--on-accent)] text-[13px] font-medium disabled:opacity-60"
                          >
                            {updateInfo.installing ? 'Downloading & launching…' : 'Download latest release'}
                          </button>
                        )}
                        {!updateInfo.downloadUrl && updateInfo.releaseUrl && (
                          <button
                            type="button"
                            onClick={() => void window.vesper.openExternal(updateInfo.releaseUrl!)}
                            className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--on-accent)] text-[13px] font-medium"
                          >
                            Open release page
                          </button>
                        )}
                        {updateInfo.notice && (
                          <span className="text-[12px] text-[var(--success)]">{updateInfo.notice}</span>
                        )}
                        {updateInfo.error && (
                          <span className="text-[12px] text-[var(--danger)]">{updateInfo.error}</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Release channel
                    </div>
                    <select
                      value={settings.releaseChannel || 'stable'}
                      onChange={(e) =>
                        onUpdateSettings({
                          releaseChannel: e.target.value as 'stable' | 'beta',
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value="stable">Stable</option>
                      <option value="beta">Beta</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Run on startup
                    </div>
                    <ToggleSwitch
                      checked={Boolean(settings.runOnStartup)}
                      onChange={(v) => onUpdateSettings({ runOnStartup: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Quick Entry keyboard shortcut
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Quickly open Vesper from anywhere.
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        value={settings.quickEntryShortcut}
                        onChange={(e) => onUpdateSettings({ quickEntryShortcut: e.target.value })}
                        placeholder="Alt+Space"
                        className="w-40 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] font-mono outline-none"
                      />
                      {settings.quickEntryShortcut && (
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ quickEntryShortcut: '' })}
                          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                          title="Clear shortcut"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Start or stop dictation in Vesper
                    </div>
                    <select
                      value={settings.dictationShortcut || 'Ctrl+D'}
                      onChange={(e) => onUpdateSettings({ dictationShortcut: e.target.value })}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] outline-none"
                    >
                      <option value="Ctrl+D">Ctrl+D</option>
                      <option value="Ctrl+Shift+D">Ctrl+Shift+D</option>
                      <option value="Alt+D">Alt+D</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Keyboard shortcuts
                    </div>
                    <button
                      onClick={() => setShowShortcutsSub((v) => !v)}
                      className="px-3.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[13px]"
                    >
                      {showShortcutsSub ? 'Close' : 'Manage'}
                    </button>
                  </div>

                  {showShortcutsSub && (
                    <div className="py-3 grid grid-cols-2 gap-2 text-[12.5px] bg-[var(--bg-elevated)] px-3 rounded-xl my-2">
                      <div><kbd className="font-mono">Ctrl+N</kbd> New chat</div>
                      <div><kbd className="font-mono">Ctrl+Shift+K</kbd> Search chats</div>
                      <div><kbd className="font-mono">Ctrl+,</kbd> Open Settings</div>
                      <div><kbd className="font-mono">Ctrl+/</kbd> Keyboard shortcuts</div>
                      <div><kbd className="font-mono">{settings.dictationShortcut || 'Ctrl+D'}</kbd> Toggle dictation</div>
                      <div><kbd className="font-mono">{settings.quickEntryShortcut || 'Alt+Space'}</kbd> Quick Entry</div>
                    </div>
                  )}

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Keep Vesper running in the system tray
                    </div>
                    <ToggleSwitch
                      checked={settings.keepInTray !== false}
                      onChange={(v) => onUpdateSettings({ keepInTray: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        Keep computer awake
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Closing the lid still puts it to sleep.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(settings.keepAwake)}
                      onChange={(v) => onUpdateSettings({ keepAwake: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Pause downloads on metered connections
                    </div>
                    <ToggleSwitch
                      checked={settings.pauseDownloadsMetered !== false}
                      onChange={(v) => onUpdateSettings({ pauseDownloadsMetered: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Ask where to save downloads
                    </div>
                    <ToggleSwitch
                      checked={Boolean(settings.askDownloadLocation)}
                      onChange={(v) => onUpdateSettings({ askDownloadLocation: v })}
                    />
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      Space Vesper uses on this computer
                    </div>
                    <button
                      onClick={async () => {
                        const next = !showStorageSub;
                        setShowStorageSub(next);
                        if (next) {
                          try {
                            const info = await window.vesper.getStorageUsage();
                            setStorageInfo(info);
                            setCacheNotice('');
                          } catch (err) {
                            setCacheNotice(err instanceof Error ? err.message : String(err));
                          }
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[13px]"
                    >
                      {showStorageSub ? 'Close' : 'Manage'}
                    </button>
                  </div>

                  {showStorageSub && storageInfo && (
                    <div className="my-2 p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] space-y-2 text-[12.5px]">
                      <div className="flex justify-between">
                        <span className="text-[var(--text-muted)]">Total disk usage</span>
                        <span className="font-medium">{(storageInfo.totalBytes / (1024 * 1024)).toFixed(1)} MB</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--text-muted)]">Chats, settings &amp; keys</span>
                        <span>{(storageInfo.dataBytes / (1024 * 1024)).toFixed(1)} MB</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--text-muted)]">Whisper voice model</span>
                        <span>{(storageInfo.whisperBytes / (1024 * 1024)).toFixed(1)} MB</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--text-muted)]">Browser &amp; asset cache</span>
                        <span>{(storageInfo.cacheBytes / (1024 * 1024)).toFixed(1)} MB</span>
                      </div>
                      <div className="pt-1 flex items-center justify-between">
                        <span className="text-[11px] text-[var(--text-muted)] truncate max-w-[260px]">
                          {cacheNotice || storageInfo.userDataPath}
                        </span>
                        <button
                          onClick={async () => {
                            try {
                              const res = await window.vesper.clearCache();
                              setCacheNotice(`Freed ${(res.freedBytes / (1024 * 1024)).toFixed(1)} MB`);
                              const updated = await window.vesper.getStorageUsage();
                              setStorageInfo(updated);
                            } catch (err) {
                              setCacheNotice(err instanceof Error ? err.message : String(err));
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] text-[12px]"
                        >
                          Clear cache
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[14px] font-medium text-[var(--text-primary)] flex items-center gap-2">
                        Broadcast mode
                        <span className="px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10.5px] font-normal text-[var(--text-muted)]">
                          Beta
                        </span>
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Hide email addresses and sensitive identifiers on screen.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(settings.broadcastMode)}
                      onChange={(v) => onUpdateSettings({ broadcastMode: v })}
                    />
                  </div>
                </div>
              </>
            )}

            {section === 'about' && <VesperAbout appVersion={appVersion} />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
