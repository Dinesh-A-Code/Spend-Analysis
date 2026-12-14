import React from 'react';
import type { BudgetOverview } from '../../types/index.js';

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

/** What the rest of this month looks like: how much can still be spent a day, and how it compares with last month. */
export const MonthPaceNote: React.FC<{ overview: BudgetOverview }> = ({ overview }) => {
  const { pace } = overview;
  if (!pace) return null;
  const { is_current, days_left, daily_allowance, spent_to_day, last_month_spent_to_day, compared_to_day } = pace;
  const over = overview.total_spent - overview.total_budget;
  const days = `${days_left} ${days_left === 1 ? 'day' : 'days'}`;
  const difference = spent_to_day - last_month_spent_to_day;

  return (
    <div className="space-y-1">
      {is_current && overview.total_budget > 0 && (
        over > 0 ? (
          <p className="text-body-lg font-semibold text-status-error">{rupees(over)} over your plan</p>
        ) : (
          <p className="text-body-lg font-semibold text-text-primary">
            {daily_allowance > 0 ? `You can spend ${rupees(daily_allowance)} a day` : 'Your plan is used up'}
          </p>
        )
      )}
      {is_current && overview.total_budget > 0 && (
        <p className="text-body-sm text-text-secondary">
          {daily_allowance > 0 ? `for the next ${days}, to stay in your plan` : `${days} left this month`}
        </p>
      )}
      {last_month_spent_to_day > 0 && (
        <p className="text-body-sm text-text-secondary">
          {Math.round(difference) === 0
            ? 'The same as last month'
            : `${rupees(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} than last month`}
          {is_current ? ` by day ${compared_to_day}` : ` up to day ${compared_to_day}`}
        </p>
      )}
    </div>
  );
};

export default MonthPaceNote;
