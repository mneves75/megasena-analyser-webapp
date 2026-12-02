import { notFound, redirect } from '@tanstack/react-router';
import { parseCanonicalInteger } from '@/lib/api/archive-contract';

/**
 * Resolves an integer route segment. Zero-padded aliases ("03006") redirect
 * permanently (308) to the canonical form; anything else invalid is a 404.
 */
export function resolveIntegerParam(
  raw: string,
  min: number,
  max: number,
  canonicalPath: (value: number) => string
): number {
  if (typeof raw !== 'string') {
    throw notFound();
  }
  const value = parseCanonicalInteger(raw, min, max);
  if (value !== null) {
    return value;
  }
  // `0+` and `[1-9]` cannot overlap, so a long zero run fails in linear time.
  if (/^0+[1-9]\d*$/.test(raw)) {
    const unpadded = parseCanonicalInteger(raw.replace(/^0+/, ''), min, max);
    if (unpadded !== null) {
      throw redirect({ href: canonicalPath(unpadded), statusCode: 308 });
    }
  }
  throw notFound();
}
