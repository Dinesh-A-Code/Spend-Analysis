/**
 * npm run test:statements            – read every generated statement and mark it against the truth
 * npm run test:statements -- --save  – also write the files to test-data/statements/ to try in the app
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeLedger, type Tx } from './ledger.js';
import { FORMATS, type Format } from './formats.js';
import { readFile, importAll, type Read } from './adapter.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const save = process.argv.includes('--save');
const yearAgo = new Date(Date.now() - 364 * 86400000).toISOString().slice(0, 10);
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const verbose = process.argv.includes('-v');
const outDir = path.join(here, '../../test-data/statements');
if (save) fs.mkdirSync(outDir, { recursive: true });

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const pct = (a: number, b: number) => (b === 0 ? '   – ' : `${((a / b) * 100).toFixed(1).padStart(5)}`);
const key = (t: { date: string; amount: number; type: string }) => `${t.date}|${t.amount.toFixed(2)}|${t.type}`;

/** A merchant reading is right if it is the payee's name, a shortened form of it, or a known other name */
function merchantOk(got: string, t: Tx): boolean {
  const g = norm(got);
  if (t.mode === 'ATM') return /atm|cash/.test(g);
  if (t.mode === 'INTEREST') return g.includes('int');
  return [t.payee.name, ...(t.payee.also ?? [])].some((n) => {
    const w = norm(n);
    return g === w || (g.length >= 3 && (w.startsWith(g) || g.startsWith(w) || (g.length >= 4 && w.includes(g))));
  }) || (t.payee.vpa !== '' && g.length >= 4 && norm(t.payee.vpa.split('@')[0]).includes(g));
}

let failed = false;
const totals = { tx: 0, read: 0, extra: 0, merch: 0, merchOf: 0, cat: 0, wrongApp: 0 };
console.log('statement                  tx   read%  extra  merchant%  category%  app known%  WRONG app  self-check     ms');

async function mark(f: Format, ledger: Tx[], read: Read[], ms: number, check: { compared: number; matched: number }) {
  const truth = f.app ? ledger.filter((t) => t.app === f.app) : ledger;
  // Pair by date, amount and direction; within a tie prefer the reading that names the right merchant
  const pool = new Map<string, Read[]>();
  for (const r of read) pool.set(key(r), [...(pool.get(key(r)) ?? []), r]);
  let found = 0, merch = 0, merchOf = 0, cat = 0, known = 0, upi = 0, wrong = 0;
  const bad: string[] = [];
  for (const t of truth) {
    const list = pool.get(key(t)) ?? [];
    let i = list.findIndex((r) => r.description.includes(t.ref));
    if (i < 0) i = list.findIndex((r) => merchantOk(r.merchant, t));
    if (i < 0) i = list.length ? 0 : -1;
    if (i < 0) { bad.push(`MISSING ${key(t)} ${t.payee.name}`); continue; }
    const [r] = list.splice(i, 1);
    found++;
    // A QR code's serial number or a phone number cannot tell anyone the shop's name, so it is not marked
    const opaque = /^(paytmqr|q\d|bharatpe|\d+@)/.test(t.payee.vpa);
    if (t.mode !== 'UPI' || !f.payee || f.payee === 'name' || (f.payee === 'upi-id' && !opaque)) {
      merchOf++;
      if (merchantOk(r.merchant, t)) merch++; else bad.push(`MERCHANT "${r.merchant}" for ${t.payee.name} <- ${r.description}`);
      const want = t.type === 'Credit' ? 'Other' : t.payee.category;
      // Sent to a person with the remark "movie split": Entertainment is a fair reading too
      if (r.category === want || (t.note.startsWith('movie') && r.category === 'Entertainment')) cat++; else bad.push(`CATEGORY ${r.category} want ${want} for ${t.payee.name} <- ${r.description}`);
    }
    if (t.mode === 'UPI' && t.type === 'Debit') {
      upi++;
      if (r.source !== 'Unknown/Other') { known++; if (r.source !== t.app) { wrong++; bad.push(`APP ${r.source} really ${t.app} <- ${r.description}`); } }
    } else if (r.source !== 'Unknown/Other') { wrong++; bad.push(`APP ${r.source} on ${t.mode} ${t.type} <- ${r.description}`); }
  }
  const extra = read.length - found;
  totals.tx += truth.length; totals.read += found; totals.extra += extra; totals.merch += merch; totals.merchOf += merchOf; totals.cat += cat; totals.wrongApp += wrong;
  if (found !== truth.length || extra || wrong || (merchOf && (merch / merchOf < 0.95 || cat / merchOf < (f.shortNames ? 0.8 : 0.95)))) failed = true;
  console.log(`${f.id.padEnd(24)} ${String(truth.length).padStart(5)}  ${pct(found, truth.length)}  ${String(extra).padStart(5)}  ${pct(merch, merchOf).padStart(9)}  ${pct(cat, merchOf).padStart(9)}  ${pct(known, upi).padStart(10)}  ${String(wrong).padStart(9)}  ${`${check.matched}/${check.compared}`.padStart(10)}  ${String(ms).padStart(4)}`);
  if (verbose) { const seen = new Set<string>(); for (const b of bad) { const k = b.replace(/\d+/g, '').slice(0, 60); if (seen.has(k)) continue; seen.add(k); console.log('    ', b.slice(0, 230)); if (seen.size > 25) break; } }
}

let seed = Number(process.argv.find((a) => a.startsWith('--seed='))?.slice(7) ?? 1);
for (const f of FORMATS) {
  const ledger = makeLedger(seed++);
  if (only && !f.id.includes(only)) continue;
  const bytes = f.make(ledger);
  // Saved files all describe one person's year up to today, so a bank file and an app file can be tried together
  if (save) fs.writeFileSync(path.join(outDir, f.file), f.make(makeLedger(77, yearAgo)));
  const t0 = Date.now();
  try {
    const { read, check, app } = await readFile(f.file, bytes, f.password);
    await mark(f, ledger, read, Date.now() - t0, check);
    if (app !== (f.app ?? null)) { failed = true; console.log(`     taken for a ${app ?? 'bank'} statement`); }
  } catch (e) {
    failed = true; totals.tx += ledger.length;
    console.log(`${f.id.padEnd(24)} ${String(ledger.length).padStart(5)}  REFUSED: ${(e as Error).message.slice(0, 110)}`);
  }
}
console.log(`\nTotal ${totals.tx} transactions: read ${pct(totals.read, totals.tx)}%, extra ${totals.extra}, merchant ${pct(totals.merch, totals.merchOf)}%, category ${pct(totals.cat, totals.merchOf)}%, wrong app ${totals.wrongApp}`);
if (!only) failed = !(await importAll()) || failed;
console.log(failed ? '\nNOT PASSING' : '\nALL PASSING');
process.exit(failed ? 1 : 0);
