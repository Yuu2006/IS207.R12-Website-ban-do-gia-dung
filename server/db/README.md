# Database

Baseline là `database/schema_database.sql` ở gốc repo; các thay đổi sau đó nằm trong `server/db/migrations/`, dữ liệu phát triển trong `server/db/seeds/`. Baseline còn chứa bảng phạm vi cũ (sửa chữa, kỹ thuật viên, nhà cung cấp…): giữ nguyên, không triển khai, không xóa. Sơ đồ quan hệ: [docs/database/ERD.md](../../docs/database/ERD.md). Catalog và kho: [docs/database/CATALOG-INVENTORY.md](../../docs/database/CATALOG-INVENTORY.md).

## Dựng hoặc nâng cấp database bằng script (khuyến nghị)

`server/db/setup.php` áp baseline, migration và seed theo đúng thứ tự, ghi từng file đã áp vào bảng `schema_migrations` (tên, checksum, thời điểm). Chạy lại không làm gì thêm. Với database cũ chưa có bảng này, script nhận ra phần đã áp qua dấu hiệu bảng/cột/index và chỉ **ghi sổ** (ADOPTED), không chạy lại.

| Lệnh | Tác dụng |
| --- | --- |
| `status` | Liệt kê từng migration/seed: đã áp, đã có trên DB nhưng chưa ghi sổ, CHƯA ÁP. Thoát mã 2 nếu còn migration chưa áp. |
| `migrate` | Ghi sổ phần đã có, áp phần còn thiếu theo thứ tự. |
| `seed` | Nạp seed phát triển (cần migrate xong trước). Seed 011 chỉ nạp nếu file có trên máy. |

An toàn:
- `--database=TEN` bắt buộc và phải trùng `DB_NAME`, tránh chạy nhầm database.
- Database đã có dữ liệu (tài khoản/sản phẩm/đơn) thì script từ chối áp cho đến khi bạn sao lưu và thêm `--backup-confirmed`.
- Script từ chối mọi câu `DROP DATABASE/TABLE`, `TRUNCATE`; không tự chạy khi app khởi động.
- MySQL DDL tự commit: nếu một file lỗi giữa chừng, script dừng và không ghi sổ file đó. Khôi phục từ bản sao lưu rồi chạy lại.

### Với Docker Compose

```bash
docker compose up -d
docker compose exec api sh -c 'php db/setup.php status --database="$DB_NAME"'
docker compose exec db sh -c 'mysqldump --no-tablespaces --single-transaction -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' > backup-$(date +%Y%m%d).sql
docker compose exec api sh -c 'php db/setup.php migrate --database="$DB_NAME" --backup-confirmed'
docker compose exec api sh -c 'php db/setup.php seed --database="$DB_NAME"'
```

Container `api` mount `./database` (chỉ đọc) để đọc baseline. Không đưa file backup vào Git. Sau khi migrate, đặt `ORDER_STORAGE_MODE=mysql` trong `.env` rồi `docker compose up -d api` để bật giỏ hàng, đơn, wishlist, trả hàng.

### PHP chạy trực tiếp (Windows/macOS/Linux)

Đặt `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` (tài khoản có quyền CREATE/ALTER/INDEX), rồi từ gốc repo:

```bash
php server/db/setup.php status --database=homecare_local
php server/db/setup.php migrate --database=homecare_local
php server/db/setup.php seed --database=homecare_local
```

PHP cần extension `pdo_mysql`. Sao lưu bằng `mysqldump` hoặc MySQL Workbench (Server → Data Export) trước khi `migrate` trên database đã có dữ liệu.

## Thứ tự áp dụng

Script dùng đúng thứ tự này; khi áp thủ công (Workbench, `mysql < file`) cũng giữ nguyên thứ tự và **mỗi file chỉ một lần**.

