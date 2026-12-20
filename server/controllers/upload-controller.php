<?php

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../middleware/role-middleware.php';

function uploadImage(): void
{
    if (!isset($_FILES['image'])) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'Vui lòng chọn file ảnh.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    $file = $_FILES['image'];

    // php.ini cho phép tới 6 MB (upload.ini) nên file 5-6 MB tới được đây với lỗi INI_SIZE; cùng thông báo với giới hạn 5 MB bên dưới.
    if (in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
        http_response_code(413);
        echo json_encode([
            'success' => false,
            'message' => 'Ảnh tối đa 5 MB.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    if ($file['error'] !== UPLOAD_ERR_OK) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'Upload ảnh thất bại.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    // Giới hạn dung lượng 5 MB
    if ($file['size'] <= 0) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'File ảnh rỗng.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    if ($file['size'] > 5 * 1024 * 1024) {
        http_response_code(413);
        echo json_encode([
            'success' => false,
            'message' => 'Ảnh tối đa 5 MB.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    // Chỉ cho phép các thư mục ảnh đã quy định
    $type = $_POST['type'] ?? '';
    $allowedTypes = [
        'products' => 'products',
        'banners' => 'banners',
        'brands' => 'brands',
        'avatars' => 'avatars',
        'reviews' => 'reviews',
        'checklists' => 'checklists',
        'returns' => 'returns',
        'repairs' => 'repairs',
        'rentals' => 'rentals',
    ];

    if (!isset($allowedTypes[$type])) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'Loại ảnh không hợp lệ.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    // Xác minh MIME thực tế, không tin tên file client gửi
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($file['tmp_name']);

    $allowedMimes = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp'
    ];

    if (!isset($allowedMimes[$mime])) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    // Xác minh file thực sự giải mã được thành ảnh
    $imageInfo = @getimagesize($file['tmp_name']);

    if ($imageInfo === false || $imageInfo['mime'] !== $mime) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'File ảnh không hợp lệ hoặc bị hỏng.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    // Giới hạn kích thước ảnh để giảm nguy cơ ảnh quá lớn
    if (
        $imageInfo[0] < 1 ||
        $imageInfo[1] < 1 ||
        $imageInfo[0] > 6000 ||
        $imageInfo[1] > 6000
    ) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'Kích thước ảnh không hợp lệ hoặc vượt giới hạn 6000x6000.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    $folder = $allowedTypes[$type];
    $uploadDir = __DIR__ . '/../uploads/' . $folder;

    if (
        !is_dir($uploadDir) &&
        !mkdir($uploadDir, 0755, true) &&
        !is_dir($uploadDir)
    ) {
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Không thể tạo thư mục lưu ảnh.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    // Tên file ngẫu nhiên do server sinh
    $filename = bin2hex(random_bytes(16)) . '.' . $allowedMimes[$mime];
    $destination = $uploadDir . '/' . $filename;

    if (!move_uploaded_file($file['tmp_name'], $destination)) {
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Không thể lưu ảnh.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    http_response_code(201);
    echo json_encode([
        'success' => true,
        'message' => 'Upload ảnh thành công.',
        'data' => [
            'type' => $type,
            'filename' => $filename,
            'image_url' => '/uploads/' . $folder . '/' . $filename,
            'mime_type' => $mime,
            'size' => $file['size'],
            'width' => $imageInfo[0],
            'height' => $imageInfo[1]
        ]
    ], JSON_UNESCAPED_UNICODE);
}

// Upload video minh chứng đánh giá sản phẩm (MP4, WebM, MOV; tối đa 20 MB) vào thư mục uploads/reviews.
function uploadReviewVideo(): void
{
    if (!isset($_FILES['video'])) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'Vui lòng chọn file video.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    $file = $_FILES['video'];

    if (in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
        http_response_code(413);
        echo json_encode([
            'success' => false,
            'message' => 'Video tối đa 20 MB.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    if ($file['error'] !== UPLOAD_ERR_OK) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'Upload video thất bại.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    if ($file['size'] <= 0) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'File video rỗng.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    if ($file['size'] > 20 * 1024 * 1024) {
        http_response_code(413);
        echo json_encode([
            'success' => false,
            'message' => 'Video tối đa 20 MB.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    $type = $_POST['type'] ?? 'reviews';
    if ($type !== 'reviews') {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'Loại video không hợp lệ.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($file['tmp_name']);

    $allowedMimes = [
        'video/mp4' => 'mp4',
        'video/webm' => 'webm',
        'video/quicktime' => 'mov',
    ];

    if (!isset($allowedMimes[$mime])) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'Chỉ chấp nhận video MP4, WebM hoặc MOV.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    $uploadDir = __DIR__ . '/../uploads/reviews';
    if (
        !is_dir($uploadDir) &&
        !mkdir($uploadDir, 0755, true) &&
        !is_dir($uploadDir)
    ) {
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Không thể tạo thư mục lưu video.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    $filename = bin2hex(random_bytes(16)) . '.' . $allowedMimes[$mime];
    $destination = $uploadDir . '/' . $filename;

    if (!move_uploaded_file($file['tmp_name'], $destination)) {
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Không thể lưu video.'
        ], JSON_UNESCAPED_UNICODE);
        return;
    }

    http_response_code(201);
    echo json_encode([
        'success' => true,
        'message' => 'Upload video thành công.',
        'data' => [
            'type' => 'reviews',
            'filename' => $filename,
            'media_url' => '/uploads/reviews/' . $filename,
            'mime_type' => $mime,
            'size' => $file['size'],
        ]
    ], JSON_UNESCAPED_UNICODE);
}
