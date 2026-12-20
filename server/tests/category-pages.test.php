<?php
declare(strict_types=1);

// Run only against the disposable MySQL container described in docs/api/CATEGORY-PAGES.md.
if (PHP_SAPI !== 'cli' || getenv('CATEGORY_PAGE_TEST') !== 'isolated'
    || getenv('DB_NAME') !== 'homecare_category_test' || getenv('DB_HOST') !== '127.0.0.1') {
    throw new RuntimeException('Refusing a non-isolated test target.');
}
require_once __DIR__ . '/../services/category-page-service.php';
require_once __DIR__ . '/../middleware/role-middleware.php';
$pdo = db();
if ((int) $pdo->query('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchColumn() !== 0) {
    throw new RuntimeException('Test database must be empty.');
}
$schema = file_get_contents(__DIR__ . '/../../database/schema_database.sql');
$schema = explode('-- TEST', $schema, 2)[0];
$pdo->exec($schema);
$pdo->exec(file_get_contents(__DIR__ . '/../db/migrations/022_notifications_audit.sql'));
$pdo->exec(file_get_contents(__DIR__ . '/../db/migrations/031_category_presentations.sql'));
foreach (['008_product_attributes.sql', '009_product_attribute_values.sql', '012_decision_tools.sql'] as $migration) {
    $pdo->exec(file_get_contents(__DIR__ . '/../db/migrations/' . $migration));
}
$pdo->exec("INSERT INTO users (id, full_name, email, password_hash, role) VALUES (1, 'Fixture admin', 'category-test@example.invalid', 'not-a-login-credential', 'ADMIN')");
$pdo->exec("INSERT INTO categories (id, name, slug, parent_id) VALUES
    (1, 'Kitchen', 'nhom-dien-gia-dung', NULL), (2, 'Washer', 'may-giat', 1),
    (3, 'Juicer', 'may-vat-cam', 1), (4, 'Empty', 'empty', NULL), (5, 'Future category', 'future-category', 1)");
$pdo->exec("INSERT INTO brands (id, name, is_active) VALUES (1, 'Brand A', 1), (2, 'Brand B', 1), (3, 'Hidden', 0)");
$pdo->exec("INSERT INTO products (id, category_id, brand_id, product_code, name, slug, warranty_months, is_active) VALUES
    (1, 2, 1, 'CAT-1', 'Washer A', 'washer-a', 24, 1), (2, 2, 2, 'CAT-2', 'Washer B', 'washer-b', 12, 1),
    (3, 3, 1, 'CAT-3', 'Juicer A', 'juicer-a', 12, 1), (4, 2, 3, 'CAT-4', 'Hidden brand', 'hidden-brand', 36, 1),
    (5, 2, 1, 'CAT-5', 'Inactive', 'inactive', 24, 0), (6, 2, 1, 'CAT-6', 'No SKU', 'no-sku', 36, 1),
    (7, 2, 1, 'CAT-7', 'Inactive SKU', 'inactive-sku', 36, 1)");
$pdo->exec("INSERT INTO product_variants (id, product_id, sku, variant_name, price, sale_price, stock_quantity, is_active) VALUES
    (1, 1, 'CAT-S1', 'Standard', 10000000, 8000000, 5, 1), (2, 2, 'CAT-S2', 'Standard', 20000000, NULL, 0, 1),
    (3, 3, 'CAT-S3', 'Standard', 1000000, NULL, 5, 1), (4, 4, 'CAT-S4', 'Standard', 1, NULL, 5, 1),
    (5, 5, 'CAT-S5', 'Standard', 1, NULL, 5, 1), (7, 7, 'CAT-S7', 'Standard', 1, NULL, 5, 0)");
// Fictional FitCheck fixtures stay exclusively in this disposable database.
$pdo->exec("INSERT INTO users (id, full_name, email, password_hash, role) VALUES
    (2, 'Fixture customer', 'fit-owner@example.invalid', 'not-a-login-credential', 'CUSTOMER'),
    (3, 'Other customer', 'fit-other@example.invalid', 'not-a-login-credential', 'CUSTOMER')");
$pdo->exec("INSERT INTO room_profiles (id, user_id, name, placement_width_mm) VALUES (1, 2, 'Own room', 650), (2, 3, 'Other room', 900)");
$pdo->exec("INSERT INTO product_attributes (id, category_id, name, attribute_key, data_type, unit) VALUES
    (1, 2, 'Width', 'width_mm', 'number', 'mm'), (2, 3, 'Width', 'width_mm', 'number', 'mm')");
$pdo->exec("INSERT INTO product_attribute_values (product_id, attribute_id, value_number) VALUES (1, 1, 600), (2, 1, 700), (3, 2, 10)");
$pdo->exec("INSERT INTO fit_rules (category_id, rule_key, title, left_source, left_key, operator, right_source, right_key, unit, severity, pass_message, fail_message, missing_message, updated_by) VALUES
    (2, 'width', 'Width fits', 'PRODUCT_ATTRIBUTE', 'width_mm', 'LTE', 'ROOM_FIELD', 'placement_width_mm', 'mm', 'BLOCK', 'Fits', 'Too wide', 'Missing width', 1)");
$checks = 0;
function check(bool $value, string $message): void {
    global $checks;
    if (!$value) throw new RuntimeException($message);
    $checks++;
}
function rejects(callable $work, int $status): void {
    try { $work(); } catch (ApiException $error) { check($error->status === $status, "Expected status $status"); return; }
    throw new RuntimeException("Expected rejection $status");
}
$service = new CategoryPageService($pdo);
$page = $service->page('may-giat', ['category_id' => 3, 'is_active' => 0, 'sort' => 'price_asc']);
check(array_column($page['items'], 'id') === [1, 2], 'Category scope, SKU and brand visibility');
check((int) $page['items'][0]['min_price'] === 8000000, 'Live promotional price');
check($page['category']['name'] === 'Washer', 'Category metadata');
check($page['category']['hero']['url'] === '/category-banners/products/may-giat.webp', 'Exact photo');
check(str_contains($page['category']['hero']['source_url'], 'tgdd.vn'), 'Photo attribution');
check(count($page['facets']['brands']) === 2 && $page['facets']['warranties'] === [12, 24], 'Facets omit invisible products');
check((int) $page['facets']['min_price'] === 8000000 && (int) $page['facets']['max_price'] === 20000000, 'Facet prices match visible category');
foreach ([['brand_id' => '1'], ['warranty_months' => '24'], ['max_price' => '9000000']] as $filters) {
    $filtered = $service->page('may-giat', $filters);
    check(array_column($filtered['items'], 'id') === [1], 'Filtering stays in category');
    check($filtered['facets'] === $page['facets'], 'Facets remain stable while filtering');
}
$fitPage = $service->page('may-giat', ['room_profile_id' => '1', 'category_id' => '3', 'ids' => [2, 3]], 2);
check(array_column($fitPage['items'], 'id') === [1], 'FitCheck matches own profile and cannot override category or trusted product IDs');
check($fitPage['facets'] === $page['facets'], 'FitCheck keeps full-category facets');
check($service->page('may-giat', ['room_profile_id' => '1', 'brand_id' => '2'], 2)['items'] === [], 'FitCheck intersects ordinary filters');
check(array_column($service->page('may-giat', [])['items'], 'id') !== [], 'Clearing FitCheck restores normal category listing');
rejects(fn() => $service->page('may-giat', ['room_profile_id' => '1']), 401);
rejects(fn() => $service->page('may-giat', ['room_profile_id' => '2'], 2), 404);
rejects(fn() => $service->page('may-giat', ['room_profile_id' => '999'], 2), 404);
foreach (['0', '-1', '1,2', '1 OR 1=1', '9999999999999999999999', []] as $invalidRoom) {
    rejects(fn() => $service->page('may-giat', ['room_profile_id' => $invalidRoom], 2), 422);
}
$second = $service->page('may-giat', ['page' => '2', 'page_size' => '1', 'sort' => 'price_asc']);
check(array_column($second['items'], 'id') === [2] && $second['pagination']['total_items'] === 2, 'Pagination');
check($service->page('may-giat', ['page_size' => '999'])['pagination']['page_size'] === 100, 'Page size capped');
check($service->page('may-giat', ['keyword' => 'zzzzzz'])['items'] === [], 'Empty filtered results');
check($service->page('empty', [])['items'] === [], 'Empty category succeeds');
check($service->page('empty', [])['category']['hero']['url'] === '', 'Neutral fallback');
check($service->page('may-vat-cam', [])['category']['hero']['url'] === '/category-banners/products/may-vat-cam.webp', 'Exact photo for a non-featured category');
check($service->page('may-vat-cam', [])['category']['hero']['layout'] === 'product', 'Product composition');
check($service->page('future-category', [])['category']['hero']['inherited'] === true, 'New categories can inherit a parent photo');
foreach ([['page' => '-1'], ['keyword' => []], ['sort' => 'injection'], ['brand_id' => '1 OR 1=1'], ['min_price' => '9', 'max_price' => '1']] as $query) {
    rejects(fn() => $service->page('may-giat', $query), 422);
}
rejects(fn() => $service->page('missing', []), 404);
rejects(fn() => $service->page('../may-giat', []), 404);
$_SESSION['principal'] = ['id' => '1', 'role' => 'ADMIN', 'status' => 'ACTIVE', 'expiresAt' => time() + 3600];
$saved = $service->save(2, ['description' => 'Custom washer copy', 'image_url' => '/categories/tivi.jpg', 'image_position' => 'right center'], 1);
check($saved['description'] === 'Custom washer copy' && $saved['hero']['url'] === '/categories/tivi.jpg', 'Admin metadata round trip');
$partial = $service->save(2, ['credit' => 'Fixture source'], 1);
check($partial['presentation']['description'] === 'Custom washer copy', 'Partial update retains other fields');
check((int) $pdo->query("SELECT COUNT(*) FROM audit_logs WHERE action = 'CATEGORY_PRESENTATION_UPDATED'")->fetchColumn() === 2, 'Metadata edits audited');
foreach ([['image_url' => 'https://untrusted.invalid/photo.jpg'], ['image_url' => '/uploads/banners/' . str_repeat('a', 32) . '.jpg'], ['image_position' => 'url(javascript:bad)'], ['source_url' => 'javascript:bad'], ['description' => []], ['unexpected' => 'x']] as $input) {
    rejects(fn() => $service->save(2, $input, 1), 422);
}
// Audit failure must roll back the banner update in the same transaction.
$_SESSION['principal']['role'] = 'CUSTOMER';
try { $service->save(2, ['description' => 'must roll back'], 1); throw new RuntimeException('Expected audit failure'); }
catch (LogicException) { check($service->presentation(2)['description'] === 'Custom washer copy', 'Atomic audit rollback'); }
foreach (['CUSTOMER', 'SALES', 'WAREHOUSE'] as $role) {
    $_SESSION['principal']['role'] = $role;
    rejects(fn() => requireAdmin(), 403);
}
foreach (['ADMIN', 'SALES', 'WAREHOUSE'] as $role) {
    $_SESSION['principal']['role'] = $role;
    rejects(fn() => requireSessionRole(['CUSTOMER']), 403);
}
unset($_SESSION['principal']);
rejects(fn() => requireSessionRole(['CUSTOMER']), 401);
rejects(fn() => requireAdmin(), 401);
$pdo->exec('UPDATE categories SET is_active = 0 WHERE id = 1');
rejects(fn() => $service->page('may-giat', []), 404);
check($service->presentation(2)['slug'] === 'may-giat', 'Admin can edit a category with hidden parent');
$pdo->exec('UPDATE categories SET is_active = 1 WHERE id = 1');
$pdo->exec('UPDATE categories SET is_deleted = 1 WHERE id = 2');
rejects(fn() => $service->page('may-giat', []), 404);
rejects(fn() => $service->presentation(2), 404);
echo "PASS: $checks category page integration checks on disposable MySQL.\n";
