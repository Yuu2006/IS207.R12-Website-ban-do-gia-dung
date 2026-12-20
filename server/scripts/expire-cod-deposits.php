<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
// Dedicated worker does not depend on unrelated optional module migrations.
if (getenv('ORDER_STORAGE_MODE') !== 'mysql') { fwrite(STDERR, "ORDER_STORAGE_MODE=mysql required\n"); exit(1); }
require_once __DIR__ . '/../utils/order-api.php';
require_once __DIR__ . '/../config/database.php';
try {
    $service = new HomeCare\OrderApi\PaymentService(new HomeCare\OrderApi\OrderModel(db()), new HomeCare\OrderApi\MysqlCheckoutDependencies());
    echo 'Expired COD deposits: ' . $service->expirePendingCodDeposits() . PHP_EOL;
} catch (Throwable $error) {
    fwrite(STDERR, 'COD deposit expiry failed; check migration 029 and DB configuration. ' . get_class($error) . PHP_EOL);
    exit(1);
}
