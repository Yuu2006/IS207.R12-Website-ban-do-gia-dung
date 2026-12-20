-- Gộp dữ liệu mô phỏng từ homecare_dashboard_sample vào household_ecommerce.
-- Chạy trong một transaction. Nếu lỗi, mysql dừng và session đóng nên giao dịch tự rollback.
-- Điều kiện: đã sao lưu household_ecommerce; household đã có migration 029; sample đã nạp import-dashboard-sample.php.
-- ID mẫu được cộng offset = MAX(id) hiện có của bảng đích, nên không đụng dữ liệu cũ.
-- Danh mục (slug) và thương hiệu (name) trùng thì dùng lại bản ghi có sẵn. Mã sản phẩm, SKU, mã đơn, voucher... đã kiểm tra không trùng.
-- Khách mẫu: sample users.id 1001..1400 -> household users.id (id - 1000 + MAX). Staff lấy theo email.

START TRANSACTION;
USE household_ecommerce;

SET @admin = (SELECT id FROM household_ecommerce.users WHERE email = 'admin.homecare@gmail.com');
SET @wh = (SELECT id FROM household_ecommerce.users WHERE email = 'warehouse.homecare@gmail.com');
SET @o_users = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.users);
SET @o_brands = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.brands);
SET @o_cats = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.categories);
SET @o_products = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.products);
SET @o_variants = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.product_variants);
SET @o_vouchers = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.vouchers);
SET @o_orders = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.orders);
SET @o_items = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.order_items);
SET @o_hist = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.order_status_history);
SET @o_rc = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.rental_configs);
SET @o_rentals = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.rental_orders);
SET @o_ri = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.rental_order_items);
SET @o_pay = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.payments);
SET @o_ret = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.order_return_requests);
SET @o_reti = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.order_return_request_items);
SET @o_refund = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.order_simulated_refunds);
SET @o_mov = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.inventory_movements);
SET @o_rev = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.product_reviews);
SET @o_dec = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.decision_events);
SET @o_chk = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.installation_checklists);
SET @o_care = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.care_rules);
SET @o_od = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.owned_devices);
SET @o_war = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.warranties);
SET @o_rr = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.repair_requests);
SET @o_ct = (SELECT COALESCE(MAX(id), 0) FROM household_ecommerce.care_tasks);

-- 1. Thương hiệu và danh mục: dùng lại nếu trùng, thêm mới nếu không
CREATE TEMPORARY TABLE tmap_brand (old_id BIGINT PRIMARY KEY, new_id BIGINT NOT NULL);
INSERT INTO tmap_brand (old_id, new_id)
  SELECT sb.id, COALESCE(hb.id, sb.id + @o_brands)
  FROM homecare_dashboard_sample.brands sb
  LEFT JOIN household_ecommerce.brands hb ON hb.name COLLATE utf8mb4_unicode_ci = sb.name;
INSERT INTO household_ecommerce.brands (id, name, logo_url, description, is_active)
  SELECT t.new_id, sb.name, sb.logo_url, sb.description, sb.is_active
  FROM tmap_brand t JOIN homecare_dashboard_sample.brands sb ON sb.id = t.old_id
  WHERE t.new_id > @o_brands;

CREATE TEMPORARY TABLE tmap_cat (old_id BIGINT PRIMARY KEY, new_id BIGINT NOT NULL);
INSERT INTO tmap_cat (old_id, new_id)
  SELECT sc.id, COALESCE(hc.id, sc.id + @o_cats)
  FROM homecare_dashboard_sample.categories sc
  LEFT JOIN household_ecommerce.categories hc ON hc.slug COLLATE utf8mb4_unicode_ci = sc.slug;
INSERT INTO household_ecommerce.categories (id, parent_id, name, slug, sort_order, is_active)
  SELECT t.new_id, NULL, sc.name, sc.slug, sc.sort_order, sc.is_active
  FROM tmap_cat t JOIN homecare_dashboard_sample.categories sc ON sc.id = t.old_id
  WHERE t.new_id > @o_cats;

