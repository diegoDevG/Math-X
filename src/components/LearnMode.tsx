import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MathXProgress, SpeechSpeed, UserSettings } from '../types';
import { buildLearnSteps, getFullTableItems } from '../lib/curriculum';
import { getTableProgress } from '../lib/storage';
import {
  cancelSpeech,
  MILESTONE_PAUSE_MS,
  playSfx,
  preloadClip,
  REPEAT_PAUSE_MS,
  speakText,
  speakTextDetailed,
} from '../lib/audio';
import { StarsDisplay } from './StarsDisplay';

interface LearnModeProps {
  progress: MathXProgress;
  settings: UserSettings;
  initialTable?: number | null;
  onConsumeInitialTable: () => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onMarkTableLearned: (table: number) => void;
  onGoToTestTable: (table: number) => void;
}

const TABLE_CARD_THEMES = [
  'from-sky-400 to-blue-500 shadow-[0_5px_0_#1d4ed8]',
  'from-indigo-400 to-indigo-600 shadow-[0_5px_0_#3730a3]',
  'from-violet-400 to-purple-600 shadow-[0_5px_0_#6b21a8]',
  'from-fuchsia-400 to-pink-500 shadow-[0_5px_0_#be185d]',
  'from-rose-400 to-red-500 shadow-[0_5px_0_#b91c1c]',
  'from-orange-400 to-amber-500 shadow-[0_5px_0_#b45309]',
  'from-amber-400 to-yellow-500 shadow-[0_5px_0_#a16207]',
  'from-lime-400 to-emerald-500 shadow-[0_5px_0_#047857]',
  'from-emerald-400 to-teal-500 shadow-[0_5px_0_#0f766e]',
  'from-cyan-400 to-sky-500 shadow-[0_5px_0_#0369a1]',
  'from-blue-500 to-indigo-600 shadow-[0_5px_0_#312e81]',
  'from-purple-500 to-fuchsia-600 shadow-[0_5px_0_#86198f]',
];

const BLOCK_LABELS = ['0 al 2', '0 al 5', '0 al 8', '0 al 10'];

const SPEED_PILLS: Array<{ value: SpeechSpeed; label: string; emoji: string }> = [
  { value: 'slow', label: 'Lento', emoji: '🐢' },
  { value: 'normal', label: 'Normal', emoji: '🚶' },
  { value: 'fast', label: 'Rápido', emoji: '🚀' },
];

