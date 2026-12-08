<?php
declare(strict_types=1);

namespace HomeCare\OrderApi;

// Pure checks for the partial-return refund rule (no database needed).
require_once __DIR__ . '/../utils/order-api.php';

function refundCase(string $name, int $expected, array $order, array $lines): void
{
    $actual = returnRefundAmount($order, $lines);
    if ($actual !== $expected) {
        fwrite(STDERR, "FAIL {$name}: expected {$expected}, got {$actual}\n");
        exit(1);
    }
}

$order = ['subtotal' => '3000000.00', 'discount_amount' => '300000.00', 'shipping_fee' => '30000.00', 'total_amount' => '2730000.00'];
$line = fn (int $price, int $quantity, int $returned): array => ['unit_price' => $price . '.00', 'quantity' => $quantity, 'returned_quantity' => $returned];

refundCase('whole order includes shipping', 2730000, $order, [$line(1000000, 1, 1), $line(1000000, 2, 2)]);
refundCase('one unit pays its voucher share, no shipping', 900000, $order, [$line(1000000, 1, 0), $line(1000000, 2, 1)]);
refundCase('legacy request without lines covers the whole order', 2730000, $order, [$line(1000000, 1, 0), $line(1000000, 2, 0)]);
refundCase('no voucher refunds the line value', 1000000, ['subtotal' => '3000000', 'discount_amount' => '0', 'shipping_fee' => '30000', 'total_amount' => '3030000'], [$line(1000000, 1, 1), $line(1000000, 2, 0)]);
refundCase('voucher share rounds half up', 966666, ['subtotal' => '3000000', 'discount_amount' => '100001', 'shipping_fee' => '0', 'total_amount' => '2899999'], [$line(1000000, 1, 1), $line(1000000, 2, 0)]);

try {
    returnRefundAmount($order, [$line(1000000, 1, 2)]);
    fwrite(STDERR, "FAIL returned quantity above ordered quantity must be rejected\n");
    exit(1);
} catch (ApiException $error) {
    if ($error->errorCode !== 'RETURN_LINES_CONFLICT') throw $error;
}

echo "PASS: partial-return refund amount (whole order, voucher share, legacy, rounding, invalid quantity).\n";
