import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GeneratorPage } from '@/src/routes/dashboard/generator';
import { pt } from '@/lib/i18n';
import { generatorText } from '@/lib/i18n-generator';

it('keeps the randomness note and every strategy and mode', () => {
  render(<GeneratorPage />);
  expect(screen.getByText(pt.generatorPage.disclaimer.text)).toBeInTheDocument();
  for (const option of [...generatorText.strategies, ...generatorText.modes]) {
    expect(screen.getByRole('radio', { name: new RegExp(option.label) })).toBeInTheDocument();
  }
});
