<?php
declare(strict_types=1);

require_once __DIR__ . '/../services/warranty-rules.php';

// Truy vấn phiếu bảo hành (bảng warranties) qua PDO; không xử lý HTTP hay quyền.
final class WarrantyModel
{
    public function __construct(private PDO $pdo) {}

    // Tạo phiếu thế hệ 1 cho một thiết bị; gọi lại không tạo trùng. Chạy trong transaction hoàn tất đơn.
    public function ensureForDevice(int $deviceId, int $customerId, int $orderItemId, int $unitNumber, int $months, string $purchasedAtUtc, string $startsOn): void
    {
        if ($months < 1) return;
        $exists = $this->pdo->prepare('SELECT id FROM warranties WHERE owned_device_id = ? AND generation = 1');
        $exists->execute([$deviceId]);
        if ($exists->fetchColumn() !== false) return;
        $purchaseDate = (new DateTimeImmutable($purchasedAtUtc, new DateTimeZone('UTC')))->setTimezone(new DateTimeZone(WarrantyRules::TIMEZONE))->format('Y-m-d');
        $insert = $this->pdo->prepare("INSERT INTO warranties (warranty_code, order_item_id, unit_number, generation, customer_id, owned_device_id, purchase_date, starts_at, expires_at, status)
            VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, 'ACTIVE')");
        for ($attempt = 0; $attempt < 5; $attempt++) {
            try {
                $insert->execute([WarrantyRules::newCode('BH', $startsOn), $orderItemId, $unitNumber, $customerId, $deviceId, $purchaseDate, $startsOn, WarrantyRules::addMonths($startsOn, $months)]);
                return;
            } catch (PDOException $error) {
                $duplicate = (string) $error->getCode() === '23000' && (int) ($error->errorInfo[1] ?? 0) === 1062;
                if (!$duplicate) throw $error;
                if (!str_contains((string) ($error->errorInfo[2] ?? ''), 'warranty_code')) return; // đơn vị này đã có phiếu (chạy song song)
            }
        }
        throw new RuntimeException('Không tạo được mã phiếu bảo hành duy nhất.');
    }

    // Ghi một lượt tra cứu và trả số lượt của IP trong 10 phút gần nhất (đã gồm lượt này); dọn bản ghi cũ hơn 1 ngày.
    public function recordLookup(string $ip): int
    {
        $this->pdo->prepare('DELETE FROM warranty_lookup_attempts WHERE created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)')->execute();
        $this->pdo->prepare('INSERT INTO warranty_lookup_attempts (ip_address, created_at) VALUES (?, UTC_TIMESTAMP())')->execute([$ip]);
        $count = $this->pdo->prepare('SELECT COUNT(*) FROM warranty_lookup_attempts WHERE ip_address = ? AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE)');
        $count->execute([$ip]);
        return (int) $count->fetchColumn();
    }

    // Tra cứu công khai theo mã phiếu hoặc serial; chỉ cột cần cho kết quả rút gọn (không có thông tin khách).
    public function findForLookup(?string $code, ?string $serial): ?array
    {
        if ($code !== null) {
            $statement = $this->pdo->prepare('SELECT w.warranty_code, w.starts_at, w.expires_at, w.status, d.product_name_snapshot, d.sku_snapshot
                FROM warranties w JOIN owned_devices d ON d.id = w.owned_device_id WHERE w.warranty_code = ? AND w.is_deleted = 0 LIMIT 1');
            $statement->execute([$code]);
        } else {
            $statement = $this->pdo->prepare("SELECT w.warranty_code, w.starts_at, w.expires_at, w.status, d.product_name_snapshot, d.sku_snapshot
                FROM warranties w JOIN owned_devices d ON d.id = w.owned_device_id WHERE d.serial_number = ? AND w.is_deleted = 0
                ORDER BY (w.status = 'ACTIVE') DESC, w.id DESC LIMIT 1");
            $statement->execute([$serial]);
        }
        return $statement->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    // Phiếu còn hiệu lực của khách kèm yêu cầu đang mở (nếu có); chỉ đọc dữ liệu của chính khách.
    public function forCustomer(int $customerId): array
    {
        $statement = $this->pdo->prepare("SELECT w.id, w.warranty_code, w.starts_at, w.expires_at, w.generation, w.replaced_from_id,
                d.id AS device_id, d.product_name_snapshot, d.sku_snapshot, d.serial_number, d.status AS device_status,
                (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = d.product_id AND pi.is_primary = 1 AND pi.is_deleted = 0 ORDER BY pi.id DESC LIMIT 1) AS image_url,
                r.id AS open_request_id, r.request_code AS open_request_code, r.status AS open_request_status
            FROM warranties w
            JOIN owned_devices d ON d.id = w.owned_device_id
            LEFT JOIN repair_requests r ON r.open_warranty_id = w.id
            WHERE w.customer_id = ? AND w.status = 'ACTIVE' AND w.is_deleted = 0 AND d.status IN ('ACTIVE', 'ARCHIVED')
            ORDER BY w.expires_at ASC, w.id ASC");
        $statement->execute([$customerId]);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }
}
