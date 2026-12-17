# SPEC — Bảo hành và sửa chữa (WAR-01..06)

> Prompt cho AI agent. Đọc `AGENTS.md`, `CLAUDE.md` trước. File này là nguồn yêu cầu; nếu code thực tế khác mô tả "Hiện trạng", tin code và ghi lại chỗ lệch trong báo cáo.

## 0. Quyết định đã chốt (từ chủ dự án, 09/12/2026)

- Bảo hành **đầy đủ có sửa chữa** được đưa vào phạm vi. Cập nhật mục "Ngoài MVP" trong `CLAUDE.md`: bỏ "sửa chữa, kỹ thuật viên" khỏi danh sách loại trừ.
- Thêm vai trò thứ năm **`TECHNICIAN`**. Các module cũ còn lại (nhà cung cấp, phiếu nhập, serial riêng, thu cũ đổi mới…) vẫn giữ nguyên, không phát triển.
- Không thu phí sửa ngoài bảo hành qua cổng thanh toán. Phí ngoài bảo hành chỉ là **báo giá + xác nhận**, thu tiền mặt khi trả máy (ghi nhận, không tích hợp VNPay).

## 1. Hiện trạng cần biết

| Thứ | Vị trí | Ghi chú |
| --- | --- | --- |
| Bảng `warranties`, `repair_requests`, `repair_media`, `repair_status_history`, `repair_quotes`, `repair_work_logs`… | `database/schema_database.sql` (dòng ~278–445) | Baseline cũ, **chưa có code dùng**. Được phép dùng lại nếu khớp yêu cầu; cột thiếu thì thêm bằng migration, không sửa baseline. |
| `owned_devices` (`warranty_months_snapshot`, `warranty_start_date`, `serial_number`) | `server/db/migrations/012_decision_tools.sql`, tạo khi đơn hoàn tất ở `server/services/mysql-device-care-completion.php` | Nguồn sự thật về thiết bị khách sở hữu. Phiếu bảo hành phải gắn với `owned_devices`, không tạo bản sao độc lập. |
| `warranty-controller.php`, `repair-controller.php`, `technician-controller.php`, `serial-controller.php` | `server/controllers/` | Scaffold 2 dòng, rỗng. |
| Trang `/warranty` | `client/src/pages/public/WarrantyPage.jsx` | Trang hướng dẫn tĩnh; sẽ thay bằng trang tra cứu thật. |
| Trang "Thiết bị của tôi" | `client/src/pages/customer/MyDevicesPage.jsx` (`/customer/devices`) | Đã hiện thời hạn bảo hành; thêm nút "Yêu cầu bảo hành". |
| Danh sách vai trò | `server/middleware/role-middleware.php` (`AUTH_ROLES`), `server/services/admin-user-service.php` (`ROLES`), `client/src/context/AuthContext*` (`roleLabels`, `roleHome`), `client/src/layouts/AppShell.jsx` (`workspaceMenus`) | Mọi chỗ phải thêm `TECHNICIAN`. |
| Thông báo, audit log, upload ảnh | `notification-*`, `audit-*`, `upload-controller.php` | Dùng lại, không viết mới. |

Migration mới đánh số tiếp theo số lớn nhất trong `server/db/migrations/` (hiện là `026` → dùng `027_…`, kiểm tra lại trước khi tạo).

## 2. Yêu cầu chức năng

