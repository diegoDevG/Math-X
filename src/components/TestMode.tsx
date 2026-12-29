import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Delete,
  Flame,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  Volume2,
} from 'lucide-react';
import type {
  MathXProgress,
  MissedFact,
  TestLevel,
  TestQuestion,
  TestResult,
  UserSettings,
} from '../types';
import {
  buildExpertQuestions,
  buildTableTestQuestions,
  computeStars,
  getEndFeedback,
  getTablesForLevel,
} from '../lib/curriculum';
import { getTableProgress } from '../lib/storage';
import {
  cancelSpeech,
  formatEquationSpeech,
  formatQuestionSpeech,
  getEquationClipId,
  getQuestionClipId,
  playSfx,
  preloadClip,
  speakText,
} from '../lib/audio';
import { StarsDisplay } from './StarsDisplay';

interface TestModeProps {
  progress: MathXProgress;
  settings: UserSettings;
  initialTable?: number | null;
  onConsumeInitialTable: () => void;
  onRecordTestResult: (result: TestResult) => void;
  onGoToLearnTable: (table: number) => void;
}

type TestScreen = 'levels' | 'pick-table' | 'quiz' | 'summary';

type FeedbackBanner =
  | { kind: 'idle' }
  | { kind: 'empty'; text: string }
  | { kind: 'correct'; text: string }
  | { kind: 'retry'; text: string }
  | { kind: 'reveal'; text: string };

const PRAISE_PHRASES = [
  '¡Bien!',
  '¡Excelente!',
  '¡Genial!',
  '¡Muy bien!',
  '¡Súper!',
  '¡Perfecto!',
];

