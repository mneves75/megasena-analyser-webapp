/** First-party cookieless Dataflare analytics (`/_glass`): zero cookies, zero storage, production hosts only. */

const HOST = '/_glass';
const PROJECT = 'megasena-analyzer';
const SCRIPT = '/_glass/s.js';
const PRODUCTION_HOSTS = new Set([
  'megasena-analyzer.com.br',
  'megasena-analyzer.com',
  'bolao.megasena-analyzer.com.br',
]);

interface GlassEvent {
  distinct_id?: string | null;
  user_id?: string | null;
  session_id?: string | null;
  url?: string | null;
  referrer?: string | null;
  props?: Record<string, unknown>;
}

interface GlassApi {
  init(options: {
    host: string;
    project: string;
    persistence: 'cookieless';
    replay: false;
    flags: false;
    autocapture: { pageviews: boolean; clicks: boolean; errors: boolean; webVitals: boolean };
    beforeSend(event: GlassEvent): GlassEvent | null;
  }): void;
}

let transportGuarded = false;

const isGlassUrl = (input: RequestInfo | URL): boolean => {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!raw) return false;
    const parsed = new URL(raw, location.href);
    return parsed.origin === location.origin && (parsed.pathname === HOST || parsed.pathname.startsWith(`${HOST}/`));
  } catch {
    return false;
  }
};

const cleanUrl = (raw: unknown): string | null => {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const u = new URL(raw, location.href);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.search = '';
    u.hash = '';
    return u.href;
  } catch {
    return null;
  }
};

const cleanReferrer = (raw: unknown): string | null => {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const u = new URL(raw, location.href);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.origin === location.origin) {
      u.search = '';
      u.hash = '';
      return u.href;
    }
    return u.origin;
  } catch {
    return null;
  }
};

const beforeSend = (ev: GlassEvent): GlassEvent | null => {
  if (!ev || typeof ev !== 'object') return null;
  ev.distinct_id = null;
  ev.user_id = null;
  ev.session_id = null;
  ev.url = cleanUrl(ev.url) ?? `${location.origin}${location.pathname}`;
  ev.referrer = cleanReferrer(ev.referrer);
  if (ev.props && typeof ev.props['source'] === 'string') {
    ev.props['source'] = cleanUrl(ev.props['source']) ?? '';
  }
  return ev;
};

const guardTransport = (): void => {
  if (transportGuarded) return;
  transportGuarded = true;
  const rawFetch = window.fetch;
  const origFetch = typeof rawFetch === 'function' ? rawFetch.bind(window) : null;
  if (origFetch) {
    window.fetch = Object.assign(
      (input: RequestInfo | URL, init?: RequestInit) =>
        (isGlassUrl(input) ? origFetch(input, { ...init, referrerPolicy: 'no-referrer' }) : origFetch(input, init)),
      { preconnect: rawFetch.preconnect },
    );
  }

  if (typeof navigator.sendBeacon === 'function' && origFetch) {
    const origBeacon = navigator.sendBeacon.bind(navigator);
    const guardedBeacon: typeof navigator.sendBeacon = (url, data) => {
      if (isGlassUrl(url)) {
        try {
          origFetch(url, { method: 'POST', body: data ?? null, keepalive: true, referrerPolicy: 'no-referrer' }).catch(() => {});
          return true;
        } catch {
          return false;
        }
      }
      return origBeacon(url, data);
    };
    try {
      navigator.sendBeacon = guardedBeacon;
    } catch {
      // Some environments expose sendBeacon as non-writable.
    }
  }
};

export function initDataflare(): void {
  if (!PRODUCTION_HOSTS.has(location.hostname)) return;
  guardTransport();

  let initialized = false;
  const start = () => {
    if (initialized) return;
    const glass = (window as Window & { glass?: GlassApi }).glass;
    if (!glass || typeof glass.init !== 'function') return;
    initialized = true;
    glass.init({
      host: HOST,
      project: PROJECT,
      persistence: 'cookieless',
      replay: false,
      flags: false,
      autocapture: { pageviews: true, clicks: false, errors: true, webVitals: true },
      beforeSend,
    });
  };

  start();
  if (!initialized) {
    document.querySelector(`script[src="${SCRIPT}"]`)?.addEventListener('load', start, { once: true });
    document.addEventListener('DOMContentLoaded', start, { once: true });
  }
}

initDataflare();
