<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/../middleware/role-middleware.php';
require_once __DIR__ . '/../middleware/validation-middleware.php';

// Kiểm tra guard và validation thuần, không cần DB. Luồng MySQL/HTTP: scripts/auth-profile-api.test.mjs.
$checks = 0;
function check(bool $condition, string $message): void
{
    global $checks;
    if (!$condition) throw new RuntimeException($message);
    $checks++;
}
function rejects(callable $action, int $status): void
{
    try { $action(); }
    catch (ApiException $error) { check($error->status === $status, "Expected $status, got {$error->status}"); return; }
    throw new RuntimeException("Expected rejection $status");
}
function fakePrincipal(string $id, string $role): array { return ['id' => $id, 'role' => $role, 'status' => 'ACTIVE', 'expiresAt' => time() + 3600]; }

foreach (AUTH_ROLES as $role) foreach (AUTH_ROLES as $allowed) {
    $principal = fakePrincipal('1', $role);
    if ($role === $allowed) check(requireRole($principal, [$allowed])['role'] === $role, 'Allowed role rejected');
    else rejects(fn () => requireRole($principal, [$allowed]), 403);
}
rejects(fn () => requireRole(null, AUTH_ROLES), 401);
rejects(fn () => requireRole(array_merge(fakePrincipal('1', 'CUSTOMER'), ['expiresAt' => time() - 1]), AUTH_ROLES), 401);
rejects(fn () => requireRole(fakePrincipal('1', 'AUDITOR'), AUTH_ROLES), 403);
rejects(fn () => requireRole(array_merge(fakePrincipal('1', 'CUSTOMER'), ['status' => 'DISABLED']), AUTH_ROLES), 401);
$_SESSION = [];
rejects(fn () => requireAdmin(), 401);
$_SESSION['principal'] = fakePrincipal('2', 'SALES');
rejects(fn () => requireAdmin(), 403);
$_SESSION['principal'] = fakePrincipal('3', 'ADMIN');
check(requireAdmin()['id'] === '3', 'Admin guard failed');

$valid = ['fullName' => 'Khách mới', 'email' => ' New.User@Gmail.COM ', 'phone' => '+84 901 234 567', 'password' => 'abcdefg1'];
$result = validateRegistration($valid);
check($result['email'] === 'new.user@gmail.com' && $result['phone'] === '0901234567', 'Registration normalization failed');
check(validateRegistration(array_merge($valid, ['email' => '23521782@gm.uit.edu.vn']))['email'] === '23521782@gm.uit.edu.vn', 'UIT email should be accepted');
rejects(fn () => validateRegistration($valid + ['role' => 'ADMIN']), 422);
foreach (['abc1', 'abcdefgh', '12345678', str_repeat('a1', 101)] as $password) rejects(fn () => validateRegistration(array_merge($valid, ['password' => $password])), 422);
rejects(fn () => validateRegistration(array_merge($valid, ['password' => 'aA1' . str_repeat('x', 198)])), 422);
rejects(fn () => validateRegistration(array_merge($valid, ['password' => str_repeat('a1', 5000)])), 422);
$boundaryPassword = 'aA1' . str_repeat('x', 69);
check(validateRegistration(array_merge($valid, ['password' => $boundaryPassword]))['password'] === $boundaryPassword, 'A 72-byte password should remain valid');
foreach (['x@', 'abc@@gmail.com', 'a..b@gmail.com', 'user@gmail.com.vn.com', 'user@yahoo.com', 'user@example.test'] as $badEmail) {
    rejects(fn () => validateRegistration(array_merge($valid, ['email' => $badEmail])), 422);
}
foreach (['09012abc89', '9012345678', '09012345', '01234567892', '0123456789', '0212345678'] as $badPhone) {
    rejects(fn () => validateRegistration(array_merge($valid, ['phone' => $badPhone])), 422);
}
check(validateRegistration(array_merge($valid, ['phone' => '']))['phone'] === '', 'Optional phone rejected');

