# Reference: Architecture Map, Commands & Operational Details

Details behind the contract in [`AGENTS.md`](../../AGENTS.md), which wins on any conflict. Deployment procedures are in [`docs/DEPLOY.md`](../DEPLOY.md), cache contracts in [`docs/perf/CACHE.md`](../perf/CACHE.md), security in [`docs/SECURITY.md`](../SECURITY.md).

Keep deployment status, account identifiers and operational evidence in private, untracked storage. Search eligibility, crawler access, citations and reader traffic each need their own evidence ([`docs/CHATGPT-SEARCH.md`](../CHATGPT-SEARCH.md)).

## Commands

```bash
pnpm install --frozen-lockfile   # pinned deps (corepack enable; pnpm@12)
bun run dev                  # vite dev: the Worker with a local Durable Object, localhost:3000
bun run build:cloudflare     # staging build (vite build --mode staging)
bun run build:cloudflare:production  # production build (vite build --mode production)
bun run start                # vite preview: serves the last build
bun run gate [name...]       # every required check, or only the named ones; GATE_JOBS=N limits parallelism
bun run lint                 # eslint --max-warnings=0 (lint:fix to autofix)
bun run lint:ast             # ast-grep structural supply-chain rules
bun run typecheck            # tsc --noEmit
bun run test -- --run        # vitest once (omit -- --run for watch; --coverage for the gate)
bun x vitest tests/lib/bet-generator.test.ts --run   # single test file
bun run test:sqlite          # delay analytics on bun:sqlite, isolated disposable DB
bun run test:cloudflare      # workerd runtime suites: MegaSenaData, Worker routes, scheduler, persistence
bun run test:formal          # TLA+ models of the state machines
bun run test:argent          # Argent Chromium mobile generator regression
bun run perf:pages           # page lab; needs the staging build (-- --paths /,/about for some pages)
bun run doctor -- -y --no-telemetry --blocking error  # React Doctor scan (pre-commit runs --staged)
```

Local SQLite file (`DATABASE_PATH`, default `db/mega-sena.db`). The site never reads it; it exists to prepare the seed:

```bash
bun run db:migrate           # apply SQLite migrations
bun run db:pull -- --incremental --limit 20      # add the draws missing among CAIXA's last 20
bun run db:backfill-prizes   # re-hydrate only the prize columns of stored draws
bun run db:export-draws      # write the versioned public seed db/seed/draws.json
bun run db:import-draws <seed.json> [--dry-run]  # append the seed's missing draws to the local database
bun run scripts/optimize-db.ts                   # WAL checkpoint, VACUUM, ANALYZE
bun run audit:prune / log:prune                  # retention (scripts/prune-retention.ts)
```