-- 2. Sản phẩm, biến thể, voucher
INSERT INTO household_ecommerce.products (id, category_id, brand_id, product_code, name, slug, description, specifications, power_watts, capacity_liters, warranty_months, is_active, created_at)
  SELECT p.id + @o_products, tc.new_id, tb.new_id, p.product_code, p.name, p.slug, p.description, p.specifications, p.power_watts, p.capacity_liters, p.warranty_months, p.is_active, p.created_at
  FROM homecare_dashboard_sample.products p
  JOIN tmap_cat tc ON tc.old_id = p.category_id
  JOIN tmap_brand tb ON tb.old_id = p.brand_id;

INSERT INTO household_ecommerce.product_variants (id, product_id, sku, variant_name, price, sale_price, stock_quantity, low_stock_threshold, is_active, created_at)
  SELECT v.id + @o_variants, v.product_id + @o_products, v.sku, v.variant_name, v.price, v.sale_price, v.stock_quantity, v.low_stock_threshold, v.is_active, v.created_at
  FROM homecare_dashboard_sample.product_variants v;

INSERT INTO household_ecommerce.vouchers (id, code, discount_type, discount_value, min_order_amount, max_discount, starts_at, ends_at, usage_limit, used_count, is_active, per_customer_limit)
  SELECT v.id + @o_vouchers, v.code, v.discount_type, v.discount_value, v.min_order_amount, v.max_discount, v.starts_at, v.ends_at, v.usage_limit, v.used_count, v.is_active, v.per_customer_limit
  FROM homecare_dashboard_sample.vouchers v;

-- 3. Khách hàng và địa chỉ
INSERT INTO household_ecommerce.users (id, full_name, email, phone, birth_date, password_hash, role, status, created_at)
  SELECT u.id - 1000 + @o_users, u.full_name, u.email, u.phone, u.birth_date, u.password_hash, u.role, u.status, u.created_at
  FROM homecare_dashboard_sample.users u
  WHERE u.id >= 1001;

INSERT INTO household_ecommerce.addresses (user_id, recipient_name, phone, address_line, ward, district, province, is_default)
  SELECT a.user_id - 1000 + @o_users, a.recipient_name, a.phone, a.address_line, a.ward, a.district, a.province, a.is_default
  FROM homecare_dashboard_sample.addresses a
  WHERE a.user_id >= 1001;

-- 4. Đơn bán, dòng hàng, lịch sử
INSERT INTO household_ecommerce.orders (id, order_code, customer_id, voucher_id, recipient_name, recipient_phone, shipping_address, delivery_method, subtotal, discount_amount, shipping_fee, total_amount, payment_method, payment_status, order_status, packing_status, placed_at, created_at, inventory_state, refund_required, deposit_amount, deposit_status)
  SELECT o.id + @o_orders, o.order_code, o.customer_id - 1000 + @o_users, o.voucher_id + @o_vouchers, o.recipient_name, o.recipient_phone, o.shipping_address, o.delivery_method, o.subtotal, o.discount_amount, o.shipping_fee, o.total_amount, o.payment_method, o.payment_status, o.order_status, o.packing_status, o.placed_at, o.created_at, o.inventory_state, o.refund_required, o.deposit_amount, o.deposit_status
  FROM homecare_dashboard_sample.orders o;

INSERT INTO household_ecommerce.order_items (id, order_id, variant_id, product_name, sku, variant_name, unit_price, quantity, line_total, warranty_months, created_at, is_deleted, image_url)
  SELECT i.id + @o_items, i.order_id + @o_orders, i.variant_id + @o_variants, i.product_name, i.sku, i.variant_name, i.unit_price, i.quantity, i.line_total, i.warranty_months, i.created_at, i.is_deleted, i.image_url
  FROM homecare_dashboard_sample.order_items i;

INSERT INTO household_ecommerce.order_status_history (id, order_id, changed_by, status, note, changed_at, created_at, is_deleted, from_status, actor_role)
  SELECT h.id + @o_hist, h.order_id + @o_orders, h.changed_by, h.status, h.note, h.changed_at, h.created_at, h.is_deleted, h.from_status, h.actor_role
  FROM homecare_dashboard_sample.order_status_history h;

