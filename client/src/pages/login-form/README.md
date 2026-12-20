# Đăng nhập / đăng ký khách hàng (CUS-01, CUS-02)

`LoginForm.jsx` → `services/auth-service.js` → PHP `/auth/login`, `/auth/register` (MySQL). Không còn OTP: đặc tả MVP dùng email + mật khẩu, OTP SMS nằm ngoài MVP.

- Đăng nhập: email hoặc số điện thoại + mật khẩu. Sai 5 lần liên tiếp khóa đăng nhập tài khoản 15 phút (429).
- Đăng ký: họ tên, email, số điện thoại tùy chọn, mật khẩu 8–200 byte UTF-8 có chữ và số. Chỉ tạo CUSTOMER; trùng email/điện thoại trả 409.
- Quên mật khẩu: `/forgot-password` dùng lại luồng khôi phục của `StaffLogin` (`audience="customer"`). Mã dùng một lần hiển thị trên trang vì chưa có dịch vụ email; bị chặn khi `APP_ENV=production`.
- Thành công gọi `refreshSession()` của `AuthProvider`, rồi quay lại `state.returnTo` (CustomerRoute) hoặc `state.from` (ProtectedRoute) nếu là đường dẫn nội bộ, ngược lại về workspace theo role.

Vite dev hiển thị nút điền tài khoản demo `customer.homecare@gmail.com` / `Demo@1234567890!` (từ `server/db/seeds/001_auth_demo_users.sql`). Contract chi tiết: `docs/api/AUTH-PROFILE.md`.

Form đăng nhập đọc `FormData` tại thời điểm submit (`loginCredentialsFromForm` trong `utils/account-validation.js`) để dùng đúng nội dung ô nhập, kể cả khi trình duyệt/password manager tự điền mà chưa đồng bộ state React. Email/số điện thoại được chuẩn hóa; mật khẩu giữ nguyên từng ký tự. Nếu API trả 401 và mật khẩu có khoảng trắng đầu/cuối, giao diện nhắc kiểm tra lại; không tự cắt khoảng trắng hoặc bỏ kiểm tra mật khẩu.

Đăng nhập tại `/login` trên frontend (mặc định cổng 5173). API `/auth/login` chỉ nhận POST kèm phiên/CSRF theo client; mở URL API bằng thanh địa chỉ gửi GET nên trả 405. Khi kiểm tra Network, chọn request POST được tạo sau khi bấm Đăng nhập; 401 là thông tin xác thực bị từ chối, 429 là khóa tạm/throttling. Không chia sẻ payload chứa mật khẩu.
