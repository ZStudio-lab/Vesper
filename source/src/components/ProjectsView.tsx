import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  FileText,
  LayoutGrid,
  MessageSquarePlus,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { Conversation, Project } from '../../shared/types';

interface ProjectsViewProps {
  projects: Project[];
  conversations: Conversation[];
  onUpsertProject: (project: Project) => void | Promise<void>;
  onDeleteProject: (id: string) => void | Promise<void>;
  onNewChatInProject: (projectId: string) => void;
  onSelectConversation: (id: string) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  conversations,
  onUpsertProject,
  onDeleteProject,
  onNewChatInProject,
  onSelectConversation,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [sortAlpha, setSortAlpha] = useState(false);

  const selectedProject = projects.find((p) => p.id === selectedId) || null;
  const [draftInstructions, setDraftInstructions] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const openProject = (p: Project) => {
    setSelectedId(p.id);
    setDraftName(p.name);
    setDraftDesc(p.description);
    setDraftInstructions(p.instructions);
    setErrorMsg(null);
  };

  const handleCreate = async () => {
    if (!newName.trim() || busyAction) return;
    setErrorMsg(null);
    const now = Date.now();
    const proj: Project = {
      id: uuidv4(),
      name: newName.trim(),
      description: newDesc.trim(),
      instructions: '',
      knowledgeFiles: [],
      createdAt: now,
      updatedAt: now,
    };
    setBusyAction('create');
    try {
      await onUpsertProject(proj);
      setCreating(false);
      setNewName('');
      setNewDesc('');
      openProject(proj);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveDetails = async () => {
    if (!selectedProject || busyAction) return;
    setErrorMsg(null);
    setBusyAction('save');
    try {
      await onUpsertProject({
        ...selectedProject,
        name: draftName.trim() || selectedProject.name,
        description: draftDesc.trim(),
        instructions: draftInstructions,
        updatedAt: Date.now(),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddKnowledge = async () => {
    if (!selectedProject || busyAction) return;
    setErrorMsg(null);
    setBusyAction('knowledge');
    try {
      const files = await window.vesper.pickFiles();
      if (!files.length) return;
      await onUpsertProject({
        ...selectedProject,
        knowledgeFiles: [...selectedProject.knowledgeFiles, ...files],
        updatedAt: Date.now(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveKnowledge = async (fileId: string) => {
    if (!selectedProject || busyAction) return;
    setErrorMsg(null);
    setBusyAction('knowledge');
    try {
      await onUpsertProject({
        ...selectedProject,
        knowledgeFiles: selectedProject.knowledgeFiles.filter((x) => x.id !== fileId),
        updatedAt: Date.now(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    if (busyAction) return;
    setErrorMsg(null);
    setBusyAction('delete');
    try {
      await onDeleteProject(projectId);
      setSelectedId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const errorBanner = errorMsg ? (
    <div className="mb-5 px-3.5 py-2 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[12.5px] text-[var(--danger)] flex items-center justify-between gap-3">
      <span className="min-w-0 break-words">{errorMsg}</span>
      <button
        type="button"
        onClick={() => setErrorMsg(null)}
        className="shrink-0 text-[12px] underline hover:no-underline"
      >
        Dismiss
      </button>
    </div>
  ) : null;

  if (selectedProject) {
    const projectChats = conversations.filter((c) => c.projectId === selectedProject.id);

    return (
      <div className="h-full overflow-y-auto px-8 py-8 max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <button
            onClick={() => setSelectedId(null)}
            className="flex items-center gap-1.5 text-[13.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="w-4 h-4" />
            All Projects
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={() => onNewChatInProject(selectedProject.id)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] text-[13px] font-medium hover:bg-[var(--accent-hover)] transition-colors"
            >
              <MessageSquarePlus className="w-4 h-4" />
              New Chat in Project
            </button>
            <button
              onClick={() => void handleDeleteProject(selectedProject.id)}
              disabled={busyAction !== null}
              className="p-2 rounded-xl border border-[var(--border-subtle)] text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-40"
              title="Delete project"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
        {errorBanner}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Chats & Metadata */}
          <div className="lg:col-span-2 space-y-5">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 space-y-3">
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                className="w-full font-display text-2xl font-semibold bg-transparent outline-none text-[var(--text-primary)] select-text"
                placeholder="Project name"
              />
              <input
                value={draftDesc}
                onChange={(e) => setDraftDesc(e.target.value)}
                className="w-full text-[13.5px] bg-transparent outline-none text-[var(--text-secondary)] select-text"
                placeholder="Short description..."
              />
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                    Project Instructions
                  </h3>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    Automatically applied as system instructions to every chat in this project.
                  </p>
                </div>
                <button
                  onClick={() => void handleSaveDetails()}
                  disabled={busyAction !== null}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-primary)] disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savedNotice ? 'Saved!' : 'Save'}
                </button>
              </div>
              <textarea
                value={draftInstructions}
                onChange={(e) => setDraftInstructions(e.target.value)}
                rows={7}
                placeholder="e.g., You are an expert TypeScript architect working on Vesper..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[13.5px] text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)] select-text"
              />
            </div>

            {/* Project Chats */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
              <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-3">
                Chats in {selectedProject.name} ({projectChats.length})
              </h3>
              {projectChats.length === 0 ? (
                <p className="text-[13px] text-[var(--text-muted)]">
                  No chats in this project yet. Start one above!
                </p>
              ) : (
                <div className="space-y-1.5">
                  {projectChats.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => onSelectConversation(c.id)}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] text-left transition-colors"
                    >
                      <span className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                        {c.title}
                      </span>
                      <span className="text-[11.5px] text-[var(--text-muted)] shrink-0 ml-3">
                        {c.messages.length} msgs
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Project Knowledge */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 h-fit space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  Project Knowledge
                </h3>
                <p className="text-[12px] text-[var(--text-muted)]">
                  Context files injected into every chat
                </p>
              </div>
              <button
                onClick={() => void handleAddKnowledge()}
                disabled={busyAction !== null}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-[12px] font-medium hover:opacity-90 disabled:opacity-40"
              >
                <Upload className="w-3.5 h-3.5" />
                Add
              </button>
            </div>

            {selectedProject.knowledgeFiles.length === 0 ? (
              <div className="py-8 text-center border border-dashed border-[var(--border-subtle)] rounded-xl text-[12.5px] text-[var(--text-muted)]">
                Add code files, docs, or specs for persistent project context.
              </div>
            ) : (
              <div className="space-y-2">
                {selectedProject.knowledgeFiles.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                          {f.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {Math.max(1, Math.round(f.size / 1024))} KB
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => void handleRemoveKnowledge(f.id)}
                      disabled={busyAction !== null}
                      className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--danger)] disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const displayedProjects = projects
    .filter((p) => !query.trim() || p.name.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (sortAlpha ? a.name.localeCompare(b.name) : b.updatedAt - a.updatedAt));

  return (
    <div className="w-full h-full flex flex-col overflow-y-auto px-8 py-8 max-w-5xl mx-auto">
      <div className="flex items-end justify-between gap-6 mb-6 shrink-0">
        <div>
          <div className="v-eyebrow mb-2">Workspace</div>
          <h1 className="font-display text-[28px] font-semibold leading-none text-[var(--text-primary)] tracking-[-0.03em]">
            Projects
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {searchOpen && (
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects..."
              className="w-44 px-3 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[13px] outline-none"
            />
          )}
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            title="Search projects"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSortAlpha((v) => !v)}
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            title={sortAlpha ? 'Sort by recent' : 'Sort A-Z'}
          >
            <ArrowUpDown className="w-4 h-4" />
          </button>
          <button
            onClick={() => setCreating(true)}
            className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--on-accent)] text-[13px] font-semibold hover:bg-[var(--accent-hover)] transition-colors"
          >
            New project
          </button>
        </div>
      </div>

      {errorBanner}

      {creating && (
        <div className="mb-6 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-5 space-y-3">
          <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">Create Project</h3>
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Project name (e.g., Vesper Roadmap, Tax Prep, Codebase Docs)"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[14px] outline-none focus:border-[var(--accent)]"
          />
          <input
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Optional description"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[13.5px] outline-none focus:border-[var(--accent)]"
          />
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setCreating(false)}
              className="px-3.5 py-1.5 rounded-lg text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
            <button
              onClick={() => void handleCreate()}
              disabled={!newName.trim() || busyAction !== null}
              className="px-4 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--on-accent)] text-[13px] font-medium hover:bg-[var(--accent-hover)] disabled:opacity-40"
            >
              {busyAction === 'create' ? 'Creating…' : 'Create'}
            </button>
          </div>
        </div>
      )}

      {displayedProjects.length === 0 && !creating ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-16">
          <LayoutGrid className="w-9 h-9 text-[var(--text-muted)] stroke-[1.3] mb-4" />
          <p className="text-[15px] font-medium text-[var(--text-primary)]">
            Looking to start a project?
          </p>
          <p className="text-[13px] text-[var(--text-muted)] mt-1.5 max-w-xs leading-relaxed">
            Upload materials, set custom instructions, and organize conversations in one space.
          </p>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="mt-4 px-4 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[13px] font-medium text-[var(--text-primary)] transition-colors"
          >
            New project
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedProjects.map((p) => {
            const count = conversations.filter((c) => c.projectId === p.id).length;
            return (
              <button
                key={p.id}
                onClick={() => openProject(p)}
                className="text-left rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] p-5 transition-all flex flex-col justify-between min-h-[140px]"
              >
                <div>
                  <div className="text-[15px] font-semibold text-[var(--text-primary)] truncate">
                    {p.name}
                  </div>
                  <p className="text-[13px] text-[var(--text-secondary)] mt-1 line-clamp-2">
                    {p.description || 'No description'}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between text-[11.5px] text-[var(--text-muted)]">
                  <span>{count} chats</span>
                  <span>{p.knowledgeFiles.length} files</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
