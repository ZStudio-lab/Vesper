import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  ExternalLink,
  FolderKanban,
  Globe,
  HelpCircle,
  KeyRound,
  Library,
  ListFilter,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Monitor,
  MoreHorizontal,
  PanelLeftClose,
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
  onToggleCollapse: () => void;
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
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
  onOpenMenu: () => void;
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

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  workspaceMode,
  onChangeWorkspaceMode,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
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
  onOpenMenu,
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
      const next = Math.max(200, Math.min(460, e.clientX - 52));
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

  const visibleChats = starredOnly
    ? conversations.filter((c) => c.starred)
    : conversations;
  const displayedChats = showAllChats ? visibleChats : visibleChats.slice(0, 12);

  const navItems: Array<{
    id: ActiveNav;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: string;
    dot?: boolean;
  }> = [
    { id: 'chat', label: 'Chats', icon: MessageSquare },
    { id: 'projects', label: ui.projects, icon: FolderKanban, badge: 'New project' },
    { id: 'library', label: ui.library, icon: Library },
    { id: 'explore', label: ui.explore, icon: Sparkles, dot: true },
    { id: 'plugins', label: ui.plugins, icon: Plug },
  ];

  const panelTitle =
    activeNav === 'chat'
      ? 'History'
      : activeNav === 'projects'
        ? ui.projects
        : activeNav === 'library'
          ? ui.library
          : activeNav === 'explore'
            ? ui.explore
            : ui.plugins;

  const renderConvItem = (c: Conversation) => {
    const active = activeNav === 'chat' && c.id === activeConversationId;
    const isEditing = editingId === c.id;
    const isStreaming = streamingConversationIds.includes(c.id);
    const stamp = formatStamp(c.updatedAt);

    return (
      <div
        key={c.id}
        className={`group relative flex items-center gap-2 rounded-lg pl-2.5 pr-1.5 py-2 text-[13px] cursor-pointer transition-colors border ${
          active
            ? 'bg-[var(--bg-active)] border-[var(--border-subtle)] text-[var(--text-primary)] font-medium'
            : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
        onClick={() => {
          if (!isEditing) {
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
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            isStreaming
              ? 'bg-[var(--accent)] animate-pulse'
              : active
                ? 'bg-[var(--accent)]'
                : 'bg-[var(--border-strong)] group-hover:bg-[var(--text-muted)]'
          }`}
          title={isStreaming ? 'Generating response…' : undefined}
        />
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
            <span className="truncate flex-1 min-w-0">{c.title || 'Untitled chat'}</span>
            {c.starred && (
              <Star className="w-3 h-3 text-[var(--accent)] fill-[var(--accent)] shrink-0 group-hover:hidden" />
            )}
            {!isStreaming && stamp && menuOpenId !== c.id && (
              <span
                className={`font-mono text-[10px] text-[var(--text-faint)] shrink-0 tabular-nums ${
                  c.starred ? 'hidden group-hover:inline' : 'group-hover:hidden'
                }`}
              >
                {stamp}
              </span>
            )}
            <div
              className={`${
                menuOpenId === c.id ? 'flex' : 'hidden group-hover:flex'
              } items-center gap-0.5 shrink-0`}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteConversation(c.id);
                }}
                className="p-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--danger)] transition-colors"
                title="Delete chat"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpenId(menuOpenId === c.id ? null : c.id);
                }}
                className={`p-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition-colors ${
                  menuOpenId === c.id ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]' : ''
                }`}
                title="Chat options"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}

        {menuOpenId === c.id && (
          <div
            className="v-popover absolute right-1 top-9 z-40 w-36 p-1 text-[12.5px]"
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

  return (
    <div
      className="relative h-full shrink-0 flex select-none"
      onClick={() => {
        if (menuOpenId) setMenuOpenId(null);
        if (profileOpen) setProfileOpen(false);
      }}
    >
      {/* ------------------------------------------------ */}
      {/* Icon rail (always visible)                       */}
      {/* ------------------------------------------------ */}
      <aside className="w-[52px] h-full shrink-0 flex flex-col items-center bg-[var(--bg-rail)] border-r border-[var(--border-subtle)]">
        <div className="h-12 w-full flex items-center justify-center drag-region shrink-0">
          <button
            onClick={onNewChat}
            className="no-drag w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors"
            title="Vesper — New chat"
          >
            <VesperMark size={22} />
          </button>
        </div>

        <div className="flex flex-col items-center gap-1 w-full px-2">
          <button
            onClick={onNewChat}
            title={`${ui.newBtn} (Ctrl+N)`}
            aria-label={ui.newBtn}
            className="no-drag w-9 h-9 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] flex items-center justify-center hover:bg-[var(--accent-hover)] transition-colors shadow-[var(--shadow-tile)]"
          >
            <Plus className="w-[18px] h-[18px]" strokeWidth={2.4} />
          </button>
          <button
            onClick={onOpenSearch}
            className="v-rail-btn no-drag"
            title={`${ui.search} (Ctrl+Shift+K)`}
            aria-label={ui.search}
          >
            <Search className="w-[18px] h-[18px]" />
          </button>
        </div>

        <div className="my-2.5 w-6 h-px bg-[var(--border-subtle)] shrink-0" />

        <nav className="flex flex-col items-center gap-1 w-full px-2" aria-label="Primary">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            const handleClick = () => {
              if (item.id === 'projects' && isActive && onNewProject) {
                onNewProject();
                return;
              }
              onSelectNav(item.id);
            };
            return (
              <button
                key={item.id}
                onClick={handleClick}
                data-active={isActive}
                className="v-rail-btn no-drag"
                title={item.label}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon className="w-[18px] h-[18px]" />
                {item.dot && (
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex-1" />

        {/* Workspace mode switch */}
        <div
          className="flex flex-col items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 mb-2.5"
          role="group"
          aria-label="Workspace mode"
        >
          <button
            onClick={() => onChangeWorkspaceMode('chat')}
            title="Chat mode"
            aria-pressed={workspaceMode === 'chat'}
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
              workspaceMode === 'chat'
                ? 'bg-[var(--bg-elevated)] text-[var(--accent)] shadow-[var(--shadow-tile)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onChangeWorkspaceMode('code')}
            title="Code & Artifacts mode"
            aria-pressed={workspaceMode === 'code'}
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
              workspaceMode === 'code'
                ? 'bg-[var(--bg-elevated)] text-[var(--accent)] shadow-[var(--shadow-tile)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-1 pb-2">
          <button
            onClick={onOpenHelp}
            className="v-rail-btn"
            title={`${ui.help} (Ctrl+/)`}
            aria-label={ui.help}
          >
            <HelpCircle className="w-[18px] h-[18px]" />
          </button>
          <button
            onClick={() => onOpenSettings('providers')}
            className="v-rail-btn"
            title={`${ui.settings} (Ctrl+,)`}
            aria-label={ui.settings}
          >
            <Settings className="w-[18px] h-[18px]" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setProfileOpen((v) => !v);
            }}
            title={userName || 'Account'}
            aria-label="Account menu"
            className={`mt-0.5 w-8 h-8 rounded-full overflow-hidden flex items-center justify-center text-[12px] font-semibold shrink-0 transition-all ${
              profileOpen
                ? 'bg-[var(--accent)] text-[var(--on-accent)] ring-2 ring-[var(--accent-ring)]'
                : 'bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
            }`}
          >
            {avatarDataUrl ? (
              <img src={avatarDataUrl} alt="Profile" className="w-full h-full object-cover" />
            ) : (
              userName.slice(0, 1).toUpperCase() || 'V'
            )}
          </button>
        </div>
      </aside>

      {/* ------------------------------------------------ */}
      {/* Contextual panel (collapsible)                   */}
      {/* ------------------------------------------------ */}
      {!collapsed && (
        <aside
          style={{ width: `${sidebarWidth}px` }}
          className="relative h-full shrink-0 flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)]"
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

          {/* Header */}
          <div className="h-12 px-3 flex items-center justify-between gap-1 drag-region shrink-0">
            <span className="v-eyebrow truncate pl-1">{panelTitle}</span>
            <div className="flex items-center gap-0.5 no-drag shrink-0">
              <button
                onClick={onOpenMenu}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                title="Application menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              {(canGoBack || canGoForward) && (
                <>
                  <button
                    onClick={onGoBack}
                    disabled={!canGoBack}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-30 transition-colors"
                    title="Back"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={onGoForward}
                    disabled={!canGoForward}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-30 transition-colors"
                    title="Forward"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                onClick={onToggleCollapse}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                title="Collapse sidebar (Ctrl+Shift+B)"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Search trigger */}
          <div className="px-2.5 pt-0.5 pb-2">
            <button
              onClick={onOpenSearch}
              className="w-full flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-muted)] hover:border-[var(--border-default)] hover:text-[var(--text-secondary)] transition-colors"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="flex-1 text-left truncate">{ui.search}</span>
              <span className="v-kbd">Ctrl K</span>
            </button>
          </div>

          {/* Threads header */}
          <div className="flex items-center justify-between px-3.5 pt-1.5 pb-1.5">
            <button
              onClick={() => setChatsExpanded((v) => !v)}
              className="flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ChevronDown
                className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${
                  chatsExpanded ? '' : '-rotate-90'
                }`}
              />
              <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                {ui.chatsAndTasks}
              </span>
              <span className="text-[11px] text-[var(--text-faint)] tabular-nums">
                {visibleChats.length}
              </span>
            </button>
            <button
              onClick={() => setStarredOnly((v) => !v)}
              className={`p-1.5 rounded-md transition-colors ${
                starredOnly
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
              title={starredOnly ? 'Showing starred only (click for all)' : 'Filter starred chats'}
            >
              <ListFilter className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Conversation list */}
          <div className="flex-1 overflow-y-auto px-2 pb-4">
            {chatsExpanded && (
              <div className="space-y-0.5">
                {displayedChats.length === 0 ? (
                  <div className="mx-1 mt-1 rounded-xl border border-dashed border-[var(--border-default)] px-3 py-5 text-center">
                    <p className="text-[12.5px] text-[var(--text-secondary)]">
                      {starredOnly ? 'No starred chats yet.' : 'No chats yet.'}
                    </p>
                    <button
                      onClick={onNewChat}
                      className="mt-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent)] hover:underline"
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

          {/* Status footer */}
          <div className="px-3 py-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <button
              onClick={() => onOpenSettings('providers')}
              className="flex items-center gap-1.5 rounded-md px-1 py-0.5 hover:text-[var(--text-primary)] transition-colors min-w-0"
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
                className="flex items-center gap-1.5 rounded-md px-1 py-0.5 hover:text-[var(--text-primary)] transition-colors shrink-0"
                title={`${connectedMcpCount} active MCP server${connectedMcpCount === 1 ? '' : 's'}`}
              >
                <Monitor className="w-3 h-3" />
                <span>MCP {connectedMcpCount}</span>
              </button>
            )}
          </div>
        </aside>
      )}

      {/* ------------------------------------------------ */}
      {/* Profile popover (anchored to the rail)           */}
      {/* ------------------------------------------------ */}
      {profileOpen && (
        <div
          className="v-popover absolute left-[58px] bottom-2 z-50 w-[272px] p-1.5 text-[13px]"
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
