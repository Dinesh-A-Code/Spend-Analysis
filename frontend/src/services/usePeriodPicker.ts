import { useMemo, useState } from 'react';
import type { Period } from '../types/index.js';
import { dayItems, weekItems, monthItems, START_INDEX, type PickerItem } from './periodItems.js';

/**
 * State for the coverflow date picker: the items offered for the current period,
 * which one is chosen (remembered separately for each period) and the date to ask the API for.
 */
export function usePeriodPicker(period: Period, baseDate: string) {
  const lists = useMemo(
    () => ({ daily: dayItems(baseDate), weekly: weekItems(baseDate), monthly: monthItems(baseDate) }),
    [baseDate]
  );
  const [indexes, setIndexes] = useState<Record<Period, number>>({ ...START_INDEX });

  const items: PickerItem[] = lists[period];
  const index = indexes[period];
  const setIndex = (i: number) => setIndexes((prev) => ({ ...prev, [period]: i }));

  return { items, index, setIndex, anchorDate: items[index].anchor, selected: items[index] };
}
