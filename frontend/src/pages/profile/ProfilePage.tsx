import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { api } from '../../services/api.js';
import { isConnectedBank } from '../../services/accounts.js';
import { alertStatus, alertsSupported } from '../../services/paymentAlerts.js';
import { useCloseOnBack } from '../../services/backButton.js';
import { Overlay } from '../../components/common/Overlay.js';

/*
 * Profile tab (last item of the bottom navigation). Holds everything about the
 * user and their data in one place: profile details and editing, the connected
 * bank and statement import, data and privacy, deleting financial data, and
 * log out.
 */

const initialOf = (name?: string | null) => (name?.trim() ? name.trim().charAt(0).toUpperCase() : 'U');

/** +919876543210 → +91 98765 43210 */
export const formatMobile = (phone?: string | null) =>
  phone && /^\+91\d{10}$/.test(phone) ? `+91 ${phone.slice(3, 8)} ${phone.slice(8)}` : phone || '';

const rupees = (n?: number | null) => (n && n > 0 ? `₹${n.toLocaleString('en-IN')}` : '');

/** Page title bar; with `onBack` it shows a back arrow (used by the edit form). */
const PageHeader: React.FC<{ title: string; onBack?: () => void }> = ({ title, onBack }) => (
  <header className="flex items-center gap-3 w-full px-margin-mobile py-4 max-w-xl mx-auto">
    {onBack && (
      <button type="button" onClick={onBack} aria-label="Back to profile" className="icon-btn w-10 h-10 cursor-pointer active:scale-95">
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_back</span>
      </button>
    )}
    <h1 className="text-headline-lg font-semibold tracking-tight text-text-primary">{title}</h1>
  </header>
);

const DetailRow: React.FC<{ label: string; value: string; placeholder: string }> = ({ label, value, placeholder }) => (
  <div className="flex items-baseline justify-between gap-3 py-2">
    <dt className="text-body-sm text-text-secondary shrink-0">{label}</dt>
    <dd className={`text-body-sm text-right break-all ${value ? 'text-text-primary font-medium' : 'text-text-metadata'}`}>
      {value || placeholder}
    </dd>
  </div>
);

