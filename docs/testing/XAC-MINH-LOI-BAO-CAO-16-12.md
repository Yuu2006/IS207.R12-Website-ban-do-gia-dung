# Xác minh lỗi từ báo cáo của Tấn Vĩ, Lan Chi, Đình Tùng

Ngày 17/12/2026, chạy trên `develop` (cộng các thay đổi chưa commit ở nhánh `fix/rental-cod-handover-review-audit`), DB Docker cục bộ. Mỗi mục được đối chiếu với code và chạy lại bằng API hoặc trình duyệt; cột "Kết luận" ghi đúng điều đã quan sát.

## 1. Tấn Vĩ (Người 1)

| Điểm trong báo cáo | Kết luận | Bằng chứng |
| --- | --- | --- |
| Test `notification-audit-services.test.js` chờ `/internal/login` | **Đúng**, nằm trên nhánh `feature/le-tan-vi-latest-sync` | Chạy test trên nhánh: `'/login'` ≠ `'/internal/login'` (dòng 160). Đã giao cho phiên sửa nhánh. |
| Header khách tràn ngang ở 1024 px | **Đúng**, đã sửa ở nhánh hiện tại (chưa commit) | `scrollWidth` 1134 → 1009. Nhánh của Tấn Vĩ chưa có bản sửa này. |
| 13 đơn COD mẫu lệch trạng thái thanh toán | **Đúng, tái hiện được. Lỗi nằm ở seed** | Đúng 13 đơn COD đang mở (id 32–34, 37–41, 44–48) có sổ thanh toán `PENDING` trong khi đơn là `UNPAID`; checkout thật tạo sổ `UNPAID`. Giao đơn #32: **409 `PAYMENT_CONFLICT`**. `payment-service.php:33` so `status` của sổ với `payment_status` của đơn. Nguồn: `server/db/seeds/008_orders_payments.sql` (dòng 364 trở đi). |
| `scripts/start-api.ps1` không nạp `MAIL_*` | **Đúng** nhưng chỉ khi nhánh được merge | Danh sách cho phép (dòng 11) không có `MAIL_*`; biến này chỉ tồn tại trên nhánh của Tấn Vĩ. |
| Nên cảnh báo email cũ và ghi nhật ký khi đổi email | **Đúng, chưa có** | `confirmEmailChange` không ghi audit. |

## 2. Lan Chi (Người 3)

| Điểm | Kết luận | Bằng chứng |
| --- | --- | --- |
| Chưa đăng nhập bấm "Thêm vào giỏ" chỉ hiện thông báo, không chuyển trang đăng nhập | **Đúng** | API trả 401 `AUTH_REQUIRED`; ba nơi xử lý (`HomePage.jsx:91`, `ProductListPage.jsx:217`, `LiveCatalogProductPage.jsx:168`) chỉ hiện chữ lỗi. |
| Quay lại sản phẩm sau đăng nhập | **Chưa làm được dù có chuyển trang** | `customerReturnPath` (`utils/customer-session.js:10`) chỉ cho `/orders`, `/checkout`, `/cart`, `/payment/result`; trang `/products/...` bị đổi về `/orders`. |
| Voucher, COD, quản lý đơn, trả hàng + hoàn 9.990.000 đ | Không có lỗi nêu ra; tôi không chạy lại các ca này trong đợt này | |

## 3. Đình Tùng (Người 2)