| Mã | Tác nhân | Yêu cầu |
| --- | --- | --- |
| WAR-01 | Khách, khách vãng lai | Tra cứu bảo hành theo **mã phiếu bảo hành** hoặc **serial**, hoặc (đã đăng nhập) xem danh sách thiết bị kèm hạn bảo hành, số ngày còn lại, trạng thái (`Còn hạn` / `Sắp hết hạn` ≤30 ngày / `Hết hạn`). Khách vãng lai chỉ thấy tên sản phẩm, ngày bắt đầu/kết thúc, trạng thái — không lộ tên, SĐT, địa chỉ. |
| WAR-02 | Hệ thống | Khi đơn chuyển `COMPLETED` và `owned_devices` được tạo, tự tạo phiếu bảo hành cho từng đơn vị (`unit_number`) có `warranty_months_snapshot > 0`. Mã phiếu dạng `BH-YYYYMMDD-XXXXXX`. Idempotent: chạy lại không tạo trùng (khóa duy nhất `order_item_id, unit_number`). |
| WAR-03 | Khách | Gửi yêu cầu bảo hành từ một thiết bị của mình: mô tả lỗi (bắt buộc, 20–2000 ký tự), 0–5 ảnh (jpg/png/webp, ≤5MB/ảnh, qua upload an toàn có sẵn), hình thức (`ONSITE` sửa tại nhà / `DROP_OFF` mang tới cửa hàng), ngày + khung giờ mong muốn, địa chỉ (chọn từ sổ địa chỉ nếu `ONSITE`). Mỗi thiết bị chỉ có **một** yêu cầu đang mở. |
| WAR-04 | SALES | Hàng chờ yêu cầu: lọc theo trạng thái/ngày/kỹ thuật viên, xem chi tiết, **tiếp nhận** hoặc **từ chối** (bắt buộc lý do), **phân công** TECHNICIAN, đặt lịch hẹn. Gửi báo giá khi ngoài bảo hành. |
| WAR-05 | TECHNICIAN | Xem việc được giao, cập nhật tiến độ: chẩn đoán, kết luận `IN_WARRANTY` / `OUT_OF_WARRANTY` (vd. lỗi do người dùng), ghi nhật ký công việc (mô tả + thời gian), đề xuất **đổi máy mới**, đánh dấu hoàn tất. Chỉ thấy phiếu được giao cho mình. |
| WAR-06 | WAREHOUSE | Khi kết luận đổi máy: xuất 1 đơn vị SKU tương ứng qua `inventory_movements` (lý do `WARRANTY_REPLACEMENT`, có người/tồn trước-sau), nhận lại máy lỗi (không cộng vào tồn bán được). Phiếu bảo hành mới cho máy thay thế **kế thừa ngày hết hạn cũ** (không reset thời hạn). |
| WAR-07 | Khách | Theo dõi tiến độ dạng timeline, nhận thông báo trong web ở mỗi lần đổi trạng thái, chấp nhận/từ chối báo giá, hủy yêu cầu khi còn `SUBMITTED`. |
| WAR-08 | ADMIN | Xem toàn bộ phiếu, quản lý tài khoản TECHNICIAN qua trang quản lý người dùng có sẵn; báo cáo số yêu cầu theo trạng thái và thời gian xử lý trung bình (một thẻ trên dashboard là đủ). |

### Máy trạng thái yêu cầu (`repair_requests.status`)

```
SUBMITTED ──tiếp nhận──► ACCEPTED ──phân công──► ASSIGNED ──bắt đầu──► DIAGNOSING
   │                                                                   │
   ├─khách hủy──► CANCELLED                       IN_WARRANTY ◄────────┤────► OUT_OF_WARRANTY ──gửi báo giá──► QUOTED
   └─SALES từ chối──► REJECTED                       │                                     │khách đồng ý    │khách từ chối
                                                     ▼                                     ▼                ▼
                                       REPAIRING / REPLACING ◄─────────────────────────────┘          CLOSED_UNREPAIRED
                                                     │
                                                     ▼
                                                COMPLETED ──trả máy──► RETURNED (kết thúc)
```

- Chuyển trạng thái **chỉ ở backend**, theo bảng cho phép (from → to → vai trò). Mọi chuyển khác trả 409 `INVALID_TRANSITION`.
- Mỗi lần chuyển ghi `repair_status_history` (from, to, người, ghi chú, thời điểm) và audit log.
- Dùng khóa lạc quan (`version`) hoặc `SELECT … FOR UPDATE` để hai người không cùng chuyển một phiếu.

## 3. Quy tắc nghiệp vụ

1. Ngày bắt đầu bảo hành = `owned_devices.warranty_start_date`, nếu null thì `completed_at` của đơn. Hết hạn = bắt đầu + `warranty_months_snapshot` tháng, so sánh theo ngày (giờ Việt Nam, `Asia/Ho_Chi_Minh`).
2. Được gửi yêu cầu khi phiếu còn hạn **hoặc** hết hạn ≤ 0 ngày nhưng khách chấp nhận sửa tính phí (UI hỏi rõ). Phiếu hết hạn → mặc định `OUT_OF_WARRANTY`.
3. Khách chỉ thao tác trên thiết bị của chính mình (kiểm `customer_id` ở backend, không tin id từ client).
4. Tiền báo giá dùng `DECIMAL(15,2)`, không float; không nhận tổng tiền từ client — backend cộng các dòng báo giá.
5. Ảnh lưu đường dẫn tương đối qua upload có sẵn; không nhận URL ngoài.

