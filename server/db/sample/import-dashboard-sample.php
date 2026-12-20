<?php
declare(strict_types=1);

// Nạp bộ dữ liệu mô phỏng data/dashboard_sample/*.csv vào database riêng homecare_dashboard_sample (CLI only).
//
//   php db/sample/import-dashboard-sample.php --database=homecare_dashboard_sample --dir=/var/www/sample
//
// Điều kiện: DB đã migrate đến 029 và đã nạp seeds/001 (4 tài khoản demo). Script từ chối nếu DB đã có sản phẩm/đơn.
// Không DROP/TRUNCATE. Muốn nạp lại: tạo DB mới (cần xác nhận của người dùng). Không bao giờ nhắm vào household_ecommerce.
// Khách hàng mẫu: users.id = 1000 + customer_id (tránh trùng 4 tài khoản demo). Các ID khác giữ nguyên ID của CSV.

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

const TARGET_DB = 'homecare_dashboard_sample';
const CUSTOMER_ID_OFFSET = 1000;
const SAMPLE_PHONE = 'MO-PHONG';
const SAMPLE_ADDRESS = 'Địa chỉ mô phỏng';
const SAMPLE_REASON = 'Dữ liệu mô phỏng';
const SAMPLE_REF_DATE = '2026-12-20';

// Cột DATETIME lấy từ CSV (giờ Việt Nam) cần đổi sang UTC. Không đưa cột DEFAULT CURRENT_TIMESTAMP vào đây.
const UTC_SHIFT_COLUMNS = [
    'users' => ['created_at'],
    'addresses' => [],
    'products' => ['created_at'],
    'product_variants' => ['created_at'],
    'vouchers' => ['starts_at', 'ends_at'],
    'orders' => ['placed_at', 'created_at'],
    'order_items' => ['created_at'],
    'order_status_history' => ['changed_at', 'created_at'],
    'payments' => ['paid_at', 'created_at'],
    'rental_configs' => ['updated_at'],
    'rental_orders' => ['terms_accepted_at', 'placed_at', 'delivered_at', 'returned_at', 'closed_at'],
    'order_return_requests' => ['received_at', 'created_at', 'updated_at'],
    'order_return_request_items' => ['created_at'],
    'order_simulated_refunds' => ['created_at'],
    'inventory_movements' => ['created_at'],
    'product_reviews' => ['created_at'],
    'decision_events' => ['created_at'],
    'installation_checklists' => ['first_completed_at', 'created_at', 'updated_at'],
    'owned_devices' => ['purchased_at', 'completed_at'],
    'warranties' => ['registered_at'],
    'repair_requests' => ['created_at', 'completed_at', 'returned_at'],
    'care_tasks' => ['completed_at'],
];

function fail(string $message): void
{
    fwrite(STDERR, "LỖI: $message\n");
    exit(1);
}

function say(string $message): void
{
    echo $message, "\n";
}

function nz(mixed $value): mixed
{
    return ($value === null || $value === '') ? null : $value;
}

// Đọc CSV theo tên cột (bỏ BOM, bỏ dòng trống). Trả về list các mảng kết hợp.
function readCsv(string $dir, string $name, array $required): array
{
    $path = rtrim($dir, '/\\') . '/' . $name;
    $handle = fopen($path, 'rb');
    if ($handle === false) fail("Không mở được $path");
    $header = null;
    $rows = [];
    while (($record = fgetcsv($handle, 0, ',', '"', '')) !== false) {
        if ($header === null) {
            $record[0] = preg_replace('/^\xEF\xBB\xBF/', '', (string) $record[0]);
            $header = array_map('trim', $record);
            foreach ($required as $column) {
                if (!in_array($column, $header, true)) fail("$name thiếu cột $column");
            }
            continue;
        }
        if ($record === [null] || $record === ['']) continue;
        $record = array_pad(array_slice($record, 0, count($header)), count($header), null);
        $rows[] = array_combine($header, $record);
    }
    fclose($handle);
    return $rows;
}

// Chèn nhiều dòng bằng một câu prepared; $rows là list các mảng có cùng thứ tự với $columns.
function insertRows(PDO $pdo, string $table, array $columns, array $rows): void
{
    if ($rows === []) return;
    $sql = sprintf(
        'INSERT INTO `%s` (`%s`) VALUES (%s)',
        $table,
        implode('`, `', $columns),
        implode(', ', array_fill(0, count($columns), '?'))
    );
    $statement = $pdo->prepare($sql);
    foreach ($rows as $row) {
        $statement->execute(array_values($row));
    }
    say(sprintf('  %-28s %6d dòng', $table, count($rows)));
}

function slugFromCode(string $code, int $id): string
{
    $clean = preg_replace('/[^a-z0-9]+/', '-', strtolower($code)) ?? '';
    return trim('sample-' . $id . '-' . $clean, '-');
}

function ageToBirthDate(int $age): string
{
    return sprintf('%04d-07-01', (int) substr(SAMPLE_REF_DATE, 0, 4) - $age);
}

// ---------------------------------------------------------------- kết nối và kiểm tra

$options = getopt('', ['database:', 'dir:']);
$dbName = (string) getenv('DB_NAME');
$targetDb = (string) ($options['database'] ?? '');
$dir = (string) ($options['dir'] ?? '');

