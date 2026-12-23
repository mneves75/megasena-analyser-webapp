# Progress: release 2.1.0

Plan: [`plans/008-release-2.1.0.md`](plans/008-release-2.1.0.md).

- Step 1 done. The pinned pnpm was a withdrawn release, so clean clones could not install.
- Fixed: a secret scan killed by a signal exited 0 and passed.
- Steps 3 to 5 done. Compressed bytes of a first visit, measured by `bun run perf:pages`:

  | Page | Before | Now |
  | --- | --- | --- |
  | Every page but the generator | 242 to 261 KB | 39 to 53 KB |
  | Generator | about 255 KB | 110 KB |

- Production still runs 2.0.0; 2.0.1 was merged but never deployed.

## Layout shifts: what moved, why, and what changed

1. **Text on load, every page (up to 0.140).** The font was a separate 90 KB file and arrived
   after the text was drawn. It is now 24 KB, inside the stylesheet the first paint already
   waits for, and its decoding starts before the first layout.
2. **Opening the phone menu (0.341).** It pushed the page down. It is now a native popover over it.
3. **"Copiar modelo" to "Modelo copiado".** The button changed width. Both labels share one cell.
4. **Kept on purpose:** opening a disclosure and dismissing the storage notice move what follows.
