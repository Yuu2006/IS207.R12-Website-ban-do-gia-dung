# Kịch bản demo — 4 người, bấm từng nút, kể cả luồng lỗi

Dùng để trình diễn cho hội đồng/giảng viên (khoảng 60–70 phút). Mỗi người phụ trách một mảng, theo thứ tự 1 → 2 → 3 → 4, rồi người 1 chốt.

Nhãn nút lấy từ code client (`client/src/pages`, `components`). Nhãn có ghi *(kiểm trên màn hình)* chưa được bấm thật, vì khi soạn API chưa chạy. Trước buổi demo, chạy một lượt và sửa nhãn nếu khác.

Ca tham chiếu trong ngoặc, ví dụ `[A06]`, trỏ đến [KICH-BAN-TEST-4-NGUOI.md](KICH-BAN-TEST-4-NGUOI.md).

---

## 0. Chuẩn bị (làm trước buổi demo, ~20 phút)

1. Dựng stack và seed theo mục 1 của [KICH-BAN-TEST-4-NGUOI.md](KICH-BAN-TEST-4-NGUOI.md). Kiểm tra `http://localhost:8080/auth/me` trả 200 và `http://localhost:5173` mở được.
2. Mở sẵn 3 cửa sổ trình duyệt:
   - Cửa sổ thường: khách `ha.pham.homecare@gmail.com` (người 1, người 2) rồi khách khác theo phân công.
   - Cửa sổ ẩn danh A: nhân viên (SALES, WAREHOUSE, TECHNICIAN, ADMIN lần lượt).
   - Cửa sổ ẩn danh B: dự phòng cho luồng hai người cùng thao tác.
3. Mật khẩu chung: `Demo@1234567890!`. Luôn dùng `localhost`.
4. Mở DevTools → Network để chỉ `errors.code` khi có lỗi.

**Tài khoản:**

| Vai trò | Email | Trang sau đăng nhập |
| --- | --- | --- |
| Khách (người 1) | `ha.pham.homecare@gmail.com` | `/account` |
| Khách (người 2) | `hung.le.homecare@gmail.com` | `/customer/decision-tools` |
| Khách (người 3) | `lan.tran.homecare@gmail.com` | `/cart`, `/account/orders` |
| Khách (người 4) | `customer.homecare@gmail.com` | `/account/devices`, `/account/warranty` |
| ADMIN | `admin.homecare@gmail.com` | `/admin` |
| SALES | `sales.homecare@gmail.com` | `/sales` |
| WAREHOUSE | `warehouse.homecare@gmail.com` | `/warehouse` |
| TECHNICIAN | `technician.homecare@gmail.com` | `/technician` |

Tất cả đăng nhập ở `/login`. Đường dẫn `/internal/login` tự chuyển về `/login`.

**Dữ liệu dùng chung:** SKU `MG-002-01` (máy giặt, 11.790.000đ). Mã giảm giá `KHAITRUONG10`. Máy thuê `ML-005-01`. Nếu DB có ID khác, tìm theo mã SKU hoặc tên, không dựa vào số ID.

---

## 1. Người 1 — Tài khoản, phân quyền, quản trị (~15 phút)

**Mục tiêu:** cho thấy đăng ký, đăng nhập, phân quyền theo vai trò, khóa tài khoản, nhật ký, báo cáo.

### 1.1 Đăng ký và đăng nhập

| Bước | Vào trang | Thao tác | Kết quả thấy được |
| --- | --- | --- | --- |
| 1 | `/register` | Nhập họ tên, email mới, SĐT `0912000111`, mật khẩu `Test12345`. Bấm **Đăng ký**. | Vào được khu tài khoản, có tên trên header. [A01] |
| 2 | `/login` | Đăng xuất. Nhập lại tài khoản vừa tạo, bấm **Đăng nhập**. | Vào lại được. [A04] |

**⚠ Luồng lỗi 1a — trùng tài khoản:** vào `/register`, nhập lại đúng email vừa dùng, bấm **Đăng ký**. Thông báo: *"Email hoặc số điện thoại đã được đăng ký."* [A02]

