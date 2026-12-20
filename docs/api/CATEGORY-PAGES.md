# Trang riêng theo danh mục sản phẩm — PRD-01 / PRD-03

`/products` tiếp tục hiển thị tất cả sản phẩm. Mỗi danh mục có route `/products/category/:categorySlug`, ví dụ `/products/category/may-giat`, `/products/category/may-vat-cam`, `/products/category/may-say-toc`. Một component dùng lại cho mọi danh mục trong MySQL, không tạo 95 trang hoặc 95 endpoint khác nhau. Breadcrumb chi tiết sản phẩm là Trang chủ / Sản phẩm / tên danh mục / tên sản phẩm.

## API công khai

`GET /api/catalog/categories/{slug}` — không cần đăng nhập khi không lọc hồ sơ. Query `room_profile_id` yêu cầu session CUSTOMER và hồ sơ thuộc chính khách đó.

Query: `keyword`, `brand_id` (ID phân cách dấu phẩy), `min_price`, `max_price` (VND), `warranty_months` (số tháng phân cách dấu phẩy), `sort` (`newest`, `best_selling`, `price_asc`, `price_desc`, `rating_desc`), `page` (từ 1), `page_size` (mặc định 12, tối đa 100). Danh mục lấy từ slug trên URL; `category_id`, `is_active` và `promotion` trong query không đổi được phạm vi này. Bộ lọc trên giao diện và nút Xóa bộ lọc luôn giữ nguyên trang danh mục.

FitCheck: thêm `room_profile_id=<ID dương>` để dùng cùng quy tắc lọc hồ sơ với trang tổng sản phẩm, kết hợp bộ lọc giá/thương hiệu và vẫn giữ phạm vi danh mục trên URL. Backend lấy khách từ session, không nhận user ID hoặc danh sách ID sản phẩm từ query. Hồ sơ của người khác/đã xóa/không tồn tại trả 404; chưa đăng nhập trả 401; sai role trả 403; ID sai kiểu/phạm vi trả 422. Xóa lựa chọn hồ sơ khôi phục danh sách thông thường. Lỗi hồ sơ sau khi đã tải danh mục giữ lại bộ lọc để khách bỏ lựa chọn và thử lại.

Ví dụ: `GET /api/catalog/categories/may-vat-cam?sort=price_asc&page=1&page_size=15`

Response dùng envelope `{success, message, data}`. `data` gồm:

- `category`: `id`, `name`, `slug`, `parent_id`, `description`, `hero` (`url`, `position`, `layout`, `source_url`, `credit`, `inherited`) và `presentation` (các giá trị quản trị đã lưu).
- `items`: cùng contract sản phẩm với `/api/products/search`; giá, khuyến mãi, tồn, SKU dùng lại model catalog hiện có.
- `pagination`: `page`, `page_size`, `total_items`, `total_pages`.
- `facets`: `brands` (`id`, `name`, `count`), `warranties`, `min_price`, `max_price`. Facet tính từ toàn bộ sản phẩm/SKU/thương hiệu đang hiển thị trong danh mục, không co lại theo bộ lọc hiện tại. Danh mục rỗng trả `items: []`, không tự đưa sản phẩm khác vào.

Ảnh mặc định và `layout` chỉ là cách trình bày, không phải thông số của SKU. `layout=photo` là ảnh khung cảnh toàn chiều ngang. `layout=product` áp dụng thống nhất cho mọi danh mục con, giữ nguyên toàn bộ thiết bị ở phía phải trên nền trắng, chữ xanh đậm bên trái; tránh phóng ảnh vuông tới mờ hoặc cắt mất thiết bị. Không thêm gradient/zoom. Ảnh hỏng để nền trung tính, không đổi sang ảnh loại khác.

Lỗi: 404 khi slug không tồn tại, danh mục/cha bị ẩn hoặc xóa; 422 khi query sai kiểu/phạm vi; 405 với method không hỗ trợ. Danh mục mới chưa có ảnh riêng có thể kế thừa ảnh nhóm cha hoặc để nền trung tính, rồi được bổ sung qua admin. Tất cả 95 danh mục con tại thời điểm triển khai đã có ảnh riêng.

## Quản trị banner

ADMIN → Catalog → Danh mục → **Trang danh mục và ảnh đầu trang** → chọn danh mục.

- `GET /api/admin/categories/{id}/presentation`: đọc metadata, gồm ảnh có hiệu lực và giá trị đã lưu.
- `PATCH /api/admin/categories/{id}/presentation`: sửa một hoặc nhiều trường bên dưới, chỉ ADMIN; session + CSRF theo middleware chung. Body JSON object tối đa 16 KiB.

```json
{"description":"Khám phá máy vắt cam cho căn bếp của bạn.","image_position":"right center"}
```

