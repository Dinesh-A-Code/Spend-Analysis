import { useMemo, useState } from 'react';
import type { Period } from '../types/index.js';
import { todayIso } from './anchorDate.js';
import { dayItems, weekItems, monthItems, forwardTo, START_INDEX, type PickerItem } from './periodItems.js';

/**
 * State for the coverflow date picker: the items offered for the current period,
 * which one is chosen (remembered separately for each period) and the date to ask the API for.
 */
export function usePeriodPicker(period: Period, baseDate: string) {
  const today = todayIso();
  const lists = useMemo(() => {
    const forward = forwardTo(today, baseDate);
    return { daily: dayItems(baseDate, 60, forward.days), weekly: weekItems(baseDate, forward.weeks), monthly: monthItems(baseDate) };
  }, [baseDate, today]);
  // A position only means something in the lists built from its own base date. When that changes (a new upload, or
  // deleted data) the picker goes back to the latest transaction.
  const [state, setState] = useState<{ base: string; indexes: Record<Period, number> }>({ base: baseDate, indexes: { ...START_INDEX } });
  const indexes: Record<Period, number> = state.base === baseDate ? state.indexes : START_INDEX;

  const items: PickerItem[] = lists[period];
  const index = indexes[period];
  const setIndex = (i: number) => setState({ base: baseDate, indexes: { ...indexes, [period]: i } });

  return { items, index, setIndex, anchorDate: items[index].anchor, selected: items[index] };
}
