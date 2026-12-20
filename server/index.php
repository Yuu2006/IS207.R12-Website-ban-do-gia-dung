<?php
declare(strict_types=1);

require_once __DIR__ . '/utils/response.php';
require_once __DIR__ . '/utils/order-api.php';
require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/models/notification-model.php';
require_once __DIR__ . '/models/audit-model.php';
require_once __DIR__ . '/services/notification-service.php';
require_once __DIR__ . '/services/audit-service.php';
require_once __DIR__ . '/routes/notification-routes.php';
require_once __DIR__ . '/routes/audit-routes.php';
require_once __DIR__ . '/routes/auth-routes.php';
require_once __DIR__ . '/routes/user-routes.php';
require_once __DIR__ . '/routes/admin-user-routes.php';
require_once __DIR__ . '/routes/api-allowed-methods.php';

use HomeCare\OrderApi\ApiException as OrderApiException;
use function HomeCare\OrderApi\apiFailure;
use function HomeCare\OrderApi\handleOrderApi;
use const HomeCare\OrderApi\MAX_ORDER_BODY_BYTES;

// `php -S` dùng index.php làm router cho mọi URL: để server tự trả ảnh upload (Apache đã làm qua .htaccess).
if (PHP_SAPI === 'cli-server' && preg_match('#^/uploads/(products|banners|brands|avatars|reviews|checklists|returns|rentals|repairs)/[a-f0-9]{32}\.(jpg|png|webp)$#', parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '')) return false;

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
// Allows the local regression client to refuse writes against any other installation.
if (getenv('APP_ENV') === 'development' && getenv('WEEK4_DEMO') === '1' && getenv('DB_NAME') === 'homecare_week4_demo') header('X-HomeCare-Demo: week4');

