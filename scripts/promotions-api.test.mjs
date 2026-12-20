import assert from 'node:assert/strict';
import test from 'node:test';

const API = process.env.API_TEST_URL || 'http://localhost:8080';
const DEMO_PASS = process.env.DEMO_PASSWORD || 'Demo@1234567890!';

class CookieClient {
  constructor() {
    this.cookies = new Map();
    this.csrf = '';
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  captureCookies(response) {
    const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const [pair] = raw.split(';');
      const idx = pair.indexOf('=');
      if (idx > 0) this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
    }
  }

  async request(path, { method = 'GET', body, headers = {} } = {}) {
    const reqHeaders = { ...headers };
    const cookie = this.cookieHeader();
    if (cookie) reqHeaders.Cookie = cookie;
    if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';
    if (!['GET', 'HEAD'].includes(method) && this.csrf) reqHeaders['X-CSRF-Token'] = this.csrf;

    const response = await fetch(`${API}${path}`, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.captureCookies(response);
    const json = await response.json().catch(() => null);
    if (json?.data?.csrfToken) this.csrf = json.data.csrfToken;
    return { status: response.status, json };
  }

  async login(identifier, password) {
    await this.request('/auth/me');
    const res = await this.request('/auth/login', {
      method: 'POST',
      body: { identifier, password },
    });
    assert.equal(res.status, 200, `Login failed for ${identifier}: ${JSON.stringify(res.json)}`);
    await this.request('/auth/me');
    return res;
  }
}

test('public promotion active endpoint and ?promotion= filter return only active sale products', async () => {
  const client = new CookieClient();
  const activeRes = await client.request('/api/promotions/active');
  assert.equal(activeRes.status, 200);
  assert.equal(activeRes.json.success, true);
  assert.equal(activeRes.json.data?.slug, 'le-hoi-cuoi-nam');
  assert.ok(activeRes.json.data.item_count >= 10);

  const saleRes = await client.request('/api/products?promotion=le-hoi-cuoi-nam');
  assert.equal(saleRes.status, 200);
  assert.ok(Array.isArray(saleRes.json.data) && saleRes.json.data.length >= 10);
  for (const item of saleRes.json.data) {
    assert.ok(Number(item.original_price) > Number(item.sale_price), `Product ${item.id} must have original_price > sale_price`);
    assert.ok(Number(item.discount_percent) >= 20 && Number(item.discount_percent) <= 50, `Unexpected discount_percent=${item.discount_percent}`);
  }

  const missingRes = await client.request('/api/products?promotion=khong-ton-tai-xyz');
  assert.equal(missingRes.status, 200);
  assert.equal(missingRes.json.data.length, 0);
});

test('non-ADMIN users receive 403 on admin promotion endpoints', async () => {
  const customer = new CookieClient();
  await customer.login('customer.homecare@gmail.com', DEMO_PASS);

  const listRes = await customer.request('/api/admin/promotions');
  assert.equal(listRes.status, 403);

  const createRes = await customer.request('/api/admin/promotions', {
    method: 'POST',
    body: {
      name: 'Unauthorized promo',
      slug: 'unauth-promo',
      starts_at: '2026-12-20',
      ends_at: '2026-12-31',
      items: [],
    },
  });
  assert.equal(createRes.status, 403);
});

test('ADMIN promotion validation, sale_price calculation, toggle cleanup, and checkout using sale_price', async () => {
  const admin = new CookieClient();
  await admin.login('admin.homecare@gmail.com', DEMO_PASS);

  // Pick a SKU not in the festive promotion so toggling cleans cleanly without affecting seed 020.
  const optionsRes = await admin.request('/api/admin/promotions/sku-options');
  assert.equal(optionsRes.status, 200);
  const candidate = optionsRes.json.data.items.find(item => item.sale_price === null && item.stock_quantity > 1);
  assert.ok(candidate, 'Expected at least one in-stock non-sale SKU for test');

  const uniqueSlug = `test-promo-${Date.now()}`;

  // Out-of-range discount (> 90 or <= 0) must be rejected with 422.
  const badPct = await admin.request('/api/admin/promotions', {
    method: 'POST',
    body: {
      name: 'Test invalid pct',
      slug: uniqueSlug,
      starts_at: '2026-12-01',
      ends_at: '2027-01-31',
      items: [{ variant_id: candidate.variant_id, discount_percent: 95 }],
    },
  });
  assert.equal(badPct.status, 422);

  // ends_at <= starts_at must be rejected with 422.
  const badDate = await admin.request('/api/admin/promotions', {
    method: 'POST',
    body: {
      name: 'Test invalid dates',
      slug: uniqueSlug,
      starts_at: '2027-01-31',
      ends_at: '2026-12-01',
      items: [{ variant_id: candidate.variant_id, discount_percent: 30 }],
    },
  });
  assert.equal(badDate.status, 422);

  // Valid creation: backend computes sale_price = ROUND(price * (1 - 30/100), 0).
  const created = await admin.request('/api/admin/promotions', {
    method: 'POST',
    body: {
      name: 'Test Promo Regression',
      slug: uniqueSlug,
      description: 'Automated regression check',
      starts_at: '2026-12-01',
      ends_at: '2027-01-31',
      is_active: true,
      items: [{ variant_id: candidate.variant_id, discount_percent: 30 }],
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const promoId = created.json.data.id;
  const expectedSale = Math.round(Number(candidate.price) * 0.7);
  assert.equal(Number(created.json.data.items[0].sale_price), expectedSale);

  // Verify cart/checkout preview reads the exact sale_price from product_variants.
  const customer = new CookieClient();
  await customer.login('customer.homecare@gmail.com', DEMO_PASS);
  const addCart = await customer.request('/cart/items', {
    method: 'POST',
    headers: { 'Idempotency-Key': `promo-test-${Date.now()}` },
    body: { skuId: String(candidate.variant_id), quantity: 1 },
  });
  assert.equal(addCart.status, 200, JSON.stringify(addCart.json));
  const cartItem = addCart.json.data.items.find(it => String(it.skuId) === String(candidate.variant_id));
  assert.ok(cartItem, 'SKU should be in cart');
  assert.equal(Number(cartItem.unitPrice), expectedSale, 'Cart unitPrice must match promotion sale_price');

  // Remove item from cart so demo customer cart stays clean.
  await customer.request(`/cart/items/${candidate.variant_id}`, {
    method: 'DELETE',
    headers: { 'Idempotency-Key': `promo-clean-${Date.now()}` },
    body: {},
  });

  // Toggle off: clears sale_price on the SKU.
  const toggled = await admin.request(`/api/admin/promotions/${promoId}/toggle`, {
    method: 'PATCH',
    body: { is_active: false },
  });
  assert.equal(toggled.status, 200);
  assert.equal(toggled.json.data.is_active, false);
  assert.equal(toggled.json.data.items[0].sale_price, null);
});
