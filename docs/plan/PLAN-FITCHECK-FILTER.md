# Hồ sơ FitCheck và lọc sản phẩm: kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (hoặc subagent-driven-development). Đánh dấu `- [ ]` khi xong từng bước.

**Goal:** Khách lưu hồ sơ FitCheck ngay ở trang hồ sơ cá nhân, rồi lọc trang sản phẩm theo hồ sơ đó.

**Architecture:** Dùng lại bảng `room_profiles`, API `/api/room-profiles` và `RoomFitService::evaluate()`; không tạo bảng hay migration mới. Lọc chạy ở server (vì có phân trang) bằng tham số `room_profile_id` của `/api/products/search`, nên kết quả lọc luôn khớp với FitCheck và quy tắc admin cấu hình.

**Tech Stack:** React 19 + Vite, PHP thuần + PDO, MySQL 8.4 (Docker Compose).

**Spec:** phần "Thiết kế" bên dưới.

## Thiết kế

**Đã có:** bảng và API hồ sơ phòng, bộ chấm FitCheck, quy tắc admin, trang `/customer/decision-tools`.

**Còn thiếu:** form hồ sơ ở trang cá nhân, bộ lọc ở trang sản phẩm, kích thước sản phẩm (tủ lạnh 20/40, máy giặt 20/39, máy lạnh và các loại khác chưa có).

**Cách lọc đã cân nhắc**

| Cách | Đổi lại | Chọn |
|---|---|---|
| Chấm bằng `evaluate()` trong PHP rồi phân trang theo danh sách ID | Duyệt mọi sản phẩm ứng viên mỗi lần lọc (~900 là ổn) | **Chọn** |
| Viết điều kiện SQL so kích thước | Nhanh hơn nhưng lặp lại quy tắc, dễ lệch với FitCheck | Không |
| Lọc ở trình duyệt | Sai phân trang và tổng số | Không |

**Quy tắc lọc:** giữ sản phẩm khi kết quả FitCheck khác `NOT_FIT` **và** có ít nhất một tiêu chí `BLOCK` đạt `PASS` dùng thông số sản phẩm. Sản phẩm thiếu thông số bị loại. Bộ lọc không ghi `decision_events`.

**Mặc định đã chọn (đổi nếu cần)**

- "Chiều dài" = chiều sâu (`depth_mm`).
- Form hồ sơ **chuyển** sang `/account/profile`; trang "Không gian & thiết bị" chỉ còn phần kiểm tra và link sang đó.
- Thêm kích thước cho: tủ lạnh, máy giặt, máy lạnh, máy sấy quần áo, tủ mát, tủ đông, máy rửa chén, lò vi sóng, lò nướng, tivi.
- Máy lạnh vẫn lọc theo diện tích phòng (quy tắc sẵn có). Kích thước dàn lạnh chỉ để hiển thị, không thêm quy tắc, vì sẽ biến kết quả "Phù hợp" hiện tại thành "Cần kiểm tra thêm".
- Kích thước là **số mô phỏng theo cỡ sản phẩm**, không phải thông số của hãng.

**Không làm:** khối kiểm tra trên trang chi tiết, nhập nhanh cho khách vãng lai, nhãn "Phù hợp" trên thẻ sản phẩm.

**Đổi sau khi duyệt (21/12):** hồ sơ FitCheck là tab tài khoản riêng `/account/fitcheck` (`client/src/pages/customer/FitProfilesPage.jsx`), không còn nằm trong trang hồ sơ cá nhân như Task 3 mô tả.

## Global Constraints

- Đơn vị mm, số nguyên dương; `null` là chưa biết. Không dùng `eval`.
- Hồ sơ chỉ CUSTOMER chủ sở hữu dùng được; hồ sơ của người khác trả 404.
- Seed chỉ **bổ sung giá trị còn thiếu**, không ghi đè; chạy lại được. Không DROP/TRUNCATE; backup trước khi ghi vào DB đang dùng.
- Nhánh `feature/fitcheck-filter`. Working tree đang có thay đổi đơn hàng chưa commit: chỉ `git add` theo đường dẫn file FitCheck. `server/db/README.md` đang bị sửa dở: chỉ thêm dòng, không tự commit file này.
- Không thêm thư viện.

## Review Focus

