# Kịch bản test toàn bộ luồng chính — chia 4 người

Soạn ngày 13/12/2026 theo code ở `develop` (commit `ce2b052`). Kết quả mong đợi lấy từ code và `docs/api/`; chưa được chạy thử. Nếu thực tế khác, ghi lỗi (mẫu ở mục 7), không tự sửa kịch bản.

## 0. Phân công

| Người | Mảng | Số ca | Tài khoản khách |
| --- | --- | --- | --- |
| Người 1 | Tài khoản, hồ sơ, phân quyền, quản lý người dùng, thông báo, audit, báo cáo | 32 | đăng ký mới, `ha.pham.homecare@gmail.com` |
| Người 2 | Catalog, kho, trang bán hàng, so sánh, TCO, FitCheck, checklist, chatbot | 31 | `hung.le.homecare@gmail.com` |
| Người 3 | Yêu thích, giỏ, voucher, checkout, thanh toán, đơn hàng, trả hàng | 32 | `lan.tran.homecare@gmail.com` |
| Người 4 | Đánh giá, thiết bị và bảo trì, bảo hành sửa chữa, cho thuê | 31 | `customer.homecare@gmail.com` |

Mật khẩu chung mọi tài khoản demo: `Demo@1234567890!`.

| Vai trò | Email | Đăng nhập tại (một cổng chung) |
| --- | --- | --- |
| ADMIN | `admin.homecare@gmail.com` | `/login` |
| SALES | `sales.homecare@gmail.com` | `/login` |
| WAREHOUSE | `warehouse.homecare@gmail.com` | `/login` |
| TECHNICIAN | `technician.homecare@gmail.com` | `/login` |

Mọi vai trò đăng nhập ở `/login` rồi được đưa về trang của mình; `/internal/login` và `/internal` chỉ chuyển hướng về `/login`. DB đã seed trước khi đổi email vẫn có tài khoản `@example.test`: vá bằng `server/db/patches/001_demo_emails_gmail.sql` (xem `server/db/README.md`) hoặc dựng DB mới.

## 1. Điều kiện chung

**Môi trường:** mỗi người tự dựng DB riêng trên máy mình (các ca khóa tài khoản, sửa giá, trừ kho sẽ phá dữ liệu của nhau nếu dùng chung). Cần Docker Desktop, Chrome hoặc Edge.

`.env` (copy từ `.env.example`) phải có:

```dotenv
APP_ENV=development
ORDER_STORAGE_MODE=mysql
CHECKOUT_SHIPPING_VND=30000
CHECKOUT_FREE_SHIPPING_MIN_VND=500000
STORE_NAME=HomeCare
STORE_ADDRESS=Dia chi demo
STORE_PHONE=0900000000
BANK_TRANSFER_BIN=
BANK_TRANSFER_ACCOUNT_NO=
BANK_TRANSFER_ACCOUNT_NAME=
VNPAY_TMN_CODE=
VNPAY_HASH_SECRET=
VNPAY_RETURN_URL=http://localhost:5173/orders/payment-return
```

Điền `BANK_TRANSFER_*` (giá trị giả cũng được cho demo) để test chuyển khoản; điền khóa VNPay Sandbox để test VNPay. Thiếu khóa thì ghi **BỊ CHẶN**, không ghi Đạt.

```powershell
docker compose up -d --build
```

```powershell
docker compose exec api sh -c 'php db/setup.php migrate --database="$DB_NAME"'
```

```powershell
docker compose exec api sh -c 'php db/setup.php seed --database="$DB_NAME"'
```

```powershell
docker compose exec api sh -c 'php db/setup.php status --database="$DB_NAME"'
```

Đạt khi lệnh cuối báo schema đầy đủ, `http://localhost:8080/auth/me` trả 200 với `user: null`, và `http://localhost:5173` mở được.