Operations: `deploy:verify` (public `/api/health`: version, draw age, last refresh), `security:csp:edge` (the public CSP is exactly the app's, with a new nonce per response), `security:secrets` and `security:secrets:history` (Gitleaks through Docker), `seo:indexnow -- --contests N[,M] [--dry-run]` (needs `INDEXNOW_KEY`), `privacy:subject` (per-subject export/erasure), `scripts/cloudflare-retained-data.ts` (moves retained rows between databases, [runbook](../../agent_planning/CLOUDFLARE-DATABASE.md)).

## Architecture Map

- `cloudflare/worker.ts` — entrypoint. Redirects alias hosts (production only), answers `robots.txt` and `noindex` outside production, drops scanner probes, routes `/api/*` to `MegaSenaData`, serves brand PNGs from `ASSETS`, and wraps pages in the edge cache with a per-request CSP nonce.
- `cloudflare/data-object.ts` — `MegaSenaData`: migrations, seed, API handler, daily refresh, retention. Public HTTP reaches only `handle()`; `refresh()`, `importDraws()` and `status()` need the private binding.
- `cloudflare.config.ts` — bindings of staging and production. `cloudflare/staging-off/` is a separate unit that deletes the staging namespace.
- `src/` — the TanStack Start application:
  - `src/routes/` — pages (`index`, `dashboard/`, `resultados/`, `concurso/$numero/`, `numeros/`, `mega-da-virada`, `about`, `privacy/`, `terms`) and endpoints (`sitemap[.]xml.ts`, `robots[.]txt.ts`, `llms[.]txt.ts`, `indexnow-key[.]txt.ts`, the draw's `opengraph-image.ts` and `twitter-image.ts`). There is **no** `src/routes/api/`.
  - `src/server.tsx` + `src/lib/render-page.tsx` — finished HTML in one piece, without hydration scripts or serialized loader data. A page refused by the rate limit answers `429` with `Retry-After`.
  - `src/client.ts` + `src/lib/site-controls.ts` — the one script every page loads. `src/generator-island.tsx` — the only React in the browser; `src/lib/request-bets.ts` calls `/api/generate-bets` from there.
  - `src/lib/archive.ts` — typed reads of the API; `src/lib/page-loaders.server.ts` — home, dashboard and statistics loaders, the last two with a short-lived last good copy that is never edge-cached.
  - `src/styles/globals.css` — tokens, `page`, `focus-ring`, `focus-ring-inset`, and the font embedded from `src/styles/archivo.woff2`.
- `components/`, `src/components/` — presentation. `figures.tsx` holds server-rendered SVG figures (`Bar`, `Columns`); `components/ui/` holds only a hand-written `Button`.
- `lib/api/` — `handler.ts` (the whole API: routes, CORS, quota, audit, headers), `archive-contract.ts` (shapes and query parameters of the archive), `response-cache.ts` (in-memory responses keyed by app version and draws revision), `caixa-client.ts` (`redirect: 'manual'`, 1 MiB body cap, `Retry-After` honoured up to 5 min; 10 s in the Durable Object).
- `lib/cloudflare/` — `api-transport.ts` (page reads straight from the Durable Object), `database.ts` (its SQLite adapter), `edge-cache.ts`.
- `lib/rate-limit.ts` (the only limiter, in SQL), `lib/row-writer.ts` (batched inserts shared by `lib/audit.ts` and `lib/log-store.ts`), `lib/retention.ts`, `lib/draw-ingestion.ts` (validated append and CAIXA refresh), `lib/db.ts` (`bun:sqlite` for the scripts; `vite.config.ts` replaces it with `lib/cloudflare/database.ts` in the Worker).
- `lib/analytics/` — statistics engines and `bet-generator.ts` (DP bet-size optimizer). Every read goes through `draw-snapshot.ts`: one typed-array `DrawSnapshot` per database, keyed by draws revision and dropped on rollback. New analytics read the snapshot, not their own SQL.
- `lib/state-machines/` — pure state machines (edge cache, generator, CAIXA fetch, ingestion scheduler). `tests/formal/` walks them exhaustively and `docs/formal/` models them in TLA+. Change transitions there, never with flags at call sites.
- `lib/security/` — `csp.ts` (page and API headers), `http.ts` (body limit, `rateLimitSubject`), `pseudonymize.ts`, `sanitize-metadata.ts`, `scanner-guard.ts`, `trends-input.ts`.
- `lib/constants.ts` — shared configuration, including `BASE_URL` (never hardcode the domain in pages).
- `db/` — `migrations/*.sql` and the public seed. Each migration also enters the list in `cloudflare/data-object.ts`.
- `tests/` — Vitest mirrors the source; `tests/routes/site.test.ts` renders every page through the real router, API and SQL; `tests/cloudflare/*-runtime.ts` run on `workerd`.

## Conventions & Constraints

- **Cache keys:** `buildVersion` is `APP_VERSION-BUILD_ID`, and `BUILD_ID` changes on every build. The Durable Object's in-memory response cache is keyed by `APP_VERSION`. Release with a new `package.json` version anyway: `deploy:verify` compares it with production, and `release-version.test.ts` requires it to match the changelog.
- **Scheduler:** disabled objects cancel their native alarm at activation, ignore late deliveries, and still accept a private manual `refresh()` without retries. An alarm that meets a refresh in progress looks again a minute later. Retries wait 5, 10 and 20 minutes; success and exhaustion both keep the next 06:00 UTC. Only `DrawSourceFailure` is caught by `alarm()`; storage errors must escape. Retention runs before the CAIXA request, so a refused refresh still prunes.
- **Seed:** `addMissingSeedDraws` never touches an existing row. A seed that conflicts with stored draws adds nothing and logs `ingestion.seed_failed`; on an empty database it throws. With the daily refresh off (staging, a restore), existing data is left alone.
- **`GET /api/health`:** `status` depends only on the database having draws. `scheduler` carries `enabled`, `nextAlarmAt` (native epoch ms or `null`, never inferred) and `lastRefresh` (`status`, `attemptedAt`, `completedAt` in UTC, or `null`). Probes spend quota and write audit/log rows.
- **Rate limit:** 100 requests a minute per IPv4 address or IPv6 `/64`, including health checks and preflights. Only the first refusal of a window is audited and logged. A request without `cf-connecting-ip` shares the `unknown` bucket. Pages served from the edge cache cost nothing.
- **Test database:** under Vitest, `lib/db.ts` opens a `node:sqlite` `:memory:` database with the real migrations (`VITEST_FORCE_FILE_DB=1` forces the Bun file). Fixture resets use only `E2E_DATABASE_PATH` under `.tmp/e2e`, never `DATABASE_PATH`. Coverage thresholds in `vitest.config.ts` only go up.
- **Compound SELECT:** Durable Objects reject more than 5 terms; `node:sqlite` and `bun:sqlite` accept them. Unpivot queries nest the last two columns in a subquery (`lib/analytics/decade-analysis.ts`).
- **CAIXA ingestion:** `db:pull` without `--incremental` rewrites every column, and without `--limit` or `--start` it requests every contest since the first. Network fetches stay outside write transactions; `--allow-partial` still refuses gaps inside the sequence. `appendDraws` refuses a draw dated on or before the previous contest or more than one day ahead.
- **Mega da Virada:** `lib/analytics/mega-da-virada.ts` lists the stored editions (2009–2025) and recognizes new ones from `special_draw` on year-end contests ending in `0` or `5`. `special_draw` alone also marks other special draws.
- **CSP & figures:** the stylesheet, scripts, theme script and JSON-LD carry the nonce. No `style=` in server HTML and no chart library. Client modules never import `zod` (v4 probes `eval` on load; `tests/components/client-bundle-boundary.test.tsx`).
- **Page budgets (`scripts/perf/page-lab.ts`):** 60 KB compressed per page (about 39 to 47 KB measured) and 115 KB for the generator (about 110 KB). Any layout shift fails, except the one caused by opening a disclosure or dismissing the notice.
- **SEO:** missing contests and years answer a real `404`. Every indexable page uses `buildPageMetadata` (`lib/seo/metadata.ts`). Sitemap `lastmod` is the last change of content or links; pages without a known date omit it.
- **LGPD:** `components/storage-disclosure.tsx` must list every `localStorage` key (`lib/client-storage.ts`). Rejected `/api/trends` input audits only a known `period` or `invalid`. `privacy:subject` recomputes `client_id_hash` over each 30-day salt window of the period and the one before it.
- **Tokens:** `--primary` and `--destructive` serve as surface and as text: check 4.5:1 on both sides and prefer adjusting `-foreground`.
- **Dependencies:** check what is installed before writing a helper or adding a package; new packages must pass the gates in `pnpm-workspace.yaml`.
