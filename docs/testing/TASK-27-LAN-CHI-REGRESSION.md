# Task 27 — Hồi quy catalog, kho và FitCheck (Lan Chi)

Phạm vi theo bảng phân công IS207.R12, STT 27:

- FE: responsive trang sản phẩm/kho; lọc không có kết quả; đổi giá/biến thể; sản phẩm thiếu thông số.
- BE: SKU inactive; tìm kiếm/phân trang; chặn tồn âm; movement lặp/đồng thời; upload file không hợp lệ; ba kết quả FitCheck.
- Nghiệm thu: tồn nhất quán, không âm; log kho đầy đủ; FitCheck giải thích cả khi thiếu input.

## Thay đổi bổ sung trong đợt hồi quy

1. `LiveCatalogProductPage.jsx`
   - Tách `selectProductVariant` để đảm bảo SKU được chọn là nguồn duy nhất cho giá, tồn và giới hạn số lượng; SKU không còn trong danh sách trả về sẽ fallback về SKU đầu tiên đang được API trả.
   - Luôn hiển thị khu vực Thông số sản phẩm. Khi không có thông số, hiển thị trạng thái `Chưa có thông số kỹ thuật được cập nhật` thay vì ẩn hoàn toàn khu vực.
   - Giá trị thông số null/rỗng hiển thị `Chưa cập nhật`, không chuyển thành 0 hoặc chữ `null`.
2. `RoomFitPanel.jsx`
   - Hiển thị trạng thái rõ ràng khi khách chưa có hồ sơ phòng hoặc chưa có sản phẩm đang bán.
   - Giá trị đo thiếu (null/undefined/rỗng) hiển thị `Chưa có`; không gọi `toLocaleString` trên giá trị null.
   - Export `FitResult` để kiểm thử giao diện cho FIT / NEEDS_CHECK / NOT_FIT.
3. `admin-template.css`
   - Bảng kho có vùng cuộn ngang được giới hạn trong component trên viewport hẹp; không ép toàn trang tràn ngang.
4. Kiểm thử
   - Bổ sung API regression cho SKU inactive và tìm kiếm catalog phân trang, đồng thời xác nhận variant_count/min_price/total_stock chỉ tính SKU đang bán.
   - Bổ sung frontend regression cho đổi SKU/giá/tồn, thông số thiếu, ba kết quả FitCheck, trạng thái rỗng và các breakpoint responsive.

## Bộ kiểm thử hiện có liên quan

| Hạng mục | Kiểm thử |
|---|---|
| SKU inactive và storefront | `scripts/catalog-inventory-api.test.mjs` — test mới `SKU inactive bị loại khỏi storefront...` |
| Search/pagination | Cùng test mới, kiểm tra hai trang và tổng số kết quả |
| Tồn âm / movement lặp / đồng thời | `scripts/catalog-inventory-api.test.mjs` — các test movement và hai lần xuất đồng thời |
| Upload file giả mạo | `scripts/catalog-inventory-api.test.mjs` — PNG hợp lệ pass, nội dung PHP giả PNG bị từ chối |
| FitCheck 3 kết quả | `scripts/room-fit-api.test.mjs` và `server/tests/room-fit-evaluate.test.php` |
| FE catalog/kho/FitCheck | `client/tests/task27-regression.test.js` |

## Cách chạy kiểm thử

Chạy tại thư mục gốc repository:

```bash
node --test client/tests/task27-regression.test.js
node --test scripts/catalog-inventory-api.test.mjs
node scripts/room-fit-api.test.mjs
php server/tests/room-fit-evaluate.test.php
npm.cmd test --prefix client
npm.cmd run build --prefix client
```

Hai script API cần PHP API đang chạy tại `http://127.0.0.1:8080` và MySQL test database đã migrate/seed theo hướng dẫn dự án. Không chạy trên database hoặc tài khoản production.

## Kết quả xác minh trong phiên làm việc này

- PASS: `php server/tests/room-fit-evaluate.test.php` (`room-fit evaluate: OK`).
- PASS: `php -l` cho toàn bộ file PHP trong `server/`.
- PASS: `node --check` cho script API và frontend test mới.
- NOT RUN: frontend test/build; `npm ci --prefix client` bị timeout và Vite chưa được cài trong môi trường kiểm tra.
- NOT RUN: API + MySQL integration tests; không có Docker engine/MySQL test server trong môi trường kiểm tra hiện tại.

Không đánh dấu toàn bộ Task 27 là nghiệm thu hoàn tất cho đến khi chạy các kiểm thử NOT RUN trên máy dự án với DB test riêng và thực hiện kiểm tra trực quan desktop/mobile.