**Quy tắc khi chạy:**
- Luôn dùng `localhost` (không trộn `127.0.0.1`), nếu không mất cookie phiên.
- Mở DevTools → Network để đọc HTTP status và `errors.code`; giao diện thường chỉ hiện `message`.
- Cần hai vai trò cùng lúc: dùng cửa sổ thường + ẩn danh.
- Đăng nhập quá 10 lần/phút → 429; sai mật khẩu 5 lần → khóa 15 phút; 30 tài khoản khác nhau sai/15 phút trên một IP → chặn cả IP (script test sai trên cùng một tài khoản không tính vào ngưỡng này; chặn xong phải chờ 15 phút). Sai trên một tài khoản chỉ khóa tài khoản đó; máy khác cùng Wi-Fi vẫn đăng nhập được.
- ID sản phẩm/SKU khác nhau giữa các DB (DB seed mới khác DB cũ): luôn tìm theo mã SKU hoặc tên, không dựa vào số ID.
- Không `down -v`, không DROP/TRUNCATE nếu chưa báo nhóm.

**Đạt một ca:** đúng output mong đợi, không lỗi 500, không lỗi đỏ mới trong Console, không trắng trang.
**Cột KQ:** `Đạt` / `Lỗi (#mã lỗi)` / `Bị chặn (lý do)`.

---

## 2. Người 1 — Tài khoản, quyền, quản trị hệ thống

### 2.1 Đăng ký, đăng nhập, mật khẩu (CUS-01..03)

Điều kiện: chưa đăng nhập.

| ID | Thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| A01 | `/register`: họ tên, email mới, SĐT `0912000111`, mật khẩu `Test12345` | Tạo tài khoản CUSTOMER, vào được khu tài khoản; cookie `HOMECARE_SESSION` có cờ HttpOnly | |
| A02 | Đăng ký lại bằng email hoặc SĐT vừa dùng | 409 "Email hoặc số điện thoại đã được đăng ký." | |
| A03 | Đăng ký: email `abc`, SĐT `12345`, mật khẩu `abcdefgh` (không có số) | 422, báo lỗi đúng từng ô; dữ liệu đã nhập còn nguyên | |
| A04 | `/login` đúng tài khoản rồi F5 | Vẫn đăng nhập, header hiện tên | |
| A05 | `/login` sai mật khẩu; email không tồn tại | Cùng một thông báo "Tài khoản hoặc mật khẩu chưa đúng." (401) | |
| A06 | Sai mật khẩu 5 lần, lần 6 nhập đúng (dùng tài khoản tự tạo) | 429 "Đăng nhập sai quá nhiều lần. Hãy thử lại sau 15 phút." | |
| A07 | Khách và nhân viên cùng đăng nhập ở `/login`; mở `/internal/login` | Mỗi vai trò vào đúng trang của mình; `/internal/login` chuyển về `/login`; vẫn 401 khi sai mật khẩu, cùng thông báo như A05 | |
| A08 | Đăng nhập lần lượt ADMIN, SALES, WAREHOUSE, TECHNICIAN | Vào đúng `/admin`, `/sales`, `/warehouse`, `/technician`; menu đúng vai trò | |
| A09 | Đăng xuất rồi bấm Back / mở lại URL cần quyền | Bị đưa về đăng nhập, không thấy dữ liệu cũ | |
| A10 | `/forgot-password` bằng tài khoản tự tạo → lấy mã hiển thị → đặt mật khẩu mới | Mật khẩu mới đăng nhập được, mật khẩu cũ không | |
| A11 | Quên mật khẩu: xin mã lần 2 trong 30 giây; nhập mã sai 6 lần | Lần lượt "Hãy chờ 30 giây..." và "Bạn đã nhập sai quá nhiều lần..." (429) | |

### 2.2 Hồ sơ và địa chỉ (CUS-04, 05)

Điều kiện: đăng nhập `ha.pham.homecare@gmail.com`.

| ID | Thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| A12 | `/account/profile`: bấm sửa, đổi tên, SĐT, ngày sinh, lưu, F5 | Dữ liệu mới giữ nguyên; trước khi bấm sửa ở chế độ chỉ đọc | |
| A13 | Ngày sinh ở tương lai; SĐT của tài khoản khác (`0901234567`) | "Ngày sinh chưa hợp lệ." (422); "Số điện thoại đã được sử dụng." (409) | |
| A14 | Tải avatar PNG < 5MB; rồi file `.txt` đổi tên `.png` | PNG hiện ngay; file giả bị từ chối | |
| A15 | Đổi mật khẩu: sai mật khẩu hiện tại, sau đó đúng | Lần 1 "Mật khẩu hiện tại chưa đúng."; lần 2 thành công. Đổi lại mật khẩu demo | |
| A16 | Đổi email sang email mới, nhập mã xác nhận | Đăng nhập được bằng email mới; dùng email đã có → "Email đã được sử dụng." | |
| A17 | `/account/addresses`: thêm 2 địa chỉ, đặt cái thứ hai làm mặc định, sửa, xóa | Luôn đúng một địa chỉ mặc định; danh sách cập nhật | |
| A18 | Bỏ cờ mặc định của địa chỉ đang mặc định | "Hãy chọn địa chỉ khác làm mặc định trước." | |

