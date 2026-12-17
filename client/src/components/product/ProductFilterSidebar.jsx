import { useState } from "react";
import { ChevronDown, ChevronUp, Check, RotateCcw } from "lucide-react";
import PriceRangeSlider from "./PriceRangeSlider.jsx";

export const PRICE_PRESETS = [
  { key: "under-2m", label: "Dưới 2 triệu", min: "", max: 1999999 },
  { key: "2m-4m", label: "Từ 2 - 4 triệu", min: 2000000, max: 4000000 },
  { key: "4m-10m", label: "Từ 4 - 10 triệu", min: 4000001, max: 10000000 },
  { key: "over-10m", label: "Trên 10 triệu", min: 10000001, max: "" },
];

function FilterSection({ title, defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-[#E2E8F0] py-3.5 last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between text-left text-sm font-semibold text-[#1F2937] hover:text-[#176B87]"
      >
        <span>{title}</span>
        {open ? (
          <ChevronUp size={16} className="text-[#64748B]" />
        ) : (
          <ChevronDown size={16} className="text-[#64748B]" />
        )}
      </button>
      {open && <div className="mt-3">{children}</div>}
    </section>
  );
}

function CheckboxRow({ checked, label, count, onChange }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2 py-1 text-sm text-[#334155] hover:text-[#176B87]">
      <span className="flex items-center gap-2.5 min-w-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={onChange}
          className="sr-only"
        />
        <span
          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
            checked
              ? "border-[#176B87] bg-[#176B87] text-white"
              : "border-[#CBD5E1] bg-white"
          }`}
          aria-hidden="true"
        >
          {checked && <Check size={12} strokeWidth={3} />}
        </span>
        <span className={`truncate ${checked ? "font-medium text-[#1F2937]" : ""}`}>
          {label}
        </span>
      </span>
      {count !== undefined && count !== null && (
        <span className="shrink-0 text-xs text-[#94A3B8]">({count})</span>
      )}
    </label>
  );
}

function ExpandableCheckList({ items, selectedValues, onToggle, onClearAll, limit = 5 }) {
  const [expanded, setExpanded] = useState(false);
  const visibleItems = expanded ? items : items.slice(0, limit);
  const allSelected = selectedValues.length === 0;

  return (
    <div className="space-y-0.5">
      <CheckboxRow
        checked={allSelected}
        label="Tất cả"
        onChange={onClearAll}
      />
      {visibleItems.map((item) => (
        <CheckboxRow
          key={item.value}
          checked={selectedValues.includes(String(item.value))}
          label={item.label}
          count={item.count}
          onChange={() => onToggle(String(item.value))}
        />
      ))}
      {items.length > limit && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-1.5 text-xs font-medium text-[#176B87] hover:underline"
        >
          {expanded ? "Thu gọn" : `Xem thêm (${items.length - limit})`}
        </button>
      )}
    </div>
  );
}

export default function ProductFilterSidebar({
  categories = [],
  brands = [],
  facets = null,
  selectedCategory,
  onSelectCategory,
  minPrice,
  maxPrice,
  onApplyPrice,
  selectedBrands = [],
  onToggleBrand,
  onClearBrands,
  selectedWarranties = [],
  onToggleWarranty,
  onClearWarranties,
  inStockOnly = false,
  onToggleInStock,
  onSaleOnly = false,
  onToggleOnSale,
  selectedAttributes = {},
  onToggleAttribute,
  onClearAttribute,
  onResetAll,
  hasActiveFilters = false,
}) {
  const categoryGroups = categories
    .filter((category) => !category.parent_id)
    .map((group) => ({
      id: group.id,
      name: group.name,
      items: categories.some((category) => category.parent_id === group.id)
        ? categories.filter((category) => category.parent_id === group.id)
        : [group],
    }));

  const isAllPrices = minPrice === "" && maxPrice === "";

  const brandOptions = (facets?.brands?.length ? facets.brands : brands).map((b) => ({
    value: String(b.id),
    label: b.name,
    count: b.product_count,
  }));

  const warrantyList = facets?.warranties?.length
    ? facets.warranties.map((w) => ({
        value: String(w.warranty_months),
        label: `${w.warranty_months} tháng`,
        count: w.product_count,
      }))
    : [6, 12, 18, 24, 36].map((m) => ({
        value: String(m),
        label: `${m} tháng`,
      }));

  const dynamicAttributes = facets?.attributes ?? [];
  const priceBounds = facets?.price_bounds ?? { min_price: 0, max_price: 50000000 };
  const counts = facets?.counts;

  return (
    <aside className="rounded-2xl border border-[#E2E8F0] bg-white px-4 py-2">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] py-3">
        <h2 className="text-base font-bold text-[#1F2937]">Bộ lọc tìm kiếm</h2>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetAll}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#176B87] hover:underline"
          >
            <RotateCcw size={12} />
            Đặt lại
          </button>
        )}
      </div>

      {/* DANH MỤC */}
      <FilterSection title="Loại sản phẩm" defaultOpen={true}>
        <div className="max-h-60 space-y-2.5 overflow-y-auto pr-1">
          <button
            type="button"
            onClick={() => onSelectCategory("")}
            className={`w-full rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition-colors ${
              !selectedCategory
                ? "border-[#176B87] bg-[#e8f4f8] text-[#176B87]"
                : "border-[#E2E8F0] text-[#475569] hover:border-[#176B87]"
            }`}
          >
            Tất cả sản phẩm
          </button>
          {categoryGroups.map((group) => (
            <div key={group.id}>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                {group.name}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {group.items.map((category) => {
                  const active = String(selectedCategory) === String(category.id);
                  return (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() =>
                        onSelectCategory(active ? "" : String(category.id))
                      }
                      className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                        active
                          ? "border-[#176B87] bg-[#e8f4f8] font-semibold text-[#176B87]"
                          : "border-[#E2E8F0] text-[#334155] hover:border-[#176B87]"
                      }`}
                    >
                      {category.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </FilterSection>

      {/* MỨC GIÁ (kiểu FPT Shop: preset + input min~max + dual slider) */}
      <FilterSection title="Mức giá" defaultOpen={true}>
        <div className="space-y-0.5">
          <CheckboxRow
            checked={isAllPrices}
            label="Tất cả"
            onChange={() => onApplyPrice("", "")}
          />
          {PRICE_PRESETS.map((preset) => {
            const active =
              String(minPrice) === String(preset.min) &&
              String(maxPrice) === String(preset.max);
            return (
              <CheckboxRow
                key={preset.key}
                checked={active}
                label={preset.label}
                onChange={() =>
                  active
                    ? onApplyPrice("", "")
                    : onApplyPrice(preset.min, preset.max)
                }
              />
            );
          })}
        </div>

        <PriceRangeSlider
          minBound={priceBounds.min_price}
          maxBound={priceBounds.max_price}
          minValue={minPrice}
          maxValue={maxPrice}
          onApply={onApplyPrice}
        />
      </FilterSection>

      {/* TÌNH TRẠNG & ƯU ĐÃI */}
      <FilterSection title="Tình trạng & Ưu đãi" defaultOpen={true}>
        <div className="space-y-0.5">
          <CheckboxRow
            checked={inStockOnly}
            label="Chỉ hiện còn hàng"
            count={counts?.in_stock}
            onChange={onToggleInStock}
          />
          <CheckboxRow
            checked={onSaleOnly}
            label="Đang giảm giá"
            count={counts?.on_sale}
            onChange={onToggleOnSale}
          />
        </div>
      </FilterSection>

      {/* THƯƠNG HIỆU */}
      {brandOptions.length > 0 && (
        <FilterSection title="Thương hiệu" defaultOpen={true}>
          <ExpandableCheckList
            items={brandOptions}
            selectedValues={selectedBrands}
            onToggle={onToggleBrand}
            onClearAll={onClearBrands}
            limit={5}
          />
        </FilterSection>
      )}

      {/* THÔNG SỐ & TIỆN ÍCH ĐỘNG THEO DANH MỤC */}
      {dynamicAttributes.map((attr) => (
        <FilterSection key={attr.attribute_key} title={attr.name} defaultOpen={true}>
          <ExpandableCheckList
            items={attr.options.map((opt) => ({
              value: opt.value,
              label: opt.label,
              count: opt.product_count,
            }))}
            selectedValues={selectedAttributes[attr.attribute_key] || []}
            onToggle={(val) => onToggleAttribute(attr.attribute_key, val)}
            onClearAll={() => onClearAttribute(attr.attribute_key)}
            limit={5}
          />
        </FilterSection>
      ))}

      {/* BẢO HÀNH */}
      <FilterSection title="Thời hạn bảo hành" defaultOpen={false}>
        <ExpandableCheckList
          items={warrantyList}
          selectedValues={selectedWarranties}
          onToggle={onToggleWarranty}
          onClearAll={onClearWarranties}
          limit={5}
        />
      </FilterSection>
    </aside>
  );
}
