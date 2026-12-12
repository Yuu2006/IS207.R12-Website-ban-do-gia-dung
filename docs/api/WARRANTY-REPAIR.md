# API bảo hành và sửa chữa (WAR-01..08)

Nguồn yêu cầu: `docs/plan/SPEC-WARRANTY-REPAIR.md`. Mã nguồn: `server/services/warranty-rules.php` (quy tắc thuần), `warranty-service.php` (tra cứu), `repair-service.php` (yêu cầu/chuyển trạng thái/báo giá/đổi máy), `models/warranty-model.php`, `models/repair-model.php`, `routes/warranty-routes.php`, `routes/repair-routes.php`. Giao diện: `client/src/pages/public/WarrantyPage.jsx`, `pages/customer/MyWarrantyPage.jsx`, `WarrantyRequestPage.jsx`, `pages/warranty/WarrantyQueuePage.jsx`.

## Quy ước chung

- Đường dẫn dưới `/api/*`: cùng phiên cookie `HOMECARE_SESSION`; thao tác ghi cần header `X-CSRF-Token` (lấy từ `GET /auth/me`).
- Envelope như module catalog: thành công `{success: true, message, data}`; lỗi `{success: false, message, errors}`. Lỗi từng trường: `errors.<field> = "thông điệp"`. Lỗi nghiệp vụ có thêm **`errors.code`** (mã máy đọc được, bảng ở cuối) và đôi khi dữ liệu kèm theo (`requestId`, `currentVersion`, `retryAfterSeconds`).
- Vai trò: `CUSTOMER`, `ADMIN`, `SALES`, `WAREHOUSE` và **`TECHNICIAN`** (vai trò thứ năm, đăng nhập qua `/auth/staff/login`, trang chủ `/technician`).
- ID luôn là chuỗi số. Thời điểm là ISO 8601 UTC có hậu tố `Z`; ngày thuần là `YYYY-MM-DD` theo giờ Việt Nam (`Asia/Ho_Chi_Minh`).
- Tiền là chuỗi thập phân (`"1550000.00"`, DECIMAL(14,2)); backend tự cộng, không nhận tổng từ client.

## Quy tắc hạn bảo hành

- Bắt đầu = `owned_devices.warranty_start_date`, nếu null thì ngày (giờ Việt Nam) đơn chuyển `COMPLETED`. Hết hạn = bắt đầu + `warranty_months_snapshot` tháng, kẹp ngày cuối tháng như `DATE_ADD` của MySQL.
- `expiresAt` là **ngày cuối còn hiệu lực**: hôm nay ≤ `expiresAt` còn hạn (ngày cuối hiện "0 ngày còn lại"); ngày sau đó là `EXPIRED`.
- `status`: `ACTIVE` (còn > 30 ngày), `EXPIRING` (còn ≤ 30 ngày), `EXPIRED`. Kèm `daysLeft`, `daysOverdue`, `progressPercent`.
- Phiếu `BH-YYYYMMDD-XXXXXX` được tạo khi đơn hoàn tất (cùng transaction với `owned_devices`), mỗi đơn vị một phiếu, chạy lại không tạo trùng (khóa duy nhất `order_item_id, unit_number, generation`). Migration 027 tạo phiếu bù cho thiết bị đã có.

## Tra cứu và phiếu của tôi (WAR-01)

