# Metadata trang danh mục

Migration `server/db/migrations/031_category_presentations.sql` bổ sung quan hệ `categories 1 — 0..1 category_presentations`; không thay ID hay cấu trúc sản phẩm/SKU hiện tại. Bảng được tạo bằng InnoDB/utf8mb4 và đăng ký trong sổ migration `server/db/setup.php`.

| Cột | Kiểu | Mục đích |
| --- | --- | --- |
| category_id | BIGINT UNSIGNED PK/FK → categories.id | Một cấu hình cho mỗi danh mục |
| description | VARCHAR(1000), mặc định rỗng | Mô tả đầu trang; rỗng dùng mô tả mặc định theo tên |
| image_url | VARCHAR(500), mặc định rỗng | Ảnh upload banner; rỗng dùng ảnh mặc định theo slug |
| image_position | VARCHAR(30), mặc định center center | Căn ảnh an toàn qua CSS object-position |
| source_url / credit | VARCHAR(1000) / VARCHAR(255) | Nguồn và tác giả ảnh |
| updated_by | BIGINT UNSIGNED NULL FK → users.id | ADMIN sửa gần nhất |
| updated_at | TIMESTAMP | Thời điểm sửa |

Không cần seed hàng trăm metadata: cấu hình ảnh theo slug phân phối trong `server/config/category-photos.php` và `category-product-photos.json`, ảnh cục bộ ở `client/public/categories` và `client/public/category-banners`. Mỗi danh mục đang có ảnh riêng; danh mục mới vẫn chạy được trước khi admin tải banner. Thay ảnh/mô tả không sửa danh mục gốc hoặc dữ liệu giao dịch.

Trước khi nâng DB đang dùng phải backup. Với DB có các migration trước đó đầy đủ, áp qua `setup.php migrate --database=<DB_NAME> --backup-confirmed`; đọc `status` trước để biết toàn bộ migration đang chờ. Không reset hoặc seed lại catalog/tài khoản chỉ để thêm banner. Trên máy triển khai tác vụ này chỉ migration 031 đã được áp riêng và ghi sổ sau backup, các migration không liên quan đang chờ được giữ nguyên.

API và cách kiểm tra: [CATEGORY-PAGES.md](../api/CATEGORY-PAGES.md). Banner bị xóa mềm cùng danh mục thông qua truy vấn `categories.is_deleted`; không xóa vật lý dữ liệu cũ. Ghi audit và metadata cùng transaction để truy vết người sửa.
