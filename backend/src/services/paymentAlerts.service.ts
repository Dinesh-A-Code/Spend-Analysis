import { createHash } from 'node:crypto';
import { db } from '../db/database.js';
import { AAIngestionService } from './aa/ingestion.service.js';
import { CategorizationService } from './categorization.service.js';
import { ALERTS_PROVIDER_ID, GENERIC_NAMES, MATCH_DAYS, STATEMENT_PROVIDER_ID, sameName, shiftDate } from './statementImport.service.js';
import { type PaymentSource, type TransactionType } from '../types/index.js';
import { todayInIndia } from '../utils/dates.js';

export const MAX_ALERTS_PER_SYNC = 200;
const APPS: readonly PaymentSource[] = ['Google Pay', 'PhonePe', 'Paytm'];
const OLDEST_MS = 60 * 86400000;

/** One payment the phone read from a UPI app's notification. The notification's own text is never sent. */
export interface PaymentAlertInput {
  /** The app that showed the notification */
  app?: unknown;
  amount?: unknown;
  type?: unknown;
  merchant?: unknown;
  /** When the notification appeared, in milliseconds since 1970 */
  at?: unknown;
  /** The 12-digit UPI reference, if the notification shows one */
  ref?: unknown;
}

export interface PaymentAlertResult {
  insertedCount: number;
  /** Already known from an earlier sync or an uploaded statement */
  skippedDuplicates: number;
  invalidRows: number;
}

interface Alert {
  app: PaymentSource;
  amount: number;
  type: TransactionType;
  merchant: string;
  at: number;
  date: string;
  ref: string | null;
  externalId: string;
}

interface KnownRow {
  id: number;
  date: string;
  amount: number;
  type: TransactionType;
  merchant: string;
  payment_source: PaymentSource;
  external_transaction_id: string | null;
  provider: string;
  created_at: string | Date;
}

/** SQLite stores UTC as "YYYY-MM-DD HH:MM:SS"; Postgres returns a Date. */
const toMs = (v: string | Date) => (v instanceof Date ? v.getTime() : Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : `${v.replace(' ', 'T')}Z`));

export class PaymentAlertsService {
  private static async getOrCreateAccount(userId: number): Promise<number> {
    const find = () =>
      db.queryOne<{ id: number }>('SELECT id FROM connected_accounts WHERE user_id = $1 AND provider_id = $2 ORDER BY id LIMIT 1', [userId, ALERTS_PROVIDER_ID]);
    const existing = await find();
    if (existing) return existing.id;
    await db.query(
      `INSERT INTO connected_accounts (user_id, institution_name, account_number_masked, account_type, consent_granted, consent_id, consent_expiry, provider_id)
       VALUES ($1, $2, $3, 'Savings', 1, $4, $5, $6)`,
      [userId, 'Payment alerts', 'Alerts', `alerts-${userId}`, '2999-12-31 00:00:00', ALERTS_PROVIDER_ID]
    );
    const created = await find();
    if (!created) throw new Error('Failed to create the payment alerts account.');
    return created.id;
  }

  private static normalize(input: PaymentAlertInput, now: number): Alert | null {
    const { app, type, at } = input ?? {};
    const amount = typeof input?.amount === 'number' ? Math.round(input.amount * 100) / 100 : NaN;
    if (!APPS.includes(app as PaymentSource) || (type !== 'Debit' && type !== 'Credit')) return null;
    if (!isFinite(amount) || amount <= 0 || amount > 1e9) return null;
    if (typeof at !== 'number' || !isFinite(at) || at > now + 5 * 60000 || at < now - OLDEST_MS) return null;
    const name = typeof input.merchant === 'string' ? input.merchant.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
    const merchant = CategorizationService.findBrand(name)?.name ?? (name || 'UPI payment');
    const ref = typeof input.ref === 'string' && /^\d{12}$/.test(input.ref) ? input.ref : null;
    const key = `${app}|${at}|${type}|${amount.toFixed(2)}|${name.toLowerCase()}`;
    return {
      app: app as PaymentSource,
      amount,
      type,
      merchant,
      at,
      date: todayInIndia(at),
      ref,
      externalId: ref ? `upi:${ref}:${type === 'Debit' ? 'D' : 'C'}` : `alert:${createHash('sha1').update(key).digest('hex').slice(0, 24)}`
    };
  }