**⚠ Luồng lỗi 1b — dữ liệu sai:** vào `/register`, nhập email `abc`, SĐT `12345`, mật khẩu `abcdefgh`, bấm **Đăng ký**. Mỗi ô báo lỗi riêng, dữ liệu đã nhập vẫn còn. [A03]

**⚠ Luồng lỗi 1c — sai mật khẩu:** ở `/login`, nhập sai mật khẩu, bấm **Đăng nhập**. Thông báo: *"Tài khoản hoặc mật khẩu chưa đúng."* Email không tồn tại cho cùng thông báo. [A05]

**⚠ Luồng lỗi 1d — khóa 15 phút:** nhập sai mật khẩu 5 lần tài khoản vừa tạo, lần thứ 6 vẫn sai. Thông báo: *"Đăng nhập sai quá nhiều lần. Hãy thử lại sau 15 phút."* [A06] Giải thích thêm: khóa theo tài khoản, không khóa máy khác cùng Wi-Fi.

### 1.2 Quên mật khẩu

| Bước | Vào trang | Thao tác | Kết quả thấy được |
| --- | --- | --- | --- |
| 3 | `/forgot-password` | Nhập email tài khoản demo, bấm **Gửi mã**. Đọc mã hiển thị trên trang. Nhập mã, bấm **Xác nhận**, đặt mật khẩu mới. | Đăng nhập được bằng mật khẩu mới. [A10] |

**⚠ Luồng lỗi 1e:** bấm **Gửi mã** lần hai trong 30 giây. Thông báo: *"Hãy chờ 30 giây trước khi yêu cầu mã mới."* [A11]

### 1.3 Phân quyền: mỗi vai trò chỉ thấy phần của mình

1. Đăng xuất. Gõ trực tiếp `/admin` trên thanh địa chỉ. Chuyển về đăng nhập, không thấy dữ liệu. [A19]
2. Đăng nhập khách `ha.pham`, gõ `/admin/users`. Bị chặn. [A20]
3. Đăng nhập lần lượt ADMIN, SALES, WAREHOUSE, TECHNICIAN ở `/login`. Mỗi vai trò vào đúng trang chủ: `/admin`, `/sales`, `/warehouse`, `/technician`. [A08]

**⚠ Luồng lỗi 1f — sai vai trò:** đăng nhập SALES, gõ `/warehouse/inventory`. Bị chặn. Có thể mở API bằng DevTools, nhận 403. [A21]

### 1.4 Quản lý người dùng (ADMIN)

1. Đăng nhập ADMIN. Vào **Người dùng** (`/admin/users`). Bấm **Thêm người dùng** hoặc **Tạo tài khoản**. Chọn vai trò SALES, nhập thông tin, bấm **Tạo tài khoản**. [A22]
2. Tìm tài khoản vừa tạo bằng ô tìm kiếm. Sửa tên, bấm **Lưu thay đổi**.
3. Mở cửa sổ ẩn danh, đăng nhập tài khoản vừa tạo (khách `ha.pham` cũng được).
4. Quay lại ADMIN, khóa tài khoản đó, nhập lý do, xác nhận khóa. Chuyển sang cửa sổ ẩn danh, thao tác bất kỳ: mất quyền ở request kế tiếp. [A23]
5. Mở khóa tài khoản đó.

**⚠ Luồng lỗi 1g — tự khóa chính mình:** đăng nhập ADMIN, thử khóa hoặc hạ quyền tài khoản ADMIN đang dùng. Thông báo: *"Không thể tự khóa..."* hoặc *"Không thể tự hạ quyền..."*. [A24]

**⚠ Luồng lỗi 1h — email trùng:** trong **Thêm người dùng**, nhập email đã có. Báo 409. [A22]

### 1.5 Thông báo, nhật ký, báo cáo