export function TestMode({
  progress,
  settings,
  initialTable,
  onConsumeInitialTable,
  onRecordTestResult,
  onGoToLearnTable,
}: TestModeProps) {
  const [screen, setScreen] = useState<TestScreen>('levels');
  const [selectedLevel, setSelectedLevel] = useState<TestLevel>('aprendiz');
  const [activeTable, setActiveTable] = useState<number | undefined>(undefined);
  const [shuffled, setShuffled] = useState(false);

  const [questions, setQuestions] = useState<TestQuestion[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [inputValue, setInputValue] = useState('');
  const [attemptsOnCurrent, setAttemptsOnCurrent] = useState(0);
  const [firstTryCorrect, setFirstTryCorrect] = useState(0);
  const [totalMistakes, setTotalMistakes] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [missedFacts, setMissedFacts] = useState<MissedFact[]>([]);
  const [feedback, setFeedback] = useState<FeedbackBanner>({ kind: 'idle' });
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [lastResult, setLastResult] = useState<TestResult | null>(null);
  const [wiggleKey, setWiggleKey] = useState(0);

  const transitionTimerRef = useRef<number | null>(null);

  const clearTransitionTimer = useCallback(() => {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }, []);

  const speakCurrentQuestion = useCallback(
    (q: TestQuestion | undefined) => {
      if (!q || !settings.voiceEnabled) return;
      void speakText(formatQuestionSpeech(q.left, q.right), {
        enabled: true,
        speed: settings.speed,
        voiceProfile: settings.voiceProfile,
        voiceURI: settings.selectedVoiceURI,
        clipId: getQuestionClipId(q.left, q.right),
      });
    },
    [settings.voiceEnabled, settings.speed, settings.voiceProfile, settings.selectedVoiceURI]
  );

  const beginQuiz = useCallback(
    (level: TestLevel, table?: number, useShuffle = shuffled) => {
      clearTransitionTimer();
      cancelSpeech();
      playSfx('pop', settings.sfxEnabled);

      const nextQuestions =
        level === 'experto'
          ? buildExpertQuestions(settings.includeExtendedTables, 20)
          : buildTableTestQuestions(table ?? 1, useShuffle);

      setSelectedLevel(level);
      setActiveTable(level === 'experto' ? undefined : table);
      setQuestions(nextQuestions);
      setQuestionIndex(0);
      setInputValue('');
      setAttemptsOnCurrent(0);
      setFirstTryCorrect(0);
      setTotalMistakes(0);
      setStreak(0);
      setBestStreak(0);
      setMissedFacts([]);
      setFeedback({ kind: 'idle' });
      setIsTransitioning(false);
      setLastResult(null);
      setScreen('quiz');
    },
    [clearTransitionTimer, settings.includeExtendedTables, settings.sfxEnabled, shuffled]
  );

  // Allow direct launch from Learn mode ("Probar esta tabla")
  useEffect(() => {
    if (initialTable) {
      const level: TestLevel = [1, 2, 3, 4, 10].includes(initialTable) ? 'aprendiz' : 'medio';
      beginQuiz(level, initialTable, false);
      onConsumeInitialTable();
    }
  }, [initialTable, beginQuiz, onConsumeInitialTable]);

  // Speak question whenever questionIndex changes during quiz & preload upcoming question
  useEffect(() => {
    if (screen !== 'quiz') return;
    const q = questions[questionIndex];
    if (!q) return;
    const nextQ = questions[questionIndex + 1];
    if (nextQ) {
      preloadClip(settings.voiceProfile, getQuestionClipId(nextQ.left, nextQ.right));
    }
    preloadClip(settings.voiceProfile, getEquationClipId(q.left, q.right));
    const timer = window.setTimeout(() => {
      speakCurrentQuestion(q);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [screen, questionIndex, questions, speakCurrentQuestion, settings.voiceProfile]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTransitionTimer();
      cancelSpeech();
    };
  }, [clearTransitionTimer]);

  const currentQuestion = questions[questionIndex];

  const finishQuiz = useCallback(
    (finalFirstTryCorrect: number, finalMistakes: number, finalMissed: MissedFact[]) => {
      const total = questions.length;
      const accuracy = Math.round((finalFirstTryCorrect / Math.max(1, total)) * 100);
      const stars = computeStars(accuracy, finalMistakes);

      const result: TestResult = {
        level: selectedLevel,
        tableNumber: activeTable,
        totalQuestions: total,
        firstTryCorrect: finalFirstTryCorrect,
        totalMistakes: finalMistakes,
        accuracy,
        stars,
        missedFacts: finalMissed,
      };

      setLastResult(result);
      setScreen('summary');
      onRecordTestResult(result);
      playSfx(stars >= 2 ? 'fanfare' : 'blockComplete', settings.sfxEnabled);

      const endCopy = getEndFeedback(selectedLevel, accuracy, finalMistakes, activeTable);
      void speakText(endCopy.speech, {
        enabled: settings.voiceEnabled,
        speed: settings.speed,
        voiceProfile: settings.voiceProfile,
        voiceURI: settings.selectedVoiceURI,
        clipId: endCopy.clipId,
      });
    },
    [
      questions.length,
      selectedLevel,
      activeTable,
      onRecordTestResult,
      settings.sfxEnabled,
      settings.voiceEnabled,
      settings.speed,
      settings.voiceProfile,
      settings.selectedVoiceURI,
    ]
  );

  const advanceQuestion = useCallback(
    (nextFirstTryCorrect: number, nextMistakes: number, nextMissed: MissedFact[]) => {
      if (questionIndex + 1 < questions.length) {
        setQuestionIndex((idx) => idx + 1);
        setInputValue('');
        setAttemptsOnCurrent(0);
        setFeedback({ kind: 'idle' });
        setIsTransitioning(false);
      } else {
        setIsTransitioning(false);
        finishQuiz(nextFirstTryCorrect, nextMistakes, nextMissed);
      }
    },
    [questionIndex, questions.length, finishQuiz]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (isTransitioning) return;
      playSfx('pop', settings.sfxEnabled);
      setFeedback((prev) => (prev.kind === 'empty' ? { kind: 'idle' } : prev));
      setInputValue((prev) => {
        if (prev.length >= 3) return prev;
        // Avoid leading zeros like "05", keep single "0"
        if (prev === '0') return digit;
        return prev + digit;
      });
    },
    [isTransitioning, settings.sfxEnabled]
  );

  const handleBackspace = useCallback(() => {
    if (isTransitioning) return;
    playSfx('pop', settings.sfxEnabled);
    setInputValue((prev) => prev.slice(0, -1));
  }, [isTransitioning, settings.sfxEnabled]);

  const handleClear = useCallback(() => {
    if (isTransitioning) return;
    playSfx('pop', settings.sfxEnabled);
    setInputValue('');
  }, [isTransitioning, settings.sfxEnabled]);

  const handleSubmit = useCallback(() => {
    if (isTransitioning || !currentQuestion) return;

    if (inputValue.trim() === '') {
      playSfx('wrong', settings.sfxEnabled);
      setWiggleKey((k) => k + 1);
      setFeedback({ kind: 'empty', text: 'Escribe un número antes de responder' });
      return;
    }

    const numericAnswer = Number(inputValue);
    const isCorrect = numericAnswer === currentQuestion.answer;

    if (isCorrect) {
      const nextFirstTry = attemptsOnCurrent === 0 ? firstTryCorrect + 1 : firstTryCorrect;
      const nextStreak = streak + 1;
      setFirstTryCorrect(nextFirstTry);
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setIsTransitioning(true);

      const praiseIdx = (questionIndex + nextStreak) % PRAISE_PHRASES.length;
      const praise = PRAISE_PHRASES[praiseIdx];
      setFeedback({ kind: 'correct', text: `${praise} ${currentQuestion.left} × ${currentQuestion.right} = ${currentQuestion.answer}` });
      playSfx('correct', settings.sfxEnabled);

      void speakText(praise, {
        enabled: settings.voiceEnabled,
        speed: settings.speed,
        voiceProfile: settings.voiceProfile,
        voiceURI: settings.selectedVoiceURI,
        clipId: `praise_${praiseIdx}`,
      });

      transitionTimerRef.current = window.setTimeout(() => {
        advanceQuestion(nextFirstTry, totalMistakes, missedFacts);
      }, 950);
      return;
    }

    // Wrong answer
    playSfx('wrong', settings.sfxEnabled);
    setWiggleKey((k) => k + 1);
    setStreak(0);
    const nextMistakes = totalMistakes + 1;
    setTotalMistakes(nextMistakes);

    const alreadyRecorded = missedFacts.some(
      (f) => f.left === currentQuestion.left && f.right === currentQuestion.right
    );
    const nextMissed = alreadyRecorded
      ? missedFacts
      : [
          ...missedFacts,
          {
            left: currentQuestion.left,
            right: currentQuestion.right,
            answer: currentQuestion.answer,
          },
        ];
    setMissedFacts(nextMissed);

    if (attemptsOnCurrent === 0) {
      // 1st wrong attempt: give second chance (works properly even for n × 0!)
      setAttemptsOnCurrent(1);
      setInputValue('');
      setFeedback({ kind: 'retry', text: '¿Seguro? ¡Intenta una vez más!' });
      void speakText('¿Seguro? Intenta de nuevo.', {
        enabled: settings.voiceEnabled,
        speed: settings.speed,
        voiceProfile: settings.voiceProfile,
        voiceURI: settings.selectedVoiceURI,
        clipId: 'retry',
      });
    } else {
      // 2nd wrong attempt: reveal answer and move on smoothly
      setIsTransitioning(true);
      setFeedback({
        kind: 'reveal',
        text: `${currentQuestion.left} × ${currentQuestion.right} = ${currentQuestion.answer}. ¡Recuérdalo para la próxima!`,
      });
      void speakText(
        formatEquationSpeech(currentQuestion.left, currentQuestion.right, currentQuestion.answer),
        {
          enabled: settings.voiceEnabled,
          speed: settings.speed,
          voiceProfile: settings.voiceProfile,
          voiceURI: settings.selectedVoiceURI,
          clipId: getEquationClipId(currentQuestion.left, currentQuestion.right),
        }
      );

      transitionTimerRef.current = window.setTimeout(() => {
        advanceQuestion(firstTryCorrect, nextMistakes, nextMissed);
      }, 2400);
    }
  }, [
    isTransitioning,
    currentQuestion,
    inputValue,
    attemptsOnCurrent,
    firstTryCorrect,
    streak,
    questionIndex,
    totalMistakes,
    missedFacts,
    settings.sfxEnabled,
    settings.voiceEnabled,
    settings.speed,
    settings.voiceProfile,
    settings.selectedVoiceURI,
    advanceQuestion,
  ]);

  // Physical keyboard support during quiz
  useEffect(() => {
    if (screen !== 'quiz') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Delete' || e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        speakCurrentQuestion(currentQuestion);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, handleDigit, handleBackspace, handleClear, handleSubmit, speakCurrentQuestion, currentQuestion]);

  // 1) Level Picker
  if (screen === 'levels') {
    return (
      <section className="mx-auto w-full max-w-4xl space-y-6">
        <div className="rounded-3xl border-2 border-amber-100 bg-white/95 p-6 text-center shadow-lg shadow-amber-950/5 sm:p-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-800">
            <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
            Desafío interactivo
          </span>
          <h1 className="font-display mt-3 text-3xl font-bold text-slate-900 sm:text-4xl">
            ¡Prueba cuánto has aprendido!
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-base text-slate-600">
            Elige un nivel, responde usando el teclado en pantalla o tu teclado físico y colecciona las{' '}
            <strong className="font-bold text-amber-600">3 estrellas</strong> en cada tabla.
          </p>

          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {/* Aprendiz */}
            <button
              type="button"
              onClick={() => {
                playSfx('pop', settings.sfxEnabled);
                setSelectedLevel('aprendiz');
                setScreen('pick-table');
              }}
              className="btn-tactile flex flex-col items-center justify-between rounded-3xl border-2 border-emerald-200 bg-gradient-to-b from-emerald-50 to-white p-6 text-center shadow-[0_5px_0_#a7f3d0] transition hover:border-emerald-400"
            >
              <span className="text-4xl" aria-hidden="true">🌱</span>
              <div className="mt-3">
                <span className="font-display block text-2xl font-bold text-emerald-900">Aprendiz</span>
                <span className="mt-1 block text-sm font-semibold text-slate-600">
                  Tablas del 1, 2, 3, 4 y 10
                </span>
              </div>
              <span className="mt-4 inline-flex items-center rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-extrabold text-white">
                Elegir tabla →
              </span>
            </button>

            {/* Medio */}
            <button
              type="button"
              onClick={() => {
                playSfx('pop', settings.sfxEnabled);
                setSelectedLevel('medio');
                setScreen('pick-table');
              }}
              className="btn-tactile flex flex-col items-center justify-between rounded-3xl border-2 border-sky-200 bg-gradient-to-b from-sky-50 to-white p-6 text-center shadow-[0_5px_0_#bae6fd] transition hover:border-sky-400"
            >
              <span className="text-4xl" aria-hidden="true">🚀</span>
              <div className="mt-3">
                <span className="font-display block text-2xl font-bold text-sky-900">Medio</span>
                <span className="mt-1 block text-sm font-semibold text-slate-600">
                  {settings.includeExtendedTables
                    ? 'Tablas del 5, 6, 7, 8, 9, 11 y 12'
                    : 'Tablas del 5, 6, 7, 8 y 9'}
                </span>
              </div>
              <span className="mt-4 inline-flex items-center rounded-full bg-sky-600 px-4 py-1.5 text-xs font-extrabold text-white">
                Elegir tabla →
              </span>
            </button>

            {/* Experto */}
            <button
              type="button"
              onClick={() => beginQuiz('experto')}
              className="btn-tactile flex flex-col items-center justify-between rounded-3xl border-2 border-amber-300 bg-gradient-to-b from-amber-50 to-white p-6 text-center shadow-[0_5px_0_#fcd34d] transition hover:border-amber-500"
            >
              <span className="text-4xl" aria-hidden="true">🏆</span>
              <div className="mt-3">
                <span className="font-display block text-2xl font-bold text-amber-900">Experto</span>
                <span className="mt-1 block text-sm font-semibold text-slate-600">
                  20 multiplicaciones aleatorias de todas las tablas
                </span>
                {progress.expert.timesCompleted > 0 && (
                  <span className="mt-2 flex flex-col items-center gap-1">
                    <StarsDisplay stars={progress.expert.bestStars} size="sm" />
                    <span className="text-xs font-bold text-amber-700">
                      Mejor marca: {progress.expert.bestScore}/20
                    </span>
                  </span>
                )}
              </div>
              <span className="mt-4 inline-flex items-center rounded-full bg-amber-500 px-4 py-1.5 text-xs font-extrabold text-white">
                ¡Aceptar reto! →
              </span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  // 2) Table Picker for Aprendiz / Medio
  if (screen === 'pick-table') {
    const levelTables = getTablesForLevel(
      selectedLevel === 'medio' ? 'medio' : 'aprendiz',
      settings.includeExtendedTables
    );
    const isMedio = selectedLevel === 'medio';

    return (
      <section className="mx-auto w-full max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              playSfx('pop', settings.sfxEnabled);
              setScreen('levels');
            }}
            className="btn-tactile inline-flex min-h-11 items-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 shadow-sm hover:border-amber-300"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Volver a niveles
          </button>

          <button
            type="button"
            aria-pressed={shuffled}
            onClick={() => {
              playSfx('pop', settings.sfxEnabled);
              setShuffled((s) => !s);
            }}
            className={`btn-tactile inline-flex min-h-11 items-center gap-2 rounded-2xl border-2 px-4 py-2 text-sm font-bold transition ${
              shuffled
                ? 'border-violet-400 bg-violet-600 text-white shadow-[0_3px_0_#5b21b6]'
                : 'border-slate-200 bg-white text-slate-700 hover:border-violet-200'
            }`}
          >
            <Shuffle className="h-4 w-4" aria-hidden="true" />
            {shuffled ? 'Preguntas mezcladas' : 'Preguntas en orden (0–10)'}
          </button>
        </div>

        <div className="rounded-3xl border-2 border-slate-100 bg-white p-6 text-center shadow-xl sm:p-8">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider ${
              isMedio ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            Nivel {isMedio ? 'Medio' : 'Aprendiz'}
          </span>
          <h1 className="font-display mt-3 text-3xl font-bold text-slate-900">
            ¡Elige una tabla para probar!
          </h1>

          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
            {levelTables.map((num) => {
              const stat = getTableProgress(progress, num);
              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => beginQuiz(selectedLevel, num)}
                  className={`btn-tactile flex min-h-28 flex-col items-center justify-between rounded-2xl border-2 p-4 transition ${
                    isMedio
                      ? 'border-sky-200 bg-gradient-to-b from-sky-500 to-blue-600 text-white shadow-[0_5px_0_#1d4ed8] hover:brightness-105'
                      : 'border-emerald-200 bg-gradient-to-b from-emerald-500 to-teal-600 text-white shadow-[0_5px_0_#0f766e] hover:brightness-105'
                  }`}
                >
                  <span className="text-xs font-bold uppercase tracking-wider text-white/85">
                    Tabla del
                  </span>
                  <span className="font-display text-4xl font-bold tabular-nums">{num}</span>
                  <div className="rounded-full bg-white/95 px-2 py-0.5 shadow-sm">
                    <StarsDisplay stars={stat.bestStars} size="sm" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  // 3) Active Quiz Stage
  if (screen === 'quiz' && currentQuestion) {
    const progressPercent = Math.round(((questionIndex + 1) / Math.max(1, questions.length)) * 100);

    return (
      <section className="mx-auto w-full max-w-xl space-y-4">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              clearTransitionTimer();
              cancelSpeech();
              playSfx('pop', settings.sfxEnabled);
              setScreen(selectedLevel === 'experto' ? 'levels' : 'pick-table');
            }}
            className="btn-tactile inline-flex min-h-11 items-center gap-1.5 rounded-2xl border-2 border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 hover:border-amber-300"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Salir
          </button>

          <div className="flex items-center gap-2">
            {streak >= 2 && (
              <span className="animate-pop-in inline-flex items-center gap-1 rounded-full bg-orange-100 px-3 py-1 text-xs font-extrabold text-orange-700">
                <Flame className="h-3.5 w-3.5 fill-orange-500 text-orange-600" aria-hidden="true" />
                Racha ×{streak}
              </span>
            )}
            <span className="rounded-full bg-white px-3.5 py-1.5 text-sm font-extrabold text-slate-700 shadow-sm ring-1 ring-slate-200 tabular-nums">
              {questionIndex + 1} / {questions.length}
            </span>
          </div>
        </div>

        {/* Quiz card */}
        <div className="overflow-hidden rounded-3xl border-2 border-amber-100 bg-white shadow-xl shadow-amber-950/5">
          {/* Progress strip */}
          <div className="h-2.5 w-full bg-slate-100">
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progreso de la prueba"
            />
          </div>

          <div className="p-5 sm:p-7">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-display text-lg font-bold text-slate-600">
                {selectedLevel === 'experto'
                  ? 'Modo Experto (Aleatorias)'
                  : `Prueba: Tabla del ${activeTable}`}
              </h1>

              <button
                type="button"
                onClick={() => speakCurrentQuestion(currentQuestion)}
                aria-label="Escuchar la pregunta otra vez"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-extrabold text-indigo-700 transition hover:bg-indigo-100"
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                Escuchar
              </button>
            </div>

            {/* Equation + Answer Box */}
            <div
              key={`${questionIndex}-${wiggleKey}`}
              className={`mt-5 flex flex-wrap items-center justify-center gap-3 rounded-3xl border-2 px-4 py-6 sm:gap-4 sm:py-8 ${
                feedback.kind === 'correct'
                  ? 'border-emerald-300 bg-emerald-50/70'
                  : feedback.kind === 'retry' || feedback.kind === 'empty'
                    ? 'animate-wiggle border-rose-300 bg-rose-50/70'
                    : feedback.kind === 'reveal'
                      ? 'border-amber-300 bg-amber-50/70'
                      : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <span className="font-display text-5xl font-bold text-indigo-700 tabular-nums sm:text-6xl">
                {currentQuestion.left}
              </span>
              <span className="font-display text-4xl font-bold text-slate-400 sm:text-5xl">×</span>
              <span className="font-display text-5xl font-bold text-sky-600 tabular-nums sm:text-6xl">
                {currentQuestion.right}
              </span>
              <span className="font-display text-4xl font-bold text-slate-400 sm:text-5xl">=</span>

              <div
                aria-live="polite"
                aria-label={`Tu respuesta: ${inputValue || 'vacía'}`}
                className={`font-display flex min-h-16 min-w-28 items-center justify-center rounded-2xl border-2 bg-white px-4 text-5xl font-bold tabular-nums shadow-inner sm:min-h-20 sm:min-w-32 sm:text-6xl ${
                  feedback.kind === 'correct'
                    ? 'border-emerald-400 text-emerald-600'
                    : feedback.kind === 'reveal'
                      ? 'border-amber-400 text-amber-600'
                      : inputValue
                        ? 'border-indigo-400 text-slate-900'
                        : 'border-dashed border-slate-300 text-slate-300'
                }`}
              >
                {feedback.kind === 'reveal' ? currentQuestion.answer : inputValue || '?'}
              </div>
            </div>

            {/* Feedback message slot (fixed height so layout never jumps) */}
            <div className="mt-3 flex min-h-9 items-center justify-center text-center" aria-live="polite">
              {feedback.kind !== 'idle' && (
                <p
                  className={`rounded-full px-4 py-1 text-sm font-extrabold ${
                    feedback.kind === 'correct'
                      ? 'bg-emerald-100 text-emerald-800'
                      : feedback.kind === 'reveal'
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {feedback.text}
                </p>
              )}
            </div>

            {/* Tactile Numeric Keypad */}
            <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={isTransitioning}
                  onClick={() => handleDigit(digit)}
                  className="btn-tactile font-display min-h-14 rounded-2xl border-2 border-slate-200 bg-white text-2xl font-bold text-slate-800 shadow-[0_4px_0_#cbd5e1] hover:border-indigo-300 hover:bg-indigo-50/40 disabled:opacity-50 sm:min-h-16 sm:text-3xl"
                >
                  {digit}
                </button>
              ))}

              <button
                type="button"
                disabled={isTransitioning}
                onClick={handleBackspace}
                aria-label="Borrar último dígito"
                className="btn-tactile inline-flex min-h-14 items-center justify-center gap-1.5 rounded-2xl border-2 border-rose-200 bg-rose-50 text-base font-extrabold text-rose-700 shadow-[0_4px_0_#fecdd3] hover:bg-rose-100 disabled:opacity-50 sm:min-h-16"
              >
                <Delete className="h-5 w-5" aria-hidden="true" />
                Borrar
              </button>

              <button
                type="button"
                disabled={isTransitioning}
                onClick={() => handleDigit('0')}
                className="btn-tactile font-display min-h-14 rounded-2xl border-2 border-slate-200 bg-white text-2xl font-bold text-slate-800 shadow-[0_4px_0_#cbd5e1] hover:border-indigo-300 hover:bg-indigo-50/40 disabled:opacity-50 sm:min-h-16 sm:text-3xl"
              >
                0
              </button>

              <button
                type="button"
                disabled={isTransitioning}
                onClick={handleSubmit}
                className="btn-tactile inline-flex min-h-14 items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 text-base font-extrabold text-white shadow-[0_4px_0_#047857] hover:bg-emerald-400 disabled:opacity-50 sm:min-h-16 sm:text-lg"
              >
                <Check className="h-5 w-5 stroke-[3]" aria-hidden="true" />
                Enviar
              </button>
            </div>

            <p className="mt-4 text-center text-xs font-semibold text-slate-400">
              También puedes escribir con tu teclado y pulsar{' '}
              <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">Enter</kbd>
            </p>
          </div>
        </div>
      </section>
    );
  }

  // 4) Summary Screen
  if (screen === 'summary' && lastResult) {
    const endCopy = getEndFeedback(
      lastResult.level,
      lastResult.accuracy,
      lastResult.totalMistakes,
      lastResult.tableNumber
    );

    return (
      <section className="mx-auto w-full max-w-2xl">
        <div className="animate-pop-in rounded-3xl border-2 border-amber-200 bg-white p-6 text-center shadow-xl sm:p-8">
          <div className="flex justify-center">
            <StarsDisplay stars={lastResult.stars} size="lg" />
          </div>

          <h1 className="font-display mt-4 text-3xl font-bold text-slate-900 sm:text-4xl">
            {endCopy.title}
          </h1>
          <p className="mx-auto mt-2 max-w-md text-base text-slate-600">{endCopy.message}</p>

          {/* Metrics */}
          <div className="mt-6 grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-emerald-50 p-3.5">
              <p className="text-xs font-bold uppercase text-emerald-700">A la primera</p>
              <p className="font-display mt-1 text-2xl font-bold text-emerald-900 tabular-nums sm:text-3xl">
                {lastResult.firstTryCorrect}/{lastResult.totalQuestions}
              </p>
            </div>
            <div className="rounded-2xl bg-indigo-50 p-3.5">
              <p className="text-xs font-bold uppercase text-indigo-700">Precisión</p>
              <p className="font-display mt-1 text-2xl font-bold text-indigo-900 tabular-nums sm:text-3xl">
                {lastResult.accuracy}%
              </p>
            </div>
            <div className="rounded-2xl bg-amber-50 p-3.5">
              <p className="text-xs font-bold uppercase text-amber-700">Mejor racha</p>
              <p className="font-display mt-1 text-2xl font-bold text-amber-900 tabular-nums sm:text-3xl">
                {bestStreak}
              </p>
            </div>
          </div>

          {/* Missed facts review */}
          {lastResult.missedFacts.length > 0 && (
            <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-left">
              <p className="flex items-center gap-1.5 text-sm font-extrabold text-amber-900">
                <Sparkles className="h-4 w-4 text-amber-600" aria-hidden="true" />
                Para repasar (toca cualquiera para escucharla):
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {lastResult.missedFacts.map((fact) => (
                  <button
                    key={`${fact.left}x${fact.right}`}
                    type="button"
                    onClick={() => {
                      playSfx('pop', settings.sfxEnabled);
                      void speakText(formatEquationSpeech(fact.left, fact.right, fact.answer), {
                        enabled: true,
                        speed: settings.speed,
                        voiceProfile: settings.voiceProfile,
                        voiceURI: settings.selectedVoiceURI,
                        clipId: getEquationClipId(fact.left, fact.right),
                      });
                    }}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-sm font-extrabold text-slate-800 shadow-sm ring-1 ring-amber-200 transition hover:bg-amber-100 tabular-nums"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                    {fact.left} × {fact.right} = {fact.answer}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => beginQuiz(lastResult.level, lastResult.tableNumber)}
              className="btn-tactile inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-amber-500 px-6 py-3 text-base font-extrabold text-white shadow-[0_4px_0_#b45309] hover:bg-amber-400"
            >
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
              Intentar de nuevo
            </button>

            {lastResult.tableNumber !== undefined && (
              <button
                type="button"
                onClick={() => {
                  playSfx('pop', settings.sfxEnabled);
                  onGoToLearnTable(lastResult.tableNumber!);
                }}
                className="btn-tactile inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-base font-bold text-white shadow-[0_4px_0_#3730a3] hover:bg-indigo-500"
              >
                <BookOpen className="h-5 w-5" aria-hidden="true" />
                Repasar en Aprender
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                playSfx('pop', settings.sfxEnabled);
                setScreen('levels');
              }}
              className="btn-tactile inline-flex min-h-12 items-center justify-center rounded-2xl border-2 border-slate-200 bg-white px-5 py-3 text-base font-bold text-slate-700 hover:bg-slate-50"
            >
              Otros niveles
            </button>
          </div>
        </div>
      </section>
    );
  }

  return null;
}
