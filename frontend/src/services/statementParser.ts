import { detectUpiApp, readAppStatement, type UpiApp } from './upiAppStatement.js';
import { readXls } from './xlsReader.js';

/**
 * Reads a statement (CSV, Excel or text PDF) into plain transactions, entirely on the device.
 * Only the extracted rows are ever sent to the server, never the file or its password.
 *
 * Every format is first turned into rows of positioned cells. For a bank statement, one extractor then
 * finds the header (Date / Narration / Withdrawal / Deposit / Balance ...) and reads the rows under it, and
 * the bank's own running balance is used to check the result. Google Pay, PhonePe and Paytm statements
 * are recognised by their titles and read by upiAppStatement.ts.
 */

export type TxType = 'Debit' | 'Credit';

export interface ParsedTransaction {
  date: string; // YYYY-MM-DD
  description: string;
  amount: number; // always positive
  type: TxType;
  /** How many identical rows came earlier in the file, so repeated purchases stay distinct */
  occurrence: number;
  /** The 12-digit UPI reference, when the file lists it apart from the description */
  ref?: string;
}

export interface ParsedStatement {
  transactions: ParsedTransaction[];
  /** The UPI app this statement came from; null for a bank statement */
  app: UpiApp | null;
  /**
   * How the reading compares with the bank's own figures: `compared` rows could be checked against the running
   * balance (or the app's printed totals) and `matched` agreed. Both are 0 when the file has nothing to check against.
   */
  check: { compared: number; matched: number };
}

/** A piece of text and the horizontal span [x, x2] it occupies (column index for sheets, points for PDFs). */
export interface Cell {
  text: string;
  x: number;
  x2: number;
  /** Height on the page, falling from the first page to the last (PDF only) */
  y?: number;
}
export type Row = Cell[];

export class StatementError extends Error {}
export class PasswordRequiredError extends Error {
  constructor(public readonly incorrect: boolean) {
    super(incorrect ? 'That password is not correct.' : 'This PDF is password protected.');
  }
}

export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_TRANSACTIONS = 10000;

/* ---------------------------------- dates & amounts ---------------------------------- */

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function iso(y: number, m: number, d: number): string | null {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const fullYear = (y: number) => (y < 100 ? 2000 + y : y);

const DATE_PATTERNS: Array<{ re: RegExp; read: (m: RegExpMatchArray) => string | null }> = [
  { re: /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/, read: (m) => iso(+m[1], +m[2], +m[3]) },
  { re: /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)/, read: (m) => iso(fullYear(+m[3]), +m[2], +m[1]) },
  { re: /^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/. ,]*(\d{4}|\d{2})(?!\d)/, read: (m) => {
    const mon = MONTHS[m[2].slice(0, m[2].toLowerCase().startsWith('sept') ? 4 : 3).toLowerCase()];
    return mon ? iso(fullYear(+m[3]), mon, +m[1]) : null;
  } },
  { re: /^([A-Za-z]{3,9})[-/. ]+(\d{1,2})[,]?[-/. ]+(\d{4})(?!\d)/, read: (m) => {
    const mon = MONTHS[m[1].slice(0, 3).toLowerCase()];
    return mon ? iso(+m[3], mon, +m[2]) : null;
  } },
];

/** Reads a date at the start of `text` (day-first, as Indian banks print it). Returns the date and what follows it. */
export function readLeadingDate(text: string): { date: string; rest: string } | null {
  const t = text.trim();
  for (const { re, read } of DATE_PATTERNS) {
    const m = t.match(re);
    if (m) {
      const date = read(m);
      if (date) return { date, rest: t.slice(m[0].length).replace(/^[\s,]+/, '') };
    }
  }
  return null;
}

export function parseDate(text: string): string | null {
  return readLeadingDate(text)?.date ?? null;
}

export interface ParsedAmount {
  value: number; // absolute
  negative: boolean;
  drcr: 'Dr' | 'Cr' | null;
}

