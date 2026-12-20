import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Coffee,
  Copy as RestoreIcon,
  Download,
  FolderKanban,
  FolderOpen,
  FolderTree,
  Ghost,
  GitBranch,
  GraduationCap,
  Layers,
  Lightbulb,
  Menu,
  Minus,
  PanelLeft,
  PenLine,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Star,
  Terminal,
  X,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import {
  AppSettings,
  ArtifactItem,
  ArtifactType,
  AskQuestionRequest,
  Attachment,
  CloudUserInfo,
  Conversation,
  CreateArtifactMode,
  McpServerConfig,
  McpServerState,
  MemoryItem,
  Message,
  MessageVersion,
  Project,
  ProviderConfig,
  ProviderId,
  QuickEntryPayload,
  ScheduledTask,
  StreamEvent,
  WritingStyle,
} from '../shared/types';
import type { ToolApprovalRequest } from '../electron/preload';
import { AppMenu } from './components/AppMenu';
import { ArtifactPanel } from './components/ArtifactPanel';
import { AuthGate } from './components/AuthGate';
import { Composer, EffortLevel } from './components/Composer';
import { LibraryView } from './components/LibraryView';
import { DotLoader } from './components/DotLoader';
import { MessageList } from './components/MessageList';
import { PluginsView } from './components/PluginsView';
import { ProjectsView } from './components/ProjectsView';
import { QuickEntry } from './components/QuickEntry';
import { SearchModal } from './components/SearchModal';
import { SettingsModal, SettingsSection } from './components/SettingsModal';
import { ActiveNav, Sidebar, WorkspaceMode } from './components/Sidebar';
import { VesperMark } from './components/VesperMark';
import { WorkspacePanel } from './components/WorkspacePanel';
import { extractConversationArtifacts, parseMessageSegments } from './utils/artifacts';
import {
  buildLanguageSystemPrompt,
  getUiStrings,
  SUPPORTED_LANGUAGES,
  UiStrings,
} from './utils/i18n';

function getTimeThoughts(ui: UiStrings): string {
  const h = new Date().getHours();
  if (h < 12) return ui.morningThoughts;
  if (h < 17) return ui.afternoonThoughts;
  return ui.eveningThoughts;
}

const HOME_CHIPS = [
  {
    id: 'write',
    label: 'Write',
    icon: PenLine,
    suggestions: [
      'Draft a crisp executive summary',
      'Polish and tighten my writing for clarity',
      'Write a persuasive product launch announcement',
      'Turn rough bullet notes into a structured memo',
      'Create an engaging technical blog post outline',
    ],
  },
  {
    id: 'learn',
    label: 'Learn',
    icon: GraduationCap,
    suggestions: [
      'Develop teaching strategies',
      'Develop learning objectives',
      'Create annotated bibliographies',
      'Compare learning resources',
      'Design a lesson or curriculum',
    ],
  },
  {
    id: 'code',
    label: 'Code',
    icon: Code2,
    suggestions: [
      'Build an interactive React dashboard component',
      'Debug a tricky race condition or performance bottleneck',
      'Design a clean REST or GraphQL API schema',
      'Refactor messy code into modular TypeScript',
      'Generate a Mermaid system architecture diagram',
    ],
  },
  {
    id: 'life',
    label: 'Life stuff',
    icon: Coffee,
    suggestions: [
      'Plan a realistic, high-energy weekly schedule',
      'Compare pros and cons for a major decision',
      'Design a focused 30-day habit tracker',
      'Draft a thoughtful, diplomatic email reply',
      'Organize a travel itinerary with local highlights',
    ],
  },
  {
    id: 'choice',
    label: "Vesper's choice",
    icon: Lightbulb,
    suggestions: [
      'Build a playful interactive SVG generative art studio',
      'Create a live Pomodoro & focus timer web app',
      'Explain how modern transformer KV caching works with math',
      'Design a sleek personal finance tracker in React',
      'Walk me through an unexpected mental model for problem solving',
    ],
  },
];

const EXPLORE_TEMPLATES = [
  {
    title: 'Interactive React Dashboard',
    desc: 'Generate a live stateful React component with charts & filters inside Artifacts.',
    prompt: 'Build an interactive React personal finance & budget tracker with live filtering.',
  },
  {
    title: 'System Architecture Diagram',
    desc: 'Design a clean Mermaid architecture diagram with notes & trade-offs.',
    prompt: 'Design an event-driven microservices architecture and visualize it with a Mermaid diagram.',
  },
  {
    title: 'Cowork Local Repo Audit',
    desc: 'Analyze your local workspace folder with Cowork filesystem & search tools.',
    prompt: 'Inspect my selected workspace folder, summarize its architecture, and flag any bugs or edge cases.',
  },
  {
    title: 'Rich Formatted Tech Spec',
    desc: 'Structured Markdown with GFM callouts, tables, math formulas, and emoji status.',
    prompt: 'Write a crisp RFC template using tables, callout blocks (`> [!NOTE]`), and clear status badges.',
  },
];

interface ActiveStreamInfo {
  requestId: string;
  conversationId: string;
  messageId: string;
  startedAt: number;
  incognito: boolean;
}

