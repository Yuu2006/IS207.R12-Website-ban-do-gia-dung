<?php
declare(strict_types=1);
require_once __DIR__ . '/../models/admin-user-model.php';
require_once __DIR__ . '/../middleware/role-middleware.php';
require_once __DIR__ . '/../middleware/validation-middleware.php';
require_once __DIR__ . '/../utils/account-password.php';
require_once __DIR__ . '/../utils/mailer.php';

// USR-01: staff account management; all authorization and invariants are enforced here, not in React.
class AdminUserService
{
    private const ROLES = ['CUSTOMER', 'ADMIN', 'SALES', 'WAREHOUSE', 'TECHNICIAN'];
    private const ROLE_LABELS = [
        'CUSTOMER' => 'Khách hàng',
        'ADMIN' => 'Quản trị viên',
        'SALES' => 'Bán hàng',
        'WAREHOUSE' => 'Kho hàng',
        'TECHNICIAN' => 'Kỹ thuật viên',
    ];

    // Sinh mật khẩu tạm ngẫu nhiên an toàn (đủ chữ hoa, chữ thường, chữ số, tối thiểu 10 ký tự).
    private function generateTemporaryPassword(): string
    {
        $upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
        $lower = 'abcdefghijkmnopqrstuvwxyz';
        $digits = '23456789';
        $all = $upper . $lower . $digits;
        $chars = [
            $upper[random_int(0, strlen($upper) - 1)],
            $lower[random_int(0, strlen($lower) - 1)],
            $digits[random_int(0, strlen($digits) - 1)],
        ];
        for ($i = 0; $i < 7; $i++) {
            $chars[] = $all[random_int(0, strlen($all) - 1)];
        }
        // Xáo trộn thứ tự bằng random_int để không đoán được vị trí ký tự.
        for ($i = count($chars) - 1; $i > 0; $i--) {
            $j = random_int(0, $i);
            [$chars[$i], $chars[$j]] = [$chars[$j], $chars[$i]];
        }
        return implode('', $chars);
    }

    public function __construct(private AdminUserModel $model) {}

    // Require the fixed ADMIN role before every admin-user operation.
    private function actor(?array $principal): array
    {
        return requireRole($principal, ['ADMIN']);
    }

    // Recheck the acting administrator inside the mutation transaction.
    private function activeActor(int $id): array
    {
        $actor = $this->model->findAccount($id, true);
        if (!$actor || (int) $actor['is_deleted'] === 1 || $actor['status'] !== 'ACTIVE' || $actor['role'] !== 'ADMIN') {
            throw new ApiException('Phiên quản trị không còn hợp lệ.', 401);
        }
        return $actor;
    }