export function parseAmount(text: string): ParsedAmount | null {
  let t = text.trim();
  if (!t) return null;
  let negative = false;
  let drcr: 'Dr' | 'Cr' | null = null;

  const suffix = t.match(/\s*\(?(dr|cr|debit|credit)\.?\)?\.?$/i);
  if (suffix) {
    drcr = suffix[1].toLowerCase().startsWith('d') ? 'Dr' : 'Cr';
    t = t.slice(0, suffix.index).trim();
  }
  if (/^\(.*\)$/.test(t)) {
    negative = true;
    t = t.slice(1, -1);
  }
  t = t.replace(/^(₹|rs\.?|inr)\s*/i, '').replace(/\s/g, '');
  if (t.startsWith('-') || t.startsWith('−')) {
    negative = true;
    t = t.slice(1);
  } else if (t.startsWith('+')) {
    t = t.slice(1);
  }
  t = t.replace(/^(₹|rs\.?|inr)/i, '');
  if (!/^\d{1,3}(,\d{2,3})*(\.\d+)?$|^\d+(\.\d+)?$/.test(t)) return null;
  const value = Number(t.replace(/,/g, ''));
  if (!isFinite(value)) return null;
  return { value, negative, drcr };
}

/* ------------------------------------ CSV / sheets ------------------------------------ */

/** Quote-aware CSV reader. The delimiter is the one that reveals a statement header, else the most common one. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\ufeff/, '');
  const sample = clean.split(/\r?\n/).slice(0, 20).join('\n');
  const count = (ch: string) => (sample.match(new RegExp(ch === '\t' ? '\\t' : `\\${ch}`, 'g')) || []).length;
  const delimiters = [',', ';', '\t', '|'].sort((a, b) => count(b) - count(a));
  if (count(delimiters[1]) > 0) {
    for (const d of delimiters) {
      const rows = splitCsv(clean, d);
      if (sheetToRows(rows.slice(0, 60)).some((r) => detectHeader(r))) return rows;
    }
  }
  return splitCsv(clean, delimiters[0]);
}

function splitCsv(clean: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field.trim() === '') { quoted = true; field = ''; } // a quote inside a value is just text
    else if (c === delimiter) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

export type SheetValue = string | number | boolean | Date | null | undefined;

export function sheetToRows(matrix: SheetValue[][]): Row[] {
  return matrix.map((line) => {
    const cells: Cell[] = [];
    line.forEach((v, i) => {
      let text = '';
      if (v instanceof Date) text = v.toISOString().slice(0, 10);
      else if (typeof v === 'number') text = Number.isInteger(v) ? String(v) : v.toFixed(2);
      else if (v !== null && v !== undefined) text = String(v).replace(/\s+/g, ' ').trim();
      if (text) cells.push({ text, x: i, x2: i + 0.9 });
    });
    return cells;
  }).filter((r) => r.length > 0);
}

/* ------------------------------------- extraction ------------------------------------- */

type Role = 'date' | 'desc' | 'debit' | 'credit' | 'amount' | 'balance' | 'drcr' | 'ref' | 'vpa' | 'other';
interface Column { role: Role; x: number; x2: number }

function roleOf(raw: string): Role {
  const t = raw.toLowerCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(dr ?[/|] ?cr|cr ?[/|] ?dr|txn type|transaction type|type)$/.test(t)) return 'drcr';
  if (/balance|^bal\b/.test(t)) return 'balance';
  const out = /withdraw|debit|paid out|money out|\bdr\b/.test(t);
  const inn = /deposit|credit|paid in|money in|\bcr\b/.test(t);
  if (out && inn) return 'amount'; // one column for both, e.g. "Withdrawal (Dr)/ Deposit (Cr)"
  if (out) return 'debit';
  if (inn) return 'credit';
  if (/upi id/.test(t)) return 'vpa';
  if (/\b(ref|reference|utr|rrn)\b/.test(t)) return 'ref';
  if (/narration|description|particulars|remarks|details|transaction/.test(t) && !/date|type|\bid\b|\bno\b/.test(t)) return 'desc';
  if (/\bdate\b/.test(t)) return /value|valu/.test(t) ? 'other' : 'date';
  if (/\bamount\b|\bamt\b/.test(t)) return 'amount';
  return 'other';
}

