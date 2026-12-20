-- Seed 019 — FIT-01: kích thước sản phẩm cần chỗ đặt và quy tắc cho loại chưa có. Cần seed 001 và 012_decision_tools.
-- Số đo là MÔ PHỎNG theo cỡ sản phẩm, không phải thông số của hãng. INSERT IGNORE: chỉ bổ sung chỗ còn thiếu, không ghi đè.

INSERT IGNORE INTO product_attributes (category_id, name, attribute_key, data_type, unit, is_required)
SELECT c.id, d.name, d.attribute_key, 'number', 'mm', 0
FROM categories c
JOIN (
    SELECT 'width_mm' AS attribute_key, 'Chiều rộng' AS name
    UNION ALL SELECT 'depth_mm', 'Chiều sâu'
    UNION ALL SELECT 'height_mm', 'Chiều cao'
) d
WHERE c.slug IN ('tu-lanh', 'may-giat', 'may-say-quan-ao', 'tu-mat', 'tu-dong', 'may-rua-chen', 'lo-vi-song', 'lo-nuong', 'tivi');

-- Máy lạnh đo dàn lạnh và không có quy tắc kích thước: vẫn chấm theo diện tích phòng.
INSERT IGNORE INTO product_attributes (category_id, name, attribute_key, data_type, unit, is_required)
SELECT c.id, d.name, d.attribute_key, 'number', 'mm', 0
FROM categories c
JOIN (
    SELECT 'indoor_width_mm' AS attribute_key, 'Rộng dàn lạnh' AS name
    UNION ALL SELECT 'depth_mm', 'Sâu dàn lạnh'
    UNION ALL SELECT 'height_mm', 'Cao dàn lạnh'
) d
WHERE c.slug = 'may-lanh';

-- Cỡ lấy từ tên sản phẩm, thiếu thì lấy thuộc tính dung tích/công suất. Khoảng cỡ là [lo, hi); w/h NULL = tivi tính theo inch.
INSERT IGNORE INTO product_attribute_values (product_id, attribute_id, value_number)
SELECT s.product_id, a.id,
    CASE a.attribute_key
        WHEN 'depth_mm' THEN b.d
        WHEN 'height_mm' THEN COALESCE(b.h, s.size * 13 + 30)
        ELSE COALESCE(b.w, s.size * 22 + 15)
    END + MOD(s.product_id, 3) * 10
