import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  ExternalLink,
  FolderKanban,
  Globe,
  HelpCircle,
  Home,
  KeyRound,
  Library,
  ListFilter,
  LogIn,
  LogOut,
  MessageSquare,
  Monitor,
  MoreHorizontal,
  Pencil,
  Plug,
  Plus,
  Search,
  Settings,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { CloudUserInfo, Conversation, LanguageMode, McpServerState, ProviderConfig } from '../../shared/types';
import { LANGUAGE_MODE_OPTIONS, SUPPORTED_LANGUAGES, UiStrings } from '../utils/i18n';
import { VesperMark } from './VesperMark';

export type ActiveNav = 'chat' | 'projects' | 'library' | 'explore' | 'plugins';
export type WorkspaceMode = 'chat' | 'code';

interface SidebarProps {
  collapsed: boolean;
  settingsOpen?: boolean;
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
  activeNav: ActiveNav;
  onSelectNav: (nav: ActiveNav) => void;
  conversations: Conversation[];
  streamingConversationIds?: string[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onToggleStar: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenSearch: () => void;
  onOpenSettings: (
    tab?: 'account' | 'providers' | 'mcp' | 'memory' | 'appearance' | 'desktop' | 'about'
  ) => void;
  onOpenHelp: () => void;
  onOpenLanguageModal?: () => void;
  onOpenShortcutsModal?: () => void;
  onNewProject?: () => void;
  userName: string;
  avatarDataUrl?: string | null;
  cloudUser: CloudUserInfo | null;
  onOpenAuthGate: () => void;
  onSignOutCloud: () => void;
  language: string;
  languageMode: LanguageMode;
  ui: UiStrings;
  onChangeLanguage: (lang: string) => void;
  onChangeLanguageMode: (mode: LanguageMode) => void;
  providers: ProviderConfig[];
  mcpStates: McpServerState[];
}

const formatStamp = (ts?: number): string => {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  const diffDays = Math.floor((now.getTime() - ts) / 86400000);
  if (diffDays < 7) return `${Math.max(1, diffDays)}d`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

/**
 * OpenCode-inspired single sidebar: flat navigation, a plain thread list and a
 * quiet footer. Replaces the old icon rail + contextual panel chrome.
 */
export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  settingsOpen = false,
  workspaceMode,
  onChangeWorkspaceMode,
  activeNav,
  onSelectNav,
  conversations,
  streamingConversationIds = [],
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onToggleStar,
  onRenameConversation,
  onDeleteConversation,
  onOpenSearch,
  onOpenSettings,
  onOpenHelp,
  onOpenLanguageModal,
  onOpenShortcutsModal,
  onNewProject,
  userName,
  avatarDataUrl,
  cloudUser,
  onOpenAuthGate,
  onSignOutCloud,
  language,
  languageMode,
  ui,
  onChangeLanguage,
  onChangeLanguageMode,
  providers,
  mcpStates,
}) => {
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [chatsExpanded, setChatsExpanded] = useState(true);
  const [starredOnly, setStarredOnly] = useState(false);
  const [showAllChats, setShowAllChats] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [langSubOpen, setLangSubOpen] = useState(false);
  const [helpSubOpen, setHelpSubOpen] = useState(false);
  const [keysSubOpen, setKeysSubOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('vesper_sidebar_width'));
      if (Number.isFinite(saved) && saved >= 200 && saved <= 460) return saved;
    } catch {
      // ignore
    }
    return 264;
  });
  const resizingRef = useRef(false);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      const next = Math.max(200, Math.min(460, e.clientX));
      setSidebarWidth(next);
    };
    const onMouseUp = () => {
      if (!resizingRef.current) return;
      resizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('vesper_sidebar_width', String(sidebarWidth));
    } catch {
      // ignore
    }
  }, [sidebarWidth]);

  const configuredCount = providers.filter((p) => p.enabled && p.hasKey).length;
  const connectedMcpCount = mcpStates.filter((s) => s.status === 'connected').length;

  const visibleChats = starredOnly ? conversations.filter((c) => c.starred) : conversations;
  const displayedChats = showAllChats ? visibleChats : visibleChats.slice(0, 12);

  const navItems: Array<{
    id: ActiveNav;
    label: string;
    icon: React.FC<{ className?: string }>;
    dot?: boolean;
  }> = [
    { id: 'projects', label: ui.projects, icon: FolderKanban },
    { id: 'library', label: ui.library, icon: Library },
    { id: 'explore', label: ui.explore, icon: Sparkles, dot: true },
    { id: 'plugins', label: ui.plugins, icon: Plug },
  ];

  const renderConvItem = (c: Conversation) => {
    const active = !settingsOpen && activeNav === 'chat' && c.id === activeConversationId;
    const isEditing = editingId === c.id;
    const isStreaming = streamingConversationIds.includes(c.id);
    const stamp = formatStamp(c.updatedAt);

    return (
      <div
        key={c.id}
        role="button"
        tabIndex={0}
        aria-current={active ? 'true' : undefined}
        className={`group relative flex items-center gap-2 rounded-lg pl-2.5 pr-1.5 py-[7px] text-[13px] cursor-pointer transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--accent-ring)] ${
          active
            ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60 hover:text-[var(--text-primary)]'
        }`}
        onClick={() => {
          if (!isEditing) {
            onSelectNav('chat');
            onSelectConversation(c.id);
          }
        }}
        onKeyDown={(e) => {
          if (isEditing) return;
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectNav('chat');
            onSelectConversation(c.id);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setMenuOpenId(c.id);
        }}
      >
        {isEditing ? (
          <input
            autoFocus
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            onBlur={() => {
              if (editTitle.trim()) onRenameConversation(c.id, editTitle.trim());
              setEditingId(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (editTitle.trim()) onRenameConversation(c.id, editTitle.trim());
                setEditingId(null);
              } else if (e.key === 'Escape') {
                setEditingId(null);
              }
            }}
            className="w-full bg-[var(--bg-elevated)] border border-[var(--accent)]/60 rounded-md px-1.5 py-0.5 text-[13px] outline-none text-[var(--text-primary)]"
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <>
            {isStreaming ? (
              <span
                className="w-3.5 h-3.5 shrink-0 flex items-center justify-center"
                title="Generating response…"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
              </span>
            ) : c.starred ? (
              <Star className="w-3.5 h-3.5 shrink-0 text-[var(--accent)] fill-[var(--accent)]" />
            ) : (
              <MessageSquare className="w-3.5 h-3.5 shrink-0 text-[var(--text-faint)]" />
            )}
            <span className="truncate flex-1 min-w-0">{c.title || 'Untitled chat'}</span>
            {!isStreaming && stamp && (
              <span
                className={`font-mono text-[10px] text-[var(--text-faint)] shrink-0 tabular-nums ${
                  menuOpenId === c.id ? 'hidden' : 'group-hover:hidden'
                }`}
              >
                {stamp}
              </span>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpenId(menuOpenId === c.id ? null : c.id);
              }}
              className={`p-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition-colors shrink-0 ${
                menuOpenId === c.id
                  ? 'inline-flex bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'hidden group-hover:inline-flex group-focus-within:inline-flex'
              }`}
              title="Chat options"
              aria-label="Chat options"
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
          </>
        )}

        {menuOpenId === c.id && (
          <div
            className="v-popover absolute right-1 top-8 z-40 w-36 p-1 text-[12.5px]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="v-menu-item text-[12.5px]"
              onClick={() => {
                onToggleStar(c.id);
                setMenuOpenId(null);
              }}
            >
              <Star
                className={`w-3.5 h-3.5 ${
                  c.starred ? 'fill-[var(--accent)] text-[var(--accent)]' : 'text-[var(--text-muted)]'
                }`}
              />
              {c.starred ? 'Unstar' : 'Star'}
            </button>
            <button
              className="v-menu-item text-[12.5px]"
              onClick={() => {
                setEditTitle(c.title);
                setEditingId(c.id);
                setMenuOpenId(null);
              }}
            >
              <Pencil className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              Rename
            </button>
            <button
              className="v-menu-item text-[12.5px] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              onClick={() => {
                onDeleteConversation(c.id);
                setMenuOpenId(null);
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        )}
      </div>
    );
  };

  if (collapsed) return null;

  return (
    <div
      className="relative h-full shrink-0 flex select-none"
      onClick={() => {
        if (menuOpenId) setMenuOpenId(null);
        if (profileOpen) setProfileOpen(false);
      }}
    >
      <aside
        style={{ width: `${sidebarWidth}px` }}
        className="relative h-full shrink-0 flex flex-col bg-[var(--bg-sidebar)]"
      >
        {/* Drag-to-resize handle on right edge */}
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            resizingRef.current = true;
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
          }}
          onDoubleClick={() => setSidebarWidth(264)}
          className="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-[var(--accent)]/40 active:bg-[var(--accent)] transition-colors z-30"
          title="Drag to resize sidebar (double-click to reset)"
        />

        <div className="flex-1 min-h-0 overflow-y-auto px-2.5 pt-1 pb-2 flex flex-col">
          {/* Primary navigation (OpenCode-style flat rows) */}
          <nav className="space-y-0.5" aria-label="Primary">
            <button
              onClick={() => onNewChat()}
              data-active={!settingsOpen && activeNav === 'chat' && !activeConversationId}
              className="v-nav-item"
              title="Home"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span className="flex-1">Home</span>
            </button>
            <button
              onClick={onOpenSearch}
              className="v-nav-item"
              title={`${ui.search} (Ctrl K)`}
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="flex-1">{ui.search}</span>
              <span className="v-kbd shrink-0">Ctrl K</span>
            </button>

            <div className="h-2.5" />

            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = !settingsOpen && activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.id === 'projects' && isActive && onNewProject) {
                      onNewProject();
                      return;
                    }
                    onSelectNav(item.id);
                  }}
                  data-active={isActive}
                  className="v-nav-item"
                  title={item.label}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.dot && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
                  )}
                </button>
              );
            })}

            <div className="my-2.5 mx-1 border-t border-[var(--border-subtle)]" />

            <button
              onClick={() => onNewChat()}
              className="v-nav-item"
              title={`${ui.newBtn} (Ctrl+N)`}
            >
              <Pencil className="w-4 h-4 shrink-0" />
              <span className="flex-1">{ui.newBtn}</span>
            </button>
          </nav>

          {/* Threads header */}
          <div className="group flex items-center justify-between px-2.5 pt-4 pb-1">
            <button
              onClick={() => setChatsExpanded((v) => !v)}
              className="flex items-center gap-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ChevronDown
                className={`w-3 h-3 transition-transform ${chatsExpanded ? '' : '-rotate-90'}`}
              />
              <span className="text-[11px] font-medium tracking-[0.04em]">Threads</span>
              <span className="text-[10.5px] text-[var(--text-faint)] tabular-nums">
                {visibleChats.length}
              </span>
            </button>
            <button
              onClick={() => setStarredOnly((v) => !v)}
              className={`p-1 rounded-md transition-all ${
                starredOnly
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
              title={starredOnly ? 'Showing starred only (click for all)' : 'Filter starred chats'}
              aria-label="Filter starred chats"
            >
              <ListFilter className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Conversation list */}
          <div className="flex-1 min-h-[80px]">
            {chatsExpanded && (
              <div className="space-y-0.5">
                {displayedChats.length === 0 ? (
                  <div className="mx-1 mt-1 flex flex-col items-center gap-2 rounded-xl border border-dashed border-[var(--border-default)] px-3 py-6 text-center">
                    <VesperMark size={22} />
                    <p className="text-[12.5px] text-[var(--text-secondary)]">
                      {starredOnly ? 'No starred chats yet.' : 'No chats yet.'}
                    </p>
                    <button
                      onClick={onNewChat}
                      className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent)] hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Start a new chat
                    </button>
                  </div>
                ) : (
                  <>
                    {displayedChats.map(renderConvItem)}
                    {visibleChats.length > 12 && (
                      <button
                        onClick={() => setShowAllChats((v) => !v)}
                        className="w-full text-left px-2.5 py-2 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        {showAllChats ? ui.showLess : `${ui.viewAll} (${visibleChats.length})`}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer: workspace switch + runtime status + account */}
        <div className="shrink-0 px-2.5 pt-1.5 pb-2.5">
          <div
            className="mb-1.5 flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-[11.5px]"
            role="group"
            aria-label="Workspace mode"
          >
            <button
              onClick={() => onChangeWorkspaceMode('chat')}
              aria-pressed={workspaceMode === 'chat'}
              title="Chat mode"
              className={`flex-1 flex items-center justify-center gap-1.5 rounded-md py-1 transition-colors ${
                workspaceMode === 'chat'
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <MessageSquare className="w-3 h-3" />
              {ui.chat || 'Chat'}
            </button>
            <button
              onClick={() => onChangeWorkspaceMode('code')}
              aria-pressed={workspaceMode === 'code'}
              title="Code & Artifacts mode"
              className={`flex-1 flex items-center justify-center gap-1.5 rounded-md py-1 transition-colors ${
                workspaceMode === 'code'
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Code2 className="w-3 h-3" />
              Code
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5 text-[11px] text-[var(--text-muted)]">
            <button
              onClick={() => onOpenSettings('providers')}
              className="flex items-center gap-1.5 rounded-md py-0.5 hover:text-[var(--text-primary)] transition-colors min-w-0"
              title="Manage BYOK providers"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  configuredCount > 0 ? 'bg-[var(--success)]' : 'bg-[var(--text-faint)]'
                }`}
              />
              <span className="truncate">
                {configuredCount} key{configuredCount === 1 ? '' : 's'} active
              </span>
            </button>
            {connectedMcpCount > 0 && (
              <button
                onClick={() => onOpenSettings('mcp')}
                className="flex items-center gap-1 rounded-md py-0.5 hover:text-[var(--text-primary)] transition-colors shrink-0"
                title={`${connectedMcpCount} active MCP server${connectedMcpCount === 1 ? '' : 's'}`}
              >
                <Monitor className="w-3 h-3" />
                <span>MCP {connectedMcpCount}</span>
              </button>
            )}
          </div>

          <button
            onClick={onOpenHelp}
            className="v-nav-item"
            title={`${ui.help} (Ctrl+/)`}
          >
            <HelpCircle className="w-4 h-4 shrink-0" />
            <span className="flex-1">{ui.help}</span>
          </button>
          <button
            onClick={() => onOpenSettings('account')}
            className="v-nav-item"
            title={`${ui.settings} (Ctrl+,)`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span className="flex-1">{ui.settings}</span>
            <span className="v-kbd shrink-0">Ctrl ,</span>
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              setProfileOpen((v) => !v);
            }}
            title={userName || 'Account'}
            aria-label="Account menu"
            className={`mt-1 w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors ${
              profileOpen
                ? 'bg-[var(--bg-hover)]'
                : 'hover:bg-[var(--bg-hover)]'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-full overflow-hidden flex items-center justify-center text-[11px] font-semibold shrink-0 ${
                profileOpen
                  ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                  : 'bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)]'
              }`}
            >
              {avatarDataUrl ? (
                <img src={avatarDataUrl} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                userName.slice(0, 1).toUpperCase() || 'V'
              )}
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block truncate text-[12.5px] font-medium text-[var(--text-primary)] leading-tight">
                {userName || 'Creator'}
              </span>
              <span className="block truncate text-[11px] text-[var(--text-muted)] leading-tight vesper-sensitive">
                {cloudUser?.email || 'Offline · BYOK'}
              </span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--text-faint)] shrink-0" />
          </button>
        </div>
      </aside>

      {/* Profile popover */}
      {profileOpen && (
        <div
          className="v-popover absolute left-2.5 bottom-[68px] z-50 w-[288px] max-h-[calc(100vh-96px)] overflow-y-auto p-1.5 text-[13px]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2.5 px-2 py-2 mb-1 border-b border-[var(--border-subtle)]">
            <div className="w-8 h-8 rounded-full bg-[var(--accent)] text-[var(--on-accent)] flex items-center justify-center text-[12px] font-semibold shrink-0 overflow-hidden">
              {avatarDataUrl ? (
                <img src={avatarDataUrl} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                userName.slice(0, 1).toUpperCase() || 'V'
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                {userName || 'Creator'}
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] truncate vesper-sensitive">
                {cloudUser?.email || 'Offline · BYOK'}
              </div>
            </div>
          </div>

          <button
            onClick={() => {
              setProfileOpen(false);
              onOpenSettings('account');
            }}
            className="v-menu-item justify-between"
          >
            <span className="flex items-center gap-2.5">
              <Settings className="w-4 h-4 text-[var(--text-muted)]" />
              <span>{ui.settings}</span>
            </span>
            <span className="v-kbd">Ctrl ,</span>
          </button>

          {/* Language */}
          <div className="relative">
            <button
              onClick={() => {
                if (onOpenLanguageModal) {
                  setProfileOpen(false);
                  onOpenLanguageModal();
                } else {
                  setLangSubOpen((v) => !v);
                  setHelpSubOpen(false);
                  setKeysSubOpen(false);
                }
              }}
              className="v-menu-item justify-between"
            >
              <span className="flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-[var(--text-muted)]" />
                <span>{ui.language}</span>
              </span>
              <span className="text-[11px] text-[var(--text-muted)] font-mono">{language}</span>
            </button>
            {langSubOpen && (
              <div className="ml-2 mb-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 space-y-1.5">
                <div className="max-h-36 overflow-y-auto space-y-0.5">
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <button
                      key={lang.name}
                      onClick={() => {
                        onChangeLanguage(lang.name);
                      }}
                      className={`w-full text-left px-2 py-1 rounded-md text-[12px] hover:bg-[var(--bg-hover)] ${
                        language === lang.name
                          ? 'text-[var(--accent)] font-medium'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {lang.nativeName}
                    </button>
                  ))}
                </div>
                <div className="border-t border-[var(--border-subtle)] pt-1 space-y-0.5">
                  <div className="px-2 text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    Mode
                  </div>
                  {LANGUAGE_MODE_OPTIONS.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => {
                        onChangeLanguageMode(m.id);
                        setLangSubOpen(false);
                        setProfileOpen(false);
                      }}
                      className={`w-full text-left px-2 py-1 rounded-md text-[11.5px] hover:bg-[var(--bg-hover)] ${
                        languageMode === m.id
                          ? 'text-[var(--accent)] font-medium'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Help */}
          <div className="relative">
            <button
              onClick={() => {
                setHelpSubOpen((v) => !v);
                setLangSubOpen(false);
                setKeysSubOpen(false);
              }}
              className="v-menu-item justify-between"
            >
              <span className="flex items-center gap-2.5">
                <HelpCircle className="w-4 h-4 text-[var(--text-muted)]" />
                <span>{ui.help}</span>
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${
                  helpSubOpen ? 'rotate-90' : ''
                }`}
              />
            </button>
            {helpSubOpen && (
              <div className="ml-2 mb-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 space-y-0.5 text-[12px]">
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    onOpenHelp();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                >
                  <span>Get help</span>
                </button>
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    onOpenShortcutsModal?.();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                >
                  <span>Keyboard shortcuts</span>
                  <span className="text-[10.5px] text-[var(--text-muted)] font-mono">Ctrl /</span>
                </button>
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    onOpenSettings('about');
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                >
                  <span>About Vesper</span>
                  <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                </button>
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    void window.vesper.openExternal('https://zstudio-lab.github.io/Vesper/support/');
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                >
                  <span>Vesper Docs</span>
                  <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                </button>
              </div>
            )}
          </div>

          <div className="my-1 border-t border-[var(--border-subtle)]" />

          <button
            onClick={() => {
              setProfileOpen(false);
              onOpenSettings('providers');
            }}
            className="v-menu-item"
          >
            <Upload className="w-4 h-4 text-[var(--text-muted)]" />
            <span>Configure BYOK keys</span>
          </button>

          <button
            onClick={() => {
              setProfileOpen(false);
              void window.vesper.openExternal('https://zstudio-lab.github.io/Vesper/download.html');
            }}
            className="v-menu-item"
          >
            <Monitor className="w-4 h-4 text-[var(--text-muted)]" />
            <span>Get apps and extensions</span>
          </button>

          {/* Get API keys */}
          <div className="relative">
            <button
              onClick={() => {
                setKeysSubOpen((v) => !v);
                setLangSubOpen(false);
              }}
              className="v-menu-item justify-between"
            >
              <span className="flex items-center gap-2.5">
                <KeyRound className="w-4 h-4 text-[var(--text-muted)]" />
                <span>Get API keys</span>
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${
                  keysSubOpen ? 'rotate-90' : ''
                }`}
              />
            </button>
            {keysSubOpen && (
              <div className="ml-2 mb-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 space-y-0.5 text-[12px]">
                {[
                  { name: 'Anthropic Console', url: 'https://console.anthropic.com/settings/keys' },
                  { name: 'OpenAI Platform', url: 'https://platform.openai.com/api-keys' },
                  { name: 'Google AI Studio', url: 'https://aistudio.google.com/apikey' },
                  { name: 'OpenRouter Keys', url: 'https://openrouter.ai/keys' },
                ].map((item) => (
                  <button
                    key={item.name}
                    onClick={() => {
                      void window.vesper.openExternal(item.url);
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                  >
                    <span>{item.name}</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="my-1 border-t border-[var(--border-subtle)]" />

          {cloudUser ? (
            <button
              onClick={() => {
                setProfileOpen(false);
                onSignOutCloud();
              }}
              className="v-menu-item"
            >
              <LogOut className="w-4 h-4 text-[var(--text-muted)]" />
              <span>Log out</span>
            </button>
          ) : (
            <button
              onClick={() => {
                setProfileOpen(false);
                onOpenAuthGate();
              }}
              className="v-menu-item text-[var(--accent)] font-medium"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign in with GitHub</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
