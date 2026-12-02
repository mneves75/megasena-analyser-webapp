import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { GeneratorForm } from '@/src/components/generator-form';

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

import { generateBets } from '@/src/lib/generator-actions';

type DeferredResult = {
  promise: Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
};

function createDeferred(): DeferredResult {
  let resolve!: (value: unknown) => void;
  let reject!: (reason?: unknown) => void;

  const promise = new Promise<unknown>((innerResolve, innerReject) => {
    resolve = innerResolve;
    reject = innerReject;
  });

  return { promise, resolve, reject };
}

function createResult() {
  return {
    bets: [
      {
        id: 'bet-1',
        numbers: [1, 2, 3, 4, 5, 6],
        cost: 6,
        type: 'simple' as const,
        numberCount: 6,
        strategy: 'balanced',
      },
    ],
    totalCost: 6,
    remainingBudget: 44,
    budgetUtilization: 12,
    totalNumbers: 6,
    strategy: 'balanced',
    mode: 'optimized',
    summary: {
      simpleBets: 1,
      multipleBets: 0,
      averageCost: 6,
    },
  };
}

function createResultWithId(id: string, numbers: number[]) {
  return {
    bets: [
      {
        id,
        numbers,
        cost: 6,
        type: 'simple' as const,
        numberCount: 6,
        strategy: 'balanced',
      },
    ],
    totalCost: 6,
    remainingBudget: 44,
    budgetUtilization: 12,
    totalNumbers: 6,
    strategy: 'balanced',
    mode: 'optimized',
    summary: {
      simpleBets: 1,
      multipleBets: 0,
      averageCost: 6,
    },
  };
}

describe('GeneratorForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renderiza o estado inicial com os controles principais', () => {
    render(<GeneratorForm />);

    // Before the first generation there is nothing to show: no empty field of sixty.
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByRole('button', { name: /Gerar Apostas/i })).toBeInTheDocument();
    expect(screen.getByText(/Configurações de Geração/i)).toBeInTheDocument();
  });

  it('explains why "Gerar Apostas" is disabled when the budget is cleared, and recovers at 50', () => {
    render(<GeneratorForm />);
    const field = screen.getByLabelText(/Valor Personalizado/i);
    const button = screen.getByRole('button', { name: /Gerar Apostas/i });
    expect(button).toBeEnabled();
    expect(field).not.toHaveAttribute('aria-invalid');

    fireEvent.change(field, { target: { value: '' } });
    expect(button).toBeDisabled();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/Valor mínimo:/)).toHaveAttribute(
      'id',
      field.getAttribute('aria-errormessage')
    );

    fireEvent.change(field, { target: { value: '50' } });
    expect(button).toBeEnabled();
    expect(field).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByText(/Valor mínimo:/)).toBeNull();
  });

  it('envia a geração usando os valores padrão ao clicar no botão', async () => {
    vi.mocked(generateBets).mockResolvedValue(createResult());

    render(<GeneratorForm />);
    fireEvent.click(screen.getByRole('button', { name: /Gerar Apostas/i }));

    await waitFor(() => {
      expect(generateBets).toHaveBeenCalledWith(50, 'balanced', 'optimized');
    });
  });

  it('mostra estado de carregamento e renderiza o resultado quando a ação resolve', async () => {
    const deferred = createDeferred();
    vi.mocked(generateBets).mockReturnValue(deferred.promise as ReturnType<typeof generateBets>);

    render(<GeneratorForm />);
    fireEvent.click(screen.getByRole('button', { name: /Gerar Apostas/i }));

    expect(screen.getByRole('button', { name: /Gerando apostas/i })).toBeDisabled();

    deferred.resolve(createResult());

    await waitFor(() => {
      expect(screen.getByText(/Resumo das Apostas/i)).toBeInTheDocument();
    });
  });

  it('renderiza o resultado sob StrictMode, que desmonta e remonta os efeitos', async () => {
    // StrictMode (reactStrictMode: true) runs the unmount cleanup once before the
    // real mount; the request fence must not drop the first reply afterwards.
    vi.mocked(generateBets).mockResolvedValue(createResult());

    render(<StrictMode><GeneratorForm /></StrictMode>);
    fireEvent.click(screen.getByRole('button', { name: /Gerar Apostas/i }));

    await waitFor(() => {
      expect(screen.getByText(/Resumo das Apostas/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Gerar Apostas/i })).toBeEnabled();
  });

  it('exibe a mensagem de erro quando a geração falha', async () => {
    vi.mocked(generateBets).mockRejectedValue(new Error('Falha controlada'));

    render(<GeneratorForm />);
    fireEvent.click(screen.getByRole('button', { name: /Gerar Apostas/i }));

    await waitFor(() => {
      expect(screen.getByText(/Erro:/i)).toBeInTheDocument();
      expect(screen.getByText(/Erro ao gerar apostas. Tente novamente./i)).toBeInTheDocument();
    });
  });

  it('exibe erros esperados retornados pela ação sem depender de exceções RSC', async () => {
    vi.mocked(generateBets).mockResolvedValue({ error: 'Orçamento indisponível.' });
    render(<GeneratorForm />);
    fireEvent.click(screen.getByRole('button', { name: /Gerar Apostas/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Orçamento indisponível.');
    });
  });

  it('não tenta atualizar a interface depois do unmount com requisição pendente', async () => {
    const deferred = createDeferred();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(generateBets).mockReturnValue(deferred.promise as ReturnType<typeof generateBets>);

    const { unmount } = render(<GeneratorForm />);
    fireEvent.click(screen.getByRole('button', { name: /Gerar Apostas/i }));
    unmount();

    deferred.resolve(createResult());
    await Promise.resolve();

    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('bloqueia uma segunda geração enquanto a primeira está pendente', async () => {
    const request = createDeferred();
    vi.mocked(generateBets).mockReturnValueOnce(request.promise as ReturnType<typeof generateBets>);

    render(<GeneratorForm />);

    const generateButton = screen.getByRole('button', { name: /Gerar Apostas/i });
    fireEvent.click(generateButton);
    fireEvent.click(screen.getByRole('button', { busy: true }));

    expect(generateBets).toHaveBeenCalledTimes(1);

    request.resolve(createResultWithId('bet-only', [7, 8, 9, 10, 11, 12]));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /copiar aposta 1/i })).toBeInTheDocument();
    });
    expect(screen.getByText('07')).toBeInTheDocument();
  });
});
