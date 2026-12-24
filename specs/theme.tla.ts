/**
 * Two tabs of the site and the choice of colours the browser keeps for them. When a tab changes what
 * is kept, the browser tells the other one, and the message may take its time.
 */
import { follow, toggle } from '../src/client/theme.ts';

type Tab = 'one' | 'two';

let kept: string | null = null;
let shown = { one: { colorScheme: '' }, two: { colorScheme: '' } };
let messages = { one: 0, two: 0 };
let systemIsDark = false;
let pressedInVain = false;
let pinnedForNothing = false;

const host = (tab: Tab) => ({
  localStorage: {
    getItem: () => kept,
    setItem: (_key: string, value: string) => {
      if (kept !== value) messages[tab === 'one' ? 'two' : 'one']++;
      kept = value;
    },
    removeItem: () => {
      if (kept !== null) messages[tab === 'one' ? 'two' : 'one']++;
      kept = null;
    },
  },
  matchMedia: () => ({ matches: systemIsDark }),
});

const seen = (tab: Tab) => shown[tab].colorScheme || (systemIsDark ? 'dark' : 'light');

export const press = (tab: Tab) => {
  if (messages.one === 2 || messages.two === 2) return;
  const before = seen(tab);
  toggle(shown[tab], host(tab));
  pressedInVain = seen(tab) === before;
  pinnedForNothing = kept === (systemIsDark ? 'dark' : 'light');
};

export const receive = (tab: Tab) => {
  if (messages[tab] === 0) return;
  messages[tab]--;
  follow(shown[tab], host(tab));
};

export const openPage = (tab: Tab) => {
  messages[tab] = 0;
  follow(shown[tab], host(tab));
};

export const systemChanges = () => {
  systemIsDark = !systemIsDark;
};

export const everyPressIsSeen = () => !pressedInVain;

/** Keeping the system's own colours would hide its next change, and no press could undo that. */
export const aPressBackToTheSystemKeepsNothing = () => !pinnedForNothing;

export const tabsAgreeOnceEveryMessageArrived = () =>
  messages.one + messages.two > 0 || (shown.one.colorScheme === (kept ?? '') && shown.two.colorScheme === (kept ?? ''));
