<?php
declare(strict_types=1);

require_once __DIR__ . '/../services/warranty-rules.php';
require_once __DIR__ . '/../middleware/role-middleware.php';

// Truy vấn yêu cầu bảo hành/sửa chữa (repair_*) qua PDO. Không xử lý HTTP; quyền xem do service truyền vào qua $scope.
final class RepairModel
{
    // Cột cho phép cập nhật qua updateRequest(); tên cột luôn lấy từ danh sách này, không từ client.
    private const UPDATABLE = ['status', 'assigned_technician_id', 'appointment_date', 'appointment_slot', 'warranty_decision', 'diagnosis',
        'is_replacement', 'replacement_variant_id', 'replacement_movement_id', 'replacement_warranty_id', 'defective_received_at', 'completed_at', 'returned_at'];
    private const DETAIL_SELECT = "SELECT r.*, w.warranty_code, w.starts_at AS warranty_starts_at, w.expires_at AS warranty_expires_at, w.generation AS warranty_generation,
            d.id AS device_id, d.product_name_snapshot, d.sku_snapshot, d.serial_number, d.variant_id AS device_variant_id,
            c.full_name AS customer_name, c.phone AS customer_phone, t.full_name AS technician_name,
            nw.warranty_code AS new_warranty_code, nw.expires_at AS new_warranty_expires_at
        FROM repair_requests r
        JOIN warranties w ON w.id = r.warranty_id
        JOIN owned_devices d ON d.id = w.owned_device_id
        JOIN users c ON c.id = r.customer_id
        LEFT JOIN users t ON t.id = r.assigned_technician_id
        LEFT JOIN warranties nw ON nw.id = r.replacement_warranty_id";

    public function __construct(private PDO $pdo) {}

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    // Chạy callback trong một transaction, rollback khi có lỗi.
    public function transaction(callable $work): mixed
    {
        $this->pdo->beginTransaction();
        try {
            $result = $work();
            $this->pdo->commit();
            return $result;
        } catch (Throwable $error) {
            if ($this->pdo->inTransaction()) $this->pdo->rollBack();
            throw $error;
        }
    }

    // Đối chiếu phiên với tài khoản hiện tại: còn hoạt động và vẫn đúng vai trò.
    public function requireActor(?array $principal, array $roles): array
    {
        $principal = requireRole($principal, $roles);
        $statement = $this->pdo->prepare("SELECT id, role, full_name, phone FROM users WHERE id = ? AND status = 'ACTIVE' AND is_deleted = 0");
        $statement->execute([$principal['id']]);
        $user = $statement->fetch(PDO::FETCH_ASSOC);
        if (!$user) throw new ApiException('Tài khoản không còn hoạt động.', 401);
        if ($user['role'] !== $principal['role']) throw new ApiException('Quyền tài khoản đã thay đổi. Vui lòng đăng nhập lại.', 403);
        return $user;
    }

    public function findByIdempotency(int $customerId, string $key): ?int
    {
        $statement = $this->pdo->prepare('SELECT id FROM repair_requests WHERE customer_id = ? AND idempotency_key = ?');
        $statement->execute([$customerId, $key]);
        $id = $statement->fetchColumn();
        return $id === false ? null : (int) $id;
    }

