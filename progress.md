# Progress

## 3.1.2: root-cause & physics-limits hot-path overhaul

- **Generator (`src/generator.ts`, `src/client/generator.ts`):** replaced heap-allocating sparse DP and `Set`/`.filter()`/`shuffle` collision loops with reachable-cost multiples-only typed-array DP + exact closed-form size-6 completion (exhaustively verified across all 9,999 legal budgets `1..3333 × {9, 30, 60}`) and 30+30 Smi bitmasks + SWAR popcount + in-place partial Fisher-Yates + `Math.clz32` sorted decode; hoisted constant DOM queries in `src/client/generator.ts`.
- **Worker & API (`src/app.tsx`, `src/api.ts`, `src/archive.ts`, `src/stats.ts`, `src/text.ts`, `src/og.ts`, `src/format.ts`, `src/pages/{year,virada}.tsx`):**
  1. Short-circuited `304 Not Modified` after route/param validation with shared RFC 9110 `matchesTag` (eliminating wasted HTML/XML/JSON/PNG/ASSETS work on conditional revalidation, supporting `If-None-Match: *` and rejecting malformed prefix matches).
  2. Rewrote `trends` as a single chronological pass over `Uint32Array(61)`; rewrote `sitemapXml` without 3,203 `new URL()` parses; optimized `megaDaVirada`, `years`, `drawPage` (binary search), `numberSummaries`, `numberPage` (zero-alloc `longestGap` + `Uint32Array(61)` companions), `summary`, `patterns`, `pairs` (compact 60×60 upper triangle + O(1770) histogram top-50 cutoff), `parity`, `primes` (`Uint8Array` lookup table), `sumStats` (histogram percentiles & variance without `sums.toSorted()`), `streaks` (last-10 direct scan), `og.ts` (precompiled glyph offsets + single-buffer `encodePng`), and `format.ts` (`date`, `dezena`).
  3. Cross-model Round-1 review fixes: restored exact `pairs` expected-frequency operation order (preserving `3.835 -> 3.84` on `draws.slice(0, 104)` `[10, 60]`), promoted `Uint16Array(61)` counters to `Uint32Array(61)`, restored descending multiple-bet ordering (`sizes.reverse()`), and added empty-archive guards for `years([])` and `trends([], …)`.

| Interleaved A/B benchmark (median, same process) | Baseline (`222b0bf`) | `3.1.2` | Speedup |
| --- | --- | --- | --- |
| V8 `generateBets` `simple` R$ 1.200 Fibonacci (200 bets) | 89.683 ms (17.394 ms quiet) | 1.534 ms (0.232 ms quiet) | **58.5×** |
| V8 `generateBets` `mixed` R$ 100.000 hot | 13.088 ms | 0.394 ms | **33.2×** |
| V8 `generateBets` `optimized` R$ 20.000 Fibonacci | 8.709 ms | 0.431 ms | **20.2×** |
| V8 `generateBets` `simple` R$ 1.200 balanced (200 bets) | 16.092 ms | 0.817 ms | **19.7×** |
| V8 `generateBets` `optimized` R$ 20.000 balanced (MAX) | 11.628 ms | 0.842 ms | **13.8×** |
| Bun `trends(draws, 1..60, 'monthly')` | 33.182 ms | 2.169 ms | **15.3×** |
| Bun `GET /api/trends` (60 nums, monthly, 200) | 26.832 ms | 2.643 ms | **10.2×** |
| Bun `GET /sitemap.xml` (200) | 5.081 ms | 0.872 ms | **5.8×** |
| Bun `GET /concurso/3100/opengraph-image` (200, 15,748 B) | 4.987 ms | 2.660 ms | **1.9×** |
| Bun `GET /dashboard/statistics` (`304`) | 3.251 ms | 0.115 ms | **28.3×** |
| Bun `GET /sitemap.xml` (`304`) | 4.217 ms | 0.126 ms | **33.4×** |
| Bun `GET /concurso/3100/opengraph-image` (`304`) | 3.089 ms | 0.075 ms | **41.4×** |
| Bun `GET /api/trends` 60m (`304`) | 48.349 ms | 0.159 ms | **303.4×** |
| Cold stats (`parity` / `megaDaVirada` / `years` / `patterns` / `primes`) | 0.86 / 0.76 / 0.39 / 0.52 / 1.31 ms | 0.08 / 0.09 / 0.06 / 0.10 / 0.41 ms | **3.2×–10.8×** |
| Largest brotli pages (`/dashboard/generator`, `/dashboard/statistics`) | 9,233 B / 9,767 B | 9,845 B / 9,767 B | `<= 10,000 B` |

