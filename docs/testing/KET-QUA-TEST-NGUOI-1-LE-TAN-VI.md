# Báo cáo kết quả test Người 1 (`A01 → A32`) & Chi tiết thay đổi

- **Người thực hiện:** Lê Tấn Vĩ (Người 1 — Tài khoản, hồ sơ, phân quyền, quản lý người dùng, thông báo, audit, báo cáo)
- **Ngày kiểm thử:** 15/12/2026
- **Nhánh làm việc:** `feature/le-tan-vi-latest-sync`
- **Tham chiếu kịch bản:** `docs/testing/KICH-BAN-TEST-4-NGUOI.md` (Mục 2.1, 2.2, 2.3 — 32 ca `A01 → A32`)
- **Môi trường kiểm thử:**
  - Frontend: Vite Dev Server (`http://localhost:5173`)
  - Backend API: PHP 8.3 + Apache Docker (`http://localhost:8080`)
  - Database: MySQL Docker (`homecare_local`, đã migrate đủ 28 migration và seed dữ liệu)
  - Tài khoản `ACTIVE` dùng khi test: 5 vai trò (`CUSTOMER`, `ADMIN`, `SALES`, `WAREHOUSE`, `TECHNICIAN`), tách phiên song song theo tab qua header `X-Tab-Id`.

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
| A10 | Quên mật khẩu → nhận OTP → đặt mật khẩu mới | Backend test (`auth-profile-test.php`) | **Đạt (BE) / Cần bấm tay UI Gmail** | Do `.env` đang bật `MAIL_HOST` SMTP thật nên không hiện `previewCode` trên màn hình; luồng BE đã pass test tự động. |
| A11 | Cooldown 30s xin lại mã & nhập sai OTP 6 lần | Backend test + Code review UI | **Đạt (BE) / Cần bấm tay UI** | UI khóa nút `"Gửi lại mã"` 30s (`Gửi lại sau 30s`); BE trả `429` cho cooldown 30s và lần nhập sai OTP thứ 6. |

### 2.2 Hồ sơ và địa chỉ (`A12 → A18`)

| ID | Nội dung kiểm thử | Hình thức test | Kết quả | Ghi chú |
| --- | --- | --- | --- | --- |
| A12 | `/account/profile`: chế độ chỉ đọc → sửa tên, SĐT, ngày sinh → Lưu → F5 | UI | **Đạt** | Dữ liệu mới giữ nguyên sau F5. |
| A13 | Ngày sinh tương lai (`01/01/2030`) & SĐT trùng (`0901234567`) | UI | **Đạt** | Báo `"Ngày sinh chưa hợp lệ."` (`422`) và `"Số điện thoại đã được sử dụng."` (`409`). |
| A14 | Upload ảnh đại diện PNG thật và file `.txt` đổi tên `.png` | UI | **Đạt** | Ảnh thật hiện ngay; file giả bị chặn với `"Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP."`. |
| A15 | Đổi mật khẩu: sai mật khẩu hiện tại → đúng mật khẩu hiện tại | UI | **Đạt** | Lần 1 báo `"Mật khẩu hiện tại chưa đúng."`; lần 2 đổi thành công. |
| A16 | Đổi email đăng nhập | UI + Code review | **Chưa mở trên UI (BE có API)** | Backend đã có `POST /auth/email-change/request` và `POST /auth/email-change/confirm` (`server/routes/auth-routes.php`), nhưng UI `/account/profile` đang cố ý khóa chỉ đọc email đăng nhập. |
| A17 | `/account/addresses`: thêm 2 địa chỉ, đặt #2 mặc định, sửa #1, xóa #1 | Live DB (`UserService`) | **Đạt** | Luôn giữ đúng 1 địa chỉ mặc định (`defaultIds=[15]`), sửa và xóa thành công. |
| A18 | Bỏ cờ mặc định của địa chỉ đang mặc định | Live DB (`UserService`) | **Đạt** | Trả `422` `"Hãy chọn địa chỉ khác làm mặc định trước."`. |

### 2.3 Phân quyền, người dùng, thông báo, audit, báo cáo (`A19 → A32`)