| # | File | Nội dung |
| --- | --- | --- |
| 1 | `database/schema_database.sql` | Baseline |
| 2 | `migrations/008_product_attributes.sql` | Thuộc tính động theo danh mục |
| 3 | `migrations/009_product_attribute_values.sql` | Giá trị thuộc tính của sản phẩm |
| 4 | `migrations/008_order_runtime.sql` | Snapshot/version/kho của đơn, idempotency, yêu cầu trả hàng (hai file 008 độc lập nhau) |
| 5 | `migrations/010_auth_profile.sql` | Unique phone, ngày sinh, khóa đăng nhập tạm |
| 6 | `migrations/011_auth_catalog_completion.sql` | Thứ tự danh mục/banner, mô tả thương hiệu, `auth_login_attempts` |
| 7 | `migrations/017_admin_user_management.sql` | ADMIN khóa/mở tài khoản (cần 011) |
| 8 | `migrations/012_decision_tools.sql` | Hồ sơ phòng, FitCheck, TCO, thiết bị và bảo trì, `decision_events` |
| 9 | `migrations/013_fit_rule_versions.sql` | Version/audit quy tắc FitCheck (cần 012) |
| 10 | `migrations/014_payment_ledger.sql` | Version giỏ, lượt voucher, giới hạn voucher theo khách, sổ cái và chứng từ thanh toán |
| 11 | `migrations/015_return_refund_reporting.sql` | Duyệt trả hàng, hoàn tiền mô phỏng, CSV doanh thu |
| 12 | `migrations/016_care_rule_supplies.sql` | SKU vật tư cho quy tắc bảo trì (cần 012) |
| 13 | `migrations/018_chatbot_faqs.sql` | FAQ chatbot do ADMIN duyệt |
| 14 | `migrations/019_wishlists.sql` | Danh sách yêu thích |
| 15 | `migrations/020_query_indexes.sql` | Index cho dashboard/CSV (đã kiểm bằng EXPLAIN) |
| 16 | `migrations/021_installation_checklists.sql` | FIT-02: checklist khách/sản phẩm/phòng, version, lịch sử/replay và mốc hoàn tất đầu tiên; cần 012 |
| 17 | `migrations/022_notifications_audit.sql` | Hộp thư thông báo theo người nhận, idempotency và bộ lọc audit (`actor_role`, index) |
| 18 | `migrations/023_owned_device_returns.sql` | Lưu hồ sơ thiết bị đã nhận trả, người nhận, thời điểm và liên kết yêu cầu trả |
| 19 | `migrations/024_product_review_lifecycle.sql` | Bối cảnh đánh giá, ảnh đánh giá, cập nhật 30/90 ngày (REV-03) |
| 20 | `migrations/025_return_line_items.sql` | Dòng hàng/số lượng trả, số lượng bán lại được và ảnh bằng chứng trả hàng |
| 21 | `migrations/026_installation_checklist_reference_photo.sql` | Ảnh tham khảo tùy chọn cho checklist FIT-02 |
| 22 | `migrations/027_rental_system.sql` | Cho thuê ngắn hạn: `rental_configs`, `rental_orders`, items/history/inspections/extensions; thêm `payments.rental_order_id`, `payment_purpose`. Xem [RENTAL](../../docs/api/RENTAL.md) |
| 23 | `migrations/028_warranty_repair.sql` | Bảo hành/sửa chữa WAR-01..08: phiếu gắn thiết bị (`generation`), yêu cầu có `version`/idempotency/một yêu cầu mở, nhật ký, giới hạn tra cứu IP; tạo phiếu bù cho thiết bị đã có. Xem [WARRANTY-REPAIR](../../docs/database/WARRANTY-REPAIR.md) |
| 24 | `migrations/029_auth_otp_requests.sql` | Giới hạn gửi mã OTP quên mật khẩu/đổi email theo tài khoản và IP, dù mở phiên mới. Xem [AUTH-PROFILE](../../docs/api/AUTH-PROFILE.md) |
| 25 | `migrations/029_cod_deposits.sql` | Đặt cọc đơn COD giá trị cao (`orders.deposit_amount`) |
| 26 | `migrations/030_promotions.sql` | Chương trình khuyến mãi (`promotions`, `promotion_items`) đồng bộ giá sale về `product_variants`. Xem [CATALOG-ADMIN-INVENTORY](../../docs/api/CATALOG-ADMIN-INVENTORY.md) |

