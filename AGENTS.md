# Mega-Sena Analyzer — Agent Guide

Canonical agent contract (`CLAUDE.md` imports this file). The architecture map, script catalog and operational notes live in [`docs/agents/reference.md`](docs/agents/reference.md).

**Public repository rule:** Never commit secrets, tokens, SSH details, local paths, personal contacts, account/zone/namespace/deployment IDs, `workers.dev` URLs, nameservers, billing/infra inventories, or private telemetry counts. Keep operational evidence in ignored private storage; use placeholders (`user@server`, `example.com`). User-facing copy is **pt-BR**.

Statistical analysis app for Mega-Sena draws (official CAIXA data -> SQLite -> frequency/delay stats -> budget-constrained bet generator). Makes **no predictions** (randomness disclaimer required in UI). The whole site is one Cloudflare Worker: TanStack Start (`@tanstack/react-start` + `@tanstack/react-router` on `@cloudflare/vite-plugin`) with a private SQLite Durable Object, `MegaSenaData`. `bun run dev` runs that same Worker locally. The Bun CLIs in `scripts/` use a separate local `bun:sqlite` file.

## Cloudflare, Edge Cache & Deployment Invariants

- **Worker (`cloudflare/worker.ts`):** renders pages with `src/server.tsx`, rejects scanner probes (`isScannerProbePath`, `lib/security/scanner-guard.ts`) before SSR/DO, serves pre-rendered `ASSETS` PNGs with a pure-TS fallback (`lib/og/contest-png.ts`), and sends `/api/*` through the private `DATA` binding to `MegaSenaData` (`cloudflare/data-object.ts`). The API contract is `lib/api/handler.ts`: a new endpoint is one record in its `routes`, never a file in `src/routes/`. Page loaders (`src/lib/archive.ts`, `src/lib/page-loaders.server.ts`) read the same API through `lib/cloudflare/api-transport.ts`, charged to the visitor's quota.
- **Edge cache (`lib/cloudflare/edge-cache.ts`, `docs/perf/CACHE.md`):**
  - When changing contest JSON, cache keys, invalidation, or cache fallback behavior, follow `docs/perf/CACHE.md` (`#json-de-concurso-no-durable-object`).
  - Caches social images, `sitemap.xml`, `llms.txt`, canonical archive routes (`/concurso/:numero`, `/numeros/:numero`, `/resultados/:ano`), and exact paths (`/`, `/dashboard`, `/dashboard/statistics`, `/resultados`, `/numeros`, `/mega-da-virada`) **only** on public `200`. HTML also needs an empty query string and a `User-Agent`. Encoded bodies and requests with `Authorization`/`Cookie`/navigation/range/conditional/`_rsc` bypass it. Client HTML stays `no-store`.
  - **Authoritative key:** `APP_VERSION` + `BUILD_ID` (new on every build, so a deploy never reuses stored pages) + `MegaSenaData.drawsVersion` (`<object APP_VERSION>:<revision>`). **A MISS always reads the Durable Object and stores under the revision that request read — never under a stale/expired pointer.**
  - Cached HTML must contain `data-edge-cache="complete"` (`src/components/edge-cacheable.tsx`) **once** (only on complete request data; never fallback/stale/error). MISS streams via `tee()`; HIT rewrites CSP nonce in headers and HTML. Static pages (`/about`, `/privacy`, `/privacy/direitos`, `/terms`) key by build + UTC year with zero DO RPC.
  - Draws-keyed HITs read isolate + colo Cache API pointer (`{version, fetchedAt}`: 30 s fresh, 30–120 s HIT + single-flight background revalidation, >120 s RPC before lookup; later pre-RPC `fetchedAt` wins; `writeColoVersion` always advances `fetchedAt`).
- **Mandatory 4-step DO restore:** (1) deploy a production build with `DAILY_REFRESH_ENABLED` set to `0` in `cloudflare.config.ts`, verify `/api/health` (`scheduler.enabled=false`, `nextAlarmAt=null`), hold `refresh()`/imports; (2) restore DO; (3) publish a fresh `APP_VERSION` that never served pre-restore data to 100% traffic before any write; (4) resume writes with `DAILY_REFRESH_ENABLED=1`. See [`docs/DEPLOY.md`](docs/DEPLOY.md).
- **Scheduler, seed & health:** `cloudflare.config.ts` requires the secret `IP_HASH_SECRET`, sets `DAILY_REFRESH_ENABLED=1` only in production, and declares no Cron. `MegaSenaData` owns the 06:00 UTC (03:00 Brasília) alarm (max 3 retries; journal and alarm are written together before network I/O). An empty object is filled from `db/seed/draws.json`; with the daily refresh on, `addMissingSeedDraws` also adds the seed's newer draws once per build. CAIXA can refuse the Worker (HTTP 403), so **new draws reach production by updating the seed and releasing** (`docs/DEPLOY.md`). `/api/health` says `healthy` even when the refresh fails: read `scheduler.lastRefresh`.
- **Domains & targets:** `API_CONFIG.CAIXA_BASE_URL` uses `servicebus3.caixa.gov.br` server-side only. `lib/site-domains.json` owns canonical + 5 aliases; domain binding requires `CLOUDFLARE_BIND_CUSTOM_DOMAINS=1`. `cloudflare/staging-off/` tears down staging (`410`). Deploys are manual (`docs/DEPLOY.md`).