1. Đăng nhập SALES, mở một đơn của khách, đổi trạng thái (đơn đến ở người 3). Đăng nhập khách, mở `/account/notifications`. Có thông báo mới. Bấm **Đánh dấu đã đọc**. [A25, A26]
2. Đăng nhập ADMIN, vào `/admin/audit-logs`. Có đăng nhập thất bại và việc khóa tài khoản, kèm người thực hiện, vai trò, thời điểm. Không có mật khẩu. Không có nút sửa hoặc xóa. [A28]
3. Vào `/admin/reports`. Chọn khoảng thời gian có đơn, bấm **Xem báo cáo**. Bấm **Xuất CSV**; mở file bằng Excel, tiếng Việt đúng dấu. Bấm **In / Lưu PDF**, hộp in hiện ra. [A29, A30, A31]

**⚠ Luồng lỗi 1i — kỳ không có dữ liệu:** chọn khoảng ngày không có đơn. Số 0 hoặc "—", không báo lỗi. [A32]

---

## 2. Người 2 — Catalog, kho, công cụ chọn mua (~15 phút)

**Mục tiêu:** sản phẩm, tìm kiếm, tồn kho, so sánh, FitCheck, chatbot.

### 2.1 Mua sắm không đăng nhập

1. Mở `/` (trang chủ), chọn một danh mục từ menu **Sản phẩm**. Mở một sản phẩm.
2. Ở `/products`, gõ `tủ lạnh` vào ô tìm kiếm, chọn lọc danh mục, hãng, khoảng giá. Đổi sắp xếp. [B01, B02]
3. Mở chi tiết một sản phẩm có nhiều biến thể. Chọn biến thể khác: giá và tồn đổi theo. [B04]

**⚠ Luồng lỗi 2a — tìm không có kết quả:** gõ `zzzz`, thấy trạng thái rỗng rõ ràng. Gõ `%`: không trả toàn bộ sản phẩm. [B03]

**⚠ Luồng lỗi 2b — sản phẩm không tồn tại:** gõ `/products/999999`. Hiện "Không tìm thấy". [B05]

**⚠ Luồng lỗi 2c — chưa đăng nhập mà thêm giỏ:** trên chi tiết sản phẩm, bấm **Thêm vào giỏ**. Chuyển sang `/login`, đăng nhập xong quay lại trang đang xem. [C01]

### 2.2 Quản trị catalog (ADMIN)

1. Đăng nhập ADMIN, vào `/admin/products`. Bấm **Thêm sản phẩm**, nhập tên, danh mục, thương hiệu. Thêm SKU mới bằng nút **Thêm biến thể**, bấm **Thêm ảnh** để tải ảnh. Lưu. Mở `/products` thấy sản phẩm. [B07]
2. Trong form SKU, thử sửa mã SKU cũ. Báo: *"Mã SKU không được đổi sau khi tạo."* [B08]

**⚠ Luồng lỗi 2d — sửa tồn trực tiếp:** trong form SKU, thử sửa ô tồn kho, bấm lưu. Bị từ chối: *"Tồn kho chỉ thay đổi qua điều chỉnh kho để luôn có lịch sử."* [B09]

**⚠ Luồng lỗi 2e — ảnh quá lớn:** tải ảnh trên 5 MB. Báo *"Ảnh tối đa 5 MB."* [B12]

### 2.3 Kho (WAREHOUSE)

1. Đăng nhập WAREHOUSE, vào `/warehouse/inventory`. Chọn SKU `MG-002-01`, bấm **Nhập**, nhập 10, nhập lý do, bấm **Xác nhận nhập kho**. Tồn tăng 10. [B14]
2. Bấm **Xuất**, nhập 3, lý do, bấm **Xác nhận xuất kho**. Mở `/warehouse/history` thấy hai dòng: trước, sau, người, lý do, giờ. [B15]

**⚠ Luồng lỗi 2f — xuất quá tồn:** nhập số lớn hơn tồn, bấm **Xác nhận xuất kho**. Bị từ chối, tồn không âm, không có dòng lịch sử mới. [B16]

**⚠ Luồng lỗi 2g — hai người cùng xuất:** mở SKU trong hai cửa sổ, cùng xuất gần hết tồn. Một thành công, một báo không đủ tồn. [B17]

### 2.4 Chọn mua: so sánh, FitCheck, chatbot (P1)