/** A header row has a date column plus at least one money column. */
function detectHeader(row: Row): Column[] | null {
  const columns: Column[] = row.map((c) => ({ role: roleOf(c.text), x: c.x, x2: c.x2 }));
  const has = (r: Role) => columns.some((c) => c.role === r);
  if (!has('date')) {
    // Some files only have a value date
    const i = row.findIndex((c) => /^value? ?date$/i.test(c.text.trim()));
    if (i >= 0) columns[i].role = 'date';
  }
  if (!has('date') || !(has('debit') || has('credit') || has('amount'))) return null;
  // First column of each role wins; later duplicates (e.g. a second "Date") are ignored
  const seen = new Set<Role>();
  return columns.map((c) => {
    if (c.role === 'other') return c;
    if (seen.has(c.role)) return { ...c, role: 'other' as Role };
    seen.add(c.role);
    return c;
  });
}

const HEADER_WORDS = new Set(
  ('value valu val txn tran trans transaction posting post date dat dt narration description particulars remarks details cheque chq ' +
    'check ref reference no number id instrument withdrawal withdrawals deposit deposits debit debits credit credits dr cr amount amt ' +
    'balance bal closing running available inr rs type mode branch code sol time s sl sr utr upi and in').split(' ')
);
const isHeaderLike = (row: Row) =>
  row.every((c) => (c.text.toLowerCase().match(/[a-z]+/g) ?? []).every((w) => HEADER_WORDS.has(w)) && !/\d/.test(c.text));

/** A header printed over two or three lines ("Withdrawal" above "Amount (INR)") is stacked back into one. */
function headerAt(rows: Row[], i: number): { columns: Column[]; next: number } | null {
  let best: { columns: Column[]; next: number } | null = null;
  const merged: Row = rows[i].map((c) => ({ ...c }));
  for (let n = i; n < Math.min(i + 3, rows.length); n++) {
    if (n > i) {
      if (rows[n][0].y === undefined || !isHeaderLike(rows[i]) || !isHeaderLike(rows[n]) || rows[n - 1][0].y! - rows[n][0].y! > 25) break;
      for (const c of rows[n]) {
        const over = merged.find((m) => Math.min(m.x2, c.x2) - Math.max(m.x, c.x) > 0);
        if (over) { over.text += ` ${c.text}`; over.x = Math.min(over.x, c.x); over.x2 = Math.max(over.x2, c.x2); }
        else merged.push({ ...c });
      }
    }
    const columns = detectHeader(merged);
    if (columns) best = { columns, next: n + 1 };
  }
  return best;
}

function assignRole(cell: Cell, columns: Column[]): Role {
  let best: Column | null = null;
  let bestOverlap = 0;
  for (const col of columns) {
    const overlap = Math.min(cell.x2, col.x2) - Math.max(cell.x, col.x);
    if (overlap > bestOverlap) { best = col; bestOverlap = overlap; }
  }
  if (!best) {
    const mid = (cell.x + cell.x2) / 2;
    let bestDist = Infinity;
    for (const col of columns) {
      const d = Math.abs(mid - (col.x + col.x2) / 2);
      if (d < bestDist) { best = col; bestDist = d; }
    }
  }
  return best ? best.role : 'other';
}

const SKIP_DESC = /(opening|closing) balance|balance (brought |carried )?forward|brought forward|carried forward|\bb\/f\b|\bc\/f\b|^(grand |page |sub ?)?total\b|statement summary|page \d+/i;

interface Draft {
  date: string;
  description: string;
  amount: number;
  type: TxType;
  balance: number | null;
  /** False when nothing in the row says whether money came in or went out */
  sure: boolean;
  ref?: string;
}

const round = (n: number) => Math.round(n * 100) / 100;
const same = (a: number, b: number) => Math.abs(a - b) < 0.006;
const signed = (d: Draft) => (d.type === 'Debit' ? -d.amount : d.amount);

/**
 * Checks the rows against the running balance the bank printed. Where the balance shows that a row went the
 * other way (money in, not out), the balance is believed. Works for oldest-first and newest-first files.
 */
function reconcile(drafts: Draft[]): { compared: number; matched: number } {
  const before = (i: number, step: 1 | -1) => drafts[i - step]?.balance ?? null;
  const agrees = (i: number, step: 1 | -1, flip = false) => {
    const prev = before(i, step);
    const d = drafts[i];
    return prev !== null && d.balance !== null && same(round(prev + (flip ? -1 : 1) * signed(d)), d.balance);
  };
  const score = (step: 1 | -1) => drafts.reduce((n, _d, i) => n + (agrees(i, step) || agrees(i, step, true) ? 1 : 0), 0);
  const step = score(1) >= score(-1) ? 1 : -1;

  let compared = 0;
  let matched = 0;
  drafts.forEach((d, i) => {
    if (before(i, step) === null || d.balance === null) return;
    compared++;
    if (agrees(i, step)) matched++;
    else if (agrees(i, step, true)) { d.type = d.type === 'Debit' ? 'Credit' : 'Debit'; matched++; }
  });
  return { compared, matched };
}

