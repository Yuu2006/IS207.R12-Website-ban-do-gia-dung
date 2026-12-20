-- Seed 021: Bổ sung ảnh chính cho các sản phẩm chưa có ảnh trong product_images (idempotent).
-- 1) 5 danh mục trước đây chưa có ảnh (dung-cu-vat-cam, khay-ly-lam-da, may-massage-chan, to-chen-dia, vot-muoi):
--    gán 10 ảnh studio nền trắng đã lưu tại server/uploads/products/<32-hex>.jpg khớp kiểu dáng/chất liệu.
-- 2) Các sản phẩm còn thiếu ảnh (ví dụ 192 sản phẩm HC-SAMPLE-* thuộc 14 danh mục):
--    xoay vòng ảnh thật sẵn có của cùng danh mục, loại bỏ URL bị gán nhầm ở quat-dieu-hoa.

-- 1. Gán 10 ảnh studio cho 5 danh mục chưa có ảnh
INSERT INTO product_images (product_id, image_url, is_primary, sort_order, is_deleted)
SELECT
    p.id,
    CASE c.slug
        WHEN 'dung-cu-vat-cam' THEN
            CASE
                WHEN LOWER(p.name) REGEXP 'inox|thép|ép tay|kim loại' OR (p.id % 2 = 0)
                    THEN '/uploads/products/36a687cf5d827be07996d3fde34aaa38.jpg'
                ELSE '/uploads/products/065f8c33fd7ffc9c7c92f43c9ef2f474.jpg'
            END
        WHEN 'khay-ly-lam-da' THEN
            CASE
                WHEN LOWER(p.name) REGEXP '2 tầng|hộp|kèm muỗng|thùng' OR (p.id % 2 = 0)
                    THEN '/uploads/products/83f48d4df9149ec278214e3d810ad476.jpg'
                ELSE '/uploads/products/5be5fe5e0a3abb0f56b45a4dcf225ac1.jpg'
            END
        WHEN 'may-massage-chan' THEN
            CASE
                WHEN LOWER(p.name) REGEXP 'bắp chân|toàn diện|cao cấp|3d' OR (p.id % 2 = 0)
                    THEN '/uploads/products/774692b590d7be181b067e9a7b12ee6f.jpg'
                ELSE '/uploads/products/069d61c3abe329c63f063cd377189e68.jpg'
            END
        WHEN 'to-chen-dia' THEN
            CASE
                WHEN LOWER(p.name) REGEXP 'thủy tinh|cường lực|xương|cao cấp' OR (p.id % 2 = 0)
                    THEN '/uploads/products/cac4f07cfd96142668427504f2f68923.jpg'
                ELSE '/uploads/products/0647bb4c5c8f2ebef15a1a6f4da10df6.jpg'
            END
        WHEN 'vot-muoi' THEN
            CASE
                WHEN LOWER(p.name) REGEXP 'uv|bắt muỗi|2 trong 1|gập' OR (p.id % 2 = 0)
                    THEN '/uploads/products/784c10f848e0b2942a9dc4bf121d77e2.jpg'
                ELSE '/uploads/products/01f1d909ce8193ba66ff5ae745ee518c.jpg'
            END
    END AS image_url,
    1 AS is_primary,
    0 AS sort_order,
    0 AS is_deleted
FROM products p
JOIN categories c ON c.id = p.category_id
WHERE p.is_deleted = 0
  AND c.slug IN ('dung-cu-vat-cam', 'khay-ly-lam-da', 'may-massage-chan', 'to-chen-dia', 'vot-muoi')
  AND NOT EXISTS (
      SELECT 1
      FROM product_images pi
      WHERE pi.product_id = p.id AND pi.is_deleted = 0
  );

-- 2. Xoay vòng ảnh sẵn có cùng danh mục cho các sản phẩm còn thiếu (ví dụ bộ HC-SAMPLE-*)
INSERT INTO product_images (product_id, image_url, is_primary, sort_order, is_deleted)
WITH valid_cat_images AS (
    SELECT
        p.category_id,
        pi.image_url,
        ROW_NUMBER() OVER (PARTITION BY p.category_id ORDER BY MIN(pi.id)) AS img_rn
    FROM product_images pi
    JOIN products p ON p.id = pi.product_id
    JOIN categories c ON c.id = p.category_id
    WHERE pi.is_deleted = 0
      AND p.is_deleted = 0
      AND pi.image_url IS NOT NULL
      AND pi.image_url <> ''
      AND NOT (c.slug = 'quat-dieu-hoa' AND pi.image_url LIKE '%robot-lau-kinh-ecovacs-winbot-mini-2%')
    GROUP BY p.category_id, pi.image_url
),
cat_counts AS (
    SELECT category_id, COUNT(*) AS img_cnt
    FROM valid_cat_images
    GROUP BY category_id
),
missing_products AS (
    SELECT
        p.id AS product_id,
        p.category_id,
        ROW_NUMBER() OVER (PARTITION BY p.category_id ORDER BY p.id) AS prod_rn
    FROM products p
    WHERE p.is_deleted = 0
      AND NOT EXISTS (
          SELECT 1
          FROM product_images pi
          WHERE pi.product_id = p.id AND pi.is_deleted = 0
      )
)
SELECT
    m.product_id,
    v.image_url,
    1 AS is_primary,
    0 AS sort_order,
    0 AS is_deleted
FROM missing_products m
JOIN cat_counts cc ON cc.category_id = m.category_id
JOIN valid_cat_images v
  ON v.category_id = m.category_id
 AND v.img_rn = ((m.prod_rn - 1) % cc.img_cnt) + 1;
