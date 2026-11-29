import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { StorageDisclosure } from '@/components/storage-disclosure';
import { pt } from '@/lib/i18n';

/*
 * LGPD: the band must still name every localStorage key with the same wording
 * for what is stored and why. Only the layout changed: one line, with the
 * key-by-key text inside a native disclosure.
 */
describe('StorageDisclosure', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.privacyAck;
  });

  it('is one named region: a short statement, a closed disclosure and the button', () => {
    const { container } = render(<StorageDisclosure />);
    const region = screen.getByRole('region', { name: pt.storageBanner.ariaLabel });
    const details = region.querySelector('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    const summary = details?.querySelector('summary');
    expect(summary).toHaveTextContent(pt.storageBanner.title);
    expect(summary).toHaveTextContent(pt.storageBanner.summary);
    expect(within(region).getByRole('button', { name: pt.storageBanner.accept })).toBeVisible();
    expect(container.querySelectorAll('[role="region"] > .page')).toHaveLength(1);
  });

  it('keeps the key-by-key text and both links, unchanged, inside the disclosure', () => {
    render(<StorageDisclosure />);
    const details = screen.getByRole('region').querySelector('details') as HTMLElement;
    expect(details).toHaveTextContent(pt.storageBanner.body);
    expect(pt.storageBanner.body).toContain('megasena-theme (preferência de tema)');
    expect(pt.storageBanner.body).toContain(
      'megasena-privacy-ack (versão deste aviso já visualizada, para não exibi-lo novamente)'
    );
    expect(within(details).getByRole('link', { name: pt.storageBanner.learnMore })).toHaveAttribute(
      'href',
      '/privacy'
    );
    expect(
      within(details).getByRole('link', { name: pt.storageBanner.rightsLink })
    ).toHaveAttribute('href', '/privacy/direitos');
  });

  it('gives both links the shared focus ring, offset from the tinted band', () => {
    render(<StorageDisclosure />);
    for (const name of [pt.storageBanner.learnMore, pt.storageBanner.rightsLink]) {
      const link = screen.getByRole('link', { name });
      expect(link.className).toMatch(/\bfocus-ring\b/);
      expect(link.className).toContain('focus-visible:ring-offset-tint');
    }
  });

  it('uses the shared Button and records the acknowledgement', () => {
    render(<StorageDisclosure />);
    const button = screen.getByRole('button', { name: pt.storageBanner.accept });
    // The shared Button's base classes (components/ui/button.tsx).
    expect(button.className).toContain('min-h-11');
    expect(button.className).toContain('rounded-sm');
    expect(button.className).toContain('px-3');
    expect(button.className).toContain('hover:bg-primary/85');
    fireEvent.click(button);
    expect(window.localStorage.getItem('megasena-privacy-ack')).toBe('2026-05-20');
    expect(document.documentElement.dataset.privacyAck).toBe('1');
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('renders the disclosure markup in SSR with data-storage-disclosure for 0-CLS first paint', () => {
    const html = renderToStaticMarkup(<StorageDisclosure />);
    expect(html).toContain('data-storage-disclosure');
    expect(html).toContain('role="region"');
    expect(html).toContain(pt.storageBanner.title);
  });

  it('does not render after hydration when already acknowledged in localStorage', () => {
    window.localStorage.setItem('megasena-privacy-ack', '2026-05-20');
    render(<StorageDisclosure />);
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('still dismisses in-memory when localStorage throws', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      render(<StorageDisclosure />);
      fireEvent.click(screen.getByRole('button', { name: pt.storageBanner.accept }));
      expect(screen.queryByRole('region')).toBeNull();
    } finally {
      setItem.mockRestore();
    }
  });
});