function finish(drafts: Draft[]): { transactions: ParsedTransaction[]; check: ParsedStatement['check'] } {
  const check = reconcile(drafts);
  const seen = new Map<string, number>();
  const transactions = drafts.map((d) => {
    const description = d.description.replace(/\s+/g, ' ').trim();
    const key = `${d.date}|${d.amount.toFixed(2)}|${d.type}|${description.toLowerCase()}`;
    const occurrence = seen.get(key) ?? 0;
    seen.set(key, occurrence + 1);
    return { date: d.date, description, amount: d.amount, type: d.type, occurrence, ...(d.ref ? { ref: d.ref } : {}) };
  }).filter((t) => t.description.length > 0);
  return { transactions, check };
}

/** What sits between two headers: transactions, and loose lines of wrapped narration that belong to one of them. */
type Item =
  | { kind: 'tx'; draft: Draft; y?: number; x2: number; above: number }
  | { kind: 'text'; text: string; y: number; x: number; x2: number }
  | { kind: 'break' };

const median = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)] ?? 0;

/**
 * Gives every wrapped PDF line back to its transaction. Most banks start the narration on the dated line and wrap
 * downwards; some centre the date against the narration, so part of it is printed above the date.
 */
function attachWrappedLines(items: Item[], descX: number) {
  const keep = items.filter((i) => i.kind !== 'text' || (i.x > descX - 6 && i.x < descX + 60));
  const runs = keep.reduce((n, i, k) => n + (i.kind === 'break' && keep[k + 1] && keep[k + 1].kind !== 'break' ? 1 : 0), 0);
  const leading = keep.reduce((n, i, k) => n + (i.kind === 'break' && keep[k + 1]?.kind === 'text' ? 1 : 0), 0);
  let centred = runs > 0 && leading / runs > 0.3;
  const txGaps: number[] = [];
  keep.forEach((i, k) => {
    const next = keep[k + 1];
    if (i.kind === 'tx' && next?.kind === 'text') txGaps.push(i.y! - next.y);
  });
  const pitch = median(txGaps);
  if (!centred) {
    // Page 1 may open with a short narration: lines that sit closer to the next dated row give it away too
    let up = 0;
    let all = 0;
    keep.forEach((i, k) => {
      const prev = keep[k - 1];
      const next = keep[k + 1];
      if (i.kind !== 'text' || next?.kind !== 'tx' || !prev || prev.kind === 'break') return;
      all++;
      if (i.y - next.y! < prev.y! - i.y - 0.5) up++;
    });
    centred = all > 5 && up / all > 0.1;
  }

  // Lines of one transaction, top to bottom, with the dated line among them
  const parts = new Map<Draft, Array<{ text: string; x2: number }>>();
  const list = (t: Extract<Item, { kind: 'tx' }>) => {
    if (!parts.has(t.draft)) parts.set(t.draft, [{ text: t.draft.description, x2: t.x2 }]);
    return parts.get(t.draft)!;
  };
  let last: Extract<Item, { kind: 'tx' }> | null = null;
  let pending: Array<Extract<Item, { kind: 'text' }>> = [];
  let broke = true;

  const settle = (next: Extract<Item, { kind: 'tx' }> | null) => {
    let below = 0; // how many pending lines belong to the transaction above them
    if (last && !broke) {
      const ys = [last.y!, ...pending.map((p) => p.y), ...(next ? [next.y!] : [])];
      const gaps = ys.slice(1).map((y, i) => ys[i] - y);
      if (centred && next && pending.length) {
        const widest = Math.max(...gaps);
        below = widest > Math.min(...gaps) * 1.15 ? gaps.indexOf(widest) : Math.min(pending.length, last.above);
      } else {
        while (below < pending.length && gaps[below] <= pitch * 1.6 + 0.5) below++;
      }
      for (const p of pending.slice(0, below)) list(last).push(p);
    }
    if (next) {
      const above = centred ? pending.slice(below) : [];
      next.above = above.length;
      if (above.length) list(next).unshift(...above);
    }
    pending = [];
  };
  for (const item of keep) {
    if (item.kind === 'text') pending.push(item);
    else if (item.kind === 'tx') { settle(item); last = item; broke = false; }
    else { settle(null); broke = true; }
  }
  settle(null);

  // A bank that cuts lines at a fixed width splits words ("PAYM" / "ENT"); one that wraps at spaces does not
  const wrapped = [...parts.values()].filter((l) => l.length > 1);
  const heads = wrapped.flatMap((l) => l.slice(0, -1));
  const right = Math.max(0, ...heads.map((h) => h.x2));
  const longest = Math.max(0, ...heads.map((h) => h.text.length));
  const fixedWidth = heads.length > 4 && heads.filter((h) => h.text.length >= longest - 1 || h.x2 >= right - 4).length / heads.length > 0.75;
  for (const [draft, l] of parts) {
    draft.description = l.slice(1).reduce((text, part, i) => {
      // Otherwise a word was cut only if it could not have fitted on one line by itself
      const line = l[i].text;
      const word = line.split(' ').pop()!.length + part.text.split(' ')[0].length;
      const full = line.length >= longest * 0.9 || l[i].x2 >= right - 8;
      return text + (line && (fixedWidth || (full && word > longest)) ? '' : ' ') + part.text;
    }, l[0].text);
  }
}