-- 5. Cho thuê
INSERT INTO household_ecommerce.rental_configs (id, variant_id, is_enabled, daily_price, monthly_price, deposit_amount, late_fee_per_day, min_days, max_days, rental_pool_quantity, rental_on_hand_quantity, updated_by, updated_at)
  SELECT c.id + @o_rc, c.variant_id + @o_variants, c.is_enabled, c.daily_price, c.monthly_price, c.deposit_amount, c.late_fee_per_day, c.min_days, c.max_days, c.rental_pool_quantity, c.rental_on_hand_quantity, @admin, c.updated_at
  FROM homecare_dashboard_sample.rental_configs c;

INSERT INTO household_ecommerce.rental_orders (id, rental_code, customer_id, variant_id, product_id_snapshot, product_name_snapshot, sku_snapshot, variant_name_snapshot, image_url_snapshot, quantity, start_date, end_date, rental_days, daily_price_snapshot, monthly_price_snapshot, unit_deposit_snapshot, late_fee_per_day_snapshot, min_days_snapshot, max_days_snapshot, unit_rental_fee, rental_subtotal, deposit_total, shipping_fee, total_amount, late_days, late_fee_amount, damage_fee_amount, deposit_refund_amount, amount_owed, recipient_name, recipient_phone, shipping_address, customer_note, terms_accepted_at, payment_method, payment_status, rental_status, delivered_at, returned_at, returned_date, closed_at, placed_at, is_deleted)
  SELECT r.id + @o_rentals, r.rental_code, r.customer_id - 1000 + @o_users, r.variant_id + @o_variants, r.product_id_snapshot + @o_products, r.product_name_snapshot, r.sku_snapshot, r.variant_name_snapshot, r.image_url_snapshot, r.quantity, r.start_date, r.end_date, r.rental_days, r.daily_price_snapshot, r.monthly_price_snapshot, r.unit_deposit_snapshot, r.late_fee_per_day_snapshot, r.min_days_snapshot, r.max_days_snapshot, r.unit_rental_fee, r.rental_subtotal, r.deposit_total, r.shipping_fee, r.total_amount, r.late_days, r.late_fee_amount, r.damage_fee_amount, r.deposit_refund_amount, r.amount_owed, r.recipient_name, r.recipient_phone, r.shipping_address, r.customer_note, r.terms_accepted_at, r.payment_method, r.payment_status, r.rental_status, r.delivered_at, r.returned_at, r.returned_date, r.closed_at, r.placed_at, r.is_deleted
  FROM homecare_dashboard_sample.rental_orders r;

INSERT INTO household_ecommerce.rental_order_items (id, rental_order_id, variant_id, unit_number, serial_code, handover_condition, return_condition)
  SELECT ri.id + @o_ri, ri.rental_order_id + @o_rentals, ri.variant_id + @o_variants, ri.unit_number, ri.serial_code, ri.handover_condition, ri.return_condition
  FROM homecare_dashboard_sample.rental_order_items ri;

-- 6. Thanh toán (sau đơn bán và đơn thuê)
INSERT INTO household_ecommerce.payments (id, order_id, rental_order_id, payment_purpose, repair_request_id, payment_code, provider_transaction_code, payment_method, amount, status, paid_at, created_at, is_deleted, expires_at, metadata_json)
  SELECT p.id + @o_pay, p.order_id + @o_orders, p.rental_order_id + @o_rentals, p.payment_purpose, NULL, p.payment_code, p.provider_transaction_code, p.payment_method, p.amount, p.status, p.paid_at, p.created_at, p.is_deleted, p.expires_at, p.metadata_json
  FROM homecare_dashboard_sample.payments p;

INSERT INTO household_ecommerce.voucher_usages (voucher_id, customer_id, order_id, released_at)
  SELECT u.voucher_id + @o_vouchers, u.customer_id - 1000 + @o_users, u.order_id + @o_orders, u.released_at
  FROM homecare_dashboard_sample.voucher_usages u;

