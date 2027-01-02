/**
 * The picture that messages and social networks show for a contest.
 *
 * `scripts/pictures.ts` draws the parts in a browser and saves them as one picture, the atlas:
 * the empty card, and below it a row for each size of lettering. A card is a copy of the empty
 * one with letters copied from those rows, so nothing here knows about fonts.
 *
 * Pictures have 16 shades, two points to a byte. All positions and widths are therefore even.
 */
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import type { Draw } from './archive';
import { date, dezena, senaPrize } from './format';

export const WIDTH = 1200;
export const HEIGHT = 630;
/** One byte before each row says how it is compressed; here always 0, not at all. */
const STRIDE = 1 + WIDTH / 2;

interface Lettering {
  /** Where its row starts in the atlas, and how tall it is. */
  y: number;
  height: number;
  /** Each letter or word with its width, in the order they stand in the row. */
  signs: Readonly<Record<string, number>>;
}

const digits = (width: number) => Object.fromEntries(Array.from('0123456789', (digit) => [digit, width]));

export const LETTERING = {
  contest: { y: 630, height: 104, signs: digits(44) },
  number: { y: 734, height: 90, signs: digits(42) },
  text: { y: 824, height: 60, signs: { ...digits(26), '/': 14, '.': 12, ',': 12, 'R$\u00a0': 62, Acumulou: 204 } },
} satisfies Record<string, Lettering>;

/** Where the parts that change go on the card. */
export const PLACES = {
  contest: { x: 488, y: 62 },
  date: { x: 72, y: 166 },
  prize: { x: 72, y: 512 },
  /** The first of the six discs, and the distance from one to the next. */
  disc: { x: 72, y: 262, size: 156, step: 180 },
};

export const ATLAS_HEIGHT = 884;

const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHUNK_IHDR = 0x49484452;
const CHUNK_PLTE = 0x504c5445;
const CHUNK_IDAT = 0x49444154;
const CHUNK_IEND = 0x49454e44;

interface Glyph {
  byteLeft: number;
  byteWidth: number;
  width: number;
}

interface GlyphFont {
  y: number;
  height: number;
  glyphs: Readonly<Record<string, Glyph>>;
}

function compileFont(lettering: Lettering): GlyphFont {
  const glyphs: Record<string, Glyph> = {};
  let left = 0;
  for (const [sign, width] of Object.entries(lettering.signs)) {
    glyphs[sign] = { byteLeft: left >> 1, byteWidth: width >> 1, width };
    left += width;
  }
  return { y: lettering.y, height: lettering.height, glyphs };
}

const FONTS = {
  contest: compileFont(LETTERING.contest),
  number: compileFont(LETTERING.number),
  text: compileFont(LETTERING.text),
};

const DISC_X_OFFSET = (PLACES.disc.size - 2 * LETTERING.number.signs['0']!) >> 1;
const DISC_Y = PLACES.disc.y + ((PLACES.disc.size - LETTERING.number.height) >> 1);

/** Rows of points as a PNG file, written into one output buffer with no intermediate copies. */
export function encodePng(rows: Uint8Array, width: number, palette: Uint8Array): Uint8Array<ArrayBuffer> {
  const idat = deflateSync(rows);
  const out = new Uint8Array(8 + (12 + 13) + (12 + palette.length) + (12 + idat.length) + 12);
  const view = new DataView(out.buffer);
  out.set(PNG_SIG, 0);
  let off = 8;

  const writeChunk = (type: number, dataLen: number, fillData: (pos: number) => void) => {
    view.setUint32(off, dataLen);
    view.setUint32(off + 4, type);
    fillData(off + 8);
    view.setUint32(off + 8 + dataLen, crc32(out.subarray(off + 4, off + 8 + dataLen)));
    off += 12 + dataLen;
  };

  writeChunk(CHUNK_IHDR, 13, (pos) => {
    view.setUint32(pos, width);
    view.setUint32(pos + 4, rows.length / (1 + width / 2));
    out[pos + 8] = 4; // four bits a point, each the number of a colour in the palette
    out[pos + 9] = 3;
  });
  writeChunk(CHUNK_PLTE, palette.length, (pos) => out.set(palette, pos));
  writeChunk(CHUNK_IDAT, idat.length, (pos) => out.set(idat, pos));
  writeChunk(CHUNK_IEND, 0, () => {});
  return out;
}

/** `encodePng` always writes the palette and the rows at the same place. */
const PALETTE = { start: 41, end: 89 };
const ROWS = { start: 101, end: -16 };

export function contestCard(atlas: Uint8Array, { contestNumber, drawDate, numbers, sena }: Draw): Uint8Array<ArrayBuffer> {
  const picture = inflateSync(atlas.subarray(ROWS.start, ROWS.end));

  const write = (signs: readonly string[], font: GlyphFont, startX: number, startY: number) => {
    let x = startX;
    for (let i = 0; i < signs.length; i++) {
      const glyph = font.glyphs[signs[i]!]!;
      let src = font.y * STRIDE + 1 + glyph.byteLeft;
      let dst = startY * STRIDE + 1 + (x >> 1);
      const bytes = glyph.byteWidth;
      for (let row = 0; row < font.height; row++) {
        picture.copyWithin(dst, src, src + bytes);
        src += STRIDE;
        dst += STRIDE;
      }
      x += glyph.width;
    }
  };

  write(String(contestNumber).split(''), FONTS.contest, PLACES.contest.x, PLACES.contest.y);
  write(date(drawDate).split(''), FONTS.text, PLACES.date.x, PLACES.date.y);
  const prize = senaPrize({ sena });
  write(prize.startsWith('R$') ? ['R$\u00a0', ...prize.slice(3).split('')] : [prize], FONTS.text, PLACES.prize.x, PLACES.prize.y);
  for (let index = 0; index < numbers.length; index++) {
    write(dezena(numbers[index]!).split(''), FONTS.number, PLACES.disc.x + index * PLACES.disc.step + DISC_X_OFFSET, DISC_Y);
  }

  return encodePng(picture.subarray(0, HEIGHT * STRIDE), WIDTH, atlas.subarray(PALETTE.start, PALETTE.end));
}