Seed (chỉ database phát triển): `001_auth_demo_users`, rồi `003` → `010`, `011_catalog_real_images` nếu có, rồi `012_catalog_expansion` (5 nhóm + 92 danh mục + 552 sản phẩm đồ gia dụng theo Điện Máy Xanh, sinh bởi `scripts/generate-catalog-expansion.mjs`). Seed `013_catalog_expansion_images` (chạy sau 012) thêm URL ảnh sản phẩm thật cùng loại từ Điện Máy Xanh cho các sản phẩm của 012 chưa có ảnh (chỉ cho demo; không ghi đè ảnh đã có; 5 danh mục chưa tìm được ảnh phù hợp). Seed `017_warranty_repair` (tài khoản kỹ thuật viên demo, phiếu bảo hành và 3 yêu cầu mẫu; cần migration 028 và seed 010). Seed `018_seed_consistency` (chạy cuối, chạy lại vẫn an toàn) bổ sung `voucher_usages` cho các đơn seed dùng voucher và đưa `HC2026110003` về `PAID` (yêu cầu trả hàng đã duyệt, chờ kho nhận) vì trước đó đơn ghi REFUNDED mà không có dòng hoàn tiền. Seed `020_promotion_festive` tạo chương trình khuyến mãi demo "Mùa lễ hội". Seed `021_backfill_missing_product_images` (idempotent) bổ sung 10 ảnh studio nền trắng (`/uploads/products/*.jpg`) cho 5 danh mục còn thiếu ảnh (`dung-cu-vat-cam`, `khay-ly-lam-da`, `may-massage-chan`, `to-chen-dia`, `vot-muoi`) và xoay vòng ảnh thật cùng danh mục cho các sản phẩm thiếu ảnh khác (như bộ `HC-SAMPLE-*`, lọc bỏ URL gán nhầm ở `quat-dieu-hoa`). DB đã nạp seed cũ chạy `seed --backup-confirmed` để nhận 018–021. Bỏ qua `002_demo_data.sql` (dữ liệu cũ, không còn dùng). Seed 011 thay ảnh placeholder bằng URL ảnh model thật gần nhất (Điện Máy Xanh, chỉ cho demo); chạy sau 005 và không ghi đè ảnh admin đã tải lên.

`seeds/001_auth_demo_users.sql` tạo 4 tài khoản phát triển (`customer.homecare@gmail.com`, `admin.homecare@gmail.com`, `sales.homecare@gmail.com`, `warehouse.homecare@gmail.com`, mật khẩu `Demo@1234567890!`); seed `017` thêm `technician.homecare@gmail.com` (cùng mật khẩu). Không dùng trên production. Không cần seed để đăng ký tài khoản khách thật tại `/register`; DB chưa có đơn sẽ hiển thị trạng thái trống.

Đổi email demo: luật đăng ký chỉ nhận `@gmail.com`/`@gm.uit.edu.vn`, nên 12 tài khoản demo đổi từ `<tên>@example.test` sang `<tên>.homecare@gmail.com`. DB dựng mới từ seed đã đúng. DB **đã seed trước đó** vẫn giữ email cũ (đăng nhập bằng email mới trả 401) và các seed sau tra cứu theo email sẽ không thấy; vá bằng `server/db/patches/001_demo_emails_gmail.sql` (sao lưu trước; chạy lại nhiều lần vẫn an toàn, chỉ đổi đúng 12 tài khoản demo, không đụng tài khoản khác):

```powershell
docker compose exec -T db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" household_ecommerce < /docker-entrypoint-initdb.d/patches/001_demo_emails_gmail.sql'
```

Hoặc dựng lại DB mới. `server/tests/db-setup.test.php` kiểm tra câu vá khớp đúng các tài khoản mà seed tạo.

Seed `015_rentals_demo` (sau 013/014 tùy chọn) bật cho thuê 3 SKU demo (`ML-005-01`, `TL-002-01`, `MG-002-01`), chuyển máy từ tồn bán sang kho thuê có log và tạo 2 đơn thuê mẫu cho `customer.homecare@gmail.com`.

Seed `016_rentals_catalog` (chạy sau 015, idempotent) bật cho thuê thêm tối đa 3 SKU ở mỗi loại trong 13 danh mục đồ dùng ngắn hạn (`tu-lanh`, `may-giat`, `may-lanh`, `tu-dong`, `tivi`, `loa-dan-am-thanh`, `micro`, `may-hut-bui`, `robot-hut-bui`, `may-loc-khong-khi`, `quat-dieu-hoa`, `may-hut-am`, `ghe-massage`, không gồm đồ vệ sinh cá nhân/chăm sóc da): chọn SKU đang bán chưa có `rental_configs` với `stock_quantity >= 3` (ưu tiên tồn cao rồi `sku` tăng dần), chuyển 2 máy sang kho thuê (`RENTAL_POOL_IN`), giữ ít nhất 1 máy để bán, tính giá ngày/tháng/cọc/phí trễ từ `price` với kỳ thuê 2–60 ngày.

Seed `020_promotion_festive` (chạy sau `030_promotions.sql` và seed catalog, idempotent) tạo chương trình mẫu “Khuyến mãi cuối năm – Rộn ràng đón Tết” (`slug = le-hoi-cuoi-nam`, 15/12/2026 – 31/01/2027 giờ VN) với 12 SKU còn hàng giảm cố định 20–50% và đồng bộ `sale_price` về `product_variants`.

