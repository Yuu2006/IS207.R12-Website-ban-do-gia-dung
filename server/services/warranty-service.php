<?php
declare(strict_types=1);

require_once __DIR__ . '/../models/warranty-model.php';
require_once __DIR__ . '/../middleware/role-middleware.php';

// WAR-01: tra cứu công khai (giới hạn tần suất theo IP) và danh sách phiếu của khách đăng nhập.
final class WarrantyService
{
    private const LOOKUP_LIMIT = 20;

    public function __construct(private WarrantyModel $model) {}

    // Khách vãng lai chỉ nhận tên sản phẩm, ngày và trạng thái. Không tìm thấy luôn cùng một thông điệp.
    public function lookup(array $query, string $ip, ?DateTimeImmutable $now = null): array
    {
        foreach (array_keys($query) as $key) {
            if (!in_array($key, ['code', 'serial'], true)) throw new ApiException('Tham số tra cứu không được hỗ trợ.', 422);
        }
        $code = isset($query['code']) && is_string($query['code']) ? strtoupper(trim($query['code'])) : '';
        $serial = isset($query['serial']) && is_string($query['serial']) ? trim($query['serial']) : '';
        if (($code === '') === ($serial === '')) throw new ApiException('Nhập mã phiếu bảo hành hoặc số serial.', 422, ['code' => 'Nhập mã phiếu hoặc serial (một trong hai).']);
        if ($code !== '' && preg_match('/^BH-\d{8}-[A-Z0-9]{6}$/D', $code) !== 1) throw new ApiException('Mã phiếu bảo hành chưa đúng định dạng.', 422, ['code' => 'Mã có dạng BH-YYYYMMDD-XXXXXX.']);
        if ($serial !== '' && (strlen($serial) > 100 || preg_match('/[\x00-\x1F\x7F]/', $serial) === 1)) throw new ApiException('Số serial chưa hợp lệ.', 422, ['serial' => 'Số serial tối đa 100 ký tự.']);

        if ($this->model->recordLookup($ip) > self::LOOKUP_LIMIT) {
            if (!headers_sent()) header('Retry-After: 600');
            throw new ApiException('Bạn tra cứu quá nhiều lần. Vui lòng thử lại sau 10 phút.', 429, ['retryAfterSeconds' => 600]);
        }
        $row = $this->model->findForLookup($code !== '' ? $code : null, $serial !== '' ? $serial : null);
        if (!$row) throw new ApiException('Không tìm thấy phiếu bảo hành.', 404);
        return ['warranty' => [
            'productName' => $row['product_name_snapshot'],
            'replaced' => $row['status'] === 'REPLACED',
        ] + WarrantyRules::describe($row['starts_at'], $row['expires_at'], $now)];
    }

    // Phiếu của chính khách đăng nhập kèm trạng thái hạn và yêu cầu đang mở.
    public function mine(?array $principal, ?DateTimeImmutable $now = null): array
    {
        $actor = requireRole($principal, ['CUSTOMER']);
        $items = array_map(static function (array $row) use ($now): array {
            $term = WarrantyRules::describe($row['starts_at'], $row['expires_at'], $now);
            return [
                'id' => (string) $row['id'], 'code' => $row['warranty_code'], 'deviceId' => (string) $row['device_id'],
                'productName' => $row['product_name_snapshot'], 'sku' => $row['sku_snapshot'], 'serialNumber' => $row['serial_number'],
                'imageUrl' => $row['image_url'], 'generation' => (int) $row['generation'], 'isReplacement' => $row['replaced_from_id'] !== null,
                'openRequest' => $row['open_request_id'] === null ? null : ['id' => (string) $row['open_request_id'], 'code' => $row['open_request_code'], 'status' => $row['open_request_status']],
            ] + $term;
        }, $this->model->forCustomer((int) $actor['id']));
        return ['items' => $items];
    }
}
