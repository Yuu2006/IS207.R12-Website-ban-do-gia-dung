import assert from 'node:assert/strict';
import test from 'node:test';
import { filterAndRankByCodeThenName, sortByCodeThenName } from '../src/utils/search-priority.js';

test('filterAndRankByCodeThenName prioritizes exact code, prefix code, substring code, then name', () => {
  const rows = [
    { sku: 'MG-999-01', name: 'Máy giặt TL-005 bản đặc biệt' },
    { sku: 'XX-TL-005-B', name: 'Tủ lạnh phụ' },
    { sku: 'TL-005-01', name: 'Tủ lạnh Nordik 380L' },
    { sku: 'TL-005', name: 'Tủ lạnh chuẩn' },
  ];

  const ranked = filterAndRankByCodeThenName(rows, 'tl-005', r => [r.sku], r => [r.name]);
  assert.deepEqual(ranked.map(r => r.sku), ['TL-005', 'TL-005-01', 'XX-TL-005-B', 'MG-999-01']);
});

test('sortByCodeThenName matches Vietnamese text without accents and preserves order when query is empty', () => {
  const rows = [
    { code: 'HC-102', name: 'Nguyễn Văn An' },
    { code: 'HC-101', name: 'Tủ lạnh Inverter' },
  ];

  assert.deepEqual(sortByCodeThenName(rows, '', r => [r.code], r => [r.name]).map(r => r.code), ['HC-102', 'HC-101']);
  const byName = filterAndRankByCodeThenName(rows, 'tu lanh', r => [r.code], r => [r.name]);
  assert.deepEqual(byName.map(r => r.code), ['HC-101']);
});
