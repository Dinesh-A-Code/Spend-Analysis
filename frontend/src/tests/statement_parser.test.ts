import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDate, parseAmount, parseCsv, sheetToRows, extractTransactions, pdfItemsToRows, StatementError,
} from '../services/statementParser.js';

test('parseDate reads the common Indian bank formats, day first', () => {
  assert.equal(parseDate('03/04/2025'), '2025-04-03');
  assert.equal(parseDate('03-04-25'), '2025-04-03');
  assert.equal(parseDate('3 Apr 2025'), '2025-04-03');
  assert.equal(parseDate('03-Apr-2025'), '2025-04-03');
  assert.equal(parseDate('2025-04-03'), '2025-04-03');
  assert.equal(parseDate('Apr 3, 2025'), '2025-04-03');
  assert.equal(parseDate('03/04/2025 10:22:11'), '2025-04-03');
  assert.equal(parseDate('31/02/2025'), null);
  assert.equal(parseDate('Narration'), null);
});

test('parseAmount handles commas, currency marks, brackets and Dr/Cr', () => {
  assert.deepEqual(parseAmount('1,23,456.50'), { value: 123456.5, negative: false, drcr: null });
  assert.deepEqual(parseAmount('₹ 450'), { value: 450, negative: false, drcr: null });
  assert.deepEqual(parseAmount('(250.00)'), { value: 250, negative: true, drcr: null });
  assert.deepEqual(parseAmount('-99.9'), { value: 99.9, negative: true, drcr: null });
  assert.deepEqual(parseAmount('1,200.00 Dr'), { value: 1200, negative: false, drcr: 'Dr' });
  assert.deepEqual(parseAmount('500.00CR'), { value: 500, negative: false, drcr: 'Cr' });
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount(''), null);
});

