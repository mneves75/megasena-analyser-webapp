import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GeneratorForm } from '@/src/components/generator-form';

const RESULT = {
  bets: [{ id: 'bet-1', numbers: [7, 8, 9, 10, 11, 12], cost: 6, type: 'simple', numberCount: 6, strategy: 'balanced' }],
  totalCost: 6,
  remainingBudget: 44,
  budgetUtilization: 12,
  totalNumbers: 6,
  strategy: 'balanced',
  mode: 'optimized',
  summary: { simpleBets: 1, multipleBets: 0, averageCost: 6 },
};
const FALLBACK = 'Erro ao gerar apostas. Tente novamente.';

const api = vi.fn<typeof fetch>();
const success = (): Response => Response.json({ success: true, data: RESULT });
const generate = (): HTMLElement => screen.getByRole('button', { name: /Gerar Apostas/i });

beforeEach(() => {
  api.mockReset();
  vi.stubGlobal('fetch', api);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GeneratorForm', () => {
  it('explains why "Gerar Apostas" is disabled when the budget is cleared, and recovers at 50', () => {
    render(<GeneratorForm />);
    // Before the first generation there is nothing to show: no empty field of sixty.
    expect(screen.queryByRole('list')).toBeNull();
    const field = screen.getByLabelText(/Valor Personalizado/i);
    expect(generate()).toBeEnabled();
    expect(field).not.toHaveAttribute('aria-invalid');

    fireEvent.change(field, { target: { value: '' } });
    expect(generate()).toBeDisabled();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/Valor mínimo:/)).toHaveAttribute('id', field.getAttribute('aria-errormessage'));

    fireEvent.change(field, { target: { value: '50' } });
    expect(generate()).toBeEnabled();
    expect(field).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByText(/Valor mínimo:/)).toBeNull();
  });

  it('asks the API once, shows progress, then the bets', async () => {
    let answer!: (response: Response) => void;
    api.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    // StrictMode unmounts and remounts effects: the first reply must survive it.
    render(<StrictMode><GeneratorForm /></StrictMode>);
    fireEvent.click(generate());

    const busy = screen.getByRole('button', { name: /Gerando apostas/i });
    expect(busy).toBeDisabled();
    fireEvent.click(busy);
    expect(api).toHaveBeenCalledTimes(1);
    const [url, request] = api.mock.calls[0]!;
    expect(url).toBe('/api/generate-bets');
    expect(JSON.parse(String(request?.body))).toEqual({ budget: 50, strategy: 'balanced', mode: 'optimized' });

    answer(success());
    expect(await screen.findByRole('button', { name: /copiar aposta 1/i })).toBeInTheDocument();
    expect(screen.getByText('07')).toBeInTheDocument();
    expect(generate()).toBeEnabled();
  });

  it.each([
    ['the reason the API gives', () => Promise.resolve(Response.json({ error: 'Muitas requisições.' }, { status: 429 })), 'Muitas requisições.'],
    ['nothing internal from an unexpected answer', () => Promise.resolve(new Response('internal-stack', { status: 502 })), FALLBACK],
    ['a general message when the network fails', () => Promise.reject(new TypeError('Failed to fetch')), FALLBACK],
    ['a general message for a success without bets', () => Promise.resolve(Response.json({ success: true })), FALLBACK],
  ])('shows %s, and the next attempt works', async (_name, reply, message) => {
    api.mockImplementationOnce(reply).mockResolvedValueOnce(success());
    render(<GeneratorForm />);
    fireEvent.click(generate());
    expect(await screen.findByRole('alert')).toHaveTextContent(`Erro: ${message}`);

    fireEvent.click(generate());
    await waitFor(() => expect(screen.getByText(/Resumo das Apostas/i)).toBeInTheDocument());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
