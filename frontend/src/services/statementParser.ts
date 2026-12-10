/**
 * Reads a bank statement (CSV, Excel .xlsx or text PDF) into plain transactions, entirely on
 * the device. Only the extracted rows are ever sent to the server, never the file or its password.
 *
 * Every format is first turned into rows of positioned cells; one extractor then finds the
 * header (Date / Narration / Withdrawal / Deposit / Balance ...) and reads the rows under it.
 */

export type TxType = 'Debit' | 'Credit';

export interface ParsedTransaction {
  date: string; // YYYY-MM-DD
  description: string;
  amount: number; // always positive
  type: TxType;
  /** How many identical rows came earlier in the file, so repeated purchases stay distinct */
  occurrence: number;
}

/** A piece of text and the horizontal span [x, x2] it occupies (column index for sheets, points for PDFs). */
export interface Cell {
  text: string;
  x: number;
  x2: number;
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

  const suffix = t.match(/\s*(dr|cr|debit|credit)\.?$/i);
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

/** Quote-aware CSV reader. The delimiter (comma, semicolon or tab) is picked from the first lines. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const sample = clean.split(/\r?\n/).slice(0, 20).join('\n');
  const count = (ch: string) => (sample.match(new RegExp(ch === '\t' ? '\\t' : `\\${ch}`, 'g')) || []).length;
  const delimiter = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];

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
    } else if (c === '"') quoted = true;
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

type Role = 'date' | 'desc' | 'debit' | 'credit' | 'amount' | 'balance' | 'drcr' | 'other';
interface Column { role: Role; x: number; x2: number }

function roleOf(raw: string): Role {
  const t = raw.toLowerCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(dr ?\/ ?cr|cr ?\/ ?dr|txn type|transaction type|type)$/.test(t)) return 'drcr';
  if (/balance/.test(t)) return 'balance';
  if (/withdraw|debit|paid out|money out|\bdr\b/.test(t)) return 'debit';
  if (/deposit|credit|paid in|money in|\bcr\b/.test(t)) return 'credit';
  if (/narration|description|particulars|remarks|details|transaction/.test(t) && !/date|type|id|no\b/.test(t)) return 'desc';
  if (/\bdate\b/.test(t)) return /value|valu/.test(t) ? 'other' : 'date';
  if (/\bamount\b|\bamt\b/.test(t)) return 'amount';
  return 'other';
}

/** A header row has a date column plus at least one money column. */
function detectHeader(row: Row): Column[] | null {
  const columns: Column[] = row.map((c) => ({ role: roleOf(c.text), x: c.x, x2: c.x2 }));
  const has = (r: Role) => columns.some((c) => c.role === r);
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

const SKIP_DESC = /opening balance|closing balance|brought forward|carried forward|\bb\/f\b|\bc\/f\b|^total\b|statement summary|page \d+/i;

interface Draft { date: string; description: string; amount: number; type: TxType; balance: number | null }

function finish(drafts: Draft[]): ParsedTransaction[] {
  const seen = new Map<string, number>();
  return drafts.map((d) => {
    const description = d.description.replace(/\s+/g, ' ').trim();
    const key = `${d.date}|${d.amount.toFixed(2)}|${d.type}|${description.toLowerCase()}`;
    const occurrence = seen.get(key) ?? 0;
    seen.set(key, occurrence + 1);
    return { date: d.date, description, amount: d.amount, type: d.type, occurrence };
  }).filter((t) => t.description.length > 0);
}

/** Read rows under a recognised header. Headers may repeat (one per PDF page). */
function extractWithHeader(rows: Row[]): ParsedTransaction[] {
  const drafts: Draft[] = [];
  let columns: Column[] | null = null;
  let prevBalance: number | null = null;

  for (const row of rows) {
    const header = detectHeader(row);
    if (header) { columns = header; continue; }
    if (!columns) continue;

    const byRole: Partial<Record<Role, string[]>> = {};
    for (const cell of row) (byRole[assignRole(cell, columns)] ??= []).push(cell.text);
    const text = (r: Role) => (byRole[r] ?? []).join(' ').trim();

    let dateText = text('date');
    let desc = text('desc');
    const lead = readLeadingDate(dateText);
    if (lead && lead.rest) { desc = `${lead.rest} ${desc}`.trim(); dateText = lead.date; }
    const date = lead?.date ?? null;

    if (!date) {
      // A wrapped narration line: no date, just more description for the previous row
      const last = drafts[drafts.length - 1];
      if (last && desc && !text('debit') && !text('credit') && !text('amount') && !SKIP_DESC.test(desc)) {
        last.description += ` ${desc}`;
      }
      continue;
    }
    if (SKIP_DESC.test(desc) && !text('debit') && !text('credit')) {
      const b = parseAmount(text('balance'));
      if (b) prevBalance = b.negative ? -b.value : b.value;
      continue;
    }
    if (!desc) desc = (byRole.other ?? []).join(' ').trim();

    const debit = parseAmount(text('debit'));
    const credit = parseAmount(text('credit'));
    const single = parseAmount(text('amount'));
    const balanceParsed = parseAmount(text('balance'));
    const balance = balanceParsed ? (balanceParsed.negative ? -balanceParsed.value : balanceParsed.value) : null;
    const flag = text('drcr').toLowerCase();

    let amount = 0;
    let type: TxType | null = null;
    if (debit && debit.value > 0) { amount = debit.value; type = 'Debit'; }
    else if (credit && credit.value > 0) { amount = credit.value; type = 'Credit'; }
    else if (single && single.value > 0) {
      amount = single.value;
      if (single.drcr) type = single.drcr === 'Dr' ? 'Debit' : 'Credit';
      else if (/^(dr|debit|d)$/.test(flag)) type = 'Debit';
      else if (/^(cr|credit|c)$/.test(flag)) type = 'Credit';
      else if (single.negative) type = 'Debit';
      else if (balance !== null && prevBalance !== null) type = balance < prevBalance ? 'Debit' : 'Credit';
      else type = 'Debit';
    }
    if (balance !== null) prevBalance = balance;
    if (!type || amount <= 0) continue;
    drafts.push({ date, description: desc, amount, type, balance });
  }
  return finish(drafts);
}

/** No header found: a line that starts with a date and ends in money amounts. Debit/credit comes from Dr/Cr or the balance change. */
const TRAILING_MONEY = /((?:\s+(?:₹|rs\.?|inr)?\s?-?\(?\d[\d,]*\.\d{2}\)?(?:\s?(?:dr|cr)\b\.?)?)+)\s*$/i;

function extractWithoutHeader(rows: Row[]): ParsedTransaction[] {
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
    drafts.push({ date: lead.date, description, amount: amount.value, type, balance });
  }
  return finish(drafts);
}

export function extractTransactions(rows: Row[]): ParsedTransaction[] {
  const withHeader = extractWithHeader(rows);
  const result = withHeader.length > 0 ? withHeader : extractWithoutHeader(rows);
  if (result.length === 0) {
    throw new StatementError(
      "We couldn't find any transactions in this file. Make sure it's your bank's statement with dates and amounts, not a scanned image."
    );
  }
  if (result.length > MAX_TRANSACTIONS) {
    throw new StatementError(`This statement has more than ${MAX_TRANSACTIONS.toLocaleString('en-IN')} transactions. Please upload a shorter period.`);
  }
  return result;
}

/* --------------------------------------- PDF --------------------------------------- */

interface PdfTextItem { str: string; transform: number[]; width: number }

/** Group a page's text fragments into lines (by height) and cells (by horizontal gaps). */
export function pdfItemsToRows(items: PdfTextItem[]): Row[] {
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
      } else cells.push({ text: f.text, x: f.x, x2: f.x2 });
    }
    return cells.map((c) => ({ ...c, text: c.text.replace(/\s+/g, ' ').trim() }));
  });
}

