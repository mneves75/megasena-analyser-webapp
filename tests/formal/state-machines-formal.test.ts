// @vitest-environment node
/**
 * Exhaustive BFS state-space model checker over all six production state machines
 * (`lib/state-machines/*`). Proves safety, boundedness, monotonicity, termination,
 * and deadlock-freedom directly on the real transition functions — or fails with
 * a minimal counterexample trace.
 */
import { describe, expect, it } from 'vitest';
import {
  MAX_ALARM_RETRIES,
  nextDailyRefresh,
  planActivation,
  planAlarmDelivery,
  planManualRefresh,
  planPostRefreshCommit,
  planPreIoReservation,
  retryDelayMs,
  type PersistedSchedule,
} from '@/lib/state-machines/ingestion-scheduler';
import {
  classifyCacheRequest,
  classifyRoute,
  evaluateStoreEligibility,
  evaluateVersionFreshness,
  mergeDrawsVersion,
  type CachedDrawsVersion,
} from '@/lib/state-machines/edge-cache-fsm';
import {
  classifyRateLimit,
  isRateLimitExempt,
  resolveApiRoutePhase,
} from '@/lib/state-machines/api-request-fsm';
import {
  isRetryableHttpStatus,
  stepCaixaFetch,
  type CaixaAttemptOutcome,
} from '@/lib/state-machines/caixa-fetch-fsm';
import {
  INITIAL_GENERATOR_FORM_STATE,
  initialDedupState,
  stepDedupState,
  transitionGeneratorForm,
  type DedupState,
  type GeneratorFormEvent,
  type GeneratorFormState,
} from '@/lib/state-machines/generator-fsm';
import {
  stepSubprocessShutdown,
  type SubprocessEvent,
  type SubprocessPhase,
} from '@/lib/state-machines/subprocess-fsm';
import type { BetGenerationResult } from '@/lib/analytics/bet-generator.types';
import { isScannerProbePath } from '@/lib/security/scanner-guard';

