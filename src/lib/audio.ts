import type { NeuralVoiceId, SpeechSpeed } from '../types';

export interface VoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
}

export interface SpeechResult {
  spoken: boolean;
  elapsedMs: number;
  voiceName?: string;
  source?: 'neural' | 'browser';
  error?: string;
}

const NEURAL_PLAYBACK_RATE: Record<SpeechSpeed, number> = {
  slow: 0.86,
  normal: 1.0,
  fast: 1.18,
};

const BROWSER_SPEECH_RATE: Record<SpeechSpeed, number> = {
  slow: 0.8,
  normal: 0.96,
  fast: 1.15,
};

export const REPEAT_PAUSE_MS: Record<SpeechSpeed, number> = {
  slow: 2400,
  normal: 1550,
  fast: 900,
};

export const MILESTONE_PAUSE_MS: Record<SpeechSpeed, number> = {
  slow: 1800,
  normal: 1200,
  fast: 800,
};

export const NEURAL_VOICE_LABELS: Record<Exclude<NeuralVoiceId, 'browser'>, string> = {
  salome: 'Salomé (Colombia)',
  gonzalo: 'Gonzalo (Colombia)',
};

let speechToken = 0;
let lastCancelAt = 0;
let pendingSpeakTimer: number | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeAudioEl: HTMLAudioElement | null = null;
let activeAudioCleanup: (() => void) | null = null;
let audioCtx: AudioContext | null = null;

// Small in-memory preload cache for instant transitions
const preloadCache = new Map<string, HTMLAudioElement>();

const AUDIO_ASSET_VERSION = '3';

