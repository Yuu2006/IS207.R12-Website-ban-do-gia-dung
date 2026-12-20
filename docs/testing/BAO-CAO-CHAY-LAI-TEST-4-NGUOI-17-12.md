# Báo cáo chạy lại test 4 người — 17/12/2026

Chạy trên `develop` tại `d9d0327` (đã gộp PR #41–#45). Mỗi nhóm test dùng **DB MySQL tạm, seed mới** (`homecare_verify`, `homecare_verify2`) với API tạm; không đụng DB dev dùng chung. Hai DB tạm và container tạm đã xóa sau khi chạy.

## 1. Bộ test tự động

| Bộ test | Kết quả |
| --- | --- |
| `client` — `node --test` | **122/122** đạt |
| `run-order-mysql-tests.mjs --docker` (đơn, thanh toán, chatbot, dashboard, thông báo/audit, đánh giá, thuê, đua tranh 2 tiến trình) | đạt, 51 kiểm tra MySQL, 0 lỗi |
| `run-warranty-mysql-tests.mjs` | đạt: 209 + 53 kiểm tra, 99 kiểm tra dựng DB |
| `scripts/*.test.mjs` (auth-profile 6, catalog-inventory 8, rbac 2, room-fit 1, upload 1, voucher-admin 1) | **19/19** đạt |

## 2. Kịch bản theo người (gọi API thật, từng ca có đối chiếu số)

| Người | Ca | Đạt | Ghi chú |
| --- | --- | --- | --- |
| 1 | A01–A32 | 31/32 chạy được | A31 (hộp in PDF) chưa thử. A09 chỉ kiểm bằng API (phiên mất → 401) |
| 2 | B01–B31 | 30/31 | B20 (sửa URL `/compare`) chưa kiểm vì là logic phía client. B07–B18 do `catalog-inventory-api.test.mjs`; B27 chạy riêng (tạo quy tắc → FitCheck đổi → tắt → quay lại) |
| 3 | C01–C32 | 29/32; **3 ca bị chặn** C20–C22 | C19 chạy với số tài khoản giả; VNPay chưa có khóa Sandbox; C29 là hoàn tiền mô phỏng |
| 4 | D01–D31 | 31/31 | D09: bị 429 ở lần tra thứ 21 trong 10 phút |
| Liên thông | E1–E7 | 7/7 | Tồn 5→3→2→3; thu 19.000.000, hoàn 9.500.000, ròng +9.500.000 khớp dashboard |

Số liệu chính đã đối chiếu: KHAITRUONG10 giảm 1.000.000 (tổng 10.790.000), MAYGIAT5 11.200.500, THANTHIET 10.990.000; thuê 5 ngày 5.750.000, 3 ngày 5.480.000, 32 ngày tiền thuê 3.300.000; MINOR_DAMAGE 1.000.000 hoàn cọc 4.000.000; hoàn trả MG-002 11.387.336; TCO điện 8.160.750 / nước 1.696.500; báo giá bảo hành 1.550.000.

## 3. Giao diện (trình duyệt)

Đăng nhập khách và ADMIN ở `/login` đều vào đúng trang. Khách: `/account`, `/account/rentals`, `/account/warranty`, `/account/devices` hiển thị đủ. 1024 px: header không tràn, tên người dùng ẩn như thiết kế. 375 px: trang chủ, danh sách, chi tiết không tràn ngang, 0 ảnh vỡ trên 45 ảnh. `/products/999999` báo "Không tìm thấy sản phẩm.". Admin: `/admin/reports`, `/audit-logs`, `/rental-configs`, `/reviews`, `/users` tải được, không có dòng báo lỗi.

## 4. Điểm khác kịch bản (không phải lỗi)

1. WAREHOUSE gọi chuyển trạng thái bảo hành của SALES nhận **404** (kho không thấy yêu cầu đó), không phải 403.
2. Hoàn cọc thuê không tạo dòng `payments` riêng: số hoàn nằm ở `settlement.depositRefundAmount`, trạng thái thanh toán `DEPOSIT_REFUNDED`/`PARTIALLY_REFUNDED` và dòng lịch sử. Bấm hoàn lần 2 trả 200 nhưng không đổi gì.
3. Đơn "Hoàn một phần" tính hoàn theo dòng sau phân bổ voucher.
4. `checklist.notes` của kho nhận hàng trả bắt buộc (thay đổi ở PR #44): body thiếu `notes` trả 422 trước kiểm tra "chưa duyệt".

## 5. Chưa kiểm / bị chặn

B20 (sửa URL `/compare`), VNPay Sandbox thật (C20–C22; phần chữ ký IPN và hết hạn đã có test cô lập đạt), gửi thư SMTP thật, hộp in Windows (A31), thao tác bấm tay từng ca D13–D22 và D27–D31 trên giao diện (đã kiểm bằng API).

## 6. Việc còn mở (đã biết, chưa sửa)

- "Ngày bắt đầu chưa được xác nhận" ở trang thiết bị trong khi phiếu bảo hành có ngày bắt đầu.
- ~~`datetime-local` hiện `mm/dd/yyyy` theo locale trình duyệt.~~ **Đã xử lý** (nhánh `fix/login-lockout-shared-network-dates`): ô ngày dùng `DateField` nhập/hiển thị `dd/mm/yyyy`, không phụ thuộc locale. Quy ước ghi ở `CLAUDE.md` §6.
- Thông báo lỗi của các module khác ngoài đánh giá/bảo trì còn lộ tên trường tiếng Anh.
- ~~Khóa đăng nhập theo IP chung (nhiều máy cùng Wi-Fi có thể chặn nhau).~~ **Đã xử lý** (cùng nhánh): IP chỉ bị chặn khi nhiều tài khoản khác nhau cùng bị sai; sai trên một tài khoản chỉ khóa tài khoản đó. Chi tiết ở `docs/api/AUTH-PROFILE.md`.
- Đổi email chưa hủy các phiên đăng nhập khác.