$current = ['fullName' => 'A', 'phone' => '', 'birthDate' => ''];
rejects(fn () => validateProfile(['email' => 'admin.homecare@gmail.com'], $current), 422);
rejects(fn () => validateProfile(['birthDate' => '2000-02-30'], $current), 422);
rejects(fn () => validateProfile(['birthDate' => (new DateTimeImmutable('tomorrow'))->format('Y-m-d')], $current), 422);
check(validateProfile(['birthDate' => '2000-02-29'], $current)['birthDate'] === '2000-02-29', 'Leap day rejected');

$address = ['recipientName' => 'Khách demo', 'phone' => '0901234567', 'addressLine' => '12 Đường thử', 'province' => 'Hà Nội', 'isDefault' => false];
check(validateAddress($address)['district'] === '', 'Address defaults failed');
rejects(fn () => validateAddress($address + ['userId' => '9']), 422);
rejects(fn () => validateAddress(array_merge($address, ['isDefault' => 'true'])), 422);
// Giới hạn theo IP: model giả, không cần DB. Đủ ngưỡng thì 429 trước khi tra tài khoản; dưới ngưỡng thì ghi lần sai.
require_once __DIR__ . '/../services/auth-service.php';
$fakeModel = new class extends UserModel {
    public int $failures = 30;
    public array $attempts = [];
    public function __construct() {}
    public function recentFailedLogins(string $ip): int { return $this->failures; }
    public function findContact(string $contact): ?array { return null; }
    public function recordLoginAttempt(string $ip, ?int $userId, bool $succeeded): void { $this->attempts[] = [$ip, $userId, $succeeded]; }
};
$ipState = [];
$ipAuth = new AuthService($fakeModel, $ipState, '203.0.113.7');
rejects(fn () => $ipAuth->login(['identifier' => 'a@example.test', 'password' => 'x'], false), 429);
check($fakeModel->attempts === [], 'Blocked IP must not reach account lookup');
$fakeModel->failures = 29;
rejects(fn () => $ipAuth->login(['identifier' => 'a@example.test', 'password' => 'x'], false), 401);
check($fakeModel->attempts === [['203.0.113.7', null, false]], 'Failed login not recorded per IP');

// Cổng đăng nhập chung (/auth/login) cho phép mọi vai trò hợp lệ đang ACTIVE; /auth/staff/login vẫn chặn CUSTOMER.
$roleHash = hashAccountPassword('Demo@1234567890!');
$longPassword = 'aA1' . str_repeat('x', 69) . 'correct-tail';
$longHash = hashAccountPassword($longPassword);
check(verifyAccountPassword($longPassword, $longHash), 'Long account password did not verify');
check(!verifyAccountPassword('aA1' . str_repeat('x', 69) . 'wrong-tail', $longHash), 'Different long password suffix verified');
check(!accountPasswordNeedsRehash($longHash), 'Fresh account password hash should not need rehash');
$roleModel = new class($roleHash) extends UserModel {
    private array $users;
    public function __construct(string $hash) {
        $this->users = [
            'admin.homecare@gmail.com' => ['id' => 1, 'full_name' => 'Admin', 'email' => 'admin.homecare@gmail.com', 'phone' => null, 'role' => 'ADMIN', 'status' => 'ACTIVE', 'password_hash' => $hash, 'locked_until' => null, 'avatar_url' => null, 'gender' => null, 'birth_date' => null],
            'customer.homecare@gmail.com' => ['id' => 2, 'full_name' => 'Customer', 'email' => 'customer.homecare@gmail.com', 'phone' => null, 'role' => 'CUSTOMER', 'status' => 'ACTIVE', 'password_hash' => $hash, 'locked_until' => null, 'avatar_url' => null, 'gender' => null, 'birth_date' => null],
            'locked@example.test' => ['id' => 3, 'full_name' => 'Locked', 'email' => 'locked@example.test', 'phone' => null, 'role' => 'SALES', 'status' => 'DISABLED', 'password_hash' => $hash, 'locked_until' => null, 'avatar_url' => null, 'gender' => null, 'birth_date' => null],
        ];
    }
    public function recentFailedLogins(string $ip): int { return 0; }
    public function findContact(string $contact): ?array { return $this->users[$contact] ?? null; }
    public function findUser(int $id, bool $lock = false): ?array {
        foreach ($this->users as $u) if ($u['id'] === $id) return $u;
        return null;
    }
    public function recordLoginAttempt(string $ip, ?int $userId, bool $succeeded): void {}
    public function recordLoginFailure(int $userId): void {}
    public function resetLoginFailures(int $userId): void {}
};
$unifiedState = [];
$unifiedAuth = new AuthService($roleModel, $unifiedState, '');
$adminSession = $unifiedAuth->login(['identifier' => 'admin.homecare@gmail.com', 'password' => 'Demo@1234567890!'], false);
check(($adminSession['user']['role'] ?? null) === 'ADMIN', 'Unified /auth/login must allow active ADMIN');
$customerSession = $unifiedAuth->login(['identifier' => 'customer.homecare@gmail.com', 'password' => 'Demo@1234567890!'], false);
check(($customerSession['user']['role'] ?? null) === 'CUSTOMER', 'Unified /auth/login must allow active CUSTOMER');
rejects(fn () => $unifiedAuth->login(['identifier' => 'locked@example.test', 'password' => 'Demo@1234567890!'], false), 403);
rejects(fn () => $unifiedAuth->login(['identifier' => 'locked@example.test', 'password' => 'WrongPass123'], false), 401);
rejects(fn () => $unifiedAuth->login(['identifier' => 'customer.homecare@gmail.com', 'password' => 'Demo@1234567890!'], true), 401);