const MenuRow: React.FC<{ icon: string; label: string; onClick: () => void }> = ({ icon, label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full flex items-center gap-3 px-4 py-3.5 text-left text-body-sm font-medium text-text-primary hover:bg-surface-container-high cursor-pointer"
  >
    <span className="material-symbols-outlined text-[20px] text-on-surface-variant" aria-hidden="true">{icon}</span>
    <span className="flex-1">{label}</span>
    <span className="material-symbols-outlined text-[18px] text-text-metadata" aria-hidden="true">chevron_right</span>
  </button>
);

const MainView: React.FC<{ notice: string | null; onEdit: () => void }> = ({ notice, onEdit }) => {
  const { user, accounts, refreshAccounts, logout } = useAuth();
  // Only the bank connected right now is listed (one bank at most); an uploaded statement is not a bank
  const connectedAccounts = accounts.filter(isConnectedBank);
  const hasStatement = accounts.some((acc) => acc.provider_id === 'statement');
  const navigate = useNavigate();
  const [liveOn, setLiveOn] = useState(false);
  const userId = user?.id;
  useEffect(() => {
    if (userId === undefined) return;
    alertStatus(userId).then((s) => setLiveOn(s.on && s.allowed)).catch(() => undefined);
  }, [userId]);
  const [loggingOut, setLoggingOut] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Future access stops, stored data stays until the user deletes it below.
  const deleteFinancialData = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteFinancialData();
      // Refresh the shared account list too, or Home keeps showing the old data
      await refreshAccounts();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Could not delete your financial data.');
    } finally {
      setDeleting(false);
    }
  };
  const disconnect = async (accountId: number) => {
    setBusyId(accountId);
    setConnectionError(null);
    try {
      await api.revokeConsent(accountId);
      await refreshAccounts();
      setConfirmId(null);
    } catch (err) {
      setConnectionError(err instanceof Error ? err.message : 'Could not disconnect the account.');
    } finally {
      setBusyId(null);
    }
  };

  const go = (path: string) => navigate(path);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      navigate('/login');
    }
  };

  return (
    <>
      <PageHeader title="Profile" />

      <div className="px-margin-mobile pb-6 space-y-4 max-w-xl mx-auto w-full">
        {/* Who is signed in */}
        <div className="flex items-center gap-3">
          <span className="w-14 h-14 rounded-full bg-text-primary text-white flex items-center justify-center text-xl font-semibold shrink-0" aria-hidden="true">
            {initialOf(user?.name)}
          </span>
          <p className="min-w-0 text-body-lg font-semibold text-text-primary truncate">{user?.name}</p>
        </div>

        {notice && (
          <p role="status" className="badge bg-pastel-green">
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check</span>
            {notice}
          </p>
        )}

        {/* Profile details */}
        <section className="ui-card rounded-3xl p-4" aria-labelledby="profile-details-heading">
          <h3 id="profile-details-heading" className="text-body-sm font-semibold text-text-primary mb-1">
            Profile details
          </h3>
          <dl className="divide-y divide-border-subtle">
            <DetailRow label="Name" value={user?.name ?? ''} placeholder="Not added" />
            <DetailRow label="Mobile" value={formatMobile(user?.phone)} placeholder="Not added" />
            <DetailRow label="Email" value={user?.email ?? ''} placeholder="Not added" />
            <DetailRow label="Monthly income" value={rupees(user?.monthly_income)} placeholder="Not set" />
            <DetailRow label="Savings target" value={rupees(user?.savings_target)} placeholder="Not set" />
          </dl>
        </section>

        {/* Account */}
        <div className="ui-card rounded-3xl overflow-hidden">
          <MenuRow icon="edit" label="Edit profile" onClick={onEdit} />
        </div>

        {/* Financial connections */}
        <section className="ui-card rounded-3xl p-4" aria-labelledby="connections-heading">
          <div className="flex items-center justify-between mb-2">
            <h3 id="connections-heading" className="text-body-sm font-semibold text-text-primary">
              Financial connections
            </h3>
          </div>
          {connectedAccounts.length > 0 && (
            <ul className="space-y-2">
              {connectedAccounts.map((acc) => {
                const confirming = confirmId === acc.id;
                return (
                  <li key={acc.id} className="py-1">
                    <div className="flex items-center gap-3">
                      <span className="w-9 h-9 rounded-full bg-pastel-blue flex items-center justify-center shrink-0" aria-hidden="true">
                        <span className="material-symbols-outlined text-[18px] text-[#1D4ED8]">account_balance</span>
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-body-sm font-medium text-text-primary truncate" title={acc.institution_name}>{acc.institution_name}</span>
                        <span className="block text-metadata text-text-secondary whitespace-nowrap">
                          {acc.account_type} · ••{acc.account_number_masked.slice(-4)}
                        </span>
                      </span>
                      {!confirming && (
                          <button
                            type="button"
                            onClick={() => {
                              setConnectionError(null);
                              setConfirmId(acc.id);
                            }}
                            aria-label={`Disconnect ${acc.institution_name}`}
                            className="shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium bg-pastel-red text-[#B42318] cursor-pointer active:scale-95"
                          >
                            Disconnect
                          </button>
                      )}
                    </div>

                    {confirming && (
                      <div role="alertdialog" aria-label={`Disconnect ${acc.institution_name}?`} className="mt-2 rounded-2xl bg-surface-container-high p-3 space-y-2">
                        <p className="text-body-sm text-text-primary">
                          Disconnect {acc.institution_name}? Traceit Money will stop receiving its transactions. Data
                          already saved stays until you delete it under Data &amp; privacy.
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmId(null)}
                            disabled={busyId === acc.id}
                            className="flex-1 py-2 rounded-full bg-surface-container text-body-sm font-medium text-text-primary cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void disconnect(acc.id)}
                            disabled={busyId === acc.id}
                            className="flex-1 py-2 rounded-full bg-status-error text-white text-body-sm font-medium cursor-pointer disabled:opacity-60"
                          >
                            {busyId === acc.id ? 'Disconnecting…' : 'Disconnect'}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {connectionError && (
            <p role="alert" className="mt-2 text-body-sm text-status-error">
              {connectionError}
            </p>
          )}
          {/* Only one bank can be connected: the button appears only when none is */}
          {connectedAccounts.length === 0 && (
            <button
              type="button"
              onClick={() => go('/onboarding/connect-account')}
              className="w-full flex items-center justify-center gap-1.5 py-3 rounded-full bg-pastel-blue text-[#1D4ED8] text-body-sm font-semibold cursor-pointer active:scale-[0.98] transition-transform"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
              Connect a bank account
            </button>
          )}

          {alertsSupported() && (
            <button
              type="button"
              onClick={() => go('/payment-alerts')}
              className="mt-3 w-full flex items-center gap-3 rounded-2xl bg-surface-container-high px-3 py-3 text-left cursor-pointer active:scale-[0.98] transition-transform"
            >
              <span className="w-9 h-9 rounded-full bg-pastel-green flex items-center justify-center shrink-0" aria-hidden="true">
                <span className="material-symbols-outlined text-[18px] text-[#166534]">bolt</span>
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-body-sm font-medium text-text-primary">Live payments</span>
                <span className="block text-metadata text-text-secondary">
                  {liveOn ? 'On: UPI payments are added as they happen' : 'Add UPI payments as they happen'}
                </span>
              </span>
              <span className="material-symbols-outlined text-[18px] text-text-metadata" aria-hidden="true">chevron_right</span>
            </button>
          )}

          {/* Statement import sits right below the bank */}
          <button
            type="button"
            onClick={() => go('/import-statement')}
            className="mt-3 w-full flex items-center gap-3 rounded-2xl bg-surface-container-high px-3 py-3 text-left cursor-pointer active:scale-[0.98] transition-transform"
          >
            <span className="w-9 h-9 rounded-full bg-pastel-blue flex items-center justify-center shrink-0" aria-hidden="true">
              <span className="material-symbols-outlined text-[18px] text-[#1D4ED8]">upload_file</span>
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-body-sm font-medium text-text-primary">Import bank statement</span>
              <span className="block text-metadata text-text-secondary">
                {hasStatement ? 'Add another bank or UPI app statement' : 'Upload a bank or UPI app statement'}
              </span>
            </span>
            <span className="material-symbols-outlined text-[18px] text-text-metadata" aria-hidden="true">chevron_right</span>
          </button>
        </section>

        {/* Data & privacy */}
        <section className="ui-card rounded-3xl overflow-hidden" aria-labelledby="privacy-heading">
          <h3 id="privacy-heading" className="px-4 pt-4 pb-1 text-body-sm font-semibold text-text-primary">
            Data &amp; privacy
          </h3>
          <MenuRow icon="receipt_long" label="View all transactions" onClick={() => go('/transactions')} />
          <MenuRow icon="policy" label="Privacy policy" onClick={() => go('/privacy')} />
          <MenuRow icon="description" label="Terms of service" onClick={() => go('/terms')} />
        </section>

        {/* Danger zone */}
        <section className="ui-card rounded-3xl p-4" aria-labelledby="danger-heading">
          <h3 id="danger-heading" className="text-body-sm font-semibold text-status-error">Delete financial data</h3>
          <p className="mt-1 text-metadata text-text-secondary leading-relaxed">
            Removes your transactions, budgets, insights and connected accounts from Traceit Money. Your login stays, and your real bank records are not touched.
          </p>
          <button
            type="button"
            onClick={() => { setDeleteError(null); setConfirmDelete(true); }}
            className="mt-3 w-full flex items-center justify-center gap-1.5 py-2.5 rounded-full border border-status-error text-status-error text-body-sm font-semibold cursor-pointer active:scale-[0.98] transition-transform"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete_forever</span>
            Delete financial data
          </button>
        </section>
      </div>

      {/* Log out */}
      <div className="px-margin-mobile max-w-xl mx-auto w-full">
        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={loggingOut}
          className="btn-primary w-full py-3.5 text-body-lg cursor-pointer active:scale-[0.98] transition-transform disabled:opacity-60"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">logout</span>
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      </div>

      {/* Delete confirmation: covers the panel, so nothing is deleted by one stray tap */}
      {confirmDelete && (
        <Overlay>
        <div className="fixed inset-0 z-[80] bg-black/40 flex items-end justify-center" onClick={() => !deleting && setConfirmDelete(false)}>
          <div role="alertdialog" aria-label="Delete all financial data?" onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-background rounded-t-3xl p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] space-y-3">
            <h3 className="text-body-lg font-semibold text-text-primary">Delete all financial data?</h3>
            <p className="text-body-sm text-text-secondary leading-relaxed">
              This permanently deletes your stored transactions, budgets, insights and connected accounts. It can't be undone.
            </p>
            {deleteError && <p role="alert" className="text-body-sm text-status-error">{deleteError}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-full bg-surface-container text-body-sm font-medium text-text-primary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void deleteFinancialData()}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-full bg-status-error text-white text-body-sm font-medium cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Deleting…' : 'Delete everything'}
              </button>
            </div>
          </div>
        </div>
        </Overlay>
      )}
    </>
  );
};

const inputClass =
  'w-full bg-surface-container border border-border-subtle rounded-2xl px-4 py-3 text-body-lg text-text-primary placeholder:text-text-metadata outline-none focus:ring-2 focus:ring-text-primary';

const Field: React.FC<{ id: string; label: string; hint?: string; children: React.ReactNode }> = ({ id, label, hint, children }) => (
  <div className="space-y-1.5">
    <label htmlFor={id} className="block text-body-sm font-medium text-text-primary">
      {label}
    </label>
    {children}
    {hint && <p className="text-metadata text-text-secondary">{hint}</p>}
  </div>
);

const EditProfileView: React.FC<{ onBack: () => void; onSaved: () => void }> = ({ onBack, onSaved }) => {
  const { user, updateProfile } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [mobile, setMobile] = useState(user?.phone?.replace(/^\+91/, '') ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [password, setPassword] = useState('');
  const [income, setIncome] = useState(user?.monthly_income ? String(user.monthly_income) : '');
  const [savings, setSavings] = useState(user?.savings_target ? String(user.savings_target) : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const emailChanged = email.trim().toLowerCase() !== (user?.email ?? '').toLowerCase();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const digits = mobile.replace(/\D/g, '');
    if (!name.trim()) return setError('Name is required.');
    if (digits && !/^[6-9]\d{9}$/.test(digits)) return setError('Please enter a valid 10-digit mobile number.');
    if (emailChanged && !password) return setError('Enter your current password to change your email.');

    // Send only what changed
    const changes: Parameters<typeof updateProfile>[0] = {};
    if (name.trim() !== user?.name) changes.name = name.trim();
    const currentDigits = user?.phone?.replace(/^\+91/, '') ?? '';
    if (digits !== currentDigits) changes.phone = digits;
    if (emailChanged) {
      changes.email = email.trim();
      changes.current_password = password;
    }
    const incomeNum = income.trim() === '' ? 0 : Number(income);
    const savingsNum = savings.trim() === '' ? 0 : Number(savings);
    if (incomeNum !== (user?.monthly_income ?? 0)) changes.monthly_income = incomeNum;
    if (savingsNum !== (user?.savings_target ?? 0)) changes.savings_target = savingsNum;

    if (Object.keys(changes).length === 0) return onBack();

    setSaving(true);
    try {
      await updateProfile(changes);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profile update failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Edit profile" onBack={onBack} />
      <form onSubmit={(e) => void handleSubmit(e)} className="px-margin-mobile max-w-xl mx-auto w-full" noValidate>
        <div className="space-y-4 pb-4">
          <Field id="profile-name" label="Full name">
            <input id="profile-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" required />
          </Field>

          <Field id="profile-mobile" label="Mobile number">
            <div className="flex items-center bg-surface-container border border-border-subtle rounded-2xl focus-within:ring-2 focus-within:ring-text-primary">
              <span className="pl-4 pr-1 text-body-lg text-text-secondary" aria-hidden="true">+91</span>
              <input
                id="profile-mobile"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="98765 43210"
                maxLength={14}
                className="flex-1 min-w-0 bg-transparent pr-4 py-3 text-body-lg text-text-primary placeholder:text-text-metadata outline-none"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
              />
            </div>
          </Field>

          <Field id="profile-email" label="Email" hint="You log in with this email.">
            <input id="profile-email" type="email" inputMode="email" autoComplete="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>

          {emailChanged && (
            <Field id="profile-password" label="Current password" hint="Needed to change your email.">
              <input id="profile-password" type="password" autoComplete="current-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          )}

          <Field id="profile-income" label="Monthly income">
            <input id="profile-income" type="text" inputMode="decimal" placeholder="₹ 0" className={inputClass} value={income} onChange={(e) => setIncome(e.target.value.replace(/[^\d.]/g, ''))} />
          </Field>

          <Field id="profile-savings" label="Savings target">
            <input id="profile-savings" type="text" inputMode="decimal" placeholder="₹ 0" className={inputClass} value={savings} onChange={(e) => setSavings(e.target.value.replace(/[^\d.]/g, ''))} />
          </Field>

          {error && (
            <p role="alert" className="text-body-sm text-status-error">
              {error}
            </p>
          )}
        </div>

        <div className="pt-3 flex gap-3">
          <button type="button" onClick={onBack} className="flex-1 py-3.5 rounded-full bg-surface-container-highest text-text-primary text-body-lg font-medium cursor-pointer">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="flex-1 btn-primary py-3.5 text-body-lg cursor-pointer disabled:opacity-60">
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </>
  );
};


export const ProfilePage: React.FC = () => {
  const [view, setView] = useState<'main' | 'edit'>('main');
  const [notice, setNotice] = useState<string | null>(null);

  // The back button leaves the edit form first
  useCloseOnBack(view === 'edit', () => setView('main'));

  // The confirmation after saving disappears on its own
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <div className="flex flex-col flex-1 w-full antialiased anim-fade">
      {view === 'edit' ? (
        <EditProfileView
          onBack={() => setView('main')}
          onSaved={() => {
            setNotice('Profile updated');
            setView('main');
          }}
        />
      ) : (
        <MainView notice={notice} onEdit={() => { setNotice(null); setView('edit'); }} />
      )}
    </div>
  );
};

export default ProfilePage;
