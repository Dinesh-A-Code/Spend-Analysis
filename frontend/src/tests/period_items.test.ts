import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dayItems, weekItems, monthItems, forwardTo, START_INDEX } from '../services/periodItems.js';

test('addDays crosses month and year ends', () => {
  assert.equal(addDays('2026-08-31', 1), '2026-09-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('dayItems run oldest to newest, with the anchor at the start index and 30 days after it', () => {
  const items = dayItems('2026-08-31');
  assert.equal(items.length, 90);
  assert.equal(items[START_INDEX.daily].anchor, '2026-08-31');
  assert.equal(items[58].anchor, '2026-08-30');
  assert.equal(items[0].anchor, '2026-07-03');
  assert.equal(items[60].anchor, '2026-09-01');
  assert.equal(items[89].anchor, '2026-09-30');
  assert.deepEqual([items[59].top, items[59].main, items[59].bottom], ['Mon', '31', 'Aug 2026']);
});

test('weekItems are Week 1-4 up to the anchor, then Week 5-8 after it', () => {
  const items = weekItems('2026-08-31');
  assert.deepEqual(items.map((i) => i.main), ['Week 1', 'Week 2', 'Week 3', 'Week 4', 'Week 5', 'Week 6', 'Week 7', 'Week 8']);
  assert.deepEqual(items.slice(0, 4).map((i) => i.anchor), ['2026-08-10', '2026-08-17', '2026-08-24', '2026-08-31']);
  assert.equal(items[START_INDEX.weekly].anchor, '2026-08-31');
  assert.deepEqual(items.slice(4).map((i) => i.anchor), ['2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28']);
  assert.equal(items[4].bottom, '1–7 Sep');
  assert.equal(items[3].bottom, '25–31 Aug');
  assert.equal(items[0].bottom, '4–10 Aug');
});

test('a September statement opened in December: days and weeks reach today', () => {
  const forward = forwardTo('2026-12-15', '2026-09-30');
  const days = dayItems('2026-09-30', 60, forward.days);
  assert.equal(days[days.length - 1].anchor, '2026-12-15');
  assert.equal(days[START_INDEX.daily].anchor, '2026-09-30', 'still opens on the latest transaction');
  const weeks = weekItems('2026-09-30', forward.weeks);
  const last = weeks[weeks.length - 1];
  assert.ok(last.anchor >= '2026-12-15' && addDays(last.anchor, -6) <= '2026-12-15', 'the last week contains today');
  assert.equal(weeks[START_INDEX.weekly].anchor, '2026-09-30');
  assert.deepEqual(forwardTo('2026-12-15', '2026-12-15'), { days: 30, weeks: 4 }, 'up-to-date data is unchanged');
  assert.deepEqual(forwardTo('2026-12-15', '2026-12-20'), { days: 30, weeks: 4 });
});

test('weekItems that span two months say so', () => {
  const items = weekItems('2026-09-02');
  assert.equal(items[3].bottom, '27 Aug – 2 Sep');
});

test('monthItems end with the anchor month; past months read to their last day', () => {
  const items = monthItems('2026-08-31');
  assert.equal(items.length, 18);
  assert.deepEqual([items[11].main, items[11].bottom, items[11].anchor], ['Aug', '2026', '2026-08-31']);
  assert.equal(items[START_INDEX.monthly].anchor, '2026-08-31');
  assert.deepEqual([items[10].main, items[10].anchor], ['Jul', '2026-07-31']);
  assert.deepEqual([items[12].main, items[12].anchor], ['Sep', '2026-09-30']);
  assert.deepEqual([items[17].main, items[17].bottom, items[17].anchor], ['Feb', '2027', '2027-02-28']);
  assert.deepEqual([items[0].main, items[0].bottom, items[0].anchor], ['Sep', '2025', '2025-09-30']);
  assert.equal(items.find((i) => i.key === '2026-02')!.anchor, '2026-02-28');
});

test('a mid-month anchor keeps its own date for the current month', () => {
  const items = monthItems('2026-08-15', 3, 0);
  assert.equal(items[2].anchor, '2026-08-15');
  assert.equal(items[1].anchor, '2026-07-31');
});
