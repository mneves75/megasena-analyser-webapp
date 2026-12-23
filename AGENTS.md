# Mega-Sena Analyzer — Agent Guide

Canonical agent contract (`CLAUDE.md` imports this file). Detailed architecture map, engineering principles, full script catalog, and deep operational notes live in [`docs/agents/reference.md`](docs/agents/reference.md).

**Public repository rule:** Never commit secrets, tokens, SSH details, local paths, personal contacts, account/zone/namespace/deployment IDs, `workers.dev` URLs, nameservers, billing/infra inventories, or private telemetry counts. Keep operational evidence in ignored private storage; use placeholders (`user@server`, `example.com`). User-facing copy is **pt-BR**.

Statistical analysis app for Mega-Sena draws (official CAIXA data -> SQLite -> frequency/delay stats -> budget-constrained bet generator). Makes **no predictions** (randomness disclaimer required in UI). Production/staging run TanStack Start (`@tanstack/react-start` + `@tanstack/react-router` on `@cloudflare/vite-plugin`) with private SQLite Durable Object `MegaSenaData`; local Bun CLIs (`scripts/`) use `bun:sqlite`. Legacy Next.js/`vinext`, standalone, and Docker paths are retired (`2.0.0`); see [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Cloudflare, Edge Cache & Deployment Invariants

- **Worker architecture (`cloudflare/worker.ts`):** Runs TanStack Start SSR, rejects scanner probes (`isScannerProbePath`, `lib/security/scanner-guard.ts`) before SSR/DO, serves pre-rendered `ASSETS` PNGs with pure-TS fallback (`lib/og/contest-png.ts`), and routes `/api/*` via private `DATA` binding to `MegaSenaData` (`cloudflare/data-object.ts`). Shared API contract is `lib/api/handler.ts` (`server.ts` is local Bun adapter; new endpoints go in `apiRoutes`, never `src/routes/`).
- **Edge cache (`lib/cloudflare/edge-cache.ts`, `docs/perf/CACHE.md`):**
  - When changing contest JSON, cache keys, invalidation, or cache fallback behavior, follow `docs/perf/CACHE.md` (`#json-de-concurso-no-durable-object`).
  - Caches social images, `sitemap.xml`, `llms.txt`, canonical archive routes (`/concurso/:numero`, `/numeros/:numero`, `/resultados/:ano`), and exact paths (`/`, `/dashboard`, `/dashboard/statistics`, `/resultados`, `/numeros`, `/mega-da-virada`) **only** on public `200` with empty query string, present `User-Agent`, unencoded body, and no `Authorization`/`Cookie`/navigation/range/conditional/`_rsc` headers. Client HTML stays `no-store`.
  - **Authoritative key:** Keyed by `APP_VERSION` (`package.json`) + `MegaSenaData.drawsVersion` (`<object APP_VERSION>:<revision>`). **A MISS always reads the Durable Object and stores under the revision that request read — never under a stale/expired pointer.**
  - Cached HTML must contain `data-edge-cache="complete"` (`src/components/edge-cacheable.tsx`) **once** (only on complete request data; never fallback/stale/error/loading). MISS streams via `tee()`; HIT rewrites CSP nonce in headers and HTML. Static pages (`/about`, `/privacy`, `/privacy/direitos`, `/terms`) key by `APP_VERSION` + UTC year with zero DO RPC.
  - Draws-keyed HITs read isolate + colo Cache API pointer (`{version, fetchedAt}`: 30 s fresh, 30–120 s HIT + single-flight background revalidation, >120 s RPC before lookup; later pre-RPC `fetchedAt` wins; `writeColoVersion` always advances `fetchedAt`). **Bump `APP_VERSION` whenever renderers change.**
- **Mandatory 4-step DO restore:** (1) deploy with `DAILY_REFRESH_ENABLED=0` override, verify `/api/health` (`scheduler.enabled=false`, `nextAlarmAt=null`), hold `refresh()`/imports; (2) restore DO; (3) publish fresh `APP_VERSION` never serving pre-restore data to 100% traffic before any write; (4) resume writes & `DAILY_REFRESH_ENABLED=1`.
- **Scheduler, Health & Domains:** `cloudflare.config.ts` sets `IP_HASH_SECRET` and `DAILY_REFRESH_ENABLED=1` only in prod (`0` in staging), empty Cron triggers (explicitly remove remote Crons — `cf` beta5 preserves them for `triggers: []`). `MegaSenaData` owns the 06:00 UTC (03:00 Brasília) alarm (max 3 retries; atomic journal/alarm before network I/O). `/api/health` reads native `getAlarm()` directly. `cloudflare/staging-off/` tears down staging (`410`). `API_CONFIG.CAIXA_BASE_URL` uses `servicebus3.caixa.gov.br` server-side only. `lib/site-domains.json` owns canonical + 5 aliases; domain binding requires `CLOUDFLARE_BIND_CUSTOM_DOMAINS=1`. Manual deploy via `bun x cf deploy --prebuilt --mode production` (`docs/DEPLOY.md`).

## Runtime, Package Manager & Pre-commit

- **Bun (`>=1.4.2`)** runs CLIs/local API (`bun:sqlite` does not run on Node). Node (`.nvmrc`) runs Vite and the `workerd` suites (Miniflare does not support Bun); `bunfig.toml` sets `run.noOrphans`.
- **Use `pnpm@12` exclusively** (`pnpm install --frozen-lockfile`; commit `pnpm-lock.yaml`; never `npm`/`yarn`/`bun install`). Supply-chain overrides, `minimumReleaseAge`, and `trustPolicy: no-downgrade` live in `pnpm-workspace.yaml` (remove overrides only when `pnpm audit` stays clean).
- **Pre-commit hook:** `.githooks/pre-commit` runs staged `gitleaks`, blocking `ast-grep`, and lockfile `react-doctor` (`--blocking error`). Activate once per clone: `git config core.hooksPath .githooks` (only one `hooksPath` allowed).

## Commands & Acceptance Gate

```bash
pnpm install --frozen-lockfile   # pinned install
bun run dev / dev:cloudflare     # local dev / Worker dev via cf
bun run lint && bun run lint:ast && bun run typecheck
bun run test -- --run --coverage # Vitest (single file: bun x vitest <file> --run)
bun run test:sqlite              # bun:sqlite delay suite on isolated .tmp/e2e DB
bun run test:cloudflare          # workerd runtime tests (MegaSenaData + Worker routes)
bun run security:audit-exceptions && pnpm audit
bun run build:cloudflare && bun run build:cloudflare:production
bun run doctor -- -y --no-telemetry --blocking error
bun run perf:pages               # after build:cloudflare: every page in Chromium, controls, bytes, layout shifts
bun run gate                     # all of the above, independent checks at once
```

**Done-when:** All gate commands above pass (`typecheck`, `lint`, `lint:ast`, `test -- --run --coverage`, `test:sqlite`, `test:cloudflare`, `security:audit-exceptions`, `pnpm audit`, `build:cloudflare`, `perf:pages`, `build:cloudflare:production`, `doctor`; `bun run gate` runs them all). Visible UI changes require real-browser verification via Argent Chromium skills (`bun run test:argent` twice + `qa-generator-ptbr-budget`) or `agent-browser` CLI. Full CLI list (`db:*`, `seo:indexnow`, `security:*`, `audit:prune`, `privacy:subject`) is in [`docs/agents/reference.md`](docs/agents/reference.md).

## Core Architecture & Hard Invariants

- **Clean replacement:** Delete superseded paths/flags/shims in the same change (do not copy legacy `fetch-missing.ts` or Docker/standalone patterns). Keep storage (`lib/db.ts`), API (`lib/api/handler.ts`), analytics (`lib/analytics/draw-snapshot.ts`), transport (`cloudflare/worker.ts`, `server.ts`), and UI (`src/`, `components/`) separate.
- **SQLite & DO limits:** Compound `SELECT` in Durable Objects supports **at most 5 terms** (only `test:cloudflare` catches a 6th). New `db/migrations/*.sql` must also be added to `cloudflare/data-object.ts` (`migration-list.test.ts`). Only `audit:prune`/`log:prune`/DO retention, expired `rate_limit_windows`, rebuilt `number_pair_frequency`, and `.tmp/e2e` fixtures use `DELETE`. Keep CAIXA network fetches outside SQLite write transactions.
- **Security, CSP & Privacy:** Per-request CSP nonces (`buildCsp` + `buildApiSecurityHeaders` in `lib/security/csp.ts`), zero `unsafe-inline` or server `style=` props, no `zod` in client bundles, `security:csp:edge` after edge changes. Rate limit (`100 req/min`) and `clientIdHash` key by `/64` IPv6 / IPv4 network (`rateLimitSubject`), sharing constants in `lib/api/handler.ts` and `TRUSTED_CLIENT_IP_HEADER` contract ([`docs/SECURITY.md`](docs/SECURITY.md)). `IP_HASH_SECRET` (>= 32 chars) required in prod. Sync `docs/PRIVACY.md`, `docs/LGPD-COMPLIANCE.md`, `lib/i18n.ts`, and `components/storage-disclosure.tsx` on storage/collection changes; preserve crawler/search rules in [`docs/CHATGPT-SEARCH.md`](docs/CHATGPT-SEARCH.md).
- **UI & Analytics invariants:** pages are finished HTML with no hydration: `src/server.tsx` renders, `src/client.ts` + `src/lib/site-controls.ts` run every site-wide control through `data-action`, and only `#generator` is a React island (`src/generator-island.tsx`; its text lives in `lib/i18n-generator.ts`), so handlers or hooks in any other component do nothing; links are plain `<a href>` with no prefetch (each page view spends the API quota); new text characters go in `scripts/fonts/subset.py`; synchronous archive loaders (`head()`/`notFound()` before stream); `buildPageMetadata`; `Mega da Virada` via `lib/analytics/mega-da-virada.ts` (not `special_draw` alone); `OPTIMIZED_MAX_BUDGET` (R$ 20.000); semantic tokens only (`src/styles/globals.css`, verify 4.5:1 contrast on dual-purpose `--primary`/`--destructive`); `lang="pt-BR"` in `src/routes/__root.tsx`. Update `.cursor/rules/*.mdc` when changing this contract.
