<?php
declare(strict_types=1);

require_once __DIR__ . '/../models/repair-model.php';
require_once __DIR__ . '/../models/notification-model.php';
require_once __DIR__ . '/../models/audit-model.php';
require_once __DIR__ . '/warranty-rules.php';

// Hết hàng khi đổi máy: transaction bị hoàn tác, service ghi thông báo/audit ngoài transaction rồi trả 409.
final class RepairOutOfStock extends ApiException
{
    public function __construct(public readonly int $requestId, public readonly string $requestCode)
    {
        parent::__construct('SKU thay thế đã hết hàng. Yêu cầu giữ nguyên ở bước đổi máy, đã báo cho bộ phận bán hàng.', 409, ['code' => 'OUT_OF_STOCK']);
    }
}

// WAR-03..08: yêu cầu bảo hành/sửa chữa. Mọi kiểm tra quyền, trạng thái, tiền và tồn kho nằm ở đây, không ở React.
final class RepairService
{
    private const WORK_LOG_STATUSES = ['DIAGNOSING', 'IN_WARRANTY', 'OUT_OF_WARRANTY', 'REPAIRING'];
    private const STAFF_TARGET = ['SALES' => '/sales/warranty', 'ADMIN' => '/admin/warranty', 'TECHNICIAN' => '/technician', 'WAREHOUSE' => '/warehouse/warranty'];
    private const CUSTOMER_MESSAGES = [
        'ACCEPTED' => ['Yêu cầu bảo hành đã được tiếp nhận', 'Yêu cầu %s đã được cửa hàng tiếp nhận.'],
        'REJECTED' => ['Yêu cầu bảo hành bị từ chối', 'Yêu cầu %s không được tiếp nhận.'],
        'ASSIGNED' => ['Đã phân công kỹ thuật viên', 'Yêu cầu %s đã có kỹ thuật viên phụ trách.'],
        'DIAGNOSING' => ['Kỹ thuật viên đang kiểm tra thiết bị', 'Yêu cầu %s đang được chẩn đoán.'],
        'IN_WARRANTY' => ['Thiết bị thuộc diện bảo hành', 'Yêu cầu %s được xử lý miễn phí trong bảo hành.'],
        'OUT_OF_WARRANTY' => ['Thiết bị ngoài bảo hành', 'Yêu cầu %s ngoài bảo hành, cửa hàng sẽ gửi báo giá.'],
        'QUOTED' => ['Có báo giá sửa chữa', 'Yêu cầu %s có báo giá. Vui lòng xem và xác nhận.'],
        'REPAIRING' => ['Thiết bị đang được sửa chữa', 'Yêu cầu %s đang được sửa chữa.'],
        'REPLACING' => ['Thiết bị được đổi máy mới', 'Yêu cầu %s sẽ được đổi máy mới, kho đang chuẩn bị.'],
        'COMPLETED' => ['Đã hoàn tất xử lý', 'Yêu cầu %s đã xử lý xong, cửa hàng sẽ bàn giao thiết bị.'],
        'RETURNED' => ['Đã trả thiết bị', 'Yêu cầu %s đã hoàn tất và thiết bị được trả lại.'],
    ];

    public function __construct(private RepairModel $model, private ?string $uploadRoot = null) {}

    // ---- WAR-03: gửi yêu cầu ----

