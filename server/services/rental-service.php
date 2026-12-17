<?php
declare(strict_types=1);

require_once __DIR__ . '/../models/rental-model.php';
require_once __DIR__ . '/../models/order-idempotency-model.php';
require_once __DIR__ . '/../utils/order-domain.php';
require_once __DIR__ . '/../config/payment-config.php';

/**
 * Core business rules, pricing formulas, availability locking, state machine, and deposit settlement for RENT-01..07.
 */
final class RentalService
{
    /** @var callable(): DateTimeImmutable */
    private $clock;

    public function __construct(private readonly RentalModel $model, ?callable $clock = null)
    {
        $this->clock = $clock ?? static fn (): DateTimeImmutable => new DateTimeImmutable('now', new DateTimeZone('UTC'));
    }

    private function nowUtc(): DateTimeImmutable
    {
        return ($this->clock)();
    }

    public function todayHoChiMinh(): string
    {
        return $this->nowUtc()->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'))->format('Y-m-d');
    }

    public static function parseDate(mixed $value, string $field): string
    {
        if (!is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}$/D', trim($value)) !== 1) {
            throw new ApiException('Định dạng ngày phải là YYYY-MM-DD.', 422, [
                'code' => 'INVALID_DATE',
                'fields' => [$field => 'Định dạng ngày không hợp lệ (YYYY-MM-DD).'],
            ]);
        }
        $trimmed = trim($value);
        $tz = new DateTimeZone('Asia/Ho_Chi_Minh');
        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $trimmed, $tz);
        if (!$parsed || $parsed->format('Y-m-d') !== $trimmed) {
            throw new ApiException('Ngày không hợp lệ.', 422, [
                'code' => 'INVALID_DATE',
                'fields' => [$field => 'Ngày không tồn tại trên lịch.'],
            ]);
        }
        return $trimmed;
    }

    public static function addDays(string $date, int $days): string
    {
        $tz = new DateTimeZone('Asia/Ho_Chi_Minh');
        $dt = DateTimeImmutable::createFromFormat('!Y-m-d', $date, $tz);
        if (!$dt) throw new InvalidArgumentException("Invalid date {$date}");
        return ($days >= 0 ? $dt->modify("+{$days} days") : $dt->modify("{$days} days"))->format('Y-m-d');
    }

    // Inclusive day count: end_date - start_date + 1 (Asia/Ho_Chi_Minh).
    public static function calculateRentalDays(string $startDate, string $endDate): int
    {
        $tz = new DateTimeZone('Asia/Ho_Chi_Minh');
        $start = DateTimeImmutable::createFromFormat('!Y-m-d', $startDate, $tz);
        $end = DateTimeImmutable::createFromFormat('!Y-m-d', $endDate, $tz);
        if (!$start || !$end) throw new InvalidArgumentException('Invalid rental date range.');
        $diff = $start->diff($end);
        if ($diff->invert) return -((int) $diff->days) + 1;
        return (int) $diff->days + 1;
    }

    public static function daysAfter(string $endDate, string $actualReturnDate): int
    {
        $tz = new DateTimeZone('Asia/Ho_Chi_Minh');
        $end = DateTimeImmutable::createFromFormat('!Y-m-d', $endDate, $tz);
        $actual = DateTimeImmutable::createFromFormat('!Y-m-d', $actualReturnDate, $tz);
        if (!$end || !$actual) return 0;
        $diff = $end->diff($actual);
        return $diff->invert ? 0 : (int) $diff->days;
    }

    /**
     * Exact formula from SPEC §2:
     * If monthlyPrice > 0 and days >= 30: floor(days/30) * monthlyPrice + (days % 30) * dailyPrice
     * Else: days * dailyPrice
     */
    public static function calculateUnitRentalFee(int $days, int $dailyPrice, ?int $monthlyPrice): int
    {
        if ($days < 1 || $dailyPrice < 0) throw new InvalidArgumentException('Days must be >= 1 and dailyPrice >= 0.');
        if ($monthlyPrice !== null && $monthlyPrice > 0 && $days >= 30) {
            $months = intdiv($days, 30);
            $remainder = $days % 30;
            return $months * $monthlyPrice + $remainder * $dailyPrice;
        }
        return $days * $dailyPrice;
    }

    public static function calculateShippingFee(int $rentalSubtotal): int
    {
        $feeRaw = getenv('CHECKOUT_SHIPPING_VND');
        if ($feeRaw === false || trim((string) $feeRaw) === '') {
            return 0;
        }
        $feeStr = trim((string) $feeRaw);
        if (!preg_match('/^\d{1,9}$/D', $feeStr)) {
            return 0;
        }
        $fee = (int) $feeStr;
        $thresholdRaw = getenv('CHECKOUT_FREE_SHIPPING_MIN_VND');
        if ($thresholdRaw === false || trim((string) $thresholdRaw) === '') {
            return $fee;
        }
        $thresholdStr = trim((string) $thresholdRaw);
        if (!preg_match('/^\d{1,12}$/D', $thresholdStr)) {
            return $fee;
        }
        return $rentalSubtotal >= (int) $thresholdStr ? 0 : $fee;
    }

    public static function calculateLateFee(string $endDate, string $returnedDate, int $lateFeePerDay, int $quantity): array
    {
        $lateDays = self::daysAfter($endDate, $returnedDate);
        return [
            'lateDays' => $lateDays,
            'lateFee' => $lateDays * $lateFeePerDay * $quantity,
        ];
    }

    public static function calculateSettlement(int $depositTotal, int $lateFee, int $damageFee): array
    {
        $deductions = $lateFee + $damageFee;
        return [
            'depositRefundAmount' => max(0, $depositTotal - $deductions),
            'amountOwed' => max(0, $deductions - $depositTotal),
        ];
    }

    /**
     * Each active booking occupies [start_date, effective_end_date + 1 buffer day].
     * A candidate booking [reqStart, reqEnd] itself requires [reqStart, reqEnd + 1 buffer day] so adjacent bookings never lose their 1-day cleaning buffer.
     */
    public static function computeAvailableUnits(int $poolQuantity, array $occupyingOrders, string $reqStart, string $reqEnd, string $today): int
    {
        if ($poolQuantity <= 0) return 0;
        $windowStart = $reqStart;
        $windowEnd = self::addDays($reqEnd, 1);
        $dailyOccupied = [];

        foreach ($occupyingOrders as $order) {
            $qty = (int) ($order['quantity'] ?? 0);
            if ($qty <= 0) continue;
            $oStart = (string) $order['start_date'];
            $oEnd = (string) $order['end_date'];
            if (in_array((string) ($order['rental_status'] ?? ''), ['DELIVERED', 'OVERDUE'], true) && $today > $oEnd) {
                $oEnd = $today;
            }
            $oEndBuffered = self::addDays($oEnd, 1);
            if ($oEndBuffered < $windowStart || $oStart > $windowEnd) {
                continue;
            }
            $overlapStart = $oStart > $windowStart ? $oStart : $windowStart;
            $overlapEnd = $oEndBuffered < $windowEnd ? $oEndBuffered : $windowEnd;
            $cursor = $overlapStart;
            while ($cursor <= $overlapEnd) {
                $dailyOccupied[$cursor] = ($dailyOccupied[$cursor] ?? 0) + $qty;
                $cursor = self::addDays($cursor, 1);
            }
        }

        $maxOccupied = $dailyOccupied === [] ? 0 : max($dailyOccupied);
        return max(0, $poolQuantity - $maxOccupied);
    }

    /**
     * Lazy maintenance:
     * 1) Cancel PENDING_PAYMENT VNPay rentals past 15 minutes and release their slots.
     * 2) Promote DELIVERED rentals past end_date to OVERDUE.
     * 3) Emit idempotent upcoming-delivery and 1-day-before-return notifications.
     */
    public function syncTimeBasedStates(): array
    {
        if ($this->model->pdo->inTransaction()) {
            return ['expired' => 0, 'overdue' => 0, 'reminders' => 0];
        }
        $expiredCount = 0;
        $overdueCount = 0;
        $reminderCount = 0;
        $pdo = $this->model->pdo;
        $nowTs = $this->nowUtc()->getTimestamp();

        foreach ($this->model->expiringVnpayRentalIds() as $rentalId) {
            $pdo->beginTransaction();
            try {
                $rental = $this->model->findRental($rentalId, null, true);
                if (!$rental || $rental['rental_status'] !== 'PENDING_PAYMENT' || !$rental['payment_expires_at'] || strtotime($rental['payment_expires_at'] . ' UTC') > $nowTs) {
                    $pdo->commit();
                    continue;
                }
                $payments = $this->model->paymentsForRental($rentalId, true);
                $initial = $payments[0] ?? null;
                if ($initial && in_array($initial['status'], ['PAID', 'DEPOSIT_REFUNDED', 'PARTIALLY_REFUNDED', 'REFUNDED'], true)) {
                    $pdo->commit();
                    continue;
                }
                if ($initial) {
                    $pdo->prepare("UPDATE payments SET status = 'FAILED' WHERE id = ? AND status IN ('PENDING', 'FAILED')")->execute([$initial['id']]);
                    $this->model->insertPaymentEvent((int) $initial['id'], 'EXPIRED', RentalModel::money($initial['amount']), null, 'SYSTEM', 'RENTAL-EXPIRED:' . $rentalId, 'Hết hạn thanh toán VNPay sau 15 phút; hủy đơn thuê và nhả chỗ.');
                }
                $pdo->prepare("UPDATE rental_orders SET rental_status = 'CANCELLED', cancellation_reason = ?, version = version + 1 WHERE id = ?")
                    ->execute(['Hết hạn thanh toán VNPay quá 15 phút.', $rentalId]);
                $this->model->appendHistory($rentalId, 'PENDING_PAYMENT', 'CANCELLED', null, 'SYSTEM', 'Hết hạn thanh toán VNPay quá 15 phút, tự động nhả lịch thuê.');
                (new NotificationModel($pdo))->create(
                    (int) $rental['customer_id'],
                    "rental:{$rentalId}:expired",
                    'RENTAL',
                    'Đơn thuê đã hết hạn thanh toán',
                    "Phiên thanh toán VNPay cho đơn thuê #{$rental['rental_code']} đã quá 15 phút. Chỗ đặt đã được giải phóng.",
                    "/account/rentals/{$rentalId}"
                );
                $pdo->commit();
                $expiredCount++;
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                error_log('Rental expiry sync error: ' . $e->getMessage());
            }
        }

        $today = $this->todayHoChiMinh();
        foreach ($this->model->overdueCandidateRentalIds($today) as $rentalId) {
            $pdo->beginTransaction();
            try {
                $rental = $this->model->findRental($rentalId, null, true);
                if (!$rental || $rental['rental_status'] !== 'DELIVERED' || (string) $rental['end_date'] >= $today) {
                    $pdo->commit();
                    continue;
                }
                $pdo->prepare("UPDATE rental_orders SET rental_status = 'OVERDUE', version = version + 1 WHERE id = ?")->execute([$rentalId]);
                $this->model->appendHistory($rentalId, 'DELIVERED', 'OVERDUE', null, 'SYSTEM', 'Đã quá ngày kết thúc thuê, chuyển trạng thái trễ hạn.');
                (new NotificationModel($pdo))->create(
                    (int) $rental['customer_id'],
                    "rental:{$rentalId}:overdue:{$rental['end_date']}",
                    'RENTAL',
                    'Đơn thuê đã quá hạn trả thiết bị',
                    "Đơn thuê #{$rental['rental_code']} ({$rental['product_name_snapshot']}) đã quá ngày trả {$rental['end_date']}. Vui lòng liên hệ bàn giao lại để hạn chế phí trễ hạn.",
                    "/account/rentals/{$rentalId}"
                );
                $pdo->commit();
                $overdueCount++;
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                error_log('Rental overdue sync error: ' . $e->getMessage());
            }
        }

        $tomorrow = self::addDays($today, 1);
        $notifier = new NotificationModel($pdo);
        foreach ($this->model->upcomingNotificationCandidates($today, $tomorrow) as $cand) {
            $rId = (int) $cand['id'];
            $custId = (int) $cand['customer_id'];
            if ($cand['rental_status'] === 'CONFIRMED') {
                $inserted = $notifier->create(
                    $custId,
                    "rental:{$rId}:upcoming-delivery:{$cand['start_date']}",
                    'RENTAL',
                    'Thiết bị thuê sắp được giao',
                    "Đơn thuê #{$cand['rental_code']} ({$cand['product_name_snapshot']}) dự kiến bàn giao ngày {$cand['start_date']}.",
                    "/account/rentals/{$rId}"
                );
                $reminderCount += (int) $inserted;
            } elseif ($cand['rental_status'] === 'DELIVERED') {
                $inserted = $notifier->create(
                    $custId,
                    "rental:{$rId}:return-reminder:{$cand['end_date']}",
                    'RENTAL',
                    'Nhắc lịch trả thiết bị thuê',
                    "Đơn thuê #{$cand['rental_code']} ({$cand['product_name_snapshot']}) đến hạn thu hồi vào ngày {$cand['end_date']}.",
                    "/account/rentals/{$rId}"
                );
                $reminderCount += (int) $inserted;
            }
        }

        return ['expired' => $expiredCount, 'overdue' => $overdueCount, 'reminders' => $reminderCount];
    }

    public function listPublicProducts(array $query): array
    {
        $this->syncTimeBasedStates();
        $filters = [
            'productId' => $this->optionalPositiveInt($query['product_id'] ?? null, 'product_id'),
            'categoryId' => $this->optionalPositiveInt($query['category_id'] ?? null, 'category_id'),
            'brandIds' => $this->optionalPositiveIntList($query['brand_id'] ?? null, 'brand_id', 30),
            'warrantyMonths' => $this->optionalPositiveIntList($query['warranty_months'] ?? null, 'warranty_months', 20),
            'keyword' => trim((string) ($query['keyword'] ?? '')),
            'minDailyPrice' => $this->optionalNonNegativeMoney($query['min_daily_price'] ?? ($query['min_price'] ?? null), 'min_daily_price'),
            'maxDailyPrice' => $this->optionalNonNegativeMoney($query['max_daily_price'] ?? ($query['max_price'] ?? null), 'max_daily_price'),
            'sort' => in_array((string) ($query['sort'] ?? ''), ['price_asc', 'price_desc', 'newest'], true) ? (string) $query['sort'] : 'price_asc',
            'page' => $this->boundedInt($query['page'] ?? 1, 1, 100000, 'page'),
            'pageSize' => $this->boundedInt($query['page_size'] ?? ($query['pageSize'] ?? 15), 1, 50, 'page_size'),
        ];
        if (mb_strlen($filters['keyword']) > 120) {
            $filters['keyword'] = mb_substr($filters['keyword'], 0, 120);
        }

        $result = $this->model->listPublicRentalProducts($filters);
        $items = array_map(fn (array $row): array => $this->formatPublicProduct($row), $result['rows']);

        return [
            'items' => $items,
            'categories' => $result['categories'],
            'facets' => $result['facets'],
            'rentableProductIds' => $result['rentableProductIds'],
            'pagination' => $result['pagination'],
        ];
    }

    public function checkAvailability(array $query): array
    {
        $this->syncTimeBasedStates();
        $variantId = $this->requiredPositiveInt($query['variant_id'] ?? ($query['variantId'] ?? null), 'variant_id');
        $startDate = self::parseDate($query['start'] ?? ($query['startDate'] ?? null), 'startDate');
        $endDate = self::parseDate($query['end'] ?? ($query['endDate'] ?? null), 'endDate');
        $quantity = isset($query['qty']) || isset($query['quantity'])
            ? $this->validateRentalQuantity($query['qty'] ?? $query['quantity'])
            : 1;

        $sku = $this->model->findRentableVariant($variantId);
        $this->assertVariantRentable($sku);

        $today = $this->todayHoChiMinh();
        $rentalDays = $this->validateDateRange($startDate, $endDate, $today, (int) $sku['min_days'], (int) $sku['max_days']);

        $occupying = $this->model->occupyingOrdersForVariant($variantId, null, false);
        $available = self::computeAvailableUnits((int) $sku['rental_pool_quantity'], $occupying, $startDate, $endDate, $today);
        $pricing = $this->buildPricing($sku, $rentalDays, $quantity);

        return [
            'variantId' => (string) $variantId,
            'sku' => $sku['sku'],
            'productName' => $sku['product_name'],
            'variantName' => $sku['variant_name'],
            'startDate' => $startDate,
            'endDate' => $endDate,
            'quantity' => $quantity,
            'rentalDays' => $rentalDays,
            'bufferDays' => 1,
            'rentalPoolQuantity' => (int) $sku['rental_pool_quantity'],
            'availableUnits' => $available,
            'canRent' => $available >= $quantity,
            'minDays' => (int) $sku['min_days'],
            'maxDays' => (int) $sku['max_days'],
            'pricing' => $pricing,
        ];
    }

    public function quoteRental(array $actor, array $input): array
    {
        $this->syncTimeBasedStates();
        $customerId = (int) $actor['id'];
        $variantId = $this->requiredPositiveInt($input['variantId'] ?? ($input['variant_id'] ?? null), 'variantId');
        $startDate = self::parseDate($input['startDate'] ?? ($input['start_date'] ?? null), 'startDate');
        $endDate = self::parseDate($input['endDate'] ?? ($input['end_date'] ?? null), 'endDate');
        $quantity = $this->validateRentalQuantity($input['quantity'] ?? null);
        $addressId = $this->requiredPositiveInt($input['addressId'] ?? ($input['address_id'] ?? null), 'addressId');
        $paymentMethod = $this->validatePaymentMethod($input['paymentMethod'] ?? ($input['payment_method'] ?? 'COD'));

        if ($paymentMethod === 'VNPAY') {
            $this->assertVnpayConfigured();
        }

        $sku = $this->model->findRentableVariant($variantId);
        $this->assertVariantRentable($sku);

        $today = $this->todayHoChiMinh();
        $rentalDays = $this->validateDateRange($startDate, $endDate, $today, (int) $sku['min_days'], (int) $sku['max_days']);

        $address = $this->model->findCustomerAddress($addressId, $customerId, false);
        if (!$address) {
            throw new ApiException('Không tìm thấy địa chỉ giao hàng của bạn.', 404, ['code' => 'ADDRESS_NOT_FOUND']);
        }

        $occupying = $this->model->occupyingOrdersForVariant($variantId, null, false);
        $available = self::computeAvailableUnits((int) $sku['rental_pool_quantity'], $occupying, $startDate, $endDate, $today);
        if ($available < $quantity) {
            throw new ApiException("Khoảng ngày đã chọn chỉ còn {$available} máy trống.", 409, [
                'code' => 'NOT_AVAILABLE',
                'available' => $available,
            ]);
        }

        $pricing = $this->buildPricing($sku, $rentalDays, $quantity);
        $shippingAddress = $this->formatAddressSnapshot($address);
        $fingerprint = $this->quoteFingerprint($customerId, $variantId, $startDate, $endDate, $quantity, $addressId, $paymentMethod, $pricing);

        return [
            'variantId' => (string) $variantId,
            'productId' => (string) $sku['product_id'],
            'productName' => $sku['product_name'],
            'sku' => $sku['sku'],
            'variantName' => $sku['variant_name'],
            'imageUrl' => $sku['image_url'] ?: '',
            'startDate' => $startDate,
            'endDate' => $endDate,
            'rentalDays' => $rentalDays,
            'quantity' => $quantity,
            'availableUnits' => $available,
            'paymentMethod' => $paymentMethod,
            'paymentMethods' => $this->availablePaymentMethods(),
            'shippingAddress' => $shippingAddress,
            'pricing' => $pricing,
            'quoteFingerprint' => $fingerprint,
        ];
    }

    public function createRental(array $actor, array $input, string $idempotencyKey): array
    {
        $this->syncTimeBasedStates();
        $idempotencyKey = $this->validateIdempotencyKey($idempotencyKey);
        $customerId = (int) $actor['id'];

        // Ignore all client-sent price/deposit/total fields; validate only domain inputs.
        $variantId = $this->requiredPositiveInt($input['variantId'] ?? ($input['variant_id'] ?? null), 'variantId');
        $startDate = self::parseDate($input['startDate'] ?? ($input['start_date'] ?? null), 'startDate');
        $endDate = self::parseDate($input['endDate'] ?? ($input['end_date'] ?? null), 'endDate');
        $quantity = $this->validateRentalQuantity($input['quantity'] ?? null);
        $addressId = $this->requiredPositiveInt($input['addressId'] ?? ($input['address_id'] ?? null), 'addressId');
        $paymentMethod = $this->validatePaymentMethod($input['paymentMethod'] ?? ($input['payment_method'] ?? null));
        $termsAccepted = $input['termsAccepted'] ?? ($input['terms_accepted'] ?? false);
        if ($termsAccepted !== true) {
            throw new ApiException('Bạn cần đồng ý với điều khoản thuê và đặt cọc.', 422, [
                'code' => 'TERMS_REQUIRED',
                'fields' => ['termsAccepted' => 'Vui lòng đánh dấu đồng ý điều khoản thuê.'],
            ]);
        }
        $note = $this->optionalText($input['note'] ?? null, 500, 'note');
        $expectedFingerprint = isset($input['quoteFingerprint']) && is_string($input['quoteFingerprint']) && trim($input['quoteFingerprint']) !== ''
            ? trim($input['quoteFingerprint'])
            : null;

        if ($paymentMethod === 'VNPAY') {
            $this->assertVnpayConfigured();
        }

        $canonicalInput = [
            'variantId' => $variantId,
            'startDate' => $startDate,
            'endDate' => $endDate,
            'quantity' => $quantity,
            'addressId' => $addressId,
            'paymentMethod' => $paymentMethod,
            'termsAccepted' => true,
            'note' => $note,
        ];

        return $this->runIdempotent($actor, 'rental-create', $idempotencyKey, $canonicalInput, function () use (
            $actor, $customerId, $variantId, $startDate, $endDate, $quantity, $addressId, $paymentMethod, $note, $expectedFingerprint
        ): array {
            $pdo = $this->model->pdo;
            $config = $this->model->findConfigByVariant($variantId, true);
            $sku = $this->model->findRentableVariant($variantId);
            if (!$sku || !$config) {
                throw new ApiException('SKU này chưa hỗ trợ cho thuê.', 404, ['code' => 'RENTAL_NOT_FOUND']);
            }
            $this->assertVariantRentable($sku);

            $today = $this->todayHoChiMinh();
            $rentalDays = $this->validateDateRange($startDate, $endDate, $today, (int) $config['min_days'], (int) $config['max_days']);

            $address = $this->model->findCustomerAddress($addressId, $customerId, true);
            if (!$address) {
                throw new ApiException('Không tìm thấy địa chỉ giao hàng của bạn.', 404, ['code' => 'ADDRESS_NOT_FOUND']);
            }

            // Locked read of all occupying orders under the locked rental_configs row prevents concurrent overbooking.
            $occupying = $this->model->occupyingOrdersForVariant($variantId, null, true);
            $available = self::computeAvailableUnits((int) $config['rental_pool_quantity'], $occupying, $startDate, $endDate, $today);
            if ($available < $quantity) {
                throw new ApiException(
                    $available > 0
                        ? "Khoảng ngày đã chọn chỉ còn {$available} máy trống."
                        : 'Thiết bị đã kín lịch trong khoảng ngày này.',
                    409,
                    ['code' => 'NOT_AVAILABLE', 'available' => $available]
                );
            }

            $pricing = $this->buildPricing($config, $rentalDays, $quantity);
            if ($paymentMethod === 'VNPAY' && ($pricing['totalPayable'] < 1 || $pricing['totalPayable'] > 9999999999)) {
                throw new ApiException('Số tiền thanh toán không nằm trong giới hạn hỗ trợ của VNPay.', 422, ['code' => 'VNPAY_AMOUNT_UNSUPPORTED']);
            }
            if ($expectedFingerprint !== null) {
                $actualFingerprint = $this->quoteFingerprint($customerId, $variantId, $startDate, $endDate, $quantity, $addressId, $paymentMethod, $pricing);
                if (!hash_equals($actualFingerprint, $expectedFingerprint)) {
                    throw new ApiException('Giá thuê, tiền cọc hoặc địa chỉ đã thay đổi. Vui lòng kiểm tra lại bảng phí.', 409, ['code' => 'QUOTE_CHANGED']);
                }
            }

            $shippingSnap = $this->formatAddressSnapshot($address);
            $nowUtc = $this->nowUtc();
            $rentalCode = 'RNT' . $nowUtc->format('Ymd') . strtoupper(bin2hex(random_bytes(6)));
            $rentalStatus = $paymentMethod === 'VNPAY' ? 'PENDING_PAYMENT' : 'PENDING_CONFIRM';
            $paymentStatus = 'UNPAID';
            $expiresAt = $paymentMethod === 'VNPAY' ? gmdate('Y-m-d H:i:s', $nowUtc->getTimestamp() + 900) : null;

            $insertStmt = $pdo->prepare("
                INSERT INTO rental_orders (
                    rental_code, customer_id, variant_id, product_id_snapshot, product_name_snapshot,
                    sku_snapshot, variant_name_snapshot, image_url_snapshot,
                    quantity, start_date, end_date, rental_days,
                    daily_price_snapshot, monthly_price_snapshot, unit_deposit_snapshot, late_fee_per_day_snapshot,
                    min_days_snapshot, max_days_snapshot,
                    unit_rental_fee, rental_subtotal, deposit_total, shipping_fee, total_amount,
                    recipient_name, recipient_phone, shipping_address, customer_note, terms_accepted_at,
                    payment_method, payment_status, rental_status, payment_expires_at, version, placed_at
                ) VALUES (
                    ?, ?, ?, ?, ?,
                    ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, UTC_TIMESTAMP(),
                    ?, ?, ?, ?, 1, UTC_TIMESTAMP()
                )
            ");
            $insertStmt->execute([
                $rentalCode,
                $customerId,
                $variantId,
                (int) $sku['product_id'],
                $sku['product_name'],
                $sku['sku'],
                $sku['variant_name'] ?? '',
                $sku['image_url'] ?: null,
                $quantity,
                $startDate,
                $endDate,
                $rentalDays,
                $pricing['dailyPrice'],
                $pricing['monthlyPrice'],
                $pricing['unitDeposit'],
                $pricing['lateFeePerDay'],
                (int) $config['min_days'],
                (int) $config['max_days'],
                $pricing['unitRentalFee'],
                $pricing['totalRentalFee'],
                $pricing['totalDeposit'],
                $pricing['shippingFee'],
                $pricing['totalPayable'],
                $shippingSnap['recipientName'],
                $shippingSnap['phone'],
                $shippingSnap['addressLine'],
                $note,
                $paymentMethod,
                $paymentStatus,
                $rentalStatus,
                $expiresAt,
            ]);
            $rentalId = (int) $pdo->lastInsertId();

            $itemStmt = $pdo->prepare('INSERT INTO rental_order_items (rental_order_id, variant_id, unit_number) VALUES (?, ?, ?)');
            for ($u = 1; $u <= $quantity; $u++) {
                $itemStmt->execute([$rentalId, $variantId, $u]);
            }

            $paymentCode = ($paymentMethod === 'VNPAY' ? 'VNPAY-' : 'COD-') . $rentalCode;
            $ledgerStatus = $paymentMethod === 'VNPAY' ? 'PENDING' : 'UNPAID';
            $pdo->prepare("
                INSERT INTO payments (rental_order_id, payment_purpose, payment_code, payment_method, amount, status, expires_at)
                VALUES (?, 'INITIAL', ?, ?, ?, ?, ?)
            ")->execute([$rentalId, $paymentCode, $paymentMethod, $pricing['totalPayable'], $ledgerStatus, $expiresAt]);

            $this->model->appendHistory(
                $rentalId,
                null,
                $rentalStatus,
                $customerId,
                'CUSTOMER',
                $paymentMethod === 'VNPAY' ? 'Khách tạo đơn thuê, chờ thanh toán VNPay.' : 'Khách tạo đơn thuê COD, chờ nhân viên xác nhận.'
            );

            (new AuditModel($pdo))->record($customerId, 'CUSTOMER', 'RENTAL_CREATED', 'rental_order', $rentalId, [
                'rentalCode' => $rentalCode,
                'variantId' => $variantId,
                'quantity' => $quantity,
                'startDate' => $startDate,
                'endDate' => $endDate,
                'paymentMethod' => $paymentMethod,
                'totalAmount' => $pricing['totalPayable'],
                'depositTotal' => $pricing['totalDeposit'],
            ]);

            $notifier = new NotificationModel($pdo);
            $notifier->create(
                $customerId,
                "rental:{$rentalId}:created",
                'RENTAL',
                'Đã tiếp nhận đơn thuê thiết bị',
                $paymentMethod === 'VNPAY'
                    ? "Đơn thuê #{$rentalCode} đang giữ chỗ 15 phút để hoàn tất thanh toán VNPay."
                    : "Đơn thuê #{$rentalCode} đang chờ nhân viên bán hàng xác nhận.",
                "/account/rentals/{$rentalId}"
            );
            if ($paymentMethod === 'COD') {
                foreach ($notifier->activeRecipientIds('SALES') as $salesId) {
                    $notifier->create($salesId, "rental:{$rentalId}:sales-pending", 'RENTAL', 'Có đơn thuê mới chờ xác nhận', "Đơn thuê #{$rentalCode} ({$sku['product_name']}) cần xác nhận.", '/sales/rentals');
                }
            }

            $paymentPayload = null;
            if ($paymentMethod === 'VNPAY') {
                $payments = $this->model->paymentsForRental($rentalId, true);
                $paymentRow = $payments[0];
                $paymentPayload = [
                    'attemptReference' => $paymentRow['payment_code'],
                    'expiresAt' => RentalModel::isoUtc($paymentRow['expires_at']),
                    'redirectUrl' => $this->buildVnpayRedirect($paymentRow),
                ];
            }

            return [
                'rental' => $this->detail($actor, $rentalId),
                'payment' => $paymentPayload,
            ];
        });
    }

    public function list(array $actor, array $query): array
    {
        $this->syncTimeBasedStates();
        $status = strtoupper(trim((string) ($query['status'] ?? '')));
        if ($status !== '' && !in_array($status, RentalModel::ALL_STATUSES, true)) {
            throw new ApiException('Trạng thái lọc không hợp lệ.', 422, ['code' => 'INVALID_STATUS']);
        }
        $schedule = trim((string) ($query['schedule'] ?? ''));
        if ($schedule !== '' && !in_array($schedule, ['today_delivery', 'today_return', 'overdue', 'pending_action', 'unpaid_debt'], true)) {
            throw new ApiException('Bộ lọc lịch không hợp lệ.', 422, ['code' => 'INVALID_SCHEDULE']);
        }
        $date = isset($query['date']) && trim((string) $query['date']) !== '' ? self::parseDate($query['date'], 'date') : '';
        $filters = [
            'status' => $status,
            'schedule' => $schedule,
            'date' => $date,
            'search' => mb_substr(trim((string) ($query['search'] ?? '')), 0, 120),
            'page' => $this->boundedInt($query['page'] ?? 1, 1, 100000, 'page'),
            'pageSize' => $this->boundedInt($query['pageSize'] ?? ($query['page_size'] ?? 15), 1, 50, 'pageSize'),
        ];

        $customerId = $actor['role'] === 'CUSTOMER' ? (int) $actor['id'] : null;
        $today = $this->todayHoChiMinh();
        $result = $this->model->listRentals($filters, $customerId, $today);

        return [
            'items' => array_map(fn (array $row): array => $this->formatRentalSummary($row, $actor['role']), $result['rows']),
            'summary' => $result['summary'],
            'today' => $today,
            'pagination' => $result['pagination'],
        ];
    }

    public function detail(array $actor, int $rentalId): array
    {
        if (!$this->model->pdo->inTransaction()) {
            $this->syncTimeBasedStates();
        }
        $customerId = $actor['role'] === 'CUSTOMER' ? (int) $actor['id'] : null;
        $row = $this->model->findRental($rentalId, $customerId, false);
        if (!$row) {
            throw new ApiException('Không tìm thấy đơn thuê.', 404, ['code' => 'RENTAL_NOT_FOUND']);
        }
        return $this->formatRentalDetail($row, $actor);
    }

    public function transition(array $actor, int $rentalId, array $input, ?string $idempotencyKey = null): array
    {
        $this->syncTimeBasedStates();
        $action = strtolower(trim((string) ($input['action'] ?? ($input['toStatus'] ?? ''))));
        $normalizedAction = match ($action) {
            'confirm', 'confirmed' => 'confirm',
            'reject', 'rejected' => 'reject',
            'cancel', 'cancelled' => 'cancel',
            'deliver', 'delivered' => 'deliver',
            'return', 'returned' => 'return',
            'refund_deposit', 'refund-deposit', 'closed', 'close' => 'refund_deposit',
            'collect_debt', 'collect-debt' => 'collect_debt',
            default => throw new ApiException('Thao tác chuyển trạng thái không hợp lệ.', 422, ['code' => 'INVALID_ACTION']),
        };

        $allowedRoles = match ($normalizedAction) {
            'confirm', 'reject', 'collect_debt' => ['SALES', 'ADMIN'],
            'deliver', 'return' => ['WAREHOUSE'],
            'refund_deposit' => ['SALES', 'WAREHOUSE', 'ADMIN'],
            'cancel' => ['CUSTOMER', 'SALES', 'ADMIN'],
        };
        if (!in_array($actor['role'], $allowedRoles, true)) {
            throw new ApiException('Bạn không có quyền thực hiện thao tác này.', 403, ['code' => 'FORBIDDEN']);
        }

        $expectedVersion = isset($input['version']) || isset($input['expectedVersion'])
            ? $this->requiredPositiveInt($input['version'] ?? $input['expectedVersion'], 'version')
            : null;

        $apply = function () use ($actor, $rentalId, $normalizedAction, $expectedVersion, $input): array {
            $pdo = $this->model->pdo;
            $customerScope = $actor['role'] === 'CUSTOMER' ? (int) $actor['id'] : null;
            $rental = $this->model->findRental($rentalId, $customerScope, true);
            if (!$rental) {
                throw new ApiException('Không tìm thấy đơn thuê.', 404, ['code' => 'RENTAL_NOT_FOUND']);
            }
            $currentStatus = (string) $rental['rental_status'];

            // State-level idempotency required by SPEC §3.4 & §7: second cancel or second refund_deposit returns existing result without double refunding.
            if ($normalizedAction === 'refund_deposit' && $currentStatus === 'CLOSED') {
                return $this->formatRentalDetail($rental, $actor);
            }
            if ($normalizedAction === 'cancel' && $currentStatus === 'CANCELLED') {
                return $this->formatRentalDetail($rental, $actor);
            }
            if ($normalizedAction === 'collect_debt' && $rental['debt_collected_at'] !== null) {
                return $this->formatRentalDetail($rental, $actor);
            }

            if ($expectedVersion === null) {
                throw new ApiException('Thiếu phiên bản đơn thuê (version).', 422, [
                    'code' => 'VERSION_REQUIRED',
                    'fields' => ['version' => 'Cần gửi version hiện tại của đơn thuê.'],
                ]);
            }
            if ((int) $rental['version'] !== $expectedVersion) {
                throw new ApiException('Đơn thuê đã được cập nhật bởi thao tác khác. Vui lòng tải lại.', 409, ['code' => 'RENTAL_VERSION_CONFLICT']);
            }

            return match ($normalizedAction) {
                'confirm' => $this->applyConfirm($pdo, $rental, $actor, $input),
                'reject' => $this->applyCancelOrReject($pdo, $rental, $actor, $input, true),
                'cancel' => $this->applyCancelOrReject($pdo, $rental, $actor, $input, false),
                'deliver' => $this->applyDeliver($pdo, $rental, $actor, $input),
                'return' => $this->applyReturn($pdo, $rental, $actor, $input),
                'refund_deposit' => $this->applyRefundDeposit($pdo, $rental, $actor, $input),
                'collect_debt' => $this->applyCollectDebt($pdo, $rental, $actor, $input),
            };
        };

        if ($idempotencyKey !== null && trim($idempotencyKey) !== '') {
            $cleanKey = $this->validateIdempotencyKey($idempotencyKey);
            return $this->runIdempotent($actor, "rental-transition:{$rentalId}:{$normalizedAction}", $cleanKey, [
                'action' => $normalizedAction,
                'version' => $expectedVersion,
                'reason' => $input['reason'] ?? ($input['note'] ?? null),
            ], $apply);
        }

        $pdo = $this->model->pdo;
        $pdo->beginTransaction();
        try {
            $result = $apply();
            $pdo->commit();
            return $result;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    }

    public function inspectRental(array $actor, int $rentalId, array $input, ?string $idempotencyKey = null): array
    {
        if ($actor['role'] !== 'WAREHOUSE') {
            throw new ApiException('Chỉ nhân viên kho mới có quyền lập biên bản kiểm tra.', 403, ['code' => 'FORBIDDEN']);
        }
        $this->syncTimeBasedStates();

        $condition = strtoupper(trim((string) ($input['condition'] ?? ($input['conditionStatus'] ?? ''))));
        if (!in_array($condition, ['OK', 'MINOR_DAMAGE', 'MAJOR_DAMAGE'], true)) {
            throw new ApiException('Tình trạng kiểm tra phải là OK, MINOR_DAMAGE hoặc MAJOR_DAMAGE.', 422, [
                'code' => 'INVALID_CONDITION',
                'fields' => ['condition' => 'Chọn tình trạng OK, Hư hỏng nhẹ hoặc Hư hỏng nặng.'],
            ]);
        }
        $damageFee = $this->requiredNonNegativeMoney($input['damageFee'] ?? ($input['damage_fee'] ?? 0), 'damageFee');
        if ($condition === 'OK' && $damageFee > 0) {
            throw new ApiException('Tình trạng OK không được có khoản khấu trừ hư hỏng.', 422, [
                'code' => 'INVALID_DAMAGE_FEE',
                'fields' => ['damageFee' => 'Khấu trừ phải bằng 0 khi thiết bị ở tình trạng OK.'],
            ]);
        }
        // MAJOR_DAMAGE may legitimately carry no fee (unit is written off); MINOR_DAMAGE must state the deduction.
        if ($condition === 'MINOR_DAMAGE' && $damageFee <= 0) {
            throw new ApiException('Hư hỏng nhẹ phải có khoản khấu trừ lớn hơn 0.', 422, [
                'code' => 'INVALID_DAMAGE_FEE',
                'fields' => ['damageFee' => 'Nhập khoản khấu trừ lớn hơn 0, hoặc chọn tình trạng OK nếu máy không hư hỏng.'],
            ]);
        }
        $note = $this->optionalText($input['note'] ?? null, 1000, 'note');
        if ($condition !== 'OK' && ($note === null || $note === '')) {
            throw new ApiException('Cần nhập ghi chú mô tả tình trạng hư hỏng.', 422, [
                'code' => 'INSPECTION_NOTE_REQUIRED',
                'fields' => ['note' => 'Vui lòng mô tả chi tiết hư hỏng và căn cứ khấu trừ.'],
            ]);
        }
        $photos = $this->validatePhotos($input['photos'] ?? []);
        $expectedVersion = $this->requiredPositiveInt($input['version'] ?? ($input['expectedVersion'] ?? null), 'version');

        $apply = function () use ($actor, $rentalId, $condition, $damageFee, $note, $photos, $expectedVersion, $input): array {
            $pdo = $this->model->pdo;
            $rental = $this->model->findRental($rentalId, null, true);
            if (!$rental) {
                throw new ApiException('Không tìm thấy đơn thuê.', 404, ['code' => 'RENTAL_NOT_FOUND']);
            }
            if (in_array($rental['rental_status'], ['INSPECTED', 'CLOSED'], true)) {
                $existing = $this->model->inspectionForRental($rentalId);
                if ($existing && $existing['condition_status'] === $condition && RentalModel::money($existing['damage_fee']) === $damageFee) {
                    return $this->formatRentalDetail($rental, $actor);
                }
            }
            if ((int) $rental['version'] !== $expectedVersion) {
                throw new ApiException('Đơn thuê đã thay đổi phiên bản. Vui lòng tải lại.', 409, ['code' => 'RENTAL_VERSION_CONFLICT']);
            }
            if ($rental['rental_status'] !== 'RETURNED') {
                throw new ApiException('Chỉ có thể kiểm tra đơn thuê đã thu hồi (RETURNED).', 409, ['code' => 'INVALID_RENTAL_TRANSITION']);
            }

            $quantity = (int) $rental['quantity'];
            $writeOffQty = 0;
            if ($condition === 'MAJOR_DAMAGE') {
                $writeOffQty = isset($input['writeOffQuantity'])
                    ? $this->boundedInt($input['writeOffQuantity'], 1, $quantity, 'writeOffQuantity')
                    : $quantity;
                $config = $this->model->findConfigByVariant((int) $rental['variant_id'], true);
                if (!$config || (int) $config['rental_on_hand_quantity'] < $writeOffQty || (int) $config['rental_pool_quantity'] < $writeOffQty) {
                    throw new ApiException('Số lượng kho thuê không đủ để ghi nhận hủy thiết bị hư hỏng nặng.', 409, ['code' => 'RENTAL_STOCK_CONFLICT']);
                }
                $onHandBefore = (int) $config['rental_on_hand_quantity'];
                $onHandAfter = $onHandBefore - $writeOffQty;
                $poolAfter = (int) $config['rental_pool_quantity'] - $writeOffQty;
                $pdo->prepare('UPDATE rental_configs SET rental_pool_quantity = ?, rental_on_hand_quantity = ?, updated_by = ? WHERE variant_id = ?')
                    ->execute([$poolAfter, $onHandAfter, (int) $actor['id'], (int) $rental['variant_id']]);

                $this->model->recordInventoryMovement(
                    (int) $rental['variant_id'],
                    'RENTAL_WRITE_OFF',
                    -$writeOffQty,
                    $onHandBefore,
                    $onHandAfter,
                    "RENTAL-{$rentalId}-WRITEOFF",
                    "Loại bỏ {$writeOffQty} thiết bị hư hỏng nặng từ đơn thuê #{$rental['rental_code']}",
                    (int) $actor['id'],
                    'WAREHOUSE'
                );
            }

            $depositTotal = RentalModel::money($rental['deposit_total']);
            $lateFee = RentalModel::money($rental['late_fee_amount']);
            $settlement = self::calculateSettlement($depositTotal, $lateFee, $damageFee);

            $pdo->prepare("
                INSERT INTO rental_inspections (
                    rental_order_id, condition_status, damage_fee, write_off_quantity, note, photos_json, inspected_by, inspected_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())
            ")->execute([
                $rentalId,
                $condition,
                $damageFee,
                $writeOffQty,
                $note,
                $photos === [] ? null : json_encode($photos, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
                (int) $actor['id'],
            ]);

            $pdo->prepare('UPDATE rental_order_items SET return_condition = ? WHERE rental_order_id = ?')
                ->execute([$condition, $rentalId]);

            $pdo->prepare("
                UPDATE rental_orders
                SET rental_status = 'INSPECTED',
                    damage_fee_amount = ?,
                    deposit_refund_amount = ?,
                    amount_owed = ?,
                    version = version + 1
                WHERE id = ?
            ")->execute([$damageFee, $settlement['depositRefundAmount'], $settlement['amountOwed'], $rentalId]);

            $conditionLabel = ['OK' => 'bình thường', 'MINOR_DAMAGE' => 'hư hỏng nhẹ', 'MAJOR_DAMAGE' => 'hư hỏng nặng'][$condition] ?? $condition;
            $summaryNote = "Kiểm tra {$conditionLabel}" . ($damageFee > 0 ? " · Khấu trừ " . number_format($damageFee, 0, ',', '.') . ' ₫' : '') . ($note ? ": {$note}" : '');
            $this->model->appendHistory($rentalId, 'RETURNED', 'INSPECTED', (int) $actor['id'], 'WAREHOUSE', mb_substr($summaryNote, 0, 500));

            (new AuditModel($pdo))->record((int) $actor['id'], 'WAREHOUSE', 'RENTAL_INSPECTED', 'rental_order', $rentalId, [
                'condition' => $condition,
                'damageFee' => $damageFee,
                'lateFee' => $lateFee,
                'depositRefundAmount' => $settlement['depositRefundAmount'],
                'amountOwed' => $settlement['amountOwed'],
                'writeOffQuantity' => $writeOffQty,
            ]);

            $notifier = new NotificationModel($pdo);
            $notifier->create(
                (int) $rental['customer_id'],
                "rental:{$rentalId}:inspected",
                'RENTAL',
                'Đã có kết quả kiểm tra thiết bị thuê',
                $settlement['amountOwed'] > 0
                    ? "Đơn thuê #{$rental['rental_code']} đã kiểm tra ({$condition}). Khoản khấu trừ vượt tiền cọc, còn nợ " . number_format($settlement['amountOwed'], 0, ',', '.') . ' ₫.'
                    : "Đơn thuê #{$rental['rental_code']} đã kiểm tra ({$condition}). Dự kiến hoàn cọc " . number_format($settlement['depositRefundAmount'], 0, ',', '.') . ' ₫.',
                "/account/rentals/{$rentalId}"
            );
            if ($settlement['amountOwed'] > 0) {
                foreach ($notifier->activeRecipientIds('SALES') as $salesId) {
                    $notifier->create($salesId, "rental:{$rentalId}:debt-alert", 'RENTAL', 'Đơn thuê phát sinh khoản còn nợ vượt cọc', "Đơn thuê #{$rental['rental_code']} còn nợ " . number_format($settlement['amountOwed'], 0, ',', '.') . ' ₫ cần thu tiền mặt.', '/sales/rentals');
                }
            }

            $updated = $this->model->findRental($rentalId, null, true);
            return $this->formatRentalDetail($updated, $actor);
        };

        if ($idempotencyKey !== null && trim($idempotencyKey) !== '') {
            $cleanKey = $this->validateIdempotencyKey($idempotencyKey);
            return $this->runIdempotent($actor, "rental-inspect:{$rentalId}", $cleanKey, [
                'condition' => $condition,
                'damageFee' => $damageFee,
                'version' => $expectedVersion,
            ], $apply);
        }

        $pdo = $this->model->pdo;
        $pdo->beginTransaction();
        try {
            $res = $apply();
            $pdo->commit();
            return $res;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    }

    public function extendRental(array $actor, int $rentalId, array $input, ?string $idempotencyKey = null): array
    {
        if ($actor['role'] !== 'CUSTOMER') {
            throw new ApiException('Chỉ khách hàng sở hữu đơn thuê mới có thể yêu cầu gia hạn.', 403, ['code' => 'FORBIDDEN']);
        }
        $this->syncTimeBasedStates();

        $newEndDate = self::parseDate($input['newEndDate'] ?? ($input['new_end_date'] ?? null), 'newEndDate');
        $expectedVersion = $this->requiredPositiveInt($input['version'] ?? ($input['expectedVersion'] ?? null), 'version');
        $paymentMethod = $this->validatePaymentMethod($input['paymentMethod'] ?? ($input['payment_method'] ?? 'COD'));
        $note = $this->optionalText($input['note'] ?? null, 500, 'note');
        if ($paymentMethod === 'VNPAY') {
            $this->assertVnpayConfigured();
        }

        $apply = function () use ($actor, $rentalId, $newEndDate, $expectedVersion, $paymentMethod, $note): array {
            $pdo = $this->model->pdo;
            $customerId = (int) $actor['id'];
            $rental = $this->model->findRental($rentalId, $customerId, true);
            if (!$rental) {
                throw new ApiException('Không tìm thấy đơn thuê của bạn.', 404, ['code' => 'RENTAL_NOT_FOUND']);
            }
            if ((int) $rental['version'] !== $expectedVersion) {
                throw new ApiException('Đơn thuê đã thay đổi phiên bản. Vui lòng tải lại.', 409, ['code' => 'RENTAL_VERSION_CONFLICT']);
            }
            if (!in_array($rental['rental_status'], ['CONFIRMED', 'DELIVERED'], true)) {
                throw new ApiException('Chỉ có thể gia hạn đơn thuê đã xác nhận hoặc đang thuê chưa quá hạn.', 409, ['code' => 'EXTENSION_NOT_ALLOWED']);
            }

            $oldEndDate = (string) $rental['end_date'];
            $startDate = (string) $rental['start_date'];
            $today = $this->todayHoChiMinh();
            if ($newEndDate <= $oldEndDate || $newEndDate < $today) {
                throw new ApiException('Ngày kết thúc mới phải sau ngày kết thúc hiện tại.', 422, [
                    'code' => 'INVALID_EXTENSION_DATE',
                    'fields' => ['newEndDate' => "Ngày gia hạn phải sau {$oldEndDate}."],
                ]);
            }

            $newRentalDays = self::calculateRentalDays($startDate, $newEndDate);
            $maxDays = (int) $rental['max_days_snapshot'];
            if ($newRentalDays > $maxDays) {
                throw new ApiException("Tổng thời gian thuê sau gia hạn không được vượt quá {$maxDays} ngày.", 422, [
                    'code' => 'EXCEEDS_MAX_DAYS',
                    'fields' => ['newEndDate' => "Tổng số ngày thuê tối đa là {$maxDays} ngày."],
                ]);
            }

            $variantId = (int) $rental['variant_id'];
            $config = $this->model->findConfigByVariant($variantId, true);
            if (!$config) {
                throw new ApiException('Cấu hình thuê của SKU không còn tồn tại.', 409, ['code' => 'RENTAL_DISABLED']);
            }

            $occupying = $this->model->occupyingOrdersForVariant($variantId, $rentalId, true);
            $checkFrom = self::addDays($oldEndDate, 1);
            $available = self::computeAvailableUnits((int) $config['rental_pool_quantity'], $occupying, $checkFrom, $newEndDate, $today);
            $quantity = (int) $rental['quantity'];
            if ($available < $quantity) {
                throw new ApiException('Khoảng ngày gia hạn đã trùng lịch đặt của khách khác.', 409, [
                    'code' => 'NOT_AVAILABLE',
                    'available' => $available,
                ]);
            }

            $dailyPrice = RentalModel::money($rental['daily_price_snapshot']);
            $monthlyPrice = $rental['monthly_price_snapshot'] !== null ? RentalModel::money($rental['monthly_price_snapshot']) : null;
            $oldRentalSubtotal = RentalModel::money($rental['rental_subtotal']);
            $newUnitFee = self::calculateUnitRentalFee($newRentalDays, $dailyPrice, $monthlyPrice);
            $newRentalSubtotal = max($oldRentalSubtotal, $newUnitFee * $quantity);
            $additionalAmount = $newRentalSubtotal - $oldRentalSubtotal;
            $addedDays = self::daysAfter($oldEndDate, $newEndDate);

            $paymentId = null;
            $paymentPayload = null;
            if ($additionalAmount > 0) {
                $nowUtc = $this->nowUtc();
                $extCode = ($paymentMethod === 'VNPAY' ? 'VNPAY-EXT-' : 'COD-EXT-') . $rental['rental_code'] . '-' . strtoupper(bin2hex(random_bytes(3)));
                $expiresAt = $paymentMethod === 'VNPAY' ? gmdate('Y-m-d H:i:s', $nowUtc->getTimestamp() + 900) : null;
                $ledgerStatus = $paymentMethod === 'VNPAY' ? 'PENDING' : 'UNPAID';
                $pdo->prepare("
                    INSERT INTO payments (rental_order_id, payment_purpose, payment_code, payment_method, amount, status, expires_at)
                    VALUES (?, 'EXTENSION', ?, ?, ?, ?, ?)
                ")->execute([$rentalId, $extCode, $paymentMethod, $additionalAmount, $ledgerStatus, $expiresAt]);
                $paymentId = (int) $pdo->lastInsertId();

                if ($paymentMethod === 'VNPAY') {
                    $stmt = $pdo->prepare('SELECT * FROM payments WHERE id = ?');
                    $stmt->execute([$paymentId]);
                    $pRow = $stmt->fetch(PDO::FETCH_ASSOC);
                    $paymentPayload = [
                        'attemptReference' => $pRow['payment_code'],
                        'expiresAt' => RentalModel::isoUtc($pRow['expires_at']),
                        'redirectUrl' => $this->buildVnpayRedirect($pRow),
                    ];
                }
            }

            $pdo->prepare("
                INSERT INTO rental_extensions (
                    rental_order_id, previous_end_date, new_end_date, added_days, additional_amount, payment_id, payment_method, status, note, requested_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'APPLIED', ?, ?)
            ")->execute([$rentalId, $oldEndDate, $newEndDate, $addedDays, $additionalAmount, $paymentId, $paymentMethod, $note, $customerId]);

            $newTotalAmount = RentalModel::money($rental['total_amount']) + $additionalAmount;
            $newExtensionTotal = RentalModel::money($rental['extension_total']) + $additionalAmount;
            $newExtensionUnpaid = RentalModel::money($rental['extension_unpaid_amount']) + $additionalAmount;

            $pdo->prepare("
                UPDATE rental_orders
                SET end_date = ?,
                    rental_days = ?,
                    unit_rental_fee = ?,
                    rental_subtotal = ?,
                    total_amount = ?,
                    extension_total = ?,
                    extension_unpaid_amount = ?,
                    version = version + 1
                WHERE id = ?
            ")->execute([
                $newEndDate,
                $newRentalDays,
                $newUnitFee,
                $newRentalSubtotal,
                $newTotalAmount,
                $newExtensionTotal,
                $newExtensionUnpaid,
                $rentalId,
            ]);

            $this->model->appendHistory(
                $rentalId,
                $rental['rental_status'],
                $rental['rental_status'],
                $customerId,
                'CUSTOMER',
                "Gia hạn thuê từ {$oldEndDate} đến {$newEndDate} (+{$addedDays} ngày, phí thêm " . number_format($additionalAmount, 0, ',', '.') . ' ₫).'
            );

            (new AuditModel($pdo))->record($customerId, 'CUSTOMER', 'RENTAL_EXTENDED', 'rental_order', $rentalId, [
                'previousEndDate' => $oldEndDate,
                'newEndDate' => $newEndDate,
                'addedDays' => $addedDays,
                'additionalAmount' => $additionalAmount,
            ]);

            $updated = $this->model->findRental($rentalId, $customerId, true);
            return [
                'rental' => $this->formatRentalDetail($updated, $actor),
                'additionalAmount' => $additionalAmount,
                'payment' => $paymentPayload,
            ];
        };

        if ($idempotencyKey !== null && trim($idempotencyKey) !== '') {
            $cleanKey = $this->validateIdempotencyKey($idempotencyKey);
            return $this->runIdempotent($actor, "rental-extend:{$rentalId}", $cleanKey, [
                'newEndDate' => $newEndDate,
                'version' => $expectedVersion,
                'paymentMethod' => $paymentMethod,
            ], $apply);
        }

        $pdo = $this->model->pdo;
        $pdo->beginTransaction();
        try {
            $res = $apply();
            $pdo->commit();
            return $res;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    }

    public function listAdminConfigs(array $query): array
    {
        $this->syncTimeBasedStates();
        $enabled = trim((string) ($query['enabled'] ?? ''));
        if (!in_array($enabled, ['', '0', '1'], true)) {
            throw new ApiException('Bộ lọc trạng thái cho thuê không hợp lệ.', 422, ['code' => 'INVALID_FILTER']);
        }
        $filters = [
            'categoryId' => $this->optionalPositiveInt($query['category_id'] ?? null, 'category_id'),
            'enabled' => $enabled,
            'search' => mb_substr(trim((string) ($query['search'] ?? '')), 0, 120),
            'page' => $this->boundedInt($query['page'] ?? 1, 1, 100000, 'page'),
            'pageSize' => $this->boundedInt($query['pageSize'] ?? ($query['page_size'] ?? 20), 1, 100, 'pageSize'),
        ];

        $result = $this->model->listAdminConfigs($filters);
        return [
            'items' => array_map(fn (array $row): array => $this->formatAdminConfig($row), $result['rows']),
            'pagination' => $result['pagination'],
        ];
    }

    public function getAdminConfig(int $variantId): array
    {
        $this->syncTimeBasedStates();
        $row = $this->model->findAdminConfigDetail($variantId);
        if (!$row) {
            throw new ApiException('Không tìm thấy SKU.', 404, ['code' => 'VARIANT_NOT_FOUND']);
        }
        return $this->formatAdminConfig($row);
    }

    /**
     * RENT-01: Enable/disable rental per SKU and transfer stock cleanly between sales stock and rental pool via inventory_movements.
     */
    public function saveAdminConfig(array $actor, int $variantId, array $input): array
    {
        if ($actor['role'] !== 'ADMIN') {
            throw new ApiException('Chỉ ADMIN mới được cấu hình cho thuê.', 403, ['code' => 'FORBIDDEN']);
        }
        $this->syncTimeBasedStates();

        $isEnabled = filter_var($input['isEnabled'] ?? ($input['is_enabled'] ?? null), FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($isEnabled === null) {
            throw new ApiException('Trạng thái bật/tắt cho thuê không hợp lệ.', 422, [
                'code' => 'INVALID_ENABLED',
                'fields' => ['isEnabled' => 'Cần chọn bật hoặc tắt cho thuê.'],
            ]);
        }

        $dailyPrice = $this->requiredPositiveMoney($input['dailyPrice'] ?? ($input['daily_price'] ?? null), 'dailyPrice');
        $rawMonthly = $input['monthlyPrice'] ?? ($input['monthly_price'] ?? null);
        $monthlyPrice = ($rawMonthly === null || $rawMonthly === '') ? null : $this->requiredPositiveMoney($rawMonthly, 'monthlyPrice');
        $depositAmount = $this->requiredNonNegativeMoney($input['depositAmount'] ?? ($input['deposit_amount'] ?? null), 'depositAmount');
        $lateFeePerDay = $this->requiredNonNegativeMoney($input['lateFeePerDay'] ?? ($input['late_fee_per_day'] ?? null), 'lateFeePerDay');
        $minDays = $this->boundedInt($input['minDays'] ?? ($input['min_days'] ?? 1), 1, 365, 'minDays');
        $maxDays = $this->boundedInt($input['maxDays'] ?? ($input['max_days'] ?? 90), 1, 365, 'maxDays');
        if ($maxDays < $minDays) {
            throw new ApiException('Số ngày thuê tối đa phải lớn hơn hoặc bằng số ngày tối thiểu.', 422, [
                'code' => 'INVALID_DAYS_RANGE',
                'fields' => ['maxDays' => 'Số ngày tối đa phải >= số ngày tối thiểu.'],
            ]);
        }
        $requestedPool = $this->boundedInt($input['rentalPoolQuantity'] ?? ($input['rental_pool_quantity'] ?? 0), 0, 100000, 'rentalPoolQuantity');
        $pauseOnly = filter_var($input['pauseOnly'] ?? ($input['pause_only'] ?? false), FILTER_VALIDATE_BOOLEAN);

        if ($isEnabled && $requestedPool < 1) {
            throw new ApiException('Khi bật cho thuê, số đơn vị dành cho thuê phải ít nhất là 1.', 422, [
                'code' => 'POOL_QUANTITY_REQUIRED',
                'fields' => ['rentalPoolQuantity' => 'Nhập ít nhất 1 đơn vị chuyển sang kho thuê.'],
            ]);
        }

        $pdo = $this->model->pdo;
        $pdo->beginTransaction();
        try {
            $variant = $this->model->lockVariantForAdmin($variantId);
            if (!$variant) {
                throw new ApiException('Không tìm thấy SKU.', 404, ['code' => 'VARIANT_NOT_FOUND']);
            }
            $existing = $this->model->findConfigByVariant($variantId, true);
            $currentPool = $existing ? (int) $existing['rental_pool_quantity'] : 0;
            $currentOnHand = $existing ? (int) $existing['rental_on_hand_quantity'] : 0;
            $currentlyOut = max(0, $currentPool - $currentOnHand);
            $unfinishedCount = $this->model->countUnfinishedForVariant($variantId, true);

            $targetPool = $requestedPool;
            if (!$isEnabled) {
                if ($unfinishedCount > 0) {
                    if (!$pauseOnly && $requestedPool < $currentPool) {
                        throw new ApiException(
                            "SKU đang có {$unfinishedCount} đơn thuê chưa hoàn tất. Không thể thu hồi kho thuê cho tới khi đóng hết đơn (hoặc chọn tạm ngưng nhận đơn mới).",
                            409,
                            ['code' => 'RENTAL_HAS_ACTIVE_ORDERS', 'activeOrders' => $unfinishedCount]
                        );
                    }
                    if (!$pauseOnly && !array_key_exists('pauseOnly', $input) && !array_key_exists('pause_only', $input)) {
                        throw new ApiException(
                            "SKU đang có {$unfinishedCount} đơn thuê chưa hoàn tất. Không thể tắt và thu hồi kho thuê khi còn đơn đang hoạt động.",
                            409,
                            ['code' => 'RENTAL_HAS_ACTIVE_ORDERS', 'activeOrders' => $unfinishedCount]
                        );
                    }
                    // pauseOnly = true: stop accepting new orders while keeping current rental pool intact.
                    $targetPool = $currentPool;
                } else {
                    // No active rental orders: disabling returns the entire rental pool back to sales stock per SPEC §3.2.
                    $targetPool = 0;
                }
            }

            // Ensure targetPool still covers all booked/out units even when enabled.
            if ($targetPool < $currentPool) {
                $today = $this->todayHoChiMinh();
                $occupying = $this->model->occupyingOrdersForVariant($variantId, null, true);
                $bookedUnits = array_sum(array_map(static fn (array $o): int => (int) $o['quantity'], $occupying));
                $minRequiredPool = max($currentlyOut, $bookedUnits);
                if ($targetPool < $minRequiredPool) {
                    throw new ApiException(
                        "Đang có {$minRequiredPool} đơn vị đang cho thuê hoặc giữ lịch. Kho thuê không thể giảm xuống dưới {$minRequiredPool}.",
                        409,
                        ['code' => 'RENTAL_HAS_ACTIVE_ORDERS', 'minimumPool' => $minRequiredPool, 'activeOrders' => $unfinishedCount]
                    );
                }
            }

            $delta = $targetPool - $currentPool;
            $salesBefore = (int) $variant['stock_quantity'];
            $newOnHand = $currentOnHand;

            if ($delta > 0) {
                if ($salesBefore < $delta) {
                    throw new ApiException(
                        "Tồn bán hiện tại ({$salesBefore}) không đủ để chuyển {$delta} đơn vị sang kho thuê.",
                        409,
                        ['code' => 'INSUFFICIENT_SALES_STOCK', 'salesStock' => $salesBefore]
                    );
                }
                $salesAfter = $salesBefore - $delta;
                $pdo->prepare('UPDATE product_variants SET stock_quantity = ? WHERE id = ?')->execute([$salesAfter, $variantId]);
                $newOnHand = $currentOnHand + $delta;
                $ref = 'RENTAL-POOL-IN-' . $variantId . '-' . strtoupper(bin2hex(random_bytes(4)));
                $this->model->recordInventoryMovement(
                    $variantId,
                    'RENTAL_POOL_IN',
                    -$delta,
                    $salesBefore,
                    $salesAfter,
                    $ref,
                    "Chuyển {$delta} đơn vị từ tồn bán sang kho thuê (kho thuê: {$currentPool} -> {$targetPool})",
                    (int) $actor['id'],
                    'ADMIN'
                );
            } elseif ($delta < 0) {
                $returnToSales = -$delta;
                if ($currentOnHand < $returnToSales) {
                    throw new ApiException(
                        "Kho thuê tại chỗ chỉ còn {$currentOnHand} máy, chưa thể thu hồi {$returnToSales} máy về tồn bán.",
                        409,
                        ['code' => 'RENTAL_UNITS_OUT', 'rentalOnHand' => $currentOnHand]
                    );
                }
                $salesAfter = $salesBefore + $returnToSales;
                $pdo->prepare('UPDATE product_variants SET stock_quantity = ? WHERE id = ?')->execute([$salesAfter, $variantId]);
                $newOnHand = $currentOnHand - $returnToSales;
                $ref = 'RENTAL-POOL-OUT-' . $variantId . '-' . strtoupper(bin2hex(random_bytes(4)));
                $this->model->recordInventoryMovement(
                    $variantId,
                    'RENTAL_POOL_OUT',
                    $returnToSales,
                    $salesBefore,
                    $salesAfter,
                    $ref,
                    "Thu hồi {$returnToSales} đơn vị từ kho thuê về tồn bán (kho thuê: {$currentPool} -> {$targetPool})",
                    (int) $actor['id'],
                    'ADMIN'
                );
            }

            $this->model->upsertConfig($variantId, [
                'isEnabled' => $isEnabled,
                'dailyPrice' => $dailyPrice,
                'monthlyPrice' => $monthlyPrice,
                'depositAmount' => $depositAmount,
                'lateFeePerDay' => $lateFeePerDay,
                'minDays' => $minDays,
                'maxDays' => $maxDays,
                'rentalPoolQuantity' => $targetPool,
                'rentalOnHandQuantity' => $newOnHand,
            ], (int) $actor['id']);

            (new AuditModel($pdo))->record((int) $actor['id'], 'ADMIN', 'RENTAL_CONFIG_UPDATED', 'rental_config', $variantId, [
                'sku' => $variant['sku'],
                'isEnabled' => $isEnabled,
                'dailyPrice' => $dailyPrice,
                'monthlyPrice' => $monthlyPrice,
                'depositAmount' => $depositAmount,
                'lateFeePerDay' => $lateFeePerDay,
                'minDays' => $minDays,
                'maxDays' => $maxDays,
                'poolBefore' => $currentPool,
                'poolAfter' => $targetPool,
            ]);

            $pdo->commit();
            return $this->getAdminConfig($variantId);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    }

    /**
     * Settles verified VNPay IPN callbacks for rental initial & extension payments.
     * Signature and TmnCode are already verified by PaymentService::ipn().
     */
    public function handleVnpayIpn(array $foundPayment, array $params): array
    {
        $rentalId = (int) $foundPayment['rental_order_id'];
        $pdo = $this->model->pdo;
        $pdo->beginTransaction();
        try {
            $rental = $this->model->findRental($rentalId, null, true);
            if (!$rental) {
                $pdo->rollBack();
                return ['RspCode' => '01', 'Message' => 'Payment not found'];
            }
            $payments = $this->model->paymentsForRental($rentalId, true);
            $payment = null;
            foreach ($payments as $row) {
                if ((string) $row['id'] === (string) $foundPayment['id']) {
                    $payment = $row;
                    break;
                }
            }
            if (!$payment || $payment['payment_method'] !== 'VNPAY') {
                $pdo->rollBack();
                return ['RspCode' => '01', 'Message' => 'Payment not found'];
            }

            $expectedVnpAmount = (string) (RentalModel::money($payment['amount']) * 100);
            if (($params['vnp_Amount'] ?? '') !== $expectedVnpAmount) {
                $pdo->rollBack();
                return ['RspCode' => '04', 'Message' => 'Invalid amount'];
            }

            if (in_array($payment['status'], ['PAID', 'DEPOSIT_REFUNDED', 'PARTIALLY_REFUNDED', 'REFUNDED'], true)) {
                $pdo->commit();
                return ['RspCode' => '02', 'Message' => 'Already confirmed'];
            }

            if (($params['vnp_ResponseCode'] ?? '') === '00' && ($params['vnp_TransactionStatus'] ?? '') === '00') {
                $reference = $params['vnp_TransactionNo'] ?? '';
                if (!preg_match('/^[1-9][0-9]{0,70}$/D', $reference)) {
                    $pdo->rollBack();
                    return ['RspCode' => '97', 'Message' => 'Invalid transaction'];
                }
                $payDate = DateTimeImmutable::createFromFormat('!YmdHis', $params['vnp_PayDate'] ?? '', new DateTimeZone('Asia/Ho_Chi_Minh'));
                if (
                    !$payDate
                    || $payDate->format('YmdHis') !== ($params['vnp_PayDate'] ?? '')
                    || $payDate->getTimestamp() < strtotime($payment['created_at'] . ' UTC') - 60
                    || $payDate->getTimestamp() > $this->nowUtc()->getTimestamp() + 300
                ) {
                    $pdo->rollBack();
                    return ['RspCode' => '97', 'Message' => 'Invalid payment date'];
                }

                $utcPaidAt = $payDate->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
                $late = $payment['expires_at'] !== null && strtotime($payment['expires_at'] . ' UTC') < $payDate->getTimestamp();
                $notifier = new NotificationModel($pdo);

                if (($payment['payment_purpose'] ?? 'INITIAL') === 'EXTENSION') {
                    $pdo->prepare("UPDATE payments SET status = 'PAID', paid_at = ?, provider_transaction_code = ? WHERE id = ?")
                        ->execute([$utcPaidAt, 'VNPAY:' . $reference, $payment['id']]);
                    $extAmount = RentalModel::money($payment['amount']);
                    $remainingExtUnpaid = max(0, RentalModel::money($rental['extension_unpaid_amount']) - $extAmount);
                    $pdo->prepare('UPDATE rental_orders SET extension_unpaid_amount = ?, version = version + 1 WHERE id = ?')
                        ->execute([$remainingExtUnpaid, $rentalId]);
                    $this->model->insertPaymentEvent((int) $payment['id'], 'PAID', $extAmount, null, 'SYSTEM', 'VNPAY:' . $reference, 'VNPay Sandbox xác nhận phí gia hạn thuê.');
                    $notifier->create((int) $rental['customer_id'], "rental:{$rentalId}:ext-paid:{$payment['id']}", 'RENTAL', 'Đã thanh toán phí gia hạn thuê', "Khoản phí gia hạn cho đơn thuê #{$rental['rental_code']} đã được xác nhận.", "/account/rentals/{$rentalId}");
                } elseif ($late || $rental['rental_status'] !== 'PENDING_PAYMENT') {
                    // Late payment after expiry/cancellation: release slot if still pending and record simulated refund per SPEC state machine.
                    $pdo->prepare("UPDATE payments SET status = 'REFUNDED', paid_at = ?, provider_transaction_code = ? WHERE id = ?")
                        ->execute([$utcPaidAt, 'VNPAY:' . $reference, $payment['id']]);
                    if ($rental['rental_status'] === 'PENDING_PAYMENT') {
                        $pdo->prepare("UPDATE rental_orders SET rental_status = 'CANCELLED', payment_status = 'REFUNDED', cancellation_reason = ?, version = version + 1 WHERE id = ?")
                            ->execute(['Thanh toán VNPay đến sau khi hết hạn giữ chỗ 15 phút.', $rentalId]);
                        $this->model->appendHistory($rentalId, 'PENDING_PAYMENT', 'CANCELLED', null, 'SYSTEM', 'VNPay thanh toán trễ sau 15 phút; hủy đơn và ghi nhận hoàn tiền mô phỏng.');
                    } else {
                        $pdo->prepare("UPDATE rental_orders SET payment_status = 'REFUNDED', version = version + 1 WHERE id = ?")
                            ->execute([$rentalId]);
                    }
                    $this->model->insertPaymentEvent((int) $payment['id'], 'REFUND_SIMULATED', RentalModel::money($payment['amount']), null, 'SYSTEM', 'VNPAY-LATE-REFUND:' . $reference, 'Thanh toán đến sau khi đơn hết hạn/hủy; ghi nhận hoàn tiền mô phỏng.');
                    $notifier->create((int) $rental['customer_id'], "rental:{$rentalId}:late-refund", 'RENTAL', 'Đơn thuê hết hạn — đã ghi nhận hoàn tiền mô phỏng', "Thanh toán VNPay cho đơn #{$rental['rental_code']} đến sau thời hạn 15 phút. Đã ghi nhận hoàn tiền mô phỏng.", "/account/rentals/{$rentalId}");
                } else {
                    $pdo->prepare("UPDATE payments SET status = 'PAID', paid_at = ?, provider_transaction_code = ? WHERE id = ?")
                        ->execute([$utcPaidAt, 'VNPAY:' . $reference, $payment['id']]);
                    $pdo->prepare("UPDATE rental_orders SET rental_status = 'CONFIRMED_PENDING', payment_status = 'DEPOSIT_HELD', version = version + 1 WHERE id = ?")
                        ->execute([$rentalId]);
                    $this->model->appendHistory($rentalId, 'PENDING_PAYMENT', 'CONFIRMED_PENDING', null, 'SYSTEM', 'VNPay Sandbox xác nhận thanh toán phí thuê và tạm giữ tiền cọc.');
                    $this->model->insertPaymentEvent((int) $payment['id'], 'PAID', RentalModel::money($payment['amount']), null, 'SYSTEM', 'VNPAY:' . $reference, 'VNPay Sandbox IPN verified cho đơn thuê.');
                    (new AuditModel($pdo))->record(null, 'SYSTEM', 'RENTAL_PAYMENT_CONFIRMED', 'rental_order', $rentalId, [
                        'paymentId' => (int) $payment['id'],
                        'amount' => RentalModel::money($payment['amount']),
                    ]);
                    $notifier->create((int) $rental['customer_id'], "rental:{$rentalId}:paid", 'RENTAL', 'Đã thanh toán đơn thuê & đặt cọc', "Đơn thuê #{$rental['rental_code']} đã nhận thanh toán VNPay và đang chờ nhân viên xác nhận lịch giao.", "/account/rentals/{$rentalId}");
                    foreach ($notifier->activeRecipientIds('SALES') as $salesId) {
                        $notifier->create($salesId, "rental:{$rentalId}:sales-vnpay-paid", 'RENTAL', 'Đơn thuê VNPay chờ xác nhận', "Đơn thuê #{$rental['rental_code']} đã thanh toán VNPay, chờ xác nhận.", '/sales/rentals');
                    }
                }
            } else {
                $pdo->prepare("UPDATE payments SET status = 'FAILED' WHERE id = ? AND status = 'PENDING'")->execute([$payment['id']]);
                $this->model->insertPaymentEvent((int) $payment['id'], 'FAILED', RentalModel::money($payment['amount']), null, 'SYSTEM', null, 'VNPay Sandbox phản hồi mã ' . ($params['vnp_ResponseCode'] ?? 'unknown'));
            }

            $pdo->commit();
            return ['RspCode' => '00', 'Message' => 'Confirm success'];
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    }

    private function applyConfirm(PDO $pdo, array $rental, array $actor, array $input): array
    {
        $from = (string) $rental['rental_status'];
        if (!in_array($from, ['PENDING_CONFIRM', 'CONFIRMED_PENDING'], true)) {
            throw new ApiException('Đơn thuê không ở trạng thái chờ xác nhận.', 409, ['code' => 'INVALID_RENTAL_TRANSITION']);
        }
        if ($rental['payment_method'] === 'VNPAY' && $rental['payment_status'] !== 'DEPOSIT_HELD') {
            throw new ApiException('Đơn thuê VNPay chưa hoàn tất thanh toán.', 409, ['code' => 'PAYMENT_NOT_PAID']);
        }

        $note = $this->optionalText($input['note'] ?? ($input['reason'] ?? null), 500, 'note') ?? 'Nhân viên xác nhận đơn thuê và lịch bàn giao.';
        $rentalId = (int) $rental['id'];
        $actorId = (int) $actor['id'];

        $pdo->prepare("
            UPDATE rental_orders
            SET rental_status = 'CONFIRMED', confirmed_by = ?, confirmed_at = UTC_TIMESTAMP(), version = version + 1
            WHERE id = ?
        ")->execute([$actorId, $rentalId]);

        $this->model->appendHistory($rentalId, $from, 'CONFIRMED', $actorId, $actor['role'], $note);
        (new AuditModel($pdo))->record($actorId, $actor['role'], 'RENTAL_CONFIRMED', 'rental_order', $rentalId, [
            'fromStatus' => $from,
            'toStatus' => 'CONFIRMED',
        ]);

        $notifier = new NotificationModel($pdo);
        $notifier->create(
            (int) $rental['customer_id'],
            "rental:{$rentalId}:confirmed",
            'RENTAL',
            'Đơn thuê đã được xác nhận',
            "Đơn thuê #{$rental['rental_code']} ({$rental['product_name_snapshot']}) đã được xác nhận, lịch giao ngày {$rental['start_date']}.",
            "/account/rentals/{$rentalId}"
        );
        if ((string) $rental['start_date'] <= self::addDays($this->todayHoChiMinh(), 1)) {
            $notifier->create(
                (int) $rental['customer_id'],
                "rental:{$rentalId}:upcoming-delivery:{$rental['start_date']}",
                'RENTAL',
                'Thiết bị thuê sắp được giao',
                "Đơn thuê #{$rental['rental_code']} sẽ được bàn giao vào ngày {$rental['start_date']}.",
                "/account/rentals/{$rentalId}"
            );
        }
        foreach ($notifier->activeRecipientIds('WAREHOUSE') as $whId) {
            $notifier->create($whId, "rental:{$rentalId}:wh-prepare", 'RENTAL', 'Đơn thuê mới chờ xuất kho bàn giao', "Đơn thuê #{$rental['rental_code']} cần giao ngày {$rental['start_date']}.", '/warehouse/rentals');
        }

        return $this->formatRentalDetail($this->model->findRental($rentalId, null, true), $actor);
    }

    private function applyCancelOrReject(PDO $pdo, array $rental, array $actor, array $input, bool $isReject): array
    {
        $from = (string) $rental['rental_status'];
        $allowedFrom = $isReject
            ? ['PENDING_CONFIRM', 'CONFIRMED_PENDING']
            : ['PENDING_PAYMENT', 'PENDING_CONFIRM', 'CONFIRMED_PENDING', 'CONFIRMED'];

        if (!in_array($from, $allowedFrom, true)) {
            throw new ApiException(
                in_array($from, ['DELIVERED', 'OVERDUE', 'RETURNED', 'INSPECTED', 'CLOSED'], true)
                    ? 'Không thể hủy đơn thuê sau khi thiết bị đã được bàn giao.'
                    : 'Không thể chuyển đơn thuê sang trạng thái hủy ở bước này.',
                409,
                ['code' => 'CANNOT_CANCEL_RENTAL']
            );
        }

        $reason = trim((string) ($input['reason'] ?? ($input['note'] ?? '')));
        if ($reason === '' || mb_strlen($reason) < 3 || mb_strlen($reason) > 500) {
            throw new ApiException('Vui lòng nhập lý do từ 3 đến 500 ký tự.', 422, [
                'code' => 'REASON_REQUIRED',
                'fields' => ['reason' => 'Lý do bắt buộc (3–500 ký tự).'],
            ]);
        }

        $rentalId = (int) $rental['id'];
        $actorId = (int) $actor['id'];
        $payments = $this->model->paymentsForRental($rentalId, true);
        $wasPaid = in_array($rental['payment_status'], ['DEPOSIT_HELD', 'PAID'], true);
        $nextPaymentStatus = $rental['payment_status'];

        if ($wasPaid) {
            $nextPaymentStatus = 'REFUNDED';
            foreach ($payments as $p) {
                if ($p['status'] === 'PAID') {
                    $pdo->prepare("UPDATE payments SET status = 'REFUNDED' WHERE id = ?")->execute([$p['id']]);
                    $this->model->insertPaymentEvent(
                        (int) $p['id'],
                        'REFUND_SIMULATED',
                        RentalModel::money($p['amount']),
                        $actorId,
                        $actor['role'],
                        "RENTAL-CANCEL-REFUND:{$rentalId}:{$p['id']}",
                        ($isReject ? 'Từ chối đơn thuê: ' : 'Hủy đơn thuê trước giao: ') . $reason
                    );
                }
            }
        } else {
            foreach ($payments as $p) {
                if (in_array($p['status'], ['PENDING', 'UNPAID'], true)) {
                    $pdo->prepare("UPDATE payments SET status = 'FAILED' WHERE id = ?")->execute([$p['id']]);
                }
            }
        }

        $refundedDeposit = $wasPaid ? RentalModel::money($rental['deposit_total']) : 0;
        $column = $isReject ? 'rejection_reason' : 'cancellation_reason';
        $pdo->prepare("
            UPDATE rental_orders
            SET rental_status = 'CANCELLED',
                payment_status = ?,
                deposit_refund_amount = ?,
                {$column} = ?,
                version = version + 1
            WHERE id = ?
        ")->execute([$nextPaymentStatus, $refundedDeposit, $reason, $rentalId]);

        $historyNote = ($isReject ? 'Từ chối đơn thuê: ' : 'Hủy đơn thuê: ') . $reason . ($wasPaid ? ' (Đã ghi nhận hoàn tiền mô phỏng)' : '');
        $this->model->appendHistory($rentalId, $from, 'CANCELLED', $actorId, $actor['role'], mb_substr($historyNote, 0, 500));

        (new AuditModel($pdo))->record($actorId, $actor['role'], $isReject ? 'RENTAL_REJECTED' : 'RENTAL_CANCELLED', 'rental_order', $rentalId, [
            'fromStatus' => $from,
            'reason' => $reason,
            'simulatedRefund' => $wasPaid,
        ]);

        $notifier = new NotificationModel($pdo);
        if ($actor['role'] !== 'CUSTOMER') {
            $notifier->create(
                (int) $rental['customer_id'],
                "rental:{$rentalId}:cancelled",
                'RENTAL',
                $isReject ? 'Đơn thuê bị từ chối' : 'Đơn thuê đã bị hủy',
                "Đơn thuê #{$rental['rental_code']}: {$reason}" . ($wasPaid ? ' Khoản đã thanh toán được hoàn mô phỏng.' : ''),
                "/account/rentals/{$rentalId}"
            );
        } else {
            foreach ($notifier->activeRecipientIds('SALES') as $salesId) {
                $notifier->create($salesId, "rental:{$rentalId}:customer-cancelled", 'RENTAL', 'Khách hàng đã hủy đơn thuê', "Đơn thuê #{$rental['rental_code']} đã được khách hủy trước khi giao.", '/sales/rentals');
            }
        }

        return $this->formatRentalDetail($this->model->findRental($rentalId, null, true), $actor);
    }

    private function applyDeliver(PDO $pdo, array $rental, array $actor, array $input): array
    {
        if ($rental['rental_status'] !== 'CONFIRMED') {
            throw new ApiException('Chỉ có thể xuất kho bàn giao cho đơn thuê đã được SALES xác nhận (CONFIRMED).', 409, ['code' => 'INVALID_RENTAL_TRANSITION']);
        }

        // Handover is allowed from one day before the rental starts (the same "due tomorrow" window used for notifications).
        if ((string) $rental['start_date'] > self::addDays($this->todayHoChiMinh(), 1)) {
            throw new ApiException('Chưa đến ngày bàn giao: chỉ được giao từ 1 ngày trước ngày bắt đầu thuê (' . $rental['start_date'] . ').', 409, [
                'code' => 'DELIVERY_TOO_EARLY',
                'startDate' => (string) $rental['start_date'],
            ]);
        }

        $handoverNote = trim((string) ($input['handoverNote'] ?? ($input['note'] ?? '')));
        if ($handoverNote === '' || mb_strlen($handoverNote) < 3 || mb_strlen($handoverNote) > 1000) {
            throw new ApiException('Cần ghi biên bản tình trạng thiết bị khi bàn giao (3–1000 ký tự).', 422, [
                'code' => 'HANDOVER_NOTE_REQUIRED',
                'fields' => ['handoverNote' => 'Nhập biên bản tình trạng thiết bị trước khi giao.'],
            ]);
        }
        $photos = $this->validatePhotos($input['photos'] ?? ($input['handoverPhotos'] ?? []));

        if ($rental['payment_method'] === 'COD') {
            // Missing flag must NOT count as collected: money is only recorded when the warehouse confirms it.
            $codCollected = filter_var($input['codCollected'] ?? ($input['cod_collected'] ?? false), FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
            if ($codCollected !== true) {
                throw new ApiException('Đơn COD cần xác nhận đã thu đủ phí thuê và tiền cọc khi bàn giao.', 422, [
                    'code' => 'COD_COLLECTION_REQUIRED',
                    'fields' => ['codCollected' => 'Xác nhận đã thu phí thuê + tiền cọc COD.'],
                ]);
            }
        } elseif ($rental['payment_status'] !== 'DEPOSIT_HELD') {
            throw new ApiException('Đơn thuê VNPay chưa ghi nhận tiền cọc hợp lệ.', 409, ['code' => 'PAYMENT_NOT_PAID']);
        }

        $rentalId = (int) $rental['id'];
        $variantId = (int) $rental['variant_id'];
        $quantity = (int) $rental['quantity'];
        $actorId = (int) $actor['id'];

        $config = $this->model->findConfigByVariant($variantId, true);
        if (!$config || (int) $config['rental_on_hand_quantity'] < $quantity) {
            throw new ApiException('Số lượng máy thực tế trong kho thuê không đủ để xuất bàn giao.', 409, [
                'code' => 'INSUFFICIENT_RENTAL_ON_HAND',
                'rentalOnHand' => $config ? (int) $config['rental_on_hand_quantity'] : 0,
            ]);
        }

        $onHandBefore = (int) $config['rental_on_hand_quantity'];
        $onHandAfter = $onHandBefore - $quantity;
        $pdo->prepare('UPDATE rental_configs SET rental_on_hand_quantity = ? WHERE variant_id = ?')
            ->execute([$onHandAfter, $variantId]);

        $this->model->recordInventoryMovement(
            $variantId,
            'RENTAL_OUT',
            -$quantity,
            $onHandBefore,
            $onHandAfter,
            "RENTAL-{$rentalId}-OUT",
            "Xuất kho bàn giao đơn thuê #{$rental['rental_code']}: " . mb_substr($handoverNote, 0, 200),
            $actorId,
            'WAREHOUSE'
        );

        if ($rental['payment_method'] === 'COD') {
            $payments = $this->model->paymentsForRental($rentalId, true);
            foreach ($payments as $p) {
                if ($p['status'] === 'UNPAID') {
                    $pdo->prepare("UPDATE payments SET status = 'PAID', paid_at = UTC_TIMESTAMP() WHERE id = ?")->execute([$p['id']]);
                    $this->model->insertPaymentEvent((int) $p['id'], 'PAID', RentalModel::money($p['amount']), $actorId, 'WAREHOUSE', "RENTAL-COD-PAID:{$rentalId}:{$p['id']}", 'Đã thu tiền thuê và tiền cọc COD khi bàn giao.');
                }
            }
        }

        $serials = is_array($input['serialCodes'] ?? null) ? array_values($input['serialCodes']) : [];
        $items = $this->model->itemsForRental($rentalId);
        $updItem = $pdo->prepare('UPDATE rental_order_items SET serial_code = ?, handover_condition = ? WHERE id = ?');
        foreach ($items as $idx => $item) {
            $serial = isset($serials[$idx]) && is_string($serials[$idx]) && trim($serials[$idx]) !== '' ? mb_substr(trim($serials[$idx]), 0, 100) : $item['serial_code'];
            $updItem->execute([$serial, mb_substr($handoverNote, 0, 255), $item['id']]);
        }

        $pdo->prepare("
            UPDATE rental_orders
            SET rental_status = 'DELIVERED',
                payment_status = 'DEPOSIT_HELD',
                extension_unpaid_amount = CASE WHEN payment_method = 'COD' THEN 0 ELSE extension_unpaid_amount END,
                delivered_by = ?,
                delivered_at = UTC_TIMESTAMP(),
                handover_note = ?,
                handover_photos_json = ?,
                version = version + 1
            WHERE id = ?
        ")->execute([
            $actorId,
            $handoverNote,
            $photos === [] ? null : json_encode($photos, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
            $rentalId,
        ]);

        $this->model->appendHistory($rentalId, 'CONFIRMED', 'DELIVERED', $actorId, 'WAREHOUSE', mb_substr('Đã xuất kho bàn giao: ' . $handoverNote, 0, 500));
        (new AuditModel($pdo))->record($actorId, 'WAREHOUSE', 'RENTAL_DELIVERED', 'rental_order', $rentalId, [
            'quantity' => $quantity,
            'photoCount' => count($photos),
            'codSettled' => $rental['payment_method'] === 'COD',
        ]);

        (new NotificationModel($pdo))->create(
            (int) $rental['customer_id'],
            "rental:{$rentalId}:delivered",
            'RENTAL',
            'Đã bàn giao thiết bị thuê',
            "Đơn thuê #{$rental['rental_code']} đã được bàn giao. Hạn trả thiết bị: {$rental['end_date']}.",
            "/account/rentals/{$rentalId}"
        );

        return $this->formatRentalDetail($this->model->findRental($rentalId, null, true), $actor);
    }

    private function applyReturn(PDO $pdo, array $rental, array $actor, array $input): array
    {
        $from = (string) $rental['rental_status'];
        if (!in_array($from, ['DELIVERED', 'OVERDUE'], true)) {
            throw new ApiException('Chỉ có thể thu hồi thiết bị đang ở trạng thái DELIVERED hoặc OVERDUE.', 409, ['code' => 'INVALID_RENTAL_TRANSITION']);
        }

        $returnNote = $this->optionalText($input['returnNote'] ?? ($input['note'] ?? null), 1000, 'returnNote') ?? 'Đã thu hồi thiết bị về kho thuê, chờ kiểm tra.';
        $returnedDate = $this->todayHoChiMinh();
        $rentalId = (int) $rental['id'];
        $variantId = (int) $rental['variant_id'];
        $quantity = (int) $rental['quantity'];
        $actorId = (int) $actor['id'];

        $config = $this->model->findConfigByVariant($variantId, true);
        if (!$config) {
            throw new ApiException('Không tìm thấy cấu hình kho thuê của SKU.', 503, ['code' => 'RENTAL_CONFIG_MISSING']);
        }

        $onHandBefore = (int) $config['rental_on_hand_quantity'];
        $onHandAfter = $onHandBefore + $quantity;
        $pdo->prepare('UPDATE rental_configs SET rental_on_hand_quantity = ? WHERE variant_id = ?')
            ->execute([$onHandAfter, $variantId]);

        $this->model->recordInventoryMovement(
            $variantId,
            'RENTAL_RETURN',
            $quantity,
            $onHandBefore,
            $onHandAfter,
            "RENTAL-{$rentalId}-RETURN",
            "Nhập lại kho thuê đơn #{$rental['rental_code']}",
            $actorId,
            'WAREHOUSE'
        );

        $lateFeePerDay = RentalModel::money($rental['late_fee_per_day_snapshot']);
        $lateCalc = self::calculateLateFee((string) $rental['end_date'], $returnedDate, $lateFeePerDay, $quantity);
        $depositTotal = RentalModel::money($rental['deposit_total']);
        $tentativeSettlement = self::calculateSettlement($depositTotal, $lateCalc['lateFee'], 0);

        $pdo->prepare("
            UPDATE rental_orders
            SET rental_status = 'RETURNED',
                returned_by = ?,
                returned_at = UTC_TIMESTAMP(),
                returned_date = ?,
                return_note = ?,
                late_days = ?,
                late_fee_amount = ?,
                deposit_refund_amount = ?,
                amount_owed = ?,
                version = version + 1
            WHERE id = ?
        ")->execute([
            $actorId,
            $returnedDate,
            $returnNote,
            $lateCalc['lateDays'],
            $lateCalc['lateFee'],
            $tentativeSettlement['depositRefundAmount'],
            $tentativeSettlement['amountOwed'],
            $rentalId,
        ]);

        $historyText = $lateCalc['lateDays'] > 0
            ? "Đã thu hồi thiết bị (trễ {$lateCalc['lateDays']} ngày, phí trễ " . number_format($lateCalc['lateFee'], 0, ',', '.') . ' ₫).'
            : 'Đã thu hồi thiết bị đúng hạn.';
        $this->model->appendHistory($rentalId, $from, 'RETURNED', $actorId, 'WAREHOUSE', $historyText);

        (new AuditModel($pdo))->record($actorId, 'WAREHOUSE', 'RENTAL_RETURNED', 'rental_order', $rentalId, [
            'returnedDate' => $returnedDate,
            'lateDays' => $lateCalc['lateDays'],
            'lateFee' => $lateCalc['lateFee'],
        ]);

        (new NotificationModel($pdo))->create(
            (int) $rental['customer_id'],
            "rental:{$rentalId}:returned",
            'RENTAL',
            'Đã thu hồi thiết bị thuê',
            "Thiết bị đơn thuê #{$rental['rental_code']} đã được thu hồi về kho và đang chờ kiểm tra để hoàn cọc.",
            "/account/rentals/{$rentalId}"
        );

        return $this->formatRentalDetail($this->model->findRental($rentalId, null, true), $actor);
    }

    private function applyRefundDeposit(PDO $pdo, array $rental, array $actor, array $input): array
    {
        if ($rental['rental_status'] !== 'INSPECTED') {
            throw new ApiException('Cần hoàn tất kiểm tra tình trạng thiết bị (INSPECTED) trước khi hoàn cọc và đóng đơn.', 409, ['code' => 'INVALID_RENTAL_TRANSITION']);
        }

        $rentalId = (int) $rental['id'];
        $actorId = (int) $actor['id'];
        $depositTotal = RentalModel::money($rental['deposit_total']);
        $lateFee = RentalModel::money($rental['late_fee_amount']);
        $damageFee = RentalModel::money($rental['damage_fee_amount']);
        $settlement = self::calculateSettlement($depositTotal, $lateFee, $damageFee);
        $refundAmount = $settlement['depositRefundAmount'];
        $amountOwed = $settlement['amountOwed'];

        if ($refundAmount >= $depositTotal && $depositTotal > 0) {
            $nextPaymentStatus = 'DEPOSIT_REFUNDED';
        } elseif ($refundAmount > 0) {
            $nextPaymentStatus = 'PARTIALLY_REFUNDED';
        } else {
            $nextPaymentStatus = 'PAID';
        }

        $payments = $this->model->paymentsForRental($rentalId, true);
        $initialPayment = $payments[0] ?? null;
        if ($initialPayment) {
            $pdo->prepare('UPDATE payments SET status = ? WHERE id = ?')->execute([$nextPaymentStatus, $initialPayment['id']]);
            $this->model->insertPaymentEvent(
                (int) $initialPayment['id'],
                'DEPOSIT_REFUND_SIMULATED',
                $refundAmount,
                $actorId,
                $actor['role'],
                "RENTAL-DEPOSIT-REFUND:{$rentalId}",
                $amountOwed > 0
                    ? "Khấu trừ vượt cọc; hoàn 0 ₫, khách còn nợ " . number_format($amountOwed, 0, ',', '.') . ' ₫ (mô phỏng).'
                    : "Hoàn cọc mô phỏng " . number_format($refundAmount, 0, ',', '.') . ' ₫.'
            );
        }

        $note = $this->optionalText($input['note'] ?? ($input['reason'] ?? null), 500, 'note');
        $pdo->prepare("
            UPDATE rental_orders
            SET rental_status = 'CLOSED',
                payment_status = ?,
                deposit_refund_amount = ?,
                amount_owed = ?,
                deposit_refunded_by = ?,
                deposit_refunded_at = UTC_TIMESTAMP(),
                closed_at = UTC_TIMESTAMP(),
                version = version + 1
            WHERE id = ?
        ")->execute([$nextPaymentStatus, $refundAmount, $amountOwed, $actorId, $rentalId]);

        $historyMsg = $amountOwed > 0
            ? "Quyết toán cọc: hoàn 0 ₫, ghi nhận khách còn nợ " . number_format($amountOwed, 0, ',', '.') . ' ₫ để thu tiền mặt.'
            : "Hoàn cọc mô phỏng " . number_format($refundAmount, 0, ',', '.') . ' ₫ và đóng đơn thuê.';
        if ($note) $historyMsg .= " ({$note})";
        $this->model->appendHistory($rentalId, 'INSPECTED', 'CLOSED', $actorId, $actor['role'], mb_substr($historyMsg, 0, 500));

        (new AuditModel($pdo))->record($actorId, $actor['role'], 'RENTAL_DEPOSIT_REFUNDED', 'rental_order', $rentalId, [
            'depositTotal' => $depositTotal,
            'lateFee' => $lateFee,
            'damageFee' => $damageFee,
            'depositRefundAmount' => $refundAmount,
            'amountOwed' => $amountOwed,
            'simulated' => true,
        ]);

        (new NotificationModel($pdo))->create(
            (int) $rental['customer_id'],
            "rental:{$rentalId}:deposit-refunded",
            'RENTAL',
            $amountOwed > 0 ? 'Quyết toán tiền cọc đơn thuê' : 'Đã hoàn cọc đơn thuê (mô phỏng)',
            $amountOwed > 0
                ? "Đơn thuê #{$rental['rental_code']} đã khấu trừ toàn bộ tiền cọc và còn khoản cần thanh toán thêm " . number_format($amountOwed, 0, ',', '.') . ' ₫.'
                : "Đơn thuê #{$rental['rental_code']} đã được ghi nhận hoàn cọc mô phỏng " . number_format($refundAmount, 0, ',', '.') . ' ₫.',
            "/account/rentals/{$rentalId}"
        );

        return $this->formatRentalDetail($this->model->findRental($rentalId, null, true), $actor);
    }

    private function applyCollectDebt(PDO $pdo, array $rental, array $actor, array $input): array
    {
        $owed = RentalModel::money($rental['amount_owed']);
        $extUnpaid = RentalModel::money($rental['extension_unpaid_amount']);
        if ($owed <= 0 && $extUnpaid <= 0) {
            throw new ApiException('Đơn thuê này không có khoản nợ cần thu.', 409, ['code' => 'NO_DEBT_TO_COLLECT']);
        }
        $rentalId = (int) $rental['id'];
        $actorId = (int) $actor['id'];
        $note = $this->optionalText($input['note'] ?? ($input['reason'] ?? null), 500, 'note') ?? 'SALES đã thu đủ khoản nợ tiền mặt.';

        $payments = $this->model->paymentsForRental($rentalId, true);
        if (isset($payments[0]) && $owed > 0) {
            $this->model->insertPaymentEvent((int) $payments[0]['id'], 'DEBT_COLLECTED_CASH', $owed, $actorId, $actor['role'], "RENTAL-DEBT-CASH:{$rentalId}", $note);
        }
        foreach ($payments as $p) {
            if (($p['payment_purpose'] ?? '') === 'EXTENSION' && $p['status'] === 'UNPAID') {
                $pdo->prepare("UPDATE payments SET status = 'PAID', paid_at = UTC_TIMESTAMP() WHERE id = ?")->execute([$p['id']]);
            }
        }

        $pdo->prepare('UPDATE rental_orders SET debt_collected_by = ?, debt_collected_at = UTC_TIMESTAMP(), extension_unpaid_amount = 0, version = version + 1 WHERE id = ?')
            ->execute([$actorId, $rentalId]);

        $this->model->appendHistory($rentalId, $rental['rental_status'], $rental['rental_status'], $actorId, $actor['role'], 'Đã thu tiền mặt khoản còn nợ: ' . number_format($owed + $extUnpaid, 0, ',', '.') . ' ₫.');
        (new AuditModel($pdo))->record($actorId, $actor['role'], 'RENTAL_DEBT_COLLECTED', 'rental_order', $rentalId, [
            'amountOwed' => $owed,
            'extensionUnpaid' => $extUnpaid,
        ]);

        return $this->formatRentalDetail($this->model->findRental($rentalId, null, true), $actor);
    }

    private function assertVariantRentable(?array $sku): void
    {
        if (!$sku || $sku['config_id'] === null) {
            throw new ApiException('SKU không có trong danh mục cho thuê.', 404, ['code' => 'RENTAL_NOT_FOUND']);
        }
        if (
            !(int) $sku['is_enabled']
            || (int) $sku['rental_pool_quantity'] < 1
            || !(int) $sku['variant_active']
            || (int) $sku['variant_deleted']
            || !(int) $sku['product_active']
            || (int) $sku['product_deleted']
            || !(int) $sku['category_active']
            || (int) $sku['category_deleted']
        ) {
            throw new ApiException('SKU này hiện đã ngừng cho thuê.', 409, ['code' => 'RENTAL_DISABLED']);
        }
    }

    private function validateDateRange(string $startDate, string $endDate, string $today, int $minDays, int $maxDays): int
    {
        $fields = [];
        if ($startDate < $today) {
            $fields['startDate'] = 'Ngày bắt đầu thuê không được ở quá khứ.';
        }
        if ($endDate < $startDate) {
            $fields['endDate'] = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
        }
        if ($fields !== []) {
            throw new ApiException(reset($fields), 422, ['code' => 'INVALID_DATE_RANGE', 'fields' => $fields]);
        }

        $days = self::calculateRentalDays($startDate, $endDate);
        if ($days < $minDays || $days > $maxDays) {
            $msg = "Thời gian thuê của SKU này phải từ {$minDays} đến {$maxDays} ngày (đang chọn {$days} ngày).";
            throw new ApiException($msg, 422, [
                'code' => 'OUT_OF_DURATION_BOUNDS',
                'fields' => ['endDate' => $msg],
            ]);
        }
        return $days;
    }

    private function buildPricing(array $configRow, int $rentalDays, int $quantity): array
    {
        $dailyPrice = RentalModel::money($configRow['daily_price']);
        $monthlyPrice = $configRow['monthly_price'] !== null ? RentalModel::money($configRow['monthly_price']) : null;
        $unitDeposit = RentalModel::money($configRow['deposit_amount']);
        $lateFeePerDay = RentalModel::money($configRow['late_fee_per_day']);

        $unitRentalFee = self::calculateUnitRentalFee($rentalDays, $dailyPrice, $monthlyPrice);
        $totalRentalFee = $unitRentalFee * $quantity;
        $totalDeposit = $unitDeposit * $quantity;
        $shippingFee = self::calculateShippingFee($totalRentalFee);
        $totalPayable = $totalRentalFee + $totalDeposit + $shippingFee;

        return [
            'dailyPrice' => $dailyPrice,
            'monthlyPrice' => $monthlyPrice,
            'monthlyApplied' => $monthlyPrice !== null && $monthlyPrice > 0 && $rentalDays >= 30,
            'unitRentalFee' => $unitRentalFee,
            'unitDeposit' => $unitDeposit,
            'lateFeePerDay' => $lateFeePerDay,
            'totalRentalFee' => $totalRentalFee,
            'totalDeposit' => $totalDeposit,
            'shippingFee' => $shippingFee,
            'totalPayable' => $totalPayable,
        ];
    }

    private function formatAddressSnapshot(array $address): array
    {
        return [
            'id' => (string) $address['id'],
            'recipientName' => (string) $address['recipient_name'],
            'phone' => (string) $address['phone'],
            'addressLine' => implode(', ', array_filter([
                $address['address_line'] ?? '',
                $address['ward'] ?? '',
                $address['district'] ?? '',
                $address['province'] ?? '',
            ], static fn ($part): bool => is_string($part) && trim($part) !== '')),
        ];
    }

    private function quoteFingerprint(int $customerId, int $variantId, string $startDate, string $endDate, int $quantity, int $addressId, string $paymentMethod, array $pricing): string
    {
        return \HomeCare\OrderApi\orderCanonicalHash([
            'customerId' => $customerId,
            'variantId' => $variantId,
            'startDate' => $startDate,
            'endDate' => $endDate,
            'quantity' => $quantity,
            'addressId' => $addressId,
            'paymentMethod' => $paymentMethod,
            'pricing' => $pricing,
        ]);
    }

    public function availablePaymentMethods(): array
    {
        $vnpayReady = false;
        try {
            \HomeCare\OrderApi\vnpayConfig();
            $vnpayReady = true;
        } catch (\HomeCare\OrderApi\ApiException) {
            $vnpayReady = false;
        }
        return ['COD' => true, 'VNPAY' => $vnpayReady];
    }

    private function assertVnpayConfigured(): void
    {
        try {
            \HomeCare\OrderApi\vnpayConfig();
        } catch (\HomeCare\OrderApi\ApiException $e) {
            throw new ApiException($e->getMessage(), $e->status, ['code' => $e->errorCode]);
        }
    }

    private function buildVnpayRedirect(array $paymentRow): string
    {
        try {
            return \HomeCare\OrderApi\vnpayRedirect($paymentRow);
        } catch (\HomeCare\OrderApi\ApiException $e) {
            throw new ApiException($e->getMessage(), $e->status, ['code' => $e->errorCode]);
        }
    }

    private function runIdempotent(array $actor, string $operation, string $key, array $canonicalInput, callable $callback): array
    {
        $orderPrincipal = ['id' => (string) $actor['id'], 'role' => (string) $actor['role']];
        try {
            return (new \HomeCare\OrderApi\OrderIdempotencyModel($this->model->pdo))->run(
                $orderPrincipal,
                $operation,
                $key,
                $canonicalInput,
                $callback
            );
        } catch (\HomeCare\OrderApi\ApiException $e) {
            throw new ApiException($e->getMessage(), $e->status, ['code' => $e->errorCode, 'fields' => $e->fields]);
        }
    }

    private function formatPublicProduct(array $row): array
    {
        return [
            'variantId' => (string) $row['variant_id'],
            'productId' => (string) $row['product_id'],
            'productName' => $row['product_name'],
            'productSlug' => $row['product_slug'],
            'sku' => $row['sku'],
            'variantName' => $row['variant_name'],
            'categoryId' => (string) $row['category_id'],
            'categoryName' => $row['category_name'],
            'brandId' => (string) $row['brand_id'],
            'brandName' => $row['brand_name'],
            'imageUrl' => $row['image_url'] ?: '',
            'dailyPrice' => RentalModel::money($row['daily_price']),
            'monthlyPrice' => $row['monthly_price'] !== null ? RentalModel::money($row['monthly_price']) : null,
            'depositAmount' => RentalModel::money($row['deposit_amount']),
            'lateFeePerDay' => RentalModel::money($row['late_fee_per_day']),
            'minDays' => (int) $row['min_days'],
            'maxDays' => (int) $row['max_days'],
            'rentalPoolQuantity' => (int) $row['rental_pool_quantity'],
            'rentalOnHandQuantity' => (int) $row['rental_on_hand_quantity'],
            'retailPrice' => RentalModel::money($row['retail_price']),
            'warrantyMonths' => (int) $row['warranty_months'],
        ];
    }

    private function formatAdminConfig(array $row): array
    {
        $configured = $row['config_id'] !== null;
        return [
            'variantId' => (string) $row['variant_id'],
            'productId' => (string) $row['product_id'],
            'productCode' => $row['product_code'],
            'productName' => $row['product_name'],
            'sku' => $row['sku'],
            'variantName' => $row['variant_name'],
            'categoryId' => (string) $row['category_id'],
            'categoryName' => $row['category_name'],
            'brandName' => $row['brand_name'],
            'retailPrice' => RentalModel::money($row['price']),
            'salesStockQuantity' => (int) $row['stock_quantity'],
            'variantActive' => (bool) $row['variant_active'],
            'productActive' => (bool) $row['product_active'],
            'configured' => $configured,
            'isEnabled' => (bool) $row['is_enabled'],
            'dailyPrice' => $configured && $row['daily_price'] !== null ? RentalModel::money($row['daily_price']) : 0,
            'monthlyPrice' => $configured && $row['monthly_price'] !== null ? RentalModel::money($row['monthly_price']) : null,
            'depositAmount' => $configured && $row['deposit_amount'] !== null ? RentalModel::money($row['deposit_amount']) : 0,
            'lateFeePerDay' => $configured && $row['late_fee_per_day'] !== null ? RentalModel::money($row['late_fee_per_day']) : 0,
            'minDays' => $configured && $row['min_days'] !== null ? (int) $row['min_days'] : 1,
            'maxDays' => $configured && $row['max_days'] !== null ? (int) $row['max_days'] : 90,
            'rentalPoolQuantity' => (int) $row['rental_pool_quantity'],
            'rentalOnHandQuantity' => (int) $row['rental_on_hand_quantity'],
            'activeRentalOrders' => (int) $row['active_rental_orders'],
        ];
    }

    private function formatRentalSummary(array $row, string $viewerRole): array
    {
        $status = (string) $row['rental_status'];
        $summary = [
            'id' => (string) $row['id'],
            'code' => $row['rental_code'],
            'version' => (int) $row['version'],
            'rentalStatus' => $status,
            'paymentStatus' => (string) $row['payment_status'],
            'paymentMethod' => (string) $row['payment_method'],
            'isOverdue' => $status === 'OVERDUE',
            'variantId' => (string) $row['variant_id'],
            'productId' => (string) $row['product_id_snapshot'],
            'productName' => $row['product_name_snapshot'],
            'sku' => $row['sku_snapshot'],
            'variantName' => $row['variant_name_snapshot'],
            'imageUrl' => $row['image_url_snapshot'] ?: '',
            'quantity' => (int) $row['quantity'],
            'startDate' => $row['start_date'],
            'endDate' => $row['end_date'],
            'rentalDays' => (int) $row['rental_days'],
            'totals' => [
                'rentalSubtotal' => RentalModel::money($row['rental_subtotal']),
                'depositTotal' => RentalModel::money($row['deposit_total']),
                'shippingFee' => RentalModel::money($row['shipping_fee']),
                'extensionTotal' => RentalModel::money($row['extension_total']),
                'totalAmount' => RentalModel::money($row['total_amount']),
            ],
            'settlement' => [
                'lateDays' => (int) $row['late_days'],
                'lateFee' => RentalModel::money($row['late_fee_amount']),
                'damageFee' => RentalModel::money($row['damage_fee_amount']),
                'depositRefundAmount' => RentalModel::money($row['deposit_refund_amount']),
                'amountOwed' => RentalModel::money($row['amount_owed']),
                'extensionUnpaidAmount' => RentalModel::money($row['extension_unpaid_amount']),
                'debtCollectedAt' => RentalModel::isoUtc($row['debt_collected_at']),
                'depositRefundedAt' => RentalModel::isoUtc($row['deposit_refunded_at']),
            ],
            'recipientName' => $row['recipient_name'],
            'recipientPhone' => $row['recipient_phone'],
            'shippingAddress' => $row['shipping_address'],
            'placedAt' => RentalModel::isoUtc($row['placed_at']),
            'paymentExpiresAt' => RentalModel::isoUtc($row['payment_expires_at']),
        ];
        if ($viewerRole !== 'CUSTOMER') {
            $summary['customerName'] = $row['customer_full_name'] ?? '';
            $summary['customerEmail'] = $row['customer_email'] ?? '';
        }
        return $summary;
    }

    private function formatRentalDetail(array $row, array $actor): array
    {
        $rentalId = (int) $row['id'];
        $role = (string) $actor['role'];
        $base = $this->formatRentalSummary($row, $role);

        $base['snapshots'] = [
            'dailyPrice' => RentalModel::money($row['daily_price_snapshot']),
            'monthlyPrice' => $row['monthly_price_snapshot'] !== null ? RentalModel::money($row['monthly_price_snapshot']) : null,
            'unitDeposit' => RentalModel::money($row['unit_deposit_snapshot']),
            'lateFeePerDay' => RentalModel::money($row['late_fee_per_day_snapshot']),
            'minDays' => (int) $row['min_days_snapshot'],
            'maxDays' => (int) $row['max_days_snapshot'],
            'unitRentalFee' => RentalModel::money($row['unit_rental_fee']),
        ];
        $base['customerNote'] = $row['customer_note'] ?? '';
        $base['rejectionReason'] = $row['rejection_reason'];
        $base['cancellationReason'] = $row['cancellation_reason'];
        $base['handover'] = $row['delivered_at'] ? [
            'deliveredAt' => RentalModel::isoUtc($row['delivered_at']),
            'note' => $row['handover_note'] ?? '',
            'photos' => $row['handover_photos_json'] ? json_decode($row['handover_photos_json'], true, 16, JSON_THROW_ON_ERROR) : [],
        ] : null;
        $base['pickup'] = $row['returned_at'] ? [
            'returnedAt' => RentalModel::isoUtc($row['returned_at']),
            'returnedDate' => $row['returned_date'],
            'note' => $row['return_note'] ?? '',
        ] : null;

        $base['items'] = array_map(static fn (array $item): array => [
            'id' => (string) $item['id'],
            'unitNumber' => (int) $item['unit_number'],
            'serialCode' => $item['serial_code'],
            'handoverCondition' => $item['handover_condition'],
            'returnCondition' => $item['return_condition'],
        ], $this->model->itemsForRental($rentalId));

        $inspection = $this->model->inspectionForRental($rentalId);
        $base['inspection'] = $inspection ? [
            'condition' => $inspection['condition_status'],
            'damageFee' => RentalModel::money($inspection['damage_fee']),
            'writeOffQuantity' => (int) $inspection['write_off_quantity'],
            'note' => $inspection['note'] ?? '',
            'photos' => $inspection['photos_json'] ? json_decode($inspection['photos_json'], true, 16, JSON_THROW_ON_ERROR) : [],
            'inspectedByName' => $inspection['inspected_by_name'] ?? 'Nhân viên kho',
            'inspectedAt' => RentalModel::isoUtc($inspection['inspected_at']),
        ] : null;

        $base['extensions'] = array_map(static fn (array $ext): array => [
            'id' => (string) $ext['id'],
            'previousEndDate' => $ext['previous_end_date'],
            'newEndDate' => $ext['new_end_date'],
            'addedDays' => (int) $ext['added_days'],
            'additionalAmount' => RentalModel::money($ext['additional_amount']),
            'paymentMethod' => $ext['payment_method'],
            'status' => $ext['status'],
            'note' => $ext['note'] ?? '',
            'createdAt' => RentalModel::isoUtc($ext['created_at']),
        ], $this->model->extensionsForRental($rentalId));

        $base['history'] = array_map(static fn (array $h): array => [
            'id' => (string) $h['id'],
            'fromStatus' => $h['from_status'],
            'toStatus' => $h['to_status'],
            'actorRole' => $h['actor_role'],
            'actorName' => $h['actor_name'] ?? ($h['actor_role'] === 'SYSTEM' ? 'Hệ thống' : $h['actor_role']),
            'note' => $h['note'] ?? '',
            'createdAt' => RentalModel::isoUtc($h['created_at']),
        ], $this->model->historyForRental($rentalId));

        $base['payments'] = array_map(static fn (array $p): array => [
            'id' => (string) $p['id'],
            'purpose' => $p['payment_purpose'] ?? 'INITIAL',
            'reference' => $p['payment_code'],
            'method' => $p['payment_method'],
            'amount' => RentalModel::money($p['amount']),
            'status' => $p['status'],
            'paidAt' => RentalModel::isoUtc($p['paid_at']),
            'expiresAt' => RentalModel::isoUtc($p['expires_at']),
        ], $this->model->paymentsForRental($rentalId, false));

        $base['allowedActions'] = $this->computeAllowedActions($row, $role);
        return $base;
    }

    private function computeAllowedActions(array $row, string $role): array
    {
        $status = (string) $row['rental_status'];
        $actions = [];
        if ($role === 'CUSTOMER') {
            if (in_array($status, ['PENDING_PAYMENT', 'PENDING_CONFIRM', 'CONFIRMED_PENDING', 'CONFIRMED'], true)) {
                $actions[] = 'cancel';
            }
            if (in_array($status, ['CONFIRMED', 'DELIVERED'], true) && (int) $row['rental_days'] < (int) $row['max_days_snapshot']) {
                $actions[] = 'extend';
            }
        } elseif (in_array($role, ['SALES', 'ADMIN'], true)) {
            if (in_array($status, ['PENDING_CONFIRM', 'CONFIRMED_PENDING'], true)) {
                $actions[] = 'confirm';
                $actions[] = 'reject';
            }
            if (in_array($status, ['PENDING_PAYMENT', 'CONFIRMED'], true)) {
                $actions[] = 'cancel';
            }
            if ($status === 'INSPECTED') {
                $actions[] = 'refund_deposit';
            }
            if ((RentalModel::money($row['amount_owed']) > 0 && $row['debt_collected_at'] === null) || RentalModel::money($row['extension_unpaid_amount']) > 0) {
                $actions[] = 'collect_debt';
            }
        } elseif ($role === 'WAREHOUSE') {
            if ($status === 'CONFIRMED') {
                $actions[] = 'deliver';
            }
            if (in_array($status, ['DELIVERED', 'OVERDUE'], true)) {
                $actions[] = 'return';
            }
            if ($status === 'RETURNED') {
                $actions[] = 'inspect';
            }
            if ($status === 'INSPECTED') {
                $actions[] = 'refund_deposit';
            }
        }
        return $actions;
    }

    private function validateRentalQuantity(mixed $value): int
    {
        $qty = filter_var($value, FILTER_VALIDATE_INT);
        if ($qty === false || $qty < 1 || $qty > 2) {
            throw new ApiException('Số lượng thuê mỗi đơn phải từ 1 đến 2 đơn vị.', 422, [
                'code' => 'INVALID_QUANTITY',
                'fields' => ['quantity' => 'Chỉ cho phép thuê từ 1 đến 2 đơn vị mỗi đơn.'],
            ]);
        }
        return (int) $qty;
    }

    private function validatePaymentMethod(mixed $value): string
    {
        $method = strtoupper(trim((string) $value));
        if (!in_array($method, ['COD', 'VNPAY'], true)) {
            throw new ApiException('Phương thức thanh toán đơn thuê chỉ hỗ trợ COD hoặc VNPAY.', 422, [
                'code' => 'INVALID_PAYMENT_METHOD',
                'fields' => ['paymentMethod' => 'Chọn COD hoặc VNPay Sandbox.'],
            ]);
        }
        return $method;
    }

    private function validateIdempotencyKey(string $key): string
    {
        $trimmed = trim($key);
        if (strlen($trimmed) < 8 || strlen($trimmed) > 128 || preg_match('/^[A-Za-z0-9._:-]+$/D', $trimmed) !== 1) {
            throw new ApiException('Header Idempotency-Key bắt buộc (8–128 ký tự chữ, số, gạch nối).', 422, [
                'code' => 'IDEMPOTENCY_KEY_REQUIRED',
            ]);
        }
        return $trimmed;
    }

    private function validatePhotos(mixed $photos): array
    {
        if ($photos === null || $photos === '') return [];
        if (!is_array($photos) || count($photos) > 5) {
            throw new ApiException('Tối đa 5 ảnh biên bản cho mỗi lần ghi nhận.', 422, [
                'code' => 'INVALID_PHOTOS',
                'fields' => ['photos' => 'Đính kèm tối đa 5 ảnh hợp lệ.'],
            ]);
        }
        $clean = [];
        foreach ($photos as $item) {
            if (!is_string($item)) {
                throw new ApiException('Đường dẫn ảnh không hợp lệ.', 422, ['code' => 'INVALID_PHOTOS']);
            }
            $path = trim($item);
            if (preg_match('#^https?://[^/]+(/uploads/(?:rentals|returns|checklists)/[a-f0-9]{32}\.(?:jpg|png|webp))$#i', $path, $m)) {
                $path = $m[1];
            }
            if (preg_match('#^/uploads/(?:rentals|returns|checklists)/[a-f0-9]{32}\.(?:jpg|png|webp)$#D', $path) !== 1) {
                throw new ApiException('Ảnh biên bản phải được tải lên qua cổng upload của hệ thống.', 422, [
                    'code' => 'INVALID_PHOTO_URL',
                    'fields' => ['photos' => 'Chỉ chấp nhận ảnh đã upload lên HomeCare.'],
                ]);
            }
            $clean[] = $path;
        }
        return $clean;
    }

    private function requiredPositiveInt(mixed $value, string $field): int
    {
        $parsed = filter_var($value, FILTER_VALIDATE_INT);
        if ($parsed === false || (int) $parsed < 1) {
            throw new ApiException("Trường {$field} phải là số nguyên dương.", 422, [
                'code' => 'INVALID_INPUT',
                'fields' => [$field => 'Giá trị không hợp lệ.'],
            ]);
        }
        return (int) $parsed;
    }

    private function optionalPositiveInt(mixed $value, string $field): ?int
    {
        if ($value === null || $value === '') return null;
        return $this->requiredPositiveInt($value, $field);
    }

    /**
     * Parses a comma-separated list (or array) of positive integers (e.g. brand_id=1,2 or warranty_months=12,24).
     */
    private function optionalPositiveIntList(mixed $value, string $field, int $maxItems): array
    {
        if ($value === null || $value === '') return [];
        $rawList = is_array($value) ? $value : explode(',', (string) $value);
        $clean = [];
        foreach ($rawList as $token) {
            $trimmed = trim((string) $token);
            if ($trimmed === '') continue;
            $clean[] = $this->requiredPositiveInt($trimmed, $field);
        }
        $unique = array_values(array_unique($clean));
        if (count($unique) > $maxItems) {
            throw new ApiException("Trường {$field} nhận tối đa {$maxItems} giá trị.", 422, [
                'code' => 'INVALID_INPUT',
                'fields' => [$field => "Tối đa {$maxItems} lựa chọn."],
            ]);
        }
        return $unique;
    }

    private function boundedInt(mixed $value, int $min, int $max, string $field): int
    {
        $parsed = filter_var($value, FILTER_VALIDATE_INT);
        if ($parsed === false || (int) $parsed < $min || (int) $parsed > $max) {
            throw new ApiException("Trường {$field} phải nằm trong khoảng {$min}..{$max}.", 422, [
                'code' => 'INVALID_INPUT',
                'fields' => [$field => "Giá trị phải từ {$min} đến {$max}."],
            ]);
        }
        return (int) $parsed;
    }

    private function requiredNonNegativeMoney(mixed $value, string $field): int
    {
        if (is_float($value) || (!is_int($value) && !is_string($value))) {
            throw new ApiException("Số tiền {$field} không hợp lệ (không nhận số thực).", 422, [
                'code' => 'INVALID_MONEY',
                'fields' => [$field => 'Nhập số tiền nguyên VND hợp lệ.'],
            ]);
        }
        $str = trim((string) $value);
        if (preg_match('/^(0|[1-9][0-9]{0,11})(?:\.0{1,2})?$/D', $str) !== 1) {
            throw new ApiException("Số tiền {$field} phải là số nguyên VND không âm.", 422, [
                'code' => 'INVALID_MONEY',
                'fields' => [$field => 'Số tiền phải là số nguyên VND >= 0.'],
            ]);
        }
        return (int) explode('.', $str)[0];
    }

    private function requiredPositiveMoney(mixed $value, string $field): int
    {
        $money = $this->requiredNonNegativeMoney($value, $field);
        if ($money < 1) {
            throw new ApiException("Số tiền {$field} phải lớn hơn 0 ₫.", 422, [
                'code' => 'INVALID_MONEY',
                'fields' => [$field => 'Số tiền phải lớn hơn 0 ₫.'],
            ]);
        }
        return $money;
    }

    private function optionalNonNegativeMoney(mixed $value, string $field): ?int
    {
        if ($value === null || $value === '') return null;
        return $this->requiredNonNegativeMoney($value, $field);
    }

    private function optionalText(mixed $value, int $maxLength, string $field): ?string
    {
        if ($value === null) return null;
        if (!is_string($value)) {
            throw new ApiException("Trường {$field} phải là chuỗi ký tự.", 422, [
                'code' => 'INVALID_INPUT',
                'fields' => [$field => 'Dữ liệu không hợp lệ.'],
            ]);
        }
        $trimmed = trim($value);
        if ($trimmed === '') return null;
        if (mb_strlen($trimmed) > $maxLength) {
            throw new ApiException("Trường {$field} tối đa {$maxLength} ký tự.", 422, [
                'code' => 'TEXT_TOO_LONG',
                'fields' => [$field => "Tối đa {$maxLength} ký tự."],
            ]);
        }
        return $trimmed;
    }
}
