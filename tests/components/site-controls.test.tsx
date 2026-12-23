import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RightsRequestTemplate } from '@/components/privacy/rights-request-template';
import { StorageDisclosure } from '@/components/storage-disclosure';
import { ThemeScript } from '@/components/theme-script';
import { ThemeToggle } from '@/components/theme-toggle';
import { THEME_COLOR } from '@/lib/client-storage';
import { pt } from '@/lib/i18n';

const THEME = 'megasena-theme';
const ACK = 'megasena-privacy-ack';
const root = document.documentElement;
const system = Object.assign(new EventTarget(), { matches: false });

function theme(): string {
  return root.className;
}

function systemPrefers(dark: boolean): void {
  system.matches = dark;
  system.dispatchEvent(new Event('change'));
}

/** Another tab wrote (or, with a null key, cleared) the storage both share. */
function otherTab(key: string | null, newValue: string | null): void {
  if (key === null) localStorage.clear();
  else if (newValue === null) localStorage.removeItem(key);
  else localStorage.setItem(key, newValue);
  window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
}

/** What the inline script in the server's HTML does before the first paint. */
function firstPaint(): void {
  const { container, unmount } = render(<ThemeScript />);
  window.eval(container.querySelector('script')?.textContent ?? '');
  unmount();
}

function blockStorage(): void {
  for (const method of ['getItem', 'setItem'] as const) {
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException('Acesso bloqueado', 'SecurityError');
    });
  }
}

beforeAll(async () => {
  vi.stubGlobal('matchMedia', () => system);
  // The entry every page loads. It must work with no React in reach.
  vi.doMock('react', () => {
    throw new Error('React reached the script of static pages');
  });
  await import('@/src/client');
  vi.doUnmock('react');
});

beforeEach(() => {
  localStorage.clear();
  system.matches = false;
  root.className = 'light';
  delete root.dataset['privacyAck'];
});

afterEach(() => {
  vi.restoreAllMocks();
});

it('the theme button switches the theme and remembers it', () => {
  render(<ThemeToggle />);
  const button = screen.getByRole('button', { name: pt.theme.toggle });
  fireEvent.click(button.querySelector('svg')!);
  expect(theme()).toBe('dark');
  expect(localStorage.getItem(THEME)).toBe('dark');
  fireEvent.click(button);
  expect(theme()).toBe('light');
  expect(localStorage.getItem(THEME)).toBe('light');
});

it('a saved theme wins over the system, and an unknown one is ignored', () => {
  localStorage.setItem(THEME, 'light');
  systemPrefers(true);
  expect(theme()).toBe('light');
  localStorage.setItem(THEME, 'sepia');
  systemPrefers(true);
  expect(theme()).toBe('dark');
});

it('follows another tab, and returns to the system theme when storage is cleared there', () => {
  otherTab(THEME, 'dark');
  expect(theme()).toBe('dark');
  otherTab(null, null);
  expect(theme()).toBe('light');
});

it.each([
  ['dark', false, 'dark'],
  ['light', true, 'light'],
  [null, true, 'dark'],
  ['sepia', false, 'light'],
])('first paint with saved theme %s and dark system %s is %s', (saved, dark, expected) => {
  if (saved) localStorage.setItem(THEME, saved);
  system.matches = dark;
  root.className = '';
  firstPaint();
  expect(theme()).toBe(expected);
});

it('dismissing the notice hides it now and before the first paint of the next page', () => {
  render(<StorageDisclosure />);
  fireEvent.click(screen.getByRole('button', { name: pt.storageBanner.accept }));
  expect(root.dataset['privacyAck']).toBe('1');
  delete root.dataset['privacyAck'];
  firstPaint();
  expect(root.dataset['privacyAck']).toBe('1');
});

it('asks again when the acknowledged notice is an older version', () => {
  localStorage.setItem(ACK, '2000-01-01');
  firstPaint();
  expect(root.dataset['privacyAck']).toBeUndefined();
});

it('both controls still work for this page when storage is blocked', () => {
  blockStorage();
  render(<><ThemeToggle /><StorageDisclosure /></>);
  fireEvent.click(screen.getByRole('button', { name: pt.theme.toggle }));
  fireEvent.click(screen.getByRole('button', { name: pt.storageBanner.accept }));
  expect(theme()).toBe('dark');
  expect(root.dataset['privacyAck']).toBe('1');
});

it.each([true, false])('the copy button confirms only a copy that happened (%s)', async (allowed) => {
  const writeText = vi.fn(() => (allowed ? Promise.resolve() : Promise.reject(new Error('denied'))));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const body = 'Assunto: Solicitação LGPD\nOlá & obrigado';
  render(<RightsRequestTemplate title="t" body={body} copyLabel="Copiar" copiedLabel="Copiado" channel="a@example.com" />);
  const button = screen.getByRole('button');
  fireEvent.click(button);
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(body));
  await Promise.resolve();
  expect('copied' in button.dataset).toBe(allowed);
});

it('colours the browser\'s own bars like the chosen theme, not like the system\'s', () => {
  const metas = '<meta name="theme-color"><meta name="theme-color">';
  const bars = () => [...document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]')].map((meta) => meta.content);
  document.head.innerHTML = metas;
  render(<ThemeToggle />);
  fireEvent.click(screen.getByRole('button'));
  expect(bars()).toEqual([THEME_COLOR.dark, THEME_COLOR.dark]);
  document.head.innerHTML = metas;
  firstPaint();
  expect(bars()).toEqual([THEME_COLOR.dark, THEME_COLOR.dark]);
});

it('the colour of those bars is the page background of each theme', () => {
  const css = readFileSync('src/styles/globals.css', 'utf8');
  const colours = [...css.matchAll(/--background: ([\d.]+) ([\d.]+)% ([\d.]+)%/g)].map(([, h, s, l]) => {
    const [hue, light] = [Number(h), Number(l) / 100];
    const spread = (Number(s) / 100) * Math.min(light, 1 - light);
    const channel = (offset: number) => {
      const k = (offset + hue / 30) % 12;
      return Math.round(255 * (light - spread * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
    };
    return `#${channel(0)}${channel(8)}${channel(4)}`;
  });
  expect(colours).toEqual([THEME_COLOR.light, THEME_COLOR.dark]);
});
