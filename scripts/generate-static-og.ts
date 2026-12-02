import { renderBrandIconPng, renderDefaultOgPng } from '../lib/og/contest-png';

await Promise.all([
  renderDefaultOgPng().then(png => Bun.write(new URL('../public/og-default.png', import.meta.url), png)),
  renderBrandIconPng(32).then(png => Bun.write(new URL('../public/icon.png', import.meta.url), png)),
  renderBrandIconPng(180).then(png => Bun.write(new URL('../public/apple-icon.png', import.meta.url), png)),
]);
