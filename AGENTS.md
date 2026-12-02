# Mega-Sena Analyzer — Agent Guide

Assume this repository is **public**: never commit secrets, tokens, SSH details,
local paths, personal contact information, or private operational notes. Do not
commit account names/emails, account/zone/namespace/deployment IDs, workers.dev
endpoints, assigned nameservers, billing details, infrastructure inventories, or
private telemetry counts. Keep operational evidence in ignored private storage;
use placeholders (`user@server`, `example.com`) in examples. User-facing copy is **pt-BR**.

Next.js web app for statistical analysis of Brazil's Mega-Sena lottery. Fetches
historical draws from the official CAIXA API into a local SQLite DB, runs frequency/
pattern statistics, and generates budget-constrained betting strategies. It makes no
predictions — lottery outcomes are random and the UI must state this. Production and staging run a TanStack Start (`@tanstack/react-start` +
`@tanstack/react-router` on `@cloudflare/vite-plugin`) frontend Worker and private
SQLite Durable Object (`MegaSenaData`). The legacy Next.js/`vinext`, `standalone`, and
Docker paths have been retired; local Bun CLI scripts (`scripts/`) use `bun:sqlite`.

## Cloudflare production and staging

Deployment acceptance requires current private evidence for identity, Argent UI,
API/security, scheduled ingestion, retained-data reconciliation and public DNS.
Never publish account-specific evidence here. See docs/DEPLOY.md for the procedure.
`cloudflare/worker.ts` serves
pages through TanStack Start (`@tanstack/react-start/server-entry`), drops known
scanner probes via `isScannerProbePath` (`lib/security/scanner-guard.ts`) before SSR/DO,
serves pre-rendered static PNGs from `ASSETS` with zero-WASM pure-TS fallback
(`lib/og/contest-png.ts`), and routes `/api/*` through private binding `DATA` to
`MegaSenaData` (`cloudflare/data-object.ts`). `lib/api/handler.ts` is the shared
API contract; `server.ts` is the local/VPS Bun adapter. New API routes belong in
the shared handler. Database and log contexts are scoped per operation.
`lib/cloudflare/edge-cache.ts` stores social images, `sitemap.xml` and `llms.txt`
in the Worker Cache API keyed by `APP_VERSION` and the draws revision
(`MegaSenaData.drawsVersion`), only for public 200 responses. `drawsVersion` returns the
opaque `<object APP_VERSION>:<revision>`, so a gradual deployment cannot store HTML rendered
from the old object under the new Worker build's key. Canonical archive HTML
at `/concurso/:numero`, `/numeros/:numero` and `/resultados/:ano` uses this cache only
without a query string; any nonempty HTML query bypasses reads and writes.
the pages `/`, `/dashboard`, `/dashboard/statistics`, `/resultados`, `/numeros` and
`/mega-da-virada` (exact paths) follow the same rules, and all cached HTML is stored only
when its body contains exactly once the marker rendered by `src/components/edge-cacheable.tsx`,
which a page renders only when built entirely from data fetched in that request (never from a
fallback, stale copy, error boundary, not-found or loading state). A MISS streams to the visitor through `tee()`; the copy is checked and stored after the response completes. Every SSR render includes metadata in `<head>` per route `head()`, and requests without a `User-Agent` bypass the HTML cache. Each HIT rewrites its CSP nonce in headers and the complete HTML text. The
static pages `/about`, `/privacy`, `/privacy/direitos` and `/terms` read no data: they are keyed
by `APP_VERSION` and the UTC year (footer) with no Durable Object RPC, and must render the marker
once and fetch nothing (`tests/components/edge-cacheable.test.tsx`). Draws-keyed HITs read the
revision from a pointer in the isolate and the colo Cache API (`{version, fetchedAt}`): fresh for
30 s, then HIT plus one single-flight background revalidation per isolate key until 120 s, then
an RPC before lookup (`cloudflare/worker.ts`). The record with the later pre-RPC `fetchedAt` wins,
so a restored (lower) revision replaces a newer one within the same window. A restored revision can
later repeat a number already used with other data, so a restore must follow four steps:
(1) deploy with an explicit `DAILY_REFRESH_ENABLED=0` override (standard production builds set `1`),
verify `GET /api/health` reports `scheduler.enabled=false` and `scheduler.nextAlarmAt=null`, and
hold manual `refresh()` and imports; (2) restore the Durable Object; (3) **after** the restore,
publish a fresh `APP_VERSION` that has never served pre-restore data (still with
`DAILY_REFRESH_ENABLED=0`) to 100% of traffic before any write; (4) only then resume writes and
re-enable `DAILY_REFRESH_ENABLED=1`. A MISS always reads
the Durable Object and stores under the value that request read, never under a pointer from another
read; `writeColoVersion` always advances the colo pointer's `fetchedAt` timestamp (Cache API puts
have no per-op charge) so a delayed cross-isolate RPC cannot overwrite a newer confirmation. Unmatched API paths normalize to `/api/*` (or `(non-api)`) in
`log_events` so visitor-controlled URL segments are not persisted. An encoded body is never stored in any class. The contract and its 120 s staleness bound
live in `docs/perf/CACHE.md`. HTML
sent to clients remains `no-store`. Compressed HTML and unkeyed `Vary` responses
are not stored. Requests carrying `Authorization`, `Cookie`, framework navigation,
range or conditional headers, or `_rsc`, bypass reads and writes. The API response cache
also includes the handler's app version in its keys. **Bump `APP_VERSION` whenever
renderers change**, even if draw data is unchanged; the Worker binding comes from
`package.json`'s version. Never replay a stored HTML nonce to a client.

