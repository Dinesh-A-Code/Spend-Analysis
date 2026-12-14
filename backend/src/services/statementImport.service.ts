import { createHash } from 'node:crypto';
import { db } from '../db/database.js';
import { AAIngestionService } from './aa/ingestion.service.js';
import { CategorizationService } from './categorization.service.js';
import { categoryText, deriveMerchant, detectPaymentSource, findUpiReference } from './narration.service.js';
import { type Category, type PaymentSource, type TransactionType } from '../types/index.js';

export const STATEMENT_PROVIDER_ID = 'statement';
/** Payments read from UPI app alerts as they happen; a statement uploaded later completes them */
export const ALERTS_PROVIDER_ID = 'alerts';
export const MAX_ROWS_PER_IMPORT = 500;

export interface StatementRowInput {
  date: string;
  description: string;
  amount: number;
  type: TransactionType;
  /** How many identical rows came before this one in the file, so repeats are not mistaken for duplicates */
  occurrence?: number;
  /** The 12-digit UPI reference, when the file lists it in its own column */
  ref?: string;
}

export interface StatementImportResult {
  insertedCount: number;
  /** Rows that were already there (for example from an overlapping statement) */
  skippedDuplicates: number;
  /** Payments already there whose UPI app has now been filled in from the app's own statement */
  appsMatched: number;
  invalidRows: number;
}

export interface SourceSummary {
  source: PaymentSource;
  amount: number;
  count: number;
  percent: number;
  merchants: Array<{ merchant: string; amount: number; count: number }>;
}

export interface StatementSummary {
  transactionCount: number;
  startDate: string;
  endDate: string;
  totalSpent: number;
  totalIncome: number;
  categories: Array<{ category: Category; amount: number; count: number; percent: number }>;
  /** Spending through each UPI app, with where that app's money went */
  sources: SourceSummary[];
  topMerchants: Array<{ merchant: string; amount: number; count: number }>;
  monthly: Array<{ month: string; spent: number }>;
}

function isValidIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  const year = Number(s.slice(0, 4));
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && year >= 2000 && year <= 2100;
}

interface IncomingRow {
  date: string;
  description: string;
  amount: number;
  type: TransactionType;
  occurrence: number;
  ref: string | null;
  merchant: string;
  source: PaymentSource;
  category: Category;
  externalId: string;
  isUpi: boolean;
}

interface StoredRow {
  id: number; // 0 for a row of this same batch that is about to be inserted
  date: string;
  description: string;
  amount: number;
  type: TransactionType;
  merchant: string;
  payment_source: PaymentSource;
  category: Category;
  external_transaction_id: string | null;
  /** Which hidden account holds it; absent for a row of this same batch */
  provider?: string;
}

/** A bank can book a late-night payment a day or two after the app shows it. */
export const MATCH_DAYS = 3;
export const GENERIC_NAMES = new Set(['UPI payment', 'Statement transaction']);

export const shiftDate = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
export const squeeze = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Whether two names can be the same payee, one of them possibly cut short by the bank. */
export function sameName(a: string, b: string): boolean {
  const [x, y] = [squeeze(a), squeeze(b)];
  if (x.length < 3 || y.length < 3 || GENERIC_NAMES.has(a) || GENERIC_NAMES.has(b)) return false;
  return x.startsWith(y.slice(0, 6)) || y.startsWith(x.slice(0, 6));
}

/** The user's statement rows around the dates being imported, searchable by UPI reference and by content. */
class StoredRows {
  private readonly byRef = new Map<string, StoredRow>();
  private readonly byMoney = new Map<string, StoredRow[]>();
  private readonly refs = new Map<StoredRow, string | null>();
  /** Payments known only from an alert without a reference, waiting for the statement that contains them */
  private readonly alerts: StoredRow[] = [];

  constructor(rows: StoredRow[]) {
    for (const r of rows) {
      const date = r.date.slice(0, 10);
      const id = r.external_transaction_id ?? '';
      const row = { ...r, date, amount: Number(r.amount) };
      if (r.provider === ALERTS_PROVIDER_ID && !id.startsWith('upi:')) this.alerts.push(row);
      else this.index(row, id.startsWith('upi:') ? id.slice(4, 16) : findUpiReference(r.description, date));
    }
  }

