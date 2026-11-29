/**
 * Explicit pure state machine for CAIXA HTTP fetch, 304 ETag reuse,
 * status classification, and bounded exponential backoff retries.
 */

export type CaixaAttemptOutcome =
  | { readonly kind: 'http_ok' }
  | { readonly kind: 'http_304'; readonly hasCachedBody: boolean }
  | { readonly kind: 'http_error'; readonly status: number; readonly retryAfterMs?: number }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'network_error' };

export type CaixaFetchStep =
  | { readonly next: 'done_ok' }
  | { readonly next: 'done_304_cache' }
  | { readonly next: 'wait_retry'; readonly nextAttempt: number; readonly delayMs: number }
  | { readonly next: 'fail_non_retryable'; readonly status: number }
  | { readonly next: 'fail_exhausted' };

export function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

export function computeRetryDelayMs(input: {
  readonly attemptIndex: number;
  readonly backoffMultiplier: number;
  readonly retryAfterMs?: number | undefined;
  readonly jitterMs: number;
  readonly maxRetryDelayMs: number;
}): number {
  const raw =
    typeof input.retryAfterMs === 'number' && Number.isFinite(input.retryAfterMs) && input.retryAfterMs > 0
      ? input.retryAfterMs
      : Math.pow(input.backoffMultiplier, input.attemptIndex + 1) * 1000 + Math.max(0, input.jitterMs);
  return Math.min(raw, input.maxRetryDelayMs);
}

export function stepCaixaFetch(input: {
  readonly attempt: number;
  readonly maxRetries: number;
  readonly backoffMultiplier: number;
  readonly maxRetryDelayMs: number;
  readonly jitterMs: number;
  readonly outcome: CaixaAttemptOutcome;
}): CaixaFetchStep {
  const { attempt, maxRetries, outcome } = input;
  if (outcome.kind === 'http_ok') return { next: 'done_ok' };
  if (outcome.kind === 'http_304' && outcome.hasCachedBody) return { next: 'done_304_cache' };

  if (outcome.kind === 'http_error' && !isRetryableHttpStatus(outcome.status)) {
    return { next: 'fail_non_retryable', status: outcome.status };
  }
  if (outcome.kind === 'http_304' && !outcome.hasCachedBody) {
    return { next: 'fail_non_retryable', status: 304 };
  }

  if (attempt < maxRetries - 1) {
    return {
      next: 'wait_retry',
      nextAttempt: attempt + 1,
      delayMs: computeRetryDelayMs({
        attemptIndex: attempt,
        backoffMultiplier: input.backoffMultiplier,
        retryAfterMs: outcome.kind === 'http_error' ? outcome.retryAfterMs : undefined,
        jitterMs: input.jitterMs,
        maxRetryDelayMs: input.maxRetryDelayMs,
      }),
    };
  }
  return { next: 'fail_exhausted' };
}