## 3.1.1: contest 3100, clipboard state machine, baseline fixes and hot paths

- **Archive updated:** `data/draws.txt` now runs through contest `3100` (Mega da Virada 2026, drawn `2027-01-01`), adding the 1-draw year `2027` (`tests/pages.ts` now includes the latest year dynamically).
- **Fixed:**
  1. Year page copy for 1-draw years (uses `senaOutcome(first)` instead of repeating `maior prêmio` / `dezenas que mais saíram`) and 0-rollover phrasing (`nenhum acumulou` instead of `0 acumularam`).
  2. Async clipboard race left open in 3.0.2: explicit generation-token state machine in `src/client/clipboard.ts` (separating `activeToken` from `generation` so displayed feedback still expires while a newer write is pending), wired into `src/client/generator.ts` (including `!button.isConnected` and VoiceOver `\u00a0` repeat deduplication), formally verified in `specs/clipboard.tla.ts` (negative controls catch both `neverShowsStaleCopiedAfterRegenerate` and `displayedFeedbackAlwaysExpiresOnItsTimer`).
  3. Cross-model Round-1 review fixes (F1–F3): `sumStats` preserves first-seen `mode` tie-breaking in archive order (guarded by differential property + 606-contest example) and `prizes` gained an equivalence property; `expireCopy` checks `activeToken` instead of `generation` (F2, verified with formal + deferred browser tests); `verify-live.ts` requires `/_glass/s.js` and `/glass-boot.js` on production and rejects them outside production (F3, verified with both negative controls in `tests/app.test.ts`).
  4. Baseline `test:site` Linux failures on `9b34cd6`: `.facts div` switched to `align-items: start` with `.facts dt { line-height: 1.625 }` (fixes 2 px `dt` shift under Liberation Sans), and `text-rendering: geometricPrecision` on `.bets .six` and `.facts dt + dd` (fixes FreeType hinting rounding digit `2` to `10 px` vs `11 px` in Archivo).
  5. `pnpm audit` baseline failure (4 high devDep CVEs in `ws@8.23.1`): fixed via `overrides: { ws: '>=8.23.4' }` in `pnpm-workspace.yaml` (0 vulnerabilities).
- **Dependencies:** updated `hono` (`5.0.6` -> `5.0.7`), `@cloudflare/workers-types` (`5.20261223.1` -> `5.20261229.1`), `oxlint` (`1.99.0` -> `1.100.0`), `tla` (`0.0.28` -> `0.0.37`). `hono@5.0.8` was intentionally left out because it was published 2.5h before release (blocked by `minimumReleaseAge: 1440` and not a security fix). `bun-version: 1.5.0` stayed in CI because `bun-v1.5.0` is the latest public `oven-sh/bun` tag.

| Benchmark (Bun, median) | Baseline (9b34cd6) | 3.1.1 |
| --- | --- | --- |
| `drawPage(3099)` uncached | 0.701 ms | 0.550 ms |
| `pairs(archive)` uncached | 2.144 ms | 2.016 ms |
| `sumStats(archive)` uncached | 2.344 ms | 0.602 ms |
| `prizes(archive)` side-by-side (warmed summary) | 1.756 ms | 0.502 ms |
| SSR `/dashboard/statistics` | 6.463 ms | 5.259 ms |
| Memory init / after 33–34 paths (`heapUsed`) | 1.54 / 4.16 MB | 1.54 / 4.23 MB |
| Largest page brotli (`/dashboard/statistics`) | 9,668 B | 9,768 B |

- **Left open:**
  - `Uint16Array.from(archive, fn)` hit a 23 ms slow path in Bun/JSC; replaced with an indexed `for` loop (`0.550 ms`).
  - `cccc` is not installed on this machine; complexity of changed functions was inspected manually.
  - Touch feel, tap highlight, and safe areas on a real phone hardware device were not tested.
  - Deterministic vs. LLM audit: no calculation here fits a non-deterministic LLM (every number is an exact count, prize, or combinatorial optimization).

## 3.0.2: what was measured, and what was left

| | 3.0.1 | 3.0.2 |
| --- | --- | --- |
| Memory of the Worker at its start | 4.60 MB | 2.66 MB |
| The same after 33 pages | 6.17 MB | 4.23 MB |
| Start and first page, in Node (median of 25, side by side) | 11.4 ms | 10.9 ms |
| Start and statistics page | 22.2 ms | 21.1 ms |
| Compressed bytes of the first page | 6,894 | 6,894 |
| Every check, on a desktop | not possible: the test browser drew no frames | 14 s |

There is no 100x left, nor half of the bytes. A page arrives in the time a static file of the same site
takes, and it fits in the first round trip. Half of a first visit would mean doing without the typeface.