  private index(row: StoredRow, ref: string | null) {
    this.refs.set(row, ref);
    if (ref) this.byRef.set(`${ref}|${row.type}|${row.amount.toFixed(2)}`, row);
    const key = `${row.type}|${row.amount.toFixed(2)}`;
    const list = this.byMoney.get(key);
    if (list) list.push(row);
    else this.byMoney.set(key, [row]);
  }

  public add(r: IncomingRow) {
    const row: StoredRow = {
      id: 0, date: r.date, description: r.description, amount: r.amount, type: r.type, merchant: r.merchant,
      payment_source: r.source, category: r.category, external_transaction_id: r.externalId
    };
    this.index(row, r.ref);
  }

  /**
   * The alert for a statement row, each alert used once. The bank may book the payment up to three days later. Without
   * the same name only the same or next day counts: banks often print a code where the app shows the shop's name.
   */
  public takeAlert(row: IncomingRow, byName: boolean): StoredRow | null {
    const days = (a: StoredRow) => (Date.parse(row.date) - Date.parse(a.date)) / 86400000;
    const i = this.alerts.findIndex((a) =>
      a.type === row.type && a.amount.toFixed(2) === row.amount.toFixed(2) &&
      (row.source === 'Unknown/Other' || row.source === a.payment_source) &&
      days(a) >= 0 && days(a) <= (byName ? MATCH_DAYS : 1) && (!byName || sameName(a.merchant, row.merchant)));
    return i < 0 ? null : this.alerts.splice(i, 1)[0];
  }

  public find(row: IncomingRow): StoredRow | null {
    if (row.ref) {
      const same = this.byRef.get(`${row.ref}|${row.type}|${row.amount.toFixed(2)}`);
      if (same) return same;
    }
    const sameMoney = this.byMoney.get(`${row.type}|${row.amount.toFixed(2)}`) ?? [];

    if (row.ref) {
      // The other copy may have been printed without its reference. Only a single candidate with the same name will do.
      const near = sameMoney.filter((s) =>
        this.refs.get(s) === null && /upi/i.test(s.description) && Math.abs(Date.parse(s.date) - Date.parse(row.date)) <= 86400000 &&
        !GENERIC_NAMES.has(s.merchant) && (squeeze(s.merchant).startsWith(squeeze(row.merchant).slice(0, 6)) || squeeze(row.merchant).startsWith(squeeze(s.merchant).slice(0, 6))));
      return near.length === 1 ? near[0] : null;
    }

    // No reference: the same text on the same day, ignoring spaces (PDF and Excel copies differ only in those).
    // Repeats within one file are real, so the 2nd copy in a file only matches a 2nd stored copy.
    const text = squeeze(row.description);
    const copies = sameMoney.filter((s) => s.date === row.date && squeeze(s.description) === text);
    return copies[row.occurrence] ?? null;
  }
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

