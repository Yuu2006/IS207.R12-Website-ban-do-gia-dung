<?php
declare(strict_types=1);

require_once __DIR__ . '/../controllers/warranty-controller.php';
require_once __DIR__ . '/../models/warranty-model.php';
require_once __DIR__ . '/../middleware/role-middleware.php';
require_once __DIR__ . '/../config/database.php';

// GET /api/warranties/lookup công khai (giới hạn theo IP); GET /api/warranties/mine chỉ CUSTOMER.
function handleWarrantyRoutes(string $method, string $path): bool
{
    if ($method !== 'GET' || !in_array($path, ['/api/warranties/lookup', '/api/warranties/mine'], true)) return false;
    $controller = new WarrantyController(new WarrantyService(new WarrantyModel(db())));
    if ($path === '/api/warranties/mine') $controller->mine(requireSessionRole(['CUSTOMER']));
    else $controller->lookup($_GET, (string) ($_SERVER['REMOTE_ADDR'] ?? ''));
    return true;
}