1. Ở `/compare`, bấm chọn 2 máy giặt, rồi thêm máy thứ 3, thứ 4. Bảng so sánh hiện giá, bảo hành, thông số; thiếu thì hiện "—". [B19]
2. Đăng nhập khách `hung.le`, vào `/customer/decision-tools`. Bấm thêm phòng, nhập kích thước 2000×2000×2500 mm, bật đủ điện nước. Chọn tủ lạnh, xem **FitCheck**: *Phù hợp*, mọi quy tắc đạt. [B26]
3. Đổi phòng thành 300×300×1000 mm: *Không phù hợp*, giải thích từng quy tắc. [B25]
4. Bấm **TCO** (chi phí 3 năm), nhập 5 lần/tuần, 1,5 giờ, điện 3000, nước 25000. Máy `MG-002`: điện **8.160.750đ**, nước **1.696.500đ**. [B21]

**⚠ Luồng lỗi 2h — thiếu dữ liệu:** phòng chưa đo đạc, FitCheck báo *Cần kiểm tra thêm* và nêu thiếu gì. [B24]

**⚠ Luồng lỗi 2i — chatbot không hiểu:** mở chatbot bằng nút **Tư vấn chọn mua**, gõ `abc xyz`. Chatbot xin làm rõ, không bịa chính sách. [B30]

Chatbot đúng: gõ `máy giặt dưới 20 triệu tiết kiệm điện`. Có 3–5 gợi ý, có nút **Xem** và **So sánh**. [B29]

---

## 3. Người 3 — Mua hàng, thanh toán, đơn hàng, trả hàng (~20 phút)

**Mục tiêu:** luồng P0 đầy đủ. Đây là phần quan trọng nhất.

Điều kiện: khách `lan.tran.homecare@gmail.com`, đã có địa chỉ. Tồn `MG-002-01` đã có từ người 2.

### 3.1 Giỏ hàng và voucher

1. Đăng nhập khách `lan.tran`. Mở `/products`, chọn `MG-002-01`, bấm **Thêm vào giỏ**. Mở `/cart`. [C02]
2. Bấm thêm lần nữa **Thêm vào giỏ** cho cùng SKU, hoặc tăng số lượng ở dòng sản phẩm trong `/cart` lên 2 (nút tăng số lượng: *kiểm trên màn hình*). Giỏ cộng dồn, không tạo dòng trùng. [C03, C04]
3. Nhập mã `KHAITRUONG10`, bấm **Áp dụng**. Giảm **1.000.000** (mức trần), tổng **10.790.000** với 1 máy. [C07]
4. Thử mã `GIAM500K` khi đơn chưa đủ 15 triệu.

**⚠ Luồng lỗi 3a — mã không hợp lệ:** nhập `KHONGCO`, bấm **Áp dụng**. Báo `VOUCHER_INVALID`; tổng không đổi. [C10]

**⚠ Luồng lỗi 3b — chưa đủ điều kiện:** `GIAM500K` khi đơn dưới 15 triệu. Báo `VOUCHER_MINIMUM_NOT_MET`. [C09]

**⚠ Luồng lỗi 3c — vượt tồn:** nhập số lượng lớn hơn tồn. Báo `OUT_OF_STOCK`; giỏ giữ số cũ. [C05]

### 3.2 Đặt hàng COD

1. Ở `/cart`, bấm **Thanh toán** trong phần *Tóm tắt đơn hàng*. Ở `/checkout`, chọn địa chỉ, chọn voucher (đã áp ở giỏ), chọn **COD**. Bấm **Đặt hàng**. [C13]
2. Đơn ở trạng thái chờ xác nhận, chưa thanh toán. Giỏ trống. Mở `/account/orders`, thấy đơn mới.

**⚠ Luồng lỗi 3d — bấm đúp:** bấm **Đặt hàng** hai lần liên tiếp. Chỉ có một đơn, tồn trừ một lần. [C14]

**⚠ Luồng lỗi 3e — giá đổi giữa chừng:** mở trang checkout, nhờ người 2 (ADMIN) đổi giá sản phẩm, rồi bấm **Đặt hàng**. Báo `CHECKOUT_CHANGED`, yêu cầu xác nhận lại, chưa tạo đơn. [C15]

