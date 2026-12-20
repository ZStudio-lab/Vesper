import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  Folder,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  Play,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react';
import {
  WorkspaceCommandResult,
  WorkspaceNode,
  WorkspaceSnapshot,
} from '../../shared/types';

interface WorkspacePanelProps {
  workspaceFolder: string | null;
  mode: 'code' | 'cowork';
  onPickFolder: () => void;
  onInsertPrompt: (prompt: string) => void;
  onClose: () => void;
}

interface TerminalEntry {
  id: string;
  command: string;
  result: WorkspaceCommandResult;
}

export const WorkspacePanel: React.FC<WorkspacePanelProps> = ({
  workspaceFolder,
  mode,
  onPickFolder,
  onInsertPrompt,
  onClose,
}) => {
  const [tab, setTab] = useState<'files' | 'changes' | 'terminal'>('files');
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(new Set());

  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>('');
  const [fileLoading, setFileLoading] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);

  const [selectedDiffPath, setSelectedDiffPath] = useState<string | null>(null);
  const [diffText, setDiffText] = useState<string>('');
  const [diffLoading, setDiffLoading] = useState(false);

  const [cmdInput, setCmdInput] = useState('');
  const [cmdRunning, setCmdRunning] = useState(false);
  const [terminalLog, setTerminalLog] = useState<TerminalEntry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const snapReqRef = useRef(0);
  const fileReqRef = useRef(0);
  const diffReqRef = useRef(0);

  const loadSnapshot = useCallback(async () => {
    const reqId = ++snapReqRef.current;
    if (!workspaceFolder) {
      setSnapshot(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const snap = await window.vesper.getWorkspaceSnapshot(workspaceFolder);
      if (reqId === snapReqRef.current) setSnapshot(snap);
    } catch (err) {
      if (reqId === snapReqRef.current) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (reqId === snapReqRef.current) setLoading(false);
    }
  }, [workspaceFolder]);

  useEffect(() => {
    snapReqRef.current++;
    fileReqRef.current++;
    diffReqRef.current++;
    setSelectedFile(null);
    setFileContent('');
    setFileLoading(false);
    setSelectedDiffPath(null);
    setDiffText('');
    setDiffLoading(false);
    setExpandedDirs(new Set());
    setTerminalLog([]);
    setErrorMsg(null);
  }, [workspaceFolder]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    const unsub = window.vesper.onWorkspaceChanged(() => {
      void loadSnapshot();
    });
    return unsub;
  }, [loadSnapshot]);

  const handleOpenFile = async (relPath: string) => {
    if (!workspaceFolder) return;
    const reqId = ++fileReqRef.current;
    setSelectedFile(relPath);
    setFileContent('');
    setFileLoading(true);
    try {
      const content = await window.vesper.readWorkspaceFile(relPath, workspaceFolder);
      if (reqId === fileReqRef.current) setFileContent(content);
    } catch (err) {
      if (reqId === fileReqRef.current) {
        setFileContent(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (reqId === fileReqRef.current) setFileLoading(false);
    }
  };

  const handleOpenDiff = async (relPath?: string) => {
    if (!workspaceFolder) return;
    const reqId = ++diffReqRef.current;
    setSelectedDiffPath(relPath || '(all unstaged)');
    setDiffText('');
    setDiffLoading(true);
    try {
      const diff = await window.vesper.getWorkspaceGitDiff(relPath, workspaceFolder);
      if (reqId === diffReqRef.current) setDiffText(diff);
    } catch (err) {
      if (reqId === diffReqRef.current) {
        setDiffText(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (reqId === diffReqRef.current) setDiffLoading(false);
    }
  };

  const handleRunCommand = async (rawCmd?: string) => {
    const cmd = (rawCmd ?? cmdInput).trim();
    if (!cmd || !workspaceFolder || cmdRunning) return;
    if (!rawCmd) setCmdInput('');
    setCmdRunning(true);
    try {
      const result = await window.vesper.runWorkspaceCommand(cmd, workspaceFolder);
      setTerminalLog((prev) => [
        ...prev,
        { id: `${Date.now()}-${Math.random()}`, command: cmd, result },
      ]);
      void loadSnapshot();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setTerminalLog((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${Math.random()}`,
          command: cmd,
          result: { exitCode: -1, stdout: '', stderr: message, durationMs: 0 },
        },
      ]);
    } finally {
      setCmdRunning(false);
    }
  };

  const toggleDir = (rel: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(rel)) next.delete(rel);
      else next.add(rel);
      return next;
    });
  };

  const renderTree = (nodes: WorkspaceNode[], depth = 0) =>
    nodes.map((node) => {
      if (node.type === 'dir') {
        const isOpen = expandedDirs.has(node.relativePath);
        return (
          <div key={node.relativePath}>
            <button
              onClick={() => toggleDir(node.relativePath)}
              style={{ paddingLeft: `${10 + depth * 14}px` }}
              className="w-full flex items-center gap-1.5 py-1 pr-2 rounded-lg text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] text-left"
            >
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
              )}
              <Folder className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
              <span className="truncate">{node.name}</span>
            </button>
            {isOpen && node.children && node.children.length > 0 && renderTree(node.children, depth + 1)}
          </div>
        );
      }

      const active = selectedFile === node.relativePath;
      return (
        <button
          key={node.relativePath}
          onClick={() => void handleOpenFile(node.relativePath)}
          style={{ paddingLeft: `${24 + depth * 14}px` }}
          className={`w-full flex items-center justify-between gap-2 py-1 pr-2.5 rounded-lg text-[12.5px] text-left transition-colors ${
            active
              ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <FileCode2 className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
            <span className="truncate">{node.name}</span>
          </span>
        </button>
      );
    });

  const folderName = workspaceFolder ? workspaceFolder.split(/[/\\]/).pop() || workspaceFolder : null;
  const dirtyFiles = snapshot?.dirtyFiles || [];

  return (
    <aside className="h-full flex flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
      {/* Header */}
      <div className="h-11 px-3.5 flex items-center justify-between border-b border-[var(--border-subtle)] shrink-0 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={onPickFolder}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)] min-w-0"
            title={workspaceFolder || 'Select workspace folder'}
          >
            <FolderOpen className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
            <span className="truncate">{folderName || 'Select folder'}</span>
          </button>

          {snapshot?.gitBranch && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] shrink-0">
              <GitBranch className="w-3 h-3 text-[var(--accent)]" />
              <span className="truncate max-w-[90px]">{snapshot.gitBranch}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => void loadSnapshot()}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title="Refresh workspace"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title="Close workspace panel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mx-2 mt-2 px-2.5 py-1.5 rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[11.5px] text-[var(--danger)] flex items-center justify-between gap-2 shrink-0">
          <span className="truncate" title={errorMsg}>
            {errorMsg}
          </span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="p-0.5 rounded hover:bg-[var(--danger-soft)] shrink-0"
            title="Dismiss"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {!workspaceFolder ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-12 h-12 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center mb-3">
            <FolderOpen className="w-6 h-6 text-[var(--accent)]" />
          </div>
          <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
            {mode === 'code' ? 'Code Workspace' : 'Cowork Workspace'}
          </h3>
          <p className="text-[12.5px] text-[var(--text-muted)] mt-1.5 max-w-[270px] leading-relaxed">
            Choose a local folder so Vesper can read files, make targeted edits, inspect Git diffs, and run commands.
          </p>
          <button
            onClick={onPickFolder}
            className="mt-4 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--on-accent)] text-[13px] font-medium transition-colors"
          >
            Select working folder
          </button>
        </div>
      ) : (
        <>
          {/* Mode Tabs */}
          <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center gap-1 shrink-0">
            <button
              onClick={() => setTab('files')}
              className={`px-2.5 py-1 rounded-lg text-[12px] font-medium transition-colors ${
                tab === 'files'
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Files
            </button>
            <button
              onClick={() => {
                setTab('changes');
                if (!selectedDiffPath) void handleOpenDiff();
              }}
              className={`px-2.5 py-1 rounded-lg text-[12px] font-medium flex items-center gap-1.5 transition-colors ${
                tab === 'changes'
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>Changes</span>
              {dirtyFiles.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10.5px]">
                  {dirtyFiles.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setTab('terminal')}
              className={`px-2.5 py-1 rounded-lg text-[12px] font-medium flex items-center gap-1.5 transition-colors ${
                tab === 'terminal'
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Terminal</span>
            </button>
          </div>

          {/* Tab Body */}
          {tab === 'files' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className={`${selectedFile ? 'h-[45%] border-b border-[var(--border-subtle)]' : 'flex-1'} overflow-y-auto p-2`}>
                {snapshot?.tree?.length ? (
                  renderTree(snapshot.tree)
                ) : (
                  <div className="p-3 text-[12px] text-[var(--text-muted)]">
                    {loading ? 'Loading files…' : 'Folder is empty.'}
                  </div>
                )}
              </div>

              {selectedFile && (
                <div className="flex-1 min-h-0 flex flex-col bg-[var(--code-bg)]">
                  <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[var(--bg-elevated)] shrink-0">
                    <span className="text-[11.5px] font-mono text-[var(--text-primary)] truncate">
                      {selectedFile}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => {
                          void navigator.clipboard.writeText(selectedFile);
                          setCopiedPath(true);
                          setTimeout(() => setCopiedPath(false), 1400);
                        }}
                        className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
                        title="Copy relative path"
                      >
                        {copiedPath ? (
                          <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => onInsertPrompt(`Inspect \`${selectedFile}\` and explain or improve it.`)}
                        className="px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium hover:opacity-90"
                      >
                        Ask Vesper
                      </button>
                      <button
                        onClick={() => setSelectedFile(null)}
                        className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-auto p-3 font-mono text-[11.5px] leading-relaxed select-text">
                    {fileLoading ? (
                      <div className="flex items-center gap-2 text-[var(--text-muted)]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Reading file…</span>
                      </div>
                    ) : (
                      <pre className="whitespace-pre text-[var(--text-primary)]">
                        {fileContent}
                      </pre>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'changes' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="max-h-[40%] overflow-y-auto p-2 border-b border-[var(--border-subtle)] space-y-1">
                {dirtyFiles.length === 0 ? (
                  <div className="p-3 text-[12px] text-[var(--text-muted)] flex items-center gap-2">
                    <GitCommitHorizontal className="w-4 h-4" />
                    <span>Working tree is clean (or not a Git repository).</span>
                  </div>
                ) : (
                  dirtyFiles.map((f) => (
                    <button
                      key={f.path}
                      onClick={() => void handleOpenDiff(f.path)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[12px] text-left transition-colors ${
                        selectedDiffPath === f.path
                          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                          : 'hover:bg-[var(--bg-hover)]/60 text-[var(--text-secondary)]'
                      }`}
                    >
                      <span className="truncate font-mono">{f.path}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10.5px] font-mono shrink-0 ${
                          f.status.includes('?') || f.status.includes('A')
                            ? 'bg-[var(--success-soft)] text-[var(--success)]'
                            : f.status.includes('D')
                              ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                              : 'bg-[var(--warning-soft)] text-[var(--warning)]'
                        }`}
                      >
                        {f.status}
                      </span>
                    </button>
                  ))
                )}
              </div>

              <div className="flex-1 min-h-0 flex flex-col bg-[var(--code-bg)]">
                <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-elevated)] shrink-0">
                  <span className="text-[11.5px] font-mono text-[var(--text-secondary)] truncate">
                    {selectedDiffPath || 'Git Diff'}
                  </span>
                  {dirtyFiles.length > 0 && (
                    <button
                      onClick={() => onInsertPrompt('Review the current Git diff and summarize any issues or next steps.')}
                      className="px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium"
                    >
                      Review diff
                    </button>
                  )}
                </div>
                <div className="flex-1 overflow-auto p-3 font-mono text-[11.5px] leading-relaxed select-text">
                  {diffLoading ? (
                    <div className="flex items-center gap-2 text-[var(--text-muted)]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Loading diff…</span>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {(diffText || 'Select a changed file to inspect diff.').split('\n').map((line, i) => {
                        const cls =
                          line.startsWith('+') && !line.startsWith('+++')
                            ? 'bg-[var(--success-soft)] text-[var(--success)]'
                            : line.startsWith('-') && !line.startsWith('---')
                              ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                              : line.startsWith('@@')
                                ? 'text-sky-400'
                                : 'text-[var(--text-secondary)]';
                        return (
                          <div key={i} className={`px-1.5 whitespace-pre ${cls}`}>
                            {line}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'terminal' && (
            <div className="flex-1 min-h-0 flex flex-col bg-[var(--code-bg)]">
              <div className="px-2.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex flex-wrap gap-1.5 shrink-0">
                {['git status', 'npm test', 'npm run build', 'npx tsc --noEmit'].map((preset) => (
                  <button
                    key={preset}
                    onClick={() => void handleRunCommand(preset)}
                    disabled={cmdRunning}
                    className="px-2 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11px] font-mono text-[var(--text-secondary)]"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-3 font-mono text-[11.5px] select-text">
                {terminalLog.length === 0 ? (
                  <div className="text-[var(--text-muted)]">
                    Run commands directly in <span className="text-[var(--text-primary)]">{folderName}</span>.
                  </div>
                ) : (
                  terminalLog.map((entry) => (
                    <div key={entry.id} className="space-y-1 border-b border-[var(--border-subtle)]/60 pb-2.5 last:border-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-primary)] font-semibold">
                          $ {entry.command}
                        </span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] ${
                            entry.result.exitCode === 0
                              ? 'bg-[var(--success-soft)] text-[var(--success)]'
                              : 'bg-[var(--danger-soft)] text-[var(--danger)]'
                          }`}
                        >
                          exit {entry.result.exitCode} · {entry.result.durationMs}ms
                        </span>
                      </div>
                      {entry.result.stdout && (
                        <pre className="whitespace-pre-wrap text-[var(--text-secondary)]">
                          {entry.result.stdout}
                        </pre>
                      )}
                      {entry.result.stderr && (
                        <pre className="whitespace-pre-wrap text-[var(--danger)]">
                          {entry.result.stderr}
                        </pre>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleRunCommand();
                }}
                className="p-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center gap-2 shrink-0"
              >
                <input
                  value={cmdInput}
                  onChange={(e) => setCmdInput(e.target.value)}
                  placeholder="Run command (e.g. git log -n 5)..."
                  className="flex-1 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-[12px] font-mono outline-none focus:border-[var(--border-strong)]"
                />
                <button
                  type="submit"
                  disabled={cmdRunning || !cmdInput.trim()}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--on-accent)] text-[12px] flex items-center gap-1 disabled:opacity-50"
                >
                  {cmdRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                </button>
              </form>
            </div>
          )}
        </>
      )}
    </aside>
  );
};
