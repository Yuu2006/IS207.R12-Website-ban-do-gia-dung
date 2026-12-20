<?php
declare(strict_types=1);

require_once __DIR__ . '/../controllers/promotion-controller.php';

function handlePromotionRoutes(string $method, string $path): bool
{
    if ($path === '/api/promotions/active' && $method === 'GET') {
        getActivePromotionController();
        return true;
    }

    if ($path === '/api/admin/promotions' && $method === 'GET') {
        listAdminPromotionsController();
        return true;
    }

    if ($path === '/api/admin/promotions' && $method === 'POST') {
        createAdminPromotionController();
        return true;
    }

    if ($path === '/api/admin/promotions/sku-options' && $method === 'GET') {
        listPromotionSkuOptionsController();
        return true;
    }

    if (preg_match('#^/api/admin/promotions/([1-9][0-9]{0,18})$#D', $path, $matches) === 1) {
        $id = (int) $matches[1];
        if ($method === 'GET') {
            showAdminPromotionController($id);
            return true;
        }
        if ($method === 'PUT') {
            updateAdminPromotionController($id);
            return true;
        }
    }

    if (preg_match('#^/api/admin/promotions/([1-9][0-9]{0,18})/toggle$#D', $path, $matches) === 1 && $method === 'PATCH') {
        toggleAdminPromotionController((int) $matches[1]);
        return true;
    }

    return false;
}
