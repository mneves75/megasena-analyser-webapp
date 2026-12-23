/** What every page does in the browser: change the colours and put the phone menu away. */
import { THEME_KEY } from './theme';

const { style } = document.documentElement;
const menu = document.querySelector<HTMLElement>('#menu')!;

document.querySelector('#theme')!.addEventListener('click', () => {
  const dark = style.colorScheme ? style.colorScheme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
  style.colorScheme = dark ? 'light' : 'dark';
  try {
    localStorage.setItem(THEME_KEY, style.colorScheme);
  } catch {
    // Storage is turned off: the choice lasts as long as the page.
  }
});

// Another tab changed the colours, or cleared the storage.
window.addEventListener('storage', ({ key, newValue }) => {
  if (key === THEME_KEY || key === null) style.colorScheme = newValue ?? '';
});

// Tab leaves the phone menu: it must not stay open over what now has the focus.
menu.addEventListener('focusout', ({ relatedTarget }) => {
  if (relatedTarget instanceof Element && !menu.contains(relatedTarget) && !relatedTarget.matches('[popovertarget]')) menu.hidePopover();
});
