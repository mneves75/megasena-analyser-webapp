import { createServerFn } from '@tanstack/react-start';
import { type BetStrategy } from '@/lib/analytics/bet-generator.types';
import {
  BET_GENERATION_MODE,
  type BetGenerationMode,
} from '@/lib/constants';

export interface GenerateBetsInput {
  budget: number;
  strategy: BetStrategy;
  mode: BetGenerationMode;
}

const VALID_STRATEGIES = new Set<BetStrategy>([
  'random',
  'hot_numbers',
  'cold_numbers',
  'balanced',
  'fibonacci',
]);

const VALID_MODES = new Set<BetGenerationMode>([
  BET_GENERATION_MODE.OPTIMIZED,
  BET_GENERATION_MODE.MULTIPLE_ONLY,
  BET_GENERATION_MODE.SIMPLE_ONLY,
  BET_GENERATION_MODE.MIXED,
]);

function validateGenerateInput(raw: GenerateBetsInput): GenerateBetsInput {
  const budget = typeof raw?.budget === 'number' && Number.isFinite(raw.budget) ? raw.budget : 0;
  const strategy: BetStrategy = VALID_STRATEGIES.has(raw?.strategy) ? raw.strategy : 'balanced';
  const mode: BetGenerationMode = VALID_MODES.has(raw?.mode)
    ? raw.mode
    : BET_GENERATION_MODE.OPTIMIZED;
  return { budget, strategy, mode };
}

export const generateBetsServerFn = createServerFn({ method: 'POST' })
  .validator(validateGenerateInput)
  .handler(async ({ data }) => {
    const { generateBets } = await import('./generator-bets.server');
    return generateBets(data.budget, data.strategy, data.mode);
  });
