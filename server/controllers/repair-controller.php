<?php
declare(strict_types=1);

require_once __DIR__ . '/../services/repair-service.php';

// HTTP controller cho yêu cầu bảo hành/sửa chữa; quyền, trạng thái và tiền do RepairService kiểm tra.
final class RepairController
{
    public function __construct(private RepairService $service) {}

    public function create(array $principal, array $input, string $idempotencyKey): void
    {
        $result = $this->service->create($principal, $input, $idempotencyKey);
        respondJson($result, $result['replayed'] ? 'Yêu cầu đã được tạo trước đó.' : 'Đã gửi yêu cầu bảo hành.', $result['replayed'] ? 200 : 201);
    }

    public function list(array $principal, array $query): void { respondJson($this->service->list($principal, $query)); }
    public function get(array $principal, string $id): void { respondJson($this->service->get($principal, $id)); }
    public function transition(array $principal, string $id, array $input): void { respondJson($this->service->transition($principal, $id, $input), 'Đã cập nhật trạng thái yêu cầu.'); }
    public function quote(array $principal, string $id, array $input): void { respondJson($this->service->quote($principal, $id, $input), 'Đã gửi báo giá cho khách.'); }
    public function respondQuote(array $principal, string $id, array $input): void { respondJson($this->service->respondQuote($principal, $id, $input), 'Đã ghi nhận phản hồi báo giá.'); }
    public function addWorkLog(array $principal, string $id, array $input): void { respondJson($this->service->addWorkLog($principal, $id, $input), 'Đã ghi nhật ký công việc.', 201); }
    public function technicians(array $principal): void { respondJson($this->service->technicians($principal)); }
    public function stats(array $principal): void { respondJson($this->service->stats($principal)); }
}
