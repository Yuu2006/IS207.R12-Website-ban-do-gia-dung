-- Vá một lần cho DB đã seed trước khi luật đăng ký chỉ nhận @gmail.com / @gm.uit.edu.vn.
-- Đổi đúng 12 tài khoản demo từ <tên>@example.test sang <tên>.homecare@gmail.com.
-- An toàn khi chạy lại: tài khoản đã đổi không còn khớp, và bỏ qua nếu email đích đã tồn tại.
-- Không đụng tài khoản khác (kể cả tài khoản thử nghiệm còn dư dạng @example.test).
-- Sao lưu DB trước khi chạy. Cách chạy xem server/db/README.md.
UPDATE users u
LEFT JOIN users t ON t.email = CONCAT(SUBSTRING_INDEX(u.email, '@', 1), '.homecare@gmail.com')
SET u.email = CONCAT(SUBSTRING_INDEX(u.email, '@', 1), '.homecare@gmail.com')
WHERE t.id IS NULL
  AND u.email IN (
    'customer@example.test', 'admin@example.test', 'sales@example.test', 'warehouse@example.test', 'technician@example.test',
    'lan.tran@example.test', 'hung.le@example.test', 'ha.pham@example.test', 'tuan.vo@example.test',
    'mai.dang@example.test', 'khoa.bui@example.test', 'yen.hoang@example.test'
  );
