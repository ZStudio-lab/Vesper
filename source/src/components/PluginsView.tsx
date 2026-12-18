import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  FolderOpen,
  Github,
  Loader2,
  Plug,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { McpServerState } from '../../shared/types';

interface InstalledPlugin {
  id: string;
  name: string;
  version?: string;
  description?: string;
  rootDir: string;
  commandsCount: number;
  skillsCount: number;
  mcpCount: number;
}

interface OnlinePlugin {
  id: string;
  name: string;
  description: string;
  category: 'connector' | 'skill';
  author: string;
  repo: string;
  subPath?: string;
}

interface PluginsViewProps {
  mcpStates: McpServerState[];
  onOpenMcpSettings: () => void;
}

const ACCENT_BY_ID: Record<string, string> = {
  'google-drive': 'bg-[#1D4ED8]',
  gmail: 'bg-[#DC2626]',
  'google-calendar': 'bg-[#2563EB]',
  'microsoft-365': 'bg-[#EA580C]',
  'google-sheets': 'bg-[#16A34A]',
  canva: 'bg-[#0891B2]',
  slack: 'bg-[#7C3AED]',
  notion: 'bg-[#262624]',
  github: 'bg-[#1F2937]',
  'google-docs': 'bg-[#2563EB]',
  atlassian: 'bg-[#0284C7]',
  figma: 'bg-[#DB2777]',
  playwright: 'bg-[#15803D]',
  context7: 'bg-[#4F46E5]',
};