-- 7. Trả hàng, hoàn tiền mô phỏng, log kho
INSERT INTO household_ecommerce.order_return_requests (id, order_id, customer_id, status, reason, issue_category, severity, triaged_by, triaged_at, manager_decided_by, manager_decided_at, decision_reason, received_by, received_at, inspection_checklist, is_deleted, created_at, updated_at)
  SELECT r.id + @o_ret, r.order_id + @o_orders, r.customer_id - 1000 + @o_users, r.status, r.reason, r.issue_category, r.severity, NULL, NULL, NULL, NULL, NULL, CASE WHEN r.received_by IS NULL THEN NULL ELSE @wh END, r.received_at, NULL, r.is_deleted, r.created_at, r.updated_at
  FROM homecare_dashboard_sample.order_return_requests r;

INSERT INTO household_ecommerce.order_return_request_items (id, return_request_id, order_item_id, quantity, resalable_quantity, created_at)
  SELECT ri.id + @o_reti, ri.return_request_id + @o_ret, ri.order_item_id + @o_items, ri.quantity, ri.resalable_quantity, ri.created_at
  FROM homecare_dashboard_sample.order_return_request_items ri;

INSERT INTO household_ecommerce.order_simulated_refunds (id, order_id, return_request_id, payment_id, amount, status, recorded_by, created_at)
  SELECT f.id + @o_refund, f.order_id + @o_orders, f.return_request_id + @o_ret, f.payment_id + @o_pay, f.amount, f.status, @wh, f.created_at
  FROM homecare_dashboard_sample.order_simulated_refunds f;

INSERT INTO household_ecommerce.inventory_movements (id, variant_id, order_item_id, movement_type, quantity_change, quantity_before, quantity_after, reference_code, note, performed_by, created_at, is_deleted)
  SELECT m.id + @o_mov, m.variant_id + @o_variants, m.order_item_id + @o_items, m.movement_type, m.quantity_change, m.quantity_before, m.quantity_after, m.reference_code, m.note, NULL, m.created_at, m.is_deleted
  FROM homecare_dashboard_sample.inventory_movements m;

-- 8. Đánh giá, FitCheck/TCO, checklist, bảo trì, bảo hành
INSERT INTO household_ecommerce.product_reviews (id, order_item_id, customer_id, rating, content, is_visible, is_deleted, created_at)
  SELECT rv.id + @o_rev, rv.order_item_id + @o_items, rv.customer_id - 1000 + @o_users, rv.rating, rv.content, rv.is_visible, rv.is_deleted, rv.created_at
  FROM homecare_dashboard_sample.product_reviews rv;

INSERT INTO household_ecommerce.decision_events (id, request_key, user_id, event_type, fit_result, created_at)
  SELECT d.id + @o_dec, d.request_key, d.user_id - 1000 + @o_users, d.event_type, d.fit_result, d.created_at
  FROM homecare_dashboard_sample.decision_events d;

INSERT INTO household_ecommerce.installation_checklists (id, customer_id, product_id, room_profile_id, template_version, checks_json, version, first_completed_at, reference_photo_url, created_at, updated_at)
  SELECT c.id + @o_chk, c.customer_id - 1000 + @o_users, c.product_id + @o_products, NULL, c.template_version, c.checks_json, c.version, c.first_completed_at, NULL, c.created_at, c.updated_at
  FROM homecare_dashboard_sample.installation_checklists c;

INSERT INTO household_ecommerce.care_rules (id, category_id, product_id, rule_key, title, instructions, first_due_days, interval_days, status, version, updated_by)
  SELECT c.id + @o_care, tc.new_id, NULL, c.rule_key, c.title, c.instructions, c.first_due_days, c.interval_days, c.status, c.version, @admin
  FROM homecare_dashboard_sample.care_rules c
  JOIN tmap_cat tc ON tc.old_id = c.category_id;

