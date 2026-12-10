import { useEffect, useState } from 'react';
import { api } from './api.js';

/** Today in the phone's own time zone, as YYYY-MM-DD. */
export function todayIso(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

let remembered: { token: string; date: string } | null = null;
let pending: Promise<string> | null = null;

const listeners = new Set<(date: string) => void>();

/** Forget the remembered date (after adding a transaction, or logging out). */
export function resetAnchorDate(): void {
  remembered = null;
  pending = null;
}

/** Fetch the opening date again and tell every screen using it (after adding a transaction, or a pull-to-refresh). */
export async function refreshAnchorDate(): Promise<string> {
  resetAnchorDate();
  const date = await loadAnchorDate();
  listeners.forEach((fn) => fn(date));
  return date;
}

/**
 * The date every screen opens on: the user's latest transaction (never in the
 * future), or today when they have none. Falls back to today if the server
 * cannot be reached, so screens never wait forever.
 */
export function loadAnchorDate(): Promise<string> {
  const token = api.getToken() ?? '';
  if (remembered && remembered.token === token) return Promise.resolve(remembered.date);
  if (!pending) {
    pending = api
      .getAnchorDate()
      .then((date) => {
        remembered = { token, date };
        return date;
      })
      .catch(() => todayIso())
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

/** The opening date, or null while it is still being fetched. */
export function useAnchorDate(): string | null {
  const token = api.getToken() ?? '';
  const [date, setDate] = useState<string | null>(remembered && remembered.token === token ? remembered.date : null);
  useEffect(() => {
    let alive = true;
    void loadAnchorDate().then((d) => {
      if (alive) setDate(d);
    });
    const onChange = (d: string) => {
      if (alive) setDate(d);
    };
    listeners.add(onChange);
    return () => {
      alive = false;
      listeners.delete(onChange);
    };
  }, [token]);
  return date;
}