  /**
   * Saves the rows of one statement. The same payment can arrive more than once: in two overlapping statements, as PDF
   * and as Excel, or in both the bank's statement and the UPI app's. It is stored once. When the second copy comes from
   * the app, it proves which app was used, so the stored payment is completed instead of counted again.
   *
   * `app` is set only for a statement downloaded from that UPI app.
   */
  public static async importRows(userId: number, rows: StatementRowInput[], app: PaymentSource | null = null): Promise<StatementImportResult> {
    const result: StatementImportResult = { insertedCount: 0, skippedDuplicates: 0, appsMatched: 0, invalidRows: 0 };
    const incoming: IncomingRow[] = [];
    for (const row of rows) {
      const clean = this.normalize(row, app);
      if (clean) incoming.push(clean);
      else result.invalidRows++;
    }
    if (incoming.length === 0) return result;

    const account = await this.getOrCreateStatementAccount(userId);
    const dates = incoming.map((r) => r.date).sort();
    const stored = new StoredRows(
      await db.queryAll<StoredRow>(
        `SELECT t.id, CAST(t.transaction_date AS TEXT) AS date, t.description, t.amount, t.type, t.merchant, t.payment_source, t.category, t.external_transaction_id, a.provider_id AS provider
         FROM transactions t JOIN connected_accounts a ON a.id = t.account_id
         WHERE t.user_id = $1 AND a.provider_id IN ($2, $3) AND t.transaction_date >= $4 AND t.transaction_date <= $5
         ORDER BY t.id`,
        [userId, STATEMENT_PROVIDER_ID, ALERTS_PROVIDER_ID, shiftDate(dates[0], -MATCH_DAYS), shiftDate(dates[dates.length - 1], MATCH_DAYS)]
      )
    );

    let toInsert: IncomingRow[] = [];
    const toUpdate = new Map<number, StoredRow>();
    const fromAlerts: Array<[StoredRow, IncomingRow]> = [];
    for (const row of incoming) {
      const match = stored.find(row);
      if (!match) {
        toInsert.push(row);
        stored.add(row);
        continue;
      }
      if (match.provider === ALERTS_PROVIDER_ID) {
        match.provider = STATEMENT_PROVIDER_ID;
        fromAlerts.push([match, row]);
        result.skippedDuplicates++;
        continue;
      }
      // Older versions guessed the app from the payee's UPI ID and saved these rows without the reference as their id
      const guessed = row.ref !== null && (match.external_transaction_id ?? '').startsWith('stmt:');
      if (guessed) {
        Object.assign(match, { payment_source: row.source, category: row.category, merchant: row.merchant, external_transaction_id: row.externalId });
        toUpdate.set(match.id, match);
      }
      const fillsApp = !guessed && match.payment_source !== row.source && (app !== null || match.payment_source === 'Unknown/Other');
      if (fillsApp) {
        match.payment_source = row.source;
        result.appsMatched++;
        toUpdate.set(match.id, match);
      } else {
        result.skippedDuplicates++;
      }
      // The app prints the full name where the bank cut it short ("Sri Muruga"), which can also reveal the category
      if (app !== null && !GENERIC_NAMES.has(row.merchant)) {
        const cutShort = squeeze(row.merchant).startsWith(squeeze(match.merchant)) && row.merchant.length > match.merchant.length;
        const learnsCategory = match.category === 'Other' && row.category !== 'Other';
        if (cutShort || GENERIC_NAMES.has(match.merchant)) match.merchant = row.merchant;
        if (learnsCategory) match.category = row.category;
        if (cutShort || learnsCategory) toUpdate.set(match.id, match);
      }
    }

    // Payments already counted from an alert: the same name first, so two equal amounts are not swapped
    for (const byName of [true, false]) {
      toInsert = toInsert.filter((row) => {
        const alert = stored.takeAlert(row, byName);
        if (alert) {
          fromAlerts.push([alert, row]);
          result.skippedDuplicates++;
        }
        return !alert;
      });
    }
    // The statement's date, text and reference take over; the alert's app and full name are kept
    for (const [alert, row] of fromAlerts) {
      await db.query(
        `UPDATE transactions SET account_id = $1, transaction_date = $2, description = $3, external_transaction_id = $4, merchant = $5, category = $6
         WHERE id = $7 AND user_id = $8`,
        [
          account.id, row.date, row.description, row.externalId,
          GENERIC_NAMES.has(alert.merchant) ? row.merchant : alert.merchant,
          alert.category === 'Other' ? row.category : alert.category,
          alert.id, userId
        ]
      );
    }

    toUpdate.delete(0); // rows of this same batch, not saved yet
    const updates = [...toUpdate.values()];
    for (let i = 0; i < updates.length; i += 8) {
      await Promise.all(updates.slice(i, i + 8).map((m) =>
        db.query('UPDATE transactions SET payment_source = $1, category = $2, merchant = $3, external_transaction_id = $4 WHERE id = $5 AND user_id = $6', [
          m.payment_source, m.category, m.merchant, m.external_transaction_id, m.id, userId
        ])
      ));
    }
    const COLUMNS = 10;
    const CHUNK = 100;
    for (let i = 0; i < toInsert.length; i += CHUNK) {
      const chunk = toInsert.slice(i, i + CHUNK);
      const values = chunk.map((_r, n) => `(${Array.from({ length: COLUMNS }, (_c, c) => `$${n * COLUMNS + c + 1}`).join(', ')})`).join(', ');
      await db.query(
        `INSERT INTO transactions (account_id, user_id, transaction_date, description, amount, type, merchant, payment_source, category, external_transaction_id)
         VALUES ${values}`,
        chunk.flatMap((r) => [account.id, userId, r.date, r.description, r.amount, r.type, r.merchant, r.source, r.category, r.externalId])
      );
    }
    result.insertedCount = toInsert.length;

    await AAIngestionService.ensureDefaultBudgets(userId);
    return result;
  }

