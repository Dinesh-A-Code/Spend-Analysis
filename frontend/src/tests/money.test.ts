import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRupees } from '../services/money.js';

test('whole amounts show no decimals', () => {
  assert.equal(formatRupees(1240), '1,240');
  assert.equal(formatRupees(0), '0');
});
test('amounts with paise always show two decimals', () => {
  assert.equal(formatRupees(85.5), '85.50');
  assert.equal(formatRupees(12.34), '12.34');
  assert.equal(formatRupees(1299.5), '1,299.50');
});
test('Indian digit grouping is used', () => {
  assert.equal(formatRupees(1234567), '12,34,567');
});
