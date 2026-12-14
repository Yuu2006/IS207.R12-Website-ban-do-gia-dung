<?php
declare(strict_types=1);

// Quy tắc thuần của bảo hành (không cần DB): biên hạn bảo hành theo giờ Việt Nam, cộng tháng, bảng chuyển trạng thái, báo giá.
require_once __DIR__ . '/../services/warranty-rules.php';

$passed = 0;
function ensureRule(bool $condition, string $message): void
{
    global $passed;
    if (!$condition) { fwrite(STDERR, "FAIL: {$message}\n"); exit(1); }
    $passed++;
}

$vn = new DateTimeZone('Asia/Ho_Chi_Minh');
$at = static fn (string $time): DateTimeImmutable => new DateTimeImmutable($time, $vn);

// Cộng tháng kẹp ngày cuối tháng như DATE_ADD của MySQL.
ensureRule(WarrantyRules::addMonths('2026-01-31', 1) === '2026-02-28', '31/01 + 1 tháng = 28/02');
ensureRule(WarrantyRules::addMonths('2027-12-31', 2) === '2028-02-29', 'năm nhuận: 31/12 + 2 tháng = 29/02');
ensureRule(WarrantyRules::addMonths('2026-11-16', 24) === '2028-11-16', '24 tháng giữ nguyên ngày');
ensureRule(WarrantyRules::addMonths('2026-12-15', 1) === '2027-01-15', 'qua năm mới');

// Biên hạn: expires_at là ngày cuối còn hiệu lực.
$expires = '2026-12-31';
$lastDay = WarrantyRules::describe('2025-12-31', $expires, $at('2026-12-31 23:59:00'));
ensureRule($lastDay['status'] === 'EXPIRING' && $lastDay['daysLeft'] === 0, 'ngày cuối vẫn còn hạn (0 ngày còn lại): ' . json_encode($lastDay));
$dayAfter = WarrantyRules::describe('2025-12-31', $expires, $at('2027-01-01 00:00:00'));
ensureRule($dayAfter['status'] === 'EXPIRED' && $dayAfter['daysLeft'] === 0 && $dayAfter['daysOverdue'] === 1, 'ngày sau đã hết hạn: ' . json_encode($dayAfter));
// 00:30 ngày 01/01 giờ Việt Nam = 17:30 ngày 31/12 UTC: phải theo ngày Việt Nam.
$utcInstant = new DateTimeImmutable('2026-12-31 17:30:00', new DateTimeZone('UTC'));
ensureRule(WarrantyRules::describe('2025-12-31', $expires, $utcInstant)['status'] === 'EXPIRED', 'so sánh theo ngày Việt Nam, không theo UTC');
ensureRule(WarrantyRules::describe('2025-12-31', $expires, $at('2026-12-01 10:00:00'))['status'] === 'EXPIRING', 'còn đúng 30 ngày là sắp hết hạn');
ensureRule(WarrantyRules::describe('2025-12-31', $expires, $at('2026-11-30 10:00:00'))['status'] === 'ACTIVE', 'còn 31 ngày là còn hạn');
$progress = WarrantyRules::describe('2026-01-01', '2026-12-31', $at('2026-07-02 08:00:00'));
ensureRule($progress['progressPercent'] >= 49 && $progress['progressPercent'] <= 51, 'thanh tiến trình ~50% giữa kỳ: ' . $progress['progressPercent']);
ensureRule(WarrantyRules::describe('2026-06-01', '2027-06-01', $at('2026-01-01 08:00:00'))['progressPercent'] === 0, 'chưa tới ngày bắt đầu → 0%');

// Bảng chuyển trạng thái.
ensureRule(WarrantyRules::targetsFor('SUBMITTED', 'SALES') === ['ACCEPTED', 'REJECTED'], 'SALES tiếp nhận/từ chối');
ensureRule(WarrantyRules::targetsFor('SUBMITTED', 'CUSTOMER') === ['CANCELLED'], 'khách chỉ hủy khi SUBMITTED');
ensureRule(WarrantyRules::targetsFor('ACCEPTED', 'CUSTOMER') === [], 'khách không hủy sau khi tiếp nhận');
ensureRule(WarrantyRules::targetsFor('REPLACING', 'TECHNICIAN') === [] && WarrantyRules::targetsFor('REPLACING', 'WAREHOUSE') === ['COMPLETED'], 'đổi máy do kho hoàn tất');
ensureRule(WarrantyRules::targetsFor('RETURNED', 'ADMIN') === [], 'RETURNED là trạng thái cuối');
ensureRule(WarrantyRules::isDedicated('OUT_OF_WARRANTY', 'QUOTED') && !WarrantyRules::isDedicated('DIAGNOSING', 'IN_WARRANTY'), 'bước báo giá có endpoint riêng');
foreach (WarrantyRules::TRANSITIONS as $from => $targets) {
    ensureRule(in_array($from, WarrantyRules::STATUSES, true), "trạng thái nguồn {$from} hợp lệ");
    foreach (array_keys($targets) as $to) ensureRule(in_array($to, WarrantyRules::STATUSES, true), "trạng thái đích {$to} hợp lệ");
}
foreach (WarrantyRules::CLOSED_STATUSES as $closed) ensureRule(!isset(WarrantyRules::TRANSITIONS[$closed]), "{$closed} không còn bước tiếp");

// Báo giá: cộng theo xu bằng số nguyên, từ chối float và số tiền sai.
$quote = WarrantyRules::quoteTotal([['description' => 'Thay tụ khởi động', 'amount' => '350000'], ['description' => 'Công kỹ thuật', 'amount' => 150000], ['description' => 'Vật tư', 'amount' => '0.10'], ['description' => 'Vật tư 2', 'amount' => '0.20']]);
ensureRule($quote['total'] === '500000.30', '0.10 + 0.20 không lệch như float: ' . $quote['total']);
ensureRule($quote['lines'][0]['amount'] === '350000.00', 'dòng được chuẩn hóa 2 chữ số thập phân');
foreach ([[['description' => 'x', 'amount' => 1.5]], [['description' => 'x', 'amount' => '-5']], [['description' => 'x', 'amount' => '0']], [['description' => 'x', 'amount' => '1.234']], [['description' => '', 'amount' => '5']], [], 'abc'] as $index => $bad) {
    try { WarrantyRules::quoteTotal($bad); ensureRule(false, "báo giá sai #{$index} phải bị từ chối"); }
    catch (ApiException $error) { ensureRule($error->status === 422, "báo giá sai #{$index} trả 422"); }
}

// Mã phiếu.
for ($i = 0; $i < 20; $i++) {
    ensureRule(preg_match('/^BH-20261209-[A-HJKMNP-Z2-9]{6}$/D', WarrantyRules::newCode('BH', '2026-12-09')) === 1, 'mã BH-YYYYMMDD-XXXXXX');
}

echo "OK warranty rules: {$passed} assertions\n";