function getClipUrl(voiceId: Exclude<NeuralVoiceId, 'browser'>, clipId: string): string {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}audio/${voiceId}/${clipId}.mp3?v=${AUDIO_ASSET_VERSION}`;
}

export function preloadClip(voiceProfile: NeuralVoiceId, clipId?: string): void {
  if (typeof window === 'undefined' || !clipId || voiceProfile === 'browser') return;
  const url = getClipUrl(voiceProfile, clipId);
  if (preloadCache.has(url)) return;
  try {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.src = url;
    audio.load();
    // Keep cache bounded
    if (preloadCache.size > 40) {
      const oldestKey = preloadCache.keys().next().value;
      if (oldestKey) preloadCache.delete(oldestKey);
    }
    preloadCache.set(url, audio);
  } catch {
    // Ignore preload failures
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  return audioCtx;
}

/**
 * Call inside a synchronous user gesture to ensure AudioContext is unlocked.
 */
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

export type SfxKind = 'pop' | 'step' | 'correct' | 'wrong' | 'blockComplete' | 'fanfare';

export function playSfx(kind: SfxKind, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const scheduleNotes = () => {
    const now = ctx.currentTime + 0.01;

    const playTone = (
      freq: number,
      startOffset: number,
      duration: number,
      type: OscillatorType = 'triangle',
      peakGain = 0.22
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.linearRampToValueAtTime(peakGain, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.03);
    };

    switch (kind) {
      case 'pop':
        playTone(587.33, 0, 0.07, 'sine', 0.16);
        break;
      case 'step':
        playTone(523.25, 0, 0.13, 'triangle', 0.16); // C5
        playTone(659.25, 0.07, 0.16, 'triangle', 0.14); // E5
        break;
      case 'correct':
        playTone(523.25, 0, 0.13, 'triangle', 0.24); // C5
        playTone(659.25, 0.09, 0.15, 'triangle', 0.24); // E5
        playTone(783.99, 0.18, 0.26, 'triangle', 0.26); // G5
        break;
      case 'wrong':
        playTone(300, 0, 0.16, 'sine', 0.22);
        playTone(230, 0.14, 0.22, 'sine', 0.2);
        break;
      case 'blockComplete':
        playTone(523.25, 0, 0.12, 'triangle', 0.22);
        playTone(659.25, 0.1, 0.12, 'triangle', 0.22);
        playTone(783.99, 0.2, 0.14, 'triangle', 0.22);
        playTone(1046.5, 0.32, 0.3, 'triangle', 0.24);
        break;
      case 'fanfare':
        playTone(523.25, 0, 0.12, 'triangle', 0.24);
        playTone(659.25, 0.11, 0.12, 'triangle', 0.24);
        playTone(783.99, 0.22, 0.12, 'triangle', 0.24);
        playTone(1046.5, 0.35, 0.18, 'triangle', 0.26);
        playTone(783.99, 0.52, 0.12, 'triangle', 0.22);
        playTone(1046.5, 0.64, 0.44, 'triangle', 0.26);
        break;
    }
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(scheduleNotes).catch(() => {});
  } else {
    scheduleNotes();
  }
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

const PREFERRED_VOICE_PATTERNS = [
  /salom[eé]/i,
  /gonzalo/i,
  /soledad/i,
  /carlos/i,
  /paulina/i,
  /m[oó]nica/i,
  /luciana/i,
  /dalia/i,
  /sabina/i,
];

function scoreSpanishVoice(voice: SpeechSynthesisVoice): number {
  const lang = voice.lang.toLowerCase();
  if (!lang.startsWith('es')) return -1;

  let score = 10;
  // Strongly prioritize Colombian Spanish, then Latin American, and explicitly demote es-US
  if (lang === 'es-co') {
    score += 45;
  } else if (lang === 'es-419' || lang === 'es-mx' || lang === 'es-ar' || lang === 'es-pe' || lang === 'es-cl') {
    score += 18;
  } else if (lang === 'es-es') {
    score += 14;
  } else if (lang === 'es-us' || /estados unidos|united states/i.test(voice.name)) {
    score -= 40;
  }

  if (voice.localService) score += 4;
  if (/natural|neural|enhanced|premium/i.test(voice.name)) score += 15;
  // Deprioritize novelty voices on macOS
  if (/eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i.test(voice.name)) {
    score -= 15;
  }
  for (let i = 0; i < PREFERRED_VOICE_PATTERNS.length; i++) {
    if (PREFERRED_VOICE_PATTERNS[i].test(voice.name)) {
      score += 25 - i;
      break;
    }
  }
  return score;
}

export function getSpanishVoices(): VoiceOption[] {
  if (!isSpeechSupported()) return [];
  const voices = window.speechSynthesis.getVoices();
  return voices
    .filter((v) => v.lang.toLowerCase().startsWith('es'))
    .sort((a, b) => scoreSpanishVoice(b) - scoreSpanishVoice(a))
    .map((v) => ({
      voiceURI: v.voiceURI,
      name: v.name,
      lang: v.lang,
    }));
}

function resolveBrowserVoice(preferredURI?: string): SpeechSynthesisVoice | null {
  if (!isSpeechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  if (preferredURI) {
    const exact = voices.find((v) => v.voiceURI === preferredURI);
    if (exact) return exact;
  }

  const spanish = voices
    .filter((v) => v.lang.toLowerCase().startsWith('es'))
    .sort((a, b) => scoreSpanishVoice(b) - scoreSpanishVoice(a));

  return spanish[0] ?? null;
}

function stopActiveAudio(): void {
  if (activeAudioCleanup) {
    activeAudioCleanup();
    activeAudioCleanup = null;
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // Ignore
    }
    activeAudioEl = null;
  }
}

export function cancelSpeech(): void {
  speechToken++;
  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }
  stopActiveAudio();
  activeUtterance = null;
  if (isSpeechSupported()) {
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
        lastCancelAt = performance.now();
      }
    } catch {
      // Ignore synthesis cancel errors
    }
  }
}

export interface SpeakOptions {
  enabled: boolean;
  speed: SpeechSpeed;
  voiceProfile: NeuralVoiceId;
  voiceURI?: string;
  clipId?: string;
}

function playNeuralClip(
  voiceId: Exclude<NeuralVoiceId, 'browser'>,
  clipId: string,
  speed: SpeechSpeed,
  token: number
): Promise<SpeechResult> {
  return new Promise((resolve) => {
    const url = getClipUrl(voiceId, clipId);
    const cached = preloadCache.get(url);
    const audio = cached ? (cached.cloneNode(true) as HTMLAudioElement) : new Audio(url);
    audio.playbackRate = NEURAL_PLAYBACK_RATE[speed];
    audio.volume = 1;
    // Preserve natural pitch when speeding up or slowing down
    const pitchAudio = audio as HTMLAudioElement & {
      preservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    if ('preservesPitch' in pitchAudio) pitchAudio.preservesPitch = true;
    if ('webkitPreservesPitch' in pitchAudio) pitchAudio.webkitPreservesPitch = true;

    activeAudioEl = audio;
    const startedAt = performance.now();
    let settled = false;

    const cleanup = () => {
      audio.onended = null;
      audio.onerror = null;
      window.clearTimeout(safetyTimer);
      if (activeAudioEl === audio) {
        activeAudioEl = null;
      }
    };

    activeAudioCleanup = () => {
      cleanup();
      if (!settled) {
        settled = true;
        resolve({
          spoken: false,
          elapsedMs: Math.round(performance.now() - startedAt),
          voiceName: NEURAL_VOICE_LABELS[voiceId],
          source: 'neural',
          error: 'canceled',
        });
      }
    };

    const finish = (result: Omit<SpeechResult, 'elapsedMs' | 'source' | 'voiceName'>) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (activeAudioCleanup) activeAudioCleanup = null;
      resolve({
        ...result,
        elapsedMs: Math.round(performance.now() - startedAt),
        voiceName: NEURAL_VOICE_LABELS[voiceId],
        source: 'neural',
      });
    };

    const safetyTimer = window.setTimeout(() => {
      try {
        audio.pause();
      } catch {
        // Ignore
      }
      finish({ spoken: token === speechToken });
    }, 12000);

    audio.onended = () => {
      finish({ spoken: token === speechToken });
    };

    audio.onerror = () => {
      finish({ spoken: false, error: 'audio-load-error' });
    };

    audio
      .play()
      .catch((err) => {
        finish({
          spoken: false,
          error: err instanceof Error ? err.name : 'play-blocked',
        });
      });
  });
}

function runBrowserUtterance(
  text: string,
  options: SpeakOptions,
  token: number,
  useVoiceObject: boolean
): Promise<SpeechResult> {
  return new Promise((resolve) => {
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      const voice = useVoiceObject ? resolveBrowserVoice(options.voiceURI) : null;
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = 'es-CO';
      }
      utterance.rate = BROWSER_SPEECH_RATE[options.speed];
      utterance.pitch = 1.03;
      utterance.volume = 1;

      activeUtterance = utterance;
      const startedAt = performance.now();
      let started = false;
      let settled = false;

      const finish = (result: Omit<SpeechResult, 'elapsedMs' | 'source'>) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(safetyTimer);
        if (activeUtterance === utterance) {
          activeUtterance = null;
        }
        resolve({
          ...result,
          elapsedMs: Math.round(performance.now() - startedAt),
          source: 'browser',
        });
      };

      const estimatedMs = Math.max(5000, Math.min(13000, text.length * 160));
      const safetyTimer = window.setTimeout(() => {
        finish({
          spoken: started && token === speechToken,
          voiceName: voice?.name,
          error: started ? undefined : 'timeout',
        });
      }, estimatedMs);

      utterance.onstart = () => {
        started = true;
      };

      utterance.onend = () => {
        finish({
          spoken: token === speechToken,
          voiceName: voice?.name ?? 'es-CO',
        });
      };

      utterance.onerror = (event) => {
        finish({
          spoken: false,
          voiceName: voice?.name,
          error: event.error || 'unknown',
        });
      };

      window.speechSynthesis.speak(utterance);
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    } catch (err) {
      resolve({
        spoken: false,
        elapsedMs: 0,
        source: 'browser',
        error: err instanceof Error ? err.message : 'exception',
      });
    }
  });
}

/**
 * Plays a natural Colombian Spanish neural MP3 clip when available,
 * falling back cleanly to es-CO Web Speech API if needed.
 */
export async function speakTextDetailed(
  text: string,
  options: SpeakOptions
): Promise<SpeechResult> {
  if (!options.enabled || !text.trim()) {
    return { spoken: false, elapsedMs: 0, error: 'disabled' };
  }

  // Stop any in-flight neural audio or browser speech
  stopActiveAudio();
  speechToken++;
  const currentToken = speechToken;

  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }

  if (isSpeechSupported() && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
    try {
      window.speechSynthesis.cancel();
      lastCancelAt = performance.now();
    } catch {
      // Ignore
    }
  }

  // 1) Try pre-generated Colombian Spanish neural MP3 voice (Salomé / Gonzalo)
  if (options.voiceProfile !== 'browser' && options.clipId) {
    const neuralRes = await playNeuralClip(
      options.voiceProfile,
      options.clipId,
      options.speed,
      currentToken
    );
    if (neuralRes.spoken || currentToken !== speechToken || neuralRes.error === 'canceled') {
      return neuralRes;
    }
    // If autoplay was blocked or file missing, fall through to browser speech
  }

  // 2) Fallback: Web Speech API prioritizing es-CO (never es-US)
  if (!isSpeechSupported()) {
    return { spoken: false, elapsedMs: 0, source: 'browser', error: 'unsupported' };
  }

  const sinceLastCancel = performance.now() - lastCancelAt;
  const delayMs = lastCancelAt > 0 && sinceLastCancel < 90 ? 90 - sinceLastCancel : 0;
  if (delayMs > 0) {
    await new Promise<void>((resolve) => {
      pendingSpeakTimer = window.setTimeout(() => {
        pendingSpeakTimer = null;
        resolve();
      }, delayMs);
    });
    if (currentToken !== speechToken) {
      return { spoken: false, elapsedMs: 0, source: 'browser', error: 'superseded' };
    }
  }

  const firstAttempt = await runBrowserUtterance(text, options, currentToken, true);
  if (firstAttempt.spoken || currentToken !== speechToken) {
    return firstAttempt;
  }

  if (
    firstAttempt.error &&
    firstAttempt.error !== 'interrupted' &&
    firstAttempt.error !== 'canceled'
  ) {
    return runBrowserUtterance(text, options, currentToken, false);
  }

  return firstAttempt;
}

export async function speakText(text: string, options: SpeakOptions): Promise<boolean> {
  const result = await speakTextDetailed(text, options);
  return result.spoken;
}

export function getEquationClipId(left: number, right: number): string {
  return `eq_${left}_${right}`;
}

export function getQuestionClipId(left: number, right: number): string {
  return `q_${left}_${right}`;
}

export function formatEquationSpeech(left: number, right: number, result: number): string {
  return `${left} por ${right}... ${result}.`;
}

export function formatQuestionSpeech(left: number, right: number): string {
  return `¿Cuánto es ${left} por ${right}?`;
}
