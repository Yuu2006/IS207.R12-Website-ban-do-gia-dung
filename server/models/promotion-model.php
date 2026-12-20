<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

/**
 * Định dạng bản ghi chương trình khuyến mãi sang JSON ổn định.
 */
function formatPromotionRow(array $row): array
{
    return [
        'id' => (int) $row['id'],
        'name' => (string) $row['name'],
        'slug' => (string) $row['slug'],
        'description' => $row['description'] !== null ? (string) $row['description'] : '',
        'starts_at' => (string) $row['starts_at'],
        'ends_at' => (string) $row['ends_at'],
        'is_active' => (int) $row['is_active'] === 1,
        'item_count' => isset($row['item_count']) ? (int) $row['item_count'] : 0,
        'max_discount_percent' => isset($row['max_discount_percent']) && $row['max_discount_percent'] !== null
            ? (float) $row['max_discount_percent']
            : 0.0,
        'created_at' => (string) ($row['created_at'] ?? ''),
        'updated_at' => (string) ($row['updated_at'] ?? ''),
    ];
}

/**
 * Lấy chương trình khuyến mãi đang hoạt động tại thời điểm hiện tại (UTC).
 */
function findActivePromotion(PDO $pdo, ?string $slug = null): ?array
{
    $sql = "
        SELECT
            pr.id,
            pr.name,
            pr.slug,
            pr.description,
            pr.starts_at,
            pr.ends_at,
            pr.is_active,
            pr.created_at,
            pr.updated_at,
            COUNT(pi.id) AS item_count,
            MAX(pi.discount_percent) AS max_discount_percent
        FROM promotions pr
        LEFT JOIN promotion_items pi ON pi.promotion_id = pr.id
        WHERE pr.is_active = 1
          AND pr.starts_at <= UTC_TIMESTAMP()
          AND pr.ends_at >= UTC_TIMESTAMP()
    ";
    $params = [];
    if ($slug !== null && $slug !== '') {
        $sql .= ' AND pr.slug = :slug';
        $params['slug'] = $slug;
    }
    $sql .= ' GROUP BY pr.id ORDER BY pr.starts_at DESC, pr.id DESC LIMIT 1';

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    return $row ? formatPromotionRow($row) : null;
}

/**
 * Lấy toàn bộ chương trình khuyến mãi cho trang quản trị.
 */
function listAllPromotions(PDO $pdo): array
{
    $sql = "
        SELECT
            pr.id,
            pr.name,
            pr.slug,
            pr.description,
            pr.starts_at,
            pr.ends_at,
            pr.is_active,
            pr.created_at,
            pr.updated_at,
            COUNT(pi.id) AS item_count,
            MAX(pi.discount_percent) AS max_discount_percent
        FROM promotions pr
        LEFT JOIN promotion_items pi ON pi.promotion_id = pr.id
        GROUP BY pr.id
        ORDER BY pr.created_at DESC, pr.id DESC
    ";
    $rows = $pdo->query($sql)->fetchAll(PDO::FETCH_ASSOC);
    return array_map('formatPromotionRow', $rows);
}

/**
 * Lấy chi tiết chương trình khuyến mãi kèm danh sách SKU tham gia.
 */
