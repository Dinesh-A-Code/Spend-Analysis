import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { api } from '../../services/api.js';
import { useCloseOnBack } from '../../services/backButton.js';

/*
 * Profile panel: slides in from the left over the current screen (about 80%
 * of the width, at most 320px) with the rest of the screen dimmed. Shows the
 * user's details, account and connection shortcuts, profile editing and
 * log out. Opened from the avatar button at the top of each app screen.
 */

interface ProfilePanelContextValue {
  openProfile: () => void;
}

const ProfilePanelContext = createContext<ProfilePanelContextValue>({ openProfile: () => {} });

export const useProfilePanel = () => useContext(ProfilePanelContext);

const initialOf = (name?: string | null) => (name?.trim() ? name.trim().charAt(0).toUpperCase() : 'U');

/** +919876543210 → +91 98765 43210 */
export const formatMobile = (phone?: string | null) =>
  phone && /^\+91\d{10}$/.test(phone) ? `+91 ${phone.slice(3, 8)} ${phone.slice(8)}` : phone || '';

const rupees = (n?: number | null) => (n && n > 0 ? `₹${n.toLocaleString('en-IN')}` : '');

/** The round initial button that opens the panel. */
export const ProfileButton: React.FC<{ className?: string }> = ({ className }) => {
  const { user } = useAuth();
  const { openProfile } = useProfilePanel();
  return (
    <button
      type="button"
      onClick={openProfile}
      aria-label="Open profile"
      aria-haspopup="dialog"
      className={
        className ??
        'w-10 h-10 rounded-full bg-surface-container shadow-[0_2px_10px_rgba(17,17,19,0.07)] flex items-center justify-center font-semibold text-text-primary cursor-pointer active:scale-95 transition-transform'
      }
    >
      {initialOf(user?.name)}
    </button>
  );
};

export const ProfilePanelProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  // Content stays mounted until the slide-out finishes, so the panel never slides out empty
  const [isRendered, setIsRendered] = useState(false);
  const [view, setView] = useState<'main' | 'edit'>('main');
  const [notice, setNotice] = useState<string | null>(null);

  const openProfile = useCallback(() => {
    setView('main');
    setNotice(null);
    setIsRendered(true);
    setIsOpen(true);
  }, []);
  const close = useCallback(() => setIsOpen(false), []);

  // Back button / Escape: leave the edit form first, then close the panel
  const goBack = useCallback(() => (view === 'edit' ? setView('main') : setIsOpen(false)), [view]);
  useCloseOnBack(isOpen, goBack);

  // The confirmation after saving disappears on its own
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') goBack();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, goBack]);

  return (
    <ProfilePanelContext.Provider value={{ openProfile }}>
      {children}

      {/* Dimmed screen behind the panel; tapping it closes the panel */}
      <div
        aria-hidden="true"
        onClick={close}
        className={`fixed inset-0 z-[85] bg-black/30 transition-opacity duration-300 ${
          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Profile"
        aria-hidden={!isOpen}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && !isOpen) setIsRendered(false);
        }}
        className={`fixed top-0 left-0 bottom-0 z-[90] w-[80vw] max-w-[320px] bg-background rounded-r-[2rem] shadow-[8px_0_40px_rgba(17,17,19,0.18)] flex flex-col transition-[transform,visibility] duration-300 ease-out ${
          isOpen ? 'translate-x-0 visible' : '-translate-x-full invisible'
        }`}
      >
        {isRendered &&
          (view === 'edit' ? (
            <EditProfileView
              onBack={() => setView('main')}
              onSaved={() => {
                setNotice('Profile updated');
                setView('main');
              }}
            />
          ) : (
            <MainView notice={notice} onClose={close} onEdit={() => { setNotice(null); setView('edit'); }} />
          ))}
      </aside>
    </ProfilePanelContext.Provider>
  );
};

const PanelHeader: React.FC<{ title: string; icon: string; label: string; onClick: () => void; autoFocus?: boolean }> = ({
  title,
  icon,
  label,
  onClick,
  autoFocus,
}) => {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  return (
    <div className="flex items-center gap-3 px-5 pt-[max(env(safe-area-inset-top),1.25rem)] pb-3">
      {icon === 'arrow_back' && (
        <button ref={ref} type="button" onClick={onClick} aria-label={label} className="icon-btn w-10 h-10 cursor-pointer active:scale-95">
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{icon}</span>
        </button>
      )}
      <h2 className="flex-1 text-headline-md font-semibold text-text-primary">{title}</h2>
      {icon === 'close' && (
        <button ref={ref} type="button" onClick={onClick} aria-label={label} className="icon-btn w-10 h-10 cursor-pointer active:scale-95">
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{icon}</span>
        </button>
      )}
    </div>
  );
};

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

const MainView: React.FC<{ notice: string | null; onClose: () => void; onEdit: () => void }> = ({ notice, onClose, onEdit }) => {
  const { user, accounts, hasConnectedAccount, refreshAccounts, logout } = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  // Same operation as "Revoke consent" in Settings: future access stops,
  // stored data stays until the user deletes it.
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

  const go = (path: string) => {
    onClose();
    navigate(path);
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      onClose();
      navigate('/login');
    }
  };

  return (
    <>
      <PanelHeader title="Profile" icon="close" label="Close profile" onClick={onClose} autoFocus />

      <div className="flex-1 overflow-y-auto px-5 pb-4 space-y-4">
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
            <span className="text-metadata text-text-secondary">{accounts.length}</span>
          </div>
          {accounts.length === 0 ? (
            <p className="text-body-sm text-text-secondary py-1">No accounts connected yet.</p>
          ) : (
            <ul className="space-y-2">
              {accounts.map((acc) => {
                const active = acc.consent_granted === 1;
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
                      {active ? (
                        !confirming && (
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
                        )
                      ) : (
                        <span className="badge bg-surface-container-highest shrink-0">Disconnected</span>
                      )}
                    </div>

                    {confirming && (
                      <div role="alertdialog" aria-label={`Disconnect ${acc.institution_name}?`} className="mt-2 rounded-2xl bg-surface-container-high p-3 space-y-2">
                        <p className="text-body-sm text-text-primary">
                          Disconnect {acc.institution_name}? Spend Analysis will stop receiving its transactions. Data
                          already saved stays until you delete it in Settings.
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
          {!hasConnectedAccount && (
            <button
              type="button"
              onClick={() => go('/onboarding/connect-account')}
              className="mt-2 flex items-center gap-1 text-body-sm font-medium text-accent-insight-blue cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
              Connect account
            </button>
          )}
        </section>
      </div>

      {/* Log out */}
      <div className="px-5 pt-3 pb-[max(env(safe-area-inset-bottom),1.25rem)] border-t border-border-subtle">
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
      <PanelHeader title="Edit profile" icon="arrow_back" label="Back to profile" onClick={onBack} autoFocus />
      <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 flex flex-col min-h-0" noValidate>
        <div className="flex-1 overflow-y-auto px-5 pb-4 space-y-4">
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

        <div className="px-5 pt-3 pb-[max(env(safe-area-inset-bottom),1.25rem)] border-t border-border-subtle flex gap-3">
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