### 2.3 Phân quyền, người dùng, thông báo, audit, báo cáo

| ID | Điều kiện / thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| A19 | Chưa đăng nhập, mở `/admin`, `/account/warranty`, `/warehouse/inventory` | Chuyển về đăng nhập / chặn truy cập, không lộ dữ liệu | |
| A20 | CUSTOMER mở `/admin/users`, `/sales/orders`, `/technician` | Bị chặn | |
| A21 | SALES mở `/admin/reports`, `/warehouse/inventory`; WAREHOUSE mở `/admin/vouchers` | Bị chặn; gọi API tương ứng trả 403 | |
| A22 | ADMIN `/admin/users`: tạo tài khoản SALES mới, tìm, lọc, sửa tên | Tạo và đăng nhập được; email trùng → 409 | |
| A23 | Đang đăng nhập tài khoản A22 ở cửa sổ ẩn danh, ADMIN khóa nó (kèm lý do), rồi mở khóa | Cửa sổ ẩn danh mất quyền ở request kế tiếp; không đăng nhập lại được; mở khóa thì được | |
| A24 | ADMIN tự khóa / tự hạ quyền chính mình | "Không thể tự khóa..." / "Không thể tự hạ quyền..." (409) | |
| A25 | SALES đổi trạng thái một đơn của khách; khách mở `/account/notifications` | Có thông báo mới đúng đơn, số chưa đọc tăng | |
| A26 | Đánh dấu đọc một thông báo, rồi "đọc tất cả" | Số chưa đọc giảm đúng, F5 vẫn giữ | |
| A27 | Tài khoản B gọi `PATCH /notifications/{id của A}/read` | 404 | |
| A28 | ADMIN `/admin/audit-logs` sau các ca A06, A23 | Có đăng nhập thất bại, khóa tài khoản, kèm người, vai trò, thời điểm; không có mật khẩu; không sửa/xóa được | |
| A29 | ADMIN `/admin/reports` chọn kỳ có đơn | KPI hiển thị; nguồn chưa có thì "—", không phải số bịa | |
| A30 | Xuất CSV cùng kỳ, mở bằng Excel | Tiếng Việt đúng dấu; tổng doanh thu ròng khớp số trên màn hình | |
| A31 | In / Lưu PDF báo cáo | Hộp in mở, nội dung đọc được | |
| A32 | Chọn kỳ không có dữ liệu | Số 0 hoặc "—", không lỗi | |

---

## 3. Người 2 — Catalog, kho, công cụ hỗ trợ chọn mua

### 3.1 Trang bán hàng

Điều kiện: chưa đăng nhập.

| ID | Thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| B01 | Trang chủ → danh mục → chi tiết sản phẩm | Banner, ảnh, giá, tồn hiển thị; không ảnh vỡ | |
| B02 | `/products`: tìm "tủ lạnh", lọc danh mục + hãng + khoảng giá, sắp xếp, phân trang | Kết quả đúng mọi điều kiện; tổng số khớp; giá tăng/giảm đúng | |
| B03 | Tìm chuỗi vô nghĩa `zzzz` và `%` | Trạng thái rỗng rõ ràng; `%` không trả toàn bộ | |
| B04 | Chi tiết sản phẩm nhiều SKU: đổi biến thể | Giá, tồn, giới hạn số lượng đổi theo SKU | |
| B05 | Mở `/products/999999` | "Không tìm thấy", không trắng trang | |
| B06 | Thu màn hình 375px ở trang chủ, danh sách, chi tiết | Không tràn ngang toàn trang; menu dùng được | |

### 3.2 Quản trị catalog và kho