/** Read rows under a recognised header. Headers may repeat (one per PDF page). */
function extractWithHeader(rows: Row[]): ReturnType<typeof finish> {
  const items: Item[] = [];
  const drafts: Draft[] = [];
  const descXs: number[] = [];
  let columns: Column[] | null = null;
  let prevBalance: number | null = null;
  let lastDate: string | null = null;
  let minus = false;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const header = headerAt(rows, i);
    if (header) {
      columns = header.columns;
      i = header.next - 1;
      items.push({ kind: 'break' });
      continue;
    }
    if (!columns) continue;
    const isPdf = row[0].y !== undefined;
    if (isPdf && isHeaderLike(row)) continue; // a leftover half of a stacked header

    const cells: Partial<Record<Role, Cell[]>> = {};
    for (const cell of row) (cells[assignRole(cell, columns)] ??= []).push(cell);
    const text = (r: Role) => (cells[r] ?? []).map((c) => c.text).join(' ').trim();

    let desc = text('desc');
    const debit = parseAmount(text('debit'));
    const credit = parseAmount(text('credit'));
    const singleText = text('amount');
    const single = parseAmount(singleText);
    const hasMoney = [debit, credit, single].some((m) => m !== null && m.value > 0);
    const balanceParsed = parseAmount(text('balance'));
    const balance = balanceParsed ? (balanceParsed.negative || balanceParsed.drcr === 'Dr' ? -balanceParsed.value : balanceParsed.value) : null;

    let lead = readLeadingDate(text('date'));
    if (!lead && hasMoney && isPdf && /^\d{1,2}[-/ .]([A-Za-z]{3}|\d{1,2})[-/ .]?$/.test(text('date'))) {
      // "01 Dec" with the year wrapped onto the next line
      for (const below of rows.slice(i + 1, i + 3)) {
        const year = below.find((c) => assignRole(c, columns!) === 'date')?.text ?? '';
        if (/^\d{4}$/.test(year)) { lead = readLeadingDate(`${text('date')} ${year}`.replace(/[-/ .]+/g, ' ')); break; }
      }
    }
    if (lead && lead.rest && !readLeadingDate(lead.rest) && !/^\d{1,2}:\d{2}/.test(lead.rest)) desc = `${lead.rest} ${desc}`.trim();
    const inDesc = readLeadingDate(desc);
    if (inDesc?.rest && isPdf) desc = inDesc.rest; // a value date that slid into the narration

    if (SKIP_DESC.test(desc) && !hasMoney) {
      if (balance !== null) prevBalance = balance;
      continue;
    }

    let amount = 0;
    let type: TxType = 'Debit';
    let sure = true;
    if (debit && debit.value > 0) { amount = debit.value; type = debit.drcr === 'Cr' ? 'Credit' : 'Debit'; }
    else if (credit && credit.value > 0) { amount = credit.value; type = credit.drcr === 'Dr' ? 'Debit' : 'Credit'; }
    else if (single && single.value > 0) {
      amount = single.value;
      const flag = text('drcr').toLowerCase().replace(/\W/g, '');
      if (single.drcr) type = single.drcr === 'Dr' ? 'Debit' : 'Credit';
      else if (/^(dr|debit|d)$/.test(flag)) type = 'Debit';
      else if (/^(cr|credit|c)$/.test(flag)) type = 'Credit';
      else if (single.negative) { type = 'Debit'; minus = true; }
      else if (/^\s*\+/.test(singleText)) type = 'Credit';
      else if (balance !== null && prevBalance !== null && same(Math.abs(balance - prevBalance), amount)) type = balance < prevBalance ? 'Debit' : 'Credit';
      else { sure = false; type = /\/cr\/|^by /i.test(desc) ? 'Credit' : 'Debit'; }
    }

    let date = lead?.date ?? null;
    // Some banks print the date only on the first row of each day. Totals also have no date, so such a row
    // only counts when it fits the running balance.
    if (!date && amount > 0 && lastDate && balance !== null && prevBalance !== null &&
        (same(round(prevBalance - amount), balance) || same(round(prevBalance + amount), balance))) date = lastDate;

    if (!date) {
      if (hasMoney || !desc || SKIP_DESC.test(desc)) continue;
      const cell = cells.desc![0];
      if (isPdf) items.push({ kind: 'text', text: desc, y: cell.y!, x: cell.x, x2: cells.desc![cells.desc!.length - 1].x2 });
      else if (drafts.length) drafts[drafts.length - 1].description += ` ${desc}`;
      continue;
    }
    if (balance !== null) prevBalance = balance;
    if (amount <= 0) continue;
    lastDate = date;

    if (!desc && !isPdf) desc = text('other');
    if (cells.vpa) desc = `${desc} · ${text('vpa')}`;
    const ref = text('ref').match(/(?:^|\D)0*(\d{12})$/)?.[1];
    const draft: Draft = { date, description: desc, amount, type, balance, sure, ref };
    drafts.push(draft);
    if (cells.desc && isPdf) descXs.push(cells.desc[0].x);
    items.push({ kind: 'tx', draft, y: row[0].y, x2: cells.desc?.[cells.desc.length - 1].x2 ?? 0, above: 0 });
  }

  // If money out carries a minus sign in this file, an amount without one is money in
  if (minus) for (const d of drafts) if (!d.sure) d.type = 'Credit';
  if (items.some((i) => i.kind === 'text')) attachWrappedLines(items, median(descXs));
  return finish(drafts);
}

