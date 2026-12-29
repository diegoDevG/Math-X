import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Settings, Star, Trophy, Volume2, VolumeX } from 'lucide-react';
import type { AppMode, MathXProgress, TestResult, UserSettings } from './types';
import {
  DEFAULT_PROGRESS,
  getTableProgress,
  getTotalStars,
  loadProgress,
  saveProgress,
} from './lib/storage';
import { cancelSpeech, playSfx, unlockAudio } from './lib/audio';
import { LearnMode } from './components/LearnMode';
import { TestMode } from './components/TestMode';
import { SettingsDialog } from './components/SettingsDialog';

export function App() {
  const [mode, setMode] = useState<AppMode>('learn');
  const [progress, setProgress] = useState<MathXProgress>(() => loadProgress());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingLearnTable, setPendingLearnTable] = useState<number | null>(null);
  const [pendingTestTable, setPendingTestTable] = useState<number | null>(null);

  // Unlock Web Audio API on first user gesture
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Persist progress whenever it changes
  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  // Update document title per view (Accessibility / SPA best practice)
  useEffect(() => {
    document.title =
      mode === 'learn'
        ? 'Aprender | Math-X Tablas de Multiplicar'
        : '¿Cuánto sé? | Math-X Tablas de Multiplicar';
  }, [mode]);

  const totalStars = useMemo(
    () => getTotalStars(progress, progress.settings.includeExtendedTables),
    [progress]
  );

  const handleUpdateSettings = useCallback((patch: Partial<UserSettings>) => {
    setProgress((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
      },
    }));
  }, []);

  const handleMarkTableLearned = useCallback((table: number) => {
    setProgress((prev) => {
      const current = getTableProgress(prev, table);
      return {
        ...prev,
        tables: {
          ...prev.tables,
          [table]: {
            ...current,
            learned: true,
            timesCompleted: current.timesCompleted + 1,
          },
        },
      };
    });
  }, []);

  const handleRecordTestResult = useCallback((result: TestResult) => {
    setProgress((prev) => {
      if (result.level === 'experto') {
        return {
          ...prev,
          expert: {
            bestScore: Math.max(prev.expert.bestScore, result.firstTryCorrect),
            bestStars: Math.max(prev.expert.bestStars, result.stars),
            timesCompleted: prev.expert.timesCompleted + 1,
          },
        };
      }

      if (result.tableNumber === undefined) return prev;
      const current = getTableProgress(prev, result.tableNumber);
      return {
        ...prev,
        tables: {
          ...prev.tables,
          [result.tableNumber]: {
            ...current,
            bestStars: Math.max(current.bestStars, result.stars),
            bestAccuracy: Math.max(current.bestAccuracy, result.accuracy),
            timesCompleted: current.timesCompleted + 1,
          },
        },
      };
    });
  }, []);

  const handleResetProgress = useCallback(() => {
    cancelSpeech();
    setProgress((prev) => ({
      ...structuredClone(DEFAULT_PROGRESS),
      settings: { ...prev.settings },
    }));
  }, []);

  const switchMode = (nextMode: AppMode) => {
    if (nextMode === mode) return;
    cancelSpeech();
    playSfx('pop', progress.settings.sfxEnabled);
    setMode(nextMode);
  };

  const handleGoToTestTable = useCallback((table: number) => {
    cancelSpeech();
    setPendingTestTable(table);
    setMode('test');
  }, []);

  const handleGoToLearnTable = useCallback((table: number) => {
    cancelSpeech();
    setPendingLearnTable(table);
    setMode('learn');
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="visually-hidden fixed top-3 left-3 z-50 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-lg"
      >
        Ir al contenido principal
      </a>

      {/* Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-indigo-100/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <button
            type="button"
            onClick={() => switchMode('learn')}
            className="flex items-center gap-2.5 rounded-2xl text-left transition hover:opacity-90"
          >
            <span
              className="font-display flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-2xl font-bold text-amber-300 shadow-sm"
              aria-hidden="true"
            >
              ×
            </span>
            <div>
              <span className="font-display block text-xl font-bold leading-none text-slate-900">
                Math-X
              </span>
              <span className="block text-[11px] font-bold text-slate-500">
                Tablas de Multiplicar
              </span>
            </div>
          </button>

          {/* Primary Mode Navigation */}
          <nav
            aria-label="Modos de práctica"
            className="order-3 flex w-full justify-center sm:order-2 sm:w-auto"
          >
            <div className="inline-grid w-full grid-cols-2 rounded-2xl bg-slate-100 p-1 sm:w-auto">
              <button
                type="button"
                aria-current={mode === 'learn' ? 'page' : undefined}
                onClick={() => switchMode('learn')}
                className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-5 py-2 text-sm font-extrabold transition ${
                  mode === 'learn'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                Aprender
              </button>
              <button
                type="button"
                aria-current={mode === 'test' ? 'page' : undefined}
                onClick={() => switchMode('test')}
                className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-5 py-2 text-sm font-extrabold transition ${
                  mode === 'test'
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Trophy className="h-4 w-4" aria-hidden="true" />
                ¿Cuánto sé?
              </button>
            </div>
          </nav>

          {/* Right Controls: Stars + Quick Voice + Settings */}
          <div className="order-2 flex items-center gap-2 sm:order-3">
            <div
              className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm font-extrabold text-amber-800 tabular-nums"
              title={`Has conseguido ${totalStars.earned} de ${totalStars.max} estrellas`}
            >
              <Star className="h-4 w-4 fill-amber-400 text-amber-500" aria-hidden="true" />
              <span>
                {totalStars.earned}
                <span className="text-amber-600/70">/{totalStars.max}</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !progress.settings.voiceEnabled;
                if (!next) cancelSpeech();
                playSfx('pop', progress.settings.sfxEnabled);
                handleUpdateSettings({ voiceEnabled: next });
              }}
              aria-label={progress.settings.voiceEnabled ? 'Silenciar voz' : 'Activar voz'}
              className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-2xl border transition ${
                progress.settings.voiceEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200'
              }`}
            >
              {progress.settings.voiceEnabled ? (
                <Volume2 className="h-5 w-5" aria-hidden="true" />
              ) : (
                <VolumeX className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                playSfx('pop', progress.settings.sfxEnabled);
                setSettingsOpen(true);
              }}
              aria-label="Abrir ajustes de voz y tablas"
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
            >
              <Settings className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="main-content" className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-8">
        {mode === 'learn' ? (
          <LearnMode
            progress={progress}
            settings={progress.settings}
            initialTable={pendingLearnTable}
            onConsumeInitialTable={() => setPendingLearnTable(null)}
            onUpdateSettings={handleUpdateSettings}
            onMarkTableLearned={handleMarkTableLearned}
            onGoToTestTable={handleGoToTestTable}
          />
        ) : (
          <TestMode
            progress={progress}
            settings={progress.settings}
            initialTable={pendingTestTable}
            onConsumeInitialTable={() => setPendingTestTable(null)}
            onRecordTestResult={handleRecordTestResult}
            onGoToLearnTable={handleGoToLearnTable}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/70 bg-white/60 py-4 text-center text-xs font-semibold text-slate-500">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4">
          <span>Math-X — Creado por Diego Andrés Cárdenas</span>
          <span aria-hidden="true">·</span>
          <a
            href="https://github.com/diegoDevG/Math-X"
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-indigo-600 hover:underline"
          >
            GitHub
          </a>
        </div>
      </footer>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={progress.settings}
        onUpdateSettings={handleUpdateSettings}
        onResetProgress={handleResetProgress}
      />
    </div>
  );
}

export default App;
