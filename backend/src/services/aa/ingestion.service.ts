import { db } from '../../db/database.js';
import {
  type NormalizedTransaction,
  type IngestionResult,
  type AccountMetadata
} from './types.js';

/** Example plans given before anything is known about how the user spends. */
export const DEFAULT_BUDGETS: ReadonlyArray<readonly [string, number]> = [
  ['Food', 4000],
  ['Transport', 2000],
  ['Shopping', 2500],
  ['Bills', 2000],
  ['Entertainment', 1500]
];

export class AAIngestionService {
  /**
   * Safely ingests normalized transactions with duplicate protection based primarily on stable
   * external/provider transaction identifiers, falling back to content matching only when no external ID exists.
   */
  public static async ingestTransactions(
    accountMeta: AccountMetadata,
    transactions: NormalizedTransaction[]
  ): Promise<IngestionResult> {
    let insertedCount = 0;
    let skippedDuplicates = 0;
    const insertedTxs: NormalizedTransaction[] = [];

    for (const tx of transactions) {
      // 1. Validation Safeguards
      if (typeof tx.amount !== 'number' || isNaN(tx.amount) || tx.amount <= 0) {
        continue;
      }
      if (!tx.transaction_date || !/^\d{4}-\d{2}-\d{2}$/.test(tx.transaction_date)) {
        continue;
      }

      // 2. Duplicate Detection:
      // Priority A: Check by stable external_transaction_id if available
      // Priority B: Content-based match against rows without an external ID, used when
      //   the incoming row has no ID, or has one but matches nothing (rows saved before
      //   external IDs existed have none, and must not be imported a second time)
      let existing: { id: number } | undefined;

      if (tx.external_transaction_id && tx.external_transaction_id.trim().length > 0) {
        existing = await db.queryOne<{ id: number }>(`
          SELECT id FROM transactions
          WHERE user_id = $1
            AND external_transaction_id = $2
          LIMIT 1
        `, [
          accountMeta.userId,
          tx.external_transaction_id.trim()
        ]);
      }

      if (!existing) {
        existing = await db.queryOne<{ id: number }>(`
          SELECT id FROM transactions
          WHERE user_id = $1
            AND account_id = $2
            AND transaction_date = $3
            AND amount = $4
            AND type = $5
            AND merchant = $6
            AND payment_source = $7
            AND (external_transaction_id IS NULL OR external_transaction_id = '')
          LIMIT 1
        `, [
          accountMeta.userId,
          accountMeta.accountId,
          tx.transaction_date,
          tx.amount,
          tx.type,
          tx.merchant,
          tx.payment_source
        ]);
      }

      if (existing) {
        skippedDuplicates++;
        continue;
      }

      // 3. Insert new unique transaction
      await db.query(`
        INSERT INTO transactions (account_id, user_id, transaction_date, description, amount, type, merchant, payment_source, category, external_transaction_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `, [
        accountMeta.accountId,
        accountMeta.userId,
        tx.transaction_date,
        tx.description,
        tx.amount,
        tx.type,
        tx.merchant,
        tx.payment_source,
        tx.category,
        tx.external_transaction_id?.trim() || null
      ]);

      insertedCount++;
      insertedTxs.push(tx);
    }

    // 4. Ensure default spending budgets exist for the user
    await this.ensureDefaultBudgets(accountMeta.userId);

    return {
      totalProcessed: transactions.length,
      insertedCount,
      skippedDuplicates,
      transactions: insertedTxs
    };
  }

  /**
   * Initializes standard budget envelopes if none are configured for the user.
   */
  public static async ensureDefaultBudgets(userId: number): Promise<void> {
    const existingBudget = await db.queryOne<{ c: number }>('SELECT COUNT(*) as c FROM budgets WHERE user_id = $1', [userId]);
    if (Number(existingBudget?.c ?? 0) === 0) {
      for (const [cat, limit] of DEFAULT_BUDGETS) {
        await db.query('INSERT INTO budgets (user_id, category, limit_amount) VALUES ($1, $2, $3)', [userId, cat, limit]);
      }
    }
  }
}
