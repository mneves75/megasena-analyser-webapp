/**
 * Explicit pure state machine for Worker edge caching, route classification,
 * store eligibility, and monotonic draws-version caching.
 */
import { FIRST_DRAW_YEAR, LAST_ACCEPTED_YEAR, MAX_CONTEST_NUMBER } from '@/lib/api/archive-contract';

const DETERMINISTIC_ROUTE =
  /^\/(?:(?:concurso\/[1-9]\d{0,5}\/)?(?:opengraph|twitter)-image|sitemap\.xml|llms\.txt)$/;
const HTML_ARCHIVE_ROUTE = /^\/(concurso|numeros|resultados)\/([1-9]\d{0,5})$/;
const HTML_PAGE_ROUTES = new Set([
  '/',
  '/dashboard',
  '/dashboard/statistics',
  '/resultados',
  '/numeros',
  '/mega-da-virada',
]);
const STATIC_HTML_ROUTES = new Set(['/about', '/privacy', '/privacy/direitos', '/terms']);
export const FRAMEWORK_HEADER = /^(?:rsc$|next-|x-(?:vinext-|nextjs-|middleware-|rsc-))/i;
export const CONDITIONAL_OR_RANGE_HEADER = /^(?:range$|if-)/i;

export type RouteCacheClass = 'bypass' | 'static_html' | 'draws_deterministic' | 'draws_html';

export type BypassReason =
  | 'non_get'
  | 'unlisted_route'
  | 'html_query'
  | 'auth_or_cookie'
  | 'framework_or_conditional'
  | 'rsc_param'
  | 'missing_ua';

export type CacheRequestDecision =
  | { readonly action: 'bypass'; readonly reason: BypassReason }
  | { readonly action: 'lookup_static'; readonly pathname: string }
  | { readonly action: 'lookup_draws'; readonly kind: 'deterministic' | 'html'; readonly pathname: string };

export function classifyRoute(pathname: string): RouteCacheClass {
  if (STATIC_HTML_ROUTES.has(pathname)) return 'static_html';
  if (HTML_PAGE_ROUTES.has(pathname)) return 'draws_html';
  const match = HTML_ARCHIVE_ROUTE.exec(pathname);
  if (match) {
    const value = Number(match[2]);
    if (match[1] === 'resultados') {
      return value >= FIRST_DRAW_YEAR && value <= LAST_ACCEPTED_YEAR ? 'draws_html' : 'bypass';
    }
    return value <= (match[1] === 'numeros' ? 60 : MAX_CONTEST_NUMBER) ? 'draws_html' : 'bypass';
  }
  return DETERMINISTIC_ROUTE.test(pathname) ? 'draws_deterministic' : 'bypass';
}

export function classifyCacheRequest(input: {
  readonly method: string;
  readonly pathname: string;
  readonly search: string;
  readonly hasRscParam: boolean;
  readonly hasAuthorization: boolean;
  readonly hasCookie: boolean;
  readonly headerNames: readonly string[];
  readonly hasUserAgent: boolean;
}): CacheRequestDecision {
  if (input.method !== 'GET') return { action: 'bypass', reason: 'non_get' };
  const routeClass = classifyRoute(input.pathname);
  if (routeClass === 'bypass') return { action: 'bypass', reason: 'unlisted_route' };

  const isHtml = routeClass === 'draws_html' || routeClass === 'static_html';
  if (isHtml && input.search !== '') return { action: 'bypass', reason: 'html_query' };
  if (input.hasAuthorization || input.hasCookie) return { action: 'bypass', reason: 'auth_or_cookie' };
  if (
    input.headerNames.some(
      (name) => FRAMEWORK_HEADER.test(name) || CONDITIONAL_OR_RANGE_HEADER.test(name)
    )
  ) {
    return { action: 'bypass', reason: 'framework_or_conditional' };
  }
  if (input.hasRscParam) return { action: 'bypass', reason: 'rsc_param' };
  if (isHtml && !input.hasUserAgent) return { action: 'bypass', reason: 'missing_ua' };

  if (routeClass === 'static_html') {
    return { action: 'lookup_static', pathname: input.pathname };
  }
  return {
    action: 'lookup_draws',
    kind: routeClass === 'draws_html' ? 'html' : 'deterministic',
    pathname: input.pathname,
  };
}

