import type { LearnStep, TestLevel, TestQuestion } from '../types';
import { formatEquationSpeech, getEquationClipId } from './audio';

const BLOCK_LIMITS = [2, 5, 8, 10] as const;

const NORMAL_MILESTONES: Array<{ clipId: string; title: string; subtitle: string; speech: string }> = [
  {
    clipId: 'milestone_normal_0',
    title: '¡Fácil, verdad?',
    subtitle: 'Vamos de nuevo, ahora hasta el 5.',
    speech: '¡Fácil, verdad? ¡Vamos de nuevo, ahora hasta el cinco!',
  },
  {
    clipId: 'milestone_normal_1',
    title: '¡Muy bien!',
    subtitle: 'Lo estás haciendo genial. Sigamos hasta el 8.',
    speech: '¡Muy bien! Ahora un poco más.',
  },
  {
    clipId: 'milestone_normal_2',
    title: '¡Casi terminamos!',
    subtitle: 'Última ronda completa hasta el 10.',
    speech: '¡Casi terminamos! Vamos por la ronda completa.',
  },
  {
    clipId: 'milestone_normal_3',
    title: '¡Ahora al revés!',
    subtitle: 'Tranquilo, el orden cambia pero el resultado es el mismo.',
    speech: '¡Felicitaciones! ¿Qué tal ahora al revés? Tranquilo, el resultado es exactamente el mismo.',
  },
];

const INVERTED_MILESTONES: Array<{ clipId: string; title: string; subtitle: string; speech: string }> = [
  {
    clipId: 'milestone_inverted_0',
    title: '¡Ves que es igual!',
    subtitle: 'Vamos de nuevo al revés hasta el 5.',
    speech: '¡Ves que es igual! ¡Vamos de nuevo!',
  },
  {
    clipId: 'milestone_inverted_1',
    title: '¡Excelente ritmo!',
    subtitle: 'Seguimos al revés hasta el 8.',
    speech: '¡Excelente ritmo! Ahora un poco más.',
  },
  {
    clipId: 'milestone_inverted_2',
    title: '¡Último empujón!',
    subtitle: 'Completemos toda la tabla invertida hasta el 10.',
    speech: '¡Casi terminamos! Última ronda.',
  },
];

/**
 * Generates the exact progressive cumulative repetition sequence of Math-X:
 * Phase 1 (normal): n×0..2, n×0..5, n×0..8, n×0..10
 * Phase 2 (inverted): 0×n..2×n, 0×n..5×n, 0×n..8×n, 0×n..10×n
 */
export function buildLearnSteps(table: number): LearnStep[] {
  const steps: LearnStep[] = [];

  const appendPhase = (phase: 'normal' | 'inverted') => {
    BLOCK_LIMITS.forEach((maxFactor, blockIndex) => {
      const runningItems: Array<{ left: number; right: number; result: number; index: number }> = [];

      for (let i = 0; i <= maxFactor; i++) {
        const left = phase === 'normal' ? table : i;
        const right = phase === 'normal' ? i : table;
        const result = left * right;
        runningItems.push({ left, right, result, index: i });

        steps.push({
          id: `${phase}-b${blockIndex}-i${i}`,
          kind: 'equation',
          phase,
          blockIndex,
          blockMax: maxFactor,
          left,
          right,
          result,
          blockItems: [...runningItems],
          clipId: getEquationClipId(left, right),
          speechText: formatEquationSpeech(left, right, result),
        });
      }

      const milestoneList = phase === 'normal' ? NORMAL_MILESTONES : INVERTED_MILESTONES;
      const milestone = milestoneList[blockIndex];
      if (milestone) {
        steps.push({
          id: `${phase}-milestone-${blockIndex}`,
          kind: 'milestone',
          phase,
          blockIndex,
          blockMax: maxFactor,
          left: phase === 'normal' ? table : maxFactor,
          right: phase === 'normal' ? maxFactor : table,
          result: table * maxFactor,
          blockItems: [...runningItems],
          title: milestone.title,
          subtitle: milestone.subtitle,
          clipId: milestone.clipId,
          speechText: milestone.speech,
        });
      }
    });
  };

  appendPhase('normal');
  appendPhase('inverted');

  return steps;
}

export function getFullTableItems(table: number, phase: 'normal' | 'inverted') {
  return Array.from({ length: 11 }, (_, i) => {
    const left = phase === 'normal' ? table : i;
    const right = phase === 'normal' ? i : table;
    return { left, right, result: left * right, index: i };
  });
}