The next two draws were rehearsed at their worst: a prize above a billion for one bet, 988,888 winning
bets in a tier, a prize shared by 222, and a year with one draw. That is how the prize that left its
table was found.

State that nobody had written down, with the steps that broke it:

1. *Fixed.* "Copiar todas" is pressed and says "Copiado". New bets are generated. The button still said
   "Copiado", over bets that were never copied.
2. *Left.* "Copiar todas" is pressed, the browser takes its time, new bets are generated, and then the
   browser answers. The button says "Copiado", which is true of the bets that were there. It lasts 2 s.

The daily cleanup of the old records runs in production: on 26 and 27 December `nextCleanupAt` had moved to the
next day, and the log had no failure.

Looked at and left: "Gerar outras apostas" gives the same bet again when the hottest or coldest numbers make
a single one, because there is only one such bet. A client that lists an encoding only to refuse it
(`br;q=0`) gets it anyway; no browser does that.

# Release 3.0.0

Plan: [`plans/009-site-from-its-own-archive.md`](plans/009-site-from-its-own-archive.md). Checks: [`tests.json`](tests.json).

## Before and after

First visits at 1.6 Mbps and 150 ms, no cache, 15 pages at 390 and 1440 px, both versions side by side.

| | 2.1.0 | 3.0.0 |
| --- | --- | --- |
| Compressed bytes of a first visit | 48.7 KB | 15.4 KB |
| The generator alone | 112.4 KB | 16.8 KB |
| Requests | 3 | 2 |
| First and largest paint | 721 ms | 451 ms |
| Layout shift | 0 | 0 |
| Lines of code, tests included | 27,148 | 5,450 |
| Direct dependencies | 42 | 15 |
| CI of a pull request | 80 to 100 s | 36 to 51 s |

"100x faster" is true of one thing only: an uncached page took 369 to 585 ms on the server and now
takes about 1 ms. A visitor sees the page about 1.6 times sooner, because most of that time is the line.

## Layout shifts: what moved, why, and what changed

Every page was opened on a slow connection without cache on a phone and a desktop, taken apart from its
end to see what a half-arrived page looks like, and used. What moved while version 3 was built:

1. **The generator's note (0.2161 on a phone).** The tool arrived above it. Its script now comes right after it.
2. **Header links (up to 491 px) and the menu button (32 px).** They have fixed places in a grid.
3. **Two-column blocks (up to 608 px).** They took the whole width until the second column came: `auto-fill`.
4. **Rankings.** They balanced their columns again with every row. They are read by rows now.
5. **Chart labels (up to 268 px).** Four or seven columns from the start, not as many as have arrived.
6. **A table's first heading (8 px).** The space goes before each column but the first.
7. **"Copiar todas" to "Copiado".** The button keeps its width.
8. **Large prizes and large text (up to 25 px past the screen).** The value goes below its label, and columns may shrink.
9. **"·" in headings.** It was missing from the display font and came in another width.
10. **The site's name in a wide system font.** It pushed the header past the screen. It may wrap.
11. **Small labels (1 to 3 px).** They moved until their number came. The line has its full height from the start.
12. **Whole pages (8 px)** where a scrollbar takes room. Its place is always kept.
13. **A heading cut by the end of a packet (0.0203).** Balanced lines depend on all the words, so a heading
    stays hidden, in its place, until something follows it.

Left on purpose: a paragraph may wrap again while it arrives, and opening a question moves what follows.

## Defects the reviews and checks found, fixed before release

- No doctype, so browsers laid pages out in quirks mode.
- The open phone menu lay over the page once the screen grew wide.
- The erasure tool missed records kept before 1.18, and those of IPv4 visitors a server saw in IPv6 form.
- Shares lying exactly between two figures were rounded down. The first would have shown at contest 3120.
- The balanced and Fibonacci strategies left out numbers they had room for.

## Decisions

- UI SDK, compression dictionaries, a page cache and six more ideas were measured and refused:
  [`plans/README.md`](plans/README.md).
- Nothing here would be better done by a language model: each figure is a count, and a wrong one would
  look as right as a right one. In the other direction, the rate limiter, the cache revisions, the refresh
  scheduler and the audit trail were rules with nothing left to guard, and went.

## Open

- CAIXA answers Cloudflare with HTTP 403, so new draws reach the site only with a release
  ([`docs/DEPLOY.md`](docs/DEPLOY.md)).
- Whether copies of old records exist outside Cloudflare ([`docs/LGPD-COMPLIANCE.md`](docs/LGPD-COMPLIANCE.md), T6).
- How the site feels under a thumb on a real phone was not tested.