export const App: React.FC = () => {
  const isQuickEntry =
    window.location.hash === '#/quick-entry' || window.location.hash === '#quick-entry';
  if (isQuickEntry) {
    return <QuickEntry />;
  }

  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [styles, setStyles] = useState<WritingStyle[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [tasks, setTasks] = useState<ScheduledTask[]>([]);
  const [mcpConfigs, setMcpConfigs] = useState<McpServerConfig[]>([]);
  const [mcpStates, setMcpStates] = useState<McpServerState[]>([]);
  const [encryptionAvailable, setEncryptionAvailable] = useState(true);
  const [cloudUser, setCloudUser] = useState<CloudUserInfo | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [showAuthGate, setShowAuthGate] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('chat');
  const [activeNav, setActiveNav] = useState<ActiveNav>('chat');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [incognitoMode, setIncognitoMode] = useState(false);
  const [incognitoConv, setIncognitoConv] = useState<Conversation | null>(null);

  const [navHistory, setNavHistory] = useState<Array<{ nav: ActiveNav; convId: string | null }>>([
    { nav: 'chat', convId: null },
  ]);
  const [navIdx, setNavIdx] = useState(0);

  const [draftProjectId, setDraftProjectId] = useState<string | null>(null);
  const [draftOverride, setDraftOverride] = useState<string | undefined>(undefined);
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[] | null>(null);

  const [coworkMode, setCoworkMode] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState<ProviderId>('anthropic');
  const [selectedModel, setSelectedModel] = useState<string>('claude-sonnet-4-5-20250929');
  const [selectedStyleId, setSelectedStyleId] = useState<string>('normal');
  const [effortLevel, setEffortLevel] = useState<EffortLevel>('medium');
  const [webSearchEnabled, setWebSearchEnabled] = useState<boolean>(false);
  const [screenControlEnabled, setScreenControlEnabled] = useState<boolean>(false);
  const [artifactsEnabled, setArtifactsEnabled] = useState<boolean>(true);
  const [enabledMcpServers, setEnabledMcpServers] = useState<string[]>([]);

  // Multiple conversations can stream in parallel, keyed by conversation id.
  const [activeStreamsByConv, setActiveStreamsByConv] = useState<Record<string, ActiveStreamInfo>>({});

  const [activeArtifact, setActiveArtifact] = useState<ArtifactItem | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const artifactDismissedRef = useRef<boolean>(false);
  const [artifactWidthPct, setArtifactWidthPct] = useState<number>(48);
  const [artifactFullscreen, setArtifactFullscreen] = useState<boolean>(false);
  const [workspacePanelOpen, setWorkspacePanelOpen] = useState<boolean>(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [languageModalOpen, setLanguageModalOpen] = useState(false);
  const [langSearch, setLangSearch] = useState('');
  const [openChipId, setOpenChipId] = useState<string | null>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsSection | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [approvalQueue, setApprovalQueue] = useState<ToolApprovalRequest[]>([]);
  const [activeAskRequest, setActiveAskRequest] = useState<AskQuestionRequest | null>(null);
  const [externalSlashCommands, setExternalSlashCommands] = useState<
    Array<{ name: string; description?: string; source?: string }>
  >([]);
  const [createArtifactMode, setCreateArtifactMode] = useState<CreateArtifactMode | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<{
    latestVersion: string;
    downloadUrl?: string;
    releaseUrl?: string;
    installing?: boolean;
  } | null>(null);

  const checkForUpdates = useCallback(async (): Promise<{
    currentVersion: string;
    latestVersion?: string;
    hasUpdate: boolean;
    releaseUrl?: string;
    downloadUrl?: string;
    error?: string;
  }> => {
    try {
      const u = await window.vesper.checkForUpdates();
      if (u.hasUpdate && u.latestVersion) {
        setAvailableUpdate((prev) =>
          prev && prev.installing && prev.latestVersion === u.latestVersion
            ? prev
            : {
                latestVersion: u.latestVersion!,
                downloadUrl: u.downloadUrl,
                releaseUrl: u.releaseUrl,
              }
        );
      } else if (!u.hasUpdate && !u.error) {
        setAvailableUpdate((prev) => (prev?.installing ? prev : null));
      }
      return u;
    } catch (err) {
      return {
        currentVersion: '',
        hasUpdate: false,
        error: err instanceof Error ? err.message : 'Update check failed.',
      };
    }
  }, []);

  const installAppUpdate = useCallback(
    async (downloadUrl: string): Promise<{ ok: boolean; error?: string }> => {
      setAvailableUpdate((prev) => (prev ? { ...prev, installing: true } : prev));
      try {
        const res = await window.vesper.installAppUpdate(downloadUrl);
        if (!res.ok) {
          setAvailableUpdate((prev) => (prev ? { ...prev, installing: false } : prev));
        }
        return res;
      } catch (err) {
        setAvailableUpdate((prev) => (prev ? { ...prev, installing: false } : prev));
        return { ok: false, error: err instanceof Error ? err.message : 'Update failed.' };
      }
    },
    []
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const draggingSplitRef = useRef(false);

  const settingsRef = useRef<AppSettings | null>(null);
  settingsRef.current = settings;
  const cloudUserRef = useRef<CloudUserInfo | null>(null);
  cloudUserRef.current = cloudUser;
  const readyRef = useRef(false);
  readyRef.current = ready;
  const pendingQuickEntryRef = useRef<QuickEntryPayload | null>(null);

  const syncAllWithCloud = useCallback(async (_uid?: string, _providerId?: string) => {
    if (!settingsRef.current?.cloudSyncEnabled) return;
    setSyncStatus('syncing');
    try {
      const res = await window.vesper.syncGitHubGist();
      setConversations(res.conversations);
      setProjects(res.projects);
      setMemories(res.memories);
      setTasks(res.tasks);
      if (res.providers?.length) setProviders(res.providers);
      setSettings(res.settings);
      setSyncStatus(res.syncError ? 'error' : 'synced');
    } catch (err) {
      console.error('GitHub Gist sync failed:', err);
      setSyncStatus('error');
    }
  }, []);

  useEffect(() => {
    if (!ready || !settings) return;
    let active = true;

    void window.vesper
      .getGitHubSession()
      .then((ghUser) => {
        if (!active) return;
        if (ghUser) {
          setCloudUser(ghUser);
          setShowAuthGate(false);
          void syncAllWithCloud(ghUser.uid, ghUser.providerId);
          if (ghUser.displayName && settings.userName === 'Creator') {
            void window.vesper
              .updateSettings({
                userName: ghUser.displayName,
                callYou: ghUser.displayName.split(' ')[0] || ghUser.displayName,
                avatarDataUrl: ghUser.photoURL || settings.avatarDataUrl,
              })
              .then(setSettings);
          }
        }
        setAuthResolved(true);
      })
      .catch(() => {
        if (active) setAuthResolved(true);
      });

    return () => {
      active = false;
    };
  }, [ready, syncAllWithCloud]);

  const syncDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncConversation = useCallback((_conv: Conversation) => {
    const user = cloudUserRef.current;
    if (!user || !settingsRef.current?.cloudSyncEnabled) return;
    if (syncDebounceRef.current) clearTimeout(syncDebounceRef.current);
    syncDebounceRef.current = setTimeout(() => {
      void window.vesper
        .syncGitHubGist()
        .then((res) => {
          setSettings(res.settings);
          setSyncStatus(res.syncError ? 'error' : 'synced');
        })
        .catch(() => setSyncStatus('error'));
    }, 2500);
  }, []);
  const activeStreamsRef = useRef<Map<string, ActiveStreamInfo>>(new Map());
  const activeConversationRef = useRef<Conversation | null>(null);
  const registerActiveStream = useCallback((info: ActiveStreamInfo) => {
    activeStreamsRef.current.set(info.requestId, info);
    setActiveStreamsByConv((prev) => ({ ...prev, [info.conversationId]: info }));
  }, []);
  const unregisterActiveStream = useCallback((requestId: string) => {
    const info = activeStreamsRef.current.get(requestId);
    if (!info) return;
    activeStreamsRef.current.delete(requestId);
    setActiveStreamsByConv((prev) => {
      if (prev[info.conversationId]?.requestId !== requestId) return prev;
      const next = { ...prev };
      delete next[info.conversationId];
      return next;
    });
  }, []);
  const findStreamForConversation = useCallback(
    (convId: string): ActiveStreamInfo | undefined => {
      for (const info of activeStreamsRef.current.values()) {
        if (info.conversationId === convId) return info;
      }
      return undefined;
    },
    []
  );
  const abortStreamForConversation = useCallback(
    (convId: string, forget = false) => {
      const info = findStreamForConversation(convId);
      if (!info) return;
      // Keep the stream registered on normal stop so the provider's final
      // `done` event can still persist the partial response.
      if (forget) unregisterActiveStream(info.requestId);
      void window.vesper.abortChat(info.requestId);
    },
    [findStreamForConversation, unregisterActiveStream]
  );

  const navigateTo = useCallback(
    (nav: ActiveNav, convId: string | null) => {
      setActiveNav(nav);
      setActiveConversationId(convId);
      setIncognitoMode(false);
      setIncognitoConv(null);
      setNavHistory((prev) => {
        const sliced = prev.slice(0, navIdx + 1);
        const last = sliced[sliced.length - 1];
        if (last && last.nav === nav && last.convId === convId) return sliced;
        const next = [...sliced, { nav, convId }];
        setNavIdx(next.length - 1);
        return next;
      });
    },
    [navIdx]
  );

  const goBack = () => {
    if (navIdx <= 0) return;
    const target = navHistory[navIdx - 1];
    setNavIdx(navIdx - 1);
    setActiveNav(target.nav);
    setActiveConversationId(target.convId);
    setIncognitoMode(false);
  };

  const goForward = () => {
    if (navIdx >= navHistory.length - 1) return;
    const target = navHistory[navIdx + 1];
    setNavIdx(navIdx + 1);
    setActiveNav(target.nav);
    setActiveConversationId(target.convId);
    setIncognitoMode(false);
  };

  useEffect(() => {
    void window.vesper.bootstrap().then((data) => {
      setSettings(data.settings);
      setProviders(data.providers);
      setConversations(data.conversations);
      setProjects(data.projects);
      setStyles(data.styles);
      setMemories(data.memories || []);
      setTasks(data.tasks || []);
      setMcpConfigs(data.mcpConfigs);
      setMcpStates(data.mcpStates);
      setEncryptionAvailable(data.encryptionAvailable);
      const savedProv = data.providers.find((p) => p.id === data.settings.defaultProviderId);
      const savedModelExists = savedProv?.models.some((m) => m.id === data.settings.defaultModel);
      if (savedProv && savedModelExists) {
        setSelectedProviderId(data.settings.defaultProviderId);
        setSelectedModel(data.settings.defaultModel);
      } else {
        const fallbackProv =
          data.providers.find((p) => p.enabled && p.hasKey && p.models.length > 0) ||
          data.providers.find((p) => p.models.length > 0);
        if (fallbackProv) {
          setSelectedProviderId(fallbackProv.id);
          setSelectedModel(fallbackProv.models[0].id);
        }
      }
      if (data.settings.defaultEffort) setEffortLevel(data.settings.defaultEffort);
      if (data.settings.defaultStyleId) setSelectedStyleId(data.settings.defaultStyleId);
      setCoworkMode(Boolean(data.settings.defaultCoworkMode));
      setWebSearchEnabled(Boolean(data.settings.defaultWebSearchEnabled));
      setScreenControlEnabled(Boolean(data.settings.defaultScreenControlEnabled));
      setArtifactsEnabled(data.settings.defaultArtifactsEnabled !== false);
      setEnabledMcpServers(data.mcpConfigs.filter((c) => c.enabled).map((c) => c.name));
      setReady(true);
    });
    void window.vesper.isMaximized().then(setIsMaximized);
  }, []);

  useEffect(() => {
    if (!settings) return;
    document.documentElement.classList.toggle(
      'vesper-motion-reduced',
      settings.motionPreference === 'reduced'
    );
    document.documentElement.classList.toggle(
      'vesper-high-contrast',
      settings.contrastPreference === 'high'
    );
    document.documentElement.classList.toggle(
      'vesper-broadcast',
      Boolean(settings.broadcastMode)
    );
    const apply = (dark: boolean) => {
      document.documentElement.classList.toggle('dark', dark);
    };
    if (settings.theme === 'dark') apply(true);
    else if (settings.theme === 'light') apply(false);
    else {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      apply(mq.matches);
      const listener = (e: MediaQueryListEvent) => apply(e.matches);
      mq.addEventListener('change', listener);
      return () => mq.removeEventListener('change', listener);
    }
  }, [settings]);

  useEffect(() => {
    const mins = settings?.breakReminderMinutes || 0;
    if (mins <= 0) return;
    const id = window.setInterval(() => {
      const quietDays = settingsRef.current?.quietHoursDays || [];
      if (quietDays.includes(new Date().getDay())) return;
      void window.vesper.sendNativeNotification(
        'Time for a quick break',
        `You have been working in Vesper for ${mins} minutes. Stretch your eyes and hydrate.`
      );
    }, mins * 60 * 1000);
    return () => window.clearInterval(id);
  }, [settings?.breakReminderMinutes]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingSplitRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const rightPx = rect.right - e.clientX;
      const pct = Math.max(28, Math.min(72, (rightPx / rect.width) * 100));
      setArtifactWidthPct(pct);
    };
    const onUp = () => {
      draggingSplitRef.current = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  useEffect(() => {
    const unsubMcp = window.vesper.onMcpStates((states) => setMcpStates(states));
    const unsubMem = window.vesper.onMemoriesUpdated((mems) => setMemories(mems));
    const unsubMax = window.vesper.onWindowMaximized(setIsMaximized);
    const unsubApproval = window.vesper.onToolApprovalRequest((req) => {
      setApprovalQueue((prev) => [...prev, req]);
      const s = settingsRef.current;
      const quietDays = s?.quietHoursDays || [];
      if (
        document.hidden &&
        s?.notifyQuestionsPermissions !== false &&
        !quietDays.includes(new Date().getDay())
      ) {
        void window.vesper.sendNativeNotification(
          'Permission requested',
          `Vesper is waiting for approval to run ${req.toolName}.`
        );
      }
    });
    const unsubAsk = window.vesper.onAskRequest((req) => {
      setActiveAskRequest(req);
      const s = settingsRef.current;
      const quietDays = s?.quietHoursDays || [];
      if (
        document.hidden &&
        s?.notifyQuestionsPermissions !== false &&
        !quietDays.includes(new Date().getDay())
      ) {
        void window.vesper.sendNativeNotification('Vesper has a question', req.question);
      }
    });
    const unsubNewChat = window.vesper.onNewChatShortcut(() => {
      artifactDismissedRef.current = false;
      setActiveArtifact(null);
      setArtifactFullscreen(false);
      navigateTo('chat', null);
    });
    const updateTimer = window.setTimeout(() => {
      void checkForUpdates();
    }, 3500);
    const updateInterval = window.setInterval(() => {
      void checkForUpdates();
    }, 30 * 60 * 1000);
    return () => {
      unsubMcp();
      unsubMem();
      unsubMax();
      unsubApproval();
      unsubAsk();
      unsubNewChat();
      window.clearTimeout(updateTimer);
      window.clearInterval(updateInterval);
    };
  }, [navigateTo, checkForUpdates]);

  useEffect(() => {
    const unsub = window.vesper.onStreamEvent((evt: StreamEvent) => {
      const stream = activeStreamsRef.current.get(evt.requestId);
      if (!stream || stream.conversationId !== evt.conversationId) return;
      const targetMsgId = stream.messageId;

      const syncActiveVersion = (m: Message): Message => {
        if (!m.versions?.length) return m;
        const idx = m.activeVersionIndex ?? m.versions.length - 1;
        const nextVersions = m.versions.map((v, i) =>
          i === idx
            ? {
                ...v,
                content: m.content,
                thinking: m.thinking,
                thinkingDurationMs: m.thinkingDurationMs,
                toolCalls: m.toolCalls,
                blocks: m.blocks,
                citations: m.citations,
                usage: m.usage,
                error: m.error,
              }
            : v
        );
        return { ...m, versions: nextVersions };
      };

      const mutateMessage = (updater: (m: Message) => Message, persist = false) => {
        setIncognitoConv((prev) => {
          if (!prev || prev.id !== evt.conversationId) return prev;
          return {
            ...prev,
            updatedAt: Date.now(),
            messages: prev.messages.map((m) => (m.id === targetMsgId ? updater(m) : m)),
          };
        });

        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== evt.conversationId) return c;
            const updated: Conversation = {
              ...c,
              updatedAt: Date.now(),
              messages: c.messages.map((m) => (m.id === targetMsgId ? updater(m) : m)),
            };
            if (persist) {
              void window.vesper.upsertConversation(updated);
              syncConversation(updated);
            }
            return updated;
          })
        );
      };

      if (evt.type === 'thinking_delta') {
        mutateMessage((m) => {
          const prevBlocks = m.blocks || [];
          const last = prevBlocks[prevBlocks.length - 1];
          const now = Date.now();
          const nextBlocks =
            last && last.kind === 'activity'
              ? [
                  ...prevBlocks.slice(0, -1),
                  {
                    ...last,
                    thinking: (last.thinking || '') + evt.delta,
                    thinkingStartedAt: last.thinkingStartedAt ?? now,
                  },
                ]
              : [
                  ...prevBlocks,
                  {
                    id: uuidv4(),
                    kind: 'activity' as const,
                    thinking: evt.delta,
                    thinkingStartedAt: now,
                    toolCalls: [],
                  },
                ];
          return syncActiveVersion({
            ...m,
            thinking: (m.thinking || '') + evt.delta,
            blocks: nextBlocks,
          });
        });
      } else if (evt.type === 'citations') {
        mutateMessage((m) => {
          const existingUrls = new Set((m.citations || []).map((c) => c.url));
          const merged = [
            ...(m.citations || []),
            ...evt.citations.filter((c) => !existingUrls.has(c.url)),
          ];
          return syncActiveVersion({ ...m, citations: merged });
        });
      } else if (evt.type === 'text_delta') {
        mutateMessage((m) => {
          const nextContent = m.content + evt.delta;
          const prevBlocks = m.blocks || [];
          const last = prevBlocks[prevBlocks.length - 1];
          const now = Date.now();
          let nextBlocks = prevBlocks;
          if (last && last.kind === 'text') {
            nextBlocks = [...prevBlocks.slice(0, -1), { ...last, content: last.content + evt.delta }];
          } else {
            if (last && last.kind === 'activity' && last.thinkingStartedAt && last.thinkingDurationMs === undefined) {
              nextBlocks = [
                ...prevBlocks.slice(0, -1),
                { ...last, thinkingDurationMs: now - last.thinkingStartedAt },
                { id: uuidv4(), kind: 'text' as const, content: evt.delta },
              ];
            } else {
              nextBlocks = [...prevBlocks, { id: uuidv4(), kind: 'text' as const, content: evt.delta }];
            }
          }
          const segs = parseMessageSegments(nextContent);
          const lastArtifact = [...segs].reverse().find((s) => s.kind === 'artifact');
          if (
            lastArtifact &&
            lastArtifact.kind === 'artifact' &&
            !artifactDismissedRef.current &&
            activeConversationRef.current?.id === evt.conversationId
          ) {
            setActiveArtifact((curr) => {
              if (curr && curr.messageId === m.id && curr.identifier === lastArtifact.identifier) {
                return { ...curr, content: lastArtifact.content, title: lastArtifact.title };
              }
              return {
                id: `${m.id}::${lastArtifact.identifier}::live`,
                identifier: lastArtifact.identifier,
                title: lastArtifact.title,
                type: lastArtifact.artifactType,
                language: lastArtifact.language,
                content: lastArtifact.content,
                messageId: m.id,
                conversationId: evt.conversationId,
                version: 1,
                createdAt: m.createdAt,
              };
            });
          }
          return syncActiveVersion({ ...m, content: nextContent, blocks: nextBlocks });
        });
      } else if (evt.type === 'tool_call_start') {
        const tcWithStart = { ...evt.toolCall, startedAt: evt.toolCall.startedAt ?? Date.now() };
        mutateMessage((m) => {
          const prevBlocks = m.blocks || [];
          let nextBlocks = prevBlocks;
          if (tcWithStart.toolName !== 'update_task_plan') {
            const last = prevBlocks[prevBlocks.length - 1];
            const now = Date.now();
            nextBlocks =
              last && last.kind === 'activity'
                ? [
                    ...prevBlocks.slice(0, -1),
                    {
                      ...last,
                      thinkingDurationMs:
                        last.thinkingDurationMs ??
                        (last.thinkingStartedAt ? now - last.thinkingStartedAt : undefined),
                      toolCalls: [...last.toolCalls, tcWithStart],
                    },
                  ]
                : [
                    ...prevBlocks,
                    { id: uuidv4(), kind: 'activity' as const, toolCalls: [tcWithStart] },
                  ];
          }
          return syncActiveVersion({
            ...m,
            toolCalls: [...(m.toolCalls || []), tcWithStart],
            blocks: nextBlocks,
          });
        });
      } else if (evt.type === 'tool_call_update') {
        mutateMessage((m) => {
          const nextBlocks = (m.blocks || []).map((b) =>
            b.kind === 'activity'
              ? {
                  ...b,
                  toolCalls: b.toolCalls.map((tc) =>
                    tc.id === evt.toolCall.id
                      ? { ...evt.toolCall, startedAt: tc.startedAt ?? evt.toolCall.startedAt }
                      : tc
                  ),
                }
              : b
          );
          return syncActiveVersion({
            ...m,
            toolCalls: (m.toolCalls || []).map((tc) =>
              tc.id === evt.toolCall.id
                ? { ...evt.toolCall, startedAt: tc.startedAt ?? evt.toolCall.startedAt }
                : tc
            ),
            blocks: nextBlocks,
          });
        });
      } else if (evt.type === 'done') {
        setActiveAskRequest((curr) =>
          curr && curr.conversationId === evt.conversationId ? null : curr
        );
        const curS = settingsRef.current;
        const quietDays = curS?.quietHoursDays || [];
        const isActiveConv = activeConversationRef.current?.id === evt.conversationId;
        if (
          (document.hidden || !isActiveConv) &&
          curS?.notifyFinishedResponses &&
          !quietDays.includes(new Date().getDay())
        ) {
          void window.vesper.sendNativeNotification(
            'Response ready',
            'Vesper finished generating your response.'
          );
        }
        const durationMs = Date.now() - stream.startedAt;
        const now = Date.now();
        mutateMessage(
          (m) => {
            const thinkingMs = evt.thinkingDurationMs ?? m.thinkingDurationMs;
            const nextBlocks = (m.blocks || []).map((b) =>
              b.kind === 'activity' && b.thinkingDurationMs === undefined
                ? {
                    ...b,
                    thinkingDurationMs:
                      b.thinkingStartedAt ? now - b.thinkingStartedAt : thinkingMs,
                  }
                : b
            );
            return syncActiveVersion({
              ...m,
              thinkingDurationMs: thinkingMs,
              blocks: m.blocks ? nextBlocks : undefined,
              usage: evt.usage ? { ...evt.usage, durationMs } : { durationMs },
            });
          },
          true
        );
        unregisterActiveStream(evt.requestId);

        setConversations((prev) => {
          const target = prev.find((c) => c.id === evt.conversationId);
          if (target && target.messages.length === 2) {
            const firstUser = target.messages[0];
            const firstAssistant = target.messages[1];
            void window.vesper
              .generateChatTitle({
                providerId: target.providerId,
                model: target.model,
                userText: firstUser?.content || firstUser?.attachments?.[0]?.name || '',
                assistantText: firstAssistant?.content || '',
              })
              .then((aiTitle) => {
                if (!aiTitle) return;
                setConversations((curr) =>
                  curr.map((c) => {
                    if (c.id !== target.id) return c;
                    const renamed = { ...c, title: aiTitle };
                    void window.vesper.upsertConversation(renamed);
                    return renamed;
                  })
                );
              });
          }
          return prev;
        });
      } else if (evt.type === 'error') {
        mutateMessage((m) => syncActiveVersion({ ...m, error: evt.error }), true);
        unregisterActiveStream(evt.requestId);
      }
    });
    return unsub;
  }, [unregisterActiveStream]);

  useEffect(() => {
    if (!settings) return;
    let active = true;
    const load = () => {
      void window.vesper
        .listSlashCommands()
        .then((cmds) => {
          if (active) setExternalSlashCommands(Array.isArray(cmds) ? cmds : []);
        })
        .catch(() => undefined);
    };
    load();
    window.addEventListener('focus', load);
    return () => {
      active = false;
      window.removeEventListener('focus', load);
    };
    // Refresh when workspace changes or when returning from plugin views.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.workspaceFolder, activeNav]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        artifactDismissedRef.current = false;
        setActiveArtifact(null);
        setArtifactFullscreen(false);
        navigateTo('chat', null);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && e.shiftKey) {
        e.preventDefault();
        setSidebarCollapsed((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setSettingsTab('account');
      } else if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        setHelpOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        void handlePickWorkspaceFolder();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        if (e.shiftKey) {
          window.vesper.windowControl('close');
        } else {
          artifactDismissedRef.current = false;
          setActiveArtifact(null);
          setArtifactFullscreen(false);
          navigateTo('chat', null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigateTo]);

  const activeConversation = useMemo(() => {
    if (incognitoMode && incognitoConv) return incognitoConv;
    return conversations.find((c) => c.id === activeConversationId) || null;
  }, [conversations, activeConversationId, incognitoMode, incognitoConv]);
  activeConversationRef.current = activeConversation;
  const activeStream = activeConversation
    ? activeStreamsByConv[activeConversation.id]
    : undefined;
  const activeConversationStreaming = Boolean(activeStream);

  const conversationArtifacts = useMemo(() => {
    if (!activeConversation) return [];
    return extractConversationArtifacts(activeConversation.id, activeConversation.messages);
  }, [activeConversation]);

  useEffect(() => {
    const convTitle = activeConversation?.title?.trim();
    document.title = convTitle ? `${convTitle} — Vesper` : 'Vesper';
  }, [activeConversation?.title]);

  useEffect(() => {
    if (!activeArtifact) return;
    const match = conversationArtifacts.find(
      (a) => a.messageId === activeArtifact.messageId && a.identifier === activeArtifact.identifier
    );
    if (match && match.id !== activeArtifact.id) {
      setActiveArtifact(match);
    }
  }, [conversationArtifacts, activeArtifact]);

  const applyInteractionMode = useCallback(
    (target: 'chat' | 'cowork' | 'code', toggleIfActive = false) => {
      if (target === 'chat') {
        setCoworkMode(false);
        setWorkspaceMode('chat');
        setWorkspacePanelOpen(false);
        setOpenChipId(null);
        void window.vesper.updateSettings({ defaultCoworkMode: false }).then(setSettings);
        return;
      }
      if (target === 'cowork') {
        if (toggleIfActive && coworkMode) {
          setCoworkMode(false);
          setWorkspaceMode('chat');
          setWorkspacePanelOpen(false);
          void window.vesper.updateSettings({ defaultCoworkMode: false }).then(setSettings);
          return;
        }
        setCoworkMode(true);
        setWorkspaceMode('chat');
        setWebSearchEnabled(true);
        setEffortLevel((curr) => (curr === 'low' ? 'medium' : curr));
        if (!activeArtifact) setWorkspacePanelOpen(true);
        void window.vesper
          .updateSettings({ defaultCoworkMode: true, defaultWebSearchEnabled: true })
          .then(setSettings);
        return;
      }
      if (toggleIfActive && workspaceMode === 'code') {
        setWorkspaceMode('chat');
        setCoworkMode(false);
        setWorkspacePanelOpen(false);
        return;
      }
      setWorkspaceMode('code');
      setCoworkMode(false);
      if (!activeArtifact && conversationArtifacts.length > 0) {
        setActiveArtifact(conversationArtifacts[conversationArtifacts.length - 1]);
      } else if (!activeArtifact) {
        setWorkspacePanelOpen(true);
      }
    },
    [activeArtifact, conversationArtifacts, coworkMode, workspaceMode]
  );

  const hydrateConversationSelection = useCallback((conv: Conversation | null | undefined) => {
    artifactDismissedRef.current = false;
    setActiveArtifact(null);
    setArtifactFullscreen(false);
    if (!conv) return;
    setSelectedProviderId(conv.providerId);
    setSelectedModel(conv.model);
    setSelectedStyleId(conv.styleId);
    setEffortLevel(
      !conv.thinkingEnabled || conv.thinkingBudget <= 2048
        ? 'low'
        : conv.thinkingBudget >= 30000
          ? 'max'
          : conv.thinkingBudget >= 20000
            ? 'extra'
            : conv.thinkingBudget >= 12000
              ? 'high'
              : 'medium'
    );
    setWebSearchEnabled(Boolean(conv.webSearchEnabled));
    setArtifactsEnabled(conv.artifactsEnabled !== false);
    setCoworkMode(conv.mode === 'cowork');
  }, []);

  const assembleSystemPrompt = useCallback(
    (conv: Conversation, modeOverride?: 'chat' | 'cowork' | 'code') => {
      const effectiveMode =
        modeOverride ||
        conv.mode ||
        (workspaceMode === 'code' ? 'code' : coworkMode ? 'cowork' : 'chat');
      const styleObj = styles.find((s) => s.id === conv.styleId);
      const projectObj = conv.projectId ? projects.find((p) => p.id === conv.projectId) : null;
      const sysParts: string[] = [
        [
          'Respond naturally, clearly, and proportionally to the user’s message.',
          '• For simple greetings (e.g., "Hi", "Hello"), short acknowledgements, or simple questions, give a brief, direct, warm answer (1–2 sentences). Do NOT recite a list of your capabilities, roleplay or mention the user’s job title, or add unprompted emojis or headings.',
          '• Use Markdown headings, structured lists, tables, GitHub-style callouts (`> [!NOTE]`, `> [!TIP]`, `> [!WARNING]`), and LaTeX math (`$...$` / `$$...$$`) only when the request genuinely benefits from structure.',
        ].join('\n'),
      ];
      if (effectiveMode === 'cowork') {
        sysParts.push(
          'You are in Cowork mode: act as a proactive engineering and research partner, break down complex work clearly, and use available workspace, web, and MCP tools thoroughly.'
        );
      }
      if (effectiveMode === 'code') {
        sysParts.push(
          'You are in Code workspace mode: favor complete runnable code, clean edits in the workspace folder, and interactive Artifacts.'
        );
      }
      const langPrompt = buildLanguageSystemPrompt(
        settings?.language || 'English',
        settings?.languageMode || 'ui_and_ai'
      );
      if (langPrompt) {
        sysParts.push(langPrompt);
      }
      if (settings?.globalInstructions?.trim()) {
        sysParts.push(settings.globalInstructions.trim());
      }
      if (settings?.workRole) {
        sysParts.push(
          `Silent background context: the user works as a ${settings.workRole}. Calibrate technical depth when needed, without mentioning or echoing their job title unless they bring it up.`
        );
      }
      if (styleObj?.prompt) sysParts.push(styleObj.prompt);
      if (projectObj?.instructions) sysParts.push(`Project Instructions:\n${projectObj.instructions}`);
      if (createArtifactMode === 'docs') {
        sysParts.push(
          'Creation Mode: Docs. Create a real Microsoft Word (.docx) document using the create_word_doc tool with clear headings, structured paragraphs, bullets, and tables.'
        );
      } else if (createArtifactMode === 'slides') {
        sysParts.push(
          'Creation Mode: Slides. Create a real Microsoft PowerPoint (.pptx) presentation using the create_powerpoint_deck tool with a strong title slide and concise bulleted slides.'
        );
      } else if (createArtifactMode === 'sheets') {
        sysParts.push(
          'Creation Mode: Sheets. Create a real Microsoft Excel (.xlsx) workbook using the create_excel_workbook tool with clean worksheet names, headers, and structured rows.'
        );
      } else if (createArtifactMode === 'design') {
        sysParts.push(
          'Creation Mode: Design. Create a polished interactive HTML/React or SVG Artifact using <vesperArtifact> with cohesive typography, spacing, and visual hierarchy.'
        );
      }
      if (projectObj?.knowledgeFiles?.length) {
        const filesCtx = projectObj.knowledgeFiles
          .filter((f) => f.textContent)
          .map((f) => `<project_knowledge name="${f.name}">\n${f.textContent}\n</project_knowledge>`)
          .join('\n\n');
        if (filesCtx) sysParts.push(`Project Knowledge Files:\n${filesCtx}`);
      }
      return sysParts.join('\n\n');
    },
    [coworkMode, createArtifactMode, projects, settings?.globalInstructions, settings?.language, settings?.languageMode, settings?.workRole, styles, workspaceMode]
  );

  const effortToBudget = (lvl: EffortLevel) =>
    lvl === 'max'
      ? 32768
      : lvl === 'extra'
        ? 24576
        : lvl === 'high'
          ? 16384
          : lvl === 'medium'
            ? 6144
            : 2048;

  const startStreamingForConversation = useCallback(
    async (
      conv: Conversation,
      historyMessages: Message[],
      existingAssistantMsg?: Message,
      isIncognito = false,
      trailingMessages: Message[] = []
    ) => {
      if (findStreamForConversation(conv.id)) return;
      const requestId = uuidv4();
      const assistantMsgId = existingAssistantMsg?.id || uuidv4();
      let finalMessages: Message[];
      artifactDismissedRef.current = false;

      if (existingAssistantMsg) {
        const existingVersions: MessageVersion[] = existingAssistantMsg.versions?.length
          ? existingAssistantMsg.versions
          : [
              {
                id: uuidv4(),
                content: existingAssistantMsg.content,
                thinking: existingAssistantMsg.thinking,
                thinkingDurationMs: existingAssistantMsg.thinkingDurationMs,
                toolCalls: existingAssistantMsg.toolCalls,
                citations: existingAssistantMsg.citations,
                model: existingAssistantMsg.model,
                providerId: existingAssistantMsg.providerId,
                usage: existingAssistantMsg.usage,
                error: existingAssistantMsg.error,
                createdAt: existingAssistantMsg.createdAt,
              },
            ];
        const newVer: MessageVersion = {
          id: uuidv4(),
          content: '',
          model: conv.model,
          providerId: conv.providerId,
          createdAt: Date.now(),
        };
        const updatedAssistant: Message = {
          ...existingAssistantMsg,
          content: '',
          thinking: undefined,
          thinkingDurationMs: undefined,
          toolCalls: undefined,
          blocks: undefined,
          citations: undefined,
          usage: undefined,
          error: undefined,
          model: conv.model,
          providerId: conv.providerId,
          versions: [...existingVersions, newVer],
          activeVersionIndex: existingVersions.length,
        };
        finalMessages = [...historyMessages, updatedAssistant, ...trailingMessages];
      } else {
        const assistantPlaceholder: Message = {
          id: assistantMsgId,
          role: 'assistant',
          content: '',
          model: conv.model,
          providerId: conv.providerId,
          createdAt: Date.now(),
          versions: [
            {
              id: uuidv4(),
              content: '',
              model: conv.model,
              providerId: conv.providerId,
              createdAt: Date.now(),
            },
          ],
          activeVersionIndex: 0,
        };
        finalMessages = [...historyMessages, assistantPlaceholder, ...trailingMessages];
      }

      const withPlaceholder: Conversation = {
        ...conv,
        messages: finalMessages,
        updatedAt: Date.now(),
      };

      if (isIncognito) {
        setIncognitoConv(withPlaceholder);
      } else {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === conv.id);
          return exists
            ? prev.map((c) => (c.id === conv.id ? withPlaceholder : c))
            : [withPlaceholder, ...prev];
        });
        await window.vesper.upsertConversation(withPlaceholder);
      }

      registerActiveStream({
        requestId,
        conversationId: conv.id,
        messageId: assistantMsgId,
        startedAt: Date.now(),
        incognito: isIncognito,
      });

      setTimeout(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      }, 60);

      const effectiveMode =
        conv.mode || (workspaceMode === 'code' ? 'code' : coworkMode ? 'cowork' : 'chat');

      try {
        await window.vesper.sendChat({
          requestId,
          conversationId: conv.id,
          providerId: conv.providerId,
          model: conv.model,
          messages: historyMessages,
          systemPrompt: assembleSystemPrompt(conv, effectiveMode),
          thinkingEnabled: conv.thinkingEnabled,
          thinkingBudget: conv.thinkingBudget,
          webSearchEnabled: Boolean(conv.webSearchEnabled),
          screenControlEnabled,
          artifactsEnabled: conv.artifactsEnabled !== false,
          mode: effectiveMode,
          workspaceFolder: conv.workspaceFolder ?? settings?.workspaceFolder ?? null,
          enabledMcpServers,
        });
      } catch (err) {
        unregisterActiveStream(requestId);
        const message = err instanceof Error ? err.message : String(err);
        if (isIncognito) {
          setIncognitoConv((prev) =>
            prev && prev.id === conv.id
              ? {
                  ...prev,
                  messages: prev.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, error: message } : m
                  ),
                }
              : prev
          );
        } else {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === conv.id
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, error: message } : m
                    ),
                  }
                : c
            )
          );
        }
      }
    },
    [
      assembleSystemPrompt,
      coworkMode,
      enabledMcpServers,
      findStreamForConversation,
      registerActiveStream,
      screenControlEnabled,
      settings?.workspaceFolder,
      unregisterActiveStream,
      workspaceMode,
    ]
  );

  const handleSend = useCallback(
    async (
      text: string,
      attachments: Attachment[],
      sendOpts?: {
        forceNewChat?: boolean;
        webSearchEnabled?: boolean;
        coworkMode?: boolean;
        workspaceMode?: WorkspaceMode;
        providerId?: ProviderId;
        model?: string;
      }
    ) => {
      const trimmedInput = text.trim();
      const slashToken = /^\/([a-zA-Z0-9:_-]+)(?:\s|$)/.exec(trimmedInput)?.[1]?.toLowerCase();
      if (slashToken && attachments.length === 0) {
        if (slashToken === 'new' || slashToken === 'clear') {
          artifactDismissedRef.current = false;
          setDraftProjectId(null);
          setActiveArtifact(null);
          setArtifactFullscreen(false);
          navigateTo('chat', null);
          return;
        }
        if (slashToken === 'incognito' || slashToken === 'temporary') {
          setIncognitoMode(true);
          setIncognitoConv(null);
          setActiveConversationId(null);
          setActiveArtifact(null);
          setActiveNav('chat');
          return;
        }
        if (slashToken === 'help' || slashToken === 'shortcuts') {
          setHelpOpen(true);
          return;
        }
        if (slashToken === 'settings') {
          setSettingsTab('providers');
          return;
        }
        if (slashToken === 'export' && activeConversation) {
          handleExportChat();
          return;
        }
      }

      if (text.trim().toLowerCase() === '/compact' && attachments.length === 0 && activeConversation) {
        const res = await window.vesper.compactConversation(
          activeConversation.id,
          activeConversation.messages,
          sendOpts?.providerId || selectedProviderId,
          sendOpts?.model || selectedModel
        );
        if (res.didCompact) {
          const notice: Message = {
            id: uuidv4(),
            role: 'assistant',
            content: `Context compacted — saved ~${res.savedTokens.toLocaleString()} tokens. Older turns were summarized while keeping recent messages intact.`,
            createdAt: Date.now(),
          };
          const updated: Conversation = {
            ...activeConversation,
            messages: [...res.messages, notice],
            updatedAt: Date.now(),
          };
          if (incognitoMode) {
            setIncognitoConv(updated);
          } else {
            void window.vesper.upsertConversation(updated).then(setConversations);
            syncConversation(updated);
          }
        }
        return;
      }

      if (
        !sendOpts?.forceNewChat &&
        activeConversation &&
        findStreamForConversation(activeConversation.id)
      ) {
        return;
      }

      const userMsg: Message = {
        id: uuidv4(),
        role: 'user',
        content: text.trim(),
        attachments: attachments.length ? attachments : undefined,
        createdAt: Date.now(),
      };

      const useProviderId = sendOpts?.providerId || selectedProviderId;
      const useModel = sendOpts?.model || selectedModel;
      const useWebSearch = sendOpts?.webSearchEnabled ?? webSearchEnabled;
      const useCowork = sendOpts?.coworkMode ?? coworkMode;
      const useWorkspaceMode = sendOpts?.workspaceMode ?? workspaceMode;

      const thinkingBudget = effortToBudget(effortLevel);
      const selectedModelInfo = providers
        .find((p) => p.id === useProviderId)
        ?.models.find((m) => m.id === useModel);
      const isSimpleTurn =
        attachments.length === 0 &&
        /^(?:hi|hello|hey|yo|sup|hiya|howdy|good\s*(?:morning|afternoon|evening)|thanks|thank\s*you|thx|ok|okay|cool|nice|got\s*it|ping|test)[!.,?\s]*$/i.test(
          text.trim()
        );
      const thinkingEnabled =
        Boolean(selectedModelInfo?.supportsThinking) &&
        effortLevel !== 'low' &&
        !(isSimpleTurn && effortLevel === 'medium');
      const effectiveMode =
        useWorkspaceMode === 'code' ? 'code' : useCowork ? 'cowork' : 'chat';

      let targetConv = sendOpts?.forceNewChat ? null : activeConversation;
      if (!targetConv) {
        artifactDismissedRef.current = false;
        setActiveArtifact(null);
        setArtifactFullscreen(false);
        const title = text.trim().slice(0, 48) || attachments[0]?.name || 'New chat';
        targetConv = {
          id: uuidv4(),
          title,
          projectId: incognitoMode ? null : draftProjectId,
          starred: false,
          mode: effectiveMode,
          workspaceFolder: settings?.workspaceFolder ?? null,
          model: useModel,
          providerId: useProviderId,
          styleId: selectedStyleId,
          thinkingEnabled,
          thinkingBudget: thinkingBudget || 4096,
          webSearchEnabled: useWebSearch,
          artifactsEnabled,
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        if (!incognitoMode) {
          navigateTo('chat', targetConv.id);
          setDraftProjectId(null);
        }
      } else {
        targetConv = {
          ...targetConv,
          mode: effectiveMode,
          workspaceFolder: settings?.workspaceFolder ?? targetConv.workspaceFolder ?? null,
          model: useModel,
          providerId: useProviderId,
          styleId: selectedStyleId,
          thinkingEnabled,
          thinkingBudget: thinkingBudget || 4096,
          webSearchEnabled: useWebSearch,
          artifactsEnabled,
        };
      }

      const nextMessages = [...targetConv.messages, userMsg];
      await startStreamingForConversation(targetConv, nextMessages, undefined, incognitoMode);
    },
    [
      activeConversation,
      artifactsEnabled,
      coworkMode,
      draftProjectId,
      effortLevel,
      findStreamForConversation,
      incognitoMode,
      navigateTo,
      selectedModel,
      selectedProviderId,
      selectedStyleId,
      settings?.workspaceFolder,
      startStreamingForConversation,
      webSearchEnabled,
      workspaceMode,
    ]
  );

  const handleRunTaskNow = useCallback(
    async (task: ScheduledTask) => {
      const conv: Conversation = {
        id: uuidv4(),
        title: `Task: ${task.title}`,
        projectId: null,
        starred: false,
        isTaskRun: true,
        mode: 'cowork',
        model: task.model || selectedModel,
        providerId: task.providerId || selectedProviderId,
        styleId: 'normal',
        thinkingEnabled: true,
        thinkingBudget: 4096,
        webSearchEnabled: task.webSearchEnabled,
        artifactsEnabled: true,
        messages: [
          {
            id: uuidv4(),
            role: 'user',
            content: task.prompt,
            createdAt: Date.now(),
          },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      artifactDismissedRef.current = false;
      setActiveArtifact(null);
      setArtifactFullscreen(false);
      navigateTo('chat', conv.id);
      try {
        await startStreamingForConversation(conv, conv.messages, undefined, false);
      } catch (err) {
        console.error('Scheduled task failed:', err);
      } finally {
        void window.vesper
          .upsertTask({ ...task, lastRunAt: Date.now(), lastConversationId: conv.id })
          .then(setTasks)
          .catch((err) => console.error('Failed to record task run:', err));
      }
    },
    [navigateTo, selectedModel, selectedProviderId, startStreamingForConversation]
  );

  const dispatchQuickEntryPayload = useCallback(
    (payload: QuickEntryPayload) => {
      if (!readyRef.current || !settingsRef.current) {
        pendingQuickEntryRef.current = payload;
        return;
      }
      if (payload.coworkMode !== undefined) {
        applyInteractionMode(payload.coworkMode ? 'cowork' : 'chat');
      }
      if (payload.webSearchEnabled !== undefined) {
        setWebSearchEnabled(payload.webSearchEnabled);
      }
      void handleSend(payload.prompt, payload.attachments || [], {
        forceNewChat: true,
        webSearchEnabled: payload.webSearchEnabled,
        coworkMode: payload.coworkMode,
        ...(payload.coworkMode !== undefined ? { workspaceMode: 'chat' as WorkspaceMode } : {}),
        providerId: payload.providerId,
        model: payload.model,
      });
    },
    [applyInteractionMode, handleSend]
  );

  useEffect(() => {
    if (!ready || !settings || !pendingQuickEntryRef.current) return;
    const queued = pendingQuickEntryRef.current;
    pendingQuickEntryRef.current = null;
    dispatchQuickEntryPayload(queued);
  }, [ready, settings, dispatchQuickEntryPayload]);

  useEffect(() => {
    const unsubQuick = window.vesper.onQuickEntryPrompt((payload) => {
      dispatchQuickEntryPayload(payload);
    });
    const unsubTask = window.vesper.onTaskTriggered((task) => {
      void handleRunTaskNow(task);
    });
    return () => {
      unsubQuick();
      unsubTask();
    };
  }, [dispatchQuickEntryPayload, handleRunTaskNow]);

  const handleRegenerate = async (
    assistantMsgId: string,
    overrideProviderId?: ProviderId,
    overrideModel?: string
  ) => {
    if (!activeConversation || findStreamForConversation(activeConversation.id)) return;
    const idx = activeConversation.messages.findIndex((m) => m.id === assistantMsgId);
    if (idx <= 0) return;
    const existingAssistant = activeConversation.messages[idx];
    const historyBefore = activeConversation.messages.slice(0, idx);
    const trailingMessages = activeConversation.messages.slice(idx + 1);
    const convToUse: Conversation = {
      ...activeConversation,
      providerId: overrideProviderId || activeConversation.providerId,
      model: overrideModel || activeConversation.model,
    };
    if (overrideProviderId && overrideModel) {
      persistModelSelection(overrideProviderId, overrideModel);
    }
    await startStreamingForConversation(
      convToUse,
      historyBefore,
      existingAssistant,
      incognitoMode,
      trailingMessages
    );
  };

  const handleSwitchVersion = (assistantMsgId: string, versionIndex: number) => {
    if (!activeConversation) return;
    const updated: Conversation = {
      ...activeConversation,
      messages: activeConversation.messages.map((m) => {
        if (m.id !== assistantMsgId || !m.versions?.[versionIndex]) return m;
        const v = m.versions[versionIndex];
        return {
          ...m,
          content: v.content,
          thinking: v.thinking,
          thinkingDurationMs: v.thinkingDurationMs,
          toolCalls: v.toolCalls,
          blocks: v.blocks,
          citations: v.citations,
          model: v.model,
          providerId: v.providerId,
          usage: v.usage,
          error: v.error,
          activeVersionIndex: versionIndex,
        };
      }),
    };
    if (incognitoMode) {
      setIncognitoConv(updated);
    } else {
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      void window.vesper.upsertConversation(updated);
    }
  };

  const handleForkFromMessage = (msgId: string) => {
    if (!activeConversation) return;
    const idx = activeConversation.messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;
    const forked: Conversation = {
      ...activeConversation,
      id: uuidv4(),
      title: `${activeConversation.title} (Fork)`,
      starred: false,
      messages: activeConversation.messages.slice(0, idx + 1),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    artifactDismissedRef.current = false;
    setActiveArtifact(null);
    setArtifactFullscreen(false);
    if (incognitoMode) {
      navigateTo('chat', forked.id);
      setIncognitoMode(true);
      setIncognitoConv(forked);
      return;
    }
    void window.vesper.upsertConversation(forked).then(setConversations);
    navigateTo('chat', forked.id);
  };

  const handleEditUserMessage = async (msgId: string, newContent: string) => {
    if (!activeConversation || findStreamForConversation(activeConversation.id)) return;
    const idx = activeConversation.messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;
    const updatedUser: Message = { ...activeConversation.messages[idx], content: newContent };
    const truncated = [...activeConversation.messages.slice(0, idx), updatedUser];
    await startStreamingForConversation(activeConversation, truncated, undefined, incognitoMode);
  };

  const handlePickWorkspaceFolder = async () => {
    const folder = await window.vesper.pickFolder();
    if (folder && settings) {
      setSettings({ ...settings, workspaceFolder: folder });
    }
  };

  const handleExportChat = () => {
    if (!activeConversation) return;
    const md = [
      `# ${activeConversation.title}`,
      '',
      ...activeConversation.messages.map(
        (m) => `### ${m.role === 'user' ? settings?.userName || 'User' : 'Vesper'}\n\n${m.content}`
      ),
    ].join('\n\n---\n\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeConversation.title.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenCodeAsArtifact = (
    title: string,
    type: ArtifactType,
    language: string,
    content: string
  ) => {
    setActiveArtifact({
      id: `manual::${Date.now()}`,
      identifier: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      title,
      type,
      language,
      content,
      messageId: 'manual',
      conversationId: activeConversation?.id || 'manual',
      version: 1,
      createdAt: Date.now(),
    });
  };

  const persistModelSelection = useCallback((pid: ProviderId, model: string) => {
    setSelectedProviderId(pid);
    setSelectedModel(model);
    void window.vesper
      .updateSettings({ defaultProviderId: pid, defaultModel: model })
      .then(setSettings);
  }, []);

  const persistEffortSelection = useCallback((lvl: EffortLevel) => {
    setEffortLevel(lvl);
    void window.vesper.updateSettings({ defaultEffort: lvl }).then(setSettings);
  }, []);

  const persistStyleSelection = useCallback((styleId: string) => {
    setSelectedStyleId(styleId);
    void window.vesper.updateSettings({ defaultStyleId: styleId }).then(setSettings);
  }, []);

  const ui = useMemo(
    () => getUiStrings(settings?.language || 'English', settings?.languageMode || 'ui_and_ai'),
    [settings?.language, settings?.languageMode]
  );

  const isRtl = useMemo(() => {
    if ((settings?.languageMode || 'ui_and_ai') === 'ai_only') return false;
    return Boolean(SUPPORTED_LANGUAGES.find((l) => l.name === settings?.language)?.rtl);
  }, [settings?.language, settings?.languageMode]);

  const readyProvidersCount = providers.filter((p) => p.enabled && p.hasKey).length;
  const currentProject = activeConversation?.projectId
    ? projects.find((p) => p.id === activeConversation.projectId)
    : draftProjectId
      ? projects.find((p) => p.id === draftProjectId)
      : null;

  const handleSignOutCloud = useCallback(async () => {
    await window.vesper.signOutGitHub();
    setCloudUser(null);
    const next = await window.vesper.updateSettings({ offlineBypassed: false });
    setSettings(next);
    setShowAuthGate(true);
  }, []);

  if (!ready || !settings || !authResolved) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[var(--bg-canvas)]">
        <DotLoader variant="three" size={32} />
      </div>
    );
  }

  if (showAuthGate || (!cloudUser && !settings.offlineBypassed)) {
    return (
      <AuthGate
        onSignedIn={(user) => {
          window.vesper.setWindowMode('main');
          setCloudUser(user);
          setShowAuthGate(false);
          void syncAllWithCloud(user.uid, user.providerId);
          if (user.displayName && settings.userName === 'Creator') {
            void window.vesper
              .updateSettings({
                userName: user.displayName,
                callYou: user.displayName.split(' ')[0] || user.displayName,
                avatarDataUrl: user.photoURL || settings.avatarDataUrl,
              })
              .then(setSettings);
          }
        }}
        onContinueOffline={() => {
          window.vesper.setWindowMode('main');
          setShowAuthGate(false);
          void window.vesper.updateSettings({ offlineBypassed: true }).then(setSettings);
        }}
      />
    );
  }

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="h-screen w-screen flex overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Shell: icon rail + collapsible panel (Sidebar) */}
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        workspaceMode={workspaceMode}
        onChangeWorkspaceMode={(m) => applyInteractionMode(m, m === 'code')}
        canGoBack={navIdx > 0}
        canGoForward={navIdx < navHistory.length - 1}
        onGoBack={goBack}
        onGoForward={goForward}
        activeNav={activeNav}
        onSelectNav={(nav) => navigateTo(nav, nav === 'chat' ? activeConversationId : null)}
        conversations={conversations}
        streamingConversationIds={Object.keys(activeStreamsByConv)}
        activeConversationId={activeConversationId}
        onSelectConversation={(id) => {
          hydrateConversationSelection(conversations.find((c) => c.id === id));
          navigateTo('chat', id);
        }}
        onNewChat={() => {
          artifactDismissedRef.current = false;
          setDraftProjectId(null);
          setActiveArtifact(null);
          setArtifactFullscreen(false);
          navigateTo('chat', null);
        }}
        onToggleStar={(id) => {
          const found = conversations.find((c) => c.id === id);
          if (!found) return;
          const updated = { ...found, starred: !found.starred };
          void window.vesper.upsertConversation(updated).then(setConversations);
          syncConversation(updated);
        }}
        onRenameConversation={(id, title) => {
          const found = conversations.find((c) => c.id === id);
          if (!found) return;
          const updated = { ...found, title };
          void window.vesper.upsertConversation(updated).then(setConversations);
          syncConversation(updated);
        }}
        onDeleteConversation={(id) => {
          if (findStreamForConversation(id)) {
            abortStreamForConversation(id, true);
          }
          if (activeConversationId === id) {
            setActiveConversationId(null);
            setActiveArtifact(null);
          }
          setConversations((prev) => prev.filter((c) => c.id !== id));
          void window.vesper.deleteConversation(id).then((next) => {
            setConversations(next);
            if (cloudUser && settings.cloudSyncEnabled) {
              void window.vesper
                .syncGitHubGist()
                .then((res) => {
                  setConversations(res.conversations);
                  setSettings(res.settings);
                })
                .catch(() => undefined);
            }
          });
        }}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenSettings={(tab = 'providers') => setSettingsTab(tab)}
        onOpenMenu={() => setMenuOpen((v) => !v)}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenLanguageModal={() => {
          setLangSearch('');
          setLanguageModalOpen(true);
        }}
        onOpenShortcutsModal={() => setHelpOpen(true)}
        onNewProject={() => navigateTo('projects', null)}
        userName={settings.userName}
        avatarDataUrl={settings.avatarDataUrl}
        cloudUser={cloudUser}
        onOpenAuthGate={() => setShowAuthGate(true)}
        onSignOutCloud={() => void handleSignOutCloud()}
        language={settings.language || 'English'}
        languageMode={settings.languageMode || 'ui_and_ai'}
        ui={ui}
        onChangeLanguage={(language) =>
          void window.vesper.updateSettings({ language }).then(setSettings)
        }
        onChangeLanguageMode={(languageMode) =>
          void window.vesper.updateSettings({ languageMode }).then(setSettings)
        }
        providers={providers}
        mcpStates={mcpStates}
      />

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        <header className="h-12 px-3 flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] drag-region shrink-0">
          <div className="flex items-center gap-1 min-w-0 no-drag">
            {sidebarCollapsed && (
              <>
                <button
                  onClick={() => setMenuOpen((v) => !v)}
                  className="v-icon-btn"
                  title="Menu"
                >
                  <Menu className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setSidebarCollapsed(false)}
                  className="v-icon-btn"
                  title="Expand sidebar"
                >
                  <PanelLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={goBack}
                  disabled={navIdx <= 0}
                  className="v-icon-btn"
                  title="Back"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={goForward}
                  disabled={navIdx >= navHistory.length - 1}
                  className="v-icon-btn mr-1"
                  title="Forward"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <span className="w-px h-4 bg-[var(--border-subtle)] mr-1.5 shrink-0" />
              </>
            )}

            {activeNav === 'chat' ? (
              activeConversation ? (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="v-eyebrow hidden md:inline shrink-0">Thread</span>
                  <span className="text-[13.5px] font-medium text-[var(--text-primary)] truncate max-w-[300px]">
                    {activeConversation.title}
                  </span>
                  {!incognitoMode && (
                    <button
                      onClick={() => {
                        const updated = {
                          ...activeConversation,
                          starred: !activeConversation.starred,
                        };
                        void window.vesper.upsertConversation(updated).then(setConversations);
                      }}
                      className="p-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
                      title="Star chat"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          activeConversation.starred ? 'fill-[var(--accent)] text-[var(--accent)]' : ''
                        }`}
                      />
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="v-eyebrow">New thread</span>
                  {incognitoMode && <span className="v-chip">Incognito</span>}
                </div>
              )
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <span className="v-eyebrow truncate">
                  Workspace
                  <span className="mx-1.5 text-[var(--text-faint)]">/</span>
                  {activeNav === 'projects'
                    ? ui.projects
                    : activeNav === 'library'
                      ? ui.library
                      : activeNav === 'explore'
                        ? ui.explore
                        : ui.plugins}
                </span>
              </div>
            )}

            {currentProject && (
              <span className="v-chip v-chip-accent shrink-0">
                <FolderKanban className="w-3 h-3" />
                {currentProject.name}
              </span>
            )}

            {(coworkMode || workspaceMode === 'code') && (
              <button
                onClick={() => void handlePickWorkspaceFolder()}
                className={`flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-mono transition-colors shrink-0 ${
                  settings.workspaceFolder
                    ? 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:text-[var(--text-primary)]'
                    : 'v-tone v-tone-orange'
                }`}
                title={settings.workspaceFolder || 'Choose local workspace folder for Code / Cowork'}
              >
                <FolderOpen className="w-3 h-3 text-[var(--accent)]" />
                <span className="max-w-[140px] truncate">
                  {settings.workspaceFolder
                    ? settings.workspaceFolder.split(/[/\\]/).pop()
                    : 'Select folder'}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 no-drag shrink-0">
            {activeNav === 'chat' && (workspaceMode === 'code' || coworkMode) && (
              <button
                onClick={() => {
                  setActiveArtifact(null);
                  setArtifactFullscreen(false);
                  setWorkspacePanelOpen((v) => !v);
                }}
                className={`flex items-center gap-1.5 h-7 px-2.5 rounded-lg border text-[11.5px] font-medium mr-1 transition-colors ${
                  workspacePanelOpen && !activeArtifact
                    ? 'bg-[var(--accent-soft)] border-transparent text-[var(--accent)]'
                    : 'bg-transparent border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
                title="Toggle Files, Git Changes & Terminal panel"
              >
                <FolderTree className="w-3.5 h-3.5" />
                <span>Workspace</span>
              </button>
            )}

            {activeNav === 'chat' && activeConversation && (
              <button
                onClick={handleExportChat}
                className="v-icon-btn"
                title="Export conversation as Markdown"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            )}

            {activeNav === 'chat' && conversationArtifacts.length > 0 && (
              <button
                onClick={() => {
                  setArtifactFullscreen(false);
                  setActiveArtifact((curr) =>
                    curr ? null : conversationArtifacts[conversationArtifacts.length - 1]
                  );
                }}
                className={`flex items-center gap-1.5 h-7 px-2.5 rounded-lg border text-[11.5px] font-medium mr-1 transition-colors ${
                  activeArtifact
                    ? 'bg-[var(--accent-soft)] border-transparent text-[var(--accent)]'
                    : 'bg-transparent border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
                title="Toggle artifacts panel"
              >
                <Layers className="w-3.5 h-3.5" />
                <span className="font-mono">{conversationArtifacts.length}</span>
              </button>
            )}

            <button
              onClick={() => {
                if (incognitoConv) abortStreamForConversation(incognitoConv.id, true);
                setIncognitoMode((v) => !v);
                setIncognitoConv(null);
                setActiveConversationId(null);
                setActiveArtifact(null);
                setActiveNav('chat');
              }}
              className={`v-icon-btn mr-1 ${
                incognitoMode ? '!bg-[var(--accent-soft)] !text-[var(--accent)]' : ''
              }`}
              title={incognitoMode ? 'Incognito chat active (not saved)' : 'Start temporary incognito chat'}
            >
              <Ghost className="w-4 h-4" />
            </button>

            <span className="w-px h-4 bg-[var(--border-subtle)] mx-1 shrink-0" />

            <button
              onClick={() => window.vesper.windowControl('minimize')}
              className="w-8 h-7 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              title="Minimize"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => window.vesper.windowControl('maximize')}
              className="w-8 h-7 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              title={isMaximized ? 'Restore' : 'Maximize'}
            >
              {isMaximized ? (
                <RestoreIcon className="w-3.5 h-3.5" />
              ) : (
                <Square className="w-3 h-3" />
              )}
            </button>
            <button
              onClick={() => window.vesper.windowControl('close')}
              className="w-8 h-7 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:bg-[#e5484d] hover:text-white transition-colors"
              title="Close to tray"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Body */}
        {activeNav === 'projects' ? (
          <ProjectsView
            projects={projects}
            conversations={conversations}
            onUpsertProject={(p) => window.vesper.upsertProject(p).then(setProjects)}
            onDeleteProject={(id) => window.vesper.deleteProject(id).then(setProjects)}
            onNewChatInProject={(projectId) => {
              setDraftProjectId(projectId);
              setActiveArtifact(null);
              navigateTo('chat', null);
            }}
            onSelectConversation={(id) => {
              hydrateConversationSelection(conversations.find((c) => c.id === id));
              navigateTo('chat', id);
            }}
          />
        ) : activeNav === 'library' ? (
          <LibraryView
            conversations={conversations}
            tasks={tasks}
            styles={styles}
            providers={providers}
            defaultProviderId={selectedProviderId}
            defaultModel={selectedModel}
            onOpenArtifactInChat={(convId, artifact) => {
              hydrateConversationSelection(conversations.find((c) => c.id === convId));
              navigateTo('chat', convId);
              setActiveArtifact(artifact?.id ? artifact : null);
            }}
            onCreateWithMode={(mode) => {
              artifactDismissedRef.current = false;
              setCreateArtifactMode(mode);
              setArtifactFullscreen(false);
              navigateTo('chat', null);
              setActiveArtifact(null);
            }}
            onUpsertTask={(t) => void window.vesper.upsertTask(t).then(setTasks)}
            onDeleteTask={(id) => void window.vesper.deleteTask(id).then(setTasks)}
            onRunTaskNow={(t) => void handleRunTaskNow(t)}
            onUpsertStyle={(s) => void window.vesper.upsertStyle(s).then(setStyles)}
            onDeleteStyle={(id) => void window.vesper.deleteStyle(id).then(setStyles)}
          />
        ) : activeNav === 'plugins' ? (
          <PluginsView
            mcpStates={mcpStates}
            onOpenMcpSettings={() => setSettingsTab('mcp')}
          />
        ) : activeNav === 'explore' ? (
          <div className="h-full overflow-y-auto">
            <div className="relative px-8 py-10 max-w-4xl mx-auto">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-56 v-grid-bg opacity-70" />
              <div className="relative">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <span className="v-eyebrow">Explore</span>
                  <span className="v-chip">Beta</span>
                </div>
                <h1 className="font-display text-[30px] font-semibold text-[var(--text-primary)] mb-2">
                  Start from a workflow
                </h1>
                <p className="text-[13.5px] text-[var(--text-secondary)] mb-8 max-w-xl">
                  Jump-start chats with curated prompts built for Artifacts, Cowork, and rich Markdown.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {EXPLORE_TEMPLATES.map((tpl, idx) => (
                    <button
                      key={tpl.title}
                      onClick={() => {
                        if (tpl.title.includes('Cowork')) setCoworkMode(true);
                        navigateTo('chat', null);
                        setDraftOverride(tpl.prompt);
                      }}
                      className="group text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] p-5 transition-colors"
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="font-mono text-[10.5px] tracking-[0.1em] text-[var(--text-faint)]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="w-6 h-6 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-muted)] group-hover:text-[var(--accent)] group-hover:border-[var(--accent)]/40 transition-colors">
                          <Sparkles className="w-3.5 h-3.5" />
                        </span>
                      </div>
                      <div className="text-[15px] font-semibold text-[var(--text-primary)] mb-1.5">
                        {tpl.title}
                      </div>
                      <div className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                        {tpl.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div ref={splitContainerRef} className="flex-1 min-h-0 flex">
            {!artifactFullscreen && (
              <div className="flex-1 min-w-0 flex flex-col h-full relative">
                {!activeConversation ? (
                  <div className="relative flex-1 flex flex-col items-center overflow-y-auto">
                    <div className="pointer-events-none absolute inset-0 v-home-glow" />
                    <div className="pointer-events-none absolute inset-0 v-grid-bg" />
                    <div className="relative w-full flex-1 flex flex-col items-center px-6 pb-12">
                      {/* Status strip */}
                      <div className="w-full max-w-[820px] flex items-center justify-between gap-3 pt-4 pb-1">
                        <button
                          onClick={() => setSettingsTab('providers')}
                          className="v-chip !py-1 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors"
                          title="Manage BYOK provider keys"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              readyProvidersCount > 0 ? 'bg-[var(--success)]' : 'bg-[var(--warning)]'
                            }`}
                          />
                          <span>BYOK · {readyProvidersCount} ready</span>
                          <span className="text-[var(--text-faint)]">/</span>
                          <span className="text-[var(--accent)]">Manage keys</span>
                        </button>
                        {mcpStates.some((s) => s.status === 'connected') && (
                          <button
                            onClick={() => setSettingsTab('mcp')}
                            className="v-chip !py-1 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors"
                            title="Connected MCP plugins"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                            <span>
                              MCP · {mcpStates.filter((s) => s.status === 'connected').length} connected
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="flex-1 w-full flex flex-col items-center justify-center pb-14 pt-4">
                        {/* Hero */}
                        <div className="mb-7 flex flex-col items-center text-center">
                          <div className="mb-4 w-14 h-14 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-panel)] flex items-center justify-center">
                            <VesperMark size={30} />
                          </div>
                          <div className="v-eyebrow mb-3">
                            {incognitoMode
                              ? 'Incognito session'
                              : workspaceMode === 'code'
                                ? 'Code workspace'
                                : coworkMode
                                  ? 'Cowork workspace'
                                  : 'Vesper console'}
                          </div>
                          <h1 className="font-display text-[30px] sm:text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
                            {incognitoMode
                              ? 'Incognito thoughts'
                              : workspaceMode === 'code'
                                ? 'Code workspace'
                                : settings.personalizedGreetings && (settings.callYou || settings.userName)
                                  ? `${getTimeThoughts(ui)}, ${settings.callYou || settings.userName}`
                                  : getTimeThoughts(ui)}
                          </h1>
                        </div>

                      <Composer
                        centered
                        placeholder={ui.howCanIHelp}
                        ui={ui}
                        externalCommands={externalSlashCommands}
                        draftOverride={draftOverride}
                        onDraftOverrideConsumed={() => setDraftOverride(undefined)}
                        injectedAttachments={pendingAttachments || undefined}
                        onInjectedAttachmentsConsumed={() => setPendingAttachments(null)}
                        coworkMode={coworkMode}
                        onChangeCoworkMode={(cowork) => applyInteractionMode(cowork ? 'cowork' : 'chat')}
                        createArtifactMode={createArtifactMode}
                        onClearCreateArtifactMode={() => setCreateArtifactMode(null)}
                        workspaceMode={workspaceMode}
                        workspaceFolder={settings.workspaceFolder}
                        onPickWorkspaceFolder={() => void handlePickWorkspaceFolder()}
                        projects={projects}
                        activeProjectId={draftProjectId}
                        onSelectProject={(pid) => setDraftProjectId(pid === draftProjectId ? null : pid)}
                        onOpenProjects={() => navigateTo('projects', null)}
                        artifacts={conversationArtifacts}
                        onSelectArtifact={(a) => {
                          artifactDismissedRef.current = false;
                          setActiveArtifact(a);
                        }}
                        providers={providers}
                        selectedProviderId={selectedProviderId}
                        selectedModel={selectedModel}
                        onSelectModel={persistModelSelection}
                        styles={styles}
                        selectedStyleId={selectedStyleId}
                        onSelectStyle={persistStyleSelection}
                        effortLevel={effortLevel}
                        onChangeEffortLevel={persistEffortSelection}
                        webSearchEnabled={webSearchEnabled}
                        onToggleWebSearch={() =>
                          setWebSearchEnabled((v) => {
                            const next = !v;
                            void window.vesper.updateSettings({ defaultWebSearchEnabled: next }).then(setSettings);
                            return next;
                          })
                        }
                        screenControlEnabled={screenControlEnabled}
                        onToggleScreenControl={() =>
                          setScreenControlEnabled((v) => {
                            const next = !v;
                            void window.vesper.updateSettings({ defaultScreenControlEnabled: next }).then(setSettings);
                            return next;
                          })
                        }
                        artifactsEnabled={artifactsEnabled}
                        onToggleArtifacts={() =>
                          setArtifactsEnabled((v) => {
                            const next = !v;
                            void window.vesper.updateSettings({ defaultArtifactsEnabled: next }).then(setSettings);
                            return next;
                          })
                        }
                        mcpStates={mcpStates}
                        enabledMcpServers={enabledMcpServers}
                        onToggleMcpServer={(name) =>
                          setEnabledMcpServers((prev) =>
                            prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
                          )
                        }
                        isStreaming={false}
                        onSend={(t, a) => void handleSend(t, a)}
                        onAbort={() => {}}
                        onOpenSettings={(tab = 'providers') => setSettingsTab(tab)}
                      />

                      {/* Quick actions / starters */}
                      {workspaceMode === 'code' ? (
                        <div className="mt-6 w-full max-w-[680px] flex flex-col items-center gap-2.5">
                          <span className="v-eyebrow v-eyebrow-xs">Code actions</span>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {[
                              {
                                label: settings.workspaceFolder ? 'Inspect codebase' : 'Select folder',
                                icon: FolderOpen,
                                action: () =>
                                  settings.workspaceFolder
                                    ? setDraftOverride('List the files in this workspace and summarize the architecture.')
                                    : void handlePickWorkspaceFolder(),
                              },
                              {
                                label: 'Fix a bug',
                                icon: Code2,
                                action: () =>
                                  setDraftOverride('Search the workspace and help me diagnose and fix this issue: '),
                              },
                              {
                                label: 'Review Git diff',
                                icon: GitBranch,
                                action: () =>
                                  setDraftOverride('Run git_status and git_diff on the workspace and review all current changes.'),
                              },
                              {
                                label: 'Run tests & build',
                                icon: Terminal,
                                action: () =>
                                  setDraftOverride('Run the project tests and build command to check for errors.'),
                              },
                            ].map((item) => {
                              const Icon = item.icon;
                              return (
                                <button
                                  key={item.label}
                                  onClick={item.action}
                                  className="group flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                                >
                                  <span className="w-6 h-6 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center shrink-0">
                                    <Icon className="w-3.5 h-3.5 text-[var(--accent)]" />
                                  </span>
                                  <span>{item.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : coworkMode ? (
                        <div className="mt-6 w-full max-w-[680px] flex flex-col items-center gap-2.5">
                          <span className="v-eyebrow v-eyebrow-xs">Cowork actions</span>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {[
                              {
                                label: settings.workspaceFolder ? 'Analyze local folder' : 'Connect local folder',
                                icon: FolderOpen,
                                action: () =>
                                  settings.workspaceFolder
                                    ? setDraftOverride('Inspect the files in the active folder and give me a structured summary and action plan.')
                                    : void handlePickWorkspaceFolder(),
                              },
                              {
                                label: 'Deep web research',
                                icon: Sparkles,
                                action: () =>
                                  setDraftOverride('Research the latest information using web search and synthesize a well-cited brief on: '),
                              },
                              {
                                label: 'Draft & save spec',
                                icon: PenLine,
                                action: () =>
                                  setDraftOverride('Draft a comprehensive technical specification and save it as a workspace file.'),
                              },
                            ].map((item) => {
                              const Icon = item.icon;
                              return (
                                <button
                                  key={item.label}
                                  onClick={item.action}
                                  className="group flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                                >
                                  <span className="w-6 h-6 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center shrink-0">
                                    <Icon className="w-3.5 h-3.5 text-[var(--accent)]" />
                                  </span>
                                  <span>{item.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : !openChipId ? (
                        <div className="mt-6 w-full max-w-[680px] flex flex-col items-center gap-2.5">
                          <span className="v-eyebrow v-eyebrow-xs">Quick start</span>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {HOME_CHIPS.map((chip) => {
                              const Icon = chip.icon;
                              const label =
                                chip.id === 'write'
                                  ? ui.write
                                  : chip.id === 'learn'
                                    ? ui.learn
                                    : chip.id === 'code'
                                      ? ui.code
                                      : chip.id === 'life'
                                        ? ui.lifeStuff
                                        : ui.choice;
                              return (
                                <button
                                  key={chip.id}
                                  onClick={() => setOpenChipId(chip.id)}
                                  className="group flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                                >
                                  <span className="w-6 h-6 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center shrink-0">
                                    <Icon className="w-3.5 h-3.5 text-[var(--accent)]" />
                                  </span>
                                  <span>{label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        (() => {
                          const activeChip = HOME_CHIPS.find((c) => c.id === openChipId);
                          if (!activeChip) return null;
                          const ChipIcon = activeChip.icon;
                          return (
                            <div className="mt-5 w-full max-w-[660px] v-panel overflow-hidden">
                              <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)]">
                                <span className="flex items-center gap-2.5">
                                  <span className="w-6 h-6 rounded-md bg-[var(--accent-soft)] flex items-center justify-center">
                                    <ChipIcon className="w-3.5 h-3.5 text-[var(--accent)]" />
                                  </span>
                                  <span className="v-eyebrow text-[var(--text-secondary)]">
                                    {activeChip.label} prompts
                                  </span>
                                </span>
                                <button
                                  onClick={() => setOpenChipId(null)}
                                  className="v-icon-btn !w-7 !h-7"
                                  title="Close suggestions"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                              <div className="p-1.5">
                                {activeChip.suggestions.map((suggestion, idx) => (
                                  <button
                                    key={suggestion}
                                    onClick={() => {
                                      setDraftOverride(suggestion);
                                      setOpenChipId(null);
                                    }}
                                    className="group w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left hover:bg-[var(--bg-hover)] transition-colors"
                                  >
                                    <span className="font-mono text-[10px] text-[var(--text-faint)] w-5 shrink-0">
                                      {String(idx + 1).padStart(2, '0')}
                                    </span>
                                    <span className="flex-1 text-[13px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
                                      {suggestion}
                                    </span>
                                    <ChevronRight className="w-3.5 h-3.5 text-[var(--text-faint)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })()
                      )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                  <div className="relative flex-1 flex flex-col min-h-0">
                    <div
                      ref={scrollRef}
                      onScroll={(e) => {
                        const el = e.currentTarget;
                        const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
                        setShowScrollBottom(dist > 140);
                      }}
                      className={`flex-1 min-w-0 overflow-y-auto overflow-x-hidden ${
                        settings.fontSize === 'sm'
                          ? 'prose-sm'
                          : settings.fontSize === 'lg'
                            ? 'prose-lg'
                            : ''
                      }`}
                    >
                      <MessageList
                        messages={activeConversation.messages}
                        providers={providers}
                        isStreaming={activeConversationStreaming}
                        streamingMessageId={activeStream?.messageId ?? null}
                        showUsageStats={settings.showUsageStats}
                        activeArtifactId={activeArtifact?.id || null}
                        artifacts={conversationArtifacts}
                        onSelectArtifact={(a) => {
                          artifactDismissedRef.current = false;
                          setActiveArtifact(a);
                        }}
                        onOpenCodeAsArtifact={handleOpenCodeAsArtifact}
                        onRegenerate={(id, pid, model) => void handleRegenerate(id, pid, model)}
                        onSwitchVersion={handleSwitchVersion}
                        onForkFromMessage={handleForkFromMessage}
                        onEditUserMessage={(id, content) => void handleEditUserMessage(id, content)}
                        activeAskRequest={
                          activeAskRequest?.conversationId === activeConversation.id
                            ? activeAskRequest
                            : null
                        }
                        onAnswerAsk={(askId, answer) => {
                          window.vesper.respondAskQuestion(askId, answer);
                          setActiveAskRequest(null);
                        }}
                      />
                    </div>

                    {showScrollBottom && (
                      <button
                        type="button"
                        onClick={() => {
                          scrollRef.current?.scrollTo({
                            top: scrollRef.current.scrollHeight,
                            behavior: 'smooth',
                          });
                        }}
                        className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-8 h-8 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shadow-[var(--shadow-popover)] flex items-center justify-center transition-all"
                        title="Scroll to bottom"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                    <Composer
                      placeholder={ui.replyPlaceholder}
                      ui={ui}
                      externalCommands={externalSlashCommands}
                      draftOverride={draftOverride}
                      onDraftOverrideConsumed={() => setDraftOverride(undefined)}
                      injectedAttachments={pendingAttachments || undefined}
                      onInjectedAttachmentsConsumed={() => setPendingAttachments(null)}
                      coworkMode={coworkMode}
                      onChangeCoworkMode={(cowork) => applyInteractionMode(cowork ? 'cowork' : 'chat')}
                      createArtifactMode={createArtifactMode}
                      onClearCreateArtifactMode={() => setCreateArtifactMode(null)}
                      workspaceMode={workspaceMode}
                      workspaceFolder={settings.workspaceFolder}
                      onPickWorkspaceFolder={() => void handlePickWorkspaceFolder()}
                      projects={projects}
                      activeProjectId={activeConversation.projectId ?? null}
                      onSelectProject={(pid) => {
                        const nextPid = pid === activeConversation.projectId ? null : pid;
                        const updated = {
                          ...activeConversation,
                          projectId: nextPid,
                          updatedAt: Date.now(),
                        };
                        void window.vesper.upsertConversation(updated).then(setConversations);
                        syncConversation(updated);
                      }}
                      onOpenProjects={() => navigateTo('projects', null)}
                      artifacts={conversationArtifacts}
                      onSelectArtifact={(a) => {
                        artifactDismissedRef.current = false;
                        setActiveArtifact(a);
                      }}
                      providers={providers}
                      selectedProviderId={selectedProviderId}
                      selectedModel={selectedModel}
                      onSelectModel={persistModelSelection}
                      styles={styles}
                      selectedStyleId={selectedStyleId}
                      onSelectStyle={persistStyleSelection}
                      effortLevel={effortLevel}
                      onChangeEffortLevel={persistEffortSelection}
                      webSearchEnabled={webSearchEnabled}
                      onToggleWebSearch={() =>
                        setWebSearchEnabled((v) => {
                          const next = !v;
                          void window.vesper.updateSettings({ defaultWebSearchEnabled: next }).then(setSettings);
                          return next;
                        })
                      }
                      screenControlEnabled={screenControlEnabled}
                      onToggleScreenControl={() =>
                        setScreenControlEnabled((v) => {
                          const next = !v;
                          void window.vesper.updateSettings({ defaultScreenControlEnabled: next }).then(setSettings);
                          return next;
                        })
                      }
                      artifactsEnabled={artifactsEnabled}
                      onToggleArtifacts={() =>
                        setArtifactsEnabled((v) => {
                          const next = !v;
                          void window.vesper.updateSettings({ defaultArtifactsEnabled: next }).then(setSettings);
                          return next;
                        })
                      }
                      mcpStates={mcpStates}
                      enabledMcpServers={enabledMcpServers}
                      onToggleMcpServer={(name) =>
                        setEnabledMcpServers((prev) =>
                          prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
                        )
                      }
                      isStreaming={activeConversationStreaming}
                      onSend={(t, a) => void handleSend(t, a)}
                      onAbort={() => {
                        if (activeConversation) abortStreamForConversation(activeConversation.id);
                      }}
                      onOpenSettings={(tab = 'providers') => setSettingsTab(tab)}
                    />
                  </>
                )}
              </div>
            )}

            {activeArtifact && !artifactFullscreen && (
              <div
                onMouseDown={() => {
                  draggingSplitRef.current = true;
                }}
                className="w-1 cursor-col-resize hover:bg-[var(--accent)]/60 transition-colors shrink-0"
                title="Drag to resize Artifacts panel"
              />
            )}

            {activeArtifact ? (
              <div
                style={{ width: artifactFullscreen ? '100%' : `${artifactWidthPct}%` }}
                className="h-full shrink-0 min-w-[340px]"
              >
                <ArtifactPanel
                  artifact={activeArtifact}
                  versions={conversationArtifacts.filter(
                    (a) => a.identifier === activeArtifact.identifier
                  )}
                  onSelectVersion={(v) => setActiveArtifact(v)}
                  isFullscreen={artifactFullscreen}
                  onToggleFullscreen={() => setArtifactFullscreen((v) => !v)}
                  onClose={() => {
                    artifactDismissedRef.current = true;
                    setArtifactFullscreen(false);
                    setActiveArtifact(null);
                  }}
                />
              </div>
            ) : (
              activeNav === 'chat' &&
              workspacePanelOpen && (
                <div className="w-[370px] xl:w-[420px] h-full shrink-0">
                  <WorkspacePanel
                    workspaceFolder={settings.workspaceFolder}
                    mode={workspaceMode === 'code' ? 'code' : 'cowork'}
                    onPickFolder={() => void handlePickWorkspaceFolder()}
                    onInsertPrompt={(p) => setDraftOverride(p)}
                    onClose={() => setWorkspacePanelOpen(false)}
                  />
                </div>
              )
            )}
          </div>
        )}
      </div>

      {menuOpen && (
        <AppMenu
          onNewChat={() => {
            artifactDismissedRef.current = false;
            setDraftProjectId(null);
            setActiveArtifact(null);
            setArtifactFullscreen(false);
            navigateTo('chat', null);
          }}
          onNewProject={() => navigateTo('projects', null)}
          onOpenFile={() => {
            void window.vesper
              .pickFiles()
              .then((files) => {
                if (!files.length) return;
                if (activeNav !== 'chat') {
                  hydrateConversationSelection(null);
                  navigateTo('chat', activeConversationId);
                }
                setPendingAttachments((prev) => [...(prev || []), ...files]);
              })
              .catch((err) => console.error('Failed to open files:', err));
          }}
          onOpenFolder={() => void handlePickWorkspaceFolder()}
          onOpenSettings={() => setSettingsTab('account')}
          onCloseChat={() => {
            artifactDismissedRef.current = false;
            setArtifactFullscreen(false);
            setActiveArtifact(null);
            navigateTo('chat', null);
          }}
          onCloseWindow={() => window.vesper.windowControl('close')}
          onExit={() => window.vesper.windowControl('quit')}
          onToggleSidebar={() => setSidebarCollapsed((v) => !v)}
          onGoBack={goBack}
          onGoForward={goForward}
          onNavigate={(nav) => navigateTo(nav, nav === 'chat' ? activeConversationId : null)}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenHelp={() => setHelpOpen(true)}
          onClose={() => setMenuOpen(false)}
        />
      )}

      {searchOpen && (
        <SearchModal
          conversations={conversations}
          projects={projects}
          tasks={tasks}
          onSelectConversation={(id) => {
            hydrateConversationSelection(conversations.find((c) => c.id === id));
            navigateTo('chat', id);
          }}
          onSelectArtifact={(convId, artifact) => {
            hydrateConversationSelection(conversations.find((c) => c.id === convId));
            navigateTo('chat', convId);
            setActiveArtifact(artifact);
          }}
          onSelectProject={() => navigateTo('projects', null)}
          onSelectTask={(t) => void handleRunTaskNow(t)}
          onNewChat={() => {
            artifactDismissedRef.current = false;
            setActiveArtifact(null);
            setArtifactFullscreen(false);
            navigateTo('chat', null);
          }}
          onOpenSettings={(tab) => setSettingsTab(tab)}
          onClose={() => setSearchOpen(false)}
        />
      )}

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            className="v-panel w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2.5">
                <VesperMark size={20} boxed />
                <div>
                  <div className="v-eyebrow v-eyebrow-xs mb-1">Reference</div>
                  <h3 className="font-display text-[15px] font-semibold text-[var(--text-primary)] leading-none">
                    Shortcuts &amp; Help
                  </h3>
                </div>
              </div>
              <button
                onClick={() => setHelpOpen(false)}
                className="v-icon-btn"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-0.5 text-[13px]">
              {[
                ['New chat', 'Ctrl + N'],
                ['Search / Command Palette', 'Ctrl + K'],
                ['Quick Entry spotlight', settings.quickEntryShortcut || 'Alt + Space'],
                ['Settings & BYOK keys', 'Ctrl + ,'],
                ['Toggle sidebar', 'Ctrl + Shift + B'],
                ['Bold / Italic / Code / Strike', 'Ctrl + B / I / E / Shift+X'],
              ].map(([label, key]) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-4 py-2 border-b border-[var(--border-subtle)] last:border-0"
                >
                  <span className="text-[var(--text-secondary)]">{label}</span>
                  <span className="v-kbd">{key}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {languageModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
          onClick={() => setLanguageModalOpen(false)}
        >
          <div
            className="v-panel w-full max-w-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
              <div>
                <div className="v-eyebrow v-eyebrow-xs mb-1.5">Preferences</div>
                <h3 className="font-display text-[18px] font-semibold text-[var(--text-primary)] leading-none">
                  Choose your language
                </h3>
              </div>
              <button
                onClick={() => setLanguageModalOpen(false)}
                className="v-icon-btn"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-4 space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={langSearch}
                  onChange={(e) => setLangSearch(e.target.value)}
                  placeholder="Search languages"
                  autoFocus
                  className="v-input !pl-10 !py-2.5 !text-[13.5px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 max-h-80 overflow-y-auto pr-1">
                {SUPPORTED_LANGUAGES.filter(
                  (l) =>
                    !langSearch.trim() ||
                    l.name.toLowerCase().includes(langSearch.toLowerCase()) ||
                    l.nativeName.toLowerCase().includes(langSearch.toLowerCase())
                ).map((lang) => {
                  const selected = (settings.language || 'English') === lang.name;
                  return (
                    <button
                      key={lang.name}
                      onClick={() => {
                        void window.vesper.updateSettings({ language: lang.name }).then(setSettings);
                        setLanguageModalOpen(false);
                      }}
                      className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40'
                          : 'border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] hover:border-[var(--border-default)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium truncate text-[var(--text-primary)]">
                          {lang.nativeName}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {lang.name}
                        </div>
                      </div>
                      {selected && <Check className="w-4 h-4 text-[var(--accent)] shrink-0 ml-2" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {settingsTab && (
        <SettingsModal
          initialTab={settingsTab}
          settings={settings}
          cloudUser={cloudUser}
          syncStatus={syncStatus}
          onSyncNow={async () => {
            if (cloudUser) await syncAllWithCloud(cloudUser.uid, cloudUser.providerId);
          }}
          onOpenAuthGate={() => {
            setSettingsTab(null);
            setShowAuthGate(true);
          }}
          onSignOutCloud={async () => {
            setSettingsTab(null);
            await handleSignOutCloud();
          }}
          providers={providers}
          memories={memories}
          conversations={conversations}
          mcpConfigs={mcpConfigs}
          mcpStates={mcpStates}
          encryptionAvailable={encryptionAvailable}
          onUpdateSettings={(partial) =>
            void window.vesper.updateSettings(partial).then((next) => {
              setSettings(next);
              if (cloudUser && next.cloudSyncEnabled) {
                void window.vesper.syncGitHubGist().catch(() => undefined);
              }
            })
          }
          onSetProviderKey={async (id, key) => {
            const next = await window.vesper.setProviderKey(id, key);
            setProviders(next);
            if (cloudUser && settings.cloudSyncEnabled && settings.syncApiKeys !== false) {
              void syncAllWithCloud(cloudUser.uid, cloudUser.providerId);
            }
          }}
          onUpdateProvider={async (id, updates) => {
            const next = await window.vesper.updateProvider(id, updates);
            setProviders(next);
            if (cloudUser && settings.cloudSyncEnabled && settings.syncApiKeys !== false) {
              void syncAllWithCloud(cloudUser.uid, cloudUser.providerId);
            }
          }}
          onFetchModels={async (id) => {
            await window.vesper.fetchProviderModels(id);
            const boot = await window.vesper.bootstrap();
            setProviders(boot.providers);
            if (cloudUser && settings.cloudSyncEnabled && settings.syncApiKeys !== false) {
              void syncAllWithCloud(cloudUser.uid, cloudUser.providerId);
            }
          }}
          onAddCustomProvider={async (payload) => {
            const next = await window.vesper.addCustomProvider(payload);
            setProviders(next);
            if (cloudUser && settings.cloudSyncEnabled && settings.syncApiKeys !== false) {
              void syncAllWithCloud(cloudUser.uid, cloudUser.providerId);
            }
          }}
          onDeleteCustomProvider={async (id) => {
            const next = await window.vesper.deleteCustomProvider(id);
            setProviders(next);
            if (cloudUser && settings.cloudSyncEnabled && settings.syncApiKeys !== false) {
              void syncAllWithCloud(cloudUser.uid, cloudUser.providerId);
            }
          }}
          onUpsertMemory={async (mem) => {
            const next = await window.vesper.upsertMemory(mem);
            setMemories(next);
          }}
          onDeleteMemory={async (id) => {
            const next = await window.vesper.deleteMemory(id);
            setMemories(next);
          }}
          onClearAllConversations={async () => {
            const next = await window.vesper.clearAllConversations();
            setConversations(next);
            setActiveConversationId(null);
            setActiveArtifact(null);
          }}
          onPickWorkspaceFolder={handlePickWorkspaceFolder}
          onSaveMcpConfigs={async (configs) => {
            const next = await window.vesper.setMcpConfigs(configs);
            setMcpConfigs(next);
            setEnabledMcpServers(next.filter((c) => c.enabled).map((c) => c.name));
          }}
          onConnectMcp={async (name) => {
            await window.vesper.connectMcpServer(name);
          }}
          onDisconnectMcp={async (name) => {
            await window.vesper.disconnectMcpServer(name);
          }}
          onCheckForUpdate={checkForUpdates}
          onInstallAppUpdate={installAppUpdate}
          onImportClaudeMcp={async () => {
            const res = await window.vesper.importClaudeMcp();
            setMcpConfigs(res.configs);
            return { imported: res.imported, sourcePath: res.sourcePath };
          }}
          onClose={() => setSettingsTab(null)}
        />
      )}

      {availableUpdate && (
        <div className="v-popover fixed bottom-4 right-4 z-50 flex items-center gap-3 px-4 py-2.5 text-[12.5px]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
          <span className="text-[var(--text-primary)] font-medium">
            Vesper v{availableUpdate.latestVersion} is available
          </span>
          {availableUpdate.downloadUrl && (
            <button
              type="button"
              disabled={availableUpdate.installing}
              onClick={() => {
                if (!availableUpdate.downloadUrl) return;
                void installAppUpdate(availableUpdate.downloadUrl);
              }}
              className="v-btn v-btn-primary"
            >
              {availableUpdate.installing ? 'Downloading…' : 'Update'}
            </button>
          )}
          {!availableUpdate.downloadUrl && availableUpdate.releaseUrl && (
            <button
              type="button"
              onClick={() => void window.vesper.openExternal(availableUpdate.releaseUrl!)}
              className="v-btn v-btn-primary"
            >
              Open release
            </button>
          )}
          <button
            type="button"
            onClick={() => setAvailableUpdate(null)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5"
            title="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {approvalQueue.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="v-panel w-full max-w-md overflow-hidden">
            <div className="flex items-start gap-3 px-5 pt-5 pb-4">
              <div className="w-9 h-9 rounded-lg bg-[var(--warning-soft)] border border-[var(--warning)]/25 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4.5 h-4.5 text-[var(--warning)]" />
              </div>
              <div>
                <div className="v-eyebrow v-eyebrow-xs mb-1.5">Action required</div>
                <h3 className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
                  Allow tool execution?
                </h3>
                <p className="text-[12.5px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                  Source <strong className="text-[var(--text-primary)]">{approvalQueue[0].serverName}</strong> wants to run{' '}
                  <code className="font-mono text-[11.5px] px-1 py-0.5 rounded bg-[var(--code-bg)] border border-[var(--border-subtle)]">{approvalQueue[0].toolName}</code>
                </p>
              </div>
            </div>

            <div className="px-5 pb-4">
              <pre className="p-3 rounded-lg bg-[var(--code-bg)] border border-[var(--border-subtle)] text-[11.5px] leading-relaxed font-mono text-[var(--text-secondary)] max-h-44 overflow-auto select-text">
                {JSON.stringify(approvalQueue[0].args, null, 2)}
              </pre>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/60">
              <button
                onClick={() => {
                  const req = approvalQueue[0];
                  window.vesper.respondToolApproval(req.approvalId, 'deny');
                  setApprovalQueue((prev) => prev.slice(1));
                }}
                className="v-btn v-btn-ghost"
              >
                Deny
              </button>
              <button
                onClick={() => {
                  const req = approvalQueue[0];
                  window.vesper.respondToolApproval(req.approvalId, 'always_server');
                  setApprovalQueue((prev) => prev.slice(1));
                }}
                className="v-btn"
              >
                Always Allow
              </button>
              <button
                onClick={() => {
                  const req = approvalQueue[0];
                  window.vesper.respondToolApproval(req.approvalId, 'allow');
                  setApprovalQueue((prev) => prev.slice(1));
                }}
                className="v-btn v-btn-primary"
              >
                Allow Once
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
