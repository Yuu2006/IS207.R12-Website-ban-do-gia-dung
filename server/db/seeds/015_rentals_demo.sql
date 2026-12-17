-- Seed 015 — Demo RENT-01..07: 3 SKU cho thuê (máy lạnh, tủ lạnh, máy giặt) + 2 đơn thuê mẫu.
-- Chạy sau migration 027_rental_system.sql và các seed 001, 003..008. Chạy lại an toàn (idempotent).

-- 1) SKU 1: ML-005-01 (Máy lạnh Nordik Inverter 2HP) — 3 đơn vị, 150.000 ₫/ngày, 3.000.000 ₫/tháng, cọc 5.000.000 ₫, 3..90 ngày, trễ 200.000 ₫/ngày
INSERT IGNORE INTO inventory_movements (variant_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, note, performed_by)
SELECT v.id, 'RENTAL_POOL_IN', -3, v.stock_quantity, v.stock_quantity - 3, 'SEED-RENTAL-POOL-ML-005-01', 'Chuyển 3 đơn vị sang kho cho thuê demo', u.id
FROM product_variants v
JOIN users u ON u.email = 'admin.homecare@gmail.com'
WHERE v.sku = 'ML-005-01' AND v.stock_quantity >= 3
  AND NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id);

UPDATE product_variants v
JOIN inventory_movements m ON m.variant_id = v.id AND m.reference_code = 'SEED-RENTAL-POOL-ML-005-01'
SET v.stock_quantity = m.quantity_after
WHERE v.sku = 'ML-005-01'
  AND NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id);

INSERT INTO rental_configs (variant_id, is_enabled, daily_price, monthly_price, deposit_amount, late_fee_per_day, min_days, max_days, rental_pool_quantity, rental_on_hand_quantity, updated_by)
SELECT v.id, 1, 150000.00, 3000000.00, 5000000.00, 200000.00, 3, 90, 3, 3, u.id
FROM product_variants v
JOIN users u ON u.email = 'admin.homecare@gmail.com'
WHERE v.sku = 'ML-005-01'
  AND EXISTS (SELECT 1 FROM inventory_movements m WHERE m.variant_id = v.id AND m.reference_code = 'SEED-RENTAL-POOL-ML-005-01')
  AND NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id);

-- 2) SKU 2: TL-002-01 (Tủ lạnh Kazen Inverter 600L) — 4 đơn vị, 120.000 ₫/ngày, 2.600.000 ₫/tháng, cọc 4.000.000 ₫, 2..60 ngày, trễ 150.000 ₫/ngày
INSERT IGNORE INTO inventory_movements (variant_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, note, performed_by)
SELECT v.id, 'RENTAL_POOL_IN', -4, v.stock_quantity, v.stock_quantity - 4, 'SEED-RENTAL-POOL-TL-002-01', 'Chuyển 4 đơn vị sang kho cho thuê demo', u.id
FROM product_variants v
JOIN users u ON u.email = 'admin.homecare@gmail.com'
WHERE v.sku = 'TL-002-01' AND v.stock_quantity >= 4
  AND NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id);

UPDATE product_variants v
JOIN inventory_movements m ON m.variant_id = v.id AND m.reference_code = 'SEED-RENTAL-POOL-TL-002-01'
SET v.stock_quantity = m.quantity_after
WHERE v.sku = 'TL-002-01'
  AND NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id);

INSERT INTO rental_configs (variant_id, is_enabled, daily_price, monthly_price, deposit_amount, late_fee_per_day, min_days, max_days, rental_pool_quantity, rental_on_hand_quantity, updated_by)
SELECT v.id, 1, 120000.00, 2600000.00, 4000000.00, 150000.00, 2, 60, 4, 4, u.id
FROM product_variants v
JOIN users u ON u.email = 'admin.homecare@gmail.com'
WHERE v.sku = 'TL-002-01'
  AND EXISTS (SELECT 1 FROM inventory_movements m WHERE m.variant_id = v.id AND m.reference_code = 'SEED-RENTAL-POOL-TL-002-01')
  AND NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id);

