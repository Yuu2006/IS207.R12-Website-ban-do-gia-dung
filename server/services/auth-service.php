<?php
declare(strict_types=1);
require_once __DIR__ . '/../models/user-model.php';
require_once __DIR__ . '/../middleware/role-middleware.php';
require_once __DIR__ . '/../middleware/validation-middleware.php';
require_once __DIR__ . '/../models/audit-model.php';
require_once __DIR__ . '/../utils/mailer.php';
require_once __DIR__ . '/../utils/account-password.php';

// Đăng ký/đăng nhập email-mật khẩu (CUS-01..03); principal lưu trong PHP session.
class AuthService
{
    private const SESSION_SECONDS = 3600;
    private const STAFF_ROLES = ['ADMIN', 'SALES', 'WAREHOUSE', 'TECHNICIAN'];
    // Gửi mã OTP: mỗi tài khoản cách nhau 30 giây và tối đa 5 mã/giờ cho mỗi loại, dù yêu cầu từ phiên nào.
    private const OTP_COOLDOWN_SECONDS = 30;
    private const OTP_MAX_PER_HOUR = 5;
    private array $state;

    // clientIp lấy từ REMOTE_ADDR của máy chủ, không đọc X-Forwarded-For do client tự gửi.
    public function __construct(private UserModel $model, array &$state, private string $clientIp = '', private ?AuditModel $audit = null) { $this->state =& $state; }

    // shortcut: giới hạn theo phiên, client bỏ cookie là reset; khóa theo tài khoản trong UserModel chặn dò mật khẩu.
    private function rateLimit(string $action): void
    {
        $limit = $this->state['limits'][$action] ?? ['startedAt' => time(), 'count' => 0];
        if ($limit['startedAt'] + 60 <= time()) $limit = ['startedAt' => time(), 'count' => 0];
        $limit['count']++;
        $this->state['limits'][$action] = $limit;
        if ($limit['count'] > 10) throw new ApiException('Quá nhiều yêu cầu. Hãy thử lại sau một phút.', 429);
    }

    // Chặn spam email OTP: giới hạn trong session không đủ vì mở phiên mới là gửi tiếp được.
    private function reserveOtp(int $userId, string $purpose): void
    {
        $wait = $this->model->reserveOtpSend($userId, $purpose, $this->clientIp, self::OTP_COOLDOWN_SECONDS, self::OTP_MAX_PER_HOUR);
        if ($wait === null) return;
        if ($wait <= self::OTP_COOLDOWN_SECONDS) throw new ApiException("Hãy chờ $wait giây trước khi yêu cầu mã mới.", 429);
        throw new ApiException('Tài khoản này đã yêu cầu quá nhiều mã xác nhận. Hãy thử lại sau ' . (int) ceil($wait / 60) . ' phút.', 429);
    }

    // Dấu của hash mật khẩu: đổi/đặt lại mật khẩu làm mọi phiên cũ hết hiệu lực.
    private static function passwordStamp(array $user): string
    {
        return substr(hash('sha256', $user['password_hash']), 0, 16);
    }

    private function establish(array $user): array
    {
        $this->state['principal'] = ['id' => (string) $user['id'], 'role' => $user['role'], 'status' => $user['status'], 'expiresAt' => time() + self::SESSION_SECONDS, 'stamp' => self::passwordStamp($user)];
        unset($this->state['reset']);
        return $this->session();
    }

    // Đối chiếu principal với MySQL mỗi request: xóa tài khoản, đổi role hay đổi mật khẩu đều hủy phiên;
    // nhân viên bị khóa (DISABLED, chưa xóa) vẫn giữ phiên hạn chế để xem hồ sơ và duyệt cửa hàng.
    public function session(): array
    {
        $principal = $this->state['principal'] ?? null;
        $user = null;
        try {
            $principal = requireAuthenticatedPrincipal($principal);
            if (!in_array($principal['role'] ?? null, AUTH_ROLES, true)) {
                throw new ApiException('Vai trò không hợp lệ.', 403);
            }
            $user = $this->model->findUser((int) $principal['id']);
        } catch (ApiException) {}
        $isStaff = $user && in_array($user['role'], self::STAFF_ROLES, true);
        $statusAllowed = $user && ($user['status'] === 'ACTIVE' || ($isStaff && $user['status'] === 'DISABLED'));
        if (!$user || !$statusAllowed || $user['role'] !== $principal['role'] || self::passwordStamp($user) !== ($principal['stamp'] ?? '')) {
            unset($this->state['principal']);
            return ['user' => null, 'expiresAt' => null];
        }
        $this->state['principal']['status'] = $user['status'];
        return ['user' => UserModel::publicUser($user), 'expiresAt' => $principal['expiresAt'] * 1000];
    }

