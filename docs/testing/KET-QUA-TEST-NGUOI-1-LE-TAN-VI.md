# Báo cáo kết quả test Người 1 (`A01 → A32`) & Chi tiết thay đổi

- **Người thực hiện:** Lê Tấn Vĩ (Người 1 — Tài khoản, hồ sơ, phân quyền, quản lý người dùng, thông báo, audit, báo cáo)
- **Ngày kiểm thử:** 15/12/2026 · **Cập nhật:** 16/12/2026 (kiểm các ca còn lại)
- **Tiến độ:** **32/32 ca đạt**. `A31` (lỗi in PDF) và `A16` (chưa có giao diện đổi email) đã được bổ sung và kiểm lại đạt trong ngày 16/12.
- **Nhánh làm việc:** `feature/le-tan-vi-latest-sync`
- **Tham chiếu kịch bản:** `docs/testing/KICH-BAN-TEST-4-NGUOI.md` (Mục 2.1, 2.2, 2.3 — 32 ca `A01 → A32`)
- **Môi trường kiểm thử:**
  - Frontend: Vite Dev Server (`http://localhost:5173`)
  - Backend API: PHP 8.3 + Apache Docker (`http://localhost:8080`)
  - Database: MySQL Docker (`homecare_local`, đã migrate đủ 28 migration và seed dữ liệu)
  - Tài khoản `ACTIVE` dùng khi test: 5 vai trò (`CUSTOMER`, `ADMIN`, `SALES`, `WAREHOUSE`, `TECHNICIAN`), tách phiên song song theo tab qua header `X-Tab-Id`.
  - Lượt 16/12 (các ca ghi "16/12"): Docker không chạy, nên dùng API PHP 8.3 native và MySQL 26.7 tạm riêng, dựng mới bằng `server/db/setup.php` (đủ migration + seed), không cấu hình SMTP, tài khoản demo `@example.test` ở trạng thái `ACTIVE`. Không đụng DB `homecare_local`. Chưa chạy lại trên MySQL 8.4.

---

## 1. Chi tiết các thay đổi đã triển khai trước và trong quá trình test

### 1.1 Gộp cổng đăng nhập thống nhất & tự điều hướng theo vai trò
- **Backend ([server/services/auth-service.php](../../server/services/auth-service.php)):**
  - Mở cổng `POST /auth/login` cho cả 5 vai trò hợp lệ đang `ACTIVE` (`CUSTOMER`, `ADMIN`, `SALES`, `WAREHOUSE`, `TECHNICIAN`), hệ thống tự xác định quyền từ DB sau khi xác thực.
  - Giữ endpoint `POST /auth/staff/login` chặn tài khoản `CUSTOMER` (`401`) để đảm bảo tương thích kiểm thử bảo mật phía API.
- **Frontend ([client/src/routes/AppRoutes.jsx](../../client/src/routes/AppRoutes.jsx), [client/src/routes/ProtectedRoute.jsx](../../client/src/routes/ProtectedRoute.jsx), [client/src/utils/account-validation.js](../../client/src/utils/account-validation.js)):**
  - `loginPathFor()` trong `ProtectedRoute.jsx` luôn chuyển người dùng chưa đăng nhập về `/login`, không làm lộ URL `/internal/login`.
  - Gõ trực tiếp `/internal/login` hoặc `/internal` tự chuyển hướng sạch về `/login`.
  - `roleReturnPath()` cho phép `ADMIN` giữ đúng đường dẫn `from` khi truy cập các route dùng chung với Sales/Kho (`/sales/orders`, `/sales/rentals`, `/sales/returns`, `/warehouse/inventory`, `/warehouse/history`), đồng thời vẫn chặn điều hướng chéo sang không gian vai trò khác.

### 1.2 Thiết kế lại giao diện Đăng nhập, Đăng ký, Quên mật khẩu & Phân quyền
- **Đăng nhập / Đăng ký ([client/src/pages/login-form/LoginForm.jsx](../../client/src/pages/login-form/LoginForm.jsx), [client/src/pages/login-form/login-form.css](../../client/src/pages/login-form/login-form.css)):**
  - Gỡ bỏ các khối gợi ý tài khoản demo và link `"Cổng nhân viên"` trên giao diện khách hàng.
  - Bổ sung ảnh nền không gian bếp (`client/src/assets/login-kitchen.jpg`) cố định khung ảnh khi chuyển tab Đăng nhập ↔ Đăng ký (chỉ phần form thay đổi chiều cao mượt mà).
  - Cập nhật placeholder `ten@gmail.com` và thêm gợi ý domain `"Chỉ chấp nhận @gmail.com hoặc @gm.uit.edu.vn."` trên form đăng ký.
