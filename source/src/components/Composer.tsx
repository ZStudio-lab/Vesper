import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUp,
  ArrowUpFromLine,
  AtSign,
  AudioLines,
  Bold,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Code,
  Download,
  FileText,
  FolderOpen,
  Ghost,
  Globe,
  HelpCircle,
  Italic,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  Palette,
  Play,
  Plug,
  Plus,
  Search,
  Settings,
  Square,
  Strikethrough,
  Trash2,
  X,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { formatContextWindow, TIER_LABELS } from '../../shared/modelNaming';
import {
  ArtifactItem,
  Attachment,
  CreateArtifactMode,
  McpServerState,
  Project,
  ProviderConfig,
  ProviderId,
  WritingStyle,
} from '../../shared/types';
import { EMOJI_CATALOG, EmojiEntry } from '../utils/emoji';
import { UiStrings } from '../utils/i18n';
import {
  getDefaultDictationLanguage,
  RealtimeDictationSession,
  resamplePcmTo16k,
} from '../utils/realtimeTranscription';

export type EffortLevel = 'low' | 'medium' | 'high' | 'extra' | 'max';

interface ComposerSlashCommand {
  name: string;
  description: string;
  source: string;
  icon: React.ComponentType<{ className?: string }>;
}

const BUILTIN_SLASH_COMMANDS: ComposerSlashCommand[] = [
  {
    name: 'compact',
    description: 'Compact this conversation and save context tokens',
    source: 'Built-in',
    icon: Archive,
  },
  {
    name: 'new',
    description: 'Start a new chat',
    source: 'Built-in',
    icon: Plus,
  },
  {
    name: 'clear',
    description: 'Clear the composer and start a new chat',
    source: 'Built-in',
    icon: Trash2,
  },
  {
    name: 'incognito',
    description: 'Start a temporary incognito chat (not saved)',
    source: 'Built-in',
    icon: Ghost,
  },
  {
    name: 'export',
    description: 'Export this conversation as Markdown',
    source: 'Built-in',
    icon: Download,
  },
  {
    name: 'settings',
    description: 'Open provider and API key settings',
    source: 'Built-in',
    icon: Settings,
  },
  {
    name: 'help',
    description: 'Show keyboard shortcuts and help',
    source: 'Built-in',
    icon: HelpCircle,
  },
];

interface ComposerProps {
  centered?: boolean;
  placeholder?: string;
  ui?: UiStrings;
  externalCommands?: Array<{ name: string; description?: string; source?: string }>;
  draftOverride?: string;
  onDraftOverrideConsumed?: () => void;
  injectedAttachments?: Attachment[];
  onInjectedAttachmentsConsumed?: () => void;
  coworkMode: boolean;
  onChangeCoworkMode: (cowork: boolean) => void;
  createArtifactMode?: CreateArtifactMode | null;
  onClearCreateArtifactMode?: () => void;
  workspaceMode?: 'chat' | 'code';
  workspaceFolder?: string | null;
  onPickWorkspaceFolder?: () => void;
  projects?: Project[];
  activeProjectId?: string | null;
  onSelectProject?: (projectId: string | null) => void;
  onOpenProjects?: () => void;
  artifacts?: ArtifactItem[];
  onSelectArtifact?: (artifact: ArtifactItem) => void;
  providers: ProviderConfig[];
  selectedProviderId: ProviderId;
  selectedModel: string;
  onSelectModel: (providerId: ProviderId, model: string) => void;
  styles: WritingStyle[];
  selectedStyleId: string;
  onSelectStyle: (styleId: string) => void;
  effortLevel: EffortLevel;
  onChangeEffortLevel: (level: EffortLevel) => void;
  webSearchEnabled: boolean;
  onToggleWebSearch: () => void;
  screenControlEnabled?: boolean;
  onToggleScreenControl?: () => void;
  artifactsEnabled: boolean;
  onToggleArtifacts: () => void;
  mcpStates: McpServerState[];
  enabledMcpServers: string[];
  onToggleMcpServer: (name: string) => void;
  isStreaming: boolean;
  onSend: (text: string, attachments: Attachment[]) => void;
  onAbort: () => void;
  onOpenSettings: (tab?: 'providers' | 'mcp') => void;
}

const EFFORT_LABELS: Record<EffortLevel, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  extra: 'Extra',
  max: 'Max',
};

const EMOJI_CATEGORIES: EmojiEntry['category'][] = [
  'Smileys',
  'Gestures',
  'Dev & Tech',
  'Status',
  'Objects',
];