    // Cổng /login hỗ trợ đăng nhập chung cho mọi vai trò hợp lệ rồi điều hướng theo role từ DB;
    // cổng /internal/login ($staff = true) giữ riêng cho vai trò nhân viên để tương thích ngược.
    public function login(array $input, bool $staff): array
    {
        onlyFields($input, ['identifier', 'password']);
        if (!is_string($input['identifier'] ?? null) || !is_string($input['password'] ?? null) || $input['password'] === '' || strlen($input['password']) > 200) throw new ApiException('Tài khoản và mật khẩu chưa hợp lệ.', 422);
        $this->rateLimit('login');
        // Chặn dò nhiều tài khoản từ một IP: mặc định 30 tài khoản khác nhau sai trong 15 phút (AUTH_IP_MAX_FAILURES cho máy test).
        // Sai nhiều lần trên cùng một tài khoản không tính ở đây (đã có khóa theo tài khoản), nên các máy cùng Wi-Fi không chặn nhau.
        if ($this->clientIp !== '' && $this->model->recentFailedLogins($this->clientIp) >= ((int) getenv('AUTH_IP_MAX_FAILURES') ?: 30)) throw new ApiException('Có quá nhiều tài khoản bị đăng nhập sai từ mạng này. Hãy thử lại sau 15 phút.', 429);
        $user = $this->model->findContact(normalizeContact($input['identifier']));
        if ($user && $user['locked_until'] && strtotime($user['locked_until'] . ' UTC') > time()) {
            // A failed attempt is unauthenticated; never attribute it to the account that was guessed.
            $this->audit?->record(null, null, 'LOGIN_BLOCKED', 'auth', null, ['audience' => $staff ? 'staff' : 'unified']);
            throw new ApiException('Đăng nhập sai quá nhiều lần. Hãy thử lại sau 15 phút.', 429);
        }
        // Contact không tồn tại vẫn băm mật khẩu một lần để thời gian phản hồi giống contact có thật (chống dò email qua thời gian).
        if (!$user) hashAccountPassword($input['password']);
        $valid = $user && verifyAccountPassword($input['password'], $user['password_hash']);
        if ($user && !$valid) $this->model->recordLoginFailure((int) $user['id']);
        $roleAllowed = $user && in_array($user['role'], AUTH_ROLES, true) && (!$staff || in_array($user['role'], self::STAFF_ROLES, true));
        $isLockedStaff = $user && in_array($user['role'], self::STAFF_ROLES, true) && $user['status'] === 'DISABLED';
        $allowed = $valid && $roleAllowed && ($user['status'] === 'ACTIVE' || $isLockedStaff);
        if ($this->clientIp !== '') $this->model->recordLoginAttempt($this->clientIp, $user ? (int) $user['id'] : null, $allowed);
        if ($valid && $roleAllowed && !$allowed && $user['status'] !== 'ACTIVE') {
            $this->audit?->record(null, null, 'LOGIN_BLOCKED', 'auth', null, ['audience' => $staff ? 'staff' : 'unified', 'reason' => 'DISABLED']);
            throw new ApiException('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.', 403);
        }
        if (!$allowed) {
            $this->audit?->record(null, null, 'LOGIN_FAILED', 'auth', null, ['audience' => $staff ? 'staff' : 'unified']);
            throw new ApiException('Tài khoản hoặc mật khẩu chưa đúng.', 401);
        }
        $this->model->resetLoginFailures((int) $user['id']);
        if (accountPasswordNeedsRehash($user['password_hash'])) {
            $user['password_hash'] = hashAccountPassword($input['password']);
            $this->model->updatePassword((int) $user['id'], $user['password_hash']);
        }
        $audience = in_array($user['role'], self::STAFF_ROLES, true) ? 'staff' : 'customer';
        $this->audit?->record((int) $user['id'], $user['role'], 'LOGIN_SUCCESS', 'auth', (int) $user['id'], ['audience' => $audience]);
        return $this->establish($user);
    }

