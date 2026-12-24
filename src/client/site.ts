/** What every page does in the browser: change the colours and put the phone menu away. */
import { follow, toggle } from './theme';

const { style } = document.documentElement;
const menu = document.querySelector<HTMLElement>('#menu')!;

document.querySelector('#theme')!.addEventListener('click', () => toggle(style, window));
// Another tab changed the colours. The message can be older than the last choice here, so what is kept counts and not what it says.
window.addEventListener('storage', () => follow(style, window));

// Tab leaves the phone menu: it must not stay open over what now has the focus.
menu.addEventListener('focusout', ({ relatedTarget }) => {
  if (relatedTarget instanceof Element && !menu.contains(relatedTarget) && !relatedTarget.matches('[popovertarget]')) menu.hidePopover();
});
// The browser can show this page again as it was left, and nobody comes back for the menu.
window.addEventListener('pagehide', () => menu.hidePopover());
// On a wide screen its links stand in the header. Left open, it would lie over the page and take every click.
window.matchMedia('(width >= 60rem)').addEventListener('change', () => menu.hidePopover());

// Safari on a phone shows `:active` only on pages that listen to touches (seen in iOS 27.2).
window.addEventListener('touchstart', () => {}, { passive: true });
