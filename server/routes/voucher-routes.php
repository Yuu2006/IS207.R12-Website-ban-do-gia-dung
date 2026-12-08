<?php
declare(strict_types=1);

require_once __DIR__ . '/../controllers/voucher-controller.php';
require_once __DIR__ . '/../middleware/role-middleware.php';

// Voucher routes: chỉ ADMIN; khách áp mã qua Order API (checkout), không qua các route này.
function handleVoucherRoutes(string $method, string $path): bool
{
    $routes = [['GET', '#^/api/admin/vouchers$#', 'list'], ['GET', '#^/api/admin/vouchers/usages$#', 'usages'], ['POST', '#^/api/admin/vouchers$#', 'create'], ['PATCH', '#^/api/admin/vouchers/(\d{1,19})$#', 'update']];
    foreach ($routes as [$verb, $pattern, $action]) {
        if ($method !== $verb || !preg_match($pattern, $path, $matches)) continue;
        $actor = requireAdmin();
        voucherAdminController($action, isset($matches[1]) ? (int) $matches[1] : 0, $actor);
        return true;
    }
    return false;
}
