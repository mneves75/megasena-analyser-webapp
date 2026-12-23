# Reference: Architecture Map, Principles, Commands & Operational Details

Detailed reference extracted from [`AGENTS.md`](../../AGENTS.md) and `CLAUDE.md`. Keep the concise agent contract in `AGENTS.md`.

## Acceptance & Privacy Boundary

- Architecture and acceptance requirements are owned by `AGENTS.md` and [`docs/DEPLOY.md`](../DEPLOY.md). Those documents distinguish Worker production/staging from the Docker recovery path.
- Keep deployment status, account identifiers, and operational evidence in private, untracked storage. This repository contains generic procedures and public product documentation only.
- Search discovery and measurement follow [`docs/CHATGPT-SEARCH.md`](../CHATGPT-SEARCH.md); preserve privacy and crawler invariants owned by `AGENTS.md` (eligibility, genuine crawler access, citations, and reader traffic need separate evidence).
- Dependency audits follow the local patch regression gate owned by `AGENTS.md` and [`docs/SECURITY.md`](../SECURITY.md).

## Cloudflare Production & Staging Detail

Deployment acceptance requires current private evidence for identity, Argent UI, API/security, scheduled ingestion, retained-data reconciliation, and public DNS. Never publish account-specific evidence here; see [`docs/DEPLOY.md`](../DEPLOY.md).

- **Entry & bindings:** `cloudflare/worker.ts` serves pages through TanStack Start (`@tanstack/react-start/server-entry`), drops known scanner probes via `isScannerProbePath` (`lib/security/scanner-guard.ts`) before SSR/DO, serves pre-rendered static PNGs from `ASSETS` with zero-WASM pure-TS fallback (`lib/og/contest-png.ts`), and routes `/api/*` through private binding `DATA` to `MegaSenaData` (`cloudflare/data-object.ts`). `lib/api/handler.ts` is the shared API contract; `server.ts` is the local/VPS Bun adapter. New API routes belong in the shared handler. Database and log contexts are scoped per operation.
- **Edge cache (`lib/cloudflare/edge-cache.ts`, [`docs/perf/CACHE.md`](../perf/CACHE.md)):**
  - Stores social images, `sitemap.xml`, and `llms.txt` in the Worker Cache API keyed by `APP_VERSION` and `MegaSenaData.drawsVersion` (`<object APP_VERSION>:<revision>`), only for public 200 responses.
  - Canonical archive HTML at `/concurso/:numero`, `/numeros/:numero`, and `/resultados/:ano`, plus exact paths `/`, `/dashboard`, `/dashboard/statistics`, `/resultados`, `/numeros`, and `/mega-da-virada`, uses this cache only without a query string; any nonempty HTML query bypasses reads and writes.
  - All cached HTML is stored only when its body contains `data-edge-cache="complete"` (`src/components/edge-cacheable.tsx`) **exactly once**, rendered only when built entirely from data fetched in that request (never fallback, stale copy, error boundary, not-found, or loading state).
  - A MISS streams to the visitor through `tee()`; the copy is checked and stored after the response completes. Every SSR render includes metadata in `<head>` per route `head()`, and requests without a `User-Agent` bypass the HTML cache. Each HIT rewrites its CSP nonce in headers and the complete HTML text.
  - Static pages `/about`, `/privacy`, `/privacy/direitos`, and `/terms` read no data: keyed by `APP_VERSION` and UTC year (footer) with zero DO RPC (`tests/components/edge-cacheable.test.tsx`).
  - Draws-keyed HITs read the revision from an isolate pointer and colo Cache API (`{version, fetchedAt}`): fresh for 30 s, HIT + one single-flight background revalidation per isolate key until 120 s, then an RPC before lookup (`cloudflare/worker.ts`). Later pre-RPC `fetchedAt` wins, so a restored (lower) revision replaces a newer one within the same window.
  - A MISS always reads the Durable Object and stores under the value that request read, never under a pointer from another read (`tests/lib/edge-cache-authoritative-key.test.ts`); `writeColoVersion` always advances the colo pointer's `fetchedAt` timestamp (Cache API puts have no per-op charge).
  - Unmatched API paths normalize to `/api/*` (or `(non-api)`) in `log_events` so visitor-controlled URL segments are not persisted.
  - Encoded bodies, compressed HTML, unkeyed `Vary` responses, and requests carrying `Authorization`, `Cookie`, framework navigation, range or conditional headers, or `_rsc` bypass cache reads and writes. Client HTML remains `Cache-Control: no-store`.
  - API response cache includes the handler's app version in its keys. **Bump `APP_VERSION` whenever renderers change** (from `package.json`), even if draw data is unchanged. Never replay a stored HTML nonce to a client.
