<?php
declare(strict_types=1);

require_once __DIR__ . '/../utils/response.php';

// Quy tắc thuần của bảo hành/sửa chữa (không truy cập DB): hạn bảo hành theo ngày Việt Nam, bảng chuyển trạng thái, báo giá, mã phiếu.
final class WarrantyRules
{
    public const TIMEZONE = 'Asia/Ho_Chi_Minh';
    public const EXPIRING_DAYS = 30;
    // Yêu cầu ở các trạng thái này không còn "đang mở" (khớp cột sinh open_warranty_id trong migration 028).
    public const CLOSED_STATUSES = ['RETURNED', 'CANCELLED', 'REJECTED', 'CLOSED_UNREPAIRED'];
    public const STATUSES = ['SUBMITTED', 'ACCEPTED', 'ASSIGNED', 'DIAGNOSING', 'IN_WARRANTY', 'OUT_OF_WARRANTY', 'QUOTED', 'REPAIRING', 'REPLACING', 'COMPLETED', 'RETURNED', 'CANCELLED', 'REJECTED', 'CLOSED_UNREPAIRED'];
    public const METHODS = ['ONSITE' => 'Sửa tại nhà', 'DROP_OFF' => 'Mang tới cửa hàng'];
    public const SLOTS = ['MORNING' => '08:00–12:00', 'AFTERNOON' => '13:00–17:00', 'EVENING' => '17:00–20:00'];
    // from => [to => vai trò được phép]. QUOTED và hai nhánh sau báo giá đi qua endpoint riêng nhưng vẫn theo bảng này.
    public const TRANSITIONS = [
        'SUBMITTED' => ['ACCEPTED' => ['SALES', 'ADMIN'], 'REJECTED' => ['SALES', 'ADMIN'], 'CANCELLED' => ['CUSTOMER']],
        'ACCEPTED' => ['ASSIGNED' => ['SALES', 'ADMIN']],
        'ASSIGNED' => ['ASSIGNED' => ['SALES', 'ADMIN'], 'DIAGNOSING' => ['TECHNICIAN']],
        'DIAGNOSING' => ['IN_WARRANTY' => ['TECHNICIAN'], 'OUT_OF_WARRANTY' => ['TECHNICIAN']],
        'IN_WARRANTY' => ['REPAIRING' => ['TECHNICIAN'], 'REPLACING' => ['TECHNICIAN']],
        'OUT_OF_WARRANTY' => ['QUOTED' => ['SALES', 'ADMIN']],
        'QUOTED' => ['REPAIRING' => ['CUSTOMER'], 'CLOSED_UNREPAIRED' => ['CUSTOMER']],
        'REPAIRING' => ['COMPLETED' => ['TECHNICIAN']],
        'REPLACING' => ['COMPLETED' => ['WAREHOUSE']],
        'COMPLETED' => ['RETURNED' => ['SALES', 'ADMIN']],
    ];
    // Các bước không đi qua POST /transitions mà có endpoint riêng (kèm dữ liệu báo giá/phản hồi).
    public const DEDICATED_TARGETS = ['OUT_OF_WARRANTY>QUOTED', 'QUOTED>REPAIRING', 'QUOTED>CLOSED_UNREPAIRED'];

