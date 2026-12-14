/** Files that go wrong: cut off, scrambled, empty, the wrong kind. The app must explain itself, never crash or invent money. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { makeLedger, rng } from './ledger.js';
import { FORMATS } from './formats.js';
import { makePdf, makeXlsx } from './files.js';
import { parse, readFile } from './adapter.js';
import { PasswordRequiredError, StatementError } from '../../frontend/src/services/statementParser.js';

let bad = 0;
const say = (ok: boolean, label: string, detail = '') => { if (!ok) bad++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `: ${detail}` : ''}`); };
const attempt = async (name: string, b: Buffer, pw?: string) => {
  try { const r = await parse(name, b, pw); return { n: r.transactions.length, check: r.check, tx: r.transactions, error: null as string | null, kind: 'read' }; }
  catch (e) { return { n: 0, check: { compared: 0, matched: 0 }, tx: [], error: (e as Error).message, kind: e instanceof PasswordRequiredError ? (e.incorrect ? 'wrong-password' : 'password') : e instanceof StatementError ? 'explained' : 'crash' }; }
};

console.log('Wrong or unusable files');
for (const [name, b] of [
  ['empty.csv', Buffer.alloc(0)], ['empty.pdf', Buffer.alloc(0)], ['photo.jpg', Buffer.from('ffd8ffe000104a46494600010100000100010000', 'hex')],
  ['scan.pdf', makePdf([[]])], ['broken.pdf', Buffer.from('%PDF-1.7\ngarbage')], ['broken.xlsx', Buffer.from('PK\x03\x04garbage', 'latin1')], ['broken.xls', Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(600)])],
  ['letter.pdf', makePdf([[{ x: 40, y: 700, s: 'Dear customer, thank you for banking with us on 01/04/2025.' }]])], ['recipe.csv', Buffer.from('item,qty\nrice,2\n')],
  ['budget.xlsx', makeXlsx([{ name: 'a', rows: [['Month', 'Plan'], ['April', 4000]] }])],
] as Array<[string, Buffer]>) { const r = await attempt(name, b); say(r.kind === 'explained', name, r.error ?? `read ${r.n} rows`); }

console.log('Locked PDF');
const sbi = FORMATS.find((f) => f.id === 'sbi-pdf')!; const locked = sbi.make(makeLedger(4, '2026-01-01', 40));
say((await attempt('a.pdf', locked)).kind === 'password', 'asks for the password');
say((await attempt('a.pdf', locked, 'nope')).kind === 'wrong-password', 'says when the password is wrong');
say((await attempt('a.pdf', locked, sbi.password)).n > 0, 'opens with the right one');

console.log('A statement with rows missing is noticed');
const gap = makeLedger(5, '2026-01-01', 60); const holes = gap.filter((_, i) => i % 20 !== 10);
const g = await attempt('hdfc.csv', FORMATS[0].make(holes));
say(g.check.compared - g.check.matched === gap.length - holes.length, 'each missing row breaks the balance once', `${g.check.compared - g.check.matched} of ${gap.length - holes.length}`);

console.log('Damaged files: 1,200 random cuts and edits');
const r = rng(9); let crash = 0, invented = 0, read = 0; const first: string[] = [];
const samples = FORMATS.map((f) => ({ f, l: makeLedger(11, '2026-02-01', 25) })).map(({ f, l }) => ({ f, l, b: f.make(l) }));
for (let i = 0; i < 1200; i++) {
  const s = samples[i % samples.length]; const b = Buffer.from(s.b);
  let cut = b;
  if (r() < 0.5) cut = b.subarray(0, Math.floor(r() * b.length)); else for (let k = 0; k < 5; k++) b[Math.floor(r() * b.length)] = Math.floor(r() * 256);
  const x = await attempt(s.f.file, cut, s.f.password);
  if (x.kind === 'crash') { crash++; if (first.length < 5) first.push(`${s.f.id}: ${x.error}`); }
  if (x.kind === 'read') { read++; if (x.tx.some((t) => !isFinite(t.amount) || t.amount <= 0 || !/^\d{4}-\d\d-\d\d$/.test(t.date))) invented++; }
}
say(crash === 0, 'never crashes', `${crash} crashes; ${read} still readable ${first.join(' | ')}`); say(invented === 0, 'never yields an impossible amount or date');

console.log('Real .xls files written by LibreOffice');
try {
  const dir = fs.mkdtempSync(path.join(process.env.LAB_TMP ?? os.homedir(), 'lab-'));
  const ids = ['icici-xlsx', 'idfc-xlsx', 'pnb-xlsx']; const l = makeLedger(21);
  for (const id of ids) fs.writeFileSync(path.join(dir, `${id}.xlsx`), FORMATS.find((f) => f.id === id)!.make(l));
  for (const filter of ['xls:MS Excel 97', 'xls:MS Excel 95']) {
    execFileSync('libreoffice', ['--headless', '--convert-to', filter, '--outdir', dir, ...ids.map((i) => path.join(dir, `${i}.xlsx`))], { stdio: 'ignore', timeout: 120000 });
    for (const id of ids) {
      const { read: rows, check } = await readFile(`${id}.xls`, fs.readFileSync(path.join(dir, `${id}.xls`)));
      const same = rows.length === l.length && rows.every((x, i) => x.date === l[i].date && x.amount === l[i].amount && x.type === l[i].type);
      say(same && check.matched === check.compared, `${id} as ${filter.slice(4)}`, `${rows.length}/${l.length} rows`);
    }
  }
  fs.rmSync(dir, { recursive: true });
} catch (e) { if ((e as { code?: string }).code === 'ENOENT') console.log('  skipped: LibreOffice is not installed'); else say(false, 'conversion', (e as Error).message); }

console.log(bad ? `\n${bad} PROBLEM(S)` : '\nALL PASSING');
process.exit(bad ? 1 : 0);
