import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  Clock,
  Code2,
  Copy,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  MessageSquare,
  Palette,
  Play,
  Plus,
  Presentation,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import {
  ArtifactItem,
  Conversation,
  CreateArtifactMode,
  ProviderConfig,
  ProviderId,
  ScheduledTask,
  WritingStyle,
} from '../../shared/types';
import { extractConversationArtifacts } from '../utils/artifacts';

interface LibraryViewProps {
  conversations: Conversation[];
  tasks: ScheduledTask[];
  styles: WritingStyle[];
  providers: ProviderConfig[];
  defaultProviderId: ProviderId;
  defaultModel: string;
  onOpenArtifactInChat: (conversationId: string, artifact: ArtifactItem) => void;
  onCreateWithMode?: (mode: CreateArtifactMode) => void;
  onUpsertTask: (task: ScheduledTask) => void;
  onDeleteTask: (id: string) => void;
  onRunTaskNow: (task: ScheduledTask) => void;
  onUpsertStyle: (style: WritingStyle) => void;
  onDeleteStyle: (id: string) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  conversations,
  tasks,
  styles,
  defaultProviderId,
  defaultModel,
  onOpenArtifactInChat,
  onCreateWithMode,
  onUpsertTask,
  onDeleteTask,
  onRunTaskNow,
  onUpsertStyle,
  onDeleteStyle,
}) => {
  const [tab, setTab] = useState<'recents' | 'artifacts' | 'chats' | 'tasks' | 'styles'>('artifacts');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortNewest, setSortNewest] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'all' | ArtifactItem['type']>('all');
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Task form
  const [creatingTask, setCreatingTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPrompt, setTaskPrompt] = useState('');
  const [taskSchedule, setTaskSchedule] = useState<ScheduledTask['schedule']>('daily');
  const [taskTime, setTaskTime] = useState('09:00');
  const [taskWebSearch, setTaskWebSearch] = useState(true);

  // Style form
  const [creatingStyle, setCreatingStyle] = useState(false);
  const [styleName, setStyleName] = useState('');
  const [styleDesc, setStyleDesc] = useState('');
  const [stylePrompt, setStylePrompt] = useState('');

  const allArtifacts = useMemo(() => {
    const out: Array<ArtifactItem & { chatTitle: string }> = [];
    for (const c of conversations) {
      const items = extractConversationArtifacts(c.id, c.messages);
      for (const item of items) {
        out.push({ ...item, chatTitle: c.title });
      }
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }, [conversations]);

  const filteredArtifacts = useMemo(() => {
    const list = allArtifacts.filter(
      (a) =>
        (typeFilter === 'all' || a.type === typeFilter) &&
        (a.title.toLowerCase().includes(query.toLowerCase()) ||
          a.chatTitle.toLowerCase().includes(query.toLowerCase()) ||
          a.type.toLowerCase().includes(query.toLowerCase()))
    );
    return sortNewest ? list : [...list].sort((a, b) => a.title.localeCompare(b.title));
  }, [allArtifacts, query, sortNewest, typeFilter]);

  const formatOpenedAgo = (ts: number) => {
    const mins = Math.max(1, Math.floor((Date.now() - ts) / 60000));
    if (mins < 60) return `Opened ${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `Opened ${hrs}h ago`;
    return `Opened ${Math.floor(hrs / 24)}d ago`;
  };

  const iconFor = (t: ArtifactItem['type']) => {
    if (t === 'html') return <Globe className="w-4 h-4 text-[var(--accent)]" />;
    if (t === 'react') return <Sparkles className="w-4 h-4 text-[var(--accent)]" />;
    if (t === 'svg') return <ImageIcon className="w-4 h-4 text-[var(--accent)]" />;
    if (t === 'mermaid') return <Layers className="w-4 h-4 text-[var(--accent)]" />;
    if (t === 'markdown' || t === 'docx') return <FileText className="w-4 h-4 text-[#4B9CFF]" />;
    if (t === 'xlsx') return <Table2 className="w-4 h-4 text-[#34D399]" />;
    if (t === 'pptx') return <Presentation className="w-4 h-4 text-[#F97316]" />;
    if (t === 'video') return <Play className="w-4 h-4 text-[var(--accent)]" />;
    return <Code2 className="w-4 h-4 text-[var(--accent)]" />;
  };

  const handleCreateTask = () => {
    if (!taskTitle.trim() || !taskPrompt.trim()) return;
    onUpsertTask({
      id: uuidv4(),
      title: taskTitle.trim(),
      prompt: taskPrompt.trim(),
      schedule: taskSchedule,
      timeOfDay: taskSchedule === 'daily' ? taskTime : undefined,
      providerId: defaultProviderId,
      model: defaultModel,
      webSearchEnabled: taskWebSearch,
      enabled: true,
      createdAt: Date.now(),
    });
    setCreatingTask(false);
    setTaskTitle('');
    setTaskPrompt('');
  };

  const handleCreateStyle = () => {
    if (!styleName.trim() || !stylePrompt.trim()) return;
    onUpsertStyle({
      id: uuidv4(),
      name: styleName.trim(),
      description: styleDesc.trim() || 'Custom writing style',
      prompt: stylePrompt.trim(),
      isBuiltin: false,
    });
    setCreatingStyle(false);
    setStyleName('');
    setStyleDesc('');
    setStylePrompt('');
  };

  return (
    <div className="h-full overflow-y-auto px-8 py-8 max-w-5xl mx-auto">
      {/* Top Header: Serif Title + Search Pill */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <h1 className="font-serif-claude text-[28px] font-normal text-[var(--text-primary)] tracking-tight">
          Your library
        </h1>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            ref={searchInputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="w-full pl-8 pr-14 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--border-strong)]"
          />
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] font-mono-claude pointer-events-none">
            Ctrl F
          </span>
        </div>
      </div>

      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-2.5 mb-6">
        <div className="flex items-center gap-5 text-[13.5px]">
          {(
            [
              ['recents', 'Recents'],
              ['artifacts', 'Artifacts'],
              ['chats', 'Chats'],
              ['tasks', 'Tasks'],
              ['styles', 'Styles'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`pb-2.5 -mb-[11px] border-b-2 transition-colors ${
                tab === id
                  ? 'border-[var(--text-primary)] text-[var(--text-primary)] font-medium'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(tab === 'artifacts' || tab === 'recents') && (
          <div className="flex items-center gap-2 text-[12.5px]">
            <div className="relative">
              <button
                type="button"
                onClick={() => setTemplateMenuOpen((v) => !v)}
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                title="Filter by template/type"
              >
                <span>{typeFilter === 'all' ? 'Template' : typeFilter.toUpperCase()}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              </button>
              {templateMenuOpen && (
                <div className="absolute right-0 top-full mt-1 z-50 w-44 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl p-1 text-[12.5px]">
                  {(
                    [
                      ['all', 'All Types'],
                      ['docx', 'Word Docs (.docx)'],
                      ['pptx', 'Slides (.pptx)'],
                      ['xlsx', 'Sheets (.xlsx)'],
                      ['video', 'Video'],
                      ['html', 'HTML'],
                      ['react', 'React'],
                      ['svg', 'SVG'],
                      ['mermaid', 'Mermaid'],
                      ['markdown', 'Markdown'],
                      ['code', 'Code'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setTypeFilter(val);
                        setTemplateMenuOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors ${
                        typeFilter === val
                          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1 rounded-md transition-colors ${
                  viewMode === 'grid' ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                }`}
                title="Grid view"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`p-1 rounded-md transition-colors ${
                  viewMode === 'list' ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                }`}
                title="List view"
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSortNewest((v) => !v)}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              title={sortNewest ? 'Sorted by newest' : 'Sorted alphabetically'}
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setTab('tasks')}
              className="flex items-center gap-1 px-3 py-1 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] font-medium hover:opacity-90 transition-opacity"
            >
              <span>New</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {tab === 'recents' && (
        <div className="space-y-1">
          {[
            ...conversations.map((c) => ({
              kind: 'chat' as const,
              id: `chat-${c.id}`,
              title: c.title,
              ts: c.updatedAt,
              sub: 'Chat',
              onClick: () =>
                onOpenArtifactInChat(c.id, allArtifacts.find((a) => a.conversationId === c.id) || ({} as ArtifactItem)),
            })),
            ...filteredArtifacts.map((a) => ({
              kind: 'artifact' as const,
              id: a.id,
              title: a.title,
              ts: a.createdAt,
              sub: `${a.type.toUpperCase()} · ${a.chatTitle}`,
              artifact: a,
              onClick: () => onOpenArtifactInChat(a.conversationId, a),
            })),
          ]
            .filter((item) => !query.trim() || item.title.toLowerCase().includes(query.toLowerCase()))
            .sort((a, b) => (sortNewest ? b.ts - a.ts : a.title.localeCompare(b.title)))
            .slice(0, 40)
            .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="w-full flex items-center justify-between gap-4 px-3 py-3 rounded-xl hover:bg-[var(--bg-hover)]/70 transition-colors text-left border-b border-[var(--border-subtle)]/40"
              >
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                    {item.title}
                  </div>
                  <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5 truncate">
                    {item.kind === 'artifact' ? `${item.sub} · ` : ''}
                    {formatOpenedAgo(item.ts).replace(/^Opened /, '')}
                  </div>
                </div>
                {item.kind === 'artifact' && item.artifact && (
                  <div className="w-16 h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center shrink-0">
                    {iconFor(item.artifact.type)}
                  </div>
                )}
              </button>
            ))}
        </div>
      )}

      {tab === 'artifacts' && (
        <>
          {/* Make something new */}
          <div className="mb-7">
            <div className="text-[12px] text-[var(--text-muted)] mb-2.5">Make something new</div>
            <div className="flex flex-wrap gap-3.5">
              {[
                { mode: 'docs' as const, label: 'Docs', bg: 'bg-[#164A8A]', Icon: FileText, beta: false },
                { mode: 'slides' as const, label: 'Slides', bg: 'bg-[#6E2D13]', Icon: Presentation, beta: false },
                { mode: 'sheets' as const, label: 'Sheets', bg: 'bg-[#16532B]', Icon: Table2, beta: true },
                { mode: 'design' as const, label: 'Design', bg: 'bg-[#422875]', Icon: Palette, beta: false },
              ].map(({ mode, label, bg, Icon, beta }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onCreateWithMode?.(mode)}
                  className="flex flex-col gap-1.5 text-left group cursor-pointer"
                >
                  <div
                    className={`relative w-28 h-[76px] rounded-xl ${bg} border border-white/10 flex items-center justify-center shadow-xs group-hover:brightness-110 transition-all`}
                    title={`Create ${label} in a new chat`}
                  >
                    {beta && (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/35 text-[9.5px] font-medium text-white/90">
                        Beta
                      </span>
                    )}
                    <Icon className="w-7 h-7 text-white/90 stroke-[1.6]" />
                  </div>
                  <span className="text-[12px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {filteredArtifacts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-16 text-center">
              <Layers className="w-10 h-10 text-[var(--text-muted)] mx-auto mb-3" />
              <p className="text-[14.5px] font-medium text-[var(--text-primary)]">No artifacts yet</p>
              <p className="text-[13px] text-[var(--text-muted)] mt-1">
                Ask Vesper to build a React app, HTML page, SVG, or Mermaid diagram to see it here.
              </p>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredArtifacts.map((a) => (
                <button
                  key={a.id}
                  onClick={() => onOpenArtifactInChat(a.conversationId, a)}
                  className="group text-left space-y-2"
                >
                  <div className="relative h-40 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] group-hover:border-[var(--border-strong)] overflow-hidden flex items-center justify-center transition-colors p-3">
                    {a.type === 'svg' ? (
                      <img
                        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(a.content)}`}
                        alt={a.title}
                        draggable={false}
                        className="w-full h-full object-contain opacity-90 pointer-events-none"
                      />
                    ) : a.type === 'html' ? (
                      <div className="w-full h-full rounded-lg bg-white text-neutral-900 p-2.5 overflow-hidden shadow-xs text-[9px] leading-tight pointer-events-none">
                        <div className="font-semibold text-[11px] truncate mb-1">{a.title}</div>
                        <div className="opacity-70 line-clamp-6 font-mono">{a.content.replace(/<[^>]+>/g, ' ').trim()}</div>
                      </div>
                    ) : (
                      <div className="w-24 h-28 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center">
                        <Copy className="w-5 h-5 text-[var(--text-muted)]" />
                      </div>
                    )}
                  </div>
                  <div className="px-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                        {a.title}
                      </div>
                      <Globe className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                    <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                      {formatOpenedAgo(a.createdAt)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] divide-y divide-[var(--border-subtle)] overflow-hidden">
              {filteredArtifacts.map((a) => (
                <button
                  key={a.id}
                  onClick={() => onOpenArtifactInChat(a.conversationId, a)}
                  className="w-full flex items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--bg-hover)] text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center shrink-0">
                      {iconFor(a.type)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                        {a.title}
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)] truncate">
                        {a.chatTitle}
                      </div>
                    </div>
                  </div>
                  <span className="text-[12px] text-[var(--text-muted)] shrink-0">
                    {formatOpenedAgo(a.createdAt)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'chats' && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] divide-y divide-[var(--border-subtle)] overflow-hidden">
          {conversations
            .filter((c) => c.title.toLowerCase().includes(query.toLowerCase()))
            .map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-hover)]/60 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <MessageSquare className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                      {c.title}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)]">
                      {c.messages.length} messages · {formatOpenedAgo(c.updatedAt)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-[13px] text-[var(--text-secondary)]">
              Automate recurring briefings, research digests, or one-click prompt workflows.
            </p>
            <button
              onClick={() => setCreatingTask(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-[13px] font-medium hover:bg-[var(--accent-hover)]"
            >
              <Plus className="w-4 h-4" />
              New Task
            </button>
          </div>

          {creatingTask && (
            <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-5 space-y-3">
              <input
                autoFocus
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Task title (e.g., Morning AI & Tech Brief)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[13.5px] outline-none"
              />
              <textarea
                value={taskPrompt}
                onChange={(e) => setTaskPrompt(e.target.value)}
                rows={3}
                placeholder="Prompt instructions to run..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[13.5px] outline-none"
              />
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={taskSchedule}
                  onChange={(e) => setTaskSchedule(e.target.value as ScheduledTask['schedule'])}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px] outline-none"
                >
                  <option value="daily">Daily</option>
                  <option value="hourly">Hourly</option>
                  <option value="weekly">Weekly</option>
                  <option value="manual">Manual only</option>
                </select>
                {taskSchedule === 'daily' && (
                  <input
                    type="time"
                    value={taskTime}
                    onChange={(e) => setTaskTime(e.target.value)}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px] outline-none"
                  />
                )}
                <label className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={taskWebSearch}
                    onChange={(e) => setTaskWebSearch(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Enable Web Search
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setCreatingTask(false)}
                  className="px-3 py-1.5 rounded-lg text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateTask}
                  className="px-4 py-1.5 rounded-lg bg-[var(--accent)] text-white text-[13px] font-medium"
                >
                  Save Task
                </button>
              </div>
            </div>
          )}

          {tasks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-14 text-center">
              <Clock className="w-9 h-9 text-[var(--text-muted)] mx-auto mb-2.5" />
              <p className="text-[14px] font-medium text-[var(--text-primary)]">No tasks yet</p>
              <p className="text-[12.5px] text-[var(--text-muted)] mt-1">
                Create a scheduled task to run prompts automatically or on demand.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {tasks.map((t) => (
                <div
                  key={t.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                        {t.title}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] text-[11px] capitalize text-[var(--text-muted)]">
                        {t.schedule}
                        {t.timeOfDay ? ` · ${t.timeOfDay}` : ''}
                      </span>
                    </div>
                    <p className="text-[12.5px] text-[var(--text-secondary)] truncate mt-0.5">
                      {t.prompt}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => onRunTaskNow(t)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent)] text-white text-[12.5px] font-medium hover:bg-[var(--accent-hover)]"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Run now
                    </button>
                    <button
                      onClick={() => onDeleteTask(t.id)}
                      className="p-2 rounded-xl text-[var(--text-muted)] hover:text-red-500 hover:bg-[var(--bg-hover)]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'styles' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-[13px] text-[var(--text-secondary)]">
              Create custom response tones and formatting presets selectable in any chat.
            </p>
            <button
              onClick={() => setCreatingStyle(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-[13px] font-medium hover:bg-[var(--accent-hover)]"
            >
              <Plus className="w-4 h-4" />
              New Style
            </button>
          </div>

          {creatingStyle && (
            <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  autoFocus
                  value={styleName}
                  onChange={(e) => setStyleName(e.target.value)}
                  placeholder="Style name (e.g., Executive Brief)"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[13.5px] outline-none"
                />
                <input
                  value={styleDesc}
                  onChange={(e) => setStyleDesc(e.target.value)}
                  placeholder="Short description"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[13.5px] outline-none"
                />
              </div>
              <textarea
                value={stylePrompt}
                onChange={(e) => setStylePrompt(e.target.value)}
                rows={3}
                placeholder="Instructions for how Vesper should write in this style..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[13.5px] outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setCreatingStyle(false)}
                  className="px-3 py-1.5 rounded-lg text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateStyle}
                  className="px-4 py-1.5 rounded-lg bg-[var(--accent)] text-white text-[13px] font-medium"
                >
                  Create Style
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {styles.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-[var(--accent)]" />
                    <span className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                      {s.name}
                    </span>
                    {s.isBuiltin && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] text-[10.5px] text-[var(--text-muted)]">
                        Built-in
                      </span>
                    )}
                  </div>
                  <p className="text-[12.5px] text-[var(--text-secondary)] mt-1">{s.description}</p>
                </div>
                {!s.isBuiltin && (
                  <button
                    onClick={() => onDeleteStyle(s.id)}
                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-[var(--bg-hover)]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
