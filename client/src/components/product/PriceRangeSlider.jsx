import { useEffect, useState } from "react";

const formatDigits = (value) => {
  if (value === "" || value === null || value === undefined) return "";
  const num = Number(value);
  if (!Number.isFinite(num)) return "";
  return Math.max(0, Math.round(num)).toLocaleString("vi-VN");
};

const parseDigits = (raw) => {
  const digits = String(raw ?? "").replace(/[^\d]/g, "");
  return digits === "" ? "" : Number(digits);
};

export default function PriceRangeSlider({
  minBound = 0,
  maxBound = 50000000,
  minValue = "",
  maxValue = "",
  onApply,
}) {
  const safeMinBound = Math.max(0, Number(minBound) || 0);
  const safeMaxBound = Math.max(safeMinBound + 100000, Number(maxBound) || 50000000);
  const step = Math.max(10000, Math.round((safeMaxBound - safeMinBound) / 100 / 10000) * 10000 || 50000);

  const [draftMin, setDraftMin] = useState(
    minValue !== "" ? Number(minValue) : safeMinBound,
  );
  const [draftMax, setDraftMax] = useState(
    maxValue !== "" ? Number(maxValue) : safeMaxBound,
  );
  const [error, setError] = useState("");

  useEffect(() => {
    setDraftMin(minValue !== "" ? Number(minValue) : safeMinBound);
    setDraftMax(maxValue !== "" ? Number(maxValue) : safeMaxBound);
    setError("");
  }, [minValue, maxValue, safeMinBound, safeMaxBound]);

  const clampedMin = Math.min(Math.max(draftMin, safeMinBound), safeMaxBound);
  const clampedMax = Math.max(Math.min(draftMax, safeMaxBound), clampedMin);
  const span = Math.max(1, safeMaxBound - safeMinBound);
  const leftPercent = ((clampedMin - safeMinBound) / span) * 100;
  const rightPercent = 100 - ((clampedMax - safeMinBound) / span) * 100;

  const commitRange = (nextMin, nextMax) => {
    if (nextMin !== "" && nextMax !== "" && Number(nextMin) > Number(nextMax)) {
      setError("Giá tối thiểu phải nhỏ hơn hoặc bằng giá tối đa.");
      return;
    }
    setError("");
    const appliedMin = Number(nextMin) <= safeMinBound ? "" : Number(nextMin);
    const appliedMax = Number(nextMax) >= safeMaxBound ? "" : Number(nextMax);
    onApply(appliedMin, appliedMax);
  };

  return (
    <div className="mt-3 pt-3 border-t border-[#F1F5F9]">
      <div className="mb-2.5 text-xs text-[#64748B]">
        Hoặc nhập khoảng giá phù hợp với bạn:
      </div>

      <div className="flex items-center gap-2">
        <label className="relative flex-1">
          <span className="sr-only">Giá tối thiểu</span>
          <input
            type="text"
            inputMode="numeric"
            value={formatDigits(draftMin)}
            onChange={(event) => {
              const parsed = parseDigits(event.target.value);
              setDraftMin(parsed === "" ? 0 : parsed);
              setError("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") commitRange(draftMin, draftMax);
            }}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white py-1.5 pl-2.5 pr-6 text-right text-xs font-medium text-[#1F2937] outline-none focus:border-[#176B87]"
            placeholder="Từ"
          />
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-[#94A3B8]">
            đ
          </span>
        </label>

        <span className="text-xs text-[#94A3B8]">~</span>

        <label className="relative flex-1">
          <span className="sr-only">Giá tối đa</span>
          <input
            type="text"
            inputMode="numeric"
            value={formatDigits(draftMax)}
            onChange={(event) => {
              const parsed = parseDigits(event.target.value);
              setDraftMax(parsed === "" ? safeMaxBound : parsed);
              setError("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") commitRange(draftMin, draftMax);
            }}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white py-1.5 pl-2.5 pr-6 text-right text-xs font-medium text-[#1F2937] outline-none focus:border-[#176B87]"
            placeholder="Đến"
          />
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-[#94A3B8]">
            đ
          </span>
        </label>
      </div>

      {/* Dual-handle slider (tái sử dụng .pl-price-slider trong styles.css) */}
      <div
        className="pl-price-slider mt-3"
        style={{
          "--price-start": `${leftPercent}%`,
          "--price-end": `${100 - rightPercent}%`,
        }}
      >
        <div className="pl-price-slider__track" />
        <input
          type="range"
          min={safeMinBound}
          max={safeMaxBound}
          step={step}
          value={clampedMin}
          aria-label="Kéo chọn giá tối thiểu"
          onChange={(event) => {
            const val = Math.min(Number(event.target.value), draftMax);
            setDraftMin(val);
            setError("");
          }}
          onMouseUp={() => commitRange(draftMin, draftMax)}
          onTouchEnd={() => commitRange(draftMin, draftMax)}
        />
        <input
          type="range"
          min={safeMinBound}
          max={safeMaxBound}
          step={step}
          value={clampedMax}
          aria-label="Kéo chọn giá tối đa"
          onChange={(event) => {
            const val = Math.max(Number(event.target.value), draftMin);
            setDraftMax(val);
            setError("");
          }}
          onMouseUp={() => commitRange(draftMin, draftMax)}
          onTouchEnd={() => commitRange(draftMin, draftMax)}
        />
      </div>

      {error && (
        <p className="mt-1 text-[11px] text-[#B91C1C]" role="alert">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => commitRange(draftMin, draftMax)}
        className="mt-2 w-full rounded-lg border border-[#176B87] bg-[#F0F9FF] py-1.5 text-xs font-semibold text-[#176B87] transition-colors hover:bg-[#176B87] hover:text-white"
      >
        Áp dụng khoảng giá
      </button>
    </div>
  );
}