/** No header found: a line that starts with a date and ends in money amounts. Debit/credit comes from Dr/Cr or the balance change. */
const TRAILING_MONEY = /((?:\s+(?:₹|rs\.?|inr)?\s?-?\(?\d[\d,]*\.\d{2}\)?(?:\s?(?:dr|cr)\b\.?)?)+)\s*$/i;

function extractWithoutHeader(rows: Row[]): ReturnType<typeof finish> {
  const drafts: Draft[] = [];
  let prevBalance: number | null = null;

  for (const row of rows) {
    const line = row.map((c) => c.text).join(' ').replace(/\s+/g, ' ').trim();
    const lead = readLeadingDate(line);

    if (!lead) {
      // A wrapped narration line: more description for the previous row
      const last = drafts[drafts.length - 1];
      if (last && line && !TRAILING_MONEY.test(` ${line}`) && !SKIP_DESC.test(line)) last.description += ` ${line}`;
      continue;
    }

    const tail = ` ${lead.rest}`.match(TRAILING_MONEY);
    if (!tail) continue;
    const description = lead.rest.slice(0, lead.rest.length - tail[1].trim().length).trim();
    const money = tail[1].trim().split(/\s+(?=(?:₹|rs\.?|inr)?\s?-?\(?\d)/i)
      .map((t) => parseAmount(t))
      .filter((m): m is ParsedAmount => m !== null);
    if (money.length === 0) continue;

    if (SKIP_DESC.test(description)) {
      prevBalance = money[money.length - 1].value;
      continue;
    }

    let amount: ParsedAmount;
    let balance: number | null = null;
    if (money.length >= 2) {
      amount = money[money.length - 2];
      balance = money[money.length - 1].value;
    } else {
      amount = money[0];
    }
    if (amount.value <= 0) continue;

    let type: TxType;
    if (amount.drcr) type = amount.drcr === 'Dr' ? 'Debit' : 'Credit';
    else if (balance !== null && prevBalance !== null) type = balance < prevBalance ? 'Debit' : 'Credit';
    else type = 'Debit';
    if (balance !== null) prevBalance = balance;
    drafts.push({ date: lead.date, description, amount: amount.value, type, balance, sure: Boolean(amount.drcr) });
  }
  return finish(drafts);
}

/** Turns the rows of any supported file into transactions, or explains why it can't. */
export function readStatement(rows: Row[], title = ''): ParsedStatement {
  const app = rows.some((r) => r[0].y !== undefined) ? detectUpiApp(rows) : null;
  let result: ParsedStatement;
  if (app) {
    const { payments, unread, totalsMatch } = readAppStatement(rows, app);
    const seen = new Map<string, number>();
    const transactions = payments.map((p) => {
      const key = `${p.date}|${p.amount}|${p.type}|${p.description}`;
      const occurrence = seen.get(key) ?? 0;
      seen.set(key, occurrence + 1);
      return { ...p, occurrence };
    });
    const agreed = unread === 0 && totalsMatch !== false;
    const compared = totalsMatch === null && unread === 0 ? 0 : payments.length + unread;
    result = { transactions, app, check: { compared, matched: agreed ? compared : payments.length - 1 } };
  } else {
    const withHeader = extractWithHeader(rows);
    // Paytm's Excel file is a plain table; its title or file name says it is Paytm's
    const paytm = /paytm/i.test(title) && rows.some((r) => r.some((c) => /^upi ref/i.test(c.text)) && detectHeader(r));
    result = { ...(withHeader.transactions.length > 0 ? withHeader : extractWithoutHeader(rows)), app: paytm ? 'Paytm' : null };
  }
  if (result.transactions.length === 0) {
    throw new StatementError(
      "We couldn't find any transactions in this file. Make sure it's your bank's statement with dates and amounts, not a scanned image."
    );
  }
  if (result.transactions.length > MAX_TRANSACTIONS) {
    throw new StatementError(`This statement has more than ${MAX_TRANSACTIONS.toLocaleString('en-IN')} transactions. Please upload a shorter period.`);
  }
  return result;
}

export function extractTransactions(rows: Row[]): ParsedTransaction[] {
  return readStatement(rows).transactions;
}

/* --------------------------------------- PDF --------------------------------------- */

interface PdfTextItem { str: string; transform: number[]; width: number }

/** Group a page's text fragments into lines (by height) and cells (by horizontal gaps). */
export function pdfItemsToRows(items: PdfTextItem[], page = 0): Row[] {
  const frags = items
    .filter((i) => i.str && i.str.trim() !== '')
    .map((i) => ({ text: i.str, x: i.transform[4], x2: i.transform[4] + Math.max(i.width, 1), y: i.transform[5] }));
  frags.sort((a, b) => b.y - a.y || a.x - b.x);

  const lines: typeof frags[] = [];
  for (const f of frags) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line[0].y - f.y) <= 2.5) line.push(f);
    else lines.push([f]);
  }

  return lines.map((line) => {
    line.sort((a, b) => a.x - b.x);
    const cells: Cell[] = [];
    for (const f of line) {
      const last = cells[cells.length - 1];
      if (last && f.x - last.x2 < 6) {
        last.text += (f.x - last.x2 > 0.5 ? ' ' : '') + f.text;
        last.x2 = Math.max(last.x2, f.x2);
      } else cells.push({ text: f.text, x: f.x, x2: f.x2, y: line[0].y - page * 10000 });
    }
    return cells.map((c) => ({ ...c, text: c.text.replace(/\s+/g, ' ').trim() }));
  });
}

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