// Ảnh đại diện chỉ nhận file upload tên ngẫu nhiên trong uploads/avatars, trên chính máy chủ API.
$_SERVER['HTTP_HOST'] = 'localhost:8080';
$file = str_repeat('a', 32) . '.png';
check(uploadedImageUrl('http://localhost:8080/uploads/avatars/' . $file, 'avatars'), 'Avatar URL rejected');
check(uploadedImageUrl('http://LOCALHOST:8080/uploads/avatars/' . $file, 'avatars'), 'Avatar host should be case-insensitive');
foreach (['https://evil.example/uploads/avatars/' . $file, 'http://localhost:9999/uploads/avatars/' . $file, 'http://localhost:8080@evil.example/uploads/avatars/' . $file, 'http://localhost/uploads/avatars/' . $file] as $foreign) check(!uploadedImageUrl($foreign, 'avatars'), "Foreign avatar host accepted: $foreign");
// Ảnh đang lưu (kể cả từ trước khi kiểm host) không chặn việc sửa tên; đổi sang ảnh ngoài thì vẫn bị chặn.
check(validateProfile(['fullName' => 'Tên mới'], $current + ['avatarUrl' => 'https://old.example/uploads/avatars/' . $file])['fullName'] === 'Tên mới', 'Unchanged legacy avatar blocked profile edit');
rejects(fn () => validateProfile(['avatarUrl' => 'https://evil.example/uploads/avatars/' . $file], $current + ['avatarUrl' => '']), 422);
foreach (['http://x/uploads/products/' . str_repeat('a', 32) . '.png', 'javascript:alert(1)', 'http://x/uploads/avatars/../a.php', 'http://x/uploads/avatars/' . str_repeat('a', 32) . '.php'] as $bad) check(!uploadedImageUrl($bad, 'avatars'), "Bad avatar accepted: $bad");
rejects(fn () => validateProfile(['avatarUrl' => 'https://evil.test/a.png'], $current + ['avatarUrl' => '']), 422);
// Kiểm tra template HTML email OTP đồng bộ HomeCare và chống XSS.
require_once __DIR__ . '/../utils/mailer.php';
$otpHtml = buildOtpEmailHtml('Lê <script>Vĩ', '654321', 'password_reset', 5);
check(str_contains($otpHtml, '654321') && str_contains($otpHtml, 'HomeCare') && str_contains($otpHtml, '#022448'), 'OTP email HTML missing code or HomeCare branding');
check(!str_contains($otpHtml, '<script>') && str_contains($otpHtml, '&lt;script&gt;'), 'OTP email HTML must escape recipient name');

