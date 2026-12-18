<?php
declare(strict_types=1);

require_once __DIR__ . '/audit-model.php';
require_once __DIR__ . '/notification-model.php';

/**
 * PDO persistence layer for RENT-01..07 (rental configs, rental orders, availability queries, inspections, extensions).
 */
final class RentalModel
{
    public const OCCUPYING_STATUSES = [
        'PENDING_PAYMENT',
        'PENDING_CONFIRM',
        'CONFIRMED_PENDING',
        'CONFIRMED',
        'DELIVERED',
        'OVERDUE',
    ];

    public const ALL_STATUSES = [
        'PENDING_PAYMENT',
        'PENDING_CONFIRM',
        'CONFIRMED_PENDING',
        'CONFIRMED',
        'DELIVERED',
        'OVERDUE',
        'RETURNED',
        'INSPECTED',
        'CLOSED',
        'CANCELLED',
    ];

    public function __construct(public readonly PDO $pdo) {}

    // Convert MySQL DECIMAL(15,2) whole-VND values to PHP int without float rounding.
    public static function money(mixed $value): int
    {
        if ((!is_string($value) && !is_int($value)) || preg_match('/^(0|[1-9][0-9]*)(?:\.0{1,2})?$/D', (string) $value) !== 1) {
            throw new ApiException('Dữ liệu tiền tệ không hợp lệ.', 503, ['code' => 'RENTAL_DATA_INCOMPATIBLE']);
        }
        $whole = explode('.', (string) $value)[0];
        if (strlen($whole) > 15) {
            throw new ApiException('Giá trị tiền vượt giới hạn.', 503, ['code' => 'RENTAL_DATA_INCOMPATIBLE']);
        }
        return (int) $whole;
    }

