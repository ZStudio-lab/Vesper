import React, { useEffect, useMemo, useState } from 'react';
import {
  CornerDownLeft,
  FolderKanban,
  Layers,
  MessageCircle,
  MessageSquarePlus,
  Plus,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  ArtifactItem,
  Conversation,
  Project,
  ScheduledTask,
} from '../../shared/types';
import { extractConversationArtifacts } from '../utils/artifacts';

type SearchTab =
  | 'All'
  | 'Artifacts'
  | 'Chats'
  | 'Projects'
  | 'Sessions'
  | 'Tasks'
  | 'Scheduled';

const TABS: SearchTab[] = [
  'All',
  'Artifacts',
  'Chats',
  'Projects',
  'Sessions',
  'Tasks',
  'Scheduled',
];

interface SearchModalProps {
  conversations: Conversation[];
  projects: Project[];
  tasks: ScheduledTask[];
  onSelectConversation: (id: string) => void;
  onSelectArtifact: (convId: string, artifact: ArtifactItem) => void;
  onSelectProject: () => void;
  onSelectTask: (task: ScheduledTask) => void;
  onNewChat: () => void;
  onOpenSettings: (tab: 'providers' | 'mcp') => void;
  onClose: () => void;
}

interface PaletteEntry {
  key: string;
  section: 'Pinned' | 'Recents' | 'Artifacts' | 'Projects' | 'Tasks' | 'Actions';
  label: string;
  sublabel?: string;
  kind: 'chat' | 'artifact' | 'project' | 'task' | 'action';
  onRun: () => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  conversations,
  projects,
  tasks,
  onSelectConversation,
  onSelectArtifact,
  onSelectProject,
  onSelectTask,
  onNewChat,
  onOpenSettings,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<SearchTab>('All');
  const [activeIndex, setActiveIndex] = useState(0);

  const allArtifacts = useMemo(() => {
    const out: ArtifactItem[] = [];
    for (const c of conversations) {
      out.push(...extractConversationArtifacts(c.id, c.messages));
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }, [conversations]);

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteEntry[] = [];

    if (tab === 'All' || tab === 'Chats' || tab === 'Sessions') {
      const chatSource =
        tab === 'Sessions'
          ? conversations.filter((c) => c.mode === 'cowork' || c.mode === 'code')
          : conversations;

      const pinned = chatSource.filter(
        (c) =>
          c.starred &&
          (!q || c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)))
      );
      for (const c of pinned.slice(0, 3)) {
        list.push({
          key: `pin-${c.id}`,
          section: 'Pinned',
          label: c.title,
          kind: 'chat',
          onRun: () => onSelectConversation(c.id),
        });
      }

