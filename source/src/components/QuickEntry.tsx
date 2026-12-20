import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Camera,
  FileText,
  Globe,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { Attachment, ProviderConfig, ProviderId } from '../../shared/types';
import { VesperMark } from './VesperMark';
import {
  getDefaultDictationLanguage,
  RealtimeDictationSession,
  resamplePcmTo16k,
} from '../utils/realtimeTranscription';

export const QuickEntry: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [coworkMode, setCoworkMode] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState<ProviderId>('anthropic');
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [isDark, setIsDark] = useState(true);

  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micStatus, setMicStatus] = useState<string | null>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const stopMicRef = useRef<(() => void) | null>(null);
  const cancelMicRef = useRef<(() => void) | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const dictationSessionRef = useRef<RealtimeDictationSession | null>(null);
  const teardownCaptureRef = useRef<() => void>(() => {});
  const lastProgrammaticTextRef = useRef<string | null>(null);
  const sendAfterStopRef = useRef(false);
  const attachmentsRef = useRef<Attachment[]>([]);
  attachmentsRef.current = attachments;
  const basePromptRef = useRef('');
  const micStartingRef = useRef(false);
  const mountedRef = useRef(true);
  const submitPromptRef = useRef<(text: string) => void>(() => {});

  const syncBootstrap = useCallback(() => {
    void window.vesper.bootstrap().then((data) => {
      const s = data.settings;
      const dark =
        s.theme === 'dark'
          ? true
          : s.theme === 'light'
            ? false
            : window.matchMedia('(prefers-color-scheme: dark)').matches;
      setIsDark(dark);
      document.documentElement.classList.toggle('dark', dark);

      setSelectedProviderId(s.defaultProviderId);
      const prov = (data.providers as ProviderConfig[]).find((p) => p.id === s.defaultProviderId);
      const mObj = prov?.models.find((m) => m.id === s.defaultModel);
      setSelectedModel(mObj?.id || s.defaultModel || '');
    });
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('quick-entry-root');
    syncBootstrap();
    textareaRef.current?.focus();

    const onWinFocus = () => {
      syncBootstrap();
      requestAnimationFrame(() => textareaRef.current?.focus());
    };
    const onWinBlur = () => {
      cancelMicRef.current?.();
    };
    const unsubOpened = window.vesper.onQuickEntryOpened(() => {
      onWinFocus();
    });
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelMicRef.current?.();
        window.vesper.closeQuickEntry();
      }
    };
    window.addEventListener('focus', onWinFocus);
    window.addEventListener('blur', onWinBlur);
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => {
      document.documentElement.classList.remove('quick-entry-root');
      window.removeEventListener('focus', onWinFocus);
      window.removeEventListener('blur', onWinBlur);
      window.removeEventListener('keydown', onGlobalKeyDown);
      unsubOpened();
    };
  }, [syncBootstrap]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelMicRef.current?.();
      dictationSessionRef.current?.cancel();
      dictationSessionRef.current = null;
      teardownCaptureRef.current();
    };
  }, []);

  // Dynamically size transparent Electron window to wrap the floating capsule cleanly
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const targetH = Math.ceil(el.getBoundingClientRect().height) + 20;
      window.vesper.resizeQuickEntry(targetH);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [prompt]);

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

  const submitPrompt = (textToSend: string) => {
    const latestAttachments = attachmentsRef.current;
    if (latestAttachments.some((a) => Boolean(a.processingStatus))) return;
    if (!textToSend.trim() && latestAttachments.length === 0) return;
    window.vesper.submitQuickEntry({
      prompt: textToSend.trim(),
      attachments: latestAttachments,
      webSearchEnabled,
      coworkMode,
      providerId: selectedProviderId,
      model: selectedModel || undefined,
    });
    lastProgrammaticTextRef.current = '';
    setPrompt('');
    setAttachments([]);
  };
  submitPromptRef.current = submitPrompt;

  const handleSubmit = () => {
    if (listening && stopMicRef.current) {
      // Enter while dictating: flush the live transcript, then submit it.
      sendAfterStopRef.current = true;
      stopMicRef.current();
      return;
    }
    if (transcribing) return;
    submitPrompt(prompt);
  };

  const handlePromptChange = (val: string) => {
    if (listening && dictationSessionRef.current && val !== lastProgrammaticTextRef.current) {
      dictationSessionRef.current.rebaseText(val);
      lastProgrammaticTextRef.current = val;
      basePromptRef.current = val;
    }
    setPrompt(val);
  };

  const handlePickFiles = async () => {
    try {
      const files = await window.vesper.pickFiles();
      if (files.length) {
        setAttachments((prev) => [...prev, ...files]);
        for (const att of files) {
          if (att.kind === 'video' && att.processingStatus) {
            void processVideoAttachment(att);
          }
        }
      }
    } catch (err) {
      console.error('Failed to pick files:', err);
    }
    textareaRef.current?.focus();
  };

  const handleScreenshot = async () => {
    try {
      const shot = await window.vesper.captureScreen();
      if (shot) setAttachments((prev) => [...prev, shot]);
    } catch (err) {
      console.error('Failed to capture screen:', err);
    }
    textareaRef.current?.focus();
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
              name: `pasted-${Date.now()}.png`,
              mimeType: file.type,
              size: file.size,
              kind: 'image',
              dataUrl: String(reader.result),
            },
          ]);
        };
        reader.readAsDataURL(file);
      }
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files || []);
    for (const f of files) {
      const isImg = f.type.startsWith('image/');
      if (f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi)$/i.test(f.name)) {
        const nativePath = (f as File & { path?: string }).path;
        const tempAtt: Attachment = {
          id: uuidv4(),
          name: f.name,
          mimeType: f.type || 'video/mp4',
          size: f.size,
          kind: 'video',
          filePath: nativePath,
          processingStatus: 'Processing…',
        };
        setAttachments((prev) => [...prev, tempAtt]);
        void processVideoAttachment(tempAtt, f);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setAttachments((prev) => [
          ...prev,
          {
            id: uuidv4(),
            name: f.name,
            mimeType: f.type || 'application/octet-stream',
            size: f.size,
            kind: isImg ? 'image' : 'text',
            ...(isImg ? { dataUrl: String(reader.result) } : { textContent: String(reader.result) }),
          },
        ]);
      };
      reader.onerror = () => console.error('Failed to read dropped file:', f.name);
      if (isImg) reader.readAsDataURL(f);
      else reader.readAsText(f);
    }
  };

  const toggleMic = async () => {
    if (listening && stopMicRef.current) {
      stopMicRef.current();
      return;
    }
    if (transcribing || micStartingRef.current) return;

    micStartingRef.current = true;
    setMicStatus(null);
    sendAfterStopRef.current = false;
    const basePrompt = prompt;
    basePromptRef.current = basePrompt;
    lastProgrammaticTextRef.current = prompt;

    try {
      void window.vesper.prepareDictation?.().catch(() => {});
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        return;
      }
      const ctx = new AudioContext();
      if (ctx.state === 'suspended') await ctx.resume();
      if (!mountedRef.current) {
        void ctx.close().catch(() => {});
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        return;
      }
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const silent = ctx.createGain();
      silent.gain.value = 0;

      let stopped = false;
      const teardownCapture = () => {
        proc.onaudioprocess = null;
        try {
          proc.disconnect();
        } catch {
          // ignore
        }
        try {
          silent.disconnect();
        } catch {
          // ignore
        }
        try {
          src.disconnect();
        } catch {
          // ignore
        }
        void ctx.close().catch(() => {});
        stream.getTracks().forEach((t) => t.stop());
        if (streamRef.current === stream) streamRef.current = null;
        teardownCaptureRef.current = () => {};
      };
      teardownCaptureRef.current = teardownCapture;

      const session = new RealtimeDictationSession({
        language: getDefaultDictationLanguage(),
        baseText: basePrompt,
        transcribe: (wavBase64, lang, isFinal) =>
          window.vesper.transcribeAudio(wavBase64, lang, isFinal),
        onText: (fullText) => {
          lastProgrammaticTextRef.current = fullText;
          setPrompt(fullText);
        },
        onError: (message) => {
          setMicStatus(message);
          setTimeout(() => setMicStatus((cur) => (cur === message ? null : cur)), 4000);
        },
      });
      dictationSessionRef.current = session;

      proc.onaudioprocess = (ev) => {
        if (stopped) return;
        session.pushAudio(resamplePcmTo16k(ev.inputBuffer.getChannelData(0), ctx.sampleRate));
      };
      src.connect(proc);
      proc.connect(silent);
      silent.connect(ctx.destination);

      stopMicRef.current = () => {
        if (stopped) return;
        stopped = true;
        stopMicRef.current = null;
        cancelMicRef.current = null;
        teardownCapture();
        setListening(false);
        setTranscribing(true);
        void (async () => {
          try {
            const res = await session.finish();
            if (dictationSessionRef.current === session) dictationSessionRef.current = null;
            if (res.error) {
              const base = basePromptRef.current;
              setPrompt(base);
              lastProgrammaticTextRef.current = base;
              setMicStatus(res.error);
              setTimeout(() => setMicStatus((cur) => (cur === res.error ? null : cur)), 4500);
              return;
            }
            if (!res.spokenText.trim()) {
              const base = basePromptRef.current;
              setPrompt(base);
              lastProgrammaticTextRef.current = base;
              const msg = 'No speech detected — try speaking closer to the mic.';
              setMicStatus(msg);
              setTimeout(() => setMicStatus((cur) => (cur === msg ? null : cur)), 3000);
              return;
            }
            lastProgrammaticTextRef.current = res.text;
            setPrompt(res.text);
            if (sendAfterStopRef.current) {
              sendAfterStopRef.current = false;
              submitPromptRef.current(res.text);
            } else {
              textareaRef.current?.focus();
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Voice transcription failed.';
            const base = basePromptRef.current;
            setPrompt(base);
            lastProgrammaticTextRef.current = base;
            setMicStatus(msg);
            setTimeout(() => setMicStatus((cur) => (cur === msg ? null : cur)), 4000);
          } finally {
            setTranscribing(false);
          }
        })();
      };

      cancelMicRef.current = () => {
        if (stopped) return;
        stopped = true;
        session.cancel();
        if (dictationSessionRef.current === session) dictationSessionRef.current = null;
        stopMicRef.current = null;
        cancelMicRef.current = null;
        teardownCapture();
        setListening(false);
        sendAfterStopRef.current = false;
        lastProgrammaticTextRef.current = basePromptRef.current;
        setPrompt(basePromptRef.current);
      };

      setListening(true);
      textareaRef.current?.focus();
    } catch {
      teardownCaptureRef.current();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      dictationSessionRef.current?.cancel();
      dictationSessionRef.current = null;
      stopMicRef.current = null;
      cancelMicRef.current = null;
      setListening(false);
      const msg = 'Microphone access denied or no mic detected.';
      setMicStatus(msg);
      setTimeout(() => setMicStatus((cur) => (cur === msg ? null : cur)), 4000);
    } finally {
      micStartingRef.current = false;
    }
  };

  const hasProcessing = attachments.some((a) => Boolean(a.processingStatus));
  const hasContent = Boolean(prompt.trim() || attachments.length > 0) && !hasProcessing;
  const actionsVisible = hasContent || webSearchEnabled || coworkMode || listening || transcribing;

  return (
    <div
      className="w-screen p-2.5 bg-transparent"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      <div
        ref={cardRef}
        className={`group w-full rounded-2xl border transition-colors overflow-hidden ${
          isDark
            ? 'bg-[#161616]/95 border-[#2e2e2e] shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-2xl'
            : 'bg-white/95 border-[#d5dae5] shadow-[0_12px_36px_rgba(15,23,42,0.18)] backdrop-blur-2xl'
        }`}
      >
        {attachments.length > 0 && (
          <div className="px-4 pt-3 pb-1 flex flex-wrap gap-2">
            {attachments.map((att) => {
              if (att.kind === 'image' && att.dataUrl) {
                return (
                  <div
                    key={att.id}
                    className="relative group/att w-20 h-20 rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0"
                    title={att.name}
                  >
                    <img src={att.dataUrl} alt={att.name} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center opacity-0 group-hover/att:opacity-100 transition-opacity cursor-pointer"
                      title="Remove"
                    >
                      <X className="w-3 h-3" />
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
                    className="relative group/att w-28 h-20 rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 flex flex-col justify-between shrink-0"
                    title={att.name}
                  >
                    <div className="truncate text-[10.5px] font-medium text-[var(--text-primary)] pr-4">
                      {att.name}
                    </div>
                    {att.processingStatus ? (
                      <div className="w-full inline-flex items-center justify-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[9.5px] font-medium text-[var(--text-secondary)]">
                        <Loader2 className="w-2.5 h-2.5 animate-spin text-[var(--accent)] shrink-0" />
                        <span className="truncate">Processing…</span>
                      </div>
                    ) : (
                      <div className="w-full inline-flex items-center justify-center px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[9.5px] font-medium text-[var(--text-secondary)]">
                        {dur ? `${ext} · ${dur}` : ext}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center opacity-0 group-hover/att:opacity-100 transition-opacity cursor-pointer"
                      title="Remove"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              }
              return (
                <div
                  key={att.id}
                  className="relative group/att w-20 h-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 flex flex-col items-center justify-center gap-1 shrink-0"
                  title={att.name}
                >
                  <FileText className="w-5 h-5 text-[var(--accent)] shrink-0" />
                  <span className="w-full text-[10.5px] text-center text-[var(--text-secondary)] line-clamp-2 break-all leading-tight">
                    {att.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center opacity-0 group-hover/att:opacity-100 transition-opacity cursor-pointer"
                    title="Remove"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {micStatus && (
          <div className="px-4 pt-2 -mb-0.5 text-[11.5px] text-[var(--warning)] truncate" title={micStatus}>
            {micStatus}
          </div>
        )}

        {/* Quick Entry input row */}
        <div className="min-h-[52px] px-4 py-1.5 flex items-center gap-3">
          <div
            className="drag-region shrink-0 flex items-center justify-center py-1 cursor-grab active:cursor-grabbing"
            title="Drag Quick Entry"
          >
            <VesperMark size={20} />
          </div>

          <textarea
            ref={textareaRef}
            rows={1}
            value={prompt}
            onChange={(e) => handlePromptChange(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                window.vesper.closeQuickEntry();
              }
            }}
            placeholder={
              listening
                ? 'Listening — speak now…'
                : transcribing
                  ? 'Finishing transcript…'
                  : 'What can I help you with today?'
            }
            className="no-drag flex-1 min-w-0 py-1.5 bg-transparent outline-none resize-none text-[15px] leading-[1.4] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] select-text"
          />

          {/* Compact right actions: whisper-quiet until hovered or active */}
          <div
            className={`no-drag flex items-center gap-1 shrink-0 transition-opacity duration-150 ${
              actionsVisible
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={() => void handlePickFiles()}
              className="p-1.5 rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              title="Attach files"
            >
              <Paperclip className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleScreenshot()}
              className="p-1.5 rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              title="Capture screenshot"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setWebSearchEnabled((v) => !v)}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                webSearchEnabled
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
              title="Web search"
            >
              <Globe className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !coworkMode;
                setCoworkMode(next);
                if (next) setWebSearchEnabled(true);
              }}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                coworkMode
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
              title="Cowork mode"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void toggleMic()}
              disabled={transcribing}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                listening
                  ? 'bg-[var(--danger-soft)] text-[var(--danger)] animate-pulse'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
              title={listening ? 'Stop dictation' : transcribing ? 'Transcribing…' : 'Voice dictation'}
            >
              {transcribing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
              ) : listening ? (
                <MicOff className="w-3.5 h-3.5" />
              ) : (
                <Mic className="w-3.5 h-3.5" />
              )}
            </button>

            {hasContent && (
              <button
                type="button"
                onClick={handleSubmit}
                className="ml-0.5 w-7 h-7 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--on-accent)] flex items-center justify-center transition-colors cursor-pointer"
                title="Send (Enter)"
              >
                <ArrowUp className="w-3.5 h-3.5 stroke-[2.25]" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
