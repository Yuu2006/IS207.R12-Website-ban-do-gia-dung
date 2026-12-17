<?php
declare(strict_types=1);

// STT 28: bộ tách câu SQL của server/db/setup.php và việc mọi file trong danh sách đều tách được. Không cần DB.
require_once __DIR__ . '/../db/setup.php';

$passed = 0;
function ensureSetup(bool $condition, string $message): void
{
    global $passed;
    if (!$condition) { fwrite(STDERR, "FAIL: {$message}\n"); exit(1); }
    $passed++;
}

$sql = "-- comment; not a statement\nINSERT INTO t (a, b) VALUES ('x; y', \"it''s\");\n/* block ; comment */ UPDATE t SET a = 'O''Brien;' WHERE id = 1;\n# hash comment ;\nSELECT `odd;name` FROM t;\nSELECT 'back\\'slash;'";
$parts = setupSplitSql($sql);
ensureSetup(count($parts) === 4, 'four statements, semicolons in strings/comments/backticks ignored: ' . json_encode($parts));
ensureSetup(str_contains($parts[0], "'x; y'") && str_contains($parts[1], "'O''Brien;'") && str_contains($parts[2], '`odd;name`') && str_contains($parts[3], "back\\'slash;"), 'statement text kept intact');
ensureSetup(setupSplitSql("SELECT 1;;\n  ;") === ['SELECT 1'], 'empty statements dropped');
ensureSetup(count(setupSplitSql("SELECT 1 -- trailing; comment\n; SELECT 2")) === 2, 'trailing line comment does not end a statement');

$names = array_column(setupMigrations(), 'name');
ensureSetup(count($names) === count(array_unique($names)), 'migration names are unique');
$files = array_map('basename', glob(__DIR__ . '/../db/migrations/*.sql'));
ensureSetup(array_diff(array_map(static fn (string $file): string => substr($file, 0, -4), $files), $names) === [], 'every migration file is listed in setup.php: ' . json_encode(array_diff(array_map(static fn (string $file): string => substr($file, 0, -4), $files), $names)));
foreach (setupMigrations() as $item) {
    $path = setupPath($item, 'migration');
    ensureSetup(is_file($path), "file exists: {$item['name']}");
    ensureSetup(setupSplitSql((string) file_get_contents($path)) !== [], "parses: {$item['name']}");
}

// Seed 008: trạng thái sổ thanh toán phải khớp orders.payment_status (payment-service so hai giá trị này, lệch là 409 PAYMENT_CONFLICT).
$seed = (string) file_get_contents(__DIR__ . '/../db/seeds/008_orders_payments.sql');
preg_match_all("/INSERT IGNORE INTO orders .*?SELECT '(HC\\d+)'.*?'(COD|VNPAY|BANK_TRANSFER)', '(\\w+)', '\\w+'/", $seed, $orderRows, PREG_SET_ORDER);
$orderStatus = [];
foreach ($orderRows as $row) $orderStatus[$row[1]] = [$row[2], $row[3]];
preg_match_all("/'PAY-(HC\\d+)', (?:NULL|'\\w+'), '(\\w+)', \\d+, '(\\w+)'/", $seed, $paymentRows, PREG_SET_ORDER);
ensureSetup(count($paymentRows) > 40, 'seed 008 payments parsed');
foreach ($paymentRows as $row) {
    ensureSetup(($orderStatus[$row[1]] ?? null) === [$row[2], $row[3]], "seed 008 payment {$row[1]} matches order method/payment_status: " . json_encode([$row, $orderStatus[$row[1]] ?? null]));
}

// Patch 001: phải đổi đúng các tài khoản demo mà seed tạo (<tên>.homecare@gmail.com) và không thêm tài khoản nào khác.
$seedEmails = [];
foreach (glob(__DIR__ . '/../db/seeds/*.sql') as $file) {
    preg_match_all('/([a-z]+(?:\.[a-z]+)?)\.homecare@gmail\.com/', (string) file_get_contents($file), $m);
    foreach ($m[1] as $local) $seedEmails[$local] = true;
}
$patch = (string) file_get_contents(__DIR__ . '/../db/patches/001_demo_emails_gmail.sql');
preg_match_all("/'([a-z.]+)@example\.test'/", $patch, $patchRows);
$patchEmails = array_flip($patchRows[1]);
ksort($seedEmails);
ksort($patchEmails);
ensureSetup(count($seedEmails) === 12, 'seeds create 12 demo accounts: ' . implode(',', array_keys($seedEmails)));
ensureSetup(array_keys($seedEmails) === array_keys($patchEmails), 'patch 001 renames exactly the demo accounts: ' . json_encode([array_keys($seedEmails), array_keys($patchEmails)]));

echo "PASS: {$passed} db setup checks.\n";
