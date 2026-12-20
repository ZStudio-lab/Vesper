import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Brain,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Layers,
  Pencil,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { normalizeModelInfo } from '../../shared/modelNaming';
import {
  ArtifactItem,
  ArtifactType,
  AskQuestionRequest,
  Message,
  ProviderConfig,
  ProviderId,
  ToolCallRecord,
  WebCitation,
} from '../../shared/types';
import { parseMessageSegments } from '../utils/artifacts';
import { replaceEmojiShortcodes } from '../utils/emoji';
import { DotLoader } from './DotLoader';
import { MarkdownRenderer } from './MarkdownRenderer';
import { VesperMark } from './VesperMark';

interface MessageListProps {
  messages: Message[];
  providers: ProviderConfig[];
  isStreaming: boolean;
  streamingMessageId: string | null;
  showUsageStats: boolean;
  activeArtifactId: string | null;
  artifacts: ArtifactItem[];
  onSelectArtifact: (artifact: ArtifactItem) => void;
  onOpenCodeAsArtifact: (title: string, type: ArtifactType, language: string, content: string) => void;
  onRegenerate: (assistantMsgId: string, overrideProviderId?: ProviderId, overrideModel?: string) => void;
  onSwitchVersion: (assistantMsgId: string, versionIndex: number) => void;
  onForkFromMessage: (msgId: string) => void;
  onEditUserMessage: (msgId: string, newContent: string) => void;
  activeAskRequest?: AskQuestionRequest | null;
  onAnswerAsk?: (askId: string, answer: string) => void;
}

const formatElapsed = (ms: number): string => {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
};

const summarizeToolGroup = (toolCalls: ToolCallRecord[]): string => {
  const counts = {
    cmd: 0,
    read: 0,
    edit: 0,
    search: 0,
    web: 0,
    screen: 0,
    other: 0,
  };
  for (const tc of toolCalls) {
    switch (tc.toolName) {
      case 'run_workspace_command':
        counts.cmd++;
        break;
      case 'read_workspace_file':
        counts.read++;
        break;
      case 'edit_workspace_file':
      case 'write_workspace_file':
        counts.edit++;
        break;
      case 'search_workspace':
      case 'glob_files':
      case 'list_directory':
        counts.search++;
        break;
      case 'web_search':
      case 'fetch_webpage':
        counts.web++;
        break;
      case 'screen_capture':
      case 'screen_click':
      case 'screen_move':
      case 'screen_drag':
      case 'screen_scroll':
      case 'screen_type':
      case 'screen_key':
        counts.screen++;
        break;
      default:
        counts.other++;
        break;
    }
  }
  const parts: string[] = [];
  if (counts.cmd > 0) parts.push(counts.cmd === 1 ? 'ran a command' : `ran ${counts.cmd} commands`);
  if (counts.read > 0) parts.push(counts.read === 1 ? 'read a file' : `read ${counts.read} files`);
  if (counts.edit > 0) parts.push(counts.edit === 1 ? 'edited a file' : `edited ${counts.edit} files`);
  if (counts.search > 0) parts.push(counts.search === 1 ? 'searched files' : `searched ${counts.search} times`);
  if (counts.web > 0) parts.push('searched the web');
  if (counts.screen > 0) parts.push(counts.screen === 1 ? 'controlled screen' : `controlled screen (${counts.screen} actions)`);
  if (counts.other > 0) parts.push(counts.other === 1 ? 'ran a tool' : `ran ${counts.other} tools`);
  if (parts.length === 0) return 'Completed steps';
  const joined = parts.join(', ');
  return joined.charAt(0).toUpperCase() + joined.slice(1);
};

const summarizeRunningTool = (tc: ToolCallRecord): string => {
  switch (tc.toolName) {
    case 'run_workspace_command':
      return 'Running a command';
    case 'read_workspace_file':
      return 'Reading a file';
    case 'edit_workspace_file':
    case 'write_workspace_file':
      return 'Editing a file';
    case 'search_workspace':
    case 'glob_files':
    case 'list_directory':
      return 'Searching files';
    case 'web_search':
    case 'fetch_webpage':
      return 'Searching the web';
    case 'screen_capture':
    case 'screen_click':
    case 'screen_move':
    case 'screen_drag':
    case 'screen_scroll':
    case 'screen_type':
    case 'screen_key':
      return 'Controlling screen';
    default:
      return formatToolSummary(tc).label;
  }
};

