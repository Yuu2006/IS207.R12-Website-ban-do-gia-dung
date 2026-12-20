<?php
declare(strict_types=1);
require_once __DIR__ . '/../models/category-page-model.php';
require_once __DIR__ . '/../models/product-model.php';
require_once __DIR__ . '/room-fit-service.php';
require_once __DIR__ . '/../config/category-photos.php';
require_once __DIR__ . '/../utils/catalog-audit.php';
require_once __DIR__ . '/../middleware/validation-middleware.php';

// Reject malformed query values before passing the existing, parameterized product search model.
function categoryPageFilters(array $query, int $categoryId): array
{
    $filters = [];
    foreach (['keyword', 'brand_id', 'min_price', 'max_price', 'warranty_months', 'sort', 'page', 'page_size', 'room_profile_id'] as $key) {
        if (!isset($query[$key]) || $query[$key] === '') continue;
        if (!is_scalar($query[$key]) || strlen((string) $query[$key]) > 500) throw new ApiException('Bộ lọc chưa hợp lệ.', 422);
        $filters[$key] = trim((string) $query[$key]);
    }
    if (isset($filters['room_profile_id']) && filter_var($filters['room_profile_id'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) === false) throw new ApiException('Hồ sơ phòng chưa hợp lệ.', 422);
    foreach (['page', 'page_size'] as $key) {
        if (isset($filters[$key]) && !preg_match('/^[1-9][0-9]{0,8}$/D', $filters[$key])) throw new ApiException('Phân trang chưa hợp lệ.', 422);
    }
    foreach (['min_price', 'max_price'] as $key) {
        if (isset($filters[$key]) && !preg_match('/^\d{1,15}(?:\.\d{1,2})?$/D', $filters[$key])) throw new ApiException('Khoảng giá chưa hợp lệ.', 422);
    }
    if (isset($filters['min_price'], $filters['max_price']) && (float) $filters['min_price'] > (float) $filters['max_price']) throw new ApiException('Giá thấp nhất vượt giá cao nhất.', 422);
    foreach (['brand_id', 'warranty_months'] as $key) {
        if (isset($filters[$key]) && !preg_match('/^[1-9][0-9]{0,9}(?:,[1-9][0-9]{0,9}){0,49}$/D', $filters[$key])) throw new ApiException('Bộ lọc chưa hợp lệ.', 422);
    }
    if (isset($filters['sort']) && !in_array($filters['sort'], ['newest', 'best_selling', 'price_asc', 'price_desc', 'rating_desc'], true)) throw new ApiException('Sắp xếp chưa hợp lệ.', 422);
    // The URL owns the category. Query category_id/is_active/promotion cannot override it.
    return $filters + ['category_id' => $categoryId, 'is_active' => 1];
}

final class CategoryPageService
{
    private CategoryPageModel $model;
    public function __construct(private PDO $pdo) { $this->model = new CategoryPageModel($pdo); }

    // Prefer a curated/edited exact category photo, then the parent group, then neutral background.
    private function present(array $row): array
    {
        $defaults = categoryPhotoDefaults();
        $photo = ['url' => '', 'position' => 'center center', 'source_url' => '', 'credit' => '', 'inherited' => false];
        if (!empty($row['image_url'])) {
            $photo = ['url' => $row['image_url'], 'position' => $row['image_position'], 'source_url' => $row['source_url'], 'credit' => $row['credit'], 'inherited' => false];
        } elseif (isset($defaults[$row['slug']])) {
            [$photo['url'], $photo['position']] = $defaults[$row['slug']];
        } elseif (!empty($row['parent_image_url'])) {
            $photo = ['url' => $row['parent_image_url'], 'position' => $row['parent_image_position'], 'source_url' => $row['parent_source_url'], 'credit' => $row['parent_credit'], 'inherited' => true];
        } elseif (isset($defaults[$row['parent_slug'] ?? ''])) {
            [$photo['url'], $photo['position']] = $defaults[$row['parent_slug']];
            $photo['inherited'] = true;
        }
        [$defaultSource, $defaultCredit] = categoryPhotoCredit($photo['url']);
        $photo['source_url'] = $photo['source_url'] ?: $defaultSource;
        $photo['credit'] = $photo['credit'] ?: $defaultCredit;
        $photo['layout'] = $row['parent_id'] !== null || str_starts_with($photo['url'], '/category-banners/products/') ? 'product' : 'photo';
        return [
            'id' => (int) $row['id'], 'name' => $row['name'], 'slug' => $row['slug'],
            'parent_id' => $row['parent_id'] ? (int) $row['parent_id'] : null,
            'description' => $row['description'] ?: 'Khám phá ' . mb_strtolower($row['name']) . ' và chọn thiết bị phù hợp với nhu cầu của bạn.',
            'hero' => $photo,
            'presentation' => ['description' => $row['description'] ?? '', 'image_url' => $row['image_url'] ?? '', 'image_position' => $row['image_position'] ?? 'center center', 'source_url' => $row['source_url'] ?? '', 'credit' => $row['credit'] ?? ''],
        ];
    }

    // Optional FitCheck scope uses only the session customer and their own room profile.
    public function page(string $slug, array $query, ?int $customerId = null): array
    {
        if (!preg_match('/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/D', $slug) || strlen($slug) > 180) throw new ApiException('Không tìm thấy danh mục.', 404);
        $row = $this->model->find($slug);
        if (!$row) throw new ApiException('Không tìm thấy danh mục.', 404);
        $filters = categoryPageFilters($query, (int) $row['id']);
        if (isset($filters['room_profile_id'])) {
            if ($customerId === null) throw new ApiException('Vui lòng đăng nhập để lọc theo hồ sơ phòng.', 401);
            $filters['ids'] = (new RoomFitService(new RoomFitModel($this->pdo)))->matchingProductIds($customerId, (int) $filters['room_profile_id'], (int) $row['id']);
        }
        $result = getProductsPaginated($filters, true);
        $facetRows = $this->model->facetProducts((int) $row['id']);
        $brands = []; $warranties = []; $prices = [];
        foreach ($facetRows as $product) {
            $key = (string) $product['brand_id'];
            $brands[$key] ??= ['id' => $key, 'name' => $product['brand_name'], 'logo_url' => $product['brand_logo_url'], 'count' => 0];
            $brands[$key]['count']++;
            if ((int) $product['warranty_months'] > 0) $warranties[(int) $product['warranty_months']] = (int) $product['warranty_months'];
            if ((float) $product['min_price'] > 0) $prices[] = $product['min_price'];
        }
        $warranties = array_values($warranties); sort($warranties);
        $category = $this->present($row);
        return $result + ['category' => $category, 'facets' => ['brands' => array_values($brands), 'warranties' => $warranties, 'min_price' => $prices ? min($prices) : null, 'max_price' => $prices ? max($prices) : null]];
    }

    public function presentation(int $id): array
    {
        $row = $this->model->find($id, false);
        if (!$row) throw new ApiException('Không tìm thấy danh mục.', 404);
        return $this->present($row);
    }

    public function save(int $id, array $input, int $actorId): array
    {
        onlyFields($input, ['description', 'image_url', 'image_position', 'source_url', 'credit']);
        $before = $this->presentation($id)['presentation'];
        $values = array_replace($before, $input);
        foreach (['description' => 1000, 'image_url' => 500, 'source_url' => 1000, 'credit' => 255, 'image_position' => 30] as $key => $max) {
            if (!is_string($values[$key]) || mb_strlen($values[$key]) > $max) throw new ApiException('Thông tin banner chưa hợp lệ.', 422, ['fields' => [$key => 'Nội dung không hợp lệ hoặc quá dài.']]);
            $values[$key] = trim($values[$key]);
        }
        if (!preg_match('/^(?:left|center|right|(?:100|[0-9]{1,2})%) (?:top|center|bottom|(?:100|[0-9]{1,2})%)$/D', $values['image_position'])) throw new ApiException('Vị trí ảnh chưa hợp lệ.', 422);
        if ($values['source_url'] !== '' && (!filter_var($values['source_url'], FILTER_VALIDATE_URL) || !in_array(parse_url($values['source_url'], PHP_URL_SCHEME), ['http', 'https'], true) || parse_url($values['source_url'], PHP_URL_USER) !== null)) throw new ApiException('Đường dẫn nguồn ảnh chưa hợp lệ.', 422);
        if ($values['image_url'] !== '') {
            $builtins = array_column(categoryPhotoDefaults(), 0);
            $url = $values['image_url'];
            $path = (string) parse_url($url, PHP_URL_PATH);
            $localUpload = preg_match('#^/uploads/banners/[a-f0-9]{32}\.(jpg|png|webp)$#D', $path) && is_file(__DIR__ . '/..' . $path);
            if (!in_array($url, $builtins, true) && !($localUpload && (str_starts_with($url, '/uploads/') || uploadedImageUrl($url, 'banners')))) throw new ApiException('Hãy tải ảnh qua chức năng upload banner.', 422);
            if ($localUpload) $values['image_url'] = $path;
        }
        $this->pdo->beginTransaction();
        try {
            // Serialize edits with category delete/deactivate operations.
            if (!$this->model->lock($id)) throw new ApiException('Không tìm thấy danh mục.', 404);
            $before = $this->presentation($id)['presentation'];
            $values = array_replace($before, array_intersect_key($values, $input));
            $this->model->save($id, $values, $actorId);
            recordCatalogAudit($this->pdo, 'CATEGORY_PRESENTATION_UPDATED', 'category', $id, ['before' => $before, 'after' => $values]);
            $this->pdo->commit();
        } catch (Throwable $error) { if ($this->pdo->inTransaction()) $this->pdo->rollBack(); throw $error; }
        return $this->presentation($id);
    }
}
