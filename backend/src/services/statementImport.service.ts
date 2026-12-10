import { createHash } from 'node:crypto';
import { db } from '../db/database.js';
import { AAIngestionService } from './aa/ingestion.service.js';
import { CategorizationService } from './categorization.service.js';
import { type Category, type PaymentSource, type TransactionType } from '../types/index.js';
import { type NormalizedTransaction } from './aa/types.js';

export const STATEMENT_PROVIDER_ID = 'statement';
export const MAX_ROWS_PER_IMPORT = 500;

export interface StatementRowInput {
  date: string;
  description: string;
  amount: number;
  type: TransactionType;
  /** How many identical rows came before this one in the file, so repeats are not mistaken for duplicates */
  occurrence?: number;
}

export interface StatementImportResult {
  insertedCount: number;
  skippedDuplicates: number;
  invalidRows: number;
}

export interface StatementSummary {
  transactionCount: number;
  startDate: string;
  endDate: string;
  totalSpent: number;
  totalIncome: number;
  categories: Array<{ category: Category; amount: number; count: number; percent: number }>;
  topMerchants: Array<{ merchant: string; amount: number; count: number }>;
  monthly: Array<{ month: string; spent: number }>;
}

const NOISE_WORDS = new Set(['UPI', 'DR', 'CR', 'PAYMENT', 'PAY', 'POS', 'ATM', 'NEFT', 'IMPS', 'RTGS', 'ACH', 'ECS', 'MMT', 'PUR', 'TO', 'BY', 'TRANSFER', 'TRF']);

/** Best-effort merchant name from a bank narration such as "UPI/DR/412345/SWIGGY/YESB/swiggy@yesb/Payment". */
export function deriveMerchant(description: string): string {
  const parts = description
    .replace(/@[a-z0-9.]+/gi, ' ')
    .split(/[\/\-|*]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    const upper = part.toUpperCase();
    if (NOISE_WORDS.has(upper)) continue;
    if (!/[a-z]{2,}/i.test(part)) continue;
    // Skip ifsc-like codes and bare reference numbers
    if (/^[A-Z]{4}0[A-Z0-9]{6}$/.test(upper) || /^\d[\d\s]*$/.test(part)) continue;
    const words = part.split(/\s+/).filter((w) => !NOISE_WORDS.has(w.toUpperCase()) && !/^[x*\d]{4,}$/i.test(w));
    const merchant = words.slice(0, 4).join(' ').trim();
    if (merchant.length >= 2) return merchant.slice(0, 60);
  }
  return 'Statement transaction';
}

export function detectPaymentSource(description: string): PaymentSource {
  const d = description.toLowerCase();
  if (/google\s*pay|gpay|\bgoogle\b/.test(d)) return 'Google Pay';
  if (/phonepe|@ybl|@ibl|@axl|\bybl\b/.test(d)) return 'PhonePe';
  if (/paytm|@pthdfc|@ptsbi|@ptyes|@paytm/.test(d)) return 'Paytm';
  return 'Unknown/Other';
}

function isValidIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  const year = Number(s.slice(0, 4));
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && year >= 2000 && year <= 2100;
}

export class StatementImportService {
  /** The one hidden "account" that holds a user's uploaded-statement transactions. */
  private static async getOrCreateStatementAccount(userId: number): Promise<{ id: number; institution_name: string; account_number_masked: string }> {
    const existing = await db.queryOne<{ id: number; institution_name: string; account_number_masked: string }>(
      `SELECT id, institution_name, account_number_masked FROM connected_accounts
       WHERE user_id = $1 AND provider_id = $2 ORDER BY id LIMIT 1`,
      [userId, STATEMENT_PROVIDER_ID]
    );
    if (existing) {
      // An earlier "disconnect" must not hide statement data
      await db.query('UPDATE connected_accounts SET consent_granted = 1 WHERE id = $1', [existing.id]);
      return existing;
    }

    await db.query(
      `INSERT INTO connected_accounts (user_id, institution_name, account_number_masked, account_type, consent_granted, consent_id, consent_expiry, provider_id)
       VALUES ($1, $2, $3, 'Savings', 1, $4, $5, $6)`,
      [userId, 'Uploaded statement', 'Statement', `statement-${userId}`, '2999-12-31 00:00:00', STATEMENT_PROVIDER_ID]
    );
    const created = await db.queryOne<{ id: number; institution_name: string; account_number_masked: string }>(
      `SELECT id, institution_name, account_number_masked FROM connected_accounts WHERE consent_id = $1`,
      [`statement-${userId}`]
    );
    if (!created) throw new Error('Failed to create the statement account.');
    return created;
  }

