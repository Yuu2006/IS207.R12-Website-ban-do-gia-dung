<?php
declare(strict_types=1);

require_once __DIR__ . '/../models/promotion-model.php';
require_once __DIR__ . '/../utils/catalog-audit.php';
require_once __DIR__ . '/../utils/response.php';

/**
 * Chuẩn hóa mốc ngày/giờ (YYYY-MM-DD hoặc YYYY-MM-DD[T ]HH:MM[:SS] theo giờ VN, hoặc ISO có múi giờ) sang UTC DATETIME.
 */
function parsePromotionDatetime(string $raw, bool $endOfDay): ?string
{
    $value = trim($raw);
    if ($value === '') {
        return null;
    }

    $vn = new DateTimeZone('Asia/Ho_Chi_Minh');
    $utc = new DateTimeZone('UTC');

    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) === 1) {
        $dt = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $value . ($endOfDay ? ' 23:59:59' : ' 00:00:00'), $vn);
        if (!$dt || $dt->format('Y-m-d') !== $value) {
            return null;
        }
        return $dt->setTimezone($utc)->format('Y-m-d H:i:s');
    }

    if (preg_match('/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?$/', $value, $m) === 1) {
        $seconds = $m[3] ?? ($endOfDay ? '59' : '00');
        $dt = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', "{$m[1]} {$m[2]}:{$seconds}", $vn);
        if (!$dt || $dt->format('Y-m-d H:i') !== "{$m[1]} {$m[2]}") {
            return null;
        }
        return $dt->setTimezone($utc)->format('Y-m-d H:i:s');
    }

    try {
        $dt = new DateTimeImmutable($value, $utc);
        return $dt->setTimezone($utc)->format('Y-m-d H:i:s');
    } catch (Throwable) {
        return null;
    }
}

/**
 * Kiểm tra dữ liệu tạo/sửa chương trình khuyến mãi ở backend.
 */
function validatePromotionPayload(PDO $pdo, array $input, ?int $excludeId = null): array
{
    $errors = [];

    $name = trim((string) ($input['name'] ?? ''));
    if ($name === '' || mb_strlen($name) < 2 || mb_strlen($name) > 180) {
        $errors['name'] = 'Tên chương trình phải từ 2 đến 180 ký tự.';
    }

    $slug = strtolower(trim((string) ($input['slug'] ?? '')));
    if ($slug === '' || preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug) !== 1 || strlen($slug) > 120) {
        $errors['slug'] = 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang (tối đa 120 ký tự).';
    } elseif (promotionSlugExists($pdo, $slug, $excludeId)) {
        throw new ApiException('Slug chương trình đã tồn tại.', 409, ['slug' => 'Slug đã được sử dụng bởi chương trình khác.']);
    }

    $description = trim((string) ($input['description'] ?? ''));
    if (mb_strlen($description) > 2000) {
        $errors['description'] = 'Mô tả tối đa 2000 ký tự.';
    }

    $startsAt = parsePromotionDatetime((string) ($input['starts_at'] ?? ''), false);
    $endsAt = parsePromotionDatetime((string) ($input['ends_at'] ?? ''), true);
    if ($startsAt === null) {
        $errors['starts_at'] = 'Ngày bắt đầu không hợp lệ.';
    }
    if ($endsAt === null) {
        $errors['ends_at'] = 'Ngày kết thúc không hợp lệ.';
    }
    if ($startsAt !== null && $endsAt !== null && $endsAt <= $startsAt) {
        $errors['ends_at'] = 'Thời gian kết thúc phải sau thời gian bắt đầu.';
    }

    $isActive = array_key_exists('is_active', $input) ? (bool) $input['is_active'] : true;

    $rawItems = $input['items'] ?? [];
    if (!is_array($rawItems)) {
        $errors['items'] = 'Danh sách SKU khuyến mãi phải là mảng.';
        $rawItems = [];
    }

    $normalizedItems = [];
    $seenVariants = [];
    foreach ($rawItems as $index => $row) {
        if (!is_array($row)) {
            $errors["items.{$index}"] = 'Dòng SKU không hợp lệ.';
            continue;
        }
        $variantId = (int) ($row['variant_id'] ?? 0);
        if ($variantId <= 0) {
            $errors["items.{$index}.variant_id"] = 'SKU không hợp lệ.';
            continue;
        }
        if (isset($seenVariants[$variantId])) {
            $errors["items.{$index}.variant_id"] = 'Mỗi SKU chỉ được thêm một lần trong chương trình.';
            continue;
        }
        $seenVariants[$variantId] = true;

        $pctRaw = $row['discount_percent'] ?? null;
        if (!is_numeric($pctRaw)) {
            $errors["items.{$index}.discount_percent"] = 'Phần trăm giảm giá phải là số.';
            continue;
        }
        $pct = round((float) $pctRaw, 2);
        if ($pct <= 0 || $pct > 90) {
            $errors["items.{$index}.discount_percent"] = 'Phần trăm giảm giá phải lớn hơn 0 và không quá 90%.';
            continue;
        }

        $normalizedItems[] = [
            'variant_id' => $variantId,
            'discount_percent' => number_format($pct, 2, '.', ''),
        ];
    }

    if ($normalizedItems !== []) {
        $requestedIds = array_column($normalizedItems, 'variant_id');
        $existingIds = findExistingActiveVariantIds($pdo, $requestedIds);
        $missing = array_diff($requestedIds, $existingIds);
        if ($missing !== []) {
            $errors['items'] = 'Có SKU không tồn tại hoặc đã ngừng bán: ' . implode(', ', $missing);
        }
    }

    if ($errors !== []) {
        throw new ApiException('Dữ liệu chương trình khuyến mãi chưa hợp lệ.', 422, $errors);
    }

    return [
        'name' => $name,
        'slug' => $slug,
        'description' => $description !== '' ? $description : null,
        'starts_at' => $startsAt,
        'ends_at' => $endsAt,
        'is_active' => $isActive ? 1 : 0,
        'items' => $normalizedItems,
    ];
}

