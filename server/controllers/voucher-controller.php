<?php
declare(strict_types=1);

require_once __DIR__ . '/../models/voucher-model.php';
require_once __DIR__ . '/../models/audit-model.php';
require_once __DIR__ . '/../services/voucher-service.php';
require_once __DIR__ . '/../controllers/chatbot-controller.php';
require_once __DIR__ . '/../config/database.php';

// ADMIN quản lý voucher; actor luôn lấy từ phiên, body JSON giới hạn kích thước qua chatbotJsonInput().
function voucherAdminController(string $action, int $id, array $actor): void
{
    $service = new VoucherService(new VoucherModel(db()), new AuditModel(db()));
    $data = match ($action) {
        'list' => $service->list(),
        'usages' => $service->usages(),
        'create' => $service->create(chatbotJsonInput(), $actor),
        'update' => $service->update($id, chatbotJsonInput(), $actor),
    };
    respondJson($data, 'Thành công.', $action === 'create' ? 201 : 200);
}
