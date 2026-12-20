<?php
declare(strict_types=1);

// Isolated MySQL integration & two-process concurrency suite for RENT-01..07.
if (
    PHP_SAPI !== 'cli'
    || getenv('ORDER_MYSQL_TEST') !== 'isolated'
    || getenv('DB_HOST') !== '127.0.0.1'
    || getenv('DB_PORT') === '3306'
    || !preg_match('/^homecare_order_test_[0-9]+$/D', getenv('DB_NAME') ?: '')
) {
    exit(1);
}

require_once __DIR__ . '/../utils/response.php';
require_once __DIR__ . '/../utils/order-api.php';
require_once __DIR__ . '/../services/rental-service.php';
require_once __DIR__ . '/../db/setup.php';

use HomeCare\OrderApi\{MysqlCheckoutDependencies, OrderModel, PaymentService, VnpayPaymentService};
use function HomeCare\OrderApi\vnpaySignature;

$pdo = new PDO(
    'mysql:host=127.0.0.1;port=' . getenv('DB_PORT') . ';dbname=' . getenv('DB_NAME') . ';charset=utf8mb4',
    'root',
    '',
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
);
$pdo->exec("SET time_zone = '+00:00'");

putenv('CHECKOUT_SHIPPING_VND=30000');
putenv('CHECKOUT_FREE_SHIPPING_MIN_VND=500000');
putenv('VNPAY_TMN_CODE=TESTCODE');
putenv('VNPAY_HASH_SECRET=isolated-test-secret-not-a-real-credential');
putenv('VNPAY_RETURN_URL=http://localhost:5173/orders/payment-return');

$customerA = ['id' => 1, 'role' => 'CUSTOMER'];
$customerB = ['id' => 2, 'role' => 'CUSTOMER'];
$sales = ['id' => 3, 'role' => 'SALES'];
$admin = ['id' => 4, 'role' => 'ADMIN'];
$warehouse = ['id' => 5, 'role' => 'WAREHOUSE'];

function rentalVerify(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException('RENTAL TEST FAILED: ' . $message);
    }
}

function rentalExpectError(callable $fn, int $expectedStatus, ?string $expectedCode = null): ApiException
{
    try {
        $fn();
    } catch (ApiException $e) {
        rentalVerify($e->status === $expectedStatus, "Expected HTTP {$expectedStatus}, got {$e->status}: {$e->getMessage()}");
        if ($expectedCode !== null) {
            $actualCode = $e->errors['code'] ?? null;
            rentalVerify($actualCode === $expectedCode, "Expected error code {$expectedCode}, got " . var_export($actualCode, true));
        }
        return $e;
    }
    throw new RuntimeException("Expected ApiException HTTP {$expectedStatus}" . ($expectedCode ? " ({$expectedCode})" : '') . ', but succeeded.');
}

function rentalScalar(PDO $pdo, string $sql, array $params = []): mixed
{
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    return $stmt->fetchColumn();
}

function rentalSignedIpn(string $paymentCode, int $amountVnd, string $txnNo, array $overrides = []): array
{
    $payDate = (new DateTimeImmutable('now', new DateTimeZone('Asia/Ho_Chi_Minh')))->format('YmdHis');
    $params = array_replace([
        'vnp_TmnCode' => 'TESTCODE',
        'vnp_TxnRef' => $paymentCode,
        'vnp_Amount' => (string) ($amountVnd * 100),
        'vnp_ResponseCode' => '00',
        'vnp_TransactionStatus' => '00',
        'vnp_TransactionNo' => $txnNo,
        'vnp_PayDate' => $payDate,
    ], $overrides);
    $params['vnp_SecureHash'] = vnpaySignature($params, getenv('VNPAY_HASH_SECRET'));
    return $params;
}

$mode = $argv[1] ?? 'test';