`vite.config.ts` selects the Durable Object database and private server-side API
transport. Public headers cannot authorize internal RPC. `cloudflare.config.ts`
defines distinct staging/production Worker names, required `IP_HASH_SECRET`, and
`DAILY_REFRESH_ENABLED=1` only in production (`0` in staging). Both targets declare
empty Cron triggers. Disabling refresh cancels any native alarm at activation;
stale alarm deliveries do no work. Private manual `refresh()` remains available
without autonomous retries when disabled. `MegaSenaData` owns the production daily
06:00 UTC (03:00 Brasília) alarm. Seed bootstrap through contest 3065 is
empty-DB-only, not proof of current CAIXA data. Refresh validates before atomic
append/cache updates, with at most three persisted alarm retries per daily cycle.
The schedule journal, retry budget and native alarm commit together before network
I/O. Success and retry exhaustion preserve the next calendar 06:00 UTC. Initialization
preserves an existing schedule; early duplicate delivery cannot spend another attempt.
Infrastructure errors must escape the alarm handler.

`GET /api/health` exposes only `scheduler.enabled` and `scheduler.nextAlarmAt` in the
Worker. The optional shared handler callback reads the native `getAlarm()` every
request, including when disabled; Bun omits the field. Keep native epoch milliseconds
or `null`, never infer it from enablement or the schedule journal. Read failures use
the existing sanitized production 503/no-store path. This snapshot does not prove
past inactivity; health probes themselves write audit/log records.

Existing remote Cron registrations
must be explicitly removed and read back: `cf` beta5 preserves them for `triggers: []`.
`cloudflare/staging-off/` is a separate operational unit, restricted to the
`staging-off` mode and an explicit account. Its deployment returns `410` and
permanently deletes the staging namespace after production acceptance and verified
backup/restoration. Follow `docs/DEPLOY.md`; the next release creates a new namespace.
Retention bindings keep Bun's 400/30-day defaults
and configurable semantics; copy the source settings before migrating retained rows.
See docs/DEPLOY.md for per-environment build inputs and architecture alternatives.

The official CAIXA portal now publishes `servicebus3.caixa.gov.br` in its
`Style Library/json/params.txt` configuration. `API_CONFIG.CAIXA_BASE_URL` owns
that URL; only the server calls it, so the CSP lists no CAIXA origin. If ingestion fails, verify the portal's
current configuration before attributing the failure to an upstream outage.

`lib/site-domains.json` owns the canonical hostname and its five existing aliases.
Only production redirects those aliases, preserving path/query with a fixed
canonical authority. Domain attachment requires `CLOUDFLARE_BIND_CUSTOM_DOMAINS=1`
when building the release; default builds do not request a DNS cutover. Apply
domain triggers only after data/rollback acceptance, and retain configured domains
on subsequent production builds. Staging binds only its own hostname.

