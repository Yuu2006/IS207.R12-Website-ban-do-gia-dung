<?php
declare(strict_types=1);

// Tích hợp bảo hành/sửa chữa trên MySQL cô lập đã áp migration 028 và seed (xem run-warranty-mysql-tests.mjs).
if (PHP_SAPI !== 'cli' || getenv('ORDER_MYSQL_TEST') !== 'isolated') { http_response_code(404); exit; }

require_once __DIR__ . '/../utils/response.php';
require_once __DIR__ . '/../utils/order-api.php';
require_once __DIR__ . '/../models/warranty-model.php';
require_once __DIR__ . '/../services/warranty-service.php';
require_once __DIR__ . '/../models/repair-model.php';
require_once __DIR__ . '/../services/repair-service.php';

use HomeCare\OrderApi\MysqlDeviceCareCompletion;

$name = getenv('DB_NAME');
$host = getenv('DB_HOST');
if (!preg_match('/^(127\.0\.0\.1|war-db-[a-z0-9-]+)$/D', $host ?: '') || !preg_match('/^homecare_order_test_[0-9]+$/D', $name ?: '') || (getenv('DB_PORT') ?: '3306') === '') {
    throw new RuntimeException('Unsafe warranty test database target.');
}
$pdo = new PDO("mysql:host={$host};port=" . (getenv('DB_PORT') ?: '3306') . ";dbname={$name};charset=utf8mb4", 'root', '', [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);
$pdo->exec("SET time_zone = '+00:00'");

$uploadRoot = sys_get_temp_dir() . '/warranty-test-' . bin2hex(random_bytes(4));
mkdir($uploadRoot . '/repairs', 0777, true);
$repair = new RepairService(new RepairModel($pdo), $uploadRoot);
$warranty = new WarrantyService(new WarrantyModel($pdo));
$passed = 0;

function check(bool $condition, string $message): void
{
    global $passed;
    if (!$condition) throw new RuntimeException('FAIL: ' . $message);
    $passed++;
}

// Chạy thao tác và đòi hỏi ApiException đúng status (và mã máy đọc được nếu có).
function expectError(int $status, callable $operation, ?string $code = null, string $label = ''): ApiException
{
    try { $operation(); }
    catch (ApiException $error) {
        check($error->status === $status, "{$label} cần HTTP {$status}, nhận {$error->status}: {$error->getMessage()}");
        if ($code !== null) check(($error->errors['code'] ?? null) === $code, "{$label} cần mã {$code}, nhận " . json_encode($error->errors));
        return $error;
    }
    throw new RuntimeException("FAIL: {$label} cần HTTP {$status} nhưng thành công");
}

function actor(int $id, string $role): array { return ['id' => (string) $id, 'role' => $role, 'status' => 'ACTIVE', 'expiresAt' => time() + 3600]; }
function scalar(PDO $pdo, string $sql, array $params = []): mixed { $s = $pdo->prepare($sql); $s->execute($params); return $s->fetchColumn(); }
function row(PDO $pdo, string $sql, array $params = []): array { $s = $pdo->prepare($sql); $s->execute($params); return $s->fetch() ?: []; }

function fakeImage(string $root): string
{
    $name = bin2hex(random_bytes(16)) . '.jpg';
    file_put_contents($root . '/repairs/' . $name, 'fake');
    return '/uploads/repairs/' . $name;
}

function tomorrow(): string { return (new DateTimeImmutable(WarrantyRules::today(), new DateTimeZone('UTC')))->modify('+1 day')->format('Y-m-d'); }
function key16(): string { return 'k' . bin2hex(random_bytes(10)); }

function createInput(string $warrantyId, array $over = []): array
{
    global $uploadRoot;
    return array_replace([
        'warrantyId' => $warrantyId, 'description' => 'Máy phát tiếng ồn lớn và rung mạnh khi vận hành chế độ vắt.', 'method' => 'ONSITE',
        'preferredDate' => tomorrow(), 'preferredSlot' => 'MORNING', 'addressId' => '1', 'images' => [fakeImage($uploadRoot)],
    ], $over);
}

function requestCount(PDO $pdo): int { return (int) scalar($pdo, 'SELECT COUNT(*) FROM repair_requests'); }

$customer = actor(1, 'CUSTOMER');
$other = actor(5, 'CUSTOMER');
$admin = actor(2, 'ADMIN');
$sales = actor(3, 'SALES');
$warehouse = actor(4, 'WAREHOUSE');
$technician = actor(12, 'TECHNICIAN');
$otherTechnicianId = (int) scalar($pdo, "SELECT id FROM users WHERE role = 'TECHNICIAN' AND id <> 12 LIMIT 1");
if ($otherTechnicianId === 0) {
    $pdo->prepare("INSERT INTO users (full_name, email, password_hash, role, status) VALUES ('Kỹ thuật viên phụ', 'tech2@example.test', 'x', 'TECHNICIAN', 'ACTIVE')")->execute();
    $otherTechnicianId = (int) $pdo->lastInsertId();
}
$technician2 = actor($otherTechnicianId, 'TECHNICIAN');

// Đưa một chuỗi bước hợp lệ cho SALES/kỹ thuật viên đến trạng thái mong muốn, trả về request mới nhất.
function advance(RepairService $repair, array $actors, string $id, array $steps): array
{
    $request = $repair->get($actors['sales'], $id)['request'];
    foreach ($steps as $step) {
        [$who, $to, $extra] = $step + [2 => []];
        $request = $repair->transition($actors[$who], $id, ['to' => $to, 'version' => $request['version']] + $extra)['request'];
        check($request['status'] === $to, "chuyển tới {$to}");
    }
    return $request;
}
$actors = ['sales' => $sales, 'admin' => $admin, 'technician' => $technician, 'warehouse' => $warehouse, 'customer' => $customer];
$assign = ['technicianId' => '12', 'appointmentDate' => tomorrow(), 'appointmentSlot' => 'MORNING'];
$toDiagnosing = [['sales', 'ACCEPTED'], ['sales', 'ASSIGNED', $assign], ['technician', 'DIAGNOSING']];

// ---------------- WAR-02: phiếu được tạo khi đơn hoàn tất, chạy lại không trùng ----------------
$orderCode = 'WAR-' . strtoupper(bin2hex(random_bytes(5)));
$pdo->prepare("INSERT INTO orders (order_code, customer_id, recipient_name, recipient_phone, shipping_address, delivery_method, subtotal, discount_amount, shipping_fee, total_amount, payment_method, payment_status, order_status, inventory_state, customer_note, placed_at)
    VALUES (?, 1, 'Warranty test', '0900000000', 'Test address', 'STANDARD', 1800000, 0, 0, 1800000, 'COD', 'PAID', 'COMPLETED', 'CONSUMED', 'warranty fixture', '2026-12-01 03:00:00')")->execute([$orderCode]);
$orderId = (string) $pdo->lastInsertId();
$pdo->prepare("INSERT INTO order_items (order_id, variant_id, product_name, sku, variant_name, unit_price, quantity, line_total, warranty_months) VALUES (?, 30, 'Máy giặt thử nghiệm', 'WAR-TEST-A', 'Bạc', 900000, 2, 1800000, 12)")->execute([$orderId]);
$itemId = (string) $pdo->lastInsertId();
$pdo->prepare("INSERT INTO order_items (order_id, variant_id, product_name, sku, variant_name, unit_price, quantity, line_total, warranty_months) VALUES (?, 31, 'Phụ kiện không bảo hành', 'WAR-TEST-B', 'Đen', 100000, 1, 100000, 0)")->execute([$orderId]);
$noWarrantyItemId = (string) $pdo->lastInsertId();
$order = ['id' => $orderId, 'customer_id' => '1', 'order_status' => 'COMPLETED', 'placed_at' => '2026-12-01 03:00:00'];
$items = [
    ['id' => $itemId, 'order_id' => $orderId, 'variant_id' => '30', 'quantity' => 2, 'product_name' => 'Máy giặt thử nghiệm', 'sku' => 'WAR-TEST-A', 'warranty_months' => 12],
    ['id' => $noWarrantyItemId, 'order_id' => $orderId, 'variant_id' => '31', 'quantity' => 1, 'product_name' => 'Phụ kiện không bảo hành', 'sku' => 'WAR-TEST-B', 'warranty_months' => 0],
];
for ($run = 1; $run <= 2; $run++) {
    $pdo->beginTransaction();
    (new MysqlDeviceCareCompletion())->createDevicesAndCare($pdo, ['id' => '3', 'role' => 'SALES'], $order, $items);
    $pdo->commit();
    check((int) scalar($pdo, 'SELECT COUNT(*) FROM warranties WHERE order_item_id = ?', [$itemId]) === 2, "WAR-02 lần {$run}: đúng 2 phiếu cho 2 đơn vị, không trùng");
}
check((int) scalar($pdo, 'SELECT COUNT(*) FROM warranties WHERE order_item_id = ?', [$noWarrantyItemId]) === 0, 'WAR-02: sản phẩm không có thời hạn bảo hành thì không tạo phiếu');
$created = $pdo->query("SELECT w.*, d.unit_number AS device_unit FROM warranties w JOIN owned_devices d ON d.id = w.owned_device_id WHERE w.order_item_id = {$itemId} ORDER BY w.unit_number")->fetchAll();
check(preg_match('/^BH-\d{8}-[A-Z0-9]{6}$/D', $created[0]['warranty_code']) === 1, 'mã phiếu dạng BH-YYYYMMDD-XXXXXX');
check($created[0]['warranty_code'] !== $created[1]['warranty_code'] && (int) $created[0]['unit_number'] === 1 && (int) $created[1]['unit_number'] === 2, 'mỗi đơn vị một phiếu, mã khác nhau');
check($created[0]['purchase_date'] === '2026-12-01' && $created[0]['starts_at'] === WarrantyRules::today() && $created[0]['expires_at'] === WarrantyRules::addMonths(WarrantyRules::today(), 12), 'ngày bắt đầu theo ngày hoàn tất (VN), hết hạn = +12 tháng');
$sampleCode = $created[0]['warranty_code'];
$sampleDeviceId = (string) $created[0]['owned_device_id'];

// ---------------- WAR-01: tra cứu công khai ----------------
$found = $warranty->lookup(['code' => strtolower($sampleCode)], '10.0.0.1')['warranty'];
check($found['productName'] === 'Máy giặt thử nghiệm' && $found['status'] === 'ACTIVE' && $found['daysLeft'] > 300, 'tra cứu theo mã (không phân biệt hoa thường)');
check(count(array_diff(array_keys($found), ['productName', 'replaced', 'status', 'daysLeft', 'daysOverdue', 'progressPercent', 'startsAt', 'expiresAt'])) === 0, 'khách vãng lai không nhận trường nhạy cảm: ' . implode(',', array_keys($found)));
$pdo->prepare('UPDATE owned_devices SET serial_number = ? WHERE id = ?')->execute(['SN-WAR-0001', $sampleDeviceId]);
check($warranty->lookup(['serial' => 'SN-WAR-0001'], '10.0.0.1')['warranty']['startsAt'] === $created[0]['starts_at'], 'tra cứu theo serial');
$pdo->prepare('UPDATE owned_devices SET serial_number = NULL WHERE id = ?')->execute([$sampleDeviceId]);
$e1 = expectError(404, fn () => $warranty->lookup(['code' => 'BH-20990101-ZZZZZZ'], '10.0.0.1'), null, 'mã không tồn tại');
$e2 = expectError(404, fn () => $warranty->lookup(['serial' => 'KHONG-CO'], '10.0.0.1'), null, 'serial không tồn tại');
check($e1->getMessage() === $e2->getMessage() && $e1->getMessage() === 'Không tìm thấy phiếu bảo hành.', 'cùng một thông điệp, không lộ phiếu của khách khác');
expectError(422, fn () => $warranty->lookup([], '10.0.0.1'), null, 'thiếu tham số');
expectError(422, fn () => $warranty->lookup(['code' => 'abc'], '10.0.0.1'), null, 'sai định dạng mã');
expectError(422, fn () => $warranty->lookup(['code' => $sampleCode, 'serial' => 'x'], '10.0.0.1'), null, 'đưa cả hai');
$limited = 0;
for ($i = 0; $i < 30; $i++) {
    try { $warranty->lookup(['code' => $sampleCode], '10.9.9.9'); }
    catch (ApiException $error) { if ($error->status === 429) { $limited++; check(($error->errors['retryAfterSeconds'] ?? 0) === 600, '429 kèm thời gian chờ'); } }
}
check($limited === 10, "giới hạn 20 lượt/10 phút/IP: bị chặn {$limited}/30 lượt");

// Khách xem phiếu của mình
$mine = $warranty->mine($customer)['items'];
check(count($mine) >= 9 && array_key_exists('openRequest', $mine[0]) && $mine[0]['daysLeft'] > 0, 'GET mine: danh sách phiếu kèm số ngày còn lại');
check(array_intersect(array_column($warranty->mine($other)['items'], 'id'), array_column($mine, 'id')) === [], 'mỗi khách chỉ thấy phiếu của mình');
expectError(403, fn () => $warranty->mine($sales), null, 'SALES không dùng mine');

// ---------------- WAR-03: kiểm tra dữ liệu, không tạo bản ghi khi lỗi ----------------
$w1 = (string) scalar($pdo, 'SELECT id FROM warranties WHERE customer_id = 1 AND id = 22');
$before = requestCount($pdo);
$invalid = [
    ['description' => 'quá ngắn'], ['description' => str_repeat('a', 2001)], ['method' => 'MAIL'], ['preferredDate' => '2020-01-01'], ['preferredDate' => '2026-02-30'],
    ['preferredSlot' => 'NIGHT'], ['addressId' => null], ['addressId' => '999999'], ['images' => array_map(fn () => fakeImage($GLOBALS['uploadRoot']), range(1, 6))],
    ['images' => ['/uploads/repairs/' . str_repeat('a', 32) . '.jpg']], ['images' => ['https://example.com/x.jpg']], ['images' => ['/uploads/repairs/../../etc/passwd']],
];
foreach ($invalid as $index => $patch) {
    $error = expectError(422, fn () => $repair->create($customer, createInput($w1, $patch), key16()), null, "dữ liệu sai #{$index}");
    check($error->errors !== [], "lỗi theo từng trường #{$index}: " . json_encode($error->errors));
}
expectError(422, fn () => $repair->create($customer, createInput($w1, ['extra' => 1]), key16()), null, 'trường lạ');
expectError(400, fn () => $repair->create($customer, createInput($w1), 'ngan'), 'IDEMPOTENCY_KEY_INVALID', 'thiếu khóa idempotency');
check(requestCount($pdo) === $before, 'lỗi dữ liệu không tạo bản ghi nào');
$withAddressOfOther = expectError(422, fn () => $repair->create($customer, createInput($w1, ['addressId' => (string) scalar($pdo, 'SELECT id FROM addresses WHERE user_id = 5 LIMIT 1')]), key16()), null, 'địa chỉ của người khác');
check(isset($withAddressOfOther->errors['addressId']), 'địa chỉ người khác bị từ chối ở trường addressId');
expectError(404, fn () => $repair->create($other, createInput($w1), key16()), null, 'thiết bị của người khác');
expectError(403, fn () => $repair->create($sales, createInput($w1), key16()), null, 'nhân viên không gửi yêu cầu');
check(requestCount($pdo) === $before, 'gửi cho thiết bị của người khác không tạo bản ghi');

// Hình thức DROP_OFF không cần địa chỉ
$dropOff = $repair->create($customer, createInput((string) 23, ['method' => 'DROP_OFF', 'addressId' => null]), key16());
check($dropOff['request']['serviceAddress'] === null && $dropOff['request']['method'] === 'DROP_OFF', 'DROP_OFF không cần địa chỉ');
$repair->transition($customer, $dropOff['request']['id'], ['to' => 'CANCELLED', 'version' => $dropOff['request']['version']]);

// ---------------- WAR-03/07: tạo, idempotency, một yêu cầu mở, hủy ----------------
$idem = key16();
$input = createInput($w1);
$first = $repair->create($customer, $input, $idem);
$request = $first['request'];
check($first['replayed'] === false && $request['status'] === 'SUBMITTED' && $request['version'] === 1 && preg_match('/^SC-\d{8}-[A-Z0-9]{6}$/D', $request['code']) === 1, 'tạo yêu cầu SC-… ở trạng thái SUBMITTED');
check(str_contains((string) $request['serviceAddress'], 'Nguyễn') || $request['serviceAddress'] !== null, 'địa chỉ được chụp vào yêu cầu: ' . $request['serviceAddress']);
check(count($request['images']) === 1 && $request['customer'] === null && $request['workLogs'] === [], 'khách không thấy dữ liệu nội bộ');
$replay = $repair->create($customer, $input, $idem);
check($replay['replayed'] === true && $replay['request']['id'] === $request['id'] && requestCount($pdo) === $before + 2, 'cùng Idempotency-Key trả lại yêu cầu cũ, không tạo bản thứ hai');
$duplicate = expectError(409, fn () => $repair->create($customer, createInput($w1), key16()), 'REQUEST_ALREADY_OPEN', 'một yêu cầu mở mỗi thiết bị');
check(($duplicate->errors['requestId'] ?? '') === $request['id'], 'REQUEST_ALREADY_OPEN dẫn tới yêu cầu đang mở');
try { $pdo->prepare("INSERT INTO repair_requests (request_code, warranty_id, customer_id, problem_description, repair_method) VALUES ('SC-RAW-DUP', ?, 1, 'x', 'ONSITE')")->execute([$w1]); check(false, 'DB phải chặn yêu cầu mở thứ hai'); }
catch (PDOException $error) { check((int) $error->errorInfo[1] === 1062, 'ràng buộc DB chặn hai yêu cầu mở cùng một phiếu'); }
check((int) scalar($pdo, "SELECT COUNT(*) FROM notifications WHERE recipient_id IN (1, 2, 3) AND event_key IN (?, ?)", ["repair:{$request['id']}:v1:customer", "repair:{$request['id']}:created"]) === 3, 'thông báo cho khách, SALES và ADMIN khi gửi yêu cầu');

// Quyền xem
foreach ([[$other, 'khách khác'], [$technician, 'kỹ thuật viên chưa được giao'], [$warehouse, 'kho (chưa đổi máy)']] as [$who, $label]) {
    expectError(404, fn () => $repair->get($who, $request['id']), null, "{$label} xem yêu cầu");
}
check($repair->get($sales, $request['id'])['request']['customer']['name'] !== null, 'SALES thấy thông tin khách');
check($repair->get($admin, $request['id'])['request']['actions']['transitions'] === ['ACCEPTED', 'REJECTED'], 'ADMIN có đúng nút Tiếp nhận/Từ chối');
check($repair->get($customer, $request['id'])['request']['actions']['transitions'] === ['CANCELLED'], 'khách chỉ có nút Hủy khi SUBMITTED');

// ---------------- Bảng chuyển trạng thái, phân quyền, version ----------------
$version = $request['version'];
expectError(409, fn () => $repair->transition($sales, $request['id'], ['to' => 'ACCEPTED', 'version' => $version + 5]), 'VERSION_CONFLICT', 'version cũ');
expectError(409, fn () => $repair->transition($sales, $request['id'], ['to' => 'REPAIRING', 'version' => $version]), 'INVALID_TRANSITION', 'nhảy bước');
expectError(409, fn () => $repair->transition($sales, $request['id'], ['to' => 'QUOTED', 'version' => $version]), 'INVALID_TRANSITION', 'QUOTED không qua endpoint chung');
expectError(404, fn () => $repair->transition($warehouse, $request['id'], ['to' => 'ACCEPTED', 'version' => $version]), null, 'kho không thấy yêu cầu chưa đổi máy');
expectError(404, fn () => $repair->transition($technician, $request['id'], ['to' => 'ACCEPTED', 'version' => $version]), null, 'kỹ thuật viên chưa được giao');
expectError(403, fn () => $repair->transition($customer, $request['id'], ['to' => 'ACCEPTED', 'version' => $version]), null, 'khách không tiếp nhận');
expectError(422, fn () => $repair->transition($sales, $request['id'], ['to' => 'REJECTED', 'version' => $version]), null, 'từ chối cần lý do');
expectError(422, fn () => $repair->transition($sales, $request['id'], ['to' => 'ACCEPTED']), null, 'thiếu version');
check($repair->get($sales, $request['id'])['request']['status'] === 'SUBMITTED', 'các lần thất bại không đổi trạng thái');
$request = $repair->transition($sales, $request['id'], ['to' => 'ACCEPTED', 'version' => $version, 'note' => 'Đã nhận.'])['request'];
check($request['status'] === 'ACCEPTED' && $request['version'] === $version + 1, 'tiếp nhận tăng version');
expectError(409, fn () => $repair->transition($customer, $request['id'], ['to' => 'CANCELLED', 'version' => $request['version']]), 'INVALID_TRANSITION', 'hủy sau khi tiếp nhận');
check($repair->get($customer, $request['id'])['request']['actions']['transitions'] === [], 'khách không còn nút hủy');
$badAssign = [['technicianId' => null], ['technicianId' => '999999'], ['technicianId' => '2'], ['appointmentDate' => '2020-01-01'], ['appointmentSlot' => 'X']];
foreach ($badAssign as $index => $patch) expectError(422, fn () => $repair->transition($sales, $request['id'], ['to' => 'ASSIGNED', 'version' => $request['version']] + $patch + $assign), null, "phân công sai #{$index}");
$request = $repair->transition($sales, $request['id'], ['to' => 'ASSIGNED', 'version' => $request['version']] + $assign)['request'];
check($request['status'] === 'ASSIGNED' && $request['technician']['id'] === '12' && $request['appointment']['slot'] === 'MORNING', 'phân công kỹ thuật viên + lịch hẹn');
check((int) scalar($pdo, "SELECT COUNT(*) FROM notifications WHERE recipient_id = 12 AND target_url = '/technician' AND message LIKE ?", ["%{$request['code']}%"]) === 1, 'kỹ thuật viên nhận thông báo được giao việc');
check(str_contains((string) scalar($pdo, "SELECT message FROM notifications WHERE recipient_id = 1 AND event_key = ?", ["repair:{$request['id']}:v3:customer"]), 'Lịch hẹn'), 'khách nhận thông báo kèm lịch hẹn');
expectError(404, fn () => $repair->get($technician2, $request['id']), null, 'kỹ thuật viên khác không thấy phiếu');
expectError(403, fn () => $repair->transition($sales, $request['id'], ['to' => 'DIAGNOSING', 'version' => $request['version']]), null, 'SALES không chẩn đoán');
$request = $repair->transition($technician, $request['id'], ['to' => 'DIAGNOSING', 'version' => $request['version']])['request'];
expectError(422, fn () => $repair->transition($technician, $request['id'], ['to' => 'IN_WARRANTY', 'version' => $request['version']]), null, 'cần kết luận');
$request = $repair->transition($technician, $request['id'], ['to' => 'IN_WARRANTY', 'version' => $request['version'], 'diagnosis' => 'Hỏng tụ khởi động do lỗi linh kiện, thuộc diện bảo hành.'])['request'];
check($request['warrantyDecision'] === 'IN_WARRANTY' && str_contains($request['diagnosis'], 'tụ'), 'kết luận IN_WARRANTY lưu chẩn đoán');
$request = $repair->transition($technician, $request['id'], ['to' => 'REPAIRING', 'version' => $request['version']])['request'];
// Nhật ký công việc
expectError(403, fn () => $repair->addWorkLog($sales, $request['id'], ['note' => 'Thử ghi nhật ký']), null, 'SALES không ghi nhật ký');
expectError(404, fn () => $repair->addWorkLog($technician2, $request['id'], ['note' => 'Thử ghi nhật ký']), null, 'kỹ thuật viên khác ghi nhật ký');
expectError(422, fn () => $repair->addWorkLog($technician, $request['id'], ['note' => 'ngắn']), null, 'nhật ký quá ngắn');
expectError(422, fn () => $repair->addWorkLog($technician, $request['id'], ['note' => 'Thay tụ khởi động mới', 'minutes' => 0]), null, 'số phút sai');
$withLog = $repair->addWorkLog($technician, $request['id'], ['note' => 'Thay tụ khởi động và kiểm tra vận hành thử.', 'minutes' => 45])['request'];
check(count($withLog['workLogs']) === 1 && $withLog['workLogs'][0]['minutes'] === 45 && $withLog['version'] === $request['version'], 'ghi nhật ký không đổi version');
check($repair->get($customer, $request['id'])['request']['workLogs'] === [], 'khách không thấy nhật ký công việc nội bộ');
expectError(404, fn () => $repair->transition($warehouse, $request['id'], ['to' => 'COMPLETED', 'version' => $request['version']]), null, 'kho không thấy yêu cầu sửa thường');
$request = $repair->transition($technician, $request['id'], ['to' => 'COMPLETED', 'version' => $request['version'], 'note' => 'Đã sửa xong.'])['request'];
check($request['completedAt'] !== null, 'COMPLETED ghi thời điểm hoàn tất');
expectError(409, fn () => $repair->create($customer, createInput($w1), key16()), 'REQUEST_ALREADY_OPEN', 'chưa trả máy vẫn là yêu cầu mở');
$request = $repair->transition($admin, $request['id'], ['to' => 'RETURNED', 'version' => $request['version']])['request'];
check($request['status'] === 'RETURNED' && $request['returnedAt'] !== null && $request['actions']['transitions'] === [], 'RETURNED kết thúc, không còn thao tác');
expectError(409, fn () => $repair->transition($sales, $request['id'], ['to' => 'ACCEPTED', 'version' => $request['version']]), 'INVALID_TRANSITION', 'sau RETURNED');
$trail = array_map(fn (array $step): string => $step['to'], $request['timeline']);
check($trail === ['SUBMITTED', 'ACCEPTED', 'ASSIGNED', 'DIAGNOSING', 'IN_WARRANTY', 'REPAIRING', 'COMPLETED', 'RETURNED'], 'timeline đủ các bước: ' . implode('>', $trail));
check($repair->get($customer, $request['id'])['request']['timeline'][1]['actorName'] === null && $repair->get($sales, $request['id'])['request']['timeline'][1]['actorName'] !== null, 'khách không thấy tên nhân viên trong timeline');
check((int) scalar($pdo, "SELECT COUNT(*) FROM audit_logs WHERE entity_type = 'warranty_request' AND entity_id = ?", [$request['id']]) >= 8, 'mỗi bước ghi audit log');
check((int) scalar($pdo, 'SELECT COUNT(*) FROM repair_status_history WHERE repair_request_id = ?', [$request['id']]) === 8, 'lịch sử trạng thái đủ 8 dòng');
// Sau RETURNED có thể mở yêu cầu mới và khách hủy được khi còn SUBMITTED
$again = $repair->create($customer, createInput($w1), key16())['request'];
$cancelled = $repair->transition($customer, $again['id'], ['to' => 'CANCELLED', 'version' => $again['version'], 'note' => 'Máy đã tự hết lỗi.'])['request'];
check($cancelled['status'] === 'CANCELLED', 'khách hủy khi còn SUBMITTED');
expectError(409, fn () => $repair->transition($customer, $again['id'], ['to' => 'CANCELLED', 'version' => $cancelled['version']]), 'INVALID_TRANSITION', 'hủy hai lần');
check((int) scalar($pdo, "SELECT COUNT(*) FROM notifications WHERE recipient_id = 3 AND event_key LIKE ?", ["repair:{$again['id']}:v2:closed"]) === 1, 'SALES nhận thông báo khi khách hủy');
// Từ chối có lý do
$rej = $repair->create($customer, createInput($w1), key16())['request'];
$rej = $repair->transition($sales, $rej['id'], ['to' => 'REJECTED', 'version' => $rej['version'], 'note' => 'Thiết bị ngoài phạm vi bảo hành của cửa hàng.'])['request'];
check($rej['status'] === 'REJECTED' && str_contains((string) scalar($pdo, "SELECT message FROM notifications WHERE recipient_id = 1 AND event_key = ?", ["repair:{$rej['id']}:v2:customer"]), 'Lý do'), 'từ chối kèm lý do gửi khách');

// ---------------- Hết hạn → ngoài bảo hành → báo giá ----------------
$w2 = '25';
$yesterday = (new DateTimeImmutable(WarrantyRules::today(), new DateTimeZone('UTC')))->modify('-1 day')->format('Y-m-d');
$pdo->prepare('UPDATE warranties SET expires_at = ? WHERE id = ?')->execute([$yesterday, $w2]);
check($warranty->mine($customer)['items'][array_search($w2, array_column($warranty->mine($customer)['items'], 'id'))]['status'] === 'EXPIRED', 'phiếu hết hạn hiển thị EXPIRED');
$expiredError = expectError(422, fn () => $repair->create($customer, createInput($w2), key16()), 'WARRANTY_EXPIRED', 'hết hạn chưa đồng ý tính phí');
check(isset($expiredError->errors['acceptPaidRepair']), 'hết hạn: yêu cầu xác nhận sửa tính phí');
$paid = $repair->create($customer, createInput($w2, ['acceptPaidRepair' => true]), key16())['request'];
check($paid['paidRepairAccepted'] === true, 'phiếu hết hạn + đồng ý tính phí tạo được yêu cầu');
$paid = advance($repair, $actors, $paid['id'], $toDiagnosing);
expectError(409, fn () => $repair->transition($technician, $paid['id'], ['to' => 'IN_WARRANTY', 'version' => $paid['version'], 'diagnosis' => 'Cố tình kết luận trong bảo hành.']), 'INVALID_TRANSITION', 'phiếu hết hạn không thể IN_WARRANTY');
$paid = advance($repair, $actors, $paid['id'], [['technician', 'OUT_OF_WARRANTY', ['diagnosis' => 'Lỗi do người dùng làm rơi vỡ bo mạch, ngoài bảo hành.']]]);
expectError(403, fn () => $repair->quote($technician, $paid['id'], ['version' => $paid['version'], 'lines' => [['description' => 'Thay bo mạch', 'amount' => '100']]]), null, 'kỹ thuật viên không báo giá');
foreach ([[['description' => 'x', 'amount' => 1.5]], [], [['description' => 'Thay bo mạch', 'amount' => '-1']]] as $index => $lines) {
    expectError(422, fn () => $repair->quote($sales, $paid['id'], ['version' => $paid['version'], 'lines' => $lines]), null, "báo giá sai #{$index}");
}
expectError(422, fn () => $repair->quote($sales, $paid['id'], ['version' => $paid['version'], 'lines' => [['description' => 'Thay bo mạch', 'amount' => '100']], 'total' => '1']), null, 'không nhận tổng tiền từ client');
$quoted = $repair->quote($sales, $paid['id'], ['version' => $paid['version'], 'lines' => [['description' => 'Thay bo mạch điều khiển', 'amount' => '1250000'], ['description' => 'Công kỹ thuật', 'amount' => 300000]]])['request'];
check($quoted['status'] === 'QUOTED' && $quoted['quote']['total'] === '1550000.00' && count($quoted['quote']['lines']) === 2 && $quoted['quote']['status'] === 'PENDING', 'backend cộng tổng báo giá: ' . $quoted['quote']['total']);
check($quoted['actions']['canRespondQuote'] === false && $repair->get($customer, $quoted['id'])['request']['actions']['canRespondQuote'] === true, 'chỉ khách có nút phản hồi báo giá');
expectError(403, fn () => $repair->respondQuote($sales, $quoted['id'], ['accept' => true]), null, 'SALES không phản hồi thay khách');
expectError(404, fn () => $repair->respondQuote($other, $quoted['id'], ['accept' => true]), null, 'khách khác không phản hồi');
expectError(422, fn () => $repair->respondQuote($customer, $quoted['id'], ['accept' => 'yes']), null, 'accept phải là boolean');
$closed = $repair->respondQuote($customer, $quoted['id'], ['accept' => false, 'version' => $quoted['version']])['request'];
check($closed['status'] === 'CLOSED_UNREPAIRED' && $closed['quote']['status'] === 'REJECTED', 'khách từ chối báo giá → CLOSED_UNREPAIRED');
check((int) scalar($pdo, "SELECT COUNT(*) FROM notifications WHERE recipient_id = 3 AND event_key = ?", ["repair:{$closed['id']}:v7:closed"]) === 1, 'SALES nhận thông báo khi khách từ chối báo giá');
expectError(409, fn () => $repair->respondQuote($customer, $quoted['id'], ['accept' => true]), 'INVALID_TRANSITION', 'phản hồi báo giá hai lần');
// Nhánh đồng ý
$accepted = $repair->create($customer, createInput($w2, ['acceptPaidRepair' => true]), key16())['request'];
$accepted = advance($repair, $actors, $accepted['id'], array_merge($toDiagnosing, [['technician', 'OUT_OF_WARRANTY', ['diagnosis' => 'Hư hỏng do nước vào, ngoài bảo hành.']]]));
$accepted = $repair->quote($admin, $accepted['id'], ['version' => $accepted['version'], 'lines' => [['description' => 'Vệ sinh và thay linh kiện', 'amount' => '800000']]])['request'];
$accepted = $repair->respondQuote($customer, $accepted['id'], ['accept' => true])['request'];
check($accepted['status'] === 'REPAIRING' && $accepted['quote']['status'] === 'ACCEPTED' && $accepted['warrantyDecision'] === 'OUT_OF_WARRANTY', 'khách đồng ý báo giá → REPAIRING');
advance($repair, $actors, $accepted['id'], [['technician', 'COMPLETED'], ['sales', 'RETURNED']]);

// ---------------- WAR-06: đổi máy ----------------
$w3 = '23';
$variantId = (string) scalar($pdo, 'SELECT d.variant_id FROM warranties w JOIN owned_devices d ON d.id = w.owned_device_id WHERE w.id = ?', [$w3]);
$pdo->prepare('UPDATE owned_devices SET serial_number = ? WHERE id = (SELECT owned_device_id FROM warranties WHERE id = ?)')->execute(['SN-DEFECT-1', $w3]);
$old = row($pdo, 'SELECT starts_at, expires_at FROM warranties WHERE id = ?', [$w3]);
$swap = $repair->create($customer, createInput($w3), key16())['request'];
$swap = advance($repair, $actors, $swap['id'], array_merge($toDiagnosing, [['technician', 'IN_WARRANTY', ['diagnosis' => 'Lỗi động cơ không thể sửa, đề xuất đổi máy mới.']], ['technician', 'REPLACING']]));
check($swap['isReplacement'] === true, 'REPLACING đánh dấu yêu cầu đổi máy');
check($repair->get($warehouse, $swap['id'])['request']['actions']['transitions'] === ['COMPLETED'], 'kho thấy yêu cầu đổi máy và có nút xuất kho');
expectError(403, fn () => $repair->transition($technician, $swap['id'], ['to' => 'COMPLETED', 'version' => $swap['version']]), null, 'kỹ thuật viên không xuất kho');
check((int) scalar($pdo, "SELECT COUNT(*) FROM notifications WHERE recipient_id = 4 AND target_url = '/warehouse/warranty'") >= 1, 'kho nhận thông báo cần đổi máy');
$pdo->prepare('UPDATE product_variants SET stock_quantity = 0 WHERE id = ?')->execute([$variantId]);
$movementsBefore = (int) scalar($pdo, 'SELECT COUNT(*) FROM inventory_movements');
expectError(409, fn () => $repair->transition($warehouse, $swap['id'], ['to' => 'COMPLETED', 'version' => $swap['version']]), 'OUT_OF_STOCK', 'hết hàng khi đổi máy');
check((int) scalar($pdo, 'SELECT stock_quantity FROM product_variants WHERE id = ?', [$variantId]) === 0, 'hết hàng không làm âm kho');
check($repair->get($warehouse, $swap['id'])['request']['status'] === 'REPLACING' && (int) scalar($pdo, 'SELECT COUNT(*) FROM inventory_movements') === $movementsBefore, 'giữ trạng thái REPLACING, không có biến động kho');
check((int) scalar($pdo, "SELECT COUNT(*) FROM notifications WHERE recipient_id IN (2, 3) AND event_key LIKE ?", ["repair:{$swap['id']}:out-of-stock:%"]) === 2, 'SALES/ADMIN được báo khi hết hàng');
check((int) scalar($pdo, "SELECT COUNT(*) FROM audit_logs WHERE action = 'WARRANTY_REPLACEMENT_OUT_OF_STOCK' AND entity_id = ?", [$swap['id']]) === 1, 'hết hàng được ghi audit');
$pdo->prepare('UPDATE product_variants SET stock_quantity = 5 WHERE id = ?')->execute([$variantId]);
$swap = $repair->transition($warehouse, $swap['id'], ['to' => 'COMPLETED', 'version' => $swap['version'], 'note' => 'Đã xuất máy mới.'])['request'];
check($swap['status'] === 'COMPLETED' && $swap['replacement'] !== null && $swap['replacement']['defectiveReceivedAt'] !== null, 'kho hoàn tất đổi máy, nhận lại máy lỗi');
check((int) scalar($pdo, 'SELECT stock_quantity FROM product_variants WHERE id = ?', [$variantId]) === 4, 'tồn kho giảm đúng 1 (5 → 4)');
$movement = row($pdo, "SELECT * FROM inventory_movements WHERE reference_code = ?", ['WAR-' . $swap['code']]);
check($movement && $movement['movement_type'] === 'export' && (int) $movement['quantity_change'] === -1 && (int) $movement['quantity_before'] === 5 && (int) $movement['quantity_after'] === 4 && (int) $movement['performed_by'] === 4 && str_starts_with($movement['note'], 'WARRANTY_REPLACEMENT'), 'inventory_movements có người, trước/sau và lý do WARRANTY_REPLACEMENT');
check((int) scalar($pdo, "SELECT COUNT(*) FROM inventory_movements WHERE reference_code = ?", ['WAR-' . $swap['code']]) === 1, 'chỉ một biến động kho cho một yêu cầu');
expectError(409, fn () => $repair->transition($warehouse, $swap['id'], ['to' => 'COMPLETED', 'version' => $swap['version']]), 'INVALID_TRANSITION', 'xuất kho lần hai');
$new = row($pdo, "SELECT * FROM warranties WHERE replaced_from_id = ?", [$w3]);
$oldRow = row($pdo, 'SELECT status FROM warranties WHERE id = ?', [$w3]);
check($oldRow['status'] === 'REPLACED' && $new && $new['status'] === 'ACTIVE' && (int) $new['generation'] === 2, 'phiếu cũ REPLACED, phiếu mới thế hệ 2');
check($new['starts_at'] === $old['starts_at'] && $new['expires_at'] === $old['expires_at'], 'phiếu mới kế thừa ngày hết hạn cũ, không đặt lại');
check($new['warranty_code'] !== $swap['warranty']['code'] && $swap['replacement']['newWarrantyCode'] === $new['warranty_code'], 'phiếu mới có mã BH riêng, gắn với yêu cầu');
check(scalar($pdo, 'SELECT serial_number FROM owned_devices WHERE id = ?', [$new['owned_device_id']]) === null, 'serial máy lỗi bị gỡ khỏi hồ sơ thiết bị');
$mineAfter = array_values(array_filter($warranty->mine($customer)['items'], fn (array $item): bool => $item['deviceId'] === (string) $new['owned_device_id']));
check(count($mineAfter) === 1 && $mineAfter[0]['isReplacement'] === true && $mineAfter[0]['expiresAt'] === $old['expires_at'], 'khách chỉ thấy một phiếu còn hiệu lực cho thiết bị, đã là máy thay thế');
try { $pdo->prepare("INSERT INTO warranties (warranty_code, order_item_id, unit_number, generation, customer_id, owned_device_id, purchase_date, starts_at, expires_at, status) SELECT 'BH-DUP-ACTIVE', order_item_id, unit_number, 9, customer_id, owned_device_id, purchase_date, starts_at, expires_at, 'ACTIVE' FROM warranties WHERE id = ?")->execute([$new['id']]); check(false, 'DB phải chặn hai phiếu ACTIVE cho một thiết bị'); }
catch (PDOException $error) { check((int) $error->errorInfo[1] === 1062, 'DB chặn hai phiếu ACTIVE cho một thiết bị'); }
$repair->transition($sales, $swap['id'], ['to' => 'RETURNED', 'version' => $swap['version']]);
check($repair->get($warehouse, $swap['id'])['request']['status'] === 'RETURNED', 'kho vẫn xem được yêu cầu đổi máy đã đóng');

// ---------------- Danh sách, lọc, thống kê ----------------
$mineList = $repair->list($customer, []);
check($mineList['pagination']['totalItems'] >= 6 && !in_array(null, array_column($mineList['items'], 'id'), true) && array_unique(array_column($mineList['items'], 'customerName')) === [null], 'khách chỉ thấy danh sách của mình, không có tên khách');
check($repair->list($other, [])['pagination']['totalItems'] === 0, 'khách khác thấy danh sách rỗng');
check($repair->list($sales, ['status' => 'RETURNED'])['pagination']['totalItems'] >= 3, 'SALES lọc theo trạng thái');
$techList = $repair->list($technician, []);
check($techList['pagination']['totalItems'] >= 4 && array_unique(array_column($techList['items'], 'technicianId')) === ['12'], 'kỹ thuật viên chỉ thấy việc được giao');
check($repair->list($technician2, [])['pagination']['totalItems'] === 0, 'kỹ thuật viên khác thấy danh sách rỗng');
check($repair->list($warehouse, [])['pagination']['totalItems'] === 1, 'kho chỉ thấy yêu cầu đổi máy');
check($repair->list($sales, ['technician_id' => '12', 'pageSize' => '2'])['pagination']['totalPages'] >= 2, 'lọc theo kỹ thuật viên + phân trang phía server');
check($repair->list($sales, ['from' => tomorrow(), 'to' => tomorrow()])['pagination']['totalItems'] === 0, 'lọc theo khoảng ngày tạo (hôm nay không nằm trong ngày mai)');
check($repair->list($sales, ['q' => $swap['code']])['pagination']['totalItems'] === 1, 'tìm theo mã yêu cầu');
foreach ([['status' => 'NOPE'], ['from' => '2026-13-01'], ['page' => '0'], ['pageSize' => '1000'], ['technician_id' => 'x'], ['bogus' => '1']] as $index => $query) {
    expectError(422, fn () => $repair->list($sales, $query), null, "bộ lọc sai #{$index}");
}
$stats = $repair->stats($admin);
check($stats['byStatus']['RETURNED'] >= 3 && $stats['byStatus']['REPLACING'] === 0 && $stats['completedCount'] >= 3 && is_float($stats['averageHandlingHours']) && $stats['openCount'] >= 3, 'thống kê theo trạng thái + thời gian xử lý trung bình: ' . json_encode($stats));
expectError(403, fn () => $repair->stats($customer), null, 'khách không xem thống kê');
$techs = $repair->technicians($sales)['items'];
check(in_array('12', array_column($techs, 'id'), true), 'danh sách kỹ thuật viên để phân công');
expectError(403, fn () => $repair->technicians($technician), null, 'kỹ thuật viên không xem danh sách phân công');
expectError(404, fn () => $repair->get($sales, '99999999'), null, 'yêu cầu không tồn tại');
expectError(404, fn () => $repair->get($sales, 'abc'), null, 'id sai định dạng');

echo "OK warranty/repair MySQL: {$passed} assertions\n";
