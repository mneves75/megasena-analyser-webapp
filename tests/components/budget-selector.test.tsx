import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BudgetSelector } from '@/components/bet-generator/budget-selector';

describe('BudgetSelector', () => {
  it('shows no error for the initial budget', () => {
    render(<BudgetSelector value="50" onChange={vi.fn()} />);
    const input = screen.getByLabelText(/Valor Personalizado/i);
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-errormessage');
    expect(screen.queryByText(/Valor mínimo/)).toBeNull();
  });

  it.each(['', '   '])(
    'explains an empty budget (%j) with the minimum message, wired like other invalid values',
    (input) => {
      render(<BudgetSelector value={input} onChange={vi.fn()} />);
      const field = screen.getByLabelText(/Valor Personalizado/i);
      expect(field).toHaveAttribute('aria-invalid', 'true');
      const message = document.getElementById(field.getAttribute('aria-errormessage') ?? '');
      expect(message?.textContent?.replace(/\s+/g, ' ')).toBe('Valor mínimo: R$ 6,00');
    }
  );

  it('names the preset buttons as a group instead of an orphan label', () => {
    const { container } = render(<BudgetSelector value="50" onChange={vi.fn()} />);
    const group = screen.getByRole('group', { name: 'Valores Rápidos' });
    expect([...group.querySelectorAll('button')].map((button) => button.textContent)).toEqual([
      'R$ 10',
      'R$ 20',
      'R$ 50',
      'R$ 100',
      'R$ 200',
      'R$ 500',
    ]);
    expect(
      [...container.querySelectorAll('label')].every((label) => label.htmlFor || label.control)
    ).toBe(true);
  });
});