- **Quên mật khẩu ([client/src/pages/staff-login/StaffLogin.jsx](../../client/src/pages/staff-login/StaffLogin.jsx), [client/src/pages/staff-login/staff-login.css](../../client/src/pages/staff-login/staff-login.css)):**
  - Đồng bộ giao diện trang `/forgot-password` với trang `/login`, có đếm ngược cooldown 30 giây trên nút gửi lại mã OTP.
- **Đồng bộ giao diện chặn truy cập ([client/src/components/common/AccessDenied.jsx](../../client/src/components/common/AccessDenied.jsx), [client/src/styles/app-shell.css](../../client/src/styles/app-shell.css), [client/src/routes/CustomerRoute.jsx](../../client/src/routes/CustomerRoute.jsx)):**
  - Tạo component dùng chung `AccessDenied` (thẻ trắng bo góc, icon `ShieldAlert`, tiêu đề `"Không có quyền truy cập"`, nút `"Về không gian của tôi"`).
  - Áp dụng đồng nhất cho cả `ProtectedRoute` và `CustomerRoute` (khi nhân viên mở `/cart` hoặc `/checkout` sẽ hiện màn chặn rõ ràng thay vì đẩy ra `/login`).
  - Đưa nhóm route `/sales/orders`, `/sales/rentals`, `/sales/returns` vào trong `AppShell` để không bị mất sidebar/header khi vai trò khác truy cập nhầm.

### 1.3 Phiên đa tab, Validation chi tiết & Email SMTP
- **Tách phiên đa tab ([client/src/services/tab-session.js](../../client/src/services/tab-session.js), [server/middleware/auth-middleware.php](../../server/middleware/auth-middleware.php), [client/src/services/http-client.js](../../client/src/services/http-client.js), [client/src/services/api-client.js](../../client/src/services/api-client.js)):**
  - Mỗi tab trình duyệt tự sinh `X-Tab-Id` riêng, gắn cookie `HOMECARE_SESSION_<tabId>` (`HttpOnly`, `SameSite=Lax`) và `XSRF-TOKEN_<tabId>` giúp mở song song 5 vai trò trên 5 tab mà không xung đột phiên.
- **Validation chi tiết ([client/src/utils/account-validation.js](../../client/src/utils/account-validation.js), [server/middleware/validation-middleware.php](../../server/middleware/validation-middleware.php)):**
  - Đồng bộ kiểm tra email (chỉ nhận `@gmail.com` và `@gm.uit.edu.vn`) và SĐT di động Việt Nam (đầu số `03/05/07/08/09`, đúng 10 chữ số) ở cả FE và BE.
- **Gửi mail OTP ([server/utils/mailer.php](../../server/utils/mailer.php), [docker-compose.yml](../../docker-compose.yml)):**
  - Hỗ trợ gửi mã OTP qua SMTP khi `.env` có cấu hình `MAIL_HOST` (và ẩn `previewCode` khỏi response khi SMTP được bật).

---

## 2. Kết quả kiểm thử chi tiết (`A01 → A32`)

### 2.1 Đăng ký, đăng nhập, mật khẩu (`A01 → A11`)

