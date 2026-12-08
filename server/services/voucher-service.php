<?php
declare(strict_types=1);

// Voucher service - ADMIN tạo/sửa/bật tắt voucher (ADM-PRO-01). Checkout tự kiểm lại mọi điều kiện khi áp mã.
final class VoucherService
{
    private const FIELDS = ['code', 'discountType', 'discountValue', 'minOrderAmount', 'maxDiscount', 'usageLimit', 'perCustomerLimit', 'startsOn', 'endsOn', 'isActive'];
    private const MONEY = '/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/D';

    public function __construct(private VoucherModel $model, private AuditModel $audit) {}

    public function list(): array
    {
        return ['items' => array_map([$this, 'toApi'], $this->model->all())];
    }

    public function usages(): array
    {
        return ['items' => array_map(static fn (array $row): array => [
            'id' => (int) $row['id'], 'code' => $row['code'], 'orderCode' => $row['order_code'], 'customerName' => $row['customer_name'],
            'discountAmount' => $row['discount_amount'], 'usedAt' => self::utcIso($row['created_at']), 'released' => $row['released_at'] !== null,
        ], $this->model->recentUsages(20))];
    }

    public function create(array $input, array $actor): array
    {
        $values = $this->valid($input, false);
        try { $id = $this->model->create($values); }
        catch (PDOException $error) {
            if ($error->getCode() === '23000') throw new ApiException('Mã voucher đã tồn tại.', 409, ['code' => 'Mã voucher đã tồn tại.']);
            throw $error;
        }
        $this->audit->record((int) $actor['id'], 'ADMIN', 'VOUCHER_CREATED', 'voucher', $id, ['code' => $values['code']]);
        return $this->toApi($this->model->find($id));
    }

    public function update(int $id, array $input, array $actor): array
    {
        $current = $this->model->find($id);
        if (!$current) throw new ApiException('Không tìm thấy voucher.', 404);
        $values = $this->valid($input, true);
        if ($values['usageLimit'] !== null && $values['usageLimit'] < (int) $current['used_count']) throw new ApiException('Dữ liệu chưa hợp lệ.', 422, ['usageLimit' => "Đã dùng {$current['used_count']} lượt; tổng lượt không được thấp hơn."]);
        $this->model->update($id, $values);
        $row = $this->model->find($id);
        // Một đơn vừa giữ lượt giữa lúc kiểm tra và ghi: điều kiện SQL đã chặn, báo xung đột thay vì báo thành công giả.
        if ($values['usageLimit'] !== null && (int) $row['used_count'] > $values['usageLimit']) throw new ApiException('Voucher vừa có thêm lượt dùng. Hãy tải lại rồi lưu lại.', 409);
        $this->audit->record((int) $actor['id'], 'ADMIN', 'VOUCHER_UPDATED', 'voucher', $id, ['code' => $current['code'], 'isActive' => $values['isActive']]);
        return $this->toApi($row);
    }

