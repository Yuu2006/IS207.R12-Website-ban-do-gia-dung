<?php
declare(strict_types=1);

namespace HomeCare\OrderApi;

interface VnpayPaymentServiceInterface
{
    public function getAttempt(array $principal, string $paymentCode): array;
}

final class VnpayPaymentService implements VnpayPaymentServiceInterface
{
    public function __construct(private readonly OrderModel $orders) {}

    // The browser return only resolves an attempt owned by the current customer; it cannot settle it.
    public function getAttempt(array $principal, string $paymentCode): array
    {
        $this->orders->requireActor($principal, ['CUSTOMER']);
        $paymentCode = orderText($paymentCode, 'paymentCode', 1, 80);
        $paymentModel = new PaymentModel($this->orders->pdo);
        $row = $paymentModel->findOwnedVnpayAttempt($paymentCode, (string) $principal['id']);
        if ($row) {
            return ['targetType' => 'order', 'orderId' => (string) $row['order_id'], 'orderCode' => $row['order_code'], 'paymentStatus' => strtolower($row['status']),
                'orderStatus' => strtolower($row['order_status']), 'expiresAt' => $row['expires_at'] === null ? null : orderIsoDate($row['expires_at']), 'refundRequired' => (bool) $row['refund_required']];
        }
        $rentalRow = $paymentModel->findOwnedRentalVnpayAttempt($paymentCode, (string) $principal['id']);
        if ($rentalRow) {
            $mappedPaymentStatus = match ($rentalRow['status']) {
                'DEPOSIT_REFUNDED' => 'refunded',
                default => strtolower((string) $rentalRow['status']),
            };
            $mappedOrderStatus = match ($rentalRow['rental_status']) {
                'PENDING_PAYMENT', 'PENDING_CONFIRM', 'CONFIRMED_PENDING' => 'pending',
                'CONFIRMED' => 'confirmed',
                'DELIVERED', 'OVERDUE', 'RETURNED', 'INSPECTED' => 'delivered',
                'CLOSED' => 'completed',
                'CANCELLED' => 'cancelled',
                default => 'pending',
            };
            return [
                'targetType' => 'rental',
                'rentalId' => (string) $rentalRow['rental_order_id'],
                'rentalStatus' => $rentalRow['rental_status'],
                'orderId' => (string) $rentalRow['rental_order_id'],
                'orderCode' => $rentalRow['rental_code'],
                'paymentStatus' => $mappedPaymentStatus,
                'orderStatus' => $mappedOrderStatus,
                'expiresAt' => $rentalRow['expires_at'] === null ? null : orderIsoDate($rentalRow['expires_at']),
                'refundRequired' => false,
            ];
        }
        throw new ApiException(404, 'PAYMENT_ATTEMPT_NOT_FOUND', 'Không tìm thấy kết quả thanh toán.');
    }
}
