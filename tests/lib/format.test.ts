// @vitest-environment node
import { expect, it, vi } from 'vitest';

it('initializes separate Intl formatters on first use and then reuses them', async () => {
  vi.resetModules();
  const numberFormat = vi.spyOn(Intl, 'NumberFormat');
  const dateTimeFormat = vi.spyOn(Intl, 'DateTimeFormat');
  try {
    const format = await import('@/lib/format');
    expect(numberFormat).not.toHaveBeenCalled();
    expect(dateTimeFormat).not.toHaveBeenCalled();
    expect(format.formatBrl(1.12)).toBe('R$\u00a01,12');
    expect(format.formatBrl(9)).toBe('R$\u00a09,00');
    expect(format.formatNumberPtBr(12_345)).toBe('12.345');
    expect(numberFormat).toHaveBeenCalledTimes(2);
    expect(format.formatDrawDateBrasiliaPtBr('2026-01-01T01:00:00Z')).toBe('31/12/2025');
    expect(format.formatDrawDateBrasiliaPtBr('2026-01-01T03:00:00Z')).toBe('01/01/2026');
    expect(format.formatDrawDatePtBr('2024-02-29')).toBe('29/02/2024');
    expect(format.formatDrawWeekdayPtBr('2024-02-29')).toBe('quinta-feira');
    expect(dateTimeFormat).toHaveBeenCalledTimes(3);
  } finally {
    numberFormat.mockRestore();
    dateTimeFormat.mockRestore();
  }
});