| ID | Nội dung kiểm thử | Hình thức test | Kết quả | Ghi chú |
| --- | --- | --- | --- | --- |
| A19 | Chưa đăng nhập mở `/admin`, `/internal/login`, `/warehouse/inventory` & gọi API | UI + Live HTTP | **Đạt** | UI chuyển về `/login` (giữ `from` cho `ADMIN`); API trả `401`. |
| A20 | `CUSTOMER` truy cập `/admin`, `/admin/users`, `/sales/orders`, `/api/inventory` | UI + Live HTTP | **Đạt** | UI hiện thẻ `AccessDenied` thống nhất; API trả `403`. |
| A21 | `SALES` vào `/warehouse/inventory`, `/admin/reports`; `WAREHOUSE` vào `/sales/orders`; `TECHNICIAN` vào `/admin/users`; `ADMIN` vào `/checkout` | UI + Live Service | **Đạt** | UI hiện thẻ `AccessDenied` thống nhất kèm sidebar/header đầy đủ; API báo cáo trả `403` cho `SALES`. |
| A22 | `ADMIN` quản lý người dùng: tạo tài khoản, trùng email `409`, lọc/tìm, sửa | `tests/admin-user-management-test.php` | **Đạt** | `29/29` policy checks PASS. |
| A23 | Khóa tài khoản kèm lý do → mất quyền ngay → mở khóa đăng nhập lại | `tests/admin-user-management-test.php` + `auth-profile-test.php` | **Đạt** | Kiểm chứng vô hiệu hóa phiên ngay khi `status = DISABLED`. |
| A24 | `ADMIN` tự khóa / tự hạ quyền chính mình | `tests/admin-user-management-test.php` | **Đạt** | Chặn với HTTP `409`. |
| A25 | Thông báo khi đơn đổi trạng thái | `tests/notification-audit.test.php` | **Đạt (BE) / Cần bấm tay UI** | Payload và đích thông báo đã pass; có thể kiểm tra trực quan thêm badge ở `/account/notifications`. |
| A26 | Đánh dấu đã đọc 1 thông báo / đọc tất cả | `tests/notification-audit.test.php` | **Đạt (BE) / Cần bấm tay UI** | Kiểm tra thêm thao tác click trên `/account/notifications` nếu cần ảnh chụp. |
| A27 | User khác gọi `PATCH /notifications/{id}/read` | Live HTTP (`http://localhost:8080`) | **Đạt** | Trả `404` `"Không tìm thấy thông báo."`. |
| A28 | `ADMIN` xem `/admin/audit-logs` | Live DB (`homecare_local`) | **Đạt** | `115` bản ghi thật (`LOGIN_SUCCESS`, `LOGOUT`, ...), chỉ đọc, không chứa mật khẩu/hash. |
| A29 | `ADMIN` xem báo cáo kỳ có dữ liệu (`2026-01-01` → `2026-12-31`) | Live `ReportService::dashboard` | **Đạt** | Trả đủ `sales`, `ordersByStatus`, `topProducts`, `lowStock`, `decisionTools`, `metricSources`, `dataStatus`. |
| A30 | Xuất CSV doanh thu (`revenue.csv`) | Live `ReportService::revenueCsv` | **Đạt** | Có **UTF-8 BOM** tương thích Excel tiếng Việt, `23` dòng, header đầy đủ. |
| A31 | In / Lưu PDF báo cáo trên `/admin/reports` | Chưa chạy tự động | **Cần bấm tay trình duyệt** | Hộp thoại in `window.print()` của trình duyệt. |
| A32 | Báo cáo kỳ không có dữ liệu (`2020-01-01` → `2020-01-31`) | Live `ReportService::dashboard` | **Đạt** | Trả dữ liệu rỗng sạch, không lỗi `500`. |

---

## 3. Kết quả kiểm chứng tự động (Build, Lint & Tests)

| Lệnh kiểm chứng | Kết quả |
| --- | --- |
| `cd client && npm run build` | **PASS** (`✓ built in 7.27s`) |
| `node client/tests/account-validation.test.js` | **PASS** (`9/9` tests) |
| `docker compose exec -T api php tests/auth-profile-test.php` | **PASS** (`76` auth guard/validation checks) |
| `docker compose exec -T api php tests/admin-user-management-test.php` | **PASS** (`29` admin user-management policy checks) |
| `docker compose exec -T api php tests/notification-audit.test.php` | **PASS** |
| `php -l` cho 6 file PHP thay đổi/mới (`index.php`, `auth-middleware.php`, `validation-middleware.php`, `admin-user-service.php`, `auth-service.php`, `mailer.php`) | **PASS** (0 lỗi cú pháp) |

---

## 4. Ghi chú bàn giao & review cho nhóm
1. **Về ca `A07`:** Kịch bản gốc tách 2 cổng đăng nhập (`/login` và `/internal/login`). Theo tối ưu mới, hệ thống gộp 1 cổng đăng nhập duy nhất tại `/login` để khách hàng không thấy khái niệm cổng nội bộ; phân quyền được giữ chặt ở route guard (`ProtectedRoute` / `CustomerRoute`) và backend (`401`/`403`).
2. **Về ca `A16`:** Nếu nhóm thống nhất mở tính năng tự đổi email trên giao diện hồ sơ, chỉ cần bổ sung modal gọi 2 API `/auth/email-change/request` và `/auth/email-change/confirm` đã có sẵn ở backend.
3. **Về môi trường test:** Các tài khoản demo `@example.test` trong DB local hiện đang ở trạng thái `DISABLED`; khi test mới cần dùng tài khoản `@gmail.com` / `@gm.uit.edu.vn` đang `ACTIVE`.
