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
import { requestBets } from '@/src/lib/request-bets';
import { generatorText } from '@/lib/i18n-generator';
import { parseBrl } from '@/lib/format';

export function GeneratorForm(): React.JSX.Element {
  const [budgetText, setBudgetText] = useState('50');
  const [strategy, setStrategy] = useState<BetStrategy>('balanced');
  const [mode, setMode] = useState<BetGenerationMode>(BET_GENERATION_MODE.OPTIMIZED);
  const [formState, dispatch] = useReducer(transitionGeneratorForm, INITIAL_GENERATOR_FORM_STATE);

  const budget = parseBrl(budgetText);
  const formRef = useRef<HTMLDivElement>(null);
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

  // Choices made before this script loaded, or that the browser restores on Back
  // (some only by `pageshow`), are on the page but not in the state.
  useEffect(() => {
    const adopt = (): void => {
      const chosen = (name: string) =>
        formRef.current?.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value;
      const typed = formRef.current?.querySelector<HTMLInputElement>('#budget-input')?.value;
      if (typed !== undefined) setBudgetText(typed);
      const shownStrategy = generatorText.strategies.find(({ value }) => value === chosen('strategy'));
      if (shownStrategy) setStrategy(shownStrategy.value);
      const shownMode = generatorText.modes.find(({ value }) => value === chosen('mode'));
      if (shownMode) setMode(shownMode.value);
    };
    adopt();
    window.addEventListener('pageshow', adopt);
    return () => window.removeEventListener('pageshow', adopt);
  }, []);

  useEffect(() => {
    if (formState.error) {
      errorRef.current?.focus({ preventScroll: true });
      errorRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    }
  }, [formState.error]);

  useEffect(() => {
    if (formState.result) {
      resultsRef.current?.focus({ preventScroll: true });
      resultsRef.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    }
  }, [formState.result]);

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
      const data = await requestBets({ budget, strategy, mode });
      if (!isMountedRef.current) return;

      if ('error' in data) {
        dispatch({ type: 'FAIL', requestId, message: data.error });
        return;
      }
      dispatch({ type: 'SUCCEED', requestId, result: data });
    } catch {
      if (!isMountedRef.current) return;
      dispatch({ type: 'FAIL', requestId, message: generatorText.errorFallback });
    }
  }

  return (
    <section aria-labelledby="generator-form-title">
      <h2 id="generator-form-title" className="sr-only">
        Configurar e gerar apostas
      </h2>

      <div ref={formRef} className="grid gap-6 lg:grid-cols-3 mb-8">
        <div className="lg:col-span-1">
          <BudgetSelector
            value={budgetText}
            onChange={setBudgetText}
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

      {/* Reserve stable height below controls so async results/errors produce zero CLS. */}
      <div
        ref={resultsRef}
        tabIndex={-1}
        aria-live="polite"
        className="mt-8 min-h-[100svh] scroll-mt-20 focus-visible:outline-none"
      >
        {formState.error && (
          <div
            ref={errorRef}
            role="alert"
            aria-live="assertive"
            tabIndex={-1}
            className="mb-6 border-t-2 border-destructive pt-3 text-destructive focus-ring"
          >
            <strong className="font-semibold">{generatorText.errorPrefix}:</strong> {formState.error}
          </div>
        )}
        {formState.result ? (
          <BetList
            key={formState.result.bets.map((bet) => bet.id).join('|')}
            result={formState.result}
          />
        ) : !formState.error ? (
          <div className="border-t border-border pt-6 text-sm text-muted-foreground">
            {formState.phase === 'submitting'
              ? 'Gerando combinações dentro do orçamento informado…'
              : 'Defina o orçamento, a estratégia e o modo acima para listar os jogos sugeridos nesta área.'}
          </div>
        ) : null}
      </div>
    </section>
  );
}