    // Tạo yêu cầu từ một phiếu của chính khách; cùng Idempotency-Key trả lại yêu cầu đã tạo. Có lỗi thì không ghi gì.
    public function create(?array $principal, array $input, string $idempotencyKey, ?DateTimeImmutable $now = null): array
    {
        $actor = $this->model->requireActor($principal, ['CUSTOMER']);
        if (preg_match('/^[A-Za-z0-9_-]{16,80}$/D', $idempotencyKey) !== 1) throw $this->fail('Thiếu hoặc sai Idempotency-Key.', 400, 'IDEMPOTENCY_KEY_INVALID');
        $customerId = (int) $actor['id'];
        $existing = $this->model->findByIdempotency($customerId, $idempotencyKey);
        if ($existing !== null) return ['request' => $this->detail($existing, $actor), 'replayed' => true];

        $values = $this->validateCreate($input, $customerId, $now);
        $replayed = false;
        $requestId = $this->model->transaction(function () use ($values, $actor, $customerId, $idempotencyKey, $now, &$replayed): int {
            $warranty = $this->model->lockWarrantyForCustomer($values['warrantyId'], $customerId);
            if (!$warranty) throw new ApiException('Không tìm thấy phiếu bảo hành.', 404);
            // Hai lần gửi cùng khóa chạy song song: lần sau chờ khóa phiếu rồi nhận lại yêu cầu đã tạo.
            $first = $this->model->findByIdempotency($customerId, $idempotencyKey);
            if ($first !== null) { $replayed = true; return $first; }
            $open = $this->model->openRequestFor((int) $warranty['id']);
            if ($open) throw $this->fail('Thiết bị này đang có yêu cầu bảo hành chưa hoàn tất.', 409, 'REQUEST_ALREADY_OPEN', ['requestId' => (string) $open['id'], 'requestCode' => $open['request_code']]);
            $term = WarrantyRules::describe($warranty['starts_at'], $warranty['expires_at'], $now);
            $expired = $term['status'] === 'EXPIRED';
            if ($expired && !$values['acceptPaidRepair']) {
                throw $this->fail('Phiếu bảo hành đã hết hạn. Bạn cần đồng ý sửa chữa tính phí để gửi yêu cầu.', 422, 'WARRANTY_EXPIRED', ['acceptPaidRepair' => 'Phiếu đã hết hạn, cần đồng ý sửa chữa tính phí.']);
            }
            $address = null;
            if ($values['method'] === 'ONSITE') {
                $address = $this->model->findAddress($customerId, $values['addressId']);
                if (!$address) throw new ApiException('Địa chỉ không hợp lệ.', 422, ['addressId' => 'Chọn một địa chỉ trong sổ địa chỉ của bạn.']);
            }
            $id = null;
            for ($attempt = 0; $attempt < 5 && $id === null; $attempt++) {
                $id = $this->model->insertRequest([
                    'code' => WarrantyRules::newCode('SC', WarrantyRules::today($now)), 'warrantyId' => (int) $warranty['id'], 'customerId' => $customerId,
                    'description' => $values['description'], 'method' => $values['method'], 'preferredDate' => $values['preferredDate'], 'preferredSlot' => $values['preferredSlot'],
                    'addressId' => $address ? (int) $address['id'] : null, 'serviceAddress' => $address ? $this->formatAddress($address) : null,
                    'paidAccepted' => $expired, 'idempotencyKey' => $idempotencyKey,
                ]);
            }
            if ($id === null) throw new RuntimeException('Không tạo được mã yêu cầu duy nhất.');
            $this->model->insertMedia($id, $customerId, $values['images']);
            $this->model->addHistory($id, $customerId, 'CUSTOMER', null, 'SUBMITTED', 'Khách gửi yêu cầu bảo hành.');
            $code = (string) $this->model->lockRequest($id)['request_code'];
            $this->audit($actor, 'WARRANTY_REQUEST_CREATE', $id, ['warrantyId' => (string) $warranty['id'], 'method' => $values['method'], 'paidRepairAccepted' => $expired, 'imageCount' => count($values['images'])]);
            $notify = new NotificationModel($this->model->pdo());
            $notify->create($customerId, "repair:{$id}:v1:customer", 'WARRANTY', 'Đã nhận yêu cầu bảo hành', "Yêu cầu {$code} đã được gửi. Cửa hàng sẽ phản hồi sớm.", "/customer/warranty/{$id}");
            $this->notifyStaff($notify, ['SALES', 'ADMIN'], "repair:{$id}:created", 'Có yêu cầu bảo hành mới', "Yêu cầu {$code} đang chờ tiếp nhận.");
            return $id;
        });
        return ['request' => $this->detail($requestId, $actor), 'replayed' => $replayed];
    }

    // ---- Đọc ----

    // Danh sách theo vai trò: khách = của mình, SALES/ADMIN = tất cả, kỹ thuật viên = được giao, kho = yêu cầu đổi máy.
    public function list(?array $principal, array $query): array
    {
        $actor = $this->model->requireActor($principal, AUTH_ROLES);
        foreach (array_keys($query) as $key) {
            if (!in_array($key, ['status', 'from', 'to', 'technician_id', 'q', 'page', 'pageSize'], true)) throw new ApiException('Bộ lọc có trường không được hỗ trợ.', 422, [(string) $key => 'Trường lọc không được hỗ trợ.']);
        }
        $errors = [];
        $filters = ['status' => '', 'technicianId' => '', 'fromUtc' => '', 'toUtc' => '', 'q' => ''];
        $status = $query['status'] ?? '';
        if (!is_string($status) || ($status !== '' && !in_array($status, WarrantyRules::STATUSES, true))) $errors['status'] = 'Trạng thái không hợp lệ.';
        else $filters['status'] = $status;
        $zone = new DateTimeZone(WarrantyRules::TIMEZONE);
        foreach (['from' => 'fromUtc', 'to' => 'toUtc'] as $key => $target) {
            $date = $query[$key] ?? '';
            if (!is_string($date) || ($date !== '' && !$this->validDate($date))) { $errors[$key] = 'Dùng định dạng YYYY-MM-DD.'; continue; }
            if ($date === '') continue;
            $start = new DateTimeImmutable($date . ' 00:00:00', $zone);
            $filters[$target] = ($key === 'to' ? $start->modify('+1 day') : $start)->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        }
        if ($filters['fromUtc'] !== '' && $filters['toUtc'] !== '' && $filters['fromUtc'] >= $filters['toUtc']) $errors['from'] = 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.';
        $technician = $query['technician_id'] ?? '';
        if (!is_string($technician) || ($technician !== '' && preg_match('/^[1-9][0-9]{0,18}$/D', $technician) !== 1)) $errors['technician_id'] = 'Mã kỹ thuật viên không hợp lệ.';
        elseif ($technician !== '' && in_array($actor['role'], ['SALES', 'ADMIN'], true)) $filters['technicianId'] = $technician;
        $q = $query['q'] ?? '';
        if (!is_string($q) || $this->length(trim($q)) > 100) $errors['q'] = 'Từ khóa tối đa 100 ký tự.';
        else $filters['q'] = trim($q);
        $page = $this->positive($query['page'] ?? '1', 'page', 1000000, $errors);
        $pageSize = $this->positive($query['pageSize'] ?? '20', 'pageSize', 100, $errors);
        if ($errors) throw new ApiException('Bộ lọc yêu cầu chưa hợp lệ.', 422, $errors);

        $result = $this->model->page(['role' => $actor['role'], 'id' => (int) $actor['id']], $filters, $page, $pageSize);
        $items = array_map(fn (array $row): array => [
            'id' => (string) $row['id'], 'code' => $row['request_code'], 'status' => $row['status'], 'version' => (int) $row['version'],
            'method' => $row['repair_method'], 'warrantyDecision' => $row['warranty_decision'], 'isReplacement' => (bool) $row['is_replacement'],
            'warrantyCode' => $row['warranty_code'], 'productName' => $row['product_name_snapshot'],
            'customerName' => $actor['role'] === 'CUSTOMER' ? null : $row['customer_name'],
            'technicianId' => $row['assigned_technician_id'] === null ? null : (string) $row['assigned_technician_id'], 'technicianName' => $row['technician_name'],
            'appointmentDate' => $row['appointment_date'], 'appointmentSlot' => $row['appointment_slot'],
            'createdAt' => $this->iso($row['created_at']), 'updatedAt' => $this->iso($row['updated_at']),
        ], $result['rows']);
        return ['items' => $items, 'pagination' => ['page' => $page, 'pageSize' => $pageSize, 'totalItems' => $result['total'], 'totalPages' => (int) ceil($result['total'] / $pageSize)]];
    }

