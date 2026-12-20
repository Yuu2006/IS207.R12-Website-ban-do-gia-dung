import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkbook, parseCsv } from '../src/utils/excel-export.js';

test('CSV có dấu phẩy, ngoặc kép và xuống dòng trong ô được tách đúng; số có thể tính toán', () => {
  const rows = parseCsv('type,code,amount\r\nSALE,"RNT, 01 ""gấp""",19000000\nREFUND,RNT02,-9500000\n');
  assert.deepEqual(rows, [
    ['type', 'code', 'amount'],
    ['SALE', 'RNT, 01 "gấp"', 19000000],
    ['REFUND', 'RNT02', -9500000],
  ]);
  assert.deepEqual(parseCsv('a,0123\n'), [['a', '0123']], 'mã có số 0 đầu không được đổi thành số');
});

test('workbook: escape XML, cắt tên sheet, số là Number và ô rỗng không lỗi', async () => {
  const blob = buildWorkbook([{ name: 'Sản phẩm: "bán/chạy" [top]', rows: [['<tên>', 12.5, null]] }]);
  const xml = await blob.text();
  assert.equal(blob.type, 'application/vnd.ms-excel');
  assert.match(xml, /<Worksheet ss:Name="Sản phẩm  &quot;bán chạy&quot;  top"/);
  assert.match(xml, /<Data ss:Type="String">&lt;tên&gt;<\/Data>/);
  assert.match(xml, /<Data ss:Type="Number">12\.5<\/Data>/);
  assert.match(xml, /<Data ss:Type="String"><\/Data>/);
  const long = await buildWorkbook([{ name: 'a'.repeat(40), rows: [] }]).text();
  assert.ok(long.includes(`ss:Name="${'a'.repeat(31)}"`), 'tên sheet cắt còn 31 ký tự');
});
