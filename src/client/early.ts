/** Runs before the page is drawn, so the colours the visitor chose are there from the first frame. */
import { follow } from './theme';

follow(document.documentElement.style, window);