    // Chi tiết kèm timeline, ảnh, báo giá và các thao tác hợp lệ cho người xem; không thuộc phạm vi → 404.
    public function get(?array $principal, string $id): array
    {
        $actor = $this->model->requireActor($principal, AUTH_ROLES);
        return ['request' => $this->detail($this->id($id), $actor)];
    }

    // Danh sách kỹ thuật viên cho bước phân công.
    public function technicians(?array $principal): array
    {
        $this->model->requireActor($principal, ['SALES', 'ADMIN']);
        return ['items' => array_map(static fn (array $row): array => ['id' => (string) $row['id'], 'fullName' => $row['full_name'], 'openJobs' => (int) $row['open_jobs']], $this->model->technicians())];
    }

    // WAR-08: số yêu cầu theo trạng thái và thời gian xử lý trung bình.
    public function stats(?array $principal): array
    {
        $this->model->requireActor($principal, ['SALES', 'ADMIN']);
        $stats = $this->model->stats();
        $open = array_sum(array_diff_key($stats['byStatus'], array_flip(WarrantyRules::CLOSED_STATUSES)));
        return ['byStatus' => $stats['byStatus'], 'openCount' => $open, 'completedCount' => $stats['completedCount'],
            'averageHandlingHours' => $stats['averageMinutes'] === null ? null : round($stats['averageMinutes'] / 60, 1)];
    }

    // ---- Chuyển trạng thái ----

    // Mọi chuyển trạng thái đi qua đây: khóa hàng, kiểm version, bảng cho phép và vai trò, rồi ghi lịch sử/audit/thông báo.
    public function transition(?array $principal, string $id, array $input, ?DateTimeImmutable $now = null): array
    {
        $actor = $this->model->requireActor($principal, AUTH_ROLES);
        $requestId = $this->id($id);
        $this->onlyKeys($input, ['to', 'note', 'version', 'technicianId', 'appointmentDate', 'appointmentSlot', 'diagnosis']);
        $to = $input['to'] ?? null;
        if (!is_string($to) || !in_array($to, WarrantyRules::STATUSES, true)) throw new ApiException('Trạng thái đích không hợp lệ.', 422, ['to' => 'Chọn trạng thái hợp lệ.']);
        $version = $this->version($input['version'] ?? null);
        $note = $this->optionalText($input['note'] ?? null, 'note', 500);
        try {
            $this->model->transaction(function () use ($actor, $requestId, $to, $version, $note, $input, $now): void {
                $request = $this->lockVisible($requestId, $actor);
                $this->assertVersion($request, $version);
                $from = (string) $request['status'];
                if (!isset(WarrantyRules::TRANSITIONS[$from][$to]) || WarrantyRules::isDedicated($from, $to)) {
                    throw $this->fail('Không thể chuyển yêu cầu từ trạng thái hiện tại sang trạng thái này.', 409, 'INVALID_TRANSITION');
                }
                if (!in_array($actor['role'], WarrantyRules::TRANSITIONS[$from][$to], true)) throw new ApiException('Bạn không có quyền thực hiện bước này.', 403);
                $this->performTransition($request, $actor, $to, $note, $input, $now);
            });
        } catch (RepairOutOfStock $error) {
            $this->recordOutOfStock($actor, $error);
            throw $error;
        }
        return ['request' => $this->detail($requestId, $actor)];
    }

    // Báo giá (SALES/ADMIN): backend cộng các dòng; thành công chuyển OUT_OF_WARRANTY → QUOTED.
    public function quote(?array $principal, string $id, array $input): array
    {
        $actor = $this->model->requireActor($principal, ['SALES', 'ADMIN']);
        $requestId = $this->id($id);
        $this->onlyKeys($input, ['lines', 'version', 'note']);
        $version = $this->version($input['version'] ?? null);
        $quote = WarrantyRules::quoteTotal($input['lines'] ?? null);
        $note = $this->optionalText($input['note'] ?? null, 'note', 500);
        $this->model->transaction(function () use ($actor, $requestId, $version, $quote, $note): void {
            $request = $this->lockVisible($requestId, $actor);
            $this->assertVersion($request, $version);
            if ($request['status'] !== 'OUT_OF_WARRANTY') throw $this->fail('Chỉ báo giá khi thiết bị đã được kết luận ngoài bảo hành.', 409, 'INVALID_TRANSITION');
            $this->model->insertQuote($requestId, (int) $actor['id'], $quote);
            $this->performTransition($request, $actor, 'QUOTED', $note ?? 'Đã gửi báo giá sửa chữa.', [], null, ['quoteTotal' => $quote['total'], 'lineCount' => count($quote['lines'])]);
        });
        return ['request' => $this->detail($requestId, $actor)];
    }