- **4-step Durable Object restore sequence:**
  1. Deploy with an explicit `DAILY_REFRESH_ENABLED=0` override (standard production builds set `1`), verify `GET /api/health` reports `scheduler.enabled=false` and `scheduler.nextAlarmAt=null`, and hold manual `refresh()` and imports;
  2. Restore the Durable Object;
  3. **After** the restore, publish a fresh `APP_VERSION` that has never served pre-restore data (still with `DAILY_REFRESH_ENABLED=0`) to 100% of traffic before any write;
  4. Only then resume writes and re-enable `DAILY_REFRESH_ENABLED=1`.
- **Scheduler & `MegaSenaData`:** `vite.config.ts` selects the DO DB and private server-side API transport; public headers cannot authorize internal RPC. `cloudflare.config.ts` defines distinct staging/production Worker names, required `IP_HASH_SECRET`, and `DAILY_REFRESH_ENABLED=1` only in production (`0` in staging); both targets declare empty Cron triggers. Disabling refresh cancels any native alarm at activation; stale alarm deliveries do no work; private manual `refresh()` stays available without autonomous retries. `MegaSenaData` owns the production daily 06:00 UTC (03:00 Brasília) alarm. Seed bootstrap through contest 3065 is empty-DB-only. Refresh validates before atomic append/cache updates, with at most 3 persisted alarm retries per daily cycle. Schedule journal, retry budget, and native alarm commit together before network I/O; success and retry exhaustion preserve next calendar 06:00 UTC. Initialization preserves an existing schedule; early duplicate delivery cannot spend another attempt. Infrastructure errors must escape the alarm handler.
- **`GET /api/health`:** Exposes only `scheduler.enabled` and `scheduler.nextAlarmAt` in the Worker (reads native `getAlarm()` every request, including when disabled; Bun omits the field). Keep native epoch ms or `null` — never infer from enablement or schedule journal. Read failures use sanitized production 503/no-store; health probes write audit/log records.
- **Remote Cron removal & `staging-off`:** Existing remote Cron registrations must be explicitly removed and read back (`cf` beta5 preserves them for `triggers: []`). `cloudflare/staging-off/` is restricted to `staging-off` mode and an explicit account: returns `410` and permanently deletes the staging namespace after production acceptance and verified backup/restoration (`docs/DEPLOY.md`; next release creates a new namespace). Retention bindings keep Bun's 400/30-day defaults and configurable semantics.
- **CAIXA portal:** Official portal publishes `servicebus3.caixa.gov.br` in `Style Library/json/params.txt`. `API_CONFIG.CAIXA_BASE_URL` owns that URL; only the server calls it (no CAIXA origin in CSP). Verify portal config before attributing failures to upstream outages.
- **Domains & cutover:** `lib/site-domains.json` owns the canonical hostname and five aliases; only production redirects aliases preserving path/query. Domain attachment requires `CLOUDFLARE_BIND_CUSTOM_DOMAINS=1` when building the release (default builds do not request DNS cutover); retain configured domains on subsequent production builds; staging binds only its own hostname. Staging, data freshness, backup/restoration, retention, and public version/CSP/Argent proof must precede DNS cutover and VPS shutdown.

## Full Command Catalog (verified against `package.json`)

```bash
pnpm install --frozen-lockfile   # install pinned deps (corepack enable; pnpm@12)
bun run dev                  # local dev server on localhost:3000 + Bun API
bun run dev:cloudflare       # Worker local dev server via cf
bun run lint                 # eslint --max-warnings=0
bun run lint:ast             # ast-grep structural supply-chain rules
bun run typecheck            # tsc --noEmit
bun run test -- --run        # vitest once (omit -- --run for watch; add --coverage for the gate)
bun run test:sqlite          # delay analytics on bun:sqlite, isolated disposable DB
bun x vitest tests/lib/bet-generator.test.ts --run   # single test file
bun run test:cloudflare      # workerd runtime verification for MegaSenaData + Worker routes
bun run test:argent          # Argent Chromium mobile generator regression
bun run build                # Vite TanStack Start build (`vite build`)
bun run build:cloudflare     # Worker staging build via vite build --mode staging
bun run build:cloudflare:production  # Worker production build via vite build --mode production
bun run db:migrate           # apply SQLite migrations
bun run db:pull              # pull historical draws from CAIXA
bun run db:backfill-prizes   # re-hydrate prize columns on already-stored draws
bun run db:export-draws      # refresh the versioned public seed db/seed/draws.json
bun run db:import-draws <seed.json> [--dry-run]  # append missing draws to a live DB, no file swap
bun run seo:indexnow -- --contests N[,M] [--dry-run]  # notify IndexNow (needs INDEXNOW_KEY)
bun run doctor -- -y --no-telemetry --blocking error  # React Doctor scan (pre-commit runs --staged)
```

