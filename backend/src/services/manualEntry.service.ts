import { randomUUID } from 'node:crypto';
import { db } from '../db/database.js';
import { type Transaction, type TransactionType, type Category } from '../types/index.js';
import { TransactionService } from './transaction.service.js';
import { CategorizationService } from './categorization.service.js';
import { todayInIndia } from '../utils/dates.js';

export const MANUAL_PROVIDER_ID = 'manual';

export interface ManualEntryInput {
  date?: unknown;
  amount?: unknown;
  type?: unknown;
  merchant?: unknown;
  category?: unknown;
  note?: unknown;
}

export class ManualEntryError extends Error {}

function isValidIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export class ManualEntryService {
  /** The one hidden "account" that holds transactions a user typed in by hand. */
  private static async getOrCreateManualAccount(userId: number): Promise<number> {
    const existing = await db.queryOne<{ id: number }>(
      `SELECT id FROM connected_accounts WHERE user_id = $1 AND provider_id = $2 ORDER BY id LIMIT 1`,
      [userId, MANUAL_PROVIDER_ID]
    );
    if (existing) {
      await db.query('UPDATE connected_accounts SET consent_granted = 1 WHERE id = $1', [existing.id]);
      return existing.id;
    }
    await db.query(
      `INSERT INTO connected_accounts (user_id, institution_name, account_number_masked, account_type, consent_granted, consent_id, consent_expiry, provider_id)
       VALUES ($1, $2, $3, 'Savings', 1, $4, $5, $6)`,
      [userId, 'Added by you', 'Manual', `manual-${userId}`, '2999-12-31 00:00:00', MANUAL_PROVIDER_ID]
    );
    const created = await db.queryOne<{ id: number }>(
      `SELECT id FROM connected_accounts WHERE consent_id = $1`,
      [`manual-${userId}`]
    );
    if (!created) throw new Error('Failed to create the manual account.');
    return created.id;
  }

  /** Validates and stores one hand-entered transaction. `today` is injectable for tests. */
  public static async add(userId: number, input: ManualEntryInput, today: string = todayInIndia()): Promise<Transaction> {
    const amount = typeof input.amount === 'number' ? Math.round(input.amount * 100) / 100 : NaN;
    if (!isFinite(amount) || amount <= 0 || amount > 1e9) {
      throw new ManualEntryError('Enter an amount greater than zero.');
    }
    if (!isValidIsoDate(input.date)) {
      throw new ManualEntryError('Pick a valid date.');
    }
    if (input.date > today) {
      throw new ManualEntryError('The date cannot be in the future.');
    }
    const type: TransactionType | null = input.type === 'Credit' ? 'Credit' : input.type === 'Debit' || input.type === undefined ? 'Debit' : null;
    if (!type) throw new ManualEntryError('Type must be Debit or Credit.');

    const merchant = typeof input.merchant === 'string' ? input.merchant.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
    if (!merchant) throw new ManualEntryError('Enter who you paid or received from.');
    const note = typeof input.note === 'string' ? input.note.replace(/\s+/g, ' ').trim().slice(0, 150) : '';

    let category: Category;
    if (type === 'Credit') {
      category = 'Other';
    } else if (typeof input.category === 'string' && CategorizationService.isValidCategory(input.category)) {
      category = input.category as Category;
    } else {
      category = CategorizationService.categorize(merchant, note);
    }

    const accountId = await this.getOrCreateManualAccount(userId);
    return TransactionService.createTransaction(userId, {
      account_id: accountId,
      transaction_date: input.date,
      description: note ? `${merchant} - ${note}` : merchant,
      amount,
      type,
      merchant,
      category,
      external_transaction_id: `manual:${randomUUID()}`
    });
  }

  /**
   * The date the app should open on: the user's most recent transaction, but never
   * a future date. A user with no transactions gets today.
   */
  public static async anchorDate(userId: number, today: string = todayInIndia()): Promise<string> {
    const row = await db.queryOne<{ d: string | null }>(
      `SELECT CAST(MAX(transaction_date) AS TEXT) AS d FROM transactions WHERE user_id = $1 AND transaction_date <= $2`,
      [userId, today]
    );
    const latest = row?.d ? String(row.d).slice(0, 10) : null;
    return latest && isValidIsoDate(latest) ? latest : today;
  }
}
