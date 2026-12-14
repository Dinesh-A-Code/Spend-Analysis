import React, { useEffect, useState } from 'react';
import { api } from '../../services/api.js';
import { useCloseOnBack } from '../../services/backButton.js';
import { Overlay } from '../common/Overlay.js';
import { todayIso } from '../../services/anchorDate.js';

const CATEGORIES = ['Food', 'Shopping', 'Transport', 'Bills', 'Entertainment', 'Investments', 'Subscriptions', 'Health', 'Education', 'Other'];

interface AddTransactionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called after the transaction is saved, with its date so the screen can jump to it. */
  onSaved: (date: string) => void;
}

/** Bottom sheet for adding a transaction by hand: cash, or a UPI payment that was missed. */
export const AddTransactionSheet: React.FC<AddTransactionSheetProps> = ({ isOpen, onClose, onSaved }) => {
  const [type, setType] = useState<'Debit' | 'Credit'>('Debit');
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useCloseOnBack(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      setType('Debit');
      setAmount('');
      setMerchant('');
      setCategory(null);
      setDate(todayIso());
      setNote('');
      setError(null);
      setSaving(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const value = Number(amount);
    if (!amount.trim() || !isFinite(value) || value <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (!merchant.trim()) {
      setError(type === 'Debit' ? 'Enter who you paid.' : 'Enter who paid you.');
      return;
    }
    if (!date || date > todayIso()) {
      setError('Pick today or an earlier date.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await api.addTransaction({
        date,
        amount: value,
        type,
        merchant: merchant.trim(),
        category: type === 'Debit' && category ? category : undefined,
        note: note.trim() || undefined,
      });
      onSaved(date);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Try again.');
      setSaving(false);
    }
  };

  const field =
    'w-full px-4 py-3 rounded-xl bg-surface-container border border-border-subtle text-text-primary placeholder:text-text-secondary text-body-sm focus:outline-none focus:border-accent-insight-blue transition-colors';

  return (
    <Overlay>
    <div className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-sm flex flex-col justify-end" onClick={onClose} role="dialog" aria-modal="true" aria-label="Add transaction">
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="anim-slide-up bg-surface-container-high w-full max-w-lg mx-auto rounded-t-3xl shadow-2xl border-t border-border-subtle p-6 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-headline-md font-semibold text-text-primary">Add transaction</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center text-text-secondary cursor-pointer">
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-surface-container mb-4" role="group" aria-label="Type">
          {(['Debit', 'Credit'] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={type === t}
              onClick={() => setType(t)}
              className={`py-2 rounded-full text-body-sm font-medium transition-colors cursor-pointer ${type === t ? 'bg-text-primary text-white' : 'text-text-secondary'}`}
            >
              {t === 'Debit' ? 'Expense' : 'Income'}
            </button>
          ))}
        </div>

        <label className="block text-label-bold text-text-secondary mb-1" htmlFor="tx-amount">Amount (₹)</label>
        <input id="tx-amount" className={`${field} text-[22px] font-semibold mb-3`} inputMode="decimal" placeholder="0" value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'))} autoFocus />

        <label className="block text-label-bold text-text-secondary mb-1" htmlFor="tx-merchant">{type === 'Debit' ? 'Paid to' : 'Received from'}</label>
        <input id="tx-merchant" className={`${field} mb-3`} placeholder={type === 'Debit' ? 'e.g. Local tea shop' : 'e.g. Salary'} maxLength={80} value={merchant} onChange={(e) => setMerchant(e.target.value)} />

        {type === 'Debit' && (
          <>
            <p className="text-label-bold text-text-secondary mb-1">Category <span className="font-normal">(optional, picked automatically if empty)</span></p>
            <div className="flex flex-wrap gap-2 mb-3">
              {CATEGORIES.map((c) => (
                <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(category === c ? null : c)}
                  className={`px-3 py-1.5 rounded-full text-body-sm border cursor-pointer ${category === c ? 'bg-text-primary text-white border-text-primary' : 'bg-surface-container text-text-secondary border-border-subtle'}`}>
                  {c}
                </button>
              ))}
            </div>
          </>
        )}

        <label className="block text-label-bold text-text-secondary mb-1" htmlFor="tx-date">Date</label>
        <input id="tx-date" type="date" className={`${field} mb-3`} value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />

        <label className="block text-label-bold text-text-secondary mb-1" htmlFor="tx-note">Note (optional)</label>
        <input id="tx-note" className={`${field} mb-4`} maxLength={150} value={note} onChange={(e) => setNote(e.target.value)} />

        {error && <p role="alert" className="text-body-sm text-red-600 mb-3">{error}</p>}

        <div className="sticky -bottom-6 -mx-6 px-6 pt-3 pb-6 bg-surface-container-high">
        <button type="submit" disabled={saving} className="w-full py-3.5 rounded-full bg-text-primary text-white font-semibold disabled:opacity-60 active:scale-[0.98] transition-transform cursor-pointer">
          {saving ? 'Saving…' : 'Save transaction'}
        </button>
        </div>
      </form>
    </div>
    </Overlay>
  );
};