    // Khách chấp nhận/từ chối báo giá: QUOTED → REPAIRING hoặc CLOSED_UNREPAIRED.
    public function respondQuote(?array $principal, string $id, array $input): array
    {
        $actor = $this->model->requireActor($principal, ['CUSTOMER']);
        $requestId = $this->id($id);
        $this->onlyKeys($input, ['accept', 'version']);
        if (!is_bool($input['accept'] ?? null)) throw new ApiException('Cần chọn đồng ý hoặc từ chối báo giá.', 422, ['accept' => 'Chọn đồng ý hoặc từ chối.']);
        $accept = $input['accept'];
        $version = array_key_exists('version', $input) ? $this->version($input['version']) : null;
        $this->model->transaction(function () use ($actor, $requestId, $accept, $version): void {
            $request = $this->lockVisible($requestId, $actor);
            if ($version !== null) $this->assertVersion($request, $version);
            if ($request['status'] !== 'QUOTED') throw $this->fail('Yêu cầu không còn ở bước chờ báo giá.', 409, 'INVALID_TRANSITION');
            $quote = $this->model->latestQuote($requestId, true);
            if (!$quote || $quote['status'] !== 'PENDING') throw $this->fail('Báo giá đã được phản hồi.', 409, 'INVALID_TRANSITION');
            $this->model->respondQuote((int) $quote['id'], $accept ? 'ACCEPTED' : 'REJECTED');
            $this->performTransition($request, $actor, $accept ? 'REPAIRING' : 'CLOSED_UNREPAIRED', $accept ? 'Khách đồng ý báo giá.' : 'Khách từ chối báo giá.', [], null, ['quoteId' => (string) $quote['id'], 'accepted' => $accept]);
        });
        return ['request' => $this->detail($requestId, $actor)];
    }

    // Nhật ký công việc của kỹ thuật viên được giao (không đổi trạng thái).
    public function addWorkLog(?array $principal, string $id, array $input): array
    {
        $actor = $this->model->requireActor($principal, ['TECHNICIAN']);
        $requestId = $this->id($id);
        $this->onlyKeys($input, ['note', 'minutes']);
        $note = $this->optionalText($input['note'] ?? null, 'note', 1000);
        if ($note === null || $this->length($note) < 5) throw new ApiException('Nhật ký cần từ 5 đến 1000 ký tự.', 422, ['note' => 'Mô tả công việc cần từ 5 đến 1000 ký tự.']);
        $minutes = $input['minutes'] ?? null;
        if ($minutes !== null && (!is_int($minutes) || $minutes < 1 || $minutes > 1440)) throw new ApiException('Thời gian làm việc không hợp lệ.', 422, ['minutes' => 'Nhập số phút từ 1 đến 1440.']);
        $this->model->transaction(function () use ($actor, $requestId, $note, $minutes): void {
            $request = $this->lockVisible($requestId, $actor);
            if (!in_array($request['status'], self::WORK_LOG_STATUSES, true)) throw $this->fail('Chỉ ghi nhật ký khi yêu cầu đang được chẩn đoán hoặc sửa chữa.', 409, 'INVALID_TRANSITION');
            $logId = $this->model->insertWorkLog($requestId, (int) $actor['id'], $note, $minutes);
            $this->audit($actor, 'WARRANTY_WORK_LOG', $requestId, ['workLogId' => (string) $logId, 'minutes' => $minutes]);
        });
        return ['request' => $this->detail($requestId, $actor)];
    }

    // ---- Nội bộ ----