The Bun-only statements below apply to the local/VPS path. The Worker runs on
Cloudflare with `nodejs_compat` and SQLite Durable Object storage. Keep all existing
gates, and add `bun run build:cloudflare`, `bun run build:cloudflare:production`,
`bun run test:cloudflare` and Argent verification of the Worker runtime. Use `cf`
through the cf-cli skill for Cloudflare operations. Staging, data freshness,
backup/restoration, retention and public version/CSP/Argent proof must precede
DNS cutover and VPS shutdown. Preserve a verified backup and rollback path.
See docs/DEPLOY.md; do not infer deployment authorization from preparation.

## Runtime & package manager (non-obvious)

- **Bun is the local/CLI runtime** (`>=1.4.2`); scripts and local API tests run under `bun`. Local SQLite scripts use Bun's native `bun:sqlite` and **will not run on Node.js**.
- **Production & CI builds run via `@cloudflare/vite-plugin` (`cf build`):** `.bun-ci-version` pins the Bun version via `.github/actions/setup-bun-pinned/action.yml`, and `.nvmrc` (currently `26.13.0`, checked by `tests/scripts/supply-chain-controls.test.ts`) pins Node.js for Vite/`cf`. Next.js and Docker standalone artifacts have been retired.
- **Use pnpm exclusively** (`pnpm@11`, `pnpm-lock.yaml`). Never install with npm,
  Yarn, or Bun: those installers ignore `pnpm-lock.yaml` and create duplicate
  physical copies of dependencies. Security overrides
  live in `pnpm-workspace.yaml` (pnpm ignores `package.json` `overrides`).
  `pnpm-workspace.yaml` also sets `minimumReleaseAge` and `trustPolicy: no-downgrade`
  (with documented exclusions) as supply-chain gates; remove overrides only when
  `pnpm audit` stays clean without them.
- `bunfig.toml` sets `run.noOrphans` to avoid orphaned Bun processes.
- Expected generator failures return serializable error data from the server
  function (`generateBetsServerFn`); the client uses pt-BR fallback copy for unexpected
  failures. Budget input accepts pt-BR decimals.
- API shutdown stops accepting requests and drains audit/log queues before
  closing SQLite. Do not enqueue new logs after the final drain; persistence
  failures must not be reported as successful shutdown.

## Commands (verified against package.json)

```bash
pnpm install --frozen-lockfile   # install pinned deps (corepack enable; pnpm@11)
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
bun run build:cloudflare     # Worker staging build via cf build --mode staging
bun run build:cloudflare:production  # Worker production build via cf build --mode production
bun run db:migrate           # apply SQLite migrations
bun run db:pull              # pull historical draws from CAIXA
bun run db:backfill-prizes   # re-hydrate prize columns on already-stored draws
bun run db:export-draws      # refresh the versioned public seed db/seed/draws.json
bun run db:import-draws <seed.json> [--dry-run]  # append missing draws to a live DB, no file swap
bun run seo:indexnow -- --contests N[,M] [--dry-run]  # notify IndexNow (needs INDEXNOW_KEY)
bun run doctor -- -y --no-telemetry --blocking error  # React Doctor scan (pre-commit runs --staged)
```

**Pre-commit hook:** `.githooks/pre-commit` is the single versioned hook — staged
gitleaks secret scan, blocking ast-grep rules, and the lockfile-installed React Doctor
(`--blocking error`; warnings never block). Gitleaks remains fail-open when its binary
is missing; ast-grep and React Doctor fail closed with installation guidance. Activate
once per clone with `git config core.hooksPath .githooks`; never point
`core.hooksPath` at a second directory, since Git honours only one and the other
silently stops running.

Security/ops helpers: `security:secrets`, `security:secrets:history` (redacted git
history scan, fails on findings), `security:csp:edge` (verify edge did not replace app
CSP), `deploy:verify` (public `/api/health` freshness), `audit:prune` / `log:prune`
(one CLI, `scripts/prune-retention.ts`), `privacy:subject` (per-subject export/erasure).

