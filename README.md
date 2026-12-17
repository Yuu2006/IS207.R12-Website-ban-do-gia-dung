# IS207.R12 - Website bán đồ gia dụng

Đồ án môn **Phát triển ứng dụng Web - IS207.R12**: website thương mại điện tử bán đồ gia dụng. Repository được tổ chức theo tinh thần repo mẫu `versenilvis/IS207-UIT`, điều chỉnh cho stack **ReactJS + PHP + MySQL** và các module nghiệp vụ trong đặc tả của nhóm.

## Công nghệ
- Frontend: ReactJS (Vite)
- Backend: PHP REST API
- Database: MySQL
- Payment: VNPay
- Deployment/dev: Docker Compose

## Cấu trúc chính

```text
.
├── client/                # React frontend
├── server/                # PHP REST API
├── docs/                  # Tài liệu, ERD, Use Case, API, kế hoạch
├── scripts/               # Script setup/import/export
├── task/                  # Chia task thành viên
├── .env.example
├── .gitignore
├── docker-compose.yml
└── README.md
```

### Frontend (`client/src`)
- `pages/public`: trang chủ, danh sách/chi tiết sản phẩm, so sánh 2–4 sản phẩm, hướng dẫn bảo hành.
- `pages/customer`: giỏ hàng, checkout COD/VNPay, đơn hàng và trả hàng, hồ sơ, địa chỉ, yêu thích, thông báo, không gian & FitCheck/TCO, thiết bị của tôi.
- `pages/admin`: catalog, voucher, người dùng, quy tắc FitCheck, chu kỳ bảo trì, FAQ chatbot, kiểm duyệt đánh giá, báo cáo, nhật ký hoạt động.
- `pages/sales`: xử lý đơn, phân loại trả hàng.
- `pages/warehouse`: tồn kho, nhật ký kho, nhận hàng trả.
- `components/chatbot`: UI chatbot theo quy tắc và thẻ gợi ý/so sánh sản phẩm.
- `services`: lớp gọi API theo domain.

### Backend (`server`)
- `controllers`: nhận request/response, không chứa business logic dài.
- `services`: xử lý nghiệp vụ, transaction, điều phối nhiều model.
- `models`: truy vấn DB theo domain.
- `routes`: khai báo endpoint.
- `middleware`: auth, kiểm tra vai trò cố định, validation, upload, rate limit.
- `config`: DB, CORS, app config, VNPay, email.
- `db`: migration, seed và `setup.php` (áp migration/seed theo thứ tự, ghi sổ `schema_migrations`).
- `scripts`: job nền `send-reminders.php` (nhắc bảo trì/bảo hành) và `expire-payments.php` (hết hạn VNPay).
- `utils`: response helper, validator, logger, pagination...

## Quy ước branch
- `main`: bản ổn định
- `develop`: tích hợp chung
- `feature/<module>-<name>`: phát triển chức năng
- `fix/<name>`: sửa lỗi

Ví dụ: `feature/product-filter`, `feature/vnpay-payment`, `fix/partial-refund-status`.

## Module nghiệp vụ (MVP)
Năm vai trò cố định: CUSTOMER, ADMIN, SALES, WAREHOUSE, TECHNICIAN.

P0, luồng mua hàng:
1. Tài khoản, hồ sơ, địa chỉ
2. Danh mục, thương hiệu, sản phẩm, SKU, thông số động
3. Tìm kiếm/lọc, yêu thích, đánh giá (kèm kiểm duyệt)
4. Giỏ hàng, một voucher mỗi đơn, checkout COD và VNPay Sandbox
5. Đơn hàng, hủy, trả hàng và hoàn tiền mô phỏng (kể cả hoàn một phần)
6. Tồn kho có lịch sử điều chỉnh
7. Thông báo trong web, dashboard, CSV doanh thu, nhật ký hoạt động (audit)

P1, hỗ trợ lựa chọn và sau mua: hồ sơ phòng và FitCheck Lite, TCO 1/3/5 năm, checklist giao lắp FIT-02, Thiết bị của tôi và lịch bảo trì, chatbot theo quy tắc (không LLM) và so sánh 2–4 sản phẩm, đánh giá theo bối cảnh 30/90 ngày.

Ngoài MVP: sửa chữa/kỹ thuật viên, nhà cung cấp/phiếu nhập, phân quyền động, serial bắt buộc. `database/schema_database.sql` và một vài thư mục rỗng (ví dụ `pages/technician`) còn lại từ phạm vi cũ; giữ nguyên, không phát triển thêm.

## Khởi chạy dự án

Demo riêng, bộ hồi quy, kịch bản demo, checklist nghiệm thu và giới hạn MVP: [hướng dẫn bàn giao tuần 4](docs/guide/WEEK-4-HANDOFF.md).

Dựng máy mới bằng Docker Compose (đã thử từ đầu ngày 07/12/2026):
1. Copy `.env.example` thành `.env`, đổi mật khẩu DB và đặt `ORDER_STORAGE_MODE=mysql` để bật giỏ hàng, đơn, trả hàng và các job nền.
2. `docker compose up -d --build` (db :3306, api :8080, client :5173, cùng hai job `reminders` và `payment-expiry`).
3. Dựng schema và dữ liệu demo bằng `setup.php` (không áp baseline thủ công):
   ```bash
   docker compose exec api sh -c 'php db/setup.php migrate --database="$DB_NAME"'
   docker compose exec api sh -c 'php db/setup.php seed --database="$DB_NAME"'
   docker compose exec api sh -c 'php db/setup.php status --database="$DB_NAME"'   # "Schema đầy đủ."
   ```
