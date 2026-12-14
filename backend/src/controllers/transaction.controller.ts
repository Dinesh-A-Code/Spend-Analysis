import { type Response } from 'express';
import { type AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { TransactionService, type TransactionFilters } from '../services/transaction.service.js';
import { type PaymentSource, type Category, type TransactionType, type Period } from '../types/index.js';
import { isValidDate, isValidPeriod } from '../utils/validation.js';
import { clientErrorMessage } from '../utils/errors.js';
import { StatementImportService, MAX_ROWS_PER_IMPORT } from '../services/statementImport.service.js';
import { PaymentAlertsService, MAX_ALERTS_PER_SYNC } from '../services/paymentAlerts.service.js';
import { BudgetService } from '../services/budget.service.js';
import { InsightsEngineService } from '../services/insights_engine.service.js';
import { ManualEntryService, ManualEntryError } from '../services/manualEntry.service.js';

export class TransactionController {
  /** POST /transactions: add one transaction by hand (cash, a missed UPI payment...). */
  public static async addManual(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const transaction = await ManualEntryService.add(req.user!.userId, req.body ?? {});
      await InsightsEngineService.refresh(req.user!.userId);
      res.status(201).json({ success: true, data: { transaction } });
    } catch (error) {
      if (error instanceof ManualEntryError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      res.status(500).json({ success: false, error: clientErrorMessage(error, 'Failed to add the transaction.') });
    }
  }

  /** GET /transactions/anchor: the date the app should open on (latest activity, never in the future). */
  public static async getAnchor(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const date = await ManualEntryService.anchorDate(req.user!.userId);
      res.status(200).json({ success: true, data: { date } });
    } catch (error) {
      res.status(500).json({ success: false, error: clientErrorMessage(error, 'Failed to load the date.') });
    }
  }

  /** POST /transactions/import: rows already read from an uploaded bank statement on the device. */
  public static async importStatement(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const rows = req.body?.transactions;
      if (!Array.isArray(rows) || rows.length === 0) {
        res.status(400).json({ success: false, error: 'No transactions to import.' });
        return;
      }
      if (rows.length > MAX_ROWS_PER_IMPORT) {
        res.status(400).json({ success: false, error: `Send at most ${MAX_ROWS_PER_IMPORT} transactions at a time.` });
        return;
      }
      // Set only when the file was downloaded from that UPI app, so every payment in it was made there
      const app = req.body?.app ?? null;
      if (app !== null && !['Google Pay', 'PhonePe', 'Paytm'].includes(app)) {
        res.status(400).json({ success: false, error: 'Unknown UPI app.' });
        return;
      }
      const result = await StatementImportService.importRows(req.user!.userId, rows, app);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      res.status(500).json({ success: false, error: clientErrorMessage(error, 'Failed to import the statement.') });
    }
  }

  /** POST /transactions/alerts: payments the phone read from UPI app notifications, with the user's permission. */
  public static async addAlerts(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const payments = req.body?.payments;
      if (!Array.isArray(payments) || payments.length === 0 || payments.length > MAX_ALERTS_PER_SYNC) {
        res.status(400).json({ success: false, error: `Send between 1 and ${MAX_ALERTS_PER_SYNC} payments.` });
        return;
      }
      const result = await PaymentAlertsService.add(req.user!.userId, payments);
      if (result.insertedCount > 0) await InsightsEngineService.refresh(req.user!.userId);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      res.status(500).json({ success: false, error: clientErrorMessage(error, 'Failed to save your payments.') });
    }
  }

  /** POST /transactions/import/finish: called once after the last batch, when the whole statement can be looked at. */
  public static async finishImport(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const planCreated = await BudgetService.startFromUsualSpending(req.user!.userId);
      await InsightsEngineService.refresh(req.user!.userId);
      res.status(200).json({ success: true, data: { planCreated } });
    } catch (error) {
      res.status(500).json({ success: false, error: clientErrorMessage(error, 'Failed to update your plan and insights.') });
    }
  }

  public static async getStatementSummary(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const summary = await StatementImportService.getSummary(req.user!.userId);
      res.status(200).json({ success: true, data: { summary } });
    } catch (error) {
      res.status(500).json({ success: false, error: clientErrorMessage(error, 'Failed to load the statement summary.') });
    }
  }

  public static async getTransactions(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const { period, date, startDate, endDate, payment_source, category, type, search, limit, offset } = req.query;

      if (
        (period !== undefined && !isValidPeriod(period, true)) ||
        [date, startDate, endDate].some((d) => d !== undefined && !isValidDate(d))
      ) {
        res.status(400).json({ success: false, error: 'Invalid period or date. Use daily, weekly, monthly or all, and YYYY-MM-DD.' });
        return;
      }

      const filters: TransactionFilters = {
        period: period as Period | 'all',
        date: date as string,
        startDate: startDate as string,
        endDate: endDate as string,
        payment_source: payment_source as PaymentSource | 'all',
        category: category as Category | 'all',
        type: type as TransactionType | 'all',
        search: search as string,
        limit: limit ? Number(limit) : undefined,
        offset: offset ? Number(offset) : undefined
      };

      const result = await TransactionService.getTransactions(userId, filters);

      res.status(200).json({
        success: true,
        data: result
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: clientErrorMessage(error, 'Failed to retrieve transactions.')
      });
    }
  }

  public static async getTransactionById(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const id = Number(req.params.id);

      if (isNaN(id)) {
        res.status(400).json({
          success: false,
          error: 'Valid transaction ID is required.'
        });
        return;
      }

      const tx = await TransactionService.getTransactionById(userId, id);
      if (!tx) {
        res.status(404).json({
          success: false,
          error: 'Transaction not found.'
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: { transaction: tx }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: clientErrorMessage(error, 'Failed to retrieve transaction details.')
      });
    }
  }
}
