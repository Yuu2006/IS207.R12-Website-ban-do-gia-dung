-- Migration 029 — giới hạn gửi mã OTP (quên mật khẩu, đổi email) theo tài khoản và IP.
-- Trước đây chỉ giới hạn trong PHP session nên mở phiên mới là gửi tiếp được, có thể spam email người khác.
-- Mỗi yêu cầu ghi một dòng; sent = 1 khi mã thật sự được tạo/gửi cho tài khoản đó.

CREATE TABLE auth_otp_requests (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    purpose VARCHAR(20) NOT NULL,
    user_id BIGINT UNSIGNED NULL,
    ip_address VARCHAR(45) NOT NULL DEFAULT '',
    sent BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_otp_requests_user (user_id, purpose, sent, created_at),
    KEY idx_otp_requests_ip (ip_address, created_at),
    CONSTRAINT fk_otp_requests_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
