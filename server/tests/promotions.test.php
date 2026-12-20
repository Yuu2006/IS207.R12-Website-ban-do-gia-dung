<?php
declare(strict_types=1);

// Test hồi quy cho module Chương trình khuyến mãi (migration 030 + seed 020):
// 1. findActivePromotion & ?promotion= chỉ trả sản phẩm đang sale, có original_price > sale_price.
// 2. Validate backend: discount_percent ngoài (0, 90] và ends_at <= starts_at bị từ chối 422.
// 3. sale_price = ROUND(price * (1 - pct/100), 0), đồng bộ đúng khi bật và dọn sạch khi tắt.
// 4. Quyền truy cập: user không phải ADMIN bị requireAdmin() chặn 403.

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../middleware/role-middleware.php';
require_once __DIR__ . '/../models/product-model.php';
require_once __DIR__ . '/../services/promotion-service.php';

function assertSameValue(mixed $expected, mixed $actual, string $label): void
{
    if ($expected !== $actual) {
        fwrite(STDERR, "FAIL [{$label}]: expected " . var_export($expected, true) . ", got " . var_export($actual, true) . "\n");
        exit(1);
    }
}

function assertTrue(bool $cond, string $label): void
{
    if (!$cond) {
        fwrite(STDERR, "FAIL [{$label}]\n");
        exit(1);
    }
}

$pdo = db();

// 1. Kiểm tra chương trình seed 020 đang active và ?promotion= trả đúng sản phẩm đang sale.
$active = findActivePromotion($pdo);
assertTrue($active !== null, 'Active promotion exists');
assertSameValue('le-hoi-cuoi-nam', $active['slug'], 'Active promotion slug');
assertTrue($active['item_count'] >= 10, 'Active promotion has >= 10 items');

$promoProducts = getProducts(['promotion' => 'le-hoi-cuoi-nam'], true);
assertTrue(count($promoProducts) >= 10, 'GET /api/products?promotion= returns >= 10 products');
foreach ($promoProducts as $p) {
    assertTrue($p['sale_price'] !== null && (float) $p['sale_price'] < (float) $p['original_price'], 'Sale price < original price');
    assertTrue((int) $p['discount_percent'] >= 20 && (int) $p['discount_percent'] <= 50, 'Discount percent in 20..50');
}

$paginated = getProductsPaginated(['promotion' => 'le-hoi-cuoi-nam', 'page' => 1, 'page_size' => 15], true);
assertTrue($paginated['pagination']['total_items'] >= 10, 'Paginated search with promotion filter works');

$missing = getProducts(['promotion' => 'slug-khong-ton-tai-999'], true);
assertSameValue(0, count($missing), 'Non-existent promotion slug returns empty list');

// 2. Kiểm tra phân quyền: CUSTOMER/SALES bị chặn 403 bởi requireAdmin().
$_SESSION['principal'] = ['id' => '999999', 'role' => 'SALES', 'status' => 'ACTIVE', 'expiresAt' => time() + 3600];
$denied = false;
try {
    requireAdmin();
} catch (ApiException $e) {
    $denied = ($e->status === 403);
}
assertTrue($denied, 'Non-ADMIN receives 403 from requireAdmin()');

// Đặt phiên ADMIN thật từ DB để ghi audit log hợp lệ.
$adminId = (int) $pdo->query("SELECT id FROM users WHERE role = 'ADMIN' AND is_deleted = 0 ORDER BY id ASC LIMIT 1")->fetchColumn();
assertTrue($adminId > 0, 'At least one ADMIN user exists');
$_SESSION['principal'] = ['id' => (string) $adminId, 'role' => 'ADMIN', 'status' => 'ACTIVE', 'expiresAt' => time() + 3600];

// Tìm 1 SKU đang bán chưa có sale_price để thử nghiệm.
$candidate = $pdo->query("
    SELECT id, price FROM product_variants
    WHERE is_deleted = 0 AND is_active = 1 AND stock_quantity > 0 AND sale_price IS NULL
    ORDER BY id ASC LIMIT 1
")->fetch(PDO::FETCH_ASSOC);
assertTrue($candidate !== false, 'Found a non-sale in-stock SKU for regression test');
$variantId = (int) $candidate['id'];
$basePrice = (float) $candidate['price'];
$testSlug = 'test-promo-regression-' . time();

// 3. Validate % giảm ngoài (0, 90] và ends_at <= starts_at → 422.
foreach ([0, -5, 95] as $badPct) {
    $threw = false;
    try {
        validatePromotionPayload($pdo, [
            'name' => 'Test Invalid Pct',
            'slug' => $testSlug,
            'starts_at' => '2026-12-01',
            'ends_at' => '2027-01-31',
            'items' => [['variant_id' => $variantId, 'discount_percent' => $badPct]],
        ]);
    } catch (ApiException $e) {
        $threw = ($e->status === 422);
    }
    assertTrue($threw, "Reject discount_percent={$badPct} with 422");
}

$badDate = false;
try {
    validatePromotionPayload($pdo, [
        'name' => 'Test Invalid Date',
        'slug' => $testSlug,
        'starts_at' => '2027-02-01',
        'ends_at' => '2026-12-01',
        'items' => [['variant_id' => $variantId, 'discount_percent' => 30]],
    ]);
} catch (ApiException $e) {
    $badDate = ($e->status === 422);
}
assertTrue($badDate, 'Reject ends_at <= starts_at with 422');

// 4. Tạo chương trình hợp lệ (giảm 30%), kiểm tra sale_price = ROUND(price * 0.70, 0), rồi tắt và dọn sạch.
$created = createPromotionService($pdo, [
    'name' => 'Test Promo Regression',
    'slug' => $testSlug,
    'description' => 'Regression check',
    'starts_at' => '2026-12-01',
    'ends_at' => '2027-01-31',
    'is_active' => true,
    'items' => [['variant_id' => $variantId, 'discount_percent' => 30]],
]);
$promoId = (int) $created['id'];
$expectedSale = round($basePrice * 0.70, 0);
assertSameValue((int) $expectedSale, (int) round((float) $created['items'][0]['sale_price']), 'sale_price matches ROUND(price * (1 - pct/100), 0)');

// Kiểm tra truy vấn hiệu lực mà checkout/giỏ hàng đọc từ product_variants.
$effectiveStmt = $pdo->prepare("
    SELECT CASE
        WHEN sale_price IS NOT NULL
         AND (sale_starts_at IS NULL OR sale_starts_at <= UTC_TIMESTAMP())
         AND (sale_ends_at IS NULL OR sale_ends_at >= UTC_TIMESTAMP())
         AND sale_price < price
        THEN sale_price ELSE price
    END AS effective_price
    FROM product_variants WHERE id = ?
");
$effectiveStmt->execute([$variantId]);
assertSameValue((int) $expectedSale, (int) round((float) $effectiveStmt->fetchColumn()), 'Checkout/cart effective price reads sale_price');

// Tắt chương trình → sale_price được dọn về NULL.
$toggled = togglePromotionService($pdo, $promoId, ['is_active' => false]);
assertSameValue(false, $toggled['is_active'], 'Toggle sets is_active=false');
assertSameValue(null, $toggled['items'][0]['sale_price'], 'Toggling off clears sale_price');

// Dọn bản ghi test khỏi promotions và audit_logs để DB sạch.
$pdo->prepare('DELETE FROM promotions WHERE id = ?')->execute([$promoId]);
$pdo->prepare("DELETE FROM audit_logs WHERE entity_type = 'promotion' AND entity_id = ?")->execute([$promoId]);

echo "PASS: all promotion regression checks passed.\n";
