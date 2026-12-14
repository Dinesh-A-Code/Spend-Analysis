import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api.js';
import { Amount } from '../common/Amount.js';
import { SpendingByApp } from './SpendingByApp.js';
import { CATEGORY_COLORS } from './categoryColors.js';
import type { StatementSummary } from '../../types/index.js';

const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtMonth = (ym: string) =>
  new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' });

/** Home card: spending from the bank statement the user uploaded, split by category. */
export const StatementSummaryCard: React.FC = () => {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<StatementSummary | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.getStatementSummary()
      .then((r) => { if (!cancelled) setSummary(r.summary); })
      .catch(() => { /* the card is optional; the rest of home still works */ });
    return () => { cancelled = true; };
  }, []);

  if (!summary) return null;

  const maxMonth = Math.max(...summary.monthly.map((m) => m.spent), 1);
  const categories = showAll ? summary.categories : summary.categories.slice(0, 5);

  return (
    <section aria-label="Past spending from your statement" className="ui-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-body-lg font-semibold text-text-primary">Your past spending</h2>
          <p className="mt-0.5 text-metadata text-text-secondary">
            {fmtDate(summary.startDate)} – {fmtDate(summary.endDate)} · {summary.transactionCount.toLocaleString('en-IN')} transactions
          </p>
        </div>
        <span className="badge bg-pastel-blue shrink-0">From statement</span>
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <p className="text-metadata text-text-secondary">Total spent</p>
          <p className="text-[28px] leading-9 font-semibold tracking-tight text-text-primary">
            <Amount value={summary.totalSpent} />
          </p>
        </div>
        {summary.totalIncome > 0 && (
          <div className="text-right">
            <p className="text-metadata text-text-secondary">Money in</p>
            <p className="text-body-lg font-medium text-status-success"><Amount value={summary.totalIncome} /></p>
          </div>
        )}
      </div>

      {summary.monthly.length > 1 && (
        <div className="mt-5" aria-label="Spending by month">
          <div className="flex items-end gap-1.5 h-20">
            {summary.monthly.map((m) => (
              <div key={m.month} className="flex-1 flex flex-col items-center justify-end h-full gap-1" title={`${fmtMonth(m.month)}: ₹${Math.round(m.spent).toLocaleString('en-IN')}`}>
                <div className="w-full rounded-t-md bg-primary/80" style={{ height: `${Math.max(6, (m.spent / maxMonth) * 100)}%` }} />
              </div>
            ))}
          </div>
          <div className="flex gap-1.5 mt-1.5">
            {summary.monthly.map((m) => (
              <span key={m.month} className="flex-1 text-center text-[10px] text-text-metadata">{fmtMonth(m.month)}</span>
            ))}
          </div>
        </div>
      )}

      {summary.sources && summary.sources.length > 0 && (
        <div className="mt-5">
          <h3 className="mb-1 text-body-sm font-semibold text-text-primary">By UPI app</h3>
          <SpendingByApp sources={summary.sources} />
        </div>
      )}

      <div className="mt-5 space-y-3">
        <h3 className="text-body-sm font-semibold text-text-primary">By category</h3>
        {categories.map((c) => (
          <div key={c.category}>
            <div className="flex items-center justify-between text-body-sm">
              <span className="flex items-center gap-2 text-text-primary">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: CATEGORY_COLORS[c.category] ?? '#8E9192' }} aria-hidden="true" />
                {c.category}
              </span>
              <span className="text-text-secondary tabular-nums">
                ₹{Math.round(c.amount).toLocaleString('en-IN')} · {c.percent}%
              </span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${Math.max(c.percent, 2)}%`, background: CATEGORY_COLORS[c.category] ?? '#8E9192' }} />
            </div>
          </div>
        ))}
        {summary.categories.length > 5 && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="text-body-sm font-medium text-accent-insight-blue cursor-pointer">
            {showAll ? 'Show less' : `Show all ${summary.categories.length} categories`}
          </button>
        )}
      </div>

      {summary.topMerchants.length > 0 && (
        <div className="mt-5 pt-4 border-t border-border-subtle">
          <p className="text-metadata text-text-secondary uppercase tracking-wider">Top merchants</p>
          <ul className="mt-2 space-y-2">
            {summary.topMerchants.map((m) => (
              <li key={m.merchant} className="flex items-center justify-between text-body-sm">
                <span className="text-text-primary truncate pr-3">{m.merchant}</span>
                <span className="text-text-secondary tabular-nums shrink-0">₹{Math.round(m.amount).toLocaleString('en-IN')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        onClick={() => navigate('/import-statement')}
        className="mt-5 w-full h-11 rounded-full border border-outline-variant text-body-sm font-medium text-text-primary hover:bg-surface-container-high active:scale-[0.98] transition cursor-pointer"
      >
        Add another statement
      </button>
    </section>
  );
};

export default StatementSummaryCard;
