<?php
declare(strict_types=1);
require_once __DIR__ . '/../controllers/user-controller.php';

function dispatchUserRoute(string $method, string $path, array $input, ?array $principal, UserService $service): bool
{
    $id = null;
    if ($path === '/users/me') $actions = ['GET' => 'profile', 'PATCH' => 'updateProfile'];
    elseif ($path === '/users/me/login-history') $actions = ['GET' => 'loginHistory'];
    elseif ($path === '/users/me/addresses') $actions = ['GET' => 'addresses', 'POST' => 'createAddress'];
    elseif (preg_match('#^/users/me/addresses/([1-9][0-9]{0,19})$#', $path, $matches)) {
        $id = $matches[1];
        $actions = ['PATCH' => 'updateAddress', 'DELETE' => 'deleteAddress'];
    } else return false;
    $action = $actions[$method] ?? null;
    if (!$action) { header('Allow: ' . implode(', ', array_keys($actions))); throw new ApiException('HTTP method không được hỗ trợ.', 405); }
    userController($action, $principal, $input, $id, $service);
    return true;
}