export function LearnMode({
  progress,
  settings,
  initialTable,
  onConsumeInitialTable,
  onUpdateSettings,
  onMarkTableLearned,
  onGoToTestTable,
}: LearnModeProps) {
  const [selectedTable, setSelectedTable] = useState<number | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [repeatNonce, setRepeatNonce] = useState(0);

  const timerRef = useRef<number | null>(null);

  const tables = useMemo(() => {
    const max = settings.includeExtendedTables ? 12 : 10;
    return Array.from({ length: max }, (_, i) => i + 1);
  }, [settings.includeExtendedTables]);

  const steps = useMemo(() => {
    if (selectedTable === null) return [];
    return buildLearnSteps(selectedTable);
  }, [selectedTable]);

  const firstInvertedIndex = useMemo(() => {
    return steps.findIndex((s) => s.phase === 'inverted');
  }, [steps]);

  const fullNormalItems = useMemo(() => {
    if (selectedTable === null) return [];
    return getFullTableItems(selectedTable, 'normal');
  }, [selectedTable]);

  const currentStep = steps[stepIndex] ?? null;

  const clearScheduledTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startTable = useCallback(
    (table: number) => {
      clearScheduledTimer();
      cancelSpeech();
      playSfx('pop', settings.sfxEnabled);
      setSelectedTable(table);
      setStepIndex(0);
      setIsCompleted(false);
      setIsPlaying(true);
      setRepeatNonce((n) => n + 1);
    },
    [clearScheduledTimer, settings.sfxEnabled]
  );

  // Allow jumping in directly from Test mode ("Repasar esta tabla")
  useEffect(() => {
    if (initialTable) {
      startTable(initialTable);
      onConsumeInitialTable();
    }
  }, [initialTable, onConsumeInitialTable, startTable]);

  // Cancel speech and timers on unmount
  useEffect(() => {
    return () => {
      clearScheduledTimer();
      cancelSpeech();
    };
  }, [clearScheduledTimer]);

  // Main deterministic voice + step progression driver
  useEffect(() => {
    if (selectedTable === null || isCompleted || !currentStep) return;

    let cancelled = false;
    clearScheduledTimer();

    const runStep = async () => {
      if (currentStep.kind === 'milestone') {
        playSfx('blockComplete', settings.sfxEnabled);
      } else {
        playSfx('step', settings.sfxEnabled);
      }

      // Preload next 2 clips for zero-latency Colombian neural playback
      preloadClip(settings.voiceProfile, steps[stepIndex + 1]?.clipId);
      preloadClip(settings.voiceProfile, steps[stepIndex + 2]?.clipId);

      let speechActuallyPlayed = false;
      if (settings.voiceEnabled) {
        setIsSpeaking(true);
        const res = await speakTextDetailed(currentStep.speechText, {
          enabled: true,
          speed: settings.speed,
          voiceProfile: settings.voiceProfile,
          voiceURI: settings.selectedVoiceURI,
          clipId: currentStep.clipId,
        });
        if (cancelled) return;
        setIsSpeaking(false);
        speechActuallyPlayed = res.spoken && res.elapsedMs >= 350;
      } else {
        setIsSpeaking(false);
      }

      if (!isPlaying || cancelled) return;

      const waitMs =
        currentStep.kind === 'milestone'
          ? speechActuallyPlayed
            ? MILESTONE_PAUSE_MS[settings.speed]
            : MILESTONE_PAUSE_MS[settings.speed] + 1400
          : speechActuallyPlayed
            ? REPEAT_PAUSE_MS[settings.speed]
            : REPEAT_PAUSE_MS[settings.speed] + 1200;

      timerRef.current = window.setTimeout(() => {
        if (cancelled) return;
        if (stepIndex + 1 < steps.length) {
          setStepIndex((idx) => idx + 1);
        } else {
          setIsCompleted(true);
          setIsPlaying(false);
          onMarkTableLearned(selectedTable);
          playSfx('fanfare', settings.sfxEnabled);
          void speakText(
            `¡Felicitaciones! Completaste toda la tabla del ${selectedTable}, normal y al revés. ¡Ahora puedes probar cuánto sabes!`,
            {
              enabled: settings.voiceEnabled,
              speed: settings.speed,
              voiceProfile: settings.voiceProfile,
              voiceURI: settings.selectedVoiceURI,
              clipId: `learn_done_${selectedTable}`,
            }
          );
        }
      }, waitMs);
    };

    void runStep();

    return () => {
      cancelled = true;
      clearScheduledTimer();
      cancelSpeech();
      setIsSpeaking(false);
    };
  }, [
    selectedTable,
    stepIndex,
    isPlaying,
    isCompleted,
    repeatNonce,
    currentStep,
    steps.length,
    settings.voiceEnabled,
    settings.sfxEnabled,
    settings.speed,
    settings.voiceProfile,
    settings.selectedVoiceURI,
    steps,
    clearScheduledTimer,
    onMarkTableLearned,
  ]);

  const handleBackToPicker = useCallback(() => {
    clearScheduledTimer();
    cancelSpeech();
    playSfx('pop', settings.sfxEnabled);
    setSelectedTable(null);
    setIsCompleted(false);
  }, [clearScheduledTimer, settings.sfxEnabled]);

  const handleTogglePlay = useCallback(() => {
    playSfx('pop', settings.sfxEnabled);
    setIsPlaying((prev) => {
      if (prev) {
        clearScheduledTimer();
        cancelSpeech();
      }
      return !prev;
    });
  }, [clearScheduledTimer, settings.sfxEnabled]);

  const handleRepeatStep = useCallback(() => {
    clearScheduledTimer();
    cancelSpeech();
    setRepeatNonce((n) => n + 1);
  }, [clearScheduledTimer]);

  const handlePrevStep = useCallback(() => {
    if (stepIndex <= 0) return;
    clearScheduledTimer();
    cancelSpeech();
    playSfx('pop', settings.sfxEnabled);
    setStepIndex((idx) => Math.max(0, idx - 1));
  }, [stepIndex, clearScheduledTimer, settings.sfxEnabled]);

  const handleNextStep = useCallback(() => {
    if (stepIndex + 1 >= steps.length) {
      if (selectedTable !== null) {
        clearScheduledTimer();
        cancelSpeech();
        setIsCompleted(true);
        setIsPlaying(false);
        onMarkTableLearned(selectedTable);
        playSfx('fanfare', settings.sfxEnabled);
      }
      return;
    }
    clearScheduledTimer();
    cancelSpeech();
    playSfx('pop', settings.sfxEnabled);
    setStepIndex((idx) => Math.min(steps.length - 1, idx + 1));
  }, [stepIndex, steps.length, selectedTable, clearScheduledTimer, onMarkTableLearned, settings.sfxEnabled]);

  const handleJumpPhase = (phase: 'normal' | 'inverted') => {
    clearScheduledTimer();
    cancelSpeech();
    playSfx('pop', settings.sfxEnabled);
    setIsCompleted(false);
    setStepIndex(phase === 'normal' ? 0 : Math.max(0, firstInvertedIndex));
    setIsPlaying(true);
    setRepeatNonce((n) => n + 1);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement ||
        document.querySelector('dialog[open]')
      ) {
        return;
      }

      if (selectedTable === null) {
        if (e.key >= '1' && e.key <= '9') {
          startTable(Number(e.key));
        }
        return;
      }

      if (isCompleted) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextStep();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevStep();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        handleRepeatStep();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedTable,
    isCompleted,
    startTable,
    handleTogglePlay,
    handleNextStep,
    handlePrevStep,
    handleRepeatStep,
  ]);

  // 1) Table Picker View
  if (selectedTable === null) {
    return (
      <section className="mx-auto w-full max-w-4xl space-y-6">
        <div className="rounded-3xl border-2 border-indigo-100 bg-white/90 p-6 text-center shadow-lg shadow-indigo-950/5 sm:p-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Repetición progresiva con voz
          </span>
          <h1 className="font-display mt-3 text-3xl font-bold text-slate-900 sm:text-4xl">
            ¿Qué tabla quieres aprender hoy?
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-base text-slate-600">
            Escucha cada multiplicación y repítela en voz alta. Primero avanzamos paso a paso y luego la vemos{' '}
            <strong className="font-bold text-indigo-700">al revés</strong> para memorizarla sin esfuerzo.
          </p>

          <div className="mt-7 grid grid-cols-2 gap-3.5 sm:grid-cols-5 sm:gap-4">
            {tables.map((num, idx) => {
              const stat = getTableProgress(progress, num);
              const theme = TABLE_CARD_THEMES[idx % TABLE_CARD_THEMES.length];

              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => startTable(num)}
                  className={`btn-tactile group relative flex min-h-28 flex-col items-center justify-between rounded-2xl bg-gradient-to-br p-4 text-white transition hover:brightness-105 ${theme}`}
                >
                  {stat.learned && (
                    <span
                      className="absolute top-2 right-2 inline-flex items-center gap-0.5 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700 shadow-sm"
                      title="Tabla practicada"
                    >
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Vista
                    </span>
                  )}
                  <span className="text-xs font-bold uppercase tracking-wider text-white/85">
                    Tabla del
                  </span>
                  <span className="font-display text-4xl font-bold leading-none tabular-nums sm:text-5xl">
                    {num}
                  </span>
                  <div className="mt-1 rounded-full bg-white/95 px-2 py-0.5 shadow-sm">
                    <StarsDisplay stars={stat.bestStars} size="sm" />
                  </div>
                </button>
              );
            })}
          </div>

          <p className="mt-5 text-xs font-semibold text-slate-400">
            Consejo: también puedes presionar las teclas <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">1</kbd> a{' '}
            <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">9</kbd> en tu teclado.
          </p>
        </div>
      </section>
    );
  }

  // 2) Completion Celebration View
  if (isCompleted) {
    return (
      <section className="mx-auto w-full max-w-2xl">
        <div className="animate-pop-in rounded-3xl border-2 border-emerald-200 bg-white p-8 text-center shadow-xl shadow-emerald-950/5">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-300 to-amber-500 text-white shadow-lg">
            <Trophy className="h-10 w-10" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-5 text-3xl font-bold text-slate-900 sm:text-4xl">
            ¡Excelente! Terminaste la tabla del {selectedTable}
          </h1>
          <p className="mt-2 text-base text-slate-600">
            La practicaste en orden normal y al revés. ¿Listo para ganar tus 3 estrellas en la prueba?
          </p>

          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                playSfx('pop', settings.sfxEnabled);
                onGoToTestTable(selectedTable);
              }}
              className="btn-tactile inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-amber-500 px-6 py-3 text-base font-extrabold text-white shadow-[0_4px_0_#b45309] hover:bg-amber-400"
            >
              <Trophy className="h-5 w-5" aria-hidden="true" />
              Probar la tabla del {selectedTable}
            </button>
            <button
              type="button"
              onClick={() => startTable(selectedTable)}
              className="btn-tactile inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-base font-bold text-white shadow-[0_4px_0_#3730a3] hover:bg-indigo-500"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Repetir otra vez
            </button>
            <button
              type="button"
              onClick={handleBackToPicker}
              className="btn-tactile inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-5 py-3 text-base font-bold text-slate-700 hover:bg-slate-50"
            >
              Otra tabla
            </button>
          </div>
        </div>
      </section>
    );
  }

  // 3) Active Repetition Stage
  const progressPercent = Math.round(((stepIndex + 1) / Math.max(1, steps.length)) * 100);
  const isInvertedPhase = currentStep?.phase === 'inverted';
  const leftColumnItems = isInvertedPhase ? fullNormalItems : (currentStep?.blockItems ?? []);
  const rightColumnItems = isInvertedPhase ? (currentStep?.blockItems ?? []) : [];

  return (
    <section className="mx-auto w-full max-w-5xl space-y-5">
      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleBackToPicker}
          className="btn-tactile inline-flex min-h-11 items-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 shadow-sm hover:border-indigo-200 hover:text-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Cambiar tabla
        </button>

        {/* Phase switcher */}
        <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => handleJumpPhase('normal')}
            aria-pressed={!isInvertedPhase}
            className={`min-h-9 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition sm:text-sm ${
              !isInvertedPhase
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            1. Normal ({selectedTable} × …)
          </button>
          <button
            type="button"
            onClick={() => handleJumpPhase('inverted')}
            aria-pressed={isInvertedPhase}
            className={`min-h-9 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition sm:text-sm ${
              isInvertedPhase
                ? 'bg-teal-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            2. Al revés (… × {selectedTable})
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            clearScheduledTimer();
            cancelSpeech();
            playSfx('pop', settings.sfxEnabled);
            onGoToTestTable(selectedTable);
          }}
          className="btn-tactile inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-amber-100 px-4 py-2 text-sm font-extrabold text-amber-800 hover:bg-amber-200"
        >
          <Trophy className="h-4 w-4" aria-hidden="true" />
          Ir a probar
        </button>
      </div>

      {/* Main Card */}
      <div className="overflow-hidden rounded-3xl border-2 border-indigo-100 bg-white shadow-xl shadow-indigo-950/5">
        {/* Progress header */}
        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-4 sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="font-display text-xl font-bold text-slate-900 sm:text-2xl">
              Tabla del {selectedTable}{' '}
              <span
                className={`ml-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-extrabold uppercase ${
                  isInvertedPhase
                    ? 'bg-teal-100 text-teal-800'
                    : 'bg-indigo-100 text-indigo-800'
                }`}
              >
                {isInvertedPhase ? 'Al revés' : 'Orden normal'}
              </span>
            </h1>

            {/* Round pills */}
            <div className="flex items-center gap-1.5" aria-label="Ronda actual">
              {BLOCK_LABELS.map((label, idx) => {
                const active = currentStep?.blockIndex === idx;
                const done = (currentStep?.blockIndex ?? 0) > idx;
                return (
                  <span
                    key={label}
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      active
                        ? isInvertedPhase
                          ? 'bg-teal-600 text-white'
                          : 'bg-indigo-600 text-white'
                        : done
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200/70 text-slate-500'
                    }`}
                  >
                    {label}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isInvertedPhase ? 'bg-teal-500' : 'bg-indigo-600'
              }`}
              style={{ width: `${progressPercent}%` }}
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progreso de la lección"
            />
          </div>
        </div>

        {/* Stage + side-by-side board */}
        <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-12">
          {/* Hero Equation & Controls */}
          <div className="flex flex-col justify-between gap-5 lg:col-span-7">
            <div
              key={currentStep?.id}
              className={`animate-pop-in flex min-h-56 flex-col items-center justify-center rounded-3xl border-2 p-6 text-center sm:min-h-64 sm:p-8 ${
                currentStep?.kind === 'milestone'
                  ? 'border-amber-200 bg-gradient-to-br from-amber-50 to-yellow-50'
                  : isInvertedPhase
                    ? 'border-teal-200 bg-gradient-to-br from-teal-50/80 to-emerald-50/60'
                    : 'border-indigo-200 bg-gradient-to-br from-indigo-50/80 to-sky-50/60'
              }`}
            >
              {currentStep?.kind === 'milestone' ? (
                <>
                  <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400 text-white shadow-md">
                    <Sparkles className="h-7 w-7" aria-hidden="true" />
                  </span>
                  <p className="font-display mt-4 text-3xl font-bold text-slate-900 sm:text-4xl">
                    {currentStep.title}
                  </p>
                  <p className="mt-2 max-w-md text-base font-semibold text-slate-600">
                    {currentStep.subtitle}
                  </p>
                </>
              ) : (
                <>
                  <div
                    className={`mb-4 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-extrabold ${
                      !isPlaying
                        ? 'bg-slate-200 text-slate-700'
                        : isSpeaking
                          ? 'animate-speak-pulse bg-indigo-600 text-white'
                          : 'bg-emerald-100 text-emerald-800'
                    }`}
                    aria-live="polite"
                  >
                    {!isPlaying
                      ? 'En pausa — pulsa Continuar'
                      : isSpeaking
                        ? 'Escucha con atención...'
                        : '¡Tu turno! Repítelo en voz alta'}
                  </div>

                  <div className="font-display flex flex-wrap items-center justify-center gap-3 text-5xl font-bold tabular-nums sm:gap-4 sm:text-7xl">
                    <span className={isInvertedPhase ? 'text-teal-700' : 'text-indigo-700'}>
                      {currentStep?.left}
                    </span>
                    <span className="text-slate-400">×</span>
                    <span className={isInvertedPhase ? 'text-indigo-700' : 'text-sky-600'}>
                      {currentStep?.right}
                    </span>
                    <span className="text-slate-400">=</span>
                    <span className="rounded-2xl bg-white px-4 py-1 text-emerald-600 shadow-sm ring-2 ring-emerald-200">
                      {currentStep?.result}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Playback Controls */}
            <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handlePrevStep}
                  disabled={stepIndex === 0}
                  aria-label="Paso anterior"
                  className="btn-tactile inline-flex min-h-12 min-w-12 items-center justify-center rounded-2xl border-2 border-slate-200 bg-white px-3 text-slate-700 shadow-sm hover:border-indigo-300 disabled:opacity-40"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="btn-tactile inline-flex min-h-12 min-w-36 items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-2.5 text-base font-extrabold text-white shadow-[0_4px_0_#3730a3] hover:bg-indigo-500"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-5 w-5" aria-hidden="true" />
                      Pausar
                    </>
                  ) : (
                    <>
                      <Play className="h-5 w-5" aria-hidden="true" />
                      Continuar
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleRepeatStep}
                  className="btn-tactile inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border-2 border-indigo-200 bg-white px-4 py-2.5 text-sm font-extrabold text-indigo-700 shadow-sm hover:bg-indigo-50"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Repetir
                </button>

                <button
                  type="button"
                  onClick={handleNextStep}
                  aria-label="Paso siguiente"
                  className="btn-tactile inline-flex min-h-12 min-w-12 items-center justify-center rounded-2xl border-2 border-slate-200 bg-white px-3 text-slate-700 shadow-sm hover:border-indigo-300"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              {/* Speed + Quick Mute */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3">
                <div className="flex items-center gap-1.5">
                  <span className="mr-1 text-xs font-bold text-slate-500">Velocidad:</span>
                  {SPEED_PILLS.map((pill) => {
                    const active = settings.speed === pill.value;
                    return (
                      <button
                        key={pill.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          playSfx('pop', settings.sfxEnabled);
                          onUpdateSettings({ speed: pill.value });
                        }}
                        className={`min-h-9 rounded-xl px-2.5 py-1 text-xs font-extrabold transition ${
                          active
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-indigo-50'
                        }`}
                      >
                        <span aria-hidden="true">{pill.emoji} </span>
                        {pill.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const next = !settings.voiceEnabled;
                    if (!next) cancelSpeech();
                    onUpdateSettings({ voiceEnabled: next });
                  }}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-extrabold transition ${
                    settings.voiceEnabled
                      ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                      : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                  }`}
                >
                  {settings.voiceEnabled ? (
                    <>
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                      Voz activa
                    </>
                  ) : (
                    <>
                      <VolumeX className="h-4 w-4" aria-hidden="true" />
                      Voz silenciada
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Side-by-side Commutative Board */}
          <div className="grid grid-cols-2 gap-3 rounded-3xl border border-slate-200 bg-slate-50/80 p-4 lg:col-span-5">
            {/* Normal Column */}
            <div className="flex flex-col">
              <h2 className="font-display mb-2.5 text-center text-sm font-bold text-indigo-700">
                Normal ({selectedTable} × …)
              </h2>
              <ol className="space-y-1.5 text-center tabular-nums">
                {leftColumnItems.map((item) => {
                  const isCurrent =
                    currentStep?.kind === 'equation' &&
                    ((!isInvertedPhase && item.index === currentStep.right) ||
                      (isInvertedPhase && item.index === currentStep.left));
                  return (
                    <li
                      key={item.index}
                      className={`rounded-xl px-2 py-1 text-sm font-bold transition sm:text-base ${
                        isCurrent
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-white text-slate-700 ring-1 ring-slate-200/70'
                      }`}
                    >
                      {item.left} × {item.right} = {item.result}
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Inverted Column */}
            <div className="flex flex-col border-l border-slate-200 pl-3">
              <h2 className="font-display mb-2.5 text-center text-sm font-bold text-teal-700">
                Al revés (… × {selectedTable})
              </h2>
              {rightColumnItems.length > 0 ? (
                <ol className="space-y-1.5 text-center tabular-nums">
                  {rightColumnItems.map((item) => {
                    const isCurrent =
                      currentStep?.kind === 'equation' &&
                      isInvertedPhase &&
                      item.index === currentStep.left;
                    return (
                      <li
                        key={item.index}
                        className={`rounded-xl px-2 py-1 text-sm font-bold transition sm:text-base ${
                          isCurrent
                            ? 'bg-teal-600 text-white shadow-sm'
                            : 'bg-white text-slate-700 ring-1 ring-slate-200/70'
                        }`}
                      >
                        {item.left} × {item.right} = {item.result}
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <div className="flex flex-1 items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 p-3 text-center text-xs font-semibold text-slate-400">
                  Cuando termines esta fase, aparecerá aquí al revés para ver que el resultado es igual.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