    public static function isoUtc(?string $value): ?string
    {
        if ($value === null || $value === '') return null;
        $date = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $value, new DateTimeZone('UTC'));
        if (!$date) return $value;
        return $date->format(DATE_ATOM);
    }

    public function lockVariantForAdmin(int $variantId): ?array
    {
        $stmt = $this->pdo->prepare("
            SELECT pv.id AS variant_id, pv.product_id, pv.sku, pv.variant_name, pv.price, pv.sale_price,
                   pv.stock_quantity, pv.is_active AS variant_active, COALESCE(pv.is_deleted, 0) AS variant_deleted,
                   p.name AS product_name, p.product_code, p.is_active AS product_active, COALESCE(p.is_deleted, 0) AS product_deleted,
                   c.id AS category_id, c.name AS category_name, b.id AS brand_id, b.name AS brand_name
            FROM product_variants pv
            JOIN products p ON p.id = pv.product_id
            JOIN categories c ON c.id = p.category_id
            JOIN brands b ON b.id = p.brand_id
            WHERE pv.id = ? AND COALESCE(pv.is_deleted, 0) = 0 AND COALESCE(p.is_deleted, 0) = 0
            FOR UPDATE
        ");
        $stmt->execute([$variantId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function findConfigByVariant(int $variantId, bool $lock = false): ?array
    {
        $suffix = $lock ? ' FOR UPDATE' : '';
        $stmt = $this->pdo->prepare('SELECT * FROM rental_configs WHERE variant_id = ?' . $suffix);
        $stmt->execute([$variantId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function findRentableVariant(int $variantId): ?array
    {
        $stmt = $this->pdo->prepare("
            SELECT pv.id AS variant_id, pv.product_id, pv.sku, pv.variant_name, pv.price, pv.sale_price,
                   pv.stock_quantity, pv.is_active AS variant_active, COALESCE(pv.is_deleted, 0) AS variant_deleted,
                   p.name AS product_name, p.slug AS product_slug, p.warranty_months,
                   p.is_active AS product_active, COALESCE(p.is_deleted, 0) AS product_deleted,
                   c.id AS category_id, c.name AS category_name, c.is_active AS category_active, COALESCE(c.is_deleted, 0) AS category_deleted,
                   b.id AS brand_id, b.name AS brand_name,
                   (SELECT i.image_url FROM product_images i WHERE i.product_id = p.id AND COALESCE(i.is_deleted, 0) = 0 ORDER BY i.is_primary DESC, i.sort_order ASC, i.id ASC LIMIT 1) AS image_url,
                   rc.id AS config_id, rc.is_enabled, rc.daily_price, rc.monthly_price, rc.deposit_amount,
                   rc.late_fee_per_day, rc.min_days, rc.max_days, rc.rental_pool_quantity, rc.rental_on_hand_quantity
            FROM product_variants pv
            JOIN products p ON p.id = pv.product_id
            JOIN categories c ON c.id = p.category_id
            JOIN brands b ON b.id = p.brand_id
            LEFT JOIN rental_configs rc ON rc.variant_id = pv.id
            WHERE pv.id = ?
        ");
        $stmt->execute([$variantId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    // Read all active bookings for a SKU; FOR UPDATE forces InnoDB current-read to prevent overselling under REPEATABLE READ.
    public function occupyingOrdersForVariant(int $variantId, ?int $excludeRentalId = null, bool $lock = false): array
    {
        $placeholders = implode(',', array_fill(0, count(self::OCCUPYING_STATUSES), '?'));
        $sql = "SELECT id, quantity, start_date, end_date, rental_status
                FROM rental_orders
                WHERE variant_id = ? AND is_deleted = 0 AND rental_status IN ({$placeholders})";
        $params = [$variantId, ...self::OCCUPYING_STATUSES];
        if ($excludeRentalId !== null) {
            $sql .= ' AND id <> ?';
            $params[] = $excludeRentalId;
        }
        if ($lock) {
            $sql .= ' FOR UPDATE';
        }
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function countUnfinishedForVariant(int $variantId, bool $lock = false): int
    {
        $sql = "SELECT COUNT(*) FROM rental_orders WHERE variant_id = ? AND is_deleted = 0 AND rental_status NOT IN ('CANCELLED', 'CLOSED')";
        if ($lock) $sql .= ' FOR UPDATE';
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute([$variantId]);
        return (int) $stmt->fetchColumn();
    }

    public function listPublicRentalProducts(array $filters): array
    {
        $where = [
            'rc.is_enabled = 1',
            'rc.rental_pool_quantity > 0',
            'pv.is_active = 1',
            'COALESCE(pv.is_deleted, 0) = 0',
            'p.is_active = 1',
            'COALESCE(p.is_deleted, 0) = 0',
            'c.is_active = 1',
            'COALESCE(c.is_deleted, 0) = 0',
        ];
        $params = [];

        if ($filters['productId'] !== null) {
            $where[] = 'p.id = ?';
            $params[] = $filters['productId'];
        }
        if ($filters['categoryId'] !== null) {
            $where[] = '(p.category_id = ? OR c.parent_id = ?)';
            $params[] = $filters['categoryId'];
            $params[] = $filters['categoryId'];
        }
        if ($filters['brandIds'] !== []) {
            $placeholders = implode(', ', array_fill(0, count($filters['brandIds']), '?'));
            $where[] = "p.brand_id IN ({$placeholders})";
            array_push($params, ...$filters['brandIds']);
        }
        if ($filters['warrantyMonths'] !== []) {
            $placeholders = implode(', ', array_fill(0, count($filters['warrantyMonths']), '?'));
            $where[] = "p.warranty_months IN ({$placeholders})";
            array_push($params, ...$filters['warrantyMonths']);
        }
        if ($filters['keyword'] !== '') {
            $where[] = '(p.name LIKE ? OR pv.sku LIKE ? OR b.name LIKE ?)';
            $like = '%' . addcslashes($filters['keyword'], '\\%_') . '%';
            $params[] = $like;
            $params[] = $like;
            $params[] = $like;
        }
        if ($filters['minDailyPrice'] !== null) {
            $where[] = 'rc.daily_price >= ?';
            $params[] = $filters['minDailyPrice'];
        }
        if ($filters['maxDailyPrice'] !== null) {
            $where[] = 'rc.daily_price <= ?';
            $params[] = $filters['maxDailyPrice'];
        }

        $clause = ' WHERE ' . implode(' AND ', $where);
        $fromSql = "
            FROM rental_configs rc
            JOIN product_variants pv ON pv.id = rc.variant_id
            JOIN products p ON p.id = pv.product_id
            JOIN categories c ON c.id = p.category_id
            JOIN brands b ON b.id = p.brand_id
        ";

        $countStmt = $this->pdo->prepare("SELECT COUNT(*) {$fromSql} {$clause}");
        $countStmt->execute($params);
        $totalItems = (int) $countStmt->fetchColumn();

        $orderBy = match ($filters['sort']) {
            'price_desc' => 'rc.daily_price DESC, pv.id ASC',
            'newest' => 'rc.updated_at DESC, pv.id DESC',
            default => 'rc.daily_price ASC, pv.id ASC',
        };

        $page = $filters['page'];
        $pageSize = $filters['pageSize'];
        $offset = ($page - 1) * $pageSize;

        $sql = "
            SELECT rc.variant_id, rc.daily_price, rc.monthly_price, rc.deposit_amount, rc.late_fee_per_day,
                   rc.min_days, rc.max_days, rc.rental_pool_quantity, rc.rental_on_hand_quantity,
                   pv.sku, pv.variant_name, pv.price AS retail_price,
                   p.id AS product_id, p.name AS product_name, p.slug AS product_slug, p.warranty_months,
                   c.id AS category_id, c.name AS category_name,
                   b.id AS brand_id, b.name AS brand_name,
                   (SELECT i.image_url FROM product_images i WHERE i.product_id = p.id AND COALESCE(i.is_deleted, 0) = 0 ORDER BY i.is_primary DESC, i.sort_order ASC, i.id ASC LIMIT 1) AS image_url
            {$fromSql}
            {$clause}
            ORDER BY {$orderBy}
            LIMIT {$pageSize} OFFSET {$offset}
        ";
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $catRows = $this->pdo->query("
            SELECT DISTINCT c.id, c.name, c.parent_id
            FROM rental_configs rc
            JOIN product_variants pv ON pv.id = rc.variant_id AND pv.is_active = 1 AND COALESCE(pv.is_deleted, 0) = 0
            JOIN products p ON p.id = pv.product_id AND p.is_active = 1 AND COALESCE(p.is_deleted, 0) = 0
            JOIN categories c ON c.id = p.category_id AND c.is_active = 1 AND COALESCE(c.is_deleted, 0) = 0
            WHERE rc.is_enabled = 1 AND rc.rental_pool_quantity > 0
            ORDER BY c.name ASC
        ")->fetchAll(PDO::FETCH_ASSOC);

        $facetSql = "
            FROM rental_configs rc
            JOIN product_variants pv ON pv.id = rc.variant_id AND pv.is_active = 1 AND COALESCE(pv.is_deleted, 0) = 0
            JOIN products p ON p.id = pv.product_id AND p.is_active = 1 AND COALESCE(p.is_deleted, 0) = 0
            JOIN categories c ON c.id = p.category_id AND c.is_active = 1 AND COALESCE(c.is_deleted, 0) = 0
            JOIN brands b ON b.id = p.brand_id
            WHERE rc.is_enabled = 1 AND rc.rental_pool_quantity > 0
        ";
        $facetParams = [];
        if ($filters['categoryId'] !== null) {
            $facetSql .= ' AND (p.category_id = ? OR c.parent_id = ?)';
            $facetParams[] = $filters['categoryId'];
            $facetParams[] = $filters['categoryId'];
        }

        $brandStmt = $this->pdo->prepare("SELECT b.id, b.name, b.logo_url, COUNT(*) AS item_count {$facetSql} GROUP BY b.id, b.name, b.logo_url ORDER BY b.name ASC");
        $brandStmt->execute($facetParams);
        $brandRows = $brandStmt->fetchAll(PDO::FETCH_ASSOC);

        $warrantyStmt = $this->pdo->prepare("SELECT DISTINCT p.warranty_months {$facetSql} AND p.warranty_months > 0 ORDER BY p.warranty_months ASC");
        $warrantyStmt->execute($facetParams);
        $warrantyRows = $warrantyStmt->fetchAll(PDO::FETCH_COLUMN);

        $priceStmt = $this->pdo->prepare("SELECT MIN(rc.daily_price) AS min_daily_price, MAX(rc.daily_price) AS max_daily_price, COUNT(*) AS item_count {$facetSql}");
        $priceStmt->execute($facetParams);
        $priceRow = $priceStmt->fetch(PDO::FETCH_ASSOC) ?: [];

        $rentableProductIds = array_map('strval', $this->pdo->query("
            SELECT DISTINCT p.id
            FROM rental_configs rc
            JOIN product_variants pv ON pv.id = rc.variant_id AND pv.is_active = 1 AND COALESCE(pv.is_deleted, 0) = 0
            JOIN products p ON p.id = pv.product_id AND p.is_active = 1 AND COALESCE(p.is_deleted, 0) = 0
            JOIN categories c ON c.id = p.category_id AND c.is_active = 1 AND COALESCE(c.is_deleted, 0) = 0
            WHERE rc.is_enabled = 1 AND rc.rental_pool_quantity > 0
            ORDER BY p.id ASC
        ")->fetchAll(PDO::FETCH_COLUMN));

        return [
            'rows' => $rows,
            'categories' => array_map(static fn (array $cat): array => [
                'id' => (string) $cat['id'],
                'name' => $cat['name'],
                'parentId' => $cat['parent_id'] === null ? null : (string) $cat['parent_id'],
            ], $catRows),
            'facets' => [
                'brands' => array_map(static fn (array $brand): array => [
                    'id' => (string) $brand['id'],
                    'name' => $brand['name'],
                    'logoUrl' => $brand['logo_url'] ?: '',
                    'count' => (int) $brand['item_count'],
                ], $brandRows),
                'warranties' => array_values(array_map('intval', $warrantyRows)),
                'minDailyPrice' => $priceRow['min_daily_price'] !== null ? self::money($priceRow['min_daily_price']) : null,
                'maxDailyPrice' => $priceRow['max_daily_price'] !== null ? self::money($priceRow['max_daily_price']) : null,
                'itemCount' => (int) ($priceRow['item_count'] ?? 0),
            ],
            'rentableProductIds' => $rentableProductIds,
            'pagination' => [
                'page' => $page,
                'pageSize' => $pageSize,
                'totalItems' => $totalItems,
                'totalPages' => $totalItems === 0 ? 0 : (int) ceil($totalItems / $pageSize),
            ],
        ];
    }

    public function listAdminConfigs(array $filters): array
    {
        $where = ['COALESCE(pv.is_deleted, 0) = 0', 'COALESCE(p.is_deleted, 0) = 0'];
        $params = [];

        if ($filters['categoryId'] !== null) {
            $where[] = '(p.category_id = ? OR c.parent_id = ?)';
            $params[] = $filters['categoryId'];
            $params[] = $filters['categoryId'];
        }
        if ($filters['enabled'] === '1') {
            $where[] = 'rc.is_enabled = 1';
        } elseif ($filters['enabled'] === '0') {
            $where[] = 'COALESCE(rc.is_enabled, 0) = 0';
        }
        if ($filters['search'] !== '') {
            $where[] = '(pv.sku LIKE ? OR p.name LIKE ? OR p.product_code LIKE ?)';
            $like = '%' . addcslashes($filters['search'], '\\%_') . '%';
            $params[] = $like;
            $params[] = $like;
            $params[] = $like;
        }

        $clause = ' WHERE ' . implode(' AND ', $where);
        $fromSql = "
            FROM product_variants pv
            JOIN products p ON p.id = pv.product_id
            JOIN categories c ON c.id = p.category_id
            JOIN brands b ON b.id = p.brand_id
            LEFT JOIN rental_configs rc ON rc.variant_id = pv.id
        ";

        $countStmt = $this->pdo->prepare("SELECT COUNT(*) {$fromSql} {$clause}");
        $countStmt->execute($params);
        $totalItems = (int) $countStmt->fetchColumn();

        $page = $filters['page'];
        $pageSize = $filters['pageSize'];
        $offset = ($page - 1) * $pageSize;

        $sql = "
            SELECT pv.id AS variant_id, pv.sku, pv.variant_name, pv.price, pv.stock_quantity, pv.is_active AS variant_active,
                   p.id AS product_id, p.product_code, p.name AS product_name, p.is_active AS product_active,
                   c.id AS category_id, c.name AS category_name, b.id AS brand_id, b.name AS brand_name,
                   rc.id AS config_id, COALESCE(rc.is_enabled, 0) AS is_enabled, rc.daily_price, rc.monthly_price,
                   rc.deposit_amount, rc.late_fee_per_day, rc.min_days, rc.max_days,
                   COALESCE(rc.rental_pool_quantity, 0) AS rental_pool_quantity,
                   COALESCE(rc.rental_on_hand_quantity, 0) AS rental_on_hand_quantity,
                   (SELECT COUNT(*) FROM rental_orders ro WHERE ro.variant_id = pv.id AND ro.is_deleted = 0 AND ro.rental_status NOT IN ('CANCELLED', 'CLOSED')) AS active_rental_orders
            {$fromSql}
            {$clause}
            ORDER BY COALESCE(rc.is_enabled, 0) DESC, COALESCE(rc.rental_pool_quantity, 0) DESC, pv.id ASC
            LIMIT {$pageSize} OFFSET {$offset}
        ";
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);

        return [
            'rows' => $stmt->fetchAll(PDO::FETCH_ASSOC),
            'pagination' => [
                'page' => $page,
                'pageSize' => $pageSize,
                'totalItems' => $totalItems,
                'totalPages' => $totalItems === 0 ? 0 : (int) ceil($totalItems / $pageSize),
            ],
        ];
    }

    public function findAdminConfigDetail(int $variantId): ?array
    {
        $stmt = $this->pdo->prepare("
            SELECT pv.id AS variant_id, pv.sku, pv.variant_name, pv.price, pv.stock_quantity, pv.is_active AS variant_active,
                   p.id AS product_id, p.product_code, p.name AS product_name, p.is_active AS product_active,
                   c.id AS category_id, c.name AS category_name, b.id AS brand_id, b.name AS brand_name,
                   rc.id AS config_id, COALESCE(rc.is_enabled, 0) AS is_enabled, rc.daily_price, rc.monthly_price,
                   rc.deposit_amount, rc.late_fee_per_day, rc.min_days, rc.max_days,
                   COALESCE(rc.rental_pool_quantity, 0) AS rental_pool_quantity,
                   COALESCE(rc.rental_on_hand_quantity, 0) AS rental_on_hand_quantity,
                   (SELECT COUNT(*) FROM rental_orders ro WHERE ro.variant_id = pv.id AND ro.is_deleted = 0 AND ro.rental_status NOT IN ('CANCELLED', 'CLOSED')) AS active_rental_orders
            FROM product_variants pv
            JOIN products p ON p.id = pv.product_id
            JOIN categories c ON c.id = p.category_id
            JOIN brands b ON b.id = p.brand_id
            LEFT JOIN rental_configs rc ON rc.variant_id = pv.id
            WHERE pv.id = ? AND COALESCE(pv.is_deleted, 0) = 0 AND COALESCE(p.is_deleted, 0) = 0
        ");
        $stmt->execute([$variantId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function upsertConfig(int $variantId, array $data, int $actorId): void
    {
        $stmt = $this->pdo->prepare("
            INSERT INTO rental_configs (
                variant_id, is_enabled, daily_price, monthly_price, deposit_amount, late_fee_per_day,
                min_days, max_days, rental_pool_quantity, rental_on_hand_quantity, updated_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                is_enabled = VALUES(is_enabled),
                daily_price = VALUES(daily_price),
                monthly_price = VALUES(monthly_price),
                deposit_amount = VALUES(deposit_amount),
                late_fee_per_day = VALUES(late_fee_per_day),
                min_days = VALUES(min_days),
                max_days = VALUES(max_days),
                rental_pool_quantity = VALUES(rental_pool_quantity),
                rental_on_hand_quantity = VALUES(rental_on_hand_quantity),
                updated_by = VALUES(updated_by)
        ");
        $stmt->execute([
            $variantId,
            $data['isEnabled'] ? 1 : 0,
            $data['dailyPrice'],
            $data['monthlyPrice'],
            $data['depositAmount'],
            $data['lateFeePerDay'],
            $data['minDays'],
            $data['maxDays'],
            $data['rentalPoolQuantity'],
            $data['rentalOnHandQuantity'],
            $actorId,
        ]);
    }

    public function recordInventoryMovement(
        int $variantId,
        string $movementType,
        int $quantityChange,
        int $quantityBefore,
        int $quantityAfter,
        string $referenceCode,
        string $note,
        ?int $performedBy,
        ?string $actorRole
    ): int {
        $stmt = $this->pdo->prepare("
            INSERT INTO inventory_movements (
                variant_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, note, performed_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ");
        $stmt->execute([$variantId, $movementType, $quantityChange, $quantityBefore, $quantityAfter, $referenceCode, $note, $performedBy]);
        $movementId = (int) $this->pdo->lastInsertId();
        (new AuditModel($this->pdo))->record($performedBy, $actorRole, 'INVENTORY_' . $movementType, 'inventory_movement', $movementId, [
            'variantId' => $variantId,
            'movementType' => $movementType,
            'quantityChange' => $quantityChange,
            'quantityBefore' => $quantityBefore,
            'quantityAfter' => $quantityAfter,
            'referenceCode' => $referenceCode,
        ]);
        return $movementId;
    }

    public function findCustomerAddress(int $addressId, int $customerId, bool $lock = false): ?array
    {
        $suffix = $lock ? ' FOR UPDATE' : '';
        $stmt = $this->pdo->prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ? AND COALESCE(is_deleted, 0) = 0' . $suffix);
        $stmt->execute([$addressId, $customerId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function findRental(int $rentalId, ?int $customerId = null, bool $lock = false): ?array
    {
        $sql = 'SELECT ro.*, u.full_name AS customer_full_name, u.email AS customer_email
                FROM rental_orders ro
                JOIN users u ON u.id = ro.customer_id
                WHERE ro.id = ? AND ro.is_deleted = 0';
        $params = [$rentalId];
        if ($customerId !== null) {
            $sql .= ' AND ro.customer_id = ?';
            $params[] = $customerId;
        }
        if ($lock) {
            $sql .= ' FOR UPDATE';
        }
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function listRentals(array $filters, ?int $customerId, string $today): array
    {
        $where = ['ro.is_deleted = 0'];
        $params = [];

        if ($customerId !== null) {
            $where[] = 'ro.customer_id = ?';
            $params[] = $customerId;
        }
        if ($filters['status'] !== '') {
            $where[] = 'ro.rental_status = ?';
            $params[] = $filters['status'];
        }
        if ($filters['schedule'] === 'today_delivery') {
            $where[] = "ro.rental_status = 'CONFIRMED' AND ro.start_date <= ?";
            $params[] = $filters['date'] ?: $today;
        } elseif ($filters['schedule'] === 'today_return') {
            $where[] = "ro.rental_status IN ('DELIVERED', 'OVERDUE') AND ro.end_date <= ?";
            $params[] = $filters['date'] ?: $today;
        } elseif ($filters['schedule'] === 'overdue') {
            $where[] = "ro.rental_status = 'OVERDUE'";
        } elseif ($filters['schedule'] === 'pending_action') {
            $where[] = "ro.rental_status IN ('PENDING_CONFIRM', 'CONFIRMED_PENDING', 'RETURNED', 'INSPECTED')";
        } elseif ($filters['schedule'] === 'unpaid_debt') {
            $where[] = 'ro.amount_owed > 0 AND ro.debt_collected_at IS NULL';
        } elseif ($filters['date'] !== '') {
            $where[] = '(ro.start_date = ? OR ro.end_date = ?)';
            $params[] = $filters['date'];
            $params[] = $filters['date'];
        }

        if ($filters['search'] !== '') {
            $where[] = '(ro.rental_code LIKE ? OR ro.recipient_name LIKE ? OR ro.recipient_phone LIKE ? OR ro.sku_snapshot LIKE ? OR ro.product_name_snapshot LIKE ?)';
            $like = '%' . addcslashes($filters['search'], '\\%_') . '%';
            array_push($params, $like, $like, $like, $like, $like);
        }

        $clause = ' WHERE ' . implode(' AND ', $where);
        $countStmt = $this->pdo->prepare("SELECT COUNT(*) FROM rental_orders ro {$clause}");
        $countStmt->execute($params);
        $totalItems = (int) $countStmt->fetchColumn();

        $page = $filters['page'];
        $pageSize = $filters['pageSize'];
        $offset = ($page - 1) * $pageSize;

        $stmt = $this->pdo->prepare("
            SELECT ro.*, u.full_name AS customer_full_name, u.email AS customer_email
            FROM rental_orders ro
            JOIN users u ON u.id = ro.customer_id
            {$clause}
            ORDER BY
                CASE WHEN ro.rental_status = 'OVERDUE' THEN 0 ELSE 1 END ASC,
                ro.placed_at DESC,
                ro.id DESC
            LIMIT {$pageSize} OFFSET {$offset}
        ");
        $stmt->execute($params);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $summary = null;
        if ($customerId === null) {
            $sumStmt = $this->pdo->prepare("
                SELECT
                    SUM(CASE WHEN rental_status IN ('PENDING_CONFIRM', 'CONFIRMED_PENDING') THEN 1 ELSE 0 END) AS pending_confirm,
                    SUM(CASE WHEN rental_status = 'CONFIRMED' AND start_date <= ? THEN 1 ELSE 0 END) AS today_deliveries,
                    SUM(CASE WHEN rental_status IN ('DELIVERED', 'OVERDUE') AND end_date <= ? THEN 1 ELSE 0 END) AS today_returns,
                    SUM(CASE WHEN rental_status = 'OVERDUE' THEN 1 ELSE 0 END) AS overdue_count,
                    SUM(CASE WHEN rental_status = 'RETURNED' THEN 1 ELSE 0 END) AS awaiting_inspection,
                    SUM(CASE WHEN rental_status = 'INSPECTED' THEN 1 ELSE 0 END) AS awaiting_refund,
                    SUM(CASE WHEN amount_owed > 0 AND debt_collected_at IS NULL THEN 1 ELSE 0 END) AS unpaid_debt_count
                FROM rental_orders
                WHERE is_deleted = 0
            ");
            $sumStmt->execute([$today, $today]);
            $sumRow = $sumStmt->fetch(PDO::FETCH_ASSOC) ?: [];
            $summary = [
                'pendingConfirm' => (int) ($sumRow['pending_confirm'] ?? 0),
                'todayDeliveries' => (int) ($sumRow['today_deliveries'] ?? 0),
                'todayReturns' => (int) ($sumRow['today_returns'] ?? 0),
                'overdueCount' => (int) ($sumRow['overdue_count'] ?? 0),
                'awaitingInspection' => (int) ($sumRow['awaiting_inspection'] ?? 0),
                'awaitingRefund' => (int) ($sumRow['awaiting_refund'] ?? 0),
                'unpaidDebtCount' => (int) ($sumRow['unpaid_debt_count'] ?? 0),
            ];
        }

        return [
            'rows' => $rows,
            'summary' => $summary,
            'pagination' => [
                'page' => $page,
                'pageSize' => $pageSize,
                'totalItems' => $totalItems,
                'totalPages' => $totalItems === 0 ? 0 : (int) ceil($totalItems / $pageSize),
            ],
        ];
    }

    public function itemsForRental(int $rentalId): array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM rental_order_items WHERE rental_order_id = ? ORDER BY unit_number ASC');
        $stmt->execute([$rentalId]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function historyForRental(int $rentalId): array
    {
        $stmt = $this->pdo->prepare("
            SELECT h.*, u.full_name AS actor_name
            FROM rental_status_history h
            LEFT JOIN users u ON u.id = h.actor_id
            WHERE h.rental_order_id = ?
            ORDER BY h.id ASC
        ");
        $stmt->execute([$rentalId]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function inspectionForRental(int $rentalId): ?array
    {
        $stmt = $this->pdo->prepare("
            SELECT ri.*, u.full_name AS inspected_by_name
            FROM rental_inspections ri
            LEFT JOIN users u ON u.id = ri.inspected_by
            WHERE ri.rental_order_id = ?
        ");
        $stmt->execute([$rentalId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function extensionsForRental(int $rentalId): array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM rental_extensions WHERE rental_order_id = ? ORDER BY id ASC');
        $stmt->execute([$rentalId]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function paymentsForRental(int $rentalId, bool $lock = false): array
    {
        $suffix = $lock ? ' FOR UPDATE' : '';
        $stmt = $this->pdo->prepare('SELECT * FROM payments WHERE rental_order_id = ? AND COALESCE(is_deleted, 0) = 0 ORDER BY id ASC' . $suffix);
        $stmt->execute([$rentalId]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function appendHistory(int $rentalId, ?string $fromStatus, string $toStatus, ?int $actorId, string $actorRole, ?string $note): void
    {
        $stmt = $this->pdo->prepare('INSERT INTO rental_status_history (rental_order_id, from_status, to_status, actor_id, actor_role, note, created_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())');
        $stmt->execute([$rentalId, $fromStatus, $toStatus, $actorId, $actorRole, $note]);
    }

    public function insertPaymentEvent(int $paymentId, string $eventType, int $amount, ?int $actorId, string $actorRole, ?string $referenceCode, string $reason): void
    {
        $stmt = $this->pdo->prepare('INSERT INTO payment_events (payment_id, event_type, amount, actor_id, actor_role, reference_code, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())');
        $stmt->execute([$paymentId, $eventType, $amount, $actorId, $actorRole, $referenceCode, $reason]);
    }

    public function expiringVnpayRentalIds(): array
    {
        return array_map('intval', $this->pdo->query("
            SELECT id FROM rental_orders
            WHERE rental_status = 'PENDING_PAYMENT' AND payment_expires_at IS NOT NULL AND payment_expires_at <= UTC_TIMESTAMP() AND is_deleted = 0
            ORDER BY payment_expires_at ASC LIMIT 100
        ")->fetchAll(PDO::FETCH_COLUMN));
    }

    public function overdueCandidateRentalIds(string $today): array
    {
        $stmt = $this->pdo->prepare("
            SELECT id FROM rental_orders
            WHERE rental_status = 'DELIVERED' AND end_date < ? AND is_deleted = 0
            ORDER BY end_date ASC LIMIT 100
        ");
        $stmt->execute([$today]);
        return array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
    }

    public function upcomingNotificationCandidates(string $today, string $tomorrow): array
    {
        $stmt = $this->pdo->prepare("
            SELECT id, rental_code, customer_id, product_name_snapshot, start_date, end_date, rental_status
            FROM rental_orders
            WHERE is_deleted = 0
              AND (
                  (rental_status = 'CONFIRMED' AND start_date BETWEEN ? AND ?)
                  OR (rental_status = 'DELIVERED' AND end_date BETWEEN ? AND ?)
              )
            LIMIT 200
        ");
        $stmt->execute([$today, $tomorrow, $today, $tomorrow]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }
}
