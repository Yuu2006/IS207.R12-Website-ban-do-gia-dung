-- Dữ liệu demo bảo hành/sửa chữa (thông tin giả). Chạy sau migration 028 và seed 010; chạy lại không tạo trùng.
-- Tài khoản kỹ thuật viên dùng chung mật khẩu demo của các tài khoản khác: Demo@1234567890!
INSERT INTO users (full_name, email, phone, password_hash, role, status)
VALUES ('Kỹ thuật viên demo', 'technician.homecare@gmail.com', NULL, '$2y$10$KkT8yurULCYRqY29j/rVcugGKg57g8LIftRaQId.pugTgOyQ779yq', 'TECHNICIAN', 'ACTIVE')
ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), role = VALUES(role), status = VALUES(status), is_deleted = 0;

-- Phiếu bảo hành cho thiết bị tạo sau migration (seed 010 chạy sau 028 trên database mới).
INSERT INTO warranties (warranty_code, order_item_id, unit_number, customer_id, owned_device_id, purchase_date, starts_at, expires_at, status)
SELECT CONCAT('BH-', DATE_FORMAT(s.starts_on, '%Y%m%d'), '-', LPAD(UPPER(CONV(s.id, 10, 36)), 6, '0')),
       s.order_item_id, s.unit_number, s.customer_id, s.id,
       DATE(CONVERT_TZ(s.purchased_at, '+00:00', '+07:00')), s.starts_on, DATE_ADD(s.starts_on, INTERVAL s.warranty_months_snapshot MONTH), 'ACTIVE'
FROM (
    SELECT d.id, d.order_item_id, d.unit_number, d.customer_id, d.purchased_at, d.warranty_months_snapshot,
           COALESCE(d.warranty_start_date, DATE(CONVERT_TZ(d.completed_at, '+00:00', '+07:00'))) AS starts_on
    FROM owned_devices d
    WHERE d.warranty_months_snapshot > 0
) s
LEFT JOIN warranties w ON w.owned_device_id = s.id
WHERE w.id IS NULL;

-- Ba yêu cầu mẫu trên ba phiếu đầu tiên của khách demo: mới gửi / đã phân công kỹ thuật viên / đang sửa trong bảo hành.
INSERT INTO repair_requests (request_code, warranty_id, customer_id, assigned_technician_id, problem_description, repair_method,
                             preferred_date, preferred_time_slot, status, warranty_decision, diagnosis, appointment_date, appointment_slot, service_address, version)
SELECT CONCAT('SC-DEMO-', LPAD(x.rn, 4, '0')), x.warranty_id, x.customer_id,
       CASE WHEN x.rn >= 2 THEN (SELECT t.id FROM users t WHERE t.email = 'technician.homecare@gmail.com' AND t.is_deleted = 0) ELSE NULL END,
       CASE x.rn WHEN 1 THEN 'Thiết bị phát ra tiếng ồn lớn khi vận hành, đã thử khởi động lại nhưng vẫn còn.'
                 WHEN 2 THEN 'Thiết bị không khởi động được, đèn nguồn chớp liên tục sau khi cắm điện.'
                 ELSE 'Thiết bị vận hành yếu, hiệu suất giảm rõ rệt so với lúc mới mua.' END,
       CASE WHEN x.rn = 1 THEN 'DROP_OFF' ELSE 'ONSITE' END,
       DATE_ADD(UTC_DATE(), INTERVAL 3 DAY), 'MORNING',
       CASE x.rn WHEN 1 THEN 'SUBMITTED' WHEN 2 THEN 'ASSIGNED' ELSE 'REPAIRING' END,
       CASE x.rn WHEN 3 THEN 'IN_WARRANTY' ELSE 'UNDECIDED' END,
       CASE x.rn WHEN 3 THEN 'Hỏng tụ khởi động, thay linh kiện trong thời hạn bảo hành.' ELSE NULL END,
       CASE WHEN x.rn >= 2 THEN DATE_ADD(UTC_DATE(), INTERVAL 2 DAY) ELSE NULL END,
       CASE WHEN x.rn >= 2 THEN 'MORNING' ELSE NULL END,
       CASE WHEN x.rn >= 2 THEN 'Nguyễn Minh · 0901234567 · 12 Nguyễn Trãi, Quận 1, TP. Hồ Chí Minh' ELSE NULL END,
       CASE x.rn WHEN 1 THEN 1 WHEN 2 THEN 3 ELSE 6 END
