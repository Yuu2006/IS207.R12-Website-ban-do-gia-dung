# Báo cáo rà soát thao tác Admin và tài khoản (Người 1) — 18/12/2026

- **Người thực hiện:** Lê Tấn Vĩ (Người 1), có trợ giúp của agent.
- **Gốc:** `develop` = `main` tại `a6e6930`.
- **Phạm vi:** thao tác của ADMIN (quản lý người dùng, khóa/mở, audit, báo cáo, CSV, in, phân quyền API quản trị), cùng các ca tài khoản A01–A32 và các ca ẩn liên quan.
- **Môi trường:**
  - MySQL 8.4 Docker riêng (container tạm, không dùng DB của nhóm), dựng mới bằng `server/db/setup.php` (migrate + seed).
  - PHP 8.3.36 built-in server ở cổng 8081; Vite ở cổng 5174 (`VITE_API_URL=http://localhost:8081`).
  - Không cấu hình SMTP, VNPay.
  - Node 24.

## 1. Lỗi đã sửa

| # | Mức | Lỗi | Cách sửa | Test bảo vệ |
| --- | --- | --- | --- | --- |
| 1 | Nặng | Mật khẩu dài hơn 72 byte bị bcrypt cắt: hai mật khẩu chung 72 byte đầu đều đăng nhập được. | [server/utils/account-password.php](../../server/utils/account-password.php): băm bằng Argon2id khi PHP hỗ trợ (PHP trong Docker và PHP 8.3 Windows đều có), nếu không thì SHA-256 trước bcrypt. Hash bcrypt cũ vẫn đăng nhập được và được băm lại khi đăng nhập thành công. Giới hạn 8–200 byte UTF-8, frontend đếm cùng kiểu với backend. | `scripts/auth-profile-api.test.mjs`, `server/tests/auth-profile-test.php`, `server/tests/admin-user-management-test.php`, `client/tests/account-validation.test.js` |
| 2 | Nặng | Ô tìm kiếm coi `%` và `_` là ký tự đại diện: gõ `%` ở `/admin/users` trả toàn bộ tài khoản. Lỗi giống vậy ở tìm kiếm tồn kho và 3 chỗ tìm kiếm của module cho thuê. | Escape `\`, `%`, `_` bằng `addcslashes` (cùng cách `product-model.php`, `repair-model.php` đang dùng) ở `admin-user-model.php`, `inventory-controller.php`, `rental-model.php`. | `scripts/admin-users-audit-api.test.mjs` (ca danh sách người dùng, ca ô tìm kiếm kho và cho thuê) |
| 3 | Nặng | Lọc audit theo ngày dùng mốc UTC trong khi màn hình hiển thị giờ Việt Nam. Ví dụ lọc ngày 18/12 bỏ sót sự kiện 00:00–06:59 ngày 18 và lẫn sự kiện cùng khung giờ của ngày 19. | `AuditModel::localDayStartUtc()` đổi ngày giờ Việt Nam sang khoảng UTC, giống cách `report-model.php` đang làm. | `server/tests/notification-audit.test.php` |
| 4 | Nhẹ | Sửa tài khoản không có số điện thoại thì audit luôn ghi `phone` là trường đã đổi (so `NULL` với `''`). | So sánh dạng chuỗi trong `admin-user-service.php`. | `scripts/admin-users-audit-api.test.mjs` (ca audit) |
| 5 | Tài liệu | `docs/api/RETURNS.md` ghi sai đường dẫn API trả hàng (thừa `/api`). | Sửa theo router thật (`server/routes/return-refund-routes.php`). | — |

Đã cập nhật tài liệu: `docs/api/AUTH-PROFILE.md` (giới hạn mật khẩu theo byte, `q` tìm theo đúng ký tự) và `docs/api/NOTIFICATIONS-AUDIT.md` (`from`/`to` theo giờ Việt Nam).

## 2. Kết quả các ca Admin

Tất cả ca dưới đây chạy thật trên API 8081. Script chạy lại: `scripts/admin-users-audit-api.test.mjs` (12 test), trừ những dòng ghi khác.

| Mã | Ca | Kết quả |
| --- | --- | --- |
| A22 / H-B01 | Tạo tài khoản SALES, WAREHOUSE, TECHNICIAN, CUSTOMER; tài khoản mới đăng nhập đúng vai trò. Cấp ADMIN → 403. Vai trò lạ (`SUPERADMIN`, `admin`, rỗng, mảng, số) → 422. Trường thừa `status` → 422. Mật khẩu yếu → 422. Trùng email khác hoa/thường hoặc trùng SĐT dạng `+84` → 409. | Đạt |
| H-B02 | Gửi hai request tạo cùng lúc → một 201, một 409, DB chỉ có một tài khoản. | Đạt |
| H-B03 | Sửa với body rỗng → 422. Id `0`, `-1`, `abc`, 20 chữ số, id không tồn tại → 404. Trùng email → 409. Nâng lên ADMIN → 403. Trường `password_hash` → 422. | Đạt |
| H-B04 | SALES đang đăng nhập bị hạ xuống CUSTOMER → request kế tiếp 401. Đăng nhập lại có quyền CUSTOMER (`/sales/orders` → 403). | Đạt |
| A23 / H-B05 | Lý do rỗng, chỉ có khoảng trắng, dưới 3 ký tự, quá 255 ký tự → 422. Trạng thái lạ → 422. Khóa → phiên đang mở bị 401. Đăng nhập đúng mật khẩu → 403 "đã bị khóa"; sai mật khẩu → 401 như thường, không lộ trạng thái khóa. Quên mật khẩu → 404. Khóa lại hoặc mở lại lần hai → 409. Mở khóa → đăng nhập được. | Đạt |
| A24 / H-B06 | Admin tự khóa, tự hạ quyền chính mình → 409. | Đạt |
| H-B07 | Chèn ADMIN thứ hai vào DB tạm, cho hai Admin khóa nhau rồi hạ quyền nhau cùng lúc, 3 vòng: luôn đúng một request thành công, không lần nào hết Admin hoạt động. | Đạt (chạy tay, script không commit vì cần ghi thẳng vào DB) |
| H-B09 | `page`/`perPage` sai biên, `role`/`status` lạ, tham số `sort`, `q` dài 101 ký tự → 422. Trang 99999 → danh sách rỗng. `q` = `%`, `_`, `%%`, `\`, `' OR 1=1 --` → 0 kết quả. | Lỗi #2, đã sửa |
| H-B10 / A28 | Tạo, sửa, khóa, mở đều có đúng một dòng audit, `changedFields` chỉ gồm trường đổi thật. Audit không chứa mật khẩu hay hash. | Lỗi #4, đã sửa |
| H-B11 | `/admin/users` ở 1024×768 với tên 81 ký tự và email dài: chữ tự xuống dòng, bảng cuộn ngang trong khung, trang không tràn. Giờ tham gia hiển thị đúng giờ Việt Nam. | Đạt (kiểm trên trình duyệt) |
| H-C01 | Audit: SALES, WAREHOUSE, CUSTOMER → 403. POST, PUT, PATCH, DELETE → 405. | Đạt |
| H-C02 | Ngày không tồn tại, `from` sau `to`, `pageSize` 101, `page` 0, `actorId` không phải số, `action` chứa khoảng trắng, tham số lạ → 422. | Đạt |
| H-C03 | Lọc audit theo ngày giờ Việt Nam. | Lỗi #3, đã sửa |
| A29 / A30 / H-D01 | Kỳ 01/01–18/12/2026 trên seed: dashboard có doanh thu thuần 401.250.000, CSV có 20 dòng SALE và dòng `NET_TOTAL` 401.250.000, khớp nhau. | Đạt (xem mục 4.1 về dữ liệu seed) |
| A32 / H-D02 | Thiếu kỳ, `from` sau `to`, ngày 30/02, kỳ quá 366 ngày, ngày sai định dạng → 422. Kỳ 01/2020 → 200, không có `NaN`. | Đạt |
| H-D03 | CSV: `text/csv`, tải về dạng file đính kèm có tên `.csv`, mở đầu bằng BOM UTF-8. SALES gọi dashboard → 403. | Đạt |
| A31 / H-D04 | In báo cáo khổ A4 dọc 2 trang và ngang 3 trang: đủ 5 bảng, không có trang trắng, không in menu và nút. In trên CSS mới nhất (đã gồm `3fe860c`, `8e708d2`). | Đạt: PDF và ảnh của lượt chạy đêm, đã xem lại; CSS không đổi từ đó (file nằm ở `outputs/`, không đưa lên Git) |
| H-F | Ma trận quyền cho 12 API quản trị (người dùng, audit, dashboard, banner, quy tắc bảo trì, vật tư, FAQ chatbot, FitCheck, cấu hình thuê, đánh giá, voucher, lượt dùng voucher) × 6 trạng thái: vãng lai 401, CUSTOMER/SALES/WAREHOUSE/TECHNICIAN 403, ADMIN 200. | Đạt |

