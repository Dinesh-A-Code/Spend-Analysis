/**
 * npm run test:statements:any
 * Statements from banks that do not exist: column names, their order, how an empty column looks, date style, page
 * layout and newest/oldest first are all drawn at random. Most must be read exactly. The rest must be refused or
 * shown to the user for checking. A wrong reading that claims to be verified is the one thing that must never happen.
 */
import { makeLedger, rng, type Tx } from './ledger.js';
import { csv, inr, N, pdfTable } from './formats.js';
import { makeXlsx } from './files.js';
import { parse } from './adapter.js';
import { StatementError } from '../../frontend/src/services/statementParser.js';

const runs = Number(process.argv.find((a) => a.startsWith('--runs='))?.slice(7) ?? 600);
const verbose = process.argv.includes('-v');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const tally: Record<string, number> = { exact: 0, noticed: 0, asked: 0, refused: 0, wrong: 0, crash: 0 };
const notes: string[] = [];

for (let seed = 1; seed <= runs; seed++) {
  const r = rng(seed * 7 + 3);
  const pick = <T>(list: T[]): T => list[Math.floor(r() * list.length)];
  const ledger = makeLedger(seed, '2026-01-01', pick([25, 60, 120]));
  const kind = pick(['pdf', 'pdf', 'pdf', 'csv', 'xlsx']);
  const blank = pick(['', '', '-', '0.00']);
  const heads = pick(['normal', 'normal', 'odd', 'none']);
  const money = pick([inr, (n: number) => n.toFixed(2)]);
  const one = pick([false, false, true]); // one amount column marked Dr/Cr instead of two
  const mark = pick([' Cr', ' CR', '(Cr)', '', '']);
  const newest = r() < 0.4;
  const narr = pick([N.hdfc, N.sbi, N.slash, N.kotak, N.union]);
  const date = pick<(t: Tx) => string>([
    (t) => t.date.split('-').reverse().join('/'), (t) => t.date.split('-').reverse().join('-'),
    (t) => { const [y, m, d] = t.date.split('-'); return `${d}-${m}-${y.slice(2)}`; },
    (t) => { const [y, m, d] = t.date.split('-'); return `${d} ${MON[+m - 1]} ${y}`; },
    (t) => { const [y, m, d] = t.date.split('-'); return `${d}-${MON[+m - 1]}-${y.slice(2)}`; },
  ]);
  const title = (normal: string[], odd: string) => (heads === 'none' ? '' : heads === 'odd' ? odd : pick(normal));
  type Col = { title: string; get: (t: Tx, i: number) => string; w: number; right?: boolean; wrap?: number };
  const dateCol: Col = { title: title(['Date', 'Txn Date', 'Transaction Date', 'Post Date'], 'Dated'), get: date, w: 62 };
  const value: Col = { title: title(['Value Date', 'Val Dt'], 'Effective'), get: date, w: 62 };
  const desc: Col = { title: title(['Narration', 'Particulars', 'Description', 'Remarks', 'Transaction Reference'], 'What'), get: narr, w: 160, wrap: 34 };
  const ref: Col = { title: title(['Chq/Ref No', 'Ref.No./Chq.No.', 'Cheque No'], 'Slip'), get: () => blank && '-', w: 50 };
  const side = (want: Tx['type']) => (t: Tx) => (t.type === want ? money(t.amount) : blank);
  const out: Col = { title: title(['Debit', 'Withdrawal', 'Withdrawals', 'Withdrawal (Dr)', 'Paid Out'], 'Less'), get: side('Debit'), w: 62, right: true };
  const inn: Col = { title: title(['Credit', 'Deposit', 'Deposits', 'Deposit (Cr)', 'Paid In'], 'Plus'), get: side('Credit'), w: 62, right: true };
  const single: Col = { title: title(['Amount', 'Transaction Amount', 'Debit/Credit'], 'Sum'), get: (t) => `${money(t.amount)} ${t.type === 'Debit' ? 'Dr' : 'Cr'}`, w: 80, right: true };
  const bal: Col = { title: title(['Balance', 'Closing Balance', 'Running Balance', 'Balance (INR)'], 'Left'), get: (t) => money(t.balance) + mark, w: 72, right: true };
  const serial: Col = { title: title(['S.No', 'Sl. No.', '#'], 'N'), get: (_t, i) => String(i + 1), w: 24 };

  const amounts = one ? [single] : r() < 0.5 ? [out, inn] : [inn, out];
  const right = r() < 0.12 ? [bal, ...amounts] : [...amounts, bal];
  const cols = [...(r() < 0.3 ? [serial] : []), dateCol, ...(r() < 0.4 ? [value] : []), desc, ...(r() < 0.5 ? [ref] : []), ...right];
  // Every fifth statement is faulty: a payment left out, or its amount misprinted. The app has to notice.
  const at = 5 + Math.floor(r() * (ledger.length - 10));
  const faulty = seed % 5 === 0;
  if (faulty && r() < 0.5) ledger.splice(at, 1);
  else if (faulty) ledger[at] = { ...ledger[at], amount: ledger[at].amount + 100 };
  const list = newest ? [...ledger].reverse() : ledger;
  const label = `#${seed} ${kind} heads=${heads} blank="${blank}" ${one ? 'one-column' : 'two-column'} ${newest ? 'newest' : 'oldest'}-first [${cols.map((c) => c.title || '?').join(' | ')}]`;

  let bytes: Buffer;
  if (kind === 'pdf') {
    let x = 20;
    const placed = cols.map((c) => { const at = { title: [c.title], x: c.right ? x + c.w - 6 : x, right: c.right, get: c.get, wrap: c.wrap }; x += c.w; return at; });
    bytes = pdfTable(list, { preamble: ['Some Co-operative Bank Ltd', 'Statement of account'], cols: placed, middle: r() < 0.25 });
  } else {
    const table = [['Some Co-operative Bank Ltd'], ['Account', 'XXXX4021'], ...(heads === 'none' ? [] : [cols.map((c) => c.title)]), ...list.map((t, i) => cols.map((c) => c.get(t, i)))];
    bytes = kind === 'csv' ? csv(table) : makeXlsx([{ name: 'Sheet1', rows: table }]);
  }

  let result = 'crash';
  let detail = '';
  try {
    const s = await parse(`statement.${kind}`, bytes);
    const same = s.transactions.length === list.length && s.transactions.every((t, i) => t.date === list[i].date && Math.abs(t.amount - list[i].amount) < 0.006 && t.type === list[i].type);
    result = faulty ? (s.verified ? 'wrong' : 'noticed') : same ? 'exact' : s.verified ? 'wrong' : 'asked';
    const k = list.findIndex((t, i) => { const g = s.transactions[i]; return !g || g.date !== t.date || Math.abs(g.amount - t.amount) > 0.005 || g.type !== t.type; });
    detail = `${s.transactions.length}/${list.length} rows, check ${s.check.matched}/${s.check.compared}, first difference ${k}: ${JSON.stringify(s.transactions[k])} want ${list[k]?.date} ${list[k]?.type} ${list[k]?.amount}`;
  } catch (e) {
    result = e instanceof StatementError ? (faulty ? 'noticed' : 'refused') : 'crash';
    detail = (e as Error).message;
  }
  tally[result]++;
  if (result !== 'exact' && result !== 'noticed') notes.push(`${result.toUpperCase()} ${label}\n      ${detail}`);
}

console.log(`${runs} made-up bank layouts: ${tally.exact} read exactly, ${tally.noticed} of ${Math.floor(runs / 5)} faulty ones noticed, ${tally.asked} shown to the user to check, ${tally.refused} refused, ${tally.wrong} WRONG BUT CLAIMED RIGHT, ${tally.crash} crashes`);
for (const n of notes.slice(0, verbose ? 40 : 6)) console.log('  ', n);
const ok = tally.wrong === 0 && tally.crash === 0 && tally.exact / (runs - Math.floor(runs / 5)) >= 0.95;
console.log(ok ? '\nALL PASSING' : '\nNOT PASSING');
process.exit(ok ? 0 : 1);
