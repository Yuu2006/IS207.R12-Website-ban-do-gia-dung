import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryPath } from '../src/utils/category-path.js';
import { visibleCategories, groupCategories } from '../src/utils/category-groups.js';
import { loadCategoryProductListing, categoryImageUrl } from '../src/services/category-page-service.js';

test('category navigation supports any catalog slug, including categories beyond featured appliances', () => {
  for (const slug of ['may-giat', 'may-vat-cam', 'may-say-toc', 'noi-chien-khong-dau', 'ban-ui', 'tivi']) {
    assert.equal(categoryPath({ slug }), `/products/category/${slug}`);
  }
  assert.equal(categoryPath({ slug: 'a/b?c' }), '/products/category/a%2Fb%3Fc');
});

test('public category menus exclude inactive, deleted, orphaned and cyclic branches', () => {
  const rows = [
    { id: 1 }, { id: '2', parent_id: 1 }, { id: 3, is_active: 0 },
    { id: 4, parent_id: 3 }, { id: 5, is_deleted: 1 }, { id: 6, parent_id: 99 },
    { id: 7, parent_id: 8 }, { id: 8, parent_id: 7 },
  ];
  assert.deepEqual(visibleCategories(rows).map(row => row.id), [1, '2']);
  assert.deepEqual(groupCategories(rows).map(group => group.items.map(row => row.id)), [['2']]);
});

test('category API adapter fixes scope to the slug and preserves server prices and full-category facets', async () => {
  const originalFetch = globalThis.fetch;
  let requested;
  globalThis.fetch = async url => {
    requested = new URL(url);
    return new Response(JSON.stringify({ success: true, data: {
      category: { id: 34, name: 'Máy vắt cam', slug: 'may-vat-cam', hero: { url: '/uploads/banners/demo.jpg', position: 'right center' } },
      items: [{ id: 1, category_id: 34, name: 'Máy vắt cam A', min_price: '800000', original_price: '1000000', sale_price: '800000', total_stock: 2, variant_count: 1 }],
      pagination: { page: 2, page_size: 15, total_items: 20, total_pages: 2 },
      facets: { brands: [{ id: 2, name: 'B', count: 5 }, { id: 1, name: 'A', count: 15 }], warranties: [12, 24], min_price: '500000', max_price: '3000000' },
    } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const data = await loadCategoryProductListing('may-vat-cam', { category_id: 2, is_active: 0, promotion: 'other', page: 2, sort: 'price_asc', brand_id: '1', room_profile_id: '7' });
    assert.equal(requested.pathname, '/api/catalog/categories/may-vat-cam');
    assert.deepEqual(Object.fromEntries(requested.searchParams), { page: '2', sort: 'price_asc', brand_id: '1', room_profile_id: '7' });
    assert.equal(data.categoryPage.name, 'Máy vắt cam');
    assert.equal(data.products[0].categoryId, 34);
    assert.deepEqual([data.products[0].price, data.products[0].originalPrice, data.products[0].discount], [800000, 1000000, 20]);
    assert.equal(data.pagination.page, 2);
    assert.deepEqual(data.categoryFacets.brands.map(brand => brand.id), ['1', '2']);
    assert.ok(data.categoryFacets.priceBounds.min <= 500000 && data.categoryFacets.priceBounds.max >= 3000000);
    assert.match(data.categoryPage.hero.url, /^https?:\/\/.+\/uploads\/banners\/demo.jpg$/);
    assert.equal(categoryImageUrl('/categories/tivi.jpg'), '/categories/tivi.jpg');
  } finally { globalThis.fetch = originalFetch; }
});

test('category API failures preserve HTTP status for the missing-category screen', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ success: false, message: 'Không tìm thấy danh mục.' }), { status: 404 });
  try { await assert.rejects(loadCategoryProductListing('missing'), failure => failure.status === 404); }
  finally { globalThis.fetch = originalFetch; }
});

test('category hero renders the category breadcrumb, own photo and complete-product composition', async () => {
  const { createServer } = await import('vite');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { MemoryRouter, matchRoutes } = await import('react-router-dom');
  const { fileURLToPath } = await import('node:url');
  const vite = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), cacheDir: '/tmp/category-hero-test-cache', optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' });
  try {
    const { default: Hero } = await vite.ssrLoadModule('/src/components/common/StorefrontPageHero.jsx');
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Hero, {
      title: 'Máy vắt cam', description: 'Đúng loại thiết bị', image: '/category-banners/products/may-vat-cam.webp', imageLayout: 'product',
      breadcrumbs: [{ label: 'Sản phẩm', to: '/products' }, { label: 'Máy vắt cam' }],
    })));
    assert.match(html, /storefront-page-hero--product/);
    assert.match(html, /src="\/category-banners\/products\/may-vat-cam.webp"/);
    assert.match(html, /href="\/products"/);
    assert.match(html, /aria-current="page">Máy vắt cam/);
    assert.match(html, /<h1[^>]*>Máy vắt cam<\/h1>/);
    assert.ok(!html.includes('/categories/tu-lanh.jpg'));
    const neutral = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Hero, { title: 'Rỗng', image: '' })));
    assert.ok(!neutral.includes('<img'));
    const routes = [{ path: '/products/category/:categorySlug', id: 'category' }, { path: '/products/:id', id: 'product' }];
    assert.equal(matchRoutes(routes, '/products/category/may-vat-cam')[0].route.id, 'category');
    assert.equal(matchRoutes(routes, '/products/643')[0].route.id, 'product');
  } finally { await vite.close(); }
});
