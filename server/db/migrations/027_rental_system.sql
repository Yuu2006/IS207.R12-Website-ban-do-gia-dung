-- RENT-01..07: Short-term appliance rental with deposit, separate rental pool, inspections, extensions, and payment ledger link.
-- Apply once after 026_installation_checklist_reference_photo.sql.

CREATE TABLE rental_configs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    variant_id BIGINT UNSIGNED NOT NULL UNIQUE,
    is_enabled TINYINT(1) NOT NULL DEFAULT 0,
    daily_price DECIMAL(15,2) NOT NULL,
    monthly_price DECIMAL(15,2) NULL,
    deposit_amount DECIMAL(15,2) NOT NULL,
    late_fee_per_day DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    min_days SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    max_days SMALLINT UNSIGNED NOT NULL DEFAULT 90,
    rental_pool_quantity INT UNSIGNED NOT NULL DEFAULT 0,
    rental_on_hand_quantity INT UNSIGNED NOT NULL DEFAULT 0,
    updated_by BIGINT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_rental_configs_enabled_price (is_enabled, daily_price),
    CONSTRAINT fk_rental_config_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id),
    CONSTRAINT fk_rental_config_updated_by FOREIGN KEY (updated_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE rental_orders (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    rental_code VARCHAR(40) NOT NULL UNIQUE,
    customer_id BIGINT UNSIGNED NOT NULL,
    variant_id BIGINT UNSIGNED NOT NULL,
    product_id_snapshot BIGINT UNSIGNED NOT NULL,
    product_name_snapshot VARCHAR(255) NOT NULL,
    sku_snapshot VARCHAR(80) NOT NULL,
    variant_name_snapshot VARCHAR(150) NOT NULL,
    image_url_snapshot VARCHAR(500) NULL,
    quantity TINYINT UNSIGNED NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    rental_days SMALLINT UNSIGNED NOT NULL,
    daily_price_snapshot DECIMAL(15,2) NOT NULL,
    monthly_price_snapshot DECIMAL(15,2) NULL,
    unit_deposit_snapshot DECIMAL(15,2) NOT NULL,
    late_fee_per_day_snapshot DECIMAL(15,2) NOT NULL,
    min_days_snapshot SMALLINT UNSIGNED NOT NULL,
    max_days_snapshot SMALLINT UNSIGNED NOT NULL,
    unit_rental_fee DECIMAL(15,2) NOT NULL,
    rental_subtotal DECIMAL(15,2) NOT NULL,
    deposit_total DECIMAL(15,2) NOT NULL,
    shipping_fee DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    total_amount DECIMAL(15,2) NOT NULL,
    extension_total DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    extension_unpaid_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    late_days SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    late_fee_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    damage_fee_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    deposit_refund_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    amount_owed DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    recipient_name VARCHAR(150) NOT NULL,
    recipient_phone VARCHAR(20) NOT NULL,
    shipping_address VARCHAR(500) NOT NULL,
    customer_note VARCHAR(500) NULL,
    terms_accepted_at DATETIME NOT NULL,
    payment_method VARCHAR(30) NOT NULL,
    payment_status VARCHAR(30) NOT NULL DEFAULT 'UNPAID',
    rental_status VARCHAR(30) NOT NULL,
    payment_expires_at DATETIME NULL,
    confirmed_by BIGINT UNSIGNED NULL,
    confirmed_at DATETIME NULL,
    rejection_reason VARCHAR(500) NULL,
    cancellation_reason VARCHAR(500) NULL,
    delivered_by BIGINT UNSIGNED NULL,
    delivered_at DATETIME NULL,
    handover_note VARCHAR(1000) NULL,
    handover_photos_json JSON NULL,
    returned_by BIGINT UNSIGNED NULL,
    returned_at DATETIME NULL,
    returned_date DATE NULL,
    return_note VARCHAR(1000) NULL,
    deposit_refunded_by BIGINT UNSIGNED NULL,
    deposit_refunded_at DATETIME NULL,
    debt_collected_by BIGINT UNSIGNED NULL,
    debt_collected_at DATETIME NULL,
    closed_at DATETIME NULL,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    placed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    is_deleted TINYINT(1) NOT NULL DEFAULT 0,
    INDEX idx_rental_variant_dates (variant_id, rental_status, start_date, end_date),
    INDEX idx_rental_customer_placed (customer_id, placed_at),
    INDEX idx_rental_status_dates (rental_status, start_date, end_date),
    INDEX idx_rental_payment_expiry (rental_status, payment_expires_at),
    CONSTRAINT fk_rental_order_customer FOREIGN KEY (customer_id) REFERENCES users(id),
    CONSTRAINT fk_rental_order_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id),
    CONSTRAINT fk_rental_order_confirmed_by FOREIGN KEY (confirmed_by) REFERENCES users(id),
    CONSTRAINT fk_rental_order_delivered_by FOREIGN KEY (delivered_by) REFERENCES users(id),
    CONSTRAINT fk_rental_order_returned_by FOREIGN KEY (returned_by) REFERENCES users(id),
    CONSTRAINT fk_rental_order_refunded_by FOREIGN KEY (deposit_refunded_by) REFERENCES users(id),
    CONSTRAINT fk_rental_order_debt_by FOREIGN KEY (debt_collected_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE rental_order_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    rental_order_id BIGINT UNSIGNED NOT NULL,
    variant_id BIGINT UNSIGNED NOT NULL,
    unit_number TINYINT UNSIGNED NOT NULL,
    serial_code VARCHAR(100) NULL,
    handover_condition VARCHAR(255) NULL,
    return_condition VARCHAR(30) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_rental_order_unit (rental_order_id, unit_number),
    CONSTRAINT fk_rental_item_order FOREIGN KEY (rental_order_id) REFERENCES rental_orders(id),
    CONSTRAINT fk_rental_item_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE rental_status_history (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    rental_order_id BIGINT UNSIGNED NOT NULL,
    from_status VARCHAR(30) NULL,
    to_status VARCHAR(30) NOT NULL,
    actor_id BIGINT UNSIGNED NULL,
    actor_role VARCHAR(20) NOT NULL,
    note VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_rental_history_order (rental_order_id, id),
    CONSTRAINT fk_rental_history_order FOREIGN KEY (rental_order_id) REFERENCES rental_orders(id),
    CONSTRAINT fk_rental_history_actor FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE rental_inspections (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    rental_order_id BIGINT UNSIGNED NOT NULL UNIQUE,
    condition_status ENUM('OK', 'MINOR_DAMAGE', 'MAJOR_DAMAGE') NOT NULL,
    damage_fee DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    write_off_quantity TINYINT UNSIGNED NOT NULL DEFAULT 0,
    note VARCHAR(1000) NULL,
    photos_json JSON NULL,
    inspected_by BIGINT UNSIGNED NOT NULL,
    inspected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rental_inspection_order FOREIGN KEY (rental_order_id) REFERENCES rental_orders(id),
    CONSTRAINT fk_rental_inspection_actor FOREIGN KEY (inspected_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE rental_extensions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    rental_order_id BIGINT UNSIGNED NOT NULL,
    previous_end_date DATE NOT NULL,
    new_end_date DATE NOT NULL,
    added_days SMALLINT UNSIGNED NOT NULL,
    additional_amount DECIMAL(15,2) NOT NULL,
    payment_id BIGINT UNSIGNED NULL,
    payment_method VARCHAR(30) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'APPLIED',
    note VARCHAR(500) NULL,
    requested_by BIGINT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_rental_extensions_order (rental_order_id, id),
    CONSTRAINT fk_rental_extension_order FOREIGN KEY (rental_order_id) REFERENCES rental_orders(id),
    CONSTRAINT fk_rental_extension_actor FOREIGN KEY (requested_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE payments
    MODIFY COLUMN amount DECIMAL(15,2) NOT NULL,
    MODIFY COLUMN status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN rental_order_id BIGINT UNSIGNED NULL AFTER order_id,
    ADD COLUMN payment_purpose VARCHAR(30) NOT NULL DEFAULT 'INITIAL' AFTER rental_order_id,
    ADD INDEX idx_payments_rental_order (rental_order_id),
    ADD CONSTRAINT fk_payments_rental_order FOREIGN KEY (rental_order_id) REFERENCES rental_orders(id);

ALTER TABLE rental_extensions
    ADD CONSTRAINT fk_rental_extension_payment FOREIGN KEY (payment_id) REFERENCES payments(id);

ALTER TABLE payment_events
    MODIFY COLUMN amount DECIMAL(15,2) NOT NULL;