| Ca | Kết luận | Bằng chứng |
| --- | --- | --- |
| B03 tìm "zzzz" | **Không phải lỗi** | Hiện "Không tìm thấy sản phẩm" kèm nút "Xóa bộ lọc", số sản phẩm 0, không trắng trang. |
| B09 sửa tồn kho trực tiếp | Đạt ở server | `PUT /api/variants/{id}` có `stock_quantity` → 422 "Tồn kho chỉ thay đổi qua điều chỉnh kho…". |
| B10 form sửa SKU không hiện lại lịch khuyến mãi | **Không tái hiện** | Form nạp đúng "Khuyến mãi từ/đến" (`2026-11-02T08:43`); lưu rồi đọc lại khớp. Cái thấy được là định dạng `mm/dd/yyyy hh:mm AM` do ô `datetime-local` theo ngôn ngữ trình duyệt (đúng ý kiến #1 của báo cáo). Lưu bằng form còn làm mất phần giây (08:43:12 → 08:43:00), vô hại. |
| B12 ảnh > 5 MB, file giả, ảnh thứ 11 | **Đạt nhưng có lỗi thông báo** | File giả: 400. Ảnh thứ 11: 422 "Mỗi sản phẩm tối đa 10 ảnh." File 6 MB: 400 "Upload ảnh thất bại." (không nói quá 5 MB). File 9 MB: **HTTP 200**, trả kèm cảnh báo PHP `POST Content-Length … exceeds the limit` và thông báo sai "CSRF token chưa hợp lệ". Nguyên nhân: PHP `upload_max_filesize=6M`, `post_max_size=8M`, `display_errors=1`. |
| B13 ngừng bán, đơn cũ còn tên/giá | Đạt | Ẩn sản phẩm có đơn: trang công khai 404, đơn #24 vẫn hiện "Máy lạnh Casper 1 HP", 6.490.000 đ. Đã khôi phục. |
| B16 xuất quá tồn | Đạt | 400 "Số lượng xuất vượt quá tồn kho hiện tại", tồn 16, nhật ký kho vẫn 10 dòng. |
| B20 URL so sánh khác danh mục | Đạt | `/compare?product=2&with=58&with2=3`: máy lạnh (58) bị bỏ, ô 2 trống, tủ lạnh 3 vào bảng. |
| B27 form thêm quy tắc FitCheck ở cuối danh sách | **Đúng** | Với 13 quy tắc, nút ở y=433 và form ở y=3323; trang không tự cuộn tới. Code: `FitRulesPreviewPage.jsx:96` đặt form sau `.fr-list`. |
| Lỗi phụ tìm thấy | **Nhẹ** | `PUT /api/products/{id}` với `is_active: false` (boolean JSON) trả **500** (`SQLSTATE 1366: Incorrect integer value ''`). Giao diện gửi `1/0` nên không gặp, nhưng server nên trả 422 hoặc ép kiểu. |
| B11 giá trị thuộc tính hiển thị ở trang chi tiết | Một phần | Trang chi tiết hiện các thông số động đã seed; chưa tự tạo thuộc tính mới để thử. |

## 4. Đề xuất sửa

> Đã làm: mục 1, 2, 3, 4, 5 nằm ở PR #42; việc che email, bỏ session theo tab và sửa test đăng nhập của nhánh Tấn Vĩ nằm ở PR #41. Mục 6 và 7 chưa làm.


1. **Seed đơn COD** (Nặng): đổi sổ thanh toán của 13 đơn COD đang mở thành `UNPAID` trong `008_orders_payments.sql`, và thêm một câu `UPDATE` một lần cho DB đã dựng. Thêm kiểm tra seed: trạng thái sổ phải khớp đơn.
2. **Upload ảnh** (Trung bình): trả 413 JSON rõ ràng khi `CONTENT_LENGTH` vượt `post_max_size`, đồng bộ `upload_max_filesize` về 5 MB hoặc ánh xạ `UPLOAD_ERR_INI_SIZE` sang thông báo "tối đa 5 MB", tắt `display_errors`.
3. **Thêm giỏ khi chưa đăng nhập** (Trung bình): 401 thì chuyển tới `/login` với `returnTo`; mở rộng `customerReturnPath` cho `/products/<id>`; gom ba chỗ xử lý thành một hàm.
4. **Form FitCheck** (Nhẹ): đưa form lên trên danh sách và cuộn tới khi mở.
5. **Validate boolean `is_active`** ở `product-controller.php` (Nhẹ).
6. **Ngày giờ** (Nhẹ): ~~hiển thị ô `datetime-local` theo dd/mm/yyyy~~ — **đã xử lý** trên nhánh `fix/login-lockout-shared-network-dates`: mọi ô ngày/giờ dùng `DateField` (dd/mm/yyyy, HH:mm), không phụ thuộc locale trình duyệt.
7. Nhánh Tấn Vĩ: thêm `MAIL_*` vào danh sách cho phép của `start-api.ps1`; ghi audit và gửi cảnh báo email cũ khi đổi email.

## 5. Dữ liệu tôi làm thay đổi

- Đơn #45 (`HC2026110045`) bị chuyển từ "chờ xác nhận" sang "đã xác nhận" khi tôi thử luồng giao đơn COD.
- Thêm vài dòng nhật ký đăng nhập/audit; ảnh sản phẩm thử đã xóa mềm; các thay đổi bật/tắt sản phẩm 58 và SKU 2 đã khôi phục.
