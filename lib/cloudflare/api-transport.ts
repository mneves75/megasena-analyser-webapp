import { env } from 'cloudflare:workers';
import { getRequestHeader } from '@tanstack/react-start/server';
import type { MegaSenaData } from '@/cloudflare/data-object';
import { logger } from '@/lib/logger';

/**
 * Reads the API for the page being rendered, straight from the Durable Object.
 * The read is charged to the visitor's own quota, exactly as if they had called the API.
 */
export async function fetchApi(path: `/api/${string}`, timeoutMs: number): Promise<Response> {
  const namespace = (env as unknown as { DATA: DurableObjectNamespace<MegaSenaData> }).DATA;
  const clientIp = getRequestHeader('cf-connecting-ip') ?? null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Workers RPC cannot carry an AbortSignal, so the deadline stays on this side.
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    return await Promise.race([
      namespace.get(namespace.idFromName('megasena'))
        .handle(new Request(`https://api.internal${path}`), { clientIp, secure: true }),
      deadline,
    ]);
  } catch (error) {
    logger.warn('api.fetch_failed', {
      targetUrl: path,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
