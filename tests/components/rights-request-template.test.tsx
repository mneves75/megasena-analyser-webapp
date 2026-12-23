import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RightsRequestTemplate } from '@/components/privacy/rights-request-template';

const props = {
  title: 'Modelo de solicitação',
  body: 'Assunto: Solicitação LGPD\nOlá & obrigado',
  copyLabel: 'Copiar modelo',
  copiedLabel: 'Modelo copiado',
  channel: 'privacidade@example.com',
};

describe('RightsRequestTemplate', () => {
  it('opens a mail draft with the encoded subject and body', () => {
    render(<RightsRequestTemplate {...props} />);

    const link = screen.getByRole('link', { name: props.channel });
    expect(link).toHaveAttribute(
      'href',
      `mailto:${props.channel}?subject=${encodeURIComponent('Solicitação LGPD')}&body=${encodeURIComponent(props.body)}`
    );
  });
});
