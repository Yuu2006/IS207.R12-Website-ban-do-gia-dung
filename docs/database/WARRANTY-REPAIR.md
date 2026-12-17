# Cơ sở dữ liệu bảo hành và sửa chữa (migration 028)

Dùng lại các bảng baseline `warranties`, `repair_requests`, `repair_media`, `repair_status_history`, `repair_quotes`, `repair_quote_items`, `repair_work_logs`; migration `server/db/migrations/028_warranty_repair.sql` chỉ **thêm** cột, chỉ mục, ràng buộc và một bảng mới (không DROP bảng, không xóa dữ liệu). API: [WARRANTY-REPAIR.md](../api/WARRANTY-REPAIR.md).

```mermaid
erDiagram
    owned_devices ||--o{ warranties : "owned_device_id (thế hệ 1, 2, …)"
    order_items ||--o{ warranties : "order_item_id + unit_number + generation"
    warranties ||--o| warranties : "replaced_from_id"
    warranties ||--o{ repair_requests : "warranty_id (một yêu cầu mở)"
    users ||--o{ repair_requests : "customer_id / assigned_technician_id"
    addresses ||--o{ repair_requests : "address_id (+ service_address chụp)"
    repair_requests ||--o{ repair_status_history : "from → to, người, vai trò"
    repair_requests ||--o{ repair_media : "ảnh lỗi"
    repair_requests ||--o{ repair_work_logs : "nhật ký kỹ thuật viên"
    repair_requests ||--o{ repair_quotes : "báo giá"
    repair_quotes ||--o{ repair_quote_items : "dòng chi phí"
    repair_requests }o--o| inventory_movements : "replacement_movement_id"
    repair_requests }o--o| warranties : "replacement_warranty_id"
```

## Thay đổi theo bảng

| Bảng | Thêm | Ràng buộc / chỉ mục chính |
| --- | --- | --- |
| `warranties` | `owned_device_id` (FK `owned_devices`), `generation`, `replaced_from_id` (FK chính nó), `active_device_id` (cột sinh = `owned_device_id` khi `status='ACTIVE'`) | `uq_warranty_unit_generation (order_item_id, unit_number, generation)` thay khóa cũ `(order_item_id, unit_number)`; `uq_warranty_active_device` ⇒ tối đa **một phiếu ACTIVE mỗi thiết bị**; `idx_warranty_customer`. `status`: `ACTIVE` / `REPLACED`. |
| `repair_requests` | `version`, `address_id`, `service_address` (địa chỉ chụp), `paid_repair_accepted`, `appointment_date/slot`, `is_replacement`, `replacement_variant_id/movement_id/warranty_id`, `defective_received_at`, `idempotency_key`, `open_warranty_id` (cột sinh) | `uq_repair_open_warranty (open_warranty_id)` ⇒ **một yêu cầu mở mỗi phiếu** (mở = chưa `RETURNED/CANCELLED/REJECTED/CLOSED_UNREPAIRED`); `uq_repair_idempotency (customer_id, idempotency_key)`; mặc định `status = 'SUBMITTED'`; `warranty_decision`: `UNDECIDED / IN_WARRANTY / OUT_OF_WARRANTY`. |
| `repair_status_history` | `from_status`, `actor_role` | `idx_repair_history_request`. |
| `repair_work_logs` | `minutes_spent` | `idx_repair_work_request`. |
| `repair_media` | — | `idx_repair_media_request`; `file_url` là đường dẫn tương đối `/uploads/repairs/…`. |
| `warranty_lookup_attempts` (mới) | `ip_address`, `created_at` | `idx_warranty_lookup_ip_time`; giới hạn tra cứu công khai theo IP, bản ghi cũ hơn 1 ngày bị dọn khi ghi mới. |

Báo giá dùng `repair_quotes` (`total_amount` DECIMAL(14,2), `status`: `PENDING/ACCEPTED/REJECTED`) và `repair_quote_items` (`item_type = 'SERVICE'`, `unit_price`, `line_total`); tổng do backend cộng. Các bảng `repair_appointments`, `technician_unavailability`, `repair_service_reviews`, `payments.repair_request_id` của baseline vẫn không dùng.

## Dữ liệu và áp dụng

- Migration kết thúc bằng `INSERT … SELECT` tạo phiếu `BH-YYYYMMDD-<id thiết bị dạng base36>` cho mọi `owned_devices` có `warranty_months_snapshot > 0` chưa có phiếu (ngày bắt đầu = `warranty_start_date` hoặc ngày hoàn tất theo giờ Việt Nam); chạy lại không trùng.
- Từ nay phiếu được tạo trong `MysqlDeviceCareCompletion` cùng transaction hoàn tất đơn (mã `BH-YYYYMMDD-XXXXXX` ngẫu nhiên).
- Vai trò nằm ở `users.role VARCHAR(20)` nên **không cần đổi schema** để thêm `TECHNICIAN`.
- Seed `017_warranty_repair.sql`: tài khoản `technician.homecare@gmail.com` (mật khẩu demo chung), phiếu cho thiết bị tạo sau migration và 3 yêu cầu `SC-DEMO-0001..0003` ở các trạng thái `SUBMITTED` / `ASSIGNED` / `REPAIRING`.
- `ALTER TABLE` trên bảng đã có dữ liệu khóa bảng trong lúc chạy; sao lưu trước khi `migrate` (xem `server/db/README.md`).
