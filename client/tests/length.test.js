import test from 'node:test';
import assert from 'node:assert/strict';
import { formatM, keepMm, mmToM, mToMm, textInM } from '../src/utils/length.js';

test('mm hiển thị thành mét 2 số lẻ, nhập mét đổi lại mm', () => {
  assert.equal(mmToM(595), '0.60');
  assert.equal(formatM(1900), '1,90 m');
  assert.equal(formatM(5), '0,01 m');
  assert.equal(mToMm('0.7'), 700);
  assert.equal(mToMm('0.596'), 600);
});

test('không đổi ô nhập thì giữ nguyên số mm đã lưu', () => {
  assert.equal(keepMm('0.60', '595.0000'), 595);
  assert.equal(keepMm('0.62', 595), 620);
  assert.equal(keepMm('0.60', null), 600);
});

test('đổi số mm trong câu chữ, không đụng chữ khác', () => {
  assert.equal(textInM('Đã chừa 50 mm hở.'), 'Đã chừa 0,05 m hở.');
  assert.equal(textInM('Rộng 1.200mm'), 'Rộng 1,20 m');
  assert.equal(textInM('Ngày dd/mm/yyyy'), 'Ngày dd/mm/yyyy');
});