test('parseCsv handles quotes, embedded commas and semicolon files', () => {
  assert.deepEqual(parseCsv('a,b\n"x, y",2\r\n'), [['a', 'b'], ['x, y', '2']]);
  assert.deepEqual(parseCsv('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
});

test('CSV with separate Withdrawal and Deposit columns', () => {
  const csv = [
    'Account Statement,,,,',
    'Date,Narration,Chq./Ref.No.,Withdrawal Amt.,Deposit Amt.,Closing Balance',
    '03/04/25,UPI-SWIGGY-swiggy@ybl-YESB-123,0000123,450.00,,10550.00',
    '03/04/25,UPI-SWIGGY-swiggy@ybl-YESB-123,0000123,450.00,,10100.00',
    '05/04/25,SALARY ACME,0000124,,50000.00,60100.00',
    '06/04/25,Opening Balance,,,,1.00',
  ].join('\n');
  const tx = extractTransactions(sheetToRows(parseCsv(csv)));
  assert.equal(tx.length, 3);
  assert.deepEqual(tx.map((t) => [t.date, t.amount, t.type]), [
    ['2025-04-03', 450, 'Debit'],
    ['2025-04-03', 450, 'Debit'],
    ['2025-04-05', 50000, 'Credit'],
  ]);
  assert.deepEqual(tx.map((t) => t.occurrence), [0, 1, 0]);
});

test('Single Amount column uses Dr/Cr suffix, a type column, or the balance change', () => {
  const suffix = 'Txn Date,Description,Amount\n01/05/2025,Coffee,120.00 Dr\n02/05/2025,Refund,60.00 Cr';
  assert.deepEqual(
    extractTransactions(sheetToRows(parseCsv(suffix))).map((t) => t.type),
    ['Debit', 'Credit']
  );
  const typed = 'Date,Details,Amount,Dr/Cr\n01/05/2025,Coffee,120.00,DR\n02/05/2025,Refund,60.00,CR';
  assert.deepEqual(
    extractTransactions(sheetToRows(parseCsv(typed))).map((t) => t.type),
    ['Debit', 'Credit']
  );
  const balance = 'Date,Description,Amount,Balance\n01/05/2025,Opening Balance,,1000.00\n02/05/2025,Shop,100.00,900.00\n03/05/2025,Gift,50.00,950.00';
  assert.deepEqual(
    extractTransactions(sheetToRows(parseCsv(balance))).map((t) => t.type),
    ['Debit', 'Credit']
  );
});

test('A file with no transactions is rejected with a readable error', () => {
  assert.throws(() => extractTransactions(sheetToRows(parseCsv('hello,world\nfoo,bar'))), StatementError);
});

// Text PDF: fragments with positions; a narration wraps onto a second line, and the header repeats on page 2
const frag = (str: string, x: number, y: number, width = str.length * 5) => ({ str, transform: [1, 0, 0, 1, x, y], width });

test('PDF fragments become rows and are read by column position', () => {
  const page = [
    frag('Date', 20, 700), frag('Narration', 90, 700), frag('Withdrawal', 300, 700), frag('Deposit', 380, 700), frag('Balance', 460, 700),
    frag('03/04/25', 20, 680), frag('UPI-SWIGGY-swiggy@ybl', 90, 680), frag('450.00', 310, 680), frag('10,550.00', 460, 680),
    frag('YESB-12345', 90, 670),
    frag('05/04/25', 20, 650), frag('SALARY ACME', 90, 650), frag('50,000.00', 385, 650), frag('60,550.00', 460, 650),
    frag('Date', 20, 500), frag('Narration', 90, 500), frag('Withdrawal', 300, 500), frag('Deposit', 380, 500), frag('Balance', 460, 500),
    frag('07/04/25', 20, 480), frag('AMAZON PAY INDIA', 90, 480), frag('1,299.50', 305, 480), frag('59,250.50', 460, 480),
  ];
  const tx = extractTransactions(pdfItemsToRows(page));
  assert.deepEqual(tx.map((t) => [t.date, t.amount, t.type]), [
    ['2025-04-03', 450, 'Debit'],
    ['2025-04-05', 50000, 'Credit'],
    ['2025-04-07', 1299.5, 'Debit'],
  ]);
  assert.match(tx[0].description, /SWIGGY.*YESB-12345/);
});

test('PDF without a header falls back to date + amount + balance lines', () => {
  const page = [
    frag('01/04/25', 20, 700), frag('Opening Balance', 90, 700), frag('10,000.00', 460, 700),
    frag('03/04/25', 20, 680), frag('UPI-ZOMATO', 90, 680), frag('500.00', 380, 680), frag('9,500.00', 460, 680),
    frag('04/04/25', 20, 660), frag('SALARY', 90, 660), frag('20,000.00', 380, 660), frag('29,500.00', 460, 660),
  ];
  const tx = extractTransactions(pdfItemsToRows(page));
  assert.deepEqual(tx.map((t) => [t.amount, t.type]), [[500, 'Debit'], [20000, 'Credit']]);
});

test('PDF where each row is a single run of text (no separate cells)', () => {
  const line = (s: string, y: number) => ({ str: s, transform: [1, 0, 0, 1, 20, y], width: s.length * 5 });
  const page = [
    line('Date Narration Withdrawal Deposit Balance', 700),
    line('01/04/25 Opening Balance 10,000.00', 680),
    line('03/04/25 UPI-ZOMATO-zomato@ybl 500.00 9,500.00', 660),
    line('YESB-98765 wrapped text', 650),
    line('04/04/25 SALARY ACME CORP 20,000.00 29,500.00', 640),
    line('05/04/25 ATM CASH 1,000.00 Dr', 620),
  ];
  const tx = extractTransactions(pdfItemsToRows(page));
  assert.deepEqual(tx.map((t) => [t.date, t.amount, t.type]), [
    ['2025-04-03', 500, 'Debit'],
    ['2025-04-04', 20000, 'Credit'],
    ['2025-04-05', 1000, 'Debit'],
  ]);
  assert.equal(tx[0].description, 'UPI-ZOMATO-zomato@ybl YESB-98765 wrapped text');
});