| ID | Nội dung kiểm thử | Hình thức test | Kết quả | Ghi chú |
| --- | --- | --- | --- | --- |
| A01 | Đăng ký tài khoản mới + kiểm tra cookie `HttpOnly` | UI + Live HTTP | **Đạt** | Tạo mới thành công với email `@gmail.com` / SĐT chưa tồn tại; cookie `HOMECARE_SESSION_<tabId>` có cờ `HttpOnly`. |
| A02 | Đăng ký trùng email hoặc SĐT | UI (`/register`) | **Đạt** | Báo `"Email hoặc số điện thoại đã được đăng ký."` (`409`). |
| A03 | Đăng ký sai định dạng (`email=abc`, `phone=12345`, `password=abcdefgh`) | UI (`/register`) + Unit test | **Đạt** | Báo lỗi đỏ chi tiết từng ô và giữ nguyên giá trị đã nhập. |
| A04 | Đăng nhập đúng tài khoản, vào `/account`, F5 giữ phiên | UI (`/login`) | **Đạt** | Vào `/account`, header hiện đúng tên, F5 không mất phiên. |
| A05 | Đăng nhập sai mật khẩu / email không tồn tại | UI + Backend test | **Đạt** | Trả `401` cùng thông báo `"Tài khoản hoặc mật khẩu chưa đúng."`. |
| A06 | Đăng nhập sai liên tiếp & rate limit | UI + Backend test | **Đạt** | Sai 5 lần → lần 6 khóa 15 phút (`429`); gửi >10 lần/60s trên 1 tab kích hoạt rate limit `"Quá nhiều yêu cầu. Hãy thử lại sau một phút."` (`429`). |
| A07 | Gộp cổng đăng nhập + chặn chéo cổng nội bộ | UI + Backend test | **Đạt (cập nhật theo luồng mới)** | Trên UI, `/login` cho cả 5 vai trò tự điều hướng đúng portal và `/internal/login` tự redirect về `/login`. Trên API, `POST /auth/staff/login` vẫn chặn `CUSTOMER` với `401`. |
| A08 | Đăng nhập 5 vai trò (`CUSTOMER`, `ADMIN`, `SALES`, `WAREHOUSE`, `TECHNICIAN`) | UI (5 tab song song) | **Đạt** | Tự vào đúng `/account`, `/admin`, `/sales`, `/warehouse`, `/technician`; menu và quyền đúng vai trò. |
| A09 | Đăng xuất rồi mở lại URL cần quyền | UI | **Đạt** | Bị chuyển về `/login`, không hiển thị dữ liệu cũ. |
| A10 | Quên mật khẩu → nhận OTP → đặt mật khẩu mới | UI (`/forgot-password`, 16/12) | **Đạt** | Mã hiện trên trang (API chạy không SMTP) → đặt mật khẩu mới thành công; mật khẩu cũ bị từ chối, mật khẩu mới vào `/account`. Chưa kiểm thư Gmail thật đến hộp thư. |
| A11 | Cooldown 30s xin lại mã & nhập sai OTP 6 lần | UI (`/forgot-password`, 16/12) | **Đạt** | Nút `"Gửi lại sau 29s"` bị khóa; xin lại trong 30 giây báo `"Hãy chờ 30 giây trước khi yêu cầu mã mới."`; sai lần 1–5 báo `"Mã xác nhận chưa đúng."`, lần 6 báo `"Bạn đã nhập sai quá nhiều lần. Hãy yêu cầu mã mới."`, sau đó mã đúng cũ cũng hết hiệu lực. |

### 2.2 Hồ sơ và địa chỉ (`A12 → A18`)

| ID | Nội dung kiểm thử | Hình thức test | Kết quả | Ghi chú |
| --- | --- | --- | --- | --- |
| A12 | `/account/profile`: chế độ chỉ đọc → sửa tên, SĐT, ngày sinh → Lưu → F5 | UI | **Đạt** | Dữ liệu mới giữ nguyên sau F5. |
| A13 | Ngày sinh tương lai (`01/01/2030`) & SĐT trùng (`0901234567`) | UI | **Đạt** | Báo `"Ngày sinh chưa hợp lệ."` (`422`) và `"Số điện thoại đã được sử dụng."` (`409`). |
| A14 | Upload ảnh đại diện PNG thật và file `.txt` đổi tên `.png` | UI | **Đạt** | Ảnh thật hiện ngay; file giả bị chặn với `"Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP."`. |
| A15 | Đổi mật khẩu: sai mật khẩu hiện tại → đúng mật khẩu hiện tại | UI | **Đạt** | Lần 1 báo `"Mật khẩu hiện tại chưa đúng."`; lần 2 đổi thành công. |
| A16 | Đổi email đăng nhập | UI (`/account/profile`, 16/12) + Live HTTP | **Đạt** | Nút `"Đổi email"` mở hộp thoại 2 bước. Đổi xong, hồ sơ và khung tài khoản hiện email mới, F5 vẫn giữ; email mới đăng nhập được, email cũ bị từ chối. Email đã dùng báo `"Email đã được sử dụng."`; sai mật khẩu, sai mã 6 lần, mã cũ sau khi gửi lại đều bị chặn đúng. Mã lấy trên trang (không SMTP), chưa kiểm thư Gmail thật. |
| A17 | `/account/addresses`: thêm 2 địa chỉ, đặt #2 mặc định, sửa #1, xóa #1 | Live DB + Live HTTP (16/12) | **Đạt** | Thêm 2 địa chỉ, đặt #2 mặc định, sửa và xóa #1: luôn đúng 1 địa chỉ mặc định. |
| A18 | Bỏ cờ mặc định của địa chỉ đang mặc định | Live DB + Live HTTP (16/12) | **Đạt** | Trả `422` `"Hãy chọn địa chỉ khác làm mặc định trước."`, mặc định không đổi. |

