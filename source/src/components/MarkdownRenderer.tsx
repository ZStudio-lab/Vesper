import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import hljs from 'highlight.js';
import 'highlight.js/styles/github-dark.css';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Info,
  Lightbulb,
  OctagonAlert,
  WrapText,
} from 'lucide-react';
import { ArtifactType, WebCitation } from '../../shared/types';
import { mapMimeToArtifactType } from '../utils/artifacts';
import { normalizeLatexDelimiters, replaceEmojiShortcodes } from '../utils/emoji';

interface MarkdownRendererProps {
  content: string;
  citations?: WebCitation[];
  onOpenCodeAsArtifact?: (title: string, type: ArtifactType, language: string, content: string) => void;
}

const CodeBlock: React.FC<{
  language: string;
  code: string;
  onOpenAsArtifact?: (title: string, type: ArtifactType, language: string, content: string) => void;
}> = ({ language, code, onOpenAsArtifact }) => {
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(false);

  const highlighted = useMemo(() => {
    try {
      if (language && hljs.getLanguage(language)) {
        return hljs.highlight(code, { language }).value;
      }
      return hljs.highlightAuto(code).value;
    } catch {
      return code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
  }, [code, language]);

  const handleCopy = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const canPreviewArtifact =
    onOpenAsArtifact &&
    (code.split('\n').length >= 8 || ['html', 'svg', 'mermaid', 'jsx', 'tsx'].includes(language));

  return (
    <div
      className="my-3 max-w-full rounded-xl overflow-hidden border border-[var(--border-default)] shadow-[var(--shadow-tile)]"
      style={{ backgroundColor: 'var(--code-block-bg)', color: 'var(--code-block-text)' }}
    >
      <div
        className="flex items-center justify-between px-3.5 py-2 border-b border-white/[0.06] text-[11px] text-[#9aa3b2]"
        style={{ backgroundColor: 'var(--code-block-header)' }}
      >
        <span className="font-mono uppercase tracking-[0.1em]">{language || 'text'}</span>
        <div className="flex items-center gap-1">
          {canPreviewArtifact && (
            <button
              onClick={() =>
                onOpenAsArtifact(
                  `${(language || 'Code').toUpperCase()} Snippet`,
                  mapMimeToArtifactType('', language),
                  language || 'text',
                  code
                )
              }
              className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-white/10 text-[var(--code-accent)] transition-colors"
              title="Open in Artifacts pane"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Preview</span>
            </button>
          )}
          <button
            onClick={() => setWrap((v) => !v)}
            className={`p-1 rounded-md hover:bg-white/10 transition-colors ${
              wrap ? 'text-[var(--code-accent)]' : 'hover:text-white'
            }`}
            title="Toggle line wrapping"
          >
            <WrapText className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleCopy}
            className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-white/10 hover:text-white transition-colors"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <pre
        className={`p-3.5 text-[12.5px] leading-relaxed font-mono m-0 max-w-full ${
          wrap ? 'whitespace-pre-wrap break-words' : 'overflow-x-auto'
        }`}
      >
        <code dangerouslySetInnerHTML={{ __html: highlighted }} />
      </pre>
    </div>
  );
};

const CALLOUT_STYLES: Record<
  string,
  { label: string; border: string; bg: string; text: string; Icon: React.FC<{ className?: string }> }
> = {
  NOTE: {
    label: 'Note',
    border: 'border-[#3b82f6]/30',
    bg: 'bg-[#3b82f6]/[0.08]',
    text: 'text-[#2563eb] dark:text-[#93c5fd]',
    Icon: Info,
  },
  TIP: {
    label: 'Tip',
    border: 'border-[#10b981]/30',
    bg: 'bg-[#10b981]/[0.08]',
    text: 'text-[#047857] dark:text-[#6ee7b7]',
    Icon: Lightbulb,
  },
  IMPORTANT: {
    label: 'Important',
    border: 'border-[#8b5cf6]/30',
    bg: 'bg-[#8b5cf6]/[0.08]',
    text: 'text-[#6d28d9] dark:text-[#c4b5fd]',
    Icon: Flame,
  },
  WARNING: {
    label: 'Warning',
    border: 'border-[#f59e0b]/35',
    bg: 'bg-[#f59e0b]/[0.09]',
    text: 'text-[#b45309] dark:text-[#fcd34d]',
    Icon: AlertTriangle,
  },
  CAUTION: {
    label: 'Caution',
    border: 'border-[#ef4444]/35',
    bg: 'bg-[#ef4444]/[0.08]',
    text: 'text-[#b91c1c] dark:text-[#fca5a5]',
    Icon: OctagonAlert,
  },
};

function extractPlainText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractPlainText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractPlainText(node.props.children);
  }
  return '';
}

