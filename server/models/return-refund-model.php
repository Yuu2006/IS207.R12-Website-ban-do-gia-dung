<?php
declare(strict_types=1);

namespace HomeCare\OrderApi;

final class ReturnRefundModel
{
    public function __construct(private readonly \PDO $pdo) {}

    // Filter and paginate return requests without loading order lines for every row.
    public function page(array $filters): array
    {
        $where = ['rr.is_deleted = 0', 'o.is_deleted = 0'];
        $values = [];
        if ($filters['status'] !== '') { $where[] = 'rr.status = ?'; $values[] = strtoupper($filters['status']); }
        if ($filters['severity'] !== '') { $where[] = 'rr.severity = ?'; $values[] = strtoupper($filters['severity']); }
        if ($filters['search'] !== '') {
            $where[] = "(o.order_code LIKE ? ESCAPE '=' OR u.full_name LIKE ? ESCAPE '=')";
            $term = '%' . strtr($filters['search'], ['=' => '==', '%' => '=%', '_' => '=_']) . '%';
            array_push($values, $term, $term);
        }
        $clause = implode(' AND ', $where);
        $count = $this->pdo->prepare('SELECT COUNT(*) FROM order_return_requests rr JOIN orders o ON o.id = rr.order_id JOIN users u ON u.id = rr.customer_id WHERE ' . $clause);
        $count->execute($values);
        $total = (int) $count->fetchColumn();
        $offset = ($filters['page'] - 1) * $filters['pageSize'];
        $statement = $this->pdo->prepare('SELECT rr.id, rr.order_id, rr.status, rr.issue_category, rr.severity, rr.reason, rr.created_at, rr.updated_at,
            o.order_code, o.order_status, o.payment_status, o.payment_method, o.total_amount, u.full_name AS customer_name
            FROM order_return_requests rr JOIN orders o ON o.id = rr.order_id JOIN users u ON u.id = rr.customer_id
            WHERE ' . $clause . ' ORDER BY rr.created_at DESC, rr.id DESC LIMIT ? OFFSET ?');
        foreach ($values as $index => $value) $statement->bindValue($index + 1, $value, \PDO::PARAM_STR);
        $statement->bindValue(count($values) + 1, $filters['pageSize'], \PDO::PARAM_INT);
        $statement->bindValue(count($values) + 2, $offset, \PDO::PARAM_INT);
        $statement->execute();
        $items = array_map(fn ($row) => [
            'id' => (string) $row['id'], 'orderId' => (string) $row['order_id'], 'orderCode' => $row['order_code'],
            'status' => strtolower($row['status']), 'issueCategory' => $row['issue_category'], 'severity' => $row['severity'] === null ? null : strtolower($row['severity']),
            'reason' => $row['reason'], 'createdAt' => orderIsoDate($row['created_at']), 'updatedAt' => orderIsoDate($row['updated_at']),
            'customerName' => $row['customer_name'], 'orderStatus' => strtolower($row['order_status']), 'paymentStatus' => strtolower($row['payment_status']),
            'paymentMethod' => $row['payment_method'], 'totalAmount' => orderMoney($row['total_amount']),
        ], $statement->fetchAll(\PDO::FETCH_ASSOC));
        return ['items' => $items, 'pagination' => ['page' => $filters['page'], 'pageSize' => $filters['pageSize'], 'totalItems' => $total, 'totalPages' => (int) ceil($total / $filters['pageSize'])]];
    }

    // Load one request, its immutable order lines, decision audit, receipt checklist and refund ledger.
    public function detail(string $id): array
    {
        $statement = $this->pdo->prepare('SELECT rr.*, o.order_code, o.order_status, o.payment_status, o.payment_method, o.total_amount, o.placed_at,
            o.recipient_name, o.recipient_phone, o.shipping_address, u.full_name AS customer_name, r.amount AS refund_amount,
            r.status AS refund_status, r.created_at AS refund_created_at
            FROM order_return_requests rr JOIN orders o ON o.id = rr.order_id JOIN users u ON u.id = rr.customer_id
            LEFT JOIN order_simulated_refunds r ON r.return_request_id = rr.id
            WHERE rr.id = ? AND rr.is_deleted = 0 AND o.is_deleted = 0');
        $statement->execute([$id]);
        $row = $statement->fetch(\PDO::FETCH_ASSOC);
        if (!$row) throw new ApiException(404, 'RETURN_NOT_FOUND', 'Không tìm thấy yêu cầu trả hàng.');
        $lines = $this->pdo->prepare('SELECT id, variant_id, sku, product_name, variant_name, unit_price, quantity, line_total, image_url FROM order_items WHERE order_id = ? AND is_deleted = 0 ORDER BY id');
        $lines->execute([$row['order_id']]);
        $items = array_map(fn ($item) => ['orderItemId' => (string) $item['id'], 'skuId' => (string) $item['variant_id'], 'skuCode' => $item['sku'],
            'productName' => $item['product_name'], 'variantName' => $item['variant_name'], 'unitPrice' => orderMoney($item['unit_price']),
            'quantity' => (int) $item['quantity'], 'lineTotal' => orderMoney($item['line_total']), 'imageUrl' => $item['image_url'] ?? ''], $lines->fetchAll(\PDO::FETCH_ASSOC));
        $returnItemsQuery = $this->pdo->prepare('SELECT ri.order_item_id, ri.quantity, ri.resalable_quantity, oi.variant_id, oi.product_name, oi.sku, oi.unit_price
            FROM order_return_request_items ri JOIN order_items oi ON oi.id = ri.order_item_id
            WHERE ri.return_request_id = ? ORDER BY ri.id');
        $returnItemsQuery->execute([$id]);
        $returnItems = array_map(static fn(array $item): array => [
            'orderItemId' => (string) $item['order_item_id'], 'skuId' => (string) $item['variant_id'], 'skuCode' => $item['sku'],
            'productName' => $item['product_name'], 'unitPrice' => orderMoney($item['unit_price']), 'quantity' => (int) $item['quantity'],
            'resalableQuantity' => $item['resalable_quantity'] === null ? null : (int) $item['resalable_quantity'],
        ], $returnItemsQuery->fetchAll(\PDO::FETCH_ASSOC));
        $photosQuery = $this->pdo->prepare('SELECT photo_url FROM order_return_photos WHERE return_request_id = ? ORDER BY sort_order, id');
        $photosQuery->execute([$id]);
        $checklist = $row['inspection_checklist'] === null ? null : json_decode($row['inspection_checklist'], true, 32, JSON_THROW_ON_ERROR);
        $historyStatement = $this->pdo->prepare('SELECT h.from_status, h.to_status, h.action, h.actor_role, h.note, h.details, h.changed_at, u.full_name AS actor_name
            FROM order_return_status_history h JOIN users u ON u.id = h.actor_id
            WHERE h.return_request_id = ? ORDER BY h.changed_at, h.id');
        $historyStatement->execute([$id]);
        $history = array_map(static function (array $event): array {
            return [
                'fromStatus' => $event['from_status'] === null ? null : strtolower($event['from_status']),
                'toStatus' => strtolower($event['to_status']), 'action' => strtolower($event['action']),
                'actorRole' => $event['actor_role'], 'actorName' => $event['actor_name'], 'note' => $event['note'],
                'details' => $event['details'] === null ? null : json_decode($event['details'], true, 32, JSON_THROW_ON_ERROR),
                'changedAt' => orderIsoDate($event['changed_at']),
            ];
        }, $historyStatement->fetchAll(\PDO::FETCH_ASSOC));
        return [
            'id' => (string) $row['id'], 'orderId' => (string) $row['order_id'], 'status' => strtolower($row['status']),
            'issueCategory' => $row['issue_category'], 'severity' => $row['severity'] === null ? null : strtolower($row['severity']),
            'reason' => $row['reason'], 'triageNote' => $row['triage_note'], 'decisionReason' => $row['decision_reason'],
            'createdAt' => orderIsoDate($row['created_at']), 'updatedAt' => orderIsoDate($row['updated_at']),
            'triagedAt' => $row['triaged_at'] === null ? null : orderIsoDate($row['triaged_at']),
            'managerDecidedAt' => $row['manager_decided_at'] === null ? null : orderIsoDate($row['manager_decided_at']),
            'receivedAt' => $row['received_at'] === null ? null : orderIsoDate($row['received_at']), 'inspectionChecklist' => $checklist,
            'returnItems' => $returnItems, 'photos' => array_column($photosQuery->fetchAll(\PDO::FETCH_ASSOC), 'photo_url'),
            'refundAmount' => $row['refund_amount'] === null ? null : orderMoney($row['refund_amount']),
            'refundMethod' => $row['refund_status'] === null ? null : $row['payment_method'],
            'refundStatus' => $row['refund_status'] === null ? null : strtolower($row['refund_status']),
            'refundCreatedAt' => $row['refund_created_at'] === null ? null : orderIsoDate($row['refund_created_at']),
            'history' => $history,
            'customer' => ['name' => $row['customer_name'], 'phone' => $row['recipient_phone']],
            'order' => ['code' => $row['order_code'], 'status' => strtolower($row['order_status']), 'paymentStatus' => strtolower($row['payment_status']),
                'paymentMethod' => $row['payment_method'], 'totalAmount' => orderMoney($row['total_amount']), 'placedAt' => orderIsoDate($row['placed_at']),
                'shippingAddress' => $row['shipping_address'], 'items' => $items],
        ];
    }

    // Lock a request before applying triage, approval or warehouse receipt.
    public function lock(string $id): array
    {
        if (!$this->pdo->inTransaction()) throw new \LogicException('Return lock requires a transaction.');
        $statement = $this->pdo->prepare('SELECT * FROM order_return_requests WHERE id = ? AND is_deleted = 0 FOR UPDATE');
        $statement->execute([$id]);
        $row = $statement->fetch(\PDO::FETCH_ASSOC);
        if (!$row) throw new ApiException(404, 'RETURN_NOT_FOUND', 'Không tìm thấy yêu cầu trả hàng.');
        return $row;
    }

    public function triage(array $request, array $actor, string $severity, string $note): void
    {
        $status = $severity === 'MINOR' ? 'REJECTED' : 'PENDING_MANAGER';
        $decision = $severity === 'MINOR' ? 'Mức độ nhẹ không chuyển duyệt hoàn hàng. ' . $note : null;
        $statement = $this->pdo->prepare('UPDATE order_return_requests SET severity = ?, triage_note = ?, triaged_by = ?, triaged_at = UTC_TIMESTAMP(), status = ?, decision_reason = ? WHERE id = ? AND status = \'REQUESTED\'');
        $statement->execute([$severity, $note, $actor['id'], $status, $decision, $request['id']]);
        if ($statement->rowCount() !== 1) throw new ApiException(409, 'RETURN_STATE_CONFLICT', 'Yêu cầu trả hàng đã được xử lý.');
        $this->recordHistory((string) $request['id'], 'REQUESTED', $status, 'SALES_TRIAGE', $actor, $note, ['severity' => $severity]);
    }

    public function decide(array $request, array $actor, string $decision, string $reason): void
    {
        $status = $decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
        $statement = $this->pdo->prepare('UPDATE order_return_requests SET status = ?, manager_decided_by = ?, manager_decided_at = UTC_TIMESTAMP(), decision_reason = ? WHERE id = ? AND status = \'PENDING_MANAGER\'');
        $statement->execute([$status, $actor['id'], $reason, $request['id']]);
        if ($statement->rowCount() !== 1) throw new ApiException(409, 'RETURN_STATE_CONFLICT', 'Yêu cầu không còn chờ quản lý duyệt.');
        $this->recordHistory((string) $request['id'], 'PENDING_MANAGER', $status, 'ADMIN_DECISION', $actor, $reason, ['decision' => $decision]);
    }

    // Every line of the order with the quantity this return request covers (0 when not returned).
    public function refundLines(string $returnId, string $orderId): array
    {
        $statement = $this->pdo->prepare('SELECT oi.unit_price, oi.quantity, COALESCE(ri.quantity, 0) AS returned_quantity
            FROM order_items oi LEFT JOIN order_return_request_items ri ON ri.order_item_id = oi.id AND ri.return_request_id = ?
            WHERE oi.order_id = ? AND oi.is_deleted = 0 ORDER BY oi.id');
        $statement->execute([$returnId, $orderId]);
        return $statement->fetchAll(\PDO::FETCH_ASSOC);
    }

    // Record receipt, restock of resalable units and the computed simulated refund atomically after warehouse inspection.
    public function receiveAndRefund(array $return, array $order, array $actor, array $payment, array $checklist, array $resalableQuantities, int $amount): int
    {
        $returnItemsQuery = $this->pdo->prepare('SELECT ri.order_item_id, ri.quantity, oi.variant_id FROM order_return_request_items ri JOIN order_items oi ON oi.id = ri.order_item_id WHERE ri.return_request_id = ? ORDER BY oi.variant_id, oi.id FOR UPDATE');
        $returnItemsQuery->execute([$return['id']]);
        $returnItems = $returnItemsQuery->fetchAll(\PDO::FETCH_ASSOC);
        $submitted = [];
        foreach ($resalableQuantities as $item) $submitted[$item['orderItemId']] = $item['resalableQuantity'];
        if (count($returnItems) !== count($submitted)) throw new ApiException(422, 'RETURN_INSPECTION_LINES', 'Cần đánh giá số lượng nhập lại cho mọi dòng hàng đã yêu cầu.');
        $updateReturnItem = $this->pdo->prepare('UPDATE order_return_request_items SET resalable_quantity = ? WHERE return_request_id = ? AND order_item_id = ?');
        $stockUpdate = $this->pdo->prepare('UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?');
        $stockRead = $this->pdo->prepare('SELECT stock_quantity FROM product_variants WHERE id = ? FOR UPDATE');
        $movement = $this->pdo->prepare('INSERT INTO inventory_movements (variant_id, order_item_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, note, performed_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        foreach ($returnItems as $item) {
            $orderItemId = (string) $item['order_item_id'];
            if (!array_key_exists($orderItemId, $submitted) || $submitted[$orderItemId] > (int) $item['quantity']) {
                throw new ApiException(422, 'RETURN_INSPECTION_LINES', 'Số lượng nhập lại phải nằm trong số lượng đã yêu cầu.');
            }
            $resalable = $submitted[$orderItemId];
            $updateReturnItem->execute([$resalable, $return['id'], $orderItemId]);
            if ($resalable === 0) continue;
            $stockRead->execute([$item['variant_id']]);
            $before = $stockRead->fetchColumn();
            if ($before === false || (int) $before + $resalable > 4294967295) throw new ApiException(409, 'RETURN_RESTOCK_CONFLICT', 'Không thể cập nhật tồn kho cho sản phẩm trả về.');
            $stockUpdate->execute([$resalable, $item['variant_id']]);
            $movement->execute([$item['variant_id'], $orderItemId, 'RETURN_RESTOCK', $resalable, $before, (int) $before + $resalable,
                'RETURN-' . $return['id'] . '-ITEM-' . $orderItemId . '-RESTOCK', 'Hàng trả đã được kho xác nhận đủ điều kiện bán lại.', $actor['id']]);
        }
        $insert = $this->pdo->prepare("INSERT INTO order_simulated_refunds (order_id, return_request_id, payment_id, amount, status, recorded_by, created_at) VALUES (?, ?, ?, ?, 'SIMULATED', ?, UTC_TIMESTAMP())");
        $insert->execute([$order['id'], $return['id'], $payment['id'], $amount, $actor['id']]);
        // A refund below the order total (partial return) keeps the rest as collected revenue.
        $refundStatus = $amount < orderMoney($order['total_amount']) ? 'PARTIALLY_REFUNDED' : 'REFUNDED';
        $paymentUpdate = $this->pdo->prepare("UPDATE payments SET status = ? WHERE id = ? AND status = 'PAID'");
        $paymentUpdate->execute([$refundStatus, $payment['id']]);
        if ($paymentUpdate->rowCount() !== 1) throw new ApiException(409, 'PAYMENT_CONFLICT', 'Khoản thanh toán đã thay đổi.');
        $orderUpdate = $this->pdo->prepare("UPDATE orders SET payment_status = ?, refund_required = FALSE, version = version + 1 WHERE id = ? AND version = ? AND payment_status = 'PAID'");
        $orderUpdate->execute([$refundStatus, $order['id'], $order['version']]);
        if ($orderUpdate->rowCount() !== 1) throw new ApiException(409, 'PAYMENT_CONFLICT', 'Trạng thái thanh toán của đơn đã thay đổi.');
        // The ledger event carries the amount actually refunded, not the original payment amount.
        (new PaymentModel($this->pdo))->audit(array_replace($payment, ['amount' => $amount]), $actor, 'REFUND_SIMULATED', 'SIM-REFUND:' . $payment['id'], 'Hoàn tiền mô phỏng sau khi kho kiểm nhận hàng trả.');
        $checklistJson = json_encode($checklist, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        $requestUpdate = $this->pdo->prepare("UPDATE order_return_requests SET status = 'REFUNDED', received_by = ?, received_at = UTC_TIMESTAMP(), inspection_checklist = ?, updated_at = UTC_TIMESTAMP() WHERE id = ? AND status = 'APPROVED'");
        $requestUpdate->execute([$actor['id'], $checklistJson, $return['id']]);
        if ($requestUpdate->rowCount() !== 1) throw new ApiException(409, 'RETURN_STATE_CONFLICT', 'Yêu cầu trả hàng đã thay đổi.');
        // Mark only the returned units; a request saved before 025 has no lines and still covers the whole order.
        $returnedDeviceCount = 0;
        if ($returnItems === []) {
            $returnedDevices = $this->pdo->prepare("UPDATE owned_devices d
                JOIN order_items oi ON oi.id = d.order_item_id
                SET d.status = 'RETURNED', d.return_request_id = ?, d.returned_at = UTC_TIMESTAMP(), d.returned_by = ?
                WHERE oi.order_id = ? AND oi.is_deleted = 0 AND d.status IN ('ACTIVE', 'ARCHIVED')");
            $returnedDevices->execute([$return['id'], $actor['id'], $order['id']]);
            $returnedDeviceCount = $returnedDevices->rowCount();
        } else {
            foreach ($returnItems as $item) {
                $returnedDevices = $this->pdo->prepare("UPDATE owned_devices SET status = 'RETURNED', return_request_id = ?, returned_at = UTC_TIMESTAMP(), returned_by = ?
                    WHERE order_item_id = ? AND status IN ('ACTIVE', 'ARCHIVED') ORDER BY unit_number DESC LIMIT " . (int) $item['quantity']);
                $returnedDevices->execute([$return['id'], $actor['id'], $item['order_item_id']]);
                $returnedDeviceCount += $returnedDevices->rowCount();
            }
        }
        $this->recordHistory((string) $return['id'], 'APPROVED', 'REFUNDED', 'WAREHOUSE_RECEIVED_AND_REFUNDED', $actor, $checklist['notes'], ['checklist' => $checklist, 'returnItems' => $resalableQuantities, 'refundAmount' => $amount, 'refundStatus' => 'SIMULATED', 'returnedDeviceCount' => $returnedDeviceCount]);
        return $returnedDeviceCount;
    }

    // Write the transition event in the same transaction as the state mutation.
    private function recordHistory(string $id, string $from, string $to, string $action, array $actor, ?string $note, ?array $details = null): void
    {
        $statement = $this->pdo->prepare('INSERT INTO order_return_status_history (return_request_id, from_status, to_status, action, actor_id, actor_role, note, details, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())');
        $statement->execute([$id, $from, $to, $action, $actor['id'], $actor['role'], $note, $details === null ? null : json_encode($details, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
    }
}
