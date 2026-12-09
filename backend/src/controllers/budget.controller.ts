import { type Response } from 'express';
import { type AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { BudgetService } from '../services/budget.service.js';
import { InsightsEngineService } from '../services/insights_engine.service.js';
import { isValidDate } from '../utils/validation.js';
import { clientErrorMessage } from '../utils/errors.js';

export class BudgetController {
  public static async getBudgets(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const anchorDate = (req.query.date as string) || '2026-08-31';
      if (!isValidDate(anchorDate)) {
        res.status(400).json({ success: false, error: 'Invalid date. Use YYYY-MM-DD.' });
        return;
      }
      const overview = await BudgetService.getBudgets(userId, anchorDate);

      res.status(200).json({
        success: true,
        data: overview
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: clientErrorMessage(error, 'Failed to retrieve budgets.')
      });
    }
  }

  public static async setBudget(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const category = req.params.category;
      const { limit_amount } = req.body;

      if (limit_amount === undefined || isNaN(Number(limit_amount))) {
        res.status(400).json({
          success: false,
          error: 'limit_amount is required and must be a valid number.'
        });
        return;
      }

      const updated = await BudgetService.setBudget(userId, category, Number(limit_amount));

      // Budget limits feed the budget-violation and food-delivery rules, so the
      // insight feed must be regenerated or it keeps stale over-budget alerts.
      try {
        await InsightsEngineService.recalculateInsights(userId);
      } catch (recalcError) {
        console.error('[Budget] Insight recalculation failed:', recalcError);
      }

      res.status(200).json({
        success: true,
        data: {
          budget: updated,
          message: `Spending plan for ${category} updated to ₹${updated.limit_amount}.`
        }
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: clientErrorMessage(error, 'Failed to set category spending plan.')
      });
    }
  }
}
