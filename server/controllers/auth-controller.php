<?php
declare(strict_types=1);
require_once __DIR__ . '/../services/auth-service.php';

// Chuyển request tới service; cookie/session ID không được gửi trong JSON.
function authController(string $action, array $input, AuthService $service): void
{
    $data = match ($action) {
        'session' => $service->session(),
        'login' => $service->login($input, false),
        'loginStaff' => $service->login($input, true),
        'register' => $service->register($input),
        'changePassword' => $service->changePassword($input),
        'resetRequest' => $service->requestPasswordReset($input),
        'resetVerify' => $service->verifyPasswordReset($input),
        'resetConfirm' => $service->confirmPasswordReset($input),
        'emailRequest' => $service->requestEmailChange($input),
        'emailConfirm' => $service->confirmEmailChange($input),
        'logout' => $service->logout(),
    };
    // Đổi session ID và token CSRF khi quyền đăng nhập thay đổi để chống session fixation;
    // token cũ (có thể đã lộ trước khi đăng nhập) không dùng tiếp được. Client nhận token mới trong response.
    if (in_array($action, ['login', 'loginStaff', 'register', 'changePassword', 'resetConfirm', 'logout'], true)) {
        session_regenerate_id(true);
        issueCsrfToken(true);
        $data['csrfToken'] = $_SESSION['csrfToken'];
    }
    if (array_key_exists('user', $data)) $data['csrfToken'] = $_SESSION['csrfToken'];
    respondJson($data, 'Thành công.', $action === 'register' ? 201 : 200);
}
