// Hàm thuần điều phối trạng thái đóng/mở và đếm điều kiện lọc cho FilterPopover (dùng chung cho /products và /rentals).
export const INITIAL_FILTER_POPOVER_STATE = Object.freeze({
  hovered: false,
  pinned: false,
  interacting: false,
});

export function isFilterPopoverOpen(state = INITIAL_FILTER_POPOVER_STATE) {
  return Boolean(state.pinned || state.hovered || state.interacting);
}

/**
 * Máy trạng thái đóng/mở bảng lọc:
 * - hoverEnter: mở tạm khi rê chuột.
 * - hoverLeaveTimeout: đóng sau ~200ms nếu chưa ghim và không đang kéo thanh giá / gõ số.
 * - togglePin: bấm nút Lọc để ghim mở; bấm lần nữa đóng hẳn (kể cả khi chuột đang ở trên nút).
 * - closeAll: bấm ra ngoài, bấm Esc hoặc nút "Xem kết quả" đóng hoàn toàn.
 * - interactionStart / interactionEnd: giữ bảng mở suốt lúc đang kéo thanh trượt hoặc focus ô nhập số.
 */
export function reduceFilterPopoverState(state = INITIAL_FILTER_POPOVER_STATE, action) {
  switch (action?.type) {
    case 'hoverEnter':
      return { ...state, hovered: true };
    case 'hoverLeaveTimeout':
      if (state.pinned || state.interacting) return state;
      return { ...state, hovered: false };
    case 'togglePin':
      if (state.pinned) {
        return { hovered: false, pinned: false, interacting: false };
      }
      return { ...state, pinned: true };
    case 'interactionStart':
      return { ...state, interacting: true };
    case 'interactionEnd':
      return { ...state, interacting: false };
    case 'closeAll':
      return { hovered: false, pinned: false, interacting: false };
    default:
      return state;
  }
}

/**
 * Đếm số điều kiện lọc đang áp dụng để hiển thị trên nút "Lọc" (ví dụ: Lọc (2)).
 * - categorySelected: 0 hoặc 1
 * - brandCount: số hãng đã chọn
 * - priceActive: true khi khoảng giá khác biên mặc định (thanh trượt hoặc ô nhập min/max)
 * - warrantyCount: số mức bảo hành đã chọn
 */
export function countActiveFilters({
  categorySelected = false,
  brandCount = 0,
  priceActive = false,
  warrantyCount = 0,
} = {}) {
  return (
    (categorySelected ? 1 : 0) +
    Math.max(0, Number(brandCount) || 0) +
    (priceActive ? 1 : 0) +
    Math.max(0, Number(warrantyCount) || 0)
  );
}

export function formatFilterButtonLabel(activeCount = 0) {
  const count = Math.max(0, Number(activeCount) || 0);
  return count > 0 ? `Lọc (${count})` : 'Lọc';
}
