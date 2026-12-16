import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBookText } from './parser.js';

const categories = [
  { id: 1, name: '餐饮', kind: 'expense', icon: '🍜' },
  { id: 2, name: '交通', kind: 'expense', icon: '🚌' },
  { id: 3, name: '居家', kind: 'expense', icon: '🏠' },
  { id: 4, name: '其他', kind: 'expense', icon: '📝' },
  { id: 5, name: '工资', kind: 'income', icon: '💰' },
  { id: 6, name: '旅行', kind: 'expense', icon: '✈️' },
  { id: 7, name: '其他收入', kind: 'income', icon: '📝' },
];

const today = '2026-12-16';

test('午饭 35 归到餐饮', () => {
  const { items, error } = parseBookText('午饭 35', { today, categories });
  assert.equal(error, undefined);
  assert.equal(items.length, 1);
  assert.equal(items[0].categoryName, '餐饮');
  assert.equal(items[0].amountCents, 3500);
  assert.equal(items[0].kind, 'expense');
  assert.equal(items[0].note, '午饭');
  assert.equal(items[0].occurredOn, today);
});

test('一句话拆成两笔', () => {
  const { items } = parseBookText('咖啡18奶茶15', { today, categories });
  assert.equal(items.length, 2);
  assert.deepEqual(items.map((item) => item.amountCents), [1800, 1500]);
  assert.equal(items.every((item) => item.categoryName === '餐饮'), true);
});

test('昨天工资算收入', () => {
  const { items } = parseBookText('昨天工资 18000', { today, categories });
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'income');
  assert.equal(items[0].categoryName, '工资');
  assert.equal(items[0].amountCents, 1800000);
  assert.equal(items[0].occurredOn, '2026-12-15');
});

test('带日期的房租', () => {
  const { items } = parseBookText('12月3日房租2500', { today, categories });
  assert.equal(items.length, 1);
  assert.equal(items[0].categoryName, '居家');
  assert.equal(items[0].amountCents, 250000);
  assert.equal(items[0].occurredOn, '2026-12-03');
});

test('金额在前也能认', () => {
  const { items } = parseBookText('花了35吃午饭', { today, categories });
  assert.equal(items.length, 1);
  assert.equal(items[0].amountCents, 3500);
  assert.equal(items[0].categoryName, '餐饮');
});

test('没有金额就提示', () => {
  const { items, error } = parseBookText('今天好累', { today, categories });
  assert.equal(items.length, 0);
  assert.match(error, /金额/);
});
