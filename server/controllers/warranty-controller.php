<?php
declare(strict_types=1);

require_once __DIR__ . '/../services/warranty-service.php';

// HTTP controller cho tra cứu/danh sách phiếu bảo hành; nghiệp vụ nằm trong WarrantyService.
final class WarrantyController
{
    public function __construct(private WarrantyService $service) {}

    public function lookup(array $query, string $ip): void { respondJson($this->service->lookup($query, $ip)); }
    public function mine(array $principal): void { respondJson($this->service->mine($principal)); }
}
