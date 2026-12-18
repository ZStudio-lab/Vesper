/**
 * Realtime dictation session.
 *
 * Captures 16 kHz mono PCM blocks from the microphone, continuously transcribes
 * the active speech segment while the user is talking, commits stable text at
 * natural pauses and supports a final quality pass when dictation stops.
 *
 * Works with any transcription backend exposed by `window.vesper.transcribeAudio`
 * (local whisper.cpp server, OpenAI/Groq Whisper, Gemini audio, Windows Speech).
 */

export const DICTATION_SAMPLE_RATE = 16000;

export interface TranscriptionResult {
  text: string;
  engine?: string;
  error?: string;
}

export interface DictationTextUpdate {
  committedText: string;
  partialText: string;
  engine: string | null;
  isFinal: boolean;
}

export interface DictationFinishResult {
  /** Full composer text: original base text + committed + final segment. */
  text: string;
  /** Spoken text only (without the pre-existing base text). */
  spokenText: string;
  engine: string | null;
  error?: string;
  heardSpeech: boolean;
}

export interface RealtimeDictationOptions {
  language?: string;
  baseText?: string;
  transcribe: (
    wavBase64: string,
    language?: string,
    finalPass?: boolean
  ) => Promise<TranscriptionResult>;
  onText: (fullText: string, update: DictationTextUpdate) => void;
  onSpeechChange?: (speaking: boolean, heardSpeech: boolean) => void;
  onError?: (message: string) => void;
  /** Minimum delay between completed partial passes. */
  partialIntervalMs?: number;
  /** Minimum amount of new speech audio before scheduling another partial pass. */
  minPartialAudioMs?: number;
  /** Silence duration that commits the current segment and starts a fresh one. */
  commitSilenceMs?: number;
  /** Hard cap for one uncommitted segment before it is force-committed. */
  maxSegmentMs?: number;
}

const FRESH_PARTIAL_SAMPLES = Math.floor(DICTATION_SAMPLE_RATE * 0.1);
const DEFAULT_OPTIONS = {
  partialIntervalMs: 150,
  minPartialAudioMs: 250,
  commitSilenceMs: 850,
  maxSegmentMs: 10_000,
};

/** Resample a mono float block from the AudioContext rate to 16 kHz. */
export function resamplePcmTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (!input.length) return new Float32Array(0);
  if (Math.abs(inputSampleRate - DICTATION_SAMPLE_RATE) < 1) {
    return new Float32Array(input);
  }
  const ratio = inputSampleRate / DICTATION_SAMPLE_RATE;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const idx = i * ratio;
    const i0 = Math.floor(idx);
    const i1 = Math.min(input.length - 1, i0 + 1);
    const frac = idx - i0;
    out[i] = input[i0] * (1 - frac) + input[i1] * frac;
  }
  return out;
}