1. Hồ sơ chưa nhập kích thước nào: danh sách không được trống trơn mà không giải thích (Task 4).
2. Hồ sơ bị xóa ở tab khác khi đang lọc: báo lỗi và bỏ lọc được (Task 4).
3. Đăng xuất hoặc đổi tài khoản khi đang lọc: bộ lọc tự bỏ (Task 4).
4. Sản phẩm thiếu thông số không được lọt vào kết quả (Task 2).
5. Admin đã sửa kích thước, chạy lại seed không được ghi đè (Task 1).

---

### Task 1: Kích thước sản phẩm và quy tắc (seed)

**Files:** Create `server/db/seeds/019_product_dimensions.sql`; Modify `server/db/setup.php` (thêm `019_product_dimensions` cuối `setupSeeds()`), `server/db/README.md`.

**Produces:** thuộc tính `width_mm` / `depth_mm` / `height_mm` (máy lạnh dùng `indoor_width_mm` cho chiều rộng) và quy tắc `fit_width` / `fit_depth` / `fit_height`.

Cỡ lấy từ tên sản phẩm bằng `REGEXP_SUBSTR` (số trước `L`, `kg`, `BTU`, `inch`, `bộ`). Cộng `MOD(p.id,3)*10` mm cho khác nhau. Tên không có cỡ thì bỏ qua. `is_required = 0` cho thuộc tính mới. Dùng `INSERT IGNORE`.

| Loại | Cỡ → Rộng × Sâu × Cao (mm) |
|---|---|
| Tủ lạnh | <200L 550×580×1300 · 200–299 600×650×1600 · 300–399 680×700×1720 · 400–499 750×720×1780 · ≥500 900×750×1790 |
| Máy giặt | ≤8kg 540×540×920 · 8.5–9.5 595×600×850 · 10–11 600×650×1000 · ≥12 650×700×1050 |
| Máy lạnh (dàn lạnh) | ≤10000 BTU 800×220×290 · ≤13000 850×230×295 · ≤19000 990×250×320 · lớn hơn 1100×260×330 |
| Tivi | rộng = inch×22+15, sâu 80, cao = inch×13+30 |
| Máy sấy | 600×600×850 |
| Tủ mát | ≤200L 500×550×1300 · lớn hơn 600×650×1800 |
| Tủ đông | ≤150L 600×600×850 · ≤300L 950×650×850 · lớn hơn 1300×700×850 |
| Máy rửa chén | ≤8 bộ 550×500×450 · lớn hơn 600×600×845 |
| Lò vi sóng | ≤23L 460×360×260 · ≤30L 510×420×300 · lớn hơn 540×460×320 |
| Lò nướng | ≤35L 500×380×300 · ≤60L 600×500×400 · lớn hơn 595×550×595 |

Quy tắc mới (`BLOCK`, khoảng hở Rộng/Sâu/Cao, mm) chỉ cho loại chưa có quy tắc kích thước: máy sấy 20/50/10 · tủ mát 50/50/20 · tủ đông 50/50/20 · máy rửa chén 5/20/5 · lò vi sóng 100/100/100 · lò nướng 20/50/20 · tivi 0/0/0. Tủ lạnh và máy giặt giữ quy tắc cũ.

- [x] Viết seed theo hai bảng trên.
- [x] Chạy thử **hai lần trong transaction rồi ROLLBACK** (`START TRANSACTION; <seed>; <seed>; <truy vấn đếm>; ROLLBACK;`). Mong đợi: không lỗi; tủ lạnh và máy giặt đủ 3 kích thước; giá trị cũ của `TL-001` vẫn 810; lần hai không thêm dòng.
- [x] Commit `feat(fitcheck): seed kích thước sản phẩm và quy tắc`.

### Task 2: API lọc theo hồ sơ

**Files:** Modify `server/services/room-fit-service.php`, `server/models/room-fit-model.php`, `server/controllers/product-controller.php` (`searchProducts`), `server/models/product-model.php` (`getProductsPaginated`), `docs/api/DECISION-TOOLS.md`. Test `server/tests/room-fit-evaluate.test.php`, `scripts/room-fit-api.test.mjs`.