  public static async importRows(userId: number, rows: StatementRowInput[]): Promise<StatementImportResult> {
    const account = await this.getOrCreateStatementAccount(userId);

    const normalized: NormalizedTransaction[] = [];
    let invalidRows = 0;

    for (const row of rows) {
      const description = typeof row?.description === 'string' ? row.description.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
      const amount = typeof row?.amount === 'number' ? Math.round(row.amount * 100) / 100 : NaN;
      const type: TransactionType | null = row?.type === 'Debit' || row?.type === 'Credit' ? row.type : null;

      if (!isValidIsoDate(row?.date) || !description || !type || !isFinite(amount) || amount <= 0 || amount > 1e9) {
        invalidRows++;
        continue;
      }

      const occurrence = Number.isInteger(row.occurrence) && (row.occurrence as number) >= 0 ? (row.occurrence as number) : 0;
      const merchant = deriveMerchant(description);
      const key = `${row.date}|${amount.toFixed(2)}|${type}|${description.toLowerCase()}|${occurrence}`;

      normalized.push({
        external_transaction_id: `stmt:${createHash('sha1').update(key).digest('hex').slice(0, 24)}`,
        transaction_date: row.date,
        description,
        amount,
        type,
        merchant,
        payment_source: detectPaymentSource(description),
        category: type === 'Debit' ? CategorizationService.categorize(merchant, description) : 'Other'
      });
    }

    const result = await AAIngestionService.ingestTransactions(
      {
        accountId: account.id,
        userId,
        institutionName: account.institution_name,
        accountNumberMasked: account.account_number_masked
      },
      normalized
    );

    return { insertedCount: result.insertedCount, skippedDuplicates: result.skippedDuplicates, invalidRows };
  }

  /** Spending breakdown of everything the user uploaded, or null if nothing was uploaded. */
  public static async getSummary(userId: number): Promise<StatementSummary | null> {
    const base = `FROM transactions t JOIN connected_accounts a ON a.id = t.account_id
                  WHERE t.user_id = $1 AND a.provider_id = $2`;
    const params = [userId, STATEMENT_PROVIDER_ID];

    const totals = await db.queryOne<{ c: number; s: string | null; e: string | null; spent: number | null; income: number | null }>(
      `SELECT COUNT(*) AS c,
              CAST(MIN(t.transaction_date) AS TEXT) AS s,
              CAST(MAX(t.transaction_date) AS TEXT) AS e,
              SUM(CASE WHEN t.type = 'Debit' THEN t.amount ELSE 0 END) AS spent,
              SUM(CASE WHEN t.type = 'Credit' THEN t.amount ELSE 0 END) AS income
       ${base}`,
      params
    );
    const count = Number(totals?.c ?? 0);
    if (!totals || count === 0) return null;

    const categoryRows = await db.queryAll<{ category: Category; amount: number; c: number }>(
      `SELECT t.category AS category, SUM(t.amount) AS amount, COUNT(*) AS c
       ${base} AND t.type = 'Debit' GROUP BY t.category ORDER BY SUM(t.amount) DESC`,
      params
    );
    const merchantRows = await db.queryAll<{ merchant: string; amount: number; c: number }>(
      `SELECT t.merchant AS merchant, SUM(t.amount) AS amount, COUNT(*) AS c
       ${base} AND t.type = 'Debit' GROUP BY t.merchant ORDER BY SUM(t.amount) DESC LIMIT 5`,
      params
    );
    const monthRows = await db.queryAll<{ month: string; spent: number }>(
      `SELECT SUBSTR(CAST(t.transaction_date AS TEXT), 1, 7) AS month, SUM(t.amount) AS spent
       ${base} AND t.type = 'Debit' GROUP BY SUBSTR(CAST(t.transaction_date AS TEXT), 1, 7)
       ORDER BY month DESC LIMIT 12`,
      params
    );

    const totalSpent = Number(totals.spent ?? 0);
    return {
      transactionCount: count,
      startDate: String(totals.s),
      endDate: String(totals.e),
      totalSpent,
      totalIncome: Number(totals.income ?? 0),
      categories: categoryRows.map((r) => ({
        category: r.category,
        amount: Number(r.amount),
        count: Number(r.c),
        percent: totalSpent > 0 ? Math.round((Number(r.amount) / totalSpent) * 100) : 0
      })),
      topMerchants: merchantRows.map((r) => ({ merchant: r.merchant, amount: Number(r.amount), count: Number(r.c) })),
      monthly: monthRows.map((r) => ({ month: r.month, spent: Number(r.spent) })).reverse()
    };
  }
}
