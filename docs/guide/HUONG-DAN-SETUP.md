# Hướng dẫn setup HomeCare từ đầu đến cuối

Tài liệu này dẫn một người chưa từng chạy dự án đi từ máy trống đến lúc đăng nhập được và dùng thử các luồng chính. Soạn ngày 17/12/2026 theo nhánh `develop` (commit `eef94e5`). Hướng dẫn chạy bằng **Docker Compose** (khuyến nghị, ít lỗi nhất); mục 9 là cách chạy **không dùng Docker** trên Windows.

> Máy đã chạy dự án trước 18/12/2026: làm theo mục 1 của [`HUONG-DAN-SAU-RA-SOAT-18-12.md`](HUONG-DAN-SAU-RA-SOAT-18-12.md) để áp migration 029 và seed 018.

## 1. Tổng quan

| Thành phần | Công nghệ | Cổng |
| --- | --- | --- |
| Giao diện (`client/`) | React 19 + Vite 7 + Tailwind 4 | 5173 |
| API (`server/`) | PHP 8.3 thuần + Apache, PDO | 8080 |
| Cơ sở dữ liệu | MySQL 8.4 | 3306 |
| Job nền | `reminders` (nhắc bảo trì/bảo hành), `payment-expiry` (hết hạn thanh toán) | không mở cổng |

Compose gồm 5 dịch vụ: `db`, `api`, `reminders`, `payment-expiry`, `client`. Compose **không tự áp migration/seed**: bạn chạy bằng script `setup.php` ở bước 5.

## 2. Cần cài trước

| Công cụ | Ghi chú |
| --- | --- |
| Git | Lấy mã nguồn |
| Docker Desktop (Windows/macOS) hoặc Docker Engine + Compose v2 | Phải **đang chạy** trước khi gõ lệnh `docker` |
| Chrome hoặc Edge | Để dùng thử giao diện |
| Node.js 20+ (tùy chọn) | Chỉ cần nếu chạy test client hoặc script API trên máy (`node --test`, `scripts/*.mjs`) |

Kiểm tra nhanh:

```powershell
git --version
docker --version
docker compose version
```

Trên Windows, Docker Desktop đôi khi tự tắt; nếu lệnh `docker` báo không kết nối được, mở lại Docker Desktop rồi chờ biểu tượng chuyển sang trạng thái chạy.

## 3. Lấy mã nguồn

```powershell
git clone https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung.git
cd IS207.R12-Website-ban-do-gia-dung
git checkout develop
```

Quy ước nhóm: nhánh làm việc `feature/<module>-<tên>` hoặc `fix/<tên>`, mở PR vào `develop`, **không push thẳng** `main`/`develop` (xem `docs/guide/GIT-WORKFLOW.md`).

## 4. Tạo file `.env`

Sao chép mẫu rồi sửa. `.env` **không được commit**.

```powershell
Copy-Item .env.example .env
```

Mở `.env` và đặt tối thiểu các giá trị sau (thay mật khẩu bằng chuỗi riêng của bạn):

```dotenv
APP_ENV=development
APP_URL=http://localhost:8080
CLIENT_URL=http://localhost:5173

# Bật giỏ hàng, đơn, thanh toán, trả hàng, wishlist (mặc định disabled sẽ trả 503)
ORDER_STORAGE_MODE=mysql

DB_HOST=db
DB_PORT=3306
DB_NAME=household_ecommerce
DB_USER=app_user
DB_PASSWORD=<mat-khau-rieng>
DB_ROOT_PASSWORD=<mat-khau-root-rieng>

JWT_SECRET=<chuoi-ngau-nhien-dai>

# Phí giao hàng (VND). Để trống thì checkout từ chối tính phí.
CHECKOUT_SHIPPING_VND=30000
CHECKOUT_FREE_SHIPPING_MIN_VND=500000
STORE_NAME=HomeCare
STORE_ADDRESS=Dia chi cua hang
STORE_PHONE=0900000000
```

Ý nghĩa các nhóm còn lại:

