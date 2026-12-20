# Cho thuê thiết bị ngắn hạn (RENT-01..07)

Nguồn: `server/routes/rental-routes.php` → `controllers/rental-controller.php` → `services/rental-service.php` → `models/rental-model.php`. Migration `027_rental_system.sql`, seed demo `015_rentals_demo.sql` và `016_rentals_catalog.sql`.

## Quy tắc nghiệp vụ đã chốt

- **Kho thuê tách riêng** theo SKU (`rental_configs.rental_pool_quantity`, `rental_on_hand_quantity`). ADMIN chuyển máy giữa tồn bán và kho thuê, mỗi lần ghi `inventory_movements` (`RENTAL_POOL_IN` / `RENTAL_POOL_OUT`). Không thể thu hồi kho thuê khi còn đơn chưa đóng (409 `RENTAL_HAS_ACTIVE_ORDERS`); có tùy chọn `pauseOnly` để chỉ ngừng nhận đơn mới.
- **Số ngày** = `end_date - start_date + 1` (Asia/Ho_Chi_Minh). Phí thuê 1 máy: nếu có `monthlyPrice` và ≥30 ngày thì `floor(d/30)·monthly + (d%30)·daily`, ngược lại `d·daily`. Tổng = phí thuê × SL + cọc × SL + phí giao (theo `CHECKOUT_SHIPPING_VND`, miễn phí khi phí thuê ≥ `CHECKOUT_FREE_SHIPPING_MIN_VND`). Backend luôn tính lại, bỏ qua mọi giá client gửi; snapshot giá/cọc/phí trễ lưu vào đơn.
- **Lịch trống**: mỗi đơn chiếm `[start, end + 1 ngày đệm vệ sinh]`; đơn đang thuê quá hạn chiếm tới hôm nay. Trạng thái chiếm chỗ: `PENDING_PAYMENT, PENDING_CONFIRM, CONFIRMED_PENDING, CONFIRMED, DELIVERED, OVERDUE`. Tạo đơn khóa `rental_configs` + các đơn chiếm chỗ (`FOR UPDATE`) trong transaction → không đặt vượt khi 2 khách đặt cùng máy cuối.
- SL 1–2 máy/đơn; thanh toán COD hoặc VNPay Sandbox; bắt buộc `termsAccepted: true`; ghi cần `Idempotency-Key`.
- VNPay giữ chỗ 15 phút; quá hạn → `CANCELLED` và nhả chỗ (lazy sync mỗi request + `scripts/expire-payments.php`). IPN đến muộn → hủy + ghi hoàn tiền mô phỏng.
- Trễ hạn: `DELIVERED` qua `end_date` tự chuyển `OVERDUE`. Phí trễ = ngày trễ × phí/ngày × SL, tính khi thu hồi.
- Quyết toán: hoàn cọc = max(0, cọc − phí trễ − khấu trừ); phần vượt cọc ghi `amount_owed`, SALES xác nhận thu tiền mặt (`collect_debt`). Hoàn cọc là **mô phỏng** (`payment_events.DEPOSIT_REFUND_SIMULATED`), không gọi ngân hàng; gọi lại khi đã `CLOSED` trả kết quả cũ, không hoàn hai lần.
- `MAJOR_DAMAGE` loại máy khỏi kho thuê (`RENTAL_WRITE_OFF`).

## Trạng thái

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT: VNPay
    [*] --> PENDING_CONFIRM: COD
    PENDING_PAYMENT --> CONFIRMED_PENDING: IPN hợp lệ
    PENDING_PAYMENT --> CANCELLED: hết 15 phút / hủy
    PENDING_CONFIRM --> CONFIRMED: SALES confirm
    CONFIRMED_PENDING --> CONFIRMED: SALES confirm
    PENDING_CONFIRM --> CANCELLED: reject / cancel
    CONFIRMED_PENDING --> CANCELLED: reject / cancel (hoàn mô phỏng)
    CONFIRMED --> CANCELLED: cancel
    CONFIRMED --> DELIVERED: WAREHOUSE deliver (RENTAL_OUT, thu COD)
    DELIVERED --> OVERDUE: quá end_date
    DELIVERED --> RETURNED: WAREHOUSE return (RENTAL_RETURN)
    OVERDUE --> RETURNED
    RETURNED --> INSPECTED: WAREHOUSE inspection
    INSPECTED --> CLOSED: refund_deposit
