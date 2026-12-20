<?php
declare(strict_types=1);

// Category page metadata only. Product pricing/search remain in the existing product model.
final class CategoryPageModel
{
    public function __construct(private PDO $pdo) {}

    public function find(string|int $identifier, bool $publicOnly = true): ?array
    {
        $column = is_int($identifier) ? 'c.id' : 'c.slug';
        $sql = "SELECT c.id, c.name, c.slug, c.parent_id, c.is_active,
            p.name AS parent_name, p.slug AS parent_slug,
            cp.description, cp.image_url, cp.image_position, cp.source_url, cp.credit, cp.updated_at,
            pp.image_url AS parent_image_url, pp.image_position AS parent_image_position,
            pp.source_url AS parent_source_url, pp.credit AS parent_credit
            FROM categories c
            LEFT JOIN categories p ON p.id = c.parent_id
            LEFT JOIN category_presentations cp ON cp.category_id = c.id
            LEFT JOIN category_presentations pp ON pp.category_id = p.id
            WHERE $column = ? AND c.is_deleted = 0";
        if ($publicOnly) $sql .= ' AND c.is_active = 1 AND (c.parent_id IS NULL OR (p.is_active = 1 AND p.is_deleted = 0))';
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute([$identifier]);
        return $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    // Facets cover the entire visible category, independent of user filters and pagination.
    public function facetProducts(int $id): array
    {
        $stmt = $this->pdo->prepare('SELECT p.brand_id, b.name AS brand_name, b.logo_url AS brand_logo_url, p.warranty_months,
            MIN(CASE WHEN v.sale_price IS NOT NULL AND v.sale_price < v.price
                AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= UTC_TIMESTAMP())
                AND (v.sale_ends_at IS NULL OR v.sale_ends_at >= UTC_TIMESTAMP())
                THEN v.sale_price ELSE v.price END) AS min_price
            FROM products p
            INNER JOIN brands b ON b.id = p.brand_id AND b.is_active = 1 AND b.is_deleted = 0
            INNER JOIN product_variants v ON v.product_id = p.id AND v.is_active = 1 AND v.is_deleted = 0
            WHERE p.category_id = ? AND p.is_active = 1 AND p.is_deleted = 0
            GROUP BY p.id, p.brand_id, b.name, b.logo_url, p.warranty_months');
        $stmt->execute([$id]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function save(int $id, array $values, int $actorId): void
    {
        $stmt = $this->pdo->prepare('INSERT INTO category_presentations
            (category_id, description, image_url, image_position, source_url, credit, updated_by)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE description = VALUES(description), image_url = VALUES(image_url),
            image_position = VALUES(image_position), source_url = VALUES(source_url), credit = VALUES(credit),
            updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP');
        $stmt->execute([$id, $values['description'], $values['image_url'], $values['image_position'], $values['source_url'], $values['credit'], $actorId]);
    }

    public function lock(int $id): bool
    {
        $stmt = $this->pdo->prepare('SELECT id FROM categories WHERE id = ? AND is_deleted = 0 FOR UPDATE');
        $stmt->execute([$id]);
        return $stmt->fetchColumn() !== false;
    }
}