      const recents = chatSource.filter(
        (c) =>
          !c.starred &&
          (!q || c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)))
      );
      for (const c of recents.slice(0, 8)) {
        list.push({
          key: `chat-${c.id}`,
          section: 'Recents',
          label: c.title,
          kind: 'chat',
          onRun: () => onSelectConversation(c.id),
        });
      }
    }

    if (tab === 'All' || tab === 'Artifacts') {
      const arts = allArtifacts.filter(
        (a) => !q || a.title.toLowerCase().includes(q) || a.type.toLowerCase().includes(q)
      );
      for (const a of arts.slice(0, tab === 'Artifacts' ? 15 : 3)) {
        list.push({
          key: `art-${a.id}`,
          section: 'Artifacts',
          label: a.title,
          sublabel: a.type.toUpperCase(),
          kind: 'artifact',
          onRun: () => onSelectArtifact(a.conversationId, a),
        });
      }
    }

    if (tab === 'Projects' || (tab === 'All' && q)) {
      const projs = projects.filter((p) => !q || p.name.toLowerCase().includes(q));
      for (const p of projs.slice(0, 8)) {
        list.push({
          key: `proj-${p.id}`,
          section: 'Projects',
          label: p.name,
          sublabel: p.description,
          kind: 'project',
          onRun: onSelectProject,
        });
      }
    }

    if (tab === 'Tasks' || tab === 'Scheduled') {
      const matchingTasks = tasks.filter(
        (t) =>
          (tab === 'Scheduled' ? t.schedule !== 'manual' : true) &&
          (!q || t.title.toLowerCase().includes(q) || t.prompt.toLowerCase().includes(q))
      );
      for (const t of matchingTasks) {
        list.push({
          key: `task-${t.id}`,
          section: 'Tasks',
          label: t.title,
          sublabel: t.schedule,
          kind: 'task',
          onRun: () => onSelectTask(t),
        });
      }
    }

    if (tab === 'All') {
      if (!q || 'new chat'.includes(q)) {
        list.push({
          key: 'action-new',
          section: 'Actions',
          label: 'New chat',
          kind: 'action',
          onRun: onNewChat,
        });
      }
      if (!q || 'api keys providers settings'.includes(q)) {
        list.push({
          key: 'action-keys',
          section: 'Actions',
          label: 'Manage BYOK API keys',
          kind: 'action',
          onRun: () => onOpenSettings('providers'),
        });
      }
      if (!q || 'mcp plugins tools'.includes(q)) {
        list.push({
          key: 'action-mcp',
          section: 'Actions',
          label: 'Configure MCP Plugins',
          kind: 'action',
          onRun: () => onOpenSettings('mcp'),
        });
      }
    }

    return list;
  }, [
    allArtifacts,
    conversations,
    onNewChat,
    onOpenSettings,
    onSelectArtifact,
    onSelectConversation,
    onSelectProject,
    onSelectTask,
    projects,
    query,
    tab,
    tasks,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [tab, query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(entries.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const idx = TABS.indexOf(tab);
      setTab(TABS[(idx + 1) % TABS.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const idx = TABS.indexOf(tab);
      setTab(TABS[(idx - 1 + TABS.length) % TABS.length]);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      onNewChat();
      onClose();
    } else if (e.key === 'Enter' && entries[activeIndex]) {
      e.preventDefault();
      entries[activeIndex].onRun();
      onClose();
    }
  };

  const sections = ['Pinned', 'Recents', 'Artifacts', 'Projects', 'Tasks', 'Actions'] as const;

  const iconFor = (kind: PaletteEntry['kind']) => {
    if (kind === 'artifact') return <Layers className="w-4 h-4 text-[var(--text-muted)] shrink-0" />;
    if (kind === 'project') return <FolderKanban className="w-4 h-4 text-[var(--text-muted)] shrink-0" />;
    if (kind === 'task') return <Sparkles className="w-4 h-4 text-[var(--text-muted)] shrink-0" />;
    if (kind === 'action') return <MessageSquarePlus className="w-4 h-4 text-[var(--text-muted)] shrink-0" />;
    return <MessageCircle className="w-4 h-4 text-[var(--text-muted)] shrink-0" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-start justify-center pt-20 px-4"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="v-panel w-full max-w-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search input */}
        <div className="flex items-center gap-3 px-4 pt-3.5 pb-2.5">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats, artifacts, projects, and actions…"
            className="flex-1 bg-transparent outline-none text-[14.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          <button onClick={onClose} className="v-icon-btn !w-7 !h-7">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter tabs */}
        <div className="flex items-center gap-1 px-3.5 pb-2.5 border-b border-[var(--border-subtle)] overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-2.5 py-1 rounded-md text-[11.5px] font-mono uppercase tracking-[0.06em] transition-colors shrink-0 ${
                tab === t
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Results */}
        <div className="max-h-[380px] overflow-y-auto px-2 py-2.5 space-y-3">
          {entries.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[var(--text-muted)]">
              No matching results.
            </div>
          ) : (
            sections.map((sec) => {
              const items = entries.filter((e) => e.section === sec);
              if (!items.length) return null;
              return (
                <div key={sec}>
                  <div className="v-eyebrow v-eyebrow-xs px-2.5 py-1.5">{sec}</div>
                  <div className="space-y-0.5">
                    {items.map((item) => {
                      const flatIdx = entries.indexOf(item);
                      const isActive = flatIdx === activeIndex;
                      return (
                        <button
                          key={item.key}
                          onMouseEnter={() => setActiveIndex(flatIdx)}
                          onClick={() => {
                            item.onRun();
                            onClose();
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                            isActive ? 'bg-[var(--bg-active)]' : 'hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            {item.key === 'action-mcp' ? (
                              <Wrench className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                            ) : item.key === 'action-keys' ? (
                              <Plus className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                            ) : (
                              iconFor(item.kind)
                            )}
                            <span className="text-[13px] text-[var(--text-primary)] truncate">
                              {item.label}
                            </span>
                            {item.sublabel && (
                              <span className="text-[11.5px] text-[var(--text-muted)] truncate">
                                · {item.sublabel}
                              </span>
                            )}
                          </span>

                          {isActive && (
                            <span className="flex items-center gap-1.5 shrink-0 ml-2">
                              <span className="w-5 h-5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] flex items-center justify-center">
                                <CornerDownLeft className="w-3 h-3" />
                              </span>
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Keyboard hints footer */}
        <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 flex items-center justify-between text-[11.5px] text-[var(--text-muted)]">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="flex items-center gap-1.5">
              Close
              <kbd className="v-kbd">Esc</kbd>
            </span>
            <span className="flex items-center gap-1.5">
              Change type
              <kbd className="v-kbd">←</kbd>
              <kbd className="v-kbd">→</kbd>
            </span>
            <span className="flex items-center gap-1.5">
              Navigate
              <kbd className="v-kbd">↑</kbd>
              <kbd className="v-kbd">↓</kbd>
            </span>
          </div>
          <span className="flex items-center gap-1.5">
            Compose
            <kbd className="v-kbd">Tab</kbd>
          </span>
        </div>
      </div>
    </div>
  );
};
