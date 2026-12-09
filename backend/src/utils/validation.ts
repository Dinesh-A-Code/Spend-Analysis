import { type Period } from '../types/index.js';

/** True for a real calendar date written as YYYY-MM-DD. */
export function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** True for a supported analytics period; 'all' only when the endpoint allows it. */
export function isValidPeriod(value: unknown, allowAll = false): value is Period | 'all' {
  return value === 'daily' || value === 'weekly' || value === 'monthly' || (allowAll && value === 'all');
}
