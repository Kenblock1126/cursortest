import test from 'node:test';
import assert from 'node:assert/strict';
import { evalAmountToCents, monthRange, streakFromDates } from './format.js';

test('金额表达式', () => {
  assert.equal(evalAmountToCents('12.5'), 1250);
  assert.equal(evalAmountToCents('12.'), 1200);
  assert.equal(evalAmountToCents('10+2.5'), 1250);
  assert.equal(evalAmountToCents('20-3'), 1700);
  assert.equal(evalAmountToCents('0'), null);
  assert.equal(evalAmountToCents('abc'), null);
  assert.equal(evalAmountToCents('1.234'), null);
});

test('月份范围', () => {
  assert.deepEqual(monthRange('2026-12'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(monthRange('2026-02'), { from: '2026-02-01', to: '2026-02-28' });
});

test('连续记账天数', () => {
  assert.equal(streakFromDates(['2026-12-14', '2026-12-15', '2026-12-16'], '2026-12-16'), 3);
  assert.equal(streakFromDates(['2026-12-14', '2026-12-15'], '2026-12-16'), 2);
  assert.equal(streakFromDates(['2026-12-10'], '2026-12-16'), 0);
});
