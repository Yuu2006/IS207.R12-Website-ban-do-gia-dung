<?php
declare(strict_types=1);

require_once __DIR__ . '/../services/rental-service.php';

/**
 * Thin HTTP controller for RENT-01..07 endpoints.
 */
final class RentalController
{
    public function __construct(private readonly RentalService $service) {}

    public function listPublicProducts(array $query): void
    {
        respondJson($this->service->listPublicProducts($query), 'Đã tải danh sách thiết bị cho thuê.');
    }

    public function checkAvailability(array $query): void
    {
        respondJson($this->service->checkAvailability($query), 'Đã kiểm tra lịch trống và báo giá tạm.');
    }

    public function quote(array $actor, array $input): void
    {
        respondJson($this->service->quoteRental($actor, $input), 'Đã tính báo giá thuê chính thức.');
    }

    public function create(array $actor, array $input, string $idempotencyKey): void
    {
        respondJson($this->service->createRental($actor, $input, $idempotencyKey), 'Đã tạo đơn thuê thiết bị.', 201);
    }

    public function listRentals(array $actor, array $query): void
    {
        respondJson($this->service->list($actor, $query), 'Đã tải danh sách đơn thuê.');
    }

    public function getRental(array $actor, int $rentalId): void
    {
        respondJson($this->service->detail($actor, $rentalId), 'Đã tải chi tiết đơn thuê.');
    }

    public function transition(array $actor, int $rentalId, array $input, ?string $idempotencyKey): void
    {
        respondJson($this->service->transition($actor, $rentalId, $input, $idempotencyKey), 'Đã cập nhật trạng thái đơn thuê.');
    }

    public function inspect(array $actor, int $rentalId, array $input, ?string $idempotencyKey): void
    {
        respondJson($this->service->inspectRental($actor, $rentalId, $input, $idempotencyKey), 'Đã lưu biên bản kiểm tra thiết bị thuê.');
    }

    public function extend(array $actor, int $rentalId, array $input, ?string $idempotencyKey): void
    {
        respondJson($this->service->extendRental($actor, $rentalId, $input, $idempotencyKey), 'Đã gia hạn thời gian thuê.');
    }

    public function listAdminConfigs(array $query): void
    {
        respondJson($this->service->listAdminConfigs($query), 'Đã tải danh sách cấu hình cho thuê.');
    }

    public function getAdminConfig(int $variantId): void
    {
        respondJson($this->service->getAdminConfig($variantId), 'Đã tải cấu hình cho thuê của SKU.');
    }

    public function saveAdminConfig(array $actor, int $variantId, array $input): void
    {
        respondJson($this->service->saveAdminConfig($actor, $variantId, $input), 'Đã lưu cấu hình cho thuê.');
    }
}
