import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GeneratorPage } from '@/src/routes/dashboard/generator';
import { pt } from '@/lib/i18n';
import { generatorText } from '@/lib/i18n-generator';

vi.mock('@/components/seo/page-json-ld', () => ({ PageJsonLd: () => null }));
vi.mock('@/src/lib/generator-actions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/lib/generator-actions')>();
  const generateBets = vi.fn();
  return {
    ...actual,
    generateBets,
    generateBetsServerFn: ({
      data,
    }: {
      data: { budget: number; strategy: string; mode: string };
    }) => generateBets(data.budget, data.strategy, data.mode),
  };
});

describe('GeneratorPage', () => {
  it('drops the "Como funciona" paragraph: the about page explains the optimizer', () => {
    render(<GeneratorPage />);
    expect(screen.queryByRole('heading', { name: 'Como funciona o gerador' })).toBeNull();
  });

  it('keeps the randomness note and every strategy and mode', () => {
    render(<GeneratorPage />);
    expect(screen.getByText('Nota.')).toBeInTheDocument();
    expect(screen.getByText(pt.generatorPage.disclaimer.text)).toBeInTheDocument();
    for (const option of [...generatorText.strategies, ...generatorText.modes]) {
      expect(screen.getByRole('radio', { name: new RegExp(option.label) })).toBeInTheDocument();
    }
  });
});