export async function pdfToRows(pdfjs: PdfJs, data: ArrayBuffer, password?: string): Promise<Row[]> {
  const task = pdfjs.getDocument({ data: new Uint8Array(data), password, verbosity: 0 });
  const rows: Row[] = [];
  try {
    const doc = await task.promise;
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      rows.push(...pdfItemsToRows(content.items as unknown as PdfTextItem[], p));
    }
  } catch (e) {
    const err = e as { name?: string; code?: number };
    if (err?.name === 'PasswordException') throw new PasswordRequiredError(err.code === 2);
    throw new StatementError("We couldn't open this PDF. Try downloading the statement again from your bank.");
  } finally {
    await task.destroy();
  }
  if (rows.length === 0) {
    throw new StatementError('This PDF is a scan or photo, so there is no text to read. Download the statement from your bank\'s app or net banking instead.');
  }
  return rows;
}

/* ------------------------------------ entry point ------------------------------------ */

/** Some banks' ".xls" download is really a web page with a table in it. */
function htmlToMatrix(html: string): string[][] {
  const entity: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
  return [...html.matchAll(/<tr[\s>][\s\S]*?(?=<\/tr>|<tr[\s>]|$)/gi)].map(([tr]) =>
    [...tr.matchAll(/<t[dh](?:\s[^>]*)?>([\s\S]*?)(?=<\/t[dh]>|<t[dh][\s>]|$)/gi)].map(([, cell]) =>
      cell.replace(/<[^>]*>/g, ' ').replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (_m, e: string) => entity[e]).trim()
    )
  );
}

