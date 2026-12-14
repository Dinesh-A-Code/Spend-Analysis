import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDate, parseAmount, parseCsv, sheetToRows, extractTransactions, pdfItemsToRows, readStatement, parseStatementBytes, StatementError,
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

/** Some banks print "-" in the empty column, and call the narration column "Transaction Reference" */
const DASHED: Array<[string, string, string, string, string]> = [
  ['01-04-25', 'UPI/DR/624400000001/Bakery', '80.00', '-', '9,920.00'],
  ['02-04-25', 'UPI/DR/624500000002/Stores', '45.00', '-', '9,875.00'],
  ['03-04-25', 'UPI/CR/624600000003/Friend', '-', '300.00', '10,175.00'],
  ['04-04-25', 'UPI/DR/624700000004/Mobile', '400.00', '-', '9,775.00']
];
const DASHED_RESULT = [[80, 'Debit'], [45, 'Debit'], [300, 'Credit'], [400, 'Debit']];
const run = (s: string, x: number, y: number, width = s.length * 4) => ({ str: s, transform: [1, 0, 0, 1, x, y], width });
const XS = [20, 90, 330, 400, 470];
const dashedRows = () => DASHED.flatMap((r, i) => r.map((s, c) => run(s, XS[c], 670 - i * 30)));

for (const [name, head] of [
  ['no heading', []],
  ['"Transaction Reference" heading', ['Date', 'Transaction Reference', 'Debit', 'Credit', 'Balance'].map((s, c) => run(s, XS[c], 700))],
  ['heading read as one piece', [run('Date Transaction Reference Ref.No./Chq.No. Debit Credit Balance', 20, 700, 480)]]
] as const) {
  test(`Dashes in empty columns: the balance is never taken for the amount (${name})`, () => {
    const { transactions, check } = readStatement(pdfItemsToRows([...head, ...dashedRows()]));
    assert.deepEqual(transactions.map((t) => [t.amount, t.type]), DASHED_RESULT);
    assert.deepEqual(check, { compared: 3, matched: 3 });
    assert.ok(transactions.every((t) => !/\d\.\d{2}/.test(t.description)), 'no amounts left in the description');
  });
}

for (const head of [false, true]) {
  test(`Two dates, then a dash for the cheque number (${head ? 'with' : 'without'} headings)`, () => {
    const at = [20, 80, 140, 330, 380, 440, 500];
    const rows = DASHED.flatMap(([date, text, out, inn, bal], i) => {
      const day = date.replace(/-(\d\d)$/, '-20$1').replace(/-/g, '/');
      const y = 670 - i * 40;
      return [...[day, day, text, '-', out, inn, bal].map((s, c) => run(s, at[c], y)), run('SHOP/HDFC/shop.1/Paid', 140, y - 10), run('009 AT 00913 MAIN ROAD', 140, y - 20)];
    });
    const heads = head ? ['Post Date', 'Value Date', 'Description', 'Cheque No', 'Debit', 'Credit', 'Balance'].map((s, c) => run(s, at[c], 700)) : [];
    const { transactions, verified } = readStatement(pdfItemsToRows([...heads, ...rows]));
    assert.deepEqual(transactions.map((t) => [t.amount, t.type]), DASHED_RESULT);
    assert.equal(verified, true);
    for (const t of transactions) assert.match(t.description, /^UPI\/[DC]R\/\d{12}\/\w+ ?SHOP\/HDFC/);
  });
}

test('Dashes: the first row is money in when its dash is on the other side', () => {
  const rows = [['01-04-25', 'UPI/CR/624400000009/Friend', '-', '100.00', '10,000.00'], ...DASHED.map((r) => [...r])];
  rows[1][4] = '9,920.00';
  const { transactions, check } = readStatement(pdfItemsToRows(rows.flatMap((r, i) => r.map((s, c) => run(s, XS[c], 670 - i * 30)))));
  assert.deepEqual(transactions.map((t) => [t.amount, t.type]), [[100, 'Credit'], ...DASHED_RESULT]);
  assert.equal(check.matched, check.compared);
});

test('A bank that prints the date once a day: later rows of that day are kept, totals are not', () => {
  const page = [
    frag('Date', 20, 700), frag('Description', 90, 700), frag('Deposit', 300, 700), frag('Withdrawal', 380, 700), frag('Balance', 460, 700),
    frag('18 Jun 19', 20, 680), frag('BALANCE FORWARD', 90, 680), frag('10,000.00', 460, 680),
    frag('18 Jun 19', 20, 660), frag('ATM WITHDRAWAL', 90, 660), frag('1,500.00', 385, 660), frag('8,500.00', 460, 660),
    frag('PURCHASE HOTEL', 90, 640), frag('500.00', 390, 640), frag('8,000.00', 460, 640),
    frag('CREDIT OF INTEREST', 90, 620), frag('25.00', 305, 620), frag('8,025.00', 460, 620),
    frag('All accounts', 90, 600), frag('2,025.00', 385, 600), frag('9,999.00', 460, 600),
  ];
  const { transactions, check, app } = readStatement(pdfItemsToRows(page));
  assert.deepEqual(transactions.map((t) => [t.date, t.amount, t.type]), [
    ['2019-06-18', 1500, 'Debit'], ['2019-06-18', 500, 'Debit'], ['2019-06-18', 25, 'Credit'],
  ]);
  assert.deepEqual(check, { compared: 2, matched: 2 });
  assert.equal(app, null);
});