/** Encode mono float PCM as a 16-bit PCM WAV file, returned as base64. */
export function encodePcm16WavBase64(
  samples: Float32Array,
  sampleRate = DICTATION_SAMPLE_RATE
): string {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  // Encode the complete WAV (header + PCM data); dropping the header makes
  // Whisper/HTTP reject the payload as an invalid audio file.
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function joinWords(left: string, right: string): string {
  const a = left.trimEnd();
  const b = right.trim();
  if (!a) return b;
  if (!b) return a;
  return `${a} ${b}`;
}

/** Pick a fast concrete dictation language on first run (e.g. "en" instead of
 *  "auto") so local Whisper skips per-request language detection. */
export function getDefaultDictationLanguage(): string {
  try {
    const stored = localStorage.getItem('vesper:dictationLang');
    if (stored && stored !== 'auto') return stored;
    if (stored === 'auto') return 'auto';
  } catch {
    // ignore storage access failures
  }
  try {
    const base = (navigator.language || 'en').toLowerCase().split('-')[0];
    const supported = ['en', 'es', 'fr', 'de', 'hi', 'ja', 'zh', 'ar'];
    return supported.includes(base) ? base : 'auto';
  } catch {
    return 'en';
  }
}

/** Compose the visible composer value from base text plus live transcript. */
export function composeDictationText(
  baseText: string,
  committedText: string,
  partialText: string
): string {
  const spoken = joinWords(committedText, partialText);
  if (!spoken) return baseText;
  if (!baseText) return spoken;
  return /[\s\n]$/.test(baseText) ? `${baseText}${spoken}` : `${baseText} ${spoken}`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export class RealtimeDictationSession {
  private readonly language: string;
  private baseText: string;
  private readonly transcribe: RealtimeDictationOptions['transcribe'];
  private readonly onText: RealtimeDictationOptions['onText'];
  private readonly onSpeechChange?: RealtimeDictationOptions['onSpeechChange'];
  private readonly onError?: RealtimeDictationOptions['onError'];
  private readonly partialIntervalMs: number;
  private readonly minPartialSamples: number;
  private readonly commitSilenceMs: number;
  private readonly maxSegmentSamples: number;
  private readonly preRollSamples = Math.floor(DICTATION_SAMPLE_RATE * 0.35);

  private segments: Float32Array[] = [];
  private segSamples = 0;
  private segHeardSpeech = false;
  private heardSpeechEver = false;
  private speaking = false;
  private lastVoiceAt = 0;

  private ambientRms = 0;
  private hasAmbientSample = false;
  private calibrationBlocks = 0;

  private committedText = '';
  private partialText = '';
  private engine: string | null = null;

  private lastPartialSegSamples = 0;
  private lastPartialHadText = false;
  private lastPartialFinishedAt = 0;
  private nextPartialAt = 0;
  private lastRequestMs = 0;
  private lastErrorNotifiedAt = 0;

  private seq = 0;
  private activePartial: {
    seq: number;
    promise: Promise<TranscriptionResult>;
  } | null = null;
  private commitPromise: Promise<void> | null = null;
  private committing = false;
  private finalizing = false;
  private closed = false;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(options: RealtimeDictationOptions) {
    this.language = options.language || 'auto';
    this.baseText = options.baseText || '';
    this.transcribe = options.transcribe;
    this.onText = options.onText;
    this.onSpeechChange = options.onSpeechChange;
    this.onError = options.onError;
    this.partialIntervalMs = options.partialIntervalMs ?? DEFAULT_OPTIONS.partialIntervalMs;
    this.minPartialSamples = Math.floor(
      (DICTATION_SAMPLE_RATE * (options.minPartialAudioMs ?? DEFAULT_OPTIONS.minPartialAudioMs)) / 1000
    );
    this.commitSilenceMs =
      options.commitSilenceMs ?? DEFAULT_OPTIONS.commitSilenceMs;
    this.maxSegmentSamples = Math.floor(
      (DICTATION_SAMPLE_RATE * (options.maxSegmentMs ?? DEFAULT_OPTIONS.maxSegmentMs)) / 1000
    );
    this.lastVoiceAt = Date.now();
    this.timer = setInterval(() => this.tick(), 80);
  }

  /** Feed a block of mono 16 kHz PCM captured from the microphone. */
  pushAudio(pcm16k: Float32Array): void {
    if (this.closed || this.finalizing || !pcm16k.length) return;
    const now = Date.now();

    let sumSq = 0;
    for (let i = 0; i < pcm16k.length; i++) sumSq += pcm16k[i] * pcm16k[i];
    const rms = Math.sqrt(sumSq / pcm16k.length);

    if (this.calibrationBlocks < 6) {
      this.calibrationBlocks++;
      // Track the quietest warm-up block so speaking immediately after clicking
      // the mic is not mistaken for the room's noise floor.
      if (!this.hasAmbientSample || rms < this.ambientRms) {
        this.ambientRms = rms;
        this.hasAmbientSample = true;
      }
    }
    const threshold = Math.min(0.02, Math.max(0.004, this.ambientRms * 1.8));
    const isTalking = rms > threshold;

    if (isTalking) {
      this.heardSpeechEver = true;
      this.segHeardSpeech = true;
      this.lastVoiceAt = now;
      if (!this.speaking) {
        this.speaking = true;
        this.onSpeechChange?.(true, true);
      }
    } else if (this.speaking && now - this.lastVoiceAt > 320) {
      this.speaking = false;
      this.onSpeechChange?.(false, this.heardSpeechEver);
    }

    this.segments.push(new Float32Array(pcm16k));
    this.segSamples += pcm16k.length;

    // While waiting for the first word, keep only a short pre-roll so leading
    // silence is never sent to the recognizer.
    if (!this.segHeardSpeech && this.segSamples > this.preRollSamples) {
      this.trimFront(this.segSamples - this.preRollSamples);
    }
  }

  hasHeardSpeech(): boolean {
    return this.heardSpeechEver;
  }

  getFullText(): string {
    return composeDictationText(this.baseText, this.committedText, this.partialText);
  }

  /**
   * Rebase live transcript state when the user manually edits the composer
   * mid-dictation. The edited value becomes the new base and the in-flight
   * partial segment is dropped so it cannot duplicate text.
   */
  rebaseText(newBaseText: string): void {
    if (this.closed || this.finalizing) return;
    this.baseText = newBaseText;
    this.committedText = '';
    this.partialText = '';
    this.clearSegment();
  }

  /** Stop listening, flush the last words and resolve with the final text. */
  async finish(): Promise<DictationFinishResult> {
    if (this.closed || this.finalizing) {
      return {
        text: this.getFullText(),
        spokenText: joinWords(this.committedText, this.partialText),
        engine: this.engine,
        heardSpeech: this.heardSpeechEver,
      };
    }
    this.finalizing = true;
    this.stopTimer();
    if (this.speaking) {
      this.speaking = false;
      this.onSpeechChange?.(false, this.heardSpeechEver);
    }

    if (this.commitPromise) {
      try {
        await this.commitPromise;
      } catch {
        // ignore commit errors; final pass below still flushes remaining audio
      }
    }
    if (this.closed) {
      return {
        text: this.getFullText(),
        spokenText: joinWords(this.committedText, this.partialText),
        engine: this.engine,
        heardSpeech: this.heardSpeechEver,
      };
    }

    const inFlight =
      this.activePartial && this.activePartial.seq === this.seq
        ? this.activePartial
        : null;
    if (inFlight) {
      await Promise.race([inFlight.promise.catch(() => null), delay(2200)]);
    }
    if (this.closed) {
      return {
        text: this.getFullText(),
        spokenText: joinWords(this.committedText, this.partialText),
        engine: this.engine,
        heardSpeech: this.heardSpeechEver,
      };
    }

    let errorMsg: string | undefined;
    if (this.segHeardSpeech && this.segSamples > 0) {
      const freshPartial =
        this.lastPartialHadText &&
        this.segSamples - this.lastPartialSegSamples <= FRESH_PARTIAL_SAMPLES &&
        Boolean(this.partialText.trim());
      let text = '';
      if (freshPartial) {
        text = this.partialText.trim();
      } else {
        const pcm = this.snapshotAll();
        const res = await this.runTranscription(pcm, true);
        if (this.closed) {
          return {
            text: this.getFullText(),
            spokenText: joinWords(this.committedText, this.partialText),
            engine: this.engine,
            heardSpeech: this.heardSpeechEver,
          };
        }
        if (res.engine) this.engine = res.engine;
        text = (res.text || '').trim() || this.partialText.trim();
        if (!text && res.error) errorMsg = res.error;
      }
      if (text) this.committedText = joinWords(this.committedText, text);
    }

    this.segments = [];
    this.segSamples = 0;
    this.partialText = '';
    this.lastPartialSegSamples = 0;
    this.lastPartialHadText = false;
    this.seq++;
    this.closed = true;

    const text = this.getFullText();
    const spokenText = this.committedText.trim();
    if (spokenText) {
      this.onText(text, {
        committedText: spokenText,
        partialText: '',
        engine: this.engine,
        isFinal: true,
      });
    }

    if (!spokenText && !errorMsg) {
      errorMsg = this.heardSpeechEver
        ? 'Could not transcribe speech. Try again or check your microphone.'
        : undefined;
    }

    return {
      text,
      spokenText,
      engine: this.engine,
      error: errorMsg,
      heardSpeech: this.heardSpeechEver,
    };
  }

  /** Abort dictation and discard everything without emitting updates. */
  cancel(): void {
    if (this.closed) return;
    this.closed = true;
    this.finalizing = true;
    this.seq++;
    this.stopTimer();
    this.segments = [];
    this.segSamples = 0;
    this.partialText = '';
    this.activePartial = null;
  }

  private stopTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private tick(): void {
    if (this.closed || this.finalizing) return;
    if (!this.segHeardSpeech) {
      if (this.segSamples > this.preRollSamples) {
        this.trimFront(this.segSamples - this.preRollSamples);
      }
      return;
    }

    const now = Date.now();
    const silenceMs = now - this.lastVoiceAt;

    // Natural pause or very long continuous speech: commit this segment.
    if (silenceMs >= this.commitSilenceMs || this.segSamples >= this.maxSegmentSamples) {
      if (!this.committing && this.commitPromise === null) {
        this.committing = true;
        const promise = this.commitCurrentSegment().finally(() => {
          this.committing = false;
          if (this.commitPromise === promise) this.commitPromise = null;
        });
        this.commitPromise = promise;
      }
      return;
    }

    if (this.committing || this.commitPromise !== null) return;
    if (this.activePartial && this.activePartial.seq === this.seq) return;
    if (now < this.nextPartialAt) return;
    if (now - this.lastPartialFinishedAt < this.partialIntervalMs) return;
    if (this.segSamples < this.minPartialSamples) return;

    const newSamples = this.segSamples - this.lastPartialSegSamples;
    if (this.lastPartialSegSamples > 0 && newSamples < this.minPartialSamples) return;
    this.requestPartial();
  }

  private requestPartial(): void {
    if (this.closed || this.finalizing) return;
    if (this.activePartial && this.activePartial.seq === this.seq) return;

    const seq = ++this.seq;
    const samplesAtSend = this.segSamples;
    const pcm = this.snapshotAll();
    const startedAt = Date.now();
    const promise = this.runTranscription(pcm);
    const entry = { seq, promise };
    this.activePartial = entry;

    void promise.then((res) => {
      if (this.activePartial === entry) this.activePartial = null;
      const finishedAt = Date.now();
      this.lastPartialFinishedAt = finishedAt;
      this.lastRequestMs = finishedAt - startedAt;
      if (this.closed || seq !== this.seq) return;

      const text = (res.text || '').trim();
      this.lastPartialSegSamples = samplesAtSend;
      if (text) {
        this.partialText = text;
        if (res.engine) this.engine = res.engine;
        this.lastPartialHadText = true;
        if (!this.finalizing) {
          // Slow backends are already throttled by the single in-flight request;
          // keep only a small breathing room before the next automated pass.
          this.nextPartialAt = Date.now() + (this.lastRequestMs > 5000 ? 250 : 0);
          this.emit(false);
        }
      } else {
        this.lastPartialHadText = false;
        this.nextPartialAt = Date.now() + (res.error ? 1200 : 250);
        if (res.error && !this.finalizing) this.notifyError(res.error);
      }
    });
  }

  private async commitCurrentSegment(): Promise<void> {
    const inFlight =
      this.activePartial && this.activePartial.seq === this.seq
        ? this.activePartial
        : null;
    if (inFlight) {
      await Promise.race([inFlight.promise.catch(() => null), delay(2000)]);
    }
    if (this.closed) return;

    const snapshotLen = this.segSamples;
    if (snapshotLen <= 0) {
      this.clearSegment();
      return;
    }

    let text = '';
    let errorMsg: string | undefined;
    // Reuse the live partial only on a natural pause where no meaningful new
    // audio arrived after it was requested; long continuous speech always gets
    // a full final pass so the tail of the segment is never clipped.
    const pauseCommitted = Date.now() - this.lastVoiceAt >= this.commitSilenceMs;
    const freshPartial =
      pauseCommitted &&
      this.lastPartialHadText &&
      snapshotLen - this.lastPartialSegSamples <= FRESH_PARTIAL_SAMPLES &&
      Boolean(this.partialText.trim());

    if (freshPartial) {
      text = this.partialText.trim();
    } else {
      const pcm = this.snapshotAll();
      const res = await this.runTranscription(pcm, true);
      if (this.closed) return;
      if (res.engine) this.engine = res.engine;
      text = (res.text || '').trim() || this.partialText.trim();
      if (!text && res.error) errorMsg = res.error;
    }

    // Audio that arrived while we were transcribing starts the next segment.
    this.trimFront(snapshotLen);
    this.seq++;
    this.partialText = '';
    this.lastPartialSegSamples = 0;
    this.lastPartialHadText = false;
    this.nextPartialAt = 0;

    if (text) this.committedText = joinWords(this.committedText, text);

    if (this.segSamples === 0) {
      this.segHeardSpeech = false;
    } else {
      const now = Date.now();
      this.segHeardSpeech = this.speaking || now - this.lastVoiceAt < 650;
      if (!this.segHeardSpeech && this.segSamples > this.preRollSamples) {
        this.trimFront(this.segSamples - this.preRollSamples);
      }
    }

    if (errorMsg) this.notifyError(errorMsg);
    if (!this.finalizing) this.emit(false);
  }

  private clearSegment(): void {
    this.seq++;
    this.segments = [];
    this.segSamples = 0;
    this.partialText = '';
    this.lastPartialSegSamples = 0;
    this.lastPartialHadText = false;
    this.segHeardSpeech = false;
    this.nextPartialAt = 0;
  }

  private emit(isFinal: boolean): void {
    this.onText(this.getFullText(), {
      committedText: this.committedText,
      partialText: this.partialText,
      engine: this.engine,
      isFinal,
    });
  }

  private notifyError(message: string): void {
    if (!this.onError || !message) return;
    const now = Date.now();
    if (now - this.lastErrorNotifiedAt < 4000) return;
    this.lastErrorNotifiedAt = now;
    this.onError(message);
  }

  private async runTranscription(
    pcm: Float32Array,
    finalPass = false
  ): Promise<TranscriptionResult> {
    try {
      const res = await this.transcribe(
        encodePcm16WavBase64(pcm),
        this.language,
        finalPass
      );
      return res || { text: '' };
    } catch (err) {
      return { text: '', error: errorMessage(err) };
    }
  }

  private snapshotAll(): Float32Array {
    const out = new Float32Array(this.segSamples);
    let pos = 0;
    for (const chunk of this.segments) {
      out.set(chunk, pos);
      pos += chunk.length;
    }
    return out.subarray(0, pos);
  }

  private trimFront(sampleCount: number): void {
    let remaining = Math.min(sampleCount, this.segSamples);
    if (remaining <= 0) return;
    while (remaining > 0 && this.segments.length > 0) {
      const first = this.segments[0];
      if (first.length <= remaining) {
        this.segments.shift();
        remaining -= first.length;
        this.segSamples -= first.length;
      } else {
        this.segments[0] = first.subarray(remaining);
        this.segSamples -= remaining;
        remaining = 0;
      }
    }
    if (this.segments.length === 0) this.segSamples = 0;
  }
}
