# Task 3 — Giao diện checkout và đơn hàng

Phạm vi: CHK-01, ORD-01/02/03/04, SAL-01/02/03; lựa chọn phương thức PAY-01/PAY-02. **Cập nhật 04/11/2026:** checkout COD đã nối adapter MySQL; STT 14 có lịch sử/timeline, xử lý SALES và adapter mua lại theo giỏ/SKU hiện hành. Phí giao hàng checkout: miễn phí từ 500.000₫, dưới mức đó 30.000₫. Còn chờ migration 013 review/áp dụng, Tuấn Vũ nối thao tác ghi giỏ và auth production, Lan Chi xác nhận mapping SKU/tồn, Đinh Tùng cung cấp bridge hoàn thành đơn; vì vậy chưa nghiệm thu E2E/toàn task. Các mục 07/10–08/10 bên dưới là lịch sử.

## Chạy và xem

Từ `client/`: `npm ci`, `npm run dev`. Các route: `/`, `/products`, `/products/:id`, `/login`, `/internal/login`, `/orders`, `/orders/:orderId`, `/checkout`, `/sales/orders`. Root giữ trang chủ; `/login` dùng luồng OTP hiện tại. Task 3 dùng font Be Vietnam Pro, teal #0F5F73, hover #0B4E60, nền #F7F8FA, text #1F2937/#667085, border #E5E7EB. Tab là text có underline; card 8px, button 6px; trạng thái dùng màu semantic. Không bổ sung sửa chữa dù ảnh tham khảo có nút yêu cầu sửa chữa.

UI hỗ trợ lọc trạng thái, chi tiết/timeline, mua lại, kiểm tra form checkout, nhập mã ưu đãi, hủy có lý do trước giao hàng, tra cứu đơn nhân viên và chuyển trạng thái trên giao diện. Dữ liệu trang được khởi tạo để trình bày đầy đủ các trạng thái; thao tác hiện tại chưa được lưu vào hệ thống.

## Điều chỉnh trang đơn hàng — 07/10/2026

- `client/src/pages/customer/OrderWorkspace.jsx`: dùng `components/Header.jsx` và `Footer.jsx` chung với trang chủ/sản phẩm của Lan Chi. `/orders` chỉ chứa đơn và tab trạng thái; không còn khung tab Thanh toán/Nhân viên hay banner thử nghiệm. `/checkout` truy cập qua biểu tượng giỏ hàng; `/sales/orders` là màn nhân viên riêng, không liên kết trong menu khách.
- `routes/CustomerRoute.jsx` + `context/CustomerAuthContext.jsx`: chờ xác nhận phiên trước khi render đơn; chưa đăng nhập chuyển `/login` và giữ đường dẫn để quay lại sau OTP. Lỗi xác nhận phiên có nút thử lại và không hiển thị dữ liệu. Header hỗ trợ đăng xuất và menu điện thoại.
- `services/order-ui-data.js`: mỗi fixture có `customerId`; mock service kiểm tra chủ sở hữu trước đọc/hủy, trả 404 cho đơn người khác giống đơn không tồn tại. HTTP mode lấy principal/owner từ backend, không lọc theo userId client để thay bảo vệ API. Animation tab, điều hướng bàn phím và reduced motion được giữ lại.
- Đơn mẫu chỉ được khởi tạo ở chế độ development dùng OTP UI (`isDemoAuth()`). Tài khoản kiểm tra có đơn: `nguyen.minh@example.com`; email khác có danh sách rỗng. Phiên UI lưu trong `sessionStorage` của tab, hết hạn sau một giờ và không được dùng trong production. Không có tài khoản/mật khẩu thật được tạo bằng cơ chế này.
- Production kiểm tra cookie qua contract `GET /auth/customer/session`, đăng xuất qua `POST /auth/customer/logout`. Những API này **chưa được backend triển khai**. Production tải đơn qua HTTP service, hiển thị loading/error khi API chưa sẵn sàng; không lấy empty state hoặc dữ liệu mẫu để thay API lỗi. Route guard không thay thế việc backend kiểm tra chủ đơn và vai trò.
- Route guard nhân viên frontend vẫn cần nối staff session của Tuấn Vũ. Khung PHP hiện kiểm tra session server/role cho endpoint đơn nhân viên; không coi việc tách đường dẫn UI hoặc principal giả trong test là đã có đăng nhập production.

### Test tự động và kiểm tra thủ công

Chạy tại `client/`: `npm run test:orders`, `npm run build`. Bộ test `tests/customer-orders.test.js` dùng Node test và render React SSR, không thêm dependency. Đã chạy: **11/11 test pass**, build pass, `git diff --check` pass. Test bao gồm phiên thiếu/sai role/hết hạn, URL quay lại an toàn, OTP sai/đúng/dùng lại, logout, lọc chủ đơn, chi tiết của người khác, tách route và không nhận phiên preview trong production. Phiên production được kiểm tra bằng HTTP response giả trong test, không phải API thật.

Chạy giao diện: `npm run dev`. Các bước nghiệm thu trên trình duyệt:

1. Mở `/orders` khi chưa đăng nhập: phải chuyển `/login`, không hiện đơn. Thử mở thẳng `/orders/HC2026100002` cũng phải yêu cầu đăng nhập.
2. Đăng nhập bằng `nguyen.minh@example.com`, nhận OTP và nhập mã hiển thị trong **development**. Bấm `Xem đơn hàng`: quay lại đường dẫn đã mở, thay vì về trang đăng nhập.
3. Danh sách có 4 đơn: chờ xác nhận 1, đang chuẩn bị 0, đang giao 1, đã giao 1, đã hủy 1. Chuyển trạng thái bằng chuột/phím mũi tên; kiểm tra animation và empty state.
4. Xem đơn đang giao: có trạng thái, sản phẩm, địa chỉ và timeline; mở mã không tồn tại không được thấy thông tin đơn khác. Trang không có tab Thanh toán/Nhân viên hay nút Thanh toán cạnh tiêu đề.
5. Reload: phiên UI còn hiệu lực vẫn nhận đúng tài khoản. Đăng xuất, vào lại `/orders`: phải yêu cầu đăng nhập.
6. Đăng nhập email khác: danh sách rỗng; mở `/orders/HC2026100002` hiện không tìm thấy, không hiện thông tin Nguyễn Minh.
7. Trên màn hình 320/375px, mở menu điện thoại để vào Đơn hàng/Đăng xuất; tab trạng thái cuộn ngang, card không tràn màn hình. Biểu tượng giỏ hàng mở checkout độc lập.

Chưa kiểm chứng trực tiếp animation/mobile/click chuyển route trên trình duyệt: Browser trong phiên làm việc không có kết nối. Kết quả SSR không được coi là thay thế kiểm tra trực quan hoặc end-to-end.

> **Cập nhật tích hợp 16/10/2026 (Tuấn Vũ):** phiên khách/nhân viên giờ do auth MySQL cấp (`/auth/me`, `/auth/login`, `/auth/staff/login`, `/auth/logout`); các endpoint dự kiến `/auth/customer/session|logout` và OTP không còn dùng. `CustomerAuthContext` chỉ là adapter trên `AuthProvider`. Order mock trong Vite dev nhận user thật (ID số), nên fixture của `preview:nguyen.minh@example.com` không hiện cho tài khoản demo — đúng quy tắc chủ sở hữu. `/sales/orders` cho SALES và ADMIN, khớp role guard PHP.

## Thiết kế dữ liệu đề xuất — chưa phải migration áp dụng

| Bảng | Trường và ràng buộc chính |
| --- | --- |
| orders | id, code UNIQUE, customer_id FK users, order_status, payment_status, payment_method, recipient_name/phone/address snapshot, subtotal/discount/shipping/total DECIMAL, voucher_code snapshot, note, created_at, updated_at, version |
| order_items | id, order_id FK orders, sku_id FK SKU Task 2, product_name/sku_code/variant snapshot, unit_price DECIMAL, quantity > 0, discount DECIMAL, warranty_months snapshot; UNIQUE(order_id, sku_id) |
| payments | id, order_id, attempt_reference UNIQUE, provider, amount DECIMAL, status, provider_transaction_id UNIQUE nullable, created_at, verified_at; nhiều lần thử, một kết quả thu tiền hợp lệ cho đơn |
| order_status_history | id, order_id, from_status, to_status, actor_id, actor_role, reason, created_at; chỉ thêm, không sửa lịch sử |
| inventory_movements | Task 2 sở hữu: sku_id, delta, before/after, order_id, event_key UNIQUE, actor_id, reason, created_at |

Trạng thái đơn: pending → confirmed → preparing → shipping → delivered → completed. Hủy chỉ từ pending/confirmed/preparing. Trạng thái thanh toán độc lập: unpaid/pending/paid/failed/refunded. Cần bổ sung quy trình trả hàng/hoàn tiền mô phỏng RET-01/02 trong giai đoạn backend; không coi task UI này hoàn thành toàn bộ Task 3 nghiệp vụ.

## Quyết định trạng thái/API/tồn kho — 07/10/2026

Người dùng đã chốt **giảm tồn khả dụng một lần khi tạo đơn, VNPay giữ 15 phút**. Task 2 chưa xác nhận tích hợp/schema; không áp dụng kho thật trong task này. Quyết định được ghi trước code checkout backend. Contract chia sẻ qua Git tại [OpenAPI checkout/đơn hàng](../api/order-checkout.openapi.json); mapping và quy tắc tích hợp nằm ngay trong tài liệu này, không tạo Markdown mới.

`client/src/utils/order-state.js` kiểm tra chuỗi bước, role/owner, version, lý do hủy và thanh toán; mock service dùng helper này. Component không tự đổi đơn bằng setOrders. COD chỉ ghi paid ở shipping → delivered khi xác nhận thu đủ tiền; VNPay chưa paid không được xác nhận/giao; đơn đã trả tiền bị hủy cần hoàn tiền riêng, không tự đổi refunded. Đây là frontend + mock API development, không có mutation MySQL.

22 test UI + state trước service layer đã pass. Bộ kiểm chứng service/contract và PHP skeleton được bổ sung bên dưới; không thay thế test transaction/concurrency MySQL. Đã nối endpoint PHP ở mức skeleton; chưa triển khai migration hoặc job hết hạn.

Các contract cần nhóm review/tích hợp: users/address/cart/voucher từ Task 1; SKU/price/stock từ Task 2; cách áp dụng thời hạn VNPay 15 phút đã chốt; phí giao hàng; hoàn tiền mô phỏng khi hủy đơn đã paid; schema và quyền truy cập. Mua lại phải dựng giỏ từ giá/tồn hiện tại trên backend.

