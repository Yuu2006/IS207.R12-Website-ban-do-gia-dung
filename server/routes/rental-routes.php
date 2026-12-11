<?php
declare(strict_types=1);

require_once __DIR__ . '/../controllers/rental-controller.php';
require_once __DIR__ . '/../middleware/role-middleware.php';

function rentalRequestBody(): array
{
    $raw = file_get_contents('php://input', false, null, 0, 65537);
    if ($raw === false || $raw === '') {
        return [];
    }
    if (strlen($raw) > 65536) {
        throw new ApiException('Request quá lớn.', 413, ['code' => 'PAYLOAD_TOO_LARGE']);
    }
    try {
        $decoded = json_decode($raw, true, 32, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        throw new ApiException('Dữ liệu JSON không hợp lệ.', 400, ['code' => 'INVALID_JSON']);
    }
    if (!is_array($decoded) || array_is_list($decoded)) {
        throw new ApiException('Body request phải là JSON object.', 422, ['code' => 'INVALID_JSON_OBJECT']);
    }
    return $decoded;
}

function rentalReleaseSession(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
}

/**
 * Route dispatcher for RENT-01..07 (/api/rentals/* and /api/admin/rental-configs/*).
 */
function handleRentalRoutes(string $method, string $path): bool
{
    $isRentalPath = $path === '/api/rentals'
        || str_starts_with($path, '/api/rentals/')
        || $path === '/api/admin/rental-configs'
        || str_starts_with($path, '/api/admin/rental-configs/');

    if (!$isRentalPath) {
        return false;
    }

    $controller = new RentalController(new RentalService(new RentalModel(db())));
    $idempotencyKey = isset($_SERVER['HTTP_IDEMPOTENCY_KEY']) ? trim((string) $_SERVER['HTTP_IDEMPOTENCY_KEY']) : null;
    if ($idempotencyKey === '') $idempotencyKey = null;

    if ($path === '/api/rentals/products') {
        if ($method !== 'GET') throw new ApiException('HTTP method không hỗ trợ.', 405);
        rentalReleaseSession();
        $controller->listPublicProducts($_GET);
        return true;
    }

    if ($path === '/api/rentals/availability') {
        if ($method !== 'GET') throw new ApiException('HTTP method không hỗ trợ.', 405);
        rentalReleaseSession();
        $controller->checkAvailability($_GET);
        return true;
    }

    if ($path === '/api/rentals/quote') {
        if ($method !== 'POST') throw new ApiException('HTTP method không hỗ trợ.', 405);
        $actor = requireSessionRole(['CUSTOMER']);
        rentalReleaseSession();
        $controller->quote($actor, rentalRequestBody());
        return true;
    }

    if ($path === '/api/rentals') {
        if ($method === 'GET') {
            $actor = requireSessionRole(['CUSTOMER', 'SALES', 'WAREHOUSE', 'ADMIN']);
            rentalReleaseSession();
            $controller->listRentals($actor, $_GET);
            return true;
        }
        if ($method === 'POST') {
            $actor = requireSessionRole(['CUSTOMER']);
            rentalReleaseSession();
            $controller->create($actor, rentalRequestBody(), $idempotencyKey ?? '');
            return true;
        }
        throw new ApiException('HTTP method không hỗ trợ.', 405);
    }

    if (preg_match('#^/api/rentals/([1-9][0-9]{0,18})$#D', $path, $m) === 1) {
        if ($method !== 'GET') throw new ApiException('HTTP method không hỗ trợ.', 405);
        $actor = requireSessionRole(['CUSTOMER', 'SALES', 'WAREHOUSE', 'ADMIN']);
        rentalReleaseSession();
        $controller->getRental($actor, (int) $m[1]);
        return true;
    }

    if (preg_match('#^/api/rentals/([1-9][0-9]{0,18})/transitions$#D', $path, $m) === 1) {
        if ($method !== 'POST') throw new ApiException('HTTP method không hỗ trợ.', 405);
        $actor = requireSessionRole(['CUSTOMER', 'SALES', 'WAREHOUSE', 'ADMIN']);
        rentalReleaseSession();
        $controller->transition($actor, (int) $m[1], rentalRequestBody(), $idempotencyKey);
        return true;
    }

    if (preg_match('#^/api/rentals/([1-9][0-9]{0,18})/inspection$#D', $path, $m) === 1) {
        if ($method !== 'POST') throw new ApiException('HTTP method không hỗ trợ.', 405);
        $actor = requireSessionRole(['WAREHOUSE']);
        rentalReleaseSession();
        $controller->inspect($actor, (int) $m[1], rentalRequestBody(), $idempotencyKey);
        return true;
    }

    if (preg_match('#^/api/rentals/([1-9][0-9]{0,18})/extend$#D', $path, $m) === 1) {
        if ($method !== 'POST') throw new ApiException('HTTP method không hỗ trợ.', 405);
        $actor = requireSessionRole(['CUSTOMER']);
        rentalReleaseSession();
        $controller->extend($actor, (int) $m[1], rentalRequestBody(), $idempotencyKey);
        return true;
    }

    if ($path === '/api/admin/rental-configs') {
        if ($method !== 'GET') throw new ApiException('HTTP method không hỗ trợ.', 405);
        requireAdmin();
        rentalReleaseSession();
        $controller->listAdminConfigs($_GET);
        return true;
    }

    if (preg_match('#^/api/admin/rental-configs/([1-9][0-9]{0,18})$#D', $path, $m) === 1) {
        $actor = requireAdmin();
        rentalReleaseSession();
        $variantId = (int) $m[1];
        if ($method === 'GET') {
            $controller->getAdminConfig($variantId);
            return true;
        }
        if ($method === 'PUT') {
            $controller->saveAdminConfig($actor, $variantId, rentalRequestBody());
            return true;
        }
        throw new ApiException('HTTP method không hỗ trợ.', 405);
    }

    throw new ApiException('Endpoint cho thuê không tồn tại.', 404);
}
