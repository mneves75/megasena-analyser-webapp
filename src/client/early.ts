/** Runs before the page is drawn, so the colours the visitor chose are there from the first frame. */
import { THEME_KEY } from './theme';

try {
  document.documentElement.style.colorScheme = localStorage.getItem(THEME_KEY) ?? '';
} catch {
  // Storage is turned off: the page follows the system.
}
