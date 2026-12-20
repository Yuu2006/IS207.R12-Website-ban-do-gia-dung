<?php
declare(strict_types=1);
namespace HomeCare\OrderApi;

// Caller owns key -> order -> payment locks and the surrounding transaction.
final class CodDepositModel
{
    public function __construct(private readonly \PDO $pdo) {}

    // Refuse checkout before migration; do not silently create a large COD without its deposit.
    public function assertReady(): void
    {
        $query = $this->pdo->query("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'orders' AND column_name IN ('deposit_amount','deposit_status','deposit_expires_at','deposit_paid_at','deposit_verified_by')");
        if ((int) $query->fetchColumn() !== 5) throw new ApiException(503, 'DEPOSIT_SCHEMA_NOT_READY', 'Cần áp migration 029 để đặt đơn COD có cọc.');
    }

    // Snapshot terms and the exact beneficiary in the same checkout transaction.
    public function initialize(string $id, array $plan): void
    {
        $this->pdo->prepare("UPDATE orders SET deposit_amount = ?, deposit_status = 'PENDING', deposit_expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR) WHERE id = ?")->execute([$plan['amount'], $id]);
    }

    // A paid flag is insufficient: the audited bank amount and actor must match the snapshot.
    public function assertReceived(array $order, array $payment): void
    {
        $deposit = codDepositSummary($order);
        if (!$deposit || $order['deposit_status'] !== 'PAID' || empty($order['deposit_paid_at']) || empty($order['deposit_verified_by'])) throw new ApiException(409, 'DEPOSIT_NOT_PAID', 'Cần xác nhận đã nhận đủ cọc trước khi xử lý đơn.');
        $query = $this->pdo->prepare("SELECT amount, actor_id, reference_code FROM payment_events WHERE payment_id = ? AND event_type = 'DEPOSIT_PAID'");
        $query->execute([$payment['id']]); $events = $query->fetchAll(\PDO::FETCH_ASSOC);
        if (count($events) !== 1 || orderMoney($events[0]['amount']) !== $deposit['amount'] || (string) $events[0]['actor_id'] !== (string) $order['deposit_verified_by'] || !str_starts_with($events[0]['reference_code'] ?? '', 'BANK:')) throw new ApiException(409, 'PAYMENT_CONFLICT', 'Bằng chứng nhận cọc không khớp snapshot.');
    }

    // This is partial receipt only; the parent payment remains UNPAID until delivery balance is collected.
    public function receive(array $order, array $payment, array $actor, string $reference, string $reason): void
    {
        if ($order['order_status'] !== 'PENDING' || $order['deposit_status'] !== 'PENDING' || strtotime($order['deposit_expires_at'] . ' UTC') <= time()) throw new ApiException(409, 'DEPOSIT_NOT_PENDING', 'Đơn không còn chờ cọc hoặc đã quá hạn 24 giờ. Không xác nhận; cần đối soát tiền vào.');
        $query = $this->pdo->prepare("UPDATE orders SET deposit_status = 'PAID', deposit_paid_at = UTC_TIMESTAMP(), deposit_verified_by = ?, version = version + 1 WHERE id = ? AND deposit_status = 'PENDING' AND deposit_expires_at > UTC_TIMESTAMP()");
        $query->execute([$actor['id'], $order['id']]);
        if ($query->rowCount() !== 1) throw new ApiException(409, 'DEPOSIT_NOT_PENDING', 'Cọc đã thay đổi hoặc hết hạn.');
        (new PaymentModel($this->pdo))->audit($payment, $actor, 'DEPOSIT_PAID', $reference, $reason, orderMoney($order['deposit_amount']));
        (new \NotificationModel($this->pdo))->create((int) $order['customer_id'], 'deposit:' . $order['id'] . ':paid', 'ORDER', 'Đã xác nhận tiền cọc', 'Đã nhận cọc cho đơn #' . $order['order_code'] . '. Phần còn lại thanh toán khi nhận hàng.', '/orders/' . $order['id']);
    }

    // Cancellation does not erase bank receipt evidence; paid deposits remain refundable by ADMIN.
    public function cancelUnpaid(array $order, bool $expired = false): void
    {
        if (($order['deposit_status'] ?? '') !== 'PENDING') return;
        $this->pdo->prepare("UPDATE orders SET deposit_status = ? WHERE id = ? AND deposit_status = 'PENDING'")->execute([$expired ? 'EXPIRED' : 'CANCELLED', $order['id']]);
    }

    // Refund only the deposit actually received, once. No bank API or additional stock change.
    public function refund(array $order, array $payment, array $actor, string $reason): void
    {
        $this->assertReceived($order, $payment);
        $query = $this->pdo->prepare("UPDATE orders SET deposit_status = 'REFUNDED', payment_status = 'REFUNDED', refund_required = 0, version = version + 1 WHERE id = ? AND order_status = 'CANCELLED' AND deposit_status = 'PAID' AND payment_status = 'UNPAID' AND version = ?");
        $query->execute([$order['id'], $order['version']]);
        if ($query->rowCount() !== 1) throw new ApiException(409, 'REFUND_NOT_ALLOWED', 'Chỉ hoàn cọc cho đơn đã hủy và chưa giao.');
        $this->pdo->prepare("UPDATE payments SET status = 'REFUNDED' WHERE id = ? AND status = 'UNPAID'")->execute([$payment['id']]);
        (new PaymentModel($this->pdo))->audit($payment, $actor, 'DEPOSIT_REFUND_SIMULATED', 'SIM-DEPOSIT-REFUND:' . $payment['id'], $reason, orderMoney($order['deposit_amount']));
        (new \NotificationModel($this->pdo))->create((int) $order['customer_id'], 'deposit:' . $order['id'] . ':refunded', 'ORDER', 'Đã hoàn cọc mô phỏng', 'Đã ghi nhận hoàn toàn bộ tiền cọc cho đơn #' . $order['order_code'] . '. Không có giao dịch hoàn tiền ngân hàng thực tế.', '/orders/' . $order['id']);
    }

    // Bounded candidates; every worker rechecks expiry and state under the order lock.
    public function expiringIds(): array
    {
        return $this->pdo->query("SELECT id FROM orders WHERE is_deleted = 0 AND payment_method = 'COD' AND deposit_status = 'PENDING' AND order_status = 'PENDING' AND inventory_state = 'RESERVED' AND deposit_expires_at <= UTC_TIMESTAMP() ORDER BY deposit_expires_at, id LIMIT 100")->fetchAll(\PDO::FETCH_COLUMN);
    }
}
