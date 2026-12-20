-- Seed 020: Chương trình khuyến mãi mẫu "Mùa lễ hội" (idempotent, % giảm cố định 20–50%).
-- Mốc 15/12/2026 00:00:00 đến 31/01/2027 23:59:59 theo giờ Việt Nam (UTC+7) quy đổi sang UTC.

INSERT INTO promotions (name, slug, description, starts_at, ends_at, is_active)
VALUES (
    'Khuyến mãi cuối năm – Rộn ràng đón Tết',
    'le-hoi-cuoi-nam',
    'Ưu đãi lên đến 50% cho các thiết bị gia dụng thiết yếu đón Tết: tủ lạnh, máy giặt, máy lạnh, tivi, bếp từ và robot hút bụi chính hãng.',
    '2026-12-14 17:00:00',
    '2027-01-31 16:59:59',
    1
)
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    description = VALUES(description),
    starts_at = VALUES(starts_at),
    ends_at = VALUES(ends_at),
    is_active = VALUES(is_active);

INSERT INTO promotion_items (promotion_id, variant_id, discount_percent)
SELECT p.id, pv.id, cfg.discount_percent
FROM promotions p
INNER JOIN (
    SELECT 'TL-001-01' AS sku, 35.00 AS discount_percent
    UNION ALL SELECT 'TL-002-01', 25.00
    UNION ALL SELECT 'MG-001-01', 30.00
    UNION ALL SELECT 'MG-002-01', 40.00
    UNION ALL SELECT 'ML-001-01', 25.00
    UNION ALL SELECT 'ML-002-01', 30.00
    UNION ALL SELECT 'SP-0004-01', 35.00
    UNION ALL SELECT 'SP-0001-01', 20.00
    UNION ALL SELECT 'SP-0062-01', 45.00
    UNION ALL SELECT 'SP-0164-01', 50.00
    UNION ALL SELECT 'SP-0050-01', 25.00
    UNION ALL SELECT 'SP-0260-01', 30.00
) cfg ON 1 = 1
INNER JOIN product_variants pv ON pv.sku = cfg.sku AND pv.is_deleted = 0 AND pv.is_active = 1
WHERE p.slug = 'le-hoi-cuoi-nam'
ON DUPLICATE KEY UPDATE
    discount_percent = VALUES(discount_percent);

-- Đồng bộ giá khuyến mãi và khung thời gian hiệu lực về product_variants (không tạo luồng giá thứ hai).
UPDATE product_variants pv
INNER JOIN promotion_items pi ON pi.variant_id = pv.id
INNER JOIN promotions p ON p.id = pi.promotion_id
SET
    pv.sale_price = ROUND(pv.price * (1 - pi.discount_percent / 100), 0),
    pv.sale_starts_at = p.starts_at,
    pv.sale_ends_at = p.ends_at
WHERE p.slug = 'le-hoi-cuoi-nam'
  AND p.is_active = 1
  AND pv.is_deleted = 0
  AND pv.is_active = 1;