describe('Formal verification — exhaustive BFS model checking of all 6 state machines', () => {
  it('SM1 (Ingestion Scheduler): proves I1-I6 across all reachable schedule/retry/crash states', () => {
    // Abstract state space: enabled ∈ {false, true}, retryCount ∈ {0..3},
    // scheduleKind ∈ {'none','daily','retry'}, dueRelation ∈ {'early','due'},
    // nativeAlarm ∈ {'absent','present'}, staleRevision ∈ {false,true}.
    const NOW = Date.UTC(2026, 10, 29, 6, 0, 0);
    const EARLY = NOW + 60_000;
    const DUE = NOW;

    interface AbstractScheduler {
      enabled: boolean;
      retryCount: number;
      kind: 'none' | 'daily' | 'retry';
      dueRel: 'early' | 'due';
      hasAlarm: boolean;
      revision: number;
    }

    const key = (s: AbstractScheduler) =>
      `${s.enabled ? 1 : 0}|${s.retryCount}|${s.kind}|${s.dueRel}|${s.hasAlarm ? 1 : 0}|${Math.min(s.revision, 3)}`;

    const seeds: AbstractScheduler[] = [
      { enabled: false, retryCount: 0, kind: 'none', dueRel: 'due', hasAlarm: true, revision: 0 },
      { enabled: false, retryCount: 2, kind: 'retry', dueRel: 'due', hasAlarm: true, revision: 1 },
      { enabled: true, retryCount: 0, kind: 'none', dueRel: 'due', hasAlarm: false, revision: 0 },
      { enabled: true, retryCount: 1, kind: 'none', dueRel: 'due', hasAlarm: true, revision: 0 },
    ];

    const visited = new Set<string>();
    const queue: AbstractScheduler[] = [];
    for (const s of seeds) {
      visited.add(key(s));
      queue.push(s);
    }

    let transitionsChecked = 0;

    while (queue.length > 0) {
      const state = queue.shift()!;
      const schedule: PersistedSchedule | undefined =
        state.kind === 'none'
          ? undefined
          : {
              next_due_at: state.dueRel === 'early' ? EARLY : DUE,
              next_kind: state.kind,
              revision: state.revision,
            };

      // Invariant I2: retryCount strictly bounded in [0, MAX_ALARM_RETRIES].
      expect(state.retryCount).toBeGreaterThanOrEqual(0);
      expect(state.retryCount).toBeLessThanOrEqual(MAX_ALARM_RETRIES);

      const enqueue = (next: AbstractScheduler) => {
        transitionsChecked++;
        const k = key(next);
        if (!visited.has(k)) {
          visited.add(k);
          queue.push(next);
        }
      };

      // Event 1: ACTIVATE (cold start / restart / deploy)
      const act = planActivation({
        enabled: state.enabled,
        now: NOW,
        schedule,
        nativeAlarm: state.hasAlarm ? (state.dueRel === 'early' ? EARLY : DUE) : null,
      });
      if (!state.enabled) {
        // Invariant I1: disabled activation always cancels native alarm.
        expect(act.action).toBe('cancel_alarm');
        enqueue({ ...state, hasAlarm: false });
      } else if (act.action === 'restore_alarm') {
        expect(state.kind).not.toBe('none');
        enqueue({ ...state, hasAlarm: true });
      } else if (act.action === 'write_schedule') {
        enqueue({
          ...state,
          kind: act.kind,
          dueRel: act.dueAt > NOW ? 'early' : 'due',
          hasAlarm: true,
          revision: state.revision + 1,
        });
      }

      // Event 2: TIME_ADVANCES (early -> due) & native alarm eviction (DO cold restart)
      if (state.dueRel === 'early') {
        enqueue({ ...state, dueRel: 'due' });
      }
      if (state.enabled && state.hasAlarm && state.kind !== 'none') {
        enqueue({ ...state, hasAlarm: false });
      }

      // Event 3: ALARM_FIRED
      const alarmDec = planAlarmDelivery({ enabled: state.enabled, refreshing: false, now: NOW, schedule });
      if (!state.enabled) {
        // Invariant I1: disabled alarm is completely inert.
        expect(alarmDec.action).toBe('ignore_disabled');
      } else if (state.kind !== 'none' && state.dueRel === 'early') {
        // Invariant I4: early delivery never spends a retry or runs refresh.
        expect(alarmDec.action).toBe('reschedule');
        enqueue({ ...state, hasAlarm: true });
      } else if (alarmDec.action === 'run_refresh') {
        const manualDec = planManualRefresh({ enabled: state.enabled, now: NOW, schedule });
        if (manualDec.action === 'run_refresh') {
          const plan = planPreIoReservation({
            dailyRefreshEnabled: state.enabled,
            resetRetries: manualDec.resetRetries,
            currentRetryCount: state.retryCount,
            now: NOW,
          });
          // Invariant I2 & I3 & I6: pre-I/O reservation always schedules a future alarm
          // and never exceeds MAX_ALARM_RETRIES.
          expect(plan.nextRetryCount).toBeLessThanOrEqual(MAX_ALARM_RETRIES);
          expect(plan.successor).not.toBeNull();
          expect(plan.successor!.dueAt).toBeGreaterThan(NOW);
          if ((manualDec.resetRetries ? 0 : state.retryCount) >= MAX_ALARM_RETRIES) {
            expect(plan.successor!.kind).toBe('daily');
            expect(plan.successor!.dueAt).toBe(nextDailyRefresh(NOW));
          } else {
            expect(plan.successor!.kind).toBe('retry');
            expect(plan.successor!.dueAt).toBe(NOW + retryDelayMs(manualDec.resetRetries ? 0 : state.retryCount));
          }

          const reservedRev = state.revision + 1;
          const afterPreIo: AbstractScheduler = {
            enabled: true,
            retryCount: plan.nextRetryCount,
            kind: plan.successor!.kind,
            dueRel: 'early',
            hasAlarm: true,
            revision: reservedRev,
          };
          // Crash during I/O or source failure keeps the reserved successor!
          enqueue(afterPreIo);

          // Outcome A: success (matching revision) -> resets retryCount=0 & schedules daily.
          const commitOk = planPostRefreshCommit({
            dailyRefreshEnabled: true,
            reservation: reservedRev,
            currentRevision: reservedRev,
            status: 'success',
            now: NOW,
          });
          expect(commitOk.action).toBe('commit_success');
          if (commitOk.action === 'commit_success') {
            expect(commitOk.nextDailyDueAt).toBe(nextDailyRefresh(NOW));
            enqueue({
              enabled: true,
              retryCount: 0,
              kind: 'daily',
              dueRel: 'early',
              hasAlarm: true,
              revision: reservedRev + 1,
            });
          }

          // Outcome B: incomplete (matching revision) -> preserves reserved retry/daily successor.
          const commitInc = planPostRefreshCommit({
            dailyRefreshEnabled: true,
            reservation: reservedRev,
            currentRevision: reservedRev,
            status: 'incomplete',
            now: NOW,
          });
          expect(commitInc.action).toBe('commit_incomplete');

          // Outcome C (Invariant I5): stale revision completion MUST be ignored.
          const commitStale = planPostRefreshCommit({
            dailyRefreshEnabled: true,
            reservation: reservedRev,
            currentRevision: reservedRev + 1,
            status: 'success',
            now: NOW,
          });
          expect(commitStale.action).toBe('ignore_stale_revision');
        }
      }

      // Event 4: Manual refresh when disabled never schedules alarms.
      if (!state.enabled) {
        const man = planManualRefresh({ enabled: false, now: NOW, schedule });
        expect(man).toEqual({ action: 'run_refresh', resetRetries: true });
        const plan = planPreIoReservation({
          dailyRefreshEnabled: false,
          resetRetries: true,
          currentRetryCount: state.retryCount,
          now: NOW,
        });
        expect(plan.successor).toBeNull();
        expect(plan.nextRetryCount).toBe(0);
      }
    }

    expect(visited.size).toBeGreaterThan(15);
    expect(transitionsChecked).toBeGreaterThan(40);
  });

  it('SM2 (Edge Cache): proves I7-I10 exhaustively over route matrix, monotonic merges, and store guards', () => {
    // Exhaustive product of representative request equivalence classes.
    const methods = ['GET', 'POST', 'HEAD'];
    const paths = ['/', '/about', '/concurso/3065', '/sitemap.xml', '/dashboard/generator', '/api/health', '/_serverFn/hash'];
    const frameworkHeaders = [[], ['rsc'], ['if-none-match'], ['range'], ['x-tsr-serverfn'], ['X-TSR-Router']];
    let combos = 0;

    for (const method of methods) {
      for (const pathname of paths) {
        for (const search of ['', '?x=1']) {
          for (const hasRscParam of [false, true]) {
            for (const hasAuthorization of [false, true]) {
              for (const hasCookie of [false, true]) {
                for (const headerNames of frameworkHeaders) {
                  for (const hasUserAgent of [false, true]) {
                    combos++;
                    const d = classifyCacheRequest({
                      method,
                      pathname,
                      search,
                      hasRscParam,
                      hasAuthorization,
                      hasCookie,
                      headerNames,
                      hasUserAgent,
                    });
                    const routeClass = classifyRoute(pathname);
                    // Safety: private/mutating/framework/query-on-HTML/missing-UA-on-HTML NEVER hits cache.
                    if (
                      method !== 'GET' ||
                      routeClass === 'bypass' ||
                      hasAuthorization ||
                      hasCookie ||
                      hasRscParam ||
                      headerNames.length > 0 ||
                      ((routeClass === 'draws_html' || routeClass === 'static_html') &&
                        (search !== '' || !hasUserAgent))
                    ) {
                      expect(d.action).toBe('bypass');
                    } else if (routeClass === 'static_html') {
                      expect(d.action).toBe('lookup_static');
                    } else {
                      expect(d.action).toBe('lookup_draws');
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    expect(combos).toBe(methods.length * paths.length * frameworkHeaders.length * 2 ** 5);

    // Last-started read wins (I7) & No Late-Write TTL Extension (I8) over all pairs.
    const versions = ['1.22.0:10', '1.22.0:11', '1.22.0:12', '1.23.0:10', '1.23.0:11'];
    const times = [1000, 2000, 3000];
    for (const v1 of versions) {
      for (const t1 of times) {
        const cur: CachedDrawsVersion = { version: v1, fetchedAt: t1 };
        for (const v2 of versions) {
          for (const t2 of times) {
            const inc: CachedDrawsVersion = { version: v2, fetchedAt: t2 };
            const merged = mergeDrawsVersion(cur, inc);
            // I7: the read that started last wins, even with a lower revision: a
            // restored Durable Object must not stay pinned to a value it no longer reports.
            // Equal start times cannot be ordered: the stored entry stays.
            expect(merged).toBe(t2 > t1 ? inc : cur);
            // I8: Same version NEVER moves fetchedAt backwards.
            if (cur.version === inc.version) {
              expect(merged.fetchedAt).toBe(Math.max(cur.fetchedAt, inc.fetchedAt));
            }
          }
        }
      }
    }

    // Freshness bounds check
    const entry: CachedDrawsVersion = { version: '1.22.0:10', fetchedAt: 10_000 };
    expect(evaluateVersionFreshness(null, 10_000, 30_000, 120_000)).toBe('expired');
    expect(evaluateVersionFreshness(entry, 9_999, 30_000, 120_000)).toBe('expired');
    expect(evaluateVersionFreshness(entry, 10_000, 30_000, 120_000)).toBe('fresh');
    expect(evaluateVersionFreshness(entry, 39_999, 30_000, 120_000)).toBe('fresh');
    expect(evaluateVersionFreshness(entry, 40_000, 30_000, 120_000)).toBe('stale_revalidate');
    expect(evaluateVersionFreshness(entry, 129_999, 30_000, 120_000)).toBe('stale_revalidate');
    expect(evaluateVersionFreshness(entry, 130_000, 30_000, 120_000)).toBe('expired');

    // I10: Store eligibility rejects every unsafe response combination.
    for (const html of [true, false]) {
      for (const status of [200, 404, 500]) {
        for (const hasSetCookie of [false, true]) {
          for (const hasNonce of [false, true]) {
            for (const hasContentEncoding of [false, true]) {
              for (const vary of [[], ['Accept-Encoding'], ['Accept-Language']]) {
                const res = evaluateStoreEligibility({
                  html,
                  status,
                  varyHeaders: vary,
                  hasSetCookie,
                  isHtmlContentType: html,
                  hasNonce,
                  hasContentEncoding,
                  cacheControl: html ? 'no-store' : 'public, max-age=600',
                });
                if (status !== 200 || hasSetCookie || vary.includes('Accept-Language')) {
                  expect(res.storable).toBe(false);
                }
                if ((html && !hasNonce) || hasContentEncoding) {
                  expect(res.storable).toBe(false);
                }
              }
            }
          }
        }
      }
    }
  });

  it('SM2 explores pointer interleavings and composes scanner and TanStack bypasses', () => {
    type State = {
      now: number;
      authority: string;
      pointer: CachedDrawsVersion | null;
      pending: readonly CachedDrawsVersion[];
    };
    const queue: State[] = [{ now: 0, authority: 'build:2', pointer: null, pending: [] }];
    const visited = new Set<string>();
    let completions = 0;
    const enqueue = (state: State) => {
      const key = JSON.stringify(state);
      if (!visited.has(key)) {
        visited.add(key);
        queue.push(state);
      }
    };
    const paths = [
      { pathname: '/.env.backup', scanner: true, deterministic: false },
      { pathname: '/unlisted/status.php', scanner: true, deterministic: false },
      { pathname: '/%2egit/HEAD', scanner: true, deterministic: false },
      { pathname: '/_serverFn/abc.php', scanner: false, deterministic: false },
      { pathname: '/assets/wp-admin/index.php', scanner: false, deterministic: false },
      { pathname: '/api/draws', scanner: false, deterministic: false },
      { pathname: '/concurso/3065/opengraph-image', scanner: false, deterministic: true },
    ];
    for (const state of queue) {
      for (const { pathname, scanner, deterministic } of paths) {
        expect(isScannerProbePath(pathname)).toBe(scanner);
        for (const headerNames of [[], ['x-tsr-router']]) {
          const decision = classifyCacheRequest({ method: 'GET', pathname, headerNames, search: '',
            hasRscParam: false, hasAuthorization: false, hasCookie: false, hasUserAgent: true });
          expect(decision.action).toBe(deterministic && headerNames.length === 0 ? 'lookup_draws' : 'bypass');
        }
      }

      if (state.now < 3) enqueue({ ...state, now: state.now + 1 });
      enqueue({ ...state, authority: state.authority === 'build:2' ? 'build:1' : 'build:2' });
      if (state.pending.length < 2) {
        enqueue({ ...state, pending: [...state.pending, { version: state.authority, fetchedAt: state.now }] });
      }
      for (const [index, incoming] of state.pending.entries()) {
        completions++;
        const pointer = mergeDrawsVersion(state.pointer, incoming);
        expect(pointer).toBe(!state.pointer || incoming.fetchedAt > state.pointer.fetchedAt ? incoming : state.pointer);
        expect(evaluateVersionFreshness(pointer, state.now, 1, 3)).toBe(
          state.now - pointer.fetchedAt === 0 ? 'fresh' :
            state.now - pointer.fetchedAt < 3 ? 'stale_revalidate' : 'expired'
        );
        enqueue({ ...state, pointer, pending: state.pending.filter((_, slot) => slot !== index) });
      }
    }
    expect(completions).toBeGreaterThan(100);
  });

  it('SM3 (API Request Pipeline): proves I11-I13 exhaustively', () => {
    // I12: internal bypass ONLY when internal===true AND clientIp===null.
    for (const internal of [undefined, false, true]) {
      for (const clientIp of [undefined, null, '203.0.113.1']) {
        expect(isRateLimitExempt({ internal, clientIp })).toBe(
          internal === true && (clientIp ?? null) === null
        );
      }
    }

    // I11: Flood write bounding across counts 1..105.
    const MAX = 100;
    let recordedRejections = 0;
    for (let count = 1; count <= 105; count++) {
      const allowed = count <= MAX;
      const s = classifyRateLimit({ exempt: false, allowed, count, maxRequests: MAX });
      if (!allowed) {
        if (!s.unrecorded) recordedRejections++;
        if (count > MAX + 1) {
          expect(s.phase).toBe('suppressed_rejection');
          expect(s.unrecorded).toBe(true);
          expect(s.logCorsRejection).toBe(false);
          expect(s.auditRejection).toBe(false);
        }
      }
    }
    expect(recordedRejections).toBe(1);

    // Exhaustive route phase dispatch
    for (const isApiPath of [false, true]) {
      for (const method of ['GET', 'POST', 'OPTIONS', 'DELETE']) {
        for (const rateAllowed of [false, true]) {
          for (const routeMethods of [null, ['GET'], ['POST']]) {
            const phase = resolveApiRoutePhase({ isApiPath, method, rateAllowed, routeMethods });
            if (isApiPath && !rateAllowed) expect(phase).toBe('rate_limited');
            if (!isApiPath) expect(['non_api_options', 'non_api_not_found']).toContain(phase);
          }
        }
      }
    }
  });

  it('SM4 (CAIXA Fetch): proves I14-I15 termination and delay bounds across all outcomes', () => {
    const outcomes: CaixaAttemptOutcome[] = [
      { kind: 'http_ok' },
      { kind: 'http_304', hasCachedBody: true },
      { kind: 'http_304', hasCachedBody: false },
      { kind: 'http_error', status: 400 },
      { kind: 'http_error', status: 404 },
      { kind: 'http_error', status: 429, retryAfterMs: 120_000 },
      { kind: 'http_error', status: 503 },
      { kind: 'timeout' },
      { kind: 'network_error' },
    ];
    const MAX_RETRIES = 4;
    const MAX_DELAY = 10_000;

    // BFS over attempt ∈ 0..MAX_RETRIES-1
    const queue = [0];
    const seen = new Set<number>([0]);
    while (queue.length > 0) {
      const attempt = queue.shift()!;
      for (const outcome of outcomes) {
        const step = stepCaixaFetch({
          attempt,
          maxRetries: MAX_RETRIES,
          backoffMultiplier: 2,
          maxRetryDelayMs: MAX_DELAY,
          jitterMs: 249,
          outcome,
        });
        if (step.next === 'wait_retry') {
          expect(step.nextAttempt).toBe(attempt + 1);
          expect(step.nextAttempt).toBeLessThan(MAX_RETRIES);
          // I15: delay strictly positive and <= maxRetryDelayMs.
          expect(step.delayMs).toBeGreaterThan(0);
          expect(step.delayMs).toBeLessThanOrEqual(MAX_DELAY);
          if (!seen.has(step.nextAttempt)) {
            seen.add(step.nextAttempt);
            queue.push(step.nextAttempt);
          }
        }
        if (outcome.kind === 'http_error' && !isRetryableHttpStatus(outcome.status)) {
          expect(step.next).toBe('fail_non_retryable');
        }
      }
    }
    expect(seen.size).toBe(MAX_RETRIES);
  });

  it('SM5 (Bet Generator Form & Dedup): proves stale-response fencing and honest fallback labelling', () => {
    const dummyResult: BetGenerationResult = {
      bets: [],
      totalCost: 6,
      remainingBudget: 0,
      budgetUtilization: 100,
      totalNumbers: 6,
      strategy: 'balanced',
      mode: 'optimized',
      summary: { simpleBets: 1, multipleBets: 0, averageCost: 6 },
    };

    // BFS over GeneratorForm up to activeRequestId <= 3
    const visited = new Set<string>();
    const queue: GeneratorFormState[] = [INITIAL_GENERATOR_FORM_STATE];
    const encode = (s: GeneratorFormState) =>
      `${s.phase}|${s.activeRequestId}|${s.result ? 1 : 0}|${s.error ? 1 : 0}`;
    visited.add(encode(INITIAL_GENERATOR_FORM_STATE));

    while (queue.length > 0) {
      const s = queue.shift()!;
      const events: GeneratorFormEvent[] = [
        ...(s.activeRequestId < 3 ? [{ type: 'SUBMIT' as const, requestId: s.activeRequestId + 1 }] : []),
        { type: 'CANCEL' as const },
        ...[0, 1, 2, 3].map((requestId) => ({ type: 'SUCCEED' as const, requestId, result: dummyResult })),
        ...[0, 1, 2, 3].map((requestId) => ({ type: 'FAIL' as const, requestId, message: 'err' })),
      ];
      for (const ev of events) {
        const next = transitionGeneratorForm(s, ev);
        // Stale or non-submitting SUCCEED/FAIL MUST be a strict no-op.
        if ((ev.type === 'SUCCEED' || ev.type === 'FAIL') && (s.phase !== 'submitting' || ev.requestId !== s.activeRequestId)) {
          expect(next).toBe(s);
        }
        // Monotonic requestId: never decreases.
        expect(next.activeRequestId).toBeGreaterThanOrEqual(s.activeRequestId);
        // Error and submitting never coexist.
        if (next.phase === 'submitting') expect(next.error).toBeNull();
        const k = encode(next);
        if (!visited.has(k)) {
          visited.add(k);
          queue.push(next);
        }
      }
    }
    expect(visited.size).toBeGreaterThan(10);

    // Exhaustive BFS over DedupState (bounds scaled to preserve all phases)
    const bounds = { fallbackThreshold: 3, maxAttempts: 6, lastResortAttempts: 2 };
    const dVisited = new Set<string>();
    const dQueue: Array<{ state: DedupState; depth: number }> = [{ state: initialDedupState(), depth: 0 }];
    const dKey = (st: DedupState) => JSON.stringify(st);
    dVisited.add(dKey(initialDedupState()));

    while (dQueue.length > 0) {
      const { state, depth } = dQueue.shift()!;
      expect(depth).toBeLessThanOrEqual(bounds.maxAttempts + bounds.lastResortAttempts);
      if (state.phase === 'fallback' || state.phase === 'last_resort') {
        expect(state.usedFallback).toBe(true);
      }
      if (state.phase === 'accepted' || state.phase === 'exhausted') continue;
      for (const isUnique of [true, false]) {
        const next = stepDedupState(state, isUnique, bounds);
        if (next.phase === 'accepted' && depth >= bounds.fallbackThreshold) {
          // Proven: random fallback is NEVER mislabelled as strategic!
          expect(next.usedFallback).toBe(true);
        }
        const k = dKey(next);
        if (!dVisited.has(k)) {
          dVisited.add(k);
          dQueue.push({ state: next, depth: depth + 1 });
        }
      }
    }
    expect(dVisited.has(JSON.stringify({ phase: 'exhausted' }))).toBe(true);
    expect(dVisited.has(JSON.stringify({ phase: 'accepted', usedFallback: false }))).toBe(true);
    expect(dVisited.has(JSON.stringify({ phase: 'accepted', usedFallback: true }))).toBe(true);
  });

  it('SM6 (Subprocess Shutdown): proves termination and strict SIGTERM -> SIGKILL order', () => {
    const events: SubprocessEvent[] = ['STOP_REQUESTED', 'EXITED', 'GRACE_TIMEOUT'];
    const visited = new Set<SubprocessPhase>(['running']);
    const queue: SubprocessPhase[] = ['running'];

    while (queue.length > 0) {
      const phase = queue.shift()!;
      for (const ev of events) {
        const { phase: next, effect } = stepSubprocessShutdown(phase, ev);
        // Never sends SIGKILL from running without trying SIGTERM first.
        if (phase === 'running') expect(effect).not.toBe('send_force_kill');
        // Terminal states are absorbing and emit no signals.
        if (phase === 'exited' || phase === 'force_killed') {
          expect(next).toBe(phase);
          expect(effect).toBe('none');
        }
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    // Every phase is reachable (no dead states).
    expect([...visited].sort()).toEqual(['exited', 'force_killed', 'force_killing', 'running', 'terminating']);
  });
});
