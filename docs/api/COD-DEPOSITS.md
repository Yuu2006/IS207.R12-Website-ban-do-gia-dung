# COD có cọc 20% cho đơn trên 100 triệu

## Chính sách đã chốt

Chỉ áp dụng đơn COD **mới** có `totals.total > 100000000` sau voucher và phí giao. Đúng 100 triệu không cọc. Cọc = 20%, làm tròn lên 1 VND nếu chia không hết; phần còn lại = tổng - cọc. Ví dụ 115.940.000 → cọc 23.188.000, COD còn 92.752.000. Không thay điều kiện đơn cũ; không áp vào đơn thuê hay tự chia VNPay/chuyển khoản toàn bộ.

Đặt đơn giữ kho và lượt voucher như checkout cũ trong cùng transaction. Hạn cọc được snapshot tại lúc tạo đơn: 24 giờ UTC. `order_status` vẫn PENDING để tương thích, UI diễn giải `deposit.status=pending` là **Chờ đặt cọc**. Không được xác nhận/chuẩn bị/giao khi chưa đối soát cọc. Thu cọc xong, đơn chưa được coi đã thanh toán đủ. Giao hàng phải xác nhận thu phần COD còn lại; chỉ lúc đó payment chuyển PAID và phát hành biên nhận toàn bộ.

## Source và dữ liệu

`config/cod-deposit-policy.php` (phép tính và DTO) → `checkout-service.php`/`checkout-model.php` (snapshot) → `cod-deposit-model.php` (đối soát/hoàn/hết hạn) → `payment-service.php` và `order-service.php` (transaction, quyền). FE: `Checkout.jsx`, `PaymentPanel.jsx`, `OrderParts.jsx`, `order-service.js`, trang khách/SALES.

Migration **029_cod_deposits.sql**, sau baseline + 008 + 014: thêm `orders.deposit_amount`, `deposit_status`, `deposit_expires_at`, `deposit_paid_at`, `deposit_verified_by` và index hết hạn. Không sửa migration cũ. Đơn cũ mặc định 0/NOT_REQUIRED, kể cả tổng lớn hơn 100 triệu. Trạng thái cọc: PENDING, PAID, CANCELLED, EXPIRED, REFUNDED.

Giữ một payment aggregate tổng đơn để tương thích các luồng hiện có. Khi thu cọc payment aggregate vẫn UNPAID; bằng chứng tiền thực thu là event bất biến `DEPOSIT_PAID` với đúng amount cọc, BANK reference duy nhất, actor, reason và thời gian. Khi giao, `COD_COLLECTED.amount` chỉ là phần còn lại; tổng hai event bằng tổng đơn. Không cộng payment aggregate và events thành hai khoản thu. Lịch sử đơn/thanh toán không viết lại.

## API

- CUSTOMER `POST /checkout/quote`: ngoài contract cũ, thêm `deposit` khi cần: `{required:true,threshold:100000000,percent:20,amount:23188000,remainingAmount:92752000,holdHours:24,bankReady:true}`. Frontend không tự tính cọc; fingerprint buộc kế hoạch cọc và backend tính lại lúc đặt.
- CUSTOMER `POST /checkout/orders`: giữ body cũ; không nhận số tiền/tỷ lệ cọc từ client. Backend kiểm schema và tài khoản nhận; thiếu cấu hình thì không tạo đơn. Response order thêm `deposit:{required,amount,remainingAmount,status,expiresAt,paidAt}`.
- CUSTOMER `GET /orders/{id}/payment`, ADMIN/SALES `GET /sales/orders/{id}/payment`: chỉ owner/đúng role; thêm `deposit`, `amountReceived`, `amountDue`, `canConfirmDeposit`, `refundAmount`. Bank snapshot chứa `demo:true` thì `qrUrl:null`, không tạo QR ngân hàng thật.
- ADMIN/SALES `POST /sales/orders/{id}/payment/confirm-transfer`: CSRF + Idempotency-Key, body `{expectedVersion,amount,bankTransactionRef,reason}`. Với COD có cọc chỉ nhận đúng tiền cọc trước hạn, đơn còn PENDING; reason tối thiểu 10 ký tự. Một BANK reference không dùng cho hai khoản thu/đơn. Khách tự bấm đã chuyển không phải bằng chứng.
- ADMIN `POST /sales/orders/{id}/payment/simulate-refund`: CSRF + Idempotency-Key; body `{expectedVersion,reason}`. Đơn hủy trước giao đã nhận cọc thì chỉ hoàn đúng cọc đã nhận, event `DEPOSIT_REFUND_SIMULATED`; không hoàn tổng đơn, không hoàn kho lần nữa. SALES bị 403. Retry không thêm event.
- Route chuyển trạng thái giữ contract cũ; backend trả 409 `DEPOSIT_NOT_PAID` nếu tiến hành giao khi chưa cọc. Khi giao `codCollected:true` nghĩa là đã thu **số dư**. 422 `AMOUNT_MISMATCH`; 409 `REFERENCE_ALREADY_USED`, `DEPOSIT_NOT_PENDING`, `ORDER_VERSION_CONFLICT`, `PAYMENT_CONFLICT`; 503 `DEPOSIT_SCHEMA_NOT_READY`/`BANK_NOT_CONFIGURED` khi môi trường chưa đủ. Không trả thành công giả.

## Hủy, hết hạn, báo cáo