  /** Saves payments read on the phone. Safe to repeat: the same alert, or one already in a statement, counts once. */
  public static async add(userId: number, inputs: PaymentAlertInput[], now: number = Date.now()): Promise<PaymentAlertResult> {
    const result: PaymentAlertResult = { insertedCount: 0, skippedDuplicates: 0, invalidRows: 0 };
    const alerts: Alert[] = [];
    for (const input of inputs) {
      const alert = this.normalize(input, now);
      if (alert) alerts.push(alert);
      else result.invalidRows++;
    }
    if (alerts.length === 0) return result;

    const dates = alerts.map((a) => a.date).sort();
    const known = (
      await db.queryAll<KnownRow>(
        `SELECT t.id, CAST(t.transaction_date AS TEXT) AS date, t.amount, t.type, t.merchant, t.payment_source, t.external_transaction_id, t.created_at, a.provider_id AS provider
         FROM transactions t JOIN connected_accounts a ON a.id = t.account_id
         WHERE t.user_id = $1 AND a.provider_id IN ($2, $3) AND t.transaction_date >= $4 AND t.transaction_date <= $5
         ORDER BY t.id`,
        [userId, STATEMENT_PROVIDER_ID, ALERTS_PROVIDER_ID, dates[0], shiftDate(dates[dates.length - 1], MATCH_DAYS)]
      )
    ).map((r) => ({ ...r, date: r.date.slice(0, 10), amount: Number(r.amount), created: toMs(r.created_at) }));
    const ids = new Set(known.map((r) => r.external_transaction_id));
    const used = new Set<number>();

    // A statement row saved before the payment happened cannot be that payment, however alike they look
    const inStatement = (a: Alert, byName: boolean) =>
      known.find((r) => {
        const days = (Date.parse(r.date) - Date.parse(a.date)) / 86400000;
        return (
          r.provider === STATEMENT_PROVIDER_ID && !used.has(r.id) && r.created + 1000 > a.at && r.type === a.type && r.amount.toFixed(2) === a.amount.toFixed(2) &&
          (r.payment_source === 'Unknown/Other' || r.payment_source === a.app) &&
          days >= 0 && days <= (byName ? MATCH_DAYS : 1) && (!byName || sameName(r.merchant, a.merchant))
        );
      });

    let fresh: Alert[] = [];
    for (const a of alerts) {
      if (ids.has(a.externalId)) {
        result.skippedDuplicates++;
        const row = known.find((r) => r.external_transaction_id === a.externalId);
        if (row && row.payment_source === 'Unknown/Other') await this.fillApp(userId, row, a);
      } else {
        ids.add(a.externalId);
        fresh.push(a);
      }
    }
    for (const byName of [true, false]) {
      const rest: Alert[] = [];
      for (const a of fresh) {
        const row = inStatement(a, byName);
        if (!row) {
          rest.push(a);
          continue;
        }
        used.add(row.id);
        result.skippedDuplicates++;
        if (row.payment_source === 'Unknown/Other') await this.fillApp(userId, row, a);
      }
      fresh = rest;
    }

    if (fresh.length > 0) {
      const accountId = await this.getOrCreateAccount(userId);
      for (const a of fresh) {
        const category = a.type === 'Debit' ? CategorizationService.categorize(a.merchant) : 'Other';
        await db.query(
          `INSERT INTO transactions (account_id, user_id, transaction_date, description, amount, type, merchant, payment_source, category, external_transaction_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [accountId, userId, a.date, `${a.app}: ${a.type === 'Debit' ? 'paid to' : 'received from'} ${a.merchant}`, a.amount, a.type, a.merchant, a.app, category, a.externalId]
        );
      }
      result.insertedCount = fresh.length;
      await AAIngestionService.ensureDefaultBudgets(userId);
    }
    return result;
  }

  /** The alert proves which app made a payment the bank statement could not name. */
  private static async fillApp(userId: number, row: KnownRow, a: Alert): Promise<void> {
    await db.query('UPDATE transactions SET payment_source = $1, merchant = $2 WHERE id = $3 AND user_id = $4', [
      a.app,
      GENERIC_NAMES.has(row.merchant) ? a.merchant : row.merchant,
      row.id,
      userId
    ]);
  }
}