## 4. API (gợi ý, theo phong cách route/controller/service/model hiện có)

| Method | Path | Vai trò | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/warranties/lookup?code=` hoặc `?serial=` | công khai | Kết quả rút gọn (WAR-01), giới hạn tần suất theo IP như đăng nhập. |
| GET | `/api/warranties/mine` | CUSTOMER | Danh sách phiếu của tôi. |
| POST | `/api/warranty-requests` | CUSTOMER | Tạo yêu cầu (WAR-03). Header `Idempotency-Key`. |
| GET | `/api/warranty-requests` | CUSTOMER (của mình) / SALES, ADMIN (tất cả) / TECHNICIAN (được giao) | Lọc `status`, `from`, `to`, `technician_id`, phân trang. |
| GET | `/api/warranty-requests/{id}` | như trên | Chi tiết + timeline + ảnh + báo giá. |
| POST | `/api/warranty-requests/{id}/transitions` | theo bảng chuyển | Body `{to, note, version, …}`; các trường thêm theo bước (technician_id, appointment, diagnosis, decision). |
| POST | `/api/warranty-requests/{id}/quote` | SALES | Tạo báo giá từ các dòng `{description, amount}`. |
| POST | `/api/warranty-requests/{id}/quote/respond` | CUSTOMER | `{accept: true|false}`. |
| POST | `/api/warranty-requests/{id}/work-logs` | TECHNICIAN | Ghi nhật ký. |

Định dạng lỗi theo envelope đang dùng ở module mới nhất trong repo (kiểm tra `utils/api-response.php`); cập nhật `docs/api/` cho các endpoint mới.

## 5. Giao diện

Phong cách storefront hiện tại (token `light-primary` navy `#022448`, font Alata tiêu đề / Be Vietnam Pro nội dung, bo góc `rounded-md`/`rounded-2xl`, xem `client/src/styles.css`).

- `/warranty` (công khai): ô tra cứu mã phiếu/serial, thẻ kết quả có thanh tiến trình thời hạn; khối điều kiện bảo hành giữ lại từ trang cũ.
- Khu tài khoản khách (xem `SPEC-CUSTOMER-ACCOUNT-UI.md`) có mục **Bảo hành**: danh sách thiết bị + trạng thái hạn, nút "Yêu cầu bảo hành", danh sách yêu cầu và trang chi tiết với timeline dọc.
- Form yêu cầu: dialog/trang có kiểm tra từng trường, xem trước ảnh, nút gửi khóa khi đang gửi.
- AppShell: menu mới `SALES → Bảo hành`, `TECHNICIAN → Việc của tôi`, `ADMIN → Bảo hành`. `TECHNICIAN` đăng nhập qua `/internal/login`, trang chủ `/technician`.
- Hàng chờ nhân viên: bảng (mã, khách, sản phẩm, trạng thái badge, kỹ thuật viên, ngày tạo), bộ lọc, ngăn chi tiết bên phải với các nút hành động **chỉ hiện nút hợp lệ** cho trạng thái + vai trò hiện tại.

## 6. Luồng sự kiện chính

1. Đơn của khách chuyển `COMPLETED` → `owned_devices` tạo → hệ thống tạo phiếu `BH-…` (WAR-02).
2. Khách vào **Tài khoản → Bảo hành**, chọn thiết bị còn hạn, bấm "Yêu cầu bảo hành", nhập mô tả, ảnh, hình thức `ONSITE`, ngày giờ, địa chỉ → Gửi → nhận mã yêu cầu `SC-…`, trạng thái `SUBMITTED`, thông báo "Đã nhận yêu cầu".
3. SALES mở hàng chờ, tiếp nhận → `ACCEPTED`, phân công kỹ thuật viên + lịch hẹn → `ASSIGNED`; khách nhận thông báo kèm lịch hẹn.
4. TECHNICIAN mở "Việc của tôi", bắt đầu → `DIAGNOSING`, ghi chẩn đoán, kết luận `IN_WARRANTY` → `REPAIRING`, ghi nhật ký, hoàn tất → `COMPLETED`.
5. SALES xác nhận trả máy → `RETURNED`; khách thấy timeline đầy đủ.

Nhánh đổi máy: ở bước 4 kỹ thuật viên chọn `REPLACING` → WAREHOUSE xuất kho thay thế (WAR-06) → `COMPLETED` → `RETURNED`; phiếu bảo hành mới kế thừa ngày hết hạn.

