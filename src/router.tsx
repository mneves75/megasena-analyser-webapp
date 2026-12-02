import { createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';
import { getRequestNonce } from './lib/csp-nonce';

export function getRouter() {
  const nonce = getRequestNonce();
  return createRouter({
    routeTree,
    scrollRestoration: true,
    ...(nonce ? { ssr: { nonce } } : {}),
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
