import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';
import {
  addDaysString,
  calculatePreviewSettlement,
  checkRentalAvailability,
  createRental,
  diffDaysInclusive,
  extendRental,
  saveAdminRentalConfig,
  transitionRental,
} from '../src/services/rental-service.js';

const originalFetch = globalThis.fetch;
let vite;
let Header;
let RentalsPage;
let SalesRentalsPage;
let WarehouseRentalsPage;
let AdminRentalConfigsPage;
let CustomerAuthContext;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

before(async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  vite = await createServer({
    root,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
  });
  Header = (await vite.ssrLoadModule('/src/components/Header.jsx')).default;
  RentalsPage = (await vite.ssrLoadModule('/src/pages/public/RentalsPage.jsx')).default;
  SalesRentalsPage = (await vite.ssrLoadModule('/src/pages/sales/SalesRentalsPage.jsx')).default;
  WarehouseRentalsPage = (await vite.ssrLoadModule('/src/pages/warehouse/WarehouseRentalsPage.jsx')).default;
  AdminRentalConfigsPage = (await vite.ssrLoadModule('/src/pages/admin/AdminRentalConfigsPage.jsx')).default;
  CustomerAuthContext = (await vite.ssrLoadModule('/src/context/CustomerAuthContext.jsx')).CustomerAuthContext;
});

after(async () => {
  globalThis.fetch = originalFetch;
  await vite?.close();
});

test('rental date and settlement preview helpers calculate exact inclusive days and non-negative refund/debt', () => {
  assert.equal(diffDaysInclusive('2027-01-10', '2027-01-16'), 7);
  assert.equal(addDaysString('2027-01-10', 6), '2027-01-16');
  assert.deepEqual(calculatePreviewSettlement(5000000, 400000, 600000), { refund: 4000000, owed: 0 });
  assert.deepEqual(calculatePreviewSettlement(5000000, 600000, 5500000), { refund: 0, owed: 1100000 });
});

test('createRental strips client prices, sends CSRF + Idempotency-Key, and rejects unsafe VNPay redirect hosts', async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', headers: init.headers || {}, body: init.body });
    if (String(url).endsWith('/auth/me')) {
      return jsonResponse({ success: true, data: { csrfToken: 'rental-csrf-1' } });
    }
    if (String(url).includes('/api/rentals/availability')) {
      return jsonResponse({
        success: true,
        data: { variantId: '15', availableUnits: 3, canRent: true, rentalDays: 7, pricing: { totalRentalFee: 1050000, totalDeposit: 5000000, shippingFee: 0, totalPayable: 6050000 } },
      });
    }
    if (String(url).endsWith('/api/rentals')) {
      return jsonResponse({
        success: true,
        data: {
          rental: { id: '88', code: 'RNT20270110001', rentalStatus: 'PENDING_PAYMENT', version: 1 },
          payment: { attemptReference: 'VNPAY-RNT20270110001', expiresAt: '2027-01-10T03:15:00+00:00', redirectUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_TxnRef=test' },
        },
      }, 201);
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const avail = await checkRentalAvailability({ variantId: 15, start: '2027-01-10', end: '2027-01-16', qty: 1 });
  assert.equal(avail.availableUnits, 3);
  assert.match(calls[0].url, /\/api\/rentals\/availability\?variant_id=15&start=2027-01-10&end=2027-01-16&qty=1$/);

  const created = await createRental({
    variantId: 15,
    startDate: '2027-01-10',
    endDate: '2027-01-16',
    quantity: 1,
    addressId: 4,
    paymentMethod: 'VNPAY',
    termsAccepted: true,
    dailyPrice: 1,
    totalAmount: 1,
  }, { idempotencyKey: 'rental-test-key-12345678' });

  assert.equal(created.rental.id, '88');
  const postCall = calls.find(c => c.method === 'POST' && c.url.endsWith('/api/rentals'));
  assert.equal(postCall.headers['Idempotency-Key'], 'rental-test-key-12345678');
  assert.equal(postCall.headers['X-CSRF-Token'], 'rental-csrf-1');
  const sentBody = JSON.parse(postCall.body);
  assert.equal('dailyPrice' in sentBody, false, 'client price must never be sent');
  assert.equal('totalAmount' in sentBody, false, 'client total must never be sent');

  // Unsafe redirect host rejected
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/auth/me')) return jsonResponse({ success: true, data: { csrfToken: 'rental-csrf-1' } });
    return jsonResponse({
      success: true,
      data: {
        rental: { id: '89', code: 'RNT20270110002' },
        payment: { attemptReference: 'BAD', redirectUrl: 'https://evil.example.com/pay' },
      },
    });
  };
  await assert.rejects(
    createRental({ variantId: 15, startDate: '2027-01-10', endDate: '2027-01-16', quantity: 1, addressId: 4, paymentMethod: 'VNPAY', termsAccepted: true }, { idempotencyKey: 'rental-test-key-evil1234' }),
    /VNPay/,
  );
});

test('rental transitions, extensions, and admin configs preserve structured 409 error codes', async () => {
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/auth/me')) return jsonResponse({ success: true, data: { csrfToken: 'rental-csrf-2' } });
    return jsonResponse({
      success: false,
      message: 'Khoảng ngày gia hạn đã trùng lịch đặt của khách khác.',
      errors: { code: 'NOT_AVAILABLE', available: 0 },
    }, 409);
  };

  await assert.rejects(
    extendRental(88, { version: 2, newEndDate: '2027-01-20' }, { idempotencyKey: 'ext-key-123456789' }),
    err => err.status === 409 && err.code === 'NOT_AVAILABLE' && err.errors.available === 0,
  );
  await assert.rejects(
    transitionRental(88, { action: 'cancel', version: 2, reason: 'Muốn hủy' }),
    err => err.status === 409,
  );
  await assert.rejects(
    saveAdminRentalConfig(15, { isEnabled: false, dailyPrice: '150000', depositAmount: '5000000', lateFeePerDay: '200000', minDays: 3, maxDays: 90, rentalPoolQuantity: 0 }),
    err => err.status === 409,
  );
});

test('storefront Header exposes Thuê đồ link next to Sản phẩm and RentalsPage SSR renders cleanly', () => {
  const headerHtml = renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: ['/rentals'] },
      createElement(
        CustomerAuthContext.Provider,
        { value: { user: null, signOut: async () => {} } },
        createElement(Header),
      ),
    ),
  );
  assert.ok(headerHtml.includes('href="/rentals"'), 'Header must link to /rentals');
  assert.ok(headerHtml.includes('Thuê đồ'), 'Header must render Thuê đồ');

  const pageHtml = renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: ['/rentals'] }, createElement(RentalsPage)),
  );
  assert.match(pageHtml, /Cho thuê thiết bị gia dụng ngắn hạn/);

  for (const [name, StaffPage] of [['sales', SalesRentalsPage], ['warehouse', WarehouseRentalsPage], ['admin', AdminRentalConfigsPage]]) {
    const staffHtml = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(StaffPage)));
    assert.ok(!staffHtml.includes('<dialog'), `${name} rental page must not mount an empty dialog before selection`);
  }
});
