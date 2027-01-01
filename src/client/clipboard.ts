/**
 * Feedback state for the generator's copy buttons. Each press or regeneration advances `generation`,
 * so a slow clipboard write or an earlier timer never marks bets that changed or replaces a newer answer.
 * specs/clipboard.tla.ts checks this code with overlapping writes, regenerations, and timers.
 */
export type CopyAnswer = '' | 'Copiado' | 'Não copiado';

export interface ClipboardState<T> {
  generation: number;
  activeToken: number;
  active: T | null;
  answer: CopyAnswer;
  lastSpoken: string;
}

export const createClipboardState = <T>(): ClipboardState<T> => ({
  generation: 0,
  activeToken: 0,
  active: null,
  answer: '',
  lastSpoken: '',
});

export function beginCopy<T>(state: ClipboardState<T>): number {
  state.generation++;
  return state.generation;
}

export function completeCopy<T>(
  state: ClipboardState<T>,
  token: number,
  button: T,
  ok: boolean,
): { answer: Exclude<CopyAnswer, ''>; spoken: string } | null {
  if (token !== state.generation) return null;
  const answer = ok ? 'Copiado' : 'Não copiado';
  // VoiceOver skips identical consecutive live-region messages even after clearing.
  const spoken = answer === state.lastSpoken ? `${answer}\u00a0` : answer;
  state.activeToken = token;
  state.active = button;
  state.answer = answer;
  state.lastSpoken = spoken;
  return { answer, spoken };
}

export function expireCopy<T>(state: ClipboardState<T>, token: number): boolean {
  if (token !== state.activeToken) return false;
  state.activeToken = 0;
  state.active = null;
  state.answer = '';
  return true;
}

export function invalidateCopy<T>(state: ClipboardState<T>): void {
  state.generation++;
  state.activeToken = 0;
  state.active = null;
  state.answer = '';
}