### 3.3 Chuyển khoản và VNPay (nếu đã có khóa)

1. Đặt đơn khác với phương thức chuyển khoản. Hiện QR. SALES mở đơn, nhập số tiền sai, bấm **Xác nhận đã nhận đủ tiền**: bị từ chối. Nhập đúng, có mã giao dịch: đơn thành *đã thanh toán*. [C19]
2. VNPay: nếu chưa có khóa Sandbox, ghi **BỊ CHẶN** và nói lý do, không bỏ qua. [C20]

### 3.4 Xử lý đơn (SALES)

1. Đăng nhập SALES, vào `/sales/orders`, mở đơn COD vừa đặt.
2. Bấm **Chuyển sang: Đã xác nhận**. Rồi lần lượt **Chuyển sang: Đang chuẩn bị**, **Chuyển sang: Đang giao**.
3. Ở bước giao, tick **Đã xác nhận giao hàng và thu đủ tiền COD**, bấm **Chuyển sang: Đã giao**. Đơn chuyển *đã thanh toán*. [C23]
4. Khách mở `/account/orders` thấy timeline đầy đủ đến *Đã giao*.

**⚠ Luồng lỗi 3f — giao khi chưa thu tiền:** ở bước **Đã giao**, không tick ô thu tiền. Nút bị khóa, thông báo: *"Chưa đủ điều kiện thanh toán hoặc xác nhận thu tiền COD."* [C24]

**⚠ Luồng lỗi 3g — hai người cùng đổi một đơn:** mở cùng đơn ở hai cửa sổ SALES, đổi ở cửa sổ đầu, rồi đổi ở cửa sổ sau. Báo `ORDER_VERSION_CONFLICT`, yêu cầu tải lại. [C25]

### 3.5 Hủy đơn (khách)

1. Đăng nhập khách `lan.tran`, mở `/account/orders`, mở một đơn **chờ xác nhận**. Bấm **Hủy đơn**, nhập lý do, bấm **Xác nhận hủy đơn**. Trạng thái *đã hủy*. Tồn và voucher hoàn lại đúng một lần. [C26]
2. Bấm **Mua lại** ở một đơn cũ: giỏ nhận hàng theo giá hiện tại. [C28]

**⚠ Luồng lỗi 3h — đơn người khác:** sửa URL `/account/orders/<mã đơn của người khác>`. Hiện 404, không lộ dữ liệu. [C27]

### 3.6 Trả hàng

1. Đăng nhập khách, mở đơn đã giao trong 14 ngày, bấm **Yêu cầu trả hàng**. Chọn dòng, số lượng, lý do, thêm ảnh, gửi. [C30]
2. Đăng nhập SALES, vào `/sales/returns`. Bấm **Phân loại sự cố**, chọn `MAJOR`, bấm **Duyệt yêu cầu**. [C31]
3. Đăng nhập ADMIN, duyệt bước hoàn tiền (nếu có).
4. Đăng nhập WAREHOUSE, vào `/warehouse/returns`, tick checklist, nhập số bán lại được, bấm **Xác nhận nhập kho**. Đơn chuyển *đã hoàn một phần*. Ví dụ: tiền hàng 20 triệu, giảm 1 triệu, trả dòng 8 triệu: hoàn **7.600.000**. [C31]

**⚠ Luồng lỗi 3i — yêu cầu trùng:** tạo yêu cầu trả thứ hai cho cùng đơn. Báo `RETURN_REQUEST_EXISTS`. [C30]

**⚠ Luồng lỗi 3j — phân loại nhẹ:** SALES phân loại `MINOR`, WAREHOUSE nhận hàng trước khi duyệt. Báo `RETURN_NOT_APPROVED`, không hoàn tiền. [C32]

**⚠ Luồng lỗi 3k — hoàn tiền bởi SALES:** SALES bấm **Xác nhận hoàn tiền mô phỏng**: bị từ chối; ADMIN làm được (lý do tối thiểu 10 ký tự). [C29]