Các trường được phép: `description` (1000 ký tự), `image_url` (500), `image_position` (30), `source_url` (1000), `credit` (255). Tất cả là string. Bỏ trường khỏi PATCH giữ nguyên giá trị trước đó. `image_url: ""` khôi phục ảnh mặc định. `image_position` gồm hai thành phần như `right center`, `center 60%`, `50% 80%`.

Tải JPEG/PNG/WebP tối đa 5 MB qua `POST /api/uploads/images` với `type=banners` trước, sau đó lưu `image_url` trả về. Backend chỉ nhận ảnh upload banner có thật hoặc ảnh mặc định đã phân phối; không nhận URL ảnh ngoài tùy ý, đường dẫn bất kỳ hoặc scheme nguy hiểm. Ảnh upload được lưu dưới dạng đường dẫn tương đối để không gắn cứng host phát triển. Danh mục con ưu tiên ảnh riêng thiết bị trên nền trắng, cạnh dài >=800px; ảnh khung cảnh nhóm cha ưu tiên ngang >=1920px; điền nguồn/tác giả phù hợp quyền sử dụng ảnh.

Mỗi lần sửa banner khóa bản ghi danh mục, lưu metadata và audit `CATEGORY_PRESENTATION_UPDATED` trong cùng transaction. Audit lỗi sẽ rollback; không ghi tên/slug/trạng thái, sản phẩm, tài khoản hoặc đơn hàng. Lỗi admin: 400 JSON hỏng; 401 chưa đăng nhập; 403 sai role/CSRF; 404 ID không tồn tại/đã xóa; 413 body lớn; 422 dữ liệu sai/trường ngoài danh sách.

## Source và dữ liệu

`CategoryPage.jsx` → `ProductListPage.jsx` → `use-product-list.js` → `category-page-service.js` → routes/controller/service/model `category-page-*` → MySQL. `StorefrontPageHero.jsx` dùng tên/mô tả/ảnh API để dựng breadcrumb và header; `category-path.js` dùng cho menu/trang chủ. Link cũ `/products?category=<id hoặc slug>` được chuyển sang route mới. Footer dùng route mới trực tiếp. Trang `/products/:id` tiếp tục là chi tiết SKU/sản phẩm.

Migration [031_category_presentations.sql](../../server/db/migrations/031_category_presentations.sql) chỉ thêm metadata tùy chọn, đã đăng ký trong `setup.php`; xem [database](../database/CATEGORY-PAGES.md). Nguồn ảnh và độ phân giải nằm ở [category-product-photos.json](../../server/config/category-product-photos.json) và [hướng dẫn ảnh](../guide/HOME-CATEGORY-PHOTOS.md).

## Kiểm tra

`npm test` trong `client` có test adapter API, đường dẫn bất kỳ và menu danh mục ẩn. `php server/tests/api-allowed-methods.test.php` kiểm method map; `php server/tests/db-setup.test.php` kiểm đăng ký migration.

Test MySQL bên dưới chỉ kết nối DB trống `homecare_category_test` trong container riêng không mở cổng, không kết nối MySQL đồ án. Từ gốc repo, chạy lần lượt và chờ `mysqladmin ping` thành công trước bước PHP. Image API có sẵn sau `docker compose build api`. Thay đường dẫn mount bằng đường dẫn checkout của bạn.

```powershell
docker run -d --name homecare-category-test-db --network none -e MYSQL_ALLOW_EMPTY_PASSWORD=yes -e MYSQL_DATABASE=homecare_category_test mysql:8.4
docker exec homecare-category-test-db mysqladmin ping --silent
docker run --rm --network container:homecare-category-test-db --mount "type=bind,source=$((Get-Location).Path),target=/workspace,readonly" -w /workspace -e CATEGORY_PAGE_TEST=isolated -e DB_HOST=127.0.0.1 -e DB_PORT=3306 -e DB_NAME=homecare_category_test -e DB_USER=root -e DB_PASSWORD= is207r12-website-ban-do-gia-dung-api php -d display_errors=1 server/tests/category-pages.test.php
docker rm -f -v homecare-category-test-db
```

Test phủ FitCheck theo chủ sở hữu, kết hợp bộ lọc và chặn ghi đè scope/ID, ID hồ sơ sai, quyền CUSTOMER; scope cố định, giá sale, facet/ẩn thương hiệu/SKU, phân trang, rỗng/404, dữ liệu sai, role, round trip banner và rollback audit. Build và SSR không thay thế kiểm tra giao diện thật trên trình duyệt. Có thể mở lần lượt Máy giặt / Máy vắt cam / Mặt nạ chăm sóc da, kiểm ảnh/tiêu đề/breadcrumb; chọn rồi xóa bộ lọc để xác nhận vẫn ở cùng loại; kiểm điện thoại và thao tác upload/lưu trong admin.
