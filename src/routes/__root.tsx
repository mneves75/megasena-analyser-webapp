import type { ReactNode } from 'react';
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import { Footer } from '@/components/footer';
import { SiteHeader } from '@/components/site-header';
import { StorageDisclosure } from '@/components/storage-disclosure';
import { ThemeProvider } from '@/components/theme-provider';
import { ThemeScript } from '@/components/theme-script';
import { MultiJsonLd } from '@/components/seo/json-ld';
import {
  generateOrganizationSchema,
  generateWebApplicationSchema,
  generateWebSiteSchema,
} from '@/lib/seo/schemas';
import { pt } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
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
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'color-scheme', content: 'light dark' },
      { name: 'theme-color', media: '(prefers-color-scheme: light)', content: '#fbfdfe' },
      { name: 'theme-color', media: '(prefers-color-scheme: dark)', content: '#0d0f12' },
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
      {
        rel: 'preload',
        href: '/fonts/archivo-latin.woff2',
        as: 'font',
        type: 'font/woff2',
        crossOrigin: 'anonymous',
      },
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

export function PageErrorFallback({ error, reset }: ErrorComponentProps): React.JSX.Element {
  return (
    <ErrorState
      title={pt.errors.generic.title}
      description={
        import.meta.env.DEV && error instanceof Error ? error.message : pt.errors.generic.description
      }
    >
      <Button type="button" onClick={reset}>
        {pt.errors.generic.action}
      </Button>
      <Button variant="outline" asChild>
        <Link to="/">{pt.errors.notFound.action}</Link>
      </Button>
    </ErrorState>
  );
}

export function PageNotFoundFallback(): React.JSX.Element {
  return (
    <ErrorState
      title={pt.errors.notFound.title}
      description={pt.errors.notFound.description}
    >
      <Button asChild>
        <Link to="/">{pt.errors.notFound.action}</Link>
      </Button>
    </ErrorState>
  );
}

function RootErrorComponent(props: ErrorComponentProps) {
  return (
    <RootDocument>
      <PageErrorFallback {...props} />
    </RootDocument>
  );
}

function RootNotFoundComponent() {
  return <PageNotFoundFallback />;
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  const nonce = getRequestNonce();

  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="antialiased flex min-h-screen flex-col font-sans">
        <ThemeScript nonce={nonce} />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md focus-ring"
        >
          Pular para o conteúdo principal
        </a>
        <MultiJsonLd schemas={ROOT_SCHEMAS} nonce={nonce} />
        <ThemeProvider defaultTheme="system">
          <SiteHeader />
          <StorageDisclosure />
          <main
            id="main-content"
            className="page flex-1 pb-16 pt-8 sm:pt-10 focus:outline-none"
            tabIndex={-1}
          >
            {children}
          </main>
          <Footer />
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}
