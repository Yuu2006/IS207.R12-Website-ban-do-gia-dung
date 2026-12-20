<?php
declare(strict_types=1);

// Truy vấn users/addresses qua PDO; không xử lý HTTP hay quyền.
class UserModel
{
    private const USER_COLUMNS = 'id, full_name, email, phone, birth_date, avatar_url, password_hash, role, status, failed_login_count, locked_until';
    private const ADDRESS_COLUMNS = 'id, recipient_name, phone, address_line, province, district, ward, is_default';

    public function __construct(private PDO $pdo) {}

    // Chạy callback trong một transaction, rollback khi có lỗi.
    public function transaction(callable $work): mixed
    {
        $this->pdo->beginTransaction();
        try {
            $result = $work();
            $this->pdo->commit();
            return $result;
        } catch (Throwable $error) {
            if ($this->pdo->inTransaction()) $this->pdo->rollBack();
            throw $error;
        }
    }

    // Sự kiện LOGIN_SUCCESS/LOGOUT của một tài khoản, mới nhất trước; dùng index actor/thời gian của audit_logs.
    public function recentLoginEvents(int $userId, int $limit): array
    {
        $statement = $this->pdo->prepare("SELECT id, action, created_at FROM audit_logs WHERE actor_id = ? AND entity_type = 'auth' AND action IN ('LOGIN_SUCCESS', 'LOGOUT') AND is_deleted = 0 ORDER BY id DESC LIMIT " . $limit);
        $statement->execute([$userId]);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }

