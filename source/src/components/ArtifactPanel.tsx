import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Code2, Copy, Download, ExternalLink, Eye, FolderOpen, Maximize2, Minimize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import mermaid from 'mermaid';
import hljs from 'highlight.js';
import { ArtifactItem } from '../../shared/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ArtifactPanelProps {
  artifact: ArtifactItem;
  versions: ArtifactItem[];
  onSelectVersion: (artifact: ArtifactItem) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onClose: () => void;
}

function buildReactSrcDoc(code: string): string {
  const transformed = code
    .replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '')
    .replace(/export\s+default\s+function\s+(\w+)/g, 'function $1')
    .replace(/export\s+default\s+/g, 'const __VesperDefault__ = ');

  const fnMatch = /export\s+default\s+function\s+(\w+)/.exec(code);
  const compName = fnMatch?.[1] || 'App';

  return `<!doctype html>
<html>
<head>
  <meta charset="UTF-8" />
  <script src="https://cdn.tailwindcss.com"></script>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <style>
    body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #ffffff; color: #141413; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script type="text/babel">
    const { useState, useEffect, useMemo, useRef, useCallback, useReducer } = React;
    try {
      ${transformed}
      const Target = typeof __VesperDefault__ !== 'undefined' ? __VesperDefault__ : (typeof ${compName} !== 'undefined' ? ${compName} : null);
      if (Target) {
        ReactDOM.createRoot(document.getElementById('root')).render(<Target />);
      } else {
        document.getElementById('root').innerHTML = '<div style="padding:24px;color:#666">No default React component found. Switch to Code view to inspect.</div>';
      }
    } catch (err) {
      document.getElementById('root').innerHTML = '<pre style="padding:16px;color:#dc2626;white-space:pre-wrap;">' + String(err) + '</pre>';
    }
  </script>
</body>
</html>`;
}