function findPromotionWithItemsById(PDO $pdo, int $id): ?array
{
    $stmt = $pdo->prepare("
        SELECT
            pr.id,
            pr.name,
            pr.slug,
            pr.description,
            pr.starts_at,
            pr.ends_at,
            pr.is_active,
            pr.created_at,
            pr.updated_at,
            COUNT(pi.id) AS item_count,
            MAX(pi.discount_percent) AS max_discount_percent
        FROM promotions pr
        LEFT JOIN promotion_items pi ON pi.promotion_id = pr.id
        WHERE pr.id = :id
        GROUP BY pr.id
        LIMIT 1
    ");
    $stmt->execute(['id' => $id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        return null;
    }

    $promotion = formatPromotionRow($row);
    $itemStmt = $pdo->prepare("
        SELECT
            pi.variant_id,
            pi.discount_percent,
            pv.sku,
            pv.variant_name,
            pv.price,
            pv.sale_price,
            pv.stock_quantity,
            p.id AS product_id,
            p.product_code,
            p.name AS product_name
        FROM promotion_items pi
        INNER JOIN product_variants pv ON pv.id = pi.variant_id
        INNER JOIN products p ON p.id = pv.product_id
        WHERE pi.promotion_id = :promotion_id
        ORDER BY p.name ASC, pv.sku ASC
    ");
    $itemStmt->execute(['promotion_id' => $id]);
    $promotion['items'] = array_map(static function (array $item): array {
        return [
            'variant_id' => (int) $item['variant_id'],
            'product_id' => (int) $item['product_id'],
            'product_code' => (string) $item['product_code'],
            'product_name' => (string) $item['product_name'],
            'sku' => (string) $item['sku'],
            'variant_name' => (string) $item['variant_name'],
            'price' => (string) $item['price'],
            'sale_price' => $item['sale_price'] !== null ? (string) $item['sale_price'] : null,
            'stock_quantity' => (int) $item['stock_quantity'],
            'discount_percent' => (float) $item['discount_percent'],
        ];
    }, $itemStmt->fetchAll(PDO::FETCH_ASSOC));

    return $promotion;
}

/**
 * Kiểm tra slug chương trình đã tồn tại ở bản ghi khác hay chưa.
 */
function promotionSlugExists(PDO $pdo, string $slug, ?int $excludeId = null): bool
{
    $sql = 'SELECT 1 FROM promotions WHERE slug = :slug';
    $params = ['slug' => $slug];
    if ($excludeId !== null) {
        $sql .= ' AND id <> :exclude_id';
        $params['exclude_id'] = $excludeId;
    }
    $sql .= ' LIMIT 1';
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    return $stmt->fetchColumn() !== false;
}

/**
 * Đồng bộ lại giá sale cho các SKU bị gỡ khỏi chương trình hoặc khi chương trình tắt.
 * Nếu SKU còn thuộc chương trình active khác, giữ/cập nhật theo chương trình đó; ngược lại xóa sale_price.
 */
function resyncDetachedPromotionVariants(PDO $pdo, array $variantIds, int $excludePromotionId): void
{
    $variantIds = array_values(array_unique(array_filter(array_map('intval', $variantIds), static fn (int $v): bool => $v > 0)));
    if ($variantIds === []) {
        return;
    }

    $findOther = $pdo->prepare("
        SELECT pi.discount_percent, pr.starts_at, pr.ends_at
        FROM promotion_items pi
        INNER JOIN promotions pr ON pr.id = pi.promotion_id
        WHERE pi.variant_id = :variant_id
          AND pr.id <> :exclude_id
          AND pr.is_active = 1
          AND pr.ends_at >= UTC_TIMESTAMP()
        ORDER BY pr.starts_at DESC, pr.id DESC
        LIMIT 1
    ");
    $applyOther = $pdo->prepare("
        UPDATE product_variants
        SET sale_price = ROUND(price * (1 - :pct / 100), 0),
            sale_starts_at = :starts_at,
            sale_ends_at = :ends_at
        WHERE id = :variant_id AND is_deleted = 0
    ");
    $clearSale = $pdo->prepare("
        UPDATE product_variants
        SET sale_price = NULL,
            sale_starts_at = NULL,
            sale_ends_at = NULL
        WHERE id = :variant_id AND is_deleted = 0
    ");

    foreach ($variantIds as $variantId) {
        $findOther->execute(['variant_id' => $variantId, 'exclude_id' => $excludePromotionId]);
        $other = $findOther->fetch(PDO::FETCH_ASSOC);
        if ($other) {
            $applyOther->execute([
                'pct' => $other['discount_percent'],
                'starts_at' => $other['starts_at'],
                'ends_at' => $other['ends_at'],
                'variant_id' => $variantId,
            ]);
        } else {
            $clearSale->execute(['variant_id' => $variantId]);
        }
    }
}

/**
 * Đồng bộ sale_price, sale_starts_at, sale_ends_at cho các SKU thuộc một chương trình đang bật.
 */
function syncActivePromotionVariants(PDO $pdo, int $promotionId, string $startsAt, string $endsAt): void
{
    $stmt = $pdo->prepare("
        UPDATE product_variants pv
        INNER JOIN promotion_items pi ON pi.variant_id = pv.id
        SET
            pv.sale_price = ROUND(pv.price * (1 - pi.discount_percent / 100), 0),
            pv.sale_starts_at = :starts_at,
            pv.sale_ends_at = :ends_at
        WHERE pi.promotion_id = :promotion_id
          AND pv.is_deleted = 0
    ");
    $stmt->execute([
        'starts_at' => $startsAt,
        'ends_at' => $endsAt,
        'promotion_id' => $promotionId,
    ]);
}

/**
 * Kiểm tra danh sách variant_id đều tồn tại và đang hoạt động.
 */
function findExistingActiveVariantIds(PDO $pdo, array $variantIds): array
{
    $variantIds = array_values(array_unique(array_filter(array_map('intval', $variantIds), static fn (int $v): bool => $v > 0)));
    if ($variantIds === []) {
        return [];
    }
    $placeholders = implode(',', array_fill(0, count($variantIds), '?'));
    $stmt = $pdo->prepare("SELECT id FROM product_variants WHERE is_deleted = 0 AND is_active = 1 AND id IN ({$placeholders})");
    $stmt->execute($variantIds);
    return array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
}

/**
 * Danh sách SKU đang bán để ADMIN chọn khi cấu hình chương trình khuyến mãi.
 */
function listPromotionSkuOptions(PDO $pdo, string $keyword = ''): array
{
    $sql = "
        SELECT
            pv.id AS variant_id,
            pv.sku,
            pv.variant_name,
            pv.price,
            pv.sale_price,
            pv.stock_quantity,
            p.id AS product_id,
            p.product_code,
            p.name AS product_name,
            c.name AS category_name
        FROM product_variants pv
        INNER JOIN products p ON p.id = pv.product_id
        INNER JOIN categories c ON c.id = p.category_id
        WHERE pv.is_deleted = 0
          AND pv.is_active = 1
          AND p.is_deleted = 0
          AND p.is_active = 1
    ";
    $params = [];
    if ($keyword !== '') {
        $like = '%' . addcslashes($keyword, '%_\\') . '%';
        $sql .= ' AND (pv.sku LIKE :kw_sku OR p.product_code LIKE :kw_code OR p.name LIKE :kw_name)';
        $params['kw_sku'] = $like;
        $params['kw_code'] = $like;
        $params['kw_name'] = $like;
    }
    $sql .= ' ORDER BY pv.stock_quantity DESC, p.name ASC, pv.sku ASC LIMIT 200';

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    return array_map(static function (array $row): array {
        return [
            'variant_id' => (int) $row['variant_id'],
            'product_id' => (int) $row['product_id'],
            'product_code' => (string) $row['product_code'],
            'product_name' => (string) $row['product_name'],
            'category_name' => (string) $row['category_name'],
            'sku' => (string) $row['sku'],
            'variant_name' => (string) $row['variant_name'],
            'price' => (string) $row['price'],
            'sale_price' => $row['sale_price'] !== null ? (string) $row['sale_price'] : null,
            'stock_quantity' => (int) $row['stock_quantity'],
        ];
    }, $stmt->fetchAll(PDO::FETCH_ASSOC));
}