export interface ParsedDrawsVersion {
  readonly raw: string;
  readonly objectBuild: string | null;
  readonly revision: number | null;
}

export function parseDrawsVersion(raw: string): ParsedDrawsVersion {
  const sep = raw.lastIndexOf(':');
  if (sep > 0) {
    const rev = Number(raw.slice(sep + 1));
    if (Number.isSafeInteger(rev) && rev >= 0) {
      return { raw, objectBuild: raw.slice(0, sep), revision: rev };
    }
  }
  const plain = Number(raw);
  if (Number.isSafeInteger(plain) && plain >= 0) {
    return { raw, objectBuild: null, revision: plain };
  }
  return { raw, objectBuild: null, revision: null };
}

export interface CachedDrawsVersion {
  readonly version: string;
  /** Timestamp captured BEFORE the authoritative RPC started (bounds staleness). */
  readonly fetchedAt: number;
}

/**
 * Monotonic merge for drawsVersion entries:
 * - Never regresses `revision` within the same `objectBuild`.
 * - Never extends `fetchedAt` with an older timestamp for the same version.
 * - Accepts a different `objectBuild` only when captured strictly later (gradual deploy).
 */
export function mergeDrawsVersion(
  current: CachedDrawsVersion | null,
  incoming: CachedDrawsVersion
): CachedDrawsVersion {
  if (!current) return incoming;
  const cur = parseDrawsVersion(current.version);
  const inc = parseDrawsVersion(incoming.version);

  if (cur.objectBuild === inc.objectBuild && cur.revision !== null && inc.revision !== null) {
    if (inc.revision > cur.revision) return incoming;
    if (inc.revision < cur.revision) return current;
    return incoming.fetchedAt > current.fetchedAt ? incoming : current;
  }

  return incoming.fetchedAt >= current.fetchedAt ? incoming : current;
}

export type VersionFreshness = 'fresh' | 'stale_revalidate' | 'expired';

export function evaluateVersionFreshness(
  entry: CachedDrawsVersion | null,
  now: number,
  freshTtlMs: number,
  maxStaleMs: number
): VersionFreshness {
  if (!entry) return 'expired';
  const age = now - entry.fetchedAt;
  if (age < 0) return 'expired';
  if (age < freshTtlMs) return 'fresh';
  if (age < maxStaleMs) return 'stale_revalidate';
  return 'expired';
}

export type StoreEligibility =
  | { readonly storable: true }
  | { readonly storable: false; readonly reason: string };

export function evaluateStoreEligibility(input: {
  readonly html: boolean;
  readonly status: number;
  readonly varyHeaders: readonly string[];
  readonly hasSetCookie: boolean;
  readonly isHtmlContentType: boolean;
  readonly hasNonce: boolean;
  readonly hasContentEncoding: boolean;
  readonly cacheControl: string;
}): StoreEligibility {
  if (
    input.varyHeaders.some(
      (name) => !FRAMEWORK_HEADER.test(name) && name.toLowerCase() !== 'accept-encoding'
    )
  ) {
    return { storable: false, reason: 'unkeyed_vary' };
  }
  const cc = input.cacheControl.toLowerCase();
  if (input.html) {
    if (input.status !== 200) return { storable: false, reason: 'non_200' };
    if (input.hasSetCookie) return { storable: false, reason: 'set_cookie' };
    if (!input.isHtmlContentType) return { storable: false, reason: 'non_html' };
    if (!input.hasNonce) return { storable: false, reason: 'missing_nonce' };
    if (input.hasContentEncoding) return { storable: false, reason: 'encoded_body' };
    if (/\bno-transform\b/.test(cc)) return { storable: false, reason: 'no_transform' };
    return { storable: true };
  }
  if (input.status !== 200 || input.hasSetCookie || !/\bpublic\b/.test(cc) || /\b(?:private|no-store)\b/.test(cc)) {
    return { storable: false, reason: 'not_public_cacheable' };
  }
  return { storable: true };
}