| Biến | Khi nào cần |
| --- | --- |
| `BANK_TRANSFER_BIN`, `BANK_TRANSFER_ACCOUNT_NO`, `BANK_TRANSFER_ACCOUNT_NAME` | Muốn bật thanh toán chuyển khoản (hiện mã QR). Giá trị giả đủ để demo, ví dụ BIN `970436`. Để trống thì phương thức này bị tắt |
| `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_RETURN_URL` | Muốn thử VNPay Sandbox (cần tài khoản sandbox). Để trống thì VNPay bị tắt |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME`, `MAIL_ENCRYPTION` | Muốn gửi thư thật (cảnh báo đổi email). Không cấu hình thì hệ thống vẫn chạy, chỉ bỏ qua việc gửi thư |
| `REVIEW_MAX_IMAGES`, `RETURN_MAX_IMAGES`, `RETURN_WINDOW_DAYS` | Giới hạn ảnh đánh giá/trả hàng và số ngày được trả (mặc định 5, 5, 14) |

Lưu ý bảo mật: không commit `.env`, không dán khóa VNPay/mật khẩu SMTP lên chat hoặc PR. `APP_ENV=production` tắt mã khôi phục mật khẩu hiển thị trên trang; môi trường học tập giữ `development`.

## 5. Khởi động và dựng database

### 5.1 Chạy các container

```powershell
docker compose up -d --build
```

Lần đầu mất vài phút (build ảnh PHP, tải MySQL, `npm install` trong container `client`). Kiểm tra:

```powershell
docker compose ps
```

`db` phải ở trạng thái `healthy`. Container `client` cần thêm thời gian để cài gói; xem tiến trình bằng `docker compose logs -f client` đến khi thấy dòng Vite báo địa chỉ `http://localhost:5173`.

### 5.2 Áp migration và seed

Mỗi lệnh dưới đây chạy một lần, theo đúng thứ tự:

```powershell
docker compose exec api sh -c 'php db/setup.php migrate --database="$DB_NAME"'
```

```powershell
docker compose exec api sh -c 'php db/setup.php seed --database="$DB_NAME"'
```

```powershell
docker compose exec api sh -c 'php db/setup.php status --database="$DB_NAME"'
```

Đạt khi lệnh cuối báo **"Schema đầy đủ."** và mọi migration/seed ở trạng thái "đã áp". Seed nạp tài khoản demo, ~620 sản phẩm, đơn hàng mẫu, dữ liệu cho thuê và bảo hành.

Script `setup.php` an toàn: bắt buộc `--database` khớp `DB_NAME`, từ chối `DROP`/`TRUNCATE`, chạy lại không áp trùng. Nếu DB đã có dữ liệu thật, nó đòi `--backup-confirmed` sau khi bạn sao lưu.

### 5.3 Kiểm tra chạy được

```powershell
curl http://localhost:8080/auth/me
```

Kết quả mong đợi: JSON `success: true` với `user: null`. Mở `http://localhost:5173` thấy trang chủ HomeCare.

## 6. Tài khoản demo

Mật khẩu chung: `Demo@1234567890!`. Tất cả vai trò đăng nhập ở **một cổng**: `http://localhost:5173/login`; hệ thống chuyển về đúng trang của vai trò.

| Vai trò | Email | Trang đích |
| --- | --- | --- |
| CUSTOMER | `customer.homecare@gmail.com` | `/account` |
| ADMIN | `admin.homecare@gmail.com` | `/admin` |
| SALES | `sales.homecare@gmail.com` | `/sales` |
| WAREHOUSE | `warehouse.homecare@gmail.com` | `/warehouse` |
| TECHNICIAN | `technician.homecare@gmail.com` | `/technician` |

Khách demo khác: `lan.tran.homecare@gmail.com`, `hung.le.homecare@gmail.com`, `ha.pham.homecare@gmail.com`, `tuan.vo.homecare@gmail.com`, `mai.dang.homecare@gmail.com`, `khoa.bui.homecare@gmail.com`, `yen.hoang.homecare@gmail.com`.