Điều kiện: ADMIN cho B07–B13; WAREHOUSE cho B14–B18.

| ID | Thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| B07 | `/admin/products`: thêm thương hiệu, danh mục, sản phẩm, SKU mới, ảnh | Sản phẩm hiện ở trang công khai | |
| B08 | Thêm SKU trùng mã; sửa mã SKU cũ | "Mã SKU đã tồn tại." (409); "Mã SKU không được đổi sau khi tạo." | |
| B09 | Sửa tồn kho trực tiếp trong form SKU | Bị từ chối: "Tồn kho chỉ thay đổi qua điều chỉnh kho để luôn có lịch sử." | |
| B10 | Đặt giá khuyến mãi có thời hạn (đang hiệu lực / đã hết) | Đang hiệu lực hiện giá sale; hết hạn về giá gốc | |
| B11 | Thêm thuộc tính động cho danh mục, nhập giá trị cho sản phẩm; tạo trùng khóa | Hiện ở trang chi tiết; trùng khóa 409 | |
| B12 | Tải ảnh > 5MB, file giả PNG, ảnh thứ 11 | Đều bị từ chối; ảnh thứ 11: "Mỗi sản phẩm tối đa 10 ảnh." | |
| B13 | Ngừng bán sản phẩm và một SKU | Không còn ở trang công khai; đơn cũ vẫn xem được tên, giá | |
| B14 | `/warehouse/inventory`: nhập 10 cho SKU mới, có lý do | Tồn +10; `/warehouse/history` ghi trước, sau, người, lý do, giờ | |
| B15 | Xuất 3, rồi điều chỉnh về số thực tế | Tồn đúng; mỗi thao tác một dòng log | |
| B16 | Xuất nhiều hơn tồn | Bị từ chối, tồn không âm, không có log | |
| B17 | Hai cửa sổ cùng xuất gần hết tồn, bấm gần như đồng thời | Một thành công, một báo không đủ; tồn ≥ 0 | |
| B18 | SKU tồn ≤ ngưỡng cảnh báo | Hiện cảnh báo sắp hết hàng | |

### 3.3 So sánh, TCO, FitCheck, checklist, chatbot (P1)

| ID | Điều kiện / thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| B19 | `/compare` chọn 2 rồi 4 máy giặt | Bảng giá, bảo hành, đánh giá, thông số; thiếu hiện "—" | |
| B20 | Sửa URL `/compare` thêm sản phẩm khác danh mục / trùng | Bị bỏ qua, không trộn danh mục | |
| B21 | TCO 3 năm: 5 lần/tuần, 1,5 giờ, điện 3000, nước 25000 | Với `MG-002` (2325W, 87L/lần): điện **8.160.750đ**, nước **1.696.500đ**. Máy khác: điện = W/1000×giờ×lần×52×năm×giá | |
| B22 | Để trống vật tư/bảo trì, rồi nhập 0 | Trống → "Chưa đủ dữ liệu" ở tổng; 0 → ra tổng | |
| B23 | Đăng nhập `hung.le`, `/account/fitcheck`: thêm, sửa, xóa hồ sơ FitCheck | Lưu đúng; ô trống là "Chưa có", không thành 0 | |
| B24 | FitCheck tủ lạnh với "Phòng chưa đo đạc" | "Cần kiểm tra thêm", nêu rõ thiếu gì | |
| B25 | FitCheck tủ lạnh với phòng rất nhỏ (tự tạo 0,30 × 0,30 × 1,00 m) | "Không phù hợp", giải thích từng quy tắc | |
| B26 | FitCheck với phòng đủ rộng (2,00 × 2,00 × 2,50 m, đủ điện nước), sản phẩm đủ kích thước | "Phù hợp", mọi quy tắc đạt | |
| B27 | ADMIN `/admin/fit-rules`: tạo, sửa, tắt quy tắc; xem lịch sử | Version tăng; FitCheck dùng quy tắc mới; tắt thì không áp dụng | |
| B28 | Checklist giao lắp: tick 2 mục, lưu, F5; tick đủ 4, lưu | Tiến độ và lịch sử còn; chỉ đủ 4 mới là hoàn tất | |
| B29 | Chatbot: "máy giặt dưới 20 triệu tiết kiệm điện" | 3–5 gợi ý đúng loại, ≤ 20 triệu, có lý do, đánh đổi, câu hỏi tiếp; nút Xem/So sánh chạy đúng | |
| B30 | Chatbot: "abc xyz" | Xin làm rõ, không bịa chính sách | |
| B31 | ADMIN `/admin/chatbot-faqs`: tạo FAQ DRAFT, hỏi; chuyển ACTIVE, hỏi lại | DRAFT không trả lời; ACTIVE trả đúng nguyên văn | |