INSERT INTO household_ecommerce.owned_devices (id, customer_id, order_item_id, unit_number, product_id, variant_id, product_name_snapshot, sku_snapshot, purchased_at, completed_at, warranty_months_snapshot, warranty_start_date, serial_number, manual_url, status)
  SELECT d.id + @o_od, d.customer_id - 1000 + @o_users, d.order_item_id + @o_items, d.unit_number, d.product_id + @o_products, d.variant_id + @o_variants, d.product_name_snapshot, d.sku_snapshot, d.purchased_at, d.completed_at, d.warranty_months_snapshot, d.warranty_start_date, d.serial_number, d.manual_url, d.status
  FROM homecare_dashboard_sample.owned_devices d;

INSERT INTO household_ecommerce.warranties (id, warranty_code, order_item_id, unit_number, generation, customer_id, owned_device_id, serial_number, purchase_date, starts_at, expires_at, status, registered_at, is_deleted, replaced_from_id)
  SELECT w.id + @o_war, w.warranty_code, w.order_item_id + @o_items, w.unit_number, w.generation, w.customer_id - 1000 + @o_users, w.owned_device_id + @o_od, w.serial_number, w.purchase_date, w.starts_at, w.expires_at, w.status, w.registered_at, w.is_deleted, w.replaced_from_id + @o_war
  FROM homecare_dashboard_sample.warranties w;

INSERT INTO household_ecommerce.repair_requests (id, request_code, warranty_id, customer_id, assigned_technician_id, problem_description, repair_method, status, warranty_decision, completed_at, returned_at, is_deleted, version, created_at)
  SELECT r.id + @o_rr, r.request_code, r.warranty_id + @o_war, r.customer_id - 1000 + @o_users, NULL, r.problem_description, r.repair_method, r.status, r.warranty_decision, r.completed_at, r.returned_at, r.is_deleted, r.version, r.created_at
  FROM homecare_dashboard_sample.repair_requests r;

INSERT INTO household_ecommerce.care_tasks (id, owned_device_id, care_rule_id, cycle_number, original_due_date, due_date, status, completed_at, postpone_reason, updated_by)
  SELECT t.id + @o_ct, t.owned_device_id + @o_od, t.care_rule_id + @o_care, t.cycle_number, t.original_due_date, t.due_date, t.status, t.completed_at, NULL, NULL
  FROM homecare_dashboard_sample.care_tasks t;

-- Kiểm chứng: chỉ tính các dòng mới (id > offset)
SELECT 'users_new' k, COUNT(*) v FROM household_ecommerce.users WHERE id > @o_users AND role = 'CUSTOMER';
SELECT 'orders_new' k, COUNT(*) v FROM household_ecommerce.orders WHERE id > @o_orders;
SELECT 'order_items_new' k, COUNT(*) v FROM household_ecommerce.order_items WHERE id > @o_items;
SELECT 'payments_new' k, COUNT(*) v FROM household_ecommerce.payments WHERE id > @o_pay;
SELECT 'rental_orders_new' k, COUNT(*) v FROM household_ecommerce.rental_orders WHERE id > @o_rentals;
SELECT 'warranties_new' k, COUNT(*) v FROM household_ecommerce.warranties WHERE id > @o_war;
SELECT 'completed_gross_new' k, SUM(total_amount) v FROM household_ecommerce.orders WHERE id > @o_orders AND order_status = 'COMPLETED';
SELECT 'refunds_new' k, SUM(amount) v FROM household_ecommerce.order_simulated_refunds WHERE id > @o_refund;
SELECT 'old_orders_unchanged' k, COUNT(*) v FROM household_ecommerce.orders WHERE id <= @o_orders;
SELECT 'voucher_used_mismatch' k, COUNT(*) v FROM household_ecommerce.vouchers v WHERE v.id > @o_vouchers AND v.used_count <> (SELECT COUNT(*) FROM household_ecommerce.voucher_usages u WHERE u.voucher_id = v.id);

-- Lượt chạy thử đã đối chiếu đúng với README trước khi đổi thành COMMIT.
COMMIT;