Các địa chỉ `*.homecare@gmail.com` là địa chỉ Gmail thật có thể thuộc người khác: **đừng bật SMTP trên DB demo** trừ khi bạn kiểm soát việc gửi thư. Tài khoản chỉ dùng trên môi trường phát triển, không đưa lên production. Muốn tạo khách mới, vào `/register` (chỉ nhận email `@gmail.com` hoặc `@gm.uit.edu.vn`).

Quy tắc khi đăng nhập:

- Luôn dùng `localhost`, **không trộn** `127.0.0.1`, nếu không cookie phiên bị mất.
- Sai mật khẩu 5 lần khóa tài khoản 15 phút; nếu 30 tài khoản khác nhau bị sai trong 15 phút từ cùng một IP thì chặn IP đó; sai nhiều lần trên một tài khoản chỉ khóa tài khoản đó, không chặn các máy khác cùng Wi-Fi. Đăng nhập quá 10 lần/phút trả 429.
- Cần hai vai trò cùng lúc: dùng cửa sổ thường và cửa sổ ẩn danh.

## 7. Dùng thử nhanh các luồng chính

1. **Mua hàng (khách):** đăng nhập `customer.homecare@gmail.com`, thêm sản phẩm vào giỏ, nhập mã `KHAITRUONG10`, chọn địa chỉ và thanh toán COD, đặt hàng.
2. **Xử lý đơn (SALES):** đăng nhập `sales.homecare@gmail.com` ở cửa sổ ẩn danh, mở `/sales/orders`, chuyển đơn qua xác nhận → chuẩn bị → đang giao → đã giao (tick "đã thu tiền COD") → hoàn thành.
3. **Sau mua:** khách vào `/account/devices` xem thiết bị và lịch bảo trì, `/account/warranty` xem phiếu bảo hành `BH-…`, đánh giá sản phẩm ở trang chi tiết.
4. **Bảo hành:** khách tạo yêu cầu ở `/account/warranty`; SALES tiếp nhận và phân công; TECHNICIAN chẩn đoán/sửa ở `/technician`; WAREHOUSE xuất máy đổi ở `/warehouse/warranty`.
5. **Cho thuê:** khách vào `/rentals` chọn máy và ngày; SALES xác nhận, WAREHOUSE bàn giao/thu hồi/kiểm tra rồi hoàn cọc ở `/sales/rentals` và `/warehouse/rentals`.
6. **Quản trị:** ADMIN dùng `/admin/products` (catalog), `/admin/vouchers`, `/admin/users`, `/admin/reports` (báo cáo, xuất CSV), `/admin/audit-logs`, `/admin/fit-rules`, `/admin/care-rules`, `/admin/chatbot-faqs`.

Kịch bản test chi tiết cho 4 người nằm ở `docs/testing/KICH-BAN-TEST-4-NGUOI.md`.

## 8. Lệnh thường dùng

| Việc | Lệnh |
| --- | --- |
| Xem log API | `docker compose logs -f api` |
| Khởi động lại API sau khi đổi `.env` | `docker compose up -d api` |
| Dừng tất cả (giữ dữ liệu) | `docker compose stop` |
| Chạy lại | `docker compose up -d` |
| Vào MySQL | `docker compose exec db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" household_ecommerce'` |
| Sao lưu DB | `docker compose exec db sh -c 'mysqldump --no-tablespaces --single-transaction -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' > backup.sql` |
| Test client | `cd client; npm install; node --test --test-concurrency=1` (xem mục 10) |
| Test đơn/thanh toán trên MySQL cô lập | `node server/tests/run-order-mysql-tests.mjs --docker` |
| Test bảo hành/sửa chữa | `node server/tests/run-warranty-mysql-tests.mjs` |
| Test API (cần API đang chạy trên DB đã seed) | `$env:API_TEST_URL="http://localhost:8080"; node --test scripts/auth-profile-api.test.mjs` |

