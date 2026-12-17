# Báo cáo test — Người 4: đánh giá, thiết bị, bảo hành sửa chữa, cho thuê

Chạy ngày 15/12/2026 trên `develop` (`865863f`), DB Docker cục bộ đã có dữ liệu seed và dữ liệu của các lần test trước. Kịch bản: `KICH-BAN-TEST-4-NGUOI.md`, mục 5 (D01–D31).

**Cách test:** 31 ca chạy bằng script gọi API thật (cookie + CSRF + `Idempotency-Key`, đúng như giao diện gửi) để đọc HTTP status và `errors.code`. Giao diện kiểm bằng trình duyệt cho các trang khách, SALES, WAREHOUSE, TECHNICIAN, ADMIN liên quan. **Chưa bấm tay từng nút của 31 ca trên giao diện**; những ca chỉ kiểm ở API được ghi rõ ở cột "Cách kiểm".

## 1. Kết quả tóm tắt

- 31/31 ca: logic API chạy đúng mong đợi, không có lỗi 500.
- 3 chỗ logic cần nhóm xem lại (mục 3, #1–#3), trong đó #1 liên quan đến tiền thu COD.
- 10 điểm giao diện, chữ, thông báo lỗi (#4–#13), đều mức Nhẹ; #4 xuất hiện ở mọi trang khi đã đăng nhập.
- Không có ca **Chặn**.

## 1b. Trạng thái sửa lỗi (cập nhật 17/12/2026)

| Lỗi | Trạng thái |
| --- | --- |
| #1 COD không xác nhận thu tiền | Đã sửa (API + ô xác nhận không còn tick sẵn), có test |
| #2 Bàn giao trước ngày bắt đầu | Đã sửa: chỉ từ 1 ngày trước, sớm hơn 409 `DELIVERY_TOO_EARLY` |
| #3 `MINOR_DAMAGE` phí 0 | Đã sửa: phải lớn hơn 0 |
| #4–#10 Giao diện | Đã sửa, đã kiểm ở 1024 px và 375 px |
| #11 Lỗi API lộ tên trường | Đã sửa cho đánh giá và chu kỳ bảo trì; module khác chưa |
| #12 Audit trùng | Đã sửa |
| #13 Ảnh CDN chập chờn | Đã sửa: thử lại một lần rồi hiện ảnh thay thế |
| Liên kết `/customer/rentals` | Đã thống nhất về `/account/rentals` |

## 2. Kết quả từng ca

| ID | KQ | Cách kiểm | Ghi chú |
| --- | --- | --- | --- |
| D01 | Đạt | API + UI form | Tạo đánh giá 5 sao kèm ảnh và bối cảnh, hiện công khai, điểm trung bình cập nhật (5.0, 1 đánh giá), không lộ email/SĐT. Rating 6, nội dung rỗng, 6 ảnh, ảnh URL ngoài đều 422. |
| D02 | Đạt | API | Đánh giá lại: 409; đơn chưa hoàn thành: 403 |
| D03 | Đạt | API | Mốc 30 và 90 ngày mỗi mốc 1 lần (lần 2: 409), mốc 90 sớm: 409, thiếu ngữ cảnh: 422, gửi thêm `rating/content`: 422, người khác: 404. Nội dung gốc không đổi |
| D04 | Đạt (kèm #13) | API | Ẩn/khôi phục có lý do, điểm trung bình về 0 rồi trở lại 5.0, có audit; SALES và khách: 403; không có đường sửa nội dung |
| D05 | Đạt | API | Quy tắc mới cho "Máy lạnh"; đơn 2 máy hoàn thành → 2 thiết bị, mỗi thiết bị đúng 1 lịch cho mỗi quy tắc, không trùng. Quy tắc trùng khóa: 409 |
| D06 | Đạt | API | Hoàn thành lặp, và 3 request song song: chỉ sinh đúng 1 chu kỳ kế tiếp (hạn = hôm nay + 30 ngày) |
| D07 | Đạt | API | Ngày quá khứ, ngày ≤ hạn, thiếu/rỗng/quá 255 ký tự lý do, sai định dạng: 422; hợp lệ: 200; người khác: 404 |
| D08 | Đạt (kèm #7) | API + UI | Tra mã trả tên sản phẩm, ngày, trạng thái, số ngày còn lại; không lộ khách. Chữ thường vẫn tra được |
| D09 | Đạt | API | Mã sai: 404 cùng thông báo; mã sai định dạng: 422; vượt hạn mức: 429 kèm `Retry-After: 600`. Đã bị chặn ở lần thứ 19 vì tôi đã tra ~10 lần trước đó trong cùng cửa sổ 10 phút, không đo được đúng mốc 21 |
| D10 | Đạt | API + UI | Mô tả ngắn, ngày quá khứ, quá 3 tháng, thiếu địa chỉ, sai khung giờ: 422 theo từng ô; form hiện lỗi từng ô |
| D11 | Đạt | API | Tạo `SC-20261215-…` trạng thái `SUBMITTED`, có timeline và ảnh; gửi lại cùng khóa: 200 `replayed: true` |
| D12 | Đạt | API | 409 `REQUEST_ALREADY_OPEN` kèm `requestId`, `requestCode` |
| D13 | Đạt | API | Khách hủy ở trạng thái mới gửi → `CANCELLED`, sau đó tạo lại được; sai `version`: 409 `VERSION_CONFLICT` |
| D14 | Đạt | API | `ACCEPTED` → `ASSIGNED`; thiếu kỹ thuật viên hoặc ngày quá khứ: 422; khách nhận thông báo kèm lịch hẹn |
| D15 | Đạt | API | Không lý do / dưới 5 ký tự: 422; có lý do → `REJECTED`, khách thấy lý do ở timeline và thông báo |
| D16 | Đạt | API | `DIAGNOSING` → `IN_WARRANTY` → `REPAIRING` → `COMPLETED`; kỹ thuật viên chỉ thấy việc của mình (yêu cầu của người khác: 404); SALES ghi nhật ký: 403 |
| D17 | Đạt | API | SALES trả máy → `RETURNED`, không còn thao tác, phiếu hết "đang có yêu cầu". WAREHOUSE: 404, khách: 403 |
| D18 | Đạt | API | Báo giá 500.000 + 1.050.000 = **1.550.000**; khách đồng ý → `REPAIRING`; số thực, số âm, 0 dòng, 11 dòng, trường `total`: 422. Không qua VNPay |
| D19 | Đạt | API | Khách từ chối → `CLOSED_UNREPAIRED`, phiếu hết yêu cầu mở |
| D20 | Đạt (kèm #7) | API | Tồn 11 → 10, movement `WARRANTY_REPLACEMENT` (reference `WAR-<mã>`), phiếu mới `generation 2` cùng hạn 16/09/2028; hoàn tất lại: 409, tồn không trừ thêm |
| D21 | Đạt | API | Tồn 0: 409 `OUT_OF_STOCK`, giữ `REPLACING`, tồn không âm, SALES và ADMIN có thông báo, có audit. Nhập lại tồn rồi hoàn tất được |
| D22 | Đạt | API | Khách khác mở yêu cầu: 404; `version` cũ: 409 |
| D23 | Đạt | API + UI | Kho thuê 3 → 4, tồn bán 27 → 26, log `RENTAL_POOL_IN`; giá trị sai: 422; chuyển quá tồn: 409; SALES: 403 |
| D24 | Đạt | API + UI | 5 ngày × 1 máy: 750.000 + 5.000.000 + 0 = **5.750.000**; giao diện tính đúng và hiển thị bảng phí |
| D25 | Đạt | API + UI | 3 ngày **5.480.000**; 32 ngày tiền thuê **3.300.000** (kèm 30/60/90 ngày đều theo công thức tháng) |
| D26 | Đạt | API + UI | `OUT_OF_DURATION_BOUNDS`, `INVALID_QUANTITY`, `TERMS_REQUIRED`, `INVALID_DATE_RANGE`; giao diện chặn nút "Thuê ngay" và hiện thông báo khi chọn 2 ngày. Gửi kèm giá giả `dailyPrice/totalPayable` vẫn tạo đơn nhưng tổng do server tính (5.750.000) |
| D27 | Đạt (kèm #1–#3) | API | `PENDING_CONFIRM` → `CONFIRMED` → `DELIVERED` → `RETURNED` → `INSPECTED` → `CLOSED`, hoàn cọc đủ 5.000.000; bấm hoàn cọc lần 2 vẫn chỉ có 1 khoản |
| D28 | Đạt | API + UI | `MINOR_DAMAGE` phí 1.000.000 → hoàn **4.000.000**, trạng thái `PARTIALLY_REFUNDED`; trang chi tiết đơn thuê hiện đúng số |
| D29 | Đạt | API | 2 đơn × 2 máy kín pool 4 máy: đơn thứ 3 và đơn bắt đầu ngay ngày sau ngày trả đều `NOT_AVAILABLE`; bắt đầu cách 2 ngày thì còn 4 máy |
| D30 | Đạt | API | Hủy trước khi giao nhả lịch (2 máy trống lại); gia hạn +2 ngày tính thêm 600.000 (2 máy × 2 ngày × 150.000); gia hạn trùng lịch: `NOT_AVAILABLE`; quá 90 ngày: `EXCEEDS_MAX_DAYS`; đơn chưa xác nhận: `EXTENSION_NOT_ALLOWED` |
| D31 | Đạt | API | Thu hồi kho thuê khi còn đơn mở: 409 `RENTAL_HAS_ACTIVE_ORDERS`; ngừng nhận đơn mới (`isEnabled:false` + `pauseOnly`) thì đặt mới bị `RENTAL_DISABLED` |

## 3. Lỗi và điểm cần xem lại

Mẫu theo mục 7 của kịch bản. Mức: Chặn / Nặng / Nhẹ.

### Logic

```text
#1 | Ca: D27, D28 | Mức: Nặng (liên quan tiền)
Tài khoản: SALES (xác nhận), WAREHOUSE (giao), API trực tiếp
Bước tái hiện: đặt thuê COD → SALES confirm → WAREHOUSE gọi POST /api/rentals/{id}/transitions
  {"action":"deliver","version":N,"handoverNote":"..."} (KHÔNG gửi codCollected)
Mong đợi: đơn thuê COD cần xác nhận đã thu tiền khi giao, như đơn hàng bán (COD_COLLECTION_REQUIRED)
Thực tế: 200, trạng thái DELIVERED, paymentStatus chuyển UNPAID → DEPOSIT_HELD mà không có xác nhận thu tiền;
  hai đơn D27 và D28 đều đi qua như vậy
Ghi chú: cần xem giao diện /warehouse/rentals có bắt tick "đã thu COD" không; nếu có thì chỉ API thiếu ràng buộc
```

```text
#2 | Ca: D27 | Mức: Nhẹ (cần chốt nghiệp vụ)
Bước tái hiện: đơn thuê bắt đầu 04/01/2027, WAREHOUSE bấm bàn giao ngày 15/12/2026
Mong đợi: chưa cho bàn giao trước ngày bắt đầu, hoặc có cảnh báo
Thực tế: bàn giao được ngay, đơn sang DELIVERED sớm 20 ngày (và sẽ tính OVERDUE theo ngày kết thúc)
```

```text
#3 | Ca: D27 | Mức: Nhẹ (cần chốt nghiệp vụ)
Bước tái hiện: kiểm tra đơn đã thu hồi với condition=MINOR_DAMAGE, damageFee=0
Mong đợi: hư hỏng nhẹ phải có khoản khấu trừ > 0, giống quy tắc "OK thì phí = 0"
Thực tế: 200, lưu biên bản "hư hỏng nhẹ" nhưng khấu trừ 0, hoàn đủ cọc
```

### Giao diện và chữ

```text
#4 | Mức: Nhẹ (nhưng xuất hiện ở mọi trang khi đã đăng nhập khách)
Màn hình: viewport 1024 px, mọi trang có Header (đo ở /account/devices, /warranty, /products/26)
Thực tế: document.scrollWidth = 1134 > 1024 → thanh cuộn ngang; tên tài khoản bị cắt ("Ngu"),
  nhãn "ĐƠN HÀNG" đè lên biểu tượng tìm kiếm. Nghi nguyên nhân (chưa xác minh trong code): cụm biểu tượng bên phải (có tên người dùng từ breakpoint lg)
  cộng với 6 mục nav làm tổng chiều rộng vượt khung.
Mong đợi: không tràn ngang ở 1024 px
```

```text
#5 | Mức: Nhẹ
Màn hình: /sales/rentals ở 1024 px
Thực tế: mã đơn "#RNT2026121510AC2B6C4DE0" đè lên tên khách "Nguyễn Minh" trong cột đầu của bảng
```

```text
#6 | Mức: Nhẹ
Màn hình: /admin/care-rules, khối "Thêm quy tắc"
Thực tế: form bị ép hẹp, ô "Mã quy tắc" và "Tên chu kỳ" chỉ còn rộng vài chục px, câu chú thích chạy thành cột dọc
```

```text
#7 | Mức: Nhẹ
Màn hình: /warranty, tra mã phiếu CŨ đã được đổi máy (BH-20260916-00000M)
Thực tế: hiện huy hiệu xanh "Còn hạn · Còn 641 ngày" kèm dòng "Phiếu này đã được thay bằng phiếu mới"; API trả status ACTIVE
Mong đợi: phiếu đã thay phải hiện trạng thái "Đã đổi máy", không hiện còn hạn
Thêm: khi đã đăng nhập, trang vẫn ghi "Đăng nhập rồi chọn thiết bị…"
```

```text
#8 | Mức: Nhẹ
Màn hình: /account/rentals/{id}
Thực tế: ngày thuê hiện dạng "2027-01-24 → 2027-01-28" (các trang khác dùng dd/mm/yyyy); lộ mã nội bộ
  "Hư hỏng nhẹ (MINOR_DAMAGE)" và "Kiểm tra MINOR_DAMAGE" trong timeline; "Phí trễ hạn −0 ₫"
```

```text
#9 | Mức: Nhẹ
Màn hình: khung nhân viên (SALES, WAREHOUSE, TECHNICIAN, ADMIN)
Thực tế: tiêu đề góc trái luôn ghi "HOMECARE ADMIN" kể cả với SALES/WAREHOUSE/TECHNICIAN;
  mô tả /warehouse/rentals lộ mã "RENTAL_OUT", "RENTAL_RETURN"
```

```text
#10 | Mức: Nhẹ
Màn hình: form đánh giá ở /products/{id}
Thực tế: để trống nội dung thì hiện bong bóng mặc định của trình duyệt bằng tiếng Anh ("Please fill out this field.");
  ô chọn ảnh hiện "Choose Files No file chosen" chưa việt hóa; điểm mặc định đã chọn sẵn "5 sao"
```

```text
#11 | Mức: Nhẹ
API: POST /api/reviews, POST /api/reviews/{id}/followups, care-tasks, admin reviews
Thực tế: thông báo lỗi lộ tên trường tiếng Anh ("rating không hợp lệ.", "reason phải là văn bản.", "householdSize là bắt buộc…")
  và errors là {} nên giao diện không tô được đúng ô. Là một phần của nợ "envelope lỗi chưa thống nhất" đã ghi trong CLAUDE.md
```

```text
#12 | Mức: Nhẹ
Ca: D04
Thực tế: ADMIN ẩn một đánh giá đã ẩn vẫn trả 200 và ghi thêm một dòng audit REVIEW_HIDE trùng (audit id 76 và 77)
Mong đợi: không ghi audit khi trạng thái không đổi
```

```text
#13 | Mức: Nhẹ (có thể do môi trường)
Màn hình: /account/devices, /rentals, /account/rentals
Thực tế: 3/14 ảnh sản phẩm từ cdnv2.tgdd.vn không tải được trong trình duyệt của app (curl cùng URL trả 200); ô ảnh để trống.
  Ảnh sản phẩm đang phụ thuộc CDN bên thứ ba.
```

### Việc nên hỏi lại nhóm (chưa chắc là lỗi)

- Sau khi khách đồng ý báo giá ngoài bảo hành, chi tiết yêu cầu vẫn có `paidRepairAccepted: false`. Cờ này có thể chỉ dành cho trường hợp phiếu hết hạn, cần xác nhận.
- Màn hình thiết bị ghi "Ngày bắt đầu chưa được xác nhận" trong khi trang bảo hành đã có ngày bắt đầu 14/09/2026.
- Tiêu đề trang là "Cho thuê" còn menu là "Thuê đồ"; liên kết "Danh sách đơn thuê" trong chi tiết trỏ `/customer/rentals`, menu trỏ `/account/rentals`.
- Hủy lặp lại và hoàn cọc lặp lại trả 200 (idempotent), không phải lỗi nhưng thông báo vẫn là "Đã cập nhật…" như lần đầu.

## 4. Chưa kiểm hoặc bị chặn

- **Bị chặn (thiếu khóa/URL công khai):** thuê và gia hạn bằng VNPay, IPN, hết hạn giữ chỗ 15 phút.
- **Chưa kiểm:** trễ hạn thuê (`OVERDUE`, phí trễ, khấu trừ vượt cọc, `collect_debt`) và `MAJOR_DAMAGE` loại máy khỏi kho thuê; tải ảnh biên bản thuê; thao tác bấm tay từng nút của D13–D22 và D27–D31 trên giao diện (chỉ kiểm API và vài màn hình); chạy đồng thời 2 cửa sổ cho D22 (`VERSION_CONFLICT` kiểm bằng `version` cũ).
- Kiểm giao diện chỉ ở 1024 px; chưa kiểm 375 px.

## 5. Dữ liệu tôi để lại trong DB cục bộ

- Đánh giá #42 (sản phẩm 48), 2 cập nhật 30/90 ngày (đánh giá #18, #6).
- Quy tắc bảo trì `test_d05_gas` (id 9); đơn #99 của `customer.homecare@gmail.com` (5 thiết bị mới từ đơn này, mua nhầm cả giỏ lúc đầu: tủ lạnh 520L ×1, tủ lạnh 600L ×2, máy lạnh Casper 1 HP ×2); đơn nhầm #98 đã hủy.
- Yêu cầu bảo hành #5–#11 (`SC-20261215-…`), một đơn đã đổi máy Electrolux (tồn `TL-018-A` 11 → 10) và một đổi máy LG (tồn `MG-013-A` 13 → 12; tôi đã xuất 13 rồi nhập lại 13 để thử hết hàng).
- Đơn thuê #3–#11 (đa số `CANCELLED`/`CLOSED`). Kho thuê `ML-005-01` đã trả về 3 như ban đầu.
- Giỏ của `customer.homecare@gmail.com` giữ nguyên (TL-001-01 ×1, TL-002-01 ×2).

## 6. Hướng dẫn đăng nhập từng bước

Mật khẩu mọi tài khoản: `Demo@1234567890!`. Luôn dùng `localhost`, không dùng `127.0.0.1`. Cập nhật 17/12/2026: email demo đã đổi từ `<tên>@example.test` sang `<tên>.homecare@gmail.com` (DB cũ vá bằng `server/db/patches/001_demo_emails_gmail.sql`, xem `server/db/README.md`); các email trong bảng dưới đã theo tên mới.

**Lưu ý môi trường máy này:** cổng 5173 của `localhost` đang bị một dự án khác (một Vite khác, process `node`) chiếm ở IPv6, nên trình duyệt mở `http://localhost:5173` sẽ ra trang cá nhân "Nguyễn Tuấn Vũ" chứ không phải HomeCare. Cần tắt dự án đó trước khi test, hoặc chạy client cổng khác (tôi đã dùng cổng 5175 và cho API nhận thêm origin đó; đã dọn lại).

### Tài khoản khách `customer.homecare@gmail.com` (D01–D13, D22 phía khách, D24–D31 phía khách)

1. Mở `http://localhost:5173/login`.
2. Gõ email `customer.homecare@gmail.com` và mật khẩu (trang đăng nhập không còn nút điền sẵn).
3. Bấm "Đăng nhập", đợi header hiện tên "Nguyễn Minh" rồi mới chuyển trang.
4. Các trang dùng: `/account/devices` (D05–D07), `/account/warranty` (D08, D10–D13, D18, D19), `/warranty` (D08, D09), `/products/{id}` (D01–D03), `/rentals`, `/products/26?tab=rent` (D24–D26), `/account/rentals` (D27–D31).

### Nhân viên (cùng đăng nhập ở `/login`; `/internal/login` chỉ chuyển hướng về đó)

| Việc | Tài khoản | Trang |
| --- | --- | --- |
| D14, D15, D17, D18 (báo giá), D22; xác nhận đơn thuê D27 | `sales.homecare@gmail.com` | `/sales/warranty`, `/sales/rentals` |
| D16, D18–D20 chẩn đoán, sửa, hoàn tất | `technician.homecare@gmail.com` | `/technician` |
| D20, D21 xuất máy đổi; D27–D28 bàn giao, thu hồi, kiểm tra | `warehouse.homecare@gmail.com` | `/warehouse/warranty`, `/warehouse/rentals` |
| D04, D05, D23, D31 quản trị | `admin.homecare@gmail.com` | `/admin/reviews`, `/admin/care-rules`, `/admin/rental-configs` |

Từng bước cho nhân viên:

1. Mở `http://localhost:5173/login`.
2. Nhập email ở bảng trên và mật khẩu, bấm đăng nhập; hệ thống đưa về `/sales`, `/technician`, `/warehouse` hoặc `/admin` tùy vai trò.
3. Muốn đổi vai trò: bấm "Đăng xuất" ở cuối menu trái, hoặc dùng một cửa sổ ẩn danh riêng cho vai trò thứ hai (cần cả khách và nhân viên cùng lúc, ví dụ D14, D22).
4. Nhớ rằng mỗi vai trò chỉ thấy phần của mình: SALES mở `/warehouse/rentals` sẽ thấy "Không có quyền truy cập".
