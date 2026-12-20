# Kiểu chữ iCiel Gotham

ADMIN, SALES, WAREHOUSE và TECHNICIAN dùng cùng font/token với CUSTOMER qua `.hc-app--staff` trong `typography.css`: tiêu đề trang 26/34px Bold, tiêu đề card 16/22px Medium, tiêu đề nhóm nhỏ 14/20px Medium, nội dung 14px và chú thích 12/18px. Nhãn bảng/trạng thái dùng 12px Medium, không ép viết hoa. Các mã giao dịch vẫn dùng monospace. Biểu đồ ECharts dùng Gotham và vẽ lại sau khi font nội bộ tải xong để tránh giữ font dự phòng trên canvas.

Font được phục vụ nội bộ từ `client/src/assets/fonts/`, khai báo tại `client/src/styles/typography.css` và preload ở `client/index.html`. Vite tạo tên asset có hash khi build; trang không cần gọi Google Fonts.

- Nội dung, bảng, form và chữ nhỏ: **Medium**. CSS weight 400–600 cùng dùng file Medium.
- **Bold có chọn lọc**: tiêu đề chính h1, giá, tổng tiền và nút mua/đặt hàng chính. Tiêu đề nhóm h2–h6 và tên sản phẩm dùng **Medium**. Family `--font-display` chỉ định font, không tự ép tất cả chữ thành Bold. Các weight cũ 700–900 dùng cùng file Bold, không tạo nét đậm giả.
- Phụ đề, chú thích và hướng dẫn phụ dùng **Medium**, qua biến `--weight-caption: 500`. Không sử dụng Thin hoặc Ultra. Nhãn form, nút và trạng thái vẫn dùng Medium/Bold.

Token `--font-body`, `--font-display` và Tailwind `--font-sans` thống nhất family `iCiel Gotham`. Các trang đăng nhập, quản trị và chatbot dùng token chung. Tên ô danh mục trang chủ là 18px trên điện thoại, 20px từ breakpoint sm; tiêu đề nhóm storefront 26px, trang danh sách 28–32px. Thẻ sản phẩm dùng tên 16px/17px (mobile/desktop), tối đa hai dòng và chiều cao cố định; giá 18px/22px Bold tách hàng; hãng, đánh giá và tồn dùng 13px Medium. Hãng không có nền màu/ép viết hoa. Giữ bo góc và các thao tác mua/yêu thích đã có. Font hệ thống dự phòng dùng cho ký tự thiếu; hai file hiện tại có chữ tiếng Việt nhưng không có glyph U+20AB (₫). Các mã kỹ thuật dùng monospace hệ thống như trước.

Khoảng cách thẻ: 8px giữa metadata/tên/đánh giá; tối thiểu 16px giữa nhóm thông tin và giá, 6px giữa giá và trạng thái tồn. Mô tả và thông số chi tiết sản phẩm 14px, line-height 1.6. Menu điều hướng vẫn có thể viết hoa; bỏ viết hoa cưỡng bức ở nhãn bộ lọc và dùng chữ tự nhiên cho tiêu đề banner.

Danh sách sản phẩm dùng một cột dưới 380px, hai cột từ 380px để tên và giá không bị ép hẹp. Giá giữ trên một dòng.
Giá định dạng dài hơn 11 ký tự dùng 16px riêng trên màn hình hẹp, giữ cùng line-height để không lệch hàng; từ sm trở lên giá vẫn 22px.
