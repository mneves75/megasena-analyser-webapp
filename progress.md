# Progress: release 2.1.0

Plan: [`plans/008-release-2.1.0.md`](plans/008-release-2.1.0.md). Checks: [`tests.json`](tests.json).

## Compressed bytes of a first visit (`bun run perf:pages`)

| Page | 2.0.1 | 2.1.0 |
| --- | --- | --- |
| Every page but the generator | 242 to 261 KB | 39 to 48 KB |
| Generator, the only page with React | 244 KB | 112 KB |

## Layout shifts: what moved, why, and what changed

Every page was opened at 390 and 1440 px on a slow connection without cache, and every
control on it was used.

1. **Text on load, every page (up to 0.140).** The font was a separate 90 KB file and arrived
   after the text was drawn. It is now 24 KB, inside the stylesheet the first paint already
   waits for, and its decoding starts before the first layout. It can still finish a frame late (1 of 360
   loads on macOS), so `font-display: optional` forbids a late swap. The site's font was drawn
   in every load measured.
2. **Opening the phone menu (0.341).** It pushed the page down. It is now a native popover over it.
3. **"Copiar modelo" to "Modelo copiado".** The button changed width. Both labels share one cell.
4. **Table columns, up to 92 px, now and then.** The browser sized columns from the rows that had
   arrived. Every table now declares the share of each column, and cells align to the top.
5. **Chart labels.** Each label took an equal part of the labels present so far. There is now one
   track per column from the start.
6. **Figures beside their terms (7 px).** The term sat on a baseline that only existed once the
   figure arrived. Fixed padding puts it there from the start.
7. **Header links and the theme button.** They were placed relative to buttons that arrive last.
   The links are anchored on the left and the button slots are reserved.
8. **Footer on short pages (up to 410 px).** It was glued to the bottom of the screen and climbed
   as it filled in. The content now has the minimum height instead.
9. **First button of the home page on phones.** It filled the row until the second arrived.
10. **Privacy notice, logo, arrows and headings (7 of 360 loads on Linux).** The notice's text
   rewrapped when its button arrived, the site's name slid while the logo's dots arrived, and
   headings rebalanced. The button has its own column, the dots a fixed size, the arrows of
   disclosures come first at the far edge, and headings break lines as they come. The lab had
   missed this: it cut each page after dismissing the notice.
11. **Kept on purpose:** opening a disclosure and dismissing the storage notice move what follows.

The lab also opens every page at 320 px with each letter half a pixel wider, to leave room for how other systems
draw text, and fails if a table value is cut.

Items 4 to 10 depend on where a network packet ends, so they showed only sometimes. The page lab
now cuts each page after its elements, in up to 300 places, and inside headings, and compares every piece with the
finished page.

## Decisions

- **UI SDK was reviewed and not added.** The site has one React island with one kind of composite
  control, the radio groups, and native radio buttons do that job with no code.
- **CSS scroll-spy** only works in Chromium; the small observer stays.
- **404 pages say `index, follow`.** The 404 status already keeps them out of search.
- **TypeScript 7 waits** for `typescript-eslint` to support it.

## Open

- CAIXA answers the Worker with HTTP 403. New draws reach production only with a release
  ([`docs/DEPLOY.md`](docs/DEPLOY.md)).
- The privacy page still declares backups on a recovery VPS. Nothing in this repository uses one.
- Half of the code was the target; 36% is gone. What is left is used.
- Erasing a visitor's records was run with real requests on the real Durable Object engine. Sending
  that batch through Cloudflare's API needs an account token and has not been tried.
