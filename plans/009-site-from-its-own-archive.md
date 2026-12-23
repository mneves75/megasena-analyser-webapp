# 009: Serve the site from its own archive (release 3.0.0)

## Why

The whole data set is about 3,100 public rows that only ever grow at the end, and every page is a
pure function of them. Today each uncached page still makes two calls to a database that Cloudflare
does not run in South America, then renders with a framework built for interactive apps. Most of the
code exists to make that arrangement safe and fast: SQL engines, migrations, an API between the page
and its own data, an edge cache with revisions, a rate limiter, audit tables, a refresh scheduler.

Put the archive inside the Worker and compute each page from it. The database, its cache and
everything that guards them then have no reason to exist.

## Measured before

| Metric | Value | How |
| --- | --- | --- |
| Uncached page, server and network | 369 to 585 ms | live 2.0.0, from Brazil |
| Compressed bytes, first visit | 39 to 48 KB; generator 112 KB | `bun run perf:pages` |
| of which font / other CSS / HTML / JS | 24 / 9 / 4 to 13 / 1.7 KB (generator 72 KB) | same |
| LCP on 1.6 Mbps, 150 ms | 0.81 to 1.33 s | same |
| Layout shift | 0 on every page | same |
| Source, tests and scripts | 26,230 lines | `wc` |
| Unit tests / whole gate / build | 12.1 s / 57.8 s / 10 to 19 s | `bun run gate` |
| CI for a pull request | 80 to 100 s | GitHub |
| Archive parse / heavy page render, V8 | under 10 ms / under 1 ms | scratch benchmark |

## Ship line

Anything not reached is reported as not reached.

1. Every page and API answer of 2.1.0 was saved before the first change. The new build answers the
   same addresses with the same facts; each intended difference is listed in the changelog.
2. No page waits for a database. Server time under 10 ms at the median.
3. At most half the bytes of 2.1.0 on every page, and no layout shift on load or after interaction,
   at 390 and 1440 px, on a slow uncached connection.
4. At most half the lines.
5. The generator never spends more than the budget, never repeats a bet or a number, and works
   without the network.
6. `bun run gate` and CI pass, and an independent model accepts the security verdict.

Never met by deleting a test that guards behaviour or loosening a budget.

## Design

```
data/draws.csv ─> src/archive.ts ─> src/stats.ts ─> src/pages/*.tsx ─> HTML
   (one line per draw)  (parse once)     (pure)          (pure)       src/worker.ts
```

- **Archive.** One line per draw, appended by a script that validates order, dates and numbers. New
  draws ship with a release, which is already the only way they reach production: CAIXA has refused
  the Worker since November.
- **Pages.** Plain functions from the archive to HTML with Hono (router and JSX, one dependency)
  instead of React, React DOM, TanStack Router and TanStack Start. No server state, so nothing to
  invalidate.
- **Generator.** Runs in the visitor's browser. It needs only the 60 numbers in order of frequency,
  about 170 bytes, already in the page. Nothing is sent to the server.
- **API.** The documented `GET` routes keep their addresses and JSON, now computed from the same
  functions. `POST /api/generate-bets` goes: the browser does that work.
- **Privacy.** The app stops recording addresses, even as pseudonyms, so the rate limiter, audit
  trail and log tables go. The Durable Object class stays, reduced to deleting the rows already
  stored when they reach the published retention. Deleting them sooner is the controller's decision.
- **HTTP.** Fixed HTML per build: a CSP made of hashes, one `ETag` per build answering `304` before
  rendering, and pages the browser may keep for the Back button.
- **Bytes.** One stylesheet written for this site, one font cut to the headings and figures.

## Slices

Each is a pull request that leaves `main` working.

| # | Slice | Proof |
| --- | --- | --- |
| 1 | Pages and `GET` API read the bundled archive; database, cache, scheduler and SQL go | saved answers equal, field by field |
| 2 | Hono, semantic CSS, smaller font, generator in the browser; React, TanStack and Tailwind go | saved pages equal, page lab, screenshots |
| 3 | Tools: TypeScript 7, oxlint, one fast test runner, one CI job, all updates | durations before and after |
| 4 | Polish, in order: break-ui, fix-layout-shift, mobile-native, review-animations, emil-design-eng | page lab after each |
| 5 | Remaining state machines modelled and checked; every past bug a property or removed by design | checker output, planted faults caught |
| 6 | Reviews, prune tests, docs, version, security gate, release | gate, CI, live checks |

## Risks

| Risk | Answer |
| --- | --- |
| A rewrite changes a number somewhere | All 3,190 pages and answers compared, not a sample |
| Someone uses the API | Its `GET` routes stay |
| Rows with pseudonyms outlive their retention | `/api/health` re-arms and reports the deletion alarm |
| Rollback | The class, its data and `IP_HASH_SECRET` stay bound, so 2.0.0 still runs |
| CAIXA starts answering again | New draws would still need a release; adding a refresh later is one function and one key |

## Needs Marcus

- `CMP-06`: what happened to the recovery copies outside Cloudflare, and who holds `IP_HASH_SECRET`.
  It blocks production, not the work.
- Whether to delete the remaining audit rows now instead of waiting for their retention.
