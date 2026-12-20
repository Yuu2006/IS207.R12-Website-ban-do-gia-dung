import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let vite;
let ProductSpecifications;
let selectProductVariant;
let FitResult;
const root = fileURLToPath(new URL('../', import.meta.url));

before(async () => {
  vite = await createServer({ root, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' });
  ({ ProductSpecifications, selectProductVariant } = await vite.ssrLoadModule('/src/pages/public/LiveCatalogProductPage.jsx'));
  ({ FitResult } = await vite.ssrLoadModule('/src/pages/customer/RoomFitPanel.jsx'));
});
after(async () => vite?.close());

test('đổi SKU làm thay đổi giá và tồn theo đúng biến thể được chọn', () => {
  const variants = [
    { id: 11, sku: 'HC-11', effective_price: '12500000', stock_quantity: 4 },
    { id: 12, sku: 'HC-12', effective_price: '13900000', stock_quantity: 1 },
  ];
  const first = selectProductVariant(variants, '11');
  const second = selectProductVariant(variants, '12');
  assert.equal(first.sku, 'HC-11');
  assert.equal(Number(first.effective_price), 12500000);
  assert.equal(first.stock_quantity, 4);
  assert.equal(second.sku, 'HC-12');
  assert.equal(Number(second.effective_price), 13900000);
  assert.equal(second.stock_quantity, 1);
  assert.equal(selectProductVariant(variants, 'not-found').id, 11);
});

test('trang chi tiết vẫn hiển thị trạng thái rõ ràng khi sản phẩm thiếu toàn bộ thông số', () => {
  const html = renderToStaticMarkup(createElement(ProductSpecifications, { attributes: [], baseSpecifications: {} }));
  assert.match(html, /Thông số sản phẩm/);
  assert.match(html, /Chưa có thông số kỹ thuật được cập nhật/);
  assert.match(html, /role=\"status\"/);
});

test('thông số động bị thiếu hiển thị Chưa cập nhật, không biến thành số 0', () => {
  const html = renderToStaticMarkup(createElement(ProductSpecifications, {
    attributes: [{ attribute_id: 5, name: 'Dung tích', data_type: 'number', value_number: null, unit: 'L' }],
    baseSpecifications: { 'Công suất': null },
  }));
  assert.match(html, /Dung tích/);
  assert.match(html, /Công suất/);
  assert.equal((html.match(/Chưa cập nhật/g) || []).length, 2);
});

test('FitCheck hiển thị ba mức kết quả và giải thích từng điều kiện, kể cả dữ liệu thiếu', () => {
  const fixtures = [
    { result: 'FIT', label: 'Phù hợp', checks: [{ ruleId: 1, status: 'PASS', title: 'Chiều rộng', explanation: 'Vị trí đủ rộng.', actual: 700, limit: 680, unit: 'mm', margin: 20 }] },
    { result: 'NEEDS_CHECK', label: 'Cần kiểm tra thêm', checks: [{ ruleId: 2, status: 'MISSING', title: 'Chiều cao', explanation: 'Chưa nhập chiều cao vị trí đặt.', actual: null, limit: null, unit: 'mm', margin: 0 }] },
    { result: 'NOT_FIT', label: 'Không phù hợp', checks: [{ ruleId: 3, status: 'FAIL', severity: 'BLOCK', title: 'Chiều sâu', explanation: 'Sản phẩm sâu hơn vị trí đặt.', actual: 800, limit: 600, unit: 'mm', margin: 0 }] },
  ];
  const html = fixtures.map(result => renderToStaticMarkup(createElement(FitResult, { result }))).join('');
  for (const label of ['Phù hợp', 'Cần kiểm tra thêm', 'Không phù hợp']) assert.ok(html.includes(label));
  for (const explanation of ['Vị trí đủ rộng.', 'Chưa nhập chiều cao vị trí đặt.', 'Sản phẩm sâu hơn vị trí đặt.']) assert.ok(html.includes(explanation));
  assert.match(html, /Chưa có/);
  assert.match(html, /Thiếu dữ liệu/);
});

test('trang catalog/kho có trạng thái lọc rỗng và bố cục responsive, bảng kho cuộn ngang trên màn hình hẹp', async () => {
  const [catalog, inventory, history, productsCss, adminCss, careCss] = await Promise.all([
    readFile(new URL('../src/pages/public/ProductListPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/warehouse/InventoryPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/warehouse/InventoryHistoryPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/admin/catalog/ProductsTab.module.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/styles/admin-template.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/customer/care-pages.css', import.meta.url), 'utf8'),
  ]);
  assert.match(catalog, /Không tìm thấy sản phẩm/);
  // Narrow phones use one column so full prices and readable product names fit.
  assert.match(catalog, /grid-cols-1 gap-4 min-\[380px\]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5/);
  assert.match(inventory, /Không có SKU phù hợp/);
  assert.match(history, /Chưa có bản ghi phù hợp/);
  assert.match(productsCss, /@media \(max-width:\s*1100px\)/);
  assert.match(productsCss, /@media \(max-width:\s*860px\)/);
  assert.match(productsCss, /@media \(max-width:\s*640px\)/);
  assert.match(adminCss, /\.ad-scroll\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(adminCss, /@media \(max-width:\s*760px\)/);
  assert.match(careCss, /@media \(max-width:\s*850px\)/);
  assert.match(careCss, /@media \(max-width:\s*600px\)/);
});
