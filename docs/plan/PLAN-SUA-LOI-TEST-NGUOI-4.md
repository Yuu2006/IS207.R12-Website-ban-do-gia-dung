# Kế hoạch sửa lỗi từ đợt test Người 4 (15/12/2026)

> **Trạng thái 17/12/2026: đã làm xong** các bước 1–11 và mục 3 (#11, #13), cộng việc thống nhất liên kết `/account/rentals`, trên nhánh `fix/rental-cod-handover-review-audit`. Kết quả kiểm tra: test client 114/114, bộ test MySQL cô lập đạt, đã xem lại trên trình duyệt ở 1024 px và 375 px. Chi tiết từng lỗi ở `docs/testing/BAO-CAO-TEST-NGUOI-4.md`.

Nguồn: `docs/testing/BAO-CAO-TEST-NGUOI-4.md` (13 lỗi, đánh số #1–#13). Mỗi lỗi dưới đây đã được đối chiếu với code; cột "Gốc" là nguyên nhân tìm thấy, không phải suy đoán. Chưa sửa dòng code nào.

## 0. Cần bạn quyết trước khi làm (ảnh hưởng nghiệp vụ)

| Câu hỏi | Gợi ý của tôi |
| --- | --- |
| **#2** Cho bàn giao đơn thuê sớm tối đa bao nhiêu ngày so với ngày bắt đầu? | Từ **1 ngày trước** ngày bắt đầu trở đi (hợp lý với việc giao hàng trước một ngày). Trước đó trả 409. |
| **#3** `MINOR_DAMAGE` có bắt buộc khấu trừ > 0 không? `MAJOR_DAMAGE` thì sao? | Bắt buộc > 0 cho `MINOR_DAMAGE`. `MAJOR_DAMAGE` giữ nguyên (loại máy khỏi kho thuê có thể không thu phí). Nếu không muốn ràng buộc thì chỉ đổi nhãn giao diện. |

## 1. Lỗi logic (làm trước, có test hồi quy)

### Bước 1 — #1 Bàn giao COD không xác nhận thu tiền (Nặng)

- **Gốc (hai lớp cùng sai):**
  - API: `server/services/rental-service.php:1591` dùng `$input['codCollected'] ?? … ?? true` nên thiếu trường vẫn coi là đã thu.
  - UI: `client/src/pages/warehouse/WarehouseRentalsPage.jsx:39` khởi tạo `useState(true)` nên ô "Xác nhận đã thu đủ tiền COD" luôn được tick sẵn, thủ kho chỉ cần bấm "Xác nhận bàn giao".
- **Sửa:**
  1. API: đổi mặc định thành `null` để thiếu trường rơi vào nhánh `COD_COLLECTION_REQUIRED` đã có sẵn (dòng 1592–1597). Không thêm nhánh mới.
  2. UI: `useState(false)`, nút bàn giao đơn COD bị khóa cho tới khi tick; đặt lại về `false` khi mở một đơn khác.
- **Test:** (đã làm) thêm ca vào `rental-mysql.test.php`: thiếu `codCollected` và `false` đều 422 `COD_COLLECTION_REQUIRED`, đơn vẫn `CONFIRMED` + `UNPAID`. Lưu ý: ca bàn giao ở dòng 283 là đơn VNPay nên không bị ảnh hưởng (nhận định ban đầu trong bản kế hoạch là sai).
- **Tài liệu:** `docs/api/RENTAL.md` ghi rõ `codCollected` bắt buộc với COD khi `deliver`.

### Bước 2 — #3 Kiểm tra `MINOR_DAMAGE` với phí 0 (Nhẹ, theo quyết định ở mục 0)

- **Gốc:** `rental-service.php:779-785` chỉ chặn `OK` có phí > 0; không có ràng buộc ngược cho `MINOR_DAMAGE`.
- **Sửa:** thêm một điều kiện cạnh đó: `MINOR_DAMAGE` và `damageFee <= 0` → 422 `INVALID_DAMAGE_FEE`. UI `WarehouseRentalsPage.jsx` (khối chọn tình trạng quanh dòng 414) hiện cảnh báo tương ứng trước khi gửi.
- **Test:** thêm 1 ca vào `rental-mysql.test.php`; ca D28 hiện có (phí 5.500.000) vẫn phải qua.

### Bước 3 — #2 Bàn giao trước ngày bắt đầu (Nhẹ, theo quyết định ở mục 0)

- **Gốc:** `applyDeliver` (`rental-service.php:1575`) chỉ kiểm trạng thái `CONFIRMED`, không so ngày.
- **Sửa:** so `start_date` với ngày hôm nay theo giờ Việt Nam; sớm hơn ngưỡng đã chọn → 409 với mã mới (ví dụ `DELIVERY_TOO_EARLY`). Dùng lại hàm lấy ngày theo múi giờ đã có trong service, không tự viết hàm mới.
- **Test:** bài test hiện chạy với `$currentClock = 2027-01-10` đúng bằng ngày bắt đầu nên vẫn qua; thêm 1 ca bàn giao sớm hơn ngưỡng.

### Bước 4 — #12 Ẩn đánh giá đã ẩn ghi audit trùng (Nhẹ)

- **Gốc:** `server/models/review-model.php:121-138` (`setVisibility`) không so `$before` với `$visible`, luôn UPDATE và INSERT audit.
- **Sửa:** nếu `(bool)$before === $visible` thì `commit` rồi trả kết quả hiện tại, không UPDATE, không ghi audit.
- **Test:** thêm 1 ca vào `server/tests/review-mysql.test.php`: gọi ẩn hai lần, bảng `audit_logs` chỉ tăng 1 dòng.

## 2. Giao diện (một PR riêng, kiểm bằng mắt ở 1024 px và 375 px)

| Bước | Lỗi | Gốc | Sửa |
| --- | --- | --- | --- |
| 5 | **#4** Header tràn ngang | `Header.jsx:163` nav hiện từ `lg` (1024 px) với 6 mục cách nhau 32 px, `Header.jsx:181/220/237` hiện tên người dùng cũng từ `lg`; tổng vượt 1024 | Chỉ hiện tên người dùng từ `xl`; giảm khoảng cách nav ở `lg` (`lg:gap-gutter-lg xl:gap-gutter-xl`); thêm `min-w-0` cho khối nav. Kiểm lại `document.scrollWidth <= innerWidth` ở 1024 và 1280. |
| 6 | **#5** Mã đơn đè tên khách (`/sales/rentals`) | `SalesRentalsPage.jsx:128` đặt cột mã `165px`, mã dài ~25 ký tự không xuống dòng | Cho mã `overflow-wrap: anywhere` (hoặc tăng lên khoảng 230 px); áp dụng tương tự cột mã ở `WarehouseRentalsPage.jsx` (dòng ~258). |
| 7 | **#6** Form quy tắc bảo trì bị ép | `care-pages.css:64` chia 2 cột `.8fr/1.2fr` từ 850 px, trong khi khung nhân viên đã mất ~200 px bên trái; bên trong `.hc-form-grid` (`app-shell.css:119`) lại chia 2 cột nữa | Đổi breakpoint xuống 1 cột ở `max-width: 1200px`; hoặc ép `.care-admin-form .hc-form-grid` thành 1 cột. |
| 8 | **#8** Ngày dạng ISO, mã enum, "−0 ₫" | `CustomerRentalsPage.jsx:207,572`, `SalesRentalsPage.jsx:165,294`, `WarehouseRentalsPage.jsx:258,330` in thẳng `startDate`; `rental-service.js:25-29` nhãn chứa `(MINOR_DAMAGE)`; timeline lấy `note` thô từ server | Thêm một hàm `formatDate` dùng chung trong `services/rental-service.js` (cùng chỗ với `formatVnd`) và dùng ở 6 chỗ trên; bỏ phần mã trong ngoặc ở nhãn; ẩn dòng "Phí trễ hạn" khi bằng 0 hoặc hiện "0 ₫" không dấu trừ; ghi chú timeline kiểm tra dùng nhãn tiếng Việt (sửa chuỗi tạo ở `rental-service.php:875`). |
| 9 | **#9** "HOMECARE ADMIN" cho mọi vai trò; lộ `RENTAL_OUT` | `layouts/AppShell.jsx:84` chữ cứng; mô tả ở `WarehouseRentalsPage.jsx` | Thay bằng `HOMECARE · {roleLabels[user.role]}` (biến đã có sẵn trong file); bỏ mã khỏi câu mô tả. |
| 10 | **#7** Tra phiếu đã đổi máy hiện "Còn hạn" | `WarrantyPage.jsx:90-91` luôn vẽ `TermMeter` rồi mới ghi chú; `warranty-service.php:34` đã trả `replaced` nhưng `status` vẫn `ACTIVE` | Khi `replaced` thì **không** vẽ `TermMeter`/huy hiệu "Còn hạn", chỉ hiện thông báo "Phiếu này đã được thay bằng phiếu mới". Ẩn câu "Đăng nhập rồi…" khi đã có phiên (dùng `useAuth` như các trang khác). Không đổi hợp đồng API. |
| 11 | **#10** Chữ tiếng Anh ở form đánh giá | `ProductReviews.jsx:58-61` dùng `required` gốc của trình duyệt (không `noValidate`); `:63` input file không bọc | Thêm `noValidate` và tự kiểm `content` rồi hiện thông báo tiếng Việt cùng kiểu với form bảo hành; bọc input file bằng nút "Chọn ảnh" + tên file đã chọn. Đổi điểm mặc định từ "5 sao" thành "Chọn điểm" (cần bạn đồng ý, xem ghi chú). |

Ghi chú #10: mặc định 5 sao là lựa chọn thiết kế; tôi đề xuất bỏ vì dễ gửi nhầm, nhưng đây là việc nhỏ có thể bỏ qua.

## 3. Việc cần cân nhắc, không làm ngay

- **#11 Thông báo lỗi API lộ tên trường và `errors` rỗng** (`review-service.php:114-122`): đây là nợ "envelope lỗi chưa thống nhất" đã có trong CLAUDE.md. Sửa thật cần đổi helper `ApiException` để gắn `errors.<field>`, ảnh hưởng nhiều module. Đề xuất: chỉ làm riêng cho module review (4–5 helper trong `review-service.php` nhận tên trường và đưa vào `errors`), phần còn lại giữ nguyên.
- **#13 Ảnh CDN tải chập chờn:** phụ thuộc bên thứ ba, không sửa bằng code trong đợt này. Việc nhỏ nên làm: thêm ảnh dự phòng (`onError`) cho `ProductCard`/danh sách thiết bị để không hiện ô trống.

## 4. Thứ tự và cách kiểm

1. PR A (logic, Bước 1–4): chạy `node server/tests/run-order-mysql-tests.mjs --docker` (có `rental-mysql.test.php`, `review-mysql.test.php`) và `npm test` trong `client/`; tự kiểm lại ca D27, D28 bằng script như đợt test.
2. PR B (giao diện, Bước 5–11): kiểm ở 1024 px và 375 px trên `/account/devices`, `/warranty`, `/sales/rentals`, `/admin/care-rules`, `/account/rentals/{id}`, `/products/{id}`; chạy `npm test` và `npm run build`.
3. Mỗi PR vào `develop`, commit tiếng Việt `fix(rental): …` / `fix(client): …`, không ghi công Claude (theo ghi nhớ của dự án).

## 5. Rủi ro

- Bước 1 làm gãy mọi client đang gọi `deliver` cho COD mà không gửi `codCollected` (hiện chỉ có trang kho, đã sửa cùng PR).
- Bước 3 đổi hành vi dữ liệu cũ: đơn đã bàn giao sớm không bị ảnh hưởng, chỉ chặn các lần bàn giao mới.
- Dữ liệu test của đợt trước vẫn còn trong DB cục bộ (liệt kê ở mục 5 của báo cáo), không ảnh hưởng tới code.
