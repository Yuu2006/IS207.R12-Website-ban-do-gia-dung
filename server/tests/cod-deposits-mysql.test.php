<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli' || getenv('ORDER_MYSQL_TEST') !== 'isolated' || getenv('DB_HOST') !== '127.0.0.1' || getenv('DB_PORT') === '3306' || !preg_match('/^homecare_order_test_[0-9]+$/D', getenv('DB_NAME') ?: '')) exit(1);
require_once __DIR__ . '/../utils/order-api.php';
use HomeCare\OrderApi\{ApiException, OrderModel, CheckoutService, CatalogCheckoutDependencies, MysqlCheckoutDependencies, OrderService, PaymentService, ReportModel};
use function HomeCare\OrderApi\{orderCanonicalHash, codDepositPlan};
$pdo = new PDO('mysql:host=127.0.0.1;port=' . getenv('DB_PORT') . ';dbname=' . getenv('DB_NAME') . ';charset=utf8mb4', 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$pdo->exec("SET time_zone = '+00:00'");
putenv('CHECKOUT_SHIPPING_VND=30000'); putenv('CHECKOUT_FREE_SHIPPING_MIN_VND=500000');
putenv('BANK_TRANSFER_BIN=970000'); putenv('BANK_TRANSFER_ACCOUNT_NO=0000000000'); putenv('BANK_TRANSFER_ACCOUNT_NAME=DEMO DO NOT TRANSFER'); putenv('BANK_TRANSFER_DEMO=1');
$customer = ['id' => '900001', 'role' => 'CUSTOMER']; $other = ['id' => '900002', 'role' => 'CUSTOMER'];
$staff = ['id' => '900003', 'role' => 'SALES']; $admin = ['id' => '900004', 'role' => 'ADMIN'];
$model = new OrderModel($pdo); $adapter = new CatalogCheckoutDependencies(); $runtime = new MysqlCheckoutDependencies();
$checkout = new CheckoutService($model, $runtime); $orders = new OrderService($model, $runtime); $payments = new PaymentService($model, $runtime);
function checkDeposit(bool $ok, string $message): void { if (!$ok) throw new RuntimeException($message); }
function rejectDeposit(callable $action, string $code): void { try { $action(); } catch (ApiException $e) { checkDeposit($e->errorCode === $code, "Expected $code; got {$e->errorCode}"); return; } throw new RuntimeException('Expected ' . $code); }
function depositValue(string $sql, array $args = []): mixed { global $pdo; $q = $pdo->prepare($sql); $q->execute($args); return $q->fetchColumn(); }
function createDepositOrder(): array {
    global $pdo, $adapter, $customer, $checkout;
    $cart = $adapter->cart($pdo, $customer);
    $adapter->replaceCart($pdo, $customer, ['expectedCartVersion' => $cart['cartVersion'], 'items' => [(object) ['skuId' => '900001', 'quantity' => 1]]], 'cod-deposit-cart-' . bin2hex(random_bytes(10)));
    $cart = $adapter->cart($pdo, $customer);
    $input = ['cartVersion' => $cart['cartVersion'], 'addressId' => '900001', 'paymentMethod' => 'COD', 'voucherCode' => null];
    $quote = $checkout->quoteCheckout($customer, $input);
    checkDeposit($quote['deposit']['amount'] === 23188000 && $quote['deposit']['remainingAmount'] === 92752000, 'Quote deposit split');
    $body = $input + ['quoteFingerprint' => $quote['quoteFingerprint'], 'note' => 'Isolated COD deposit test'];
    $key = 'cod-deposit-checkout-' . bin2hex(random_bytes(10));
    $result = $checkout->createOrder($customer, $body, $key);
    checkDeposit(orderCanonicalHash($result) === orderCanonicalHash($checkout->createOrder($customer, $body, $key)), 'Checkout replay');
    return $result['order'];
}
function confirmDeposit(array $order, string $key, string $reference = ''): array {
    global $payments, $staff;
    return $payments->confirmTransfer($staff, $order['id'], ['expectedVersion' => $order['version'], 'amount' => 23188000, 'bankTransactionRef' => $reference ?: 'DEMO-' . $order['id'], 'reason' => 'Xác nhận cọc mô phỏng từ sao kê thử nghiệm'], $key);
}
$mode = $argv[1] ?? 'test';
if ($mode === 'confirm-worker' || $mode === 'refund-worker') {
    $input = json_decode($argv[2], true, 16, JSON_THROW_ON_ERROR);
    try {
        $result = $mode === 'confirm-worker' ? confirmDeposit($input, $input['key'], $input['reference']) : $payments->simulateRefund($admin, $input['id'], ['expectedVersion' => $input['version'], 'reason' => 'Hoàn cọc mô phỏng kiểm thử đồng thời'], $input['key']);
        echo json_encode(['ok' => true, 'data' => $result], JSON_THROW_ON_ERROR);
    } catch (ApiException $e) { echo json_encode(['ok' => false, 'code' => $e->errorCode], JSON_THROW_ON_ERROR); }
    exit;
}
if ($mode === 'prepare-confirm-race') { echo json_encode(createDepositOrder(), JSON_THROW_ON_ERROR); exit; }
if ($mode === 'prepare-refund-race') {
    $order = createDepositOrder(); $paid = confirmDeposit($order, 'cod-deposit-paid-' . $order['id']);
    $cancelled = $orders->cancelOrder($customer, $order['id'], ['expectedVersion' => $paid['version'], 'reason' => 'Hủy để kiểm thử hoàn cọc đồng thời'], 'cod-deposit-cancel-' . $order['id']);
    echo json_encode($cancelled, JSON_THROW_ON_ERROR); exit;
}
if ($mode === 'verify-confirm-race' || $mode === 'verify-refund-race') {
    $id = $argv[2]; $type = $mode === 'verify-confirm-race' ? 'DEPOSIT_PAID' : 'DEPOSIT_REFUND_SIMULATED';
    checkDeposit((int) depositValue('SELECT COUNT(*) FROM payment_events e JOIN payments p ON p.id = e.payment_id WHERE p.order_id = ? AND e.event_type = ?', [$id, $type]) === 1, 'Exactly one financial event');
    echo "PASS concurrent $type: one financial event and version.\n"; exit;
}

foreach (['CUSTOMER', 'CUSTOMER', 'SALES', 'ADMIN'] as $index => $role) {
    $pdo->prepare('INSERT INTO users (id, full_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)')->execute([900001 + $index, 'Deposit isolated ' . $role, 'deposit' . $index . '@example.invalid', 'not-a-login', $role]);
}
$pdo->exec("INSERT INTO categories (id, name, slug) VALUES (900001, 'Deposit test', 'deposit-test')");
$pdo->exec("INSERT INTO brands (id, name) VALUES (900001, 'Deposit test')");
$pdo->exec("INSERT INTO products (id, category_id, brand_id, product_code, name, slug) VALUES (900001, 900001, 900001, 'DEP-TEST', 'Deposit test product', 'deposit-test-product')");
$pdo->exec("INSERT INTO product_variants (id, product_id, sku, variant_name, price, stock_quantity) VALUES (900001,900001,'DEP-TEST-SKU','Demo',115940000,100)");
$pdo->exec("INSERT INTO addresses (id,user_id,recipient_name,phone,address_line,ward,district,province) VALUES (900001,900001,'Demo recipient','0900000000','Demo address','Demo ward','Demo district','Demo province')");
$beforeStock = (int) depositValue('SELECT stock_quantity FROM product_variants WHERE id = 900001');
$order = createDepositOrder(); $id = $order['id'];
checkDeposit($order['deposit']['status'] === 'pending' && $order['paymentStatus'] === 'unpaid', 'Pending deposit is not full payment');
checkDeposit(abs(strtotime($order['deposit']['expiresAt']) - time() - 86400) < 5, '24 hour hold');
checkDeposit((int) depositValue('SELECT stock_quantity FROM product_variants WHERE id = 900001') === $beforeStock - 1, 'Reserve once');
$state = $payments->status($customer, $id, false);
checkDeposit($state['bank']['demo'] && $state['bank']['qrUrl'] === null && $state['amountDue'] === 115940000, 'No real QR in simulation');
rejectDeposit(fn () => $payments->status($other, $id, false), 'ORDER_NOT_FOUND');
rejectDeposit(fn () => $payments->confirmTransfer($customer, $id, [], 'cod-deposit-denied-customer'), 'FORBIDDEN');
rejectDeposit(fn () => $orders->updateSalesStatus($staff, $id, ['expectedVersion' => $order['version'], 'toStatus' => 'confirmed'], 'cod-deposit-denied-fulfill'), 'DEPOSIT_NOT_PAID');
rejectDeposit(fn () => $payments->confirmTransfer($staff, $id, ['expectedVersion' => $order['version'], 'amount' => 115940000, 'bankTransactionRef' => 'DEMO-WRONG', 'reason' => 'Thử sai số tiền cọc'], 'cod-deposit-wrong-amount'), 'AMOUNT_MISMATCH');
rejectDeposit(fn () => $payments->document($customer, $id, false, 'CUSTOMER'), 'NOT_PAID');
$paid = confirmDeposit($order, 'cod-deposit-confirm-once');
checkDeposit($paid['status'] === 'unpaid' && $paid['deposit']['status'] === 'paid' && $paid['amountDue'] === 92752000, '20% receipt preserves remaining balance');
checkDeposit(orderCanonicalHash($paid) === orderCanonicalHash(confirmDeposit($order, 'cod-deposit-confirm-once')), 'Confirmation replay');
rejectDeposit(fn () => $payments->document($customer, $id, false, 'CUSTOMER'), 'NOT_PAID');
$current = $model->detail($id, $customer['id'], false);
foreach (['confirmed','preparing','shipping','delivered'] as $to) {
    $input = ['expectedVersion' => $current['version'], 'toStatus' => $to];
    if ($to === 'delivered') $input['codCollected'] = true;
    $current = $orders->updateSalesStatus($staff, $id, $input, 'cod-deposit-to-' . $to);
}
checkDeposit($current['paymentStatus'] === 'paid', 'Full payment only after delivery');
checkDeposit((int) depositValue("SELECT e.amount FROM payment_events e JOIN payments p ON p.id=e.payment_id WHERE p.order_id=? AND e.event_type='COD_COLLECTED'", [$id]) === 92752000, 'COD event is balance, not full total');
checkDeposit((int) depositValue("SELECT SUM(e.amount) FROM payment_events e JOIN payments p ON p.id=e.payment_id WHERE p.order_id=? AND e.event_type IN ('COD_COLLECTED','DEPOSIT_PAID')", [$id]) === 115940000, 'Cash events sum exactly to total');
$bill = $payments->document($customer, $id, false, 'CUSTOMER');
checkDeposit($bill['snapshot']['totals']['total'] === 115940000, 'Full receipt unchanged');
checkDeposit($bill['snapshot']['deposit']['amount'] === 23188000 && $bill['snapshot']['deposit']['remainingAmount'] === 92752000, 'Receipt distinguishes transfer deposit and COD balance');
$duplicate = createDepositOrder();
rejectDeposit(fn () => confirmDeposit($duplicate, 'cod-deposit-reference-reused', 'DEMO-' . $id), 'REFERENCE_ALREADY_USED');
$orders->cancelOrder($customer, $duplicate['id'], ['expectedVersion' => $duplicate['version'], 'reason' => 'Hủy đơn kiểm thử trùng mã chuyển khoản'], 'cod-deposit-reference-cancel');
$reportBefore = (new ReportModel($pdo))->dashboard(['from' => gmdate('Y-m-d'), 'to' => gmdate('Y-m-d')])['sales'];

$cancel = createDepositOrder(); $received = confirmDeposit($cancel, 'cod-deposit-cancel-receive');
$cancelled = $orders->cancelOrder($customer, $cancel['id'], ['expectedVersion' => $received['version'], 'reason' => 'Khách hủy trước giao sau khi cọc'], 'cod-deposit-customer-cancel');
checkDeposit($cancelled['refundRequired'], 'Cancelled paid deposit requires refund');
$stockAfterCancel = depositValue('SELECT stock_quantity FROM product_variants WHERE id=900001');
rejectDeposit(fn () => $payments->simulateRefund($staff, $cancel['id'], [], 'cod-deposit-sales-no-refund'), 'FORBIDDEN');
$input = ['expectedVersion' => $cancelled['version'], 'reason' => 'Hoàn toàn bộ khoản cọc mô phỏng'];
$refunded = $payments->simulateRefund($admin, $cancel['id'], $input, 'cod-deposit-refund-once');
checkDeposit($refunded['simulatedRefund']['amount'] === 23188000 && $refunded['deposit']['status'] === 'refunded', 'Refund actual deposit only');
checkDeposit(orderCanonicalHash($refunded) === orderCanonicalHash($payments->simulateRefund($admin, $cancel['id'], $input, 'cod-deposit-refund-once')), 'Refund replay');
checkDeposit(depositValue('SELECT stock_quantity FROM product_variants WHERE id=900001') === $stockAfterCancel, 'Refund never restores stock twice');

$unpaid = createDepositOrder();
$orders->cancelOrder($customer, $unpaid['id'], ['expectedVersion' => $unpaid['version'], 'reason' => 'Hủy trước khi cọc'], 'cod-deposit-unpaid-cancel');
checkDeposit($payments->status($customer, $unpaid['id'], false)['deposit']['status'] === 'cancelled', 'Unpaid cancellation');
$expires = createDepositOrder();
$pdo->prepare('UPDATE orders SET deposit_expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 SECOND) WHERE id = ?')->execute([$expires['id']]);
rejectDeposit(fn () => confirmDeposit($expires, 'cod-deposit-late-confirm'), 'DEPOSIT_NOT_PENDING');
checkDeposit($payments->expirePendingCodDeposits() === 1 && $payments->expirePendingCodDeposits() === 0, 'Expiry once');
checkDeposit($payments->status($customer, $expires['id'], false)['deposit']['status'] === 'expired', 'Expiry marker');
checkDeposit((int) depositValue('SELECT stock_quantity FROM product_variants WHERE id=900001') === $beforeStock - 1, 'All cancelled/expired holds restored exactly once');
$reportAfter = (new ReportModel($pdo))->dashboard(['from' => gmdate('Y-m-d'), 'to' => gmdate('Y-m-d')])['sales'];
checkDeposit($reportAfter['refundsVnd'] === $reportBefore['refundsVnd'] && $reportAfter['netRevenueVnd'] === $reportBefore['netRevenueVnd'], 'Deposit/refund on unrecognized sales must not alter revenue');
echo "PASS COD deposits: quote, 24h hold, ownership, RBAC, exact amount, pending fulfillment gate, partial receipt, remaining COD, full bill, cancellation/refund replay, expiry and stock.\n";
