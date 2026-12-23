let brlFormatter: Intl.NumberFormat | undefined;
let numberFormatter: Intl.NumberFormat | undefined;
let drawDateFormatter: Intl.DateTimeFormat | undefined;
let brasiliaDateFormatter: Intl.DateTimeFormat | undefined;
let weekdayFormatter: Intl.DateTimeFormat | undefined;

const calendarDate = {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
} as const;

export function formatBrl(value: number): string {
  return (brlFormatter ??= new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })).format(value);
}

/** Reads an amount typed the Brazilian way ("1.234,56", with or without "R$"); anything else is 0. */
export function parseBrl(input: string): number {
  const value = input.trim().replace(/^R\$\s*/, '');
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{0,2})?$/.test(value)) return 0;
  return Number(value.replace(/\./g, '').replace(',', '.'));
}

export function formatNumberPtBr(value: number): string {
  return (numberFormatter ??= new Intl.NumberFormat('pt-BR')).format(value);
}

/** Calendar date of an instant as seen in Brasília. */
export function formatDrawDateBrasiliaPtBr(instant: string): string {
  return (brasiliaDateFormatter ??= new Intl.DateTimeFormat('pt-BR', {
    ...calendarDate,
    timeZone: 'America/Sao_Paulo',
  })).format(new Date(instant));
}

export function formatDrawWeekdayPtBr(isoDate: string): string {
  return (weekdayFormatter ??= new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    timeZone: 'UTC',
  })).format(new Date(`${isoDate}T12:00:00Z`));
}

/** Mega-Sena numbers are always written with two digits ("dezenas"). */
export function dezena(number: number): string {
  return String(number).padStart(2, '0');
}

const DECIMAL_FORMATTERS = new Map<number, Intl.NumberFormat>();

function getDecimalFormatter(maximumFractionDigits: number): Intl.NumberFormat {
  let formatter = DECIMAL_FORMATTERS.get(maximumFractionDigits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits });
    if (maximumFractionDigits >= 0 && maximumFractionDigits <= 20 && Number.isInteger(maximumFractionDigits)) {
      DECIMAL_FORMATTERS.set(maximumFractionDigits, formatter);
    }
  }
  return formatter;
}

/**
 * pt-BR decimal for rates and ratios. Interpolating a raw JS number renders
 * `3.19`, which is the en-US separator and reads as a thousands group here.
 */
export function formatDecimal(value: number, maximumFractionDigits: number = 2): string {
  return getDecimalFormatter(maximumFractionDigits).format(value);
}

function parseIsoDate(date: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) {
    throw new Error(`Invalid draw date: ${date}`);
  }

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error(`Invalid draw date: ${date}`);
  }

  return parsed;
}

export function toIsoDate(date: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    parseIsoDate(date);
    return date;
  }

  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date);
  if (!match) {
    throw new Error(`Invalid draw date: ${date}`);
  }

  const [, day, month, year] = match;
  const isoDate = `${year}-${month}-${day}`;
  parseIsoDate(isoDate);
  return isoDate;
}

export function formatDrawDatePtBr(date: string): string {
  return (drawDateFormatter ??= new Intl.DateTimeFormat('pt-BR', {
    ...calendarDate,
    timeZone: 'UTC',
  })).format(parseIsoDate(date));
}

export function formatPercentage(value: number, decimals: number = 1): string {
  return `${value.toFixed(decimals).replace('.', ',')}%`;
}
