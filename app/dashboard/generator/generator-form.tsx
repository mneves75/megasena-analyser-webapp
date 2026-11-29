'use client';

import { useState, useReducer, useEffect, useRef } from 'react';
import { BudgetSelector, GenerationControls, BetList } from '@/components/bet-generator';
import { type BetStrategy } from '@/lib/analytics/bet-generator.types';
import {
  BET_GENERATION_LIMITS,
  BET_GENERATION_MODE,
  type BetGenerationMode,
} from '@/lib/constants';
import {
  INITIAL_GENERATOR_FORM_STATE,
  transitionGeneratorForm,
} from '@/lib/state-machines/generator-fsm';
import { generateBets } from './actions';
import { pt } from '@/lib/i18n';

export function GeneratorForm() {
  const [budget, setBudget] = useState<number>(50);
  const [strategy, setStrategy] = useState<BetStrategy>('balanced');
  const [mode, setMode] = useState<BetGenerationMode>(BET_GENERATION_MODE.OPTIMIZED);
  const [formState, dispatch] = useReducer(transitionGeneratorForm, INITIAL_GENERATOR_FORM_STATE);

  const isMountedRef = useRef(true);
  const nextRequestIdRef = useRef(0);
  const errorRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      dispatch({ type: 'CANCEL' });
    };
  }, []);

  // The optimizer's dynamic program is bounded by a lower budget than the other
  // modes, and the API rejects anything above it. Mirror that ceiling in the
  // form so the limit is visible before submitting rather than as a 400.
  const maxBudget =
    mode === BET_GENERATION_MODE.OPTIMIZED
      ? BET_GENERATION_LIMITS.OPTIMIZED_MAX_BUDGET
      : BET_GENERATION_LIMITS.MAX_BUDGET;
  const isBudgetValid = budget >= BET_GENERATION_LIMITS.MIN_BUDGET && budget <= maxBudget;

  async function handleGenerate(): Promise<void> {
    nextRequestIdRef.current += 1;
    const requestId = nextRequestIdRef.current;
    dispatch({ type: 'SUBMIT', requestId });

    try {
      const data = await generateBets(budget, strategy, mode);
      if (!isMountedRef.current) return;

      if ('error' in data) {
        dispatch({ type: 'FAIL', requestId, message: data.error });
        requestAnimationFrame(() => errorRef.current?.focus());
        return;
      }
      dispatch({ type: 'SUCCEED', requestId, result: data });
      requestAnimationFrame(() => resultsRef.current?.focus());
    } catch {
      if (!isMountedRef.current) return;
      dispatch({ type: 'FAIL', requestId, message: pt.generatorForm.errorFallback });
      requestAnimationFrame(() => errorRef.current?.focus());
    }
  }

  return (
    <section aria-labelledby="generator-form-title">
      <h2 id="generator-form-title" className="sr-only">
        Configurar e gerar apostas
      </h2>
      {formState.error && (
        <div
          ref={errorRef}
          role="alert"
          aria-live="assertive"
          tabIndex={-1}
          className="mb-6 border-t-2 border-destructive pt-3 text-destructive focus-ring"
        >
          <strong className="font-semibold">{pt.generatorForm.errorPrefix}:</strong> {formState.error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3 mb-8">
        <div className="lg:col-span-1">
          <BudgetSelector
            value={budget}
            onChange={setBudget}
            min={BET_GENERATION_LIMITS.MIN_BUDGET}
            max={maxBudget}
            isOptimizedMode={mode === BET_GENERATION_MODE.OPTIMIZED}
            className="h-full"
          />
        </div>

        <div className="lg:col-span-2">
          <GenerationControls
            strategy={strategy}
            mode={mode}
            onStrategyChange={setStrategy}
            onModeChange={setMode}
            onGenerate={handleGenerate}
            isGenerating={formState.phase === 'submitting'}
            disabled={!isBudgetValid}
          />
        </div>
      </div>

      <div
        ref={resultsRef}
        tabIndex={-1}
        aria-live="polite"
        className="mt-8 focus-visible:outline-none"
      >
        {formState.result ? (
          <BetList key={formState.result.bets.map((bet) => bet.id).join('|')} result={formState.result} />
        ) : null}
      </div>
    </section>
  );
}