---

## 4. Người 3 — Mua hàng, thanh toán, đơn hàng, trả hàng (P0)

Điều kiện: `lan.tran.homecare@gmail.com`, có ít nhất 1 địa chỉ. SKU chuẩn: `MG-002-01` giá 11.790.000đ (nếu giá hiển thị khác, tính lại theo giá thật).

### 4.1 Yêu thích, giỏ, voucher

| ID | Thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| C01 | Chưa đăng nhập bấm "Thêm vào giỏ" | Yêu cầu đăng nhập, không tạo giỏ | |
| C02 | Thêm, xóa yêu thích; chuyển từ yêu thích sang giỏ | `/account/wishlist` và `/cart` đúng, không trùng dòng | |
| C03 | Thêm cùng SKU 2 lần | Gộp một dòng số lượng 2 | |
| C04 | Đổi số lượng, xóa dòng, F5 | Tổng tính đúng, giữ sau F5 | |
| C05 | Nhập số lượng lớn hơn tồn | 409 `OUT_OF_STOCK` / báo không đủ tồn; giỏ giữ số cũ | |
| C06 | ADMIN ngừng bán SKU đang trong giỏ | Dòng còn nhưng đánh dấu không bán; không đặt được cho đến khi xóa | |
| C07 | 1 máy `MG-002-01`, mã `KHAITRUONG10` | Giảm **1.000.000** (mức trần), phí ship 0, tổng **10.790.000** | |
| C08 | Đổi mã `MAYGIAT5`; `THANTHIET` | Tổng **11.200.500**; tổng **10.990.000** | |
| C09 | Mã `GIAM500K` (đơn tối thiểu 15 triệu) | `VOUCHER_MINIMUM_NOT_MET`; tăng lên 2 máy thì giảm 500.000 | |
| C10 | Lần lượt `HETLUOT`, `HETHAN`, `TETSALE`, `TAMTAT`, `KHONGCO` | `HETLUOT`: hết lượt; còn lại: `VOUCHER_INVALID`; tổng không đổi. Lưu ý: `TETSALE` chỉ "chưa có hiệu lực" trong 30 ngày đầu sau khi seed (ngày bắt đầu = lúc seed + 30 ngày); quá hạn đó nó áp dụng được, khi ấy bỏ qua `TETSALE` hoặc tự tạo voucher bắt đầu ở tương lai ở ca C12 | |
| C11 | Đơn dưới 500.000đ (1 cái `SP-0037-01`, 345.000đ) và trên 500.000đ (2 cái) | Phí ship 30.000 và 0 | |
| C12 | ADMIN `/admin/vouchers`: tạo mã, sửa, tắt, xem lượt dùng; thử mã trùng, `endsOn` trước `startsOn` | Tạo/sửa đúng; trùng 409; ngày sai 422; mã tắt không áp được | |

### 4.2 Checkout và thanh toán

