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

1. ~~**Seed `HC2026110003`** ghi REFUNDED mà không có dòng hoàn tiền.~~ **Đã sửa (lượt 3)** bằng seed `018_seed_consistency`: đơn đã có yêu cầu trả hàng APPROVED nên đưa thanh toán về `PAID`, demo được đúng luồng kho nhận hàng → hoàn tiền mô phỏng.
2. ~~**Hai dòng seed lịch sử kho** (id 676, 677) không nối liền.~~ **Báo nhầm:** `RENTAL_OUT`/`RENTAL_RETURN` ghi tồn của kho cho thuê (`rental_configs.rental_on_hand_quantity`), đúng như `rental-service.php`, nên không nối với tồn bán.
3. **Dò email đã đăng ký qua cơ chế khóa tạm:** email có thật bị sai 5 lần sẽ nhận 429, email không tồn tại luôn nhận 401. Đây là đánh đổi thường gặp; nếu muốn kín hoàn toàn thì phải khóa theo cả định danh không tồn tại.
4. **Test client mặc định gọi cổng 8080** (`scripts/api-test-client.mjs`): quên đặt `API_TEST_URL` thì test sẽ ghi dữ liệu vào DB Docker đang chạy, kể cả gửi mail thật nếu `.env` có SMTP. Nên đặt `API_TEST_URL` mỗi lần chạy.
5. `client/src/App.jsx` còn email giả `admin-preview@example.test` trong khi seed đã chuyển sang `@gmail.com`.

## 4b. Rà soát lần cuối (lượt 2, 18/12) và lỗi đã sửa thêm

Chạy lại toàn bộ nhóm ca 4.A–4.J của prompt QA trên `main` mới nhất với MySQL 8.4 riêng. Không có lỗi về tiền, tồn kho hay phân quyền. Ba lỗi sau đã sửa:

| # | Lỗi | Cách sửa | Test bảo vệ |
| --- | --- | --- | --- |
| 6 | Quên mật khẩu chỉ giới hạn 30 giây **trong session**: mở phiên mới là gửi tiếp được (12 lần liên tiếp đều 200), có thể spam email người khác khi đã cấu hình SMTP. Đổi email cũng vậy. | Migration 029 `auth_otp_requests`: mỗi tài khoản cách nhau 30 giây, tối đa 5 mã/giờ cho mỗi loại; quên mật khẩu thêm 30 yêu cầu/giờ mỗi IP. Giữ lượt trong transaction khóa dòng user. | `auth-profile-api` (phiên mới vẫn 429). Thủ công: 6 request song song → 1 thành công; đủ 5 mã/giờ → 429 "thử lại sau 10 phút"; IP đủ 30 → 429. |
| 7 | Đã đăng nhập vẫn mở được `/login`, `/register`, `/forgot-password`; đăng ký lúc đó thay luôn phiên (SALES thành khách mới). | `GuestRoute` đưa về đúng trang như sau khi đăng nhập (dùng chung `postLoginPath` với `LoginForm`); API `/auth/register` trả 409 khi đang có phiên. | `auth-profile-api`, `client/tests/account-validation.test.js`; kiểm trên trình duyệt với khách và SALES, `?redirect=` ngoài site vẫn bị bỏ. |
| 8 | Audit thiếu đổi mật khẩu, đặt lại mật khẩu và tạo/sửa FAQ chatbot. | Thêm `PASSWORD_CHANGED`, `PASSWORD_RESET_REQUESTED`, `PASSWORD_RESET`, `CHATBOT_FAQ_CREATED`, `CHATBOT_FAQ_UPDATED` (FAQ ghi cùng transaction, sửa bản cũ không ghi). | `auth-profile-api`, `admin-users-audit-api`. |

Các điểm nhỏ ở lượt 2 **đã sửa hết ở lượt 3** (nhánh `fix/qa-minor-issues`):

