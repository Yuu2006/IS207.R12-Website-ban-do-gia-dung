<?php
declare(strict_types=1);
require_once __DIR__ . '/../services/category-page-service.php';

// Routes authorize admin actions before body parsing; all responses use the shared JSON contract.
function categoryPageController(string $action, string|int $identifier): void
{
    $service = new CategoryPageService(db());
    if ($action === 'page') {
        $customerId = null;
        if (isset($_GET['room_profile_id']) && $_GET['room_profile_id'] !== '') {
            $customerId = (int) requireSessionRole(['CUSTOMER'])['id'];
        }
        respondJson($service->page((string) $identifier, $_GET, $customerId));
        return;
    }
    $principal = requireAdmin();
    if ($action === 'get') { respondJson($service->presentation((int) $identifier)); return; }
    $body = file_get_contents('php://input', false, null, 0, 16385);
    if ($body === false || strlen($body) > 16384) throw new ApiException('Request quá lớn.', 413);
    try { $input = json_decode($body, false, 32, JSON_THROW_ON_ERROR); }
    catch (JsonException) { throw new ApiException('JSON chưa hợp lệ.', 400); }
    if (!$input instanceof stdClass) throw new ApiException('Request phải là JSON object.', 422);
    respondJson($service->save((int) $identifier, get_object_vars($input), (int) $principal['id']), 'Đã lưu banner danh mục.');
}
