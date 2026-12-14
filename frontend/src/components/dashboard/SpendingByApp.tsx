import React, { useState } from 'react';
import type { PaymentSource, StatementSummary } from '../../types/index.js';

const LABEL: Record<PaymentSource, string> = {
  'Google Pay': 'Google Pay',
  PhonePe: 'PhonePe',
  Paytm: 'Paytm',
  'Unknown/Other': 'Other',
};
const DOT: Record<PaymentSource, string> = {
  'Google Pay': '#7FB2F5',
  PhonePe: '#B59CF0',
  Paytm: '#F2C94C',
  'Unknown/Other': '#B9BBC1',
};

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

/** How much went through each UPI app and, when one is opened, where that app's money went. */
export const SpendingByApp: React.FC<{ sources: NonNullable<StatementSummary['sources']> }> = ({ sources }) => {
  const [open, setOpen] = useState<PaymentSource | null>(sources.find((s) => s.source !== 'Unknown/Other')?.source ?? null);

  return (
    <ul className="space-y-1">
      {sources.map((s) => {
        const isOpen = open === s.source;
        const listId = `app-${s.source.replace(/\W/g, '')}`;
        return (
          <li key={s.source}>
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={listId}
              onClick={() => setOpen(isOpen ? null : s.source)}
              className="w-full min-h-[44px] py-2 text-left cursor-pointer"
            >
              <span className="flex items-center justify-between gap-3 text-body-sm">
                <span className="flex items-center gap-2 text-text-primary font-medium">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: DOT[s.source] }} aria-hidden="true" />
                  {LABEL[s.source]}
                </span>
                <span className="flex items-center gap-1 text-text-secondary tabular-nums">
                  {rupees(s.amount)} · {s.percent}%
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{isOpen ? 'expand_less' : 'expand_more'}</span>
                </span>
              </span>
              <span className="mt-1.5 block h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                <span className="block h-full rounded-full" style={{ width: `${Math.max(s.percent, 2)}%`, background: DOT[s.source] }} />
              </span>
            </button>
            {isOpen && (
              <div id={listId} className="mb-2 rounded-2xl bg-surface-container-high px-4 py-3">
                {s.source === 'Unknown/Other' && (
                  <p className="mb-2 text-metadata text-text-secondary">Cards, cash, bank transfers, and UPI payments where your bank doesn't say which app you used.</p>
                )}
                <ul className="space-y-2">
                  {s.merchants.map((m) => (
                    <li key={m.merchant} className="flex items-center justify-between gap-3 text-body-sm">
                      <span className="min-w-0 truncate text-text-primary">
                        {m.merchant}
                        {m.count > 1 && <span className="text-text-secondary"> · {m.count} times</span>}
                      </span>
                      <span className="shrink-0 text-text-secondary tabular-nums">{rupees(m.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default SpendingByApp;
