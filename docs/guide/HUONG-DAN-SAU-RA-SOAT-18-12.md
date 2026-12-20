# Hướng dẫn sử dụng sau đợt rà soát 18/12/2026

Tài liệu cho cả nhóm sau khi `main` nhận các PR #49 → #54 (rà soát Admin, tài khoản, chatbot, seed). Đọc mục 1 trước khi chạy lại dự án; các mục sau là thay đổi hành vi cần biết khi demo và cách tự kiểm tra lại.

Chi tiết từng lỗi và kết quả test: [`docs/testing/BAO-CAO-RA-SOAT-ADMIN-18-12.md`](../testing/BAO-CAO-RA-SOAT-ADMIN-18-12.md). Dựng dự án từ đầu: [`HUONG-DAN-SETUP.md`](HUONG-DAN-SETUP.md).

## 1. Cập nhật máy của bạn (bắt buộc, làm một lần)

Đợt này có **migration 029** (bảng `auth_otp_requests`) và **seed 018** (làm khớp dữ liệu demo). Thiếu migration 029 thì **quên mật khẩu và đổi email trả lỗi 500**.

```powershell
git switch main
git pull
docker compose up -d --build
```

Sao lưu database trước (script từ chối chạy trên DB đã có dữ liệu nếu chưa xác nhận sao lưu). Đặt file sao lưu **ngoài thư mục repo** và không commit:

```powershell
docker compose exec db sh -c 'mysqldump --no-tablespaces --single-transaction -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' > ..\backup-truoc-029.sql
```

Kiểm tra file sao lưu có nội dung (dòng cuối là `-- Dump completed ...`), rồi áp migration và seed:

```powershell
docker compose exec api sh -c 'php db/setup.php migrate --database="$DB_NAME" --backup-confirmed'
```

```powershell
docker compose exec api sh -c 'php db/setup.php seed --database="$DB_NAME" --backup-confirmed'
```

Kiểm tra lại: lệnh dưới phải in `Schema đầy đủ.` và không còn dòng `CHƯA ÁP`.

```powershell
docker compose exec api sh -c 'php db/setup.php status --database="$DB_NAME"'
```

Cả hai lệnh chỉ **thêm** bảng/dữ liệu, không xóa gì. Chạy lại lần nữa cũng không sao (file đã áp được bỏ qua).

Muốn quay lại trạng thái cũ thì nạp lại file sao lưu:

```powershell
Get-Content ..\backup-truoc-029.sql | docker compose exec -T db sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"'
```

## 2. Thay đổi người dùng sẽ thấy

### Khách hàng và tài khoản

| Tình huống | Hành vi mới |
| --- | --- |
| Đã đăng nhập mà mở `/login`, `/register`, `/forgot-password` | Tự chuyển về trang của vai trò (khách → `/account`, SALES → `/sales`…). Link `?redirect=` trong site vẫn giữ, link ra ngoài site bị bỏ. |
| Gửi lại mã quên mật khẩu / đổi email | Mỗi tài khoản cách nhau **30 giây** và tối đa **5 mã/giờ** cho mỗi loại, kể cả khi mở tab hoặc trình duyệt khác. Quên mật khẩu còn giới hạn **30 yêu cầu/giờ cho một IP**. Quá giới hạn thì báo "Hãy chờ … giây" hoặc "thử lại sau … phút". |
| Sổ địa chỉ | Tối đa **20 địa chỉ**. Khi đủ, nút "Thêm địa chỉ" bị tắt và có dòng nhắc xóa bớt; sửa/xóa vẫn bình thường. |
| Ảnh đại diện | Chỉ nhận ảnh tải lên qua nút "Đổi ảnh đại diện" (ảnh nằm trên chính máy chủ API). Dán link ảnh của site khác sẽ bị từ chối. |
| Đổi email | Chỉ tài khoản **khách** tự đổi được. Email nhân viên do ADMIN sửa ở `/admin/users`. |

### Chatbot

- Câu có mã đơn (`HC2026110003`) hay số điện thoại (`0901…`) không còn bị hiểu là ngân sách.
- Câu chỉ có con số mà không nhắc tủ lạnh/máy giặt/máy lạnh, hãng hay tiêu chí sẽ được tìm trong FAQ trước. Ví dụ "phí lắp đặt 500k" trả lời bằng FAQ "phí lắp đặt" nếu ADMIN đã bật FAQ đó. Không khớp FAQ nào thì chatbot hỏi nhóm hàng như cũ.
- Khi tạo FAQ, nên đặt từ khóa bằng chữ (ví dụ `phí lắp đặt, lắp đặt`), không cần thêm con số.

### ADMIN: nhật ký hoạt động (`/admin/audit-logs`)

Có thêm các sự kiện, gõ vào ô lọc "Hành động" để xem:

| Hành động | Ý nghĩa |
| --- | --- |
| `PASSWORD_CHANGED` | Người dùng tự đổi mật khẩu (các phiên khác bị đăng xuất) |
| `PASSWORD_RESET_REQUESTED` | Có người yêu cầu mã quên mật khẩu cho tài khoản (người thực hiện để trống vì chưa đăng nhập) |
| `PASSWORD_RESET` | Mật khẩu được đặt lại bằng mã |
| `CHATBOT_FAQ_CREATED`, `CHATBOT_FAQ_UPDATED` | ADMIN tạo/sửa FAQ chatbot (lọc thêm loại đối tượng `chatbot_faq`) |

Nhật ký không bao giờ chứa mật khẩu hay mã OTP.

## 3. Dữ liệu demo sau seed 018