Migration mới đánh số từ **031** và phải được thêm vào `setupMigrations()` trong `setup.php` kèm dấu hiệu nhận biết (`probe`); `server/tests/db-setup.test.php` báo lỗi nếu có file migration chưa được liệt kê. 021–026 chỉ thêm bảng/cột/index, không chuyển đổi/xóa dữ liệu cũ; xem [FIT-02](../../docs/api/INSTALLATION-CHECKLIST.md) và [Thông báo & Audit](../../docs/api/NOTIFICATIONS-AUDIT.md).

## Tạo database HomeCare mới trên Windows (không dùng Docker)

Chỉ làm khi **chưa có database HomeCare**. Đăng nhập MySQL Workbench bằng tài khoản quản trị MySQL của chính bạn; không reset mật khẩu root. Nếu tên dưới đây đã tồn tại, dừng lại kiểm tra, không DROP/TRUNCATE hoặc import lại baseline.

```sql
CREATE DATABASE homecare_local CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'homecare_app'@'localhost' IDENTIFIED BY 'REPLACE_WITH_YOUR_PRIVATE_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE ON homecare_local.* TO 'homecare_app'@'localhost';
```

Tài khoản `homecare_app` chỉ có quyền đọc/ghi dữ liệu; chạy `setup.php` (hoặc mở từng file theo bảng thứ tự trong Workbench) bằng tài khoản quản trị. Sau đó tạo `.env` ở gốc repo (không ghi đè secret có sẵn):

```dotenv
APP_ENV=development
CLIENT_URL=http://localhost:5173,http://127.0.0.1:5173
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=homecare_local
DB_USER=homecare_app
DB_PASSWORD=REPLACE_WITH_YOUR_PRIVATE_PASSWORD
ORDER_STORAGE_MODE=mysql
VNPAY_TMN_CODE=
VNPAY_HASH_SECRET=
VNPAY_RETURN_URL=http://localhost:5173/orders/payment-return
CHECKOUT_SHIPPING_VND=30000
CHECKOUT_FREE_SHIPPING_MIN_VND=500000
```