const PluginLogo: React.FC<{ id: string; category: 'connector' | 'skill' }> = ({ id, category }) => {
  switch (id) {
    case 'google-drive':
      return (
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-6 h-6">
            <path fill="#0066DA" d="M6.5 19.5L2 12l4.5-7.5h5L7 12l4.5 7.5z" />
            <path fill="#00AC47" d="M11.5 4.5h5L21 12h-5z" />
            <path fill="#EA4335" d="M21 12l-4.5 7.5h-10L11 12z" />
          </svg>
        </div>
      );
    case 'gmail':
      return (
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-6 h-6">
            <path fill="#EA4335" d="M3 6.5V18a1.5 1.5 0 001.5 1.5H6V10l6 4.5L18 10v9.5h1.5A1.5 1.5 0 0021 18V6.5l-9 6.5z" />
            <path fill="#FBBC04" d="M18 10V19.5h1.5A1.5 1.5 0 0021 18V6.5l-3 2.2z" />
            <path fill="#34A853" d="M3 6.5V18a1.5 1.5 0 001.5 1.5H6V10L3 7.8z" />
            <path fill="#C5221F" d="M3 6.5L12 13l9-6.5a1.5 1.5 0 00-1.5-1H18l-6 4.5L6 5.5H4.5a1.5 1.5 0 00-1.5 1z" />
          </svg>
        </div>
      );
    case 'google-calendar':
      return (
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-6 h-6">
            <rect x="3" y="4" width="18" height="17" rx="3" fill="#4285F4" />
            <rect x="6" y="7" width="12" height="11" rx="1.5" fill="#FFFFFF" />
            <text x="12" y="15.5" textAnchor="middle" fontSize="8" fontWeight="700" fill="#1A73E8" fontFamily="sans-serif">31</text>
          </svg>
        </div>
      );
    case 'microsoft-365':
      return (
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-5.5 h-5.5">
            <rect x="3" y="3" width="8.5" height="8.5" fill="#F25022" />
            <rect x="12.5" y="3" width="8.5" height="8.5" fill="#7FBA00" />
            <rect x="3" y="12.5" width="8.5" height="8.5" fill="#00A4EF" />
            <rect x="12.5" y="12.5" width="8.5" height="8.5" fill="#FFB900" />
          </svg>
        </div>
      );
    case 'google-sheets':
      return (
        <div className="w-10 h-10 rounded-xl bg-[#0F9D58]/20 border border-[#0F9D58]/30 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-6 h-6">
            <path fill="#0F9D58" d="M6 3h8l4 4v14a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 014 21V4.5A1.5 1.5 0 015.5 3z" />
            <path fill="#FFFFFF" d="M7.5 10.5h9v7h-9zm1.5 1.5v1.5h2.5V12zm3.5 0v1.5h2.5V12zM9 14.5V16h2.5v-1.5zm3.5 0V16h2.5v-1.5z" />
          </svg>
        </div>
      );
    case 'google-docs':
      return (
        <div className="w-10 h-10 rounded-xl bg-[#4285F4]/20 border border-[#4285F4]/30 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-6 h-6">
            <path fill="#4285F4" d="M6 3h8l4 4v14a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 014 21V4.5A1.5 1.5 0 015.5 3z" />
            <path fill="#FFFFFF" d="M7.5 10.5h9v1.5h-9zm0 3h9V15h-9zm0 3h6V18h-6z" />
          </svg>
        </div>
      );
    case 'canva':
      return (
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#00C4CC] to-[#7D2AE8] border border-white/10 flex items-center justify-center shrink-0">
          <span className="font-serif-claude italic font-bold text-[15px] text-white">C</span>
        </div>
      );
    case 'slack':
      return (
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-6 h-6">
            <rect x="3" y="9.5" width="7" height="2.8" rx="1.4" fill="#E01E5A" />
            <rect x="9.5" y="3" width="2.8" height="7" rx="1.4" fill="#36C5F0" />
            <rect x="14" y="9.5" width="7" height="2.8" rx="1.4" fill="#2EB67D" />
            <rect x="11.7" y="14" width="2.8" height="7" rx="1.4" fill="#ECB22E" />
          </svg>
        </div>
      );
    case 'notion':
      return (
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-6 h-6">
            <rect x="4" y="4" width="16" height="16" rx="2.5" fill="#FFFFFF" />
            <path fill="#141413" d="M8.5 17V7h2.2l4.3 6.2V7H17v10h-2.1l-4.4-6.4V17z" />
          </svg>
        </div>
      );
    case 'github':
      return (
        <div className="w-10 h-10 rounded-xl bg-[#24292F] border border-white/15 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white">
            <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
          </svg>
        </div>
      );
    case 'atlassian':
      return (
        <div className="w-10 h-10 rounded-xl bg-[#0052CC]/20 border border-[#0052CC]/35 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-6 h-6">
            <path fill="#2684FF" d="M8.7 11.4c-.4-.6-1.2-.5-1.5.1L3.3 19c-.3.5.1 1.1.7 1.1h5.3c.3 0 .6-.2.7-.5 1.1-2.3.5-5.7-1.3-8.2z" />
            <path fill="#0052CC" d="M11.6 4.3c-1.8 2.9-2 6.6-.5 10l2.7 5.3c.1.3.4.5.7.5h5.5c.6 0 1-.6.7-1.1L13 4.3c-.3-.5-1.1-.5-1.4 0z" />
          </svg>
        </div>
      );
    case 'figma':
      return (
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-5.5 h-5.5">
            <path fill="#F24E1E" d="M8.5 3h3.5v6H8.5a3 3 0 010-6z" />
            <path fill="#FF7262" d="M12 3h3.5a3 3 0 010 6H12z" />
            <path fill="#A259FF" d="M8.5 9H12v6H8.5a3 3 0 010-6z" />
            <circle cx="15" cy="12" r="3" fill="#1ABCFE" />
            <path fill="#0ACF83" d="M8.5 15H12v3a3 3 0 01-3.5 0 3 3 0 010-3z" />
          </svg>
        </div>
      );
    default: {
      const iconBg = ACCENT_BY_ID[id] || 'bg-[var(--bg-elevated)]';
      return (
        <div className={`w-10 h-10 rounded-xl ${iconBg} border border-white/10 flex items-center justify-center shrink-0 text-white`}>
          {category === 'skill' ? <Sparkles className="w-5 h-5" /> : <Plug className="w-5 h-5" />}
        </div>
      );
    }
  }
};

