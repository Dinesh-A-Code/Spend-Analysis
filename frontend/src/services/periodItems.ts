/**
 * The items the Analytics picker offers for each period. Every item carries the
 * "anchor" date the server needs: a day, the 7 days ending on it, or its calendar month.
 * All lists run oldest to newest, so "next" (right) is always later in time.
 */

export interface PickerItem {
  key: string;
  /** Small line above the main text */
  top?: string;
  main: string;
  /** Small line below the main text */
  bottom?: string;
  /** Spoken description for screen readers */
  label: string;
  /** Date sent to the analytics API */
  anchor: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(iso: string, days: number): string {
  const d = parse(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

/** `back` days up to and including `anchor`, then `forward` days after it. */
export function dayItems(anchor: string, back = 60, forward = 30): PickerItem[] {
  const items: PickerItem[] = [];
  for (let k = back - 1; k >= -forward; k--) {
    const iso = addDays(anchor, -k);
    const d = parse(iso);
    items.push({
      key: iso,
      top: WEEKDAYS[d.getUTCDay()],
      main: String(d.getUTCDate()),
      bottom: `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
      label: `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
      anchor: iso,
    });
  }
  return items;
}

/** Weeks 1-4 are the four 7-day weeks up to `anchor` (Week 4 ends on it); Weeks 5 onwards continue after it. */
export function weekItems(anchor: string, forward = 4): PickerItem[] {
  return Array.from({ length: 4 + forward }, (_, i) => i + 1).map((n) => {
    const end = addDays(anchor, -(4 - n) * 7);
    const start = addDays(end, -6);
    const s = parse(start);
    const e = parse(end);
    const range =
      s.getUTCMonth() === e.getUTCMonth()
        ? `${s.getUTCDate()}–${e.getUTCDate()} ${MONTHS[e.getUTCMonth()]}`
        : `${s.getUTCDate()} ${MONTHS[s.getUTCMonth()]} – ${e.getUTCDate()} ${MONTHS[e.getUTCMonth()]}`;
    return { key: `week-${n}`, main: `Week ${n}`, bottom: range, label: `Week ${n}, ${range}`, anchor: end };
  });
}

/** `back` calendar months up to and including the month of `anchor`, then `forward` months after it. */
export function monthItems(anchor: string, back = 12, forward = 6): PickerItem[] {
  const a = parse(anchor);
  const items: PickerItem[] = [];
  for (let k = back - 1; k >= -forward; k--) {
    const first = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() - k, 1));
    const last = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() - k + 1, 0));
    const y = first.getUTCFullYear();
    const m = first.getUTCMonth();
    items.push({
      key: `${y}-${String(m + 1).padStart(2, '0')}`,
      main: MONTHS[m],
      bottom: String(y),
      label: `${MONTHS[m]} ${y}`,
      // Any other month is read to its last day; the current month up to `anchor`
      anchor: k === 0 ? anchor : toIso(last),
    });
  }
  return items;
}

/**
 * How far the day and week lists run past `anchor`. The anchor is the latest transaction, which can be months old
 * (a September statement uploaded in December), so the lists always reach today.
 */
export function forwardTo(today: string, anchor: string): { days: number; weeks: number } {
  const gap = Math.max(0, Math.round((parse(today).getTime() - parse(anchor).getTime()) / 86400000));
  return { days: Math.max(30, gap), weeks: Math.max(4, Math.ceil(gap / 7)) };
}

/** Index of "now" in each list: the item the picker starts on. */
export const START_INDEX = { daily: 59, weekly: 3, monthly: 11 } as const;