    // Đăng ký chỉ tạo CUSTOMER; trùng email/điện thoại do unique constraint trả 409.
    public function register(array $input): array
    {
        $values = validateRegistration($input);
        // Không tạo tài khoản chồng lên phiên đang đăng nhập (trước đây phiên SALES bị thay bằng khách mới).
        if ($this->session()['user'] !== null) throw new ApiException('Bạn đang đăng nhập. Hãy đăng xuất trước khi tạo tài khoản mới.', 409);
        $this->rateLimit('register');
        try {
            $id = $this->model->createCustomer($values, hashAccountPassword($values['password']));
        } catch (PDOException $error) {
            if ($error->getCode() === '23000') throw new ApiException('Email hoặc số điện thoại đã được đăng ký.', 409);
            throw $error;
        }
        return $this->establish($this->model->findUser($id));
    }

    public function changePassword(array $input): array
    {
        $principal = requireRole($this->state['principal'] ?? null, AUTH_ROLES);
        onlyFields($input, ['currentPassword', 'newPassword']);
        $errors = [];
        $password = passwordValue($input['newPassword'] ?? null, 'newPassword', $errors);
        if ($errors) throw new ApiException('Mật khẩu mới chưa đạt yêu cầu.', 422, $errors);
        $this->rateLimit('password');
        $user = $this->model->findUser((int) $principal['id']);
        if (!$user || !is_string($input['currentPassword'] ?? null) || !verifyAccountPassword($input['currentPassword'], $user['password_hash'])) throw new ApiException('Mật khẩu hiện tại chưa đúng.', 422, ['currentPassword' => 'Mật khẩu hiện tại chưa đúng.']);
        $user['password_hash'] = hashAccountPassword($password);
        $this->model->updatePassword((int) $user['id'], $user['password_hash']);
        $this->audit?->record((int) $user['id'], $principal['role'] ?? null, 'PASSWORD_CHANGED', 'auth', (int) $user['id'], ['otherSessionsRevoked' => true]);
        return $this->establish($user);
    }

    // CUS-03: gửi OTP đặt lại mật khẩu qua SMTP HTML khi đã cấu hình MAIL_HOST; fallback xem trước ở development.
    public function requestPasswordReset(array $input): array
    {
        $mailerReady = isMailerConfigured();
        if (getenv('APP_ENV') === 'production' && !$mailerReady) throw new ApiException('Khôi phục mật khẩu qua email chưa được cấu hình.', 503);
        onlyFields($input, ['contact']);
        if (!is_string($input['contact'] ?? null)) throw new ApiException('Hãy nhập email hoặc số điện thoại.', 422);
        $this->rateLimit('reset');
        if (($this->state['reset']['sentAt'] ?? 0) + 30 > time()) throw new ApiException('Hãy chờ 30 giây trước khi yêu cầu mã mới.', 429);
        if ($this->clientIp !== '' && $this->model->recentOtpRequestsByIp($this->clientIp) >= ((int) getenv('AUTH_OTP_IP_MAX_PER_HOUR') ?: 30)) throw new ApiException('Có quá nhiều tài khoản yêu cầu mã từ mạng này. Hãy thử lại sau 1 giờ.', 429);
        $user = $this->model->findContact(normalizeContact($input['contact']));
        if (!$user || $user['status'] !== 'ACTIVE') {
            $this->model->recordOtpRequest('PASSWORD_RESET', null, $this->clientIp, false);
            throw new ApiException('Không tìm thấy tài khoản đang hoạt động với thông tin này.', 404);
        }
        $this->reserveOtp((int) $user['id'], 'PASSWORD_RESET');
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        if ($mailerReady) {
            try {
                sendOtpEmail((string) $user['email'], (string) ($user['full_name'] ?? ''), $code, 'password_reset', 5);
            } catch (Throwable) {
                throw new ApiException('Không thể gửi email xác nhận lúc này. Vui lòng kiểm tra cấu hình SMTP hoặc thử lại sau.', 502);
            }
        }
        $this->state['reset'] = ['id' => bin2hex(random_bytes(16)), 'userId' => (int) $user['id'], 'code' => $code, 'expiresAt' => time() + 300, 'attempts' => 0, 'token' => null, 'sentAt' => time()];
        // Người yêu cầu chưa đăng nhập nên không gán actor; entity là tài khoản được yêu cầu.
        $this->audit?->record(null, null, 'PASSWORD_RESET_REQUESTED', 'auth', (int) $user['id'], ['emailSent' => $mailerReady]);
        if ($mailerReady) {
            return ['challengeId' => $this->state['reset']['id'], 'email' => maskEmail((string) $user['email']), 'retryAfterSeconds' => 30, 'expiresInSeconds' => 300, 'emailSent' => true];
        }
        return ['challengeId' => $this->state['reset']['id'], 'email' => maskEmail((string) $user['email']), 'previewCode' => $code, 'retryAfterSeconds' => 30, 'expiresInSeconds' => 300, 'emailSent' => false, 'demo' => true];
    }

