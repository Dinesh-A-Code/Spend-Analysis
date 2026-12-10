/** Rupees for lists and totals: whole amounts have no decimals, anything with paise always shows two (₹85.50, never ₹85.5). */
export function formatRupees(value: number): string {
  const whole = Math.abs(value % 1) < 0.005;
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
}
