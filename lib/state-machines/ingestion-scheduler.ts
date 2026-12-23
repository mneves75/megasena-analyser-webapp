/**
 * Explicit pure state machine for MegaSenaData's daily CAIXA ingestion alarm
 * and retry budget. Both `cloudflare/data-object.ts` and the exhaustive BFS
 * formal model checker execute these exact transitions.
 */

export const MAX_ALARM_RETRIES = 3;
export const RETRY_BASE_DELAY_MS = 5 * 60 * 1000;
const RECHECK_DELAY_MS = 60 * 1000;

export type ScheduleKind = 'daily' | 'retry';

export interface PersistedSchedule {
  readonly next_due_at: number;
  readonly next_kind: ScheduleKind;
  readonly revision: number;
}

export function nextDailyRefresh(now: number): number {
  const next = new Date(now);
  next.setUTCHours(6, 0, 0, 0);
  if (next.getTime() <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime();
}

export function retryDelayMs(retryCountBeforeAttempt: number): number {
  return RETRY_BASE_DELAY_MS * 2 ** retryCountBeforeAttempt;
}

export type ActivationDecision =
  | { readonly action: 'cancel_alarm' }
  | { readonly action: 'keep_schedule' }
  | { readonly action: 'restore_alarm'; readonly dueAt: number }
  | { readonly action: 'write_schedule'; readonly dueAt: number; readonly kind: ScheduleKind };

export function planActivation(input: {
  readonly enabled: boolean;
  readonly now: number;
  readonly schedule: PersistedSchedule | undefined;
  readonly nativeAlarm: number | null;
}): ActivationDecision {
  if (!input.enabled) return { action: 'cancel_alarm' };
  if (input.schedule) {
    return input.nativeAlarm === null
      ? { action: 'restore_alarm', dueAt: input.schedule.next_due_at }
      : { action: 'keep_schedule' };
  }
  // Adopt an existing pre-journal retry alarm so deployment never resets its budget.
  return input.nativeAlarm === null
    ? { action: 'write_schedule', dueAt: input.now + 1000, kind: 'daily' }
    : { action: 'write_schedule', dueAt: input.nativeAlarm, kind: 'retry' };
}

export type AlarmDecision =
  | { readonly action: 'ignore_disabled' }
  | { readonly action: 'reschedule'; readonly dueAt: number }
  | { readonly action: 'run_refresh' };

/**
 * Delivering an alarm uses it up, so every answer while enabled must arm the next
 * one: a refresh does it when it starts, and an alarm that finds a refresh already
 * running looks again shortly, because that refresh may fail without arming any.
 */
export function planAlarmDelivery(input: {
  readonly enabled: boolean;
  readonly refreshing: boolean;
  readonly now: number;
  readonly schedule: PersistedSchedule | undefined;
}): AlarmDecision {
  if (!input.enabled) return { action: 'ignore_disabled' };
  if (input.schedule && input.schedule.next_due_at > input.now) {
    return { action: 'reschedule', dueAt: input.schedule.next_due_at };
  }
  if (input.refreshing) return { action: 'reschedule', dueAt: input.now + RECHECK_DELAY_MS };
  return { action: 'run_refresh' };
}

export type ManualRefreshDecision =
  | { readonly action: 'reject_not_due' }
  | { readonly action: 'run_refresh'; readonly resetRetries: boolean };

export function planManualRefresh(input: {
  readonly enabled: boolean;
  readonly now: number;
  readonly schedule: PersistedSchedule | undefined;
}): ManualRefreshDecision {
  if (!input.enabled) return { action: 'run_refresh', resetRetries: true };
  if (!input.schedule || input.schedule.next_due_at > input.now) {
    return { action: 'reject_not_due' };
  }
  return { action: 'run_refresh', resetRetries: input.schedule.next_kind === 'daily' };
}

export interface ReservationPlan {
  readonly resetRetryCount: boolean;
  readonly incrementRetryCount: boolean;
  readonly nextRetryCount: number;
  readonly successor: { readonly dueAt: number; readonly kind: ScheduleKind } | null;
}

/**
 * Computes the atomic pre-I/O reservation: retry counter update + next alarm.
 * Persisted in the same storage transaction BEFORE any network call starts.
 */
export function planPreIoReservation(input: {
  readonly dailyRefreshEnabled: boolean;
  readonly resetRetries: boolean;
  readonly currentRetryCount: number;
  readonly now: number;
}): ReservationPlan {
  const effectiveRetries = input.resetRetries ? 0 : input.currentRetryCount;
  if (!input.dailyRefreshEnabled) {
    return {
      resetRetryCount: input.resetRetries,
      incrementRetryCount: false,
      nextRetryCount: effectiveRetries,
      successor: null,
    };
  }
  if (effectiveRetries >= MAX_ALARM_RETRIES) {
    return {
      resetRetryCount: input.resetRetries,
      incrementRetryCount: false,
      nextRetryCount: effectiveRetries,
      successor: { dueAt: nextDailyRefresh(input.now), kind: 'daily' },
    };
  }
  return {
    resetRetryCount: input.resetRetries,
    incrementRetryCount: true,
    nextRetryCount: effectiveRetries + 1,
    successor: { dueAt: input.now + retryDelayMs(effectiveRetries), kind: 'retry' },
  };
}

export type CommitDecision =
  | { readonly action: 'ignore_stale_revision' }
  | { readonly action: 'commit_incomplete' }
  | { readonly action: 'commit_success'; readonly nextDailyDueAt: number | null };

export function planPostRefreshCommit(input: {
  readonly dailyRefreshEnabled: boolean;
  readonly reservation: number | undefined;
  readonly currentRevision: number | undefined;
  readonly status: 'success' | 'incomplete';
  readonly now: number;
}): CommitDecision {
  if (input.currentRevision !== input.reservation) return { action: 'ignore_stale_revision' };
  if (input.status !== 'success') return { action: 'commit_incomplete' };
  return {
    action: 'commit_success',
    nextDailyDueAt: input.dailyRefreshEnabled ? nextDailyRefresh(input.now) : null,
  };
}
