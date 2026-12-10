import React, { useEffect, useRef, useState } from 'react';
import { requestRefresh } from '../../services/refresh.js';
import { api } from '../../services/api.js';

/** A slim bar that appears when the phone has no internet, and offers a retry when it returns. */
export const ConnectionBanner: React.FC = () => {
  // Offline means the phone says so, or a request to our server just failed to connect
  const [deviceOnline, setDeviceOnline] = useState<boolean>(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [serverReachable, setServerReachable] = useState(true);
  const [justBack, setJustBack] = useState(false);
  const online = deviceOnline && serverReachable;
  const wasOffline = useRef(false);

  useEffect(() => {
    const onOffline = () => setDeviceOnline(false);
    const onOnline = () => setDeviceOnline(true);
    const onNetError = () => setServerReachable(false);
    const onNetOk = () => setServerReachable(true);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener('app:network-error', onNetError);
    window.addEventListener('app:network-ok', onNetOk);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('app:network-error', onNetError);
      window.removeEventListener('app:network-ok', onNetOk);
    };
  }, []);

  // When the connection comes back, say so briefly and reload what the screens are showing
  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      setJustBack(false);
      // Keep trying quietly: the first request that succeeds clears the banner
      const poll = window.setInterval(requestRefresh, 8000);
      return () => window.clearInterval(poll);
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    setJustBack(true);
    api.clearCache();
    requestRefresh();
    const t = window.setTimeout(() => setJustBack(false), 2500);
    return () => window.clearTimeout(t);
  }, [online]);

  if (online && !justBack) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-0 inset-x-0 z-[90] text-center text-[13px] font-medium py-1.5 pt-[calc(env(safe-area-inset-top)+6px)] ${
        online ? 'bg-emerald-600 text-white' : 'bg-text-primary text-white'
      }`}
    >
      {online ? 'Back online' : "You're offline. Reconnecting automatically…"}
    </div>
  );
};
