# 008: Release 2.1.0

Goal: every dependency current, half the bytes per first visit, no layout shift, state
machines checked by a model checker, less code, and a verified production release.

## Ship line

Release only when all of these hold. Anything else is reported as not reached.

- `bun run gate` is green locally and CI is green on the release commit.
- Every page works in a real browser at 390 px and 1440 px, with no console or CSP error.
- First-visit bytes are at most 50% of 2.0.1 on every page except the generator.
- Load and interaction CLS is 0 on every route on a slow, uncached connection.
- The security gate and one fresh-context review have no open blocker.

Targets are never met by deleting useful tests, lowering coverage or loosening a budget.

## Steps

| # | Step | Proof |
| --- | --- | --- |
| 1 | pnpm 12, advisories, compatible updates | gate, `pnpm audit` |
| 2 | Majors, one per commit; revert what does not pass | gate per commit |
| 3 | Baseline: bytes, requests, layout shifts, all routes, two widths | saved report |
| 4 | Serve pages without React; hydrate only the generator; one small script for menu, theme, storage notice, section nav and copy | same harness, before and after |
| 5 | Smaller font file, HTML and CSS | same harness, pixel check |
| 6 | Model-check the state machines with `everystate` and `tla`; fix each violation with a regression test | checker output, planted fault caught |
| 7 | break-ui, fix-layout-shift, mobile-native, review-animations, emil-design-eng, in that order | browser checks |
| 8 | Remove dead code; faster tests and CI | line count, durations |
| 9 | Review, prune tests, docs, version, security gate | review findings closed |
| 10 | Merge, tag, deploy, verify live version, staging off | live health check |

## Limits found so far

- TypeScript 7 is outside the range `typescript-eslint` supports (`<6.1.0`).
- `eslint-plugin-jsx-a11y` does not declare ESLint 10 support.
- Releases younger than 24 hours stay blocked by `minimumReleaseAge`.
