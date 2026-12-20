<?php
declare(strict_types=1);
require_once __DIR__ . '/../controllers/admin-user-controller.php';

// Match account-list/create/update/status routes; the service owns authorization and policy.
function dispatchAdminUserRoute(string $method, string $path, array $input, ?array $principal, AdminUserService $service): bool
{
    $id = '';
    if ($path === '/admin/users') $actions = ['GET' => 'list', 'POST' => 'create'];
    elseif (preg_match('#^/admin/users/([1-9][0-9]{0,19})$#', $path, $matches)) {
        $id = $matches[1];
        $actions = ['PATCH' => 'update', 'DELETE' => 'delete'];
    } elseif (preg_match('#^/admin/users/([1-9][0-9]{0,19})/status$#', $path, $matches)) {
        $id = $matches[1];
        $actions = ['PATCH' => 'changeStatus'];
    } else return false;

    $action = $actions[$method] ?? null;
    if (!$action) { header('Allow: ' . implode(', ', array_keys($actions))); throw new ApiException('HTTP method không được hỗ trợ.', 405); }
    adminUserController($action, $principal, $input, $id, $service);
    return true;
}
