import type { ReactNode } from 'react';
import {
  HeadContent,
  Outlet,
  createRootRoute,
  useRouter,
  useRouterState,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import { Footer } from '@/components/footer';
import { SiteHeader } from '@/components/site-header';
import { StorageDisclosure } from '@/components/storage-disclosure';
import { ThemeScript } from '@/components/theme-script';
import { MultiJsonLd } from '@/components/seo/json-ld';
import {
  generateOrganizationSchema,
  generateWebApplicationSchema,
  generateWebSiteSchema,
} from '@/lib/seo/schemas';
import { THEME_COLOR } from '@/lib/client-storage';
import { isRateLimited } from '@/src/lib/archive';
import { pt } from '@/lib/i18n';
import { buttonVariants } from '@/components/ui/button';
import { ErrorState } from '@/components/error-state';
import { getRequestNonce } from '@/src/lib/csp-nonce';
import appCss from '../styles/globals.css?url';

const ROOT_SCHEMAS = [
  generateOrganizationSchema(),
  generateWebApplicationSchema(),
  generateWebSiteSchema(),
];

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'color-scheme', content: 'light dark' },
      { name: 'theme-color', media: '(prefers-color-scheme: light)', content: THEME_COLOR.light },
      { name: 'theme-color', media: '(prefers-color-scheme: dark)', content: THEME_COLOR.dark },
      { name: 'format-detection', content: 'telephone=no' },
      {
        name: 'robots',
        content: 'index, follow, max-video-preview:-1, max-image-preview:large, max-snippet:-1',
      },
      {
        name: 'keywords',
        content:
          'mega-sena, loteria, estatística, análise, apostas, gerador, números sorteados, frequência, caixa, brasil',
      },
      { title: pt.meta.home.title },
      { name: 'description', content: pt.meta.home.description },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'manifest', href: '/manifest.json' },
      { rel: 'icon', href: '/icon.png', type: 'image/png' },
      { rel: 'apple-touch-icon', href: '/apple-icon.png', type: 'image/png' },
    ],
  }),
  component: RootComponent,
  errorComponent: RootErrorComponent,
  notFoundComponent: RootNotFoundComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

interface PageErrorProps {
  error: unknown;
  /** The address that failed: the retry link asks the server for it again. */
  address: string;
}

export function PageErrorFallback({ error, address }: PageErrorProps): React.JSX.Element {
  const { title, description } = isRateLimited(error) ? pt.errors.rateLimited : pt.errors.generic;
  return (
    <ErrorState
      title={title}
      description={import.meta.env.DEV && error instanceof Error ? error.message : description}
    >
      <a href={address} className={buttonVariants()}>
        {pt.errors.generic.action}
      </a>
      <a href="/" className={buttonVariants({ variant: 'outline' })}>
        {pt.errors.notFound.action}
      </a>
    </ErrorState>
  );
}

export function PageNotFoundFallback(): React.JSX.Element {
  return (
    <ErrorState
      title={pt.errors.notFound.title}
      description={pt.errors.notFound.description}
    >
      <a href="/" className={buttonVariants()}>
        {pt.errors.notFound.action}
      </a>
    </ErrorState>
  );
}

/** What any page shows when its data or rendering fails (`src/router.tsx`). */
export function RouteErrorComponent({ error }: ErrorComponentProps): React.JSX.Element {
  const href = useRouterState({ select: (state) => state.location.href });
  // One leading slash: two would name another host.
  return <PageErrorFallback error={error} address={href.replace(/^\/+/, '/')} />;
}

function RootErrorComponent(props: ErrorComponentProps) {
  return (
    <RootDocument>
      <RouteErrorComponent {...props} />
    </RootDocument>
  );
}

function RootNotFoundComponent() {
  return <PageNotFoundFallback />;
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  const nonce = getRequestNonce();

  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body className="antialiased font-sans">
        <ThemeScript nonce={nonce} />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md focus-ring"
        >
          Pular para o conteúdo principal
        </a>
        <MultiJsonLd schemas={ROOT_SCHEMAS} nonce={nonce} />
        <SiteHeader />
        <StorageDisclosure />
        <main
          id="main-content"
          className="page min-h-[calc(100svh-var(--app-header-height))] pb-16 pt-8 sm:pt-10 focus:outline-none"
          tabIndex={-1}
        >
          {children}
        </main>
        <Footer />
        <ClientScript nonce={nonce} />
      </body>
    </html>
  );
}

/**
 * `src/client.ts`, at the address the build gave it. Start's own `<Scripts>` is
 * not used: it would also emit the state for a client router this site has not,
 * and mark the script `async`, which runs it before a slow page has fully arrived.
 */
function ClientScript({ nonce }: { nonce: string | undefined }): React.JSX.Element {
  const scripts = useRouter().ssr?.manifest?.routes['__root__']?.scripts ?? [];
  return (
    <>
      {scripts.map(({ attrs, children }, index) => (
        <script
          key={index}
          {...attrs}
          async={false}
          nonce={nonce}
          {...(children ? { dangerouslySetInnerHTML: { __html: children } } : {})}
        />
      ))}
    </>
  );
}