// Một router cho mọi module: auth/users (TV1) → catalog/kho /api/* (TV2) → đơn hàng (TV3).
try {
    $origins = array_map('trim', explode(',', getenv('CLIENT_URL') ?: 'http://localhost:5173'));
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '') {
        if (!in_array($origin, $origins, true)) {
            http_response_code(403);
            echo json_encode(apiFailure(new OrderApiException(403, 'ORIGIN_NOT_ALLOWED', 'Nguồn truy cập không được phép.'))['body'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Expose-Headers: Allow');
        header('Vary: Origin');
    }
    header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token, Idempotency-Key');
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'OPTIONS') { http_response_code(204); exit; }
    $path = rtrim(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/', '/') ?: '/';

    // Vượt post_max_size thì PHP bỏ cả $_POST/$_FILES; báo rõ thay vì để request đi tiếp với body rỗng.
    $postMax = ini_parse_quantity((string) ini_get('post_max_size'));
    if ($postMax > 0 && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > $postMax) throw new ApiException('Ảnh tối đa 5 MB.', 413);

    startAppSession();
    $readOnly = in_array($method, ['GET', 'HEAD'], true);
    $isAdminUsers = $path === '/admin/users' || str_starts_with($path, '/admin/users/');
    $isNotifications = $path === '/notifications' || $path === '/notifications/read-all' || preg_match('#^/notifications/[1-9][0-9]{0,18}/read$#D', $path) === 1;
    $isAudit = $path === '/admin/audit-logs';
    $isAuth = str_starts_with($path, '/auth/') || str_starts_with($path, '/users/') || $isAdminUsers;
    $isSessionModule = $isAuth || $isNotifications || $isAudit;
    $isCatalog = str_starts_with($path, '/api/');
    // Order API tự kiểm tra CSRF sau xác thực (401 trước 403) theo contract riêng.
    if (($isSessionModule || $isCatalog) && !$readOnly && !hash_equals($_SESSION['csrfToken'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) throw new ApiException('CSRF token chưa hợp lệ. Hãy tải lại phiên đăng nhập.', 403);

    // Chỉ chạm MySQL khi cần; principal được đối chiếu mỗi request để hủy phiên hết hạn/bị khóa/đổi mật khẩu.
    // Phiên chưa từng đăng nhập không cần DB để xác nhận anonymous; tuyệt đối không fallback ở phiên có principal.
    if ($method === 'GET' && $path === '/auth/me' && currentPrincipal() === null) {
        respondJson(['user' => null, 'expiresAt' => null, 'csrfToken' => $_SESSION['csrfToken']]);
        exit;
    }
    if ((str_starts_with($path, '/users/') || $isAdminUsers || $isNotifications || $isAudit) && currentPrincipal() === null) {
        throw new ApiException('Yêu cầu đăng nhập.', 401);
    }
    $model = null;
    $auth = null;
    if ($isAuth || currentPrincipal()) {
        $model = new UserModel(db());
        $auth = new AuthService($model, $_SESSION, (string) ($_SERVER['REMOTE_ADDR'] ?? ''), new AuditModel(db()));
        $auth->session();
    }

    if ($isNotifications || $isAudit) {
        $raw = $readOnly ? '' : file_get_contents('php://input', false, null, 0, 16385);
        if (strlen($raw) > 16384) throw new ApiException('Request quá lớn.', 413);
        $input = [];
        if ($raw !== '') {
            try { $decoded = json_decode($raw, false, 32, JSON_THROW_ON_ERROR); }
            catch (JsonException) { throw new ApiException('JSON chưa hợp lệ.', 400); }
            if (!$decoded instanceof stdClass) throw new ApiException('Request phải là JSON object.', 422);
            $input = get_object_vars($decoded);
        }
        $principal = currentPrincipal();
        if ($isNotifications && dispatchNotificationRoute($method, $path, $readOnly ? $_GET : $input, $principal, new NotificationService(new NotificationModel(db())))) exit;
        if ($isAudit && dispatchAuditRoute($method, $path, $_GET, $principal, new AuditService(new AuditModel(db())))) exit;
        throw new ApiException('Endpoint chưa tồn tại.', 404);
    }

    if ($isAuth) {
        $raw = $readOnly ? '' : file_get_contents('php://input', false, null, 0, 65537);
        if (strlen($raw) > 65536) throw new ApiException('Request quá lớn.', 413);
        $input = [];
        if ($raw !== '') {
            try { $decoded = json_decode($raw, false, 32, JSON_THROW_ON_ERROR); }
            catch (JsonException) { throw new ApiException('JSON chưa hợp lệ.', 400); }
            if (!$decoded instanceof stdClass) throw new ApiException('Request phải là JSON object.', 422);
            $input = get_object_vars($decoded);
        }
        if (dispatchAuthRoute($method, $path, $input, $auth) || dispatchUserRoute($method, $path, $input, currentPrincipal(), new UserService($model))) exit;
        if ($isAdminUsers && dispatchAdminUserRoute($method, $path, $readOnly ? $_GET : $input, currentPrincipal(), new AdminUserService(new AdminUserModel(db())))) exit;
        throw new ApiException('Endpoint chưa tồn tại.', 404);
    }

    // Catalog/kho/upload tự xuất response và gọi requireAdmin()/requireSessionRole().
    if ($isCatalog) {
        $catalogRoutes = ['rental' => 'handleRentalRoutes', 'review' => 'handleReviewRoutes', 'promotion' => 'handlePromotionRoutes', 'product' => 'handleProductRoutes', 'category-page' => 'handleCategoryPageRoutes', 'category' => 'handleCategoryRoutes', 'brand' => 'handleBrandRoutes', 'product-attribute' => 'handleProductAttributeRoutes', 'tco' => 'handleTcoRoutes', 'care' => 'handleCareRoutes', 'chatbot' => 'handleChatbotRoutes', 'voucher' => 'handleVoucherRoutes', 'inventory-movement' => 'handleInventoryMovementRoutes', 'inventory' => 'handleInventoryRoutes', 'banner' => 'handleBannerRoutes', 'upload' => 'handleUploadRoutes', 'catalog-admin' => 'handleCatalogAdminRoutes', 'fit-rule' => 'handleFitRuleRoutes', 'room-fit' => 'handleRoomFitRoutes', 'installation-checklist' => 'handleInstallationChecklistRoutes', 'warranty' => 'handleWarrantyRoutes', 'repair' => 'handleRepairRoutes'];
        foreach ($catalogRoutes as $file => $handler) {
            require_once __DIR__ . "/routes/{$file}-routes.php";
            if ($handler($method, $path)) exit;
        }
        // Đường dẫn có thật nhưng sai phương thức: 405 kèm Allow thay vì 404.
        if (apiAllowedMethods($path) !== null) throw new ApiException('HTTP method không được hỗ trợ.', 405);
        throw new ApiException('Endpoint chưa tồn tại.', 404);
    }

    // Order API nhận bản sao phiên theo contract của nó; đóng session để request đơn không khóa nhau.
    $principal = currentPrincipal();
    $orderSession = ['csrfToken' => $_SESSION['csrfToken']];
    if ($principal && ($principal['status'] ?? '') === 'ACTIVE') $orderSession += ['user' => ['id' => $principal['id'], 'role' => $principal['role']], 'expiresAt' => $principal['expiresAt']];
    session_write_close();
    $raw = $readOnly ? '' : file_get_contents('php://input', false, null, 0, MAX_ORDER_BODY_BYTES + 1);
    $response = handleOrderApi($method, $path, $_GET, $raw === false ? '' : $raw, function_exists('getallheaders') ? getallheaders() : [], $orderSession);
    http_response_code($response['status']);
    foreach ($response['headers'] as $name => $value) header($name . ': ' . $value);
    if (array_key_exists('rawBody', $response)) {
        echo $response['rawBody'];
        exit;
    }
    echo json_encode($response['body'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
} catch (ApiException $error) {
    http_response_code($error->status);
    // RFC 9110: 405 phải kèm Allow; router /api nào tự ném 405 mà chưa đặt thì lấy từ bảng chung.
    if ($error->status === 405 && !preg_grep('/^Allow:/i', headers_list())) {
        $allowed = apiAllowedMethods($path ?? '');
        if ($allowed !== null) header('Allow: ' . $allowed);
    }
    echo json_encode(['success' => false, 'message' => $error->getMessage(), 'errors' => (object) $error->errors], JSON_UNESCAPED_UNICODE);
} catch (PDOException $error) {
    error_log('API database failed: ' . $error->getCode());
    $unavailable = in_array((int) ($error->errorInfo[1] ?? 0), [1045, 1049, 1054, 1146, 2002, 2003, 2005, 2006, 2013], true);
    http_response_code($unavailable ? 503 : 500);
    echo json_encode(['success' => false, 'message' => $unavailable ? 'Dịch vụ dữ liệu chưa sẵn sàng. Vui lòng thử lại sau.' : 'Máy chủ không thể xử lý yêu cầu.', 'errors' => (object) []], JSON_UNESCAPED_UNICODE);
} catch (Throwable $error) {
    error_log('API failed: ' . get_class($error));
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Máy chủ không thể xử lý yêu cầu.', 'errors' => (object) []], JSON_UNESCAPED_UNICODE);
}
