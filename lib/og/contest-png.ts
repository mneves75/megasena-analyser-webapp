import { dezena, formatBrl, formatDrawDatePtBr } from '../format';

export const CONTEST_OG_CACHE_CONTROL = 'public, max-age=86400, s-maxage=604800, immutable';

export interface ContestOgInput {
  contestNumber: number;
  drawDate: string;
  numbers: readonly number[];
  prizeSena: number | null;
  accumulated: boolean;
  isMegaDaVirada?: boolean;
}

const WIDTH = 1200;
const HEIGHT = 630;
const PNG_SIGNATURE = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const NOTICE = 'Jogos oficiais têm sorteio aleatório — sem previsão garantida';
const textEncoder = new TextEncoder();

const littleEndian = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;
function rgba(rgb: number): number {
  const red = rgb >>> 16;
  const green = (rgb >>> 8) & 255;
  const blue = rgb & 255;
  return littleEndian
    ? (255 << 24) | (blue << 16) | (green << 8) | red
    : (rgb << 8) | 255;
}

const PETROL = rgba(0x044d3c);
const EMERALD = rgba(0x00a86b);
const PALE_GREEN = rgba(0xb6f5d7);
const WHITE = rgba(0xffffff);

// Five bits per row, one glyph per character. Accent marks use two extra rows.
const GLYPHS: Readonly<Record<string, readonly number[]>> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 18, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 25, 21, 19, 19, 17],
  O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  a: [0, 0, 14, 1, 15, 17, 15], b: [16, 16, 22, 25, 17, 17, 30],
  c: [0, 0, 14, 17, 16, 17, 14], d: [1, 1, 13, 19, 17, 17, 15],
  e: [0, 0, 14, 17, 31, 16, 14], f: [6, 9, 8, 28, 8, 8, 8],
  g: [0, 0, 15, 17, 17, 15, 1, 14], h: [16, 16, 22, 25, 17, 17, 17],
  i: [4, 0, 12, 4, 4, 4, 14], j: [2, 0, 6, 2, 2, 18, 12],
  k: [16, 16, 18, 20, 24, 20, 18], l: [12, 4, 4, 4, 4, 4, 14],
  m: [0, 0, 26, 21, 21, 21, 21], n: [0, 0, 22, 25, 17, 17, 17],
  o: [0, 0, 14, 17, 17, 17, 14], p: [0, 0, 30, 17, 17, 30, 16, 16],
  q: [0, 0, 15, 17, 17, 15, 1, 1], r: [0, 0, 22, 25, 16, 16, 16],
  s: [0, 0, 15, 16, 14, 1, 30], t: [8, 8, 28, 8, 8, 9, 6],
  u: [0, 0, 17, 17, 17, 19, 13], v: [0, 0, 17, 17, 17, 10, 4],
  w: [0, 0, 17, 17, 21, 21, 10], x: [0, 0, 17, 10, 4, 10, 17],
  y: [0, 0, 17, 17, 17, 15, 1, 14], z: [0, 0, 31, 2, 4, 8, 31],
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 2, 4, 8, 31], '3': [30, 1, 1, 14, 1, 1, 30],
  '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 16, 30, 1, 1, 30],
  '6': [14, 16, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 1, 14],
  '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 0, 12, 4, 8],
  '-': [0, 0, 0, 14, 0, 0, 0], '—': [0, 0, 0, 31, 0, 0, 0],
  '•': [0, 0, 0, 12, 12, 0, 0], '/': [1, 1, 2, 4, 8, 16, 16],
  '$': [4, 15, 20, 14, 5, 30, 4],
};

const MARKS: Readonly<Record<string, readonly number[]>> = {
  '\u0301': [2, 4], // acute
  '\u0302': [4, 10], // circumflex
  '\u0303': [9, 22], // tilde
  '\u0327': [4, 8], // cedilla
};

class Raster {
  private readonly pixels: Uint32Array<ArrayBuffer>;
  private readonly rowChanges: Uint8Array;

