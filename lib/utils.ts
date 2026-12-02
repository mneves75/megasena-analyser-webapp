import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Rounds a number to a specified number of decimal places
 * @param value The number to round
 * @param decimals Number of decimal places (default: 2)
 * @returns Rounded number
 * @example
 * roundTo(3.14159, 2) // 3.14
 * roundTo(42.999, 0) // 43
 */
export function roundTo(value: number, decimals: number = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export {
  formatBrl as formatCurrency,
  formatDrawDatePtBr as formatDate,
  formatNumberPtBr as formatNumber,
  formatDecimal,
  formatPercentage,
  toIsoDate,
} from './format';
