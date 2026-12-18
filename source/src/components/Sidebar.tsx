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
  PanelLeft,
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
    return 248;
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

  const visibleChats = starredOnly
    ? conversations.filter((c) => c.starred)
    : conversations;
  const displayedChats = showAllChats ? visibleChats : visibleChats.slice(0, 10);

  if (collapsed) {
    return null;
  }

  const renderConvItem = (c: Conversation) => {
    const active = activeNav === 'chat' && c.id === activeConversationId;
    const isEditing = editingId === c.id;
    const isStreaming = streamingConversationIds.includes(c.id);

    return (
      <div
        key={c.id}
        className={`group relative flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] cursor-pointer transition-colors ${
          active
            ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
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
            isStreaming ? 'bg-[var(--accent)] animate-pulse' : 'border border-[var(--text-muted)]'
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
            className="w-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded px-1.5 py-0.5 text-[13px] outline-none text-[var(--text-primary)]"
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <>
            <span
              className="truncate flex-1"
              style={{
                maskImage: 'linear-gradient(to right, black 82%, transparent 100%)',
                WebkitMaskImage: 'linear-gradient(to right, black 82%, transparent 100%)',
              }}
            >
              {c.title || 'Untitled chat'}
              {isStreaming && (
                <span className="ml-1.5 inline-block w-1 h-1 rounded-full bg-[var(--accent)] animate-ping align-middle" />
              )}
            </span>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteConversation(c.id);
                }}
                className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-red-400 transition-opacity"
                title="Delete chat"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpenId(menuOpenId === c.id ? null : c.id);
                }}
                className={`${
                  active || menuOpenId === c.id
                    ? 'opacity-100'
                    : 'opacity-0 group-hover:opacity-100'
                } p-0.5 rounded hover:bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-opacity`}
                title="Chat options"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}

        {menuOpenId === c.id && (
          <div
            className="absolute right-1 top-8 z-40 w-36 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-lg py-1 text-[12.5px]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-left"
              onClick={() => {
                onToggleStar(c.id);
                setMenuOpenId(null);
              }}
            >
              <Star className={`w-3.5 h-3.5 ${c.starred ? 'fill-[var(--accent)] text-[var(--accent)]' : ''}`} />
              {c.starred ? 'Unstar' : 'Star'}
            </button>
            <button
              className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-left"
              onClick={() => {
                setEditTitle(c.title);
                setEditingId(c.id);
                setMenuOpenId(null);
              }}
            >
              <Pencil className="w-3.5 h-3.5" />
              Rename
            </button>
            <button
              className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--bg-hover)] text-red-500 text-left"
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
    <aside
      style={{ width: `${sidebarWidth}px` }}
      className="relative shrink-0 h-full flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] select-none"
      onClick={() => {
        if (menuOpenId) setMenuOpenId(null);
        if (profileOpen) setProfileOpen(false);
      }}
    >
      {/* Drag-to-resize handle on right edge */}
      <div
        onMouseDown={(e) => {
          e.preventDefault();
          resizingRef.current = true;
          document.body.style.cursor = 'col-resize';
          document.body.style.userSelect = 'none';
        }}
        onDoubleClick={() => setSidebarWidth(248)}
        className="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-[var(--accent)]/50 active:bg-[var(--accent)] transition-colors z-30"
        title="Drag to resize sidebar (double-click to reset)"
      />
      {/* Top Row matching Claude Desktop: Menu, Sidebar Toggle, Back/Forward, [Chat | </>] */}
      <div className="h-11 px-2.5 flex items-center justify-between drag-region">
        <div className="flex items-center gap-0.5 no-drag">
          <button
            onClick={onOpenMenu}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title="Menu"
          >
            <Menu className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleCollapse}
            className="p-1.5 rounded-lg text-[var(--text-primary)] bg-[var(--bg-hover)]/60 hover:bg-[var(--bg-hover)]"
            title="Toggle sidebar (Ctrl+B)"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          <button
            onClick={onGoBack}
            disabled={!canGoBack}
            className="p-1 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-30"
            title="Back"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={onGoForward}
            disabled={!canGoForward}
            className="p-1 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-30"
            title="Forward"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* [Chat | </>] Mode Switcher */}
        <div className="flex items-center rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-0.5 no-drag">
          <button
            onClick={() => onChangeWorkspaceMode('chat')}
            className={`p-1 rounded-md transition-colors ${
              workspaceMode === 'chat'
                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            title="Chat mode"
          >
            <MessageSquare className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onChangeWorkspaceMode('code')}
            className={`p-1 rounded-md transition-colors ${
              workspaceMode === 'code'
                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            title="Code & Artifacts mode"
          >
            <Code2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Primary Nav matching Screenshot 1 */}
      <div className="px-2.5 pt-1.5 pb-2 space-y-0.5">
        <button
          onClick={onNewChat}
          className="group w-full flex items-center gap-2.5 px-3 py-2 mb-1.5 rounded-xl bg-[var(--bg-elevated)]/85 hover:bg-[var(--bg-hover)] text-[13.5px] font-medium text-[var(--text-primary)] transition-colors"
        >
          <Plus className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
          <span>{ui.newBtn}</span>
          <span className="ml-auto text-[11px] text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity font-mono-claude">
            Ctrl+N
          </span>
        </button>

        <button
          onClick={onOpenSearch}
          className="group w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
        >
          <Search className="w-4 h-4 shrink-0" />
          <span>{ui.search}</span>
          <span className="ml-auto text-[11px] text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity font-mono-claude">
            Ctrl+Shift+K
          </span>
        </button>

        <div
          onClick={() => onSelectNav('projects')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') onSelectNav('projects');
          }}
          className={`group w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13.5px] cursor-pointer transition-colors ${
            activeNav === 'projects'
              ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <FolderKanban className="w-4 h-4 shrink-0" />
          <span>{ui.projects}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onNewProject) onNewProject();
              else onSelectNav('projects');
            }}
            title="New project"
            className="ml-auto p-0.5 rounded-md opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-opacity"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          onClick={() => onSelectNav('library')}
          className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13.5px] transition-colors ${
            activeNav === 'library'
              ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Library className="w-4 h-4" />
          <span>{ui.library}</span>
        </button>

        <button
          onClick={() => onSelectNav('explore')}
          className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-[13.5px] transition-colors ${
            activeNav === 'explore'
              ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4" />
            <span>{ui.explore}</span>
          </span>
          <span className="px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10.5px] text-[var(--text-muted)]">
            Beta
          </span>
        </button>

        <button
          onClick={() => onSelectNav('plugins')}
          className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13.5px] transition-colors ${
            activeNav === 'plugins'
              ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Plug className="w-4 h-4" />
          <span>{ui.plugins}</span>
        </button>
      </div>

      {/* Chats and tasks */}
      <div className="flex-1 overflow-y-auto px-2.5 pt-3 pb-10">
        <div className="flex items-center justify-between px-1.5 mb-1.5">
          <button
            onClick={() => setChatsExpanded((v) => !v)}
            className="flex items-center gap-1 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <span>{ui.chatsAndTasks}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${chatsExpanded ? '' : '-rotate-90'}`}
            />
          </button>
          <button
            onClick={() => setStarredOnly((v) => !v)}
            className={`p-1 rounded-md transition-colors ${
              starredOnly
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
            title={starredOnly ? 'Showing starred only (click for all)' : 'Filter starred chats'}
          >
            <ListFilter className="w-3.5 h-3.5" />
          </button>
        </div>

        {chatsExpanded && (
          <div className="space-y-0.5">
            {displayedChats.length === 0 ? (
              <div className="px-2 py-4 text-[12px] text-[var(--text-muted)]">
                {starredOnly ? 'No starred chats yet.' : 'No chats yet.'}
              </div>
            ) : (
              <>
                {displayedChats.map(renderConvItem)}
                {visibleChats.length > 10 && (
                  <button
                    onClick={() => setShowAllChats((v) => !v)}
                    className="w-full text-left px-2.5 py-1.5 text-[12.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    {showAllChats ? ui.showLess : ui.viewAll}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Footer matching Screenshot 1 + Profile Popover matching Image 4 */}
      <div className="relative px-2.5 py-2 border-t border-[var(--border-subtle)] flex items-center justify-between">
        {profileOpen && (
          <div
            className="absolute left-2 bottom-12 z-50 w-60 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl p-1.5 text-[13px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3 py-1.5 text-[12px] text-[var(--text-muted)] truncate vesper-sensitive">
              {cloudUser?.email || `${userName || 'Creator'} · Offline`}
            </div>

            <button
              onClick={() => {
                setProfileOpen(false);
                onOpenSettings('account');
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
            >
              <span className="flex items-center gap-2.5">
                <Settings className="w-4 h-4 text-[var(--text-secondary)]" />
                <span>{ui.settings}</span>
              </span>
              <span className="text-[11.5px] text-[var(--text-muted)]">Ctrl+,</span>
            </button>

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
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-2.5">
                  <Globe className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>{ui.language}</span>
                </span>
                <span className="text-[11.5px] text-[var(--text-muted)]">{language}</span>
              </button>
              {langSubOpen && (
                <div className="ml-2 mb-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 space-y-1.5">
                  <div className="max-h-36 overflow-y-auto space-y-0.5">
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <button
                        key={lang.name}
                        onClick={() => {
                          onChangeLanguage(lang.name);
                        }}
                        className={`w-full text-left px-2 py-1 rounded-lg text-[12px] hover:bg-[var(--bg-hover)] ${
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
                    <div className="px-2 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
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
                        className={`w-full text-left px-2 py-1 rounded-lg text-[11.5px] hover:bg-[var(--bg-hover)] ${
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

            <div className="relative">
              <button
                onClick={() => {
                  setHelpSubOpen((v) => !v);
                  setLangSubOpen(false);
                  setKeysSubOpen(false);
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-2.5">
                  <HelpCircle className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>{ui.help}</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              </button>
              {helpSubOpen && (
                <div className="ml-4 mb-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 space-y-0.5 text-[12px]">
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenHelp();
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                  >
                    <span>Get help</span>
                  </button>
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenShortcutsModal?.();
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                  >
                    <span>Keyboard shortcuts</span>
                    <span className="text-[11px] text-[var(--text-muted)] font-mono-claude">Ctrl+/</span>
                  </button>
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenSettings('about');
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                  >
                    <span>About Vesper</span>
                    <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                  </button>
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      void window.vesper.openExternal('https://zstudio-lab.github.io/Vesper-Support/');
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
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
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
            >
              <Upload className="w-4 h-4 text-[var(--text-secondary)]" />
              <span>Configure BYOK keys</span>
            </button>

            <button
              onClick={() => {
                setProfileOpen(false);
                void window.vesper.openExternal('https://zstudio-lab.github.io/Vesper/download.html');
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
            >
              <Monitor className="w-4 h-4 text-[var(--text-secondary)]" />
              <span>Get apps and extensions</span>
            </button>

            <div className="relative">
              <button
                onClick={() => {
                  setKeysSubOpen((v) => !v);
                  setLangSubOpen(false);
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-2.5">
                  <KeyRound className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>Get API keys</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              </button>
              {keysSubOpen && (
                <div className="ml-4 mb-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 space-y-0.5 text-[12px]">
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
                      className="w-full flex items-center justify-between px-2.5 py-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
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
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
              >
                <LogOut className="w-4 h-4 text-[var(--text-secondary)]" />
                <span>Log out</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  setProfileOpen(false);
                  onOpenAuthGate();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] text-[var(--accent)] font-medium"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign in with GitHub</span>
              </button>
            )}
          </div>
        )}

        <button
          onClick={(e) => {
            e.stopPropagation();
            setProfileOpen((v) => !v);
          }}
          className="flex items-center gap-2.5 px-1.5 py-1 rounded-xl hover:bg-[var(--bg-hover)] min-w-0 transition-colors"
        >
          <div className="w-7 h-7 rounded-full bg-[#3A6EA5] text-white flex items-center justify-center text-[12px] font-semibold shrink-0 overflow-hidden">
            {avatarDataUrl ? (
              <img src={avatarDataUrl} alt="Profile" className="w-full h-full object-cover" />
            ) : (
              userName.slice(0, 1).toUpperCase() || 'V'
            )}
          </div>
          <div className="flex items-center gap-1 min-w-0 text-[13px]">
            <span className="font-medium text-[var(--text-primary)] truncate">
              {userName || 'Creator'}
            </span>
            <span className="text-[var(--text-muted)] truncate">
              · BYOK ({configuredCount})
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          </div>
        </button>

        <button
          onClick={() => onOpenSettings('mcp')}
          className="relative p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] shrink-0"
          title={`${connectedMcpCount} active MCP servers`}
        >
          <Monitor className="w-4 h-4" />
          <span className="absolute -bottom-0.5 -right-0.5 px-1 rounded-full bg-[var(--bg-sidebar)] text-[10px] font-semibold text-[var(--text-secondary)]">
            {connectedMcpCount}
          </span>
        </button>
      </div>
    </aside>
  );
};
