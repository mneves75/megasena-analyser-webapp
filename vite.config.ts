import { cloudflare } from '@cloudflare/vite-plugin';
import { build, defineConfig, type Plugin } from 'vite';

/** `import code from './site.ts?script'` gives that browser script as text, bundled and minified. */
const script: Plugin = {
  name: 'script',
  enforce: 'pre',
  async load(id) {
    if (!id.endsWith('?script')) return null;
    const result = await build({
      configFile: false,
      logLevel: 'silent',
      build: { write: false, rolldownOptions: { input: id.replace('?script', ''), output: { format: 'iife' } } },
    });
    if (!('output' in result)) throw new Error(`${id} did not build`);
    const [chunk] = result.output;
    for (const file of chunk.moduleIds) this.addWatchFile(file);
    return `export default ${JSON.stringify(chunk.code.trim())}`;
  },
};

export default defineConfig({
  plugins: [script, cloudflare()],
  // The styles use what browsers have today. Rewritten for older ones, `light-dark()` would ignore
  // the theme button; the CSS target needs saying because the Cloudflare plugin sets one for the Worker.
  build: { target: 'esnext', cssTarget: 'esnext', cssMinify: true },
});
