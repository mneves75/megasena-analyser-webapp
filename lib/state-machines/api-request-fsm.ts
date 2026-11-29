/**
 * Explicit pure state machine for API request metering, CORS log suppression,
 * and route method dispatch.
 */

export type RateLimitState =
  | {
      readonly phase: 'exempt';
      readonly logCorsRejection: true;
      readonly auditRejection: false;
      readonly unrecorded: false;
    }
  | {
      readonly phase: 'allowed';
      readonly logCorsRejection: true;
      readonly auditRejection: false;
      readonly unrecorded: false;
    }
  | {
      readonly phase: 'first_rejection';
      readonly logCorsRejection: true;
      readonly auditRejection: true;
      readonly unrecorded: false;
    }
  | {
      readonly phase: 'suppressed_rejection';
      readonly logCorsRejection: false;
      readonly auditRejection: false;
      readonly unrecorded: true;
    };

export function isRateLimitExempt(peer: {
  readonly internal?: boolean | undefined;
  readonly clientIp?: string | null | undefined;
}): boolean {
  return peer.internal === true && (peer.clientIp ?? null) === null;
}

export function classifyRateLimit(input: {
  readonly exempt: boolean;
  readonly allowed: boolean;
  readonly count: number;
  readonly maxRequests: number;
}): RateLimitState {
  if (input.exempt) {
    return { phase: 'exempt', logCorsRejection: true, auditRejection: false, unrecorded: false };
  }
  if (input.allowed) {
    return { phase: 'allowed', logCorsRejection: true, auditRejection: false, unrecorded: false };
  }
  if (input.count === input.maxRequests + 1) {
    return { phase: 'first_rejection', logCorsRejection: true, auditRejection: true, unrecorded: false };
  }
  return { phase: 'suppressed_rejection', logCorsRejection: false, auditRejection: false, unrecorded: true };
}

export type RouteDispatchPhase =
  | 'non_api_options'
  | 'non_api_not_found'
  | 'rate_limited'
  | 'api_options'
  | 'route_not_found'
  | 'method_not_allowed'
  | 'dispatch';

export function resolveApiRoutePhase(input: {
  readonly isApiPath: boolean;
  readonly method: string;
  readonly rateAllowed: boolean;
  readonly routeMethods: readonly string[] | null;
}): RouteDispatchPhase {
  if (!input.isApiPath) {
    return input.method === 'OPTIONS' ? 'non_api_options' : 'non_api_not_found';
  }
  if (!input.rateAllowed) return 'rate_limited';
  if (input.method === 'OPTIONS') return 'api_options';
  if (input.routeMethods === null) return 'route_not_found';
  if (!input.routeMethods.includes(input.method)) return 'method_not_allowed';
  return 'dispatch';
}