Hủy trước khi cọc: giải phóng kho/voucher một lần, cọc CANCELLED, không hoàn tiền chưa thu. Hủy sau cọc trước giao: giữ bằng chứng PAID, `refundRequired=true`; ADMIN hoàn cọc mô phỏng → REFUNDED. Không cho hủy khi đang giao theo quy tắc cũ. Tiền chuyển sau hạn không tự xác nhận vào đơn cũ; cần nhân viên đối soát riêng, không phục hồi reservation hay ghi paid giả.

`php server/scripts/expire-cod-deposits.php` chạy riêng, khóa order → payment rồi kiểm lại trạng thái/hạn. Compose service `cod-deposit-expiry` chạy mỗi 60 giây; chỉ hủy đơn COD còn PENDING, cọc PENDING đã quá hạn, còn reservation. Xác nhận cọc và worker tranh cùng khóa; worker không hủy đơn đã nhận cọc. Chạy lặp không hoàn tồn/lượt voucher lần hai. Có thể chậm tối đa một chu kỳ worker sau hạn.

Tiền cọc chưa là doanh thu; dashboard/CSV vẫn ghi doanh thu khi đơn COMPLETED. Hoàn cọc trước giao chỉ là event dòng tiền, không tạo SALE hay khoản giảm doanh thu của đơn chưa ghi nhận. Biên nhận toàn bộ chỉ phát hành sau thu đủ; bill chỉ cọc chưa triển khai. Báo cáo dòng tiền cọc riêng chưa có UI; nhân viên xem audit từng đơn.

## Cấu hình và demo

Backup trước khi áp 029 vào DB có dữ liệu. Setup mới có đăng ký 029; chỉ áp các migration nhóm đã review, không reset/import lại baseline. Bật worker sau khi schema sẵn sàng.

```dotenv
BANK_TRANSFER_DEMO=1
BANK_TRANSFER_BIN=970000
BANK_TRANSFER_ACCOUNT_NO=0000000000
BANK_TRANSFER_ACCOUNT_NAME=TAI KHOAN DEMO KHONG CHUYEN TIEN
```

Đây là tài khoản **giả**, không chuyển tiền thật, không sinh QR VietQR sống. Checkout và PaymentPanel có nhãn mô phỏng. ADMIN/SALES nhập mã thử riêng như `DEMO-COD-001` và đúng cọc để xem luồng. Nếu dùng tài khoản thật, người quản trị tự điền thông tin và tắt DEMO; vẫn phải đối soát sao kê thủ công. Chỉ ghi nhận hoàn mô phỏng, không gọi ngân hàng.

## Kiểm chứng

`cod-deposit-policy.test.php`: biên <, =, >100 triệu, làm tròn tiền nguyên, phương thức khác. `cod-deposits-mysql.test.php`: quote/create replay, hold, owner/RBAC, sai tiền, chặn fulfillment/biên nhận, nhận cọc/replay, thu COD đúng số dư, hủy/hoàn đúng khoản đã thu, quá hạn và hoàn tồn. Runner `node server/tests/run-order-mysql-tests.mjs --docker` chạy toàn bộ tích hợp; thêm `--cod-deposits-only` để tập trung luồng cọc. Runner chạy thêm hai process xác nhận/hoàn cọc cùng và khác key. `client/tests/cod-deposits.test.js` kiểm mapping và điều kiện xử lý đơn. Test tích hợp dùng DB/container riêng; không tạo đơn hoặc chuyển tiền thật thay người dùng.


## Thử trên giao diện

1. Khách tạo **đơn mới**, COD, tổng sau ưu đãi/phí giao trên 100 triệu. Checkout hiển thị tiền cọc, số dư và hạn 24 giờ. Không dùng lại đơn cũ để kiểm tra điều kiện mới.
2. Đặt hàng → chi tiết đơn hiển thị **Chờ đặt cọc**, tài khoản giả và nội dung riêng cho đơn. Không chuyển tiền thật trong demo.
3. Đăng nhập ADMIN hoặc SALES → **Xử lý đơn hàng** → **Xử lý** đúng mã đơn → **Giao dịch và chứng từ** → **Xác nhận tiền cọc**. Nhập đúng tiền cọc, mã demo duy nhất và ghi chú ít nhất 10 ký tự. Trước xác nhận, nút chuyển sang Đã xác nhận bị khóa.
4. Xác nhận cọc → **Đã cọc · chờ xác nhận**. Tiếp tục xác nhận/chuẩn bị/giao. Lúc xác nhận đã giao, checkbox thu COD nêu đúng số dư. Chỉ sau thu đủ mới có bill toàn bộ.
5. Nếu khách hủy trước giao sau khi cọc: ADMIN mở lại đúng đơn → **Hoàn toàn bộ cọc mô phỏng**, nhập lý do và tick xác nhận. SALES không có quyền hoàn. Xem **Lịch sử xử lý thanh toán** để đối chiếu người, thời điểm, số tiền và mã giao dịch.

Kiểm tra tại localhost: đã thử checkout 115.940.000đ → cọc 23.188.000đ, số dư 92.752.000đ; tạo đơn bằng UI, chặn xác nhận trước cọc, SALES xác nhận bằng UI, khách hủy và ADMIN hoàn cọc qua API, retry không hoàn lần hai. Đơn thử đã hủy và trả lại tồn kho. 112 kiểm thử frontend và build đạt; bộ tích hợp MySQL cọc cùng các ca hai tiến trình xác nhận/hoàn cọc đạt trên DB riêng. Kịch bản hết hạn được kiểm thử bằng thời gian giả lập trong DB riêng, không chờ 24 giờ trên DB đang dùng.
