import { useRouterState } from '@tanstack/react-router';
import { Menu, X } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { buttonVariants } from '@/components/ui/button';
import { pt } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface NavLink {
  href: string;
  label: string;
  /** Other sections that belong to this entry, e.g. each draw page under Resultados. */
  alsoActiveOn?: readonly string[];
}

const NAV_LINKS: readonly NavLink[] = [
  { href: '/resultados', label: pt.nav.results, alsoActiveOn: ['/concurso'] },
  { href: '/numeros', label: pt.nav.numbers },
  { href: '/dashboard', label: pt.nav.dashboard },
  { href: '/dashboard/statistics', label: pt.nav.statistics },
  { href: '/dashboard/generator', label: pt.nav.generator },
  { href: '/about', label: 'Sobre' },
];

function isActivePath(pathname: string, href: string): boolean {
  if (href === '/dashboard') {
    return pathname === '/dashboard';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isLinkActive(pathname: string, link: NavLink): boolean {
  return [link.href, ...(link.alsoActiveOn ?? [])].some((href) => isActivePath(pathname, href));
}

export function SiteHeader(): React.JSX.Element {
  const pathname = useRouterState({ select: (state) => state.location.pathname }) || '/';

  return (
    <header className="group/header sticky top-0 z-40 border-b border-border bg-background">
      <div className="page flex h-14 items-center gap-8">
        <a
          href="/"
          className="touch-area flex h-6 items-center gap-2.5 rounded-sm text-lg font-semibold leading-tight text-foreground transition-colors hover:text-primary focus-ring [font-stretch:88%]"
        >
          <span aria-hidden className="grid h-3.5 w-5.5 shrink-0 grid-cols-3 gap-0.5">
            {[0, 1, 2, 3, 4, 5].map((dot) => (
              <span key={dot} className="h-1.5 w-1.5 rounded-full bg-primary" />
            ))}
          </span>
          Mega-Sena Analyzer
        </a>

        <nav className="hidden h-full items-stretch gap-1 lg:flex" aria-label="Navegação principal">
          {NAV_LINKS.map((link) => {
            const active = isLinkActive(pathname, link);
            return (
              <a
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex items-center px-3 text-sm font-medium transition-colors focus-ring-inset',
                  active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {link.label}
                {active && (
                  <span aria-hidden className="absolute inset-x-3 -bottom-px h-0.5 bg-primary" />
                )}
              </a>
            );
          })}
        </nav>

        {/* As wide as its two buttons, so the first stays put when the second arrives. */}
        <div className="ml-auto flex min-w-23 items-center gap-1 lg:min-w-0">
          <ThemeToggle />
          <button
            type="button"
            popoverTarget="site-menu"
            aria-label="Menu"
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'icon' }),
              'text-muted-foreground lg:hidden'
            )}
          >
            <Menu className="h-5 w-5 group-has-[:popover-open]/header:hidden" />
            <X className="hidden h-5 w-5 group-has-[:popover-open]/header:block" />
          </button>
        </div>
      </div>

      {/* A native popover: it opens over the page instead of pushing it down, and
          the browser handles Escape, outside taps, focus return and the expanded state. */}
      <nav
        id="site-menu"
        popover="auto"
        aria-label="Navegação principal"
        className="inset-x-0 bottom-auto top-[var(--app-header-height)] m-0 w-full border-b border-border bg-background text-foreground lg:hidden"
      >
        <ul className="page flex flex-col gap-1 py-3">
          {NAV_LINKS.map((link) => {
            const active = isLinkActive(pathname, link);
            return (
              <li key={link.href}>
                <a
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-11 items-center py-2.5 text-sm font-medium underline-offset-[6px] transition-colors focus-ring',
                    active
                      ? 'text-foreground underline decoration-primary decoration-2'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {link.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