test('The running balance reveals a missing row', () => {
  const rows = (lines: string[]) => sheetToRows(parseCsv(['Date,Narration,Withdrawal,Deposit,Balance', ...lines].join('\n')));
  const whole = ['01/05/2025,A,100.00,,900.00', '02/05/2025,B,50.00,,850.00', '03/05/2025,C,,10.00,860.00'];
  assert.deepEqual(readStatement(rows(whole)).check, { compared: 2, matched: 2 });
  assert.deepEqual(readStatement(rows([...whole].reverse())).check, { compared: 2, matched: 2 }, 'newest first');
  assert.deepEqual(readStatement(rows([whole[0], whole[2]])).check, { compared: 1, matched: 0 });
});

test('One column for money in and out, signed or marked Dr/Cr', () => {
  const read = (csv: string) => extractTransactions(sheetToRows(parseCsv(csv))).map((t) => t.type);
  assert.deepEqual(read('Date,Narration,Withdrawal (Dr)/ Deposit (Cr)\n01/05/2025,A,100.00(Dr)\n02/05/2025,B,50.00(Cr)'), ['Debit', 'Credit']);
  assert.deepEqual(read('Date,Details,Debit/Credit\n01/05/2025,A,-100.00\n02/05/2025,B,+50.00'), ['Debit', 'Credit']);
  assert.deepEqual(read('Date,Details,Amount\n01/05/2025,A,-100.00\n02/05/2025,B,50.00'), ['Debit', 'Credit'], 'no sign means money in when others carry a minus');
});

test('Google Pay and PhonePe statements name the app, the payee and the UPI reference', () => {
  const gpay = readStatement(pdfItemsToRows([
    frag('Transaction statement', 40, 800), frag('01 June 2026 - 30 June 2026', 40, 780), frag('₹245', 300, 780), frag('₹1,000', 420, 780),
    frag('01 Jun, 2026', 40, 740), frag('Paid to Zepto Marketplace', 150, 740), frag('₹245', 500, 740),
    frag('06:20 PM', 40, 728), frag('UPI Transaction ID: 615212345678', 150, 728), frag('Paid by Example Bank 0000', 150, 716),
    frag('02 Jun, 2026', 40, 690), frag('Received from Ravi Kumar', 150, 690), frag('₹1,000', 500, 690),
    frag('09:20 AM', 40, 678), frag('UPI Transaction ID: 615312345678', 150, 678), frag('Paid to Example Bank 0000', 150, 666),
  ]));
  assert.equal(gpay.app, 'Google Pay');
  assert.deepEqual(gpay.transactions.map((t) => [t.date, t.description, t.amount, t.type, t.ref]), [
    ['2026-06-01', 'Paid to Zepto Marketplace', 245, 'Debit', '615212345678'],
    ['2026-06-02', 'Received from Ravi Kumar', 1000, 'Credit', '615312345678'],
  ]);
  assert.deepEqual(gpay.check, { compared: 2, matched: 2 });

  const phonepe = readStatement(pdfItemsToRows([
    frag('Transaction Statement for 9000000000', 40, 800), frag('Jun 01, 2026 - Jun 30, 2026', 40, 785),
    frag('May 31, 2026', 40, 740), frag('Paid to YOGITHA FILLING STATION', 150, 740), frag('DEBIT', 400, 740), frag('₹101', 500, 740),
    frag('07:26 pm', 40, 728), frag('Transaction ID T2605311926491470595875', 150, 728), frag('UTR No. 411867682797', 150, 716),
  ]));
  assert.equal(phonepe.app, 'PhonePe');
  assert.deepEqual(phonepe.transactions.map((t) => [t.date, t.amount, t.ref]), [['2026-05-31', 101, '411867682797']]);
});

test('A bank statement that mentions Paytm or PhonePe is still a bank statement', () => {
  const csv = 'Statement of account\nDate,Narration,Withdrawal,Deposit,Balance\n01/05/2025,UPI/Paytm/UTR No 512112345678/Transaction statement for May,100.00,,900.00';
  assert.equal(readStatement(sheetToRows(parseCsv(csv)), 'statement.csv').app, null);
});

test('A file is read by what is inside it, whatever its name says', async () => {
  const none = { pdf: () => Promise.reject(new Error('not a PDF')), xlsx: () => Promise.reject(new Error('not Excel')) };
  const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
  const tsv = 'Address\t:\t12, MAIN ROAD, CHENNAI, INDIA\nTxn Date\tDescription\tDebit\tCredit\tBalance\n1 Apr 2025\tUPI "tea"\t20.00\t\t80.00';
  assert.equal((await parseStatementBytes('sbi.xls', bytes(tsv), none)).transactions[0].description, 'UPI "tea"');
  const html = '<table><tr><th>Date</th><th>Particulars</th><th>Debit</th><th>Credit</th></tr><tr><td>01/04/2025</td><td>Tea &amp; Co</td><td>20.00</td><td>&nbsp;</td></tr></table>';
  assert.equal((await parseStatementBytes('bank.xls', bytes(html), none)).transactions[0].description, 'Tea & Co');
  await assert.rejects(parseStatementBytes('photo.jpg', new Uint8Array([0xff, 0xd8, 0xff, 0, 0]).buffer, none), StatementError);
});
