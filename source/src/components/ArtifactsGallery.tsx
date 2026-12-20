import React, { useMemo, useState } from 'react';
import { Code2, FileText, Globe, Image as ImageIcon, Layers, Search, Sparkles } from 'lucide-react';
import { ArtifactItem, Conversation } from '../../shared/types';
import { extractConversationArtifacts } from '../utils/artifacts';

interface ArtifactsGalleryProps {
  conversations: Conversation[];
  onOpenArtifactInChat: (conversationId: string, artifact: ArtifactItem) => void;
}

export const ArtifactsGallery: React.FC<ArtifactsGalleryProps> = ({
  conversations,
  onOpenArtifactInChat,
}) => {
  const [query, setQuery] = useState('');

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

  const filtered = allArtifacts.filter(
    (a) =>
      a.title.toLowerCase().includes(query.toLowerCase()) ||
      a.chatTitle.toLowerCase().includes(query.toLowerCase()) ||
      a.type.toLowerCase().includes(query.toLowerCase())
  );

  const iconFor = (t: ArtifactItem['type']) => {
    if (t === 'html') return <Globe className="w-4 h-4 text-[var(--accent)]" />;
    if (t === 'react') return <Sparkles className="w-4 h-4 text-[var(--accent)]" />;
    if (t === 'svg') return <ImageIcon className="w-4 h-4 text-[var(--accent)]" />;
    if (t === 'mermaid') return <Layers className="w-4 h-4 text-[var(--accent)]" />;
    if (t === 'markdown') return <FileText className="w-4 h-4 text-[var(--accent)]" />;
    return <Code2 className="w-4 h-4 text-[var(--accent)]" />;
  };

  return (
    <div className="h-full overflow-y-auto px-8 py-8 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <div className="v-eyebrow mb-2">Workspace</div>
          <h1 className="font-display text-[28px] font-semibold leading-none text-[var(--text-primary)] tracking-[-0.03em]">
            Artifacts
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-2">
            All interactive apps, diagrams, SVGs, and code generated across your chats.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter artifacts..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[13.5px] outline-none focus:border-[var(--border-strong)]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-default)] py-16 text-center">
          <Layers className="w-10 h-10 text-[var(--text-muted)] mx-auto mb-3" />
          <p className="text-[14.5px] font-medium text-[var(--text-primary)]">No artifacts yet</p>
          <p className="text-[13px] text-[var(--text-muted)] mt-1">
            Ask Vesper to build a React app, HTML page, SVG, or Mermaid diagram to see it here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((a) => (
            <button
              key={a.id}
              onClick={() => onOpenArtifactInChat(a.conversationId, a)}
              className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] p-4 transition-colors space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center">
                  {iconFor(a.type)}
                </div>
                <span className="px-1.5 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  {a.type} · v{a.version}
                </span>
              </div>
              <div>
                <div className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                  {a.title}
                </div>
                <div className="text-[12px] text-[var(--text-muted)] truncate mt-0.5">
                  From: {a.chatTitle}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