    // Ngày nhập là ngày theo giờ Việt Nam: bắt đầu 00:00:00, kết thúc 23:59:59; lưu UTC như checkout so với UTC_TIMESTAMP().
    private function valid(array $input, bool $update): array
    {
        foreach (array_keys($input) as $key) if (!in_array($key, self::FIELDS, true) || $update && $key === 'code') throw new ApiException($key === 'code' ? 'Không đổi được mã voucher sau khi tạo.' : 'Request chứa trường không được hỗ trợ.', 422);
        $errors = [];
        $code = $update ? null : strtoupper(trim((string) ($input['code'] ?? '')));
        if (!$update && !preg_match('/^[A-Z0-9_-]{3,50}$/D', $code)) $errors['code'] = 'Mã gồm 3–50 ký tự: chữ hoa, số, gạch ngang hoặc gạch dưới.';
        $type = $input['discountType'] ?? null;
        if (!in_array($type, ['PERCENT', 'FIXED'], true)) $errors['discountType'] = 'Chọn giảm theo % hoặc số tiền.';
        $money = static function (string $key, bool $required) use ($input, &$errors): ?string {
            $value = $input[$key] ?? null;
            if ($value === null || $value === '') { if ($required) $errors[$key] = 'Bắt buộc nhập.'; return null; }
            $text = is_int($value) ? (string) $value : (is_string($value) ? trim($value) : '');
            if (!preg_match(self::MONEY, $text)) { $errors[$key] = 'Số tiền không hợp lệ (tối đa 2 chữ số thập phân).'; return null; }
            return $text;
        };
        $value = $money('discountValue', true);
        if ($value !== null && $type === 'PERCENT' && (!preg_match('/^[1-9][0-9]?$|^100$/D', $value))) $errors['discountValue'] = 'Mức giảm theo % là số nguyên từ 1 đến 100.';
        if ($value !== null && $type === 'FIXED' && (float) $value <= 0) $errors['discountValue'] = 'Mức giảm phải lớn hơn 0.';
        $max = $type === 'PERCENT' ? $money('maxDiscount', false) : null;
        if ($max !== null && (float) $max <= 0) $errors['maxDiscount'] = 'Giảm tối đa phải lớn hơn 0.';
        $minOrder = $money('minOrderAmount', false) ?? '0';
        $count = static function (string $key) use ($input, &$errors): ?int {
            $value = $input[$key] ?? null;
            if ($value === null || $value === '') return null;
            if (!is_int($value) || $value < 1 || $value > 1000000000) { $errors[$key] = 'Nhập số nguyên từ 1 trở lên.'; return null; }
            return $value;
        };
        $usageLimit = $count('usageLimit');
        $perCustomer = $count('perCustomerLimit');
        if ($usageLimit !== null && $perCustomer !== null && $perCustomer > $usageLimit) $errors['perCustomerLimit'] = 'Lượt mỗi khách không vượt tổng lượt.';
        $zone = new DateTimeZone('Asia/Ho_Chi_Minh');
        $date = static function (string $key, string $time) use ($input, $zone, &$errors): ?DateTimeImmutable {
            $value = $input[$key] ?? null;
            $parsed = is_string($value) ? DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $value . ' ' . $time, $zone) : false;
            if (!$parsed || $parsed->format('Y-m-d') !== $value) { $errors[$key] = 'Chọn ngày hợp lệ.'; return null; }
            return $parsed->setTimezone(new DateTimeZone('UTC'));
        };
        $starts = $date('startsOn', '00:00:00');
        $ends = $date('endsOn', '23:59:59');
        if ($starts && $ends && $ends < $starts) $errors['endsOn'] = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
        $active = $input['isActive'] ?? true;
        if (!is_bool($active)) $errors['isActive'] = 'Giá trị kích hoạt không hợp lệ.';
        if ($errors) throw new ApiException('Dữ liệu chưa hợp lệ.', 422, $errors);
        return ['code' => $code, 'discountType' => $type, 'discountValue' => $value, 'maxDiscount' => $max, 'minOrderAmount' => $minOrder, 'usageLimit' => $usageLimit,
            'perCustomerLimit' => $perCustomer, 'startsAt' => $starts->format('Y-m-d H:i:s'), 'endsAt' => $ends->format('Y-m-d H:i:s'), 'isActive' => $active];
    }

    // status: INACTIVE (tắt) > ENDED (hết hạn/hết lượt) > UPCOMING > RUNNING — cùng điều kiện checkout dùng để nhận mã.
    private function toApi(array $row): array
    {
        $exhausted = $row['usage_limit'] !== null && (int) $row['used_count'] >= (int) $row['usage_limit'];
        $status = !(int) $row['is_active'] ? 'INACTIVE' : ((int) $row['has_ended'] || $exhausted ? 'ENDED' : (!(int) $row['has_started'] ? 'UPCOMING' : 'RUNNING'));
        $local = static fn (string $utc): string => (new DateTimeImmutable($utc, new DateTimeZone('UTC')))->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'))->format('Y-m-d');
        return [
            'id' => (int) $row['id'], 'code' => $row['code'], 'discountType' => $row['discount_type'], 'discountValue' => $row['discount_value'],
            'minOrderAmount' => $row['min_order_amount'], 'maxDiscount' => $row['max_discount'],
            'usageLimit' => $row['usage_limit'] === null ? null : (int) $row['usage_limit'], 'perCustomerLimit' => $row['per_customer_limit'] === null ? null : (int) $row['per_customer_limit'],
            'usedCount' => (int) $row['used_count'], 'isActive' => (bool) (int) $row['is_active'], 'status' => $status,
            'startsOn' => $local($row['starts_at']), 'endsOn' => $local($row['ends_at']), 'startsAt' => self::utcIso($row['starts_at']), 'endsAt' => self::utcIso($row['ends_at']),
        ];
    }

    private static function utcIso(string $utc): string
    {
        return (new DateTimeImmutable($utc, new DateTimeZone('UTC')))->format('Y-m-d\TH:i:s\Z');
    }
}
