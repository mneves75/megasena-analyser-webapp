function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function inspectPng(png: Uint8Array<ArrayBuffer>) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a) throw new Error('PNG signature');
  const chunks = new Map<string, Uint8Array<ArrayBuffer>>();
  for (let offset = 8; offset < png.length;) {
    const length = view.getUint32(offset);
    const end = offset + 8 + length;
    const type = new TextDecoder().decode(png.subarray(offset + 4, offset + 8));
    if (end + 4 > png.length || crc32(png.subarray(offset + 4, end)) !== view.getUint32(end)) {
      throw new Error(`PNG chunk CRC or length: ${type}`);
    }
    if (chunks.has(type)) throw new Error(`Duplicate PNG chunk: ${type}`);
    chunks.set(type, png.subarray(offset + 8, end));
    offset = end + 4;
  }
  const header = chunks.get('IHDR');
  const compressed = chunks.get('IDAT');
  if ([...chunks.keys()].join() !== 'IHDR,IDAT,IEND' || header?.length !== 13 ||
      header.slice(8).join() !== '8,6,0,0,0' || !compressed || chunks.get('IEND')?.length !== 0) {
    throw new Error('PNG must be noninterlaced 8-bit RGBA with IHDR, IDAT and IEND');
  }
  const zlib = new DataView(compressed.buffer, compressed.byteOffset, compressed.byteLength);
  if (compressed[0] !== 0x78 || zlib.getUint16(0) % 31 !== 0) throw new Error('PNG IDAT zlib header');
  return { width: view.getUint32(16), height: view.getUint32(20), compressed };
}

export async function decodePng(png: Uint8Array<ArrayBuffer>) {
  const { width, height, compressed } = inspectPng(png);
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate'));
  const rows = new Uint8Array(await new Response(stream).arrayBuffer());
  const trailer = new DataView(compressed.buffer, compressed.byteOffset + compressed.length - 4, 4);
  const stride = width * 4 + 1;
  if (rows.length !== stride * height) throw new Error('PNG raster length');
  let a = 1;
  let b = 0;
  for (const byte of rows) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  if (((b << 16) | a) >>> 0 !== trailer.getUint32(0)) throw new Error('PNG IDAT Adler-32');
  for (let y = 0; y < height; y++) {
    const start = y * stride;
    if (rows[start] === 0) continue;
    if (rows[start] === 1) {
      for (let i = start + 5; i < start + stride; i++) rows[i] = rows[i]! + rows[i - 4]!;
    } else if (y > 0 && rows[start] === 2) {
      for (let i = start + 1; i < start + stride; i++) rows[i] = rows[i]! + rows[i - stride]!;
    } else {
      throw new Error('Unexpected scanline filter');
    }
  }
  return { width, height, pixel: (x: number, y: number) => {
    const offset = y * stride + x * 4 + 1;
    return [...rows.subarray(offset, offset + 4)];
  } };
}
