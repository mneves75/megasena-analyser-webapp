import { expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { StorageDisclosure } from '@/components/storage-disclosure';
import { pt } from '@/lib/i18n';

/*
 * LGPD: the band must name every localStorage key with what is stored and why.
 * tests/components/site-controls.test.tsx covers closing it.
 */
it('states the storage in one line, with the key-by-key text, both links and the button', () => {
  render(<StorageDisclosure />);
  const region = screen.getByRole('region', { name: pt.storageBanner.ariaLabel });
  expect(within(region).getByRole('button', { name: pt.storageBanner.accept })).toBeVisible();

  const details = region.querySelector('details') as HTMLElement;
  expect(details).not.toHaveAttribute('open');
  expect(details.querySelector('summary')).toHaveTextContent(pt.storageBanner.title);
  expect(details.querySelector('summary')).toHaveTextContent(pt.storageBanner.summary);
  expect(details).toHaveTextContent('megasena-theme (preferência de tema)');
  expect(details).toHaveTextContent('megasena-privacy-ack (versão deste aviso já visualizada, para não exibi-lo novamente)');
  for (const [name, href] of [[pt.storageBanner.learnMore, '/privacy'], [pt.storageBanner.rightsLink, '/privacy/direitos']] as const) {
    expect(within(details).getByRole('link', { name })).toHaveAttribute('href', href);
  }
});