export const Composer: React.FC<ComposerProps> = ({
  centered = false,
  placeholder = 'How can I help you today?',
  ui,
  externalCommands = [],
  draftOverride,
  onDraftOverrideConsumed,
  injectedAttachments,
  onInjectedAttachmentsConsumed,
  coworkMode,
  onChangeCoworkMode,
  createArtifactMode,
  onClearCreateArtifactMode,
  workspaceMode = 'chat',
  workspaceFolder,
  onPickWorkspaceFolder,
  projects = [],
  activeProjectId = null,
  onSelectProject,
  onOpenProjects,
  artifacts = [],
  onSelectArtifact,
  providers,
  selectedProviderId,
  selectedModel,
  onSelectModel,
  styles,
  selectedStyleId,
  onSelectStyle,
  effortLevel,
  onChangeEffortLevel,
  webSearchEnabled,
  onToggleWebSearch,
  screenControlEnabled = false,
  onToggleScreenControl,
  artifactsEnabled,
  onToggleArtifacts,
  mcpStates,
  enabledMcpServers,
  onToggleMcpServer,
  isStreaming,
  onSend,
  onAbort,
  onOpenSettings,
}) => {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusSubmenu, setPlusSubmenu] = useState<'none' | 'artifacts' | 'project' | 'design' | 'plugins'>('none');
  const [modelOpen, setModelOpen] = useState(false);
  const [modelSubmenu, setModelSubmenu] = useState<'none' | 'effort' | 'more'>('none');
  const [modelSearch, setModelSearch] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiCat, setEmojiCat] = useState<EmojiEntry['category']>('Smileys');
  const [emojiSearch, setEmojiSearch] = useState('');
  const [micMenuOpen, setMicMenuOpen] = useState(false);
  const [audioDevices, setAudioDevices] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [selectedMicDeviceId, setSelectedMicDeviceId] = useState<string>(
    () => localStorage.getItem('vesper:micDeviceId') || 'default'
  );
  const [dictationLang, setDictationLang] = useState<string>(() =>
    getDefaultDictationLanguage()
  );
  const [langPickerOpen, setLangPickerOpen] = useState(false);
  const [micPreviewLevel, setMicPreviewLevel] = useState(0);
  const [formatBarOpen, setFormatBarOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechDetected, setSpeechDetected] = useState(false);
  const [micBars, setMicBars] = useState<number[]>([0.2, 0.2, 0.2, 0.2, 0.2]);
  const [transcribing, setTranscribing] = useState(false);
  const [micSeconds, setMicSeconds] = useState(0);
  const [micStatus, setMicStatus] = useState<string | null>(null);
  const [shortcodeQuery, setShortcodeQuery] = useState<{ query: string; start: number; end: number } | null>(null);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);

  const composerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const stopMicRef = useRef<(() => void) | null>(null);
  const cancelMicRef = useRef<(() => void) | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const vadCtxRef = useRef<AudioContext | null>(null);
  const vadIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const micTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoSendVoiceRef = useRef(false);
  const dictationSessionRef = useRef<RealtimeDictationSession | null>(null);
  const basePromptRef = useRef('');
  const lastProgrammaticTextRef = useRef<string | null>(null);
  const autoStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attachmentsRef = useRef<Attachment[]>([]);
  attachmentsRef.current = attachments;
  const voiceStartingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    if (draftOverride !== undefined) {
      setText(draftOverride);
      setSlashDismissed(false);
      onDraftOverrideConsumed?.();
      textareaRef.current?.focus();
    }
  }, [draftOverride, onDraftOverrideConsumed]);

  useEffect(() => {
    if (!injectedAttachments || injectedAttachments.length === 0) return;
    const incoming = injectedAttachments;
    setAttachments((prev) => {
      const existing = new Set(prev.map((a) => a.id));
      return [...prev, ...incoming.filter((a) => !existing.has(a.id))];
    });
    for (const att of incoming) {
      if (att.kind === 'video' && att.processingStatus) {
        void processVideoAttachment(att);
      }
    }
    onInjectedAttachmentsConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [injectedAttachments]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, centered ? 240 : 200)}px`;
  }, [text, centered]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!composerRef.current?.contains(e.target as Node)) {
        setPlusOpen(false);
        setPlusSubmenu('none');
        setModelOpen(false);
        setModelSubmenu('none');
        setEmojiOpen(false);
        setMicMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlusOpen(false);
        setPlusSubmenu('none');
        setModelOpen(false);
        setModelSubmenu('none');
        setEmojiOpen(false);
        setMicMenuOpen(false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        setPlusOpen(false);
        void handlePickFiles();
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const currentProvider = providers.find((p) => p.id === selectedProviderId);
  const currentModelObj = currentProvider?.models.find((m) => m.id === selectedModel);
  const connectedMcp = mcpStates.filter((s) => s.status === 'connected');

  const primaryModels = useMemo(() => {
    const provModels = currentProvider?.models || [];
    if (provModels.length >= 3) return provModels.slice(0, 4);
    const allConfigured = providers
      .filter((p) => p.enabled && p.hasKey)
      .flatMap((p) => p.models);
    return (allConfigured.length ? allConfigured : provModels).slice(0, 4);
  }, [currentProvider, providers]);

  const filteredProviders = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return providers
      .filter((p) => p.enabled)
      .map((p) => ({
        ...p,
        models: q
          ? p.models.filter(
              (m) =>
                m.name.toLowerCase().includes(q) ||
                (m.shortName || '').toLowerCase().includes(q) ||
                m.id.toLowerCase().includes(q) ||
                p.name.toLowerCase().includes(q)
            )
          : p.models,
      }))
      .filter((p) => p.models.length > 0);
  }, [providers, modelSearch]);

  const filteredEmojis = useMemo(() => {
    const q = emojiSearch.trim().toLowerCase();
    if (q) return EMOJI_CATALOG.filter((e) => e.shortcode.includes(q));
    return EMOJI_CATALOG.filter((e) => e.category === emojiCat);
  }, [emojiCat, emojiSearch]);

  const shortcodeMatches = useMemo(() => {
    if (!shortcodeQuery) return [];
    const q = shortcodeQuery.query.toLowerCase();
    return EMOJI_CATALOG.filter((e) => e.shortcode.includes(q)).slice(0, 6);
  }, [shortcodeQuery]);

  const allSlashCommands = useMemo<ComposerSlashCommand[]>(() => {
    const seen = new Set<string>();
    const out: ComposerSlashCommand[] = [];
    for (const cmd of BUILTIN_SLASH_COMMANDS) {
      seen.add(cmd.name.toLowerCase());
      out.push(cmd);
    }
    for (const ext of externalCommands) {
      const name = String(ext.name || '').replace(/^\//, '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        name,
        description: ext.description || 'Custom slash command',
        source: ext.source || 'Command',
        icon: Plug,
      });
    }
    return out;
  }, [externalCommands]);

  const slashMatch = /^\/([a-zA-Z0-9:_-]*)$/.exec(text);
  const slashQuery = slashMatch ? slashMatch[1].toLowerCase() : null;
  const slashMatches = useMemo(() => {
    if (slashQuery === null) return [];
    const q = slashQuery;
    const matched = allSlashCommands.filter(
      (c) => !q || c.name.toLowerCase().includes(q)
    );
    const starts = matched.filter((c) => c.name.toLowerCase().startsWith(q));
    const contains = matched.filter((c) => !c.name.toLowerCase().startsWith(q));
    return [...starts, ...contains].slice(0, 14);
  }, [slashQuery, allSlashCommands]);
  const slashMenuOpen = slashQuery !== null && !slashDismissed && slashMatches.length > 0;

  useEffect(() => {
    setSlashIndex(0);
  }, [slashQuery]);

  useEffect(() => {
    if (slashIndex >= slashMatches.length) {
      setSlashIndex(Math.max(0, slashMatches.length - 1));
    }
  }, [slashMatches.length, slashIndex]);

  const updateShortcodeAutocomplete = (val: string, cursorPos: number) => {
    const before = val.slice(0, cursorPos);
    const match = /(?:^|\s):([a-z0-9_+-]{2,})$/i.exec(before);
    if (match) {
      const tokenStart = before.lastIndexOf(':');
      setShortcodeQuery({ query: match[1], start: tokenStart, end: cursorPos });
    } else {
      setShortcodeQuery(null);
    }
  };

  const insertAtCursor = (snippet: string, wrapAround?: [string, string]) => {
    const el = textareaRef.current;
    if (!el) {
      setText((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;

    if (wrapAround) {
      const selected = text.slice(start, end);
      const next = text.slice(0, start) + wrapAround[0] + selected + wrapAround[1] + text.slice(end);
      setText(next);
      requestAnimationFrame(() => {
        el.focus();
        const cursor = selected ? end + wrapAround[0].length + wrapAround[1].length : start + wrapAround[0].length;
        el.setSelectionRange(cursor, cursor);
      });
    } else {
      const next = text.slice(0, start) + snippet + text.slice(end);
      setText(next);
      requestAnimationFrame(() => {
        el.focus();
        const cursor = start + snippet.length;
        el.setSelectionRange(cursor, cursor);
      });
    }
  };

  const applySlashCommand = (cmd: { name: string }) => {
    const next = `/${cmd.name} `;
    setText(next);
    setSlashDismissed(false);
    setSlashIndex(0);
    setShortcodeQuery(null);
    if (listening && dictationSessionRef.current) {
      dictationSessionRef.current.rebaseText(next);
      basePromptRef.current = next;
      lastProgrammaticTextRef.current = next;
    }
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, centered ? 240 : 200)}px`;
    });
  };

  const applyShortcodeMatch = (char: string) => {
    if (!shortcodeQuery) return;
    const next = text.slice(0, shortcodeQuery.start) + char + ' ' + text.slice(shortcodeQuery.end);
    setText(next);
    setShortcodeQuery(null);
    textareaRef.current?.focus();
  };

  const extractVideoKeyframes = (srcUrl: string): Promise<{ frames: string[]; durationSec: number }> =>
    new Promise((resolve) => {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.src = srcUrl;

      let settled = false;
      const finish = (frames: string[], durationSec: number) => {
        if (settled) return;
        settled = true;
        video.remove();
        resolve({ frames, durationSec });
      };

      const failTimer = window.setTimeout(() => finish([], 0), 8000);
      video.onerror = () => {
        window.clearTimeout(failTimer);
        finish([], 0);
      };
      video.onloadeddata = async () => {
        window.clearTimeout(failTimer);
        const duration = Number.isFinite(video.duration) ? video.duration : 0;
        const w = Math.min(960, video.videoWidth || 640);
        const h = Math.max(1, Math.round((w / Math.max(1, video.videoWidth || 640)) * (video.videoHeight || 360)));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return finish([], duration);

        const count = duration > 0 ? Math.min(6, Math.max(2, Math.ceil(duration / 4))) : 1;
        const frames: string[] = [];
        for (let i = 0; i < count; i++) {
          const targetT = duration > 0 ? Math.min(duration - 0.05, (duration * (i + 0.5)) / count) : 0;
          if (Math.abs(video.currentTime - targetT) > 0.05) {
            await new Promise<void>((resSeek) => {
              const t = window.setTimeout(() => {
                video.removeEventListener('seeked', onSeeked);
                resSeek();
              }, 1500);
              const onSeeked = () => {
                window.clearTimeout(t);
                video.removeEventListener('seeked', onSeeked);
                resSeek();
              };
              video.addEventListener('seeked', onSeeked);
              video.currentTime = Math.max(0, targetT);
            });
          }
          ctx.drawImage(video, 0, 0, w, h);
          frames.push(canvas.toDataURL('image/jpeg', 0.78));
        }
        finish(frames, duration);
      };
    });

  const processVideoAttachment = async (att: Attachment, blobFile?: File) => {
    try {
      let sampled: { frames: string[]; durationSec: number; sampledFrames?: number } = {
        frames: [],
        durationSec: 0,
      };
      if (att.filePath) {
        try {
          sampled = await window.vesper.extractVideoFrames(att.filePath);
        } catch {
          sampled = { frames: [], durationSec: 0 };
        }
      }
      if (!sampled.frames?.length && (blobFile || att.dataUrl)) {
        const objUrl = blobFile ? URL.createObjectURL(blobFile) : att.dataUrl!;
        try {
          sampled = await extractVideoKeyframes(objUrl);
        } finally {
          if (blobFile) URL.revokeObjectURL(objUrl);
        }
      }
      let nativeDataUrl = att.dataUrl || sampled.frames?.[0];
      if (blobFile && blobFile.size <= 16 * 1024 * 1024) {
        try {
          nativeDataUrl = await new Promise<string>((res, rej) => {
            const reader = new FileReader();
            reader.onload = () => res(String(reader.result));
            reader.onerror = () => rej(reader.error || new Error('Failed to read video'));
            reader.readAsDataURL(blobFile);
          });
        } catch {
          // Keep extracted frame as fallback
        }
      }
      setAttachments((prev) =>
        prev.map((x) =>
          x.id === att.id
            ? {
                ...x,
                frames: sampled.frames || [],
                sampledFrames: sampled.sampledFrames,
                durationSec: sampled.durationSec || x.durationSec,
                dataUrl: nativeDataUrl || x.dataUrl,
                processingStatus: undefined,
              }
            : x
        )
      );
    } catch (err) {
      console.error('Video processing failed:', err);
      setAttachments((prev) =>
        prev.map((x) => (x.id === att.id ? { ...x, processingStatus: undefined } : x))
      );
    }
  };

  const handlePickFiles = async () => {
    try {
      const picked = await window.vesper.pickFiles();
      if (!picked.length) return;
      setAttachments((prev) => [...prev, ...picked]);
      for (const att of picked) {
        if (att.kind === 'video' && att.processingStatus) {
          void processVideoAttachment(att);
        }
      }
    } catch (err) {
      console.error('Failed to pick files:', err);
    }
  };

  const handleCaptureScreen = async () => {
    try {
      const shot = await window.vesper.captureScreen();
      if (shot) setAttachments((prev) => [...prev, shot]);
    } catch (err) {
      console.error('Failed to capture screen:', err);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    for (const file of files) {
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => {
          setAttachments((prev) => [
            ...prev,
            {
              id: uuidv4(),
              name: file.name,
              mimeType: file.type,
              size: file.size,
              kind: 'image',
              dataUrl: String(reader.result),
            },
          ]);
        };
        reader.onerror = () => console.error('Failed to read dropped image:', file.name);
        reader.readAsDataURL(file);
      } else if (file.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi)$/i.test(file.name)) {
        const nativePath = (file as File & { path?: string }).path;
        const tempAtt: Attachment = {
          id: uuidv4(),
          name: file.name,
          mimeType: file.type || 'video/mp4',
          size: file.size,
          kind: 'video',
          filePath: nativePath,
          processingStatus: 'Processing…',
        };
        setAttachments((prev) => [...prev, tempAtt]);
        void processVideoAttachment(tempAtt, file);
      } else {
        try {
          const textContent = await file.text();
          setAttachments((prev) => [
            ...prev,
            {
              id: uuidv4(),
              name: file.name,
              mimeType: file.type || 'text/plain',
              size: file.size,
              kind: 'text',
              textContent: textContent.slice(0, 200_000),
            },
          ]);
        } catch (err) {
          console.error('Failed to read dropped file:', err);
        }
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items || []);
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (!file) continue;
        e.preventDefault();
        const reader = new FileReader();
        reader.onload = () => {
          setAttachments((prev) => [
            ...prev,
            {
              id: uuidv4(),
              name: `pasted-image-${Date.now()}.png`,
              mimeType: file.type,
              size: file.size,
              kind: 'image',
              dataUrl: String(reader.result),
            },
          ]);
        };
        reader.onerror = () => console.error('Failed to read pasted image:', file.name);
        reader.readAsDataURL(file);
      }
    }
  };

  const refreshAudioDevices = async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({
          deviceId: d.deviceId || `mic-${i}`,
          label: d.label || `Microphone ${i + 1}`,
        }));
      setAudioDevices(inputs);
    } catch {
      setAudioDevices([]);
    }
  };

  useEffect(() => {
    if (micMenuOpen) {
      void refreshAudioDevices();
    } else {
      setLangPickerOpen(false);
    }
  }, [micMenuOpen]);

  useEffect(() => {
    if (!micMenuOpen || listening) {
      setMicPreviewLevel(0);
      return;
    }
    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(selectedMicDeviceId && selectedMicDeviceId !== 'default'
              ? { deviceId: { exact: selectedMicDeviceId } }
              : {}),
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        ctx = new AudioContext();
        if (ctx.state === 'suspended') await ctx.resume();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const buf = new Float32Array(analyser.fftSize);
        timer = setInterval(() => {
          analyser.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
          const rms = Math.sqrt(sum / buf.length);
          const pct = Math.min(100, Math.max(4, Math.round(rms * 480)));
          setMicPreviewLevel(pct);
        }, 60);
      } catch {
        setMicPreviewLevel(0);
      }
    })();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      if (ctx) void ctx.close();
      stream?.getTracks().forEach((t) => t.stop());
      setMicPreviewLevel(0);
    };
  }, [micMenuOpen, listening, selectedMicDeviceId]);

  const stopCaptureAudio = () => {
    if (micTimerRef.current) {
      clearInterval(micTimerRef.current);
      micTimerRef.current = null;
    }
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (vadIntervalRef.current) {
      clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (vadCtxRef.current) {
      void vadCtxRef.current.close().catch(() => {});
      vadCtxRef.current = null;
    }
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    setSpeechDetected(false);
    setMicBars([0.2, 0.2, 0.2, 0.2, 0.2]);
  };

  const cleanupMicStream = () => {
    stopCaptureAudio();
    stopMicRef.current = null;
    cancelMicRef.current = null;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      dictationSessionRef.current?.cancel();
      dictationSessionRef.current = null;
      cleanupMicStream();
    };
  }, []);

  const handleDictationInputChange = (val: string, cursorPos: number) => {
    if (listening && dictationSessionRef.current && val !== lastProgrammaticTextRef.current) {
      // User typed while dictating: keep their edits and continue appending after them.
      dictationSessionRef.current.rebaseText(val);
      basePromptRef.current = val;
      lastProgrammaticTextRef.current = val;
    }
    setSlashDismissed(false);
    setText(val);
    updateShortcodeAutocomplete(val, cursorPos);
  };

  const toggleVoiceInput = async (autoSend = false) => {
    if (listening && stopMicRef.current) {
      stopMicRef.current();
      return;
    }
    if (transcribing || voiceStartingRef.current) return;

    voiceStartingRef.current = true;
    setMicStatus(null);
    autoSendVoiceRef.current = autoSend;
    const basePrompt = text;
    basePromptRef.current = basePrompt;
    lastProgrammaticTextRef.current = text;

    try {
      void window.vesper.prepareDictation?.().catch(() => {});
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(selectedMicDeviceId && selectedMicDeviceId !== 'default'
            ? { deviceId: { exact: selectedMicDeviceId } }
            : {}),
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        return;
      }

      // Real-time dictation: capture PCM -> resample to 16 kHz -> live session
      const vadCtx = new AudioContext();
      if (vadCtx.state === 'suspended') await vadCtx.resume();
      if (!mountedRef.current) {
        void vadCtx.close().catch(() => {});
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        return;
      }
      vadCtxRef.current = vadCtx;
      const source = vadCtx.createMediaStreamSource(stream);
      const analyser = vadCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.25;
      source.connect(analyser);

      let stopped = false;
      const startedAt = Date.now();
      let session: RealtimeDictationSession | null = null;

      const finalizeRecording = () => {
        if (stopped) return;
        stopped = true;
        stopCaptureAudio();
        setListening(false);
        setMicSeconds(0);
        const activeSession = dictationSessionRef.current;
        dictationSessionRef.current = null;
        stopMicRef.current = null;
        cancelMicRef.current = null;
        if (!activeSession) return;

        setTranscribing(true);
        void (async () => {
          try {
            const result = await activeSession.finish();
            if (result.error) {
              setMicStatus(result.error);
              setTimeout(() => setMicStatus(null), 4500);
              return;
            }
            if (!result.spokenText.trim()) {
              setMicStatus('No speech detected — try speaking closer to the mic.');
              setTimeout(() => setMicStatus(null), 3500);
              return;
            }
            if (autoSendVoiceRef.current) {
              onSend(result.text, attachmentsRef.current);
              lastProgrammaticTextRef.current = '';
              setText('');
              setAttachments([]);
            } else {
              lastProgrammaticTextRef.current = result.text;
              setText(result.text);
              textareaRef.current?.focus();
            }
          } catch (err) {
            setMicStatus(err instanceof Error ? err.message : 'Voice transcription failed.');
            setTimeout(() => setMicStatus(null), 4000);
          } finally {
            setTranscribing(false);
          }
        })();
      };

      session = new RealtimeDictationSession({
        language: dictationLang,
        baseText: basePrompt,
        transcribe: (wavBase64, lang, isFinal) =>
          window.vesper.transcribeAudio(wavBase64, lang, isFinal),
        onText: (fullText) => {
          lastProgrammaticTextRef.current = fullText;
          setText(fullText);
        },
        onSpeechChange: (speaking) => {
          setSpeechDetected(speaking);
          if (speaking) {
            if (autoStopTimerRef.current) {
              clearTimeout(autoStopTimerRef.current);
              autoStopTimerRef.current = null;
            }
          } else if (autoSendVoiceRef.current && session?.hasHeardSpeech() && !stopped) {
            // Hands-free voice mode: send once the speaker has paused.
            if (autoStopTimerRef.current) clearTimeout(autoStopTimerRef.current);
            autoStopTimerRef.current = setTimeout(() => {
              autoStopTimerRef.current = null;
              if (!stopped && dictationSessionRef.current === session) finalizeRecording();
            }, 1550);
          }
        },
        onError: (message) => {
          setMicStatus(message);
          setTimeout(() => setMicStatus((cur) => (cur === message ? null : cur)), 4000);
        },
      });
      dictationSessionRef.current = session;

      const processor = vadCtx.createScriptProcessor(4096, 1, 1);
      const silentGain = vadCtx.createGain();
      silentGain.gain.value = 0;
      processor.onaudioprocess = (ev) => {
        if (stopped || !session) return;
        const ch = ev.inputBuffer.getChannelData(0);
        session.pushAudio(resamplePcmTo16k(ch, vadCtx.sampleRate));
      };
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(vadCtx.destination);
      processorRef.current = processor;

      const freqBins = new Uint8Array(analyser.frequencyBinCount);
      vadIntervalRef.current = setInterval(() => {
        if (stopped) return;
        analyser.getByteFrequencyData(freqBins);
        // Map 5 speech frequency bands (150Hz - 3.5kHz range) to live meter bars
        const bands = [2, 6, 12, 20, 32].map((bin) => {
          const val = (freqBins[bin] || 0) / 255;
          return Math.max(0.18, Math.min(1, val * 1.45));
        });
        setMicBars(bands);

        // Stop and report if nobody speaks at all for 7 seconds.
        if (session && !session.hasHeardSpeech() && Date.now() - startedAt > 7000) {
          finalizeRecording();
        }
      }, 80);

      stopMicRef.current = () => finalizeRecording();
      cancelMicRef.current = () => {
        if (stopped) return;
        stopped = true;
        session?.cancel();
        dictationSessionRef.current = null;
        stopMicRef.current = null;
        cancelMicRef.current = null;
        stopCaptureAudio();
        setListening(false);
        setMicSeconds(0);
        lastProgrammaticTextRef.current = basePromptRef.current;
        setText(basePromptRef.current);
      };

      setListening(true);
      setMicSeconds(0);
      micTimerRef.current = setInterval(() => {
        setMicSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      dictationSessionRef.current?.cancel();
      dictationSessionRef.current = null;
      cleanupMicStream();
      setListening(false);
      setMicStatus(
        err instanceof Error && /permission|denied|notfound/i.test(err.message)
          ? 'Microphone access denied or no mic detected.'
          : 'Could not access microphone.'
      );
      setTimeout(() => setMicStatus(null), 4000);
    } finally {
      voiceStartingRef.current = false;
    }
  };

  const hasProcessingAttachment = attachments.some((a) => Boolean(a.processingStatus));

  const handleSubmit = () => {
    if (isStreaming) {
      onAbort();
      return;
    }
    if (transcribing) return;
    if (listening && stopMicRef.current) {
      // Enter / Send while dictating: finish the live transcript, then send it.
      autoSendVoiceRef.current = true;
      stopMicRef.current();
      return;
    }
    if (hasProcessingAttachment) return;
    if (!text.trim() && attachments.length === 0) {
      void toggleVoiceInput(true);
      return;
    }
    onSend(text, attachments);
    setText('');
    setAttachments([]);
    setShortcodeQuery(null);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  // Shared "+" button + Claude-style popup menu (Image 2 exact match)
  const renderPlusMenu = () => (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setPlusOpen((v) => !v);
          setPlusSubmenu('none');
          setModelOpen(false);
          setEmojiOpen(false);
          setMicMenuOpen(false);
        }}
        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
          plusOpen
            ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
        title="Add content, project, design system, plugins & web search"
      >
        <Plus className="w-4.5 h-4.5" />
      </button>

      {plusOpen && (
        <div className="absolute left-0 bottom-full mb-2.5 z-50 w-[230px] rounded-xl border border-[var(--border-strong)]/70 bg-[var(--bg-elevated)] shadow-[0_14px_40px_rgba(0,0,0,0.48)] p-1.5 select-none">
          {/* 1. Upload Ctrl+U */}
          <button
            type="button"
            onMouseEnter={() => setPlusSubmenu('none')}
            onClick={() => {
              setPlusOpen(false);
              setPlusSubmenu('none');
              void handlePickFiles();
            }}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[var(--bg-hover)] text-[13px] text-[var(--text-primary)] text-left transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <ArrowUpFromLine className="w-4 h-4 text-[var(--text-secondary)]" />
              <span>Upload</span>
            </span>
            <span className="text-[11.5px] text-[var(--text-muted)]">Ctrl+U</span>
          </button>

          {/* 2. @ Your artifacts */}
          <div className="relative">
            <button
              type="button"
              onMouseEnter={() => setPlusSubmenu('artifacts')}
              onClick={() => setPlusSubmenu((s) => (s === 'artifacts' ? 'none' : 'artifacts'))}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] text-[var(--text-primary)] text-left transition-colors ${
                plusSubmenu === 'artifacts' ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <AtSign className="w-4 h-4 text-[var(--text-secondary)]" />
                <span>Your artifacts</span>
              </span>
              {artifacts.length > 0 && (
                <span className="text-[11px] text-[var(--text-muted)]">{artifacts.length}</span>
              )}
            </button>

            {plusSubmenu === 'artifacts' && (
              <div className="absolute left-full ml-1.5 bottom-0 w-60 rounded-xl border border-[var(--border-strong)]/70 bg-[var(--bg-elevated)] shadow-2xl p-1.5 space-y-1">
                <button
                  type="button"
                  onClick={onToggleArtifacts}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-primary)]"
                >
                  <span className="flex items-center gap-2">
                    <Layers className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                    <span>Enable Artifacts</span>
                  </span>
                  {artifactsEnabled && <Check className="w-3.5 h-3.5 text-[#3B82F6]" />}
                </button>
                <div className="border-t border-[var(--border-subtle)]/70 my-1" />
                {artifacts.length === 0 ? (
                  <div className="px-2.5 py-2 text-[11.5px] text-[var(--text-muted)]">
                    No artifacts in this chat yet.
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-0.5">
                    {artifacts.map((art) => (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() => {
                          onSelectArtifact?.(art);
                          insertAtCursor(`@${art.title} `);
                          setPlusOpen(false);
                          setPlusSubmenu('none');
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-primary)] text-left"
                      >
                        <span className="truncate">{art.title}</span>
                        <span className="text-[10.5px] text-[var(--text-muted)] shrink-0">
                          {art.language || art.type}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3. Add to project > */}
          <div className="relative">
            <button
              type="button"
              onMouseEnter={() => setPlusSubmenu('project')}
              onClick={() => setPlusSubmenu((s) => (s === 'project' ? 'none' : 'project'))}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] text-[var(--text-primary)] text-left transition-colors ${
                plusSubmenu === 'project' ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Archive className="w-4 h-4 text-[var(--text-secondary)]" />
                <span>Add to project</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            </button>

            {plusSubmenu === 'project' && (
              <div className="absolute left-full ml-1.5 bottom-0 w-56 rounded-xl border border-[var(--border-strong)]/70 bg-[var(--bg-elevated)] shadow-2xl p-1.5 space-y-0.5">
                {projects.length === 0 ? (
                  <div className="px-2.5 py-1.5 text-[11.5px] text-[var(--text-muted)]">
                    No projects created yet
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-0.5">
                    {projects.map((p) => {
                      const active = activeProjectId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            onSelectProject?.(p.id);
                            setPlusOpen(false);
                            setPlusSubmenu('none');
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-primary)] text-left"
                        >
                          <span className="truncate">{p.name}</span>
                          {active && <Check className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {(onPickWorkspaceFolder || onOpenProjects) && (
                  <div className="border-t border-[var(--border-subtle)]/70 my-1 pt-1 space-y-0.5">
                    {onPickWorkspaceFolder && (
                      <button
                        type="button"
                        onClick={() => {
                          setPlusOpen(false);
                          setPlusSubmenu('none');
                          onPickWorkspaceFolder();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[12px] text-[var(--text-secondary)] text-left"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                        <span className="truncate">
                          {workspaceFolder
                            ? workspaceFolder.split(/[/\\]/).pop()
                            : 'Workspace folder...'}
                        </span>
                      </button>
                    )}
                    {onOpenProjects && (
                      <button
                        type="button"
                        onClick={() => {
                          setPlusOpen(false);
                          setPlusSubmenu('none');
                          onOpenProjects();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[12px] text-[var(--text-secondary)] text-left"
                      >
                        <span>Manage projects...</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="my-1 border-t border-[var(--border-subtle)]/70" />

          {/* 4. Design system > (Styles, formatting, screenshot) */}
          <div className="relative">
            <button
              type="button"
              onMouseEnter={() => setPlusSubmenu('design')}
              onClick={() => setPlusSubmenu((s) => (s === 'design' ? 'none' : 'design'))}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] text-[var(--text-primary)] text-left transition-colors ${
                plusSubmenu === 'design' ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Palette className="w-4 h-4 text-[var(--text-secondary)]" />
                <span>Design system</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            </button>

            {plusSubmenu === 'design' && (
              <div className="absolute left-full ml-1.5 bottom-0 w-56 rounded-xl border border-[var(--border-strong)]/70 bg-[var(--bg-elevated)] shadow-2xl p-1.5 space-y-0.5">
                <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Response Style
                </div>
                {styles.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      onSelectStyle(s.id);
                      setPlusOpen(false);
                      setPlusSubmenu('none');
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-primary)] text-left"
                  >
                    <span>{s.name}</span>
                    {s.id === selectedStyleId && <Check className="w-3.5 h-3.5 text-[#3B82F6]" />}
                  </button>
                ))}
                <div className="border-t border-[var(--border-subtle)]/70 my-1 pt-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFormatBarOpen((v) => !v);
                      setPlusOpen(false);
                      setPlusSubmenu('none');
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-primary)]"
                  >
                    <span className="flex items-center gap-2">
                      <Bold className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                      <span>Formatting bar</span>
                    </span>
                    {formatBarOpen && <Check className="w-3.5 h-3.5 text-[#3B82F6]" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlusOpen(false);
                      setPlusSubmenu('none');
                      void handleCaptureScreen();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-primary)] text-left"
                  >
                    <Camera className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                    <span>Capture screenshot</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 5. Plugins > */}
          <div className="relative">
            <button
              type="button"
              onMouseEnter={() => setPlusSubmenu('plugins')}
              onClick={() => setPlusSubmenu((s) => (s === 'plugins' ? 'none' : 'plugins'))}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] text-[var(--text-primary)] text-left transition-colors ${
                plusSubmenu === 'plugins' ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Plug className="w-4 h-4 text-[var(--text-secondary)]" />
                <span>Plugins</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            </button>

            {plusSubmenu === 'plugins' && (
              <div className="absolute left-full ml-1.5 bottom-0 w-56 rounded-xl border border-[var(--border-strong)]/70 bg-[var(--bg-elevated)] shadow-2xl p-1.5 space-y-0.5">
                {connectedMcp.length === 0 ? (
                  <div className="px-2.5 py-2 text-[11.5px] text-[var(--text-muted)]">
                    No connected MCP plugins
                  </div>
                ) : (
                  connectedMcp.map((srv) => {
                    const enabled = enabledMcpServers.includes(srv.name);
                    return (
                      <button
                        key={srv.name}
                        type="button"
                        onClick={() => onToggleMcpServer(srv.name)}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-primary)] text-left"
                      >
                        <span className="truncate">{srv.name}</span>
                        {enabled && <Check className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />}
                      </button>
                    );
                  })
                )}
                <div className="border-t border-[var(--border-subtle)]/70 my-1 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPlusOpen(false);
                      setPlusSubmenu('none');
                      onOpenSettings('mcp');
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[12px] text-[var(--accent)] font-medium text-left"
                  >
                    <span>Manage plugins...</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="my-1 border-t border-[var(--border-subtle)]/70" />

          {/* 6. Web search with blue checkmark */}
          <button
            type="button"
            onMouseEnter={() => setPlusSubmenu('none')}
            onClick={() => onToggleWebSearch()}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[var(--bg-hover)] text-[13px] text-[var(--text-primary)] text-left transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 text-[var(--text-secondary)]" />
              <span>Web search</span>
            </span>
            {webSearchEnabled && <Check className="w-4 h-4 text-[#3B82F6]" />}
          </button>

          {/* 7. Screen Control (Computer Use) */}
          {onToggleScreenControl && (
            <button
              type="button"
              onMouseEnter={() => setPlusSubmenu('none')}
              onClick={() => onToggleScreenControl()}
              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[var(--bg-hover)] text-[13px] text-[var(--text-primary)] text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Monitor className="w-4 h-4 text-[var(--text-secondary)]" />
                <span>Screen control</span>
              </span>
              {screenControlEnabled && <Check className="w-4 h-4 text-[#3B82F6]" />}
            </button>
          )}
        </div>
      )}
    </div>
  );

  // Shared Model + Effort selector (inside centered card OR bottom-right footer in active chat)
  const renderModelSelector = (compactFooter = false) => (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setModelOpen((v) => !v);
          setModelSubmenu('none');
          setPlusOpen(false);
          setEmojiOpen(false);
          setMicMenuOpen(false);
        }}
        className={
          compactFooter
            ? 'flex items-center gap-1.5 px-1.5 py-0.5 rounded-md text-[12px] hover:bg-[var(--bg-hover)] transition-colors'
            : 'flex items-center gap-1.5 px-2 py-1 rounded-lg text-[12.5px] hover:bg-[var(--bg-hover)] transition-colors'
        }
      >
        <span className="font-medium text-[var(--text-primary)] truncate max-w-[150px]">
          {currentModelObj?.shortName || currentModelObj?.name || selectedModel}
        </span>
        <span className="text-[var(--text-muted)]">{EFFORT_LABELS[effortLevel]}</span>
        {!compactFooter && <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />}
      </button>

      {modelOpen && (
        <div className="absolute right-0 bottom-full mb-2.5 z-50 flex items-end gap-2">
          {/* Side Submenu: Effort */}
          {modelSubmenu === 'effort' && (
            <div className="w-64 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl p-2 space-y-1">
              <p className="px-2.5 py-1.5 text-[11.5px] leading-snug text-[var(--text-secondary)]">
                Higher effort means more thorough responses, but takes longer and uses your limits faster.
              </p>
              {(
                [
                  { id: 'low', label: 'Low' },
                  { id: 'medium', label: 'Medium', badge: 'Recommended' },
                  { id: 'high', label: 'High' },
                  { id: 'extra', label: 'Extra' },
                  { id: 'max', label: 'Max', warn: '5× or more usage' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => {
                    onChangeEffortLevel(opt.id);
                    setModelOpen(false);
                    setModelSubmenu('none');
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[13px] hover:bg-[var(--bg-hover)] transition-colors ${
                    effortLevel === opt.id ? 'bg-[var(--bg-surface)]' : ''
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="font-medium text-[var(--text-primary)]">{opt.label}</span>
                    {'badge' in opt && opt.badge && (
                      <span className="px-1.5 py-0.5 rounded-md bg-[var(--bg-hover)] text-[10.5px] text-[var(--text-secondary)]">
                        {opt.badge}
                      </span>
                    )}
                    {'warn' in opt && opt.warn && (
                      <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-400 text-[10.5px]">
                        <AlertTriangle className="w-3 h-3" />
                        {opt.warn}
                      </span>
                    )}
                  </span>
                  {effortLevel === opt.id && <Check className="w-4 h-4 text-[#4B9CFF]" />}
                </button>
              ))}
            </div>
          )}

          {/* Side Submenu: More models */}
          {modelSubmenu === 'more' && (
            <div className="w-80 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl overflow-hidden">
              <div className="p-2 border-b border-[var(--border-subtle)] flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] ml-1" />
                <input
                  autoFocus
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="Search all BYOK models..."
                  className="flex-1 bg-transparent outline-none text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
              </div>
              <div className="max-h-76 overflow-y-auto py-1.5">
                {filteredProviders.map((p) => (
                  <div key={p.id} className="mb-2 last:mb-0">
                    <div className="flex items-center justify-between px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      <span>{p.name}</span>
                      {!p.hasKey && (
                        <button
                          onClick={() => {
                            setModelOpen(false);
                            onOpenSettings('providers');
                          }}
                          className="text-[#4B9CFF] normal-case font-normal hover:underline"
                        >
                          Add key
                        </button>
                      )}
                    </div>
                    {p.models.map((m) => {
                      const selected = p.id === selectedProviderId && m.id === selectedModel;
                      const ctx = formatContextWindow(m.contextWindow);
                      return (
                        <button
                          key={`${p.id}:${m.id}`}
                          onClick={() => {
                            onSelectModel(p.id, m.id);
                            setModelOpen(false);
                            setModelSubmenu('none');
                            setModelSearch('');
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] ${
                            selected ? 'bg-[var(--bg-surface)]' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                                {m.name}
                              </span>
                              {m.tier && (
                                <span className="px-1.5 rounded bg-[var(--bg-surface)] text-[10px] text-[var(--text-muted)]">
                                  {TIER_LABELS[m.tier]}
                                </span>
                              )}
                            </div>
                            {m.tagline && (
                              <div className="text-[11px] text-[var(--text-muted)] truncate">
                                {m.tagline}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {ctx && (
                              <span className="text-[10.5px] font-mono-claude text-[var(--text-muted)]">
                                {ctx}
                              </span>
                            )}
                            {selected && <Check className="w-3.5 h-3.5 text-[#4B9CFF]" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Primary Model Popover */}
          <div className="w-76 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl p-1.5 space-y-0.5">
            {primaryModels.map((m) => {
              const selected = m.providerId === selectedProviderId && m.id === selectedModel;
              const prov = providers.find((p) => p.id === m.providerId);
              return (
                <button
                  key={`${m.providerId}:${m.id}`}
                  onClick={() => {
                    onSelectModel(m.providerId, m.id);
                    setModelOpen(false);
                    setModelSubmenu('none');
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] text-left transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                        {m.shortName || m.name}
                      </span>
                      {!prov?.hasKey && (
                        <span className="px-1.5 py-0.2 rounded bg-[var(--bg-surface)] text-[10px] text-[var(--text-muted)]">
                          No key
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                      {m.tagline || `${prov?.name} model`}
                    </div>
                  </div>
                  {selected && <Check className="w-4 h-4 text-[#4B9CFF] shrink-0" />}
                </button>
              );
            })}

            <div className="my-1 border-t border-[var(--border-subtle)]" />

            <button
              onMouseEnter={() => setModelSubmenu('effort')}
              onClick={() => setModelSubmenu((s) => (s === 'effort' ? 'none' : 'effort'))}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13.5px] hover:bg-[var(--bg-hover)] ${
                modelSubmenu === 'effort' ? 'bg-[var(--bg-hover)]' : ''
              }`}
            >
              <span className="font-medium text-[var(--text-primary)]">{ui?.effort || 'Effort'}</span>
              <span className="flex items-center gap-1 text-[12.5px] text-[var(--text-secondary)]">
                {EFFORT_LABELS[effortLevel]}
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </button>

            <div className="my-1 border-t border-[var(--border-subtle)]" />

            <button
              onMouseEnter={() => setModelSubmenu('more')}
              onClick={() => setModelSubmenu((s) => (s === 'more' ? 'none' : 'more'))}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13.5px] hover:bg-[var(--bg-hover)] ${
                modelSubmenu === 'more' ? 'bg-[var(--bg-hover)]' : ''
              }`}
            >
              <span className="font-medium text-[var(--text-primary)]">{ui?.moreModels || 'More models'}</span>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            </button>

            <div className="px-3 pt-1.5 pb-1 text-[11.5px] text-[var(--text-muted)] border-t border-[var(--border-subtle)]">
              BYOK models run directly on your keys.{' '}
              <button
                onClick={() => {
                  setModelOpen(false);
                  onOpenSettings('providers');
                }}
                className="underline hover:text-[var(--text-primary)]"
              >
                Manage keys
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // Shared Emoji popover
  const renderEmojiPopover = () =>
    emojiOpen && (
      <div className="absolute right-0 bottom-full mb-2.5 z-50 w-72 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl p-2.5 space-y-2">
        <input
          autoFocus
          value={emojiSearch}
          onChange={(e) => setEmojiSearch(e.target.value)}
          placeholder="Search emoji (e.g. rocket, fire)..."
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] outline-none"
        />
        {!emojiSearch && (
          <div className="flex gap-1 overflow-x-auto pb-0.5">
            {EMOJI_CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setEmojiCat(cat)}
                className={`px-2 py-0.5 rounded-md text-[11px] shrink-0 ${
                  emojiCat === cat
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-7 gap-1 max-h-44 overflow-y-auto">
          {filteredEmojis.map((e) => (
            <button
              key={e.shortcode}
              onClick={() => {
                insertAtCursor(e.char);
                setEmojiOpen(false);
                setEmojiSearch('');
              }}
              className="h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[18px]"
              title={`:${e.shortcode}:`}
            >
              {e.char}
            </button>
          ))}
        </div>
      </div>
    );

  // Shared Formatting Toolbar & Attachments
  const renderTopExtras = () => (
    <>
      {formatBarOpen && (
        <div className="flex items-center gap-1 px-3.5 py-1.5 border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
          <button
            onClick={() => insertAtCursor('', ['**', '**'])}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title="Bold (Ctrl+B)"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => insertAtCursor('', ['*', '*'])}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title="Italic (Ctrl+I)"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => insertAtCursor('', ['~~', '~~'])}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title="Strikethrough (Ctrl+Shift+X)"
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => insertAtCursor('', ['`', '`'])}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title="Inline code (Ctrl+E)"
          >
            <Code className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => insertAtCursor('\n```ts\n\n```\n')}
            className="px-2 py-1 rounded-lg hover:bg-[var(--bg-hover)] text-[11.5px] font-mono-claude"
            title="Insert code block"
          >
            {'```'}
          </button>
          <button
            onClick={() => insertAtCursor('$$\n\n$$')}
            className="px-2 py-1 rounded-lg hover:bg-[var(--bg-hover)] text-[11.5px] font-mono-claude"
            title="Insert LaTeX math block"
          >
            ∑ Math
          </button>
          <button
            onClick={() => insertAtCursor('> [!NOTE]\n> ')}
            className="px-2 py-1 rounded-lg hover:bg-[var(--bg-hover)] text-[11.5px]"
            title="Insert callout box"
          >
            Callout
          </button>
        </div>
      )}

      {attachments.length > 0 && (
        <div className="flex flex-wrap items-end gap-2.5 px-4 pt-3.5 pb-1">
          {attachments.map((att) => {
            if (att.kind === 'image' && att.dataUrl) {
              return (
                <div
                  key={att.id}
                  className="relative group w-28 h-28 rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0 shadow-xs"
                  title={att.name}
                >
                  <img
                    src={att.dataUrl}
                    alt={att.name}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/65 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/85"
                    title="Remove image"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            }
            if (att.kind === 'video') {
              const ext = (att.name.split('.').pop() || 'MP4').toUpperCase();
              const dur =
                att.durationSec !== undefined && att.durationSec > 0
                  ? `${Math.floor(att.durationSec / 60)}:${String(Math.round(att.durationSec % 60)).padStart(2, '0')}`
                  : '';
              return (
                <div
                  key={att.id}
                  className="relative group w-32 h-24 rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 flex flex-col justify-between shrink-0 shadow-xs"
                  title={att.name}
                >
                  <div className="flex items-center gap-1.5 pr-5 min-w-0">
                    <span className="shrink-0 px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[9.5px] font-semibold text-[var(--text-secondary)]">
                      {ext}
                    </span>
                    <span className="truncate text-[11.5px] font-medium text-[var(--text-primary)]">
                      {att.name}
                    </span>
                  </div>
                  {att.processingStatus ? (
                    <div className="w-full inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10.5px] font-medium text-[var(--text-secondary)]">
                      <Loader2 className="w-3 h-3 animate-spin text-[var(--accent)] shrink-0" />
                      <span className="truncate">{att.processingStatus}</span>
                    </div>
                  ) : (
                    <div className="w-full inline-flex items-center justify-center px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10.5px] font-medium text-[var(--text-secondary)]">
                      {dur ? `${ext} · ${dur}` : ext}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                    className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/90"
                    title="Remove video"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            }
            return (
              <div
                key={att.id}
                className="relative group w-28 h-28 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 flex flex-col items-center justify-center gap-1.5 shrink-0 shadow-xs"
                title={att.name}
              >
                <FileText className="w-6 h-6 text-[var(--accent)] shrink-0" />
                <span className="w-full text-[11px] text-center text-[var(--text-secondary)] line-clamp-2 break-all leading-tight">
                  {att.name}
                </span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/65 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/85"
                  title="Remove file"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashMenuOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % slashMatches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + slashMatches.length) % slashMatches.length);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault();
        const pick = slashMatches[Math.min(slashIndex, slashMatches.length - 1)];
        if (!pick) return;
        if (e.key === 'Enter' && slashQuery && pick.name.toLowerCase() === slashQuery) {
          // Exact command name typed: run it immediately.
          setSlashDismissed(true);
          handleSubmit();
        } else {
          applySlashCommand(pick);
        }
        return;
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      insertAtCursor('', ['**', '**']);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      insertAtCursor('', ['*', '*']);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      insertAtCursor('', ['`', '`']);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      insertAtCursor('', ['~~', '~~']);
      return;
    }
    if (e.key === 'Tab' && shortcodeMatches.length > 0) {
      e.preventDefault();
      applyShortcodeMatch(shortcodeMatches[0].char);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const hasSendable = Boolean((text.trim() || attachments.length > 0) && !hasProcessingAttachment);

  return (
    <div
      ref={composerRef}
      className={`relative w-full ${
        centered ? 'max-w-[660px] mx-auto' : 'max-w-[780px] mx-auto px-5 pb-3 pt-1'
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      {/* Slash command suggestions when typing "/" */}
      {slashMenuOpen && (
        <div className="absolute left-4 bottom-full mb-2 z-50 w-[min(460px,calc(100%-2rem))] max-h-[320px] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-xl p-1.5">
          <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span className="font-medium">Commands</span>
            <span className="text-[10.5px]">↑↓ navigate · Tab select · Esc dismiss</span>
          </div>
          {slashMatches.map((cmd, idx) => {
            const Icon = cmd.icon;
            const selected = idx === Math.min(slashIndex, slashMatches.length - 1);
            return (
              <button
                key={cmd.name}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setSlashIndex(idx)}
                onClick={() => applySlashCommand(cmd)}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                  selected ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]/60'
                }`}
              >
                <span className="w-6 h-6 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                  <Icon className="w-3.5 h-3.5 text-[var(--accent)]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="text-[13px] font-medium text-[var(--text-primary)]">
                      /{cmd.name}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
                      {cmd.source}
                    </span>
                  </span>
                  <span className="block text-[11.5px] text-[var(--text-muted)] truncate">
                    {cmd.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Live :shortcode emoji autocomplete popup */}
      {shortcodeMatches.length > 0 && (
        <div className="absolute left-4 bottom-full mb-2 z-50 flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-xl p-1.5">
          {shortcodeMatches.map((e) => (
            <button
              key={e.shortcode}
              onClick={() => applyShortcodeMatch(e.char)}
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-[var(--bg-hover)] text-[12.5px]"
            >
              <span className="text-[15px]">{e.char}</span>
              <span className="text-[var(--text-muted)] font-mono-claude">:{e.shortcode}:</span>
            </button>
          ))}
        </div>
      )}

      {/* Voice status pill (when transcribing or error) */}
      {(transcribing || micStatus) && !listening && (
        <div className="mb-2 flex justify-center">
          <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-md text-[12px] text-[var(--text-secondary)]">
            {listening ? (
              <>
                <div className="flex items-center gap-0.5 h-3.5">
                  {micBars.map((level, idx) => (
                    <span
                      key={idx}
                      style={{ height: `${Math.round(level * 14)}px` }}
                      className={`w-0.5 rounded-full transition-all duration-75 ${
                        speechDetected ? 'bg-[var(--accent)]' : 'bg-[var(--text-muted)]'
                      }`}
                    />
                  ))}
                </div>
                <span>
                  {speechDetected ? 'Speech detected' : 'Listening…'} ·{' '}
                  {Math.floor(micSeconds / 60)}:{String(micSeconds % 60).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => void toggleVoiceInput(autoSendVoiceRef.current)}
                  className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                >
                  Stop
                </button>
              </>
            ) : transcribing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                <span>Transcribing speech…</span>
              </>
            ) : (
              <span className="text-amber-400">{micStatus}</span>
            )}
          </div>
        </div>
      )}

      {centered ? (
        /* HOME SCREEN COMPOSER (2-row box) */
        <div
          className={`rounded-2xl border bg-[var(--bg-elevated)] shadow-[0_2px_16px_rgba(0,0,0,0.16)] transition-all ${
            dragOver
              ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]'
              : 'border-[var(--border-subtle)] focus-within:border-[var(--border-strong)]'
          }`}
        >
          {renderTopExtras()}

          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => {
              const val = e.target.value;
              handleDictationInputChange(val, e.target.selectionStart ?? val.length);
            }}
            onPaste={handlePaste}
            onKeyDown={handleTextareaKeyDown}
            rows={2}
            placeholder={
              createArtifactMode === 'docs'
                ? 'What should this document be about?'
                : createArtifactMode === 'slides'
                  ? 'What should this deck be about?'
                  : createArtifactMode === 'sheets'
                    ? 'What should this spreadsheet work out?'
                    : createArtifactMode === 'design'
                      ? 'What should this design show?'
                      : placeholder
            }
            className="w-full px-4 pt-3.5 pb-1.5 bg-transparent outline-none resize-none text-[14.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] select-text"
          />

          <div className="flex items-center justify-between px-3 pb-2.5 pt-1 gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {renderPlusMenu()}

              {/* [ Chat | Cowork ] */}
              <div className="flex items-center rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-0.5 text-[12.5px]">
                <button
                  onClick={() => onChangeCoworkMode(false)}
                  className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                    !coworkMode && workspaceMode !== 'code'
                      ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] shadow-2xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {ui?.chat || 'Chat'}
                </button>
                <button
                  onClick={() => onChangeCoworkMode(!coworkMode)}
                  className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                    coworkMode
                      ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] shadow-2xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                  title="Toggle Cowork mode: workspace tools, web search & reasoning"
                >
                  {ui?.cowork || 'Cowork'}
                </button>
              </div>

              {(coworkMode || workspaceMode === 'code') && onPickWorkspaceFolder && (
                <button
                  onClick={onPickWorkspaceFolder}
                  className="px-2 py-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11.5px] flex items-center gap-1 max-w-[130px]"
                  title={workspaceFolder || 'Select workspace folder'}
                >
                  <FolderOpen className="w-3 h-3 text-[var(--accent)] shrink-0" />
                  <span className="truncate">
                    {workspaceFolder ? workspaceFolder.split(/[/\\]/).pop() : 'Folder'}
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {renderModelSelector(false)}

              <div className="relative flex items-center">
                <button
                  type="button"
                  onClick={() => void toggleVoiceInput(false)}
                  disabled={transcribing}
                  className={`h-7 px-1.5 rounded-lg flex items-center justify-center transition-colors ${
                    listening
                      ? 'bg-red-500/15 text-red-500 animate-pulse'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                  title={listening ? 'Stop dictation' : transcribing ? 'Transcribing...' : 'Voice dictation'}
                >
                  {transcribing ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  ) : listening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMicMenuOpen((v) => !v);
                    setPlusOpen(false);
                    setModelOpen(false);
                  }}
                  className="h-7 w-4 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                  title="Microphone & dictation settings"
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
              </div>

              <button
                onClick={handleSubmit}
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                  isStreaming
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                    : hasSendable
                      ? 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
                title={isStreaming ? 'Stop generating' : 'Send message (Enter)'}
              >
                {isStreaming ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : hasSendable ? (
                  <ArrowUp className="w-4 h-4 stroke-[2.25]" />
                ) : (
                  <AudioLines className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {listening && (
            <div className="flex items-center gap-2 px-3 pb-2.5 pt-0.5">
              {micStatus && (
                <span
                  className="text-[11px] text-amber-400 max-w-[180px] truncate shrink-0"
                  title={micStatus}
                >
                  {micStatus}
                </span>
              )}
              <div className="flex-1 flex items-center justify-center gap-[3px] h-7 overflow-hidden">
                {Array.from({ length: 42 }).map((_, i) => {
                  const band = micBars[i % micBars.length] || 0.2;
                  const h = speechDetected ? Math.max(4, Math.round(band * 22)) : 3;
                  return (
                    <span
                      key={i}
                      style={{ height: `${h}px` }}
                      className="w-[2px] rounded-full bg-[var(--text-secondary)]/75 transition-all duration-75"
                    />
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => cancelMicRef.current?.()}
                className="w-7 h-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
                title="Cancel dictation"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => stopMicRef.current?.()}
                className="w-7 h-7 rounded-lg border border-[#3B82F6]/80 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
                title="Confirm dictation"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="hidden" />

          {createArtifactMode && (
            <div className="flex items-center gap-2 px-3 pb-2.5 pt-0.5 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] font-medium border ${
                  createArtifactMode === 'docs'
                    ? 'bg-[#164A8A]/35 border-[#3B82F6]/40 text-[#93C5FD]'
                    : createArtifactMode === 'slides'
                      ? 'bg-[#6E2D13]/40 border-[#F97316]/40 text-[#FDBA74]'
                      : createArtifactMode === 'sheets'
                        ? 'bg-[#16532B]/40 border-[#22C55E]/40 text-[#86EFAC]'
                        : 'bg-[#422875]/40 border-[#A855F7]/40 text-[#D8B4FE]'
                }`}
              >
                <span>
                  {createArtifactMode === 'docs'
                    ? 'Vesper Docs'
                    : createArtifactMode === 'slides'
                      ? 'Vesper Slides'
                      : createArtifactMode === 'sheets'
                        ? 'Vesper Sheets'
                        : 'Vesper Design'}
                </span>
                <button
                  type="button"
                  onClick={() => onClearCreateArtifactMode?.()}
                  className="hover:text-white ml-0.5"
                  title="Clear mode"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
              {(createArtifactMode === 'slides' || createArtifactMode === 'design') && (
                <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[12px] text-[var(--text-secondary)]">
                  <span>Design system</span>
                </span>
              )}
            </div>
          )}

          {micMenuOpen && (
            <div className="relative">
              <div className="absolute right-3 bottom-full mb-2 z-50 w-72 rounded-2xl border border-[var(--border-strong)]/70 bg-[var(--bg-elevated)] shadow-2xl p-2 space-y-1">
                <div className="flex items-center gap-2.5 px-2.5 py-1.5">
                  <Mic className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                    <div
                      className="h-full bg-[#3B82F6] transition-all duration-100"
                      style={{ width: `${listening ? Math.round((micBars[1] || 0.2) * 100) : micPreviewLevel}%` }}
                    />
                  </div>
                </div>
                <div className="max-h-44 overflow-y-auto space-y-0.5">
                  {(audioDevices.length > 0
                    ? audioDevices
                    : [{ deviceId: 'default', label: 'Default - Microphone' }]
                  ).map((dev) => {
                    const selected = selectedMicDeviceId === dev.deviceId;
                    return (
                      <button
                        key={dev.deviceId}
                        type="button"
                        onClick={() => {
                          setSelectedMicDeviceId(dev.deviceId);
                          localStorage.setItem('vesper:micDeviceId', dev.deviceId);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[12.5px] text-left transition-colors ${
                          selected
                            ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
                            : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60'
                        }`}
                      >
                        <span className="line-clamp-2">{dev.label}</span>
                        {selected && <Check className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <div className="border-t border-[var(--border-subtle)] my-1 pt-1.5">
                  <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                    Dictation settings
                  </div>
                  <button
                    type="button"
                    onClick={() => setLangPickerOpen((v) => !v)}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-primary)]"
                  >
                    <span>Language</span>
                    <span className="flex items-center gap-1 text-[var(--text-muted)]">
                      <span>
                        {
                          (
                            {
                              auto: 'Auto',
                              en: 'English',
                              es: 'Spanish',
                              fr: 'French',
                              de: 'German',
                              hi: 'Hindi',
                              ja: 'Japanese',
                              zh: 'Chinese',
                              ar: 'Arabic',
                            } as Record<string, string>
                          )[dictationLang] || dictationLang
                        }
                      </span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </button>
                  {langPickerOpen && (
                    <div className="mt-1 pl-2 grid grid-cols-2 gap-1">
                      {[
                        ['auto', 'Auto'],
                        ['en', 'English'],
                        ['es', 'Spanish'],
                        ['fr', 'French'],
                        ['de', 'German'],
                        ['hi', 'Hindi'],
                        ['ja', 'Japanese'],
                        ['zh', 'Chinese'],
                      ].map(([code, label]) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => {
                            setDictationLang(code);
                            localStorage.setItem('vesper:dictationLang', code);
                            setLangPickerOpen(false);
                          }}
                          className={`px-2 py-1 rounded-md text-[11.5px] text-left ${
                            dictationLang === code
                              ? 'bg-[#3B82F6]/15 text-[#3B82F6] font-medium'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ACTIVE CHAT PROMPT BAR (Claude 1:1 Compact Pill + Bottom Disclaimer/Model Footer) */
        <>
          <div
            className={`rounded-[22px] border bg-[var(--bg-elevated)] shadow-[0_2px_16px_rgba(0,0,0,0.18)] transition-all overflow-visible ${
              dragOver
                ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]'
                : 'border-[var(--border-subtle)] focus-within:border-[var(--border-strong)]'
            }`}
          >
            {renderTopExtras()}

            <div className="flex items-end gap-2 px-2.5 py-1.5 min-h-[46px]">
              <div className="pb-0.5 shrink-0">{renderPlusMenu()}</div>

              <textarea
                ref={textareaRef}
                value={text}
                onChange={(e) => {
                  const val = e.target.value;
                  handleDictationInputChange(val, e.target.selectionStart ?? val.length);
                }}
                onPaste={handlePaste}
                onKeyDown={handleTextareaKeyDown}
                rows={1}
                placeholder={
              createArtifactMode === 'docs'
                ? 'What should this document be about?'
                : createArtifactMode === 'slides'
                  ? 'What should this deck be about?'
                  : createArtifactMode === 'sheets'
                    ? 'What should this spreadsheet work out?'
                    : createArtifactMode === 'design'
                      ? 'What should this design show?'
                      : placeholder
            }
                className="flex-1 py-1.5 bg-transparent outline-none resize-none text-[14px] leading-5 max-h-[200px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] select-text"
              />

              {/* Right controls: Mic + Chevron, and Voice/Send button */}
              <div className="flex items-center gap-0.5 pb-0.5 shrink-0">
                <div className="relative flex items-center">
                  <button
                    type="button"
                    disabled={transcribing}
                    onClick={() => void toggleVoiceInput(false)}
                    className={`h-8 px-1.5 rounded-lg flex items-center gap-0.5 transition-colors ${
                      listening
                        ? 'bg-red-500/15 text-red-500 animate-pulse'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                    title={listening ? 'Stop dictation' : transcribing ? 'Transcribing...' : 'Voice dictation'}
                  >
                    {transcribing ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                    ) : listening ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMicMenuOpen((v) => !v);
                      setPlusOpen(false);
                      setModelOpen(false);
                      setEmojiOpen(false);
                    }}
                    className="h-8 w-5 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                    title="More input options"
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>

                  {micMenuOpen && (
                    <div className="absolute right-0 bottom-full mb-2.5 z-50 w-72 rounded-2xl border border-[var(--border-strong)]/70 bg-[var(--bg-elevated)] shadow-2xl p-2 space-y-1">
                      <div className="flex items-center gap-2.5 px-2.5 py-1.5">
                        <Mic className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                        <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                          <div
                            className="h-full bg-[#3B82F6] transition-all duration-100"
                            style={{ width: `${listening ? Math.round((micBars[1] || 0.2) * 100) : micPreviewLevel}%` }}
                          />
                        </div>
                      </div>
                      <div className="max-h-44 overflow-y-auto space-y-0.5">
                        {(audioDevices.length > 0
                          ? audioDevices
                          : [{ deviceId: 'default', label: 'Default - Microphone' }]
                        ).map((dev) => {
                          const selected = selectedMicDeviceId === dev.deviceId;
                          return (
                            <button
                              key={dev.deviceId}
                              type="button"
                              onClick={() => {
                                setSelectedMicDeviceId(dev.deviceId);
                                localStorage.setItem('vesper:micDeviceId', dev.deviceId);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[12.5px] text-left transition-colors ${
                                selected
                                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
                                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60'
                              }`}
                            >
                              <span className="line-clamp-2">{dev.label}</span>
                              {selected && <Check className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                      <div className="border-t border-[var(--border-subtle)] my-1 pt-1.5">
                        <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                          Dictation settings
                        </div>
                        <button
                          type="button"
                          onClick={() => setLangPickerOpen((v) => !v)}
                          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[12.5px] text-[var(--text-primary)]"
                        >
                          <span>Language</span>
                          <span className="flex items-center gap-1 text-[var(--text-muted)]">
                            <span>
                              {
                                (
                                  {
                                    auto: 'Auto',
                                    en: 'English',
                                    es: 'Spanish',
                                    fr: 'French',
                                    de: 'German',
                                    hi: 'Hindi',
                                    ja: 'Japanese',
                                    zh: 'Chinese',
                                    ar: 'Arabic',
                                  } as Record<string, string>
                                )[dictationLang] || dictationLang
                              }
                            </span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </button>
                        {langPickerOpen && (
                          <div className="mt-1 pl-2 grid grid-cols-2 gap-1">
                            {[
                              ['auto', 'Auto'],
                              ['en', 'English'],
                              ['es', 'Spanish'],
                              ['fr', 'French'],
                              ['de', 'German'],
                              ['hi', 'Hindi'],
                              ['ja', 'Japanese'],
                              ['zh', 'Chinese'],
                            ].map(([code, label]) => (
                              <button
                                key={code}
                                type="button"
                                onClick={() => {
                                  setDictationLang(code);
                                  localStorage.setItem('vesper:dictationLang', code);
                                  setLangPickerOpen(false);
                                }}
                                className={`px-2 py-1 rounded-md text-[11.5px] text-left ${
                                  dictationLang === code
                                    ? 'bg-[#3B82F6]/15 text-[#3B82F6] font-medium'
                                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleSubmit}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                    isStreaming
                      ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                      : hasSendable
                        ? 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
                        : 'text-[var(--text-primary)]/90 hover:bg-[var(--bg-hover)]'
                  }`}
                  title={isStreaming ? 'Stop generating' : hasSendable ? 'Send message (Enter)' : 'Voice mode'}
                >
                  {isStreaming ? (
                    <Square className="w-3.5 h-3.5 fill-current" />
                  ) : hasSendable ? (
                    <ArrowUp className="w-4 h-4 stroke-[2.25]" />
                  ) : (
                    <AudioLines className="w-4.5 h-4.5" />
                  )}
                </button>
              </div>
            </div>

            {listening && (
              <div className="flex items-center gap-2 px-3 pb-2.5 pt-0.5">
                {micStatus && (
                  <span
                    className="text-[11px] text-amber-400 max-w-[180px] truncate shrink-0"
                    title={micStatus}
                  >
                    {micStatus}
                  </span>
                )}
                <div className="flex-1 flex items-center justify-center gap-[3px] h-7 overflow-hidden">
                  {Array.from({ length: 42 }).map((_, i) => {
                    const band = micBars[i % micBars.length] || 0.2;
                    const h = speechDetected ? Math.max(4, Math.round(band * 22)) : 3;
                    return (
                      <span
                        key={i}
                        style={{ height: `${h}px` }}
                        className="w-[2px] rounded-full bg-[var(--text-secondary)]/75 transition-all duration-75"
                      />
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => cancelMicRef.current?.()}
                  className="w-7 h-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
                  title="Cancel dictation"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => stopMicRef.current?.()}
                  className="w-7 h-7 rounded-lg border border-[#3B82F6]/80 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
                  title="Confirm dictation"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Bottom Disclaimer + Model Selector Footer (exact Image 1 match) */}
          <div className="flex items-center justify-between px-2 pt-2 text-[11.5px] text-[var(--text-muted)]">
            <div className="flex items-center gap-2 truncate">
              <span className="truncate">
                Vesper is AI and can make mistakes. Please double-check responses.
              </span>
              {coworkMode && (
                <span className="px-1.5 py-0.2 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10.5px] text-[var(--text-secondary)] shrink-0">
                  Cowork
                </span>
              )}
            </div>
            <div className="shrink-0">{renderModelSelector(true)}</div>
          </div>
        </>
      )}
    </div>
  );
};