if ($targetDb === '' || $targetDb !== $dbName) fail("--database phải trùng DB_NAME ($dbName).");
if ($dbName !== TARGET_DB) fail('Script này chỉ nạp vào database ' . TARGET_DB . '.');
if ($dir === '' || !is_dir($dir)) fail('Thiếu --dir trỏ tới thư mục CSV.');

$pdo = new PDO(
    sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', getenv('DB_HOST') ?: '127.0.0.1', getenv('DB_PORT') ?: '3306', $dbName),
    (string) getenv('DB_USER'),
    (string) getenv('DB_PASSWORD'),
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
);

if ((int) $pdo->query('SELECT COUNT(*) FROM products')->fetchColumn() > 0
    || (int) $pdo->query('SELECT COUNT(*) FROM orders')->fetchColumn() > 0) {
    fail('DB đã có sản phẩm hoặc đơn hàng. Script chỉ nạp vào DB trống (không tự xóa dữ liệu).');
}

$lookupUser = $pdo->prepare('SELECT id FROM users WHERE email = ?');
$users = [];
foreach (['admin' => 'admin.homecare@gmail.com', 'warehouse' => 'warehouse.homecare@gmail.com'] as $key => $email) {
    $lookupUser->execute([$email]);
    $id = $lookupUser->fetchColumn();
    if ($id === false) fail("Thiếu tài khoản $email. Chạy server/db/seeds/001_auth_demo_users.sql trước.");
    $users[$key] = (int) $id;
}
$adminId = $users['admin'];
$warehouseId = $users['warehouse'];

say("Nạp dữ liệu mô phỏng từ: $dir");

// ---------------------------------------------------------------- đọc CSV

$customers = readCsv($dir, 'customers.csv', ['customer_id', 'full_name', 'age', 'city', 'registration_date', 'customer_status']);
$productRows = readCsv($dir, 'products.csv', ['product_id', 'product_name', 'category_id', 'category_name', 'category_slug', 'brand_id', 'brand_name', 'sku', 'selling_price', 'stock_quantity', 'product_status', 'created_at', 'variant_id', 'variant_name', 'product_code', 'variant_status', 'warranty_months']);
$inventory = readCsv($dir, 'inventory.csv', ['inventory_id', 'variant_id', 'available_quantity', 'low_stock_threshold', 'stock_scope']);
$vouchers = readCsv($dir, 'vouchers.csv', ['voucher_id', 'code', 'discount_type', 'discount_value', 'min_order_amount', 'starts_at', 'ends_at', 'used_count', 'is_active']);
$orders = readCsv($dir, 'orders.csv', ['order_id', 'customer_id', 'order_date', 'order_status', 'payment_method', 'payment_status', 'subtotal', 'discount_amount', 'shipping_fee', 'total_amount', 'order_code', 'voucher_id', 'inventory_state', 'deposit_amount', 'deposit_status']);
$orderItems = readCsv($dir, 'order_items.csv', ['order_item_id', 'order_id', 'product_id', 'sku', 'quantity', 'unit_price', 'line_total', 'variant_id', 'product_name', 'variant_name', 'created_at']);
$history = readCsv($dir, 'order_status_history.csv', ['history_id', 'order_id', 'status', 'changed_at']);
$payments = readCsv($dir, 'payments.csv', ['payment_id', 'order_id', 'rental_order_id', 'payment_code', 'payment_method', 'payment_purpose', 'amount', 'status', 'paid_at', 'created_at']);
$rentalConfigs = readCsv($dir, 'rental_configs.csv', ['rental_config_id', 'variant_id', 'is_enabled', 'daily_price', 'monthly_price', 'deposit_amount', 'late_fee_per_day', 'min_days', 'max_days', 'rental_pool_quantity', 'rental_on_hand_quantity', 'updated_at']);
$rentalOrders = readCsv($dir, 'rental_orders.csv', ['rental_order_id', 'customer_id', 'rental_date', 'expected_return_date', 'actual_return_date', 'rental_status', 'deposit_amount', 'rental_total', 'payment_status', 'rental_code', 'variant_id', 'product_id', 'sku', 'quantity', 'placed_at', 'payment_method', 'daily_price_snapshot', 'monthly_price_snapshot', 'late_fee_per_day_snapshot', 'shipping_fee', 'total_amount', 'delivered_at', 'returned_at', 'closed_at', 'late_days', 'late_fee_amount', 'damage_fee_amount', 'deposit_refund_amount', 'amount_owed', 'rental_days']);
$rentalItems = readCsv($dir, 'rental_items.csv', ['rental_item_id', 'rental_order_id', 'variant_id', 'unit_number']);
$returnRequests = readCsv($dir, 'order_return_requests.csv', ['return_request_id', 'order_id', 'customer_id', 'status', 'severity', 'created_at', 'received_at', 'updated_at']);
$returnItems = readCsv($dir, 'order_return_request_items.csv', ['return_request_item_id', 'return_request_id', 'order_item_id', 'quantity', 'resalable_quantity', 'created_at']);
$refunds = readCsv($dir, 'order_simulated_refunds.csv', ['refund_id', 'order_id', 'return_request_id', 'payment_id', 'amount', 'status', 'created_at']);
$movements = readCsv($dir, 'inventory_movements.csv', ['movement_id', 'variant_id', 'order_item_id', 'movement_type', 'quantity_change', 'quantity_before', 'quantity_after', 'reference_code', 'created_at']);
$reviews = readCsv($dir, 'product_reviews.csv', ['review_id', 'customer_id', 'rating', 'review_date', 'review_status', 'order_item_id', 'is_visible', 'is_deleted']);
$decisions = readCsv($dir, 'decision_events.csv', ['decision_event_id', 'request_key', 'user_id', 'event_type', 'fit_result', 'created_at']);
$checklists = readCsv($dir, 'installation_checklists.csv', ['checklist_id', 'customer_id', 'product_id', 'first_completed_at', 'created_at', 'updated_at']);
$careTasks = readCsv($dir, 'care_tasks.csv', ['care_task_id', 'order_item_id', 'customer_id', 'product_id', 'variant_id', 'unit_number', 'cycle_number', 'original_due_date', 'due_date', 'status', 'completed_at', 'created_at']);
$repairs = readCsv($dir, 'repair_requests.csv', ['repair_request_id', 'customer_id', 'order_item_id', 'product_id', 'variant_id', 'unit_number', 'status', 'created_at', 'completed_at', 'is_deleted']);