if ($mode === 'init') {
    setupRunFile($pdo, __DIR__ . '/../db/migrations/027_rental_system.sql');
    // Create dedicated test SKUs & customer addresses so prior suite rows remain untouched.
    $pdo->exec("INSERT INTO products (id, category_id, brand_id, product_code, name, slug, warranty_months, is_active)
                VALUES (910, 1, 1, 'RNT-AC-01', 'Máy lạnh Nordik Rental Test 2HP', 'may-lanh-rnt-ac-01', 24, 1)");
    $pdo->exec("INSERT INTO product_variants (id, product_id, sku, variant_name, price, stock_quantity, is_active)
                VALUES
                  (9101, 910, 'RNT-SKU-MAIN', 'Tiêu chuẩn', 15000000, 10, 1),
                  (9102, 910, 'RNT-SKU-RACE', 'Đơn vị cuối', 15000000, 5, 1),
                  (9103, 910, 'RNT-SKU-OFF', 'Chưa bật thuê', 15000000, 5, 1)");
    if (!(int) rentalScalar($pdo, 'SELECT COUNT(*) FROM addresses WHERE user_id = 1')) {
        $pdo->exec("INSERT INTO addresses (user_id, recipient_name, phone, address_line, province, is_default) VALUES (1, 'Khách Thuê A', '0901111222', '10 Lê Lợi', 'TP. Hồ Chí Minh', 1)");
    }
    if (!(int) rentalScalar($pdo, 'SELECT COUNT(*) FROM addresses WHERE user_id = 2')) {
        $pdo->exec("INSERT INTO addresses (user_id, recipient_name, phone, address_line, province, is_default) VALUES (2, 'Khách Thuê B', '0903333444', '20 Nguyễn Huệ', 'TP. Hồ Chí Minh', 1)");
    }
    echo "ok - 027_rental_system migration and rental fixtures initialized\n";
    exit;
}

$fixedUtc = new DateTimeImmutable('2027-01-05 03:00:00', new DateTimeZone('UTC')); // 2027-01-05 10:00 ICT
$currentClock = $fixedUtc;
$service = new RentalService(new RentalModel($pdo), static function () use (&$currentClock): DateTimeImmutable {
    return $currentClock;
});

if ($mode === 'prepare-last-unit-race') {
    $service->saveAdminConfig($admin, 9102, [
        'isEnabled' => true,
        'dailyPrice' => 150000,
        'monthlyPrice' => 3000000,
        'depositAmount' => 5000000,
        'lateFeePerDay' => 200000,
        'minDays' => 3,
        'maxDays' => 90,
        'rentalPoolQuantity' => 1,
    ]);
    $addr1 = (int) rentalScalar($pdo, 'SELECT id FROM addresses WHERE user_id = 1 LIMIT 1');
    $addr2 = (int) rentalScalar($pdo, 'SELECT id FROM addresses WHERE user_id = 2 LIMIT 1');
    echo json_encode([
        ['actor' => $customerA, 'addressId' => $addr1, 'key' => 'race-last-unit-a-' . bin2hex(random_bytes(6)), 'startDate' => '2027-02-10', 'endDate' => '2027-02-14'],
        ['actor' => $customerB, 'addressId' => $addr2, 'key' => 'race-last-unit-b-' . bin2hex(random_bytes(6)), 'startDate' => '2027-02-12', 'endDate' => '2027-02-16'],
    ]);
    exit;
}

if ($mode === 'booking-race-worker') {
    $payload = json_decode($argv[2], true, 16, JSON_THROW_ON_ERROR);
    try {
        $created = $service->createRental($payload['actor'], [
            'variantId' => 9102,
            'startDate' => $payload['startDate'],
            'endDate' => $payload['endDate'],
            'quantity' => 1,
            'addressId' => $payload['addressId'],
            'paymentMethod' => 'COD',
            'termsAccepted' => true,
        ], $payload['key']);
        echo json_encode(['ok' => true, 'rentalId' => $created['rental']['id'], 'code' => $created['rental']['code']]);
    } catch (ApiException $e) {
        echo json_encode(['ok' => false, 'status' => $e->status, 'code' => $e->errors['code'] ?? 'UNKNOWN', 'available' => $e->errors['available'] ?? null]);
    }
    exit;
}

if ($mode === 'verify-last-unit-race') {
    $count = (int) rentalScalar($pdo, "SELECT COUNT(*) FROM rental_orders WHERE variant_id = 9102 AND rental_status <> 'CANCELLED'");
    rentalVerify($count === 1, "Expected exactly 1 active booking on last-unit race SKU, found {$count}");
    echo "ok - concurrent last-unit rental race: 1 succeeded, 1 rejected with 409 NOT_AVAILABLE\n";
    exit;
}

if ($mode === 'test') {
    // 1. Pricing formulas (3 days, 7 days, 30 days, 45 days, with and without monthlyPrice)
    rentalVerify(RentalService::calculateUnitRentalFee(3, 150000, 3000000) === 450000, '3 days pricing');
    rentalVerify(RentalService::calculateUnitRentalFee(7, 150000, 3000000) === 1050000, '7 days pricing (10/1-16/1)');
    rentalVerify(RentalService::calculateUnitRentalFee(30, 150000, 3000000) === 3000000, '30 days with monthly cap');
    rentalVerify(RentalService::calculateUnitRentalFee(30, 150000, null) === 4500000, '30 days without monthly cap');
    rentalVerify(RentalService::calculateUnitRentalFee(45, 150000, 3000000) === 5250000, '45 days with monthly cap');
    rentalVerify(RentalService::calculateUnitRentalFee(45, 150000, null) === 6750000, '45 days without monthly cap');

    // 2. RENT-01 Admin configuration & RENTAL_POOL_IN movement
    $cfg = $service->saveAdminConfig($admin, 9101, [
        'isEnabled' => true,
        'dailyPrice' => 150000,
        'monthlyPrice' => 3000000,
        'depositAmount' => 5000000,
        'lateFeePerDay' => 200000,
        'minDays' => 3,
        'maxDays' => 90,
        'rentalPoolQuantity' => 3,
    ]);
    rentalVerify($cfg['salesStockQuantity'] === 7 && $cfg['rentalPoolQuantity'] === 3 && $cfg['rentalOnHandQuantity'] === 3, 'Sales stock 10->7, rental pool 0->3');
    rentalVerify((int) rentalScalar($pdo, "SELECT COUNT(*) FROM inventory_movements WHERE variant_id = 9101 AND movement_type = 'RENTAL_POOL_IN' AND quantity_change = -3") === 1, 'RENTAL_POOL_IN recorded');

    // Public rental listing filters: warranty_months, multi-brand, facets, rentableProductIds (RENT-UI-04/06)
    $pub24 = $service->listPublicProducts(['warranty_months' => '24', 'brand_id' => '1']);
    rentalVerify(in_array('9101', array_column($pub24['items'], 'variantId'), true), 'warranty_months=24 & brand_id=1 matches SKU 9101');
    rentalVerify(in_array('910', $pub24['rentableProductIds'], true), 'rentableProductIds includes product 910');
    rentalVerify(in_array(24, $pub24['facets']['warranties'], true), 'facets.warranties exposes 24 months');
    $pubNoMatch = $service->listPublicProducts(['warranty_months' => '36']);
    rentalVerify($pubNoMatch['items'] === [], 'warranty_months=36 returns empty items when none have 36m warranty');
    rentalExpectError(fn () => $service->listPublicProducts(['warranty_months' => 'abc']), 422);

    // RBAC checks
    rentalExpectError(fn () => $service->saveAdminConfig($sales, 9101, ['isEnabled' => true, 'dailyPrice' => 100000, 'depositAmount' => 0, 'lateFeePerDay' => 0, 'minDays' => 1, 'maxDays' => 10, 'rentalPoolQuantity' => 1]), 403);
    rentalExpectError(fn () => $service->checkAvailability(['variant_id' => 9103, 'start' => '2027-01-10', 'end' => '2027-01-16']), 404, 'RENTAL_NOT_FOUND');

    // Date validation 422 checks (past date, end < start, < min_days, > max_days)
    rentalExpectError(fn () => $service->checkAvailability(['variant_id' => 9101, 'start' => '2027-01-04', 'end' => '2027-01-10']), 422);
    rentalExpectError(fn () => $service->checkAvailability(['variant_id' => 9101, 'start' => '2027-01-16', 'end' => '2027-01-10']), 422);
    rentalExpectError(fn () => $service->checkAvailability(['variant_id' => 9101, 'start' => '2027-01-10', 'end' => '2027-01-11']), 422, 'OUT_OF_DURATION_BOUNDS');
    rentalExpectError(fn () => $service->checkAvailability(['variant_id' => 9101, 'start' => '2027-01-10', 'end' => '2027-04-20']), 422, 'OUT_OF_DURATION_BOUNDS');

    // 3. Flow §6: Check availability 10/1–16/1 (7 days) -> 3 free, rental fee 1,050,000, deposit 5,000,000, shipping 0 (subtotal >= 500k)
    $avail = $service->checkAvailability(['variant_id' => 9101, 'start' => '2027-01-10', 'end' => '2027-01-16', 'qty' => 1]);
    rentalVerify($avail['availableUnits'] === 3 && $avail['canRent'] === true, '3 units available');
    rentalVerify($avail['pricing']['totalRentalFee'] === 1050000 && $avail['pricing']['totalDeposit'] === 5000000 && $avail['pricing']['totalPayable'] === 6050000, 'Exact §6.2 pricing');

    // 4. Create VNPay rental ignoring tampered client prices + Idempotency replay
    $addrA = (int) rentalScalar($pdo, 'SELECT id FROM addresses WHERE user_id = 1 LIMIT 1');
    $addrB = (int) rentalScalar($pdo, 'SELECT id FROM addresses WHERE user_id = 2 LIMIT 1');
    $idemKey = 'rental-vnpay-flow-' . bin2hex(random_bytes(8));
    $payload = [
        'variantId' => 9101,
        'startDate' => '2027-01-10',
        'endDate' => '2027-01-16',
        'quantity' => 1,
        'addressId' => $addrA,
        'paymentMethod' => 'VNPAY',
        'termsAccepted' => true,
        'dailyPrice' => 1,
        'depositAmount' => 0,
        'totalAmount' => 1,
    ];
    $created1 = $service->createRental($customerA, $payload, $idemKey);
    $created2 = $service->createRental($customerA, $payload, $idemKey);
    rentalVerify($created1['rental']['id'] === $created2['rental']['id'], 'Idempotency key returned identical rental');
    rentalVerify($created1['rental']['totals']['totalAmount'] === 6050000, 'Tampered client prices ignored');
    rentalVerify($created1['rental']['rentalStatus'] === 'PENDING_PAYMENT' && $created1['payment'] !== null, 'VNPay PENDING_PAYMENT created');

    $rental1Id = (int) $created1['rental']['id'];
    $paymentCode1 = $created1['payment']['attemptReference'];

    // Customer B cannot read Customer A's rental (404)
    rentalExpectError(fn () => $service->detail($customerB, $rental1Id), 404);

    // Availability with +1 cleaning buffer day: 10/1–16/1 occupies through 17/1!
    $availOnBuffer = $service->checkAvailability(['variant_id' => 9101, 'start' => '2027-01-17', 'end' => '2027-01-20', 'qty' => 1]);
    rentalVerify($availOnBuffer['availableUnits'] === 2, 'Buffer day 17/1 still occupies 1 unit (2 left)');
    $availAfterBuffer = $service->checkAvailability(['variant_id' => 9101, 'start' => '2027-01-18', 'end' => '2027-01-21', 'qty' => 1]);
    rentalVerify($availAfterBuffer['availableUnits'] === 3, 'After buffer day (18/1), all 3 units are available');
    $availBeforeBufferCollision = $service->checkAvailability(['variant_id' => 9101, 'start' => '2027-01-06', 'end' => '2027-01-09', 'qty' => 1]);
    rentalVerify($availBeforeBufferCollision['availableUnits'] === 2, '06/1-09/1 buffer day 10/1 collides with 10/1 start (2 left)');

    // 5. VNPay IPN callback via shared PaymentService::ipn(): bad signature, bad amount, valid, duplicate
    $paymentService = new PaymentService(new OrderModel($pdo), new MysqlCheckoutDependencies());
    $vnpayLookup = new VnpayPaymentService(new OrderModel($pdo));

    $badSig = rentalSignedIpn($paymentCode1, 6050000, '910001');
    $badSig['vnp_SecureHash'] = str_repeat('a', 128);
    rentalVerify($paymentService->ipn($badSig)['RspCode'] === '97', 'Wrong VNPay signature rejected with 97');

    $badAmt = rentalSignedIpn($paymentCode1, 100000, '910002');
    rentalVerify($paymentService->ipn($badAmt)['RspCode'] === '04', 'Wrong VNPay amount rejected with 04');
    rentalVerify($service->detail($customerA, $rental1Id)['rentalStatus'] === 'PENDING_PAYMENT', 'Still PENDING_PAYMENT after failed IPNs');

    $goodIpn = rentalSignedIpn($paymentCode1, 6050000, '910003');
    rentalVerify($paymentService->ipn($goodIpn)['RspCode'] === '00', 'Valid VNPay IPN settled');
    rentalVerify($paymentService->ipn($goodIpn)['RspCode'] === '02', 'Duplicate VNPay IPN idempotently returns 02');

    $afterPay = $service->detail($customerA, $rental1Id);
    rentalVerify($afterPay['rentalStatus'] === 'CONFIRMED_PENDING' && $afterPay['paymentStatus'] === 'DEPOSIT_HELD', 'Transitioned to CONFIRMED_PENDING + DEPOSIT_HELD');
    $attemptDto = $vnpayLookup->getAttempt(['id' => '1', 'role' => 'CUSTOMER'], $paymentCode1);
    rentalVerify($attemptDto['targetType'] === 'rental' && $attemptDto['paymentStatus'] === 'paid', 'Shared VNPay return lookup resolves rental attempt');

    // 6. SALES confirm -> WAREHOUSE deliver -> cannot cancel after deliver -> WAREHOUSE return -> OK inspection -> idempotent refund_deposit
    $confirmed = $service->transition($sales, $rental1Id, ['action' => 'confirm', 'version' => $afterPay['version']]);
    rentalVerify($confirmed['rentalStatus'] === 'CONFIRMED', 'SALES confirmed');

    // ADMIN cannot disable & reclaim pool while rental is active
    rentalExpectError(fn () => $service->saveAdminConfig($admin, 9101, [
        'isEnabled' => false,
        'dailyPrice' => 150000,
        'monthlyPrice' => 3000000,
        'depositAmount' => 5000000,
        'lateFeePerDay' => 200000,
        'minDays' => 3,
        'maxDays' => 90,
        'rentalPoolQuantity' => 0,
    ]), 409, 'RENTAL_HAS_ACTIVE_ORDERS');

    $currentClock = new DateTimeImmutable('2027-01-10 02:00:00', new DateTimeZone('UTC'));
    $delivered = $service->transition($warehouse, $rental1Id, [
        'action' => 'deliver',
        'version' => $confirmed['version'],
        'handoverNote' => 'Máy lạnh mới 100%, đủ remote và ống đồng.',
    ]);
    rentalVerify($delivered['rentalStatus'] === 'DELIVERED', 'WAREHOUSE delivered');
    rentalVerify((int) rentalScalar($pdo, 'SELECT rental_on_hand_quantity FROM rental_configs WHERE variant_id = 9101') === 2, 'Rental on-hand 3->2');
    rentalVerify((int) rentalScalar($pdo, 'SELECT stock_quantity FROM product_variants WHERE id = 9101') === 7, 'Sales stock untouched at 7 during RENTAL_OUT');

    // Customer cancel after delivery -> 409
    rentalExpectError(fn () => $service->transition($customerA, $rental1Id, [
        'action' => 'cancel',
        'version' => $delivered['version'],
        'reason' => 'Muốn hủy sau khi đã giao',
    ]), 409, 'CANNOT_CANCEL_RENTAL');

    // On-time return on 2027-01-16
    $currentClock = new DateTimeImmutable('2027-01-16 08:00:00', new DateTimeZone('UTC'));
    $returned = $service->transition($warehouse, $rental1Id, ['action' => 'return', 'version' => $delivered['version']]);
    rentalVerify($returned['rentalStatus'] === 'RETURNED' && $returned['settlement']['lateDays'] === 0 && $returned['settlement']['lateFee'] === 0, 'Returned on time, 0 late fee');
    rentalVerify((int) rentalScalar($pdo, 'SELECT rental_on_hand_quantity FROM rental_configs WHERE variant_id = 9101') === 3, 'Rental on-hand 2->3');

    $inspected = $service->inspectRental($warehouse, $rental1Id, [
        'version' => $returned['version'],
        'condition' => 'OK',
        'damageFee' => 0,
        'note' => 'Hoàn hảo',
    ]);
    rentalVerify($inspected['rentalStatus'] === 'INSPECTED' && $inspected['settlement']['depositRefundAmount'] === 5000000, 'Full 5M deposit refundable');

    $closed1 = $service->transition($sales, $rental1Id, ['action' => 'refund_deposit', 'version' => $inspected['version']]);
    $closed2 = $service->transition($sales, $rental1Id, ['action' => 'refund_deposit', 'version' => 999]); // 2nd call returns existing closed state without double refund!
    rentalVerify($closed1['rentalStatus'] === 'CLOSED' && $closed1['paymentStatus'] === 'DEPOSIT_REFUNDED', 'CLOSED + DEPOSIT_REFUNDED');
    rentalVerify($closed2['id'] === $closed1['id'] && $closed2['version'] === $closed1['version'], '2nd refund_deposit call idempotently returned existing result');
    rentalVerify((int) rentalScalar($pdo, "SELECT COUNT(*) FROM payment_events e JOIN payments p ON p.id = e.payment_id WHERE p.rental_order_id = ? AND e.event_type = 'DEPOSIT_REFUND_SIMULATED'", [$rental1Id]) === 1, 'Only 1 DEPOSIT_REFUND_SIMULATED event recorded');

    // 7. VNPay 15-minute expiration releases the last unit
    $currentClock = new DateTimeImmutable('2027-01-20 03:00:00', new DateTimeZone('UTC'));
    $expiringVnpay = $service->createRental($customerB, [
        'variantId' => 9101,
        'startDate' => '2027-03-01',
        'endDate' => '2027-03-05',
        'quantity' => 2,
        'addressId' => $addrB,
        'paymentMethod' => 'VNPAY',
        'termsAccepted' => true,
    ], 'rental-expire-' . bin2hex(random_bytes(6)));
    $expId = (int) $expiringVnpay['rental']['id'];
    // Backdate payment_expires_at in DB to simulate > 15 minutes elapsed
    $pdo->prepare("UPDATE rental_orders SET payment_expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 MINUTE) WHERE id = ?")->execute([$expId]);
    $pdo->prepare("UPDATE payments SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 MINUTE) WHERE rental_order_id = ?")->execute([$expId]);
    $availAfterExpire = $service->checkAvailability(['variant_id' => 9101, 'start' => '2027-03-01', 'end' => '2027-03-05', 'qty' => 2]);
    rentalVerify($availAfterExpire['availableUnits'] === 3, 'Expired VNPay order released its 2 units back to 3');
    rentalVerify($service->detail($sales, $expId)['rentalStatus'] === 'CANCELLED', 'Expired VNPay order is CANCELLED');

    // 8. Extension collision (409 NOT_AVAILABLE preserving old end_date), OVERDUE promotion, late fee + MAJOR_DAMAGE > deposit -> amountOwed (con_no) + RENTAL_WRITE_OFF
    $currentClock = new DateTimeImmutable('2027-04-01 03:00:00', new DateTimeZone('UTC'));
    $codOrder = $service->createRental($customerA, [
        'variantId' => 9101,
        'startDate' => '2027-04-02',
        'endDate' => '2027-04-05',
        'quantity' => 1,
        'addressId' => $addrA,
        'paymentMethod' => 'COD',
        'termsAccepted' => true,
    ], 'rental-overdue-damage-' . bin2hex(random_bytes(6)))['rental'];
    $codId = (int) $codOrder['id'];

    // Block all remaining 2 units + 1 unit on 2027-04-07..2027-04-10 by creating a 2-unit booking + 1-unit booking on 2027-04-07..2027-04-10
    $blocker1 = $service->createRental($customerB, [
        'variantId' => 9101,
        'startDate' => '2027-04-07',
        'endDate' => '2027-04-10',
        'quantity' => 2,
        'addressId' => $addrB,
        'paymentMethod' => 'COD',
        'termsAccepted' => true,
    ], 'rental-blocker-1-' . bin2hex(random_bytes(6)))['rental'];
    $blocker2 = $service->createRental($customerB, [
        'variantId' => 9101,
        'startDate' => '2027-04-07',
        'endDate' => '2027-04-10',
        'quantity' => 1,
        'addressId' => $addrB,
        'paymentMethod' => 'COD',
        'termsAccepted' => true,
    ], 'rental-blocker-2-' . bin2hex(random_bytes(6)))['rental'];

    $codConfirmed = $service->transition($sales, $codId, ['action' => 'confirm', 'version' => $codOrder['version']]);
    // Try extending codOrder from 2027-04-05 to 2027-04-08 (collides with all 3 units booked on 2027-04-07..10!)
    rentalExpectError(fn () => $service->extendRental($customerA, $codId, [
        'version' => $codConfirmed['version'],
        'newEndDate' => '2027-04-08',
    ]), 409, 'NOT_AVAILABLE');
    rentalVerify($service->detail($customerA, $codId)['endDate'] === '2027-04-05', 'Failed extension preserved original endDate');

    // Cancel blockers so pool is clean after test
    $service->transition($customerB, (int) $blocker1['id'], ['action' => 'cancel', 'version' => $blocker1['version'], 'reason' => 'Dọn lịch test']);
    $service->transition($customerB, (int) $blocker2['id'], ['action' => 'cancel', 'version' => $blocker2['version'], 'reason' => 'Dọn lịch test']);

    // Deliver COD order, advance past end_date (2027-04-05) to 2027-04-08 (3 days late!)
    // Too early: start 2027-04-02, today 2027-03-30 (> 1 day before start) -> 409 even with the COD flag
    $currentClock = new DateTimeImmutable('2027-03-30 03:00:00', new DateTimeZone('UTC'));
    rentalExpectError(fn () => $service->transition($warehouse, $codId, [
        'action' => 'deliver', 'version' => $codConfirmed['version'], 'handoverNote' => 'Giao quá sớm', 'codCollected' => true,
    ]), 409, 'DELIVERY_TOO_EARLY');
    $currentClock = new DateTimeImmutable('2027-04-02 03:00:00', new DateTimeZone('UTC'));
    // COD must never count as collected unless the warehouse says so (missing flag and false both rejected)
    rentalExpectError(fn () => $service->transition($warehouse, $codId, [
        'action' => 'deliver', 'version' => $codConfirmed['version'], 'handoverNote' => 'Thiếu cờ thu COD',
    ]), 422, 'COD_COLLECTION_REQUIRED');
    rentalExpectError(fn () => $service->transition($warehouse, $codId, [
        'action' => 'deliver', 'version' => $codConfirmed['version'], 'handoverNote' => 'Chưa thu COD', 'codCollected' => false,
    ]), 422, 'COD_COLLECTION_REQUIRED');
    rentalVerify($service->detail($sales, $codId)['rentalStatus'] === 'CONFIRMED' && $service->detail($sales, $codId)['paymentStatus'] === 'UNPAID', 'Rejected COD handover leaves order CONFIRMED + UNPAID');
    $codDelivered = $service->transition($warehouse, $codId, [
        'action' => 'deliver',
        'version' => $codConfirmed['version'],
        'handoverNote' => 'Đã giao và thu COD',
        'codCollected' => true,
    ]);
    rentalVerify($codDelivered['paymentStatus'] === 'DEPOSIT_HELD', 'COD collected at delivery -> DEPOSIT_HELD');

    $currentClock = new DateTimeImmutable('2027-04-08 04:00:00', new DateTimeZone('UTC')); // 2027-04-08 ICT -> 3 days after 2027-04-05
    $overdueView = $service->detail($sales, $codId);
    rentalVerify($overdueView['rentalStatus'] === 'OVERDUE' && $overdueView['isOverdue'] === true, 'Automatically promoted to OVERDUE past end_date');

    $lateReturned = $service->transition($warehouse, $codId, ['action' => 'return', 'version' => $overdueView['version']]);
    // 3 days * 200,000 * 1 = 600,000 late fee
    rentalVerify($lateReturned['settlement']['lateDays'] === 3 && $lateReturned['settlement']['lateFee'] === 600000, '3 days late fee = 600,000');

    // MINOR_DAMAGE must state a deduction > 0 (validated before any state change)
    rentalExpectError(fn () => $service->inspectRental($warehouse, $codId, [
        'version' => $lateReturned['version'], 'condition' => 'MINOR_DAMAGE', 'damageFee' => 0, 'note' => 'Xước nhẹ',
    ]), 422, 'INVALID_DAMAGE_FEE');

    // Inspect MAJOR_DAMAGE with 5,500,000 damage fee -> total deductions 6,100,000 > 5,000,000 deposit -> refund 0, amountOwed = 1,100,000 + RENTAL_WRITE_OFF!
    $majorInspected = $service->inspectRental($warehouse, $codId, [
        'version' => $lateReturned['version'],
        'condition' => 'MAJOR_DAMAGE',
        'damageFee' => 5500000,
        'writeOffQuantity' => 1,
        'note' => 'Cháy block máy nén do dùng sai nguồn điện.',
    ]);
    rentalVerify($majorInspected['settlement']['depositRefundAmount'] === 0 && $majorInspected['settlement']['amountOwed'] === 1100000, 'Refund 0, amountOwed 1,100,000 when deductions exceed deposit');
    rentalVerify((int) rentalScalar($pdo, 'SELECT rental_pool_quantity FROM rental_configs WHERE variant_id = 9101') === 2, 'RENTAL_WRITE_OFF reduced rental pool 3->2');
    rentalVerify((int) rentalScalar($pdo, "SELECT COUNT(*) FROM inventory_movements WHERE variant_id = 9101 AND movement_type = 'RENTAL_WRITE_OFF'") === 1, 'RENTAL_WRITE_OFF movement logged');

    $majorClosed = $service->transition($sales, $codId, ['action' => 'refund_deposit', 'version' => $majorInspected['version']]);
    rentalVerify($majorClosed['rentalStatus'] === 'CLOSED' && $majorClosed['paymentStatus'] === 'PAID', 'Closed with PAID status and 1.1M debt pending');

    $debtCollected = $service->transition($sales, $codId, ['action' => 'collect_debt', 'version' => $majorClosed['version']]);
    rentalVerify($debtCollected['settlement']['debtCollectedAt'] !== null, 'SALES recorded cash collection of remaining debt');

    // 9. Now all orders on 9101 are CLOSED/CANCELLED: ADMIN disabling rental returns remaining 2 pool units back to sales stock via RENTAL_POOL_OUT!
    $disabledCfg = $service->saveAdminConfig($admin, 9101, [
        'isEnabled' => false,
        'dailyPrice' => 150000,
        'monthlyPrice' => 3000000,
        'depositAmount' => 5000000,
        'lateFeePerDay' => 200000,
        'minDays' => 3,
        'maxDays' => 90,
        'rentalPoolQuantity' => 0,
    ]);
    rentalVerify($disabledCfg['isEnabled'] === false && $disabledCfg['rentalPoolQuantity'] === 0 && $disabledCfg['salesStockQuantity'] === 9, '2 surviving rental units returned to sales stock (7+2=9)');
    rentalVerify((int) rentalScalar($pdo, "SELECT COUNT(*) FROM inventory_movements WHERE variant_id = 9101 AND movement_type = 'RENTAL_POOL_OUT' AND quantity_change = 2") === 1, 'RENTAL_POOL_OUT logged');

    echo "PASS: rental pricing, availability buffer, VNPay IPN/expiry, late fee + debt > deposit, write-off, pool movements and RBAC.\n";
    exit;
}
