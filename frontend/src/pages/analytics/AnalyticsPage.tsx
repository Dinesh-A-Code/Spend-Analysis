import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api.js';
import { BellButton } from '../../components/notifications/NotificationPanel.js';
import { AnimatedNumber } from '../../components/common/AnimatedNumber.js';
import { CoverflowPicker } from '../../components/common/CoverflowPicker.js';
import { usePeriodPicker } from '../../services/usePeriodPicker.js';
import { useAnchorDate, todayIso } from '../../services/anchorDate.js';
import { useOnRefresh } from '../../services/refresh.js';
import { LoadError } from '../../components/common/LoadError.js';
import type {
  Period,
  UPISpendingAnalysisResponse,
  MonthlyTrendItem,
  AIInsight,
} from '../../types/index.js';

// Analysis anchor date. The demo/sandbox dataset is centred on this date
// (see AGENTS.md §14); swap for the current date once live data is used.
const CATEGORY_COLORS: Record<string, string> = {
  Food: '#3B82F6',
  Shopping: '#8B5CF6',
  Transport: '#10B981',
  Bills: '#F59E0B',
  Subscriptions: '#EC4899',
  Entertainment: '#6366F1',
  Health: '#14B8A6',
  Investments: '#10B981',
  Education: '#F97316',
  Other: '#8E9192',
};

