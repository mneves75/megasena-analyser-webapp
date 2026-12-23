/**
 * The two localStorage entries this site may write, shared by the pre-paint
 * script (`components/theme-script.tsx`) and the controls that write them
 * (`src/lib/site-controls.ts`). Both are described to the visitor in
 * `components/storage-disclosure.tsx` and `/privacy`.
 */
export const THEME_STORAGE_KEY = 'megasena-theme';
/** `--background` of each theme (`src/styles/globals.css`), for the browser's own bars. */
export const THEME_COLOR = { light: '#fafbfc', dark: '#0e1316' } as const;
/** Records that the visitor read the storage disclosure, by its version. */
export const PRIVACY_ACK_KEY = 'megasena-privacy-ack';
export const PRIVACY_ACK_VERSION = '2026-05-20';