- Trang lượt dùng voucher (`/admin/vouchers`) nay có đủ **18 lượt dùng** của các đơn mẫu; lượt của đơn đã hủy hiện là đã trả lại.
- Đơn **`HC2026110003`** chuyển từ "Đã hoàn tiền" (ghi sai, không có khoản hoàn) về **Đã thanh toán**, với yêu cầu trả hàng **đã duyệt, chờ kho nhận**. Dùng đơn này để demo trọn luồng trả hàng:
  1. Đăng nhập WAREHOUSE, vào `/warehouse/returns`, mở yêu cầu trả hàng của `HC2026110003`.
  2. Xác nhận đã nhận hàng, chọn số lượng còn bán lại được.
  3. Hệ thống ghi nhập kho trả hàng, hoàn tiền mô phỏng, chuyển thanh toán sang "Đã hoàn tiền"; báo cáo doanh thu trừ đúng khoản hoàn.

  Demo xong muốn làm lại thì nạp lại file sao lưu ở mục 1.

## 4. Cho người viết code

| Thay đổi | Cần làm gì |
| --- | --- |
| Token CSRF **đổi mới** sau đăng nhập, đăng ký, đổi/đặt lại mật khẩu, đăng xuất | Lấy `csrfToken` từ response (`services/http-client.js` đã tự làm, `api-client.js` đọc cookie `XSRF-TOKEN`). Đừng lưu token cũ ở nơi khác. |
| Sai phương thức HTTP trả **405 kèm header `Allow`** (trước đây `/api/*` trả 404) | Thêm route `/api` mới thì thêm một dòng vào `server/routes/api-allowed-methods.php`. Quên thì `php server/tests/api-allowed-methods.test.php` báo tên route còn thiếu. |
| Ảnh upload phải là URL tuyệt đối trên chính máy chủ API | Ghép `API_URL + image_url` như `uploadImage()` đang làm. Gửi đường dẫn với host khác (kể cả `127.0.0.1` khi API chạy ở `localhost`) sẽ bị 422. |
| `POST /auth/register` trả **409** khi đang có phiên | Đăng xuất trước khi đăng ký tài khoản mới. |
| Seed mới | Đánh số từ `019`, thêm tên vào `setupSeeds()` trong `server/db/setup.php`. Migration mới đánh số từ `030`. |

## 5. Tự kiểm tra lại

**Luôn chạy test trên DB riêng**, không trỏ vào DB Docker đang dùng để demo. Test client mặc định gọi cổng 8080, nên phải đặt `API_TEST_URL` mỗi lần mở terminal mới:

```powershell
$env:API_TEST_URL = 'http://localhost:8081'
```

API test (cần API chạy với DB riêng đã migrate + seed):

```powershell
node --test scripts/auth-profile-api.test.mjs scripts/admin-users-audit-api.test.mjs scripts/http-method-api.test.mjs scripts/rbac-regression-api.test.mjs scripts/catalog-inventory-api.test.mjs scripts/voucher-admin-api.test.mjs scripts/upload-limits-api.test.mjs scripts/room-fit-api.test.mjs
```

Test PHP không cần HTTP:

```powershell
php server/tests/api-allowed-methods.test.php
```

```powershell
php server/tests/chatbot-rules.test.php
```

Test tích hợp tự dựng MySQL tạm bằng Docker, không chạm DB của bạn:

```powershell
node server/tests/run-order-mysql-tests.mjs --docker
```

```powershell
node server/tests/run-warranty-mysql-tests.mjs
```

```powershell
powershell -File server/tests/run-fit-rule-mysql.ps1
```

Frontend:

```powershell
cd client; npm test; npm run build
```

Kết quả lần chạy cuối (18/12) đều đạt; số liệu ở cuối báo cáo rà soát.

## 6. Gặp lỗi thì xem gì

| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
| --- | --- | --- |
| Quên mật khẩu / đổi email báo "Máy chủ không thể xử lý" (500) | Chưa áp migration 029 | Làm lại mục 1, kiểm tra `status`. |
| `migrate` báo "Database đã có dữ liệu. Sao lưu trước" | Chưa thêm `--backup-confirmed` | Sao lưu rồi chạy lại với cờ này. |
| `--database phải trùng biến môi trường DB_NAME` | Gõ sai tên DB | Dùng đúng dạng `--database="$DB_NAME"` trong `sh -c '...'` như mục 1. |
| Báo "Hãy chờ … giây trước khi yêu cầu mã mới" khi đang test | Giới hạn gửi mã theo tài khoản | Chờ 30 giây, hoặc dùng tài khoản khác. Tối đa 5 mã/giờ. |
| Báo "Có quá nhiều tài khoản yêu cầu mã từ mạng này" | Đủ 30 tài khoản khác nhau (hoặc contact không tồn tại) yêu cầu mã/giờ từ một IP | Chờ hết giờ. Máy test chạy API riêng có thể nâng ngưỡng bằng biến môi trường `AUTH_OTP_IP_MAX_PER_HOUR`. |
| Thao tác báo "CSRF token chưa hợp lệ" | Tab cũ giữ token trước lúc đăng nhập ở tab khác | Tải lại trang; client tự lấy token mới và thử lại một lần. |
| Lưu ảnh đại diện báo "phải được tải lên qua hệ thống" | Link ảnh ở site khác, hoặc `VITE_API_URL` khác host mà trình duyệt đang gọi | Tải ảnh qua nút trên trang; giữ `VITE_API_URL` đúng địa chỉ API. |
| Script PowerShell báo lỗi ký tự lạ | File `.ps1` có tiếng Việt không BOM | Giữ file `.ps1` chỉ dùng ASCII, như `run-fit-rule-mysql.ps1`. |