export const AnalyticsPage: React.FC = () => {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>('daily');
  const [analyticsData, setAnalyticsData] = useState<UPISpendingAnalysisResponse | null>(null);
  const [trends, setTrends] = useState<MonthlyTrendItem[]>([]);
  const [insights, setInsights] = useState<AIInsight[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<boolean>(false);
  const anchor = useAnchorDate();
  const baseDate = anchor ?? todayIso();

  const { items: pickerItems, index: pickerIndex, setIndex: setPickerIndex, anchorDate } = usePeriodPicker(period, baseDate);
  const latestRequest = useRef(0);


  const loadAnalytics = useCallback(async () => {
    if (anchor === null) return; // still finding out which date to open on
    const requestId = ++latestRequest.current;
    try {
      setIsLoading(true);
      setLoadError(false);
      const [upiRes, trendsRes, insightsRes] = await Promise.all([
        api.getUPIAnalysis(period, anchorDate),
        api.getTrends(),
        api.getInsights(),
      ]);

      // A slower, older answer must not overwrite the date the user has since moved to
      if (requestId !== latestRequest.current) return;
      setAnalyticsData(upiRes);
      setTrends(trendsRes.trends || []);
      setInsights(insightsRes.insights.filter((i) => !i.is_dismissed));
    } catch {
      if (requestId === latestRequest.current) setLoadError(true);
    } finally {
      if (requestId === latestRequest.current) setIsLoading(false);
    }
  }, [period, anchorDate, anchor]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);
  useOnRefresh(loadAnalytics);

  // The exact day, week or month the numbers are for, taken from the dates the API used
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });
  const rangeStart = analyticsData?.startDate;
  const rangeEnd = analyticsData?.endDate;
  const periodLabel = !rangeStart || !rangeEnd
    ? ''
    : period === 'daily'
      ? fmt(rangeStart, { day: 'numeric', month: 'short', year: 'numeric' })
      : period === 'weekly'
        ? `${fmt(rangeStart, { day: 'numeric', month: 'short' })} – ${fmt(rangeEnd, { day: 'numeric', month: 'short', year: 'numeric' })}`
        : fmt(rangeStart, { month: 'long', year: 'numeric' });

  // Entrance order for the cards: each one rises in a little after the previous
  const step = (i: number) => ({ ['--i' as string]: i }) as React.CSSProperties;

  const totalSpending = analyticsData?.total_spending ?? 0;
  const upiSources = analyticsData?.upi_source_breakdown ?? {
    'Google Pay': 0,
    PhonePe: 0,
    Paytm: 0,
    'Unknown/Other': 0,
  };

  const categoryBreakdown = analyticsData?.category_breakdown ?? {};
  const categoriesEntries = Object.entries(categoryBreakdown).filter(([, amount]) => amount > 0);

  const totalCatSpend = categoriesEntries.reduce((sum, [, amount]) => sum + amount, 0);

  const formatPercentage = (amount: number, total: number): string => {
    if (total <= 0) return '0%';
    const pct = (amount / total) * 100;
    return pct % 1 === 0 ? `${pct.toFixed(0)}%` : `${pct.toFixed(1)}%`;
  };

  // Build Conic Gradient for Donut Chart
  let gradientString = '#E5E7EB 0% 100%';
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
  // The ring's centre names the biggest category instead of a meaningless 100%.
  const topCategory = categoriesEntries.reduce<[string, number] | null>(
    (best, entry) => (best === null || entry[1] > best[1] ? entry : best),
    null,
  );

  // Max value for bar chart proportional height
  const maxTrendExpense =
    trends.length > 0
      ? Math.max(1, ...trends.map((t) => Number(t.expenses ?? t.total_expenses ?? 0)))
      : 20000;

  const getMonthName = (trend: MonthlyTrendItem): string => {
    if (trend.month_name) return trend.month_name;
    if (typeof trend.month === 'string' && isNaN(Number(trend.month))) return trend.month;
    const mNum = typeof trend.month === 'number' ? trend.month : parseInt(String(trend.month), 10);
    const names = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    return names[(mNum || 1) - 1] || 'Month';
  };

  // Month-on-month change, computed from the trends data. Shown only for the
  // monthly period and only when the previous calendar month has data (spec:
  // run comparisons only when a valid previous-month comparison exists).
  const monthOverMonthPct = ((): number | null => {
    if (period !== 'monthly') return null;
    // No comparison for a month that has not happened yet
    if (anchorDate > baseDate) return null;
    const anchor = new Date(`${anchorDate}T00:00:00`);
    const curYear = anchor.getFullYear();
    const curMonth = anchor.getMonth() + 1;
    const prevYear = curMonth === 1 ? curYear - 1 : curYear;
    const prevMonth = curMonth === 1 ? 12 : curMonth - 1;
    const find = (y: number, m: number) =>
      trends.find((t) => Number(t.year) === y && Number(t.month) === m);
    const prev = find(prevYear, prevMonth);
    const prevVal = Number(prev?.expenses ?? prev?.total_expenses ?? 0);
    if (!prev || prevVal <= 0) return null;
    return ((totalSpending - prevVal) / prevVal) * 100;
  })();

  // Most recent five months, oldest first.
  const visibleTrends = trends.slice(-5);
  const trendRangeLabel = (() => {
    if (visibleTrends.length === 0) return '';
    const short = (t: MonthlyTrendItem) => getMonthName(t).slice(0, 3);
    const first = visibleTrends[0];
    const last = visibleTrends[visibleTrends.length - 1];
    if (visibleTrends.length === 1) return `${short(first)} ${last.year}`;
    return first.year === last.year
      ? `${short(first)} – ${short(last)} ${last.year}`
      : `${short(first)} ${first.year} – ${short(last)} ${last.year}`;
  })();

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'Food':
        return 'restaurant';
      case 'Shopping':
        return 'shopping_bag';
      case 'Transport':
        return 'directions_car';
      case 'Bills':
        return 'receipt';
      case 'Subscriptions':
        return 'subscriptions';
      case 'Entertainment':
        return 'movie';
      case 'Health':
        return 'favorite';
      case 'Investments':
        return 'trending_up';
      case 'Education':
        return 'school';
      default:
        return 'category';
    }
  };

  return (
    <div className="flex flex-col flex-1 w-full antialiased pb-12">
      {/* Top App Bar */}
      <header className="flex justify-between items-center w-full px-margin-mobile py-4 bg-background top-0 z-40 sticky border-b border-border-subtle">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-headline-md font-headline-md font-bold text-on-surface">
              Spend Analysis
            </h1>
          </div>
        </div>
        <BellButton />
      </header>

      <main className="px-margin-mobile md:px-margin-desktop py-6 max-w-7xl mx-auto space-y-6 w-full">
        {/* Header Section */}
        <div className="space-y-1">
          <h2 className="font-headline-lg text-headline-lg font-bold text-text-primary">
            Analytics
          </h2>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            Understand your spending patterns
          </p>
        </div>

        {/* Period Selector */}
        <div className="segmented max-w-sm">
          {(['daily', 'weekly', 'monthly'] as Period[]).map((p) => {
            const isActive = period === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                aria-pressed={isActive}
                className={`segmented-item cursor-pointer ${isActive ? 'segmented-item-active' : 'hover:text-text-primary'}`}
              >
                {p.charAt(0).toUpperCase() + p.slice(1)}
              </button>
            );
          })}
        </div>

        <CoverflowPicker
          items={pickerItems}
          selectedIndex={pickerIndex}
          onChange={setPickerIndex}
          ariaLabel={period === 'daily' ? 'Choose a day' : period === 'weekly' ? 'Choose a week' : 'Choose a month'}
        />

        {loadError && !isLoading ? (
          <LoadError onRetry={loadAnalytics} />
        ) : isLoading && !analyticsData ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5" role="status" aria-label="Calculating analytics">
            <div className="skeleton h-28 rounded-3xl md:col-span-12" />
            <div className="skeleton h-64 rounded-3xl md:col-span-6" />
            <div className="skeleton h-64 rounded-3xl md:col-span-6" />
            <div className="skeleton h-48 rounded-3xl md:col-span-7" />
            <div className="skeleton h-48 rounded-3xl md:col-span-5" />
          </div>
        ) : (
          <div
            key={`${analyticsData?.startDate}-${analyticsData?.endDate}`}
            className={`grid grid-cols-1 md:grid-cols-12 gap-5 transition-opacity duration-200 ${isLoading ? 'opacity-60' : ''}`}
          >
            {/* Total Spent Overview Card */}
            <div className="ui-card col-span-1 md:col-span-12 p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 anim-rise" style={step(0)}>
              <div>
                <h3 className="font-body-sm text-body-sm text-on-surface-variant mb-1">
                  Total spent{periodLabel ? ` · ${periodLabel}` : ''}
                </h3>
                <div className="font-display-currency-mobile md:font-display-currency text-display-currency-mobile md:text-display-currency font-bold text-on-surface">
                  ₹<AnimatedNumber value={totalSpending} />
                </div>
              </div>
              {monthOverMonthPct !== null && (
                <div className="flex items-center gap-2 bg-surface-container px-3.5 py-1.5 rounded-full border border-border-subtle">
                  <span
                    className={`material-symbols-outlined text-sm icon-filled ${
                      monthOverMonthPct > 0 ? 'text-status-warning' : 'text-status-success'
                    }`}
                  >
                    {monthOverMonthPct > 0 ? 'arrow_upward' : 'arrow_downward'}
                  </span>
                  <span
                    className={`font-label-bold text-label-bold ${
                      monthOverMonthPct > 0 ? 'text-status-warning' : 'text-status-success'
                    }`}
                  >
                    {Math.abs(monthOverMonthPct).toFixed(1)}%
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant ml-0.5">
                    vs last month
                  </span>
                </div>
              )}
            </div>

            {/* Category Breakdown Donut */}
            <div className="ui-card col-span-1 md:col-span-6 p-6 anim-rise" style={step(1)}>
              <h3 className="font-headline-md text-headline-md font-semibold text-text-primary mb-6">
                Where your money went
              </h3>
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="w-36 h-36 shrink-0 relative">
                  <div
                    className="donut-sweep absolute inset-0 rounded-full shadow-sm"
                    style={{ background: `conic-gradient(${gradientString})` }}
                  />
                  <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-24 h-24 bg-surface-container-low rounded-full flex items-center justify-center border border-border-subtle anim-fade">
                    {topCategory ? (
                      <div className="text-center leading-tight">
                        <span className="block font-headline-md text-headline-md font-bold text-on-surface">
                          {formatPercentage(topCategory[1], totalCatSpend)}
                        </span>
                        <span className="block text-[11px] text-text-secondary">{topCategory[0]}</span>
                      </div>
                    ) : (
                      <span className="text-body-sm text-text-secondary">No spend</span>
                    )}
                  </div>
                  </div>
                </div>

                <div className="flex-1 space-y-3 w-full">
                  {categoriesEntries.length === 0 ? (
                    <p className="text-body-sm text-text-secondary">No category expenses found.</p>
                  ) : (
                    categoriesEntries.map(([cat, amount], idx) => {
                      const color = CATEGORY_COLORS[cat] || '#8E9192';
                      const pctFormatted = formatPercentage(amount, totalCatSpend);
                      return (
                        <div
                          key={cat}
                          className="flex justify-between items-center text-body-sm font-body-sm anim-slide"
                          style={step(idx)}
                        >
                          <div className="flex items-center gap-2.5">
                            <div
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: color }}
                            />
                            <span className="text-text-primary">{cat}</span>
                          </div>
                          <span className="text-on-surface-variant font-medium">
                            {pctFormatted}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Spending Trend (Accurate Multi-Month Trend Bars) */}
            <div className="ui-card col-span-1 md:col-span-6 p-6 flex flex-col anim-rise" style={step(2)}>
              <div className="flex justify-between items-center mb-6">
                <h3 className="font-headline-md text-headline-md font-semibold text-text-primary">
                  Spending trend
                </h3>
                <span className="text-metadata text-metadata text-text-secondary">
                  {trendRangeLabel}
                </span>
              </div>
              <div className="flex-1 flex items-end justify-between gap-3 h-44 pt-4 border-b border-border-subtle pb-2">
                {trends.length === 0 ? (
                  <p className="text-body-sm text-text-secondary m-auto">No historical trends available.</p>
                ) : (
                  visibleTrends.map((trend, idx) => {
                    const expenseVal = Number(trend.expenses ?? trend.total_expenses ?? 0);
                    const heightPct = Math.max(
                      15,
                      Math.round((expenseVal / maxTrendExpense) * 100)
                    );
                    const monthName = getMonthName(trend);
                    const isLatest = idx === trends.length - 1 || monthName === 'April';
                    const shortMonth = monthName.slice(0, 3);
                    return (
                      <div key={`${trend.year}-${trend.month}-${idx}`} className="flex flex-col items-center gap-2 flex-1 group">
                        <span className="text-[10px] font-metadata text-text-secondary opacity-0 group-hover:opacity-100 transition-opacity">
                          ₹{(expenseVal / 1000).toFixed(1)}k
                        </span>
                        <div className="w-full h-32 flex items-end justify-center">
                          <div
                            className={`bar-grow w-full max-w-[40px] rounded-t-md transition-all duration-300 ${
                              isLatest
                                ? 'bg-accent-insight-blue hover:opacity-90'
                                : 'bg-surface-container-high hover:bg-surface-bright'
                            }`}
                            style={{ height: `${heightPct}%`, ['--i' as string]: idx }}
                            title={`${monthName}: ₹${expenseVal.toLocaleString('en-IN')}`}
                          />
                        </div>
                        <span
                          className={`font-label-bold text-label-bold mt-1 ${
                            isLatest ? 'text-text-primary font-bold' : 'text-on-surface-variant'
                          }`}
                        >
                          {shortMonth}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Categories Comparison List */}
            <div className="ui-card col-span-1 md:col-span-7 p-6 anim-rise" style={step(3)}>
              <h3 className="font-headline-md text-headline-md font-semibold text-text-primary mb-4">
                Categories
              </h3>
              <div className="space-y-3">
                {categoriesEntries.map(([cat, amount], idx) => (
                  <div
                    key={cat}
                    className="press flex items-center justify-between gap-3 p-3.5 rounded-xl bg-surface-container hover:bg-surface-container-high anim-slide"
                    style={step(idx)}
                  >
                    <div className="flex items-center gap-3.5 flex-1 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-surface-container-low border border-border-subtle flex items-center justify-center text-text-primary">
                        <span className="material-symbols-outlined text-lg">
                          {getCategoryIcon(cat)}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-body-lg text-body-lg text-text-primary font-medium">
                          {cat}
                        </p>
                        <p className="font-body-sm text-body-sm text-text-secondary">
                          {totalSpending > 0 ? ((amount / totalSpending) * 100).toFixed(1) : '0.0'}% of spending
                        </p>
                        <div className="mt-1.5 h-1 rounded-full bg-surface-container-highest overflow-hidden">
                          <div
                            className="fill-in h-full rounded-full"
                            style={{
                              width: `${totalSpending > 0 ? Math.max(2, (amount / totalSpending) * 100) : 0}%`,
                              background: CATEGORY_COLORS[cat] || '#8E9192',
                              ['--i' as string]: idx,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-body-lg text-body-lg font-semibold text-text-primary">
                        ₹<AnimatedNumber value={amount} />
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Payment Source Breakdown */}
            <div className="col-span-1 md:col-span-5 space-y-5">
              <div className="ui-card p-6 anim-rise" style={step(4)}>
                <h3 className="font-headline-md text-headline-md font-semibold text-text-primary mb-4">
                  By payment source
                </h3>
                <div className="space-y-3">
                  <div className="press anim-slide flex items-center justify-between p-3.5 border-l-4 border-accent-insight-blue bg-surface-container rounded-r-xl" style={step(0)}>
                    <span className="font-body-lg text-body-lg text-on-surface">Google Pay</span>
                    <span className="font-body-lg text-body-lg font-semibold text-on-surface">
                      ₹<AnimatedNumber value={upiSources['Google Pay']} />
                    </span>
                  </div>
                  <div className="press anim-slide flex items-center justify-between p-3.5 border-l-4 border-accent-insight-purple bg-surface-container rounded-r-xl" style={step(1)}>
                    <span className="font-body-lg text-body-lg text-on-surface">PhonePe</span>
                    <span className="font-body-lg text-body-lg font-semibold text-on-surface">
                      ₹<AnimatedNumber value={upiSources['PhonePe']} />
                    </span>
                  </div>
                  <div className="press anim-slide flex items-center justify-between p-3.5 border-l-4 border-status-success bg-surface-container rounded-r-xl" style={step(2)}>
                    <span className="font-body-lg text-body-lg text-on-surface">Paytm</span>
                    <span className="font-body-lg text-body-lg font-semibold text-on-surface">
                      ₹<AnimatedNumber value={upiSources['Paytm']} />
                    </span>
                  </div>
                  {upiSources['Unknown/Other'] > 0 && (
                    <div className="press anim-slide flex items-center justify-between p-3.5 border-l-4 border-outline bg-surface-container rounded-r-xl" style={step(3)}>
                      <span className="font-body-lg text-body-lg text-on-surface">Unknown/Other</span>
                      <span className="font-body-lg text-body-lg font-semibold text-on-surface">
                        ₹<AnimatedNumber value={upiSources['Unknown/Other']} />
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* AI Insights Card */}
              {insights.length > 0 && (
                <div className="ui-card p-6 anim-rise" style={step(5)}>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-accent-insight-purple icon-filled">
                        auto_awesome
                      </span>
                      <h3 className="font-headline-md text-headline-md font-semibold text-text-primary">
                        AI Insights
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/insights')}
                      className="text-body-sm text-body-sm text-accent-insight-blue hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <span>View all</span>
                      <span className="material-symbols-outlined text-sm">arrow_forward</span>
                    </button>
                  </div>
                  <div className="bg-surface-container p-4 rounded-xl border border-border-subtle space-y-1.5">
                    <div className="flex items-center gap-2 text-status-warning">
                      <span className="material-symbols-outlined text-sm icon-filled">warning</span>
                      <span className="font-label-bold text-label-bold">
                        {insights[0].insight_type}
                      </span>
                    </div>
                    <p className="font-body-sm text-body-sm text-text-secondary leading-snug">
                      {insights[0].insight_text}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default AnalyticsPage;