4. Mở http://localhost:5173 và đăng nhập bằng tài khoản demo bên dưới.

Database đã có dữ liệu: sao lưu trước, rồi `migrate --backup-confirmed` chỉ áp phần còn thiếu (migration mới nhất hiện là 026). Không import lại baseline hoặc xóa volume trên database dùng chung; chi tiết ở [hướng dẫn database](server/db/README.md). `node server/tests/run-order-mysql-tests.mjs --docker` chạy bộ kiểm thử MySQL cô lập, không cần cài PHP/MySQL trên host.

Review lịch sử đơn hàng/checkout: [Task 3](docs/plan/TASK-3-ORDER-UI.md). Đơn hoàn thành tự tạo hồ sơ Thiết bị của tôi và lịch bảo trì (STT 24).

## Auth, hồ sơ và địa chỉ (CUS-01..05)

Thanh toán/chứng từ: [hướng dẫn giỏ thật, COD, QR đối soát thủ công và VNPay Sandbox](docs/api/PAYMENT-LEDGER.md). Cần migration 014 và cấu hình server; không mặc định xem QR là đã thanh toán. Frontend mặc định HTTP, mock chỉ bật rõ trong Vite dev.

Auth chạy thật trên MySQL qua PHP session (cookie HttpOnly `HOMECARE_SESSION` + CSRF). CUSTOMER đăng ký/đăng nhập tại `/login`, `/register` bằng email + mật khẩu; quên mật khẩu tại `/forgot-password` (mã dùng một lần hiển thị trên trang vì chưa có email). ADMIN, SALES, WAREHOUSE, TECHNICIAN cũng đăng nhập tại `/login` (`/internal/login` chỉ chuyển hướng về đó). Tài khoản demo từ `server/db/seeds/001_auth_demo_users.sql`: `customer.homecare@gmail.com`, `admin.homecare@gmail.com`, `sales.homecare@gmail.com`, `warehouse.homecare@gmail.com`, mật khẩu chung `Demo@1234567890!`.

Sau đăng nhập có shell/menu và route guard theo bốn role, trang `/profile` (sửa tên/điện thoại/ngày sinh, đổi mật khẩu); CUSTOMER có `/addresses` với thêm/sửa/xóa và địa chỉ mặc định. Trang đơn hàng mặc định gọi HTTP; chỉ bật order mock trong Vite dev khi đặt rõ `VITE_ORDER_API_MODE=mock`.

Kiểm thử: `cd client && npm test && npm run build`. Backend auth trên MySQL thật: xem [Task 1/9 — Auth/Profile](docs/plan/TASK-1-AUTH-PROFILE.md). Contract: `docs/api/AUTH-PROFILE.md`.

## Chạy local Windows — frontend và API là hai tiến trình

`npm run dev` chỉ chạy React, không khởi động PHP/MySQL. Nếu trang đơn hàng báo không kết nối được máy chủ, kiểm tra API ở `http://localhost:8080/auth/me` trước.

1. Nếu chưa có database HomeCare, làm theo [hướng dẫn tạo database mới](server/db/README.md#tạo-database-homecare-mới-trên-windows). Không import schema vào database đang có dữ liệu.
2. Tạo `.env` ở gốc repo với thông tin DB local. Script API đọc file này; Vite chỉ đọc cấu hình frontend trong `client/.env.local`. Không commit hai file.
3. Terminal PowerShell ở gốc repo: `$env:PHP_BIN = 'đường dẫn đầy đủ tới php.exe'`, rồi `powershell -NoProfile -File .\scripts\start-api.ps1`. Script hỗ trợ PHP portable Windows, không tự tạo/reset DB hoặc seed tài khoản.
4. Terminal khác: `cd client`, `npm run dev`, mở đúng URL Vite thông báo. Dùng `http://localhost:5173` nhất quán để cookie phiên và CSRF cùng hostname.

Script mặc định cho phép origin localhost/127.0.0.1:5173 nếu chưa có `CLIENT_URL`; đặt `CLIENT_URL` rõ trong `.env` nếu dùng cổng khác. PHP built-in server chỉ để phát triển, không dùng triển khai production.

`/warranty` là trang tra cứu bảo hành công khai (mã phiếu hoặc serial, giới hạn tần suất theo IP); khách đăng nhập gửi và theo dõi yêu cầu tại `/account/warranty`, nhân viên xử lý tại `/sales/warranty`, `/admin/warranty`, `/warehouse/warranty` và kỹ thuật viên tại `/technician` (xem `docs/api/WARRANTY-REPAIR.md`). Khi API không kết nối được, trang đơn hàng giữ trạng thái lỗi xác thực, không lộ đơn và không thay bằng fixture. Nút Thử lại có loading, chống gửi lặp và cập nhật thông báo khi kết nối vẫn lỗi.
