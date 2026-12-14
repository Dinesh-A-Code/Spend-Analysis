import { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.js';
import { refreshAnchorDate } from '../../services/anchorDate.js';
import { alertsSupported, onNewAlert, syncAlerts } from '../../services/paymentAlerts.js';
import { requestRefresh } from '../../services/refresh.js';

/** Brings in new payments when the app opens, when it comes back to the front, and the moment one happens. */
export const PaymentAlertSync: React.FC = () => {
  const { user, refreshAccounts } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (userId === undefined || !alertsSupported()) return;
    let alive = true;
    const sync = async () => {
      try {
        const added = await syncAlerts(userId);
        if (added === 0 || !alive) return;
        await Promise.all([refreshAccounts(), refreshAnchorDate()]);
        requestRefresh();
      } catch {
        // Offline or the server is busy: the payments stay on the phone and are sent next time
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    void sync();
    document.addEventListener('visibilitychange', onVisible);
    const listener = onNewAlert(() => void sync());
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      void listener.then((l) => l.remove());
    };
  }, [userId, refreshAccounts]);

  return null;
};
