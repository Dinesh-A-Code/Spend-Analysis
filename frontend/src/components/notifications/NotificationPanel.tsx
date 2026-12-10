import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useCloseOnBack } from '../../services/backButton.js';
import type { AIInsight } from '../../types/index.js';

/*
 * Notification panel: slides in from the right over the current screen and
 * covers 80% of its width, with the rest dimmed. Notifications are the app's
 * insights (alerts, patterns and tips) that have not been dismissed. Opened
 * from the bell at the top of each app screen.
 */

interface NotificationContextValue {
  openNotifications: () => void;
  count: number;
}

const NotificationContext = createContext<NotificationContextValue>({ openNotifications: () => {}, count: 0 });

export const useNotifications = () => useContext(NotificationContext);

const TYPE_STYLE: Record<AIInsight['insight_type'], { icon: string; chip: string; label: string }> = {
  Alert: { icon: 'warning', chip: 'bg-pastel-red text-[#B42318]', label: 'Alert' },
  Pattern: { icon: 'insights', chip: 'bg-pastel-blue text-[#1D4ED8]', label: 'Pattern' },
  Recommendation: { icon: 'lightbulb', chip: 'bg-pastel-green text-[#15803D]', label: 'Tip' },
};

/** "5 min ago", "3 h ago", "Yesterday", or the date. */
function timeAgo(iso: string): string {
  const then = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z').getTime();
  if (isNaN(then)) return '';
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(then).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const NotificationPanelProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  // Content stays mounted until the slide-out finishes, so the panel never slides out empty
  const [isRendered, setIsRendered] = useState(false);
  const [items, setItems] = useState<AIInsight[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.getInsights();
      setItems(res.insights.filter((i) => !i.is_dismissed));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoaded(true);
    }
  }, []);

  // Load once so the bell can show how many there are
  useEffect(() => {
    void load();
  }, [load]);

  const openNotifications = useCallback(() => {
    setIsRendered(true);
    setIsOpen(true);
    void load();
  }, [load]);
  const close = useCallback(() => setIsOpen(false), []);
  useCloseOnBack(isOpen, close);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, close]);

  const dismiss = async (id: number) => {
    const before = items;
    setItems((prev) => prev.filter((i) => i.id !== id)); // disappears right away
    try {
      await api.dismissInsight(id);
    } catch {
      setItems(before); // put it back if the server said no
    }
  };

  return (
    <NotificationContext.Provider value={{ openNotifications, count: items.length }}>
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
        aria-label="Notifications"
        aria-hidden={!isOpen}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && !isOpen) setIsRendered(false);
        }}
        className={`fixed top-0 right-0 bottom-0 z-[90] w-[80vw] max-w-[520px] bg-background rounded-l-[2rem] shadow-[-8px_0_40px_rgba(17,17,19,0.18)] flex flex-col transition-[transform,visibility] duration-300 ease-out ${
          isOpen ? 'translate-x-0 visible' : 'translate-x-full invisible'
        }`}
      >
        {isRendered && (
          <>
            <div className="flex items-center gap-3 px-5 pt-[max(env(safe-area-inset-top),1.25rem)] pb-3">
              <h2 className="flex-1 text-headline-md font-semibold text-text-primary">Notifications</h2>
              <button type="button" onClick={close} aria-label="Close notifications" autoFocus className="icon-btn w-10 h-10 cursor-pointer active:scale-95">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 pb-4 space-y-3">
              {!loaded && (
                <>
                  {[0, 1, 2].map((n) => (
                    <div key={n} className="skeleton h-24 rounded-3xl" />
                  ))}
                </>
              )}

              {loaded && failed && items.length === 0 && (
                <p role="alert" className="text-body-sm text-status-error">We couldn't load your notifications. Please try again.</p>
              )}

              {loaded && !failed && items.length === 0 && (
                <div className="flex flex-col items-center text-center gap-2 pt-16 anim-rise">
                  <span className="w-14 h-14 rounded-2xl bg-pastel-green flex items-center justify-center">
                    <span className="material-symbols-outlined text-[28px] text-[#15803D]" aria-hidden="true">notifications_off</span>
                  </span>
                  <p className="text-body-lg font-medium text-text-primary">You're all caught up</p>
                  <p className="text-body-sm text-text-secondary max-w-[220px]">New alerts and spending tips will show up here.</p>
                </div>
              )}

              {items.map((n, i) => {
                const style = TYPE_STYLE[n.insight_type] ?? TYPE_STYLE.Pattern;
                return (
                  <article key={n.id} className="ui-card rounded-3xl p-4 anim-rise" style={{ ['--i' as string]: i }}>
                    <div className="flex items-start gap-3">
                      <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${style.chip}`} aria-hidden="true">
                        <span className="material-symbols-outlined text-[18px] icon-filled">{style.icon}</span>
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-metadata font-semibold text-text-primary">{style.label}</span>
                          {n.category && n.category !== 'General' && (
                            <span className="text-metadata text-text-secondary">· {n.category}</span>
                          )}
                          <span className="text-metadata text-text-metadata ml-auto">{timeAgo(n.generated_at)}</span>
                        </div>
                        <p className="mt-1 text-body-sm text-text-secondary leading-snug">{n.insight_text}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void dismiss(n.id)}
                        className="text-metadata font-medium text-text-secondary hover:text-text-primary px-3 py-1.5 rounded-full bg-surface-container-high cursor-pointer active:scale-95 transition"
                      >
                        Dismiss
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="px-5 pt-3 pb-[max(env(safe-area-inset-bottom),1.25rem)] border-t border-border-subtle">
              <button
                type="button"
                onClick={() => { close(); navigate('/insights'); }}
                className="btn-primary w-full py-3.5 text-body-lg cursor-pointer active:scale-[0.98] transition-transform"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">auto_awesome</span>
                View all insights
              </button>
            </div>
          </>
        )}
      </aside>
    </NotificationContext.Provider>
  );
};

/** The bell in each screen's top bar. A dot with the count shows when there is something new. */
export const BellButton: React.FC<{ className?: string }> = ({ className }) => {
  const { openNotifications, count } = useNotifications();
  return (
    <button
      type="button"
      onClick={openNotifications}
      aria-label={count > 0 ? `Notifications, ${count} new` : 'Notifications'}
      className={`relative ${className ?? 'w-10 h-10 rounded-full flex items-center justify-center bg-surface-container border border-border-subtle text-on-surface active:scale-90 transition-transform cursor-pointer'}`}
    >
      <span className="material-symbols-outlined text-[22px]" aria-hidden="true">notifications</span>
      {count > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-status-error text-white text-[10px] font-semibold flex items-center justify-center ring-2 ring-background">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </button>
  );
};