const STOP_WORDS = new Set([
  'the', 'of', 'and', 'for', 'in', 'on', 'at', 'to', 'site', 'official', 'page', 'web', 'source',
]);

function shortHostLabel(url: string, fallback: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return fallback;
  }
}

function resolveBracketCitations(markdown: string, citations?: WebCitation[]): string {
  if (!citations || citations.length === 0) return markdown;

  // Preserve fenced code blocks untouched
  const parts = markdown.split(/(```[\s\S]*?```)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      return part.replace(/\[([^\]\n]{1,70})\](?!\(|:)/g, (full, rawLabel: string) => {
        const label = rawLabel.trim();
        if (!label || /^[x\s!]$/i.test(label) || label.startsWith('!')) return full;

        // Numeric citation [1], [2], ...
        if (/^\d+$/.test(label)) {
          const cit = citations[Number(label) - 1];
          if (!cit) return full;
          const shortTitle = cit.title.length > 26 ? `${cit.title.slice(0, 24)}…` : cit.title;
          return `[${shortTitle}](${cit.url})`;
        }

        // Keyword match against known citations
        const tokens = label
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
        if (tokens.length === 0) return full;

        let best: WebCitation | null = null;
        let bestScore = 0;
        for (const c of citations) {
          const hay = `${c.title} ${c.url}`.toLowerCase();
          let score = 0;
          for (const t of tokens) {
            if (hay.includes(t)) score += 1;
          }
          if (score > bestScore) {
            bestScore = score;
            best = c;
          }
        }
        if (best && bestScore > 0) {
          const display = label.length > 28 ? `${label.slice(0, 26)}…` : label;
          return `[${display}](${best.url})`;
        }
        return full;
      });
    })
    .join('');
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  citations,
  onOpenCodeAsArtifact,
}) => {
  const prepared = useMemo(
    () =>
      resolveBracketCitations(
        normalizeLatexDelimiters(replaceEmojiShortcodes(content)),
        citations
      ),
    [content, citations]
  );

  const citationUrls = useMemo(
    () => new Set((citations || []).map((c) => c.url.replace(/\/$/, '').toLowerCase())),
    [citations]
  );

  return (
    <div className="vesper-prose min-w-0 max-w-full">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          table: ({ children }) => (
            <div className="table-scroll">
              <table>{children}</table>
            </div>
          ),
          a: ({ href, children }) => {
            const normHref = (href || '').replace(/\/$/, '').toLowerCase();
            const isCitationPill = Boolean(
              href &&
                /^https?:\/\//i.test(href) &&
                (citationUrls.has(normHref) || (citations && citations.length > 0))
            );

            if (isCitationPill && href) {
              const txt = extractPlainText(children).trim();
              const label = txt || shortHostLabel(href, href);
              return (
                <a
                  href={href}
                  onClick={(e) => {
                    e.preventDefault();
                    void window.vesper.openExternal(href);
                  }}
                  title={href}
                  style={{
                    textDecoration: 'none',
                    color: 'var(--text-muted)',
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-[1px] mx-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:!text-[var(--text-primary)] font-mono text-[10.5px] leading-tight align-baseline transition-colors max-w-[180px] truncate"
                >
                  <span className="truncate">{label}</span>
                </a>
              );
            }

            return (
              <a
                href={href}
                onClick={(e) => {
                  e.preventDefault();
                  if (href) void window.vesper.openExternal(href);
                }}
              >
                {children}
              </a>
            );
          },
          blockquote: ({ children }) => {
            const plain = extractPlainText(children).trim();
            const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*([\s\S]*)/i.exec(plain);
            if (match) {
              const kind = match[1].toUpperCase();
              const style = CALLOUT_STYLES[kind];
              if (style) {
                const Icon = style.Icon;
                return (
                  <div
                    className={`my-3 rounded-xl border ${style.border} ${style.bg} px-4 py-3 text-[13.5px]`}
                  >
                    <div className={`flex items-center gap-1.5 font-semibold mb-1 ${style.text}`}>
                      <Icon className="w-4 h-4" />
                      <span>{style.label}</span>
                    </div>
                    <div className="text-[var(--text-primary)] whitespace-pre-wrap">
                      {match[2]}
                    </div>
                  </div>
                );
              }
            }
            return <blockquote>{children}</blockquote>;
          },
          code: ({ className, children, ...props }) => {
            const match = /language-(\w+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');
            if (!isBlock) {
              return (
                <code className={className} {...props}>
                  {children}
                </code>
              );
            }
            return (
              <CodeBlock
                language={match?.[1] || ''}
                code={text}
                onOpenAsArtifact={onOpenCodeAsArtifact}
              />
            );
          },
        }}
      >
        {prepared}
      </ReactMarkdown>
    </div>
  );
};