**Done-when:** `bun run lint`, `bun run lint:ast`, `bun run typecheck`,
`bun run test -- --run --coverage`, `bun run test:sqlite`, `bun run test:cloudflare`,
`bun run security:audit-exceptions`, `pnpm audit`, `bun run build:cloudflare`,
`bun run build:cloudflare:production`, `bun run doctor -- -y --no-telemetry --blocking error` all pass;
Argent Chromium verification (`bun run test:argent` twice + `qa-generator-ptbr-budget`) for UI-affecting changes. Existing `tests/app` remain legacy coverage; the saved Argent flows cover generator pagination and pt-BR budget parsing.

## Architecture map

- `src/` — TanStack Start application:
  - `src/routes/` — file-based routes (`index.tsx`, `dashboard/` with nested `statistics.tsx` and `generator.tsx`, public archive `resultados/`, `resultados/$ano.tsx`, `concurso/$numero/`, `numeros/`, `numeros/$numero.tsx`, `mega-da-virada.tsx`, `about.tsx`, `privacy/`, `terms.tsx`, plus endpoint routes `sitemap[.]xml.ts`, `robots[.]txt.ts`, `llms[.]txt.ts`, `indexnow-key[.]txt.ts` and `concurso/$numero/opengraph-image.ts`). Private route helpers live in `src/lib/*.server.ts` (dynamically imported inside `createServerFn().handler(...)`) and `src/components/`. There is **no** `src/routes/api/` — see `lib/api/handler.ts` below.
  - `src/start.ts`, `src/router.tsx`, `src/styles/globals.css` — TanStack Start middleware/CSP context, Router config, semantic design tokens (`page`, `focus-ring`, `focus-ring-inset`).
- **SEO/pSEO invariants:**
  - Archive loaders fetch data synchronously per request (`loader` runs before rendering `head()`/`notFound()`), avoiding streaming soft-404s on missing contests/years.
  - Links into `/resultados`, `/concurso` and `/numeros` use `ArchiveLink` (`preload={false}`): a viewport preload would render the whole page and spend one call of the visitor's 100 req/min API quota per visible link.
  - Every indexable page builds metadata with `buildPageMetadata` (`lib/seo/metadata.ts`): self canonical, `og:url` = canonical, explicit social image.
  - Sitemap `lastmod` is the last change of content or links (a draw page changes when the next draw adds its "Próximo concurso" link); pages without a known date omit it.
- `cloudflare/worker.ts` — the Worker entrypoint: mints the per-request CSP nonce (`src/lib/csp-nonce.ts`), drops scanner probes via `isScannerProbePath` (`lib/security/scanner-guard.ts`), serves pre-rendered brand PNGs via `ASSETS` with pure-TS fallback, enforces host alias redirects in production, routes `/api/*` to `MegaSenaData`, and applies `withDrawsEdgeCache` / `buildCsp` + `buildSecurityHeaders`.
- Pages and the API have separate header paths in `lib/security/csp.ts`: `cloudflare/worker.ts` uses `buildCsp` + `buildSecurityHeaders`, and the shared API handler (`lib/api/handler.ts`) uses `buildApiSecurityHeaders`; review both when changing CSP.
- `components/` and `src/components/` — presentation. `figures.tsx` holds the server-rendered SVG figures (`Bar`, `Columns`); `error-state.tsx` is the shared error state; `src/components/latest-draw-figure.tsx` is the latest-draw figure every draw page reuses. `components/ui/` holds only a hand-written `Button` (no shadcn/ui, no `components.json`).
- `lib/analytics/` — statistics engine + `bet-generator.ts` (DP bet-size optimizer). Every analytics and archive read goes through `lib/analytics/draw-snapshot.ts`: one typed-array `DrawSnapshot` per database, keyed by the draws revision and dropped on transaction rollback. New analytics read the snapshot, not their own SQL.
- `lib/og/contest-png.ts` — zero-WASM pure-TypeScript contest OG PNG card generator with minimal deflate compression.
- `lib/state-machines/` — explicit pure state machines (edge cache, generator, API request, CAIXA fetch, ingestion scheduler, subprocess); `tests/formal/` proves their invariants by exhaustive BFS (plus TLA+ specs in `docs/formal/`). Change a transition there, never by ad hoc flags at the call site.
- `lib/api/caixa-client.ts` — CAIXA API client (`redirect: 'manual'`; a 3xx fails without retry, 1 MiB body cap, `Retry-After` honoured up to 5 min); `lib/db.ts` — SQLite layer. `appendDraws` (`lib/draw-ingestion.ts`) refuses a draw dated on or before the previous contest or more than a day in the future.
- `lib/constants.ts` — centralized config; `BASE_URL` lives here (never hardcode the domain in pages).
- `server.ts` — local Bun adapter for `/api/*` (port 3201); `vite.config.ts` selects Worker DO transport in Cloudflare builds. New endpoints go in `lib/api/handler.ts`, never in `src/routes/`, as one `apiRoutes` record holding the route's methods, audit event and handler.
- `scripts/` — Bun CLIs (pull-draws, migrate, optimize-db, prune, security scans, deploy checks).
- `db/` — SQLite DB + migrations. A new `db/migrations/*.sql` file must also enter the Worker's migration list in `cloudflare/data-object.ts`; `tests/cloudflare/migration-list.test.ts` fails otherwise. `tests/` — Vitest, mirrors source. `docs/` — specs, privacy/LGPD, deploy, formal TLA+, performance, security decision records.
- Vitest excludes `tests/app/**` (legacy Playwright). Coverage counts `components/**` and `lib/**` against the coverage gate (CI runs it); a new `lib/` module enters it unless explicitly excluded.
- `.cursor/rules/*.mdc` repeats architecture for Cursor; update it after changing this contract.

