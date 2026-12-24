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
data/draws.jsonl ─> src/archive.ts ─> src/stats.ts ─> src/pages/*.tsx ─> HTML
   (one line per draw)    (parse once)     (pure)          (pure)       src/worker.ts
```

- **Archive.** One JSON line per draw, appended by a script that validates order, dates and numbers.
  New draws ship with a release, which is already the only way they reach production: CAIXA has
  refused the Worker since November.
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
- **HTTP.** Fixed HTML per build: a CSP made of hashes, one `ETag` per build answering `304`, and
  pages the browser may keep for the Back button. The `304` is decided after rendering, which takes
  about 1 ms: deciding it before would answer "unchanged" for addresses that do not exist.
- **Bytes.** One stylesheet written for this site, one font cut to the headings and figures. Styles
  and scripts travel inside the page, so a visit is one page and one font.
- **Social cards.** Each contest's picture is put together from one file of ready-drawn letters
  (`public/og-atlas.png`) instead of being built for every contest.

## Slices

Each is a pull request on top of the one before. They reach `main` together, after the last review,
because the site is one thing and half of it would not be worth releasing.

| Pull request | Slice | Proof |
| --- | --- | --- |
| #32 | Pages and `GET` API read the bundled archive; database, cache, scheduler, SQL, React, TanStack and Tailwind go; new tools (TypeScript 7, oxlint, Bun's test runner), one CI job, all updates; every past bug a property or removed by design | saved answers and pages equal, page lab, durations before and after, planted faults caught |
| #33 | State machines written down, checked and repaired | checker output, broken variants caught |
| #34 | Polish, in order: break-ui, fix-layout-shift, mobile-native, review-animations, emil-design-eng | site check after each |
| #35 | Chrome's and Vercel's guidelines | site check, model of the theme button |
| #36 | Reviews and what they found, tests pruned, docs, version | gate, CI, live checks |

## Ship line, reached or not

1. Reached: 6,455 saved answers compared with the final build.
2. Reached: about 1 ms a page, with no database on the way.
3. Reached: 48.7 to 15.4 KB, and no layout shift. First and largest paint come 35 to 42% sooner.
4. Reached: 27,148 to about 5,450 lines, tests included.
5. Reached: properties over random archives and budgets, and the generator used without a network.
6. Reached for the gate and CI. The second review refused the erasure tool; what it found is fixed and
   tested against the code of the old versions. A last reviewer, on another model, accepted the
   release and asked for the two limits of the search that `docs/DEPLOY.md` now states.

## Risks

| Risk | Answer |
| --- | --- |
| A rewrite changes a number somewhere | All 3,190 pages and answers compared, not a sample |
| Someone uses the API | Its `GET` routes stay |
| Rows with pseudonyms outlive their retention | `/api/health` re-arms and reports the deletion alarm |
| Rollback | The class, its data and `IP_HASH_SECRET` stay bound, so 2.0.0 still runs |
| The cleanup alarm is lost | `/api/health` plans it again, and every release asks it. A scheduled job for that alone was refused |
| CAIXA starts answering again | New draws would still need a release; adding a refresh later is one function and one key |

## Open for the owner

- Whether recovery copies still exist outside Cloudflare ([LGPD](../docs/LGPD-COMPLIANCE.md), T6).
- Whether to delete the remaining audit rows now instead of waiting for their retention.