// ---------------------------------------------------------------- chỉ mục dùng chung

$customerName = [];
$customerCity = [];
foreach ($customers as $c) {
    $customerName[(int) $c['customer_id']] = (string) $c['full_name'];
    $customerCity[(int) $c['customer_id']] = (string) $c['city'];
}
$uid = static fn(mixed $customerId): ?int => nz($customerId) === null ? null : CUSTOMER_ID_OFFSET + (int) $customerId;

$brands = [];
$categories = [];
$products = [];
$variantsByProduct = [];
foreach ($productRows as $r) {
    $brands[(int) $r['brand_id']] = (string) $r['brand_name'];
    $categories[(int) $r['category_id']] = ['name' => (string) $r['category_name'], 'slug' => (string) $r['category_slug']];
    if (!isset($products[(int) $r['product_id']])) {
        $products[(int) $r['product_id']] = $r;
    }
}
$saleStock = [];
$rentalStock = [];
foreach ($inventory as $i) {
    if ($i['stock_scope'] === 'SALE') {
        $saleStock[(int) $i['variant_id']] = $i;
    } else {
        $rentalStock[(int) $i['variant_id']] = $i;
    }
}
$variantName = [];
$variantSku = [];
foreach ($productRows as $r) {
    $variantName[(int) $r['variant_id']] = (string) $r['variant_name'];
    $variantSku[(int) $r['variant_id']] = (string) $r['sku'];
}
$orderById = [];
foreach ($orders as $o) {
    $orderById[(int) $o['order_id']] = $o;
}
$completedAt = [];
foreach ($history as $h) {
    if ($h['status'] === 'COMPLETED') {
        $id = (int) $h['order_id'];
        if (!isset($completedAt[$id]) || $h['changed_at'] < $completedAt[$id]) {
            $completedAt[$id] = (string) $h['changed_at'];
        }
    }
}
$orderItemById = [];
foreach ($orderItems as $item) {
    $orderItemById[(int) $item['order_item_id']] = $item;
}

// ---------------------------------------------------------------- ghi dữ liệu (một transaction)