| Điểm | Cách sửa | Test bảo vệ |
| --- | --- | --- |
| 405 thiếu `Allow` ở `/users/*`, `/admin/users*`; `/api/*` trả 404 khi sai phương thức | Router trả `Allow` từ bảng phương thức của chính route. `/api/*` dùng bảng `server/routes/api-allowed-methods.php` (70 đường dẫn); router nào tự ném 405 mà thiếu `Allow` thì `index.php` bổ sung. | `auth-profile-api`, `http-method-api` (kiểm cả bảng với router thật), `api-allowed-methods.test.php` (báo thiếu khi có route mới) |
| Đăng nhập email không có nhanh hơn rõ (70 ms so với 300 ms) | Contact không tồn tại vẫn băm mật khẩu một lần: đo lại 268 ms so với 260 ms. | Đo tay (test thời gian dễ chập chờn nên không đưa vào bộ test) |
| Token CSRF giữ nguyên sau đăng nhập | Đăng nhập, đăng ký, đổi/đặt lại mật khẩu, đăng xuất đều cấp token mới và trả trong response; token cũ bị 403. Giao diện kiểm: đăng nhập xong xóa địa chỉ được ngay. | `auth-profile-api` |
| Avatar nhận URL ở site khác | Chỉ nhận URL trên chính máy chủ API đang nhận request (host:port, không user@); ảnh đang lưu gửi lại thì không kiểm lại. Áp chung cho ảnh sản phẩm. | `auth-profile-test.php`, `auth-profile-api`, `catalog-inventory-api` |
| Không giới hạn số địa chỉ | Tối đa 20 địa chỉ mỗi tài khoản, đếm trong transaction đang khóa dòng user; giao diện tắt nút thêm và báo khi đủ. | `auth-profile-api`, kiểm trên trình duyệt |
| Nhân viên gọi được API đổi email | `/auth/email-change/*` chỉ nhận CUSTOMER (403 cho nhân viên), khớp giao diện "Email đăng nhập và vai trò do hệ thống quản lý". | `auth-profile-api` |
| Chatbot hiểu mọi con số là ngân sách | Số dính liền chữ (mã đơn) và số bắt đầu bằng 0 (số điện thoại) không phải tiền; câu chỉ có con số mà không nhắc nhóm hàng thì thử FAQ trước. | `chatbot-rules.test.php`, `chatbot-dashboard-mysql.test.php` |
| `run-fit-rule-mysql.ps1` lỗi thời | Đọc danh sách migration từ `setup.php`, dùng `PHP_IMAGE` (mặc định build từ `server/Dockerfile`), file chỉ dùng ASCII để PowerShell 5.1 đọc đúng. Chạy lại: áp 25 file, PASS. | Chính runner |
| Seed: 6 voucher có `used_count` nhưng không có `voucher_usages` | Seed `018_seed_consistency` bổ sung 18 lượt dùng (3 lượt của đơn đã hủy có `released_at`), chạy lại không nhân đôi. | Bất biến SQL 09 và 14 về 0 |
| Seed: "42 SKU tồn thấp hơn lịch sử kho 2 đơn vị" | **Báo nhầm:** câu truy vấn kiểm tra của lượt 2 bỏ qua dòng `RENTAL_POOL_IN` (chuyển 2 máy sang kho cho thuê). Tính cả dòng này thì tồn khớp. | — |

Thêm: hai chuỗi giao diện gọi người dùng là "Ông" (gợi ý địa danh, lỗi tải phường/xã) đổi thành "Bạn".

DB đã nạp seed trước đây cần chạy `php server/db/setup.php seed --database=<tên DB> --backup-confirmed` (sau khi sao lưu) để nhận seed 018.

## 5. Chưa kiểm

- Gửi OTP qua SMTP thật, VNPay Sandbox thật, hộp thoại in của Windows bằng tay.
- Ma trận quyền ở mức giao diện cho mọi route × mọi vai trò (đã có ở mức API cho các route quản trị).
- E1–E7 chỉ có kết quả từ lượt chạy đêm; chưa tạo 200 thông báo để thử phân trang lớn; chưa so badge thông báo trên giao diện với API.

## 6. Chạy lại

```powershell
# API trỏ vào DB riêng đã migrate + seed (xem server/db/README.md), ví dụ cổng 8081
$env:API_TEST_URL = 'http://localhost:8081'
node --test scripts/admin-users-audit-api.test.mjs scripts/http-method-api.test.mjs
php server/tests/api-allowed-methods.test.php
powershell -File server/tests/run-fit-rule-mysql.ps1
node --test scripts/auth-profile-api.test.mjs scripts/rbac-regression-api.test.mjs scripts/catalog-inventory-api.test.mjs scripts/voucher-admin-api.test.mjs scripts/upload-limits-api.test.mjs
php server/tests/notification-audit.test.php
php server/tests/admin-user-management-test.php
php server/tests/auth-profile-test.php
node server/tests/run-order-mysql-tests.mjs --docker
node server/tests/run-warranty-mysql-tests.mjs
cd client; npm test; npm run build
```

Kết quả lần chạy cuối (18/12, sau lượt 3): API 9 (auth-profile) + 13 (admin-users-audit) + 1 (http-method, 70 đường dẫn × 5 phương thức) + 2 + 8 + 1 + 1 + 1 test đạt. PHP: auth 99, admin 31, db-setup 101, chatbot 30, bảng /api 89 kiểm tra đạt. Tích hợp MySQL đạt (gồm chatbot/FAQ, bảo trì, thông báo/audit, cho thuê). Bảo hành MySQL 209 kiểm tra và 53 kiểm tra HTTP đạt. FitCheck MySQL đạt. Frontend 121/121. Build đạt (còn cảnh báo bundle trên 500 kB như trước).