    // Reject IDs that cannot be represented safely by this PHP runtime.
    private function targetId(string $id): int
    {
        $value = filter_var($id, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($value === false) throw new ApiException('Không tìm thấy tài khoản.', 404);
        return $value;
    }

    // Normalize PDO's SQLSTATE representations before mapping duplicate fields to 409.
    private function isUniqueViolation(PDOException $error): bool
    {
        return (string) $error->getCode() === '23000' || ($error->errorInfo[0] ?? null) === '23000';
    }

    // Validate filters, fixed role/status values and bounded pagination.
    private function listFilters(array $query): array
    {
        onlyFields($query, ['q', 'role', 'status', 'page', 'perPage']);
        $errors = [];
        $q = textValue($query['q'] ?? '', 'q', 100, false, $errors);
        $role = $query['role'] ?? '';
        $status = $query['status'] ?? '';
        if (!is_string($role) || ($role !== '' && !in_array($role, self::ROLES, true))) $errors['role'] = 'Vai trò không hợp lệ.';
        if (!is_string($status) || ($status !== '' && !in_array($status, ['ACTIVE', 'DISABLED'], true))) $errors['status'] = 'Trạng thái không hợp lệ.';
        $page = $this->positiveQueryInt($query['page'] ?? '1', 'page', 1000000, $errors);
        $perPage = $this->positiveQueryInt($query['perPage'] ?? '10', 'perPage', 50, $errors);
        if ($errors) throw new ApiException('Bộ lọc tài khoản chưa hợp lệ.', 422, $errors);
        return compact('q', 'role', 'status', 'page', 'perPage');
    }

    // Parse a positive decimal query value without accepting arrays or coercion.
    private function positiveQueryInt(mixed $value, string $field, int $max, array &$errors): int
    {
        if (!is_string($value) || preg_match('/^[1-9][0-9]*$/D', $value) !== 1 || strlen($value) > 9) {
            $errors[$field] = 'Giá trị phân trang chưa hợp lệ.';
            return 1;
        }
        $integer = (int) $value;
        if ($integer > $max) { $errors[$field] = 'Giá trị phân trang vượt giới hạn.'; return 1; }
        return $integer;
    }

    // Whitelist and normalize the account identity fields shared by create and update.
    private function fields(array $input, array $current = [], bool $creating = false): array
    {
        $allowed = ['fullName', 'email', 'phone', 'role'];
        if ($creating) $allowed[] = 'password';
        onlyFields($input, $allowed);
        if (!$creating && !$input) throw new ApiException('Cần ít nhất một trường để cập nhật.', 422);

        $values = array_merge($current, $input);
        $errors = [];
        $keepExistingEmail = !$creating && is_string($values['email'] ?? null)
            && normalizeContact($values['email']) === strtolower((string) ($current['email'] ?? ''));
        $result = [
            'fullName' => textValue($values['fullName'] ?? null, 'fullName', 150, true, $errors),
            'email' => $keepExistingEmail ? strtolower((string) $current['email']) : emailValue($values['email'] ?? null, 'email', $errors),
            'phone' => phoneValue($values['phone'] ?? '', 'phone', false, $errors),
            'role' => textValue($values['role'] ?? null, 'role', 20, true, $errors),
        ];
        if (!in_array($result['role'], self::ROLES, true)) $errors['role'] = 'Vai trò không hợp lệ.';
        if ($creating) {
            $rawPassword = $input['password'] ?? null;
            if ($rawPassword === null || (is_string($rawPassword) && trim($rawPassword) === '')) {
                $result['password'] = $this->generateTemporaryPassword();
                $result['passwordAutoGenerated'] = true;
            } else {
                $result['password'] = passwordValue($rawPassword, 'password', $errors);
                $result['passwordAutoGenerated'] = false;
            }
        }
        if ($errors) throw new ApiException('Hãy kiểm tra thông tin tài khoản.', 422, $errors);
        return $result;
    }

    // Return an ADMIN-only filtered account page.
    public function list(?array $principal, array $query): array
    {
        $this->actor($principal);
        return $this->model->list($this->listFilters($query));
    }

    // Create a password-hashed account and audit it atomically.
    public function create(?array $principal, array $input): array
    {
        $actor = $this->actor($principal);
        $values = $this->fields($input, [], true);
        if ($values['role'] === 'ADMIN') {
            throw new ApiException('Quản trị viên chỉ được cấp vai trò dưới Quản trị viên.', 403, ['role' => 'Không thể cấp vai trò Quản trị viên.']);
        }
        try {
            $id = $this->model->transaction(function () use ($actor, $values) {
                $this->activeActor((int) $actor['id']);
                $id = $this->model->create($values, hashAccountPassword($values['password']));
                $this->model->audit((int) $actor['id'], $actor['role'], 'USER_CREATE', $id, ['role' => $values['role']]);
                return $id;
            });
        } catch (PDOException $error) {
            if ($this->isUniqueViolation($error)) throw new ApiException('Email hoặc số điện thoại đã được sử dụng.', 409);
            throw $error;
        }
        $created = $this->model->get($id) ?? throw new ApiException('Không thể tải tài khoản vừa tạo.', 500);
        if (!empty($values['passwordAutoGenerated'])) {
            $emailSent = false;
            if (isMailerConfigured()) {
                try {
                    $roleLabel = self::ROLE_LABELS[$values['role']] ?? $values['role'];
                    sendStaffWelcomeEmail($values['email'], $values['fullName'], $roleLabel, $values['password']);
                    $emailSent = true;
                } catch (Throwable $mailError) {
                    error_log('Staff welcome email failed for user #' . $id . ': ' . $mailError->getMessage());
                }
            }
            $created['temporaryPasswordSent'] = $emailSent;
            // Khi môi trường local chưa cấu hình SMTP, trả mật khẩu tạm một lần cho admin thay vì làm mất.
            if (!$emailSent && getenv('APP_ENV') !== 'production') {
                $created['temporaryPassword'] = $values['password'];
            }
        }
        return $created;
    }

    // Update profile/role fields while protecting the acting and final administrators.
    public function update(?array $principal, string $id, array $input): array
    {
        $actor = $this->actor($principal);
        $targetId = $this->targetId($id);
        try {
            $this->model->transaction(function () use ($actor, $targetId, $input) {
                $activeAdminIds = $this->model->activeAdminIdsForUpdate();
                $this->activeActor((int) $actor['id']);
                $current = $this->model->findAccount($targetId, true);
                if (!$current || (int) $current['is_deleted'] === 1) throw new ApiException('Không tìm thấy tài khoản.', 404);
                $values = $this->fields($input, [
                    'fullName' => $current['full_name'], 'email' => $current['email'],
                    'phone' => $current['phone'] ?? '', 'role' => $current['role'],
                ]);
                if ($current['role'] !== 'ADMIN' && $values['role'] === 'ADMIN') {
                    throw new ApiException('Quản trị viên chỉ được phân quyền dưới Quản trị viên.', 403, ['role' => 'Không thể nâng lên vai trò Quản trị viên.']);
                }
                if ($targetId === (int) $actor['id'] && $values['role'] !== 'ADMIN') {
                    throw new ApiException('Không thể tự hạ quyền tài khoản quản trị đang sử dụng.', 409);
                }
                if ($current['role'] === 'ADMIN' && $current['status'] === 'ACTIVE' && $values['role'] !== 'ADMIN') {
                    if (count($activeAdminIds) <= 1) throw new ApiException('Không thể hạ quyền quản trị viên hoạt động cuối cùng.', 409);
                }
                $changed = [];
                foreach (['fullName' => 'full_name', 'email' => 'email', 'phone' => 'phone', 'role' => 'role'] as $key => $column) {
                    // NULL phone and '' are the same value; comparing them strictly would log a phantom change.
                    if ((string) ($current[$column] ?? '') !== (string) $values[$key]) $changed[] = $key;
                }
                if (!$changed) return;
                $this->model->update($targetId, $values);
                $this->model->audit((int) $actor['id'], $actor['role'], 'USER_UPDATE', $targetId, ['changedFields' => $changed, 'role' => ['from' => $current['role'], 'to' => $values['role']]]);
            });
        } catch (PDOException $error) {
            if ($this->isUniqueViolation($error)) throw new ApiException('Email hoặc số điện thoại đã được sử dụng.', 409);
            throw $error;
        }
        return $this->model->get($targetId) ?? throw new ApiException('Không tìm thấy tài khoản.', 404);
    }

    // Verify the acting administrator's password for high-impact mutations (lock / delete).
    private function verifyActorPassword(array $actorRow, mixed $adminPassword): void
    {
        if (!is_string($adminPassword) || trim($adminPassword) === '') {
            throw new ApiException('Vui lòng nhập mật khẩu quản trị viên để xác nhận.', 422, ['adminPassword' => 'Mật khẩu quản trị viên là bắt buộc.']);
        }
        if (!verifyAccountPassword($adminPassword, (string) ($actorRow['password_hash'] ?? ''))) {
            throw new ApiException('Mật khẩu quản trị viên không đúng.', 403, ['adminPassword' => 'Mật khẩu quản trị viên không đúng.']);
        }
    }

    // Lock or unlock an account with admin password confirmation (for lock), audit trail and last-admin safeguards.
    public function changeStatus(?array $principal, string $id, array $input): array
    {
        $actor = $this->actor($principal);
        onlyFields($input, ['status', 'reason', 'adminPassword']);
        $errors = [];
        $status = $input['status'] ?? null;
        if (!is_string($status) || !in_array($status, ['ACTIVE', 'DISABLED'], true)) $errors['status'] = 'Trạng thái đích không hợp lệ.';
        $reason = textValue($input['reason'] ?? '', 'reason', 255, false, $errors);
        $adminPassword = $input['adminPassword'] ?? null;
        if ($status === 'DISABLED' && (!is_string($adminPassword) || trim($adminPassword) === '')) {
            $errors['adminPassword'] = 'Vui lòng nhập mật khẩu quản trị viên để khóa tài khoản.';
        }
        if ($errors) throw new ApiException('Hãy kiểm tra thông tin xác nhận.', 422, $errors);

        $targetId = $this->targetId($id);
        $this->model->transaction(function () use ($actor, $targetId, $status, $reason, $adminPassword) {
            $activeAdminIds = $this->model->activeAdminIdsForUpdate();
            $actorRow = $this->activeActor((int) $actor['id']);
            if ($status === 'DISABLED') {
                $this->verifyActorPassword($actorRow, $adminPassword);
            }
            $current = $this->model->findAccount($targetId, true);
            if (!$current || (int) $current['is_deleted'] === 1) throw new ApiException('Không tìm thấy tài khoản.', 404);
            if ($targetId === (int) $actor['id'] && $status === 'DISABLED') throw new ApiException('Không thể tự khóa tài khoản quản trị đang sử dụng.', 409);
            if ($current['status'] === $status) throw new ApiException($status === 'DISABLED' ? 'Tài khoản đã bị khóa.' : 'Tài khoản đang hoạt động.', 409);
            if ($status === 'DISABLED' && $current['role'] === 'ADMIN' && count($activeAdminIds) <= 1) {
                throw new ApiException('Không thể khóa quản trị viên hoạt động cuối cùng.', 409);
            }
            $effectiveReason = $reason !== '' ? $reason : null;
            $this->model->changeStatus($targetId, $status, (int) $actor['id'], $effectiveReason);
            $this->model->audit((int) $actor['id'], $actor['role'], $status === 'DISABLED' ? 'USER_DISABLE' : 'USER_ENABLE', $targetId, [
                'from' => $current['status'], 'to' => $status, 'reason' => $effectiveReason ?? ($status === 'DISABLED' ? 'Khóa bởi quản trị viên' : 'Mở khóa bởi quản trị viên'),
            ]);
        });
        return $this->model->get($targetId) ?? throw new ApiException('Không tìm thấy tài khoản.', 404);
    }

    // Soft-delete and anonymize an already-locked account; requires admin password confirmation and a reason.
    public function delete(?array $principal, string $id, array $input): array
    {
        $actor = $this->actor($principal);
        onlyFields($input, ['adminPassword', 'reason']);
        $errors = [];
        $adminPassword = $input['adminPassword'] ?? null;
        if (!is_string($adminPassword) || trim($adminPassword) === '') {
            $errors['adminPassword'] = 'Vui lòng nhập mật khẩu quản trị viên để xác nhận xóa.';
        }
        $reason = textValue($input['reason'] ?? null, 'reason', 255, true, $errors);
        $reasonLength = preg_match_all('/./us', $reason);
        if ($reasonLength === false || $reasonLength < 3) {
            $errors['reason'] = 'Lý do xóa cần ít nhất 3 ký tự.';
        }
        if ($errors) throw new ApiException('Hãy nhập mật khẩu quản trị viên và lý do xóa hợp lệ.', 422, $errors);

        $targetId = $this->targetId($id);
        $this->model->transaction(function () use ($actor, $targetId, $adminPassword, $reason) {
            $activeAdminIds = $this->model->activeAdminIdsForUpdate();
            $actorRow = $this->activeActor((int) $actor['id']);
            $this->verifyActorPassword($actorRow, $adminPassword);
            $current = $this->model->findAccount($targetId, true);
            if (!$current || (int) $current['is_deleted'] === 1) throw new ApiException('Không tìm thấy tài khoản.', 404);
            if ($targetId === (int) $actor['id']) throw new ApiException('Không thể tự xóa tài khoản quản trị đang sử dụng.', 409);
            if ($current['role'] === 'ADMIN' && $current['status'] === 'ACTIVE' && count($activeAdminIds) <= 1) {
                throw new ApiException('Không thể xóa quản trị viên hoạt động cuối cùng.', 409);
            }
            if ($current['status'] !== 'DISABLED') {
                throw new ApiException('Hãy khóa tài khoản trước khi xóa.', 409);
            }
            $this->model->softDeleteAndAnonymize($targetId, (int) $actor['id'], $reason);
            $this->model->audit((int) $actor['id'], $actor['role'], 'USER_DELETE', $targetId, [
                'role' => $current['role'],
                'reason' => $reason,
                'anonymized' => true,
            ]);
        });
        return ['id' => (string) $targetId, 'deleted' => true];
    }
}
