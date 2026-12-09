import React from 'react';

interface Props {
  /** Debit transactions in the period (the same list the totals are built from). */
  transactions: Array<{ transaction_date: string; amount: number }>;
  startDate: string;
  endDate: string;
}

const DAY_MS = 86_400_000;
const toDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const shortDate = (ms: number) =>
  new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const compactRupees = (n: number) =>
  n >= 100_000 ? `₹${+(n / 100_000).toFixed(1)}L` : n >= 1000 ? `₹${+(n / 1000).toFixed(1)}k` : `₹${Math.round(n)}`;

/** Smooth path through the points without overshooting (monotone cubic). */
function smoothPath(points: Array<[number, number]>): string {
  if (points.length < 2) return '';
  const n = points.length;
  const dx = points.slice(1).map((p, i) => p[0] - points[i][0]);
  const slope = points.slice(1).map((p, i) => (p[1] - points[i][1]) / dx[i]);
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    return slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  });
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const h = dx[i] / 3;
    d += ` C${x0 + h},${y0 + tangent[i] * h} ${x1 - h},${y1 - tangent[i + 1] * h} ${x1},${y1}`;
  }
  return d;
}

/**
 * Cumulative spending through the period, one point per day. Rendered only
 * when the period spans at least two days with spending in it.
 */
export const SpendingLineChart: React.FC<Props> = ({ transactions, startDate, endDate }) => {
  const start = toDay(startDate);
  const end = toDay(endDate);
  const days = Math.round((end - start) / DAY_MS) + 1;
  const daysWithSpend = new Set(transactions.map((t) => t.transaction_date.slice(0, 10))).size;
  if (days < 2 || daysWithSpend < 2) return null;

  const perDay = new Array<number>(days).fill(0);
  for (const t of transactions) {
    const i = Math.round((toDay(t.transaction_date.slice(0, 10)) - start) / DAY_MS);
    if (i >= 0 && i < days) perDay[i] += t.amount;
  }
  let running = 0;
  const cumulative = perDay.map((v) => (running += v));
  const total = cumulative[days - 1];

  const W = 300;
  const H = 150;
  const top = 8;
  const points: Array<[number, number]> = cumulative.map((v, i) => [
    (i / (days - 1)) * W,
    top + (1 - v / total) * (H - top),
  ]);
  const line = smoothPath(points);
  const ticks = [total, total / 2, 0];

  return (
    <figure
      className="mt-4"
      aria-label={`Spending added up day by day from ${shortDate(start)} to ${shortDate(end)}, reaching ${compactRupees(total)}`}
    >
      <div className="flex gap-3">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="flex-1 min-w-0 w-full h-40 overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id="spend-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1={W} y1={0} x2={W} y2={H} stroke="rgba(255,255,255,0.18)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
          <line x1={0} y1={H} x2={W} y2={H} stroke="rgba(255,255,255,0.12)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
          <path d={`${line} L${W},${H} L0,${H} Z`} fill="url(#spend-fill)" />
          <path d={line} fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="flex flex-col justify-between text-body-sm text-text-secondary text-right shrink-0 h-40">
          {ticks.map((v, i) => (
            <span key={i}>{compactRupees(v)}</span>
          ))}
        </div>
      </div>
      <figcaption className="flex justify-between text-body-sm text-text-secondary mt-3 pr-12">
        <span>{shortDate(start)}</span>
        <span>{shortDate(end)}</span>
      </figcaption>
    </figure>
  );
};

export default SpendingLineChart;
