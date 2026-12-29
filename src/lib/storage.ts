import type { MathXProgress, TableProgress, UserSettings } from '../types';

const STORAGE_KEY = 'mathx_progress_v2';

export const DEFAULT_SETTINGS: UserSettings = {
  voiceEnabled: true,
  sfxEnabled: true,
  speed: 'normal',
  voiceProfile: 'salome',
  selectedVoiceURI: '',
  includeExtendedTables: false,
};

export const DEFAULT_PROGRESS: MathXProgress = {
  tables: {},
  expert: {
    bestScore: 0,
    bestStars: 0,
    timesCompleted: 0,
  },
  settings: { ...DEFAULT_SETTINGS },
};

export function loadProgress(): MathXProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_PROGRESS);
    const parsed = JSON.parse(raw) as Partial<MathXProgress>;
    return {
      tables: parsed.tables && typeof parsed.tables === 'object' ? parsed.tables : {},
      expert: {
        bestScore: parsed.expert?.bestScore ?? 0,
        bestStars: parsed.expert?.bestStars ?? 0,
        timesCompleted: parsed.expert?.timesCompleted ?? 0,
      },
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return structuredClone(DEFAULT_PROGRESS);
  }
}

export function saveProgress(progress: MathXProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function getTableProgress(progress: MathXProgress, table: number): TableProgress {
  return (
    progress.tables[table] ?? {
      learned: false,
      bestStars: 0,
      bestAccuracy: 0,
      timesCompleted: 0,
    }
  );
}

export function getTotalStars(progress: MathXProgress, includeExtended: boolean): {
  earned: number;
  max: number;
} {
  const maxTable = includeExtended ? 12 : 10;
  let earned = 0;
  for (let t = 1; t <= maxTable; t++) {
    earned += progress.tables[t]?.bestStars ?? 0;
  }
  earned += progress.expert.bestStars;
  return {
    earned,
    max: maxTable * 3 + 3,
  };
}
