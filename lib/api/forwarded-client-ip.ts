import { getRequestHeaders } from '@tanstack/react-start/server';
import { configuredClientIpHeaders } from '@/lib/security/http';

/**
 * Copies the client IP headers the backend API trusts from the page request, verbatim.
 */
export function pickClientIpHeaders(incoming: Headers): Headers {
  const forwarded = new Headers();
  for (const name of configuredClientIpHeaders()) {
    const value = incoming.get(name);
    if (value !== null) {
      forwarded.set(name, value);
    }
  }
  return forwarded;
}

export async function forwardedClientIpHeaders(): Promise<Headers> {
  try {
    return pickClientIpHeaders(getRequestHeaders());
  } catch {
    return new Headers();
  }
}
