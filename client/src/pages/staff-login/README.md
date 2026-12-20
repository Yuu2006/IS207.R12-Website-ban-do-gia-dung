# Đăng nhập nhân viên và quên mật khẩu (CUS-02, CUS-03)

Từ 16/12/2026 mọi vai trò đăng nhập ở `/login` (`LoginForm.jsx`); `/internal/login` và `/internal` chỉ chuyển hướng về `/login`. Component này hiện phục vụ `/forgot-password` với `audience="customer"` (chỉ có luồng khôi phục); không tự đăng ký tài khoản nội bộ.

`StaffLogin.jsx` → `services/auth-service.js` → PHP (MySQL):

- `POST /auth/staff/login` `{ identifier, password }` → phiên, chỉ cho ADMIN/SALES/WAREHOUSE/TECHNICIAN (CUSTOMER nhận 401). Giao diện dùng `POST /auth/login` chung cho mọi vai trò.
- Quên mật khẩu: `POST /auth/password-reset/request` `{ contact }` → `{ challengeId, email (đã che, ví dụ c***@gmail.com), previewCode, retryAfterSeconds }`; `.../verify` `{ challengeId, code }` → `{ resetToken }`; `.../confirm` `{ resetToken, newPassword }` → `{ passwordChanged: true }`. Mã 6 số, hạn 5 phút, tối đa 5 lần nhập, cooldown 30 giây, gắn với phiên trình duyệt đang thao tác.
- Mã chỉ là mô phỏng CUS-03: hiển thị trên trang vì chưa có email, endpoint trả 503 khi `APP_ENV=production`. Đặt lại thành công làm mọi phiên cũ của tài khoản hết hiệu lực.

Tài khoản demo: `admin.homecare@gmail.com`, `sales.homecare@gmail.com`, `warehouse.homecare@gmail.com`, `technician.homecare@gmail.com`, mật khẩu `Demo@1234567890!` (seed demo).
