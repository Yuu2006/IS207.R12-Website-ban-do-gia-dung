# HomeCare — Dashboard Sample Data

> **DỮ LIỆU MÔ PHỎNG 100% — sử dụng cho báo cáo/học tập, không phải giao dịch, doanh thu, tồn kho hay khách hàng thực tế của HomeCare.** Không phải script import MySQL, migration, seed hoặc API mock đang chạy.

## 1. Phạm vi và nguồn gốc

- Repository: [Yuu2006/IS207.R12-Website-ban-do-gia-dung](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung).
- Khảo sát bản tải xuống chỉ đọc, nhánh `main`, commit `fe01695f3d20b8a4432e4e51b07a0716198317c5` (20/12/2026). Không truy cập website HomeCare đang chạy hay DB dùng chung. Không chạy setup, seed, migration, Docker hoặc cập nhật code. 582 file gốc đối chiếu từng byte với archive, không thay đổi; chỉ thêm dữ liệu trong `data/dashboard_sample/`.
- Khoảng báo cáo: **01/01/2026–20/12/2026** (12 tháng lịch; tháng 12 mới tới ngày 20). Snapshot tồn và trạng thái hiện tại: 20/12/2026 22:30, giờ Việt Nam (UTC+07:00). Timestamp trong CSV ở giờ Việt Nam, format YYYY-MM-DD HH:MM:SS; DATE format YYYY-MM-DD. Backend MySQL lưu UTC và ReportModel đổi kỳ Việt Nam sang UTC; khi mô hình hóa phải tránh dịch múi giờ hai lần.
- Tiền là số nguyên VNĐ, không có ký hiệu/phân cách hàng nghìn; số lượng là số nguyên. CSV UTF-8 BOM, dấu phẩy, dòng 1 tiêu đề. Ô rỗng = null/không áp dụng, không phải 0. ID số sinh riêng cho dataset, không trùng nghĩa ID trên DB thực tế. Nguồn sinh: Python random với seed 2072026, bổ sung hàng chờ trả hàng seed 2712; một số điều chỉnh cuối để khớp schema. Không phát hành script seed/chạy DB.
- Tệp bao gồm 21 CSV với 30,715 dòng dữ liệu (không kể header). Tất cả các bản ghi được tạo mô phỏng. Tên nhóm catalog và một vài tên thương hiệu hư cấu tham chiếu seed/tài liệu repository; số liệu kinh doanh không sao chép từ seed hay nguồn công khai. Khách hàng chỉ là nhãn 'Khách hàng mô phỏng 0001…0400'; không có tên người thật, email, điện thoại, địa chỉ riêng, mật khẩu.

### Nguồn dataset công khai đã khảo sát (chỉ tham khảo, không sao chép bản ghi)

