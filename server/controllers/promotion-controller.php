<?php
declare(strict_types=1);

require_once __DIR__ . '/../middleware/role-middleware.php';
require_once __DIR__ . '/../services/promotion-service.php';
require_once __DIR__ . '/../utils/response.php';

function readPromotionJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        throw new ApiException('Dữ liệu JSON không hợp lệ.', 400);
    }
    return $decoded;
}

/**
 * GET /api/promotions/active — công khai, trả chương trình đang chạy (hoặc null).
 */
function getActivePromotionController(): void
{
    $slug = trim((string) ($_GET['slug'] ?? ''));
    $promotion = findActivePromotion(db(), $slug !== '' ? $slug : null);
    respondJson($promotion, $promotion ? 'Đã lấy chương trình khuyến mãi đang chạy.' : 'Hiện chưa có chương trình khuyến mãi nào đang chạy.');
}

/**
 * GET /api/admin/promotions — chỉ ADMIN.
 */
function listAdminPromotionsController(): void
{
    requireAdmin();
    respondJson(['items' => listAllPromotions(db())], 'Đã lấy danh sách chương trình khuyến mãi.');
}

/**
 * GET /api/admin/promotions/sku-options — chỉ ADMIN.
 */
function listPromotionSkuOptionsController(): void
{
    requireAdmin();
    $keyword = trim((string) ($_GET['keyword'] ?? ''));
    respondJson(['items' => listPromotionSkuOptions(db(), $keyword)], 'Đã lấy danh sách SKU.');
}

/**
 * GET /api/admin/promotions/{id} — chỉ ADMIN.
 */
function showAdminPromotionController(int $id): void
{
    requireAdmin();
    $promotion = findPromotionWithItemsById(db(), $id);
    if (!$promotion) {
        throw new ApiException('Không tìm thấy chương trình khuyến mãi.', 404);
    }
    respondJson($promotion, 'Đã lấy chi tiết chương trình khuyến mãi.');
}

/**
 * POST /api/admin/promotions — chỉ ADMIN.
 */
function createAdminPromotionController(): void
{
    requireAdmin();
    $promotion = createPromotionService(db(), readPromotionJsonBody());
    respondJson($promotion, 'Đã tạo chương trình khuyến mãi.', 201);
}

/**
 * PUT /api/admin/promotions/{id} — chỉ ADMIN.
 */
function updateAdminPromotionController(int $id): void
{
    requireAdmin();
    $promotion = updatePromotionService(db(), $id, readPromotionJsonBody());
    respondJson($promotion, 'Đã cập nhật chương trình khuyến mãi.');
}

/**
 * PATCH /api/admin/promotions/{id}/toggle — chỉ ADMIN.
 */
function toggleAdminPromotionController(int $id): void
{
    requireAdmin();
    $promotion = togglePromotionService(db(), $id, readPromotionJsonBody());
    respondJson($promotion, $promotion['is_active'] ? 'Đã bật chương trình khuyến mãi.' : 'Đã tắt chương trình khuyến mãi.');
}
