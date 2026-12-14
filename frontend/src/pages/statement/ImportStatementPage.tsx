import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { api } from '../../services/api.js';
import { refreshAnchorDate } from '../../services/anchorDate.js';
import {
  parseStatementFile,
  PasswordRequiredError,
  StatementError,
  type ParsedStatement,
} from '../../services/statementParser.js';
import { Amount } from '../../components/common/Amount.js';
import { SpendingByApp } from '../../components/dashboard/SpendingByApp.js';
import { CATEGORY_COLORS } from '../../components/dashboard/categoryColors.js';
import type { StatementSummary } from '../../types/index.js';

type Step =
  | { kind: 'pick' }
  | { kind: 'password'; file: File; wrong: boolean }
  | { kind: 'working'; label: string; progress?: number }
  | {
      kind: 'done';
      summary: StatementSummary;
      added: number;
      duplicates: number;
      appsMatched: number;
      planCreated: boolean;
      app: ParsedStatement['app'];
      check: ParsedStatement['check'];
    };

const ACCEPT =
  '.csv,.txt,.xls,.xlsx,.pdf,text/csv,text/plain,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Says whether the reading agrees with the bank's own running balance, so a missed row is never hidden. */
const StatementCheck: React.FC<{ check: ParsedStatement['check'] }> = ({ check }) => {
  const missed = check.compared - check.matched;
  if (check.compared === 0) return null;
  if (missed === 0) {
    return (
      <p className="mt-3 flex items-center gap-2 text-body-sm text-status-success">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">verified</span>
        Matches the totals in your statement
      </p>
    );
  }
  return (
    <p role="alert" className="mt-3 rounded-2xl bg-pastel-yellow px-4 py-3 text-body-sm text-text-primary">
      The amounts don't add up in {missed === 1 ? 'one place' : `${missed.toLocaleString('en-IN')} places`}, so some transactions may be missing. Try the Excel or CSV version of this statement.
    </p>
  );
};

