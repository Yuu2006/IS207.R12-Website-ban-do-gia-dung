<?php
declare(strict_types=1);

// Voucher model - truy vấn bảng vouchers/voucher_usages cho trang quản trị; checkout dùng checkout-runtime-model.
final class VoucherModel
{
    private const COLUMNS = 'v.id, v.code, v.discount_type, v.discount_value, v.min_order_amount, v.max_discount, v.starts_at, v.ends_at, v.usage_limit, v.per_customer_limit, v.used_count, v.is_active, v.updated_at,
        (v.starts_at <= UTC_TIMESTAMP()) AS has_started, (v.ends_at < UTC_TIMESTAMP()) AS has_ended';

    public function __construct(private PDO $pdo) {}

    // shortcut: trả toàn bộ voucher chưa xóa (vài chục mã); thêm phân trang khi số mã lên hàng nghìn.
    public function all(): array
    {
        return $this->pdo->query('SELECT ' . self::COLUMNS . ' FROM vouchers v WHERE v.is_deleted = 0 ORDER BY v.starts_at DESC, v.id DESC')->fetchAll(PDO::FETCH_ASSOC);
    }

    public function find(int $id): ?array
    {
        $statement = $this->pdo->prepare('SELECT ' . self::COLUMNS . ' FROM vouchers v WHERE v.id = ? AND v.is_deleted = 0');
        $statement->execute([$id]);
        return $statement->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    // Mã trùng (kể cả mã đã xóa mềm) bị khóa UNIQUE chặn; service đổi lỗi 23000 thành 409.
    public function create(array $values): int
    {
        $this->pdo->prepare('INSERT INTO vouchers (code, discount_type, discount_value, min_order_amount, max_discount, starts_at, ends_at, usage_limit, per_customer_limit, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$values['code'], $values['discountType'], $values['discountValue'], $values['minOrderAmount'], $values['maxDiscount'], $values['startsAt'], $values['endsAt'], $values['usageLimit'], $values['perCustomerLimit'], $values['isActive'] ? 1 : 0]);
        return (int) $this->pdo->lastInsertId();
    }

    // Không đụng used_count (checkout giữ/nhả lượt); điều kiện SQL chặn hạ tổng lượt xuống dưới số đã dùng kể cả khi có đơn chen vào.
    public function update(int $id, array $values): void
    {
        $this->pdo->prepare('UPDATE vouchers SET discount_type = ?, discount_value = ?, min_order_amount = ?, max_discount = ?, starts_at = ?, ends_at = ?, usage_limit = ?, per_customer_limit = ?, is_active = ?
            WHERE id = ? AND is_deleted = 0 AND (? IS NULL OR used_count <= ?)')
            ->execute([$values['discountType'], $values['discountValue'], $values['minOrderAmount'], $values['maxDiscount'], $values['startsAt'], $values['endsAt'], $values['usageLimit'], $values['perCustomerLimit'], $values['isActive'] ? 1 : 0, $id, $values['usageLimit'], $values['usageLimit']]);
    }

    // Lượt dùng gần nhất kèm mã đơn, khách và số tiền giảm đã snapshot trong đơn.
    public function recentUsages(int $limit): array
    {
        $statement = $this->pdo->prepare('SELECT u.id, u.released_at, v.code, o.order_code, o.discount_amount, COALESCE(o.placed_at, o.created_at) AS created_at, c.full_name AS customer_name
            FROM voucher_usages u JOIN vouchers v ON v.id = u.voucher_id JOIN orders o ON o.id = u.order_id JOIN users c ON c.id = u.customer_id
            ORDER BY u.id DESC LIMIT ' . $limit);
        $statement->execute();
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }
}