    public function verifyPasswordReset(array $input): array
    {
        onlyFields($input, ['challengeId', 'code']);
        if (!is_string($input['challengeId'] ?? null) || !is_string($input['code'] ?? null) || !preg_match('/^\d{6}$/', $input['code'])) throw new ApiException('Mã xác nhận cần có 6 chữ số.', 422);
        $reset = $this->state['reset'] ?? null;
        if (!$reset || $reset['token'] !== null || !hash_equals($reset['id'], $input['challengeId']) || $reset['expiresAt'] <= time()) throw new ApiException('Mã xác nhận đã hết hạn hoặc không còn hiệu lực.', 422);
        if (++$this->state['reset']['attempts'] > 5) { unset($this->state['reset']); throw new ApiException('Bạn đã nhập sai quá nhiều lần. Hãy yêu cầu mã mới.', 429); }
        if (!hash_equals($reset['code'], $input['code'])) throw new ApiException('Mã xác nhận chưa đúng.', 422);
        $this->state['reset']['token'] = bin2hex(random_bytes(32));
        return ['resetToken' => $this->state['reset']['token']];
    }

    // Đặt lại xong không tự đăng nhập; mọi phiên cũ của tài khoản hết hiệu lực vì hash đổi.
    public function confirmPasswordReset(array $input): array
    {
        onlyFields($input, ['resetToken', 'newPassword']);
        $reset = $this->state['reset'] ?? null;
        if (!$reset || !is_string($reset['token']) || !is_string($input['resetToken'] ?? null) || !hash_equals($reset['token'], $input['resetToken']) || $reset['expiresAt'] <= time()) throw new ApiException('Phiên đặt lại mật khẩu đã hết hạn. Hãy bắt đầu lại.', 422);
        $errors = [];
        $password = passwordValue($input['newPassword'] ?? null, 'newPassword', $errors);
        if ($errors) throw new ApiException('Mật khẩu mới chưa đạt yêu cầu.', 422, $errors);
        $this->model->updatePassword($reset['userId'], hashAccountPassword($password));
        $owner = $this->model->findUser((int) $reset['userId']);
        $this->audit?->record((int) $reset['userId'], $owner['role'] ?? null, 'PASSWORD_RESET', 'auth', (int) $reset['userId'], ['otherSessionsRevoked' => true]);
        unset($this->state['reset'], $this->state['principal']);
        return ['passwordChanged' => true];
    }

    // CUS-04: đổi email đăng nhập cần mật khẩu hiện tại + mã gửi tới email mới (gửi SMTP thật khi đã cấu hình MAIL_HOST).
    // Chỉ khách tự đổi email; email nhân viên do ADMIN quản lý qua /admin/users (giao diện cũng chỉ mở cho khách).
    public function requestEmailChange(array $input): array
    {
        $principal = requireRole($this->state['principal'] ?? null, ['CUSTOMER']);
        $mailerReady = isMailerConfigured();
        if (getenv('APP_ENV') === 'production' && !$mailerReady) throw new ApiException('Xác minh email chưa được cấu hình.', 503);
        onlyFields($input, ['newEmail', 'currentPassword']);
        $errors = [];
        $email = emailValue($input['newEmail'] ?? '', 'newEmail', $errors);
        if ($errors) throw new ApiException('Hãy kiểm tra email mới.', 422, $errors);
        $this->rateLimit('email');
        $user = $this->model->findUser((int) $principal['id']);
        if (!$user || !is_string($input['currentPassword'] ?? null) || !verifyAccountPassword($input['currentPassword'], $user['password_hash'])) throw new ApiException('Mật khẩu hiện tại chưa đúng.', 422, ['currentPassword' => 'Mật khẩu hiện tại chưa đúng.']);
        if ($email === $user['email']) throw new ApiException('Email mới trùng email hiện tại.', 422, ['newEmail' => 'Email mới trùng email hiện tại.']);
        if ($this->model->findContact($email)) throw new ApiException('Email đã được sử dụng.', 409, ['newEmail' => 'Email đã được sử dụng.']);
        $this->reserveOtp((int) $user['id'], 'EMAIL_CHANGE');
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        if ($mailerReady) {
            try {
                sendOtpEmail($email, (string) ($user['full_name'] ?? ''), $code, 'email_change', 5);
            } catch (Throwable) {
                throw new ApiException('Không thể gửi email xác minh lúc này. Vui lòng kiểm tra cấu hình SMTP hoặc thử lại sau.', 502);
            }
        }
        $this->state['emailChange'] = ['id' => bin2hex(random_bytes(16)), 'userId' => (int) $user['id'], 'email' => $email, 'code' => $code, 'expiresAt' => time() + 300, 'attempts' => 0];
        $this->audit?->record((int) $user['id'], $principal['role'] ?? null, 'EMAIL_CHANGE_REQUESTED', 'auth', (int) $user['id'], ['newEmail' => maskEmail($email), 'emailSent' => $mailerReady]);
        if ($mailerReady) {
            return ['challengeId' => $this->state['emailChange']['id'], 'email' => $email, 'expiresInSeconds' => 300, 'emailSent' => true];
        }
        return ['challengeId' => $this->state['emailChange']['id'], 'email' => $email, 'previewCode' => $code, 'expiresInSeconds' => 300, 'emailSent' => false, 'demo' => true];
    }

