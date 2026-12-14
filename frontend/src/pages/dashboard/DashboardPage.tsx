import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { api } from '../../services/api.js';
import { EmptyDashboard } from '../../components/dashboard/EmptyDashboard.js';
import { PaymentSourceDrillDownSheet } from '../../components/dashboard/PaymentSourceDrillDownSheet.js';
import { SpendingLineChart } from '../../components/dashboard/SpendingLineChart.js';
import { Amount } from '../../components/common/Amount.js';
import { CATEGORY_COLORS } from '../../components/dashboard/categoryColors.js';
import { StatementSummaryCard } from '../../components/dashboard/StatementSummaryCard.js';
import { MonthPaceNote } from '../../components/dashboard/MonthPaceNote.js';
import { BellButton } from '../../components/notifications/NotificationPanel.js';
import { useCloseOnBack } from '../../services/backButton.js';
import { useAnchorDate, todayIso } from '../../services/anchorDate.js';
import { useOnRefresh } from '../../services/refresh.js';
import { LoadError } from '../../components/common/LoadError.js';
import type {
  Period,
  PaymentSource,
  UPISpendingAnalysisResponse,
  AIInsight,
  BudgetOverview,
  BudgetPlanComparison,
} from '../../types/index.js';

export const DashboardPage: React.FC = () => {
  const { user, hasConnectedAccount, accounts } = useAuth();
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>('daily');
  const [analyticsData, setAnalyticsData] = useState<UPISpendingAnalysisResponse | null>(null);
  const [insights, setInsights] = useState<AIInsight[]>([]);
  const [budget, setBudget] = useState<BudgetOverview | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<boolean>(false);
  const anchor = useAnchorDate();
  const [selectedPaymentSource, setSelectedPaymentSource] = useState<PaymentSource | null>(null);
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  useCloseOnBack(periodMenuOpen, () => setPeriodMenuOpen(false));

  const firstName = user?.name ? user.name.split(' ')[0] : 'there';

  const loadDashboardData = useCallback(async () => {
    if (!hasConnectedAccount || accounts.length === 0) {
      setIsLoading(false);
      return;
    }

    if (anchor === null) return; // still finding out which date to open on
    try {
      setIsLoading(true);
      setLoadError(false);
      const [upiResponse, insightsResponse, budgetResponse] = await Promise.all([
        api.getUPIAnalysis(period, anchor),
        api.getInsights(),
        api.getBudgets(anchor).catch(() => null), // Home still works without the plan note
      ]);

      setAnalyticsData(upiResponse);
      setBudget(budgetResponse);
      setInsights(insightsResponse.insights.filter((i) => !i.is_dismissed));
      // Warm the other main screens so switching tabs is instant
      api.prefetchMainScreens(anchor);
    } catch {
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [hasConnectedAccount, accounts.length, period, anchor]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);
  useOnRefresh(loadDashboardData);

  // If no account connected, render empty state
  if (!hasConnectedAccount || accounts.length === 0) {
    return <EmptyDashboard />;
  }

  if (loadError && !analyticsData) {
    return (
      <div className="pt-16">
        <LoadError onRetry={loadDashboardData} />
      </div>
    );
  }

  if ((isLoading || anchor === null) && !analyticsData) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3 text-text-secondary">
        <span className="material-symbols-outlined text-4xl animate-spin text-accent-insight-blue">
          progress_activity
        </span>
        <p className="text-body-sm">Loading your spending analysis...</p>
      </div>
    );
  }

  const totalSpending = analyticsData?.total_spending ?? 0;
  const upiSources = analyticsData?.upi_source_breakdown ?? {
    'Google Pay': 0,
    PhonePe: 0,
    Paytm: 0,
    'Unknown/Other': 0,
  };

  const categoryBreakdown = analyticsData?.category_breakdown ?? {};
  const contributingTransactions = analyticsData?.contributing_transactions ?? [];

  // Robust parsing of plan_comparison (handles array or Record)
  const planComparisonList: BudgetPlanComparison[] = Array.isArray(analyticsData?.plan_comparison)
    ? (analyticsData.plan_comparison as BudgetPlanComparison[])
    : Object.entries(analyticsData?.plan_comparison || {}).map(([category, details]) => {
        const d = details as Record<string, unknown>;
        return {
          category,
          limit_amount: (d.budget_limit ?? d.limit_amount ?? 0) as number,
          actual_month_to_date: (d.actual_month_to_date ?? 0) as number,
          variance: (d.variance ?? 0) as number,
          status: (d.over_budget ? 'over_budget' : (d.status ?? 'under_budget')) as
            | 'over_budget'
            | 'at_budget'
            | 'under_budget',
        };
      });

  // The dashboard has room for three plans: show the ones closest to (or past)
  // their limit, so over-budget categories are never hidden by alphabetical order.
  const usageRatio = (p: BudgetPlanComparison) =>
    p.limit_amount > 0 ? p.actual_month_to_date / p.limit_amount : 0;
  const topPlans = [...planComparisonList].sort((a, b) => usageRatio(b) - usageRatio(a)).slice(0, 3);

  // Dynamic Category Calculation & Percentage Formatting
  const categoriesEntries = Object.entries(categoryBreakdown).filter(([, amount]) => amount > 0);
  const totalCatSpend = categoriesEntries.reduce((sum, [, amount]) => sum + amount, 0);

  const formatPercentage = (amount: number, total: number): string => {
    if (total <= 0) return '0%';
    const pct = (amount / total) * 100;
    return pct % 1 === 0 ? `${pct.toFixed(0)}%` : `${pct.toFixed(1)}%`;
  };

  // Generate Conic Gradient for Donut Chart dynamically from verified database amounts
  let gradientString = '#8E9192 0% 100%';
  if (totalCatSpend > 0) {
    let currentDeg = 0;
    const gradientParts: string[] = [];
    categoriesEntries.forEach(([cat, amount]) => {
      const color = CATEGORY_COLORS[cat] || '#8E9192';
      const pct = (amount / totalCatSpend) * 100;
      const nextDeg = currentDeg + pct;
      gradientParts.push(`${color} ${currentDeg.toFixed(2)}% ${nextDeg.toFixed(2)}%`);
      currentDeg = nextDeg;
    });
    gradientString = gradientParts.join(', ');
  }

  const periodTitle =
    period === 'daily' ? (anchor === null || anchor === todayIso() ? "Today's spending" : 'Latest day\'s spending') : period === 'weekly' ? "This week's spending" : "This month's spending";

  // Period label comes from the dates the API used, never from fixed text
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });
  const startDate = analyticsData?.startDate;
  const endDate = analyticsData?.endDate;
  const periodLabel = !startDate || !endDate
    ? ''
    : period === 'daily'
      ? fmt(startDate, { day: 'numeric', month: 'short', year: 'numeric' })
      : period === 'weekly'
        ? `${fmt(startDate, { day: 'numeric', month: 'short' })} – ${fmt(endDate, { day: 'numeric', month: 'short' })}`
        : fmt(startDate, { month: 'long', year: 'numeric' });
  // The chart stops at the anchor date: days after it have not happened yet
  const chartEnd = endDate && analyticsData?.date && analyticsData.date < endDate ? analyticsData.date : endDate;

  const PERIODS: Array<{ id: Period; label: string }> = [
    { id: 'daily', label: 'Daily' },
    { id: 'weekly', label: 'Weekly' },
    { id: 'monthly', label: 'Monthly' },
  ];
  const periodName = PERIODS.find((p) => p.id === period)?.label ?? 'Monthly';

  const SOURCES: Array<{ id: PaymentSource; label: string; badge: string }> = [
    { id: 'Google Pay', label: 'GPay', badge: 'bg-pastel-blue' },
    { id: 'PhonePe', label: 'PhonePe', badge: 'bg-[#EAE2FF]' },
    { id: 'Paytm', label: 'Paytm', badge: 'bg-pastel-yellow' },
    { id: 'Unknown/Other', label: 'Other', badge: 'bg-surface-container-highest' },
  ];
  const visibleSources = SOURCES.filter((s) => s.id !== 'Unknown/Other' || upiSources['Unknown/Other'] > 0);

  const recentTransactions = [...contributingTransactions]
    .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.id - a.id)
    .slice(0, 4);

  return (
    <div className="flex flex-col flex-1 w-full antialiased pb-12">
      <main className="space-y-4 max-w-4xl mx-auto w-full">
        {/* Header panel: total for the period */}
        <section className="ui-panel mx-2 mt-2 px-4 pt-4 pb-7 text-center">
          <div className="flex justify-end items-center">
            <BellButton className="icon-btn w-12 h-12 active:scale-95 transition-transform cursor-pointer" />
          </div>
          <p className="mt-2 text-body-sm text-on-surface-variant">Hello, {firstName}</p>
          <p className="mt-3 text-body-sm font-medium text-text-primary">{periodTitle}</p>
          <h1 className="mt-1 text-[40px] leading-[48px] font-semibold tracking-tight text-text-primary">
            <Amount value={totalSpending} />
          </h1>

          {/* Period dropdown */}
          <div className="relative inline-block mt-3">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={periodMenuOpen}
              aria-label={`Period: ${periodName}`}
              onClick={() => setPeriodMenuOpen((open) => !open)}
              className="chip cursor-pointer"
            >
              {periodName}
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {periodMenuOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>
            {periodMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" aria-hidden="true" onClick={() => setPeriodMenuOpen(false)} />
                <ul role="listbox" aria-label="Period" className="absolute left-1/2 -translate-x-1/2 top-full mt-2 z-50 w-40 ui-card rounded-2xl p-2 text-left">
                  {PERIODS.map((p) => {
                    const selected = p.id === period;
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            setPeriod(p.id);
                            setPeriodMenuOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-body-sm text-text-primary hover:bg-surface-container-high cursor-pointer"
                        >
                          <span
                            className={`w-4 h-4 rounded-full border-2 shrink-0 ${selected ? 'border-text-primary bg-text-primary shadow-[inset_0_0_0_2px_#fff]' : 'border-outline-variant bg-surface-container-highest'}`}
                            aria-hidden="true"
                          />
                          {p.label}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
          {periodLabel && (
            <div className="mt-3">
              <span className="badge bg-pastel-green">{periodLabel}</span>
            </div>
          )}
        </section>

        <div className="px-margin-mobile space-y-4">
          {/* This month's plan: only while there is still time to act on it */}
          {budget?.pace?.is_current && budget.total_budget > 0 && (
            <button
              type="button"
              onClick={() => navigate('/budget')}
              className="ui-card w-full p-5 flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] transition-transform"
            >
              <MonthPaceNote overview={budget} />
              <span className="material-symbols-outlined text-text-secondary" aria-hidden="true">chevron_right</span>
            </button>
          )}

          <StatementSummaryCard />

          {/* Where you paid */}
          <section aria-label="Where you paid" className="flex overflow-x-auto gap-3 no-scrollbar -mx-margin-mobile px-margin-mobile scroll-px-margin-mobile snap-x py-3 -my-3">
            {visibleSources.map((s) => {
              const share = totalSpending > 0 ? Math.round((upiSources[s.id] / totalSpending) * 100) : 0;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedPaymentSource(s.id)}
                  className="ui-card rounded-3xl min-w-[160px] flex-1 p-4 text-left snap-start transition-transform active:scale-[0.97] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-body-sm font-medium text-text-primary">{s.label}</span>
                    <span className={`badge ${s.badge}`}>{share}%</span>
                  </div>
                  <p className="mt-4 text-[22px] leading-7 font-semibold text-text-primary">
                    <Amount value={upiSources[s.id]} />
                  </p>
                </button>
              );
            })}
          </section>

          {/* Spending through the period */}
          {startDate && chartEnd && contributingTransactions.length > 0 && period !== 'daily' && (
            <section className="ui-card p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-body-lg font-semibold text-text-primary">Spending over time</h2>
                {periodLabel && <span className="text-body-sm text-text-secondary">{periodLabel}</span>}
              </div>
              <SpendingLineChart transactions={contributingTransactions} startDate={startDate} endDate={chartEnd} />
            </section>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Categories donut */}
            <section className="ui-card p-5">
              <h2 className="text-body-lg font-semibold text-text-primary mb-5">Categories</h2>
              <div className="flex items-center justify-between">
                <div className="relative w-32 h-32 shrink-0">
                  <div
                    className="absolute inset-0 rounded-full"
                    style={{
                      background: `conic-gradient(${gradientString})`,
                      WebkitMask: 'radial-gradient(farthest-side, transparent 76%, #000 77%)',
                      mask: 'radial-gradient(farthest-side, transparent 76%, #000 77%)',
                    }}
                  />
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-metadata text-text-secondary">Spent</span>
                    <span className="text-body-sm font-semibold text-text-primary">
                      ₹{totalCatSpend.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
                <div className="space-y-3 flex-1 ml-6">
                  {categoriesEntries.length === 0 ? (
                    <p className="text-body-sm text-text-secondary">No category data for this period.</p>
                  ) : (
                    categoriesEntries.slice(0, 4).map(([cat, amount]) => (
                      <div key={cat} className="flex items-center justify-between text-body-sm">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: CATEGORY_COLORS[cat] || '#8E9192' }} />
                          <span className="text-text-primary">{cat}</span>
                        </div>
                        <span className="text-text-secondary">{formatPercentage(amount, totalCatSpend)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>

            {/* Spending plan, or an invitation to set one */}
            {planComparisonList.length === 0 ? (
              <section className="ui-card p-5 flex flex-col gap-4">
                <h2 className="text-body-lg font-semibold text-text-primary">Track your spending in more detail?</h2>
                <p className="text-body-sm text-text-secondary">
                  Set a monthly spending target for each category and see how close you are.
                </p>
                <button type="button" onClick={() => navigate('/budget')} className="btn-primary self-end px-5 py-3 text-body-sm cursor-pointer active:scale-[0.98] transition-transform">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">track_changes</span>
                  Set targets
                </button>
              </section>
            ) : (
              <section className="ui-card p-5 flex flex-col gap-4">
                <h2 className="text-body-lg font-semibold text-text-primary">Spending plan</h2>
                {topPlans.map((plan) => {
                  const isOver = plan.status === 'over_budget';
                  const pct =
                    plan.limit_amount > 0
                      ? Math.min(100, Math.round((plan.actual_month_to_date / plan.limit_amount) * 100))
                      : 100;
                  return (
                    <div key={plan.category}>
                      <div className="flex justify-between text-body-sm mb-2">
                        <span className="text-text-primary font-medium">{plan.category}</span>
                        <span className={isOver ? 'text-status-error font-semibold' : 'text-text-secondary'}>
                          ₹{plan.actual_month_to_date.toLocaleString('en-IN')} / ₹{plan.limit_amount.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="h-2 w-full bg-surface-container-highest rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${isOver ? 'bg-status-error' : 'bg-text-primary'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                <button type="button" onClick={() => navigate('/budget')} className="btn-primary self-end px-5 py-3 text-body-sm cursor-pointer active:scale-[0.98] transition-transform">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">tune</span>
                  Manage plan
                </button>
              </section>
            )}
          </div>

          {/* Transactions in the period */}
          {recentTransactions.length > 0 && (
            <section className="ui-card p-5">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-headline-md font-semibold text-text-primary">Transactions</h2>
                <button type="button" onClick={() => navigate('/transactions')} className="text-body-sm text-text-secondary underline underline-offset-2 cursor-pointer">
                  See All
                </button>
              </div>
              <ul>
                {recentTransactions.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 py-2.5">
                    <span className="w-10 h-10 rounded-full bg-pastel-red flex items-center justify-center shrink-0" aria-hidden="true">
                      <span className="material-symbols-outlined text-[20px] text-[#B42318]">north_east</span>
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-body-sm font-semibold text-text-primary truncate">{t.merchant || t.description}</p>
                      <p className="text-metadata text-text-secondary">
                        {fmt(t.transaction_date, { day: 'numeric', month: 'short' })} · {t.payment_source}
                      </p>
                    </div>
                    <span className="text-body-sm font-semibold text-text-primary">
                      <Amount value={t.amount} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Insights */}
          {insights.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-headline-md font-semibold text-text-primary">Insights</h2>
              <div className="flex overflow-x-auto gap-3 py-3 -my-3 no-scrollbar -mx-margin-mobile px-margin-mobile scroll-px-margin-mobile md:mx-0 md:px-0 snap-x">
                {insights.map((insight) => {
                  const isWarning = insight.insight_type === 'Alert' || insight.category === 'Food_Plan_Exceeded';
                  return (
                    <div key={insight.id} className="ui-card rounded-3xl min-w-[280px] max-w-[320px] p-4 snap-center flex items-start gap-3">
                      <span
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${isWarning ? 'bg-pastel-yellow' : 'bg-pastel-blue'}`}
                      >
                        <span
                          className={`material-symbols-outlined text-[20px] icon-filled ${isWarning ? 'text-[#A15C07]' : 'text-[#1D4ED8]'}`}
                          aria-hidden="true"
                        >
                          {isWarning ? 'warning' : 'lightbulb'}
                        </span>
                      </span>
                      <p className="text-body-sm leading-snug text-on-surface-variant">{insight.insight_text}</p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Payment Source Drill-Down Bottom Sheet */}
      <PaymentSourceDrillDownSheet
        isOpen={selectedPaymentSource !== null}
        onClose={() => setSelectedPaymentSource(null)}
        paymentSource={selectedPaymentSource}
        period={period}
        totalSourceSpend={
          selectedPaymentSource ? upiSources[selectedPaymentSource] || 0 : 0
        }
        totalPeriodSpend={totalSpending}
        transactions={contributingTransactions}
      />
    </div>
  );
};

export default DashboardPage;
