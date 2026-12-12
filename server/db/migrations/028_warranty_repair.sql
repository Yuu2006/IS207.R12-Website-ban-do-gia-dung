-- WAR-01..08: bảo hành và sửa chữa. Áp dụng một lần sau 026; dùng lại bảng baseline warranties/repair_*.
-- Chỉ thêm cột/bảng/chỉ mục (không DROP bảng, không xóa dữ liệu). Hạn bảo hành tính theo ngày giờ Việt Nam, expires_at là ngày cuối còn hiệu lực.

-- Phiếu bảo hành gắn với thiết bị khách sở hữu; thay máy tạo phiếu mới (generation + 1) kế thừa ngày hết hạn của phiếu cũ.
-- Khóa duy nhất cũ (order_item_id, unit_number) được thay bằng khóa có generation; chỉ một phiếu ACTIVE cho mỗi thiết bị.
ALTER TABLE warranties
    ADD COLUMN owned_device_id BIGINT UNSIGNED NULL AFTER customer_id,
    ADD COLUMN generation SMALLINT UNSIGNED NOT NULL DEFAULT 1 AFTER unit_number,
    ADD COLUMN replaced_from_id BIGINT UNSIGNED NULL,
    ADD COLUMN active_device_id BIGINT UNSIGNED GENERATED ALWAYS AS (
        CASE WHEN status = 'ACTIVE' AND is_deleted = 0 THEN owned_device_id ELSE NULL END
    ) STORED,
    ADD UNIQUE KEY uq_warranty_unit_generation (order_item_id, unit_number, generation),
    ADD UNIQUE KEY uq_warranty_active_device (active_device_id),
    ADD KEY idx_warranty_customer (customer_id, status),
    ADD CONSTRAINT fk_warranty_owned_device FOREIGN KEY (owned_device_id) REFERENCES owned_devices(id),
    ADD CONSTRAINT fk_warranty_replaced_from FOREIGN KEY (replaced_from_id) REFERENCES warranties(id),
    DROP INDEX order_item_id;

-- Yêu cầu bảo hành/sửa chữa: version cho khóa lạc quan, địa chỉ chụp tại thời điểm gửi, một yêu cầu mở cho mỗi phiếu,
-- idempotency theo khách. Trạng thái "đang mở" = chưa RETURNED/CANCELLED/REJECTED/CLOSED_UNREPAIRED.
ALTER TABLE repair_requests
    ALTER COLUMN status SET DEFAULT 'SUBMITTED',
    ADD COLUMN version INT UNSIGNED NOT NULL DEFAULT 1,
    ADD COLUMN address_id BIGINT UNSIGNED NULL,
    ADD COLUMN service_address VARCHAR(600) NULL,
    ADD COLUMN paid_repair_accepted TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN appointment_date DATE NULL,
    ADD COLUMN appointment_slot VARCHAR(30) NULL,
    ADD COLUMN is_replacement TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN replacement_variant_id BIGINT UNSIGNED NULL,
    ADD COLUMN replacement_movement_id BIGINT UNSIGNED NULL,
    ADD COLUMN replacement_warranty_id BIGINT UNSIGNED NULL,
    ADD COLUMN defective_received_at DATETIME NULL,
    ADD COLUMN idempotency_key VARCHAR(80) NULL,
    ADD COLUMN open_warranty_id BIGINT UNSIGNED GENERATED ALWAYS AS (
        CASE WHEN status NOT IN ('RETURNED', 'CANCELLED', 'REJECTED', 'CLOSED_UNREPAIRED') AND is_deleted = 0 THEN warranty_id ELSE NULL END
    ) STORED,
    ADD UNIQUE KEY uq_repair_open_warranty (open_warranty_id),
    ADD UNIQUE KEY uq_repair_idempotency (customer_id, idempotency_key),
    ADD KEY idx_repair_technician (assigned_technician_id, status),
    ADD KEY idx_repair_customer (customer_id, created_at),
    ADD CONSTRAINT fk_repair_address FOREIGN KEY (address_id) REFERENCES addresses(id),
    ADD CONSTRAINT fk_repair_replacement_variant FOREIGN KEY (replacement_variant_id) REFERENCES product_variants(id),
    ADD CONSTRAINT fk_repair_replacement_movement FOREIGN KEY (replacement_movement_id) REFERENCES inventory_movements(id),
    ADD CONSTRAINT fk_repair_replacement_warranty FOREIGN KEY (replacement_warranty_id) REFERENCES warranties(id);

ALTER TABLE repair_status_history
    ADD COLUMN from_status VARCHAR(40) NULL AFTER changed_by,
    ADD COLUMN actor_role VARCHAR(20) NULL AFTER from_status,
    ADD KEY idx_repair_history_request (repair_request_id, changed_at);

ALTER TABLE repair_work_logs
    ADD COLUMN minutes_spent SMALLINT UNSIGNED NULL AFTER work_note,
    ADD KEY idx_repair_work_request (repair_request_id, logged_at);

ALTER TABLE repair_media
    ADD KEY idx_repair_media_request (repair_request_id);

-- Giới hạn tần suất tra cứu công khai theo IP (giống auth_login_attempts).
CREATE TABLE warranty_lookup_attempts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    ip_address VARCHAR(45) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_warranty_lookup_ip_time (ip_address, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Tạo phiếu cho các thiết bị đã có (đơn hoàn tất trước khi có tính năng). Mã dựng từ id thiết bị nên chạy lại không trùng.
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