    public function confirmEmailChange(array $input): array
    {
        $principal = requireRole($this->state['principal'] ?? null, ['CUSTOMER']);
        onlyFields($input, ['challengeId', 'code']);
        if (!is_string($input['challengeId'] ?? null) || !is_string($input['code'] ?? null) || !preg_match('/^\d{6}$/', $input['code'])) throw new ApiException('Mã xác nhận cần có 6 chữ số.', 422);
        $change = $this->state['emailChange'] ?? null;
        if (!$change || $change['userId'] !== (int) $principal['id'] || !hash_equals($change['id'], $input['challengeId']) || $change['expiresAt'] <= time()) throw new ApiException('Mã xác nhận đã hết hạn hoặc không còn hiệu lực.', 422);
        if (++$this->state['emailChange']['attempts'] > 5) {
            unset($this->state['emailChange']);
            $this->audit?->record((int) $principal['id'], $principal['role'] ?? null, 'EMAIL_CHANGE_FAILED', 'auth', (int) $principal['id'], ['reason' => 'TOO_MANY_ATTEMPTS']);
            throw new ApiException('Bạn đã nhập sai quá nhiều lần. Hãy yêu cầu mã mới.', 429);
        }
        if (!hash_equals($change['code'], $input['code'])) throw new ApiException('Mã xác nhận chưa đúng.', 422);
        $before = $this->model->findUser($change['userId']);
        $oldEmail = (string) ($before['email'] ?? '');
        try {
            $this->model->updateEmail($change['userId'], $change['email']);
        } catch (PDOException $error) {
            if ($error->getCode() === '23000') throw new ApiException('Email đã được sử dụng.', 409);
            throw $error;
        }
        unset($this->state['emailChange']);
        // Cảnh báo tới email CŨ (chủ tài khoản thật) rồi ghi audit; email trong audit luôn đã che.
        $noticed = $oldEmail !== '' && $this->notifyOldEmail($oldEmail, (string) ($before['full_name'] ?? ''), $change['email']);
        $this->audit?->record((int) $change['userId'], $principal['role'] ?? null, 'EMAIL_CHANGED', 'auth', (int) $change['userId'], ['oldEmail' => maskEmail($oldEmail), 'newEmail' => maskEmail($change['email']), 'oldEmailNotified' => $noticed]);
        return $this->session();
    }

    // Không bao giờ làm hỏng việc đổi email: chưa cấu hình SMTP hoặc gửi lỗi thì trả false và chỉ ghi vào audit.
    private function notifyOldEmail(string $oldEmail, string $fullName, string $newEmail): bool
    {
        if (!isMailerConfigured()) return false;
        try {
            sendEmailChangedNotice($oldEmail, $fullName, maskEmail($newEmail));
            return true;
        } catch (Throwable) {
            return false;
        }
    }

    public function logout(): array
    {
        $principal = $this->state['principal'] ?? null;
        if (is_array($principal)) $this->audit?->record((int) $principal['id'], $principal['role'] ?? null, 'LOGOUT', 'auth', (int) $principal['id']);
        unset($this->state['principal'], $this->state['reset'], $this->state['emailChange']);
        return ['user' => null, 'expiresAt' => null];
    }
}
