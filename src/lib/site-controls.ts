import { PRIVACY_ACK_KEY, PRIVACY_ACK_VERSION, THEME_COLOR, THEME_STORAGE_KEY } from '@/lib/client-storage';

/**
 * Behaviour of the controls that appear in server-rendered markup. Buttons name
 * their action in `data-action`; everything visual follows from an attribute or
 * a class, so no control adds, removes or resizes anything around it.
 */
type Theme = 'light' | 'dark';

const COPIED_MS = 2_000;

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage may be blocked: the choice then lasts until the page is left.
  }
}

function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function applyTheme(theme: Theme): void {
  const { classList } = document.documentElement;
  classList.toggle('dark', theme === 'dark');
  classList.toggle('light', theme === 'light');
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]')) meta.content = THEME_COLOR[theme];
}

function toggleTheme(): void {
  const next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
  store(THEME_STORAGE_KEY, next);
  applyTheme(next);
}

function dismissNotice(): void {
  store(PRIVACY_ACK_KEY, PRIVACY_ACK_VERSION);
  document.documentElement.dataset['privacyAck'] = '1';
}

async function copy(button: HTMLElement): Promise<void> {
  const source = document.getElementById(button.dataset['copyFrom'] ?? '');
  try {
    await navigator.clipboard.writeText(source?.textContent ?? '');
  } catch {
    return; // Clipboard refused: the text stays on the page to be selected.
  }
  button.dataset['copied'] = '';
  setTimeout(() => delete button.dataset['copied'], COPIED_MS);
}

/** Marks the link of the section being read. The links work without it. */
function followSections(nav: HTMLElement): void {
  const links = new Map([...nav.querySelectorAll('a')].map((link) => [link.hash.slice(1), link]));
  const observer = new IntersectionObserver(
    (entries) => {
      const first = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (!first) return;
      for (const [id, link] of links) {
        if (id === first.target.id) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    },
    // The section crossing the upper third is the one being read.
    { rootMargin: '-20% 0px -70% 0px' }
  );
  for (const id of links.keys()) {
    const section = document.getElementById(id);
    if (section) observer.observe(section);
  }
}

export function startSiteControls(): void {
  document.addEventListener('click', (event) => {
    const button =
      event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
    if (button?.dataset['action'] === 'toggle-theme') toggleTheme();
    if (button?.dataset['action'] === 'dismiss-notice') dismissNotice();
    if (button?.dataset['action'] === 'copy') void copy(button);
  });

  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const systemTheme = (): Theme => (systemDark.matches ? 'dark' : 'light');
  systemDark.addEventListener('change', () => applyTheme(storedTheme() ?? systemTheme()));
  // Another tab changed a preference (or cleared them all, when the key is null).
  window.addEventListener('storage', ({ key, newValue }) => {
    if (key === null || key === THEME_STORAGE_KEY) applyTheme(storedTheme() ?? systemTheme());
    if (key === PRIVACY_ACK_KEY && newValue === PRIVACY_ACK_VERSION) dismissNotice();
  });

  // The open menu covers what comes next, so leaving it with Tab closes it. Its
  // own button is left alone: that click already closes it.
  const menu = document.getElementById('site-menu');
  menu?.addEventListener('focusout', ({ relatedTarget }) => {
    if (relatedTarget instanceof Element && !menu.contains(relatedTarget) && !relatedTarget.matches('[popovertarget]')) {
      menu.hidePopover();
    }
  });

  const sections = document.querySelector<HTMLElement>('[data-section-nav]');
  if (sections) followSections(sections);
}