    public function findUser(int $id, bool $lock = false): ?array
    {
        $stmt = $this->pdo->prepare('SELECT ' . self::USER_COLUMNS . ' FROM users WHERE id = ? AND is_deleted = 0' . ($lock ? ' FOR UPDATE' : ''));
        $stmt->execute([$id]);
        return $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    // Email chứa @, còn lại là số điện thoại đã chuẩn hóa; cả hai đều unique.
    public function findContact(string $contact): ?array
    {
        $column = str_contains($contact, '@') ? 'email' : 'phone';
        $stmt = $this->pdo->prepare('SELECT ' . self::USER_COLUMNS . " FROM users WHERE $column = ? AND is_deleted = 0 LIMIT 1");
        $stmt->execute([$contact]);
        return $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    public function createCustomer(array $values, string $passwordHash): int
    {
        $stmt = $this->pdo->prepare("INSERT INTO users (full_name, email, phone, password_hash, role, status) VALUES (?, ?, ?, ?, 'CUSTOMER', 'ACTIVE')");
        $stmt->execute([$values['fullName'], $values['email'], $values['phone'] ?: null, $passwordHash]);
        return (int) $this->pdo->lastInsertId();
    }

    public function updateProfile(int $id, array $values): void
    {
        $stmt = $this->pdo->prepare('UPDATE users SET full_name = ?, phone = ?, birth_date = ?, avatar_url = ? WHERE id = ? AND is_deleted = 0');
        $stmt->execute([$values['fullName'], $values['phone'] ?: null, $values['birthDate'] ?: null, $values['avatarUrl'] ?: null, $id]);
    }

    public function updateEmail(int $id, string $email): void
    {
        $this->pdo->prepare('UPDATE users SET email = ? WHERE id = ? AND is_deleted = 0')->execute([$email, $id]);
    }

    public function recordLoginAttempt(string $ip, ?int $userId, bool $succeeded): void
    {
        $this->pdo->prepare('INSERT INTO auth_login_attempts (ip_address, user_id, succeeded, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())')->execute([$ip, $userId, (int) $succeeded]);
    }

    // Số tài khoản khác nhau bị đăng nhập sai từ một IP trong 15 phút, cộng số lần sai không khớp tài khoản nào.
    // Đếm theo tài khoản chứ không theo lượt: nhiều máy cùng Wi-Fi (chung IP) không chặn nhau khi mỗi người sai trên tài khoản của mình.
    public function recentFailedLogins(string $ip): int
    {
        $stmt = $this->pdo->prepare('SELECT COUNT(DISTINCT user_id) + COALESCE(SUM(user_id IS NULL), 0) FROM auth_login_attempts WHERE ip_address = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 15 MINUTE AND succeeded = 0');
        $stmt->execute([$ip]);
        return (int) $stmt->fetchColumn();
    }

    // Số tài khoản khác nhau được yêu cầu mã OTP từ một IP trong 1 giờ, cộng số yêu cầu cho email/SĐT không tồn tại.
    public function recentOtpRequestsByIp(string $ip): int
    {
        $stmt = $this->pdo->prepare('SELECT COUNT(DISTINCT user_id) + COALESCE(SUM(user_id IS NULL), 0) FROM auth_otp_requests WHERE ip_address = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR');
        $stmt->execute([$ip]);
        return (int) $stmt->fetchColumn();
    }

    public function recordOtpRequest(string $purpose, ?int $userId, string $ip, bool $sent): void
    {
        $this->pdo->prepare('INSERT INTO auth_otp_requests (purpose, user_id, ip_address, sent, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())')->execute([$purpose, $userId, $ip, (int) $sent]);
    }

    // Giữ một lượt gửi mã cho tài khoản, dù yêu cầu đến từ phiên nào. Khóa dòng user để hai request song song
    // không cùng lọt qua. Trả null nếu được gửi, ngược lại là số giây phải chờ.
    public function reserveOtpSend(int $userId, string $purpose, string $ip, int $cooldownSeconds, int $maxPerHour): ?int
    {
        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare('SELECT id FROM users WHERE id = ? FOR UPDATE')->execute([$userId]);
            $stmt = $this->pdo->prepare('SELECT COUNT(*) AS hourly,
                    TIMESTAMPDIFF(SECOND, MAX(created_at), UTC_TIMESTAMP()) AS since_last,
                    TIMESTAMPDIFF(SECOND, MIN(created_at), UTC_TIMESTAMP()) AS since_first
                FROM auth_otp_requests WHERE user_id = ? AND purpose = ? AND sent = 1 AND created_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR');
            $stmt->execute([$userId, $purpose]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            $wait = null;
            if ((int) $row['hourly'] > 0 && (int) $row['since_last'] < $cooldownSeconds) $wait = $cooldownSeconds - (int) $row['since_last'];
            elseif ((int) $row['hourly'] >= $maxPerHour) $wait = max(1, 3600 - (int) $row['since_first']);
            $this->recordOtpRequest($purpose, $userId, $ip, $wait === null);
            $this->pdo->commit();
            return $wait;
        } catch (Throwable $error) {
            if ($this->pdo->inTransaction()) $this->pdo->rollBack();
            throw $error;
        }
    }

    // Đổi hash cũng reset bộ đếm sai; phiên cũ tự hết hiệu lực vì dấu hash đổi.
    public function updatePassword(int $id, string $passwordHash): void
    {
        $this->pdo->prepare('UPDATE users SET password_hash = ?, failed_login_count = 0, locked_until = NULL WHERE id = ?')->execute([$passwordHash, $id]);
    }

    // Sai 5 lần liên tiếp khóa đăng nhập 15 phút; cập nhật có điều kiện nên request đồng thời vẫn đếm đúng.
    public function recordLoginFailure(int $id): void
    {
        $this->pdo->prepare('UPDATE users SET failed_login_count = LEAST(failed_login_count + 1, 255), locked_until = IF(failed_login_count >= 5, UTC_TIMESTAMP() + INTERVAL 15 MINUTE, locked_until) WHERE id = ?')->execute([$id]);
    }

    public function resetLoginFailures(int $id): void
    {
        $this->pdo->prepare('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = ? AND (failed_login_count > 0 OR locked_until IS NOT NULL)')->execute([$id]);
    }

    public function addresses(int $userId): array
    {
        $stmt = $this->pdo->prepare('SELECT ' . self::ADDRESS_COLUMNS . ' FROM addresses WHERE user_id = ? AND is_deleted = 0 ORDER BY id');
        $stmt->execute([$userId]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function insertAddress(int $userId, array $values): void
    {
        $stmt = $this->pdo->prepare('INSERT INTO addresses (user_id, recipient_name, phone, address_line, province, district, ward, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $stmt->execute([$userId, $values['recipientName'], $values['phone'], $values['addressLine'], $values['province'], $values['district'] ?: null, $values['ward'] ?: null, (int) $values['isDefault']]);
    }

    public function updateAddress(int $userId, int $id, array $values): void
    {
        $stmt = $this->pdo->prepare('UPDATE addresses SET recipient_name = ?, phone = ?, address_line = ?, province = ?, district = ?, ward = ?, is_default = ? WHERE id = ? AND user_id = ? AND is_deleted = 0');
        $stmt->execute([$values['recipientName'], $values['phone'], $values['addressLine'], $values['province'], $values['district'] ?: null, $values['ward'] ?: null, (int) $values['isDefault'], $id, $userId]);
    }

    public function softDeleteAddress(int $userId, int $id): void
    {
        $this->pdo->prepare('UPDATE addresses SET is_deleted = 1, is_default = 0 WHERE id = ? AND user_id = ?')->execute([$id, $userId]);
    }

    public function setDefaultAddress(int $userId, ?int $id): void
    {
        $this->pdo->prepare('UPDATE addresses SET is_default = (id <=> ?) WHERE user_id = ? AND is_deleted = 0')->execute([$id, $userId]);
    }

    public static function publicUser(array $user): array
    {
        return ['id' => (string) $user['id'], 'fullName' => $user['full_name'], 'email' => $user['email'], 'phone' => $user['phone'] ?? '', 'birthDate' => $user['birth_date'] ?? '', 'avatarUrl' => $user['avatar_url'] ?? '', 'role' => $user['role'], 'status' => $user['status'] ?? 'ACTIVE'];
    }

    public static function publicAddress(array $address): array
    {
        return ['id' => (string) $address['id'], 'recipientName' => $address['recipient_name'], 'phone' => $address['phone'], 'addressLine' => $address['address_line'], 'province' => $address['province'], 'district' => $address['district'] ?? '', 'ward' => $address['ward'] ?? '', 'isDefault' => (bool) $address['is_default']];
    }
}
