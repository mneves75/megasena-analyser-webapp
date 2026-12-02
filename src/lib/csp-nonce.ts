import { createIsomorphicFn, getGlobalStartContext } from '@tanstack/react-start';

export const getRequestNonce: () => string | undefined = createIsomorphicFn()
  .server(() => {
    try {
      const ctx = getGlobalStartContext() as { nonce?: string } | undefined;
      return typeof ctx?.nonce === 'string' && ctx.nonce.length > 0 ? ctx.nonce : undefined;
    } catch {
      return undefined;
    }
  })
  .client(() => {
    if (typeof document === 'undefined') return undefined;
    return document.querySelector('meta[property="csp-nonce"]')?.getAttribute('content') ?? undefined;
  });