| Nguồn | Giấy phép công bố | Dữ liệu/mục đích tham khảo | Giới hạn |
|---|---|---|---|
| [Olist Brazilian E-Commerce Public Dataset](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce) | CC BY-NC-SA 4.0 | Khoảng 100.000 đơn 2016–2018; customer, order, order_item, product, payment, review CSV, trạng thái và vận chuyển | Brazil, không phải HomeCare; không dùng trực tiếp do khác tiền tệ, quy trình, dữ liệu thật và điều kiện phi thương mại |
| [Chen, D. (2015), UCI Online Retail](https://archive.ics.uci.edu/dataset/352/online+retail), DOI [10.24432/C5BW33](https://doi.org/10.24432/C5BW33) | CC BY 4.0 | 541.909 giao dịch của nhà bán lẻ online UK, 2010–2011; InvoiceNo, StockCode, Quantity, InvoiceDate, UnitPrice, CustomerID; gợi ý giỏ nhiều dòng và loại hủy | Bản gốc XLSX, chủ yếu quà tặng, GBP; không dùng dòng khách hàng thật |
| [Global Electronics Retailer, Maven Analytics / Microsoft](https://mavenanalytics.io/data-playground/global-electronics-retailer) | Public Domain (theo trang dataset) | Bộ CSV bán lẻ điện tử giả lập gồm giao dịch, sản phẩm, khách, cửa hàng, tỷ giá; gợi ý danh mục, giá và xu hướng đơn hàng | Không phải HomeCare; không sao chép mẫu giá/nhân khẩu |
| [Smith, J. (2026), Retail Transactions and Stocks Data, v1](https://data.mendeley.com/datasets/27x8mjm8k4/1), DOI 10.17632/27x8mjm8k4.1 | CC BY 4.0 | CSV giao dịch hằng ngày và on-hand inventory cấp SKU, 40 stores/2.326 SKUs; gợi ý log tồn kho | Không dùng bản ghi; hệ thống HomeCare có kho bán và kho thuê logic, không mô hình 40 cửa hàng |
| [Outdoor gear rental orders, DatabaseSample](https://databasesample.com/datasets/travel-gear-and-equipment-rental-platform) | Chưa xác minh được giấy phép tái phân phối | Dataset thuê đồ outdoor mô phỏng có ngày đặt/trả, thời lượng, inventory | Chỉ tham khảo khái niệm; không tải/copy dữ liệu. Thuê thiết bị gia dụng xây dựng theo migration 027 và rental-service.php |

Đã kiểm tra trang mô tả/giấy phép công bố ngày 20/12/2026; chưa tải bản raw bên ngoài vì không cần đưa dữ liệu thực vào dự án. Không tuyên bố phân phối thống kê mô phỏng đã được hiệu chỉnh trực tiếp từ dữ liệu thật.

## 2. Kết quả khảo sát source code

### 2.1. Tài liệu và hệ thống

- [README.md](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/README.md), đặc tả DOCX `Dac_ta_chuc_nang_Website_Thuong_mai_dien_tu_Do_gia_dung_MVP_hoan_chinh(1).docx`, [AGENTS.md](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/AGENTS.md), [GIT-WORKFLOW.md](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/docs/guide/GIT-WORKFLOW.md): DASH-01/RPT-01..03, REV-01..03, WH-01..04 và ORD/CART/PAY.
- [Baseline](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/database/schema_database.sql), [README database](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/server/db/README.md), [migrations](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/server/db/migrations): baseline không đầy đủ so với bản hiện tại. Đã kiểm tra 008_order_runtime, 010_auth_profile, 011_auth_catalog_completion, 012_decision_tools, 014_payment_ledger, 015_return_refund_reporting, 021_installation_checklists, 024_product_review_lifecycle, 025_return_line_items, 027_rental_system, 028_warranty_repair, 029_cod_deposits, và schema catalog. Tài liệu README có mô tả cũ về phạm vi bảo hành/cho thuê, nên lấy migrations và code hiện tại làm chuẩn.
- [CATALOG-INVENTORY](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/docs/database/CATALOG-INVENTORY.md), [PAYMENT-LEDGER](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/docs/api/PAYMENT-LEDGER.md), [RETURNS](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/docs/api/RETURNS.md), [RENTAL](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/docs/api/RENTAL.md), [DASHBOARD-METRICS](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/docs/api/DASHBOARD-METRICS.md), [COD-DEPOSITS](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/docs/api/COD-DEPOSITS.md).
- Mã nguồn truy vấn [report-model.php](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/server/models/report-model.php), [report-service.php](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/server/services/report-service.php), [report-controller.php](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/server/controllers/report-controller.php), [report-routes.php](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/server/routes/report-routes.php), [rental-service.php](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/server/services/rental-service.php), [order-model.php](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/server/models/order-model.php), [order-domain.php](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/server/utils/order-domain.php), [repair-model.php](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/server/models/repair-model.php), [review-model.php](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/server/models/review-model.php).

### 2.2. Dashboard thực tế và API

| Trang/component | API thực tế (theo source) | Chỉ số/hiển thị |
|---|---|---|
| `/admin`, [StaffOverviewPage.jsx](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/client/src/pages/auth/StaffOverviewPage.jsx) | `GET /admin/dashboard?from=&to=` (tuần hiện tại, tuần trước, từng ngày trong 7 ngày) | KPI doanh thu thuần, đơn mới hôm nay/7 ngày; thanh ngang doanh thu 7 ngày, tăng trưởng so với 7 ngày trước, trạng thái đơn và top sản phẩm; FitCheck/TCO, số bảo trì và checklist |
| `/admin`, LowStockAlert.jsx + StaffOverviewPage | `GET /api/inventory` (low-stock filter), `GET /api/inventory/movements` | SKU sắp hết, hết hàng, top tồn thấp, 5 biến động kho |
| `/admin` | `GET /api/admin/vouchers` | Voucher RUNNING |
| `/admin`, WarrantyCard | `GET /api/warranty-requests/stats` | Chờ tiếp nhận SUBMITTED, đang xử lý openCount, chờ báo giá QUOTED, trả thiết bị RETURNED, thời gian xử lý trung bình |
| `/admin/reports`, [ReportAdminPage.jsx](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/client/src/pages/admin/ReportAdminPage.jsx) | `GET /admin/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD` | 7/28 ngày, quý, tùy chọn tối đa 366 ngày; KPI doanh thu thuần/bán/hoàn, số đơn đặt/hoàn tất, AOV, khách mua/số lượng bán; thanh ngang đơn theo trạng thái; top 5 sản phẩm; cảnh báo tồn 10 SKU, công cụ hỗ trợ chọn mua |
| Xuất Excel, [ReportExportDialog.jsx](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/client/src/components/admin/ReportExportDialog.jsx) | `GET /admin/dashboard` | Chỉ số, trạng thái, top, công cụ, tồn kho |
| Xuất doanh thu, [reports-service.js](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/client/src/services/reports-service.js) | `GET /admin/reports/revenue.csv?from=&to=` | SALE/REFUND/NET_TOTAL; frontend chuyển CSV thành Excel |

`DashboardPreviewPage.jsx` là scaffold cũ, không còn route dùng trong [AppRoutes.jsx](https://github.com/Yuu2006/IS207.R12-Website-ban-do-gia-dung/blob/fe01695f3d20b8a4432e4e51b07a0716198317c5/client/src/routes/AppRoutes.jsx). API Dashboard yêu cầu ADMIN. Các route thuê thực tế `GET /api/rentals/products`, `GET /api/rentals/availability`, `GET /api/rentals`, `GET /api/rentals/{id}`, `GET /api/admin/rental-configs`; không thấy tổng hợp doanh thu thuê trong ReportModel. Biểu đồ doanh thu tháng, danh mục/thương hiệu, COD/VNPay/BANK_TRANSFER, hành vi khách, doanh thu thuê và đánh giá là phân tích mở rộng của bộ CSV, không tuyên bố các biểu đồ này đều đã triển khai trong UI.

### 2.3. Bảng nguồn và trường dùng cho KPI (tên SQL đối chiếu trực tiếp)

| KPI | Bảng/cột MySQL được truy vấn | Nguyên tắc |
|---|---|---|
| grossSalesVnd, saleOrders | orders.id, total_amount, order_status, payment_status, is_deleted; order_status_history.order_id, status, changed_at, is_deleted | Đơn hiện COMPLETED, payment PAID/REFUNDED/PARTIALLY_REFUNDED, lần đầu COMPLETED trong kỳ |
| refundsVnd, refundCount, netRevenueVnd | order_simulated_refunds.order_id, status, amount, created_at; orders.is_deleted | SUM refund status SIMULATED ghi sổ trong kỳ; net = gross – refunds |
| placedOrders, ordersByStatus | orders.id, placed_at, order_status, is_deleted | Đếm theo ngày đặt, gồm hủy; group trạng thái hiện tại |
| completedOrders, purchasingCustomers, soldUnits | order_status_history.changed_at; orders.customer_id; order_items.quantity, order_id, is_deleted | DISTINCT khách mua trong kỳ hoàn tất; không tự trừ số lượng trả vì ReportModel chưa điều chỉnh |
| topProducts | order_items.variant_id, product_name, quantity, line_total, is_deleted; product_variants.product_id | Group product_id, SUM quantity và line_total theo đơn hoàn tất, top 5; tiền dòng hàng trước giảm voucher, phí giao và hoàn tiền |
| lowStock | product_variants.stock_quantity, low_stock_threshold, sku, id, variant_name, is_active, is_deleted; products.name, is_active, is_deleted | Tồn bán khả dụng ≤ ngưỡng, snapshot hiện tại; SKU hoạt động, không gom kho thuê |
| decisionTools | decision_events.event_type, fit_result, created_at; care_tasks.status, completed_at, updated_at; installation_checklists.first_completed_at | FIT_CHECK/TCO, NOT_FIT/FIT_CHECK, COMPLETED, POSTPONED hiện tại, lần đầu checklist |
| voucher RUNNING | vouchers.is_active, starts_at, ends_at, used_count, usage_limit | Trạng thái hiệu lực hiện tại |
| WAR-08 | repair_requests.status, created_at, completed_at, is_deleted | Thống kê toàn bộ; thời gian trung bình = AVG(TIMESTAMPDIFF(MINUTE,created_at,completed_at))/60. openCount loại RETURNED/CANCELLED/REJECTED/CLOSED_UNREPAIRED |

### 2.4. Khoảng trống của 8 CSV ban đầu và giải pháp

- Thiếu thời điểm hoàn tất, ledger hoàn tiền, chi tiết trả hàng → thêm `completed_at`, `order_status_history.csv`, `order_simulated_refunds.csv`, `order_return_requests.csv`, `order_return_request_items.csv`, `payments.csv`.
- Giá/tồn cấp SKU không nằm trong products; tên sản phẩm không phải key → thêm variant_id và khóa SKU. Không join chỉ product_id trực tiếp vào products.csv vì 40 sản phẩm có 2 SKU. Giá vốn, giới tính, tuổi, thành phố, warehouse_name/stock_scope, reserved_quantity là thuộc tính phân tích/định lượng mô phỏng (age có thể suy từ birth_date migration 010; city gần addresses.province). Không tự nhận là tên cột DB.
- Tồn kho hiện hành không có lịch sử snapshot theo ngày → thêm `inventory_movements.csv` và `rental_configs.csv` để truy vết; snapshot vẫn không cộng lặp vào thời gian. Bảng DB không có kho vật lý riêng; kho thuê là rental pool.
- Thiếu nguồn FitCheck/TCO, lịch bảo trì, FIT-02, voucher và sửa chữa → bổ sung file riêng có các trường tính KPI. Tỷ lệ hoàn tất bảo trì `careCompletionRate` chưa chốt trong API, luôn giữ unavailable/null; không tự đưa tỷ lệ DUE làm KPI chuẩn. Không tính tỷ lệ hoàn tất checklist nếu không định nghĩa mẫu số.
- Cần thông tin lịch thuê, tiền cọc đã/hoàn, phí trễ, giá tháng → bổ sung cột rental. Giáo trình/README có thể không nhắc cho thuê, code/migration 027 xác nhận có thật.

## 3. File, số dòng và từ điển dữ liệu

Mỗi đường dẫn tính từ root repository. 8 file đầu theo yêu cầu, các file sau bổ sung để hỗ trợ KPI theo đúng source. Số bản ghi không kể tiêu đề. Các khóa tự sinh không ánh xạ sang DB thật.

| File | Số dòng | Ý nghĩa |
|---|---:|---|
| `data/dashboard_sample/products.csv` | 240 | Danh mục sản phẩm ở cấp SKU (200 product_id khác nhau, 240 variant_id). |
| `data/dashboard_sample/customers.csv` | 400 | Khách hàng giả lập; mỗi bản ghi một khách hàng. |
| `data/dashboard_sample/orders.csv` | 2,000 | Đơn bán; một bản ghi một đơn, không gồm đơn thuê. |
| `data/dashboard_sample/order_items.csv` | 4,000 | Dòng đơn bán; mỗi cặp order_id, variant_id duy nhất. |
| `data/dashboard_sample/inventory.csv` | 280 | Snapshot tồn kho tại 20/12/2026 22:30; 240 SKU kho bán và 40 SKU kho thuê. |
| `data/dashboard_sample/rental_orders.csv` | 300 | Đơn thuê ngắn hạn, đúng 1 SKU mỗi đơn; phí thuê, tiền cọc, trạng thái và quyết toán tách biệt. |
| `data/dashboard_sample/rental_items.csv` | 381 | Chi tiết đơn thuê theo từng máy; quantity luôn 1, unit_number duy nhất trong đơn. |
| `data/dashboard_sample/product_reviews.csv` | 1,000 | Đánh giá đã mua, một dòng mỗi order_item_id đã hoàn tất. |
| `data/dashboard_sample/order_status_history.csv` | 11,412 | Lịch sử từng bước xử lý đơn bán, dùng mốc hoàn tất lần đầu. |
| `data/dashboard_sample/payments.csv` | 2,300 | Ledger thanh toán tổng hợp; một payment initial cho mỗi đơn bán hoặc thuê. |
| `data/dashboard_sample/order_return_requests.csv` | 100 | Yêu cầu trả hàng, gồm ca đã hoàn, từ chối và đang chờ xử lý. |
| `data/dashboard_sample/order_return_request_items.csv` | 135 | Dòng hàng được yêu cầu trả; dùng tính hoàn tiền và xác minh số lượng nhập lại. |
| `data/dashboard_sample/order_simulated_refunds.csv` | 68 | Sổ hoàn tiền SALE do trả hàng, một refund mỗi đơn, số tiền dương. |
| `data/dashboard_sample/rental_configs.csv` | 40 | 40 cấu hình SKU có thể cho thuê và kho thuê tách biệt. |
| `data/dashboard_sample/inventory_movements.csv` | 5,354 | Log nhập, xuất, giữ/nhả tồn, nhận hàng trả, chuyển kho thuê, giao/thu thuê. |
| `data/dashboard_sample/vouchers.csv` | 12 | 12 voucher theo tháng, một tháng một chiến dịch. |
| `data/dashboard_sample/decision_events.csv` | 1,500 | Lượt chạy FitCheck và TCO; khóa request_key duy nhất. |
| `data/dashboard_sample/care_tasks.csv` | 519 | Tác vụ bảo trì mẫu (mỗi thiết bị mẫu một chu kỳ), phục vụ số lượng hoàn thành/hoãn. |
| `data/dashboard_sample/installation_checklists.csv` | 586 | Checklist FIT-02 có/không có lần hoàn thành đầu tiên, một ngữ cảnh khách/sản phẩm (room_scope=0 giả định). |
| `data/dashboard_sample/repair_requests.csv` | 76 | Yêu cầu bảo hành/sửa chữa mô phỏng của thiết bị khách đã mua, phục vụ WAR-08. |
| `data/dashboard_sample/dashboard_monthly.csv` | 12 | 12 tháng tổng hợp đã tính và đối chiếu từ các bảng chi tiết, thuận tiện làm biểu đồ. |

### Từ điển và mapping nguồn

#### products.csv

- Cấp độ bản ghi: Danh mục sản phẩm ở cấp SKU (200 product_id khác nhau, 240 variant_id).
- Mapping/giải thích: products + product_variants + categories + brands; product_id = products.id, variant_id = product_variants.id; product_name = products.name; selling_price = giá bán hiện hành giả định; stock_quantity = tồn bán khả dụng của SKU, không gồm kho thuê; product_status/variant_status ánh xạ is_active; cost_price không có trong schema, chỉ là giá vốn mô phỏng.
- Cột: `product_id`, `product_name`, `category_id`, `category_name`, `brand_id`, `brand_name`, `sku`, `selling_price`, `cost_price`, `stock_quantity`, `product_status`, `created_at`, `variant_id`, `variant_name`, `category_slug`, `product_code`, `variant_status`, `low_stock_threshold`, `warranty_months`, `physical_stock_quantity`, `reserved_quantity`.
- Số ô rỗng hợp lệ: Không có ô trống.

#### customers.csv

- Cấp độ bản ghi: Khách hàng giả lập; mỗi bản ghi một khách hàng.
- Mapping/giải thích: users (role CUSTOMER), registration_date từ created_at; city tương đương addresses.province của địa chỉ mặc định giả định, age suy ra từ độ tuổi tại mốc báo cáo, gender là trường phân tích bổ sung không có trong schema; customer_status từ users.status. Không lưu thông tin liên hệ, địa chỉ chi tiết, tài khoản hoặc mật khẩu.
- Cột: `customer_id`, `full_name`, `gender`, `age`, `city`, `registration_date`, `customer_status`, `role`.
- Số ô rỗng hợp lệ: Không có ô trống.

#### orders.csv

- Cấp độ bản ghi: Đơn bán; một bản ghi một đơn, không gồm đơn thuê.
- Mapping/giải thích: orders.id, customer_id, placed_at→order_date, order_status, payment_method, payment_status, subtotal, discount_amount, shipping_fee, total_amount; completed_at lấy MIN(order_status_history.changed_at WHERE status=COMPLETED); paid_at từ payments; các field còn lại là snapshot.
- Cột: `order_id`, `customer_id`, `order_date`, `order_status`, `payment_method`, `payment_status`, `subtotal`, `discount_amount`, `shipping_fee`, `total_amount`, `order_code`, `completed_at`, `paid_at`, `voucher_id`, `inventory_state`, `deposit_amount`, `deposit_status`, `is_deleted`.
- Số ô rỗng hợp lệ: completed_at: 195; paid_at: 162; voucher_id: 1414

#### order_items.csv

- Cấp độ bản ghi: Dòng đơn bán; mỗi cặp order_id, variant_id duy nhất.
- Mapping/giải thích: order_items.id, order_id, variant_id, sku snapshot, product_name, variant_name, quantity, unit_price, line_total; product_id join product_variants; cost_price_snapshot là giá vốn mô phỏng; discount_amount luôn 0 vì voucher ở cấp đơn (không trừ hai lần).
- Cột: `order_item_id`, `order_id`, `product_id`, `sku`, `quantity`, `unit_price`, `discount_amount`, `line_total`, `variant_id`, `product_name`, `variant_name`, `cost_price_snapshot`, `created_at`, `is_deleted`.
- Số ô rỗng hợp lệ: Không có ô trống.

#### inventory.csv

- Cấp độ bản ghi: Snapshot tồn kho tại 20/12/2026 22:30; 240 SKU kho bán và 40 SKU kho thuê.
- Mapping/giải thích: product_variants.stock_quantity là tồn bán khả dụng, không phải tồn vật lý. Kho bán: stock_quantity = available_quantity + reserved_quantity; reserved_quantity suy ra từ đơn RESERVED; products.stock_quantity = inventory.available_quantity khi stock_scope=SALE. Kho thuê: stock_quantity là rental_configs.rental_on_hand_quantity; reserved_quantity là đơn giữ chỗ hôm nay chưa giao; available_quantity là số máy trên tay trừ số giữ chỗ hôm nay. warehouse_name, inventory_id, stock_scope là trường phân tích, không tồn tại bảng warehouse/inventory master trong schema đang dùng.
- Cột: `inventory_id`, `product_id`, `sku`, `warehouse_name`, `stock_quantity`, `reserved_quantity`, `available_quantity`, `updated_at`, `variant_id`, `low_stock_threshold`, `stock_scope`.
- Số ô rỗng hợp lệ: low_stock_threshold: 40

#### rental_orders.csv

- Cấp độ bản ghi: Đơn thuê ngắn hạn, đúng 1 SKU mỗi đơn; phí thuê, tiền cọc, trạng thái và quyết toán tách biệt.
- Mapping/giải thích: 027_rental_system.sql: rental_orders.id, customer_id, variant_id, product_id_snapshot→product_id, sku_snapshot→sku, start_date→rental_date, end_date→expected_return_date, returned_date→actual_return_date, deposit_total→deposit_amount, rental_subtotal→rental_total, placed_at và các snapshot/khoản phí. paid_at join payments; tổng thanh toán = rental_total + deposit_amount + shipping_fee.
- Cột: `rental_order_id`, `customer_id`, `rental_date`, `expected_return_date`, `actual_return_date`, `rental_status`, `deposit_amount`, `rental_total`, `payment_status`, `rental_code`, `variant_id`, `product_id`, `sku`, `quantity`, `placed_at`, `payment_method`, `daily_price_snapshot`, `monthly_price_snapshot`, `unit_deposit_snapshot`, `late_fee_per_day_snapshot`, `shipping_fee`, `total_amount`, `delivered_at`, `returned_at`, `closed_at`, `late_days`, `late_fee_amount`, `damage_fee_amount`, `deposit_refund_amount`, `amount_owed`, `rental_days`, `paid_at`, `is_deleted`.
- Số ô rỗng hợp lệ: actual_return_date: 50; delivered_at: 35; returned_at: 50; closed_at: 58; paid_at: 30

#### rental_items.csv

- Cấp độ bản ghi: Chi tiết đơn thuê theo từng máy; quantity luôn 1, unit_number duy nhất trong đơn.
- Mapping/giải thích: rental_order_items.id, rental_order_id, variant_id, unit_number; product_id/sku/giá/số ngày join rental_orders; line_total là unit_rental_fee snapshot. Nếu thuê 2 máy có 2 dòng, không nhân số lượng 2 lần.
- Cột: `rental_item_id`, `rental_order_id`, `product_id`, `sku`, `daily_price`, `rental_days`, `quantity`, `line_total`, `variant_id`, `unit_number`, `monthly_price`.
- Số ô rỗng hợp lệ: Không có ô trống.

#### product_reviews.csv

- Cấp độ bản ghi: Đánh giá đã mua, một dòng mỗi order_item_id đã hoàn tất.
- Mapping/giải thích: product_reviews.id, customer_id, order_item_id, rating, created_at→review_date, is_visible; review_status = VISIBLE/HIDDEN, product_id/variant_id/sku join qua order_items. Chỉ tính điểm trung bình đánh giá đang hiển thị.
- Cột: `review_id`, `customer_id`, `product_id`, `rating`, `review_date`, `review_status`, `order_item_id`, `variant_id`, `sku`, `is_visible`, `is_deleted`.
- Số ô rỗng hợp lệ: Không có ô trống.

#### order_status_history.csv

- Cấp độ bản ghi: Lịch sử từng bước xử lý đơn bán, dùng mốc hoàn tất lần đầu.
- Mapping/giải thích: order_status_history.id, order_id, status, from_status, changed_at, actor_role, is_deleted. Bỏ changed_by (ID nhân viên).
- Cột: `history_id`, `order_id`, `from_status`, `status`, `changed_at`, `actor_role`, `is_deleted`.
- Số ô rỗng hợp lệ: from_status: 2000

#### payments.csv

- Cấp độ bản ghi: Ledger thanh toán tổng hợp; một payment initial cho mỗi đơn bán hoặc thuê.
- Mapping/giải thích: payments.id, order_id hoặc rental_order_id (duy nhất một bên có giá trị), payment_code, payment_method, payment_purpose, amount, status, paid_at, created_at, is_deleted. amount là số tiền theo giao dịch, không tự hiểu là tiền đã thực thu. Không chứa provider ID, mã sao kê thật hay credential.
- Cột: `payment_id`, `order_id`, `rental_order_id`, `payment_code`, `payment_method`, `payment_purpose`, `amount`, `status`, `paid_at`, `created_at`, `is_deleted`.
- Số ô rỗng hợp lệ: rental_order_id: 2000; paid_at: 192; order_id: 300

#### order_return_requests.csv

- Cấp độ bản ghi: Yêu cầu trả hàng, gồm ca đã hoàn, từ chối và đang chờ xử lý.
- Mapping/giải thích: order_return_requests.id, order_id, customer_id, status, severity, created_at, received_at, updated_at. Chỉ có một yêu cầu/đơn.
- Cột: `return_request_id`, `order_id`, `customer_id`, `status`, `severity`, `created_at`, `received_at`, `updated_at`.
- Số ô rỗng hợp lệ: received_at: 32; severity: 5

#### order_return_request_items.csv

- Cấp độ bản ghi: Dòng hàng được yêu cầu trả; dùng tính hoàn tiền và xác minh số lượng nhập lại.
- Mapping/giải thích: order_return_request_items.id, return_request_id, order_item_id, quantity, resalable_quantity, created_at. Ô resalable_quantity trống nếu chưa nhận/không hoàn.
- Cột: `return_request_item_id`, `return_request_id`, `order_item_id`, `quantity`, `resalable_quantity`, `created_at`.
- Số ô rỗng hợp lệ: resalable_quantity: 35

#### order_simulated_refunds.csv

- Cấp độ bản ghi: Sổ hoàn tiền SALE do trả hàng, một refund mỗi đơn, số tiền dương.
- Mapping/giải thích: order_simulated_refunds.id, order_id, return_request_id, payment_id, amount, status SIMULATED, created_at. Không bao gồm hoàn cọc/hoàn đơn hủy trước khi ghi nhận SALE.
- Cột: `refund_id`, `order_id`, `return_request_id`, `payment_id`, `amount`, `status`, `created_at`.
- Số ô rỗng hợp lệ: Không có ô trống.

#### rental_configs.csv

- Cấp độ bản ghi: 40 cấu hình SKU có thể cho thuê và kho thuê tách biệt.
- Mapping/giải thích: rental_configs.id, variant_id, is_enabled, daily_price, monthly_price, deposit_amount, late_fee_per_day, min_days, max_days, rental_pool_quantity, rental_on_hand_quantity, updated_at; product_id và sku join tại cấp SKU.
- Cột: `rental_config_id`, `variant_id`, `product_id`, `sku`, `is_enabled`, `daily_price`, `monthly_price`, `deposit_amount`, `late_fee_per_day`, `min_days`, `max_days`, `rental_pool_quantity`, `rental_on_hand_quantity`, `updated_at`.
- Số ô rỗng hợp lệ: Không có ô trống.

#### inventory_movements.csv

- Cấp độ bản ghi: Log nhập, xuất, giữ/nhả tồn, nhận hàng trả, chuyển kho thuê, giao/thu thuê.
- Mapping/giải thích: inventory_movements.id, variant_id, order_item_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, created_at; rental_order_id, stock_scope, product_id, sku, performed_by_name trường phân tích bổ sung. Log RENTAL_* (OUT/RETURN) chỉ đổi tồn thuê, RENTAL_POOL_IN giảm tồn bán.
- Cột: `movement_id`, `variant_id`, `product_id`, `sku`, `order_item_id`, `rental_order_id`, `movement_type`, `quantity_change`, `quantity_before`, `quantity_after`, `reference_code`, `stock_scope`, `created_at`, `performed_by_name`.
- Số ô rỗng hợp lệ: order_item_id: 1006; rental_order_id: 4839

#### vouchers.csv

- Cấp độ bản ghi: 12 voucher theo tháng, một tháng một chiến dịch.
- Mapping/giải thích: vouchers.id, code, discount_type, discount_value, min_order_amount, max_discount, starts_at, ends_at, usage_limit, used_count, is_active; voucher_status tính như voucher-service.php (RUNNING/ENDED). Chỉ đơn không hủy giữ lượt.
- Cột: `voucher_id`, `code`, `discount_type`, `discount_value`, `min_order_amount`, `max_discount`, `starts_at`, `ends_at`, `usage_limit`, `used_count`, `is_active`, `voucher_status`.
- Số ô rỗng hợp lệ: max_discount: 6

#### decision_events.csv

- Cấp độ bản ghi: Lượt chạy FitCheck và TCO; khóa request_key duy nhất.
- Mapping/giải thích: decision_events.id, request_key, user_id, event_type, fit_result, created_at. TCO không có fit_result; các FitCheck hợp lệ FIT/NEEDS_CHECK/NOT_FIT.
- Cột: `decision_event_id`, `request_key`, `user_id`, `event_type`, `fit_result`, `created_at`.
- Số ô rỗng hợp lệ: fit_result: 517

#### care_tasks.csv

- Cấp độ bản ghi: Tác vụ bảo trì mẫu (mỗi thiết bị mẫu một chu kỳ), phục vụ số lượng hoàn thành/hoãn.
- Mapping/giải thích: care_tasks.status, original_due_date, due_date, completed_at, updated_at, created_at, cycle_number; các khóa order_item_id, customer_id, product_id, variant_id, unit_number là projection qua owned_devices. Không phải toàn bộ bảng care_tasks/owned_devices/care_rules và không dùng để import trực tiếp.
- Cột: `care_task_id`, `order_item_id`, `customer_id`, `product_id`, `variant_id`, `unit_number`, `cycle_number`, `original_due_date`, `due_date`, `status`, `completed_at`, `updated_at`, `created_at`.
- Số ô rỗng hợp lệ: completed_at: 175

#### installation_checklists.csv

- Cấp độ bản ghi: Checklist FIT-02 có/không có lần hoàn thành đầu tiên, một ngữ cảnh khách/sản phẩm (room_scope=0 giả định).
- Mapping/giải thích: installation_checklists.id, customer_id, product_id, first_completed_at, created_at, updated_at; không sinh rooms hoặc JSON checklist chi tiết.
- Cột: `checklist_id`, `customer_id`, `product_id`, `first_completed_at`, `created_at`, `updated_at`.
- Số ô rỗng hợp lệ: first_completed_at: 96

#### repair_requests.csv

- Cấp độ bản ghi: Yêu cầu bảo hành/sửa chữa mô phỏng của thiết bị khách đã mua, phục vụ WAR-08.
- Mapping/giải thích: repair_requests.id, status, created_at, completed_at, is_deleted, customer_id; order_item_id/product_id/variant_id/unit_number là projection qua thiết bị/phiếu bảo hành. Chưa bao gồm đủ warranty, kỹ thuật viên, báo giá/hẹn/ảnh của workflow; dùng phân tích trạng thái và thời gian.
- Cột: `repair_request_id`, `customer_id`, `order_item_id`, `product_id`, `variant_id`, `unit_number`, `status`, `created_at`, `completed_at`, `is_deleted`.
- Số ô rỗng hợp lệ: completed_at: 45

#### dashboard_monthly.csv

- Cấp độ bản ghi: 12 tháng tổng hợp đã tính và đối chiếu từ các bảng chi tiết, thuận tiện làm biểu đồ.
- Mapping/giải thích: Projection phân tích, không phải bảng MySQL. Tháng đặt từ order_date/placed_at; tháng SALE theo completed_at; REFUND theo created_at; doanh thu thuê theo closed_at; đánh giá chỉ VISIBLE. Tỷ lệ not_fit_rate dạng 0–1. purchasing_customers là DISTINCT trong mỗi tháng, không cộng thành khách duy nhất cả kỳ.
- Cột: `month`, `placed_orders`, `completed_orders`, `sale_orders`, `cancelled_orders`, `gross_sales_vnd`, `refund_count`, `refunds_vnd`, `net_revenue_vnd`, `average_order_value_vnd`, `purchasing_customers`, `sold_units`, `new_customers`, `rental_orders_placed`, `rental_orders_closed`, `rental_revenue_vnd`, `rental_deposit_held_for_closed_vnd`, `rental_deposit_refunded_vnd`, `visible_reviews`, `average_rating`, `fit_checks`, `not_fit_rate`, `tco_calculations`, `care_completed`, `care_postponed`, `installation_checklists_completed`.
- Số ô rỗng hợp lệ: Không có ô trống.


## 4. Quy tắc sinh dữ liệu và giả định kinh doanh

1. **Catalog**: 14 nhóm đồ gia dụng có tên/slug đối chiếu seed 003 và 012; đủ 20 sản phẩm cho từng nhóm lõi tủ lạnh, máy giặt, máy lạnh. 200 sản phẩm/240 SKU; 40 sản phẩm có hai biến thể; model, giá/cost, bảo hành, thương hiệu là demo. Tất cả sản phẩm được tạo vào ngày đầu kỳ. Sản phẩm INACTIVE được giả định ngừng bán trong 30 ngày cuối; dữ liệu lịch sử vẫn giữ. Không dùng giá vốn mô phỏng làm lợi nhuận báo cáo thật.
2. **Khách và đơn**: 400 khách giả lập, phân bố thành phố/tuổi/giới tính ngẫu nhiên có trọng số; đăng ký trước hoặc cùng ngày giao dịch; một số khách DISABLED là trạng thái hiện tại, không phải trạng thái lịch sử. Đơn có giỏ 1–5 SKU và số lượng phù hợp hộ gia đình; bán hàng tăng vào cuối năm, điều hòa/quạt tăng mùa nóng. Đơn chưa hoàn thành tập trung cuối kỳ. Các tỷ trọng chỉ là giả định, không rút từ mẫu thực tế.
3. **Giá/thanh toán**: giá sản phẩm cố định cả kỳ, snapshot đơn; line_total=quantity×unit_price, subtotal=SUM(line_total), voucher một đơn, total_amount=subtotal−discount_amount+shipping_fee. Không áp giảm giá dòng hàng ngoài voucher cấp đơn. Phí giao giả định 35.000 VNĐ, miễn phí khi subtotal từ 2 triệu (thuê xét rental_subtotal) vì .env.example không chốt mức thật. Phương thức bán COD, VNPAY và BANK_TRANSFER đúng code hiện tại; thuê COD/VNPAY. COD thu khi DELIVERED; BANK_TRANSFER/VNPAY thanh toán trước xác nhận; đơn hủy không ghi nhận SALE. Đơn chuyển khoản hủy nhưng chưa đối soát vẫn PENDING, không xem là đã thu. Không phát sinh giao dịch thật hoặc gọi VNPay. Do đơn COD tối đa dưới 100 triệu, không phát sinh chính sách cọc COD >100 triệu của migration 029; cột deposit_amount=0 và deposit_status=NOT_REQUIRED.
4. **Doanh thu bán**: ghi gross tại lần đầu COMPLETED, payment thuộc PAID/REFUNDED/PARTIALLY_REFUNDED; hoàn tiền giảm trong kỳ ghi ledger. Đơn hủy hoặc chưa COMPLETED không có doanh thu, dù tiền đã thu. Trả hàng 14 ngày từ khi giao (mặc định tài liệu); mô phỏng hoàn toàn bộ và hoàn một phần theo quy tắc phân bổ voucher, làm tròn nửa lên. Toàn bộ hoàn total_amount gồm shipping; một phần chỉ giá trị trả trừ voucher phân bổ. Không trừ hoàn thêm lần nữa từ dòng hàng, cũng không tính gross từ tổng payments.amount. Không tạo doanh thu giả từ tiền đang chờ.
5. **Kho bán**: RESERVE tại checkout giảm tồn khả dụng; RELEASE khi hủy một lần, CONSUMED khi SHIP không trừ lần hai. Chỉ RETURN_RESTOCK cho số lượng được kiểm là bán lại được. Các log nhập/xuất bổ sung mô phỏng bổ sung hàng, đợt kiểm kê cuối kỳ. Snapshot inventory physical = available+reserved; products.stock_quantity = sellable available, chính là field SQL ReportModel sử dụng. Kho thuê không cộng vào hàng bán.
6. **Thuê**: đúng 1 SKU/đơn, 1–2 máy; ngày tính bao gồm cả start/end (end−start+1). 40 SKU thuê, pool 3–5 máy/SKU, giữ chỗ gồm 1 ngày đệm vệ sinh, xử lý quá hạn đến ngày snapshot; kiểm tra lịch không vượt công suất. Giá/ngày, giá/tháng, giá cọc và phí trễ mô phỏng; min_days=1, max_days=60 (schema cho phép; seed có min_days khác). Nếu thuê ≥30 ngày, unit fee=floor(days/30)×monthly_price+(days%30)×daily_price; còn lại daily×days. rental_total chỉ phí thuê cơ bản; total_amount gồm thêm cọc và giao. Phí trễ=ngày trễ×fee_per_day×quantity; hoàn cọc=max(0,cọc−phí trễ−phí hỏng), nợ=max(0,phí trễ+phí hỏng−cọc). RETURNED/INSPECTED có giá trị dự kiến hoàn chưa chắc hoàn thật; CLOSED là đã quyết toán. CANCELLED loại khỏi revenue; nếu đã thu và hủy thì trạng thái REFUNDED, không ghi doanh thu. Khi cần dự đoán dòng tiền, phân biệt payment status và paid_at với số tiền báo giá. Không mô phỏng gia hạn hay write-off, vì vậy extension/major damage/debt collection lịch sử không có đủ. Không tích hợp rental reporting API.
7. **Doanh thu thuê**: đây là định nghĩa phân tích đề xuất, chưa phải ReportModel: chỉ ghi `rental_total` theo `closed_at` của đơn CLOSED, không ghi cọc, phí vận chuyển, phí trễ, bồi thường hỏng hoặc khoản thu nợ vào doanh thu thuê. Tách riêng revenue bán và thuê. Deposit_refund_amount ở RETURNED/INSPECTED là số ước tính quyết toán, không cộng vào hoàn tiền đã trả (tính theo CLOSED riêng; đơn hủy REFUNDED có refund toàn bộ khoản thu). 
8. **Đánh giá**: 1 review/order_item_id, khách đúng chủ đơn đã hoàn tất, ngày review sau hoàn tất và rating 1–5; ẩn/hiện bằng is_visible, rating công khai chỉ VISIBLE. 
9. **Các công cụ bổ sung**: decision_events có FIT_CHECK, TCO và request_key duy nhất; care_tasks/checklist/repair_requests là tập mẫu tham chiếu đơn đã hoàn thành, không tái hiện toàn bộ bảng phụ thuộc, không dùng để insert vào database. Đơn đã trả loại thiết bị đó khỏi mẫu care/repair. FitCheck TCO không có kết quả từ thiết bị/thông số thực.
10. **Thời gian**: sử dụng kỳ cố định, không sinh DATE/TIMESTAMP ngoài 01/01–20/12/2026. Snapshot 22:30 ngày 20/12; toàn kỳ không phải tròn năm 2026. Booking buffer nội bộ có thể kéo tới sau snapshot nhưng không có giao dịch ngoài ngày 20/12. Voucher đang chạy ngày 20/12 kết thúc 23:59 cùng ngày. 
11. **Không tự suy đoán schema**: tất cả tên trường gốc được đối chiếu từ snapshot source; các file/cột alias, projection hoặc giả định được nêu rõ. Báo cáo phân tích có thể sử dụng CSV trực tiếp, nhưng không dùng LOAD DATA/seed/import trực tiếp vì không đủ cột/FK hệ thống như mật khẩu, địa chỉ, mã shipment, staff, warranty, room, JSON, idempotency, payment_events và audit.

## 5. Hướng dẫn sử dụng cho Dashboard và báo cáo

### Quan hệ dữ liệu

- Join orders → customers theo customer_id; order_items → orders theo order_id; order_items → products theo variant_id (hoặc sku).
- Join inventory → products theo variant_id, lọc stock_scope=SALE nếu cần hàng bán; rental_configs → products theo variant_id.
- Join rental_items → rental_orders theo rental_order_id, rental_items → products theo variant_id; payments có đúng một trong order_id và rental_order_id.
- Join reviews → order_items theo order_item_id; reviews → customers theo customer_id và products theo variant_id.
- Join order_status_history → orders theo order_id; tránh nhân dòng khi cộng tiền; xác định MIN(changed_at) cho COMPLETED trước. Refunds → orders theo order_id; return_request_items → return_requests, order_items.
- Join care / repair → order_items theo order_item_id; checklist chỉ liên kết tập product_id duy nhất (deduplicate product master), tránh nhân hai SKU.
- Nếu làm Power BI: tách DimProduct từ products.csv bằng DISTINCT product_id/product_name/category_id/category_name/brand_id/brand_name/product_code; DimSKU giữ variant_id duy nhất. Dùng date dimension; quan hệ ngày đặt, mốc hoàn tất, hoàn tiền và thuê đóng đơn theo đúng metric. Nếu chỉ cần biểu đồ tháng, dùng dashboard_monthly.csv (12 dòng); không cộng khách distinct, rating trung bình hoặc tỷ lệ theo tháng để ra chỉ số năm.

### KPI/biểu đồ có thể dựng ngay

| Nhóm bài toán | KPI / biểu đồ | Cách tính |
|---|---|---|
| DASH-01 bán hàng | Doanh thu thuần 7 ngày, 28 ngày, quý, tháng; AOV, đơn đặt/hoàn tất, khách mua/sản phẩm bán | ReportModel như mục 2.3; AOV = gross / saleOrders làm tròn nửa lên; nếu mẫu số 0 để trống |
| Đơn hàng | Thanh ngang theo trạng thái, tỷ lệ hủy, tỷ lệ hoàn tất | Đếm theo order_date và status hiện tại; tỷ lệ = số đơn tương ứng/số đặt trong kỳ |
| Sản phẩm | Top 5 bán chạy, danh mục/thương hiệu, giá trị dòng hàng, lượng sản phẩm | SUM(quantity), SUM(line_total) của đơn COMPLETED; group product_id/category/brand; không gọi doanh thu dòng hàng là doanh thu thuần sau hoàn |
| Thanh toán | Cơ cấu COD/VNPAY/BANK_TRANSFER, PAID/UNPAID/PENDING/FAILED/REFUNDED/PARTIALLY_REFUNDED | Count orders theo method/status; amount đã thu cần paid_at và trạng thái, không SUM tất cả ledger.amount |
| Tồn kho | Tổng SKU bán, tồn thấp/hết, stock theo kho, hoạt động nhập xuất, tồn khả dụng | Lọc scope, dùng snapshot; SKU active tồn bán ≤ ngưỡng; 0 là hết. Không cộng product physical và kho thuê thành tồn bán |
| Cho thuê | Đơn thuê đặt/đóng, đang thuê, quá hạn; doanh thu thuê riêng; tiền cọc hoàn; lịch trống | CLOSED theo closed_at; DELIVERED/OVERDUE là máy đã giao; DEPOSIT_HELD/hoàn cọc tách biệt; lịch từ start/end+đệm |
| Khách | Khách mới, khách đã mua, khách quay lại (≥2 đơn completed), địa lý và độ tuổi mô phỏng | registration_date, customer_id DISTINCT; lấy order_status=COMPLETED; phân bố demographic không phải khách thật |
| Reviews | Điểm sao, phân bố sao/các nhóm sản phẩm, tỷ lệ ẩn | rating 1–5; avg chỉ is_visible=1 |
| FitCheck/TCO và chăm sóc | FitCheck, NOT_FIT rate, TCO, care_completed/postponed, checklist lần đầu | Theo đúng field + mốc nguồn mục 2.3. Không có mẫu số SLA bảo trì |
| Voucher, bảo hành | Voucher RUNNING, repair status, open count, avg handling hours | Voucher snapshot; repair_requests đã có completed_at thì lấy chênh phút/60 |

## 6. Kết quả kiểm tra (đã chạy trên file CSV sau khi ghi)

Kiểm tra bằng Python CSV, tổng hợp độc lập từ các file đã lưu và đối chiếu byte source archive. Tất cả điều kiện sau PASS:

- 21 CSV, 30.715 dòng (không header), header/độ rộng dòng hợp lệ; PK hoặc khóa mức SKU/composite duy nhất, không có bản ghi trùng. products.csv có 200 product_id nhưng 240 variant_id/SKU, việc product_id lặp theo biến thể là chủ ý.
- Không có null ở trường khóa/giá/số lượng bắt buộc; ô rỗng hợp lệ được liệt kê theo file ở mục 3.
- Khóa ngoại khách, sản phẩm, SKU, đơn, chi tiết, payment, refund, return, review, history, config, movement, task/repair/checklist hợp lệ; không có key mồ côi trong phạm vi các CSV cung cấp.
- Tổng tiền từng dòng và đơn, voucher, phí vận chuyển, trạng thái thanh toán/paid_at, chuỗi trạng thái giao hàng, hoàn tiền toàn/một phần và ngày ghi ledger khớp; không có SALE cho đơn hủy.
- Tất cả ngày nằm trong kỳ; khách đăng ký trước giao dịch; lịch sử hoàn tất ăn khớp completed_at; review sau hoàn tất; yêu cầu trả trong cửa sổ 14 ngày.
- Replay 5.354 log kho hợp lệ, không tồn âm. Giữ/nhả tồn mỗi dòng đúng một lần, số lượng restock khớp hàng trả, snapshot khớp replay; pool thuê riêng không vượt công suất booking và phí thuê/cọc tính đúng công thức.
- Tổng hợp theo tháng so khớp orders, order_status_history, refunds, order_items, customers, rental_orders; đã xác minh period recognition cho từng tháng. 582 file gốc được so sánh byte với ZIP nguồn không đổi.

### Số kiểm chứng toàn kỳ (CHỈ DỮ LIỆU MÔ PHỎNG)

| Chỉ số | Kết quả |
|---|---:|
| Đơn bán đã đặt | 2.000 |
| Đơn bán hoàn tất | 1.805 |
| Đơn bán hủy | 144 |
| Khách mua DISTINCT cả kỳ | 315 |
| Số lượng bán (theo ReportModel, chưa trừ trả) | 4.023 |
| Doanh thu bán ghi nhận (gross) | 16.731.579.000 VNĐ |
| Hoàn tiền mô phỏng (68 giao dịch) | 487.804.553 VNĐ |
| Doanh thu bán thuần | 16.243.774.447 VNĐ |
| AOV gross | 9.269.573 VNĐ |
| SKU đang hoạt động tồn ≤ ngưỡng | 77 |
| SKU hết hàng trong nhóm cảnh báo | 10 |
| Đơn thuê | 300 |
| Đơn thuê đóng (CLOSED) | 242 |
| Phí thuê cơ bản ghi nhận theo giả định CLOSED, không gồm cọc | 496.990.000 VNĐ |

## 7. Giới hạn còn lại

- Chưa kiểm tra DB đang chạy, chưa import vào Dashboard hiện hữu; backend hiện đọc MySQL, không tự đọc folder CSV. Tệp này dùng ngay cho Excel/Power BI/Tableau hoặc tạo báo cáo offline. Muốn hiển thị trên React/PHP hiện hành cần một nhiệm vụ tích hợp riêng có sự đồng ý; không làm trong task này.
- Không có session/cart clickstream, funnel checkout, chi phí marketing, doanh thu theo thời điểm thực thu ngân hàng, báo cáo thuế/kế toán, vận chuyển thời gian thực, đầy đủ ledger payment_events hoặc nhật ký hội thoại/audit; không thể đo conversion, CAC, ROI, profitability thực.
- Không có giá vốn lịch sử thật hoặc cấu hình kho vật lý, không có doanh thu thuê API tổng hợp chính thức. Không có quan sát thực tế để kết luận xu hướng thị trường hay hiệu quả HomeCare.
- Không có dữ liệu đầy đủ sự kiện chuyển trạng thái rental, extension, repair status history, warranty, device/care_rule IDs, room_profile hay JSON checklist. Bảo hành/chăm sóc chỉ các trường phân tích đã đối chiếu, không thay module nghiệp vụ. Không đặt careCompletionRate thành 0 hoặc giả định một mẫu số chưa duyệt.
- Mọi số tiền/đặc điểm nhân khẩu và phân bố là mô phỏng. Cần ghi chú “Dữ liệu mô phỏng” trên biểu đồ/khi thuyết trình.