export function getTablesForLevel(
  level: Exclude<TestLevel, 'experto'>,
  includeExtended: boolean
): number[] {
  if (level === 'aprendiz') {
    return [1, 2, 3, 4, 10];
  }
  return includeExtended ? [5, 6, 7, 8, 9, 11, 12] : [5, 6, 7, 8, 9];
}

export function buildTableTestQuestions(
  table: number,
  shuffled: boolean
): TestQuestion[] {
  const questions: TestQuestion[] = Array.from({ length: 11 }, (_, i) => ({
    left: table,
    right: i,
    answer: table * i,
  }));

  if (!shuffled) return questions;

  // Fisher-Yates shuffle
  for (let i = questions.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [questions[i], questions[j]] = [questions[j], questions[i]];
  }
  return questions;
}

export function buildExpertQuestions(includeExtended: boolean, count = 20): TestQuestion[] {
  const maxFactor = includeExtended ? 12 : 10;
  const pool: TestQuestion[] = [];

  for (let a = 1; a <= maxFactor; a++) {
    for (let b = 0; b <= 10; b++) {
      pool.push({ left: a, right: b, answer: a * b });
    }
  }

  // Shuffle pool and take `count` unique questions
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, count);
}

export function computeStars(accuracy: number, totalMistakes: number): number {
  if (totalMistakes === 0 && accuracy === 100) return 3;
  if (accuracy >= 80) return 2;
  if (accuracy >= 55) return 1;
  return 0;
}

export function getEndFeedback(
  level: TestLevel,
  accuracy: number,
  totalMistakes: number,
  tableNumber?: number
): { clipId: string; title: string; message: string; speech: string } {
  if (level === 'experto') {
    if (totalMistakes === 0) {
      return {
        clipId: 'end_expert_perfect',
        title: '¡Eres un Súper Experto!',
        message: 'Respondiste todas las multiplicaciones sin un solo error. ¡Increíble!',
        speech: '¡Guau! ¡Eres un súper experto! Respondiste todo perfecto sin ningún error.',
      };
    }
    if (accuracy >= 80) {
      return {
        clipId: 'end_expert_good',
        title: '¡Buen trabajo, Experto!',
        message: 'Dominas casi todas las tablas. Repasa las que fallaste y lograrás el 100%.',
        speech: '¡Buen trabajo! Eres todo un experto. Sigue practicando así.',
      };
    }
    return {
      clipId: 'end_expert_retry',
      title: '¡Buen intento, sigue practicando!',
      message: 'Revisa el módulo de Aprender para reforzar las tablas que más te costaron. ¡Ánimo!',
      speech: '¡Buen intento! Revisa el módulo de aprender y vuelve a intentarlo. ¡Tú puedes!',
    };
  }

  const label = tableNumber ? `la tabla del ${tableNumber}` : 'esta tabla';
  if (totalMistakes === 0) {
    return {
      clipId: 'end_table_perfect',
      title: `¡Dominas ${label}!`,
      message: '¡3 estrellas perfectas! Sigue con ese excelente desempeño.',
      speech: '¡Excelente trabajo! Ya dominas esta tabla con tres estrellas perfectas.',
    };
  }
  if (accuracy >= 80) {
    return {
      clipId: 'end_table_good',
      title: '¡Casi perfecto!',
      message: `Te faltó muy poquito para dominar ${label} al 100%. ¡Prueba de nuevo!`,
      speech: '¡Muy bien! Te faltó muy poquito para dominarla al cien por ciento. ¡Inténtalo una vez más!',
    };
  }
  if (accuracy >= 55) {
    return {
      clipId: 'end_table_ok',
      title: '¡Vas por buen camino!',
      message: `Practica un poco más ${label} en el módulo de Aprender y volverás más fuerte.`,
      speech: '¡Vas por buen camino! Practica un poco más en el módulo de aprender y volverás más fuerte.',
    };
  }
  return {
    clipId: 'end_table_start',
    title: '¡Apenas empiezas, ánimo!',
    message: `Repasa ${label} en el módulo de Aprender con la voz guía y verás qué rápido la memorizas.`,
    speech: '¡Apenas empiezas, ánimo! Repasa esta tabla en el módulo de aprender y verás qué fácil es.',
  };
}