async function pdfToRows(data: ArrayBuffer, password?: string): Promise<Row[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const task = pdfjs.getDocument({ data: new Uint8Array(data), password });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    const err = e as { name?: string; code?: number };
    if (err?.name === 'PasswordException') throw new PasswordRequiredError(err.code === 2);
    throw new StatementError("We couldn't open this PDF. Try downloading the statement again from your bank.");
  }

  const rows: Row[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    rows.push(...pdfItemsToRows(content.items as unknown as PdfTextItem[]));
  }
  await task.destroy();
  return rows;
}

/* ------------------------------------ entry point ------------------------------------ */

export async function parseStatementFile(file: File, password?: string): Promise<ParsedTransaction[]> {
  if (file.size > MAX_FILE_BYTES) throw new StatementError('That file is too large (15 MB max).');
  const name = file.name.toLowerCase();

  if (name.endsWith('.csv') || name.endsWith('.txt') || file.type === 'text/csv') {
    return extractTransactions(sheetToRows(parseCsv(await file.text())));
  }

  if (name.endsWith('.xlsx')) {
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    let sheets;
    try {
      sheets = await readXlsxFile(file);
    } catch {
      throw new StatementError("We couldn't read this Excel file. Try saving it as CSV and uploading that.");
    }
    for (const sheet of sheets) {
      try {
        return extractTransactions(sheetToRows(sheet.data as SheetValue[][]));
      } catch (e) {
        if (!(e instanceof StatementError)) throw e;
      }
    }
    throw new StatementError("We couldn't find any transactions in this Excel file.");
  }

  if (name.endsWith('.xls')) {
    throw new StatementError('Older .xls files are not supported. Save it as .xlsx or CSV and try again.');
  }

  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    return extractTransactions(await pdfToRows(await file.arrayBuffer(), password));
  }

  throw new StatementError('Please choose a CSV, Excel (.xlsx) or PDF statement.');
}