**Không** dùng `docker compose down -v` (xóa luôn dữ liệu MySQL) và không DROP/TRUNCATE DB dùng chung. Các bộ test MySQL cô lập tự tạo DB riêng và dọn sau khi chạy, không đụng DB của bạn.

Các script API trong `scripts/*.test.mjs` tạo và sửa dữ liệu (tài khoản, đơn, giá), nên chỉ chạy trên DB thử nghiệm mới seed, không chạy trên DB đang có dữ liệu bạn muốn giữ.

## 9. Chạy không dùng Docker (Windows)

Chỉ làm khi không dùng được Docker. Cần MySQL 8 cài sẵn, PHP 8.3 CLI (có `pdo_mysql`, `mbstring`, `fileinfo`, `gd`) và Node.js 20+.

1. Tạo database và tài khoản ứng dụng bằng MySQL Workbench với tài khoản quản trị của bạn:

   ```sql
   CREATE DATABASE homecare_local CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'homecare_app'@'localhost' IDENTIFIED BY 'DAT_MAT_KHAU_RIENG';
   GRANT SELECT, INSERT, UPDATE, DELETE ON homecare_local.* TO 'homecare_app'@'localhost';
   ```

2. Tạo `.env` ở gốc repo với `DB_HOST=127.0.0.1`, `DB_NAME=homecare_local`, `DB_USER=homecare_app`, `ORDER_STORAGE_MODE=mysql` và các giá trị ở mục 4 (`DB_HOST=db` chỉ dùng trong Docker).
3. Áp migration/seed bằng tài khoản có quyền `CREATE/ALTER/INDEX` (đặt tạm `DB_USER`/`DB_PASSWORD` của tài khoản đó trong phiên PowerShell):

   ```powershell
   php server/db/setup.php migrate --database=homecare_local
   php server/db/setup.php seed --database=homecare_local
   php server/db/setup.php status --database=homecare_local
   ```

4. Chạy API (giữ cửa sổ này mở; dừng bằng Ctrl+C):

   ```powershell
   powershell -NoProfile -File .\scripts\start-api.ps1
   ```

   Script đọc `.env`, tự nạp các extension PHP có sẵn và mở API ở `http://localhost:8080`. Đặt `PHP_BIN` nếu `php` không nằm trong PATH.

5. Chạy giao diện ở cửa sổ khác:

   ```powershell
   cd client
   npm install
   npm run dev
   ```

   Giao diện gọi API theo `VITE_API_URL` (mặc định `http://localhost:8080`); nếu cần đổi, tạo `client/.env.local` (không commit).

Chạy theo cách này, hai job nền không tự chạy. Khi cần: `php server/scripts/send-reminders.php` (nhắc bảo trì/bảo hành) và `php server/scripts/expire-payments.php` (hủy thanh toán quá hạn, trả lại tồn và lượt voucher; trong Docker job này lặp mỗi 5 phút).

## 10. Lỗi thường gặp

