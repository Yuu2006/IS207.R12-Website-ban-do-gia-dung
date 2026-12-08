# Voucher quản trị — ADM-PRO-01

Nguồn: `server/routes/voucher-routes.php` → `controllers/voucher-controller.php` → `services/voucher-service.php` → `models/voucher-model.php`; giao diện `client/src/pages/admin/VoucherAdminPage.jsx`, service `client/src/services/voucher-service.js`.

Chỉ ADMIN (chưa đăng nhập 401, role khác 403); thao tác ghi cần `X-CSRF-Token`. Khách áp mã qua Order API (`/checkout/quote`, `/checkout/orders`), nơi backend kiểm lại thời hạn, đơn tối thiểu, mức trần, tổng lượt và lượt mỗi khách trong transaction.

| Method | Path | Mô tả |
| --- | --- | --- |
| GET | `/api/admin/vouchers` | Mọi voucher chưa xóa, mới nhất trước |
| GET | `/api/admin/vouchers/usages` | 20 lượt dùng gần nhất (mã, đơn, khách, số tiền giảm snapshot, đã nhả lượt hay chưa) |
| POST | `/api/admin/vouchers` | Tạo voucher → 201 |
| PATCH | `/api/admin/vouchers/{id}` | Sửa điều kiện / bật tắt → 200 |

## Body (POST/PATCH)

```json
{ "code": "NOEL2026", "discountType": "PERCENT", "discountValue": "15", "maxDiscount": "1500000", "minOrderAmount": "0",
  "usageLimit": 100, "perCustomerLimit": null, "startsOn": "2026-12-08", "endsOn": "2026-12-31", "isActive": true }
```

- `code`: 3–50 ký tự `A-Z 0-9 _ -`, tự chuyển chữ hoa; **không đổi sau khi tạo** (PATCH gửi `code` → 422). Trùng mã → 409.
- `discountType`: `PERCENT` (`discountValue` nguyên 1–100, `maxDiscount` tùy chọn) hoặc `FIXED` (`discountValue` > 0; `maxDiscount` bị bỏ).
- Tiền là chuỗi/số nguyên DECIMAL tối đa 2 số lẻ; số thực JSON (`1.5`) bị từ chối để tránh float.
- `usageLimit`, `perCustomerLimit`: số nguyên ≥ 1 hoặc `null` (không giới hạn); lượt mỗi khách ≤ tổng lượt. Khi sửa, tổng lượt không được thấp hơn `usedCount` (422); nếu đơn mới giữ lượt chen vào giữa lúc lưu → 409.
- `startsOn`/`endsOn`: ngày theo giờ Việt Nam, lưu UTC từ 00:00:00 đến 23:59:59 cùng ngày; `endsOn` ≥ `startsOn`.
- Trường lạ (ví dụ `usedCount`) → 422. Không có xóa: tắt `isActive` để ngừng nhận mã và giữ lịch sử đơn.

## Response

`data` của list là `{ items: [...] }`; tạo/sửa trả một voucher:

```json
{ "id": 9, "code": "NOEL2026", "discountType": "PERCENT", "discountValue": "15.00", "minOrderAmount": "0.00", "maxDiscount": "1500000.00",
  "usageLimit": 100, "perCustomerLimit": null, "usedCount": 0, "isActive": true, "status": "RUNNING",
  "startsOn": "2026-12-08", "endsOn": "2026-12-31", "startsAt": "2026-12-07T17:00:00Z", "endsAt": "2026-12-31T16:59:59Z" }
```

`status`: `INACTIVE` (tắt) > `ENDED` (hết hạn hoặc hết lượt) > `UPCOMING` > `RUNNING`. Mỗi lần tạo/sửa ghi audit `VOUCHER_CREATED` / `VOUCHER_UPDATED` (entity `voucher`).

## Kiểm thử

`node scripts/voucher-admin-api.test.mjs` (API thật, DB đã seed 001 + 007): quyền 401/403, CSRF, validate, mã trùng, không đổi mã, tổng lượt < đã dùng, trạng thái seed, audit.