| ID | Thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| C13 | Đặt COD với địa chỉ + voucher | Đơn `chờ xác nhận`, chưa thanh toán; giỏ trống; tồn SKU giảm; lượt voucher +1 | |
| C14 | Bấm "Đặt hàng" liên tiếp / bật Slow 3G rồi bấm lại | Chỉ 1 đơn, tồn trừ 1 lần | |
| C15 | Mở trang checkout, ADMIN đổi giá, rồi khách bấm đặt | 409 `CHECKOUT_CHANGED`, yêu cầu xác nhận lại, chưa tạo đơn | |
| C16 | Đặt tồn SKU = 1; hai khách cùng đặt | Một đơn thành công, một `OUT_OF_STOCK`; tồn = 0 | |
| C17 | Sửa giá trong request bằng DevTools (Copy as fetch) | Bị từ chối (422) hoặc bỏ qua; tổng theo server | |
| C18 | Đổi giá sản phẩm và địa chỉ sau khi đặt, mở lại đơn | Đơn giữ nguyên tên, giá, địa chỉ lúc đặt | |
| C19 | Đặt chuyển khoản; SALES xác nhận sai số tiền, rồi đúng kèm mã giao dịch | Hiện QR; sai tiền bị từ chối; đúng thì `đã thanh toán`; dùng lại mã cho đơn khác → 409 | |
| C20 | Đặt VNPay, thanh toán thẻ test Sandbox | Về `/orders/payment-return`; chỉ `đã thanh toán` khi IPN hợp lệ (cần URL public) | |
| C21 | VNPay: hủy giữa chừng; sửa tham số trên URL trả về | Đơn không thành `đã thanh toán` | |
| C22 | VNPay: bỏ quá 15 phút, chờ job `payment-expiry` | Đơn hủy; tồn và lượt voucher hoàn đúng 1 lần | |

### 4.3 Xử lý đơn, hủy, trả hàng

| ID | Thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| C23 | SALES `/sales/orders`: xác nhận → chuẩn bị → đang giao → đã giao (tick đã thu tiền COD) → hoàn thành | Đúng thứ tự, khách thấy timeline; COD chuyển `đã thanh toán` ở bước đã giao; tồn không trừ thêm | |
| C24 | Đã giao mà không tick thu tiền; nhảy cóc trạng thái | `COD_COLLECTION_REQUIRED`; `INVALID_ORDER_TRANSITION` | |
| C25 | Hai cửa sổ SALES cùng đổi một đơn | Cửa sổ sau `ORDER_VERSION_CONFLICT`, yêu cầu tải lại | |
| C26 | Khách hủy đơn ở chờ xác nhận / đã xác nhận (có lý do) | `đã hủy`; tồn và voucher hoàn đúng 1 lần (xem lịch sử kho) | |
| C27 | Hủy đơn đang giao; khách A mở đơn của khách B bằng URL | Không hủy được; đơn người khác 404 | |
| C28 | Bấm "Mua lại"; in bill | Giỏ nhận hàng theo giá hiện tại; bill đúng số liệu đơn, chỉ có khi đã thu tiền | |
| C29 | Hủy đơn đã thanh toán; ADMIN xác nhận hoàn tiền mô phỏng (lý do ≥ 10 ký tự); thử bằng SALES | ADMIN: `đã hoàn tiền`, ghi 1 lần; SALES bị từ chối | |
| C30 | Đơn đã giao trong 14 ngày: khách tạo yêu cầu trả (dòng, số lượng, lý do, ảnh); tạo lần 2 | Tạo được 1 lần; lần 2 `RETURN_REQUEST_EXISTS`; số lượng vượt mua bị từ chối | |
| C31 | SALES phân loại `MAJOR` → ADMIN duyệt → WAREHOUSE `/warehouse/returns` tick checklist, nhập số bán lại được | Chỉ nhập kho đúng số bán lại được; trả một phần → `đã hoàn một phần`. Ví dụ tiền hàng 20tr, giảm 1tr, trả dòng 8tr → hoàn **7.600.000** | |
| C32 | Đơn khác: SALES phân loại `MINOR`; WAREHOUSE nhận khi chưa duyệt | MINOR bị từ chối, không hoàn tiền; nhận hàng → `RETURN_NOT_APPROVED` | |

---

## 5. Người 4 — Sau mua và cho thuê

### 5.1 Đánh giá, thiết bị, bảo trì

Điều kiện: `customer.homecare@gmail.com`, có đơn `hoàn thành` (seed sẵn; thiếu thì tự đặt COD và cho SALES chạy đến hoàn thành).