| Triệu chứng | Nguyên nhân và cách xử lý |
| --- | --- |
| `docker` báo không kết nối được đến Docker API | Docker Desktop chưa chạy hoặc đã tự tắt: mở lại, chờ trạng thái chạy |
| `http://localhost:5173` từ chối kết nối | Container `client` chưa chạy hoặc đang `npm install`: `docker compose ps`, `docker compose logs -f client`; hoặc `docker compose up -d client` |
| Cổng 5173/8080/3306 đã bị chiếm | Có chương trình khác (ví dụ Vite của dự án khác) đang dùng cổng: tắt nó, hoặc đổi cổng ở `docker-compose.yml`. Không tắt tiến trình bạn không khởi động |
| Mở trang thấy dữ liệu rỗng, giỏ/đơn báo 503 | `ORDER_STORAGE_MODE` còn `disabled`: đặt `mysql` trong `.env` rồi `docker compose up -d api` |
| Đăng nhập báo sai mật khẩu với tài khoản demo | DB seed cũ còn email `@example.test`: chạy câu vá `server/db/patches/001_demo_emails_gmail.sql` (xem `server/db/README.md`) hoặc dựng DB mới |
| Đăng nhập 429 | Đã chạm giới hạn đăng nhập (30 tài khoản sai/15 phút trên một IP, 10 lần/phút): chờ 15 phút |
| Vừa đăng nhập đã bị đăng xuất | Đang trộn `localhost` và `127.0.0.1`: dùng một địa chỉ duy nhất, ưu tiên `localhost` |
| Lỗi CORS / API từ chối nguồn lạ | `CLIENT_URL` không khớp địa chỉ bạn mở trình duyệt; có thể liệt kê nhiều nguồn cách nhau dấu phẩy, ví dụ `http://localhost:5173,http://localhost:5175` |
| Chạy API trực tiếp báo `DB_HOST=db` không phân giải | `db` chỉ tồn tại trong Docker: đặt `DB_HOST=127.0.0.1` |
| `npm test` báo lỗi `ENOENT`/`EPERM` ở `.vite/deps` | Container `client` và máy bạn cùng ghi vào `client/node_modules/.vite`: chạy `docker compose stop client` trước khi test, hoặc `node --test --test-concurrency=1`; xong `docker compose start client` |
| Test PHP chạy CLI thoát mã 255 mà không in lỗi | Hiển thị lỗi PHP đã tắt trong `server/upload.ini`; kiểm tra mã thoát (`echo $?`) và dòng `PASS` thay vì chờ thông báo lỗi |
| Trên Git Bash, lệnh `docker` với đường dẫn container bị đổi thành đường dẫn Windows | Đặt `export MSYS_NO_PATHCONV=1` trước khi chạy, hoặc dùng PowerShell |
| Ảnh sản phẩm hiện khung rỗng | Ảnh demo lấy từ CDN bên ngoài, có thể chập chờn; giao diện tự thử lại một lần rồi dùng ảnh thay thế |
| Thanh toán chuyển khoản/VNPay không có trong danh sách | Chưa điền `BANK_TRANSFER_*` hoặc `VNPAY_*` trong `.env` (xem mục 4); sau khi sửa phải `docker compose up -d api` |
| Trang Bảo hành báo "Dịch vụ dữ liệu chưa sẵn sàng" | DB thiếu migration 028 hoặc seed bảo hành: chạy lại `setup.php status`, rồi `migrate` và `seed` |

## 11. Cấu trúc thư mục cần biết

```text
.
├── client/            # React + Vite (src/pages, components, services, tests)
├── server/            # PHP REST API
│   ├── index.php      # router, CORS, session, CSRF
│   ├── routes/ controllers/ services/ models/
│   ├── db/            # setup.php, migrations/, seeds/, patches/, README.md
│   ├── scripts/       # job nền
│   └── tests/         # test PHP + runner MySQL cô lập
├── database/          # schema_database.sql (baseline)
├── scripts/           # start-api.ps1, test API *.mjs
├── docs/              # api/, database/, guide/, plan/, testing/ ...
├── docker-compose.yml
└── .env.example
```

Luồng một yêu cầu: `index.php` → `routes/` → `controllers/` → `services/` → `models/` (PDO) → MySQL. Khi đổi API hoặc schema, cập nhật `docs/api/`, `docs/database/` và `server/db/README.md`; migration mới đánh số từ **029** và phải thêm vào `setupMigrations()` trong `setup.php` (test `server/tests/db-setup.test.php` báo lỗi nếu quên).

## 12. Đọc tiếp

- `AGENTS.md`, `CLAUDE.md`: quy tắc mã nguồn, bảo mật, Git, commit.
- `server/db/README.md`: thứ tự migration/seed, sao lưu, vá DB cũ.
- `docs/guide/GIT-WORKFLOW.md`: quy trình nhánh và PR.
- `docs/api/`: tài liệu API từng module (`AUTH-PROFILE.md`, `RENTAL.md`, `WARRANTY-REPAIR.md`, `PAYMENT-LEDGER.md` ...).
- `docs/testing/KICH-BAN-TEST-4-NGUOI.md`: kịch bản kiểm thử theo vai trò.