FROM (
    SELECT w.id AS warranty_id, w.customer_id, ROW_NUMBER() OVER (ORDER BY w.id) AS rn
    FROM warranties w
    JOIN users u ON u.id = w.customer_id AND u.email = 'customer.homecare@gmail.com'
    WHERE w.status = 'ACTIVE' AND w.is_deleted = 0
) x
WHERE x.rn <= 3
ON DUPLICATE KEY UPDATE id = repair_requests.id;

-- Dòng thời gian cho ba yêu cầu mẫu (chỉ thêm khi yêu cầu chưa có lịch sử).
INSERT INTO repair_status_history (repair_request_id, changed_by, from_status, actor_role, status, note, changed_at)
SELECT r.id, r.customer_id, NULL, 'CUSTOMER', 'SUBMITTED', 'Khách gửi yêu cầu bảo hành.', UTC_TIMESTAMP()
FROM repair_requests r
WHERE r.request_code LIKE 'SC-DEMO-%' AND NOT EXISTS (SELECT 1 FROM repair_status_history h WHERE h.repair_request_id = r.id);

-- Các bước tiếp theo theo đúng máy trạng thái; mỗi bước chỉ thêm một lần cho mỗi yêu cầu.
INSERT INTO repair_status_history (repair_request_id, changed_by, from_status, actor_role, status, note, changed_at)
SELECT r.id,
       CASE step.actor_role WHEN 'SALES' THEN (SELECT s.id FROM users s WHERE s.email = 'sales.homecare@gmail.com' AND s.is_deleted = 0) ELSE r.assigned_technician_id END,
       step.from_status, step.actor_role, step.to_status, step.note, UTC_TIMESTAMP()
FROM repair_requests r
JOIN (
    SELECT 'SC-DEMO-0002' AS code, 'SUBMITTED' AS from_status, 'ACCEPTED' AS to_status, 'SALES' AS actor_role, 'Đã tiếp nhận yêu cầu.' AS note
    UNION ALL SELECT 'SC-DEMO-0002', 'ACCEPTED', 'ASSIGNED', 'SALES', 'Đã phân công kỹ thuật viên và đặt lịch hẹn.'
    UNION ALL SELECT 'SC-DEMO-0003', 'SUBMITTED', 'ACCEPTED', 'SALES', 'Đã tiếp nhận yêu cầu.'
    UNION ALL SELECT 'SC-DEMO-0003', 'ACCEPTED', 'ASSIGNED', 'SALES', 'Đã phân công kỹ thuật viên và đặt lịch hẹn.'
    UNION ALL SELECT 'SC-DEMO-0003', 'ASSIGNED', 'DIAGNOSING', 'TECHNICIAN', 'Bắt đầu chẩn đoán tại nhà khách.'
    UNION ALL SELECT 'SC-DEMO-0003', 'DIAGNOSING', 'IN_WARRANTY', 'TECHNICIAN', 'Lỗi do nhà sản xuất, thuộc diện bảo hành.'
    UNION ALL SELECT 'SC-DEMO-0003', 'IN_WARRANTY', 'REPAIRING', 'TECHNICIAN', 'Bắt đầu sửa chữa.'
) step ON step.code = r.request_code
WHERE NOT EXISTS (SELECT 1 FROM repair_status_history h WHERE h.repair_request_id = r.id AND h.status = step.to_status);
