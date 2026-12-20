<?php
declare(strict_types=1);
namespace HomeCare\OrderApi;

// Whole VND, rounded up so a fractional 20% requirement cannot be underpaid.
function codDepositPlan(int $total, string $method): ?array
{
    if ($method !== 'COD' || $total <= 100000000) return null;
    $deposit = intdiv($total, 5) + ($total % 5 === 0 ? 0 : 1);
    return ['required' => true, 'threshold' => 100000000, 'percent' => 20, 'amount' => $deposit,
        'remainingAmount' => $total - $deposit, 'holdHours' => 24];
}

// Snapshot fields apply only to new orders; never infer a deposit for historical COD orders.
function codDepositSummary(array $order): ?array
{
    $amount = orderMoney($order['deposit_amount'] ?? 0);
    if ($amount === 0) return null;
    $status = $order['deposit_status'];
    if ($order['payment_method'] !== 'COD' || !in_array($status, ['PENDING', 'PAID', 'CANCELLED', 'EXPIRED', 'REFUNDED'], true) || $amount >= orderMoney($order['total_amount'])) throw new ApiException(409, 'PAYMENT_CONFLICT', 'Snapshot cọc không hợp lệ.');
    return ['required' => true, 'amount' => $amount, 'remainingAmount' => orderMoney($order['total_amount']) - $amount,
        'status' => strtolower($status), 'expiresAt' => orderIsoDate($order['deposit_expires_at']),
        'paidAt' => empty($order['deposit_paid_at']) ? null : orderIsoDate($order['deposit_paid_at'])];
}
