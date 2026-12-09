import { type Response } from 'express';
import { type AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { AnalyticsService } from '../services/analytics.service.js';
import { type Period } from '../types/index.js';
import { isValidDate, isValidPeriod } from '../utils/validation.js';
import { clientErrorMessage } from '../utils/errors.js';

export class AnalyticsController {
  public static async getSummary(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const period = (req.query.period as Period) || 'monthly';
      const anchorDate = (req.query.date as string) || '2026-08-31';

      if (!isValidPeriod(period) || !isValidDate(anchorDate)) {
        res.status(400).json({ success: false, error: 'Invalid period or date. Use daily, weekly or monthly, and YYYY-MM-DD.' });
        return;
      }

      const summary = await AnalyticsService.getSummary(userId, period, anchorDate);

      res.status(200).json({
        success: true,
        data: summary
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: clientErrorMessage(error, 'Failed to generate analytics summary.')
      });
    }
  }

  public static async getUPIAnalysis(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const period = (req.query.period as Period) || 'daily';
      const anchorDate = (req.query.date as string) || '2026-08-31';

      if (!isValidPeriod(period) || !isValidDate(anchorDate)) {
        res.status(400).json({ success: false, error: 'Invalid period or date. Use daily, weekly or monthly, and YYYY-MM-DD.' });
        return;
      }

      const analysis = await AnalyticsService.getUPIAnalysis(userId, period, anchorDate);

      res.status(200).json({
        success: true,
        data: analysis
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: clientErrorMessage(error, 'Failed to generate UPI spending analysis.')
      });
    }
  }

  public static async getTrends(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const trends = await AnalyticsService.getMonthlyTrends(userId);

      res.status(200).json({
        success: true,
        data: { trends }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: clientErrorMessage(error, 'Failed to retrieve spending trends.')
      });
    }
  }
}
