-- Seed 016 — Bật cho thuê ngắn hạn cho tối đa 3 SKU mỗi loại đồ dùng ngắn hạn (RENT-UI-02).
-- Chạy sau migration 027_rental_system.sql và các seed 001, 003, 004, 012, 015. Chạy lại an toàn (idempotent).
--
-- Danh sách 13 danh mục được bật (categories.slug, không gồm đồ vệ sinh cá nhân / chăm sóc da):
--   tu-lanh, may-giat, may-lanh, tu-dong, tivi, loa-dan-am-thanh, micro,
--   may-hut-bui, robot-hut-bui, may-loc-khong-khi, quat-dieu-hoa, may-hut-am, ghe-massage
--
-- Luật chọn cố định (tối đa 3 SKU được bật bởi seed 016 cho mỗi danh mục):
--   - Danh mục, sản phẩm và SKU đang bán (is_active = 1, is_deleted = 0).
--   - Chưa có dòng cấu hình trong rental_configs.
--   - Tồn kho bán hiện tại stock_quantity >= 3 để sau khi chuyển 2 đơn vị sang kho thuê vẫn còn >= 1 để bán (vừa bán vừa cho thuê).
--   - Ưu tiên stock_quantity giảm dần, sau đó sku tăng dần.
--   - Kiểm tra hạn mức mỗi danh mục theo số phiếu SEED-016-RENTAL-POOL-* đã tồn tại của danh mục đó:
--     nếu danh mục đã đủ 3 SKU của seed 016 thì chạy lại lần 2 không chọn thêm SKU mới và không trừ thêm tồn.
--
-- Giả định công thức tính giá thuê từ giá bán thường (product_variants.price, VND):
--   - daily_price      = GREATEST(20000, ROUND(price * 0.01, -4))       -- tối thiểu 20.000 ₫, làm tròn 10.000 ₫ của 1% giá bán
--   - monthly_price    = daily_price * 20                               -- thuê tháng = 20 ngày thuê lẻ
--   - deposit_amount   = ROUND(price * 0.40, -5)                        -- cọc = làm tròn 100.000 ₫ của 40% giá bán
--   - late_fee_per_day = ROUND(daily_price * 1.30, -4)                  -- phí trễ/ngày = 1,3 × giá/ngày (làm tròn 10.000 ₫)
--   - min_days = 2, max_days = 60, số lượng chuyển sang kho thuê = 2 máy / SKU.

-- Bước 1: Ghi nhận phiếu chuyển 2 đơn vị từ kho bán sang kho thuê (RENTAL_POOL_IN) cho các slot còn thiếu (tối đa 3 SKU / danh mục).
INSERT IGNORE INTO inventory_movements (
    variant_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, note, performed_by
)
SELECT
    picked.variant_id,
    'RENTAL_POOL_IN',
    -2,
    picked.stock_quantity,
    picked.stock_quantity - 2,
    CONCAT('SEED-016-RENTAL-POOL-', picked.sku),
    'Chuyển 2 đơn vị sang kho cho thuê ngắn hạn (seed 016)',
    u.id
FROM (
    SELECT
        v.id AS variant_id,
        v.sku,
        v.stock_quantity,
        COALESCE(seeded.seeded_count, 0) AS already_seeded,
        ROW_NUMBER() OVER (
            PARTITION BY c.id
            ORDER BY v.stock_quantity DESC, v.sku ASC
        ) AS rn
    FROM product_variants v
    JOIN products p ON p.id = v.product_id
    JOIN categories c ON c.id = p.category_id
    LEFT JOIN (
        SELECT p2.category_id, COUNT(DISTINCT m2.variant_id) AS seeded_count
        FROM inventory_movements m2
        JOIN product_variants v2 ON v2.id = m2.variant_id
        JOIN products p2 ON p2.id = v2.product_id
        WHERE m2.reference_code LIKE 'SEED-016-RENTAL-POOL-%'
        GROUP BY p2.category_id
    ) seeded ON seeded.category_id = c.id
    WHERE c.slug IN (
        'tu-lanh', 'may-giat', 'may-lanh', 'tu-dong', 'tivi',
        'loa-dan-am-thanh', 'micro', 'may-hut-bui', 'robot-hut-bui',
        'may-loc-khong-khi', 'quat-dieu-hoa', 'may-hut-am', 'ghe-massage'
    )
      AND c.is_active = 1 AND COALESCE(c.is_deleted, 0) = 0
      AND p.is_active = 1 AND COALESCE(p.is_deleted, 0) = 0
      AND v.is_active = 1 AND COALESCE(v.is_deleted, 0) = 0
      AND v.stock_quantity >= 3
      AND NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id)
      AND NOT EXISTS (
          SELECT 1 FROM inventory_movements m
          WHERE m.variant_id = v.id
            AND m.reference_code = CONCAT('SEED-016-RENTAL-POOL-', v.sku)
      )
) picked
JOIN users u ON u.email = 'admin.homecare@gmail.com'
WHERE picked.already_seeded + picked.rn <= 3;

-- Bước 2: Trừ đúng 2 đơn vị khỏi tồn kho bán cho các SKU vừa được ghi phiếu ở Bước 1 (chưa có rental_configs).
UPDATE product_variants v
JOIN inventory_movements m
  ON m.variant_id = v.id
 AND m.reference_code = CONCAT('SEED-016-RENTAL-POOL-', v.sku)
SET v.stock_quantity = m.quantity_after
WHERE v.stock_quantity = m.quantity_before
  AND NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id);

-- Bước 3: Tạo cấu hình cho thuê (2 máy trong kho thuê, công thức giá theo giá bán thường).
INSERT INTO rental_configs (
    variant_id, is_enabled, daily_price, monthly_price, deposit_amount, late_fee_per_day,
    min_days, max_days, rental_pool_quantity, rental_on_hand_quantity, updated_by
)
SELECT
    calc.variant_id,
    1,
    calc.daily_price,
    calc.daily_price * 20,
    calc.deposit_amount,
    ROUND(calc.daily_price * 1.30, -4),
    2,
    60,
    2,
    2,
    calc.admin_id
FROM (
    SELECT
        v.id AS variant_id,
        GREATEST(20000, ROUND(v.price * 0.01, -4)) AS daily_price,
        ROUND(v.price * 0.40, -5) AS deposit_amount,
        u.id AS admin_id
    FROM product_variants v
    JOIN inventory_movements m
      ON m.variant_id = v.id
     AND m.reference_code = CONCAT('SEED-016-RENTAL-POOL-', v.sku)
    JOIN users u ON u.email = 'admin.homecare@gmail.com'
    WHERE NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id)
) calc;
