/**
 * One entry per statement layout. Each turns the same ledger into the file a bank or UPI app would give you.
 *
 * Basis: `standard-chartered` copies a real statement; the Google Pay and PhonePe layouts follow what open-source
 * readers of those files expect. The other banks are modelled from their commonly seen column names and
 * UPI remarks, not from verified files, so a pass here is not proof that every real file from that bank works.
 */
import { makePdf, makeXlsx, type Page, type SheetCell, type Text } from './files.js';
import type { App, Tx } from './ledger.js';

export interface Format {
  id: string;
  file: string;
  /** Set for statements downloaded from a UPI app; they list only that app's payments */
  app?: App;
  password?: string;
  /** What the layout says about who was paid: their name (default), only their UPI ID, or nothing */
  payee?: 'name' | 'upi-id' | 'nothing';
  /** The bank cuts names so short that the kind of shop is sometimes lost */
  shortNames?: boolean;
  make: (ledger: Tx[]) => Buffer;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ymd = (t: Tx) => t.date.split('-');
const dmy = (t: Tx, s = '/') => { const [y, m, d] = ymd(t); return [d, m, y].join(s); };
const dmy2 = (t: Tx, s = '/') => { const [y, m, d] = ymd(t); return [d, m, y.slice(2)].join(s); };
const dMon = (t: Tx, s = ' ', yy = false) => { const [y, m, d] = ymd(t); return [d, MON[+m - 1], yy ? y.slice(2) : y].join(s); };
export const inr = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = (n: number) => n.toFixed(2);
const deb = (t: Tx, f: (n: number) => string, blank = '') => (t.type === 'Debit' ? f(t.amount) : blank);
const cre = (t: Tx, f: (n: number) => string, blank = '') => (t.type === 'Credit' ? f(t.amount) : blank);
const cut = (s: string, n: number) => s.slice(0, n).trim();
const D = (t: Tx) => (t.type === 'Debit' ? 'DR' : 'CR');
const BANKS: Record<string, string> = { YESB: 'YES BANK LIMITED YBL', ICIC: 'ICICI Bank', HDFC: 'HDFC BANK LTD', UTIB: 'AXIS BANK', SBIN: 'STATE BANK OF INDIA', PYTM: 'PAYTM PAYMENTS BANK', FDRL: 'FEDERAL BANK', CITI: 'CITIBANK', KKBK: 'KOTAK MAHINDRA BANK' };
const ifsc = (t: Tx) => `${t.payee.bank}0${t.ref.slice(-6)}`;
const hash = (t: Tx) => (Number(t.ref) * 7919).toString(16).padStart(24, 'a3f9c');

/* ----------------------------- how each bank words a payment ----------------------------- */
const other = (t: Tx): string => {
  const n = t.payee.name;
  switch (t.mode) {
    case 'ATM': return `ATM WDL/${t.ref.slice(0, 6)}/CHENNAI`;
    case 'CARD': return `POS/${n}/CHENNAI/${t.ref.slice(0, 6)}`;
    case 'NEFT': return `NEFT/HDFCN${t.ref}/${n}/HDFC BANK`;
    case 'IMPS': return `IMPS/P2A/${t.ref}/${n}/SBIN/${t.note}`;
    case 'ACH': return `ACH/DR/${n}/SIP ${t.ref.slice(0, 7)}`;
    case 'INTEREST': return 'INTEREST PAID';
    default: return n;
  }
};
export const N = {
  hdfc: (t: Tx) => {
    const n = t.payee.name;
    if (t.mode === 'UPI') return `UPI-${n}-${t.payee.vpa.toUpperCase()}-${t.payee.bank}0${t.payee.bank}UPI-${t.ref}-${cut(t.note.toUpperCase(), 18)}`;
    if (t.mode === 'ATM') return `ATW-512967XXXXXX4021-S1ANCH12-CHENNAI`;
    if (t.mode === 'CARD') return `POS 512967XXXXXX4021 ${n}`;
    if (t.mode === 'NEFT') return `NEFT CR-HDFC0000240-${n}-A KUMAR-HDFCN5${t.ref}`;
    if (t.mode === 'IMPS') return `IMPS-${t.ref}-${n}-SBIN-XXXXXXX7788-${t.note.toUpperCase()}`;
    if (t.mode === 'ACH') return `ACH D- ${n}-${t.ref.slice(0, 10)}`;
    return other(t);
  },
  sbi: (t: Tx) => {
    const n = t.payee.name;
    if (t.mode === 'UPI') return `${t.type === 'Debit' ? 'TO' : 'BY'} TRANSFER-UPI/${D(t)}/${t.ref}/${cut(n, 10)}/${t.payee.bank}/${cut(t.payee.vpa, 10)}/${cut(t.note, 6)}--`;
    if (t.mode === 'ATM') return `ATM WDL-ATM CASH ${t.ref.slice(0, 4)} SP VELACHERY CHENNAI--`;
    if (t.mode === 'CARD') return `by debit card-OTHPOS${t.ref}${n} CHENNAI--`;
    if (t.mode === 'NEFT') return `BY TRANSFER-NEFT*HDFC0000240*HDFCN5${t.ref}*${n}--`;
    if (t.mode === 'IMPS') return `TO TRANSFER-INB IMPS${t.ref}/SBIN/XX788/${n}--`;
    if (t.mode === 'ACH') return `DEBIT-ACHDr HDFC00100000${t.ref.slice(0, 5)} ${n}--`;
    if (t.mode === 'INTEREST') return 'CREDIT INTEREST--';
    return `DEBIT-${n}--`;
  },
  icici: (t: Tx) => {
    const n = t.payee.name;
    if (t.mode === 'UPI') return `UPI/${cut(n, 15)}/${t.payee.vpa}/${cut(t.note, 15)}/${cut(BANKS[t.payee.bank], 12)}/${t.ref}/${hash(t)}`;
    if (t.mode === 'ATM') return `CAM/${t.ref.slice(0, 6)}AB/CASH WDL/${dmy2(t, '-')}`;
    if (t.mode === 'CARD') return `VPS/${cut(n, 16)}/${t.ref}/CHENNAI`;
    if (t.mode === 'NEFT') return `NEFT-HDFCN5${t.ref}-${n}-0001-50200000000001-HDFC0000001`;
    if (t.mode === 'IMPS') return `MMT/IMPS/${t.ref}/${t.note}/${cut(n, 10)}/SBIN0000001`;
    if (t.mode === 'ACH') return `ACH/${n}/ICIC70205${t.ref.slice(0, 5)}`;
    if (t.mode === 'INTEREST') return `020301506789:Int.Pd:01-01-2026 to 31-03-2026`;
    return other(t);
  },
  iciciOld: (t: Tx) => (t.mode === 'UPI' ? `UPI/${t.ref}/${cut(t.note, 15)}/${t.payee.vpa}/${cut(BANKS[t.payee.bank], 12)}` : N.icici(t)),
  axis: (t: Tx) => (t.mode === 'UPI' ? `UPI/${t.payee.category === 'Other' ? 'P2A' : 'P2M'}/${t.ref}/${cut(t.payee.name, 20)}/${t.note}/${cut(BANKS[t.payee.bank], 20)}` : other(t)),
  kotak: (t: Tx) => (t.mode === 'UPI' ? `UPI/${cut(t.payee.name, 18)}/${t.ref}/${cut(t.note, 15)}` : other(t)),
  bob: (t: Tx) => (t.mode === 'UPI' ? `UPI/${t.ref}/${t.time}:22/UPI/${t.payee.vpa}/${cut(t.note, 12)}` : other(t)),
  slash: (t: Tx) => (t.mode === 'UPI' ? `UPI/${D(t)}/${t.ref}/${cut(t.payee.name, 16)}/${t.payee.bank}/${t.payee.vpa}/${cut(t.note, 9)}` : other(t)),
  canara: (t: Tx) => (t.mode === 'UPI' ? `UPI/${D(t)}/${t.ref}/${cut(t.payee.name, 20)}/${t.payee.bank}/**${t.payee.vpa.slice(-11)}/${cut(t.note, 15)}//${hash(t).toUpperCase()}/${dmy(t)} ${t.time}:09 Chq: ${t.ref}` : `${other(t)} Chq:`),
  union: (t: Tx) => (t.mode === 'UPI' ? `${t.type === 'Debit' ? 'UPIAR' : 'UPIAB'}/${t.ref}/${D(t)}/${cut(t.payee.name, 12)}/${t.payee.bank}/${t.payee.vpa}` : other(t)),
  idfc: (t: Tx) => (t.mode === 'UPI' ? `UPI/MOB/${t.ref}/${t.note}` : other(t)),
  federal: (t: Tx) => (t.mode === 'UPI' ? `${t.type === 'Debit' ? 'UPIOUT' : 'UPI IN'}/${t.ref}/${t.payee.vpa}/${t.note}/5812` : other(t)),
  scb: (t: Tx) => (t.mode === 'UPI' ? `UPI/${t.ref}/ ${t.payee.name}/${t.payee.vpa.toUpperCase()}/${ifsc(t)}/ 1000000000001/${t.note.toUpperCase()}/ ${t.ref}/` : t.mode === 'ATM' ? `ATM WITHDRAWAL SELF-SWITCH AT NFS ${t.time}:54/${t.ref} 00000000150000/INR 4000000000000002/100001` : t.mode === 'CARD' ? `PURCHASE ${t.payee.name} CHENNAI IN ${t.time}:33/100002 00000000096600/INR 4000000000000002/${t.ref}` : other(t)),
};

/* ----------------------------------- text tables ----------------------------------- */
const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
export const csv = (rows: string[][]) => Buffer.from(rows.map((r) => r.map(q).join(',')).join('\r\n'));
const opening = (l: Tx[]) => Math.round((l[0].balance + (l[0].type === 'Debit' ? l[0].amount : -l[0].amount)) * 100) / 100;

/* ------------------------------------ PDF tables ------------------------------------ */
interface Col { title: string[]; x: number; right?: boolean; get: (t: Tx, i: number) => string; wrap?: number; hard?: boolean }
interface PdfOpts { cols: Col[]; preamble: string[]; middle?: boolean; dateOnce?: boolean; forward?: string; footer?: string[]; size?: number; password?: string }

function wrapText(s: string, n: number, hard = false): string[] {
  const out: string[] = [];
  if (hard) { for (let i = 0; i < s.length; i += n) out.push(s.slice(i, i + n)); return out.length ? out : ['']; }
  let line = '';
  for (let w of s.split(' ')) {
    if ((line ? line.length + 1 : 0) + w.length > n && line) { out.push(line); line = ''; }
    while (w.length > n) { out.push(w.slice(0, n)); w = w.slice(n); }
    line = line ? `${line} ${w}` : w;
  }
  if (line || !out.length) out.push(line);
  return out;
}

export function pdfTable(ledger: Tx[], o: PdfOpts): Buffer {
  const pages: Page[] = [];
  const size = o.size ?? 6.5; const lh = size + 2;
  let page: Page = []; let y = 0; let lastDate = '';
  const header = () => {
    const rows = Math.max(...o.cols.map((c) => c.title.length));
    for (const c of o.cols) c.title.forEach((s, i) => page.push({ x: c.x, y: y - i * lh, s, size, right: c.right }));
    y -= rows * lh + 4;
  };
  const start = (first: boolean, t?: Tx) => {
    page = []; pages.push(page); y = 800;
    if (first) for (const s of o.preamble) { page.push({ x: 30, y, s, size }); y -= lh; }
    y -= 10; header(); lastDate = '';
    if (o.forward && t) {
      page.push({ x: o.cols[0].x, y, s: o.cols[0].get(t, 0), size });
      const desc = o.cols.find((c) => c.wrap)!; const bal = o.cols[o.cols.length - 1];
      page.push({ x: desc.x, y, s: o.forward, size });
      const prev = t.balance + (t.type === 'Debit' ? t.amount : -t.amount);
      page.push({ x: bal.x, y, s: inr(prev), size, right: bal.right }); y -= lh + 3;
    }
  };
  start(true, ledger[0]);
  ledger.forEach((t, i) => {
    const cells = o.cols.map((c) => { const s = c.get(t, i); return c.wrap ? wrapText(s, c.wrap, c.hard) : [s]; });
    const h = Math.max(...cells.map((c) => c.length));
    if (y - h * lh < 60) { (o.footer ?? []).forEach((s, k) => page.push({ x: 30, y: 40 - k * lh, s, size })); page.push({ x: 280, y: 22, s: `Page ${pages.length}`, size }); start(false, t); }
    o.cols.forEach((c, k) => {
      if (k === 0 && o.dateOnce) { if (cells[k][0] === lastDate) return; lastDate = cells[k][0]; }
      const lead = o.middle ? Math.floor((h - cells[k].length) / 2) : 0;
      cells[k].forEach((s, j) => { if (s) page.push({ x: c.x, y: y - (j + lead) * lh, s, size, right: c.right }); });
    });
    y -= h * lh + 4;
  });
  return makePdf(pages, o.password);
}

const HEAD = (bank: string) => [bank, 'Statement of account', 'MR A KUMAR', '12, GANDHI STREET, VELACHERY, CHENNAI 600042', 'Account No : XXXXXXXX4021', 'From : 01/12/2025 To : 30/11/2026'];

/* --------------------------------- the UPI apps' own files --------------------------------- */
const t12 = (t: Tx) => { const [h, m] = t.time.split(':').map(Number); return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const nice = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const rupee = (n: number) => `₹${Number.isInteger(n) ? n.toLocaleString('en-IN') : inr(n)}`;
const mine = (l: Tx[], app: App) => l.filter((t) => t.app === app);

function appPdf(list: Tx[], top: Text[], block: (t: Tx, y: number) => Text[], height: number, head: (y: number) => Text[]): Buffer {
  const pages: Page[] = []; let page: Page = [...top, ...head(690)]; pages.push(page); let y = 670;
  for (const t of list) {
    if (y < 80) { page.push({ x: 280, y: 30, s: `Page ${pages.length} of 9` }); page = head(800); pages.push(page); y = 780; }
    page.push(...block(t, y)); y -= height;
  }
  return makePdf(pages);
}

export const FORMATS: Format[] = [
  { id: 'hdfc-csv', file: 'hdfc-delimited.csv', make: (l) => Buffer.from(['', '  Date     ,Narration                                                                                                                ,Value Dat,Debit Amount       ,Credit Amount      ,Chq/Ref Number   ,Closing Balance',
    ...l.map((t) => ` ${dmy2(t)} ,${N.hdfc(t).padEnd(120)},${dmy2(t)} ,${deb(t, plain, '0.00').padStart(14)},${cre(t, plain, '0.00').padStart(14)},${`0000${t.ref}`.padEnd(20)},${plain(t.balance).padStart(14)}`)].join('\n')) },
  { id: 'hdfc-pdf', file: 'hdfc.pdf', make: (l) => pdfTable(l, { preamble: HEAD('HDFC BANK'), footer: ['HDFC BANK LIMITED', '*Closing balance includes funds earmarked for hold and uncleared funds'], cols: [
    { title: ['Date'], x: 30, get: (t) => dmy2(t) }, { title: ['Narration'], x: 70, get: N.hdfc, wrap: 42, hard: true }, { title: ['Chq./Ref.No.'], x: 265, get: (t) => `0000${t.ref}` },
    { title: ['Value Dt'], x: 340, get: (t) => dmy2(t) }, { title: ['Withdrawal Amt.'], x: 435, right: true, get: (t) => deb(t, inr) }, { title: ['Deposit Amt.'], x: 500, right: true, get: (t) => cre(t, inr) }, { title: ['Closing Balance'], x: 570, right: true, get: (t) => inr(t.balance) }] }) },
  { id: 'sbi-xls-text', file: 'sbi.xls', shortNames: true, make: (l) => Buffer.from(['Account Name\t:\tMr A KUMAR', 'Address\t:\t12, GANDHI STREET, VELACHERY, CHENNAI, TAMIL NADU, INDIA, 600042', 'Account Number\t:\t_00000034567894021', 'Nick "Home" Account\t:\t', '', 'Txn Date\tValue Date\tDescription\tRef No./Cheque No.\t        Debit\tCredit\tBalance',
    ...l.map((t) => [dMon(t), dMon(t), N.sbi(t), `TRANSFER TO 48976${t.ref.slice(0, 6)}`, deb(t, inr, ' '), cre(t, inr, ' '), inr(t.balance)].join('\t')), '', '**This is a computer generated statement and does not require a signature'].join('\n')) },
  { id: 'sbi-pdf', file: 'sbi.pdf', shortNames: true, password: 'KUMAR1990', make: (l) => pdfTable(l, { password: 'KUMAR1990', preamble: HEAD('STATE BANK OF INDIA'), cols: [
    { title: ['Txn Date'], x: 30, get: (t) => dMon(t), wrap: 6 }, { title: ['Value', 'Date'], x: 75, get: (t) => dMon(t), wrap: 6 }, { title: ['Description'], x: 115, get: N.sbi, wrap: 30 }, { title: ['Ref No./Cheque', 'No.'], x: 265, get: (t) => `TRANSFER TO 48976${t.ref.slice(0, 6)}`, wrap: 14 },
    { title: ['Debit'], x: 420, right: true, get: (t) => deb(t, inr) }, { title: ['Credit'], x: 490, right: true, get: (t) => cre(t, inr) }, { title: ['Balance'], x: 565, right: true, get: (t) => inr(t.balance) }] }) },
  { id: 'icici-xlsx', file: 'icici.xlsx', make: (l) => makeXlsx([{ name: 'OpTransactionHistory', rows: [
    [], [null, 'DETAILED STATEMENT'], [null, 'Search'], [null, 'Account Number', null, '000401504021 ( INR )  - A KUMAR'], [null, 'Transaction Date from', null, '01/12/2025', 'to', '30/11/2026'], [null, 'Transactions List -   - 000401504021'],
    [null, 'S No.', 'Value Date', 'Transaction Date', 'Cheque Number', 'Transaction Remarks', 'Withdrawal Amount (INR )', 'Deposit Amount (INR )', 'Balance (INR )'],
    ...l.map((t, i): SheetCell[] => [null, String(i + 1), dmy(t), dmy(t), '-', N.icici(t), t.type === 'Debit' ? t.amount : 0, t.type === 'Credit' ? t.amount : 0, t.balance]),
    [], [null, 'Legends Used in Account Statement'], [null, '1', 'VAT/MAT/NFS - Cash withdrawal at other bank ATM']] }]) },
  { id: 'icici-pdf', file: 'icici.pdf', payee: 'upi-id', make: (l) => pdfTable(l, { middle: true, preamble: HEAD('ICICI Bank'), cols: [
    { title: ['S No.'], x: 25, get: (_t, i) => String(i + 1) }, { title: ['Transaction', 'Date'], x: 55, get: (t) => dmy(t, '.') }, { title: ['Cheque Number'], x: 110, get: () => '' }, { title: ['Transaction Remarks'], x: 175, get: N.iciciOld, wrap: 34 },
    { title: ['Withdrawal', 'Amount (INR)'], x: 425, right: true, get: (t) => deb(t, plain) }, { title: ['Deposit', 'Amount (INR)'], x: 495, right: true, get: (t) => cre(t, plain) }, { title: ['Balance (INR)'], x: 570, right: true, get: (t) => plain(t.balance) }] }) },
  { id: 'axis-csv', file: 'axis.csv', make: (l) => csv([['Name :- A KUMAR'], ['Statement of Account No - 91701XXXX4021 for the period (From : 01-12-2025 To : 30-11-2026)'], [], ['Tran Date', 'CHQNO', 'PARTICULARS', 'DR', 'CR', 'BAL', 'SOL'],
    ...l.map((t) => [dmy(t, '-'), '-', N.axis(t), deb(t, plain, ' '), cre(t, plain, ' '), plain(t.balance), '1234']), [], ['Unless the constituent notifies the bank immediately of any discrepancy, it will be taken that they have found the account correct.']]) },
  { id: 'kotak-csv', file: 'kotak.csv', make: (l) => csv([['Account No.', 'XXXX4021'], ['Sl. No.', 'Transaction Date', 'Value Date', 'Description', 'Chq / Ref No.', 'Amount', 'Dr / Cr', 'Balance', 'Dr / Cr'],
    ...[...l].reverse().map((t, i) => [String(i + 1), `${dmy(t, '-')} ${t.time}`, dmy(t, '-'), N.kotak(t), `UPI-${t.ref}`, inr(t.amount), D(t), inr(t.balance), 'CR']), ['Opening balance', `as on 01/12/2025   INR ${inr(opening(l))}`], ['Closing balance', `as on 30/11/2026   INR ${inr(l[l.length - 1].balance)}`]]) },
  { id: 'kotak-pdf', file: 'kotak.pdf', make: (l) => pdfTable(l, { preamble: HEAD('Kotak Mahindra Bank'), cols: [
    { title: ['Date'], x: 30, get: (t) => dmy(t, '-') }, { title: ['Narration'], x: 85, get: N.kotak, wrap: 40 }, { title: ['Chq/Ref No'], x: 285, get: (t) => `UPI-${t.ref}` },
    { title: ['Withdrawal (Dr)/', 'Deposit (Cr)'], x: 460, right: true, get: (t) => `${inr(t.amount)}(${t.type === 'Debit' ? 'Dr' : 'Cr'})` }, { title: ['Balance'], x: 565, right: true, get: (t) => `${inr(t.balance)}(Cr)` }] }) },
  { id: 'kotak-signed-pdf', file: 'kotak-811.pdf', make: (l) => pdfTable(l, { preamble: HEAD('Kotak 811'), cols: [
    { title: ['#'], x: 30, get: (_t, i) => String(i + 1) }, { title: ['TRANSACTION DATE'], x: 55, get: (t) => `${dMon(t)}` }, { title: ['TRANSACTION DETAILS'], x: 150, get: N.kotak, wrap: 38 }, { title: ['CHQ / REF NO.'], x: 330, get: (t) => `UPI-${t.ref}` },
    { title: ['DEBIT/CREDIT'], x: 490, right: true, get: (t) => `${t.type === 'Debit' ? '-' : '+'}${inr(t.amount)}` }, { title: ['BALANCE'], x: 565, right: true, get: (t) => inr(t.balance) }] }) },
  { id: 'bob-csv', file: 'bank-of-baroda.csv', payee: 'upi-id', make: (l) => csv([['BANK OF BARODA'], ['TRAN DATE', 'VALUE DATE', 'NARRATION', 'CHQ.NO.', 'WITHDRAWAL(DR)', 'DEPOSIT(CR)', 'BALANCE(INR)'],
    ...[...l].reverse().map((t) => [dmy(t), dmy(t), N.bob(t), '', deb(t, inr), cre(t, inr), `${inr(t.balance)} Cr`])]) },
  { id: 'pnb-xlsx', file: 'pnb.xlsx', make: (l) => makeXlsx([{ name: 'Statement', rows: [['Account Statement for XXXX4021'], ['Transaction Date', 'Cheque Number', 'Withdrawal', 'Deposit', 'Balance', 'Narration'],
    ...l.map((t): SheetCell[] => [dmy(t), null, deb(t, inr) || null, cre(t, inr) || null, `${inr(t.balance)} Cr.`, N.slash(t)])] }]) },
  { id: 'canara-pdf', file: 'canara.pdf', make: (l) => pdfTable(l, { middle: true, preamble: HEAD('Canara Bank'), cols: [
    { title: ['Date'], x: 30, get: (t) => dmy(t, '-') }, { title: ['Particulars'], x: 90, get: N.canara, wrap: 44 }, { title: ['Deposits'], x: 400, right: true, get: (t) => cre(t, inr) }, { title: ['Withdrawals'], x: 480, right: true, get: (t) => deb(t, inr) }, { title: ['Balance'], x: 565, right: true, get: (t) => inr(t.balance) }] }) },
  { id: 'union-pdf', file: 'union-bank.pdf', shortNames: true, make: (l) => pdfTable([...l].reverse(), { preamble: HEAD('Union Bank of India'), cols: [
    { title: ['S.No'], x: 25, get: (_t, i) => String(i + 1) }, { title: ['Date'], x: 55, get: (t) => dmy(t) }, { title: ['Transaction Id'], x: 115, get: (t) => `S${t.ref.slice(-8)}` }, { title: ['Remarks'], x: 185, get: N.union, wrap: 40 },
    { title: ['Amount(Rs.)'], x: 470, right: true, get: (t) => `${plain(t.amount)} (${t.type === 'Debit' ? 'Dr' : 'Cr'})` }, { title: ['Balance(Rs.)'], x: 565, right: true, get: (t) => `${plain(t.balance)} (Cr)` }] }) },
  { id: 'idfc-xlsx', file: 'idfc-first.xlsx', payee: 'nothing', make: (l) => makeXlsx([{ name: 'Account Summary', rows: [['Customer Name', 'A KUMAR'], ['Opening Balance', opening(l)]] }, { name: 'Account Statement', rows: [['Transaction Date', 'Value Date', 'Particulars', 'Cheque No.', 'Debit', 'Credit', 'Balance'],
    ...l.map((t): SheetCell[] => [{ date: t.date }, { date: t.date }, N.idfc(t), null, t.type === 'Debit' ? t.amount : null, t.type === 'Credit' ? t.amount : null, t.balance])] }]) },
  { id: 'federal-csv', file: 'federal.csv', payee: 'upi-id', make: (l) => csv([['Date', 'Value Date', 'Particulars', 'Tran Type', 'Cheque Details', 'Withdrawals', 'Deposits', 'Balance', 'DR/CR'],
    ...l.map((t) => [dMon(t, '-'), dMon(t, '-'), N.federal(t), 'TFR', '', deb(t, plain), cre(t, plain), plain(t.balance), 'Cr'])]) },
  { id: 'indian-bank-csv', file: 'indian-bank.csv', make: (l) => csv([['ACCOUNT ACTIVITY'], ['Date', 'Transaction Details', 'Debits', 'Credits', 'Balance'],
    ...l.map((t) => [dMon(t), `${N.slash(t)}\n/BRANCH : ATM SERVICE BRANCH`, t.type === 'Debit' ? `INR ${inr(t.amount)}` : '-', t.type === 'Credit' ? `INR ${inr(t.amount)}` : '-', `INR ${inr(t.balance)}`]), ['Ending Balance', '', '', '', `INR ${inr(l[l.length - 1].balance)}`]]) },
  { id: 'indusind-html-xls', file: 'indusind.xls', make: (l) => Buffer.from(`<html><head><style>td{border:1px}</style></head><body><table><tr><td colspan=6>IndusInd Bank &amp; Co</td></tr><tr><th>Date</th><th>Particulars</th><th>Chq./Ref. No</th><th>WithDrawal</th><th>Deposit</th><th>Balance</th></tr>${l.map((t) => `<tr><td>${dMon(t)}</td><td>${N.slash(t)}</td><td>&nbsp;</td><td>${deb(t, inr)}</td><td>${cre(t, inr)}</td><td>${inr(t.balance)}</td></tr>`).join('\n')}</table></body></html>`) },
  { id: 'standard-chartered-pdf', file: 'standard-chartered.pdf', make: (l) => pdfTable(l, { preamble: HEAD('Standard Chartered'), dateOnce: true, forward: 'BALANCE FORWARD', footer: ['Bank deposits are covered under the insurance scheme offered by DICGC', 'Report irregularities in your statement within 30 days from statement date'], cols: [
    { title: ['', 'Date'], x: 30, get: (t) => dMon(t, ' ', true) }, { title: ['Value', '', 'Date'], x: 72, get: () => '' }, { title: ['', 'Description'], x: 112, get: N.scb, wrap: 40 }, { title: ['', 'Cheque'], x: 320, get: () => '' },
    { title: ['', 'Deposit'], x: 420, right: true, get: (t) => cre(t, inr) }, { title: ['', 'Withdrawal'], x: 500, right: true, get: (t) => deb(t, inr) }, { title: ['', 'Balance'], x: 570, right: true, get: (t) => inr(t.balance) }] }) },

  { id: 'google-pay-pdf', file: 'google-pay.pdf', app: 'Google Pay', make: (l) => {
    const list = mine(l, 'Google Pay'); const sent = list.reduce((s, t) => s + t.amount, 0);
    return appPdf(list, [{ x: 40, y: 800, s: 'Transaction statement', size: 12 }, { x: 40, y: 782, s: '9000000000, someone@example.com' }, { x: 40, y: 750, s: 'Transaction statement period' }, { x: 300, y: 750, s: 'Sent' }, { x: 420, y: 750, s: 'Received' }, { x: 40, y: 735, s: '01 December 2025 - 30 November 2026' }, { x: 300, y: 735, s: rupee(Math.round(sent * 100) / 100) }, { x: 420, y: 735, s: '₹0' }],
      (t, y) => [{ x: 40, y, s: `${t.date.slice(8)} ${MON[+t.date.slice(5, 7) - 1]}, ${t.date.slice(0, 4)}` }, { x: 150, y, s: `Paid to ${nice(t.payee.name)}` }, { x: 550, y, s: rupee(t.amount), right: true }, { x: 40, y: y - 11, s: t12(t) }, { x: 150, y: y - 11, s: `UPI Transaction ID: ${t.ref}` }, { x: 150, y: y - 22, s: 'Paid by HDFC Bank 4021' }], 38,
      (y) => [{ x: 40, y, s: 'Date & time' }, { x: 150, y, s: 'Transaction details' }, { x: 550, y, s: 'Amount', right: true }]);
  } },
  { id: 'phonepe-pdf', file: 'phonepe.pdf', app: 'PhonePe', make: (l) => appPdf(mine(l, 'PhonePe'), [{ x: 40, y: 800, s: 'Transaction Statement for 9000000000', size: 11 }, { x: 40, y: 785, s: 'Dec 01, 2025 - Nov 30, 2026' }],
    (t, y) => [{ x: 40, y, s: `${MON[+t.date.slice(5, 7) - 1]} ${t.date.slice(8)}, ${t.date.slice(0, 4)}` }, { x: 150, y, s: `Paid to ${t.payee.name}` }, { x: 420, y, s: 'DEBIT' }, { x: 550, y, s: rupee(t.amount), right: true }, { x: 40, y: y - 11, s: t12(t).toLowerCase() }, { x: 150, y: y - 11, s: `Transaction ID T26${t.ref}0987654321` }, { x: 150, y: y - 22, s: `UTR No. ${t.ref}` }, { x: 150, y: y - 33, s: 'Paid by XXXXXXXX4021' }], 48,
    (y) => [{ x: 40, y, s: 'Date' }, { x: 150, y, s: 'Transaction Details' }, { x: 420, y, s: 'Type' }, { x: 550, y, s: 'Amount', right: true }]) },
  { id: 'paytm-xlsx', file: 'paytm.xlsx', app: 'Paytm', make: (l) => makeXlsx([{ name: 'Summary', rows: [['Paytm Statement for', 'A KUMAR'], ['Total Money Paid', mine(l, 'Paytm').length]] }, { name: 'Passbook Payment History', rows: [['Date', 'Time', 'Transaction Details', 'Other Transaction Details (UPI ID or A/c No)', 'Your Account', 'Amount', 'UPI Ref No.', 'Order ID', 'Remarks', 'Tags', 'Comment'],
    ...mine(l, 'Paytm').reverse().map((t): SheetCell[] => [dmy(t), `${t.time}:12`, `Paid to ${nice(t.payee.name)}`, t.payee.vpa, 'HDFC Bank - 21', `-${inr(t.amount)}`, t.ref, null, null, '#Others', null])] }]) },
  { id: 'paytm-pdf', file: 'paytm.pdf', app: 'Paytm', make: (l) => appPdf(mine(l, 'Paytm'), [{ x: 40, y: 800, s: 'Paytm Statement for', size: 11 }, { x: 40, y: 785, s: "1 DEC'25 - 30 NOV'26" }, { x: 40, y: 770, s: 'Total Money Paid' }],
    (t, y) => [{ x: 40, y, s: `${t.date.slice(8)} ${MON[+t.date.slice(5, 7) - 1]}` }, { x: 110, y, s: `Paid to ${nice(t.payee.name)}` }, { x: 330, y, s: 'Tag:' }, { x: 430, y, s: 'HDFC Bank -' }, { x: 550, y, s: `- Rs.${Number.isInteger(t.amount) ? t.amount.toLocaleString('en-IN') : inr(t.amount)}`, right: true }, { x: 40, y: y - 10, s: t12(t) }, { x: 110, y: y - 10, s: `UPI ID: ${t.payee.vpa} on` }, { x: 330, y: y - 10, s: '# Others' }, { x: 430, y: y - 10, s: '21' }, { x: 110, y: y - 20, s: `UPI Ref No: ${t.ref}` }], 38,
    (y) => [{ x: 40, y, s: 'Date & Time' }, { x: 110, y, s: 'Transaction Details' }, { x: 330, y, s: 'Notes & Tags' }, { x: 430, y, s: 'Your Account' }, { x: 550, y, s: 'Amount', right: true }]) },
];