export const PluginsView: React.FC<PluginsViewProps> = ({ mcpStates, onOpenMcpSettings }) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'connector' | 'skill'>('all');
  const [installed, setInstalled] = useState<InstalledPlugin[]>([]);
  const [catalog, setCatalog] = useState<OnlinePlugin[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [githubPromptOpen, setGithubPromptOpen] = useState(false);
  const [githubRepoInput, setGithubRepoInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pendingTokenSetup, setPendingTokenSetup] = useState<{
    pluginName: string;
    serverNames: string[];
    envVars: string[];
    values: Record<string, string>;
  } | null>(null);
  const [showAllInstalled, setShowAllInstalled] = useState(false);
  const [showAllCatalog, setShowAllCatalog] = useState(false);
  const [savingToken, setSavingToken] = useState(false);

  const refreshInstalled = async () => {
    const list = await window.vesper.listClaudePlugins();
    setInstalled(Array.isArray(list) ? list : []);
  };

  useEffect(() => {
    void refreshInstalled().catch((err) =>
      setStatusMsg(err instanceof Error ? err.message : String(err))
    );
    setLoadingCatalog(true);
    void window.vesper
      .discoverOnlineClaudePlugins()
      .then((items) => setCatalog(Array.isArray(items) ? items : []))
      .catch((err) => setStatusMsg(err instanceof Error ? err.message : String(err)))
      .finally(() => setLoadingCatalog(false));
  }, []);

  const installedNames = useMemo(() => {
    const set = new Set<string>();
    for (const p of installed) set.add(p.name.toLowerCase());
    for (const m of mcpStates) set.add(m.name.toLowerCase());
    return set;
  }, [installed, mcpStates]);

  const filteredCatalog = useMemo(() => {
    return catalog.filter((item) => {
      if (filter === 'connector' && item.category !== 'connector') return false;
      if (filter === 'skill' && item.category !== 'skill') return false;
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q)
      );
    });
  }, [catalog, filter, query]);

  const visibleCatalog = showAllCatalog ? filteredCatalog : filteredCatalog.slice(0, 12);

  const handleInstallCatalogItem = async (item: OnlinePlugin) => {
    if (installingId) return;
    setInstallingId(item.id);
    setStatusMsg(null);
    try {
      const res = await window.vesper.installClaudePluginFromGithub(item.repo, item.subPath, item.id);
      if (res.ok) {
        await refreshInstalled();
        if (res.needsEnvVars && res.needsEnvVars.length > 0 && res.serverNames?.length) {
          setPendingTokenSetup({
            pluginName: item.name,
            serverNames: res.serverNames,
            envVars: res.needsEnvVars,
            values: Object.fromEntries(res.needsEnvVars.map((v) => [v, ''])),
          });
          setStatusMsg(`${item.name} added — enter token(s) below to connect.`);
        } else {
          setStatusMsg(`Connected ${item.name}`);
        }
      } else {
        setStatusMsg(res.error || `Failed to install ${item.name}`);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallingId(null);
    }
  };

  const handleSaveTokenSetup = async () => {
    if (!pendingTokenSetup || savingToken) return;
    setSavingToken(true);
    try {
      const trimmedValues = Object.fromEntries(
        Object.entries(pendingTokenSetup.values).map(([k, v]) => [k, String(v ?? '').trim()])
      );
      await window.vesper.saveClaudePluginEnv(pendingTokenSetup.serverNames, trimmedValues);
      const name = pendingTokenSetup.pluginName;
      setPendingTokenSetup(null);
      setStatusMsg(`Saved credentials and connected ${name}.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingToken(false);
    }
  };

  const handleInstallGithubRepo = async () => {
    if (!githubRepoInput.trim() || installingId) return;
    setInstallingId('github-custom');
    setStatusMsg(null);
    try {
      const res = await window.vesper.installClaudePluginFromGithub(githubRepoInput.trim());
      if (res.ok) {
        await refreshInstalled();
        setGithubPromptOpen(false);
        setGithubRepoInput('');
        setStatusMsg('Plugin installed from GitHub.');
      } else {
        setStatusMsg(res.error || 'Failed to install plugin from GitHub.');
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallingId(null);
    }
  };

  const handleInstallFolder = async () => {
    setAddMenuOpen(false);
    if (installingId) return;
    setInstallingId('local-folder');
    setStatusMsg(null);
    try {
      const res = await window.vesper.installClaudePluginFolder();
      if (res) {
        await refreshInstalled();
        setStatusMsg('Installed Claude plugin folder.');
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallingId(null);
    }
  };

  const handleRemove = async (rootDir: string, name: string) => {
    if (installingId) return;
    setInstallingId(`remove-${rootDir}`);
    setStatusMsg(null);
    try {
      const ok = await window.vesper.removeClaudePlugin(rootDir);
      if (ok) {
        await refreshInstalled();
        setStatusMsg(`Removed ${name}`);
      } else {
        setStatusMsg(`Could not remove ${name}.`);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallingId(null);
    }
  };

  return (
    <div className="w-full h-full flex flex-col overflow-y-auto px-8 py-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6 shrink-0">
        <h1 className="font-serif-claude text-[28px] font-normal text-[var(--text-primary)] tracking-tight">
          Plugins
        </h1>
      </div>

      {/* Search + Filter + Add */}
      <div className="flex items-center gap-2.5 mb-7 flex-wrap">
        <div className="flex-1 min-w-[240px] flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search plugins, connectors, skills..."
            className="flex-1 bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
        </div>

        <div className="flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-[12.5px]">
          {(
            [
              ['all', 'All'],
              ['connector', 'Connectors'],
              ['skill', 'Skills'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-1 rounded-lg transition-colors ${
                filter === id
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setAddMenuOpen((v) => !v)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[13px] font-medium hover:opacity-90 transition-opacity"
          >
            <span>Add</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {addMenuOpen && (
            <div className="absolute right-0 top-full mt-1.5 z-50 w-60 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl p-1.5 text-[13px]">
              <button
                type="button"
                onClick={() => {
                  setAddMenuOpen(false);
                  setGithubPromptOpen(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-[var(--bg-hover)] text-left text-[var(--text-primary)]"
              >
                <Github className="w-4 h-4 text-[var(--text-secondary)]" />
                <span>Install from GitHub…</span>
              </button>
              <button
                type="button"
                onClick={() => void handleInstallFolder()}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-[var(--bg-hover)] text-left text-[var(--text-primary)]"
              >
                <FolderOpen className="w-4 h-4 text-[var(--text-secondary)]" />
                <span>Install Local Plugin Folder…</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddMenuOpen(false);
                  onOpenMcpSettings();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-[var(--bg-hover)] text-left text-[var(--text-primary)]"
              >
                <Plus className="w-4 h-4 text-[var(--text-secondary)]" />
                <span>Add Custom MCP Server…</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {githubPromptOpen && (
        <div className="mb-6 p-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-2.5">
          <Github className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            autoFocus
            value={githubRepoInput}
            onChange={(e) => setGithubRepoInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleInstallGithubRepo();
              if (e.key === 'Escape') setGithubPromptOpen(false);
            }}
            placeholder="owner/repo or https://github.com/owner/claude-plugin"
            className="flex-1 bg-transparent text-[13px] text-[var(--text-primary)] outline-none"
          />
          <button
            type="button"
            onClick={() => void handleInstallGithubRepo()}
            disabled={!githubRepoInput.trim() || installingId === 'github-custom'}
            className="px-3 py-1 rounded-lg bg-[var(--accent)] text-white text-[12.5px] font-medium disabled:opacity-40"
          >
            {installingId === 'github-custom' ? 'Installing…' : 'Install'}
          </button>
          <button
            type="button"
            onClick={() => setGithubPromptOpen(false)}
            className="px-2.5 py-1 rounded-lg text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
        </div>
      )}

      {statusMsg && (
        <div className="mb-5 px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-secondary)]">
          {statusMsg}
        </div>
      )}

      {pendingTokenSetup && (
        <div className="mb-6 p-4 rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
              Connect {pendingTokenSetup.pluginName}
            </div>
            <button
              type="button"
              onClick={() => setPendingTokenSetup(null)}
              className="text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Skip for now
            </button>
          </div>
          <div className="space-y-2">
            {pendingTokenSetup.envVars.map((varName) => (
              <div key={varName} className="flex items-center gap-2">
                <label className="w-52 text-[12px] font-mono-claude text-[var(--text-secondary)] truncate">
                  {varName}
                </label>
                <input
                  type="password"
                  value={pendingTokenSetup.values[varName] || ''}
                  onChange={(e) =>
                    setPendingTokenSetup((prev) =>
                      prev ? { ...prev, values: { ...prev.values, [varName]: e.target.value } } : prev
                    )
                  }
                  placeholder={`Paste ${varName}...`}
                  className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleSaveTokenSetup()}
              disabled={savingToken}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-white text-[12.5px] font-medium hover:bg-[var(--accent-hover)] disabled:opacity-40"
            >
              {savingToken ? 'Saving…' : 'Save & Connect'}
            </button>
          </div>
        </div>
      )}

      {/* Your plugins */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Your plugins</h2>
          {(installed.length > 0 || mcpStates.length > 0) && (
            <button
              type="button"
              onClick={() => setShowAllInstalled((v) => !v)}
              className="flex items-center gap-1 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <span>{showAllInstalled ? 'Show less' : 'Show all'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <p className="text-[12.5px] text-[var(--text-muted)] mb-3">
          {installed.length > 0 || mcpStates.length > 0
            ? `Included: ${[...installed.map((p) => p.name), ...mcpStates.map((m) => m.name)]
                .slice(0, 4)
                .join(', ')}${installed.length + mcpStates.length > 4 ? ` and ${installed.length + mcpStates.length - 4} more` : ''}`
            : 'No Claude plugins installed yet. Install from below or click Add.'}
        </p>

        {showAllInstalled && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
            {installed.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              >
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                    {p.name} {p.version ? <span className="text-[11px] text-[var(--text-muted)]">v{p.version}</span> : null}
                  </div>
                  <div className="text-[11.5px] text-[var(--text-muted)]">
                    {p.skillsCount} skills · {p.commandsCount} commands · {p.mcpCount} MCP
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemove(p.rootDir, p.name)}
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-400 hover:bg-[var(--bg-hover)]"
                  title="Remove plugin"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Most used / Discover */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Most used</h2>
            {loadingCatalog && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-muted)]" />}
          </div>
          {filteredCatalog.length > 12 && (
            <button
              type="button"
              onClick={() => setShowAllCatalog((v) => !v)}
              className="flex items-center gap-1 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <span>{showAllCatalog ? 'Show less' : 'Show all'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
          {visibleCatalog.map((item) => {
            const isInstalled =
              installedNames.has(item.id.toLowerCase()) || installedNames.has(item.name.toLowerCase());
            const isBusy = installingId === item.id;
            return (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 py-1 group"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <PluginLogo id={item.id} category={item.category} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                        {item.name}
                      </span>
                      <span className="w-3.5 h-3.5 rounded-full border border-[var(--border-strong)] flex items-center justify-center text-[9px] text-[var(--text-muted)]">
                        ✓
                      </span>
                    </div>
                    <p className="text-[12.5px] text-[var(--text-secondary)] line-clamp-1 mt-0.5">
                      {item.description}
                    </p>
                    <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                      {item.category === 'skill' ? 'Skill' : 'Connector'} · By {item.author}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isInstalled || isBusy}
                  onClick={() => void handleInstallCatalogItem(item)}
                  className={`shrink-0 px-2.5 py-1 rounded-lg text-[12px] font-medium transition-colors ${
                    isInstalled
                      ? 'bg-emerald-500/15 text-emerald-400 cursor-default inline-flex items-center gap-1'
                      : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] opacity-85 group-hover:opacity-100'
                  }`}
                >
                  {isBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isInstalled ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Added</span>
                    </>
                  ) : (
                    'Add'
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
