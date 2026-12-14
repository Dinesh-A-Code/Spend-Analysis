import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import {
  alertStatus, alertsSupported, dismissAlert, openAlertSettings, turnOffAlerts, turnOnAlerts, unreadAlerts,
  type AlertStatus, type RawAlert,
} from '../../services/paymentAlerts.js';

const Point: React.FC<{ icon: string; title: string; children: React.ReactNode }> = ({ icon, title, children }) => (
  <li className="flex items-start gap-3">
    <span className="material-symbols-outlined text-[20px] text-on-surface-variant mt-0.5" aria-hidden="true">{icon}</span>
    <span className="text-body-sm">
      <span className="block font-medium text-text-primary">{title}</span>
      <span className="block text-text-secondary">{children}</span>
    </span>
  </li>
);

/** Explains what payment alerts read before anything is allowed, and turns them on and off. */
export const PaymentAlertsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id;
  const [status, setStatus] = useState<AlertStatus | null>(null);
  const [unread, setUnread] = useState<RawAlert[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (userId === undefined) return;
    try {
      setStatus(await alertStatus(userId));
      setUnread(await unreadAlerts());
    } catch {
      setError("Couldn't check payment alerts. Please try again.");
    }
  }, [userId]);

  useEffect(() => {
    void load();
    // The user comes back here from Android's settings
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch {
      setError("That didn't work. Open Settings and search for \"notification access\".");
    }
    await load();
  };

  const on = status?.on === true && status.allowed;
  const waitingForAndroid = status?.on === true && !status.allowed;

  return (
    <div className="min-h-screen bg-background text-text-primary">
      <header className="flex items-center gap-3 px-margin-mobile pt-[max(env(safe-area-inset-top),1rem)] pb-4 max-w-xl mx-auto">
        <button type="button" onClick={() => navigate('/profile')} aria-label="Back to profile" className="icon-btn w-10 h-10 cursor-pointer active:scale-95">
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_back</span>
        </button>
        <h1 className="text-headline-lg font-semibold tracking-tight">Live payments</h1>
      </header>

      <main className="px-margin-mobile pb-10 max-w-xl mx-auto space-y-5">
        {!alertsSupported() ? (
          <p className="text-body-lg text-text-secondary">Live payments work in the Traceit Money app on Android.</p>
        ) : on ? (
          <section className="ui-card rounded-3xl p-5 space-y-1">
            <p className="flex items-center gap-2 text-body-lg font-semibold">
              <span className="material-symbols-outlined text-status-success" aria-hidden="true">check_circle</span>
              Live payments are on
            </p>
            <p className="text-body-sm text-text-secondary">
              When Google Pay, PhonePe or Paytm shows a payment notification, it's added to your spending.
            </p>
          </section>
        ) : (
          <p className="text-body-lg text-text-secondary">
            Traceit Money can add payments by itself, by reading the notifications that Google Pay, PhonePe and Paytm show on this phone.
          </p>
        )}

        {alertsSupported() && status && !on && (
          <>
            <ul className="space-y-4">
              <Point icon="notifications" title="What it reads">
                Payment notifications from Google Pay, PhonePe and Paytm. Android's permission covers every app's notifications, but Traceit Money ignores all the others.
              </Point>
              <Point icon="cloud_upload" title="What is sent to your account">
                The app used, the amount, who you paid or who paid you, the time, and the UPI reference if shown. The notification itself stays on this phone.
              </Point>
              <Point icon="lock" title="What it never reads">
                Your UPI PIN, OTPs, bank password or SMS inbox. It can't make payments.
              </Point>
              <Point icon="toggle_off" title="You can stop any time">
                Turn it off here. Payments already added stay until you delete them.
              </Point>
            </ul>
            {waitingForAndroid && (
              <p role="status" className="rounded-2xl bg-pastel-yellow px-4 py-3 text-body-sm">
                One step left: turn on Traceit Money in Android's notification access screen.
              </p>
            )}
            <button
              type="button"
              onClick={() => void run(async () => {
                if (userId === undefined) return;
                await turnOnAlerts(userId);
                if (!status.allowed) await openAlertSettings();
              })}
              className="btn-primary w-full py-3.5 text-body-lg cursor-pointer active:scale-[0.98] transition-transform"
            >
              {waitingForAndroid ? 'Open Android settings' : 'Agree and turn on'}
            </button>
            <button type="button" onClick={() => void run(async () => { await turnOffAlerts(); navigate('/profile'); })} className="w-full h-11 text-body-sm font-medium text-text-secondary cursor-pointer">
              Not now
            </button>
          </>
        )}

        {error && <p role="alert" className="text-body-sm text-status-error">{error}</p>}

        {on && (
          <>
            <p className="text-body-sm text-text-secondary">
              Some payments may not show a notification. Upload your statement now and then to fill in any that were missed; nothing is counted twice.
            </p>

            {unread.length > 0 && (
              <section aria-labelledby="unread-heading">
                <h2 id="unread-heading" className="text-body-lg font-semibold">Couldn't read these</h2>
                <p className="mt-1 text-body-sm text-text-secondary">They mention money but we couldn't tell if they are payments. If one is, add it in Transactions. They stay on this phone.</p>
                <ul className="mt-3 space-y-2">
                  {unread.map((a) => (
                    <li key={a.id} className="ui-card rounded-2xl p-4">
                      <p className="text-metadata text-text-secondary">
                        {a.app} · {new Date(a.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                      </p>
                      <p className="mt-1 text-body-sm font-medium break-words">{a.title}</p>
                      <p className="text-body-sm text-text-secondary break-words">{a.text}</p>
                      <button type="button" onClick={() => void run(() => dismissAlert(a.id))} className="mt-1 h-11 text-body-sm font-medium text-[#1D4ED8] cursor-pointer">
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <button type="button" onClick={() => void run(turnOffAlerts)} className="w-full py-3 rounded-full border border-outline-variant text-body-sm font-semibold cursor-pointer active:scale-[0.98] transition-transform">
              Turn off
            </button>
            <button type="button" onClick={() => void run(openAlertSettings)} className="w-full h-11 text-body-sm font-medium text-text-secondary cursor-pointer">
              Android notification access
            </button>
          </>
        )}
      </main>
    </div>
  );
};

export default PaymentAlertsPage;