### 2.3 Phân quyền, người dùng, thông báo, audit, báo cáo (`A19 → A32`)

| ID | Nội dung kiểm thử | Hình thức test | Kết quả | Ghi chú |
| --- | --- | --- | --- | --- |
| A19 | Chưa đăng nhập mở `/admin`, `/internal/login`, `/warehouse/inventory` & gọi API | UI + Live HTTP | **Đạt** | UI chuyển về `/login` (giữ `from` cho `ADMIN`); API trả `401`. |
| A20 | `CUSTOMER` truy cập `/admin`, `/admin/users`, `/sales/orders`, `/api/inventory` | UI + Live HTTP | **Đạt** | UI hiện thẻ `AccessDenied` thống nhất; API trả `403`. |
| A21 | `SALES` vào `/warehouse/inventory`, `/admin/reports`; `WAREHOUSE` vào `/sales/orders`; `TECHNICIAN` vào `/admin/users`; `ADMIN` vào `/checkout` | UI + Live Service | **Đạt** | UI hiện thẻ `AccessDenied` thống nhất kèm sidebar/header đầy đủ; API báo cáo trả `403` cho `SALES`. |
| A22 | `ADMIN` quản lý người dùng: tạo tài khoản, trùng email `409`, lọc/tìm, sửa | Policy test + Live HTTP (16/12) | **Đạt** | Tạo SALES mới và đăng nhập được; trùng email `409`; tìm/lọc, sửa tên đúng; SALES gọi `/admin/users` bị `403`. Policy `29/29` PASS. |
| A23 | Khóa tài khoản kèm lý do → mất quyền ngay → mở khóa đăng nhập lại | Policy test + Live HTTP (16/12) | **Đạt** | Khóa xong, request kế tiếp của phiên cũ trả `401`; đăng nhập lại bị `403`; mở khóa thì đăng nhập được. |
| A24 | `ADMIN` tự khóa / tự hạ quyền chính mình | Policy test + Live HTTP (16/12) | **Đạt** | Tự khóa và tự hạ quyền đều `409`, đúng thông báo. |
| A25 | Thông báo khi đơn đổi trạng thái | UI, 2 tab SALES + CUSTOMER (16/12) | **Đạt** | SALES chuyển đơn `#HC2026110048` qua 3 trạng thái; khách nhận 3 thông báo đúng đơn, số chưa đọc 0 → 3, bấm vào mở đúng chi tiết đơn. |
| A26 | Đánh dấu đã đọc 1 thông báo / đọc tất cả | UI (`/account/notifications`, 16/12) | **Đạt** | Đọc một: 3 → 2; đọc tất cả: 2 → 0; F5 vẫn giữ, badge header khớp. |
| A27 | User khác gọi `PATCH /notifications/{id}/read` | Live HTTP (`http://localhost:8080`) | **Đạt** | Trả `404` `"Không tìm thấy thông báo."`. |
| A28 | `ADMIN` xem `/admin/audit-logs` | Live DB (`homecare_local`) | **Đạt** | `115` bản ghi thật (`LOGIN_SUCCESS`, `LOGOUT`, ...), chỉ đọc, không chứa mật khẩu/hash. |
| A29 | `ADMIN` xem báo cáo kỳ có dữ liệu (`2026-01-01` → `2026-12-31`) | Live `ReportService::dashboard` | **Đạt** | Trả đủ `sales`, `ordersByStatus`, `topProducts`, `lowStock`, `decisionTools`, `metricSources`, `dataStatus`. |
| A30 | Xuất CSV doanh thu (`revenue.csv`) | Live `ReportService::revenueCsv` | **Đạt** | Có **UTF-8 BOM** tương thích Excel tiếng Việt, `23` dòng, header đầy đủ. |
| A31 | In / Lưu PDF báo cáo trên `/admin/reports` | UI + xuất PDF bằng Edge headless (16/12) | **Đạt (sau khi sửa L1)** | Nút in gọi đúng `window.print()`; PDF đủ 5 bảng, không còn trang trống: A4 dọc 2 trang, A4 ngang 3 trang. Chưa bấm tay qua hộp thoại in của hệ điều hành. |
| A32 | Báo cáo kỳ không có dữ liệu (`2020-01-01` → `2020-01-31`) | Live `ReportService::dashboard` | **Đạt** | Trả dữ liệu rỗng sạch, không lỗi `500`. |

