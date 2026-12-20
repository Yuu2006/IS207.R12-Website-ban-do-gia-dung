-- Optional storefront metadata; no changes to category IDs, products, prices or customer records.
CREATE TABLE IF NOT EXISTS category_presentations (
    category_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    description VARCHAR(1000) NOT NULL DEFAULT '',
    image_url VARCHAR(500) NOT NULL DEFAULT '',
    image_position VARCHAR(30) NOT NULL DEFAULT 'center center',
    source_url VARCHAR(1000) NOT NULL DEFAULT '',
    credit VARCHAR(255) NOT NULL DEFAULT '',
    updated_by BIGINT UNSIGNED NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_category_presentation_category FOREIGN KEY (category_id) REFERENCES categories(id),
    CONSTRAINT fk_category_presentation_editor FOREIGN KEY (updated_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