// Đổi email đăng nhập: ghi audit với email đã che, cảnh báo email cũ không bao giờ làm hỏng việc đổi (SMTP chưa cấu hình → chỉ ghi oldEmailNotified=false).
putenv('MAIL_HOST=');
final class AuditSink { public static array $rows = []; }
$sinkStatement = new class extends PDOStatement { public function execute(?array $params = null): bool { AuditSink::$rows[] = $params; return true; } };
$sinkPdo = new class($sinkStatement) extends PDO { public function __construct(private PDOStatement $statement) {} public function prepare(string $query, array $options = []): PDOStatement|false { return $this->statement; } };
$emailModel = new class extends UserModel {
    public array $updated = [];
    public function __construct() {}
    public function findUser(int $id, bool $lock = false): ?array { return ['id' => $id, 'full_name' => 'Khách', 'email' => 'old.person@gmail.com', 'status' => 'ACTIVE', 'role' => 'CUSTOMER', 'password_hash' => 'h']; }
    public function updateEmail(int $id, string $email): void { $this->updated = [$id, $email]; }
};
$emailChange = ['id' => 'abc', 'userId' => 7, 'email' => 'new.person@gmail.com', 'code' => '123456', 'expiresAt' => time() + 300, 'attempts' => 0];
$emailState = ['principal' => fakePrincipal('7', 'CUSTOMER') + ['stamp' => ''], 'emailChange' => $emailChange];
$emailAuth = new AuthService($emailModel, $emailState, '', new AuditModel($sinkPdo));
$emailAuth->confirmEmailChange(['challengeId' => 'abc', 'code' => '123456']);
check($emailModel->updated === [7, 'new.person@gmail.com'], 'Email change must still be applied when the old-email notice cannot be sent');
$changed = array_values(array_filter(AuditSink::$rows, fn (array $row) => $row[2] === 'EMAIL_CHANGED'))[0] ?? null;
check($changed !== null && $changed[0] === 7 && $changed[3] === 'auth' && $changed[4] === 7, 'EMAIL_CHANGED audit row missing');
$changedDetails = json_decode($changed[5], true);
check($changedDetails === ['oldEmail' => 'o***@gmail.com', 'newEmail' => 'n***@gmail.com', 'oldEmailNotified' => false], 'EMAIL_CHANGED details must be masked: ' . $changed[5]);
check(!str_contains($changed[5], 'person') && !str_contains($changed[5], '123456'), 'Audit must not hold full emails or the code');
$badState = ['principal' => fakePrincipal('7', 'CUSTOMER') + ['stamp' => ''], 'emailChange' => ['attempts' => 5] + $emailChange];
$badAuth = new AuthService($emailModel, $badState, '', new AuditModel($sinkPdo));
rejects(fn () => $badAuth->confirmEmailChange(['challengeId' => 'abc', 'code' => '000000']), 429);
check(in_array('EMAIL_CHANGE_FAILED', array_column(AuditSink::$rows, 2), true), 'EMAIL_CHANGE_FAILED audit row missing after too many attempts');
$noticeHtml = buildEmailChangedNoticeHtml('Lê <script>Vĩ', 'n***@gmail.com');
check(str_contains($noticeHtml, 'n***@gmail.com') && !str_contains($noticeHtml, '<script>') && !str_contains($noticeHtml, '{$'), 'Old-email notice must show the masked address and escape the name');
check(!preg_match('/\\d{6}/', buildEmailChangedNoticeText('Vĩ', 'n***@gmail.com')), 'Old-email notice must never contain a verification code');

// Email trả cho người chưa đăng nhập (quên mật khẩu) phải được che.
check(maskEmail('customer.homecare@gmail.com') === 'c***@gmail.com', 'maskEmail must keep only first char of local part');
check(!str_contains(maskEmail('customer.homecare@gmail.com'), 'ustomer') && maskEmail('x') === '***', 'maskEmail must not leak the local part');

echo "PASS: $checks auth guard/validation checks\n";
