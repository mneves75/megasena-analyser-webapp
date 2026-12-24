/**
 * The colours of the site: `light`, `dark`, or nothing to follow the system. Each tab shows its own
 * value, and the browser keeps the last choice for the next page and the other tabs. The colours the
 * system has at that moment are never kept as a choice: that would hide its next change.
 * specs/theme.tla.ts checks this code with two tabs.
 */
const KEY = 'megasena-theme';

interface Host {
  localStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  matchMedia: (query: string) => { matches: boolean };
}
type Shown = Pick<CSSStyleDeclaration, 'colorScheme'>;

/** Shows the last choice, made in this tab or in another. */
export function follow(shown: Shown, host: Host): void {
  try {
    shown.colorScheme = host.localStorage.getItem(KEY) ?? '';
  } catch {
    // Storage is turned off: the page follows the system.
  }
}

/** Changes to the colours that are not on screen now. */
export function toggle(shown: Shown, host: Host): void {
  const system = host.matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';
  const next = (shown.colorScheme || system) === 'dark' ? 'light' : 'dark';
  shown.colorScheme = next === system ? '' : next;
  try {
    if (shown.colorScheme) host.localStorage.setItem(KEY, shown.colorScheme);
    else host.localStorage.removeItem(KEY);
  } catch {
    // Storage is turned off: the choice lasts as long as the page.
  }
}
