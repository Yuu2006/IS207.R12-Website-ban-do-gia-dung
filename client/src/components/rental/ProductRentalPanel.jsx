import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CalendarRange, CheckCircle2, Info, Minus, Plus } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.jsx';
import {
  addDaysString,
  checkRentalAvailability,
  diffDaysInclusive,
  formatVnd,
  todayHoChiMinhString,
} from '../../services/rental-service.js';

export default function ProductRentalPanel({ rentalConfig, productId }) {
  const navigate = useNavigate();
  const { user } = useCustomerAuth();
  const today = todayHoChiMinhString();
  const minDays = Number(rentalConfig.minDays || 1);
  const maxDays = Number(rentalConfig.maxDays || 90);

  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(() => addDaysString(today, Math.max(minDays, 3) - 1));
  const [quantity, setQuantity] = useState(1);
  const [availability, setAvailability] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const nextEnd = addDaysString(today, minDays - 1);
    setStartDate(today);
    setEndDate(nextEnd);
    setQuantity(1);
  }, [rentalConfig.variantId, minDays, today]);

  const selectedDays = diffDaysInclusive(startDate, endDate);
  const minAllowedEnd = startDate ? addDaysString(startDate, minDays - 1) : today;
  const maxAllowedEnd = startDate ? addDaysString(startDate, maxDays - 1) : addDaysString(today, maxDays - 1);

  let clientValidationError = '';
  if (!startDate || !endDate) {
    clientValidationError = 'Vui lòng chọn ngày bắt đầu và ngày kết thúc thuê.';
  } else if (startDate < today) {
    clientValidationError = 'Ngày bắt đầu thuê không được ở quá khứ.';
  } else if (endDate < startDate) {
    clientValidationError = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
  } else if (selectedDays < minDays || selectedDays > maxDays) {
    clientValidationError = `SKU này yêu cầu thuê tối thiểu ${minDays} ngày và tối đa ${maxDays} ngày (đang chọn ${selectedDays} ngày).`;
  }

  useEffect(() => {
    if (clientValidationError) {
      setAvailability(null);
      setError('');
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');

    const timer = window.setTimeout(() => {
      checkRentalAvailability(
        { variantId: rentalConfig.variantId, start: startDate, end: endDate, qty: quantity },
        { signal: controller.signal },
      )
        .then(result => {
          if (!active) return;
          setAvailability(result);
        })
        .catch(err => {
          if (!active || err?.name === 'AbortError') return;
          setAvailability(null);
          setError(err.message || 'Không kiểm tra được lịch trống.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [rentalConfig.variantId, startDate, endDate, quantity, clientValidationError]);

  const availableUnits = availability?.availableUnits ?? 0;
  const canRent = Boolean(!clientValidationError && !loading && availability && availability.canRent && availableUnits >= quantity);
  const pricing = availability?.pricing;

  function handleStartDateChange(nextStart) {
    setStartDate(nextStart);
    if (!nextStart) return;
    const minEnd = addDaysString(nextStart, minDays - 1);
    const maxEnd = addDaysString(nextStart, maxDays - 1);
    if (!endDate || endDate < minEnd) setEndDate(minEnd);
    else if (endDate > maxEnd) setEndDate(maxEnd);
  }

  function handleRentNow() {
    if (!canRent) return;
    const checkoutQuery = new URLSearchParams({
      variantId: String(rentalConfig.variantId),
      productId: String(productId),
      start: startDate,
      end: endDate,
      qty: String(quantity),
    });
    const checkoutPath = `/rentals/checkout?${checkoutQuery.toString()}`;
    if (!user) {
      navigate('/login', { state: { from: checkoutPath } });
      return;
    }
    if (user.role !== 'CUSTOMER') {
      setError('Chỉ tài khoản khách hàng (CUSTOMER) mới có thể đặt thuê thiết bị.');
      return;
    }
    navigate(checkoutPath);
  }

  return (
    <section id="rental-box" aria-label="Đặt thuê ngắn hạn" className="mt-4 rounded-2xl border border-[#C4C6CF] bg-[#FAF9FC] p-4 sm:p-5">
      <div className="border-b border-[#E5E7EB] pb-3">
        <span className="inline-block rounded-sm bg-[#022448] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white">
          Thuê ngắn hạn có đặt cọc
        </span>
        <h3 className="mt-2 text-xl font-bold text-[#022448]">
          {formatVnd(rentalConfig.dailyPrice)} <span className="text-xs font-normal text-[#43474E]">/ ngày</span>
        </h3>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-[#43474E]">
          <dt>Tiền cọc</dt>
          <dd className="font-semibold tabular-nums text-[#022448]">{formatVnd(rentalConfig.depositAmount)} / máy</dd>
          {rentalConfig.monthlyPrice && (
            <>
              <dt>Thuê từ 30 ngày</dt>
              <dd className="font-semibold tabular-nums text-[#022448]">{formatVnd(rentalConfig.monthlyPrice)} / tháng</dd>
            </>
          )}
        </dl>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-[#1A1C1E]">
          <span>Ngày nhận máy</span>
          <input
            type="date"
            min={today}
            value={startDate}
            onChange={e => handleStartDateChange(e.target.value)}
            className="rounded-xl border border-[#C4C6CF] bg-white px-3 py-2 text-sm font-normal text-[#1A1C1E] outline-none focus:border-[#022448]"
          />
        </label>

        <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-[#1A1C1E]">
          <span>Ngày trả máy</span>
          <input
            type="date"
            min={minAllowedEnd}
            max={maxAllowedEnd}
            value={endDate}
            onChange={e => setEndDate(e.target.value)}
            className="rounded-xl border border-[#C4C6CF] bg-white px-3 py-2 text-sm font-normal text-[#1A1C1E] outline-none focus:border-[#022448]"
          />
        </label>
      </div>
      <p className="mt-1.5 text-[11px] text-[#43474E]">Thời hạn thuê: {minDays}–{maxDays} ngày.</p>

      <div className="mt-3 flex flex-col items-start gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[#1A1C1E]">Số lượng thuê:</span>
          <div className="inline-flex items-center rounded-xl border border-[#C4C6CF] bg-white">
            <button
              type="button"
              aria-label="Giảm số lượng thuê"
              disabled={quantity <= 1}
              onClick={() => setQuantity(q => Math.max(1, q - 1))}
              className="px-2.5 py-1.5 text-[#022448] disabled:opacity-40"
            >
              <Minus size={14} />
            </button>
            <span className="min-w-8 text-center text-sm font-semibold tabular-nums" aria-live="polite">{quantity}</span>
            <button
              type="button"
              aria-label="Tăng số lượng thuê"
              disabled={quantity >= 2}
              onClick={() => setQuantity(q => Math.min(2, q + 1))}
              className="px-2.5 py-1.5 text-[#022448] disabled:opacity-40"
            >
              <Plus size={14} />
            </button>
          </div>
          <span className="text-xs text-[#43474E]">(Tối đa 2 máy/đơn)</span>
        </div>

        {!clientValidationError && !loading && availability && (
          <span
            role="status"
            className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-semibold ${
              availableUnits >= quantity ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
            }`}
          >
            {availableUnits >= quantity ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
            Còn {availableUnits} máy trong khoảng này
          </span>
        )}
      </div>

      {clientValidationError && (
        <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {clientValidationError}
        </p>
      )}

      {error && (
        <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      {loading && (
        <p role="status" className="mt-3 text-xs text-[#43474E]">
          Đang kiểm tra lịch trống và tính phí thuê…
        </p>
      )}

      {pricing && !clientValidationError && (
        <div className="mt-4 rounded-xl border border-[#E5E7EB] bg-white p-3.5 text-sm">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-[#43474E]">
            <span>Bảng tính phí dự kiến ({availability.rentalDays} ngày × {quantity} máy)</span>
            {pricing.monthlyApplied && (
              <span className="rounded-sm bg-[#EEF2F8] px-2 py-0.5 text-[11px] text-[#022448]">Áp dụng gói tháng</span>
            )}
          </div>
          <dl className="space-y-1.5 text-xs sm:text-sm">
            <div className="flex justify-between">
              <dt className="text-[#43474E]">Phí thuê thiết bị</dt>
              <dd className="font-medium tabular-nums text-[#1A1C1E]">{formatVnd(pricing.totalRentalFee)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#43474E]">Tiền đặt cọc (hoàn lại sau kiểm tra)</dt>
              <dd className="font-medium tabular-nums text-[#1A1C1E]">{formatVnd(pricing.totalDeposit)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#43474E]">Phí giao hàng dự kiến</dt>
              <dd className="font-medium tabular-nums text-[#1A1C1E]">
                {pricing.shippingFee === 0 ? 'Miễn phí (0 ₫)' : formatVnd(pricing.shippingFee)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-[#E5E7EB] pt-2 text-sm font-bold text-[#022448]">
              <dt>Tổng thanh toán ban đầu</dt>
              <dd className="tabular-nums">{formatVnd(pricing.totalPayable)}</dd>
            </div>
          </dl>
          <p className="mt-2 flex items-start gap-1.5 text-[11px] text-[#43474E]">
            <Info size={13} className="mt-0.5 shrink-0 text-[#022448]" aria-hidden="true" />
            <span>
              Phí trễ hạn: {formatVnd(pricing.lateFeePerDay)}/ngày/máy. Mỗi đơn có 1 ngày đệm vệ sinh/kiểm tra sau ngày kết thúc.
            </span>
          </p>
        </div>
      )}

      <button
        type="button"
        disabled={!canRent}
        onClick={handleRentNow}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#022448] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A5F] disabled:cursor-not-allowed disabled:opacity-45"
      >
        <CalendarRange size={17} aria-hidden="true" />
        <span>
          {!clientValidationError && !loading && availability && availableUnits < quantity
            ? 'Không đủ máy trống trong khoảng ngày này'
            : 'Thuê ngay'}
        </span>
      </button>
    </section>
  );
}
