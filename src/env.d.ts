/** What the build turns into text. */

declare module '*?raw' {
  const text: string;
  export default text;
}

declare module '*?inline' {
  const css: string;
  export default css;
}

/** A browser script, bundled and minified (see `vite.config.ts`). */
declare module '*?script' {
  const code: string;
  export default code;
}