    // Ngày hôm nay theo giờ Việt Nam dạng Y-m-d.
    public static function today(?DateTimeImmutable $now = null): string
    {
        return ($now ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))->setTimezone(new DateTimeZone(self::TIMEZONE))->format('Y-m-d');
    }

    // Cộng tháng giống DATE_ADD của MySQL: ngày cuối tháng bị kẹp (31/01 + 1 tháng = 28/02), không tràn sang tháng sau.
    public static function addMonths(string $date, int $months): string
    {
        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $date, new DateTimeZone('UTC'));
        if ($parsed === false || $parsed->format('Y-m-d') !== $date || $months < 0) throw new InvalidArgumentException('Ngày hoặc số tháng bảo hành không hợp lệ.');
        $total = (int) $parsed->format('Y') * 12 + ((int) $parsed->format('n') - 1) + $months;
        $year = intdiv($total, 12);
        $month = $total % 12 + 1;
        $lastDay = (int) (new DateTimeImmutable(sprintf('%04d-%02d-01', $year, $month), new DateTimeZone('UTC')))->format('t');
        return sprintf('%04d-%02d-%02d', $year, $month, min((int) $parsed->format('j'), $lastDay));
    }

    // expires_on là ngày cuối còn hiệu lực: hôm nay <= expires_on còn hạn, ngày sau đó hết hạn. EXPIRING khi còn <= 30 ngày.
    public static function describe(string $startsOn, string $expiresOn, ?DateTimeImmutable $now = null): array
    {
        $utc = new DateTimeZone('UTC');
        $today = new DateTimeImmutable(self::today($now), $utc);
        $starts = new DateTimeImmutable($startsOn, $utc);
        $expires = new DateTimeImmutable($expiresOn, $utc);
        $daysLeft = (int) $today->diff($expires)->format('%r%a');
        $totalDays = max(1, (int) $starts->diff($expires)->format('%a'));
        $usedDays = (int) $starts->diff($today)->format('%r%a');
        return [
            'status' => $daysLeft < 0 ? 'EXPIRED' : ($daysLeft <= self::EXPIRING_DAYS ? 'EXPIRING' : 'ACTIVE'),
            'daysLeft' => max(0, $daysLeft),
            'daysOverdue' => max(0, -$daysLeft),
            'progressPercent' => max(0, min(100, (int) round($usedDays * 100 / $totalDays))),
            'startsAt' => $startsOn,
            'expiresAt' => $expiresOn,
        ];
    }

    // Trạng thái đích mà vai trò này được chọn từ trạng thái hiện tại (chưa tính quyền sở hữu/phân công).
    public static function targetsFor(string $from, string $role): array
    {
        $targets = [];
        foreach (self::TRANSITIONS[$from] ?? [] as $to => $roles) {
            if (in_array($role, $roles, true)) $targets[] = $to;
        }
        return $targets;
    }

    public static function isDedicated(string $from, string $to): bool
    {
        return in_array($from . '>' . $to, self::DEDICATED_TARGETS, true);
    }

    // Mã dạng BH-YYYYMMDD-XXXXXX / SC-YYYYMMDD-XXXXXX; bảng chữ cái bỏ ký tự dễ nhầm (0/O, 1/I).
    public static function newCode(string $prefix, string $date): string
    {
        $alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
        $suffix = '';
        for ($i = 0; $i < 6; $i++) $suffix .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        return $prefix . '-' . str_replace('-', '', $date) . '-' . $suffix;
    }

    // Cộng các dòng báo giá bằng số nguyên theo xu (không dùng float); backend là nơi duy nhất tính tổng.
    public static function quoteTotal(mixed $lines): array
    {
        if (!is_array($lines) || $lines === [] || count($lines) > 10) throw new ApiException('Báo giá cần từ 1 đến 10 dòng.', 422, ['lines' => 'Nhập từ 1 đến 10 dòng báo giá.']);
        $items = [];
        $totalCents = 0;
        foreach (array_values($lines) as $index => $line) {
            $line = is_object($line) ? get_object_vars($line) : $line;
            $field = 'lines.' . $index;
            $description = is_array($line) && is_string($line['description'] ?? null) ? trim($line['description']) : '';
            $length = function_exists('mb_strlen') ? mb_strlen($description, 'UTF-8') : strlen($description);
            if ($description === '' || $length > 255) throw new ApiException('Mô tả dòng báo giá cần từ 1 đến 255 ký tự.', 422, [$field => 'Mô tả cần từ 1 đến 255 ký tự.']);
            $cents = self::amountToCents(is_array($line) ? ($line['amount'] ?? null) : null, $field);
            $items[] = ['description' => $description, 'amount' => self::centsToDecimal($cents)];
            $totalCents += $cents;
        }
        if ($totalCents > 999999999999) throw new ApiException('Tổng báo giá vượt giới hạn.', 422, ['lines' => 'Tổng báo giá vượt giới hạn.']);
        return ['lines' => $items, 'total' => self::centsToDecimal($totalCents)];
    }

    // Chấp nhận số nguyên hoặc chuỗi tối đa 2 chữ số thập phân; từ chối float để không mất độ chính xác.
    private static function amountToCents(mixed $value, string $field): int
    {
        $text = is_int($value) ? (string) $value : (is_string($value) ? trim($value) : '');
        if (preg_match('/^(\d{1,9})(?:\.(\d{1,2}))?$/D', $text, $parts) !== 1) throw new ApiException('Số tiền chưa hợp lệ.', 422, [$field => 'Nhập số tiền dương, tối đa 2 chữ số thập phân.']);
        $cents = (int) $parts[1] * 100 + (int) str_pad($parts[2] ?? '0', 2, '0');
        if ($cents < 1) throw new ApiException('Số tiền phải lớn hơn 0.', 422, [$field => 'Số tiền phải lớn hơn 0.']);
        return $cents;
    }

    private static function centsToDecimal(int $cents): string
    {
        return intdiv($cents, 100) . '.' . str_pad((string) ($cents % 100), 2, '0', STR_PAD_LEFT);
    }
}