function buildSandboxedSvgDocument(svg: string, background = 'transparent'): string {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    html, body { margin: 0; width: 100%; height: 100%; background: ${background}; }
    body { display: flex; align-items: center; justify-content: center; overflow: auto; }
    svg { max-width: 100%; max-height: 100%; height: auto; width: auto; display: block; }
  </style>
</head>
<body>${svg}</body>
</html>`;
}

const MermaidPreview: React.FC<{ code: string }> = ({ code }) => {
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setSvg(null);
    mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'strict' });
    const id = `vesper-mermaid-${Math.random().toString(36).slice(2)}`;
    mermaid
      .render(id, code)
      .then(({ svg: renderedSvg }) => {
        if (active) {
          setSvg(renderedSvg);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [code]);

  if (error) {
    return (
      <div className="p-6 text-[13px] text-[var(--danger)] font-mono whitespace-pre-wrap">
        Mermaid render error: {error}
      </div>
    );
  }
  if (!svg) {
    return (
      <div className="p-6 text-[13px] text-[var(--text-muted)] flex items-center justify-center min-h-full bg-white">
        Rendering diagram…
      </div>
    );
  }
  return (
    <div className="p-6 flex items-center justify-center min-h-full bg-white">
      <iframe
        title="Mermaid diagram preview"
        sandbox=""
        srcDoc={buildSandboxedSvgDocument(svg, '#ffffff')}
        className="w-full h-[60vh] min-h-[360px] border-0 bg-white"
      />
    </div>
  );
};

export const ArtifactPanel: React.FC<ArtifactPanelProps> = ({
  artifact,
  versions,
  onSelectVersion,
  isFullscreen,
  onToggleFullscreen,
  onClose,
}) => {
  const canPreview = artifact.type !== 'code';
  const [tab, setTab] = useState<'preview' | 'code'>(canPreview ? 'preview' : 'code');
  const [copied, setCopied] = useState(false);
  const [svgScale, setSvgScale] = useState(1);

  useEffect(() => {
    setTab(artifact.type !== 'code' ? 'preview' : 'code');
    setSvgScale(1);
  }, [artifact.id, artifact.type]);

  const highlightedCode = useMemo(() => {
    try {
      const lang = artifact.language || (artifact.type === 'react' ? 'tsx' : artifact.type);
      if (lang && hljs.getLanguage(lang)) {
        return hljs.highlight(artifact.content, { language: lang }).value;
      }
      return hljs.highlightAuto(artifact.content).value;
    } catch {
      return artifact.content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
  }, [artifact.content, artifact.language, artifact.type]);

  const handleCopy = () => {
    void navigator.clipboard.writeText(artifact.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const videoMeta = useMemo(() => {
    if (artifact.type !== 'video') return null;
    try {
      return JSON.parse(artifact.content) as { outputPath?: string; summary?: string };
    } catch {
      return { outputPath: artifact.content.trim(), summary: '' };
    }
  }, [artifact.content, artifact.type]);

  const officeMeta = useMemo(() => {
    if (artifact.type !== 'docx' && artifact.type !== 'xlsx' && artifact.type !== 'pptx') return null;
    try {
      return JSON.parse(artifact.content) as {
        outputPath?: string;
        args?: Record<string, unknown>;
        summary?: string;
      };
    } catch {
      return { outputPath: '', args: {}, summary: artifact.content };
    }
  }, [artifact.content, artifact.type]);

  const handleDownload = () => {
    if (artifact.type === 'video' && videoMeta?.outputPath) {
      void window.vesper.saveFileCopy(videoMeta.outputPath);
      return;
    }
    if (officeMeta?.outputPath) {
      void window.vesper.saveFileCopy(officeMeta.outputPath);
      return;
    }
    const extMap: Record<string, string> = {
      html: 'html',
      react: 'tsx',
      svg: 'svg',
      mermaid: 'mmd',
      markdown: 'md',
      code: artifact.language || 'txt',
    };
    const ext = extMap[artifact.type] || 'txt';
    const blob = new Blob([artifact.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${artifact.identifier || 'artifact'}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
      {/* Artifact Header */}
      <div className="h-12 px-4 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="v-eyebrow v-eyebrow-xs hidden sm:inline shrink-0">Artifact</span>
          <span className="font-display text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] truncate">
            {artifact.title}
          </span>
          {versions.length > 1 && (
            <select
              value={artifact.id}
              onChange={(e) => {
                const found = versions.find((v) => v.id === e.target.value);
                if (found) onSelectVersion(found);
              }}
              className="px-2 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-[11px] text-[var(--text-secondary)] outline-none"
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1">
          {canPreview && artifact.type !== 'video' && !officeMeta && (
            <div className="flex items-center rounded-lg bg-[var(--bg-surface)] p-0.5 border border-[var(--border-subtle)] mr-1">
              <button
                onClick={() => setTab('preview')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors ${
                  tab === 'preview'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Preview
              </button>
              <button
                onClick={() => setTab('code')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors ${
                  tab === 'code'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                Code
              </button>
            </div>
          )}

          <button
            onClick={handleCopy}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title="Copy content"
          >
            {copied ? <Check className="w-4 h-4 text-[var(--success)]" /> : <Copy className="w-4 h-4" />}
          </button>
          <button
            onClick={handleDownload}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title="Download file"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleFullscreen}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title={isFullscreen ? 'Exit fullscreen' : 'Expand fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title="Close Artifacts panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Artifact Body */}
      <div className="flex-1 overflow-auto bg-[var(--bg-elevated)]">
        {tab === 'code' || !canPreview ? (
          <pre className="p-4 m-0 min-h-full bg-[var(--code-block-bg)] text-[var(--code-block-text)] font-mono text-[12.5px] leading-relaxed overflow-auto select-text">
            <code dangerouslySetInnerHTML={{ __html: highlightedCode }} />
          </pre>
        ) : artifact.type === 'html' ? (
          <iframe
            title={artifact.title}
            srcDoc={artifact.content}
            sandbox="allow-scripts allow-forms allow-modals"
            className="w-full h-full border-0 bg-white"
          />
        ) : artifact.type === 'react' ? (
          <iframe
            title={artifact.title}
            srcDoc={buildReactSrcDoc(artifact.content)}
            sandbox="allow-scripts"
            className="w-full h-full border-0 bg-white"
          />
        ) : artifact.type === 'svg' ? (
          <div className="relative p-6 min-h-full flex items-center justify-center bg-white overflow-auto">
            <div className="absolute top-3 right-3 flex items-center gap-1 rounded-lg border border-neutral-200 bg-white/90 p-1 shadow-xs text-neutral-700">
              <button
                onClick={() => setSvgScale((s) => Math.max(0.4, +(s - 0.2).toFixed(1)))}
                className="p-1 rounded hover:bg-neutral-100"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] px-1 font-medium">{Math.round(svgScale * 100)}%</span>
              <button
                onClick={() => setSvgScale((s) => Math.min(3, +(s + 0.2).toFixed(1)))}
                className="p-1 rounded hover:bg-neutral-100"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
            <div
              style={{ transform: `scale(${svgScale})`, transformOrigin: 'center' }}
              className="transition-transform w-[min(80vw,900px)] h-[65vh] min-h-[360px]"
            >
              <iframe
                title={`${artifact.title} SVG preview`}
                sandbox=""
                srcDoc={buildSandboxedSvgDocument(artifact.content)}
                className="w-full h-full border-0 bg-transparent"
              />
            </div>
          </div>
        ) : artifact.type === 'video' && videoMeta?.outputPath ? (
          <div className="h-full flex flex-col items-center justify-center p-6 bg-black gap-4">
            <video
              key={videoMeta.outputPath}
              controls
              playsInline
              src={`vesper-media://local?path=${encodeURIComponent(videoMeta.outputPath)}`}
              className="max-w-full max-h-[72vh] rounded-xl border border-white/10 bg-black shadow-2xl"
            />
            <div className="flex items-center gap-2.5 flex-wrap justify-center">
              <button
                type="button"
                onClick={() => void window.vesper.saveFileCopy(videoMeta.outputPath!)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] text-[12.5px] font-medium hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Save Video As…
              </button>
              <button
                type="button"
                onClick={() => void window.vesper.revealInFolder(videoMeta.outputPath!)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-[12.5px] font-medium hover:bg-[var(--bg-hover)] transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Show in Folder
              </button>
            </div>
            {videoMeta.summary && (
              <p className="text-[12px] text-[var(--text-muted)] text-center max-w-md">
                {videoMeta.summary.replace(/\s*Path:.*$/, '')}
              </p>
            )}
          </div>
        ) : officeMeta ? (
          <div className="h-full flex flex-col bg-[var(--bg-canvas)]">
            <div className="px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[12px] text-[var(--text-muted)] truncate">
                {officeMeta.outputPath || officeMeta.summary}
              </span>
              {officeMeta.outputPath && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void window.vesper.openFilePath(officeMeta.outputPath!)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--accent)] text-[var(--on-accent)] text-[12px] font-medium hover:bg-[var(--accent-hover)] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open in {artifact.type === 'docx' ? 'Word' : artifact.type === 'xlsx' ? 'Excel' : 'PowerPoint'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.vesper.saveFileCopy(officeMeta.outputPath!)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Save As
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.vesper.revealInFolder(officeMeta.outputPath!)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
            <div className="flex-1 overflow-auto p-6 space-y-5">
              {artifact.type === 'docx' && (
                <div className="max-w-2xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-white text-[#141413] p-8 shadow-sm space-y-4">
                  <h1 className="text-2xl font-bold">{String(officeMeta.args?.title || artifact.title)}</h1>
                  {(Array.isArray(officeMeta.args?.sections) ? officeMeta.args.sections : []).map(
                    (sec: Record<string, unknown>, i: number) => (
                      <div key={i} className="space-y-2">
                        {typeof sec.heading === 'string' && sec.heading && (
                          <h2 className="text-lg font-semibold mt-3">{sec.heading}</h2>
                        )}
                        {(Array.isArray(sec.paragraphs) ? sec.paragraphs : []).map((p: unknown, j: number) => (
                          <p key={j} className="text-[14px] leading-relaxed">{String(p)}</p>
                        ))}
                        {Array.isArray(sec.bullets) && sec.bullets.length > 0 && (
                          <ul className="list-disc pl-5 space-y-1 text-[14px]">
                            {sec.bullets.map((b: unknown, j: number) => (
                              <li key={j}>{String(b)}</li>
                            ))}
                          </ul>
                        )}
                        {Array.isArray(sec.table) && sec.table.length > 0 && (
                          <table className="w-full border-collapse border border-neutral-300 text-[13px] my-2">
                            <tbody>
                              {(sec.table as unknown[][]).map((row, rIdx) => (
                                <tr key={rIdx} className={rIdx === 0 ? 'bg-neutral-100 font-semibold' : ''}>
                                  {(Array.isArray(row) ? row : [row]).map((cell, cIdx) => (
                                    <td key={cIdx} className="border border-neutral-300 px-2.5 py-1.5">
                                      {String(cell ?? '')}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    )
                  )}
                </div>
              )}

              {artifact.type === 'xlsx' && (
                <div className="space-y-6">
                  {(Array.isArray(officeMeta.args?.sheets) ? officeMeta.args.sheets : []).map(
                    (sh: { name?: string; rows?: unknown[][] }, sIdx: number) => (
                      <div key={sIdx} className="rounded-xl border border-[var(--border-subtle)] overflow-hidden bg-[var(--bg-surface)]">
                        <div className="px-3.5 py-2 bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)] text-[12.5px] font-semibold text-[var(--text-primary)]">
                          {sh.name || `Sheet ${sIdx + 1}`}
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-[12.5px]">
                            <tbody>
                              {(Array.isArray(sh.rows) ? sh.rows : []).map((row, rIdx) => (
                                <tr key={rIdx} className={rIdx === 0 ? 'bg-[var(--bg-elevated)]/70 font-semibold' : 'border-t border-[var(--border-subtle)]'}>
                                  {(Array.isArray(row) ? row : [row]).map((cell, cIdx) => (
                                    <td key={cIdx} className="px-3 py-1.5 border-r border-[var(--border-subtle)] last:border-r-0 text-[var(--text-primary)]">
                                      {String(cell ?? '')}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}

              {artifact.type === 'pptx' && (
                <div className="max-w-2xl mx-auto space-y-4">
                  <div
                    className="rounded-2xl border border-white/10 p-8 text-center shadow-md"
                    style={{
                      background:
                        officeMeta.args?.theme === 'light' || officeMeta.args?.theme === 'corporate'
                          ? '#F8FAFC'
                          : officeMeta.args?.theme === 'ocean'
                            ? '#0B192C'
                            : officeMeta.args?.theme === 'sunset'
                              ? '#1E1024'
                              : '#141413',
                      color:
                        officeMeta.args?.theme === 'light' || officeMeta.args?.theme === 'corporate'
                          ? '#0F172A'
                          : '#FFFFFF',
                    }}
                  >
                    <div className="text-xl font-bold">{String(officeMeta.args?.title || artifact.title)}</div>
                    {typeof officeMeta.args?.subtitle === 'string' && officeMeta.args.subtitle && (
                      <div className="text-[14px] opacity-75 mt-2">{officeMeta.args.subtitle}</div>
                    )}
                    <div className="flex items-center justify-center gap-2 mt-3 text-[11px] opacity-65">
                      {typeof officeMeta.args?.theme === 'string' && <span>Theme: {officeMeta.args.theme}</span>}
                      {typeof officeMeta.args?.transition === 'string' && <span>· Transition: {officeMeta.args.transition}</span>}
                      {typeof officeMeta.args?.animation === 'string' && <span>· Animation: {officeMeta.args.animation}</span>}
                    </div>
                  </div>
                  {(Array.isArray(officeMeta.args?.slides) ? officeMeta.args.slides : []).map(
                    (
                      sl: {
                        title?: string;
                        subtitle?: string;
                        layout?: string;
                        bullets?: string[];
                        left_bullets?: string[];
                        right_bullets?: string[];
                        background_color?: string;
                        background_gradient?: { from?: string; to?: string };
                        notes?: string;
                      },
                      idx: number
                    ) => {
                      const isLight = officeMeta.args?.theme === 'light' || officeMeta.args?.theme === 'corporate';
                      const bgStyle = sl.background_gradient?.from && sl.background_gradient?.to
                        ? `linear-gradient(135deg, ${sl.background_gradient.from}, ${sl.background_gradient.to})`
                        : sl.background_color || (isLight ? '#FFFFFF' : '#141413');
                      return (
                        <div
                          key={idx}
                          className="rounded-2xl border border-white/10 p-6 shadow-md"
                          style={{ background: bgStyle, color: isLight && !sl.background_color ? '#0F172A' : '#FFFFFF' }}
                        >
                          <div className="text-[11px] uppercase tracking-wider opacity-60 mb-1">
                            Slide {idx + 2} {sl.layout ? `· ${sl.layout.replace('_', ' ')}` : ''}
                          </div>
                          <div className="text-[17px] font-semibold mb-3">{sl.title}</div>
                          {sl.layout === 'two_column' ? (
                            <div className="grid grid-cols-2 gap-4 text-[13px] opacity-90">
                              <ul className="space-y-1.5">
                                {(Array.isArray(sl.left_bullets) ? sl.left_bullets : []).map((b, i) => (
                                  <li key={i}>• {b}</li>
                                ))}
                              </ul>
                              <ul className="space-y-1.5">
                                {(Array.isArray(sl.right_bullets) ? sl.right_bullets : []).map((b, i) => (
                                  <li key={i}>• {b}</li>
                                ))}
                              </ul>
                            </div>
                          ) : (
                            <ul className="space-y-1.5 text-[13.5px] opacity-90">
                              {(Array.isArray(sl.bullets) ? sl.bullets : []).map((b, bIdx) => (
                                <li key={bIdx}>• {b}</li>
                              ))}
                            </ul>
                          )}
                          {sl.notes && (
                            <div className="mt-4 pt-2.5 border-t border-white/10 text-[11.5px] opacity-65">
                              Notes: {sl.notes}
                            </div>
                          )}
                        </div>
                      );
                    }
                  )}
                </div>
              )}
            </div>
          </div>
        ) : artifact.type === 'mermaid' ? (
          <MermaidPreview code={artifact.content} />
        ) : (
          <div className="p-6 max-w-2xl mx-auto">
            <MarkdownRenderer content={artifact.content} />
          </div>
        )}
      </div>
    </div>
  );
};
