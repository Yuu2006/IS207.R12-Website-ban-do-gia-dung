<?php
declare(strict_types=1);

require_once __DIR__ . '/../controllers/repair-controller.php';
require_once __DIR__ . '/../models/repair-model.php';
require_once __DIR__ . '/../middleware/role-middleware.php';
require_once __DIR__ . '/../config/database.php';

// Điều phối /api/warranty-requests/* và /api/warranty-technicians; CSRF đã được index.php kiểm tra cho mọi thao tác ghi.
function handleRepairRoutes(string $method, string $path): bool
{
    $id = null;
    $action = null;
    if ($path === '/api/warranty-requests') $action = $method === 'GET' ? 'list' : ($method === 'POST' ? 'create' : null);
    elseif ($path === '/api/warranty-requests/stats' && $method === 'GET') $action = 'stats';
    elseif ($path === '/api/warranty-technicians' && $method === 'GET') $action = 'technicians';
    elseif (preg_match('#^/api/warranty-requests/(\d+)(?:/(transitions|quote|quote/respond|work-logs))?$#D', $path, $matches)) {
        $id = $matches[1];
        $suffix = $matches[2] ?? '';
        $action = match (true) {
            $suffix === '' && $method === 'GET' => 'get',
            $suffix === 'transitions' && $method === 'POST' => 'transition',
            $suffix === 'quote' && $method === 'POST' => 'quote',
            $suffix === 'quote/respond' && $method === 'POST' => 'respondQuote',
            $suffix === 'work-logs' && $method === 'POST' => 'addWorkLog',
            default => null,
        };
    }
    if ($action === null) return false;

    $principal = requireSessionRole(AUTH_ROLES);
    $controller = new RepairController(new RepairService(new RepairModel(db())));
    $input = $method === 'POST' ? repairRequestBody() : [];
    match ($action) {
        'list' => $controller->list($principal, $_GET),
        'stats' => $controller->stats($principal),
        'technicians' => $controller->technicians($principal),
        'get' => $controller->get($principal, $id),
        'create' => $controller->create($principal, $input, (string) ($_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? '')),
        'transition' => $controller->transition($principal, $id, $input),
        'quote' => $controller->quote($principal, $id, $input),
        'respondQuote' => $controller->respondQuote($principal, $id, $input),
        'addWorkLog' => $controller->addWorkLog($principal, $id, $input),
    };
    return true;
}

// Đọc một JSON object có giới hạn kích thước sau khi router đã kiểm tra phiên, vai trò và CSRF.
function repairRequestBody(): array
{
    $contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if ($contentType !== 'application/json') throw new ApiException('Yêu cầu phải dùng application/json.', 415);
    $raw = file_get_contents('php://input', false, null, 0, 65537);
    if ($raw === false || strlen($raw) > 65536) throw new ApiException('Request quá lớn.', 413);
    try { $body = json_decode($raw === '' ? '{}' : $raw, false, 32, JSON_THROW_ON_ERROR); }
    catch (JsonException) { throw new ApiException('JSON chưa hợp lệ.', 400); }
    if (!$body instanceof stdClass) throw new ApiException('Request phải là JSON object.', 422);
    return get_object_vars($body);
}