Security/ops helpers: `security:secrets`, `security:secrets:history` (redacted git history scan, fails on findings), `security:csp:edge` (verify edge did not replace app CSP), `deploy:verify` (public `/api/health` freshness), `audit:prune` / `log:prune` (one CLI, `scripts/prune-retention.ts`), `privacy:subject` (per-subject export/erasure).

UI verification: use Argent Chromium skills (`bun run test:argent` twice + `qa-generator-ptbr-budget`) or `agent-browser` CLI for visible UI changes — a real render driven by the session is required. Existing `tests/app` remain legacy Playwright coverage.

## Full Architecture Map

- `src/` — TanStack Start application:
  - `src/routes/` — file-based routes (`index.tsx`, `dashboard/` with nested `statistics.tsx` and `generator.tsx`, public archive `resultados/`, `resultados/$ano.tsx`, `concurso/$numero/`, `numeros/`, `numeros/$numero.tsx`, `mega-da-virada.tsx`, `about.tsx`, `privacy/`, `terms.tsx`, plus endpoint routes `sitemap[.]xml.ts`, `robots[.]txt.ts`, `llms[.]txt.ts`, `indexnow-key[.]txt.ts`, and `concurso/$numero/opengraph-image.ts`). Private route helpers live in `src/lib/*.server.ts` (dynamically imported inside `createServerFn().handler(...)`) and `src/components/`. There is **no** `src/routes/api/`.
  - `src/server.tsx` (renders finished HTML), `src/router.tsx`, `src/client.ts` + `src/lib/site-controls.ts` (the one script every page loads), `src/generator-island.tsx` (the only React in the browser), `src/styles/globals.css` (tokens, `page`, `focus-ring`, `focus-ring-inset`, the font embedded from `src/styles/archivo.woff2`).
- **SEO / pSEO invariants:**
  - Archive loaders fetch data synchronously per request (`loader` runs before rendering `head()`/`notFound()`), avoiding streaming soft-404s on missing contests/years.
  - Links are plain `<a href>` and nothing is prefetched: a prefetch would render the whole page and spend one call of the visitor's 100 req/min API quota per link.
  - Every indexable page builds metadata with `buildPageMetadata` (`lib/seo/metadata.ts`): self canonical, `og:url` = canonical, explicit social image.
  - Sitemap `lastmod` is the last change of content or links (a draw page changes when the next draw adds its "Próximo concurso" link); pages without a known date omit it.