## Tiêu chí kiểm tra khi tích hợp

Kiểm tra desktop/mobile, form sai/rỗng, lọc không có kết quả, đường dẫn đơn không tồn tại, chuyển trạng thái và hủy có lý do. Nghiệp vụ tồn kho, thanh toán, phân quyền và lưu trữ dữ liệu sẽ được kiểm tra khi triển khai backend.

Kiểm chứng lần tích hợp: `npm run build` và `git diff --check` đã chạy thành công.

## Tuần 1 — mục 6: frontend service layer và API contract

Nguồn phân công: [IS207.R12 - Task, tab Công việc](https://docs.google.com/spreadsheets/d/1CHakHVjI-oRh2QNu7mhIRaRb-q2cQBn4KugjZ_9hjGc/edit?gid=2034618477#gid=2034618477), đọc ngày 07/10/2026. Mục 5 và 6 giao Tấn Vĩ; tiêu chí mục 6 là frontend dùng service layer, contract có HTTP status, role và ví dụ request/response. Không chỉnh tiến độ trên Sheet. Các dòng tuần 2–4 chưa có tên ở cột người phụ trách; mapping dưới đây dựa trên ownership tuần 1, không tự gán trạng thái hoàn thành cho thành viên.

### Source → trách nhiệm → đầu vào/đầu ra

| Source | Trách nhiệm, đầu vào → đầu ra |
| --- | --- |
| `client/src/services/api-client.js` | API base URL, credential cookie, timeout/AbortSignal, CSRF, envelope → data hoặc ApiError(status/code/fields). Không fallback mock khi HTTP lỗi. |
| `client/src/services/order-service.js` | Endpoint order/customer/sales/checkout và đầu vào cart/address; whitelist request field; DTO camelCase → model hiển thị. URL dùng database ID, mã đơn chỉ hiển thị. |
| `client/src/services/order-mock-service.js` | Mock bất đồng bộ development, phiên khách/actor nhân viên giả được cô lập tại service; owner/version/transition, phân trang, replay idempotency → snapshot. Không sửa DB, không mô phỏng callback VNPay hay tồn thật. |
| `client/src/context/OrderServiceContext.jsx` | Chọn mock khi DEV + auth preview + `VITE_ORDER_API_MODE != http`; production luôn HTTP, kể cả env cố chọn mock. Không chứa fixture trong App.jsx. |
| `client/src/hooks/use-order-api.js` | Query loading/error/data/retry, AbortSignal và bỏ response cũ; mutation khóa gửi lặp, giữ key/body khi kết quả chưa xác định. |
| `OrderHistory.jsx` / `SalesOrders.jsx` / `Checkout.jsx` | Render state và gọi service; không fetch trực tiếp, không nhận role/userId từ form để cấp quyền, không tự tính voucher/phí checkout. |
| `docs/api/order-checkout.openapi.json` | OpenAPI 3.0.3 v1.2.0: schema, endpoint, role, cookie/CSRF, HTTP status, request/response example và lỗi; ghi rõ runtime skeleton và các dependency chưa tích hợp. |

Ví dụ gọi service: `service.cancelOrder('101', { expectedVersion: 1, reason: 'Thay đổi nhu cầu' }, { idempotencyKey: crypto.randomUUID() })`. Kết quả resolve mới cập nhật UI; reject giữ dữ liệu cũ và hiện lỗi. Tạo đơn timeout phải dùng lại **cùng key và cùng payload**, không sinh đơn mới hoặc cho sửa payload khi chưa xác định kết quả.

### Endpoint, quyền và status

Tất cả response thành công dùng `{success:true,message,data}`; lỗi dùng `{success:false,message,errors:{code,fields}}`. ID string, tiền integer VND, thời gian ISO timezone, orderStatus/paymentStatus lowercase; paymentMethod COD/VNPAY. PHP mapper chuyển từ tên cột/trạng thái uppercase hiện có, không âm thầm đổi schema chung.

| Endpoint | Role / ownership | Thành công | Lỗi chính |
| --- | --- | --- | --- |
| GET `/orders` | CUSTOMER, session owner | 200 OrderPage | 401/403/422/503 |
| GET `/orders/{orderId}` | CUSTOMER chủ đơn | 200 OrderDTO + history | 401/403/404/503 |
| POST `/orders/{orderId}/cancel` | CUSTOMER chủ đơn | 200 OrderDTO | 401/403/404/409/422/503 |
| POST `/orders/{orderId}/reorder` | CUSTOMER chủ đơn | 200 Cart | 401/403/404/409/422/503 |
| POST `/orders/{orderId}/returns` | CUSTOMER chủ đơn; delivered/completed và paid | 201 ReturnRequest | 401/403/404/409/422/503 |
| GET `/sales/orders` | SALES / ADMIN | 200 SalesOrderPage | 401/403/422/503 |
| GET `/sales/orders/{orderId}` | SALES / ADMIN | 200 OrderDTO | 401/403/404/503 |
| PATCH `/sales/orders/{orderId}/status` | SALES / ADMIN | 200 OrderDTO | 401/403/404/409/422/503 |
| POST `/checkout/quote` | CUSTOMER; giỏ/địa chỉ thuộc session | 200 Quote | 401/403/404/409/422/503 |
| POST `/checkout/orders` | CUSTOMER; giỏ/địa chỉ thuộc session | 201 CreateOrderResult; replay cùng status/body | 401/403/404/409/422/503 |
| GET `/cart` | CUSTOMER, session owner; Tuấn Vũ | 200 Cart | 401/403/503 |
| GET `/addresses` | CUSTOMER, session owner; Tuấn Vũ | 200 AddressList | 401/403/503 |

Mỗi operation OpenAPI có ví dụ response; POST/PATCH có ví dụ request. GET dùng ví dụ query/path, không gửi request body. 400 MALFORMED_JSON cũng áp dụng khi parse JSON thất bại. 401 yêu cầu đăng nhập; 403 sai quyền/CSRF; 404 dữ liệu thiếu hoặc không thuộc khách; 409 stale version/state/stock/idempotency; 422 validation; 503 không sẵn sàng. HTTP 200 thiếu data/success không được xem là thành công. 5xx không hiển thị stack/SQL từ server.

Guardrail PHP bổ sung: 405 METHOD_NOT_ALLOWED kèm Allow; 413 REQUEST_BODY_TOO_LARGE (JSON tối đa 16 KiB); 415 UNSUPPORTED_MEDIA_TYPE nếu không dùng application/json; 500 INTERNAL_ERROR cho lỗi không dự kiến, không lộ exception. ID database theo schema hiện có là chuỗi số dương, không dùng mã HC trong URL HTTP thật. Idempotency-Key dài 16–128 ký tự thuộc A–Z/a–z/0–9/._:-; frontend dùng UUID. Đây là validation header, chưa phải cơ chế replay lưu MySQL.

Phân trang `page>=1`, `pageSize=1..50`; sort created_at DESC, id DESC. Filter trước phân trang; tab Đang chuẩn bị gửi `confirmed,preparing`, Đã giao gửi `delivered,completed`. Customer list không trả phone/address; endpoint sales có customerName/customerPhone. Tìm kiếm sales tối đa 100 ký tự, debounce 300ms.

### Quy tắc chuyển trạng thái và giữ/hoàn tồn đã ghi trước checkout backend

`pending → confirmed → preparing → shipping → delivered → completed`; không đi lùi/nhảy bước/same-state. Chỉ pending/confirmed/preparing được cancelled. CUSTOMER chỉ hủy đơn của mình; SALES/ADMIN chuyển trạng thái; WAREHOUSE không chuyển trạng thái bán hàng. Actor server lấy từ session, không từ request. Hủy cần lý do trim 1–500 ký tự; ghi from/to/actor/time/reason và tăng version một lần. Đơn đã giao dùng luồng trả hàng riêng.

VNPay phải paid do server xác minh mới được tiến luồng. COD unpaid trước giao; shipping → delivered bắt buộc codCollected=true và ghi paid cùng transaction. Hủy đơn paid giữ paid và refundRequired=true, không tự đánh dấu refunded. Tiền hoàn là ghi nhận mô phỏng ở task RET riêng.

Quyết định tồn: khi transaction tạo đơn commit, giảm tồn khả dụng đúng một lần theo SKU. Các bước xác nhận/chuẩn bị/giao/hoàn thành không giảm lại. inventoryState reserved/released/consumed; hủy trước giao chỉ hoàn reservation đang reserved, một lần. Movement reserve/release có khóa UNIQUE theo order+SKU+loại sự kiện, cùng transaction với order/history/voucher/idempotency. Trả hàng chỉ nhập lại số lượng được WAREHOUSE duyệt bán lại, không tự cộng toàn bộ.

VNPay `paymentExpiresAt = createdAt + 15 phút`, do server tạo, retry link không gia hạn. Job server xác minh/reconcile trước khi nhả kho; lỗi mạng chưa rõ kết quả không được mặc định chưa trả tiền. Không gọi mạng trong transaction mở. Lock order/payment, đọc lại trạng thái sau đối soát để xử lý cạnh tranh IPN. Callback thành công muộn sau cancel: giữ cancelled, ghi paid + refundRequired/reconciliationRequired, không hồi sinh/trừ kho lại; failed muộn không hạ paid. Callback/timeout/hủy đều idempotent. IPN/return/retry/worker là task VNPay tuần 3, chưa có trong service mock tuần 1.

Thứ tự khóa thống nhất: idempotency → order → payment → cart → address → voucher/usage → SKU; bỏ qua loại không dùng, nhiều bản ghi cùng loại khóa ID tăng dần. Không có luồng đảo SKU → voucher/order. Lỗi bất kỳ bước rollback toàn bộ; deadlock retry giới hạn cùng key.

### Mapping cần thành viên xác nhận/cung cấp

| Người / ownership | Yêu cầu mapping cụ thể | Đầu ra / tiêu chí nhận |
| --- | --- | --- |
| **Tuấn Vũ — auth/role** | Xác nhận cookie session, GET `/auth/customer/session`, POST logout; response frontend cần success/sessionEstablished/user(id,role,fullName). PHP skeleton đọc `$_SESSION['user']={id,role,fullName}`, `expiresAt` Unix seconds integer và `csrfToken`. Owner phải cấp dữ liệu này hoặc thống nhất adapter; client không được tự gửi principal. Cấp cookie đọc được `XSRF-TOKEN`, nhận header `X-CSRF-Token`; token khớp csrfToken session. Thống nhất staff session cho SALES/ADMIN, guard route/UI và envelope auth. | Chưa login 401, sai role 403; CSRF sai 403; session hết hạn không dùng fixture. Cookie phiên HttpOnly/SameSite/Secure phù hợp. CORS dùng đúng CLIENT_URL, không wildcard. Hiện chưa có endpoint login/session/logout PHP. |
| **Tuấn Vũ — địa chỉ/giỏ/voucher** | GET `/addresses` → data.items[{id,recipientName,phone,addressLine,isDefault}]; GET `/cart` → data{cartVersion,items[{skuId,skuCode,productName,variantName,unitPrice,quantity,warrantyMonths,imageUrl}]}. Chốt cartVersion khi add/update/delete, quyền địa chỉ, voucher usage/giới hạn/nhả slot khi hủy. | ID string; gộp SKU; cartVersion integer>=1; chỉ dữ liệu session owner; addressLine chuẩn hóa để snapshot. Giá/voucher tính lại tại quote/create, không nhận tổng tiền client. |
| **Lan Chi — catalog/SKU/tồn** | Xác nhận API skuId = product_variants.id, skuCode unique; DB giá DECIMAL → VND integer; active/soft-delete và giá giảm hiện hành. Xác nhận stock_quantity là tồn khả dụng; sở hữu migration inventory_movements, UNIQUE reference reserve/release, before/after/delta/actor/reason. | Review bằng văn bản quyết định trừ khi tạo đơn, VNPay 15 phút; transaction/conditional update hoặc row lock không âm/không oversell; số lượng hủy hoàn đúng một lần. Không dùng product ID thay SKU ID. |
| **Đinh Tùng — thiết bị/bảo trì/báo cáo** | Chốt input sự kiện completed: eventKey/orderId/orderItemId/customerId/skuId/quantity/deliveredAt/warranty snapshot; tạo device/care theo order item idempotent. Thống nhất nguồn và định nghĩa doanh thu, đơn hủy và refund mô phỏng. | Xử lý lặp không tạo device/care trùng, bảo vệ owner; không tự gán serial. Dashboard không cộng cancelled như doanh thu, khoản refund có nguồn audit. Đây là mapping đề xuất, chờ owner review. |
| **Lê Tấn Vĩ — backend order/payment** | Khung 9 route/controller/service và guardrail đã nối. Bước tiếp theo sau mapping: repository/model MySQL, migrations version/history/snapshot/payment references/idempotency; fees được team duyệt; worker VNPay/IPN và RET đúng tuần phân công. | Service tương lai kiểm tra owner/state/version từ DB, transaction rollback, last-SKU concurrency, callback/replay không ghi kho/payment lần hai. Skeleton đang trả 503, không đánh dấu checkout hoặc payment thật hoàn thành. |

Chưa ai khác xác nhận các mapping này trong phiên làm việc. Không thể đánh dấu mục 5 đã thống nhất với Lan Chi chỉ vì Vĩ đã chọn thời điểm trừ tồn. Mapping tồn là điều kiện trước backend checkout; không cần chờ để nghiệm thu prototype service layer tuần 1.

### Chạy và kiểm chứng phần service layer

Tại `client/`: `npm run test:orders`, `npm run build`. DEV mặc định dùng mock khi auth preview đang bật. Để kiểm tra HTTP integration, đặt `VITE_ORDER_API_MODE=http`, `VITE_AUTH_DEMO=false` và `VITE_API_URL=<base của team>` trong env Vite local, rồi restart. Không commit .env. Production luôn dùng HTTP và không tự chuyển mock khi endpoint lỗi.

Test service/contract: HTTP status/error envelope, credentials/CSRF, timeout/abort, DTO id/code/tiền, payload không có actor/role/tổng tiền, phân trang/lọc, owner/role, transition/replay và COD mock. Mock không giữ tồn thật, không áp quota voucher thật, không có timeout worker hoặc thiết bị tự sinh. Mock VNPay trả 409 PAYMENT_NOT_AVAILABLE trước tạo đơn, không trả thành công giả.

Kết quả frontend ngày 07/10/2026: **41/41 test pass** (14 UI/session/provider/SSR + 11 state + 16 service/contract), `npm run build` pass, `git diff --check` pass. Production bundle không chứa fixture `preview:sales` / `SS-RT38-382`. Chưa kiểm chứng click/mobile/animation trực tiếp vì Browser không có kết nối; không coi HTTP 200/SSR là E2E. Không có Markdown mới. Mutation key giữ trong vòng đời component; phục hồi attempt qua reload/đổi máy cần hoàn thiện cùng backend ở tuần checkout/payment.

Kịch bản trình duyệt cần chạy: login preview bằng nguyen.minh@example.com → orders/loading/list → filter → detail/timeline → cancel có reason → sales xác nhận/chuẩn bị/giao COD và thu tiền → customer reload; checkout chọn địa chỉ/mã HOMECARE → quote → COD → detail/order mới. Email khác không được xem đơn Nguyễn Minh. DEV reload reset đơn/giỏ mock trong bộ nhớ, không gọi là lưu DB. API mode tắt backend phải hiện error/retry, không hiện empty hoặc thành công từ fixture.

## Hoàn thiện PHP skeleton — 07/10/2026

Luồng: `server/index.php` → `utils/order-api.php` → route + auth/role/CSRF/validation → `OrderController`/`CheckoutController` → interface/service tương ứng. Đã nối 9 operation của Vĩ: checkout quote/create, customer list/detail/timeline/cancel/reorder, SALES list/detail/status. `/cart`, `/addresses`, auth và VNPay IPN chưa đăng ký trong router này vì thuộc dependency hoặc task sau; không dựng stub thành công cho phần của thành viên khác.

| Source | Phần thực sự hoạt động |
| --- | --- |
| `server/index.php`, `utils/order-api.php` | Dispatcher HTTP, CORS theo CLIENT_URL, OPTIONS, cookie phiên đọc server, 404/405/500; không trả generic success cho mọi URL như scaffold cũ. |
| `middleware/{auth,role,validation}-middleware.php` | Phiên bắt buộc có ID/role và hạn server; role cố định; CSRF khớp session; JSON object/UTF-8, size/media type, ID/version, reason, filter/pagination/search, idempotency header và whitelist field. |
| `routes/{order,checkout}-routes.php` | 9 path/method/role/action/schema khớp OpenAPI. |
| `controllers/{order,checkout}-controller.php` | Gọi service với principal server + input chuẩn hóa + key; response envelope 200/201 khi service thực sự trả data. Không SQL/tính giá/giữ tồn trong controller. |
| `services/{order,checkout}-service.php` | Interface tích hợp repository/transaction; implementation hiện trả 503 SERVICE_UNAVAILABLE. Không đọc/ghi DB hoặc trả OrderDTO giả. |
| `server/tests/order-api.test.php` | 20 test CLI router/controller/middleware/interface; service/principal giả chỉ nằm trong test, không bật bằng env/header/query và không chạy qua HTTP. |
| `server/tests/order-api-http.test.mjs` | 8 test HTTP qua index.php thật, tự mở/dừng PHP server trên loopback/port tạm, không seed DB/user. |

Auth/role guard skeleton không đồng nghĩa auth production đã xong. Owner/transition/version/idempotency transaction sẽ được service kiểm tra từ DB khi triển khai tiếp; test double minh họa contract không chứng minh quyền sở hữu DB đã được bảo vệ. Service mặc định từ chối trước khi có dữ liệu nên không lộ đơn hoặc thay đổi tồn. Không thay schema/migration, không connect/reset MySQL và không gọi VNPay trong lần này.

Lệnh từ gốc repo khi PHP CLI có trong PATH:

```powershell
php server/tests/order-api.test.php
node --test server/tests/order-api-http.test.mjs
php -S 127.0.0.1:8080 -t server server/index.php
```

Nếu PHP ngoài PATH, set `PHP_BIN` cho Node HTTP test và dùng đường dẫn php.exe khi chạy CLI. CORS cần CLIENT_URL trùng origin frontend; ví dụ http://localhost:5173 khác http://127.0.0.1:5173. Mặc định request `/orders` chưa có cookie phiên hợp lệ trả 401; principal hợp lệ + payload đúng tới service trả 503. Không thêm tài khoản/endpoint fixture để lấy response thành công.

Kết quả skeleton: **20/20 PHP test, 8/8 HTTP test pass**, lint 13 file PHP pass (12 runtime + 1 test). CLI dùng PHP 8.3 tạm ngoài repo, không thay PATH/cài XAMPP hay bật Docker/MySQL. Docker daemon trong máy chưa chạy; chưa test Apache/.htaccess thực tế. Test HTTP dùng built-in server, không thay thế kiểm thử triển khai Apache.

Trạng thái bảng công việc: **mục 6 tuần 1 đạt phạm vi frontend mock/service + PHP skeleton + response contract**. Mục 5 vẫn chờ Lan Chi xác nhận thống nhất SKU/tồn và team duyệt mapping dữ liệu; không tick toàn bộ nghiệp vụ Task 3. Không tự sửa tiến độ Sheet hoặc merge thay team.

## Tổng hợp từ lần đồng bộ code mới về

1. Fast-forward nhánh cá nhân `users/le-tan-vi` tới code tích hợp `198ce85` từ origin/main; giữ trang chủ/catalog/login của team, cài dependency bằng npm ci và build kiểm tra. Không tự merge lên main/develop.
2. Trang đơn của khách dùng Header/Footer storefront chung; bỏ tab Thanh toán/Nhân viên khỏi `/orders`, tách checkout và SALES. Bổ sung menu mobile/tài khoản/logout và giữ animation tab.
3. Route đơn/checkout chờ phiên, chưa login chuyển `/login` rồi quay lại URL an toàn; kiểm tra phiên production qua API, fixture chỉ development. Đơn fixture gắn chủ, email khác không xem được đơn Nguyễn Minh; lỗi API không được cho qua bằng phiên mẫu.
4. Thêm helper state transition dùng chung trong mock: chuỗi hợp lệ, role/owner/version, reason hủy, COD paid đúng lúc, VNPay chưa paid không tiến luồng, lịch sử đầy đủ và không giả hoàn tiền.
5. Ghi quyết định trừ tồn một lần khi tạo đơn/VNPay 15 phút, giữ/hoàn một lần và mapping Tuấn Vũ/Lan Chi/Đinh Tùng. Dọn 2 Markdown mới khỏi phần push theo yêu cầu, giữ README/AGENTS/docs gốc; bản phục hồi local trong .git. Contract/mapping được gộp vào tài liệu này và OpenAPI JSON.
6. Nối UI với service layer + mock bất đồng bộ; HTTP client dùng cookie/CSRF/error status, DTO id/code và tiền, pagination/search/debounce/abort; mutation khóa gửi lặp và giữ key khi chưa rõ kết quả. Checkout lấy giỏ/địa chỉ/quote từ service, không tự áp phí/voucher trong JSX.
7. Bổ sung OpenAPI v1.2.0 và PHP route/controller/service skeleton có guardrail; 41 test frontend + 20 test PHP + 8 test HTTP, build/lint/diff check. Chưa triển khai lưu đơn/giữ kho/payment thật; không merge hoặc deploy.

## Bàn giao review trên nhánh cá nhân — 07/10/2026

Theo yêu cầu người dùng, thay đổi được đóng gói thành commit contract/mapping, frontend/service/test và PHP skeleton/test để gửi lên `users/le-tan-vi`. Không push trực tiếp `main`; remote hiện chưa có `develop`, nên không tự chọn `main` làm đích PR hoặc tạo nhánh tích hợp thay nhóm. Push nhánh cá nhân không đồng nghĩa review/merge hoặc nghiệm thu nghiệp vụ đã hoàn tất.

- Mục 5: đã có UI, state transition, contract và quyết định tồn được ghi trước checkout backend. Chờ Lan Chi xác nhận SKU/tồn và giữ–hoàn kho; Tuấn Vũ xác nhận schema/contract giỏ, địa chỉ, voucher; team duyệt mapping/ERD chung để nghiệm thu tuần 1.
- Mục 6: đạt phạm vi frontend service/mock + loading/error/empty, OpenAPI và 9 PHP endpoint skeleton; chờ team review/nghiệm thu. Nối auth/cart/address/voucher/SKU và triển khai MySQL/VNPay là bước tích hợp tiếp theo, không phải điều kiện để biến skeleton tuần 1 thành checkout production. Runtime storage hiện trả 503, không báo tạo đơn thành công giả.
- Kiểm chứng trước bàn giao: 41 test frontend, 20 test PHP, 8 test HTTP pass; lint 13 file PHP, build và diff check pass. Giữ nguyên dữ liệu/tiến độ/kiểm tra của thành viên khác khi cập nhật hai ghi chú cho Vĩ trên Sheet.

## Review ngày 08/10/2026 — Tuần 2 Task 13 và 14

### Kết luận và phạm vi

Đã triển khai phần đơn hàng do Vĩ sở hữu và chuẩn bị transaction checkout có dependency interface, không còn chỉ là skeleton. **Chưa nghiệm thu toàn bộ Task 13/14 production end-to-end**: auth/giỏ/voucher/kho thật và bridge thiết bị/bảo trì còn thiếu. Không tự lấy phần đồng đội hoặc nhập dữ liệu giả vào môi trường production để che dependency thiếu.

Đầu phiên đồng bộ `origin`, nhánh `users/le-tan-vi` tại `3e80d12` đã up to date; các remote branch hiện có đã nằm trong lịch sử tích hợp. Không có remote develop. Tại thời điểm viết review ban đầu, thay đổi còn ở working tree, chưa commit/push/merge và người dùng dự định tự cập nhật Sheet. Các yêu cầu cập nhật Sheet và đóng gói Git được ủy quyền sau đó, ghi tại mục bàn giao bên dưới.

### Task 14 — Lịch sử đơn và xử lý cho SALES, deadline 19/10/2026

- Model MySQL đọc danh sách, chi tiết, snapshot sản phẩm/địa chỉ và timeline. Filter/owner áp trước phân trang; list khách không trả địa chỉ/phone; SALES/ADMIN được tra cứu, wildcard `%`/`_` được escape literal. List/detail có read snapshot REPEATABLE READ.
- Backend xác minh role và tài khoản ACTIVE từ DB; không lấy customerId/role từ client. Khách mở ID người khác nhận 404. Actor role được lưu tại thời điểm xử lý, không dùng role hiện tại để sửa lịch sử.
- Transaction chuyển trạng thái kiểm tra bước hợp lệ, expectedVersion, payment và reservation; tăng version và append history một lần. COD chỉ PAID ở shipping→delivered có codCollected=true, khoản payment đúng số tiền và được cập nhật cùng transaction. Header PAID không đủ: ledger phải có khoản thu hợp lệ.
- Idempotency lưu khóa actor+operation+key, hash payload và JSON response trong MySQL cùng transaction. Cùng key/payload replay cùng giá trị; đổi payload 409. Deadlock/lock timeout retry tối đa 3 lần với cùng key; hết lượt trả 503 REQUEST_RETRYABLE. Không gọi mạng trong callback transaction.
- Hủy: khóa đơn/payment, kiểm tra còn RESERVED, gọi adapter release cùng PDO/TX, rồi cập nhật status/version/history; không hoàn lại ở mỗi bước. Đơn UNTRACKED không được tự hoàn kho. Mua lại đọc SKU đang hoạt động, kiểm tra tổng số lượng so với tồn hiện tại, gộp vào giỏ hiện tại và trả giá hiện hành; không tái sử dụng giá snapshot hoặc giữ/trừ kho.
- Thêm nút/form yêu cầu trả hàng ở detail đã giao/hoàn thành và đã thanh toán; service whitelist reason/version, loading/error/retry giữ key. POST `/orders/{orderId}/returns` tạo một request REQUESTED/đơn, trả 201; có owner/version/idempotency. Không đổi trạng thái đơn/payment, không hoàn tiền hoặc tự cộng kho. Xét duyệt, hạn trả hàng, nhận hàng và hoàn tiền thuộc task RET riêng.
- `delivered→completed` cần adapter `OrderCompletionDependencies` của Đinh Tùng tạo device/care idempotent trong cùng transaction. Thiếu adapter trả 503, không âm thầm hoàn thành đơn thiếu thiết bị/bảo trì.

### Task 13 — Checkout COD và tạo đơn, deadline 17/10/2026

- Quote sử dụng dữ liệu server qua `CheckoutDependencies`; snapshot SKU gộp, địa chỉ, giá VND nguyên và tổng tiền được kiểm tra trước khi fingerprint. Fingerprint gắn actor, cartVersion, địa chỉ, phương thức, voucher, dòng hàng và totals; quote không phải reservation.
- Create dùng cùng PDO transaction cho key → khóa/revalidate dữ liệu → so fingerprint → insert order/items/payment/history → adapter giữ kho/voucher và xóa/tăng version giỏ → lưu response → commit. Lỗi bất kỳ bước rollback toàn bộ; replay kiểm tra trước khi đọc giỏ đã bị xóa.
- Lưu snapshot tên/SKU/variant/giá/số lượng/bảo hành/hình/địa chỉ; order ban đầu PENDING, COD UNPAID. Các bước xác nhận/chuẩn bị/giao không trừ tồn lại. Guard tiền chính xác và giới hạn DECIMAL(14,2) hiện có, không làm tròn tiền thập phân VND.
- Quyết định giảm tồn khi tạo đơn, VNPay giữ 15 phút đã được ghi ngày 07/10 **trước** code checkout ngày 08/10. VNPay tạo đơn/redirect/IPN/worker vẫn thuộc Tuần 3 #21, chưa thực hiện; create/quote implementation hiện chỉ COD, VNPay trả 409 PAYMENT_NOT_AVAILABLE.
- Adapter production chưa có: không bật tạo đơn/hủy/mua lại thật. Adapter SQL kiểm thử chỉ dùng database cô lập, fixture cartVersion và phí giao hàng test; không áp voucher thật, giá sale theo thời gian hoặc API giỏ thật. Đây là kiểm chứng phần transaction của Vĩ, không phải xác nhận hoàn thành module đồng đội.

### Source → luồng → dữ liệu → giới hạn

| Source | Trách nhiệm / đầu vào → đầu ra |
| --- | --- |
| `server/utils/order-domain.php` | Locked order + principal + expectedVersion/toStatus → quyết định hợp lệ hoặc 409/422; tiền VND nguyên, UTC và hash canonical. |
| `server/models/order-model.php` | SQL owner/filter/page và snapshot/history → OrderPage/OrderDTO; không tự nối catalog để đổi giá đã mua. Legacy sai tiền/lịch sử trả 503. |
| `server/models/payment-model.php` | Lock ledger, kiểm tra paid thực và thu COD → payment PAID chỉ khi service cho phép; không gọi provider. |
| `server/models/order-idempotency-model.php` | Actor/operation/key/payload + callback DB → replay hoặc transaction duy nhất, retry giới hạn. |
| `server/models/checkout-model.php` | Quote đáng tin + actor/input, trong TX đang mở → order/items/COD payment/history snapshot. |
| `server/services/{order,checkout}-service.php` | Điều phối quyền/state/version/quote/TX; SQL ở model. Adapter thiếu trả 503, không success giả. Completion bridge khai báo trong order service. |
| `server/services/checkout-dependencies.php` | Contract owner adapters: quote/lockForCreate/commitCheckout/release/reorder; cùng PDO, không commit riêng hoặc gọi API trong TX. |
| `server/db/migrations/008_order_runtime.sql` | Chạy sau baseline, một lần: version/inventory/refund flag, image/history audit, idempotency và return requests. Không thay cột tồn/giỏ/voucher của đồng đội. |
| `server/utils/order-api.php`, route/controller/validation | 10 operation, HTTP envelope/CSRF/role/input; opt-in storage MySQL; schema thiếu trả 503 ORDER_SCHEMA_NOT_READY. Health chỉ báo cấu hình, không xác nhận storage. |
| `client/src/services/order-service.js`, `order-mock-service.js`, `OrderHistory.jsx` | Return form → service → POST returns; validate response và quan hệ orderId, retry/error; mock chỉ development. Giữ storefront và animation hiện có. |
| `docs/api/order-checkout.openapi.json` | v1.3.0: endpoint/role/status/security/schema/example; cập nhật capability/gate, return request và lỗi. |
| `server/tests/order-mysql.test.php`, `order-test-dependencies.php`, `run-order-mysql-tests.mjs` | MySQL/PDO thật ở datadir mới, dữ liệu giả; fixture SQL adapter không import HTTP. Hai process độc lập cho các test cạnh tranh. |

Ví dụ API trả hàng:

```http
POST /orders/101/returns
Content-Type: application/json
X-CSRF-Token: <token của phiên>
Idempotency-Key: b5576303-2f2f-469a-b90c-5a7a99fb37d3

{"expectedVersion":5,"reason":"Sản phẩm bị hỏng khi nhận."}
```

Thành công 201: `{success:true,message,data:{id,orderId,status:"requested",reason,createdAt}}`. Chưa login 401; role/CSRF sai 403; không thuộc chủ 404; version/eligibility/duplicate/key conflict 409; input sai 422; schema/dependency thiếu 503. Không gửi refundAmount/customerId/role từ form.

### Review xung đột giữa các bước

| Cạnh tranh hoặc mâu thuẫn | Cách xử lý / bằng chứng |
| --- | --- |
| Hai khách đặt SKU cuối | Khóa SKU + conditional decrement cùng TX; test hai PHP/PDO process chỉ một order/reservation, tồn không âm. |
| Create lỗi sau khi đã ghi movement | Rollback order/items/payment/history/key/movement/cart/version/stock; test so sánh trước/sau tất cả bảng liên quan. |
| Giỏ/giá/địa chỉ thay đổi sau quote | Khóa và quote lại trong create; cartVersion/fingerprint mismatch 409, không lưu đơn dựa trên tổng tiền client. |
| Gửi lặp hoặc đổi payload cùng key | Khóa unique key; replay không ghi lại; đổi payload 409. JSON object key order không phải khác biệt dữ liệu. Test có replay đồng thời hai process. |
| Hai nhân viên dùng cùng expectedVersion | Khóa order + conditional version; chỉ một bước được ghi, người còn lại 409; test đồng thời. |
| Hủy cùng lúc chuẩn bị→đang giao | Cùng khóa order; chỉ một thao tác thắng. Test kiểm tra state/version/history và stock khớp, không vừa hoàn tồn vừa ship. |
| COD delivered nhưng payment lỗi | Payment và order/history cùng TX; amount sai rollback, không có delivered giả hoặc paid giả. |
| Trả hàng bị hiểu nhầm là hủy/hoàn tiền | Bảng lifecycle riêng; test request/replay không thay đổi order/version/payment/stock/history. |
| Hoàn thành nhưng chưa tạo thiết bị/bảo trì | Gate completion adapter, thiếu trả 503 và giữ delivered; test regression. |
| Legacy bị gán reservation/role mới bằng suy diễn | UNTRACKED không release; history thiếu actor role lỗi 503; test riêng, không backfill role hôm nay. |

Thứ tự khóa **bản ghi đã tồn tại**: key → order → payment → cart → address → voucher/usage → SKU; khóa nhiều SKU theo ID tăng dần, bỏ loại không dùng. Checkout chưa có order/payment nên khóa dependency trước rồi INSERT bản ghi mới, không quay lại khóa order cũ sau SKU. Owner phải kiểm tra thêm khóa product/price/FK và voucher usage trong adapter thật; không coi 4 test cạnh tranh là chứng minh mọi deadlock đã bị loại bỏ.

### Kiểm chứng thực tế ngày 08/10

- Frontend: **44/44** (`npm run test:orders`), gồm SSR/session/provider/state/service/contract và return eligibility/replay; build production pass.
- PHP router/controller/middleware: **21/21**; HTTP thật qua PHP built-in server: **8/8** (anonymous/role spoof/CORS/envelope/router, không phải login end-to-end).
- MySQL: **33/33** gồm 49 cặp state, snapshot/owner/payment/return/rollback/key/retry/runtime opt-in; thêm **4/4** tình huống hai process: last SKU, same-version, same-key, cancel-vs-shipping. Retry lỗi được fault-injection có rollback thật; không tuyên bố test đó tạo deadlock thật.
- PHP lint **16 file thay đổi/thêm** pass; `git diff --check` pass; Compose config validate với `.env.example` pass (không khởi chạy stack). Không có secret/dump thật, conflict marker hoặc Markdown mới trong thay đổi; production bundle không chứa fixture kiểm thử.
- Test DB dùng **MySQL 26.7.0**, PHP **8.3.35**, datadir/port/database riêng; instance test đã dừng. Không kết nối/reset DB đang có hoặc chạy migration lên database dùng chung. Compose dùng MySQL **8.4**: chưa chạy suite trên engine đó hoặc Apache/Docker.
- Browser skill được dùng để kiểm tra kết nối; hiện không có browser khả dụng. Chưa test click, mobile, animation hoặc production auth/checkout end-to-end; SSR/build không thay thế các bước đó.

Lệnh từ gốc repo:

```powershell
cd client
npm run test:orders
npm run build
cd ..
php server/tests/order-api.test.php
node --test server/tests/order-api-http.test.mjs
# Cung cấp đúng PHP_BIN, PHP_EXTENSION_DIR và MYSQLD_BIN trên máy Windows:
node server/tests/run-order-mysql-tests.mjs
```

Runner MySQL tự tạo datadir/DB test mới, không cần mật khẩu DB cá nhân; tài khoản root trống chỉ nằm trong instance test loopback. Không đưa test adapter vào runtime, không chạy script này với database dùng chung. Lệnh setup/migration thật phải theo `server/db/README.md`, có backup và review.

### Mapping còn chờ / thứ tự tích hợp đề nghị

1. **Tuấn Vũ:** login/customer/staff session + logout và CSRF; GET cart/addresses; cartVersion tăng khi add/update/delete; địa chỉ owner; voucher active/expiry/min/max/total/per-customer usage và release slot. Cấp adapter dùng cùng PDO, cùng TX và đúng lock order. Schema hiện chưa có cartVersion/per-customer usage; fixture test không giải quyết việc này.
2. **Lan Chi:** ký xác nhận stock_quantity là tồn khả dụng, SKU=id variant, giá sale hiện hành, active/soft-delete; adapter conditional reserve/release và movement reference UNIQUE theo order/item/event, before/after/actor/reason; cả checkout/cart mutation dùng cùng quy tắc khóa. Decision trừ khi tạo đơn/VNPay 15 phút vẫn cần owner review.
3. **Team/Vĩ:** chốt phí giao hàng thật và nguồn policy server; phí fixture 0/30.000₫ theo ngưỡng 500.000₫ chưa được phê duyệt trong phiên này. Review migration 008, timezone/lịch sử/reservation legacy và error/status contract trước bật MySQL.
4. **Đinh Tùng:** completion bridge cùng PDO/TX, idempotent orderItemId + quantity → thiết bị/bảo trì, không bắt buộc serial; cung cấp xử lý/retry và test tránh tạo trùng. Thiếu bridge chưa cho completed.
5. **Vĩ sau mapping:** nối các adapter đã review, kiểm thử tổng hợp auth → cart/voucher → COD → history → SALES → cancel/reorder/return, chạy lại MySQL 8.4/Apache + mobile. Sau đó mới nghiệm thu Task 13/14. VNPay #21 và xét duyệt/refund RET không tự đánh dấu đã làm.

### Hướng dẫn tự cập nhật Google Sheet

Sheet `Công việc`, gid `2034618477`, đọc ngày 08/10/2026: Task **13 ở hàng 17**, Task **14 ở hàng 18**; deadline D17=17/10, D18=19/10. C/F/G hai hàng đang trống và lần đọc không có CellData checkbox/dropdown. Không giả định G là checkbox đã có; không sửa task của người khác.

- Nếu team thống nhất Vĩ nhận hai task: ghi/chọn **Tấn Vĩ ở C17 và C18**.
- Ghi/chọn **Đang làm ở F17 và F18** (cột Tiến độ). Đây là ô trạng thái đang làm; không tick Hoàn thành.
- **G17/G18 (Kiểm tra)** để trống/chưa duyệt cho đến khi team review và integration thực tế pass. Không dùng kết quả unit/fixture để tick nghiệm thu toàn task.
- Dán hai ghi chú bên dưới vào **I17/I18 (Ghi chú)**. Không ghi đè H (Nhận xét của người review), E (Kiểm thử) hoặc deadline.

**I17 — Task 13:**

> 08/10: Đã triển khai transaction checkout COD, re-quote/fingerprint, snapshot đơn/dòng hàng/địa chỉ, payment UNPAID và idempotency; test SQL cô lập pass rollback và tranh SKU cuối. Chưa hoàn thành E2E: chờ Tuấn Vũ tích hợp auth/địa chỉ/giỏ/cartVersion/voucher; Lan Chi duyệt và nối SKU/giữ–hoàn kho; team chốt phí giao hàng và review migration. Chưa bật checkout production.

**I18 — Task 14:**

> 08/10: Đã có MySQL list/detail/timeline, owner/SALES role, state/version/audit/COD transaction và API/UI tạo yêu cầu trả hàng; test replay và hủy-vs-giao pass. Chờ auth khách/nhân viên Tuấn Vũ, adapter kho/giỏ Lan Chi–Tuấn Vũ cho hủy/mua lại, bridge thiết bị/bảo trì Đinh Tùng để hoàn thành đơn; sau đó test tích hợp MySQL 8.4/Apache/mobile và team review. Trả hàng mới tạo request, chưa xét duyệt/refund.

### Bàn giao trên nhánh cá nhân — 08/10/2026

Theo ủy quyền tiếp theo của người dùng, Sheet đã được cập nhật đúng C17/C18 = Tấn Vĩ, F17/F18 = Đang làm và I17/I18 = ghi chú còn chờ tích hợp. Đã đọc lại xác minh; giữ nguyên G/H, deadline, nội dung và định dạng của các hàng khác. Dropdown của bảng ProjectTasks được giữ nguyên, không đánh dấu Đã làm hoặc Đã check.

Người dùng yêu cầu đưa toàn bộ thay đổi hôm nay lên `users/le-tan-vi`. Đóng gói thành các commit backend/contract/SQL tests, frontend return request và tài liệu review/mapping. Chỉ push nhánh cá nhân bằng fast-forward; không force-push, merge hoặc deploy. Remote chưa có develop nên chưa tạo PR vào nhánh tích hợp; không tự chuyển đích PR sang main. Task 13/14 vẫn Đang làm, các dependency và giới hạn nghiệm thu bên trên không thay đổi sau khi push.

### Cập nhật STT 13 — 04/11/2026

- Backend runtime có `MysqlCheckoutDependencies`: re-quote từ DB; kiểm tra giỏ/version, địa chỉ thuộc CUSTOMER, SKU đang hoạt động, giá sale theo thời hạn, tồn, voucher/minimum/cap/global limit/per-customer limit; phí giao hàng tính ở server. COD tạo snapshot đơn/dòng hàng/địa chỉ, payment `UNPAID`, status `PENDING`, rồi giữ tồn, ghi movement, giữ lượt voucher, xóa mềm dòng giỏ và tăng version trong cùng transaction/idempotency.
- Hủy trước giao gọi cùng adapter: hoàn tồn đúng một lần và nhả lượt voucher trong transaction; history/status/order/payment đã khóa bởi `OrderService`. Mua lại vẫn tách ở STT 14; VNPay vẫn tách ở STT 21.
- `GET /cart` đọc giỏ chủ sở hữu; checkout gọi `GET /users/me/addresses` hiện có. UI checkout chỉ cho chọn COD; VNPay bị khóa để giao diện không gửi lựa chọn mà server chưa hỗ trợ.
- Migration `server/db/migrations/013_checkout_runtime.sql` thêm `carts.cart_version`, `vouchers.per_customer_limit` và ledger `voucher_redemptions`. Không tự chạy migration trên DB local/chung; cần backup, review và áp một lần sau baseline + `008_order_runtime.sql`.
- **Mapping cần thành viên khác xác nhận:** Tuấn Vũ cung cấp API add/update/remove giỏ sử dụng cùng dòng `carts`/`cart_items`, khóa cart trước khi sửa và tăng `cart_version` mỗi thay đổi; payload `GET /cart` giữ `{cartVersion,items:[{skuId,skuCode,productName,variantName,unitPrice,quantity,warrantyMonths,imageUrl}]}`. Địa chỉ dùng `GET /users/me/addresses`, dữ liệu thuộc session hiện có.
- **Mapping Lan Chi cần review:** `skuId = product_variants.id`; `stock_quantity` là lượng có thể bán; chỉ SKU/product active và chưa soft-delete được checkout; `price`/`sale_price` cùng `sale_starts_at`/`sale_ends_at` là nguồn giá; inventory movement cho phép `RESERVE`/`RELEASE` và reference duy nhất theo order item/event. Adapter dùng conditional decrement để không oversell.
- **Điều kiện nghiệm thu còn lại:** review migration/API contract bởi owners; apply migration trên DB dev đã chọn; nối UI sản phẩm với SKU ID thật và API ghi giỏ (hiện catalog trang chủ/list/detail còn dữ liệu tĩnh/CTA giỏ chưa nối); chạy kiểm thử trên DB cô lập và luồng trình duyệt đăng nhập → địa chỉ → giỏ → COD → đơn mới → hủy/hoàn kho. Chưa chạy test trong lượt cập nhật này và không thay đổi DB nào.

### Cập nhật STT 14 — 04/11/2026

- Khung lịch sử đơn khách và trang SALES đã có API service, trạng thái loading/error/empty, phân trang/lọc/tìm kiếm, chi tiết/timeline, role/ownership phía server, cập nhật trạng thái có expectedVersion và idempotency. Khách có thể yêu cầu hủy theo điều kiện; yêu cầu trả hàng chỉ tạo hồ sơ chờ xử lý, chưa duyệt/hoàn tiền.
- Hoàn thiện adapter MySQL cho `POST /orders/{orderId}/reorder`: trong transaction idempotent, khóa giỏ của chính khách, so `expectedCartVersion`, gộp số lượng theo SKU, xác minh SKU/sản phẩm còn bán và tổng số lượng không vượt tồn khả dụng, tăng cartVersion đúng một lần. Response đọc lại giỏ với giá hiện hành; thao tác mua lại không giữ/trừ tồn.
- Các lỗi mua lại được nêu trong OpenAPI: stale cart/version, cart/SKU không khả dụng, vượt giới hạn số lượng và đơn không còn dòng hàng. Không dùng dữ liệu khách gửi để xác định owner/role; eligibility chỉ cho đơn DELIVERED/COMPLETED/CANCELLED.
- **Chưa nghiệm thu production:** vẫn cần migration 013 được review/áp dụng để có `cart_version`; Tuấn Vũ nối các thao tác ghi giỏ theo cùng quy tắc khóa/version; Lan Chi xác nhận mapping SKU và `stock_quantity`; auth khách/nhân viên cần dùng session production. `delivered→completed` còn chờ bridge thiết bị/bảo trì idempotent của Đinh Tùng. Không tự đổi trạng thái completed khi bridge chưa sẵn sàng.
- Chưa chạy test tự động hoặc browser E2E trong lượt này; chưa kết nối/chỉnh database local, chưa commit/push. OpenAPI JSON parse và `git diff --check` cho các file task pass; không chạy được PHP lint vì PHP CLI chưa có trong PATH máy hiện tại.

### Cập nhật Task 29 — E2E checkout COD/VNPay — 04/11/2026

- Backend checkout dùng giá SKU, voucher và phí giao hàng đọc từ MySQL; server tính lại tổng tiền, kiểm tra lại quote/fingerprint trong transaction, khóa giỏ/địa chỉ/voucher/SKU, ghi snapshot đơn và dòng hàng, rồi giữ tồn/voucher đúng một lần. COD bắt đầu `UNPAID`; chỉ bước SALES `shipping → delivered` với `codCollected=true` mới ghi payment `PAID` cùng transaction.
- Checkout VNPay tạo URL Sandbox ở server, quy đổi VND × 100 và ký HMAC SHA-512; thời hạn thanh toán 15 phút. Public IPN kiểm chữ ký, merchant code, mã giao dịch và số tiền trước khi ghi payment. Trang quay về chỉ đọc trạng thái server theo chủ đơn. Callback lặp không ghi lại; chữ ký sai trả mã `97`, amount sai trả `04`, callback thành công lần đầu `00`, lặp `02`. Worker `server/scripts/expire-payments.php` hủy đơn pending và hoàn tồn/voucher một lần; thanh toán đến sau khi đã hủy được gắn `refund_required` để đối soát thủ công, không tự gọi hoàn tiền ngân hàng.
- Frontend checkout có chọn COD/VNPay, quote, voucher, phí, trạng thái loading/error/empty, chặn gửi lặp và thông báo lỗi tồn/quote; COD điều hướng tới timeline đơn, VNPay điều hướng Sandbox và trang return polling trạng thái đã xác minh. Route tra kết quả sở hữu payment code tách khỏi ID số của order; khách chưa đăng nhập bị trả 401 trước khi mở kết nối dữ liệu địa chỉ.
- Kiểm chứng ngày 04/11: `npm test` **66/66**, `npm run build` pass (có cảnh báo bundle JS > 500 kB), PHP order API **21/21**, HTTP router **9/9**, MySQL cô lập **36/36** và **5/5** race hai process (double checkout key, cạnh tranh SKU cuối, cùng version, cùng idempotency key, hủy-vs-giao). PHP lint các file backend thay đổi pass. DB tạm dùng MySQL 26.7, đã dừng và xóa đúng datadir riêng; không áp migration vào `homecare_local` và không dùng credential thật.
- **Chưa nghiệm thu E2E storefront:** danh sách/chi tiết sản phẩm hiện còn lấy dữ liệu tĩnh; nút thêm giỏ chưa ghi `cart_items`; backend cart hiện chỉ có `GET /cart`. Vì vậy chưa thể chạy browser từ SKU thật → giỏ → voucher → checkout → timeline/payment return. Checkout/order services đã nhận DTO thật, nhưng cần tích hợp các nguồn dữ liệu bên dưới.

#### Mapping cần phối hợp để khép kín luồng

1. **Lan Chi — catalog/SKU:** xác nhận API công khai trả `product_variants.id`, SKU đang bán, giá sale hiện hành, stock khả dụng, bảo hành và ảnh; thống nhất UI sản phẩm dùng đúng variant ID và không ánh xạ theo thứ tự/static ID. Migration 014/stock semantics cần được review trước khi dùng DB nhóm.
2. **Tuấn Vũ — cart/auth:** các API CUSTOMER thêm/sửa/xóa giỏ (`POST /cart/items`, `PATCH /cart/items/{variantId}`, `DELETE /cart/items/{variantId}`) đã được triển khai, gộp cùng SKU, khóa cart trước item, tăng `carts.version` đúng một lần mỗi thay đổi và dùng session/CSRF/idempotency hiện có; không nhận customer ID từ body.
3. **Vĩ + owners:** review rồi áp migrations 013/014 vào DB dev riêng; cấu hình credential VNPay Sandbox, public HTTPS IPN và lịch chạy expiry mỗi phút; chạy lại suite trên MySQL 8.4/Apache trước nghiệm thu môi trường Compose.

Task 29 đã nối catalog/SKU, thao tác giỏ hàng, checkout COD/VNPay và hoàn tất kiểm thử tự động + browser E2E trên môi trường cô lập; trạng thái tổng thể vẫn **Đang làm** cho tới khi Nhóm Trưởng review/merge PR và nghiệm thu 1 giao dịch VNPay Sandbox thật với khóa merchant và public HTTPS IPN.

### Hoàn tất triển khai Task 30 — đơn hàng, trả hàng và báo cáo — 04/11/2026

- FE: trang xử lý trả hàng theo role, có lọc trạng thái/mức độ, tìm mã đơn/khách hàng, phân trang, chi tiết đơn/sản phẩm, timeline, trạng thái loading/error/empty. SALES phân loại mức độ; ADMIN duyệt/từ chối; WAREHOUSE kiểm nhận theo checklist. Màn xếp dọc trên mobile, danh sách có cuộn riêng và form xếp dọc ở viewport nhỏ. Khách chọn nhóm vấn đề và gửi lý do trong lịch sử đơn; UI không báo đã hoàn tiền trước khi backend ghi nhận.
- Quy trình: CUSTOMER chỉ gửi yêu cầu cho đơn DELIVERED/COMPLETED đã PAID; SALES ghi mức độ và căn cứ. MINOR bị từ chối, MAJOR/CRITICAL mới vào hàng đợi ADMIN. ADMIN quyết định duyệt/từ chối. Chỉ WAREHOUSE mới xác nhận nhận hàng; đủ bốn mục checklist và ghi chú mới ghi hoàn toàn bộ `orders.total_amount` (gồm phí giao hàng) vào ledger mô phỏng, đổi payment/order payment sang `REFUNDED` và kết thúc yêu cầu. Các bước chạy transaction + idempotency; không hoàn tiền ngân hàng, không tự nhập lại tồn.
- API: `POST /orders/{orderId}/returns`, `GET /returns`, `GET /returns/{returnId}`, `POST /sales/returns/{returnId}/triage`, `POST /admin/returns/{returnId}/decision`, `POST /warehouse/returns/{returnId}/receive` và `GET /admin/reports/revenue.csv`. Quyền cố định CUSTOMER/SALES/ADMIN/WAREHOUSE, CSRF cho thao tác ghi, version/state/role được kiểm tra ở backend. Hợp đồng OpenAPI có request/response examples và mã HTTP/lỗi.
- CSV: SALE dương một lần tại mốc COMPLETED đã PAID; REFUND mô phỏng âm theo ngày ghi ledger; NET_TOTAL là chênh lệch trong khoảng ngày `Asia/Ho_Chi_Minh`. Route chỉ ADMIN. Dashboard tổng hợp vẫn chưa có endpoint; định nghĩa riêng còn chờ TV2/TV3.
- Migration `015_return_refund_reporting.sql` bổ sung phân loại, severity, người/thời điểm xử lý, checklist, lịch sử trả hàng và ledger refund. Ghi nhận ngày 04/11: migration chưa được áp vào `homecare_local`/DB chung. Kiểm tra chỉ đọc ngày 08/11 xác nhận đủ 18/18 dấu hiệu schema trên `homecare_local`; không chạy lại DDL. Trạng thái DB dev dùng chung vẫn cần nhóm xác nhận.
- Kiểm chứng 04/11: `npm test` 68/68; `npm run build` thành công (còn cảnh báo bundle JS >500 kB); PHP order API 21/21; HTTP router 9/9; MySQL biệt lập 46/46 và 5/5 race hai process. Đã kiểm tra syntax PHP; không dùng database chung. UI chưa được browser-test với migration/session thật vì migration 015 chưa được áp vào DB local.

### Rà soát và kiểm chứng STT 30 — 08/11/2026

- `npm test`: 71/71; `npm run build`: thành công (bundle JavaScript 586.69 kB, còn cảnh báo ngưỡng 500 kB). PHP Order API: 23/23; HTTP router: 9/9; MySQL biệt lập: 49 kiểm tra nghiệp vụ và 5/5 race đa tiến trình.
- Browser E2E trên local hoàn tất qua CUSTOMER → SALES → ADMIN → WAREHOUSE cho đơn `HC202611081559AE0C646F182B` (SKU `MG-018-01`, COD, 4.990.000₫): COD được ghi nhận đã thu khi giao; sau đó SALES phân loại báo cáo rò điện là CRITICAL, ADMIN duyệt và WAREHOUSE hoàn tất checklist, ghi nhận refund mô phỏng. Nội dung rò điện là báo cáo kiểm thử, không phải kết luận kiểm định thiết bị.
- Return detail xác nhận `Đã ghi nhận hoàn tiền`, payment `REFUNDED`, số tiền 4.990.000₫, actor WAREHOUSE và thời điểm 17:30:20 08/11/2026. Ghi chú warehouse xác nhận dữ liệu mô phỏng, chưa nhận/kiểm tra thiết bị vật lý. Không gọi ngân hàng, không restock. Nhật ký kho có một lần `RESERVE -1` cho đơn; không có lần giữ/trừ thứ hai khi chuyển trạng thái.
- ADMIN xuất CSV từ giao diện cho 02–08/11/2026; đọc tệp tải xuống xác nhận SALE +4.990.000₫ và REFUND -4.990.000₫ cho đơn trên, cùng NET_TOTAL 27.180.000₫. Hai SALE khác trong kỳ lần lượt là 13.190.000₫ và 13.990.000₫; số thuần khớp phép cộng giao dịch.
- Migration `015_return_refund_reporting.sql` có đủ 18/18 dấu hiệu trên `homecare_local`; không chạy lại DDL. DB dev dùng chung chưa được kiểm tra trong lượt này. Browser walkthrough đã thực hiện trên desktop; responsive rà bằng browser zoom, không thay thế kiểm thử thiết bị thật.
- Kết quả: quy trình STT 30 và kiểm thử local đã hoàn tất, không thấy lỗi/conflict trong walkthrough hoặc suites đã chạy. Trạng thái nghiệm thu của nhóm còn chờ review/xác nhận migration 015 trên DB dev dùng chung; các thao tác nhận hàng/hoàn tiền trong walkthrough chỉ là mô phỏng.

### Bổ sung STT 30 — 27/11/2026

- Sửa FIT-02: POST lưu checklist trả `history` ngay sau khi lưu, giống GET; replay cùng `requestKey` giữ response ban đầu kể cả sau khi có phiên bản mới. Cập nhật contract và assertion MySQL/HTTP liên quan.
- Trang trả hàng: chọn yêu cầu trên viewport dưới 701px cuộn đến chi tiết; lỗi 409 có nút tải lại danh sách và chi tiết. CSS được tách dòng, bỏ UTF-8 BOM.
- Kiểm chứng đã chạy: `npm.cmd test --prefix client` đạt 83/83, `node --test client/tests/week4-regression.test.js` đạt 3/3; `npm.cmd run build --prefix client` đạt (còn cảnh báo bundle >500 kB); `git diff --check` không báo lỗi whitespace và CSS không còn BOM.
- Chưa chạy được Browser E2E 1280×800/390×844, PHP lint, MySQL/HTTP: Docker Desktop engine trả HTTP 500 cho `_ping` rồi treo khi đọc trạng thái; host không có `php` trong PATH. Vì vậy chưa xác nhận trực tiếp FIT-02 → `/admin/reports`, nhánh MINOR bị từ chối, nhánh MAJOR/CRITICAL duyệt → nhận kho → refund và CSV SALE/REFUND/NET_TOTAL trên bản sửa này.
- Còn phụ thuộc nhóm: review/merge; xác nhận migration 015 và 021 trên DB dev chung/MySQL 8.4; ghép audit log/thông báo và trạng thái `owned_devices.status = 'RETURNED'` sau STT 18; TV2/TV3 chốt mẫu số `careCompletionRate`; kiểm tra chéo tiêu chí #5 và #9 tab Test. STT 30 vẫn Đang làm cho tới khi các mục này được xác nhận.
- Chạy lại 27/11/2026 sau khi khôi phục môi trường: Docker Desktop lỗi do ổ C hết chỗ; đã chuyển các bộ cài từ Downloads sang E và dọn **7.219 GB build cache không dùng**, giữ nguyên images đang chạy và volumes. Compose demo riêng lên được, migration baseline + 008–021 và seed 001/003–012 đều áp thành công trên `homecare_week4_demo`.
- Kết quả chạy lại: frontend **83/83**, build đạt (cảnh báo bundle >500 kB); PHP lint 2/2 file checklist; HTTP demo thực đạt (4 role, CSRF, FitCheck, TCO thiếu dữ liệu, chatbot, checklist save/replay, COD, thiết bị/bảo trì, dashboard và CSV); MySQL biệt lập đạt checkout/payment/refund/race và FIT-02 ownership/history/replay/concurrency, metrics/CSV parity; runner tự dọn datadir thử nghiệm và không chạm DB chung.
- Browser E2E 27/11 bằng Chrome headless trên demo riêng: viewport 390×844 chọn return request tự cuộn tới detail (scrollY 878); viewport 1280×800 danh sách render đủ 3 request, không tràn ngang, không có lỗi JS. Qua UI CUSTOMER tạo hai yêu cầu trên đơn demo (`HC2026110012` và `HC2026110010`); SALES phân loại MINOR → REJECTED và MAJOR → pending_manager; ADMIN duyệt MAJOR; WAREHOUSE đủ checklist/ghi chú → refund mô phỏng. Trang ADMIN Reports trả 200, `installationChecklistsCompleted=1`, `careCompletionRate=UNAVAILABLE`; CSV trả 200 có SALE, REFUND -18.980.000 VND cho `HC2026110010` và NET_TOTAL 279.440.000 VND trong kỳ 01/10–27/11. Không có lỗi JS trong lượt quan sát. Dữ liệu giao dịch tạo trên DB demo riêng.
- DB dev cấu hình trong `.env` được kiểm tra chỉ đọc 27/11: `homecare_local` có migration 015, thiếu 021. DB demo riêng đã áp đủ 021. Tài khoản `homecare_app` chỉ có SELECT/INSERT/UPDATE/DELETE; `mysqldump` cần `RELOAD/FLUSH_TABLES` nên không tạo được backup theo quyền hiện tại. Không áp DDL lên DB hiện hữu khi chưa có tài khoản migration-capable và backup thành công. Chưa có bằng chứng rằng đây là DB dev dùng chung của nhóm.
- Còn trước khi chỉ để Nhóm Trưởng review: STT18 có migration 022/023 và thay đổi notification/audit/owned_devices đang ở branch riêng chưa merge; không nhập nguyên branch vào STT30 vì phạm vi thay đổi rộng và khác base. Cần tích hợp nhánh STT18 theo workflow nhóm, xác nhận 021 (và 022/023 nếu tích hợp) trên DB dev dùng chung, rồi nhóm đối chiếu tiêu chí #5/#9 trong tab Test. `careCompletionRate` vẫn UNAVAILABLE theo xác nhận đang chờ TV2/TV3; không suy diễn công thức. Chưa tuyên bố nghiệm thu nhóm.

- Double-check chạy lại 27/11/2026 trên code hiện tại: `npm.cmd test --prefix client` **83/83**; `npm.cmd run build --prefix client` đạt (cảnh báo bundle >500 kB); `git diff --check` sạch; PHP lint 3 file liên quan đạt; `node scripts/test-week4-http.mjs` pass qua HTTP thật. `node server/tests/run-order-mysql-tests.mjs --docker` pass **49** order/payment checks, FIT-02, TCO, STT24, 40 chatbot/dashboard/wishlist checks và các race hai tiến trình; runner dùng DB/datadir biệt lập rồi tự dọn, không đổi DB chung.
- Browser kiểm tra lại bằng Chrome: 390×844 cuộn detail sau khi chọn return; 1280×800 không tràn ngang, không lỗi JS. Mô phỏng response HTTP 409 tại thao tác triage: nút “Tải lại yêu cầu” hiện ra, bấm nút gọi lại cả danh sách và detail rồi đóng cảnh báo; không lỗi JS.
- E2E FIT-02 qua giao diện CUSTOMER: chọn sản phẩm, đánh dấu đủ 4 mục, lưu hoàn tất; history có ngay 1 bản sau POST. ADMIN `/admin/reports` tăng `installationChecklistsCompleted` từ 2 lên 3. `careCompletionRate` vẫn hiển thị “—”/UNAVAILABLE do chưa có mẫu số được nhóm chốt.
- Browser luồng trả hàng đã chạy trên DB demo riêng: MINOR bị SALES từ chối; MAJOR được SALES chuyển ADMIN, ADMIN duyệt, WAREHOUSE hoàn tất checklist và ghi nhận refund mô phỏng. CSV xuất qua endpoint 200, có SALE và REFUND **-18.980.000₫**, NET_TOTAL **299.430.000₫** trong kỳ 01/10–27/11; tổng phản ánh thêm các đơn demo được tạo bởi HTTP smoke. Không gọi ngân hàng. Đây là dữ liệu demo, không phải DB dùng chung.
- Trạng thái giao việc: phần code STT30 đã sẵn sàng để Nhóm Trưởng review. Các xác nhận ngoài quyền code vẫn mở: kiểm tra migration 021 trên đúng DB dev chung (chưa xác nhận `homecare_local` có phải DB chung; tài khoản đang cấu hình thiếu quyền DDL/backup), tích hợp STT18 theo thứ tự nhóm, TV2/TV3 chốt công thức `careCompletionRate`, và kiểm tra chéo Test #5/#9. Vì vậy chưa đánh dấu nghiệm thu/merge.
- Đã cập nhật tab `Công việc`, dòng STT 30: Tiến độ `Đã làm`, Kiểm tra `Đang check`; Nhận xét chờ Nhóm Trưởng review; Ghi chú chứa kết quả chạy lại và các phụ thuộc còn mở. Trạng thái này xác nhận phần code/test của STT30, không thay cho nghiệm thu nhóm hoặc xác nhận DB dùng chung.
- Đóng gói phần code đã kiểm chứng thành commit `29fb39b` (`fix(stt30): close checklist and return workflow gaps`) trên branch `feature/stt30-return-checklist-fixes` và đã push branch để review. GitHub đưa link tạo PR: https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/pull/new/feature/stt30-return-checklist-fixes . Chưa merge; base/target cần theo quyết định của Nhóm Trưởng và workflow nhóm.

### Storefront purchase integration — 2026-11-06

- Public home, product list, and product detail now read active catalog records and use database product IDs and active variant IDs. Product detail lets the customer choose an active SKU and quantity, add it to the real cart, or add it and continue to checkout.
- `POST /cart/items` is CUSTOMER-only and uses the existing session, CSRF guard, idempotency table, cart row lock, SKU lock, current stock check, and optimistic `expectedCartVersion`. Re-adding the same SKU merges quantity and increments `cart_version` once. This operation does not reserve or decrement inventory; checkout remains responsible for the recorded inventory decision.
- Product comparison is opened with the catalog product ID. The existing comparison page only offers other products with the same database category ID.
- This closes the code mapping for live catalog → add SKU → checkout navigation. It does not mark Task 29 E2E complete: a signed-in browser run with real local SKU, stock, address, migrations, COD/VNPay and order timeline still needs verification/review.

### Cart recovery and removal — 2026-11-08

- `GET /cart` now returns inactive/deleted catalog SKUs as unavailable cart lines with their name/SKU for identification, zero purchase price and zero available quantity. Checkout keeps the line visible, blocks purchase through the server quote, and offers a remove action. Active rows continue to use current catalog price and stock.
- `DELETE /cart/items/{variantId}` is CUSTOMER-only, CSRF-protected and idempotent. It locks the authenticated customer's cart, checks `expectedCartVersion`, soft-deletes only the owned cart line, increments `cart_version` once, and does not mutate inventory. Replayed requests return the stored response; stale versions and missing lines return conflict/not-found.
- Updated `docs/api/order-checkout.openapi.json` and added API/MySQL regression coverage for endpoint mapping, replay, versioning, inactive SKU recovery and unchanged stock.
- Task 29 remains **Đang làm** until local browser E2E confirms COD creation, snapshots/timeline, unpaid→paid only after collected delivery, duplicate submit, inventory movement and cancellation behavior. VNPay Sandbox E2E remains pending its environment setup.

### Rà soát và kiểm chứng STT 29 — 27/11/2026

- **Các lỗi đã phát hiện và khắc phục:**
  - `server/services/mysql-checkout-dependencies.php`: chuẩn hóa `discount_type` không phân biệt hoa/thường để hỗ trợ đồng bộ voucher seed `PERCENT`/`FIXED` (`KHAITRUONG10`, `MAYGIAT5`, `GIAM500K`, `THANTHIET`) lẫn `percent`/`amount`, đồng thời bỏ `FOR UPDATE` không cần thiết trong nhánh quote chỉ đọc; `server/models/checkout-runtime-model.php` ghi đúng `payment_method` vào ghi chú movement `RESERVE`.
  - `server/scripts/expire-payments.php`: tự nạp an toàn biến từ `.env` gốc khi chạy CLI/cron độc lập, ưu tiên biến môi trường tiến trình và không trộn `DB_PASSWORD` từ `.env` vào target DB bên ngoài.
  - `client/src/pages/customer/Checkout.jsx` & `order-workspace.css`: tự xóa `appliedVoucher` khi xóa trống ô mã ưu đãi, nhấn Enter trong ô mã ưu đãi áp dụng mã thay vì submit đơn, hiển thị lỗi `VOUCHER_*` dạng inline kèm nút `Xóa mã`, gắn `.is-disabled` cho phương thức chưa sẵn sàng và sửa lỗi flex khiến cụm nút `-`/`+` (`.oc-cart-quantity`) bị ép hẹp trên `/checkout`.
  - `client/src/pages/customer/Cart.jsx`: thay ô `<input type="number">` bắn `PATCH` từng phím bằng nút `-`/`+` chuẩn theo tồn khả dụng và xử lý rõ SKU ngừng kinh doanh (`available: false`).
  - `client/src/services/order-service.js`, `VnpayReturnPage.jsx`, `PaymentResult.jsx` & `docs/api/order-checkout.openapi.json`: bổ sung trạng thái `refunded` cho `mapVnpayAttempt` / `/orders/payment-return`, chuẩn hóa polling có giới hạn (6 lần), cảnh báo `refundRequired` và thông báo hoàn tiền mô phỏng trên cả `/orders/payment-return` lẫn `/payment/result`.
- **Kiểm chứng tự động (môi trường MySQL 26.7.0 cô lập, không chạm `homecare_local`):**
  - `php -l` pass 5/5 file PHP thay đổi; PHP order API **23/23**, auth/profile **48/48**, db-setup **38/38**, HTTP router **9/9**.
  - MySQL cô lập (`node server/tests/run-order-mysql-tests.mjs`): order/checkout/voucher **51/51**, TCO/Care/Payment/Chatbot (40)/Week4 pass, các bài kiểm thử tranh chấp 2 tiến trình (last-SKU, same-version, identical-key, cancel-vs-shipping, duplicate checkout, care completion, simulated refund, checklist) pass, và worker `php server/scripts/expire-payments.php` chạy lặp 2 lần (`Expired orders: 1` → `Expired orders: 0`, hoàn tồn đúng 1 lần).
  - Frontend: `npm test` **86/86** pass, `npm run build` pass.
- **Kiểm chứng trình duyệt E2E cô lập (Desktop `1280×800` & Mobile `390×844`, `0` lỗi console/JS):**
  - Luồng SKU → `/cart` (`-`/`+`) → `/checkout` (`-`/`+`): xác nhận bậc phí giao hàng `< 500.000₫` (`30.000₫`) và `≥ 500.000₫` (`Miễn phí`), lỗi voucher dưới mức tối thiểu / hết hạn (`HETHAN`) / hết lượt (`HETLUOT`) + tự xóa lỗi, và voucher seed `KHAITRUONG10` giảm `−1.000.000₫` (`17.490.000₫` → `16.490.000₫`).
  - Đơn COD #49 (`500.000₫`): tạo `PENDING/UNPAID`, hủy trước giao → `CANCELLED`, hoàn tồn đúng 1 lần (`5`, gồm 1 `RESERVE -2` và 1 `RELEASE +2`).
  - Đơn COD #50 (`16.490.000₫`, `KHAITRUONG10`): SALES xác nhận → chuẩn bị → đang giao (vẫn `UNPAID`, nút `Đã giao` khóa khi chưa tick đã thu COD) → tick thu COD & `Đã giao` (`PAID`, 1 event `COD_COLLECTED`, trừ tồn đúng 1 lần còn `16`, `used_count` voucher tăng đúng 1) → `Hoàn thành` → mở `Bill khách hàng` khớp snapshot.
  - VNPay mô phỏng cục bộ (đơn #51 & #52): xác minh URL redirect ký HMAC SHA-512 tới `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html`, double-submit cùng `Idempotency-Key` không tạo đơn trùng; truy cập `/orders/payment-return?vnp_TxnRef=...&vnp_ResponseCode=00` và `/payment/result` **trước IPN** giữ nguyên trạng thái chờ (không tin query URL); gửi IPN chữ ký giả (`97`), sai số tiền (`04`), hợp lệ (`00`), lặp (`02`) → đơn #51 thanh toán đúng 1 lần và hiển thị `Thanh toán thành công`; đơn #52 hết hạn qua CLI `expire-payments.php` (`1` → `0`) hoàn tồn 1 lần rồi nhận IPN muộn (`00` → `02`) giữ `CANCELLED`, ghi `PAID` + cờ `refundRequired` hiển thị đúng trên cả hai route return.
  - Responsive mobile `390×844`: `/cart`, `/checkout`, `/orders/51`, `/orders/payment-return`, `/sales/orders` không tràn ngang (`scrollWidth <= innerWidth`), bảng nhân viên cuộn nội bộ trong `.oc-table-scroll`.
- **Phần còn lại để đánh dấu Hoàn thành STT 29:**
  1. Nhóm Trưởng review và merge nhánh `feature/checkout-vnpay-e2e-stt29`.
  2. Cấu hình `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET` Sandbox thật (từ Đinh Tùng) vào `.env` server.
  3. Đăng ký public HTTPS URL cho `/payments/vnpay/ipn` trên merchant portal VNPay Sandbox, chạy 1 giao dịch Sandbox thật (thành công, thất bại/hủy, callback lặp) và lưu bằng chứng cho tiêu chí nghiệm thu #4.
  4. Cấu hình lịch chạy mỗi phút cho `php server/scripts/expire-payments.php` trên môi trường triển khai (và chạy lại trên MySQL 8.4/Apache nếu nhóm nghiệm thu bằng Docker Compose).
