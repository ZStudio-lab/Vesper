import React, { useEffect, useMemo, useState } from 'react';
import {
  CornerDownLeft,
  FolderKanban,
  Layers,
  MessageCircle,
  MessageSquarePlus,
  MoreHorizontal,
  Plus,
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
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-start justify-center pt-20 px-4"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Search Input */}
        <div className="flex items-center gap-3 px-4 pt-3.5 pb-2">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="flex-1 bg-transparent outline-none text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-[var(--bg-hover)]">
            <X className="w-4 h-4 text-[var(--text-muted)]" />
          </button>
        </div>

        {/* Filter Tabs (All | Artifacts | Chats | Projects | Sessions | Tasks | Scheduled) */}
        <div className="flex items-center gap-1 px-4 pb-3 border-b border-[var(--border-subtle)] overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-2.5 py-1 rounded-lg text-[12.5px] font-medium transition-colors shrink-0 ${
                tab === t
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Results */}
        <div className="max-h-96 overflow-y-auto px-2.5 py-3 space-y-3">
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
                  <div className="px-2.5 mb-1 text-[11.5px] font-medium text-[var(--text-muted)]">
                    {sec}
                  </div>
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
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-colors ${
                            isActive ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]/60'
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
                            <span className="text-[13.5px] text-[var(--text-primary)] truncate">
                              {item.label}
                            </span>
                            {item.sublabel && (
                              <span className="text-[11px] text-[var(--text-muted)] truncate">
                                · {item.sublabel}
                              </span>
                            )}
                          </span>

                          {isActive && (
                            <span className="flex items-center gap-1.5 shrink-0 ml-2">
                              <MoreHorizontal className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                              <span className="w-5 h-5 rounded-md bg-[var(--text-primary)] text-[var(--bg-canvas)] flex items-center justify-center">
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

        {/* Keyboard Hints Footer (Image 5 exact layout) */}
        <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/50 flex items-center justify-between text-[11.5px] text-[var(--text-muted)]">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="flex items-center gap-1.5">
              Close
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[10.5px]">
                Esc
              </kbd>
            </span>
            <span className="flex items-center gap-1.5">
              Change type
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[10.5px]">
                ←
              </kbd>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[10.5px]">
                →
              </kbd>
            </span>
            <span className="flex items-center gap-1.5">
              Navigate
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[10.5px]">
                ↑
              </kbd>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[10.5px]">
                ↓
              </kbd>
            </span>
          </div>
          <span className="flex items-center gap-1.5">
            Compose
            <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[10.5px]">
              Tab
            </kbd>
          </span>
        </div>
      </div>
    </div>
  );
};
