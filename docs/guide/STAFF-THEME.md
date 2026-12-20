# Bảng màu chung Customer và nhân viên

Nguồn màu là các token NORDKASA `--color-light-*` và `--color-status-*` trong `client/src/styles.css`, được dùng ở khu tài khoản khách trong `styles/account.css`.

`styles/admin-template.css` ánh xạ token cũ của khu nhân viên sang nguồn này. `styles/staff-theme.css`, import sau typography trong `main.jsx`, đồng bộ các component dùng chung dưới `.hc-app--staff`. AppShell gắn lớp này cho ADMIN, SALES, WAREHOUSE và TECHNICIAN.

- Nền trang: surface; thẻ và sidebar: surface-lowest; đầu bảng và hover: surface-low.
- Chữ chính: on-surface; chữ phụ: on-surface-variant; viền: outline-variant.
- Nút chính: primary navy; hover: primary-container. Nút phụ có viền; hành động nguy hiểm dùng accent-sale.
- Chờ: pending; đang xử lý: progress; hoàn tất: done; hủy/lỗi: error. Nhãn luôn giữ chữ mô tả.
- Màu từng chuỗi biểu đồ vẫn phân biệt dữ liệu; không dùng màu trạng thái để biểu thị các chuỗi không có ý nghĩa trạng thái.

Không thay đổi bố cục theo vai trò hoặc quyền truy cập. Khi thêm màn hình nhân viên, dùng các token này thay vì thêm màu hex riêng.