## Engineering principles

- **Remove the replaced path; do not add a compatibility layer.** When a design
  supersedes an older one, delete the old code, flag, alias and fallback in the same
  change. Do not preserve backward compatibility. Existing shims (the
  `scripts/fetch-missing.ts` entry point, the standalone Bun/Docker path) are tracked
  debt to retire, not patterns to copy.
- **Pick the simplest implementation that fully meets the current requirement.** No
  speculative abstraction, configuration knob, plugin point or indirection; add the
  seam when the second real caller exists.
- **Grow the system in layers.** Start from the smallest version that works end to end
  (fetch → store → analyse → serve), then add one capability on top of something that
  already works. Never trade a working product for unfinished complexity, and never let
  a half-built layer block a shipped one.
- **Keep components modular and concerns separated.** Storage (`lib/db.ts`), the shared
  API contract (`lib/api/handler.ts`), statistics (`lib/analytics/`), transport
  (`cloudflare/worker.ts`, `server.ts`) and presentation (`app/`, `components/`) stay
  apart; new endpoints belong in the shared handler, never in `app/`.
- **Lean on what is already installed.** Check `package.json`, the installed types and
  the library's own docs before writing a helper or adding a package; do not assume a
  dependency lacks a capability without verifying.
- **Prefer established, well-maintained libraries** when they reduce overall complexity
  or improve reliability. Do not reimplement common functionality without a stated
  reason. New packages still pass the `pnpm` supply-chain gates in
  `pnpm-workspace.yaml`.
- **Decide for the long term.** Do not accept a stopgap that only works for now and is
  meant to be replaced later; if a decision is provisional, removing it is part of the
  work, not a layer to preserve.

## Conventions & constraints (project-specific)

- **Test DB is real SQLite in memory:** under Vitest (Node), `lib/db.ts` opens a fresh
  `node:sqlite` `:memory:` database and applies the real migrations. Force the Bun file DB
  with `VITEST_FORCE_FILE_DB=1`. `test:sqlite` runs the delay-analysis suite on `bun:sqlite`
  against an isolated disposable `.tmp/e2e/delay-analysis-test.db`; it clears that fixture's draws.
  Coverage thresholds live in `vitest.config.ts` and ratchet from the measured
  baseline (2026-09-25) toward the 80% target: raise them as coverage grows, never
  lower them.
- **A compound SELECT has at most five terms in the Durable Object.** The Worker's SQLite
  rejects a sixth (`too many terms in compound SELECT`), while `node:sqlite` (Vitest) and
  `bun:sqlite` accept it, so only `bun run test:cloudflare` catches it. Queries that unpivot the
  six number columns nest the last two in a subquery (`lib/analytics/decade-analysis.ts`).
- **Hard-delete exception (approved):** audit/log retention deletes rows permanently
  (`audit:prune`, `log:prune` and the Durable Object retention in `cloudflare/data-object.ts`);
  this overrides the global soft-delete default for retained data. Besides it, only expired
  `rate_limit_windows`, the rebuilt `number_pair_frequency` cache and the disposable e2e fixture DB
  (`scripts/prepare-e2e-db.ts`) are cleared with `DELETE`; draws and other retained rows are never
  hard-deleted.