  constructor(readonly width: number, readonly height: number, background: number) {
    this.pixels = new Uint32Array(width * height).fill(background);
    this.rowChanges = new Uint8Array(height);
    this.rowChanges[0] = 1;
  }

  rect(x: number, y: number, width: number, height: number, color: number): void {
    this.rowChanges[y] = 1;
    this.rowChanges[y + height] = 1;
    for (let row = y; row < y + height; row++) {
      const start = row * this.width + x;
      this.pixels.fill(color, start, start + width);
    }
  }

  circle(x: number, y: number, radius: number, color: number): void {
    let start = -radius;
    let halfWidth = 0;
    for (let dy = start + 1; dy <= radius; dy++) {
      const nextWidth = Math.floor(Math.sqrt(radius * radius - dy * dy));
      if (nextWidth === halfWidth) continue;
      this.rect(x - halfWidth, y + start, 2 * halfWidth + 1, dy - start, color);
      start = dy;
      halfWidth = nextWidth;
    }
    this.rect(x - halfWidth, y + start, 2 * halfWidth + 1, radius + 1 - start, color);
  }

  text(value: string, x: number, y: number, scale: number, color: number): void {
    for (const char of value) {
      const [base, accent] = char.normalize('NFD');
      const glyph = GLYPHS[base ?? ''];
      if (glyph) this.glyph(glyph, x, y, scale, color);
      const mark = MARKS[accent ?? ''];
      if (mark) this.glyph(mark, x, y + (accent === '\u0327' ? 7 : -2) * scale, scale, color);
      x += 6 * scale;
    }
  }

  centered(value: string, x: number, y: number, scale: number, color: number): void {
    this.text(value, x - Math.floor((value.length * 6 - 1) * scale / 2), y, scale, color);
  }

  private glyph(rows: readonly number[], x: number, y: number, scale: number, color: number): void {
    for (const [row, bits] of rows.entries()) {
      for (let col = 0; col < 5; col++) {
        if (bits & (16 >> col)) this.rect(x + col * scale, y + row * scale, scale, scale, color);
      }
    }
  }

  async png(): Promise<Uint8Array<ArrayBuffer>> {
    const stride = this.width * 4;
    const rows = new Uint8Array((stride + 1) * this.height);
    const bytes = new Uint8Array(this.pixels.buffer);
    for (let y = 0; y < this.height; y++) {
      const offset = y * (stride + 1);
      if (this.rowChanges[y]) {
        // Sub filter: solid horizontal runs become zeros as well. Most pixels
        // match their left neighbor, so write only color transitions.
        rows[offset] = 1;
        const start = y * this.width;
        rows.set(bytes.subarray(start * 4, start * 4 + 4), offset + 1);
        let previous = this.pixels[start];
        for (let x = 1; x < this.width; x++) {
          const current = this.pixels[start + x];
          if (current === previous) continue;
          const source = (start + x) * 4;
          const target = offset + 1 + x * 4;
          for (let channel = 0; channel < 4; channel++) {
            rows[target + channel] = bytes[source + channel]! - bytes[source + channel - 4]!;
          }
          previous = current;
        }
      } else {
        // Within the same vertical run every byte matches the pixel above.
        // PNG's Up filter encodes the row as zeros without another pixel copy.
        rows[offset] = 2;
      }
    }

    const header = new Uint8Array(13);
    const view = new DataView(header.buffer);
    view.setUint32(0, this.width);
    view.setUint32(4, this.height);
    header[8] = 8; // 8 bits per channel
    header[9] = 6; // RGBA

    // PNG IDAT needs RFC 1950 zlib framing, including Adler-32.
    const { readable, writable } = new CompressionStream('deflate');
    const writer = writable.getWriter();
    const [compressed] = await Promise.all([
      new Response(readable).arrayBuffer(),
      writer.write(rows).then(() => writer.close()),
    ]);
    const chunks = [PNG_SIGNATURE, chunk('IHDR', header), chunk('IDAT', new Uint8Array(compressed)), chunk('IEND', new Uint8Array())];
    const result = new Uint8Array(chunks.reduce((size, part) => size + part.length, 0));
    let offset = 0;
    for (const part of chunks) {
      result.set(part, offset);
      offset += part.length;
    }
    return result;
  }
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  for (let bit = 0; bit < 8; bit++) byte = (byte >>> 1) ^ (byte & 1 ? 0xedb88320 : 0);
  return byte;
});