-- 3) SKU 3: MG-002-01 (Máy giặt Kazen cửa trên 10.5kg) — 3 đơn vị, 90.000 ₫/ngày, 1.900.000 ₫/tháng, cọc 3.000.000 ₫, 2..60 ngày, trễ 120.000 ₫/ngày
INSERT IGNORE INTO inventory_movements (variant_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, note, performed_by)
SELECT v.id, 'RENTAL_POOL_IN', -3, v.stock_quantity, v.stock_quantity - 3, 'SEED-RENTAL-POOL-MG-002-01', 'Chuyển 3 đơn vị sang kho cho thuê demo', u.id
FROM product_variants v
JOIN users u ON u.email = 'admin.homecare@gmail.com'
WHERE v.sku = 'MG-002-01' AND v.stock_quantity >= 3
  AND NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id);

UPDATE product_variants v
JOIN inventory_movements m ON m.variant_id = v.id AND m.reference_code = 'SEED-RENTAL-POOL-MG-002-01'
SET v.stock_quantity = m.quantity_after
WHERE v.sku = 'MG-002-01'
  AND NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id);

INSERT INTO rental_configs (variant_id, is_enabled, daily_price, monthly_price, deposit_amount, late_fee_per_day, min_days, max_days, rental_pool_quantity, rental_on_hand_quantity, updated_by)
SELECT v.id, 1, 90000.00, 1900000.00, 3000000.00, 120000.00, 2, 60, 3, 3, u.id
FROM product_variants v
JOIN users u ON u.email = 'admin.homecare@gmail.com'
WHERE v.sku = 'MG-002-01'
  AND EXISTS (SELECT 1 FROM inventory_movements m WHERE m.variant_id = v.id AND m.reference_code = 'SEED-RENTAL-POOL-MG-002-01')
  AND NOT EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id);