/** Upload a bank or UPI app statement (PDF, Excel or CSV) to see which app the money left from and where it went. */
export const ImportStatementPage: React.FC = () => {
  const navigate = useNavigate();
  const { hasConnectedAccount, refreshAccounts } = useAuth();
  const [step, setStep] = useState<Step>({ kind: 'pick' });
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // First time (nothing connected yet) the way out is "start from scratch"; later it is simply "back"
  const firstTime = !hasConnectedAccount;
  const leave = () => (firstTime ? navigate('/dashboard', { replace: true }) : navigate(-1));

  const run = async (file: File, pdfPassword?: string) => {
    setError('');
    setStep({ kind: 'working', label: 'Reading your statement…' });
    let statement: ParsedStatement;
    try {
      statement = await parseStatementFile(file, pdfPassword);
    } catch (e) {
      if (e instanceof PasswordRequiredError) {
        setPassword('');
        setStep({ kind: 'password', file, wrong: e.incorrect });
        return;
      }
      setError(e instanceof StatementError ? e.message : "We couldn't read that file. Please try another statement.");
      setStep({ kind: 'pick' });
      return;
    }

    const rows = statement.transactions;
    try {
      setStep({ kind: 'working', label: `Sorting ${rows.length.toLocaleString('en-IN')} transactions…`, progress: 0 });
      const result = await api.importStatement(rows, statement.app, (done, total) =>
        setStep({ kind: 'working', label: `Sorting ${total.toLocaleString('en-IN')} transactions…`, progress: done / total })
      );
      const [{ summary }, { planCreated }] = await Promise.all([
        api.getStatementSummary(),
        api.finishImport().catch(() => ({ planCreated: false })), // the import itself has already succeeded
      ]);
      await Promise.all([refreshAccounts(), refreshAnchorDate()]); // Home then opens on the latest day in the statement
      if (!summary) throw new Error('Nothing could be imported from this statement.');
      setStep({
        kind: 'done',
        summary,
        added: result.insertedCount,
        duplicates: result.skippedDuplicates,
        appsMatched: result.appsMatched,
        planCreated,
        app: statement.app,
        check: statement.check,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong while importing. Please try again.');
      setStep({ kind: 'pick' });
    }
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // lets the same file be chosen again after an error
    if (file) void run(file);
  };

  return (
    <div className="min-h-screen min-h-[100dvh] bg-background text-text-primary flex flex-col pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <header className="h-14 px-3 flex items-center">
        {step.kind !== 'done' && !firstTime && (
          <button type="button" aria-label="Back" onClick={leave} className="icon-btn w-11 h-11 cursor-pointer">
            <span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>
          </button>
        )}
      </header>

      <main className="flex-1 px-margin-mobile w-full max-w-[520px] mx-auto flex flex-col">
        {step.kind === 'pick' && (
          <>
            <h1 className="text-headline-lg font-semibold tracking-tight">See where your money went</h1>
            <p className="mt-2 text-body-lg text-text-secondary">
              Upload your statement to see how much you spent through each UPI app, and who it went to.
            </p>

            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="mt-7 w-full rounded-3xl border-2 border-dashed border-outline-variant bg-surface-container hover:bg-surface-container-low active:scale-[0.99] transition px-6 py-10 flex flex-col items-center gap-3 cursor-pointer"
            >
              <span className="w-14 h-14 rounded-2xl bg-primary text-on-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[28px]" aria-hidden="true">upload_file</span>
              </span>
              <span className="text-body-lg font-medium">Choose your statement</span>
              <span className="text-body-sm text-text-secondary">PDF, Excel or CSV · up to 15 MB</span>
            </button>
            <input ref={inputRef} type="file" accept={ACCEPT} onChange={onFile} className="hidden" />

            {error && (
              <p role="alert" className="mt-4 rounded-2xl bg-pastel-red/70 px-4 py-3 text-body-sm text-status-error">{error}</p>
            )}

            <div className="mt-6">
              <h2 className="text-body-lg font-semibold">What to upload</h2>
              <ul className="mt-2 space-y-3 text-body-sm">
                <li>
                  <p className="font-medium text-text-primary">Bank statement</p>
                  <p className="text-text-secondary">Everything you spent. Download it from your bank's app or net banking.</p>
                </li>
                <li>
                  <p className="font-medium text-text-primary">Google Pay, PhonePe or Paytm statement</p>
                  <p className="text-text-secondary">
                    Shows exactly which app you paid with. Banks often leave that out. Upload both and each payment is still counted once.
                  </p>
                </li>
              </ul>
            </div>

            <div className="mt-6 flex items-start gap-3 rounded-2xl bg-surface-container-high px-4 py-3">
              <span className="material-symbols-outlined text-status-success text-[22px] mt-0.5" aria-hidden="true">lock</span>
              <p className="text-body-sm text-text-secondary leading-relaxed">
                Your file is read on this phone. Only the dates, descriptions and amounts are sent to build your analysis. The file and any PDF password stay with you.
              </p>
            </div>

          </>
        )}

        {step.kind === 'password' && (
          <form
            className="flex flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              if (password) void run(step.file, password);
            }}
          >
            <h1 className="text-headline-lg font-semibold tracking-tight">This PDF is locked</h1>
            <p className="mt-2 text-body-lg text-text-secondary">
              This is the password for the file, not your bank login or UPI PIN. It's used only on this phone to open the statement.
            </p>
            <input
              type="password"
              autoFocus
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="PDF password"
              aria-label="PDF password"
              className="mt-6 h-14 w-full rounded-2xl border border-outline-variant bg-surface-container px-4 text-body-lg focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {step.wrong && <p role="alert" className="mt-2 text-body-sm text-status-error">That password didn't work. Please try again.</p>}
            <div className="mt-4 rounded-2xl bg-surface-container-high px-4 py-3 text-body-sm">
              <p className="font-medium text-text-primary">SBI account statement sent by email</p>
              <p className="mt-0.5 text-text-secondary">
                Usually the last 5 digits of your registered mobile number, then your date of birth as DDMMYY. For a mobile ending in 43210 and a birth date of 9 May 2001, that's 43210090501.
              </p>
              <p className="mt-3 font-medium text-text-primary">Any other statement, or if that doesn't work</p>
              <p className="mt-0.5 text-text-secondary">The email or app you got the statement from tells you its password.</p>
            </div>
            <button type="submit" disabled={!password} className="mt-5 w-full h-[54px] btn-primary text-body-lg disabled:opacity-40 cursor-pointer">
              Unlock and continue
            </button>
            <button type="button" onClick={() => setStep({ kind: 'pick' })} className="mt-3 h-11 text-body-sm font-medium text-text-secondary cursor-pointer">
              Choose a different file
            </button>
          </form>
        )}

        {step.kind === 'working' && (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-5" role="status" aria-live="polite">
            <div className="stmt-spinner" aria-hidden="true" />
            <p className="text-body-lg font-medium">{step.label}</p>
            {step.progress !== undefined && (
              <div className="w-48 h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                <div className="h-full bg-primary rounded-full transition-all duration-300" style={{ width: `${Math.max(6, step.progress * 100)}%` }} />
              </div>
            )}
          </div>
        )}

        {step.kind === 'done' && (
          <div className="auth-rise flex flex-col">
            <span className="w-12 h-12 rounded-2xl bg-pastel-green flex items-center justify-center">
              <span className="material-symbols-outlined text-status-success icon-filled" aria-hidden="true">check_circle</span>
            </span>
            <h1 className="mt-4 text-headline-lg font-semibold tracking-tight">Your statement is ready</h1>
            <p className="mt-1 text-body-sm text-text-secondary">
              {step.added.toLocaleString('en-IN')} new transactions · {fmtDate(step.summary.startDate)} – {fmtDate(step.summary.endDate)}
              {step.duplicates > 0 && ` · ${step.duplicates.toLocaleString('en-IN')} already added`}
            </p>
            {step.app && step.appsMatched > 0 && (
              <p className="mt-1 text-body-sm text-text-secondary">
                {step.appsMatched.toLocaleString('en-IN')} payments from your bank statement are now marked as {step.app}.
              </p>
            )}
            <StatementCheck check={step.check} />
            {step.planCreated && (
              <p className="mt-3 text-body-sm text-text-secondary">
                We set your monthly plan to what you usually spend. Lower it in Budget to start saving.
              </p>
            )}

            <div className="mt-6 ui-card p-5">
              <p className="text-metadata text-text-secondary">Total spent</p>
              <p className="text-[32px] leading-10 font-semibold tracking-tight"><Amount value={step.summary.totalSpent} /></p>
              {step.summary.sources && step.summary.sources.length > 0 && (
                <>
                  <h2 className="mt-4 mb-1 text-body-sm font-semibold">By UPI app</h2>
                  <SpendingByApp sources={step.summary.sources} />
                </>
              )}
              <h2 className="mt-4 text-body-sm font-semibold">By category</h2>
              <div className="mt-3 space-y-3">
                {step.summary.categories.slice(0, 5).map((c) => (
                  <div key={c.category}>
                    <div className="flex justify-between text-body-sm">
                      <span className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ background: CATEGORY_COLORS[c.category] ?? '#8E9192' }} aria-hidden="true" />
                        {c.category}
                      </span>
                      <span className="text-text-secondary tabular-nums">₹{Math.round(c.amount).toLocaleString('en-IN')} · {c.percent}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(c.percent, 2)}%`, background: CATEGORY_COLORS[c.category] ?? '#8E9192' }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate('/dashboard', { replace: true })}
              className="mt-6 w-full h-[54px] btn-primary text-body-lg font-semibold cursor-pointer"
            >
              See it on Home
            </button>
            <button
              type="button"
              onClick={() => setStep({ kind: 'pick' })}
              className="mt-3 h-11 text-body-sm font-medium text-text-secondary cursor-pointer"
            >
              {step.app ? 'Add another statement' : 'Add your UPI app statement'}
            </button>
          </div>
        )}
      </main>

      {step.kind === 'pick' && firstTime && (
        <footer className="px-margin-mobile w-full max-w-[520px] mx-auto pt-4">
          <button
            type="button"
            onClick={leave}
            className="w-full h-[54px] rounded-full border border-outline-variant text-body-lg font-medium hover:bg-surface-container-high active:scale-[0.98] transition cursor-pointer"
          >
            Skip, start from scratch
          </button>
        </footer>
      )}
    </div>
  );
};

export default ImportStatementPage;
