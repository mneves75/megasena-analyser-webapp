/**
 * Explicit pure state machines for:
 * 1) Bet Generator form lifecycle (request-ID fenced against stale/unmounted replies)
 * 2) Bet deduplication & strategy-to-random fallback progression
 */
import type { BetGenerationResult } from '@/lib/analytics/bet-generator.types';

export type GeneratorFormState =
  | { readonly phase: 'idle'; readonly activeRequestId: number; readonly result: null; readonly error: null }
  | { readonly phase: 'submitting'; readonly activeRequestId: number; readonly result: BetGenerationResult | null; readonly error: null }
  | { readonly phase: 'ready'; readonly activeRequestId: number; readonly result: BetGenerationResult; readonly error: null }
  | { readonly phase: 'error'; readonly activeRequestId: number; readonly result: BetGenerationResult | null; readonly error: string };

export type GeneratorFormEvent =
  | { readonly type: 'SUBMIT'; readonly requestId: number }
  | { readonly type: 'SUCCEED'; readonly requestId: number; readonly result: BetGenerationResult }
  | { readonly type: 'FAIL'; readonly requestId: number; readonly message: string }
  | { readonly type: 'CANCEL' };

export const INITIAL_GENERATOR_FORM_STATE: GeneratorFormState = {
  phase: 'idle',
  activeRequestId: 0,
  result: null,
  error: null,
};

export function transitionGeneratorForm(
  state: GeneratorFormState,
  event: GeneratorFormEvent
): GeneratorFormState {
  switch (event.type) {
    case 'SUBMIT':
      return {
        phase: 'submitting',
        // The caller owns the counter (a ref read synchronously at submit), so
        // the id it later fences SUCCEED/FAIL with is exactly this one.
        activeRequestId: event.requestId,
        result: state.result,
        error: null,
      };
    case 'SUCCEED':
      if (state.phase !== 'submitting' || event.requestId !== state.activeRequestId) {
        return state;
      }
      return {
        phase: 'ready',
        activeRequestId: state.activeRequestId,
        result: event.result,
        error: null,
      };
    case 'FAIL':
      if (state.phase !== 'submitting' || event.requestId !== state.activeRequestId) {
        return state;
      }
      return {
        phase: 'error',
        activeRequestId: state.activeRequestId,
        result: state.result,
        error: event.message,
      };
    case 'CANCEL':
      // Leaving `submitting` is what fences the in-flight reply; the id is kept.
      return {
        phase: state.result ? 'ready' : 'idle',
        activeRequestId: state.activeRequestId,
        result: state.result,
        error: null,
      } as GeneratorFormState;
  }
}

export type DedupState =
  | { readonly phase: 'strategy'; readonly attempt: number; readonly usedFallback: false }
  | { readonly phase: 'fallback'; readonly attempt: number; readonly usedFallback: true }
  | { readonly phase: 'last_resort'; readonly attempt: number; readonly usedFallback: true }
  | { readonly phase: 'accepted'; readonly usedFallback: boolean }
  | { readonly phase: 'exhausted' };

export interface DedupBounds {
  readonly fallbackThreshold: number;
  readonly maxAttempts: number;
  readonly lastResortAttempts: number;
}

export function initialDedupState(): DedupState {
  return { phase: 'strategy', attempt: 0, usedFallback: false };
}

export function stepDedupState(
  state: DedupState,
  isUnique: boolean,
  bounds: DedupBounds
): DedupState {
  if (state.phase === 'accepted' || state.phase === 'exhausted') return state;
  if (isUnique) return { phase: 'accepted', usedFallback: state.usedFallback };

  if (state.phase === 'strategy') {
    const next = state.attempt + 1;
    if (next >= bounds.maxAttempts) return { phase: 'last_resort', attempt: 0, usedFallback: true };
    if (next >= bounds.fallbackThreshold) return { phase: 'fallback', attempt: next, usedFallback: true };
    return { phase: 'strategy', attempt: next, usedFallback: false };
  }
  if (state.phase === 'fallback') {
    const next = state.attempt + 1;
    if (next >= bounds.maxAttempts) return { phase: 'last_resort', attempt: 0, usedFallback: true };
    return { phase: 'fallback', attempt: next, usedFallback: true };
  }
  const next = state.attempt + 1;
  return next >= bounds.lastResortAttempts
    ? { phase: 'exhausted' }
    : { phase: 'last_resort', attempt: next, usedFallback: true };
}