| ID | Thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| D01 | Đánh giá dòng hàng đơn hoàn thành: 5 sao, nội dung, ảnh, bối cảnh | Hiện ở trang sản phẩm, điểm trung bình cập nhật, không lộ email/SĐT | |
| D02 | Đánh giá lại cùng dòng; đánh giá khi đơn chưa hoàn thành | 409; không có quyền đánh giá | |
| D03 | Đơn hoàn thành ≥ 30 ngày: thêm cập nhật 30/90 ngày | Thêm được mỗi mốc 1 lần; nội dung gốc không đổi | |
| D04 | ADMIN `/admin/reviews`: ẩn kèm lý do, rồi khôi phục | Ẩn thì biến mất và không tính điểm; có audit; không sửa được nội dung khách | |
| D05 | ADMIN `/admin/care-rules` tạo quy tắc cho danh mục; hoàn thành một đơn có 2 sản phẩm đó | `/account/devices` có 2 thiết bị, mỗi cái có lịch bảo trì; không trùng | |
| D06 | Đánh dấu hoàn thành một lịch, F5 và gọi lại | Chỉ sinh đúng một chu kỳ kế tiếp | |
| D07 | Hoãn lịch: ngày quá khứ; ngày tương lai sau hạn + lý do | Quá khứ bị từ chối; hợp lệ thì đổi hạn | |

### 5.2 Bảo hành và sửa chữa (WAR-01..08)

| ID | Điều kiện / thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| D08 | Khách vãng lai `/warranty`, tra mã `BH-…` (lấy ở `/account/warranty`) | Tên sản phẩm, ngày, trạng thái, số ngày còn lại; không lộ thông tin khách | |
| D09 | Tra mã sai; tra liên tục > 20 lần/10 phút | "Không tìm thấy phiếu bảo hành." (404); lần thứ 21 trả 429 | |
| D10 | Tạo yêu cầu: mô tả 10 ký tự; ngày quá khứ | 422 theo từng ô, form giữ dữ liệu | |
| D11 | Tạo yêu cầu `ONSITE` hợp lệ, ≥ 20 ký tự, ảnh, địa chỉ | Mã `SC-…`, trạng thái đã gửi, có timeline | |
| D12 | Tạo yêu cầu thứ hai cho cùng phiếu | 409 `REQUEST_ALREADY_OPEN` kèm mã yêu cầu cũ | |
| D13 | Yêu cầu khác ở trạng thái mới gửi: khách hủy | `CANCELLED`; sau đó tạo lại được | |
| D14 | SALES `/sales/warranty`: tiếp nhận → phân công kỹ thuật viên, ngày, ca | `ACCEPTED` → `ASSIGNED`; khách nhận thông báo | |
| D15 | SALES từ chối yêu cầu không nhập lý do, rồi có lý do | Bắt buộc lý do ≥ 5 ký tự; `REJECTED`, khách thấy lý do | |
| D16 | TECHNICIAN `/technician`: bắt đầu → chẩn đoán trong bảo hành → ghi nhật ký → sửa → hoàn tất | `DIAGNOSING` → `IN_WARRANTY` → `REPAIRING` → `COMPLETED`; kỹ thuật viên chỉ thấy việc của mình | |
| D17 | SALES bấm trả máy | `RETURNED`, không còn thao tác; phiếu tạo yêu cầu mới được | |
| D18 | Nhánh ngoài bảo hành: chẩn đoán ngoài bảo hành → SALES báo giá 2 dòng 500.000 + 1.050.000 → khách đồng ý | Tổng **1.550.000**; `QUOTED` → `REPAIRING`; không qua VNPay | |
| D19 | Như D18 nhưng khách từ chối | `CLOSED_UNREPAIRED` | |
| D20 | Đổi máy: kỹ thuật viên chọn đổi → WAREHOUSE `/warehouse/warranty` xuất máy | Tồn −1, log `WARRANTY_REPLACEMENT`; phiếu cũ `REPLACED`, phiếu mới giữ nguyên ngày hết hạn | |
| D21 | Đổi máy khi tồn SKU = 0 | 409 `OUT_OF_STOCK`, giữ `REPLACING`, tồn không âm, SALES/ADMIN nhận thông báo | |
| D22 | Khách khác mở URL yêu cầu; SALES và khách thao tác trên bản cũ | 404; `VERSION_CONFLICT` | |

### 5.3 Cho thuê (RENT-01..07)

SKU `ML-005-01`: 150.000đ/ngày, 3.000.000đ/tháng, cọc 5.000.000đ, 3–90 ngày, trễ 200.000đ/ngày.

