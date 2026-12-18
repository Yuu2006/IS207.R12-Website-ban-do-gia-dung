-- Seed 018: làm khớp dữ liệu demo của 007/008 với cách code thật ghi dữ liệu. Chạy lại nhiều lần vẫn an toàn,
-- DB đã nạp seed cũ chỉ cần `php server/db/setup.php seed --database=... --backup-confirmed`.

-- 1) Checkout thật luôn ghi một dòng voucher_usages cho đơn dùng voucher (hủy đơn thì đặt released_at).
--    Seed 008 chỉ tăng used_count nên trang lượt dùng voucher trống và giới hạn theo khách không đếm được.
--    used_count của seed đã bằng số đơn chưa hủy nên không đổi.
INSERT INTO voucher_usages (voucher_id, customer_id, order_id, released_at)
SELECT o.voucher_id, o.customer_id, o.id, IF(o.order_status = 'CANCELLED', o.updated_at, NULL)
FROM orders o
WHERE o.voucher_id IS NOT NULL
  AND o.order_code REGEXP '^HC2026110[0-9]{3}$'
  AND NOT EXISTS (SELECT 1 FROM voucher_usages u WHERE u.order_id = o.id);

-- 2) HC2026110003 được ghi REFUNDED nhưng không có dòng order_simulated_refunds, nên báo cáo vẫn tính
--    13.690.000 vào doanh thu. Đơn đã có yêu cầu trả hàng APPROVED (chờ kho nhận hàng), nên đưa thanh toán
--    về PAID: demo được đúng luồng kho nhận hàng → hoàn tiền mô phỏng trên đơn này.
UPDATE payments p
JOIN orders o ON o.id = p.order_id
SET p.status = 'PAID'
WHERE o.order_code = 'HC2026110003' AND p.status = 'REFUNDED'
  AND NOT EXISTS (SELECT 1 FROM order_simulated_refunds r WHERE r.order_id = o.id);

UPDATE orders o
SET o.payment_status = 'PAID'
WHERE o.order_code = 'HC2026110003' AND o.payment_status = 'REFUNDED'
  AND NOT EXISTS (SELECT 1 FROM order_simulated_refunds r WHERE r.order_id = o.id);