- **DB writes:** batch large ingestions in a single transaction with rollback; use
  prepared statements; run `scripts/optimize-db.ts` after big pulls; keep ~15-20% disk
  free (WAL requirement). `bun run build` fails if `.next/standalone` contains DB/WAL/
  SHM/backup artifacts. In Docker, `/app/migrations-source` is the image-owned
  canonical migration set; a persisted `/app/db/migrations` may be stale.
- `scripts/fetch-missing.ts` is a compatibility entry point for `pullDraws` in
  incremental mode from the last stored contest; it uses `DATABASE_PATH`, validates
  CAIXA data and commits draws plus derived caches atomically.
- Fixture reset uses only `E2E_DATABASE_PATH` under `.tmp/e2e`, never an inherited
  `DATABASE_PATH`; symlink directories/files and non-regular entries are rejected.
- **CSP:** production uses per-request nonces for `script-src` and `style-src`. Do not
  switch to a static/SRI CSP (breaks App Router streaming hydration) without E2E proof.
  There is no `unsafe-inline` anywhere in production, including `style` attributes:
  render no `style=` prop in server HTML (React's client-side style props go through
  CSSOM and are allowed). There is no chart library: figures are SVG rendered on the
  server by `components/figures.tsx`, with geometry in SVG attributes and colour in
  token classes, so they add no `style` attribute and no client JavaScript. Client modules never import `zod`: v4 probes `eval` on load and
  the CSP reports it (`tests/components/client-bundle-boundary.test.tsx`). Public edge/proxy must not define its own CSP — run `security:csp:edge` after
  Cloudflare/Traefik changes.
- **Bun `/api/*`** keeps its own defensive headers (deny-by-default JSON CSP, nosniff,
  frame deny, `Cache-Control: no-store`, HSTS on secure prod only) and rate limiting
  (100 req/min per **network**, incl. `/api/health`; only the first 429 per window per
  subject is audited and logged, the rest answer the same 429 and still count but write
  nothing). `X-Forwarded-*` only trusted when
  `TRUST_PROXY_HEADERS=true` + loopback/`TRUSTED_PROXY_IPS`. Internal rate-limit bypass
  needs a strong `INTERNAL_API_SECRET` + a **loopback** target — `API_HOST` must stay
  loopback or the secret is withheld and SSR calls fall back to the public quota.
- **The quota is keyed by network, not by address.** `rateLimitSubject`
  (`lib/security/http.ts`) collapses an IPv6 address to its `/64` and leaves IPv4
  unchanged before the HMAC; keying the full `/128` gave one subscriber a fresh bucket
  per rotated address. The same subject is the audited `clientIdHash`, so this is also
  what bounds the pseudonymised identifier: with no `IP_HASH_SECRET` the fallback is a
  random per-process salt, never an unsalted SHA-256 of the address.
- **Quota and retention constants are shared, never duplicated.** `RATE_LIMIT_MAX_REQUESTS`
  and `RATE_LIMIT_WINDOW_MS` (`lib/api/handler.ts`) feed both the Bun cache and the
  Durable Object; `audit:prune`, `runRetention`, the Bun server and the Worker all
  default to 400 audit days.
- **Forwarded-IP trust is an ops contract, not just code.** The header chosen for the
  client IP becomes the rate-limit key, so the public edge must rewrite it on every
  request. `CF-Connecting-IP` is set by Cloudflare and is *not* rewritten by an
  intermediate Traefik/Nginx: either restrict the origin to Cloudflare, or pin
  `TRUSTED_CLIENT_IP_HEADER` to the single header your own proxy rewrites. See
  `docs/SECURITY.md` → "Confiança em proxy".
- **Prize data is a separate ingestion concern.** `db:pull` rewrites every column of
  every contest; `db:backfill-prizes` only re-hydrates the prize columns and is the safe
  option against a populated DB. The historical import predates the current
  `listaRateioPremio`/`faixa` handling, so a DB restored from an old snapshot will show
  `R$ 0,00` across the "Prêmios" section until it is backfilled.