    // Khóa phiếu của đúng khách để chặn hai yêu cầu cùng lúc cho một thiết bị.
    public function lockWarrantyForCustomer(int $warrantyId, int $customerId): ?array
    {
        $statement = $this->pdo->prepare("SELECT w.id, w.warranty_code, w.starts_at, w.expires_at, w.owned_device_id, d.product_name_snapshot
            FROM warranties w JOIN owned_devices d ON d.id = w.owned_device_id
            WHERE w.id = ? AND w.customer_id = ? AND w.status = 'ACTIVE' AND w.is_deleted = 0 AND d.status IN ('ACTIVE', 'ARCHIVED') FOR UPDATE");
        $statement->execute([$warrantyId, $customerId]);
        return $statement->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    public function openRequestFor(int $warrantyId): ?array
    {
        $statement = $this->pdo->prepare('SELECT id, request_code FROM repair_requests WHERE open_warranty_id = ?');
        $statement->execute([$warrantyId]);
        return $statement->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    public function findAddress(int $customerId, int $addressId): ?array
    {
        $statement = $this->pdo->prepare('SELECT id, recipient_name, phone, address_line, ward, district, province FROM addresses WHERE id = ? AND user_id = ? AND is_deleted = 0');
        $statement->execute([$addressId, $customerId]);
        return $statement->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    // Chèn yêu cầu mới; trả null nếu mã trùng để service sinh mã khác. Lỗi unique khác (yêu cầu mở/idempotency) được ném lại.
    public function insertRequest(array $values): ?int
    {
        $statement = $this->pdo->prepare("INSERT INTO repair_requests
            (request_code, warranty_id, customer_id, problem_description, repair_method, preferred_date, preferred_time_slot, address_id, service_address, paid_repair_accepted, idempotency_key, status, warranty_decision)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', 'UNDECIDED')");
        try {
            $statement->execute([$values['code'], $values['warrantyId'], $values['customerId'], $values['description'], $values['method'], $values['preferredDate'], $values['preferredSlot'],
                $values['addressId'], $values['serviceAddress'], $values['paidAccepted'] ? 1 : 0, $values['idempotencyKey']]);
        } catch (PDOException $error) {
            if ((int) ($error->errorInfo[1] ?? 0) === 1062 && str_contains((string) ($error->errorInfo[2] ?? ''), 'request_code')) return null;
            throw $error;
        }
        return (int) $this->pdo->lastInsertId();
    }

    public function insertMedia(int $requestId, int $uploadedBy, array $urls): void
    {
        $statement = $this->pdo->prepare("INSERT INTO repair_media (repair_request_id, uploaded_by, file_url, media_type, purpose) VALUES (?, ?, ?, 'IMAGE', 'PROBLEM')");
        foreach ($urls as $url) $statement->execute([$requestId, $uploadedBy, $url]);
    }

    public function addHistory(int $requestId, ?int $changedBy, ?string $role, ?string $from, string $to, ?string $note): void
    {
        $this->pdo->prepare('INSERT INTO repair_status_history (repair_request_id, changed_by, actor_role, from_status, status, note, changed_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())')
            ->execute([$requestId, $changedBy, $role, $from, $to, $note]);
    }

    // Đọc một yêu cầu (kèm phiếu/thiết bị/khách) và khóa hàng để chuyển trạng thái an toàn.
    public function lockRequest(int $id): ?array
    {
        $statement = $this->pdo->prepare(self::DETAIL_SELECT . ' WHERE r.id = ? AND r.is_deleted = 0 FOR UPDATE');
        $statement->execute([$id]);
        return $statement->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    // Đọc một yêu cầu không khóa; $scope giới hạn theo vai trò (null = không giới hạn).
    public function findRequest(int $id, array $scope): ?array
    {
        [$clause, $params] = $this->scopeClause($scope);
        $statement = $this->pdo->prepare(self::DETAIL_SELECT . ' WHERE r.id = ? AND r.is_deleted = 0' . $clause);
        $statement->execute([$id, ...$params]);
        return $statement->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    // Cập nhật cột trong danh sách cho phép và luôn tăng version; trả số hàng đổi.
    public function updateRequest(int $id, array $columns): int
    {
        $sets = [];
        $params = [];
        foreach ($columns as $column => $value) {
            if (!in_array($column, self::UPDATABLE, true)) throw new InvalidArgumentException('Cột không được phép cập nhật: ' . $column);
            $sets[] = $column . ' = ?';
            $params[] = $value;
        }
        $statement = $this->pdo->prepare('UPDATE repair_requests SET ' . implode(', ', $sets) . ', version = version + 1 WHERE id = ?');
        $statement->execute([...$params, $id]);
        return $statement->rowCount();
    }

    public function activeTechnician(int $id): ?array
    {
        $statement = $this->pdo->prepare("SELECT id, full_name FROM users WHERE id = ? AND role = 'TECHNICIAN' AND status = 'ACTIVE' AND is_deleted = 0");
        $statement->execute([$id]);
        return $statement->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    // Kỹ thuật viên đang hoạt động kèm số việc chưa đóng, để SALES chọn khi phân công.
    public function technicians(): array
    {
        $statement = $this->pdo->query("SELECT u.id, u.full_name,
                (SELECT COUNT(*) FROM repair_requests r WHERE r.assigned_technician_id = u.id AND r.is_deleted = 0 AND r.status NOT IN ('RETURNED', 'CANCELLED', 'REJECTED', 'CLOSED_UNREPAIRED', 'COMPLETED')) AS open_jobs
            FROM users u WHERE u.role = 'TECHNICIAN' AND u.status = 'ACTIVE' AND u.is_deleted = 0 ORDER BY u.full_name, u.id");
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }

    // Trang danh sách đã lọc/phân trang phía server; mọi cột lọc là hằng, giá trị đi qua tham số.
    public function page(array $scope, array $filters, int $page, int $pageSize): array
    {
        [$scopeClause, $params] = $this->scopeClause($scope);
        $where = ['r.is_deleted = 0'];
        if ($scopeClause !== '') $where[] = ltrim(substr($scopeClause, 4));
        if (($filters['status'] ?? '') !== '') { $where[] = 'r.status = ?'; $params[] = $filters['status']; }
        if (($filters['technicianId'] ?? '') !== '') { $where[] = 'r.assigned_technician_id = ?'; $params[] = (int) $filters['technicianId']; }
        if (($filters['fromUtc'] ?? '') !== '') { $where[] = 'r.created_at >= ?'; $params[] = $filters['fromUtc']; }
        if (($filters['toUtc'] ?? '') !== '') { $where[] = 'r.created_at < ?'; $params[] = $filters['toUtc']; }
        if (($filters['q'] ?? '') !== '') {
            $like = '%' . addcslashes($filters['q'], '\\%_') . '%';
            $where[] = '(r.request_code LIKE ? OR w.warranty_code LIKE ? OR c.full_name LIKE ? OR d.product_name_snapshot LIKE ?)';
            array_push($params, $like, $like, $like, $like);
        }
        $from = ' FROM repair_requests r JOIN warranties w ON w.id = r.warranty_id JOIN owned_devices d ON d.id = w.owned_device_id JOIN users c ON c.id = r.customer_id LEFT JOIN users t ON t.id = r.assigned_technician_id WHERE ' . implode(' AND ', $where);
        $count = $this->pdo->prepare('SELECT COUNT(*)' . $from);
        $count->execute($params);
        $total = (int) $count->fetchColumn();
        $statement = $this->pdo->prepare('SELECT r.id, r.request_code, r.status, r.version, r.repair_method, r.warranty_decision, r.is_replacement, r.appointment_date, r.appointment_slot,
                r.assigned_technician_id, r.created_at, r.updated_at, w.warranty_code, d.product_name_snapshot, c.full_name AS customer_name, t.full_name AS technician_name'
            . $from . ' ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?');
        foreach ($params as $index => $value) $statement->bindValue($index + 1, $value, is_int($value) ? PDO::PARAM_INT : PDO::PARAM_STR);
        $statement->bindValue(count($params) + 1, $pageSize, PDO::PARAM_INT);
        $statement->bindValue(count($params) + 2, ($page - 1) * $pageSize, PDO::PARAM_INT);
        $statement->execute();
        return ['rows' => $statement->fetchAll(PDO::FETCH_ASSOC), 'total' => $total];
    }

    public function media(int $requestId): array
    {
        $statement = $this->pdo->prepare('SELECT file_url FROM repair_media WHERE repair_request_id = ? AND is_deleted = 0 ORDER BY id');
        $statement->execute([$requestId]);
        return $statement->fetchAll(PDO::FETCH_COLUMN);
    }

    public function history(int $requestId): array
    {
        $statement = $this->pdo->prepare('SELECT h.id, h.from_status, h.status, h.actor_role, h.note, h.changed_at, u.full_name AS actor_name
            FROM repair_status_history h LEFT JOIN users u ON u.id = h.changed_by WHERE h.repair_request_id = ? AND h.is_deleted = 0 ORDER BY h.changed_at, h.id');
        $statement->execute([$requestId]);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }

    public function workLogs(int $requestId): array
    {
        $statement = $this->pdo->prepare('SELECT l.id, l.work_note, l.minutes_spent, l.logged_at, u.full_name AS technician_name
            FROM repair_work_logs l JOIN users u ON u.id = l.technician_id WHERE l.repair_request_id = ? AND l.is_deleted = 0 ORDER BY l.logged_at, l.id');
        $statement->execute([$requestId]);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }

    public function insertWorkLog(int $requestId, int $technicianId, string $note, ?int $minutes): int
    {
        $this->pdo->prepare('INSERT INTO repair_work_logs (repair_request_id, technician_id, work_note, minutes_spent, logged_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())')
            ->execute([$requestId, $technicianId, $note, $minutes]);
        return (int) $this->pdo->lastInsertId();
    }

    // Báo giá mới nhất của yêu cầu kèm các dòng; $lock dùng khi khách phản hồi.
    public function latestQuote(int $requestId, bool $lock = false): ?array
    {
        $statement = $this->pdo->prepare('SELECT id, version_number, total_amount, status, created_at, responded_at FROM repair_quotes WHERE repair_request_id = ? AND is_deleted = 0 ORDER BY version_number DESC LIMIT 1' . ($lock ? ' FOR UPDATE' : ''));
        $statement->execute([$requestId]);
        $quote = $statement->fetch(PDO::FETCH_ASSOC);
        if (!$quote) return null;
        $lines = $this->pdo->prepare('SELECT description, line_total FROM repair_quote_items WHERE quote_id = ? AND is_deleted = 0 ORDER BY id');
        $lines->execute([$quote['id']]);
        $quote['lines'] = $lines->fetchAll(PDO::FETCH_ASSOC);
        return $quote;
    }

    public function insertQuote(int $requestId, int $createdBy, array $quote): int
    {
        $next = $this->pdo->prepare('SELECT COALESCE(MAX(version_number), 0) + 1 FROM repair_quotes WHERE repair_request_id = ?');
        $next->execute([$requestId]);
        $this->pdo->prepare("INSERT INTO repair_quotes (repair_request_id, version_number, total_amount, status, created_by) VALUES (?, ?, ?, 'PENDING', ?)")
            ->execute([$requestId, (int) $next->fetchColumn(), $quote['total'], $createdBy]);
        $quoteId = (int) $this->pdo->lastInsertId();
        $line = $this->pdo->prepare("INSERT INTO repair_quote_items (quote_id, item_type, description, quantity, unit_price, line_total) VALUES (?, 'SERVICE', ?, 1, ?, ?)");
        foreach ($quote['lines'] as $item) $line->execute([$quoteId, $item['description'], $item['amount'], $item['amount']]);
        return $quoteId;
    }

    public function respondQuote(int $quoteId, string $status): void
    {
        $this->pdo->prepare('UPDATE repair_quotes SET status = ?, responded_at = UTC_TIMESTAMP() WHERE id = ?')->execute([$status, $quoteId]);
    }

    // Khóa hàng SKU và trả tồn hiện tại (null nếu SKU không còn).
    public function lockVariantStock(int $variantId): ?int
    {
        $statement = $this->pdo->prepare('SELECT stock_quantity FROM product_variants WHERE id = ? AND is_deleted = 0 FOR UPDATE');
        $statement->execute([$variantId]);
        $stock = $statement->fetchColumn();
        return $stock === false ? null : (int) $stock;
    }

    // Xuất 1 đơn vị SKU thay thế: giảm tồn và ghi inventory_movements (trước/sau, người, lý do) trong cùng transaction.
    public function issueReplacementStock(int $variantId, int $before, string $referenceCode, string $note, int $performedBy): int
    {
        $this->pdo->prepare('UPDATE product_variants SET stock_quantity = stock_quantity - 1 WHERE id = ? AND stock_quantity >= 1')->execute([$variantId]);
        $this->pdo->prepare("INSERT INTO inventory_movements (variant_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, note, performed_by)
            VALUES (?, 'export', -1, ?, ?, ?, ?, ?)")->execute([$variantId, $before, $before - 1, $referenceCode, $note, $performedBy]);
        return (int) $this->pdo->lastInsertId();
    }

    // Thay máy: đóng phiếu cũ (REPLACED) rồi tạo phiếu mới kế thừa ngày hết hạn, không đặt lại thời hạn.
    public function replaceWarranty(int $oldWarrantyId, string $code): int
    {
        $old = $this->pdo->prepare('SELECT * FROM warranties WHERE id = ? FOR UPDATE');
        $old->execute([$oldWarrantyId]);
        $row = $old->fetch(PDO::FETCH_ASSOC);
        if (!$row) throw new RuntimeException('Không tìm thấy phiếu bảo hành cần thay thế.');
        $this->pdo->prepare("UPDATE warranties SET status = 'REPLACED' WHERE id = ?")->execute([$oldWarrantyId]);
        $this->pdo->prepare("INSERT INTO warranties (warranty_code, order_item_id, unit_number, generation, customer_id, owned_device_id, purchase_date, starts_at, expires_at, status, replaced_from_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)")
            ->execute([$code, $row['order_item_id'], $row['unit_number'], (int) $row['generation'] + 1, $row['customer_id'], $row['owned_device_id'], $row['purchase_date'], $row['starts_at'], $row['expires_at'], $oldWarrantyId]);
        return (int) $this->pdo->lastInsertId();
    }

    // Máy thay thế có số serial mới nên bỏ serial của máy lỗi khỏi hồ sơ thiết bị.
    public function clearDeviceSerial(int $deviceId): void
    {
        $this->pdo->prepare('UPDATE owned_devices SET serial_number = NULL WHERE id = ?')->execute([$deviceId]);
    }

    // WAR-08: số yêu cầu theo trạng thái và thời gian xử lý trung bình (tạo → hoàn tất).
    public function stats(): array
    {
        $byStatus = array_fill_keys(WarrantyRules::STATUSES, 0);
        foreach ($this->pdo->query('SELECT status, COUNT(*) AS total FROM repair_requests WHERE is_deleted = 0 GROUP BY status')->fetchAll(PDO::FETCH_ASSOC) as $row) {
            if (array_key_exists($row['status'], $byStatus)) $byStatus[$row['status']] = (int) $row['total'];
        }
        $average = $this->pdo->query('SELECT COUNT(*) AS total, AVG(TIMESTAMPDIFF(MINUTE, created_at, completed_at)) AS minutes FROM repair_requests WHERE is_deleted = 0 AND completed_at IS NOT NULL')->fetch(PDO::FETCH_ASSOC);
        return ['byStatus' => $byStatus, 'completedCount' => (int) $average['total'], 'averageMinutes' => $average['minutes'] === null ? null : (float) $average['minutes']];
    }

    // Điều kiện xem theo vai trò: khách = của mình, kỹ thuật viên = được giao, kho = yêu cầu đổi máy, SALES/ADMIN = tất cả.
    private function scopeClause(array $scope): array
    {
        return match ($scope['role'] ?? '') {
            'CUSTOMER' => [' AND r.customer_id = ?', [(int) $scope['id']]],
            'TECHNICIAN' => [' AND r.assigned_technician_id = ?', [(int) $scope['id']]],
            'WAREHOUSE' => [' AND r.is_replacement = 1', []],
            'SALES', 'ADMIN' => ['', []],
            default => [' AND 1 = 0', []],
        };
    }
}