/**
 * Tạo mới chương trình khuyến mãi, đồng bộ sale_price cho SKU và ghi audit log.
 */
function createPromotionService(PDO $pdo, array $input): array
{
    $data = validatePromotionPayload($pdo, $input, null);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('
            INSERT INTO promotions (name, slug, description, starts_at, ends_at, is_active)
            VALUES (:name, :slug, :description, :starts_at, :ends_at, :is_active)
        ');
        $stmt->execute([
            'name' => $data['name'],
            'slug' => $data['slug'],
            'description' => $data['description'],
            'starts_at' => $data['starts_at'],
            'ends_at' => $data['ends_at'],
            'is_active' => $data['is_active'],
        ]);
        $promotionId = (int) $pdo->lastInsertId();

        if ($data['items'] !== []) {
            $insertItem = $pdo->prepare('
                INSERT INTO promotion_items (promotion_id, variant_id, discount_percent)
                VALUES (:promotion_id, :variant_id, :discount_percent)
            ');
            foreach ($data['items'] as $item) {
                $insertItem->execute([
                    'promotion_id' => $promotionId,
                    'variant_id' => $item['variant_id'],
                    'discount_percent' => $item['discount_percent'],
                ]);
            }
            if ($data['is_active'] === 1) {
                syncActivePromotionVariants($pdo, $promotionId, $data['starts_at'], $data['ends_at']);
            }
        }

        recordCatalogAudit($pdo, 'PROMOTION_CREATE', 'promotion', $promotionId, [
            'slug' => $data['slug'],
            'name' => $data['name'],
            'is_active' => $data['is_active'] === 1,
            'item_count' => count($data['items']),
        ]);

        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }

    return findPromotionWithItemsById($pdo, $promotionId);
}

/**
 * Cập nhật chương trình khuyến mãi, đồng bộ lại SKU bị thêm/gỡ và ghi audit log.
 */
function updatePromotionService(PDO $pdo, int $id, array $input): array
{
    $existing = findPromotionWithItemsById($pdo, $id);
    if (!$existing) {
        throw new ApiException('Không tìm thấy chương trình khuyến mãi.', 404);
    }

    $data = validatePromotionPayload($pdo, $input, $id);
    $oldVariantIds = array_map(static fn (array $item): int => (int) $item['variant_id'], $existing['items']);
    $newVariantIds = array_column($data['items'], 'variant_id');

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('
            UPDATE promotions
            SET name = :name,
                slug = :slug,
                description = :description,
                starts_at = :starts_at,
                ends_at = :ends_at,
                is_active = :is_active
            WHERE id = :id
        ');
        $stmt->execute([
            'id' => $id,
            'name' => $data['name'],
            'slug' => $data['slug'],
            'description' => $data['description'],
            'starts_at' => $data['starts_at'],
            'ends_at' => $data['ends_at'],
            'is_active' => $data['is_active'],
        ]);

        $pdo->prepare('DELETE FROM promotion_items WHERE promotion_id = :promotion_id')->execute(['promotion_id' => $id]);

        if ($data['items'] !== []) {
            $insertItem = $pdo->prepare('
                INSERT INTO promotion_items (promotion_id, variant_id, discount_percent)
                VALUES (:promotion_id, :variant_id, :discount_percent)
            ');
            foreach ($data['items'] as $item) {
                $insertItem->execute([
                    'promotion_id' => $id,
                    'variant_id' => $item['variant_id'],
                    'discount_percent' => $item['discount_percent'],
                ]);
            }
        }

        if ($data['is_active'] === 1) {
            $removed = array_diff($oldVariantIds, $newVariantIds);
            resyncDetachedPromotionVariants($pdo, $removed, $id);
            syncActivePromotionVariants($pdo, $id, $data['starts_at'], $data['ends_at']);
        } else {
            resyncDetachedPromotionVariants($pdo, array_merge($oldVariantIds, $newVariantIds), $id);
        }

        recordCatalogAudit($pdo, 'PROMOTION_UPDATE', 'promotion', $id, [
            'slug' => $data['slug'],
            'name' => $data['name'],
            'is_active' => $data['is_active'] === 1,
            'item_count' => count($data['items']),
        ]);

        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }

    return findPromotionWithItemsById($pdo, $id);
}

/**
 * Bật/tắt trạng thái chương trình khuyến mãi và đồng bộ giá sale của các SKU liên quan.
 */
function togglePromotionService(PDO $pdo, int $id, array $input): array
{
    $existing = findPromotionWithItemsById($pdo, $id);
    if (!$existing) {
        throw new ApiException('Không tìm thấy chương trình khuyến mãi.', 404);
    }

    $nextActive = array_key_exists('is_active', $input) ? (bool) $input['is_active'] : !$existing['is_active'];
    $variantIds = array_map(static fn (array $item): int => (int) $item['variant_id'], $existing['items']);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('UPDATE promotions SET is_active = :is_active WHERE id = :id');
        $stmt->execute(['is_active' => $nextActive ? 1 : 0, 'id' => $id]);

        if ($nextActive) {
            syncActivePromotionVariants($pdo, $id, $existing['starts_at'], $existing['ends_at']);
        } else {
            resyncDetachedPromotionVariants($pdo, $variantIds, $id);
        }

        recordCatalogAudit($pdo, 'PROMOTION_TOGGLE', 'promotion', $id, [
            'slug' => $existing['slug'],
            'is_active' => $nextActive,
        ]);

        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }

    return findPromotionWithItemsById($pdo, $id);
}