    // Áp một bước đã được kiểm tra hợp lệ: cập nhật cột theo đích, ghi lịch sử, audit và thông báo.
    private function performTransition(array $request, array $actor, string $to, ?string $note, array $input, ?DateTimeImmutable $now, array $auditExtra = []): void
    {
        $id = (int) $request['id'];
        $from = (string) $request['status'];
        $nowUtc = ($now ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        $columns = ['status' => $to];
        $notify = new NotificationModel($this->model->pdo());
        $newVersion = (int) $request['version'] + 1;
        $code = (string) $request['request_code'];
        $details = ['from' => $from, 'to' => $to, 'version' => $newVersion] + $auditExtra;
        $extra = [];

        switch ($to) {
            case 'REJECTED':
                if ($note === null || $this->length($note) < 5) throw new ApiException('Cần nhập lý do từ chối.', 422, ['note' => 'Lý do từ chối cần từ 5 đến 500 ký tự.']);
                break;
            case 'ASSIGNED':
                $technicianId = $input['technicianId'] ?? null;
                if (!is_string($technicianId) || preg_match('/^[1-9][0-9]{0,18}$/D', $technicianId) !== 1) throw new ApiException('Chọn kỹ thuật viên.', 422, ['technicianId' => 'Chọn kỹ thuật viên phụ trách.']);
                $technician = $this->model->activeTechnician((int) $technicianId);
                if (!$technician) throw new ApiException('Kỹ thuật viên không hợp lệ.', 422, ['technicianId' => 'Kỹ thuật viên không tồn tại hoặc đã bị khóa.']);
                $date = $input['appointmentDate'] ?? null;
                $slot = $input['appointmentSlot'] ?? null;
                $today = WarrantyRules::today($now);
                if (!is_string($date) || !$this->validDate($date) || $date < $today || $date > WarrantyRules::addMonths($today, 6)) throw new ApiException('Ngày hẹn không hợp lệ.', 422, ['appointmentDate' => 'Chọn ngày hẹn từ hôm nay trong vòng 6 tháng.']);
                if (!is_string($slot) || !isset(WarrantyRules::SLOTS[$slot])) throw new ApiException('Khung giờ hẹn không hợp lệ.', 422, ['appointmentSlot' => 'Chọn khung giờ hẹn.']);
                $columns += ['assigned_technician_id' => (int) $technician['id'], 'appointment_date' => $date, 'appointment_slot' => $slot];
                $details += ['technicianId' => (string) $technician['id'], 'appointmentDate' => $date, 'appointmentSlot' => $slot];
                $note = $note ?? 'Phân công ' . $technician['full_name'] . ', hẹn ' . $this->dateLabel($date) . ' (' . WarrantyRules::SLOTS[$slot] . ').';
                $notify->create((int) $technician['id'], "repair:{$id}:v{$newVersion}:technician", 'WARRANTY', 'Bạn được giao một việc bảo hành', "Yêu cầu {$code}, hẹn " . $this->dateLabel($date) . ' (' . WarrantyRules::SLOTS[$slot] . ').', self::STAFF_TARGET['TECHNICIAN']);
                $extra = ['appointment' => $this->dateLabel($date) . ' (' . WarrantyRules::SLOTS[$slot] . ')'];
                break;
            case 'IN_WARRANTY':
            case 'OUT_OF_WARRANTY':
                $diagnosis = $this->optionalText($input['diagnosis'] ?? null, 'diagnosis', 2000);
                if ($diagnosis === null || $this->length($diagnosis) < 10) throw new ApiException('Cần ghi kết luận chẩn đoán.', 422, ['diagnosis' => 'Kết luận cần từ 10 đến 2000 ký tự.']);
                if ($to === 'IN_WARRANTY' && (int) $request['paid_repair_accepted'] === 1) throw $this->fail('Phiếu đã hết hạn khi gửi yêu cầu, chỉ có thể kết luận ngoài bảo hành.', 409, 'INVALID_TRANSITION');
                $columns += ['diagnosis' => $diagnosis, 'warranty_decision' => $to];
                $note = $note ?? ($to === 'IN_WARRANTY' ? 'Kết luận: thuộc diện bảo hành.' : 'Kết luận: ngoài bảo hành.');
                break;
            case 'REPLACING':
                $columns += ['is_replacement' => 1, 'replacement_variant_id' => (int) $request['device_variant_id']];
                $this->notifyStaff($notify, ['WAREHOUSE', 'SALES', 'ADMIN'], "repair:{$id}:v{$newVersion}:replacing", 'Có yêu cầu đổi máy bảo hành', "Yêu cầu {$code} cần xuất 1 đơn vị {$request['sku_snapshot']} để đổi máy.");
                break;
            case 'COMPLETED':
                $columns += ['completed_at' => $nowUtc];
                if ($from === 'REPLACING') $details += $this->issueReplacement($request, $actor, $columns, $nowUtc);
                break;
            case 'RETURNED':
                $columns += ['returned_at' => $nowUtc];
                break;
            case 'CANCELLED':
            case 'CLOSED_UNREPAIRED':
                $this->notifyStaff($notify, ['SALES', 'ADMIN'], "repair:{$id}:v{$newVersion}:closed", $to === 'CANCELLED' ? 'Khách đã hủy yêu cầu bảo hành' : 'Khách từ chối báo giá sửa chữa', "Yêu cầu {$code} đã được đóng.");
                break;
        }
        if ($to === 'REPAIRING' && $from === 'QUOTED') $this->notifyAssigned($notify, $request, $id, $newVersion, $code);

        $this->model->updateRequest($id, $columns);
        $this->model->addHistory($id, (int) $actor['id'], $actor['role'], $from, $to, $note);
        $this->audit($actor, 'WARRANTY_REQUEST_' . $to, $id, $details);
        // Khách tự thao tác thì không cần thông báo lại cho chính họ.
        if (isset(self::CUSTOMER_MESSAGES[$to]) && (int) $actor['id'] !== (int) $request['customer_id']) {
            [$title, $template] = self::CUSTOMER_MESSAGES[$to];
            $message = sprintf($template, $code) . ($to === 'REJECTED' && $note !== null ? ' Lý do: ' . $note : '') . (isset($extra['appointment']) ? ' Lịch hẹn: ' . $extra['appointment'] . '.' : '');
            $notify->create((int) $request['customer_id'], "repair:{$id}:v{$newVersion}:customer", 'WARRANTY', $title, $this->truncate($message, 500), "/customer/warranty/{$id}");
        }
    }

    // WAR-06: xuất đúng 1 SKU thay thế (có khóa hàng), nhận lại máy lỗi (không vào tồn bán được) và tạo phiếu kế thừa hạn.
    private function issueReplacement(array $request, array $actor, array &$columns, string $nowUtc): array
    {
        $variantId = (int) ($request['replacement_variant_id'] ?: $request['device_variant_id']);
        $stock = $this->model->lockVariantStock($variantId);
        if ($stock === null || $stock < 1) throw new RepairOutOfStock((int) $request['id'], (string) $request['request_code']);
        $movementId = $this->model->issueReplacementStock($variantId, $stock, 'WAR-' . $request['request_code'], 'WARRANTY_REPLACEMENT: ' . $request['request_code'], (int) $actor['id']);
        $newWarrantyId = $this->model->replaceWarranty((int) $request['warranty_id'], WarrantyRules::newCode('BH', WarrantyRules::today()));
        $this->model->clearDeviceSerial((int) $request['device_id']);
        $columns += ['replacement_movement_id' => $movementId, 'replacement_warranty_id' => $newWarrantyId, 'defective_received_at' => $nowUtc];
        return ['replacementMovementId' => (string) $movementId, 'newWarrantyId' => (string) $newWarrantyId, 'stockBefore' => $stock, 'stockAfter' => $stock - 1, 'previousSerial' => $request['serial_number']];
    }

    // Ghi nhận hết hàng ngoài transaction đã rollback để SALES/ADMIN xử lý, không làm âm kho.
    private function recordOutOfStock(array $actor, RepairOutOfStock $error): void
    {
        $notify = new NotificationModel($this->model->pdo());
        $key = 'repair:' . $error->requestId . ':out-of-stock:' . gmdate('YmdH');
        $this->notifyStaff($notify, ['SALES', 'ADMIN'], $key, 'Hết hàng để đổi máy bảo hành', "Yêu cầu {$error->requestCode} chưa thể đổi máy vì SKU thay thế hết hàng.");
        $this->audit($actor, 'WARRANTY_REPLACEMENT_OUT_OF_STOCK', $error->requestId, ['requestCode' => $error->requestCode]);
    }

    private function notifyAssigned(NotificationModel $notify, array $request, int $id, int $newVersion, string $code): void
    {
        if ($request['assigned_technician_id'] === null) return;
        $notify->create((int) $request['assigned_technician_id'], "repair:{$id}:v{$newVersion}:technician", 'WARRANTY', 'Khách đã đồng ý báo giá', "Yêu cầu {$code} có thể bắt đầu sửa chữa.", self::STAFF_TARGET['TECHNICIAN']);
    }

    // Gửi cùng thông báo tới mọi tài khoản đang hoạt động của các vai trò, mỗi vai trò một trang đích riêng.
    private function notifyStaff(NotificationModel $notify, array $roles, string $eventKey, string $title, string $message): void
    {
        foreach ($roles as $role) {
            foreach ($notify->activeRecipientIds($role) as $recipientId) {
                $notify->create($recipientId, $eventKey, 'WARRANTY', $title, $message, self::STAFF_TARGET[$role]);
            }
        }
    }

    // Khóa yêu cầu nếu người dùng được phép thấy; ngược lại 404 để không lộ yêu cầu của người khác.
    private function lockVisible(int $id, array $actor): array
    {
        $request = $this->model->lockRequest($id);
        if (!$request || !$this->visibleTo($request, $actor)) throw new ApiException('Không tìm thấy yêu cầu bảo hành.', 404);
        return $request;
    }

    private function visibleTo(array $request, array $actor): bool
    {
        return match ($actor['role']) {
            'CUSTOMER' => (int) $request['customer_id'] === (int) $actor['id'],
            'TECHNICIAN' => $request['assigned_technician_id'] !== null && (int) $request['assigned_technician_id'] === (int) $actor['id'],
            'WAREHOUSE' => (int) $request['is_replacement'] === 1,
            'SALES', 'ADMIN' => true,
            default => false,
        };
    }

    private function assertVersion(array $request, int $version): void
    {
        if ((int) $request['version'] !== $version) throw $this->fail('Yêu cầu vừa được người khác cập nhật. Hãy tải lại rồi thử lại.', 409, 'VERSION_CONFLICT', ['currentVersion' => (int) $request['version']]);
    }

    // Dựng DTO chi tiết cho người xem; nhân viên thấy tên/SĐT khách và nhật ký công việc, khách thì không.
    private function detail(int $id, array $actor): array
    {
        $request = $this->model->findRequest($id, ['role' => $actor['role'], 'id' => (int) $actor['id']]);
        if (!$request) throw new ApiException('Không tìm thấy yêu cầu bảo hành.', 404);
        $staff = $actor['role'] !== 'CUSTOMER';
        $quote = $this->model->latestQuote($id);
        $slot = $request['preferred_time_slot'];
        $appointmentSlot = $request['appointment_slot'];
        return [
            'id' => (string) $request['id'], 'code' => $request['request_code'], 'status' => $request['status'], 'version' => (int) $request['version'],
            'method' => $request['repair_method'], 'description' => $request['problem_description'],
            'warranty' => ['id' => (string) $request['warranty_id'], 'code' => $request['warranty_code'], 'generation' => (int) $request['warranty_generation']] + WarrantyRules::describe($request['warranty_starts_at'], $request['warranty_expires_at']),
            'device' => ['id' => (string) $request['device_id'], 'productName' => $request['product_name_snapshot'], 'sku' => $request['sku_snapshot'], 'serialNumber' => $request['serial_number']],
            'customer' => $staff ? ['id' => (string) $request['customer_id'], 'name' => $request['customer_name'], 'phone' => $request['customer_phone']] : null,
            'technician' => $request['assigned_technician_id'] === null ? null : ['id' => (string) $request['assigned_technician_id'], 'name' => $request['technician_name']],
            'preferred' => ['date' => $request['preferred_date'], 'slot' => $slot, 'slotLabel' => WarrantyRules::SLOTS[$slot] ?? null],
            'appointment' => $request['appointment_date'] === null ? null : ['date' => $request['appointment_date'], 'slot' => $appointmentSlot, 'slotLabel' => WarrantyRules::SLOTS[$appointmentSlot] ?? null],
            'serviceAddress' => $request['service_address'], 'paidRepairAccepted' => (bool) $request['paid_repair_accepted'],
            'warrantyDecision' => $request['warranty_decision'], 'diagnosis' => $request['diagnosis'], 'isReplacement' => (bool) $request['is_replacement'],
            'replacement' => $request['replacement_warranty_id'] === null ? null : ['newWarrantyCode' => $request['new_warranty_code'], 'newWarrantyExpiresAt' => $request['new_warranty_expires_at'], 'defectiveReceivedAt' => $this->iso($request['defective_received_at'])],
            'images' => $this->model->media($id),
            'timeline' => array_map(fn (array $row): array => ['id' => (string) $row['id'], 'from' => $row['from_status'], 'to' => $row['status'], 'actorRole' => $row['actor_role'],
                'actorName' => $staff ? $row['actor_name'] : null, 'note' => $row['note'], 'at' => $this->iso($row['changed_at'])], $this->model->history($id)),
            'quote' => $quote ? ['id' => (string) $quote['id'], 'status' => $quote['status'], 'total' => $quote['total_amount'], 'createdAt' => $this->iso($quote['created_at']), 'respondedAt' => $this->iso($quote['responded_at']),
                'lines' => array_map(static fn (array $line): array => ['description' => $line['description'], 'amount' => $line['line_total']], $quote['lines'])] : null,
            'workLogs' => $staff ? array_map(fn (array $row): array => ['id' => (string) $row['id'], 'note' => $row['work_note'], 'minutes' => $row['minutes_spent'] === null ? null : (int) $row['minutes_spent'], 'technicianName' => $row['technician_name'], 'at' => $this->iso($row['logged_at'])], $this->model->workLogs($id)) : [],
            'createdAt' => $this->iso($request['created_at']), 'updatedAt' => $this->iso($request['updated_at']), 'completedAt' => $this->iso($request['completed_at']), 'returnedAt' => $this->iso($request['returned_at']),
            'actions' => $this->actions($request, $actor),
        ];
    }

    // Chỉ liệt kê thao tác hợp lệ với vai trò và trạng thái hiện tại để giao diện ẩn các nút còn lại.
    private function actions(array $request, array $actor): array
    {
        $status = (string) $request['status'];
        $role = (string) $actor['role'];
        $targets = array_values(array_filter(WarrantyRules::targetsFor($status, $role), static fn (string $to): bool => !WarrantyRules::isDedicated($status, $to)
            && !($to === 'IN_WARRANTY' && (int) $request['paid_repair_accepted'] === 1)));
        return [
            'transitions' => $targets,
            'canQuote' => $status === 'OUT_OF_WARRANTY' && in_array($role, ['SALES', 'ADMIN'], true),
            'canRespondQuote' => $status === 'QUOTED' && $role === 'CUSTOMER',
            'canAddWorkLog' => $role === 'TECHNICIAN' && in_array($status, self::WORK_LOG_STATUSES, true),
        ];
    }

    // ---- Kiểm tra dữ liệu ----

    private function validateCreate(array $input, int $customerId, ?DateTimeImmutable $now): array
    {
        $this->onlyKeys($input, ['warrantyId', 'description', 'method', 'preferredDate', 'preferredSlot', 'addressId', 'images', 'acceptPaidRepair']);
        $errors = [];
        $warrantyId = $input['warrantyId'] ?? null;
        if (!is_string($warrantyId) || preg_match('/^[1-9][0-9]{0,18}$/D', $warrantyId) !== 1) $errors['warrantyId'] = 'Chọn thiết bị cần bảo hành.';
        $description = is_string($input['description'] ?? null) ? trim($input['description']) : '';
        $descriptionLength = $this->length($description);
        if ($descriptionLength < 20 || $descriptionLength > 2000) $errors['description'] = 'Mô tả lỗi cần từ 20 đến 2000 ký tự.';
        $method = $input['method'] ?? null;
        if (!is_string($method) || !isset(WarrantyRules::METHODS[$method])) $errors['method'] = 'Chọn hình thức sửa tại nhà hoặc mang tới cửa hàng.';
        $today = WarrantyRules::today($now);
        $date = $input['preferredDate'] ?? null;
        if (!is_string($date) || !$this->validDate($date)) $errors['preferredDate'] = 'Chọn ngày mong muốn (YYYY-MM-DD).';
        elseif ($date < $today) $errors['preferredDate'] = 'Ngày mong muốn không được ở trong quá khứ.';
        elseif ($date > WarrantyRules::addMonths($today, 3)) $errors['preferredDate'] = 'Chỉ đặt lịch trong vòng 3 tháng tới.';
        $slot = $input['preferredSlot'] ?? null;
        if (!is_string($slot) || !isset(WarrantyRules::SLOTS[$slot])) $errors['preferredSlot'] = 'Chọn khung giờ mong muốn.';
        $addressId = $input['addressId'] ?? null;
        if ($method === 'ONSITE' && (!is_string($addressId) || preg_match('/^[1-9][0-9]{0,18}$/D', $addressId) !== 1)) $errors['addressId'] = 'Chọn địa chỉ để kỹ thuật viên đến sửa.';
        $accept = $input['acceptPaidRepair'] ?? false;
        if (!is_bool($accept)) $errors['acceptPaidRepair'] = 'Giá trị không hợp lệ.';
        $images = $this->images($input['images'] ?? [], $errors);
        if ($errors) throw new ApiException('Thông tin yêu cầu chưa hợp lệ. Vui lòng kiểm tra từng trường.', 422, $errors);
        return ['warrantyId' => (int) $warrantyId, 'description' => $description, 'method' => $method, 'preferredDate' => $date, 'preferredSlot' => $slot,
            'addressId' => $method === 'ONSITE' ? (int) $addressId : null, 'acceptPaidRepair' => $accept, 'images' => $images];
    }

    // Chỉ nhận đường dẫn ảnh do upload an toàn của server sinh ra (repairs/<32 hex>.ext) và phải tồn tại trên đĩa.
    private function images(mixed $images, array &$errors): array
    {
        if (!is_array($images) || !array_is_list($images)) { $errors['images'] = 'Danh sách ảnh không hợp lệ.'; return []; }
        if (count($images) > 5) { $errors['images'] = 'Tối đa 5 ảnh.'; return []; }
        $root = $this->uploadRoot ?? __DIR__ . '/../uploads';
        foreach ($images as $url) {
            if (!is_string($url) || preg_match('#^/uploads/repairs/[a-f0-9]{32}\.(jpg|png|webp)$#D', $url) !== 1 || !is_file($root . '/repairs/' . basename($url))) {
                $errors['images'] = 'Có ảnh chưa tải lên hoặc không hợp lệ. Hãy tải lại ảnh.';
                return [];
            }
        }
        if (count(array_unique($images)) !== count($images)) { $errors['images'] = 'Có ảnh bị chọn trùng.'; return []; }
        return $images;
    }

    private function formatAddress(array $address): string
    {
        $parts = array_filter([$address['address_line'], $address['ward'], $address['district'], $address['province']], static fn ($part): bool => $part !== null && trim((string) $part) !== '');
        return $this->truncate($address['recipient_name'] . ' · ' . $address['phone'] . ' · ' . implode(', ', $parts), 600);
    }

    private function id(string $id): int
    {
        if (preg_match('/^[1-9][0-9]{0,18}$/D', $id) !== 1) throw new ApiException('Không tìm thấy yêu cầu bảo hành.', 404);
        $value = filter_var($id, FILTER_VALIDATE_INT);
        if ($value === false) throw new ApiException('Không tìm thấy yêu cầu bảo hành.', 404);
        return $value;
    }

    private function version(mixed $value): int
    {
        if (!is_int($value) || $value < 1) throw new ApiException('Thiếu phiên bản của yêu cầu. Hãy tải lại rồi thử lại.', 422, ['version' => 'Cần số phiên bản hiện tại của yêu cầu.']);
        return $value;
    }

    private function onlyKeys(array $input, array $allowed): void
    {
        $unknown = array_diff(array_keys($input), $allowed);
        if ($unknown) throw new ApiException('Có trường không được hỗ trợ.', 422, array_fill_keys(array_map('strval', $unknown), 'Trường không được hỗ trợ.'));
    }

    private function optionalText(mixed $value, string $field, int $max): ?string
    {
        if ($value === null) return null;
        if (!is_string($value)) throw new ApiException('Giá trị chưa hợp lệ.', 422, [$field => 'Cần nhập văn bản.']);
        $text = trim($value);
        if ($text === '') return null;
        if ($this->length($text) > $max) throw new ApiException('Nội dung quá dài.', 422, [$field => "Tối đa {$max} ký tự."]);
        return $text;
    }

    private function positive(mixed $value, string $field, int $max, array &$errors): int
    {
        if (!is_string($value) || preg_match('/^[1-9][0-9]*$/D', $value) !== 1 || filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => $max]]) === false) {
            $errors[$field] = 'Cần số nguyên dương không quá ' . $max . '.';
            return 1;
        }
        return (int) $value;
    }

    private function validDate(string $date): bool
    {
        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
        return preg_match('/^\d{4}-\d{2}-\d{2}$/D', $date) === 1 && $parsed !== false && $parsed->format('Y-m-d') === $date;
    }

    private function dateLabel(string $date): string
    {
        return substr($date, 8, 2) . '/' . substr($date, 5, 2) . '/' . substr($date, 0, 4);
    }

    private function length(string $value): int
    {
        return function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : (int) preg_match_all('/./us', $value);
    }

    private function truncate(string $value, int $max): string
    {
        return $this->length($value) <= $max ? $value : (function_exists('mb_substr') ? mb_substr($value, 0, $max - 1, 'UTF-8') . '…' : substr($value, 0, $max));
    }

    // Chuỗi thời gian UTC của MySQL → ISO 8601 có hậu tố Z để trình duyệt đổi múi giờ đúng.
    private function iso(?string $value): ?string
    {
        return $value === null ? null : str_replace(' ', 'T', $value) . 'Z';
    }

    private function audit(array $actor, string $action, int $entityId, array $details): void
    {
        (new AuditModel($this->model->pdo()))->record((int) $actor['id'], (string) $actor['role'], $action, 'warranty_request', $entityId, $details);
    }

    // Lỗi có mã máy đọc được trong errors.code (client dùng để phân nhánh giao diện).
    private function fail(string $message, int $status, string $code, array $extra = []): ApiException
    {
        return new ApiException($message, $status, ['code' => $code] + $extra);
    }
}
