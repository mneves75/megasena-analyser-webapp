import { renderContestOgPng } from '../../lib/og/contest-png';
import { decodePng, inspectPng } from '../lib/png-inspection';

const draw = { contestNumber: 3065, drawDate: '2026-10-03', numbers: [1, 4, 17, 32, 58, 60],
  prizeSena: 1_456_895.12, accumulated: false };

export async function verifyContestPng(): Promise<void> {
  const png = await renderContestOgPng(draw);
  const { width, height, pixel } = await decodePng(png);
  if (width !== 1200 || height !== 630 || pixel(0, 190).join() !== '0,168,107,255') {
    throw new Error('workerd PNG dimensions or color');
  }
  const repeat = await renderContestOgPng(draw);
  if (repeat.length !== png.length || !repeat.every((byte, index) => byte === png[index])) {
    throw new Error('workerd PNG must be deterministic');
  }
  const { compressed } = inspectPng(png);
  const raw = compressed.subarray(2, -4);
  const inflate = (format: 'deflate' | 'deflate-raw', input: Uint8Array<ArrayBuffer>) =>
    new Response(new Blob([input]).stream().pipeThrough(new DecompressionStream(format))).arrayBuffer();
  const inflated = await inflate('deflate-raw', raw);
  if (inflated.byteLength !== (width * 4 + 1) * height) throw new Error('workerd raw deflate control');
  const rejected = await inflate('deflate', raw).then(() => false, () => true);
  if (!rejected) throw new Error('workerd zlib decoder accepted raw DEFLATE without framing');

  const sample = 'PNG requires zlib framing';
  const rawStream = new Blob([sample]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const rawBytes = new Uint8Array(await new Response(rawStream).arrayBuffer());
  if (new TextDecoder().decode(await inflate('deflate-raw', rawBytes)) !== sample ||
      !await inflate('deflate', rawBytes).then(() => false, () => true)) {
    throw new Error('workerd raw CompressionStream cannot be used directly as IDAT');
  }
}

export async function benchmarkContestPng(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const contest = Number(searchParams.get('contest'));
  const count = Number(searchParams.get('count'));
  const samples: number[] = [];
  for (let index = 0; index < count; index++) {
    const contestNumber = contest + index;
    const start = performance.now();
    const png = await renderContestOgPng({ ...draw, contestNumber, accumulated: contestNumber % 2 === 0 });
    samples.push(performance.now() - start);
    if (png.byteLength === 0) throw new Error('workerd PNG benchmark response');
  }
  return Response.json(samples);
}
