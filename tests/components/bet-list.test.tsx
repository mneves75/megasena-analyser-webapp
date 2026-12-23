import { expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BetList } from '@/components/bet-generator/bet-list';
import type { BetGenerationResult } from '@/lib/analytics/bet-generator.types';

function result(betCount: number, remainingBudget = 0): BetGenerationResult {
  const totalCost = betCount * 6;
  return {
    bets: Array.from({ length: betCount }, (_, index) => ({
      id: `bet-${index}`, numbers: [1, 2, 3, 4, 5, 6], cost: 6, type: 'simple', numberCount: 6, strategy: 'random',
    })),
    totalCost,
    remainingBudget,
    budgetUtilization: (totalCost / (totalCost + remainingBudget)) * 100,
    totalNumbers: 6,
    strategy: 'random',
    mode: 'optimized',
    summary: { simpleBets: betCount, multipleBets: 0, averageCost: 6 },
  };
}

const button = (name: string) => screen.queryByRole('button', { name });

it('pagina as apostas de vinte em vinte, sem passar das pontas', () => {
  render(<BetList result={result(21)} />);
  expect(screen.getByText('Exibindo 1 a 20 de 21 apostas')).toBeInTheDocument();
  expect(button('Anterior')).toBeDisabled();

  fireEvent.click(button('Próxima')!);
  expect(screen.getByText('Exibindo 21 a 21 de 21 apostas')).toBeInTheDocument();
  expect(button('Próxima')).toBeDisabled();
});

it('entre muitas páginas, mostra a primeira, a última e as vizinhas da atual', () => {
  render(<BetList result={result(200)} />);
  const pages = () => screen.getAllByRole('button', { name: /^\d+$/ }).map((page) => page.textContent);
  expect(pages()).toEqual(['1', '2', '10']);
  fireEvent.click(button('10')!);
  expect(pages()).toEqual(['1', '9', '10']);
  expect(button('10')).toHaveAttribute('aria-current', 'page');
});

it('resume o custo e sugere outra aposta só quando o saldo paga uma', () => {
  const { rerender } = render(<BetList result={result(10, 40)} />);
  expect(screen.getByText('R$ 60,00')).toBeInTheDocument();
  expect(screen.getByText('60,0%')).toBeInTheDocument();
  expect(screen.getByText(/Você ainda tem R\$\s40,00/)).toBeInTheDocument();
  expect(button('Próxima')).toBeNull();

  rerender(<BetList result={result(10, 5.99)} />);
  expect(screen.queryByText(/Você ainda tem/)).toBeNull();
});
