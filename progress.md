# Progress: release 3.0.0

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
