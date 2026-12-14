import { db } from '../db/database.js';
import { type Category } from '../types/index.js';
import { CategorizationService } from './categorization.service.js';
import { TransactionService } from './transaction.service.js';
import { ManualEntryService } from './manualEntry.service.js';
import { DEFAULT_BUDGETS } from './aa/ingestion.service.js';
import { todayInIndia } from '../utils/dates.js';

export interface BudgetStatusItem {
  id: number;
  category: Category;
  limit_amount: number;
  actual_spent: number;
  variance: number;
  remaining_amount: number;
  over_budget_amount: number;
  percentage_used: number;
  status: 'under_budget' | 'exact' | 'over_budget';
  created_at: string;
}

/** How the month is going. Every figure is a plain sum or division, never a forecast. */
export interface MonthPace {
  /** First day of the month these figures are for, YYYY-MM-DD */
  month: string;
  /** False once the month is over: there is nothing left to control */
  is_current: boolean;
  /** Days left including today; 0 when the month is over */
  days_left: number;
  /** What can be spent each remaining day, today included, without passing the plan; 0 when already past it */
  daily_allowance: number;
  /** Latest day of the month with data, and the spending up to it this month and last month */
  compared_to_day: number;
  spent_to_day: number;
  last_month_spent_to_day: number;
}

export interface BudgetOverview {
  total_budget: number;
  total_spent: number;
  total_variance: number;
  categories: BudgetStatusItem[];
  pace: MonthPace;
}

export class BudgetService {
  public static async getBudgets(userId: number, anchorDate: string = '2026-08-31', today: string = todayInIndia()): Promise<BudgetOverview> {
    const { startDate = '2026-08-01', endDate = '2026-08-31' } = TransactionService.getDateRangeForPeriod('monthly', anchorDate);

    const rows = await db.queryAll<{
      id: number;
      category: Category;
      limit_amount: number;
      actual_spent: number;
      created_at: string;
    }>(`
      SELECT b.id, b.category, b.limit_amount, b.created_at,
             COALESCE((
               SELECT SUM(t.amount)
               FROM transactions t
               WHERE t.user_id = b.user_id
                 AND t.category = b.category
                 AND t.type = 'Debit'
                 AND t.transaction_date >= $1
                 AND t.transaction_date <= $2
             ), 0) as actual_spent
      FROM budgets b
      WHERE b.user_id = $3
      ORDER BY b.category ASC
    `, [startDate, endDate, userId]);

    let totalBudget = 0;
    let totalEnvelopesSpent = 0;

    const categories: BudgetStatusItem[] = rows.map(r => {
      const limit = Number(Number(r.limit_amount).toFixed(2));
      const spent = Number(Number(r.actual_spent).toFixed(2));
      const variance = Number((limit - spent).toFixed(2));
      const remaining = Number(Math.max(0, limit - spent).toFixed(2));
      const overBudget = Number(Math.max(0, spent - limit).toFixed(2));
      const percentageUsed = limit > 0 ? Number(((spent / limit) * 100).toFixed(1)) : 0;

      let status: 'under_budget' | 'exact' | 'over_budget' = 'under_budget';
      if (spent > limit) {
        status = 'over_budget';
      } else if (spent === limit) {
        status = 'exact';
      }

      totalBudget += limit;
      totalEnvelopesSpent += spent;

      return {
        id: r.id,
        category: r.category,
        limit_amount: limit,
        actual_spent: spent,
        variance,
        remaining_amount: remaining,
        over_budget_amount: overBudget,
        percentage_used: percentageUsed,
        status,
        created_at: r.created_at
      };
    });

    // Query total month debit expenses across all categories for user
    const monthExpensesRow = await db.queryOne<{ total: number }>(`
      SELECT COALESCE(SUM(amount), 0) as total
      FROM transactions
      WHERE user_id = $1 AND type = 'Debit' AND transaction_date >= $2 AND transaction_date <= $3
    `, [userId, startDate, endDate]);
    const totalMonthSpent = Number(Number(monthExpensesRow?.total ?? 0).toFixed(2));

    const totalSpent = totalMonthSpent > 0 ? totalMonthSpent : totalEnvelopesSpent;

    return {
      total_budget: Number(totalBudget.toFixed(2)),
      total_spent: Number(totalSpent.toFixed(2)),
      total_variance: Number((totalBudget - totalSpent).toFixed(2)),
      categories,
      pace: await this.getPace(userId, anchorDate, today, totalBudget - totalSpent)
    };
  }

