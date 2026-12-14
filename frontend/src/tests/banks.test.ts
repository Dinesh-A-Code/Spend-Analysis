import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bankFromFileName, bankFromLetterhead, passwordHints } from '../services/banks.js';
import { parseCsv, readStatement, sheetToRows, StatementError } from '../services/statementParser.js';

test('The bank comes from the IFSC code first, then the letterhead', () => {
  assert.equal(bankFromLetterhead(['Statement of account', 'Opposite ICICI Bank, Chennai', 'IFSC Code : UBIN0912345']), 'Union Bank of India');
  assert.equal(bankFromLetterhead(['STATE BANK OF INDIA']), 'State Bank of India');
  assert.equal(bankFromLetterhead(['Union Bank of India']), 'Union Bank of India');
  assert.equal(bankFromLetterhead(['Bank of India']), 'Bank of India');
  assert.equal(bankFromLetterhead(['South Indian Bank']), 'South Indian Bank');
  assert.equal(bankFromLetterhead(['The Salem District Central Co-operative Bank Ltd', 'Statement']), 'The Salem District Central Co-operative Bank Ltd');
  assert.equal(bankFromLetterhead(['Statement of account', 'MR A KUMAR']), null);
});

test('A locked PDF can only be named by its file name', () => {
  assert.equal(bankFromFileName('HDFC_Statement_Sep.pdf'), 'HDFC Bank');
  assert.equal(bankFromFileName('sbi-2026.pdf'), 'State Bank of India');
  assert.equal(bankFromFileName('AxisBankStatement.pdf'), 'Axis Bank');
  assert.equal(bankFromFileName('XXXXXX4021_092026.pdf'), null);
});

test('A password format is shown only for banks where it is known', () => {
  assert.equal(passwordHints('State Bank of India').length, 2);
  assert.deepEqual(passwordHints('ICICI Bank'), []);
  assert.deepEqual(passwordHints('other'), []);
});

const sheet = (lines: string[]) => sheetToRows(parseCsv(lines.join('\n')));

test("Another bank's name in a payment is not taken for the statement's bank", () => {
  const s = readStatement(sheet(['Date,Narration,Debit,Credit,Balance', '01/05/2025,UPI/ICICI Bank/HDFC0001234,100.00,,900.00', '02/05/2025,B,50.00,,850.00']));
  assert.equal(s.bank, null);
  assert.equal(s.verified, true);
});

test('A statement is verified only when its balance confirms it', () => {
  const s = readStatement(sheet(['Date,Narration,Debit,Credit', '01/05/2025,A,100.00,', '02/05/2025,B,,50.00']));
  assert.equal(s.verified, false);
});

test('When the balance contradicts the amounts, nothing is returned to save', () => {
  const rows = ['Canara Bank', 'Date,Narration,Debit,Credit,Balance', ...Array.from({ length: 12 }, (_, i) => `${String(i + 1).padStart(2, '0')}/05/2025,Shop ${i},${100 + i}.00,,${9000 - i * i * 37}.00`)];
  assert.throws(() => readStatement(sheet(rows)), (e) => e instanceof StatementError && /Canara Bank/.test(e.message));
});
