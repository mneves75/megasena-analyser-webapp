import {
  PRIVACY_ACK_KEY,
  PRIVACY_ACK_VERSION,
  THEME_COLOR,
  THEME_STORAGE_KEY,
} from '@/lib/client-storage';

/**
 * Blocking script, first in `<body>`, that applies saved preferences before the
 * first paint: the `dark`/`light` class (saved choice, else the system's), and
 * `data-privacy-ack="1"` for a visitor who already read the storage notice, so
 * CSS hides that band before it is ever drawn. It also starts decoding the font
 * embedded in the stylesheet, which otherwise begins at the first layout and
 * finishes one frame too late. It only reads storage; the
 * controls in `src/lib/site-controls.ts` write it. The text is fixed, so
 * inlining it is safe; the `theme-init` marker is asserted by
 * `tests/routes/site.test.ts`.
 */
export function ThemeScript({ nonce }: { nonce?: string | null | undefined }): React.JSX.Element {
  const js =
    `/*theme-init*/(function(){` +
    // Blocked storage throws; the page then follows the system.
    `function g(k){try{return localStorage.getItem(k)}catch(e){return null}}` +
    `var s=g(${JSON.stringify(THEME_STORAGE_KEY)});` +
    `var t=(s==='light'||s==='dark')?s:(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');` +
    `var e=document.documentElement;e.classList.remove('light','dark');e.classList.add(t);` +
    // A saved theme that differs from the system's also colours the browser's bars.
    `if(t===s){document.querySelectorAll('meta[name=theme-color]').forEach(function(m){m.content=${JSON.stringify(THEME_COLOR)}[t]});}` +
    `if(g(${JSON.stringify(PRIVACY_ACK_KEY)})===${JSON.stringify(PRIVACY_ACK_VERSION)}){e.dataset.privacyAck='1';}` +
    `document.fonts?.load('1em Archivo');` +
    `})();`;

  return <script nonce={nonce ?? undefined} dangerouslySetInnerHTML={{ __html: js }} />;
}
