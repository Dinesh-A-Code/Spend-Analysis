import React, { useEffect, useRef, useState } from 'react';
import { api } from '../../services/api.js';
import { refreshAnchorDate } from '../../services/anchorDate.js';
import { requestRefresh } from '../../services/refresh.js';

const TRIGGER = 80; // px of pull needed to refresh
const MAX_PULL = 120;

/**
 * Pull down from the top of any screen to reload its data. It only starts when
 * the page is scrolled to the very top and the finger moves mostly downward, so
 * normal scrolling, horizontal swipes (the date picker) and open sheets are left alone.
 */
export const PullToRefresh: React.FC = () => {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const pulling = useRef(false);
  const pullRef = useRef(0);

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      // Ignore touches inside sheets/overlays and the horizontal date picker
      if (target?.closest('[role="dialog"], [data-no-pull], .fixed')) return;
      if (window.scrollY > 0 || refreshing) return;
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      pulling.current = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dx = e.touches[0].clientX - start.current.x;
      const dy = e.touches[0].clientY - start.current.y;
      if (!pulling.current) {
        if (dy > 12 && dy > Math.abs(dx) * 1.5 && window.scrollY <= 0) pulling.current = true;
        else if (dy < -4 || Math.abs(dx) > 16) start.current = null;
        else return;
      }
      const next = Math.min(MAX_PULL, dy * 0.5);
      pullRef.current = next;
      setPull(next);
    };
    const onEnd = async () => {
      const wasPulling = pulling.current;
      const amount = pullRef.current;
      start.current = null;
      pulling.current = false;
      pullRef.current = 0;
      if (!wasPulling) return;
      if (amount >= TRIGGER * 0.5) {
        setRefreshing(true);
        setPull(48);
        api.clearCache();
        void refreshAnchorDate();
        requestRefresh();
        await new Promise((r) => window.setTimeout(r, 900));
        setRefreshing(false);
      }
      setPull(0);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [refreshing]);

  if (pull <= 0 && !refreshing) return null;
  return (
    <div
      className="fixed inset-x-0 z-[80] flex justify-center pointer-events-none"
      style={{ top: `calc(env(safe-area-inset-top) + ${Math.max(0, pull - 28)}px)` }}
      aria-hidden="true"
    >
      <div className="w-9 h-9 rounded-full bg-white shadow-md border border-border-subtle flex items-center justify-center">
        <span
          className={`material-symbols-outlined text-[20px] text-text-primary ${refreshing ? 'animate-spin' : ''}`}
          style={refreshing ? undefined : { transform: `rotate(${(pull / MAX_PULL) * 270}deg)` }}
        >
          {refreshing ? 'progress_activity' : 'arrow_downward'}
        </span>
      </div>
    </div>
  );
};