| ID | Thao tác | Kết quả mong đợi | KQ |
| --- | --- | --- | --- |
| D23 | ADMIN `/admin/rental-configs`: chuyển thêm 1 máy vào kho thuê | Tồn bán −1, kho thuê +1, log `RENTAL_POOL_IN` | |
| D24 | `/rentals`: lọc loại, hãng, giá; chọn 5 ngày, 1 máy | Thuê 750.000 + cọc 5.000.000 + ship 0 = **5.750.000** | |
| D25 | Chọn 3 ngày; 32 ngày | 3 ngày: 450.000 + 5.000.000 + 30.000 = **5.480.000**; 32 ngày: tiền thuê **3.300.000** | |
| D26 | 2 ngày; 3 máy; không đồng ý điều khoản; ngày kết thúc trước ngày bắt đầu | `OUT_OF_DURATION_BOUNDS`, `INVALID_QUANTITY`, `TERMS_REQUIRED`, `INVALID_DATE_RANGE` | |
| D27 | Đặt COD → SALES xác nhận → WAREHOUSE bàn giao → thu hồi → kiểm tra `OK` → hoàn cọc | Trạng thái chạy đến `CLOSED`; hoàn đủ cọc (mô phỏng), bấm lại không hoàn 2 lần | |
| D28 | Đơn khác: kiểm tra `MINOR_DAMAGE` phí 1.000.000 | Hoàn cọc 4.000.000 | |
| D29 | Đặt kín mọi máy cùng khoảng ngày; đặt thêm ngay ngày liền sau ngày trả | `NOT_AVAILABLE` cho cả hai (có 1 ngày đệm vệ sinh) | |
| D30 | Khách hủy đơn trước khi giao; gia hạn đơn đang thuê | Hủy nhả lịch; gia hạn tính thêm phí, bị chặn nếu trùng lịch hoặc quá 90 ngày | |
| D31 | ADMIN thu hồi hết kho thuê khi còn đơn mở | 409 `RENTAL_HAS_ACTIVE_ORDERS` | |

---

## 6. Luồng liên thông cả nhóm (chạy sau cùng, trên một máy)

Điều kiện: các ca P0 không còn lỗi chặn. Mỗi người thao tác đúng phần mình.

| Bước | Người | Thao tác | Output phải thấy |
| --- | --- | --- | --- |
| E1 | 2 | ADMIN tạo sản phẩm + SKU bảo hành 12 tháng, giá 10.000.000; WAREHOUSE nhập 5 | Hiện ở trang bán, tồn 5 |
| E2 | 1 | Đăng ký khách mới, thêm địa chỉ | Đăng nhập được |
| E3 | 3 | Khách mua 2 cái, `KHAITRUONG10`, COD; SALES chạy đến hoàn thành | Tổng 19.000.000; tồn 3; đã thanh toán |
| E4 | 4 | Kiểm thiết bị, phiếu bảo hành; đánh giá 5 sao | 2 thiết bị, 2 phiếu `BH-…`; đánh giá hiện công khai |
| E5 | 4 | Yêu cầu bảo hành 1 máy, xử lý đến đổi máy | Tồn 2; phiếu mới cùng hạn |
| E6 | 3 | Trả cái còn lại đến hoàn tiền (số bán lại được: 1) | Tồn 3; `đã hoàn một phần`; hoàn 9.500.000 |
| E7 | 1 | Kiểm thông báo, audit, báo cáo, CSV | Đủ sự kiện; doanh thu khớp: thu 19.000.000, hoàn 9.500.000 |

## 7. Báo lỗi và tiêu chí nghiệm thu

Mẫu một lỗi:

```text
#<số> | Ca: C14 | Mức: Chặn / Nặng / Nhẹ
Tài khoản, trình duyệt:
Bước tái hiện:
Mong đợi:
Thực tế:
Request + status + body (DevTools):
Ảnh chụp:
```

- **Chặn:** không đi tiếp được luồng P0, mất hoặc sai tiền/tồn, lộ dữ liệu người khác. Báo ngay cho nhóm.
- **Nặng:** chức năng sai nhưng có đường vòng. **Nhẹ:** giao diện, chữ.
- **Nghiệm thu:** 100% ca P0 (mục 2, 3.1, 3.2, 4) đạt; không còn lỗi Chặn/Nặng; ca bị chặn do môi trường (VNPay IPN) được liệt kê riêng.