- `cloudflare/worker.ts` — Worker entrypoint: mints per-request CSP nonce (`src/lib/csp-nonce.ts`), drops scanner probes (`isScannerProbePath`, `lib/security/scanner-guard.ts`), serves pre-rendered brand PNGs via `ASSETS` with pure-TS fallback, enforces host alias redirects in production, routes `/api/*` to `MegaSenaData`, and applies `withDrawsEdgeCache` / `buildCsp` + `buildSecurityHeaders`.
- `lib/security/csp.ts` — Separate header paths: `cloudflare/worker.ts` uses `buildCsp` + `buildSecurityHeaders`, and shared API handler (`lib/api/handler.ts`) uses `buildApiSecurityHeaders`. Review both when changing CSP.
- `components/` and `src/components/` — Presentation. `figures.tsx` holds server-rendered SVG figures (`Bar`, `Columns`); `error-state.tsx` is shared error state; `src/components/latest-draw-figure.tsx` is reused by every draw page. `components/ui/` holds only a hand-written `Button` (no shadcn/ui, no `components.json`).
- `lib/analytics/` — Statistics engine + `bet-generator.ts` (DP bet-size optimizer). Every analytics and archive read goes through `lib/analytics/draw-snapshot.ts`: one typed-array `DrawSnapshot` per database, keyed by draws revision and dropped on transaction rollback. New analytics read the snapshot, not their own SQL.
- `lib/og/contest-png.ts` — Zero-WASM pure-TypeScript contest OG PNG card generator with minimal deflate compression.
- `lib/state-machines/` — Explicit pure state machines (edge cache, generator, API request, CAIXA fetch, ingestion scheduler, subprocess); `tests/formal/` proves their invariants by exhaustive BFS (plus TLA+ specs in `docs/formal/`). Change transitions there, never via ad hoc flags at call sites.
- `lib/api/caixa-client.ts` — CAIXA API client (`redirect: 'manual'`; 3xx fails without retry, 1 MiB body cap, `Retry-After` honoured up to 5 min); `lib/db.ts` — SQLite layer. `appendDraws` (`lib/draw-ingestion.ts`) refuses draws dated on or before the previous contest or >1 day in the future.
- `lib/constants.ts` — Centralized config; `BASE_URL` lives here (never hardcode domain in pages).
- `server.ts` — Local Bun adapter for `/api/*` (port 3201); `vite.config.ts` selects Worker DO transport in Cloudflare builds. New endpoints go in `lib/api/handler.ts`, never `src/routes/`, as one `apiRoutes` record holding methods, audit event, and handler.
- `scripts/` — Bun CLIs (pull-draws, migrate, optimize-db, prune, security scans, deploy checks).
- `db/` — SQLite DB + migrations. New `db/migrations/*.sql` files must also enter the Worker's migration list in `cloudflare/data-object.ts` (`tests/cloudflare/migration-list.test.ts` enforces).
- `tests/` — Vitest mirrors source; excludes `tests/app/**` (legacy Playwright). Coverage counts `components/**` and `lib/**` against the coverage gate.
- `docs/` — specs, privacy/LGPD, deploy, formal TLA+, performance, security decision records.
- `.cursor/rules/*.mdc` repeats architecture for Cursor; update it after changing `AGENTS.md`.

## Engineering Principles

- **Remove the replaced path; do not add a compatibility layer.** Delete old code, flags, aliases, and fallbacks in the same change. Existing shims (`scripts/fetch-missing.ts`, standalone Bun/Docker path) are tracked debt to retire, not patterns to copy.
- **Pick the simplest implementation that fully meets the current requirement.** No speculative abstraction, configuration knob, plugin point, or indirection; add the seam when the second real caller exists.
- **Grow the system in layers.** Start from the smallest end-to-end version (`fetch -> store -> analyse -> serve`); never let a half-built layer block a shipped one.
- **Keep components modular and concerns separated.** Storage (`lib/db.ts`), shared API contract (`lib/api/handler.ts`), statistics (`lib/analytics/`), transport (`cloudflare/worker.ts`, `server.ts`), and presentation (`app/`, `components/`) stay apart.
- **Lean on what is already installed.** Check `package.json`, installed types, and library docs before writing a helper or adding a package.
- **Prefer established, well-maintained libraries** when they reduce complexity or improve reliability; new packages must pass `pnpm-workspace.yaml` supply-chain gates.
- **Decide for the long term.** Avoid provisional stopgaps; if one is needed, removing it is part of the work.

## Detailed Conventions & Constraints

