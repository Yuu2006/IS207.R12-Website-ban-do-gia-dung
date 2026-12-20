<?php
declare(strict_types=1);
// php server/tests/api-allowed-methods.test.php — không cần MySQL.
// Mọi đường dẫn /api/* khai báo trong server/routes/*.php phải có trong bảng 405/Allow (routes/api-allowed-methods.php);
// thiếu thì request sai phương thức trả 404 thay vì 405. Phương thức đúng được kiểm qua HTTP ở scripts/http-method-api.test.mjs.
require_once __DIR__ . '/../routes/api-allowed-methods.php';

$failures = [];
$checked = 0;

// Biến regex route thành các đường dẫn mẫu: nhóm số → 1, nhóm lựa chọn → từng nhánh, nhóm tùy chọn → có/không.
function samplePaths(string $pattern): array
{
    $pattern = preg_replace('/^#\^|\$#D?$/', '', $pattern);
    $pattern = str_replace(['(\d+)', '(\d{1,19})', '([1-9][0-9]{0,18})', '([1-9][0-9]{0,19})'], '1', $pattern);
    $pattern = str_replace('([a-zA-Z0-9-]{1,180})', 'may-giat', $pattern);
    $paths = [$pattern];
    while (true) {
        $next = [];
        $expanded = false;
        foreach ($paths as $path) {
            if (preg_match('#\(\?:([^()]*)\(([^()]*)\)\)\?#', $path, $match, PREG_OFFSET_CAPTURE)) {
                [$whole, $offset] = $match[0];
                $next[] = substr_replace($path, '', $offset, strlen($whole));
                foreach (explode('|', $match[2][0]) as $choice) $next[] = substr_replace($path, $match[1][0] . $choice, $offset, strlen($whole));
                $expanded = true;
            } elseif (preg_match('#\(([^()]*)\)#', $path, $match, PREG_OFFSET_CAPTURE)) {
                [$whole, $offset] = $match[0];
                foreach (explode('|', $match[1][0]) as $choice) $next[] = substr_replace($path, $choice, $offset, strlen($whole));
                $expanded = true;
            } else {
                $next[] = $path;
            }
        }
        $paths = $next;
        if (!$expanded) return $paths;
    }
}

foreach (glob(__DIR__ . '/../routes/*-routes.php') as $file) {
    $source = (string) file_get_contents($file);
    preg_match_all("~'(#\\^/api/[^']+)'|'(/api/[^'#]*[^/'])'~", $source, $matches, PREG_SET_ORDER);
    foreach ($matches as $match) {
        $paths = isset($match[2]) && $match[2] !== '' ? [$match[2]] : samplePaths($match[1]);
        foreach ($paths as $path) {
            $checked++;
            if (preg_match('/[\\\\()\[\]{}?*+|^$]/', $path)) $failures[] = basename($file) . ": không dựng được đường dẫn mẫu từ {$match[0]}";
            elseif (apiAllowedMethods($path) === null) $failures[] = basename($file) . ": {$path} chưa có trong routes/api-allowed-methods.php";
        }
    }
}

if ($checked < 60) $failures[] = "Chỉ đọc được {$checked} đường dẫn /api, quá ít — regex đọc route có thể đã hỏng.";
foreach (['/api/products/abc', '/api/unknown', '/api/products/1/unknown'] as $path) {
    if (apiAllowedMethods($path) !== null) $failures[] = "{$path} không có thật nhưng bảng vẫn khớp";
}
if (apiAllowedMethods('/api/products/1') !== 'GET, PUT, DELETE') $failures[] = 'Sai phương thức của /api/products/{id}';

if ($failures) {
    fwrite(STDERR, "FAIL:\n- " . implode("\n- ", $failures) . "\n");
    exit(1);
}
echo "PASS: {$checked} đường dẫn /api đều có trong bảng 405/Allow.\n";
