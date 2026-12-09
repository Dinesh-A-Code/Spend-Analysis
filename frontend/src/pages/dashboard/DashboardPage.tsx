import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { api } from '../../services/api.js';
import { EmptyDashboard } from '../../components/dashboard/EmptyDashboard.js';
import { PaymentSourceDrillDownSheet } from '../../components/dashboard/PaymentSourceDrillDownSheet.js';
import { SpendingLineChart } from '../../components/dashboard/SpendingLineChart.js';
import type {
  Period,
  PaymentSource,
  UPISpendingAnalysisResponse,
  AIInsight,
  BudgetPlanComparison,
} from '../../types/index.js';

const CATEGORY_COLORS: Record<string, string> = {
  Food: '#EF4444',
  Shopping: '#3B82F6',
  Transport: '#10B981',
  Bills: '#F59E0B',
  Subscriptions: '#8B5CF6',
  Entertainment: '#EC4899',
  Health: '#14B8A6',
  Investments: '#6366F1',
  Education: '#F97316',
  Other: '#8E9192',
};

export const DashboardPage: React.FC = () => {
  const { user, hasConnectedAccount, accounts } = useAuth();
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>('daily');
  const [analyticsData, setAnalyticsData] = useState<UPISpendingAnalysisResponse | null>(null);
  const [insights, setInsights] = useState<AIInsight[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedPaymentSource, setSelectedPaymentSource] = useState<PaymentSource | null>(null);

  const firstName = user?.name ? user.name.split(' ')[0] : 'there';
  const initial = user?.name ? user.name.charAt(0).toUpperCase() : 'U';

  const loadDashboardData = useCallback(async () => {
    if (!hasConnectedAccount || accounts.length === 0) {
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      const [upiResponse, insightsResponse] = await Promise.all([
        api.getUPIAnalysis(period, '2026-08-31'),
        api.getInsights(),
      ]);

      setAnalyticsData(upiResponse);
      setInsights(insightsResponse.insights.filter((i) => !i.is_dismissed));
    } catch {
      // Graceful fallback
    } finally {
      setIsLoading(false);
    }
  }, [hasConnectedAccount, accounts.length, period]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  // If no account connected, render empty state
  if (!hasConnectedAccount || accounts.length === 0) {
    return <EmptyDashboard />;
  }

  if (isLoading && !analyticsData) {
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
    period === 'daily' ? "Today's spending" : period === 'weekly' ? "This week's spending" : "This month's spending";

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

  const PERIODS: Array<{ id: Period; label: string; icon: string }> = [
    { id: 'daily', label: 'Daily', icon: 'today' },
    { id: 'weekly', label: 'Weekly', icon: 'date_range' },
    { id: 'monthly', label: 'Monthly', icon: 'calendar_month' },
  ];

  const SOURCES: Array<{ id: PaymentSource; label: string; icon: string; color: string }> = [
    { id: 'Google Pay', label: 'GPay', icon: 'account_balance_wallet', color: '#3B82F6' },
    { id: 'PhonePe', label: 'PhonePe', icon: 'payments', color: '#8B5CF6' },
    { id: 'Paytm', label: 'Paytm', icon: 'qr_code_scanner', color: '#06B6D4' },
    { id: 'Unknown/Other', label: 'Other', icon: 'help_outline', color: '#919095' },
  ];
  const visibleSources = SOURCES.filter((s) => s.id !== 'Unknown/Other' || upiSources['Unknown/Other'] > 0);

  return (
    <div className="flex flex-col flex-1 w-full antialiased pb-12">
      {/* Top App Bar */}
      <header className="flex justify-between items-center w-full px-margin-mobile py-4 bg-background/90 backdrop-blur-md top-0 z-40 sticky">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-orange-400 via-orange-600 to-rose-700 flex items-center justify-center text-lg font-semibold text-white shadow-[0_4px_14px_rgba(234,88,12,0.35)]">
            {initial}
          </div>
          <div>
            <p className="text-body-sm text-text-secondary">Hello, {firstName}</p>
            <h1 className="text-headline-md font-semibold text-text-primary">Spend Analysis</h1>
          </div>
        </div>
        <button type="button" aria-label="Notifications" className="icon-btn w-12 h-12 active:scale-95 transition-transform cursor-pointer">
          <span className="material-symbols-outlined text-xl" aria-hidden="true">notifications</span>
        </button>
      </header>

      <main className="px-margin-mobile space-y-5 max-w-4xl mx-auto w-full mt-1">
        {/* Period chips */}
        <div className="flex gap-2" role="tablist" aria-label="Period">
          {PERIODS.map((p) => {
            const isActive = period === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setPeriod(p.id)}
                className={`chip cursor-pointer ${isActive ? 'chip-active' : ''}`}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{p.icon}</span>
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Spending card with cumulative chart */}
        <section className="card-glass p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-body-sm text-text-secondary">{periodTitle}</p>
              <h2 className="mt-1 text-[34px] leading-[40px] font-light tracking-tight text-text-primary">
                <span className="text-text-secondary">₹</span>
                {totalSpending.toLocaleString('en-IN')}
              </h2>
            </div>
            {periodLabel && (
              <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-body-sm text-on-surface-variant">
                {periodLabel}
              </span>
            )}
          </div>
          {startDate && chartEnd && (
            <SpendingLineChart transactions={contributingTransactions} startDate={startDate} endDate={chartEnd} />
          )}
        </section>

        {/* Where you paid */}
        <section className="space-y-3">
          <h3 className="text-headline-md font-semibold text-text-primary">Where you paid</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {visibleSources.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedPaymentSource(s.id)}
                className="card-glass rounded-3xl p-4 text-left transition-transform active:scale-[0.97] cursor-pointer"
              >
                <div className="flex items-center gap-2.5 mb-4">
                  <span
                    className="w-9 h-9 rounded-full flex items-center justify-center border border-white/10"
                    style={{ background: `${s.color}22` }}
                  >
                    <span className="material-symbols-outlined text-[18px]" style={{ color: s.color }} aria-hidden="true">
                      {s.icon}
                    </span>
                  </span>
                  <span className="text-body-sm font-medium text-on-surface">{s.label}</span>
                </div>
                <p className="text-[22px] leading-7 font-light text-text-primary">
                  <span className="text-text-secondary">₹</span>
                  {upiSources[s.id].toLocaleString('en-IN')}
                </p>
              </button>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Categories donut */}
          <section className="card-glass p-6">
            <h3 className="text-headline-md font-semibold text-text-primary mb-6">Categories</h3>
            <div className="flex items-center justify-between">
              <div className="relative w-32 h-32 shrink-0">
                <div
                  className="absolute inset-0 rounded-full"
                  style={{
                    background: `conic-gradient(${gradientString})`,
                    WebkitMask: 'radial-gradient(farthest-side, transparent 74%, #000 75%)',
                    mask: 'radial-gradient(farthest-side, transparent 74%, #000 75%)',
                  }}
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-metadata text-text-secondary">Spent</span>
                  <span className="text-body-sm font-medium text-text-primary">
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
                      <span className="text-on-surface-variant">{formatPercentage(amount, totalCatSpend)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>

          {/* Spending plan, or an invitation to set one */}
          {planComparisonList.length === 0 ? (
            <section className="card-glass p-6 flex flex-col gap-4">
              <div className="flex items-start gap-3">
                <span className="icon-btn w-11 h-11 shrink-0">
                  <span className="material-symbols-outlined text-xl" aria-hidden="true">track_changes</span>
                </span>
                <h3 className="text-headline-md font-normal text-text-primary leading-snug">
                  Track your spending in more detail?
                </h3>
              </div>
              <p className="text-body-sm text-text-secondary">
                Set a monthly spending target for each category and see how close you are.
              </p>
              <button type="button" onClick={() => navigate('/budget')} className="btn-silver w-full py-3.5 text-body-lg cursor-pointer active:scale-[0.98] transition-transform">
                Set Category Targets
              </button>
            </section>
          ) : (
            <section className="card-glass p-6 flex flex-col gap-5">
              <h3 className="text-headline-md font-semibold text-text-primary">Spending Plan</h3>
              {topPlans.map((plan) => {
                const isOver = plan.status === 'over_budget';
                const pct =
                  plan.limit_amount > 0
                    ? Math.min(100, Math.round((plan.actual_month_to_date / plan.limit_amount) * 100))
                    : 100;
                return (
                  <div key={plan.category}>
                    <div className="flex justify-between text-body-sm mb-2">
                      <span className="text-on-surface font-medium">{plan.category}</span>
                      <span className={isOver ? 'text-status-error font-semibold' : 'text-on-surface-variant'}>
                        ₹{plan.actual_month_to_date.toLocaleString('en-IN')} / ₹{plan.limit_amount.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-white/[0.07] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${isOver ? 'bg-status-error' : 'bg-gradient-to-r from-zinc-300 to-white'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              <button type="button" onClick={() => navigate('/budget')} className="btn-silver w-full py-3 mt-1 text-body-sm cursor-pointer active:scale-[0.98] transition-transform">
                Manage spending plan
              </button>
            </section>
          )}
        </div>

        {/* Insights */}
        {insights.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-headline-md font-semibold text-text-primary">Insights</h3>
            <div className="flex overflow-x-auto gap-3 pb-2 no-scrollbar -mx-margin-mobile px-margin-mobile md:mx-0 md:px-0 snap-x">
              {insights.map((insight) => {
                const isWarning = insight.insight_type === 'Alert' || insight.category === 'Food_Plan_Exceeded';
                return (
                  <div key={insight.id} className="card-glass rounded-3xl min-w-[280px] max-w-[320px] p-4 snap-center flex items-start gap-3">
                    <span
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 border border-white/10 ${
                        isWarning ? 'bg-status-warning/15' : 'bg-white/[0.06]'
                      }`}
                    >
                      <span
                        className={`material-symbols-outlined text-[18px] icon-filled ${isWarning ? 'text-status-warning' : 'text-text-primary'}`}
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