  private static normalize(row: StatementRowInput, app: PaymentSource | null): IncomingRow | null {
    const description = typeof row?.description === 'string' ? row.description.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    const amount = typeof row?.amount === 'number' ? Math.round(row.amount * 100) / 100 : NaN;
    const type: TransactionType | null = row?.type === 'Debit' || row?.type === 'Credit' ? row.type : null;
    if (!isValidIsoDate(row?.date) || !description || !type || !isFinite(amount) || amount <= 0 || amount > 1e9) return null;

    const occurrence = Number.isInteger(row.occurrence) && (row.occurrence as number) >= 0 ? (row.occurrence as number) : 0;
    const given = typeof row.ref === 'string' && /^\d{12}$/.test(row.ref) && (app || /upi/i.test(description)) ? row.ref : null;
    const ref = given ?? findUpiReference(description, row.date);
    const merchant = deriveMerchant(description);
    const key = `${row.date}|${amount.toFixed(2)}|${type}|${description.toLowerCase()}|${occurrence}`;
    return {
      date: row.date,
      description,
      amount,
      type,
      occurrence,
      ref,
      merchant,
      source: app ?? detectPaymentSource(description, type),
      category: type === 'Debit' ? CategorizationService.categorize(merchant, categoryText(description)) : 'Other',
      externalId: ref ? `upi:${ref}:${type === 'Debit' ? 'D' : 'C'}` : `stmt:${createHash('sha1').update(key).digest('hex').slice(0, 24)}`,
      isUpi: app !== null || /upi/i.test(description)
    };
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
    const sourceRows = await db.queryAll<{ source: PaymentSource; merchant: string; amount: number; c: number }>(
      `SELECT t.payment_source AS source, t.merchant AS merchant, SUM(t.amount) AS amount, COUNT(*) AS c
       ${base} AND t.type = 'Debit' GROUP BY t.payment_source, t.merchant ORDER BY SUM(t.amount) DESC`,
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
    const bySource = new Map<PaymentSource, SourceSummary>();
    for (const r of sourceRows) {
      const s = bySource.get(r.source) ?? { source: r.source, amount: 0, count: 0, percent: 0, merchants: [] };
      s.amount = Math.round((s.amount + Number(r.amount)) * 100) / 100;
      s.count += Number(r.c);
      if (s.merchants.length < 5) s.merchants.push({ merchant: r.merchant, amount: Number(r.amount), count: Number(r.c) });
      bySource.set(r.source, s);
    }
    const sources = [...bySource.values()]
      .map((s) => ({ ...s, percent: totalSpent > 0 ? Math.round((s.amount / totalSpent) * 100) : 0 }))
      .sort((a, b) => Number(a.source === 'Unknown/Other') - Number(b.source === 'Unknown/Other') || b.amount - a.amount);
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
      sources,
      topMerchants: merchantRows.map((r) => ({ merchant: r.merchant, amount: Number(r.amount), count: Number(r.c) })),
      monthly: monthRows.map((r) => ({ month: r.month, spent: Number(r.spent) })).reverse()
    };
  }
}
