-- New COD orders only; existing payment/order snapshots keep their original terms.
ALTER TABLE orders
    ADD COLUMN deposit_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN deposit_status ENUM('NOT_REQUIRED','PENDING','PAID','CANCELLED','EXPIRED','REFUNDED') NOT NULL DEFAULT 'NOT_REQUIRED',
    ADD COLUMN deposit_expires_at DATETIME NULL,
    ADD COLUMN deposit_paid_at DATETIME NULL,
    ADD COLUMN deposit_verified_by BIGINT UNSIGNED NULL,
    ADD INDEX idx_orders_deposit_expiry (deposit_status, deposit_expires_at, id),
    ADD CONSTRAINT fk_orders_deposit_verifier FOREIGN KEY (deposit_verified_by) REFERENCES users(id);