---

## 4. Người 4 — Sau mua: đánh giá, thiết bị, bảo hành, cho thuê (~20 phút)

**Mục tiêu:** phần sau bán hàng và dịch vụ, cùng mảng cho thuê.

### 4.1 Đánh giá và thiết bị

1. Đăng nhập khách `customer.homecare`. Mở `/account/orders`, đơn đã hoàn thành, bấm **Đánh giá sản phẩm**. Chọn 5 sao, viết nội dung, thêm ảnh, bấm **Gửi đánh giá**. Đánh giá hiện ở trang sản phẩm, không lộ email. [D01]
2. Vào `/account/devices`: danh sách thiết bị đã mua, mỗi cái có lịch bảo trì. Bấm **Hoàn thành** ở một lịch, sau đó chọn **Hoãn lịch** ở lịch khác, nhập lý do, chọn ngày, bấm **Lưu lịch mới**. [D06, D07]
3. Đăng nhập ADMIN, vào `/admin/reviews`, bấm nút ẩn ở một đánh giá (nhãn *kiểm trên màn hình*), nhập lý do. Đánh giá biến mất khỏi trang sản phẩm. [D04]

**⚠ Luồng lỗi 4a — đánh giá lần hai:** bấm **Đánh giá sản phẩm** ở dòng đã đánh giá. Báo 409, không cho sửa. [D02]

**⚠ Luồng lỗi 4b — hoãn về quá khứ:** chọn ngày trước hôm nay, bấm **Lưu lịch mới**. Bị từ chối. [D07]

### 4.2 Bảo hành và sửa chữa

Điều kiện: khách `customer.homecare` có phiếu bảo hành `BH-…` từ đơn đã hoàn thành.

1. Mở `/account/warranty`. Bấm **Yêu cầu bảo hành** ở một phiếu. Điền mô tả (≥ 20 ký tự), chọn hình thức **Tại nhà**, thêm ảnh, bấm **Gửi yêu cầu**. Có mã `SC-…`. [D11]
2. Đăng nhập SALES, vào `/sales/warranty`. Mở yêu cầu, bấm **Tiếp nhận**, rồi **Phân công**, chọn kỹ thuật viên, ngày, ca. [D14]
3. Đăng nhập TECHNICIAN, vào `/technician`. Bấm **Bắt đầu chẩn đoán**, bấm **Kết luận: trong bảo hành**, ghi nhật ký, bấm **Bắt đầu sửa chữa**, rồi **Hoàn tất**. [D16]
4. Đăng nhập SALES, bấm **Xác nhận trả máy**. Yêu cầu chuyển *đã trả thiết bị*. [D17]
5. Nhánh ngoài bảo hành: TECHNICIAN bấm **Kết luận: ngoài bảo hành**. SALES tạo báo giá hai dòng (500.000 và 1.050.000), bấm **Gửi báo giá**. Khách bấm **Đồng ý sửa chữa**. Tổng **1.550.000**. [D18]
6. Đổi máy: TECHNICIAN bấm **Đề xuất đổi máy mới**. WAREHOUSE vào `/warehouse/warranty`, bấm **Xác nhận xuất kho**. Tồn giảm 1, có log `WARRANTY_REPLACEMENT`. [D20]

**⚠ Luồng lỗi 4c — yêu cầu thứ hai cùng phiếu:** bấm **Yêu cầu bảo hành** lần hai. Báo `REQUEST_ALREADY_OPEN` kèm mã yêu cầu cũ. [D12]

**⚠ Luồng lỗi 4d — tra mã sai:** ở `/warranty`, nhập mã không có, bấm **Tra cứu**. Báo "Không tìm thấy phiếu bảo hành." [D09]

**⚠ Luồng lỗi 4e — khách từ chối báo giá:** khách bấm **Từ chối báo giá**. Yêu cầu chuyển *đóng, không sửa*. [D19]

**⚠ Luồng lỗi 4f — đổi máy khi hết hàng:** WAREHOUSE bấm **Xác nhận xuất kho** khi tồn = 0. Báo `OUT_OF_STOCK`, tồn không âm. [D21]

