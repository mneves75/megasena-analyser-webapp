# Mega-Sena Analyzer: agent guide

The one contract for agents: `CLAUDE.md` imports it, and Codex and Cursor read it directly. What the site does and its commands are in [`README.md`](README.md), its looks in [`DESIGN.md`](DESIGN.md), releases in [`docs/DEPLOY.md`](docs/DEPLOY.md), personal data in [`docs/LGPD-COMPLIANCE.md`](docs/LGPD-COMPLIANCE.md), what was considered and refused in [`plans/README.md`](plans/README.md).

**This repository is public.** Never commit secrets, tokens, SSH details, local paths, personal contacts, account/zone/namespace/deployment IDs, `workers.dev` URLs, nameservers, billing or infrastructure inventories, or private telemetry counts. Operational evidence stays in ignored storage (`.scratch/`, `docs/handoffs/`); examples use `user@server` and `example.com`.

Text for visitors is **pt-BR**, plain, and never suggests that a draw can be predicted.

## How it works

One Cloudflare Worker answers every address from the archive bundled with it:

```text
data/draws.txt → src/archive.ts → src/stats.ts → src/pages/*.tsx, src/api.ts → src/app.tsx → src/worker.ts
```

Pages and API answers are pure functions of the draws, computed when asked for in about a millisecond. That is why there is no database, cache, session or scheduler on this path. A new fact is a function in `stats.ts` or `archive.ts`; a new page is a function in `src/pages/` and a line in `app.tsx`.

## What must stay true

- **Archive.** Contest N is line N of `data/draws.txt`. Lines are only added, at the end, by `bun run draws:pull`, which refuses an incomplete answer from CAIXA. CAIXA returns HTTP 403 to Cloudflare Worker IPs, so `bun run draws:pull` currently updates the archive locally before release unless another fetch route is configured.
- **Figures.** Dates, money, counts and plurals go through `src/format.ts`, which also keeps a number and its noun on one line. Pages with figures carry `<Note />` (nothing here predicts anything) and `<Source />`.
- **Nothing moves.** Not while a page arrives, not when its font does, not after a click. Whatever comes later has its place from the start: `auto-fill` and not `auto-fit`, fixed shares for table columns, a button that keeps its width while it answers. A heading stays hidden until something follows it, because its lines depend on all its words, so never make one the last thing in its parent. `tests/site/check.ts` cuts every page into pieces and measures it.
- **One answer per page.** Styles and scripts travel inside the HTML; the font is the only other file a page needs. In production two deferred scripts come after it, `/_glass/s.js` and `/glass-boot.js`, and the page works without them. Browser code lives in `src/client/` and nowhere else: a handler or hook in a page component does nothing. The check allows 10,000 compressed bytes a page.
- **Policy.** The Content-Security-Policy lists the hash of each inline script and style, `'self'` lets the two audience scripts load and report to `/_glass`, and Trusted Types refuse every string that would become script. No `style=`, no `innerHTML`, nothing from another host.
- **`no-transform`** in `Cache-Control` keeps Cloudflare from adding its own scripts to the pages. It also turns off its compression, so `compress` in `app.tsx` names the encoding itself.
- **Privacy.** The site does not record who visits it. It counts page views, Web Vitals and JavaScript errors with Dataflare (`src/client/analytics.ts`), only on the production hosts and without cookies, storage, clicks, replay, query strings or any id of a visitor. A failure is logged with the page's address and nothing about the visitor, and the generator's budget never leaves the browser. Changing either needs the owner's decision, and `src/pages/privacy.tsx` and `docs/LGPD-COMPLIANCE.md` in the same change.
- **Old records.** Versions 1 and 2 left request records in the Durable Object `MegaSenaData`. `src/retention.ts` deletes them on their published dates. The class, its name, its storage and `IP_HASH_SECRET` stay until `/api/health` answers `"nextCleanupAt": null`; removing one earlier would delete the records early or make a person's records impossible to find. No other address touches the object.
- **State machines.** `specs/theme.tla.ts` runs `src/client/theme.ts`, `specs/clipboard.tla.ts` runs `src/client/clipboard.ts`, and `specs/retention.tla` describes `src/retention.ts`. Change the model with the code.
- **Dates of change.** `lastmod` in the sitemap is the day a page last changed: a contest or year changes when the next draw arrives, and then never again.

## Working here

- `pnpm` installs (never `npm`, `yarn` or `bun install`), Bun runs. A version less than a day old is refused (`pnpm-workspace.yaml`); that is on purpose.
- Colours only through the variables at the top of `src/styles.css`. A new character in a heading goes into `scripts/font.py` first.
- Prefer deleting. No compatibility layers, options nobody uses, or wrappers around one call. Comments say what the code cannot.
- A bug starts with a failing check. Unit tests are for code that can be wrong in a way that reading does not show (`cccc` above 5, or a regular expression), written as properties over random archives (`tests/arbitrary.ts`). Everything a visitor can see or do is checked in the built site (`tests/site/check.ts`).

**Done** means `bun run gate` passes; it is also all that CI runs. After a visible change, look at the page too, at 390 and 1440 px, light and dark.