- Backfill fetches CAIXA batches outside SQLite write transactions. Keep network
  waits outside the writer lock and preserve resumability on upstream failures. `db:pull`
  follows the same rule: it downloads the range first and only then opens the write
  transaction, and `--allow-partial` refuses an interior gap in the stored sequence
  (a missing newest contest is the only accepted hole).
- ChatGPT Search guidance is in `docs/CHATGPT-SEARCH.md`. Preserve the existing
  crawler/training preference and absence of acquisition analytics; eligibility,
  genuine crawler access, citations and reader traffic need separate evidence.
- **Mega da Virada identification** lives in `lib/analytics/mega-da-virada.ts`:
  the editions already stored (2009–2025) are listed, and new ones are recognised
  from `special_draw` on a year-end contest ending in 0 or 5. `special_draw` comes
  from CAIXA's `indicadorConcursoEspecial` = 2, which also marks non-Virada specials
  (contest 3010, Mega 30 Anos), exists only from 2017, and was stored as 0 before
  v1.16.0; never treat the flag alone as "Virada".
- **Optimized-mode budget is capped** at `BET_GENERATION_LIMITS.OPTIMIZED_MAX_BUDGET`
  (R$ 20.000) and the client mirrors that ceiling per selected mode. Every other mode is
  bounded by `MAX_BUDGET`; the API zod schema and the form read the same constants.
- **Required prod secrets (names only):** `IP_HASH_SECRET` (≥32 chars; server exits if
  missing in production — pseudonymizes IPs via HMAC-SHA256, `lib/security/`).
  Playwright/E2E injects an explicit public test-only `IP_HASH_SECRET`; production never autogenerates it.
- **LGPD:** changes to collection/retention/purpose must sync `docs/PRIVACY.md`,
  `docs/LGPD-COMPLIANCE.md`, `lib/i18n.ts`, and the storage-disclosure banner
  (`components/storage-disclosure.tsx` must list every `localStorage` key). The band is
  server-rendered; `lib/privacy-ack.ts` owns its key and version, and `ThemeScript` sets
  `data-privacy-ack="1"` before paint so CSS hides it for a returning visitor (no layout shift).
  Rejected query input never reaches retained rows verbatim: `/api/trends` audits only a known
  `period` or `invalid`.
  Per-subject access/erasure is `bun run privacy:subject` (`scripts/erase-subject.ts`): it
  recomputes the subject's `client_id_hash` per salt window, plus the window just before the period
  (the hash is taken when a request starts, the row is stamped when it ends), and exports or erases
  its audit rows and every log row sharing a request id with the subject's audit or log rows.
- Use semantic design tokens only (`bg-background`, `text-foreground`) — no hardcoded
  color classes. Edit the design system (`src/styles/globals.css`, `tailwind.config.cjs`)
  before components. `lang="pt-BR"` in `src/routes/__root.tsx`.
- **`--primary` and `--destructive` are dual-purpose tokens**: each is used as a
  surface (`bg-*` with its `-foreground`) *and* as text (`text-primary` in links and
  ranked figures, `text-destructive` in form errors). Those two uses pull contrast in opposite
  directions, so changing lightness to fix one silently breaks the other. Check both
  against 4.5:1 before touching them, and prefer adjusting the paired `-foreground`
  over flattening the hue.
- **Lighthouse:** the production build scores 95/100/100/100 served directly. Through
  Cloudflare the same build measures 61/96/81/100 because JavaScript Detections
  injects `/cdn-cgi/challenge-platform/.../main.js` (~4.3s of scripting versus 0.2s
  for all app JavaScript, plus three deprecated APIs). Measure against a local
  production server before concluding the app regressed.

## Deployment

Production deploys are manual through `cf`, with separate staging and production
targets (`bun x cf deploy --prebuilt --mode production`). Keep custom-domain bindings
(`CLOUDFLARE_BIND_CUSTOM_DOMAINS=1`) on subsequent production builds and verify public
version, data, CSP and Argent behavior after deployment. See `docs/DEPLOY.md`.

Local CLI/CI SQLite scripts use `bun:sqlite` (`DATABASE_PATH` or `.tmp/e2e/mega-sena.db`).
The legacy Coolify/Docker standalone and `next.config.js` paths are retired in `2.0.0`;
see `docs/DEPLOY.md` for backup/restore and rollback procedures via Cloudflare Worker versions.
