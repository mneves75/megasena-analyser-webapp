/**
 * Explicit pure state machine for the Bet Generator form lifecycle
 * (request-ID fenced against stale/unmounted replies).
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
