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

function chunk(name: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(name), data]);
  const size = Buffer.alloc(4);
  const check = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, check]);
}

/** Rows of points as a PNG file. */
export function encodePng(rows: Uint8Array, width: number, palette: Uint8Array): Uint8Array<ArrayBuffer> {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(rows.length / (1 + width / 2), 4);
  header.set([4, 3], 8); // four bits a point, each the number of a colour in the palette
  return new Uint8Array(Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header), chunk('PLTE', palette), chunk('IDAT', deflateSync(rows)), chunk('IEND', new Uint8Array()),
  ]));
}

/** `encodePng` always writes the palette and the rows at the same place. */
const PALETTE = { start: 41, end: 89 };
const ROWS = { start: 101, end: -16 };

export function contestCard(atlas: Uint8Array, { contestNumber, drawDate, numbers, sena }: Draw): Uint8Array<ArrayBuffer> {
  const picture = inflateSync(atlas.subarray(ROWS.start, ROWS.end));

  const write = (signs: readonly string[], lettering: Lettering, place: { x: number; y: number }) => {
    let { x } = place;
    for (const sign of signs) {
      const names = Object.keys(lettering.signs);
      const left = names.slice(0, names.indexOf(sign)).reduce((sum, name) => sum + lettering.signs[name]!, 0);
      const width = lettering.signs[sign]!;
      for (let row = 0; row < lettering.height; row++) {
        const from = (lettering.y + row) * STRIDE + 1 + left / 2;
        picture.copy(picture, (place.y + row) * STRIDE + 1 + x / 2, from, from + width / 2);
      }
      x += width;
    }
  };

  write(String(contestNumber).split(''), LETTERING.contest, PLACES.contest);
  write(date(drawDate).split(''), LETTERING.text, PLACES.date);
  const prize = senaPrize({ sena });
  write(prize.startsWith('R$') ? ['R$\u00a0', ...prize.slice(3).split('')] : [prize], LETTERING.text, PLACES.prize);
  numbers.forEach((number, index) => write(dezena(number).split(''), LETTERING.number, {
    x: PLACES.disc.x + index * PLACES.disc.step + (PLACES.disc.size - 2 * LETTERING.number.signs['0']!) / 2,
    y: PLACES.disc.y + (PLACES.disc.size - LETTERING.number.height) / 2,
  }));

  return encodePng(picture.subarray(0, HEIGHT * STRIDE), WIDTH, atlas.subarray(PALETTE.start, PALETTE.end));
}