**Produces:**
- `RoomFitService::passesFilter(array $rules, array $room, array $attributes): bool` (static)
- `RoomFitService::matchingProductIds(int $userId, int $roomId, ?int $categoryId): int[]` — hồ sơ không phải của user trả 404
- `GET /api/products/search?room_profile_id=N` — chưa đăng nhập 401, sai role 403, hồ sơ lạ 404
- `getProductsPaginated`: có khóa `ids` thì thêm `p.id IN (...)`; mảng rỗng thì `1=0`

Nạp quy tắc và thuộc tính bằng một truy vấn cho cả lô (không truy vấn theo từng sản phẩm). Tách phần kiểm đơn vị của `fitAttributes()` để dùng chung. Kiểm quyền chỉ khi có `room_profile_id`; tìm kiếm thường vẫn công khai.

- [x] Viết test cho `passesFilter`: vừa → `true`; rộng vượt → `false`; không có thông số, chỉ đạt "có nguồn điện" → `false`; thiếu cửa (`MISSING`) nhưng ba chiều đạt → `true`; phòng chưa nhập kích thước → `false`. Chạy, thấy lỗi.
- [x] Cài đặt, chạy `docker compose exec -T api php tests/room-fit-evaluate.test.php` → đạt.
- [x] Thêm ca API: 401, 404, tổng số khi lọc ≤ tổng số không lọc. Chạy `node scripts/room-fit-api.test.mjs` → đạt.
- [x] Commit `feat(fitcheck): lọc sản phẩm theo hồ sơ`.

### Task 3: Hồ sơ FitCheck ở trang cá nhân

**Files:** Create `client/src/components/account/RoomProfiles.jsx` (chuyển form, danh sách, xóa từ `RoomFitPanel`); Modify `client/src/pages/customer/ProfilePage.jsx`, `client/src/pages/customer/RoomFitPanel.jsx`.

**Produces:** `<RoomProfiles />` tự nạp và lưu qua `room-fit-service.js`; khối có `id="fitcheck"`, tiêu đề "Hồ sơ FitCheck".

`ProfilePage` dùng chung với nhân viên nên chỉ hiện khối này khi `user.role === 'CUSTOMER'`. Nhãn: "Chiều rộng", "Chiều dài / sâu", "Chiều cao" (mm). `RoomFitPanel` giữ phần chọn hồ sơ và chạy kiểm tra, thêm link `/account/fitcheck`.

- [x] Tách component, gắn vào hai trang.
- [x] `npm test --prefix client` → đạt hết.
- [x] Trên trình duyệt: thêm, sửa, xóa hồ sơ; tài khoản ADMIN không thấy khối này.
- [x] Commit `feat(fitcheck): quản lý hồ sơ ở trang cá nhân`.

### Task 4: Bộ lọc ở trang sản phẩm

**Files:** Modify `client/src/pages/public/ProductListPage.jsx`, `client/src/hooks/use-product-list.js`.

**Consumes:** `room_profile_id` (Task 2), `listRooms()`, `/account/fitcheck` (Task 3).

Ô chọn "Vừa với hồ sơ FitCheck" nằm cạnh ô tìm kiếm, dùng được cả khi chưa chọn loại. Khách chưa đăng nhập: link "Đăng nhập để lọc theo hồ sơ". Chưa có hồ sơ: link "Tạo hồ sơ FitCheck". Nhân viên: ẩn. Đổi hồ sơ thì về trang 1; "Xóa bộ lọc" bỏ luôn hồ sơ. Kết quả rỗng khi đang lọc thì gợi ý bổ sung kích thước vào hồ sơ. Thêm `filters.room_profile_id` vào dependency của `useProductList`, nếu không danh sách sẽ không tải lại.

- [x] Cài đặt bộ lọc.
- [x] `npm test --prefix client` và `npm run build --prefix client` → đạt.
- [x] Trên trình duyệt: lọc tủ lạnh theo hồ sơ 700×720×1900, đối chiếu một sản phẩm giữ và một sản phẩm bị loại với trang "Không gian & thiết bị"; xóa hồ sơ đang lọc; đăng xuất khi đang lọc.
- [x] Commit `feat(fitcheck): lọc trang sản phẩm theo hồ sơ`.

### Sau cùng

- [ ] Backup DB dev, áp seed 019 (cần người dùng đồng ý).
- [x] Chạy lại toàn bộ test client và hai test FitCheck.