-- Đơn thuê mẫu 1: RNT2026120001 · DELIVERED · COD/DEPOSIT_HELD (TL-002-01, đang thuê 7 ngày: hôm qua - 1 -> +4 ngày)
INSERT INTO rental_orders (
    rental_code, customer_id, variant_id, product_id_snapshot, product_name_snapshot, sku_snapshot, variant_name_snapshot, image_url_snapshot,
    quantity, start_date, end_date, rental_days, daily_price_snapshot, monthly_price_snapshot, unit_deposit_snapshot, late_fee_per_day_snapshot,
    min_days_snapshot, max_days_snapshot, unit_rental_fee, rental_subtotal, deposit_total, shipping_fee, total_amount,
    recipient_name, recipient_phone, shipping_address, customer_note, terms_accepted_at,
    payment_method, payment_status, rental_status,
    confirmed_by, confirmed_at, delivered_by, delivered_at, handover_note, version, placed_at
)
SELECT
    'RNT2026120001', c.id, v.id, p.id, p.name, v.sku, v.variant_name,
    (SELECT i.image_url FROM product_images i WHERE i.product_id = p.id AND i.is_deleted = 0 ORDER BY i.is_primary DESC, i.sort_order, i.id LIMIT 1),
    1,
    DATE_SUB(DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+07:00')), INTERVAL 2 DAY),
    DATE_ADD(DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+07:00')), INTERVAL 4 DAY),
    7, 120000.00, 2600000.00, 4000000.00, 150000.00, 2, 60,
    840000.00, 840000.00, 4000000.00, 0.00, 4840000.00,
    'Nguyễn Minh', '0901234567', '12 Nguyễn Văn Linh, Phường Tân Thuận Tây, Quận 7, TP. Hồ Chí Minh',
    'Giao buổi sáng, chung cư có thang hàng.',
    UTC_TIMESTAMP() - INTERVAL 3 DAY,
    'COD', 'DEPOSIT_HELD', 'DELIVERED',
    (SELECT id FROM users WHERE email = 'sales.homecare@gmail.com'), UTC_TIMESTAMP() - INTERVAL 68 HOUR,
    (SELECT id FROM users WHERE email = 'warehouse.homecare@gmail.com'), UTC_TIMESTAMP() - INTERVAL 48 HOUR,
    'Tủ hoạt động tốt, đầy đủ khay kính, không trầy xước.',
    3, UTC_TIMESTAMP() - INTERVAL 72 HOUR
FROM users c
JOIN product_variants v ON v.sku = 'TL-002-01'
JOIN products p ON p.id = v.product_id
WHERE c.email = 'customer.homecare@gmail.com'
  AND EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id)
  AND NOT EXISTS (SELECT 1 FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120001');

UPDATE rental_configs rc
JOIN rental_orders ro ON ro.variant_id = rc.variant_id AND ro.rental_code = 'RNT2026120001'
SET rc.rental_on_hand_quantity = rc.rental_pool_quantity - 1
WHERE NOT EXISTS (SELECT 1 FROM inventory_movements m WHERE m.reference_code = 'SEED-RNT2026120001-OUT');

INSERT IGNORE INTO inventory_movements (variant_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, note, performed_by)
SELECT ro.variant_id, 'RENTAL_OUT', -1, 4, 3, 'SEED-RNT2026120001-OUT', 'Xuất kho thuê đơn #RNT2026120001', ro.delivered_by
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120001';

INSERT IGNORE INTO rental_order_items (rental_order_id, variant_id, unit_number, serial_code, handover_condition)
SELECT ro.id, ro.variant_id, 1, 'SN-TL002-DEMO01', 'Hoạt động tốt, đủ phụ kiện'
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120001';

INSERT INTO rental_status_history (rental_order_id, from_status, to_status, actor_id, actor_role, note, created_at)
SELECT ro.id, NULL, 'PENDING_CONFIRM', ro.customer_id, 'CUSTOMER', 'Khách tạo đơn thuê COD', UTC_TIMESTAMP() - INTERVAL 72 HOUR
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120001'
  AND NOT EXISTS (SELECT 1 FROM rental_status_history h WHERE h.rental_order_id = ro.id AND h.to_status = 'PENDING_CONFIRM');

INSERT INTO rental_status_history (rental_order_id, from_status, to_status, actor_id, actor_role, note, created_at)
SELECT ro.id, 'PENDING_CONFIRM', 'CONFIRMED', ro.confirmed_by, 'SALES', 'Đã gọi xác nhận lịch giao', UTC_TIMESTAMP() - INTERVAL 68 HOUR
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120001'
  AND NOT EXISTS (SELECT 1 FROM rental_status_history h WHERE h.rental_order_id = ro.id AND h.to_status = 'CONFIRMED');

INSERT INTO rental_status_history (rental_order_id, from_status, to_status, actor_id, actor_role, note, created_at)
SELECT ro.id, 'CONFIRMED', 'DELIVERED', ro.delivered_by, 'WAREHOUSE', 'Đã bàn giao và thu đủ COD + tiền cọc', UTC_TIMESTAMP() - INTERVAL 48 HOUR
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120001'
  AND NOT EXISTS (SELECT 1 FROM rental_status_history h WHERE h.rental_order_id = ro.id AND h.to_status = 'DELIVERED');

INSERT IGNORE INTO payments (rental_order_id, payment_purpose, payment_code, payment_method, amount, status, paid_at)
SELECT ro.id, 'INITIAL', 'COD-RNT2026120001', 'COD', 4840000.00, 'PAID', UTC_TIMESTAMP() - INTERVAL 48 HOUR
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120001';

-- Đơn thuê mẫu 2: RNT2026120002 · CLOSED · COD/DEPOSIT_REFUNDED (MG-002-01, đã thu hồi, kiểm tra OK, hoàn cọc 3.000.000 ₫)
INSERT INTO rental_orders (
    rental_code, customer_id, variant_id, product_id_snapshot, product_name_snapshot, sku_snapshot, variant_name_snapshot, image_url_snapshot,
    quantity, start_date, end_date, rental_days, daily_price_snapshot, monthly_price_snapshot, unit_deposit_snapshot, late_fee_per_day_snapshot,
    min_days_snapshot, max_days_snapshot, unit_rental_fee, rental_subtotal, deposit_total, shipping_fee, total_amount,
    late_days, late_fee_amount, damage_fee_amount, deposit_refund_amount, amount_owed,
    recipient_name, recipient_phone, shipping_address, customer_note, terms_accepted_at,
    payment_method, payment_status, rental_status,
    confirmed_by, confirmed_at, delivered_by, delivered_at, handover_note,
    returned_by, returned_at, returned_date, return_note,
    deposit_refunded_by, deposit_refunded_at, closed_at, version, placed_at
)
SELECT
    'RNT2026120002', c.id, v.id, p.id, p.name, v.sku, v.variant_name,
    (SELECT i.image_url FROM product_images i WHERE i.product_id = p.id AND i.is_deleted = 0 ORDER BY i.is_primary DESC, i.sort_order, i.id LIMIT 1),
    1,
    DATE_SUB(DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+07:00')), INTERVAL 12 DAY),
    DATE_SUB(DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+07:00')), INTERVAL 8 DAY),
    5, 90000.00, 1900000.00, 3000000.00, 120000.00, 2, 60,
    450000.00, 450000.00, 3000000.00, 30000.00, 3480000.00,
    0, 0.00, 0.00, 3000000.00, 0.00,
    'Nguyễn Minh', '0901234567', '12 Nguyễn Văn Linh, Phường Tân Thuận Tây, Quận 7, TP. Hồ Chí Minh',
    'Thuê ngắn hạn khi máy nhà bảo dưỡng.',
    UTC_TIMESTAMP() - INTERVAL 13 DAY,
    'COD', 'DEPOSIT_REFUNDED', 'CLOSED',
    (SELECT id FROM users WHERE email = 'sales.homecare@gmail.com'), UTC_TIMESTAMP() - INTERVAL 13 DAY,
    (SELECT id FROM users WHERE email = 'warehouse.homecare@gmail.com'), UTC_TIMESTAMP() - INTERVAL 12 DAY,
    'Máy giặt mới, đủ ống cấp xả.',
    (SELECT id FROM users WHERE email = 'warehouse.homecare@gmail.com'), UTC_TIMESTAMP() - INTERVAL 8 DAY,
    DATE_SUB(DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+07:00')), INTERVAL 8 DAY),
    'Đã thu hồi đúng hạn.',
    (SELECT id FROM users WHERE email = 'sales.homecare@gmail.com'), UTC_TIMESTAMP() - INTERVAL 8 DAY,
    UTC_TIMESTAMP() - INTERVAL 8 DAY, 6, UTC_TIMESTAMP() - INTERVAL 13 DAY
FROM users c
JOIN product_variants v ON v.sku = 'MG-002-01'
JOIN products p ON p.id = v.product_id
WHERE c.email = 'customer.homecare@gmail.com'
  AND EXISTS (SELECT 1 FROM rental_configs rc WHERE rc.variant_id = v.id)
  AND NOT EXISTS (SELECT 1 FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002');

INSERT IGNORE INTO inventory_movements (variant_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, note, performed_by)
SELECT ro.variant_id, 'RENTAL_OUT', -1, 3, 2, 'SEED-RNT2026120002-OUT', 'Xuất kho thuê đơn #RNT2026120002', ro.delivered_by
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002';

INSERT IGNORE INTO inventory_movements (variant_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, note, performed_by)
SELECT ro.variant_id, 'RENTAL_RETURN', 1, 2, 3, 'SEED-RNT2026120002-RETURN', 'Nhập lại kho thuê đơn #RNT2026120002', ro.returned_by
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002';

INSERT IGNORE INTO rental_order_items (rental_order_id, variant_id, unit_number, serial_code, handover_condition, return_condition)
SELECT ro.id, ro.variant_id, 1, 'SN-MG002-DEMO01', 'Đầy đủ ống cấp xả, vỏ đẹp', 'OK'
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002';

INSERT IGNORE INTO rental_inspections (rental_order_id, condition_status, damage_fee, write_off_quantity, note, inspected_by, inspected_at)
SELECT ro.id, 'OK', 0.00, 0, 'Thiết bị vận hành êm, không hư hỏng, hoàn đủ 100% tiền cọc.', ro.returned_by, UTC_TIMESTAMP() - INTERVAL 8 DAY
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002';

INSERT INTO rental_status_history (rental_order_id, from_status, to_status, actor_id, actor_role, note, created_at)
SELECT ro.id, NULL, 'PENDING_CONFIRM', ro.customer_id, 'CUSTOMER', 'Khách tạo đơn thuê COD', UTC_TIMESTAMP() - INTERVAL 13 DAY
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002'
  AND NOT EXISTS (SELECT 1 FROM rental_status_history h WHERE h.rental_order_id = ro.id AND h.to_status = 'PENDING_CONFIRM');

INSERT INTO rental_status_history (rental_order_id, from_status, to_status, actor_id, actor_role, note, created_at)
SELECT ro.id, 'PENDING_CONFIRM', 'CONFIRMED', ro.confirmed_by, 'SALES', 'Xác nhận đơn thuê', UTC_TIMESTAMP() - INTERVAL 13 DAY
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002'
  AND NOT EXISTS (SELECT 1 FROM rental_status_history h WHERE h.rental_order_id = ro.id AND h.to_status = 'CONFIRMED');

INSERT INTO rental_status_history (rental_order_id, from_status, to_status, actor_id, actor_role, note, created_at)
SELECT ro.id, 'CONFIRMED', 'DELIVERED', ro.delivered_by, 'WAREHOUSE', 'Bàn giao thiết bị', UTC_TIMESTAMP() - INTERVAL 12 DAY
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002'
  AND NOT EXISTS (SELECT 1 FROM rental_status_history h WHERE h.rental_order_id = ro.id AND h.to_status = 'DELIVERED');

INSERT INTO rental_status_history (rental_order_id, from_status, to_status, actor_id, actor_role, note, created_at)
SELECT ro.id, 'DELIVERED', 'RETURNED', ro.returned_by, 'WAREHOUSE', 'Thu hồi đúng hạn', UTC_TIMESTAMP() - INTERVAL 8 DAY
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002'
  AND NOT EXISTS (SELECT 1 FROM rental_status_history h WHERE h.rental_order_id = ro.id AND h.to_status = 'RETURNED');

INSERT INTO rental_status_history (rental_order_id, from_status, to_status, actor_id, actor_role, note, created_at)
SELECT ro.id, 'RETURNED', 'INSPECTED', ro.returned_by, 'WAREHOUSE', 'Kiểm tra tình trạng: OK', UTC_TIMESTAMP() - INTERVAL 8 DAY
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002'
  AND NOT EXISTS (SELECT 1 FROM rental_status_history h WHERE h.rental_order_id = ro.id AND h.to_status = 'INSPECTED');

INSERT INTO rental_status_history (rental_order_id, from_status, to_status, actor_id, actor_role, note, created_at)
SELECT ro.id, 'INSPECTED', 'CLOSED', ro.deposit_refunded_by, 'SALES', 'Hoàn cọc mô phỏng 3.000.000 ₫ và đóng đơn', UTC_TIMESTAMP() - INTERVAL 8 DAY
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002'
  AND NOT EXISTS (SELECT 1 FROM rental_status_history h WHERE h.rental_order_id = ro.id AND h.to_status = 'CLOSED');

INSERT IGNORE INTO payments (rental_order_id, payment_purpose, payment_code, payment_method, amount, status, paid_at)
SELECT ro.id, 'INITIAL', 'COD-RNT2026120002', 'COD', 3480000.00, 'DEPOSIT_REFUNDED', UTC_TIMESTAMP() - INTERVAL 12 DAY
FROM rental_orders ro WHERE ro.rental_code = 'RNT2026120002';

INSERT IGNORE INTO payment_events (payment_id, event_type, amount, actor_id, actor_role, reference_code, reason, created_at)
SELECT p.id, 'DEPOSIT_REFUND_SIMULATED', 3000000.00, ro.deposit_refunded_by, 'SALES', CONCAT('RENTAL-DEPOSIT-REFUND:', ro.id), 'Hoàn cọc mô phỏng sau kiểm tra OK', UTC_TIMESTAMP() - INTERVAL 8 DAY
FROM rental_orders ro
JOIN payments p ON p.rental_order_id = ro.id AND p.payment_purpose = 'INITIAL'
WHERE ro.rental_code = 'RNT2026120002';