  /**
   * After a statement upload: replaces the example plans with what the user usually spends in each category, the
   * average of their last three complete months rounded up to the next ₹100. Plans the user has changed are never
   * touched. Returns whether the plans were set.
   */
  public static async startFromUsualSpending(userId: number): Promise<boolean> {
    const current = await db.queryAll<{ category: string; limit_amount: number }>('SELECT category, limit_amount FROM budgets WHERE user_id = $1', [userId]);
    const untouched =
      current.length === 0 ||
      (current.length === DEFAULT_BUDGETS.length &&
        DEFAULT_BUDGETS.every(([category, limit]) => current.some((b) => b.category === category && Number(b.limit_amount) === limit)));
    if (!untouched) return false;

    const isoDay = db.isPostgres() ? "TO_CHAR(transaction_date, 'YYYY-MM-DD')" : 'SUBSTR(transaction_date, 1, 10)';
    const rows = await db.queryAll<{ month: string; category: string; spent: number; first_day: string }>(
      `SELECT SUBSTR(${isoDay}, 1, 7) as month, category, SUM(amount) as spent, MIN(${isoDay}) as first_day
       FROM transactions WHERE user_id = $1 AND type = 'Debit'
       GROUP BY SUBSTR(${isoDay}, 1, 7), category`,
      [userId]
    );
    const months = [...new Set(rows.map((r) => r.month))].sort();
    months.pop(); // the latest month may not be over
    // A statement that begins mid-month holds only part of its first month
    const firstDay = rows.map((r) => r.first_day).sort()[0];
    if (months.length > 0 && firstDay?.startsWith(months[0]) && Number(firstDay.slice(8, 10)) > 5) months.shift();
    const usual = months.slice(-3);
    if (usual.length === 0) return false;

    const plans = new Map<string, number>();
    for (const r of rows) if (usual.includes(r.month)) plans.set(r.category, (plans.get(r.category) ?? 0) + Number(r.spent));

    await db.query('DELETE FROM budgets WHERE user_id = $1', [userId]);
    for (const [category, total] of plans) {
      await db.query('INSERT INTO budgets (user_id, category, limit_amount) VALUES ($1, $2, $3)', [
        userId,
        category,
        Math.ceil(total / usual.length / 100) * 100
      ]);
    }
    return true;
  }

  private static async getPace(userId: number, anchorDate: string, today: string, left: number): Promise<MonthPace> {
    const [year, month, day] = anchorDate.split('-').map(Number);
    const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
    const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
    const monthStart = iso(year, month, 1);
    const isCurrent = today.slice(0, 7) === anchorDate.slice(0, 7);
    const daysLeft = isCurrent ? lastDay(year, month) - Number(today.slice(8, 10)) + 1 : 0;

    const spentBetween = async (from: string, to: string) => {
      const row = await db.queryOne<{ total: number }>(
        `SELECT COALESCE(SUM(amount), 0) as total FROM transactions
         WHERE user_id = $1 AND type = 'Debit' AND transaction_date >= $2 AND transaction_date <= $3`,
        [userId, from, to]
      );
      return Number(Number(row?.total ?? 0).toFixed(2));
    };
    const prevStart = iso(year, month - 1, 1);
    const prevDay = Math.min(day, lastDay(year, month - 1));
    const [spentToDay, lastMonthToDay] = await Promise.all([
      spentBetween(monthStart, anchorDate),
      spentBetween(prevStart, `${prevStart.slice(0, 8)}${String(prevDay).padStart(2, '0')}`)
    ]);

    return {
      month: monthStart,
      is_current: isCurrent,
      days_left: daysLeft,
      // Rounded down, so spending it every day can never pass the plan
      daily_allowance: daysLeft > 0 && left > 0 ? Math.floor(left / daysLeft) : 0,
      compared_to_day: day,
      spent_to_day: spentToDay,
      last_month_spent_to_day: lastMonthToDay
    };
  }

  public static async setBudget(userId: number, category: string, limitAmount: number): Promise<BudgetStatusItem> {
    if (!CategorizationService.isValidCategory(category)) {
      throw new Error(`Invalid budget category: "${category}". Must be one of the 10 approved categories.`);
    }

    if (isNaN(limitAmount) || limitAmount < 0) {
      throw new Error('Limit amount must be a positive number.');
    }

    await db.query(`
      INSERT INTO budgets (user_id, category, limit_amount)
      VALUES ($1, $2, $3)
      ON CONFLICT(user_id, category)
      DO UPDATE SET limit_amount = EXCLUDED.limit_amount
    `, [userId, category, limitAmount]);

    const overview = await this.getBudgets(userId, await ManualEntryService.anchorDate(userId));
    const updatedItem = overview.categories.find(c => c.category === category);
    if (!updatedItem) {
      throw new Error('Failed to retrieve updated budget item.');
    }

    return updatedItem;
  }
}