`DB_HOST=db` chỉ dùng trong Docker. Chạy API bằng `powershell -NoProfile -File .\scripts\start-api.ps1` từ gốc repo sau khi đặt `PHP_BIN` hoặc có `php` trong PATH (PHP 8.3 + PDO MySQL); script đọc giá trị `.env` dạng literal, không thực thi nội dung, không in mật khẩu và không chạy migration. Khi tải PHP, dùng [nguồn chính thức](https://windows.php.net/download/) và kiểm tra SHA-256.

Kiểm tra `http://localhost:8080/auth/me`: trả 200 với `user:null` khi chưa đăng nhập. Đăng nhập rồi mở `/orders`: chỉ thấy đơn của tài khoản đó.

## Dữ liệu mô phỏng cho dashboard (`data/dashboard_sample/`)

Dữ liệu mô phỏng nằm **trong `household_ecommerce`** (cùng DB với app). Không còn DB riêng.

Đã gộp bằng `server/db/sample/merge-sample-into-household.sql` (một transaction). Cách gộp: cộng offset cho ID từ `MAX(id)` hiện có, khách mẫu thành `users.id = id - 1000 + MAX`, danh mục trùng slug và thương hiệu trùng tên dùng lại bản ghi có sẵn. Giờ trong CSV đã được đổi sang UTC khi nạp.

Số kiểm chứng sau khi gộp (chỉ tính dòng mới): 400 khách, 2.000 đơn, 4.000 dòng hàng, 2.300 thanh toán, 300 đơn thuê, 575 bảo hành; gross 16.731.579.000 đ, hoàn tiền 487.804.553 đ.

Muốn dựng lại từ đầu: tạo DB `homecare_dashboard_sample` (script nạp chỉ chấp nhận đúng tên này), migrate, nạp seed 001, chạy `server/db/sample/import-dashboard-sample.php`. Sau đó chạy `server/db/sample/merge-sample-into-household.sql`. File SQL gắn cứng tên nguồn `homecare_dashboard_sample` và đích `household_ecommerce`, nên sửa tên trong file trước khi dùng cho DB khác. Script nạp không xóa dữ liệu và từ chối nếu DB đã có sản phẩm hoặc đơn.

## Ghi chú module đơn hàng và thanh toán

- `ORDER_STORAGE_MODE` mặc định `disabled`: giỏ hàng, đơn, wishlist, trả hàng trả 503 cho đến khi đặt `mysql`. Chỉ bật sau khi `setup.php status` báo schema đầy đủ.
- Đơn cũ mặc định `inventory_state=UNTRACKED`; hệ thống không tự đặt RESERVED hoặc hoàn kho. Lịch sử cũ thiếu `actor_role` trả 503 `ORDER_DATA_INCOMPATIBLE` khi xem chi tiết, không suy diễn role.
- Database từng áp `013_checkout_runtime`/`014_vnpay_runtime` của nhánh `users/le-tan-vi` (đã bỏ khi tích hợp) sẽ lỗi trùng cột khi áp 014 hiện tại: sao lưu rồi dựng lại database phát triển đó.
- Trả hàng: SALES từ chối mức `MINOR`, chỉ `MAJOR`/`CRITICAL` chuyển ADMIN duyệt; WAREHOUSE kiểm hàng xong ghi một khoản hoàn tiền mô phỏng cho cả đơn. Không tự nhập lại kho, không gọi ngân hàng.
- VNPay: chỉ dùng thông tin Sandbox; IPN `https://<public-api-host>/payments/vnpay/ipn` đăng ký trong cổng merchant, không đặt trong `.env`. Khi bật VNPay, chạy `php server/commands/expire-vnpay-payments.php` mỗi phút để giải phóng tồn/voucher của phiên thanh toán quá 15 phút. Xem [hướng dẫn thanh toán](../../docs/api/PAYMENT-LEDGER.md).
- Seed `008_orders_payments` trước đây tạo sổ COD của 13 đơn đang mở (HC2026110032-34, 37-41, 44-48) ở trạng thái `PENDING` trong khi đơn là `UNPAID`, nên giao đơn trả 409 `PAYMENT_CONFLICT`. Seed đã sửa thành `UNPAID`; database đã dựng từ seed cũ vá bằng câu sau (chạy lại nhiều lần vẫn an toàn):

  ```sql
  UPDATE payments p JOIN orders o ON o.id = p.order_id SET p.status = 'UNPAID' WHERE p.payment_method = 'COD' AND p.status = 'PENDING' AND o.payment_status = 'UNPAID';
  ```
- Compose mount `server/db` vào `/docker-entrypoint-initdb.d`, nhưng MySQL chỉ chạy file `.sql` ở cấp trên cùng khi volume còn trống, nên migration/seed trong thư mục con **không** tự chạy. Dùng `setup.php`; không xóa volume để ép chạy init.

## Kiểm thử cô lập

- `node server/tests/run-order-mysql-tests.mjs --docker`: chỉ cần Node và Docker Desktop đang chạy; build PHP từ Dockerfile (có pdo_mysql/mbstring), tạo MySQL/PHP riêng không mở cổng và dọn đúng container/volume thử nghiệm. Không dùng Compose/DB đồ án. Bao gồm tuần 4/checklist và kiểm tra đồng thời cùng/khác key.

- `php server/tests/db-setup.test.php`: kiểm bộ tách câu SQL và việc mọi file migration đều có trong `setup.php`. Không cần DB.
- `node server/tests/run-order-mysql-tests.mjs` (cần `PHP_BIN`, `PHP_EXTENSION_DIR` với pdo_mysql/mbstring, `MYSQLD_BIN`): tạo datadir MySQL mới ngoài repo trên cổng ngẫu nhiên khác 3306, áp baseline và migration cần cho từng bộ test (đơn, thanh toán, TCO, bảo trì, chatbot, dashboard, wishlist), rồi dừng và xóa đúng datadir đó. Không kết nối hay reset MySQL đang chạy.
- `test_cart_versions` và adapter SQL trong `server/tests/` chỉ là fixture kiểm thử, không dùng ở runtime.

### 029_cod_deposits.sql

Sau baseline + 008 + 014. Thêm snapshot tiền cọc, trạng thái, hạn 24 giờ, người/thời điểm đối soát vào orders; mặc định 0/NOT_REQUIRED nên không áp hồi tố đơn cũ. Tiền thu/hoàn nằm trong payment_events, không sửa migration cũ. Xem docs/api/COD-DEPOSITS.md; backup trước khi áp trên DB đã có dữ liệu.

### 031_category_presentations.sql

Bổ sung metadata ảnh/mô tả trang riêng theo slug danh mục, FK categories/users. Không seed lại catalog hoặc sửa dữ liệu đăng nhập. Xem [schema](../../docs/database/CATEGORY-PAGES.md) và [API/cách kiểm tra](../../docs/api/CATEGORY-PAGES.md).