## Runtime, Package Manager & Pre-commit

- **Bun (`>=1.4.2`; CI pins `.bun-ci-version`)** runs the CLIs (`bun:sqlite` does not run on Node). **Node (`.nvmrc`)** runs Vite and the `workerd` suites (Miniflare does not support Bun).
- **Use `pnpm@12` exclusively** (`pnpm install --frozen-lockfile`; commit `pnpm-lock.yaml`; never `npm`/`yarn`/`bun install`). Supply-chain overrides, `minimumReleaseAge`, and `trustPolicy: no-downgrade` live in `pnpm-workspace.yaml` (remove overrides only when `pnpm audit` stays clean).
- **Pre-commit hook:** `.githooks/pre-commit` runs staged `gitleaks`, blocking `ast-grep`, and lockfile `react-doctor` (`--blocking error`). Activate once per clone: `git config core.hooksPath .githooks` (only one `hooksPath` allowed).

## Commands & Acceptance Gate

```bash
pnpm install --frozen-lockfile   # pinned install
bun run dev                      # the Worker on localhost:3000 (needs IP_HASH_SECRET in .env.local)
bun run lint && bun run lint:ast && bun run typecheck
bun run test -- --run --coverage # Vitest (single file: bun x vitest <file> --run)
bun run test:sqlite              # bun:sqlite delay suite on isolated .tmp/e2e DB
bun run test:cloudflare          # workerd runtime tests (MegaSenaData + Worker routes)
bun run test:formal              # TLA+ models in docs/formal
bun run security:audit-exceptions && pnpm audit
bun run build:cloudflare && bun run build:cloudflare:production
bun run doctor -- -y --no-telemetry --blocking error
bun run perf:pages               # after build:cloudflare: every page in Chromium, controls, bytes, layout shifts
bun run gate                     # all of the above, independent checks at once
```

**Done-when:** `bun run gate` passes (`bun run gate <name>...` runs only the named checks). Visible UI changes also require real-browser verification via Argent Chromium (`bun run test:argent` twice + `qa-generator-ptbr-budget`) or the `agent-browser` CLI. Full CLI list (`db:*`, `seo:indexnow`, `security:*`, `audit:prune`, `log:prune`, `privacy:subject`) is in [`docs/agents/reference.md`](docs/agents/reference.md).

## Core Architecture & Hard Invariants

- **Clean replacement:** Delete superseded paths/flags/shims in the same change. Keep storage (`lib/db.ts`, `lib/cloudflare/database.ts`), API (`lib/api/handler.ts`), analytics (`lib/analytics/draw-snapshot.ts`), transport (`cloudflare/worker.ts`, `lib/cloudflare/api-transport.ts`), and UI (`src/`, `components/`) separate.
- **SQLite & DO limits:** Compound `SELECT` in Durable Objects supports **at most 5 terms** (only `test:cloudflare` catches a 6th). New `db/migrations/*.sql` must also be added to `cloudflare/data-object.ts` (`migration-list.test.ts`). Only audit/log retention, `privacy:subject --erase`, expired `rate_limit_windows`, rebuilt `number_pair_frequency`, and `.tmp/e2e` fixtures use `DELETE`. Keep CAIXA network fetches outside SQLite write transactions.
- **Security, CSP & Privacy:** Per-request CSP nonces (`buildCsp` + `buildApiSecurityHeaders` in `lib/security/csp.ts`), zero `unsafe-inline` or server `style=` props, no `zod` in client bundles, `security:csp:edge` after edge changes. The visitor's address comes **only** from `cf-connecting-ip`. The SQL limiter in `lib/rate-limit.ts` (`100 req/min`) and `clientIdHash` key by `/64` IPv6 / IPv4 network (`rateLimitSubject`). `IP_HASH_SECRET` (>= 32 chars) is always required, in development too. An unknown API path is logged as `/api/*`, never as the visitor typed it. Sync `docs/PRIVACY.md`, `docs/LGPD-COMPLIANCE.md`, `lib/i18n.ts`, and `components/storage-disclosure.tsx` on storage/collection changes; preserve crawler/search rules in [`docs/CHATGPT-SEARCH.md`](docs/CHATGPT-SEARCH.md).
- **UI & Analytics invariants:** pages are finished HTML with no hydration: `src/server.tsx` + `src/lib/render-page.tsx` render, `src/client.ts` + `src/lib/site-controls.ts` run every site-wide control through `data-action`, and only `#generator` is a React island (`src/generator-island.tsx`; its text lives in `lib/i18n-generator.ts`), so handlers or hooks in any other component do nothing; links are plain `<a href>` with no prefetch (an uncached page view spends the API quota); new text characters go in `scripts/fonts/subset.py`; archive loaders finish before `head()`/`notFound()`; `buildPageMetadata`; `Mega da Virada` via `lib/analytics/mega-da-virada.ts` (not `special_draw` alone); `OPTIMIZED_MAX_BUDGET` (R$ 20.000); semantic tokens only (`src/styles/globals.css`, verify 4.5:1 contrast on dual-purpose `--primary`/`--destructive`); `lang="pt-BR"` in `src/routes/__root.tsx`. Update `.cursor/rules/*.mdc` when changing this contract.