function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return new TextDecoder().decode(bytes);
}

/** The libraries that differ between the app and the tests. */
export interface StatementLibraries {
  pdf: () => Promise<PdfJs>;
  xlsx: (data: ArrayBuffer) => Promise<Array<{ data: SheetValue[][] }>>;
}

/** Reads a file by what it contains, not by its name: banks often put the wrong ending on their downloads. */
export async function parseStatementBytes(
  name: string, data: ArrayBuffer, libraries: StatementLibraries, password?: string
): Promise<ParsedStatement> {
  if (data.byteLength > MAX_FILE_BYTES) throw new StatementError('That file is too large (15 MB max).');
  const bytes = new Uint8Array(data);
  const starts = (...b: number[]) => b.every((v, i) => bytes[i] === v);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));

  if (head.includes('%PDF-')) return readStatement(await pdfToRows(await libraries.pdf(), data, password));

  let sheets: SheetValue[][][] | null = null;
  if (starts(0x50, 0x4b, 0x03, 0x04)) {
    try {
      sheets = (await libraries.xlsx(data)).map((s) => s.data);
    } catch {
      throw new StatementError("We couldn't read this Excel file. Try saving it as CSV and uploading that.");
    }
  } else if (starts(0xd0, 0xcf, 0x11, 0xe0)) {
    try {
      sheets = readXls(bytes);
    } catch {
      sheets = null;
    }
    if (!sheets) throw new StatementError("We couldn't read this Excel file. If it has a password, remove it or save the file as CSV, then try again.");
  }
  if (sheets) {
    const title = `${name} ${sheets.map((s) => s.slice(0, 5).flat().join(' ')).join(' ')}`;
    for (const sheet of sheets) {
      try {
        return readStatement(sheetToRows(sheet), title);
      } catch (e) {
        if (!(e instanceof StatementError)) throw e;
      }
    }
    throw new StatementError("We couldn't find any transactions in this Excel file.");
  }

  if (/\.(csv|txt|tsv|xls|xlsx|html?)$/i.test(name) || !head.includes('\0')) {
    const text = decodeText(bytes);
    const matrix = /<t(able|r)[\s>]/i.test(text.slice(0, 20000)) ? htmlToMatrix(text) : parseCsv(text);
    return readStatement(sheetToRows(matrix), name);
  }
  throw new StatementError('Please choose a PDF, Excel or CSV statement.');
}

export async function parseStatementFile(file: File, password?: string): Promise<ParsedStatement> {
  if (file.size > MAX_FILE_BYTES) throw new StatementError('That file is too large (15 MB max).');
  return parseStatementBytes(file.name, await file.arrayBuffer(), {
    pdf: async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    },
    xlsx: async (data) => {
      const { default: readXlsxFile } = await import('read-excel-file/browser');
      return (await readXlsxFile(new Blob([data]))) as unknown as Array<{ data: SheetValue[][] }>;
    },
  }, password);
}