## 3. Các ca tài khoản và ca liên quan

| Mã | Cách kiểm | Kết quả |
| --- | --- | --- |
| A01, A02, A03, A05, A06, A10, A11 (chờ 30 giây), A12, A13, A15, A16, A17, A18 | `scripts/auth-profile-api.test.mjs` (7 test): cookie HttpOnly, CSRF, CORS, đăng ký và trùng, hồ sơ, ngày sinh tương lai, SĐT trùng, địa chỉ luôn đúng một mặc định (cả khi gửi đồng thời), khóa sau 5 lần sai, đổi mật khẩu hủy phiên khác, mã đặt lại dùng một lần, đổi email cần mật khẩu và mã. | Đạt |
| A20, A21, A27 | `scripts/rbac-regression-api.test.mjs`, bộ test tích hợp (thông báo của người khác → 404). | Đạt |
| H-A03 | Mật khẩu dài hơn 72 byte. | Lỗi #1, đã sửa |
| H-A05 | Đổi mật khẩu thì các phiên khác bị 401 (session so dấu của hash mật khẩu). | Đạt |
| H-A08 | Cho `roleReturnPath` và `customerReturnPath` nhận `https://…`, `//…`, `/\…`, `javascript:`, `%2F%2F…`, `/admin`: luôn đưa về trang mặc định hoặc đường dẫn nội bộ, không chuyển ra trang ngoài. | Đạt |
| H-A11 | Gửi kèm `role` hay `userId` khi sửa hồ sơ, địa chỉ hay khi đăng ký → 422. | Đạt |
| E1–E7 | Luồng liên thông trên MySQL 8.4 riêng: dashboard, CSV và SQL tự tính cùng ra thu 19.000.000, hoàn 9.500.000. | Đạt ở lượt chạy đêm 18/12 (trên commit gốc), chưa chạy lại sau các bản sửa ở mục 1 |

