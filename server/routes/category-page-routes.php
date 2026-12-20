<?php
declare(strict_types=1);
require_once __DIR__ . '/../controllers/category-page-controller.php';

function handleCategoryPageRoutes(string $method, string $path): bool
{
    if ($method === 'GET' && preg_match('#^/api/catalog/categories/([a-zA-Z0-9-]{1,180})$#D', $path, $matches)) {
        categoryPageController('page', $matches[1]);
        return true;
    }
    if (preg_match('#^/api/admin/categories/([1-9][0-9]{0,18})/presentation$#D', $path, $matches) && in_array($method, ['GET', 'PATCH'], true)) {
        categoryPageController($method === 'GET' ? 'get' : 'save', (int) $matches[1]);
        return true;
    }
    return false;
}
