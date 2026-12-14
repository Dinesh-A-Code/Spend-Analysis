/** Connects the lab to the app's real code: the same file reader as the phone, the same rules as the server. */
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import readXlsxFile from 'read-excel-file/node';
import { FORMATS } from './formats.js';
import { makeLedger, type Tx } from './ledger.js';
import { parseStatementBytes, type ParsedStatement } from '../../frontend/src/services/statementParser.js';
import { categoryText, deriveMerchant, detectPaymentSource } from '../../backend/src/services/narration.service.js';
import { CategorizationService } from '../../backend/src/services/categorization.service.js';

export interface Read { date: string; amount: number; type: 'Debit' | 'Credit'; description: string; merchant: string; category: string; source: string }

export async function parse(name: string, bytes: Buffer, password?: string): Promise<ParsedStatement> {
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return parseStatementBytes(name, data, {
    pdf: async () => pdfjs,
    xlsx: async (d) => (await readXlsxFile(Buffer.from(d))) as never,
  }, password);
}

export async function readFile(name: string, bytes: Buffer, password?: string): Promise<{ read: Read[]; check: ParsedStatement['check']; app: string | null }> {
  const { transactions, app, check } = await parse(name, bytes, password);
  const read = transactions.map((t) => {
    const merchant = deriveMerchant(t.description);
    return {
      ...t, merchant,
      category: t.type === 'Debit' ? CategorizationService.categorize(merchant, categoryText(t.description)) : 'Other',
      source: app ?? detectPaymentSource(t.description, t.type),
    };
  });
  return { read, check, app };
}

/**
 * The whole journey against a throwaway database: upload files as the phone does, then compare what the app would
 * show (totals, spending per UPI app, this month's budget) with the truth.
 */
export async function importAll(): Promise<boolean> {
  const url = process.env.DATABASE_URL;
  if (url && !['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) {
    throw new Error('Refusing to run against a database that is not on this machine: unset DATABASE_URL.');
  }
  const { db, initDatabase } = await import('../../backend/src/db/database.js');
  const { AuthService } = await import('../../backend/src/services/auth.service.js');
  const { StatementImportService } = await import('../../backend/src/services/statementImport.service.js');
  const { AnalyticsService } = await import('../../backend/src/services/analytics.service.js');
  await initDatabase();

  let ok = true;
  const expect = (label: string, got: unknown, want: unknown) => {
    const same = typeof got === 'number' && typeof want === 'number' ? Math.abs(got - want) < 0.01 : got === want;
    if (!same) ok = false;
    console.log(`  ${same ? 'ok  ' : 'FAIL'} ${label}: ${got}${same ? '' : ` (should be ${want})`}`);
  };
  const sum = (l: Tx[]) => Math.round(l.reduce((s, t) => s + t.amount, 0) * 100) / 100;

  const journeys: Array<[string, string[]]> = [
    ['Bank PDF, same period again as CSV, then all three app statements', ['hdfc-pdf', 'hdfc-csv', 'google-pay-pdf', 'phonepe-pdf', 'paytm-xlsx']],
    ['App statements first, the bank statement last', ['phonepe-pdf', 'paytm-pdf', 'google-pay-pdf', 'sbi-xls-text']],
    ['A bank that prints only UPI IDs, plus the apps', ['bob-csv', 'google-pay-pdf', 'phonepe-pdf', 'paytm-xlsx']],
  ];
  const ledger = makeLedger(77);
  for (const [title, files] of journeys) {
    console.log(`\n${title}`);
    const email = `lab.${Date.now()}.${Math.random().toString(36).slice(2)}@example.com`;
    const uid = (await AuthService.signup({ name: 'Lab', email, password: 'Str0ng!Pass1', phone: '9876543210' })).user.id;
    const t0 = Date.now();
    for (const id of files) {
      const f = FORMATS.find((x) => x.id === id)!;
      const { transactions, app } = await parse(f.file, f.make(ledger), f.password);
      const total = { inserted: 0, matched: 0, dup: 0, bad: 0 };
      for (let i = 0; i < transactions.length; i += 300) {
        const r = await StatementImportService.importRows(uid, transactions.slice(i, i + 300), app);
        total.inserted += r.insertedCount; total.matched += r.appsMatched; total.dup += r.skippedDuplicates; total.bad += r.invalidRows;
      }
      console.log(`  ${id.padEnd(16)} ${transactions.length} rows: ${total.inserted} new, ${total.matched} matched to the app, ${total.dup} already there, ${total.bad} refused`);
    }
    const s = (await StatementImportService.getSummary(uid))!;
    const spent = ledger.filter((t) => t.type === 'Debit');
    expect('transactions stored', s.transactionCount, ledger.length);
    expect('total spent', s.totalSpent, sum(spent));
    expect('money in', s.totalIncome, sum(ledger.filter((t) => t.type === 'Credit')));
    for (const app of ['Google Pay', 'PhonePe', 'Paytm'] as const) expect(`through ${app}`, s.sources.find((x) => x.source === app)?.amount, sum(spent.filter((t) => t.app === app)));
    expect('not through an app (card, cash, bank transfer)', s.sources.find((x) => x.source === 'Unknown/Other')?.amount, sum(spent.filter((t) => !t.app)));

    // The same numbers through the screens' own calculation, for the last month in the statement
    const month = spent.filter((t) => t.date.startsWith('2026-11'));
    const a = await AnalyticsService.getUPIAnalysis(uid, 'monthly', '2026-11-30');
    expect('Home: spent in November', a.total_spending, sum(month));
    expect('Home: Google Pay in November', a.upi_source_breakdown['Google Pay'], sum(month.filter((t) => t.app === 'Google Pay')));
    const food = a.plan_comparison['Food'];
    expect('Budget: Food plan left in November', food.variance, food.budget_limit - a.category_breakdown['Food']);
    console.log(`  (${Date.now() - t0} ms)`);
    await db.query('DELETE FROM users WHERE id = $1', [uid]);
  }
  return ok;
}