$pdo->beginTransaction();
try {
    say('Ghi các bảng (một transaction):');

    // 1. Khách hàng và sổ địa chỉ
    $userRows = [];
    $addressRows = [];
    foreach ($customers as $c) {
        $id = (int) $c['customer_id'];
        $userRows[] = [
            'id' => $uid($id),
            'full_name' => $c['full_name'],
            'email' => sprintf('khach-mo-phong-%04d@sample.invalid', $id),
            'phone' => null,
            'birth_date' => ageToBirthDate((int) $c['age']),
            'password_hash' => '!SAMPLE-NO-LOGIN',
            'role' => 'CUSTOMER',
            'status' => $c['customer_status'],
            'created_at' => $c['registration_date'] . ' 00:00:00',
        ];
        $addressRows[] = [
            'user_id' => $uid($id),
            'recipient_name' => $c['full_name'],
            'phone' => SAMPLE_PHONE,
            'address_line' => SAMPLE_ADDRESS,
            'ward' => null,
            'district' => null,
            'province' => $c['city'],
            'is_default' => 1,
        ];
    }
    insertRows($pdo, 'users', array_keys($userRows[0]), $userRows);
    insertRows($pdo, 'addresses', array_keys($addressRows[0]), $addressRows);

    // 2. Thương hiệu, danh mục, sản phẩm, biến thể (tồn bán lấy từ inventory SALE)
    $brandRows = [];
    foreach ($brands as $id => $name) {
        $brandRows[] = ['id' => $id, 'name' => $name, 'logo_url' => null, 'description' => null, 'is_active' => 1];
    }
    insertRows($pdo, 'brands', array_keys($brandRows[0]), $brandRows);

    $categoryRows = [];
    foreach ($categories as $id => $cat) {
        $categoryRows[] = ['id' => $id, 'parent_id' => null, 'name' => $cat['name'], 'slug' => $cat['slug'], 'sort_order' => $id, 'is_active' => 1];
    }
    insertRows($pdo, 'categories', array_keys($categoryRows[0]), $categoryRows);

    $productRowsDb = [];
    foreach ($products as $id => $p) {
        $productRowsDb[] = [
            'id' => $id,
            'category_id' => (int) $p['category_id'],
            'brand_id' => (int) $p['brand_id'],
            'product_code' => $p['product_code'],
            'name' => $p['product_name'],
            'slug' => slugFromCode((string) $p['product_code'], $id),
            'description' => null,
            'specifications' => null,
            'power_watts' => null,
            'capacity_liters' => null,
            'warranty_months' => (int) $p['warranty_months'],
            'is_active' => $p['product_status'] === 'ACTIVE' ? 1 : 0,
            'created_at' => $p['created_at'],
        ];
    }
    insertRows($pdo, 'products', array_keys($productRowsDb[0]), $productRowsDb);

    $variantRowsDb = [];
    foreach ($productRows as $r) {
        $vid = (int) $r['variant_id'];
        $sale = $saleStock[$vid] ?? null;
        if ($sale === null) fail("Biến thể $vid không có dòng tồn SALE");
        $variantRowsDb[] = [
            'id' => $vid,
            'product_id' => (int) $r['product_id'],
            'sku' => $r['sku'],
            'variant_name' => $r['variant_name'],
            'price' => $r['selling_price'],
            'sale_price' => null,
            'stock_quantity' => (int) $sale['available_quantity'],
            'low_stock_threshold' => (int) $sale['low_stock_threshold'],
            'is_active' => $r['variant_status'] === 'ACTIVE' ? 1 : 0,
            'created_at' => $r['created_at'],
        ];
    }
    insertRows($pdo, 'product_variants', array_keys($variantRowsDb[0]), $variantRowsDb);

    // 3. Voucher
    $voucherRows = [];
    foreach ($vouchers as $v) {
        $voucherRows[] = [
            'id' => (int) $v['voucher_id'],
            'code' => $v['code'],
            'discount_type' => $v['discount_type'],
            'discount_value' => $v['discount_value'],
            'min_order_amount' => $v['min_order_amount'],
            'max_discount' => nz($v['max_discount']),
            'starts_at' => $v['starts_at'],
            'ends_at' => $v['ends_at'],
            'usage_limit' => nz($v['usage_limit']),
            'used_count' => (int) $v['used_count'],
            'is_active' => (int) $v['is_active'],
            'per_customer_limit' => null,
        ];
    }
    insertRows($pdo, 'vouchers', array_keys($voucherRows[0]), $voucherRows);

    // 4. Đơn bán, dòng hàng, lịch sử trạng thái
    $orderRowsDb = [];
    $packedStatuses = ['SHIPPING', 'DELIVERED', 'COMPLETED'];
    foreach ($orders as $o) {
        $oid = (int) $o['order_id'];
        $cid = (int) $o['customer_id'];
        $status = (string) $o['order_status'];
        $paymentStatus = (string) $o['payment_status'];
        $orderRowsDb[] = [
            'id' => $oid,
            'order_code' => $o['order_code'],
            'customer_id' => $uid($cid),
            'voucher_id' => nz($o['voucher_id']) === null ? null : (int) $o['voucher_id'],
            'recipient_name' => $customerName[$cid],
            'recipient_phone' => SAMPLE_PHONE,
            'shipping_address' => SAMPLE_ADDRESS . ', ' . $customerCity[$cid],
            'delivery_method' => 'STANDARD',
            'subtotal' => $o['subtotal'],
            'discount_amount' => $o['discount_amount'],
            'shipping_fee' => $o['shipping_fee'],
            'total_amount' => $o['total_amount'],
            'payment_method' => $o['payment_method'],
            'payment_status' => $paymentStatus,
            'order_status' => $status,
            'packing_status' => in_array($status, $packedStatuses, true) ? 'PACKED' : ($status === 'PREPARING' ? 'PACKING' : 'WAITING'),
            'placed_at' => $o['order_date'],
            'created_at' => $o['order_date'],
            'inventory_state' => $o['inventory_state'],
            'refund_required' => in_array($paymentStatus, ['REFUNDED', 'PARTIALLY_REFUNDED'], true) ? 1 : 0,
            'deposit_amount' => $o['deposit_amount'],
            'deposit_status' => $o['deposit_status'],
        ];
    }
    insertRows($pdo, 'orders', array_keys($orderRowsDb[0]), $orderRowsDb);

    $itemRowsDb = [];
    foreach ($orderItems as $item) {
        $pid = (int) $item['product_id'];
        $itemRowsDb[] = [
            'id' => (int) $item['order_item_id'],
            'order_id' => (int) $item['order_id'],
            'variant_id' => (int) $item['variant_id'],
            'product_name' => $item['product_name'],
            'sku' => $item['sku'],
            'variant_name' => $item['variant_name'],
            'unit_price' => $item['unit_price'],
            'quantity' => (int) $item['quantity'],
            'line_total' => $item['line_total'],
            'warranty_months' => (int) $products[$pid]['warranty_months'],
            'created_at' => $item['created_at'],
            'is_deleted' => 0,
            'image_url' => null,
        ];
    }
    insertRows($pdo, 'order_items', array_keys($itemRowsDb[0]), $itemRowsDb);

    $historyRowsDb = [];
    foreach ($history as $h) {
        $historyRowsDb[] = [
            'id' => (int) $h['history_id'],
            'order_id' => (int) $h['order_id'],
            'changed_by' => null,
            'status' => $h['status'],
            'note' => null,
            'changed_at' => $h['changed_at'],
            'created_at' => $h['changed_at'],
            'is_deleted' => 0,
            'from_status' => nz($h['from_status']),
            'actor_role' => nz($h['actor_role']),
        ];
    }
    insertRows($pdo, 'order_status_history', array_keys($historyRowsDb[0]), $historyRowsDb);

    // 5. Cho thuê: cấu hình, đơn, dòng máy
    $configByVariant = [];
    $configRowsDb = [];
    foreach ($rentalConfigs as $cfg) {
        $vid = (int) $cfg['variant_id'];
        $configByVariant[$vid] = $cfg;
        $configRowsDb[] = [
            'id' => (int) $cfg['rental_config_id'],
            'variant_id' => $vid,
            'is_enabled' => (int) $cfg['is_enabled'],
            'daily_price' => $cfg['daily_price'],
            'monthly_price' => nz($cfg['monthly_price']),
            'deposit_amount' => $cfg['deposit_amount'],
            'late_fee_per_day' => $cfg['late_fee_per_day'],
            'min_days' => (int) $cfg['min_days'],
            'max_days' => (int) $cfg['max_days'],
            'rental_pool_quantity' => (int) $cfg['rental_pool_quantity'],
            'rental_on_hand_quantity' => (int) $cfg['rental_on_hand_quantity'],
            'updated_by' => $adminId,
            'updated_at' => $cfg['updated_at'],
        ];
    }
    insertRows($pdo, 'rental_configs', array_keys($configRowsDb[0]), $configRowsDb);

    $rentalRowsDb = [];
    foreach ($rentalOrders as $r) {
        $rid = (int) $r['rental_order_id'];
        $cid = (int) $r['customer_id'];
        $vid = (int) $r['variant_id'];
        $pid = (int) $r['product_id'];
        $cfg = $configByVariant[$vid] ?? null;
        if ($cfg === null) fail("Đơn thuê $rid có biến thể $vid không có cấu hình thuê");
        $qty = (int) $r['quantity'];
        $rentalRowsDb[] = [
            'id' => $rid,
            'rental_code' => $r['rental_code'],
            'customer_id' => $uid($cid),
            'variant_id' => $vid,
            'product_id_snapshot' => $pid,
            'product_name_snapshot' => $products[$pid]['product_name'],
            'sku_snapshot' => $r['sku'],
            'variant_name_snapshot' => $variantName[$vid],
            'image_url_snapshot' => null,
            'quantity' => $qty,
            'start_date' => $r['rental_date'],
            'end_date' => $r['expected_return_date'],
            'rental_days' => (int) $r['rental_days'],
            'daily_price_snapshot' => $r['daily_price_snapshot'],
            'monthly_price_snapshot' => nz($r['monthly_price_snapshot']),
            'unit_deposit_snapshot' => number_format((float) $r['deposit_amount'] / max(1, $qty), 2, '.', ''),
            'late_fee_per_day_snapshot' => $r['late_fee_per_day_snapshot'],
            'min_days_snapshot' => (int) $cfg['min_days'],
            'max_days_snapshot' => (int) $cfg['max_days'],
            'unit_rental_fee' => number_format((float) $r['rental_total'] / max(1, $qty), 2, '.', ''),
            'rental_subtotal' => $r['rental_total'],
            'deposit_total' => $r['deposit_amount'],
            'shipping_fee' => $r['shipping_fee'],
            'total_amount' => $r['total_amount'],
            'late_days' => (int) $r['late_days'],
            'late_fee_amount' => $r['late_fee_amount'],
            'damage_fee_amount' => $r['damage_fee_amount'],
            'deposit_refund_amount' => $r['deposit_refund_amount'],
            'amount_owed' => $r['amount_owed'],
            'recipient_name' => $customerName[$cid],
            'recipient_phone' => SAMPLE_PHONE,
            'shipping_address' => SAMPLE_ADDRESS . ', ' . $customerCity[$cid],
            'customer_note' => null,
            'terms_accepted_at' => $r['placed_at'],
            'payment_method' => $r['payment_method'],
            'payment_status' => $r['payment_status'],
            'rental_status' => $r['rental_status'],
            'delivered_at' => nz($r['delivered_at']),
            'returned_at' => nz($r['returned_at']),
            'returned_date' => nz($r['actual_return_date']),
            'closed_at' => nz($r['closed_at']),
            'placed_at' => $r['placed_at'],
            'is_deleted' => 0,
        ];
    }
    insertRows($pdo, 'rental_orders', array_keys($rentalRowsDb[0]), $rentalRowsDb);

    $rentalItemRowsDb = [];
    foreach ($rentalItems as $ri) {
        $rentalItemRowsDb[] = [
            'id' => (int) $ri['rental_item_id'],
            'rental_order_id' => (int) $ri['rental_order_id'],
            'variant_id' => (int) $ri['variant_id'],
            'unit_number' => (int) $ri['unit_number'],
            'serial_code' => null,
            'handover_condition' => null,
            'return_condition' => null,
        ];
    }
    insertRows($pdo, 'rental_order_items', array_keys($rentalItemRowsDb[0]), $rentalItemRowsDb);

    // 6. Thanh toán (sau khi có đơn bán và đơn thuê)
    $paymentRowsDb = [];
    foreach ($payments as $p) {
        $paymentRowsDb[] = [
            'id' => (int) $p['payment_id'],
            'order_id' => nz($p['order_id']) === null ? null : (int) $p['order_id'],
            'rental_order_id' => nz($p['rental_order_id']) === null ? null : (int) $p['rental_order_id'],
            'payment_purpose' => $p['payment_purpose'],
            'repair_request_id' => null,
            'payment_code' => $p['payment_code'],
            'provider_transaction_code' => null,
            'payment_method' => $p['payment_method'],
            'amount' => $p['amount'],
            'status' => $p['status'],
            'paid_at' => nz($p['paid_at']),
            'created_at' => $p['created_at'],
            'is_deleted' => 0,
            'expires_at' => null,
            'metadata_json' => null,
        ];
    }
    insertRows($pdo, 'payments', array_keys($paymentRowsDb[0]), $paymentRowsDb);

    // 7. Lượt dùng voucher: mỗi đơn không hủy giữ một lượt (theo quy ước của dataset)
    $usageRows = [];
    $usageCount = [];
    foreach ($orders as $o) {
        if (nz($o['voucher_id']) === null || $o['order_status'] === 'CANCELLED') continue;
        $vid = (int) $o['voucher_id'];
        $usageCount[$vid] = ($usageCount[$vid] ?? 0) + 1;
        $usageRows[] = [
            'voucher_id' => $vid,
            'customer_id' => $uid((int) $o['customer_id']),
            'order_id' => (int) $o['order_id'],
            'released_at' => null,
        ];
    }
    insertRows($pdo, 'voucher_usages', array_keys($usageRows[0] ?? ['voucher_id' => 0, 'customer_id' => 0, 'order_id' => 0, 'released_at' => null]), $usageRows);
    foreach ($vouchers as $v) {
        $vid = (int) $v['voucher_id'];
        if (($usageCount[$vid] ?? 0) !== (int) $v['used_count']) {
            say(sprintf('  CẢNH BÁO voucher %s: used_count=%s nhưng đếm được %d lượt', $v['code'], $v['used_count'], $usageCount[$vid] ?? 0));
        }
    }

    // 8. Trả hàng và hoàn tiền mô phỏng
    $returnRowsDb = [];
    foreach ($returnRequests as $r) {
        $received = nz($r['received_at']) !== null;
        $returnRowsDb[] = [
            'id' => (int) $r['return_request_id'],
            'order_id' => (int) $r['order_id'],
            'customer_id' => $uid((int) $r['customer_id']),
            'status' => $r['status'],
            'reason' => SAMPLE_REASON,
            'issue_category' => 'OTHER',
            'severity' => nz($r['severity']),
            'triage_note' => null,
            'triaged_by' => null,
            'triaged_at' => null,
            'manager_decided_by' => null,
            'manager_decided_at' => null,
            'decision_reason' => null,
            'received_by' => $received ? $warehouseId : null,
            'received_at' => nz($r['received_at']),
            'inspection_checklist' => null,
            'is_deleted' => 0,
            'created_at' => $r['created_at'],
            'updated_at' => $r['updated_at'],
        ];
    }
    insertRows($pdo, 'order_return_requests', array_keys($returnRowsDb[0]), $returnRowsDb);

    $returnItemRowsDb = [];
    foreach ($returnItems as $r) {
        $returnItemRowsDb[] = [
            'id' => (int) $r['return_request_item_id'],
            'return_request_id' => (int) $r['return_request_id'],
            'order_item_id' => (int) $r['order_item_id'],
            'quantity' => (int) $r['quantity'],
            'resalable_quantity' => nz($r['resalable_quantity']) === null ? null : (int) $r['resalable_quantity'],
            'created_at' => $r['created_at'],
        ];
    }
    insertRows($pdo, 'order_return_request_items', array_keys($returnItemRowsDb[0]), $returnItemRowsDb);

    $refundRowsDb = [];
    foreach ($refunds as $r) {
        $refundRowsDb[] = [
            'id' => (int) $r['refund_id'],
            'order_id' => (int) $r['order_id'],
            'return_request_id' => (int) $r['return_request_id'],
            'payment_id' => (int) $r['payment_id'],
            'amount' => $r['amount'],
            'status' => $r['status'],
            'recorded_by' => $warehouseId,
            'created_at' => $r['created_at'],
        ];
    }
    insertRows($pdo, 'order_simulated_refunds', array_keys($refundRowsDb[0]), $refundRowsDb);

    // 9. Log kho (điều chỉnh có trước/sau; RENTAL_* chỉ đổi tồn thuê, không có cột rental trong bảng DB)
    $movementRowsDb = [];
    foreach ($movements as $m) {
        $movementRowsDb[] = [
            'id' => (int) $m['movement_id'],
            'variant_id' => (int) $m['variant_id'],
            'order_item_id' => nz($m['order_item_id']) === null ? null : (int) $m['order_item_id'],
            'movement_type' => $m['movement_type'],
            'quantity_change' => (int) $m['quantity_change'],
            'quantity_before' => (int) $m['quantity_before'],
            'quantity_after' => (int) $m['quantity_after'],
            'reference_code' => $m['reference_code'],
            'note' => null,
            'performed_by' => null,
            'created_at' => $m['created_at'],
            'is_deleted' => 0,
        ];
    }
    insertRows($pdo, 'inventory_movements', array_keys($movementRowsDb[0]), $movementRowsDb);

    // 10. Đánh giá, FitCheck/TCO, checklist FIT-02
    $reviewRowsDb = [];
    foreach ($reviews as $r) {
        $reviewRowsDb[] = [
            'id' => (int) $r['review_id'],
            'order_item_id' => (int) $r['order_item_id'],
            'customer_id' => $uid((int) $r['customer_id']),
            'rating' => (int) $r['rating'],
            'content' => null,
            'is_visible' => $r['review_status'] === 'VISIBLE' ? 1 : 0,
            'is_deleted' => 0,
            'created_at' => $r['review_date'],
        ];
    }
    insertRows($pdo, 'product_reviews', array_keys($reviewRowsDb[0]), $reviewRowsDb);

    $decisionRowsDb = [];
    foreach ($decisions as $d) {
        $decisionRowsDb[] = [
            'id' => (int) $d['decision_event_id'],
            'request_key' => $d['request_key'],
            'user_id' => $uid(nz($d['user_id'])),
            'event_type' => $d['event_type'],
            'fit_result' => nz($d['fit_result']),
            'created_at' => $d['created_at'],
        ];
    }
    insertRows($pdo, 'decision_events', array_keys($decisionRowsDb[0]), $decisionRowsDb);

    $checklistRowsDb = [];
    foreach ($checklists as $c) {
        $checklistRowsDb[] = [
            'id' => (int) $c['checklist_id'],
            'customer_id' => $uid((int) $c['customer_id']),
            'product_id' => (int) $c['product_id'],
            'room_profile_id' => null,
            'template_version' => 1,
            'checks_json' => '{}',
            'version' => 0,
            'first_completed_at' => nz($c['first_completed_at']),
            'reference_photo_url' => null,
            'created_at' => $c['created_at'],
            'updated_at' => $c['updated_at'],
        ];
    }
    insertRows($pdo, 'installation_checklists', array_keys($checklistRowsDb[0]), $checklistRowsDb);

    // 11. Bảo hành/bảo trì: chỉ các thiết bị xuất hiện trong mẫu care/repair (dataset là tập mẫu)
    $careRuleRows = [];
    foreach (array_keys($categories) as $categoryId) {
        $careRuleRows[] = [
            'id' => $categoryId,
            'category_id' => $categoryId,
            'product_id' => null,
            'rule_key' => 'SAMPLE_CARE',
            'title' => 'Bảo trì định kỳ (mô phỏng)',
            'instructions' => 'Dữ liệu mô phỏng: chu kỳ bảo trì theo nhóm sản phẩm.',
            'first_due_days' => 180,
            'interval_days' => 180,
            'status' => 'ACTIVE',
            'version' => 1,
            'updated_by' => $adminId,
        ];
    }
    insertRows($pdo, 'care_rules', array_keys($careRuleRows[0]), $careRuleRows);

    $deviceKeys = [];
    foreach ($careTasks as $t) {
        $deviceKeys[(int) $t['order_item_id'] . '|' . (int) $t['unit_number']] = (int) $t['order_item_id'];
    }
    foreach ($repairs as $r) {
        $deviceKeys[(int) $r['order_item_id'] . '|' . (int) $r['unit_number']] = (int) $r['order_item_id'];
    }
    $deviceId = [];
    $deviceRowsDb = [];
    $warrantyRowsDb = [];
    $warrantyId = [];
    $nextDevice = 1;
    $nextWarranty = 1;
    $today = SAMPLE_REF_DATE;
    foreach ($deviceKeys as $key => $orderItemId) {
        [, $unit] = explode('|', (string) $key);
        $item = $orderItemById[$orderItemId] ?? null;
        if ($item === null) fail("Thiết bị mẫu tham chiếu order_item $orderItemId không tồn tại");
        $orderId = (int) $item['order_id'];
        $order = $orderById[$orderId];
        $purchased = (string) $order['order_date'];
        $done = $completedAt[$orderId] ?? $purchased;
        $months = (int) $products[(int) $item['product_id']]['warranty_months'];
        $start = new DateTimeImmutable(substr($done, 0, 10));
        $expires = $months > 0 ? $start->modify("+{$months} months")->modify('-1 day') : $start;
        $deviceId[$key] = $nextDevice;
        $deviceRowsDb[] = [
            'id' => $nextDevice,
            'customer_id' => $uid((int) $order['customer_id']),
            'order_item_id' => $orderItemId,
            'unit_number' => (int) $unit,
            'product_id' => (int) $item['product_id'],
            'variant_id' => (int) $item['variant_id'],
            'product_name_snapshot' => $item['product_name'],
            'sku_snapshot' => $item['sku'],
            'purchased_at' => $purchased,
            'completed_at' => $done,
            'warranty_months_snapshot' => $months,
            'warranty_start_date' => $start->format('Y-m-d'),
            'serial_number' => null,
            'manual_url' => null,
            'status' => 'ACTIVE',
        ];
        $warrantyId[$key] = $nextWarranty;
        $warrantyRowsDb[] = [
            'id' => $nextWarranty,
            'warranty_code' => sprintf('BH-MP-%06d', $nextWarranty),
            'order_item_id' => $orderItemId,
            'unit_number' => (int) $unit,
            'generation' => 1,
            'customer_id' => $uid((int) $order['customer_id']),
            'owned_device_id' => $nextDevice,
            'serial_number' => null,
            'purchase_date' => substr($purchased, 0, 10),
            'starts_at' => $start->format('Y-m-d'),
            'expires_at' => $expires->format('Y-m-d'),
            'status' => $expires->format('Y-m-d') >= $today ? 'ACTIVE' : 'EXPIRED',
            'registered_at' => $done,
            'is_deleted' => 0,
            'replaced_from_id' => null,
        ];
        $nextDevice++;
        $nextWarranty++;
    }
    insertRows($pdo, 'owned_devices', array_keys($deviceRowsDb[0]), $deviceRowsDb);
    insertRows($pdo, 'warranties', array_keys($warrantyRowsDb[0]), $warrantyRowsDb);

    $repairRowsDb = [];
    foreach ($repairs as $r) {
        $key = (int) $r['order_item_id'] . '|' . (int) $r['unit_number'];
        $repairStatus = (string) $r['status'];
        $completed = nz($r['completed_at']);
        $repairRowsDb[] = [
            'id' => (int) $r['repair_request_id'],
            'request_code' => sprintf('SC-MP-%06d', (int) $r['repair_request_id']),
            'warranty_id' => $warrantyId[$key],
            'customer_id' => $uid((int) $r['customer_id']),
            'assigned_technician_id' => null,
            'problem_description' => SAMPLE_REASON,
            'repair_method' => 'DROP_OFF',
            'preferred_date' => null,
            'preferred_time_slot' => null,
            'status' => $repairStatus,
            'warranty_decision' => 'IN_WARRANTY',
            'diagnosis' => null,
            'estimated_completion_at' => null,
            'completed_at' => $completed,
            'returned_at' => $repairStatus === 'RETURNED' ? $completed : null,
            'is_deleted' => (int) $r['is_deleted'],
            'version' => 1,
            'address_id' => null,
            'service_address' => null,
            'paid_repair_accepted' => 0,
            'appointment_date' => null,
            'appointment_slot' => null,
            'is_replacement' => 0,
            'replacement_variant_id' => null,
            'replacement_movement_id' => null,
            'replacement_warranty_id' => null,
            'defective_received_at' => null,
            'idempotency_key' => null,
            'created_at' => $r['created_at'],
        ];
    }
    insertRows($pdo, 'repair_requests', array_keys($repairRowsDb[0]), $repairRowsDb);

    $careTaskRowsDb = [];
    foreach ($careTasks as $t) {
        $key = (int) $t['order_item_id'] . '|' . (int) $t['unit_number'];
        $categoryId = (int) $products[(int) $t['product_id']]['category_id'];
        $careTaskRowsDb[] = [
            'id' => (int) $t['care_task_id'],
            'owned_device_id' => $deviceId[$key],
            'care_rule_id' => $categoryId,
            'cycle_number' => (int) $t['cycle_number'],
            'original_due_date' => $t['original_due_date'],
            'due_date' => $t['due_date'],
            'status' => $t['status'],
            'completed_at' => nz($t['completed_at']),
            'postpone_reason' => null,
            'updated_by' => null,
        ];
    }
    insertRows($pdo, 'care_tasks', array_keys($careTaskRowsDb[0]), $careTaskRowsDb);

    // 12. Đổi giờ: CSV ghi giờ Việt Nam, app lưu UTC (connection SET time_zone '+00:00'; ReportModel đổi kỳ VN sang UTC).
    // Chỉ đổi đúng một lần, chỉ các cột DATETIME lấy từ CSV (không đụng cột DEFAULT CURRENT_TIMESTAMP). DATE giữ ngày VN.
    foreach (UTC_SHIFT_COLUMNS as $table => $columns) {
        foreach ($columns as $column) {
            $pdo->exec(sprintf('UPDATE `%s` SET `%s` = `%s` - INTERVAL 7 HOUR WHERE `%s` IS NOT NULL', $table, $column, $column, $column));
        }
    }
    say('  Đã đổi ' . array_sum(array_map('count', UTC_SHIFT_COLUMNS)) . ' cột DATETIME từ giờ VN sang UTC.');

    $pdo->commit();
} catch (Throwable $error) {
    $pdo->rollBack();
    fail('Import thất bại, đã hoàn tác toàn bộ: ' . $error->getMessage());
}

say('Xong. Chạy lại script sẽ bị từ chối vì DB đã có dữ liệu.');
