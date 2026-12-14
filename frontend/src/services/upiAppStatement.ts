import { parseAmount, readLeadingDate, type Row } from './statementParser.js';

/**
 * Reads the statements that Google Pay, PhonePe and Paytm let you download (PDF). Unlike a bank statement,
 * these prove which app made each payment, and they print the same 12-digit UPI reference the bank does.
 */
export type UpiApp = 'Google Pay' | 'PhonePe' | 'Paytm';

export interface AppPayment {
  date: string;
  description: string;
  amount: number;
  type: 'Debit' | 'Credit';
  ref?: string;
}

const line = (row: Row) => row.map((c) => c.text).join(' ');

/**
 * Which app made this file, judged only by its own title and labels. A bank statement that merely
 * mentions "Paytm" or "PhonePe" in a payment must never be mistaken for one.
 */
export function detectUpiApp(rows: Row[]): UpiApp | null {
  const top = rows.slice(0, 15).map(line);
  const has = (re: RegExp) => rows.some((r) => re.test(line(r)));
  if (top.some((t) => /^\s*paytm\b.*statement/i.test(t)) && has(/upi ref(erence)? ?no/i)) return 'Paytm';
  if (top.some((t) => /transaction statement for/i.test(t)) && has(/\butr no/i)) return 'PhonePe';
  if (top.some((t) => /^\s*transaction\s*statement\b/i.test(t)) && has(/upi\s*transaction\s*id\s*:?\s*\d{12}/i)) return 'Google Pay';
  return null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Paytm prints "01 Dec" without a year; the year comes from the period at the top, such as 1 DEC'25 - 30 NOV'26. */
function yearFinder(rows: Row[]): (month: number, day: number) => string | null {
  for (const row of rows.slice(0, 15)) {
    const found = [...line(row).matchAll(/(\d{1,2})\s*([A-Za-z]{3})[a-z]*\.?,?\s*['’]?\s*(\d{4}|\d{2})(?!\d)/g)]
      .map((m) => ({ d: +m[1], m: MONTHS.indexOf(m[2].toLowerCase()) + 1, y: +m[3] < 100 ? 2000 + +m[3] : +m[3] }))
      .filter((x) => x.m > 0);
    if (found.length < 2) continue;
    const num = (x: { y: number; m: number; d: number }) => x.y * 10000 + x.m * 100 + x.d;
    const [from, to] = [num(found[0]), num(found[1])];
    return (m, d) => {
      for (let y = found[0].y; y <= found[1].y; y++) {
        const n = num({ y, m, d });
        if (n >= from && n <= to) return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
      return null;
    };
  }
  return () => null;
}

const WHO = /^(paid to|sent to|money sent to|transferred to|payment to|paid for|bill paid|received from|money received from|refund from|refund received)\b:?\s*(.*)$/i;
const LABEL = /^(upi|utr|transaction id|paid by|debited from|credited to|received (by|in)|paid to x|tag|note|page|#|\d{1,2}:\d{2})/i;
const MONEY = /^[-+−]?\s*(₹|rs\.?|inr)\s*[-+−]?\s*[\d,]+(\.\d+)?$/i;

export function readAppStatement(rows: Row[], app: UpiApp): { payments: AppPayment[]; unread: number; totalsMatch: boolean | null } {
  const yearFor = yearFinder(rows);
  const startDate = (row: Row): string | null => {
    const first = row[0]?.text ?? '';
    const full = readLeadingDate(first);
    if (full) return full.date;
    const short = app === 'Paytm' ? first.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]*(?:$|\s+\d{1,2}:)/) : null;
    const month = short ? MONTHS.indexOf(short[2].toLowerCase()) + 1 : 0;
    return short && month ? yearFor(month, +short[1]) : null;
  };

  // A payment starts at a line that begins with a date and also says who was paid or how much
  const blocks: Array<{ date: string; rows: Row[] }> = [];
  for (const row of rows) {
    const date = startDate(row);
    const isPeriod = /\d{4}\s*[-–]\s*(\d{1,2}|[A-Za-z]{3,9})\s/.test(line(row)); // "01 June 2026 - 30 June 2026"
    if (date && !isPeriod && row.length > 1 && row.slice(1).some((c) => WHO.test(c.text) || MONEY.test(c.text))) blocks.push({ date, rows: [row] });
    else blocks[blocks.length - 1]?.rows.push(row);
  }

  const payments: AppPayment[] = [];
  let unread = 0;
  for (const block of blocks) {
    const cells = block.rows.slice(0, 8).flat();
    const text = block.rows.map(line).join('\n');
    if (cells.some((c) => /^(failed|declined)$/i.test(c.text))) continue;

    const moneyCell = cells.find((c) => MONEY.test(c.text)) ?? [...block.rows[0]].reverse().find((c) => parseAmount(c.text));
    const money = moneyCell && parseAmount(moneyCell.text);
    if (!money || money.value <= 0) { unread++; continue; }

    const whoIndex = cells.findIndex((c) => WHO.test(c.text));
    const who = whoIndex >= 0 ? cells[whoIndex].text.match(WHO) : null;
    let name = who?.[2] ?? '';
    if (who) {
      // A long name continues on the next line, directly underneath
      const x = cells[whoIndex].x;
      const below = block.rows.slice(1).map((r) => r.find((c) => Math.abs(c.x - x) < 4)).find(Boolean);
      if (below && !LABEL.test(below.text) && !MONEY.test(below.text)) name = `${name} ${below.text}`.trim();
    } else {
      name = block.rows[0].slice(1).map((c) => c.text).find((t) => !MONEY.test(t) && !/^(debit|credit)$/i.test(t)) ?? '';
    }

    const flag = cells.find((c) => /^(debit|credit)$/i.test(c.text))?.text.toLowerCase();
    const sign = moneyCell!.text.match(/[-+−]/)?.[0];
    const incoming = /received|refund|cashback/i.test(who?.[1] ?? name);
    const type = flag ? (flag === 'credit' ? 'Credit' : 'Debit') : sign ? (sign === '+' ? 'Credit' : 'Debit') : incoming ? 'Credit' : 'Debit';

    const ref = text.match(/(?:upi\s*transaction\s*id|utr\s*no|upi\s*ref(?:erence)?\s*no)\s*\.?\s*:?\s*(\d{12})(?!\d)/i)?.[1];
    const vpa = text.match(/upi id\s*:?\s*([\w.-]+@[a-z]+)/i)?.[1];
    payments.push({
      date: block.date,
      description: [`${type === 'Credit' ? 'Received from' : 'Paid to'} ${name || 'UPI payment'}`, vpa].filter(Boolean).join(' · '),
      amount: money.value,
      type,
      ref,
    });
  }

  // Google Pay prints what was sent and received in the period: a check that nothing was missed
  let totalsMatch: boolean | null = null;
  if (app === 'Google Pay') {
    const firstPayment = rows.findIndex((r) => startDate(r) !== null && r.some((c) => WHO.test(c.text)));
    const printed = rows.slice(0, Math.max(firstPayment, 0)).find((r) => r.filter((c) => MONEY.test(c.text)).length === 2);
    if (printed) {
      const [sent, received] = printed.filter((c) => MONEY.test(c.text)).map((c) => parseAmount(c.text)?.value ?? 0);
      const sum = (t: string) => payments.filter((p) => p.type === t).reduce((s, p) => s + p.amount, 0);
      totalsMatch = Math.abs(sum('Debit') - sent) < 0.01 && Math.abs(sum('Credit') - received) < 0.01;
    }
  }
  return { payments, unread, totalsMatch };
}