| Method | Path | Vai trò | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/warranties/lookup?code=BH-…` hoặc `?serial=…` | công khai | Đúng một tham số. Chỉ trả tên sản phẩm, ngày bắt đầu/kết thúc, trạng thái. Tối đa 20 lượt/10 phút/IP, vượt thì 429 kèm header `Retry-After`. |
| GET | `/api/warranties/mine` | CUSTOMER | Phiếu còn hiệu lực của khách kèm `openRequest` (yêu cầu đang mở nếu có). |

```json
// GET /api/warranties/lookup?code=BH-20261116-000005 → 200
{"success":true,"message":"Thành công.","data":{"warranty":{"productName":"Máy lạnh Casper 1 HP","replaced":false,"status":"ACTIVE","daysLeft":705,"daysOverdue":0,"progressPercent":0,"startsAt":"2026-11-16","expiresAt":"2028-11-16"}}}
```

Không tìm thấy (mã hoặc serial) luôn là 404 `"Không tìm thấy phiếu bảo hành."` với cùng thông điệp.

## Yêu cầu bảo hành

| Method | Path | Vai trò | Mô tả |
| --- | --- | --- | --- |
| POST | `/api/warranty-requests` | CUSTOMER | Tạo yêu cầu (WAR-03). Header **`Idempotency-Key`** (16–80 ký tự `A-Za-z0-9_-`) bắt buộc. 201 khi tạo mới, 200 `replayed: true` khi gửi lại cùng khóa. |
| GET | `/api/warranty-requests` | mọi vai trò (theo phạm vi) | Lọc `status`, `from`, `to` (ngày tạo, giờ VN), `technician_id` (chỉ SALES/ADMIN), `q`, `page`, `pageSize` (≤ 100). |
| GET | `/api/warranty-requests/{id}` | như trên | Chi tiết + timeline + ảnh + báo giá + `actions`. |
| POST | `/api/warranty-requests/{id}/transitions` | theo bảng chuyển | Body `{to, version, note?, technicianId?, appointmentDate?, appointmentSlot?, diagnosis?}`. |
| POST | `/api/warranty-requests/{id}/quote` | SALES, ADMIN | Body `{version, lines:[{description, amount}], note?}`; chuyển `OUT_OF_WARRANTY → QUOTED`. |
| POST | `/api/warranty-requests/{id}/quote/respond` | CUSTOMER | Body `{accept: true\|false, version?}`. |
| POST | `/api/warranty-requests/{id}/work-logs` | TECHNICIAN | Body `{note (5–1000 ký tự), minutes? (1–1440)}`; không đổi `version`. |
| GET | `/api/warranty-requests/stats` | SALES, ADMIN | `{byStatus, openCount, completedCount, averageHandlingHours}` (thẻ dashboard WAR-08). |
| GET | `/api/warranty-technicians` | SALES, ADMIN | Kỹ thuật viên đang hoạt động kèm số việc đang giữ, dùng khi phân công. |

Phạm vi xem (ngoài phạm vi trả **404**, không phải 403): CUSTOMER = yêu cầu của mình; TECHNICIAN = được giao cho mình; WAREHOUSE = yêu cầu đổi máy (`isReplacement`); SALES/ADMIN = tất cả.

### Tạo yêu cầu — body

| Trường | Quy tắc |
| --- | --- |
| `warrantyId` | Phiếu của chính khách (không thì 404, không tạo bản ghi). |
| `description` | 20–2000 ký tự. |
| `method` | `ONSITE` (sửa tại nhà) hoặc `DROP_OFF` (mang tới cửa hàng). |
| `preferredDate`, `preferredSlot` | Ngày ≥ hôm nay (VN) và ≤ 3 tháng; khung `MORNING` 08–12, `AFTERNOON` 13–17, `EVENING` 17–20. |
| `addressId` | Bắt buộc khi `ONSITE`, phải thuộc khách; địa chỉ được **chụp** vào yêu cầu. |
| `images` | 0–5 đường dẫn `/uploads/repairs/<32 hex>.jpg/png/webp` do `POST /api/uploads/images` (`type=repairs`, chỉ CUSTOMER, ≤ 5MB) trả về; file phải tồn tại. Không nhận URL ngoài. |
| `acceptPaidRepair` | Bắt buộc `true` khi phiếu đã hết hạn (nếu không → 422 `WARRANTY_EXPIRED`). Khi đó yêu cầu chỉ được kết luận `OUT_OF_WARRANTY`. |

Mỗi phiếu chỉ có **một** yêu cầu đang mở (ràng buộc DB `uq_repair_open_warranty` + kiểm tra khóa hàng): gửi thêm → 409 `REQUEST_ALREADY_OPEN` kèm `requestId`, `requestCode`.

### Máy trạng thái

```
SUBMITTED ─tiếp nhận─► ACCEPTED ─phân công─► ASSIGNED ─bắt đầu─► DIAGNOSING ─┬─► IN_WARRANTY ─┬─► REPAIRING ─► COMPLETED ─► RETURNED
   │                                              ▲ (đổi KTV/lịch)             │                └─► REPLACING ─(kho xuất máy)─► COMPLETED
   ├─khách hủy─► CANCELLED                                                     └─► OUT_OF_WARRANTY ─báo giá─► QUOTED ─┬─ khách đồng ý ─► REPAIRING
   └─SALES từ chối (có lý do)─► REJECTED                                                                               └─ khách từ chối ─► CLOSED_UNREPAIRED