## 4. Cần nhóm quyết định

1. **Seed `HC2026110003`** (`server/db/seeds/008_orders_payments.sql`) có `payment_status = REFUNDED` nhưng không có dòng trong `order_simulated_refunds`. Vì vậy báo cáo tính 13.690.000 vào doanh thu mà không trừ khoản hoàn, làm doanh thu thuần của dữ liệu demo cao hơn thực tế. Có hai cách:
   - Thêm dòng hoàn tiền vào seed. Seed đã áp trên máy các bạn sẽ đổi checksum.
   - Đổi đơn đó về `PAID`.
2. **Hai dòng seed lịch sử kho** (`inventory_movements` id 676, 677) có tồn trước/sau không nối liền với dòng trước đó. Delta của mỗi dòng vẫn đúng, nên chỉ ảnh hưởng việc dựng lại lịch sử tồn.
3. **Dò email đã đăng ký qua cơ chế khóa tạm:** email có thật bị sai 5 lần sẽ nhận 429, email không tồn tại luôn nhận 401. Đây là đánh đổi thường gặp; nếu muốn kín hoàn toàn thì phải khóa theo cả định danh không tồn tại.
4. **Test client mặc định gọi cổng 8080** (`scripts/api-test-client.mjs`): quên đặt `API_TEST_URL` thì test sẽ ghi dữ liệu vào DB Docker đang chạy, kể cả gửi mail thật nếu `.env` có SMTP. Nên đặt `API_TEST_URL` mỗi lần chạy.
5. `client/src/App.jsx` còn email giả `admin-preview@example.test` trong khi seed đã chuyển sang `@gmail.com`.

## 5. Chưa kiểm

- Gửi OTP qua SMTP thật, VNPay Sandbox thật, hộp thoại in của Windows bằng tay.
- Ma trận quyền ở mức giao diện cho mọi route × mọi vai trò (đã có ở mức API cho các route quản trị).
- Các ca ẩn ngoài Admin chưa có script riêng: H-A01, H-A02, H-A04, H-A06, H-A07, H-A12–H-A16, H-E.

## 6. Chạy lại

```powershell
# API trỏ vào DB riêng đã migrate + seed (xem server/db/README.md), ví dụ cổng 8081
$env:API_TEST_URL = 'http://localhost:8081'
node --test scripts/admin-users-audit-api.test.mjs
node --test scripts/auth-profile-api.test.mjs scripts/rbac-regression-api.test.mjs scripts/catalog-inventory-api.test.mjs scripts/voucher-admin-api.test.mjs scripts/upload-limits-api.test.mjs
php server/tests/notification-audit.test.php
php server/tests/admin-user-management-test.php
php server/tests/auth-profile-test.php
node server/tests/run-order-mysql-tests.mjs --docker
node server/tests/run-warranty-mysql-tests.mjs
cd client; npm test; npm run build
```

Kết quả lần chạy cuối (18/12): API 12 + 7 + 2 + 8 + 1 + 1 + 1 test đạt. PHP: admin 31, auth 92, warranty rules 76 kiểm tra đạt. Tích hợp MySQL 51 kiểm tra, 0 lỗi. Bảo hành MySQL 209 kiểm tra và 53 kiểm tra HTTP đạt. Frontend 120/120. Build đạt (còn cảnh báo bundle trên 500 kB như trước).