FROM (
    SELECT p.id AS product_id, p.category_id, c.slug,
        COALESCE(
            CAST(REPLACE(REGEXP_SUBSTR(p.name, CASE
                WHEN c.slug IN ('tu-lanh', 'tu-mat', 'tu-dong', 'lo-vi-song', 'lo-nuong') THEN '[0-9]+([.,][0-9]+)?(?= ?l\\b)'
                WHEN c.slug IN ('may-giat', 'may-say-quan-ao') THEN '[0-9]+([.,][0-9]+)?(?= ?kg\\b)'
                WHEN c.slug = 'may-lanh' THEN '[0-9]+(?= ?btu\\b)'
                WHEN c.slug = 'may-rua-chen' THEN '[0-9]+(?= ?bộ)'
                ELSE '[0-9]+(?= ?inch\\b)'
            END), ',', '.') AS DECIMAL(10,2)),
            (SELECT MAX(v.value_number) FROM product_attribute_values v JOIN product_attributes pa ON pa.id = v.attribute_id
                WHERE v.product_id = p.id AND pa.attribute_key IN ('capacity_liters', 'capacity_kg', 'cooling_btu')),
            IF(c.slug = 'may-say-quan-ao', 0, NULL)
        ) AS size
    FROM products p
    JOIN categories c ON c.id = p.category_id
    WHERE p.is_deleted = 0
        AND c.slug IN ('tu-lanh', 'may-giat', 'may-lanh', 'may-say-quan-ao', 'tu-mat', 'tu-dong', 'may-rua-chen', 'lo-vi-song', 'lo-nuong', 'tivi')
) s
JOIN (
    SELECT 'tu-lanh' AS slug, 0 AS lo, 200 AS hi, 550 AS w, 580 AS d, 1300 AS h
    UNION ALL SELECT 'tu-lanh', 200, 300, 600, 650, 1600
    UNION ALL SELECT 'tu-lanh', 300, 400, 680, 700, 1720
    UNION ALL SELECT 'tu-lanh', 400, 500, 750, 720, 1780
    UNION ALL SELECT 'tu-lanh', 500, 100000, 900, 750, 1790
    UNION ALL SELECT 'may-giat', 0, 8.5, 540, 540, 920
    UNION ALL SELECT 'may-giat', 8.5, 10, 595, 600, 850
    UNION ALL SELECT 'may-giat', 10, 12, 600, 650, 1000
    UNION ALL SELECT 'may-giat', 12, 100000, 650, 700, 1050
    UNION ALL SELECT 'may-lanh', 0, 10001, 800, 220, 290
    UNION ALL SELECT 'may-lanh', 10001, 13001, 850, 230, 295
    UNION ALL SELECT 'may-lanh', 13001, 19001, 990, 250, 320
    UNION ALL SELECT 'may-lanh', 19001, 100000, 1100, 260, 330
    UNION ALL SELECT 'tivi', 0, 100000, NULL, 80, NULL
    UNION ALL SELECT 'may-say-quan-ao', 0, 100000, 600, 600, 850
    UNION ALL SELECT 'tu-mat', 0, 201, 500, 550, 1300
    UNION ALL SELECT 'tu-mat', 201, 100000, 600, 650, 1800
    UNION ALL SELECT 'tu-dong', 0, 151, 600, 600, 850
    UNION ALL SELECT 'tu-dong', 151, 301, 950, 650, 850
    UNION ALL SELECT 'tu-dong', 301, 100000, 1300, 700, 850
    UNION ALL SELECT 'may-rua-chen', 0, 9, 550, 500, 450
    UNION ALL SELECT 'may-rua-chen', 9, 100000, 600, 600, 845
    UNION ALL SELECT 'lo-vi-song', 0, 24, 460, 360, 260
    UNION ALL SELECT 'lo-vi-song', 24, 31, 510, 420, 300
    UNION ALL SELECT 'lo-vi-song', 31, 100000, 540, 460, 320
    UNION ALL SELECT 'lo-nuong', 0, 36, 500, 380, 300
    UNION ALL SELECT 'lo-nuong', 36, 61, 600, 500, 400
    UNION ALL SELECT 'lo-nuong', 61, 100000, 595, 550, 595
) b ON b.slug = s.slug AND s.size >= b.lo AND s.size < b.hi
JOIN product_attributes a ON a.category_id = s.category_id
    AND a.attribute_key IN (IF(s.slug = 'may-lanh', 'indoor_width_mm', 'width_mm'), 'depth_mm', 'height_mm');

-- Quy tắc kích thước cho loại chưa có (tủ lạnh, máy giặt giữ quy tắc của seed 010). margin = khoảng hở cần chừa.
INSERT IGNORE INTO fit_rules (category_id, rule_key, title, left_source, left_key, operator, right_source, right_key, right_value, margin_value, unit, severity, pass_message, fail_message, missing_message, updated_by)
SELECT c.id, CONCAT('fit_', x.dim), CONCAT(x.label, ' so với chỗ đặt'), 'PRODUCT_ATTRIBUTE', CONCAT(x.dim, '_mm'), 'LTE',
    'ROOM_FIELD', CONCAT('placement_', x.dim, '_mm'), NULL,
    CASE x.dim WHEN 'width' THEN m.w WHEN 'depth' THEN m.d ELSE m.h END, 'mm', 'BLOCK',
    CONCAT(x.label, ' vừa chỗ đặt.'),
    CONCAT(x.label, ' sản phẩm cộng khoảng hở vượt chỗ đặt.'),
    CONCAT('Thiếu ', LOWER(x.label), ' chỗ đặt hoặc của sản phẩm.'),
    u.id
FROM (
    SELECT 'may-say-quan-ao' AS slug, 20 AS w, 50 AS d, 10 AS h
    UNION ALL SELECT 'tu-mat', 50, 50, 20
    UNION ALL SELECT 'tu-dong', 50, 50, 20
    UNION ALL SELECT 'may-rua-chen', 5, 20, 5
    UNION ALL SELECT 'lo-vi-song', 100, 100, 100
    UNION ALL SELECT 'lo-nuong', 20, 50, 20
    UNION ALL SELECT 'tivi', 0, 0, 0
) m
JOIN categories c ON c.slug = m.slug
JOIN users u ON u.email = 'admin.homecare@gmail.com'
JOIN (
    SELECT 'width' AS dim, 'Chiều rộng' AS label
    UNION ALL SELECT 'depth', 'Chiều sâu'
    UNION ALL SELECT 'height', 'Chiều cao'
) x;