Nhánh ngoài bảo hành: kết luận `OUT_OF_WARRANTY` → SALES gửi báo giá → `QUOTED` → khách đồng ý → `REPAIRING` …, hoặc từ chối → `CLOSED_UNREPAIRED`.

## 7. Luồng lỗi (bắt buộc xử lý và có thông báo tiếng Việt rõ ràng)

| Tình huống | Kết quả mong muốn |
| --- | --- |
| Tra cứu mã/serial không tồn tại | 404, UI: "Không tìm thấy phiếu bảo hành". Không tiết lộ mã có tồn tại với khách khác hay không qua thông điệp khác nhau. |
| Tra cứu quá nhiều lần | 429 + thời gian chờ. |
| Khách gửi yêu cầu cho thiết bị không phải của mình | 403/404, không tạo bản ghi. |
| Thiết bị đã có yêu cầu đang mở | 409 `REQUEST_ALREADY_OPEN`, UI dẫn tới yêu cầu đó. |
| Mô tả quá ngắn, ảnh sai định dạng/quá lớn, quá 5 ảnh, ngày hẹn trong quá khứ, thiếu địa chỉ khi `ONSITE` | 422 với lỗi theo từng trường; form giữ dữ liệu đã nhập. |
| Gửi trùng do bấm 2 lần / mạng chậm | Cùng `Idempotency-Key` → trả lại yêu cầu đã tạo, không tạo bản thứ hai. |
| Chuyển trạng thái không hợp lệ hoặc sai vai trò | 409 `INVALID_TRANSITION` / 403; trạng thái không đổi. |
| Hai nhân viên cùng thao tác (version cũ) | 409 `VERSION_CONFLICT`, UI tải lại phiếu. |
| TECHNICIAN mở phiếu không được giao | 404. |
| Đổi máy nhưng SKU hết hàng | 409 `OUT_OF_STOCK`, giữ trạng thái `REPLACING`, báo SALES/ADMIN; không âm kho. |
| Khách từ chối báo giá | `CLOSED_UNREPAIRED`, thông báo cho SALES. |
| Hủy khi đã qua `SUBMITTED` | 409, UI ẩn nút hủy. |
| Lỗi upload giữa chừng | Không tạo yêu cầu thiếu ảnh mà khách tưởng đã gửi; hoặc tạo cả hoặc không (transaction). |

## 8. Kết quả đầu ra mong muốn

- Migration `0xx_warranty_repair.sql` (thêm cột/bảng thiếu, chỉ mục, không DROP), seed demo: 1 tài khoản `technician.homecare@gmail.com` (cùng mật khẩu demo), vài phiếu bảo hành và 3 yêu cầu ở các trạng thái khác nhau. Cập nhật `server/db/README.md`.
- Backend: route/controller/service/model cho warranty + repair theo lớp hiện có; vai trò `TECHNICIAN` ở mọi danh sách vai trò.
- Frontend: trang `/warranty` mới, mục Bảo hành trong khu tài khoản khách, hàng chờ SALES/ADMIN, trang "Việc của tôi" cho TECHNICIAN, menu AppShell.
- Tài liệu: `docs/api/WARRANTY-REPAIR.md`, `docs/database/` cập nhật, `CLAUDE.md` cập nhật phạm vi.

## 9. Cách agent tự kiểm tra (phải chạy và báo kết quả)

1. `php -l` mọi file PHP đã sửa.
2. Test PHP/MJS mới (theo mẫu `server/tests/*mysql*`), tối thiểu:
   - tạo phiếu khi đơn hoàn tất, chạy lại không trùng;
   - bảng chuyển trạng thái: mỗi chuyển hợp lệ thành công, ví dụ chuyển sai trả 409;
   - phân quyền: khách khác / TECHNICIAN không được giao nhận 403/404;
   - idempotency khi tạo yêu cầu;
   - đổi máy: tồn kho giảm đúng 1, có log, hết hàng không âm kho; phiếu mới giữ ngày hết hạn cũ;
   - tính hạn bảo hành ở biên (ngày cuối còn hạn, ngày sau hết hạn).
3. `npm test` và `npm run build` trong `client/`.
4. Chạy thử trên trình duyệt luồng §6 với 3 tài khoản demo (customer, sales, technician) và ít nhất 3 luồng lỗi ở §7; chụp hoặc mô tả kết quả.
5. Báo cáo: đã chạy gì, chưa chạy gì, bị chặn bởi môi trường ở đâu.