```

| Từ | Đến | Vai trò | Dữ liệu kèm |
| --- | --- | --- | --- |
| SUBMITTED | ACCEPTED, REJECTED | SALES, ADMIN | REJECTED: `note` 5–500 ký tự |
| SUBMITTED | CANCELLED | CUSTOMER (chủ yêu cầu) | — |
| ACCEPTED, ASSIGNED | ASSIGNED | SALES, ADMIN | `technicianId` (TECHNICIAN đang hoạt động), `appointmentDate` (≤ 6 tháng), `appointmentSlot` |
| ASSIGNED | DIAGNOSING | TECHNICIAN được giao | — |
| DIAGNOSING | IN_WARRANTY, OUT_OF_WARRANTY | TECHNICIAN | `diagnosis` 10–2000 ký tự; IN_WARRANTY bị chặn nếu `paidRepairAccepted` |
| IN_WARRANTY | REPAIRING, REPLACING | TECHNICIAN | REPLACING đặt `isReplacement` và báo kho |
| OUT_OF_WARRANTY | QUOTED | SALES, ADMIN | chỉ qua `/quote` |
| QUOTED | REPAIRING, CLOSED_UNREPAIRED | CUSTOMER | chỉ qua `/quote/respond` |
| REPAIRING | COMPLETED | TECHNICIAN | ghi `completedAt` |
| REPLACING | COMPLETED | WAREHOUSE | xuất kho đổi máy (bên dưới) |
| COMPLETED | RETURNED | SALES, ADMIN | ghi `returnedAt`; kết thúc |

Mọi chuyển khác → 409 `INVALID_TRANSITION`; đúng bảng nhưng sai vai trò → 403. Mọi lần chuyển cần `version` hiện tại (khóa lạc quan + `SELECT … FOR UPDATE`), lệch → 409 `VERSION_CONFLICT` kèm `currentVersion`. Mỗi lần chuyển ghi `repair_status_history` (từ, đến, người, vai trò, ghi chú, thời điểm), audit log `WARRANTY_REQUEST_<TRẠNG_THÁI>` (entity `warranty_request`) và thông báo trong web cho khách (trừ khi chính khách thao tác).

Phản hồi chi tiết có `actions`: `transitions` (các đích hợp lệ cho người xem, đã loại bước có endpoint riêng), `canQuote`, `canRespondQuote`, `canAddWorkLog` — giao diện chỉ hiện các nút này.

### Báo giá (ngoài bảo hành)

Phí ngoài bảo hành chỉ là **báo giá + xác nhận**, thu tiền mặt khi trả máy; không tích hợp VNPay. `lines` 1–10 dòng; `amount` là số nguyên hoặc chuỗi tối đa 2 chữ số thập phân (float bị từ chối); tổng cộng bằng số nguyên theo xu ở backend. Tham số lạ như `total` → 422.

### Đổi máy (WAR-06)

Khi kho chuyển `REPLACING → COMPLETED` trong một transaction:

1. Khóa hàng SKU của thiết bị; tồn < 1 → rollback, 409 `OUT_OF_STOCK`, yêu cầu **giữ nguyên `REPLACING`**, tồn không âm, SALES/ADMIN nhận thông báo + audit `WARRANTY_REPLACEMENT_OUT_OF_STOCK`.
2. Giảm tồn 1 và ghi `inventory_movements` (`movement_type = export`, `quantity_change = -1`, trước/sau, `performed_by`, `note = WARRANTY_REPLACEMENT: <mã yêu cầu>`, `reference_code = WAR-<mã yêu cầu>` duy nhất nên không xuất hai lần).
3. Máy lỗi được nhận lại (`defectiveReceivedAt`) và **không** cộng vào tồn bán được.
4. Phiếu cũ → `REPLACED`; tạo phiếu mới `generation + 1` (mã BH mới) **kế thừa nguyên `startsAt`/`expiresAt`**; serial của máy lỗi bị gỡ khỏi hồ sơ thiết bị (ghi trong audit).

## Mã lỗi (`errors.code`)

| HTTP | Mã | Ý nghĩa |
| --- | --- | --- |
| 400 | `IDEMPOTENCY_KEY_INVALID` | Thiếu/sai `Idempotency-Key`. |
| 409 | `REQUEST_ALREADY_OPEN` | Phiếu đã có yêu cầu đang mở (`requestId`, `requestCode`). |
| 409 | `INVALID_TRANSITION` | Chuyển trạng thái không có trong bảng, hoặc thao tác không còn hợp lệ. |
| 409 | `VERSION_CONFLICT` | `version` cũ (`currentVersion`). |
| 409 | `OUT_OF_STOCK` | Hết SKU để đổi máy. |
| 422 | `WARRANTY_EXPIRED` | Phiếu hết hạn, cần `acceptPaidRepair: true`. |
| 429 | — | Tra cứu quá nhiều (`retryAfterSeconds`). |

Các lỗi dữ liệu 422 trả `errors.<field>` theo từng trường (form giữ nguyên dữ liệu đã nhập). 401 chưa đăng nhập, 403 thiếu CSRF/quyền, 404 không tồn tại hoặc ngoài phạm vi xem.

## Kiểm thử

`node server/tests/run-warranty-mysql-tests.mjs` (cần Docker): dựng MySQL 8.4 riêng, áp migration + seed, chạy `warranty-rules.test.php` (quy tắc thuần), `warranty-mysql.test.php` (tạo phiếu idempotent, bảng chuyển trạng thái, phân quyền, version, báo giá, đổi máy và tồn kho) và `warranty-api-http.test.mjs` (router, CSRF, upload, vai trò qua HTTP thật). Client: `npm test` (`tests/warranty-ui.test.js`).