const AssistantActivityGroup: React.FC<{
  thinking?: string;
  durationMs?: number;
  citations?: WebCitation[];
  toolCalls?: ToolCallRecord[];
  isThinkingActive: boolean;
  isStreaming: boolean;
}> = ({ thinking, durationMs, citations = [], toolCalls = [], isThinkingActive, isStreaming }) => {
  const [expanded, setExpanded] = useState(false);
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(new Set());
  const [now, setNow] = useState(() => Date.now());

  const nonPlanTools = toolCalls.filter(
    (tc) => tc.toolName !== 'update_task_plan' && tc.toolName !== 'ask_user'
  );
  const runningTool = [...nonPlanTools].reverse().find((tc) => tc.status === 'running');

  useEffect(() => {
    if (!runningTool) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [runningTool?.id]);

  const hasAnything = Boolean(thinking || citations.length > 0 || nonPlanTools.length > 0);
  if (!hasAnything) return null;

  const toggleRow = (id: string) => {
    setExpandedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const seconds = durationMs ? Math.max(1, Math.round(durationMs / 1000)) : null;
  const webTools = nonPlanTools.filter(
    (tc) => tc.toolName === 'web_search' || tc.toolName === 'fetch_webpage'
  );
  const runningElapsed = runningTool?.startedAt ? formatElapsed(now - runningTool.startedAt) : null;

  const hasExpandableDetails = nonPlanTools.length > 0 || citations.length > 0;
  let headerLabel = 'Thought';
  if (runningTool) {
    headerLabel = summarizeRunningTool(runningTool);
  } else if (webTools.length > 0 || citations.length > 0) {
    headerLabel = isThinkingActive ? 'Searching the web…' : 'Searched the web';
  } else if (nonPlanTools.length > 0) {
    headerLabel = summarizeToolGroup(nonPlanTools);
  } else if (thinking) {
    headerLabel = isThinkingActive ? 'Thinking…' : seconds ? `Thought for ${seconds}s` : 'Thought';
  }

  return (
    <div className="my-2 first:mt-0">
      {!expanded || !hasExpandableDetails ? (
        <button
          type="button"
          onClick={() => {
            if (hasExpandableDetails) setExpanded(true);
          }}
          className={`inline-flex items-center gap-1.5 h-6 pl-1.5 pr-2 -ml-1.5 rounded-md border border-transparent hover:border-[var(--border-subtle)] text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors max-w-full ${
            hasExpandableDetails
              ? 'hover:text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/45 cursor-pointer'
              : 'cursor-default'
          }`}
        >
          <span
            className={`truncate ${
              runningTool || isStreaming ? 'text-[var(--text-secondary)]' : ''
            }`}
          >
            {headerLabel}
          </span>
          {runningElapsed && (
            <span className="text-[12px] text-[var(--text-muted)] tabular-nums shrink-0">
              {runningElapsed}
            </span>
          )}
          {!runningElapsed && seconds !== null && isStreaming && (
            <span className="text-[12px] text-[var(--text-muted)] shrink-0">{seconds}s</span>
          )}
          {hasExpandableDetails && (
            <ChevronRight className="w-3 h-3 text-[var(--text-faint)] shrink-0" />
          )}
        </button>
      ) : (
        <div>
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] mb-2 transition-colors"
          >
            <span>{headerLabel}</span>
            {seconds !== null && <span>· {seconds}s</span>}
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]/70 overflow-hidden">
            {nonPlanTools.map((tc) => {
              const rowOpen = expandedRowIds.has(tc.id);
              const isSearch = tc.toolName === 'web_search';
              const isFetch = tc.toolName === 'fetch_webpage';
              const isEditDiff =
                tc.toolName === 'edit_workspace_file' && tc.args?.target !== undefined;
              const { label, Icon } = formatToolSummary(tc);

              return (
                <div key={tc.id}>
                  <button
                    type="button"
                    onClick={() => toggleRow(tc.id)}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-[12.5px] hover:bg-[var(--bg-hover)]/50 transition-colors text-left"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {isSearch ? (
                        <>
                          <span className="text-[var(--text-muted)] shrink-0">
                            Searched the web
                          </span>
                          <span className="text-[var(--text-primary)] font-medium truncate">
                            {String(tc.args?.query || '')}
                          </span>
                        </>
                      ) : isFetch ? (
                        <>
                          <span className="text-[var(--text-muted)] shrink-0">Fetched page</span>
                          <span className="text-[var(--text-primary)] font-medium truncate">
                            {String(tc.args?.url || '')}
                          </span>
                        </>
                      ) : (
                        <>
                          <Icon className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                          <span className="text-[var(--text-primary)] font-medium truncate">
                            {label}
                          </span>
                        </>
                      )}
                    </span>
                    <span className="flex items-center gap-2 shrink-0 text-[11.5px] text-[var(--text-muted)]">
                      {tc.status === 'running' && (
                        <span className="text-[var(--accent)] animate-pulse">Running…</span>
                      )}
                      {tc.status === 'error' && <span className="text-[var(--danger)]">Error</span>}
                      {tc.status === 'denied' && <span className="text-[var(--warning)]">Denied</span>}
                      {rowOpen ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </span>
                  </button>

                  {rowOpen && (
                    <div className="px-3.5 py-2.5 border-t border-[var(--border-subtle)]/60 bg-[var(--bg-canvas)]/45 text-[12px] space-y-2 select-text">
                      {isEditDiff ? (
                        <div className="space-y-1.5">
                          <pre className="p-2 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/25 overflow-x-auto font-mono text-[11.5px] text-[var(--danger)] whitespace-pre-wrap">
                            - {String(tc.args.target)}
                          </pre>
                          <pre className="p-2 rounded-lg bg-[var(--success-soft)] border border-[var(--success)]/25 overflow-x-auto font-mono text-[11.5px] text-[var(--success)] whitespace-pre-wrap">
                            + {String(tc.args.replacement ?? '')}
                          </pre>
                        </div>
                      ) : (
                        !isSearch &&
                        !isFetch && (
                          <pre className="p-2 rounded-lg bg-[var(--code-bg)] overflow-x-auto font-mono text-[11.5px]">
                            {JSON.stringify(tc.args, null, 2)}
                          </pre>
                        )
                      )}
                      {tc.result !== undefined && (
                        <pre className="p-2 rounded-lg bg-[var(--code-bg)] overflow-x-auto max-h-48 font-mono text-[11.5px] whitespace-pre-wrap text-[var(--text-secondary)]">
                          {tc.result}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {citations.length > 0 && (
              <div>
                <button
                  type="button"
                  onClick={() => toggleRow('__citations')}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-[12.5px] hover:bg-[var(--bg-hover)]/50 transition-colors text-left"
                >
                  <span className="flex items-center gap-2 text-[var(--text-muted)]">
                    <Globe className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>
                      {citations.length} web source{citations.length === 1 ? '' : 's'}
                    </span>
                  </span>
                  {expandedRowIds.has('__citations') ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  )}
                </button>
                {expandedRowIds.has('__citations') && (
                  <div className="px-3.5 pb-3 pt-1.5 border-t border-[var(--border-subtle)]/60 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {citations.map((c, idx) => {
                      let host = c.url;
                      try {
                        host = new URL(c.url).hostname.replace(/^www\./, '');
                      } catch {
                        // ignore
                      }
                      return (
                        <button
                          key={`${c.url}-${idx}`}
                          onClick={() => void window.vesper.openExternal(c.url)}
                          className="flex items-start justify-between gap-2 p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] text-left transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                              {c.title}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] truncate">
                              {host}
                            </div>
                          </div>
                          <ExternalLink className="w-3 h-3 text-[var(--text-muted)] shrink-0 mt-0.5" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      )}
    </div>
  );
};

const formatToolSummary = (tc: ToolCallRecord): { label: string; Icon: React.FC<{ className?: string }> } => {
  const a = tc.args || {};
  switch (tc.toolName) {
    case 'read_workspace_file':
      return { label: `Read ${String(a.relativePath || 'file')}`, Icon: FileCode2 };
    case 'edit_workspace_file':
      return { label: `Edited ${String(a.relativePath || 'file')}`, Icon: Pencil };
    case 'write_workspace_file':
      return { label: `Wrote ${String(a.relativePath || 'file')}`, Icon: FileText };
    case 'run_workspace_command':
      return { label: `Ran ${String(a.command || 'command')}`, Icon: Terminal };
    case 'search_workspace':
      return { label: `Searched "${String(a.query || '')}"`, Icon: Search };
    case 'glob_files':
      return { label: `Glob "${String(a.pattern || '*')}"`, Icon: FolderOpen };
    case 'list_directory':
      return { label: `Listed ${String(a.relativePath || 'workspace root')}`, Icon: FolderOpen };
    case 'git_status':
      return { label: 'Checked git status', Icon: GitBranch };
    case 'git_diff':
      return { label: `Checked git diff${a.relativePath ? ` (${String(a.relativePath)})` : ''}`, Icon: GitBranch };
    case 'update_task_plan':
      return { label: String(a.goal || 'Execution plan'), Icon: Layers };
    default:
      return { label: tc.toolName, Icon: Wrench };
  }
};

const AskQuestionCard: React.FC<{
  question: string;
  options: string[];
  selectedAnswer?: string;
  onSelect?: (answer: string) => void;
}> = ({ question, options, selectedAnswer, onSelect }) => {
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState('');
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const locked = selectedAnswer !== undefined;

  const submitCustom = () => {
    const trimmed = customText.trim();
    if (!trimmed || locked || !onSelect) return;
    onSelect(trimmed);
  };

  if (locked) {
    return (
      <div className="my-2.5 w-full max-w-[560px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="text-[12.5px] text-[var(--text-muted)] leading-snug">
          {question}
        </div>
        <div className="text-[13.5px] font-medium text-[var(--text-primary)] mt-1">
          {selectedAnswer}
        </div>
      </div>
    );
  }

  return (
    <div className="my-3 w-full max-w-[560px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 shadow-[var(--shadow-tile)]">
      <div className="text-[14px] font-medium text-[var(--text-primary)] leading-snug mb-3">
        {question}
      </div>
      <div className="space-y-1">
        {options.map((opt, idx) => {
          const isSelected = selectedAnswer === opt;
          return (
            <button
              key={idx}
              type="button"
              disabled={locked}
              onClick={() => onSelect?.(opt)}
              className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl text-left transition-colors ${
                isSelected
                  ? 'bg-[var(--accent-soft)] border border-[var(--accent)]/40'
                  : locked
                    ? 'opacity-45 cursor-default'
                    : 'hover:bg-[var(--bg-hover)] cursor-pointer group'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-6 h-6 rounded-md flex items-center justify-center text-[11.5px] font-semibold shrink-0 border ${
                    isSelected
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--on-accent)]'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {isSelected ? <Check className="w-3.5 h-3.5" /> : letters[idx] || idx + 1}
                </span>
                <span className="text-[13.5px] text-[var(--text-primary)] leading-snug">
                  {opt}
                </span>
              </span>
              {!locked && (
                <ArrowRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] group-hover:translate-x-0.5 transition-all shrink-0" />
              )}
            </button>
          );
        })}

        {!locked && !customOpen && (
          <button
            type="button"
            onClick={() => setCustomOpen(true)}
            className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer group"
          >
            <span className="w-6 h-6 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] shrink-0">
              <Pencil className="w-3 h-3" />
            </span>
            <span className="text-[13.5px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
              Something else
            </span>
          </button>
        )}

        {!locked && customOpen && (
          <div className="flex items-center gap-2 pt-1.5 px-1">
            <input
              autoFocus
              type="text"
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submitCustom();
                } else if (e.key === 'Escape') {
                  setCustomOpen(false);
                }
              }}
              placeholder="Type your answer..."
              className="flex-1 px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent)] outline-none text-[13px] text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={submitCustom}
              disabled={!customText.trim()}
              className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] text-[12.5px] font-medium disabled:opacity-40 hover:bg-[var(--accent-hover)] transition-colors"
            >
              Send
            </button>
          </div>
        )}

        {locked && selectedAnswer && !options.includes(selectedAnswer) && (
          <div className="flex items-center gap-3 px-2.5 py-2 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40">
            <span className="w-6 h-6 rounded-md bg-[var(--accent)] border border-[var(--accent)] text-[var(--on-accent)] flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5" />
            </span>
            <span className="text-[13.5px] text-[var(--text-primary)]">{selectedAnswer}</span>
          </div>
        )}
      </div>
    </div>
  );
};

const ToolCallCard: React.FC<{ tc: ToolCallRecord }> = ({ tc }) => {
  const [open, setOpen] = useState(false);
  const { label, Icon } = formatToolSummary(tc);
  const isEditDiff = tc.toolName === 'edit_workspace_file' && tc.args?.target !== undefined;

  if (tc.toolName === 'update_task_plan' && Array.isArray(tc.args?.steps)) {
    const steps = tc.args.steps as Array<{ title?: string; status?: string }>;
    const doneCount = steps.filter((s) => s.status === 'done').length;
    return (
      <div className="my-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border-subtle)]/70 text-[12px]">
          <span className="flex items-center gap-2 font-medium text-[var(--text-primary)] truncate">
            <Layers className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
            <span className="truncate">{label}</span>
          </span>
          <span className="text-[11px] text-[var(--text-muted)] shrink-0">
            {doneCount}/{steps.length}
          </span>
        </div>
        <div className="px-3 py-2 space-y-1.5">
          {steps.map((s, idx) => (
            <div key={idx} className="flex items-center gap-2 text-[12px]">
              {s.status === 'done' ? (
                <Check className="w-3.5 h-3.5 text-[var(--success)] shrink-0" />
              ) : s.status === 'in_progress' ? (
                <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse mx-0.75 shrink-0" />
              ) : s.status === 'failed' ? (
                <AlertCircle className="w-3.5 h-3.5 text-[var(--danger)] shrink-0" />
              ) : (
                <span className="w-2 h-2 rounded-full border border-[var(--text-muted)] mx-0.75 shrink-0" />
              )}
              <span
                className={
                  s.status === 'done'
                    ? 'text-[var(--text-muted)] line-through'
                    : s.status === 'in_progress'
                      ? 'text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)]'
                }
              >
                {s.title}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="my-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2 text-[12.5px] hover:bg-[var(--bg-hover)]/60 transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Icon className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
          <span className="font-medium text-[var(--text-primary)] truncate">{label}</span>
          <span className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10.5px] text-[var(--text-muted)] shrink-0">
            {tc.serverName}
          </span>
        </span>
        <span className="flex items-center gap-2 shrink-0 text-[11.5px]">
          {tc.status === 'running' && (
            <span className="text-[var(--accent)] animate-pulse">Running…</span>
          )}
          {tc.status === 'completed' && (
            <span className="text-[var(--success)]">Done</span>
          )}
          {tc.status === 'error' && <span className="text-[var(--danger)]">Error</span>}
          {tc.status === 'denied' && <span className="text-[var(--warning)]">Denied</span>}
          {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </span>
      </button>
      {open && (
        <div className="px-3 py-2.5 border-t border-[var(--border-subtle)] text-[12px] space-y-2 bg-[var(--bg-canvas)]/50 select-text">
          {isEditDiff ? (
            <div className="space-y-1.5">
              <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Patch Preview
              </div>
              <pre className="p-2 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/25 overflow-x-auto font-mono text-[11.5px] text-[var(--danger)] whitespace-pre-wrap">
                - {String(tc.args.target)}
              </pre>
              <pre className="p-2 rounded-lg bg-[var(--success-soft)] border border-[var(--success)]/25 overflow-x-auto font-mono text-[11.5px] text-[var(--success)] whitespace-pre-wrap">
                + {String(tc.args.replacement ?? '')}
              </pre>
            </div>
          ) : (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Arguments
              </div>
              <pre className="p-2 rounded-lg bg-[var(--code-bg)] overflow-x-auto font-mono text-[11.5px]">
                {JSON.stringify(tc.args, null, 2)}
              </pre>
            </div>
          )}
          {tc.result !== undefined && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Result
              </div>
              <pre className="p-2 rounded-lg bg-[var(--code-bg)] overflow-x-auto max-h-48 font-mono text-[11.5px] whitespace-pre-wrap">
                {tc.result}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

function artifactIcon(type: ArtifactType) {
  switch (type) {
    case 'html':
      return <Globe className="w-4 h-4 text-[var(--accent)]" />;
    case 'react':
      return <Sparkles className="w-4 h-4 text-[var(--accent)]" />;
    case 'svg':
      return <ImageIcon className="w-4 h-4 text-[var(--accent)]" />;
    case 'mermaid':
      return <Layers className="w-4 h-4 text-[var(--accent)]" />;
    case 'markdown':
      return <FileText className="w-4 h-4 text-[var(--accent)]" />;
    default:
      return <FileCode2 className="w-4 h-4 text-[var(--accent)]" />;
  }
}

export const MessageList: React.FC<MessageListProps> = ({
  messages,
  providers,
  isStreaming,
  streamingMessageId,
  showUsageStats,
  activeArtifactId,
  artifacts,
  onSelectArtifact,
  onOpenCodeAsArtifact,
  onRegenerate,
  onSwitchVersion,
  onForkFromMessage,
  onEditUserMessage,
  activeAskRequest,
  onAnswerAsk,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [retryPickerMsgId, setRetryPickerMsgId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, 'up' | 'down' | null>>({});

  const toggleSpeak = (id: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingId === id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/<[^>]+>/g, ' '));
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(utter);
  };

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div
      className="w-full min-w-0 max-w-[820px] mx-auto px-5 py-7 space-y-7"
      onClick={() => retryPickerMsgId && setRetryPickerMsgId(null)}
    >
      {messages.map((msg, msgIndex) => {
        const isLastAssistant = msgIndex === messages.length - 1 && msg.role === 'assistant';
        const isMsgStreaming = isStreaming && msg.id === streamingMessageId;
        const hasRunningTool = Boolean(msg.toolCalls?.some((tc) => tc.status === 'running'));

        if (msg.role === 'user') {
          const isEditing = editingId === msg.id;
          return (
            <div key={msg.id} className="group grid grid-cols-[52px_minmax(0,1fr)] gap-x-4">
              <div className="pt-2.5 v-eyebrow v-eyebrow-xs text-[var(--text-muted)] select-none">
                You
              </div>
              <div className="flex flex-col items-end min-w-0">
              {msg.attachments && msg.attachments.length > 0 && (
                <div className="flex flex-wrap justify-end gap-2 mb-2 max-w-[85%]">
                  {msg.attachments.map((att) =>
                    att.kind === 'image' && att.dataUrl ? (
                      <img
                        key={att.id}
                        src={att.dataUrl}
                        alt={att.name}
                        className="w-28 h-28 rounded-xl border border-[var(--border-subtle)] object-cover"
                      />
                    ) : att.kind === 'video' ? (
                      <div
                        key={att.id}
                        className="relative w-28 h-28 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 flex flex-col justify-between"
                        title={att.name}
                      >
                        <div className="text-[12px] font-medium text-[var(--text-primary)] line-clamp-3 break-all leading-snug">
                          {att.name}
                        </div>
                        <div className="flex items-center">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10.5px] font-medium text-[var(--text-secondary)]">
                            {(() => {
                              const ext = (att.name.split('.').pop() || 'MP4').toUpperCase();
                              const dur = att.durationSec
                                ? `${Math.floor(att.durationSec / 60)}:${String(Math.round(att.durationSec % 60)).padStart(2, '0')}`
                                : '';
                              return dur ? `${ext} · ${dur}` : ext;
                            })()}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div
                        key={att.id}
                        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[12.5px] text-[var(--text-secondary)]"
                      >
                        <FileText className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span className="truncate max-w-[180px]">{att.name}</span>
                      </div>
                    )
                  )}
                </div>
              )}

              {isEditing ? (
                <div className="w-full max-w-[92%] rounded-xl border border-[var(--accent)]/50 bg-[var(--bg-elevated)] p-3 space-y-2 shadow-[var(--shadow-tile)]">
                  <textarea
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    rows={3}
                    className="w-full bg-transparent outline-none resize-none text-[14px] leading-relaxed text-[var(--text-primary)] select-text"
                    autoFocus
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => setEditingId(null)}
                      className="v-btn v-btn-ghost"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        if (editDraft.trim()) onEditUserMessage(msg.id, editDraft.trim());
                        setEditingId(null);
                      }}
                      className="v-btn v-btn-primary"
                    >
                      Save &amp; Resend
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative max-w-[92%] rounded-xl border border-[var(--border-default)] bg-[var(--bg-user-bubble)] px-4 py-2.5 text-[14px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap select-text shadow-[var(--shadow-tile)]">
                  {replaceEmojiShortcodes(msg.content)}
                </div>
              )}

              {!isEditing && !isStreaming && (
                <div className="mt-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => handleCopy(msg.id, msg.content)}
                    className="v-icon-btn !w-6 !h-6"
                    title="Copy"
                  >
                    {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    onClick={() => {
                      setEditDraft(msg.content);
                      setEditingId(msg.id);
                    }}
                    className="v-icon-btn !w-6 !h-6"
                    title="Edit & resend"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              </div>
            </div>
          );
        }

        const segments = parseMessageSegments(msg.content);
        const totalVersions = msg.versions?.length || 1;
        const activeVerIdx = msg.activeVersionIndex ?? totalVersions - 1;
        const cleanModelLabel = msg.model
          ? normalizeModelInfo(msg.model, msg.providerId || 'anthropic').shortName || msg.model
          : '';

        return (
          <div key={msg.id} className="group grid grid-cols-[52px_minmax(0,1fr)] gap-x-4">
            <div className="pt-0.5 flex flex-col items-start gap-1 select-none min-w-0">
              <span className="w-6 h-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center shrink-0">
                {isMsgStreaming && hasRunningTool ? (
                  <DotLoader variant="four" size={14} />
                ) : (
                  <VesperMark size={14} />
                )}
              </span>
              <span className="v-eyebrow v-eyebrow-xs text-[var(--text-secondary)]">Vesper</span>
            </div>

            <div className="vesper-message-content min-w-0 pt-0.5">
              {msg.toolCalls
                ?.filter((tc) => tc.toolName === 'update_task_plan')
                .slice(-1)
                .map((tc) => (
                  <ToolCallCard key={tc.id} tc={tc} />
                ))}

              {msg.toolCalls
                ?.filter((tc) => tc.toolName === 'ask_user' && tc.status === 'completed')
                .map((tc) => {
                  const q = String(tc.args?.question || '');
                  const opts = Array.isArray(tc.args?.options) ? tc.args.options.map(String) : [];
                  if (!q) return null;
                  return (
                    <AskQuestionCard
                      key={tc.id}
                      question={q}
                      options={opts}
                      selectedAnswer={tc.result}
                    />
                  );
                })}

              {msg.blocks && msg.blocks.length > 0 ? (
                <>
                  {msg.blocks.map((block, bIdx) => {
                    const isLastBlock = bIdx === msg.blocks!.length - 1;
                    if (block.kind === 'activity') {
                      const hasRunning = block.toolCalls.some((t) => t.status === 'running');
                      const hasWeb = block.toolCalls.some(
                        (t) => t.toolName === 'web_search' || t.toolName === 'fetch_webpage'
                      );
                      return (
                        <AssistantActivityGroup
                          key={block.id}
                          thinking={block.thinking}
                          durationMs={block.thinkingDurationMs ?? msg.thinkingDurationMs}
                          toolCalls={block.toolCalls}
                          citations={hasWeb ? msg.citations : undefined}
                          isThinkingActive={isMsgStreaming && isLastBlock && !block.toolCalls.length}
                          isStreaming={isMsgStreaming && (isLastBlock || hasRunning)}
                        />
                      );
                    }
                    const blockSegs = parseMessageSegments(block.content);
                    return (
                      <div key={block.id}>
                        {blockSegs.map((seg, idx) => {
                          if (seg.kind === 'markdown') {
                            return (
                              <MarkdownRenderer
                                key={idx}
                                content={seg.content}
                                citations={msg.citations}
                                onOpenCodeAsArtifact={onOpenCodeAsArtifact}
                              />
                            );
                          }
                          const matchedArtifact = artifacts.find(
                            (a) => a.messageId === msg.id && a.identifier === seg.identifier
                          );
                          const isSelected = matchedArtifact && matchedArtifact.id === activeArtifactId;

                          return (
                            <button
                              key={idx}
                              onClick={() => {
                                if (matchedArtifact) onSelectArtifact(matchedArtifact);
                              }}
                              className={`my-3 w-full max-w-md flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-colors ${
                                isSelected
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] shadow-xs'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center shrink-0">
                                  {artifactIcon(seg.artifactType)}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                                    {seg.title}
                                  </div>
                                  <div className="text-[11.5px] text-[var(--text-muted)] flex items-center gap-1.5">
                                    <span className="uppercase">{seg.artifactType}</span>
                                    {seg.isStreaming && <span className="text-[var(--accent)]">· Generating…</span>}
                                    {!seg.isStreaming && matchedArtifact && <span>· v{matchedArtifact.version}</span>}
                                  </div>
                                </div>
                              </div>
                              <Code2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </>
              ) : (
                <>
                  <AssistantActivityGroup
                    thinking={msg.thinking}
                    durationMs={msg.thinkingDurationMs}
                    citations={msg.citations}
                    toolCalls={msg.toolCalls}
                    isThinkingActive={isMsgStreaming && !msg.content}
                    isStreaming={isMsgStreaming}
                  />

                  {segments.map((seg, idx) => {
                    if (seg.kind === 'markdown') {
                      return (
                        <MarkdownRenderer
                          key={idx}
                          content={seg.content}
                          citations={msg.citations}
                          onOpenCodeAsArtifact={onOpenCodeAsArtifact}
                        />
                      );
                    }
                    const matchedArtifact = artifacts.find(
                      (a) => a.messageId === msg.id && a.identifier === seg.identifier
                    );
                    const isSelected = matchedArtifact && matchedArtifact.id === activeArtifactId;

                    return (
                      <button
                        key={idx}
                        onClick={() => {
                          if (matchedArtifact) onSelectArtifact(matchedArtifact);
                        }}
                        className={`my-3 w-full max-w-md flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-colors ${
                          isSelected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] shadow-xs'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center shrink-0">
                            {artifactIcon(seg.artifactType)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                              {seg.title}
                            </div>
                            <div className="text-[11.5px] text-[var(--text-muted)] flex items-center gap-1.5">
                              <span className="uppercase">{seg.artifactType}</span>
                              {seg.isStreaming && <span className="text-[var(--accent)]">· Generating…</span>}
                              {!seg.isStreaming && matchedArtifact && <span>· v{matchedArtifact.version}</span>}
                            </div>
                          </div>
                        </div>
                        <Code2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                      </button>
                    );
                  })}
                </>
              )}

              {isMsgStreaming && !msg.content && !msg.thinking && (
                <div className="h-[22px] flex items-center select-none">
                  <span className="text-[13.5px] font-medium leading-[22px] tracking-tight vesper-shimmer-label">
                    Thinking…
                  </span>
                </div>
              )}

              {msg.error && (
                <div className="mt-2 flex items-start gap-2.5 p-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[13px] text-[var(--danger)] select-text">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="break-words">{msg.error}</span>
                </div>
              )}

              {msg.toolCalls
                ?.filter(
                  (tc) =>
                    (tc.toolName === 'video_edit' ||
                      tc.toolName === 'create_word_doc' ||
                      tc.toolName === 'create_excel_workbook' ||
                      tc.toolName === 'create_powerpoint_deck') &&
                    tc.status === 'completed' &&
                    tc.result
                )
                .map((tc) => {
                  const officeType =
                    tc.toolName === 'create_word_doc'
                      ? 'docx'
                      : tc.toolName === 'create_excel_workbook'
                        ? 'xlsx'
                        : tc.toolName === 'create_powerpoint_deck'
                          ? 'pptx'
                          : null;
                  const targetIdentifier = officeType
                    ? `office-${officeType}-${tc.id}`
                    : `video-edit-${tc.id}`;
                  const matched = artifacts.find(
                    (a) => a.messageId === msg.id && a.identifier === targetIdentifier
                  );
                  if (!matched) return null;
                  const isSelected = matched.id === activeArtifactId;
                  const subLabel =
                    officeType === 'docx'
                      ? 'Word Document (.docx) · Click to preview & open'
                      : officeType === 'xlsx'
                        ? 'Excel Workbook (.xlsx) · Click to preview & open'
                        : officeType === 'pptx'
                          ? 'PowerPoint Deck (.pptx) · Click to preview & open'
                          : 'Video Artifact · Click to play & save';
                  return (
                    <button
                      key={tc.id}
                      type="button"
                      onClick={() => onSelectArtifact(matched)}
                      className={`my-3 w-full max-w-md flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-colors ${
                        isSelected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] shadow-xs'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center shrink-0">
                          {officeType ? (
                            <FileText className="w-4 h-4 text-[var(--accent)]" />
                          ) : (
                            <Play className="w-4 h-4 text-[var(--accent)]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                            {matched.title}
                          </div>
                          <div className="text-[11.5px] text-[var(--text-muted)]">
                            {subLabel}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}

              {isMsgStreaming && activeAskRequest && (
                <AskQuestionCard
                  question={activeAskRequest.question}
                  options={activeAskRequest.options}
                  onSelect={(ans) => onAnswerAsk?.(activeAskRequest.askId, ans)}
                />
              )}

              {!isMsgStreaming && (msg.content || msg.error) && (
                <div className="mt-2 flex items-center justify-between text-[11.5px] text-[var(--text-muted)]">
                  <div className="flex items-center gap-0.5">
                    {totalVersions > 1 && (
                      <div className="flex items-center gap-0.5 mr-1.5 px-1 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[10.5px] text-[var(--text-secondary)]">
                        <button
                          disabled={activeVerIdx <= 0}
                          onClick={() => onSwitchVersion(msg.id, activeVerIdx - 1)}
                          className="p-0.5 rounded disabled:opacity-30 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                        >
                          <ChevronLeft className="w-3 h-3" />
                        </button>
                        <span className="px-1 tabular-nums">
                          {activeVerIdx + 1}/{totalVersions}
                        </span>
                        <button
                          disabled={activeVerIdx >= totalVersions - 1}
                          onClick={() => onSwitchVersion(msg.id, activeVerIdx + 1)}
                          className="p-0.5 rounded disabled:opacity-30 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                        >
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    <div
                      className={`flex items-center gap-0.5 transition-opacity relative ${
                        isLastAssistant ? 'opacity-80 group-hover:opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <button
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="v-icon-btn !w-7 !h-7"
                        title="Copy"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        onClick={() => toggleSpeak(msg.id, msg.content)}
                        className={`v-icon-btn !w-7 !h-7 ${
                          speakingId === msg.id ? '!text-[var(--accent)]' : ''
                        }`}
                        title={speakingId === msg.id ? 'Stop reading' : 'Read aloud'}
                      >
                        {speakingId === msg.id ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        onClick={() =>
                          setFeedback((prev) => ({
                            ...prev,
                            [msg.id]: prev[msg.id] === 'up' ? null : 'up',
                          }))
                        }
                        className={`v-icon-btn !w-7 !h-7 ${
                          feedback[msg.id] === 'up' ? '!text-[var(--accent)]' : ''
                        }`}
                        title="Good response"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() =>
                          setFeedback((prev) => ({
                            ...prev,
                            [msg.id]: prev[msg.id] === 'down' ? null : 'down',
                          }))
                        }
                        className={`v-icon-btn !w-7 !h-7 ${
                          feedback[msg.id] === 'down' ? '!text-[var(--danger)]' : ''
                        }`}
                        title="Needs improvement"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                      </button>

                      <div className="flex items-center">
                        <button
                          onClick={() => onRegenerate(msg.id)}
                          className="v-icon-btn !w-7 !h-7 !rounded-r-none"
                          title="Retry"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setRetryPickerMsgId(retryPickerMsgId === msg.id ? null : msg.id);
                          }}
                          className="v-icon-btn !w-4 !h-7 !rounded-l-none"
                          title="Retry with another model"
                        >
                          <ChevronDown className="w-3 h-3" />
                        </button>
                      </div>

                      <button
                        onClick={() => onForkFromMessage(msg.id)}
                        className="v-icon-btn !w-7 !h-7"
                        title="Fork chat from here"
                      >
                        <GitBranch className="w-3.5 h-3.5" />
                      </button>

                      {retryPickerMsgId === msg.id && (
                        <div
                          className="v-popover absolute left-12 bottom-9 z-40 w-64 max-h-64 overflow-y-auto p-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="v-eyebrow v-eyebrow-xs px-2.5 py-1.5">
                            Retry with model
                          </div>
                          {providers
                            .filter((p) => p.enabled && p.hasKey)
                            .flatMap((p) =>
                              p.models.slice(0, 5).map((m) => (
                                <button
                                  key={`${p.id}:${m.id}`}
                                  onClick={() => {
                                    setRetryPickerMsgId(null);
                                    onRegenerate(msg.id, p.id, m.id);
                                  }}
                                  className="v-menu-item justify-between"
                                >
                                  <span className="truncate">{m.name}</span>
                                  <span className="font-mono text-[10px] text-[var(--text-muted)] ml-2 shrink-0">
                                    {p.name}
                                  </span>
                                </button>
                              ))
                            )}
                        </div>
                      )}
                    </div>
                  </div>

                  {showUsageStats && msg.usage?.outputTokens && (
                    <span className="font-mono text-[10.5px] text-[var(--text-faint)] tabular-nums shrink-0">
                      {cleanModelLabel}
                      {msg.usage.outputTokens ? ` · ${msg.usage.outputTokens} tok` : ''}
                      {msg.usage.durationMs && msg.usage.outputTokens
                        ? ` · ${Math.round((msg.usage.outputTokens / msg.usage.durationMs) * 1000)} tok/s`
                        : ''}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
