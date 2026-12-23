import type { BetGenerationResult, BetStrategy } from '@/lib/analytics/bet-generator.types';
import type { BetGenerationMode } from '@/lib/constants';
import { generatorText } from '@/lib/i18n-generator';

const TIMEOUT_MS = 12_000;

interface GenerateBetsResponse {
  success?: boolean;
  data?: BetGenerationResult;
  error?: string;
}

/** Asks the public API for bets; answers with the bets or with a message to show. */
export async function requestBets(input: {
  budget: number;
  strategy: BetStrategy;
  mode: BetGenerationMode;
}): Promise<BetGenerationResult | { error: string }> {
  const response = await fetch('/api/generate-bets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = (await response.json()) as GenerateBetsResponse;
  if (response.ok && body.success && body.data) return body.data;
  return { error: body.error?.trim() || generatorText.errorFallback };
}