function chunk(type: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(payload.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, payload.length);
  out.set(textEncoder.encode(type), 4);
  out.set(payload, 8);
  let crc = 0xffffffff;
  for (let index = 4; index < out.length - 4; index++) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ out[index]!) & 255]!;
  }
  view.setUint32(out.length - 4, (crc ^ 0xffffffff) >>> 0);
  return out;
}

function card(title: string, subtitle: string): Raster {
  const image = new Raster(WIDTH, HEIGHT, WHITE);
  image.rect(0, 0, WIDTH, 188, PETROL);
  image.rect(0, 188, WIDTH, 8, EMERALD);
  image.rect(0, 546, WIDTH, 84, PETROL);
  image.text(title, 64, 49, 6, WHITE);
  image.text(subtitle, 64, 121, 4, PALE_GREEN);
  image.centered(NOTICE, 600, 576, 3, WHITE);
  return image;
}

export async function renderContestOgPng(input: ContestOgInput): Promise<Uint8Array<ArrayBuffer>> {
  const { contestNumber, drawDate, prizeSena, accumulated, isMegaDaVirada } = input;
  const numbers = [...input.numbers];
  if (!Number.isSafeInteger(contestNumber) || contestNumber < 1 || contestNumber > 999_999 ||
    numbers.length !== 6 || new Set(numbers).size !== 6 ||
    numbers.some(number => !Number.isInteger(number) || number < 1 || number > 60) ||
    (prizeSena !== null && (!Number.isFinite(prizeSena) || prizeSena < 0))) {
    throw new RangeError('Dados inválidos para a imagem do concurso.');
  }

  const date = formatDrawDatePtBr(drawDate);
  const image = card(`MEGA-SENA • CONCURSO ${contestNumber}`, isMegaDaVirada ? `${date} • MEGA DA VIRADA` : date);
  for (const [index, number] of numbers.entries()) {
    const x = 140 + index * 184;
    image.circle(x, 318, 69, EMERALD);
    image.circle(x, 318, 64, PETROL);
    image.centered(dezena(number), x, 287, 9, WHITE);
  }
  const prize = prizeSena === null ? 'prêmio não informado' : formatBrl(prizeSena);
  const outcome = accumulated ? `Acumulou • ${prize}` : `Sena • ${prize}`;
  const scale = Math.min(5, Math.floor((WIDTH - 128) / (outcome.length * 6)));
  if (scale > 0) image.centered(outcome, 600, 463, scale, PETROL);
  return image.png();
}

function logo(image: Raster, x: number, y: number, step: number, radius: number): void {
  for (const [col, row] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [0, 1]] as const) {
    image.circle(x + col * step, y + row * step, radius, row === 1 ? WHITE : PALE_GREEN);
  }
}

export function renderDefaultOgPng(): Promise<Uint8Array<ArrayBuffer>> {
  const image = card('MEGA-SENA', 'RESULTADOS E ESTATÍSTICAS');
  image.circle(600, 369, 124, PETROL);
  logo(image, 600, 369, 55, 21);
  return image.png();
}

export function renderBrandIconPng(size: 32 | 180): Promise<Uint8Array<ArrayBuffer>> {
  const image = new Raster(size, size, PETROL);
  logo(image, size / 2, size / 2, Math.floor(size / 4), Math.floor(size / 10));
  return image.png();
}