```

Gia hạn (CUSTOMER, trạng thái `CONFIRMED`/`DELIVERED`): kiểm tra lịch trống khoảng mới, không vượt `max_days`; phí thêm ghi `rental_extensions` + payment `EXTENSION`.

## API

Envelope chung `{ success, message, data | errors: { code, fields } }`. Ghi cần cookie phiên + `X-CSRF-Token`.

| Method/path | Quyền | Ghi chú |
| --- | --- | --- |
| GET `/api/rentals/products` | Công khai | Lọc `category_id, brand_id (một hoặc nhiều ID cách nhau dấu phẩy), warranty_months (một hoặc nhiều mức tháng cách nhau dấu phẩy), product_id, keyword, min_daily_price, max_daily_price, sort, page, page_size`; trả `{ items, categories, facets: { brands, warranties, minDailyPrice, maxDailyPrice, itemCount }, rentableProductIds, pagination }` |
| GET `/api/rentals/availability?variant_id&start&end&qty` | Công khai | `{ availableUnits, canRent, rentalDays, pricing }` |
| POST `/api/rentals/quote` | CUSTOMER | Báo giá chính thức + `quoteFingerprint` |
| POST `/api/rentals` | CUSTOMER | `{ variantId, startDate, endDate, quantity, addressId, paymentMethod, termsAccepted, quoteFingerprint?, note? }`; `Idempotency-Key` bắt buộc; trả `{ rental, payment }` |
| GET `/api/rentals` | CUSTOMER (của mình) / SALES / WAREHOUSE / ADMIN | `status, schedule (today_delivery, today_return, overdue, pending_action, unpaid_debt), date, search, page` |
| GET `/api/rentals/{id}` | Chủ đơn / nhân viên | Chi tiết, history, payments, inspection, `allowedActions`; ID người khác → 404 |
| POST `/api/rentals/{id}/transitions` | Theo action | `{ action, version, reason?, handoverNote?, codCollected?, photos? }`; action: `confirm, reject, collect_debt` (SALES/ADMIN), `deliver, return` (WAREHOUSE; `deliver` đơn COD **bắt buộc** `codCollected: true`, thiếu hoặc `false` → 422 `COD_COLLECTION_REQUIRED`; chỉ được giao từ 1 ngày trước `startDate`, sớm hơn → 409 `DELIVERY_TOO_EARLY`), `refund_deposit` (SALES/WAREHOUSE/ADMIN), `cancel` (CUSTOMER/SALES/ADMIN) |
| POST `/api/rentals/{id}/inspection` | WAREHOUSE | `{ version, condition: OK|MINOR_DAMAGE|MAJOR_DAMAGE, damageFee, note, photos?, writeOffQuantity? }` (`OK` phải có `damageFee = 0`, `MINOR_DAMAGE` phải có `damageFee > 0`, sai → 422 `INVALID_DAMAGE_FEE`) |
| POST `/api/rentals/{id}/extend` | CUSTOMER | `{ version, newEndDate, paymentMethod }` |
| GET `/api/admin/rental-configs` | ADMIN | Danh sách SKU + cấu hình |
| GET/PUT `/api/admin/rental-configs/{variantId}` | ADMIN | `{ isEnabled, dailyPrice, monthlyPrice?, depositAmount, lateFeePerDay, minDays, maxDays, rentalPoolQuantity, pauseOnly? }` |

VNPay dùng chung `/payments/vnpay/ipn` và `/payments/vnpay/attempts/{code}` (trả thêm `targetType: "rental"`). Ảnh biên bản upload `type=rentals` (WAREHOUSE/ADMIN).

Lỗi chính: 404 `RENTAL_NOT_FOUND`, 409 `NOT_AVAILABLE`, `RENTAL_DISABLED`, `RENTAL_VERSION_CONFLICT`, `INVALID_RENTAL_TRANSITION`, `DELIVERY_TOO_EARLY`, `CANNOT_CANCEL_RENTAL`, `QUOTE_CHANGED`; 422 `INVALID_DATE_RANGE`, `OUT_OF_DURATION_BOUNDS`, `INVALID_QUANTITY`, `TERMS_REQUIRED`, `IDEMPOTENCY_KEY_REQUIRED`.

## Giao diện

| Route | Vai trò |
| --- | --- |
| `/rentals` | Danh sách thiết bị cho thuê (tiêu đề gọn "Cho thuê", bộ lọc ẩn `FilterPopover` theo loại, hãng, khoảng giá/ngày, bảo hành) |
| `/products` | Danh sách sản phẩm bán, gắn nhãn nhỏ "Cho thuê" cho sản phẩm có ít nhất 1 SKU đang cho thuê; dùng chung `FilterPopover` |
| `/products/:id[?variantId=…&tab=buy\|rent]` | Bộ chọn lớn **Mua** \| **Thuê** khi SKU đang chọn có cấu hình thuê (hoặc gợi ý chuyển sang SKU cho thuê của cùng sản phẩm) |
| `/rentals/checkout` | Chọn địa chỉ, COD/VNPay, đồng ý điều khoản |
| `/account/rentals[/:id]` (đường cũ `/customer/rentals[/:id]` vẫn mở được) | Đơn thuê, timeline, hủy, gia hạn, quyết toán cọc |
| `/sales/rentals` | Xác nhận/từ chối, lịch giao/thu hôm nay, hoàn cọc, thu nợ |
| `/warehouse/rentals` | Bàn giao, thu hồi, kiểm tra tình trạng |
| `/admin/rental-configs` | Bật/tắt thuê, giá, cọc, kho thuê |

## Kiểm thử

`node server/tests/run-order-mysql-tests.mjs --docker` chạy `server/tests/rental-mysql.test.php`: công thức giá, đệm 1 ngày, IPN sai chữ ký/số tiền/lặp, hết hạn 15 phút, gia hạn trùng lịch, OVERDUE + phí trễ, khấu trừ vượt cọc, write-off, chuyển kho, RBAC, và race 2 tiến trình đặt máy cuối. Frontend: `client/tests/rental-service.test.js`.

Giới hạn: hoàn cọc/hoàn tiền chỉ mô phỏng; chưa có hợp đồng PDF; gia hạn bằng VNPay cần merchant Sandbox thật để kiểm thử end-to-end.