**⚠ Luồng lỗi 4g — hai cửa sổ cùng sửa một yêu cầu:** báo `VERSION_CONFLICT`. [D22]

### 4.3 Cho thuê

Điều kiện: máy `ML-005-01`, 150.000đ/ngày, cọc 5.000.000đ.

1. Đăng nhập ADMIN, vào `/admin/rental-configs`, chuyển thêm một máy vào kho thuê. [D23]
2. Mở `/rentals`. Chọn loại, hãng, giá. Chọn ngày nhận và trả: 5 ngày, 1 máy. Bấm **Thuê ngay**. Tổng: thuê 750.000 + cọc 5.000.000 + ship 0 = **5.750.000**. Điều khoản: tick đồng ý, bấm **Xác nhận đặt thuê** ở `/rentals/checkout`. [D24]
3. Đăng nhập SALES, `/sales/rentals`: bấm **Xác nhận đơn thuê**.
4. Đăng nhập WAREHOUSE, `/warehouse/rentals`: bấm **Xác nhận bàn giao & Xuất kho thuê**. Khi trả máy, bấm **Xác nhận đã thu hồi về kho thuê**, chọn kiểm tra `OK`.
5. Trong chi tiết đơn thuê (SALES), bấm **Hoàn cọc mô phỏng (…) & Đóng đơn**. Cọc được hoàn đủ (mô phỏng). Trang hiện *Hoàn cọc: …*. Bấm lại: không hoàn hai lần. [D27]

**⚠ Luồng lỗi 4h — ngày trùng lịch:** đặt máy vào ngày đã kín. Báo `NOT_AVAILABLE`. [D29]

**⚠ Luồng lỗi 4i — ngày sai:** chọn ngày trả trước ngày nhận. Báo `INVALID_DATE_RANGE`. Không đồng ý điều khoản: `TERMS_REQUIRED`. [D26]

**⚠ Luồng lỗi 4j — gia hạn quá hạn:** trong đơn đang thuê, bấm **Yêu cầu gia hạn thời gian thuê**, chọn ngày quá 90 ngày. Báo `EXCEEDS_MAX_DAYS`. [D30]

**⚠ Luồng lỗi 4k — thu hồi kho khi còn đơn mở:** ADMIN thu hồi hết kho thuê. Báo `RENTAL_HAS_ACTIVE_ORDERS`. [D31]

---

## 5. Chốt — Người 1 (~5 phút)

Cùng người 1, đăng nhập ADMIN:

1. `/admin/audit-logs`: cho thấy các sự kiện từ đầu buổi: đăng nhập thất bại, khóa tài khoản, đổi giá, nhập xuất kho, đổi đơn. [E7]
2. `/admin/reports`: bấm **Xem báo cáo** cho khoảng thời gian của buổi demo. Thu 19.000.000, hoàn 9.500.000 (con số khớp với luồng demo nếu chạy đủ [E3–E6]). Bấm **Xuất CSV**.
3. Chốt bằng một câu: mọi thao tác đều có lịch sử, mọi lỗi đều báo mã rõ ràng, tồn kho và tiền không lệch.

---

## 6. Ghi chú cho người thuyết trình

- **Thứ tự bắt buộc:** người 2 trước người 3 (cần tồn và SKU), người 3 trước người 4 (cần đơn hoàn thành để có phiếu bảo hành và đánh giá).
- **Nếu một bước lỗi thật trong buổi demo:** không sửa trên màn hình. Ghi lại theo mẫu ở mục 7 của [KICH-BAN-TEST-4-NGUOI.md](KICH-BAN-TEST-4-NGUOI.md), nói rõ đó là lỗi, rồi chuyển sang bước tiếp theo bằng dữ liệu đã chuẩn bị sẵn.
- **Luồng bị chặn do môi trường** (VNPay Sandbox, gửi email thật): nói rõ là chưa cấu hình, không giả làm thành công.
- Mỗi người chỉ đăng nhập tài khoản của phần mình; đổi vai trò bằng cửa sổ ẩn danh, không đăng xuất giữa chừng.
