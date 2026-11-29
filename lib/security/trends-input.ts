import { z } from 'zod';

export const MAX_TREND_NUMBERS = 60;
export const MAX_TREND_NUMBERS_PARAM_LENGTH = 180;
const TREND_PERIODS = ['yearly', 'quarterly', 'monthly'] as const;

export type TrendNumbersParseResult =
  | { success: true; numbers: number[] }
  | { success: false; reason: 'too_many_numbers' | 'number_out_of_range' | 'invalid_number' };

export function parseTrendNumbers(numbersParam: string): TrendNumbersParseResult {
  const parts = numbersParam.split(',');

  if (parts.length > MAX_TREND_NUMBERS) {
    return { success: false, reason: 'too_many_numbers' };
  }

  const numbers: number[] = [];
  for (const part of parts) {
    const value = Number(part);
    if (!Number.isInteger(value)) {
      return { success: false, reason: 'invalid_number' };
    }
    if (value < 1 || value > 60) {
      return { success: false, reason: 'number_out_of_range' };
    }
    numbers.push(value);
  }

  return { success: true, numbers: Array.from(new Set(numbers)) };
}

const trendsQuerySchema = z.object({
  numbers: z
    .string()
    .max(MAX_TREND_NUMBERS_PARAM_LENGTH, 'Lista de números muito longa')
    .regex(/^(\d+,)*\d+$/, 'Formato de números inválido'),
  period: z.enum(TREND_PERIODS).default('yearly'),
});

/** The period to audit: a known value, or `invalid` so raw query text never reaches retained rows. */
export function auditedTrendPeriod(searchParams: URLSearchParams): string {
  const period = searchParams.get('period') ?? 'yearly';
  return (TREND_PERIODS as readonly string[]).includes(period) ? period : 'invalid';
}

export type TrendsQuery = z.infer<typeof trendsQuerySchema>;

// URLSearchParams.get returns null for an absent key, and zod only applies
// `.default()` to undefined, so absent parameters must be normalized first.
export function parseTrendsQuery(
  searchParams: URLSearchParams
): z.ZodSafeParseResult<TrendsQuery> {
  return trendsQuerySchema.safeParse({
    numbers: searchParams.get('numbers') ?? undefined,
    period: searchParams.get('period') ?? undefined,
  });
}