### 2.4 Lỗi và vấn đề phát hiện ngày 16/12 (L1 đã sửa, còn lại chưa sửa)

| ID | Mức | Mô tả | Nguyên nhân / hướng sửa |
| --- | --- | --- | --- |
| L1 | Cao (`A31`) — **Đã sửa** | PDF ở `/admin/reports` mất toàn bộ bảng số liệu | `.hc-app--staff .hc-modal--bare { overflow: hidden }` thắng CSS in nên cắt hết phần dưới tiêu đề. Đã sửa khối `@media print` trong `client/src/styles/admin-template.css`: hộp thoại in hết nội dung, phần trang phía sau bỏ khỏi luồng nên hết trang trống, và chỉ áp dụng khi đang mở bản xem trước. |
| L2 | Trung bình | `npm test` client: 112/113, lỗi 1 test | `client/tests/notification-audit-services.test.js:160` vẫn chờ `/internal/login`, trong khi cổng đăng nhập đã gộp về `/login` (mục 1.1). Cần cập nhật kỳ vọng của test. |
| L3 | Trung bình (dữ liệu demo) | Khối thanh toán của đơn COD mẫu chưa thu tiền báo "Khoản thanh toán không khớp snapshot đơn." | 13 đơn COD seed có `orders.payment_status = UNPAID` nhưng `payments.status = PENDING` (`008_orders_payments.sql`). Chuyển trạng thái đơn vẫn chạy. Thuộc phần đơn hàng/thanh toán. |
| L4 | Thấp | `scripts/start-api.ps1` không nạp các biến `MAIL_*` | Chạy API native thì không gửi được OTP qua SMTP dù `.env` đã cấu hình; chạy Docker thì có nạp. |
| L5 | Trung bình | Header trang khách tràn ngang ở màn 1024px khi đã đăng nhập | Đo ở `/account/orders/48`: nội dung rộng 1134px trên màn 1024px, nút tài khoản bị cắt; ở 1280px không tràn. Sửa trong `client/src/components/Header.jsx`. |

---

## 3. Kết quả kiểm chứng tự động (Build, Lint & Tests)

| Lệnh kiểm chứng | Kết quả |
| --- | --- |
| `cd client && npm run build` | **PASS** (`✓ built in 7.27s`) |
| `node client/tests/account-validation.test.js` | **PASS** (`10/10` tests, 16/12) |
| `cd client && npm test` (toàn bộ, 16/12) | **113/114**, lỗi 1 test (L2) |
| `docker compose exec -T api php tests/auth-profile-test.php` | **PASS** (`76` auth guard/validation checks) |
| `docker compose exec -T api php tests/admin-user-management-test.php` | **PASS** (`29` admin user-management policy checks) |
| `docker compose exec -T api php tests/notification-audit.test.php` | **PASS** |
| `php -l` cho 6 file PHP thay đổi/mới (`index.php`, `auth-middleware.php`, `validation-middleware.php`, `admin-user-service.php`, `auth-service.php`, `mailer.php`) | **PASS** (0 lỗi cú pháp) |

---

## 4. Ghi chú bàn giao & review cho nhóm
1. **Về ca `A07`:** Kịch bản gốc tách 2 cổng đăng nhập (`/login` và `/internal/login`). Theo tối ưu mới, hệ thống gộp 1 cổng đăng nhập duy nhất tại `/login` để khách hàng không thấy khái niệm cổng nội bộ; phân quyền được giữ chặt ở route guard (`ProtectedRoute` / `CustomerRoute`) và backend (`401`/`403`).
2. **Về ca `A16`:** đã thêm `client/src/components/account/EmailDialog.jsx` gọi 2 API `/auth/email-change/request` và `/auth/email-change/confirm`. Chỉ khách thấy nút này; tài khoản nhân viên không có. Backend chưa gửi cảnh báo về email cũ và chưa ghi audit khi đổi email, nên cân nhắc bổ sung.
3. **Việc còn lại:** sửa L2; kiểm một lần thư OTP gửi thật qua SMTP (A10, A16); báo L3 cho người phụ trách đơn hàng/thanh toán; sửa L4, L5.
4. **Về môi trường test:** Các tài khoản demo `@example.test` trong DB local hiện đang ở trạng thái `DISABLED`; khi test mới cần dùng tài khoản `@gmail.com` / `@gm.uit.edu.vn` đang `ACTIVE`.