- **Test DB & coverage:** Under Vitest (Node), `lib/db.ts` opens fresh `node:sqlite` `:memory:` and applies real migrations (`VITEST_FORCE_FILE_DB=1` forces Bun file DB). `test:sqlite` runs delay analysis on `bun:sqlite` against disposable `.tmp/e2e/delay-analysis-test.db` (clearing fixture draws). Coverage thresholds live in `vitest.config.ts` and ratchet from the 2026-09-25 baseline toward 80%: raise them as coverage grows, never lower.
- **DO compound SELECT limit:** SQLite in Durable Objects rejects >5 terms in a compound SELECT (`too many terms in compound SELECT`), whereas `node:sqlite` and `bun:sqlite` accept it — only `bun run test:cloudflare` catches it. Unpivot queries nest the last two columns in a subquery (`lib/analytics/decade-analysis.ts`).
- **Hard-delete exceptions:** Audit/log retention deletes rows permanently (`audit:prune`, `log:prune`, DO retention in `cloudflare/data-object.ts`), overriding global soft-delete. Only expired `rate_limit_windows`, rebuilt `number_pair_frequency` cache, and disposable `.tmp/e2e` fixture DB (`scripts/prepare-e2e-db.ts`) use `DELETE`.
- **DB writes & fixtures:** Batch large ingestions in one transaction with rollback; use prepared statements; run `scripts/optimize-db.ts` after big pulls; keep ~15–20% disk free (WAL). `scripts/fetch-missing.ts` is a legacy incremental compatibility wrapper around `pullDraws`. Fixture reset uses only `E2E_DATABASE_PATH` under `.tmp/e2e`, never inherited `DATABASE_PATH` (rejects symlinks and non-regular entries).
- **Expected generator & shutdown behavior:** Expected generator failures return serializable error data from `generateBetsServerFn` (client uses pt-BR fallback for unexpected failures; budget accepts pt-BR decimals). API shutdown stops accepting requests and drains audit/log queues before closing SQLite without enqueuing new logs after final drain.
- **CSP & SVG figures:** Production uses per-request nonces for `script-src` and `style-src` (the stylesheet and script tags and the inline theme script carry the nonce). Zero `unsafe-inline` anywhere in production, including `style=` props in server HTML. No chart library: server SVG figures (`components/figures.tsx`) use SVG attributes + token classes. Client modules never import `zod` (v4 probes `eval` on load, violating CSP; `tests/components/client-bundle-boundary.test.tsx`). Edge/proxy must not define its own CSP (`security:csp:edge`).
- **Bun `/api/*` headers & rate limiting:** Defensive headers (`deny-by-default` JSON CSP, `nosniff`, `frame-deny`, `Cache-Control: no-store`, HSTS on secure prod) + 100 req/min per `/64` IPv6 / IPv4 network (`rateLimitSubject` in `lib/security/http.ts`, incl. `/api/health`; only first 429 per window/subject audited/logged). `X-Forwarded-*` trusted only with `TRUST_PROXY_HEADERS=true` + loopback/`TRUSTED_PROXY_IPS`. Internal bypass requires strong `INTERNAL_API_SECRET` + loopback `API_HOST`. `RATE_LIMIT_MAX_REQUESTS` and `RATE_LIMIT_WINDOW_MS` (`lib/api/handler.ts`) are shared across Bun and DO; audit retention defaults to 400 days. Pin `TRUSTED_CLIENT_IP_HEADER` to a header rewritten by your own proxy or restrict origin to Cloudflare (`docs/SECURITY.md` → "Confiança em proxy").
- **Prize backfill & CAIXA ingestion:** `db:pull` rewrites all columns; `db:backfill-prizes` safely re-hydrates prize columns on populated DBs (pre-current snapshots show `R$ 0,00` until backfilled). Network fetches stay outside SQLite write transactions; `--allow-partial` refuses interior sequence gaps (missing newest contest only).
- **Mega da Virada (`lib/analytics/mega-da-virada.ts`):** Stored editions (2009–2025) listed explicitly; new ones recognized from `special_draw` on year-end contests ending in `0` or `5`. `indicadorConcursoEspecial = 2` also marks non-Virada specials (e.g., 3010 Mega 30 Anos), exists only from 2017, and stored as `0` before v1.16.0.
- **Budget & secrets:** Optimized mode capped at `BET_GENERATION_LIMITS.OPTIMIZED_MAX_BUDGET` (R$ 20.000); other modes bounded by `MAX_BUDGET` (shared by API zod schema and form). `IP_HASH_SECRET` (>= 32 chars) required in production (server exits if missing; Playwright/E2E injects test-only secret).
- **LGPD & subject erasure:** Collection/retention/purpose changes must sync `docs/PRIVACY.md`, `docs/LGPD-COMPLIANCE.md`, `lib/i18n.ts`, and `components/storage-disclosure.tsx` (must list every `localStorage` key; `lib/client-storage.ts` + `ThemeScript` `data-privacy-ack="1"`). Rejected `/api/trends` query input audits only known `period` or `invalid`. `bun run privacy:subject` (`scripts/erase-subject.ts`) recomputes `client_id_hash` across salt window + prior window and exports/erases audit rows + correlated log rows.
- **Tokens & contrast:** Use semantic tokens only (`src/styles/globals.css`, `tailwind.config.cjs`); `lang="pt-BR"` in `src/routes/__root.tsx`. `--primary` and `--destructive` are dual-purpose (surface `bg-*` + text `text-*`) — verify 4.5:1 contrast on both sides and prefer adjusting `-foreground`.
- **Lighthouse note:** Direct production build scores 95/100/100/100; through Cloudflare it measures 61/96/81/100 due to JavaScript Detections (`/cdn-cgi/challenge-platform/.../main.js`, ~4.3 s scripting vs 0.2 s app JS). Measure locally before diagnosing regressions.
- **Retired paths:** Legacy Coolify/Docker standalone and `next.config.js` paths are retired in `2.0.0`; see [`docs/DEPLOY.md`](../DEPLOY.md) for backup/restore and rollback via Cloudflare Worker versions.
