export type AppMode = 'learn' | 'test';

export type SpeechSpeed = 'slow' | 'normal' | 'fast';

export type NeuralVoiceId = 'salome' | 'gonzalo' | 'browser';

export type TestLevel = 'aprendiz' | 'medio' | 'experto';

export interface TableProgress {
  learned: boolean;
  bestStars: number; // 0 to 3
  bestAccuracy: number; // 0 to 100
  timesCompleted: number;
}

export interface ExpertProgress {
  bestScore: number; // out of 20
  bestStars: number; // 0 to 3
  timesCompleted: number;
}

export interface UserSettings {
  voiceEnabled: boolean;
  sfxEnabled: boolean;
  speed: SpeechSpeed;
  voiceProfile: NeuralVoiceId;
  selectedVoiceURI: string; // used only when voiceProfile === 'browser'
  includeExtendedTables: boolean; // tables 11 and 12
}

export interface MathXProgress {
  tables: Record<number, TableProgress>;
  expert: ExpertProgress;
  settings: UserSettings;
}

export interface LearnStep {
  id: string;
  kind: 'equation' | 'milestone';
  phase: 'normal' | 'inverted';
  blockIndex: number; // 0..3
  blockMax: number; // 2, 5, 8, 10
  left: number;
  right: number;
  result: number;
  /** Visible history items in the current block up to and including this step */
  blockItems: Array<{ left: number; right: number; result: number; index: number }>;
  /** Message shown & spoken on milestone steps */
  title?: string;
  subtitle?: string;
  clipId: string;
  speechText: string;
}

export interface TestQuestion {
  left: number;
  right: number;
  answer: number;
}

export interface MissedFact {
  left: number;
  right: number;
  answer: number;
}

export interface TestResult {
  level: TestLevel;
  tableNumber?: number;
  totalQuestions: number;
  firstTryCorrect: number;
  totalMistakes: number;
  accuracy: number;
  stars: number;
  missedFacts: MissedFact[];
}
