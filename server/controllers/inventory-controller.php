<?php

require_once __DIR__ . '/../config/database.php';

/**
 * GET /api/inventory
 *
 * Hỗ trợ:
 * - Tìm kiếm theo tên sản phẩm, tên phân loại, SKU, mã sản phẩm.
 * - Lọc chính xác theo SKU.
 * - Lọc hàng sắp hết.
 * - Phân trang phía server.
 * - Hiển thị cả SKU đang hoạt động và ngừng hoạt động.
 */
function listInventory(): void
{
    try {
        $pdo = db();

        // Tham số tìm kiếm
        $keyword = trim($_GET['search'] ?? $_GET['keyword'] ?? '');
        $sku = trim($_GET['sku'] ?? '');
        $lowStock = ($_GET['low_stock'] ?? '') === '1';

        // Tham số phân trang
        $page = filter_var(
            $_GET['page'] ?? 1,
            FILTER_VALIDATE_INT
        );

        $pageSize = filter_var(
            $_GET['pageSize'] ?? 20,
            FILTER_VALIDATE_INT
        );

        if ($page === false || $page < 1) {
            http_response_code(400);
            echo json_encode([
                'success' => false,
                'message' => 'Trang phải là số nguyên lớn hơn hoặc bằng 1.'
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($pageSize === false || $pageSize < 1 || $pageSize > 100) {
            http_response_code(400);
            echo json_encode([
                'success' => false,
                'message' => 'Số dòng mỗi trang phải từ 1 đến 100.'
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        // Điều kiện lọc dùng chung cho COUNT và SELECT
        $where = "
            WHERE COALESCE(pv.is_deleted, 0) = 0
              AND COALESCE(p.is_deleted, 0) = 0
        ";

        $params = [];

        if ($sku !== '') {
            $where .= " AND pv.sku = :sku";
            $params['sku'] = $sku;
        }

        if ($keyword !== '') {
            $where .= "
                AND (
                    p.name LIKE :search_name
                    OR pv.variant_name LIKE :search_variant
                    OR pv.sku LIKE :search_sku
                    OR p.product_code LIKE :search_code
                )
            ";

            $searchValue = '%' . addcslashes($keyword, '\\%_') . '%';

            $params['search_name'] = $searchValue;
            $params['search_variant'] = $searchValue;
            $params['search_sku'] = $searchValue;
            $params['search_code'] = $searchValue;
        }

        if ($lowStock) {
            // SKU ngừng bán không được đưa vào cảnh báo nhập hàng.
            $where .= "
                AND pv.is_active = 1
                AND pv.stock_quantity <= pv.low_stock_threshold
            ";
        }
// Lọc SKU đã hết hàng.
if (($_GET['stock_status'] ?? '') === 'out_of_stock') {
    $where .= "
        AND pv.is_active = 1
        AND pv.stock_quantity = 0
    ";
}
        // Tổng số bản ghi sau khi lọc
        $countSql = "
            SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN pv.is_active = 1 THEN pv.stock_quantity * pv.price ELSE 0 END), 0) AS stock_value
            FROM product_variants pv
            INNER JOIN products p ON p.id = pv.product_id
            $where
        ";

        $countStmt = $pdo->prepare($countSql);
        $countStmt->execute($params);
        $totals = $countStmt->fetch(PDO::FETCH_ASSOC);

        $total = (int) $totals['total'];
        // Giá trị tồn của SKU đang bán theo giá niêm yết (DECIMAL chuỗi); chưa có giá vốn nên không phải giá trị kế toán.
        $stockValue = (string) $totals['stock_value'];

        // Tính phân trang
        $offset = ($page - 1) * $pageSize;
        $totalPages = (int) ceil($total / $pageSize);

        // Lấy dữ liệu của trang hiện tại
        $sql = "
            SELECT
                pv.id AS variant_id,
                pv.sku,
                pv.variant_name,
                pv.price,
                pv.stock_quantity,
                pv.low_stock_threshold,
                pv.is_active,

                CASE
                    WHEN pv.is_active = 0 THEN 'inactive'
                    WHEN pv.stock_quantity = 0 THEN 'out_of_stock'
                    WHEN pv.stock_quantity <= pv.low_stock_threshold
                        THEN 'low_stock'
                    ELSE 'in_stock'
                END AS stock_status,

                p.id AS product_id,
                p.product_code,
                p.name AS product_name,

                c.id AS category_id,
                c.name AS category_name,

                b.id AS brand_id,
                b.name AS brand_name

            FROM product_variants pv

            INNER JOIN products p
                ON p.id = pv.product_id

            LEFT JOIN categories c
                ON c.id = p.category_id

            LEFT JOIN brands b
                ON b.id = p.brand_id

            $where

            ORDER BY p.id ASC, pv.id ASC

            LIMIT :limit OFFSET :offset
        ";

        $stmt = $pdo->prepare($sql);

        foreach ($params as $key => $value) {
            $stmt->bindValue(':' . $key, $value);
        }

        $stmt->bindValue(':limit', $pageSize, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);

        $stmt->execute();

        $items = $stmt->fetchAll(PDO::FETCH_ASSOC);

        http_response_code(200);
      echo json_encode([
    'success' => true,
    'data' => [
        'items' => $items,
        'stockValue' => $stockValue,
        'pagination' => [
            'page' => $page,
            'pageSize' => $pageSize,
            'total' => $total,
            'totalPages' => $totalPages,
            'hasNextPage' => $page < $totalPages,
            'hasPreviousPage' => $page > 1
        ]
    ]
], JSON_UNESCAPED_UNICODE);

    } catch (Throwable $e) {
        error_log($e->getMessage());

        http_response_code(500);

        echo json_encode([
            'success' => false,
            'message' => 'Không thể lấy catalog tồn kho.'
        ], JSON_UNESCAPED_UNICODE);
    }
}