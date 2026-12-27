/**
 * Draws the site's pictures in a browser, with its own typeface and colours:
 *
 *   bun run scripts/pictures.ts
 *
 * Run it after changing the look or `src/og.ts`, look at the result, and commit `public/`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { ATLAS_HEIGHT, encodePng, HEIGHT, LETTERING, PLACES, WIDTH } from '../src/og';

const PETROL = [0x09, 0x60, 0x72] as const;
const SHADES = 16;
/** Every colour in these pictures lies on the way from petrol to white. */
const towardsWhite = (part: number) => PETROL.map((value) => Math.round(value + (255 - value) * part));
const palette = Uint8Array.from(Array.from({ length: SHADES }, (_, shade) => towardsWhite(shade / (SHADES - 1))).flat());

const styles = `
  @font-face { font-family: Archivo; src: url(data:font/woff2;base64,${readFileSync('public/fonts/archivo-1.woff2').toString('base64')}); }
  * { box-sizing: border-box; margin: 0; }
  body { background: rgb(${PETROL.join()}); color: #fff; font: 600 48px/60px Archivo; font-variant-numeric: tabular-nums; }
  div, span { position: absolute; white-space: pre; }
  span { text-align: center; }
  .contest { font-size: 84px; line-height: ${LETTERING.contest.height}px; }
  .number { font-size: 78px; line-height: ${LETTERING.number.height}px; color: rgb(${PETROL.join()}); background: #fff; }
  .soft { color: rgb(${towardsWhite(0.74).join()}); }
  .small { font-size: 38px; }
  .disc { border-radius: 50%; background: #fff; }
`;

const text = (words: string, x: number, y: number, name = '') => `<div class="${name}" style="left:${x}px;top:${y}px">${words}</div>`;
const disc = (size: number, x: number, y: number) => `<div class="disc" style="width:${size}px;height:${size}px;left:${x}px;top:${y}px"></div>`;
/** The site's mark: two rows of three discs. */
const mark = (size: number, step: number, x: number, y: number) =>
  Array.from({ length: 6 }, (_, index) => disc(size, x + (index % 3) * step, y + Math.floor(index / 3) * step)).join('');

const row = ([name, { y, height, signs }]: [string, (typeof LETTERING)[keyof typeof LETTERING]]) => {
  let right = 0;
  const letters = Object.entries(signs).map(([sign, width]) => {
    right += width;
    return `<span style="left:${right - width}px;width:${width}px">${sign}</span>`;
  });
  return `<div class="${name}" style="top:${y}px;width:${WIDTH}px;height:${height}px">${letters.join('')}</div>`;
};

const atlas = [
  text('Mega-Sena', PLACES.date.x, PLACES.contest.y, 'contest'),
  ...Array.from({ length: 6 }, (_, index) => disc(PLACES.disc.size, PLACES.disc.x + index * PLACES.disc.step, PLACES.disc.y)),
  text('Prêmio por aposta', PLACES.prize.x, PLACES.prize.y - 52, 'soft small'),
  text('megasena-analyzer.com.br', 698, PLACES.prize.y, 'soft small'),
  ...Object.entries(LETTERING).map(row),
].join('');
const shared = mark(76, 116, 72, 150)
  + text('Mega-Sena Analyzer', 72, 400, 'contest')
  + text('Resultados, estatísticas e gerador de apostas', 72, 500, 'soft');

const browser = await chromium.launch({ channel: 'chrome' });

async function draw(name: string, html: string, width: number, height: number): Promise<void> {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<style>${styles}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  const screenshot = (await page.screenshot()).toString('base64');
  const reds = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    canvas.drawImage(bitmap, 0, 0);
    return Array.from(canvas.getImageData(0, 0, bitmap.width, bitmap.height).data).filter((_, index) => index % 4 === 0);
  }, screenshot);

  const shades = reds.map((red) => Math.round(((red - PETROL[0]) / (255 - PETROL[0])) * (SHADES - 1)));
  const stride = 1 + width / 2;
  const rows = Uint8Array.from({ length: height * stride }, (_, index) => {
    const column = index % stride;
    if (column === 0) return 0;
    const left = Math.floor(index / stride) * width + (column - 1) * 2;
    return shades[left]! * SHADES + shades[left + 1]!;
  });
  const file = encodePng(rows, width, palette);
  writeFileSync(`public/${name}.png`, file);
  console.log(`public/${name}.png: ${file.length} bytes`);
}

await Promise.all([
  draw('og-atlas', atlas, WIDTH, ATLAS_HEIGHT),
  draw('og-default', shared, WIDTH, HEIGHT),
  draw('icon', mark(8, 10, 2, 7), 32, 32),
  draw('apple-icon', mark(38, 50, 21, 46), 180, 180),
]);
await browser.close();
