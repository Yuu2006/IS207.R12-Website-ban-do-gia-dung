import { useEffect, useId, useReducer, useRef } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import {
  formatFilterButtonLabel,
  INITIAL_FILTER_POPOVER_STATE,
  isFilterPopoverOpen,
  reduceFilterPopoverState,
} from '../../utils/filter-popover-state.js';

const HOVER_CLOSE_DELAY_MS = 200;

/**
 * Bảng lọc nổi dùng chung cho /products và /rentals (RENT-UI-04):
 * - Mặc định đóng; chỉ hiển thị nút "Lọc" (kèm số điều kiện đang áp dụng) + các chip đã chọn.
 * - Chuột (pointerType === 'mouse'): rê vào nút hoặc bảng thì mở, rời cả hai sau ~200ms thì đóng.
 * - Bấm/Enter vào nút để ghim mở; bấm lại, bấm ra ngoài hoặc nhấn Esc (trả focus về nút) thì đóng.
 * - Đang kéo thanh trượt giá hoặc đang gõ vào ô số thì giữ mở, không tự đóng giữa chừng.
 * - Bảng nổi (absolute) đè lên lưới, không đẩy nội dung; trên màn < 640px rộng hết vùng chứa và cuộn được.
 */
export default function FilterPopover({
  activeCount = 0,
  chips = [],
  onClearAll,
  clearLabel = 'Xóa tất cả',
  resultSummaryLabel = 'Đóng bộ lọc',
  panelLabel = 'Bộ lọc',
  children,
}) {
  const rawId = useId();
  const panelId = `filter-popover-${rawId.replace(/[:]/g, '')}`;
  const containerRef = useRef(null);
  const buttonRef = useRef(null);
  const closeTimerRef = useRef(null);
  const suppressHoverUntilLeaveRef = useRef(false);
  const draggingRangeRef = useRef(false);
  const typingNumberRef = useRef(false);

  const [state, dispatch] = useReducer(reduceFilterPopoverState, INITIAL_FILTER_POPOVER_STATE);
  const open = isFilterPopoverOpen(state);
  const stateRef = useRef(state);
  stateRef.current = state;

  function clearCloseTimer() {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }

  function scheduleHoverClose() {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      dispatch({ type: 'hoverLeaveTimeout' });
    }, HOVER_CLOSE_DELAY_MS);
  }

  function syncInteractingFlag() {
    const active = draggingRangeRef.current || typingNumberRef.current;
    dispatch({ type: active ? 'interactionStart' : 'interactionEnd' });
    if (!active && !stateRef.current.pinned) {
      const hoveredEl = containerRef.current?.matches?.(':hover');
      if (!hoveredEl) {
        scheduleHoverClose();
      }
    }
  }

  useEffect(() => () => clearCloseTimer(), []);

  useEffect(() => {
    if (!open) return undefined;

    function handlePointerDownOutside(event) {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(event.target)) {
        clearCloseTimer();
        draggingRangeRef.current = false;
        typingNumberRef.current = false;
        dispatch({ type: 'closeAll' });
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        clearCloseTimer();
        draggingRangeRef.current = false;
        typingNumberRef.current = false;
        suppressHoverUntilLeaveRef.current = true;
        dispatch({ type: 'closeAll' });
        buttonRef.current?.focus();
      }
    }

    document.addEventListener('pointerdown', handlePointerDownOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    function handleWindowPointerEnd() {
      if (!draggingRangeRef.current) return;
      draggingRangeRef.current = false;
      syncInteractingFlag();
    }
    window.addEventListener('pointerup', handleWindowPointerEnd);
    window.addEventListener('pointercancel', handleWindowPointerEnd);
    return () => {
      window.removeEventListener('pointerup', handleWindowPointerEnd);
      window.removeEventListener('pointercancel', handleWindowPointerEnd);
    };
  }, []);

  function handlePointerEnter(event) {
    if (event.pointerType && event.pointerType !== 'mouse') return;
    clearCloseTimer();
    if (suppressHoverUntilLeaveRef.current) return;
    dispatch({ type: 'hoverEnter' });
  }

  function handlePointerLeave(event) {
    if (event.pointerType && event.pointerType !== 'mouse') return;
    suppressHoverUntilLeaveRef.current = false;
    scheduleHoverClose();
  }

  function handleToggleButtonClick() {
    clearCloseTimer();
    if (state.pinned) {
      suppressHoverUntilLeaveRef.current = true;
      draggingRangeRef.current = false;
      typingNumberRef.current = false;
      dispatch({ type: 'closeAll' });
      return;
    }
    suppressHoverUntilLeaveRef.current = false;
    dispatch({ type: 'togglePin' });
  }

  function handleCloseExplicit() {
    clearCloseTimer();
    suppressHoverUntilLeaveRef.current = true;
    draggingRangeRef.current = false;
    typingNumberRef.current = false;
    dispatch({ type: 'closeAll' });
  }

  function handlePanelPointerDownCapture(event) {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.type === 'range') {
      clearCloseTimer();
      draggingRangeRef.current = true;
      dispatch({ type: 'interactionStart' });
    }
  }

  function handlePanelFocusCapture(event) {
    const target = event.target;
    if (
      target instanceof HTMLInputElement &&
      (target.type === 'number' || target.inputMode === 'numeric' || target.dataset.keepFilterOpen === 'true')
    ) {
      clearCloseTimer();
      typingNumberRef.current = true;
      dispatch({ type: 'interactionStart' });
    }
  }

  function handlePanelBlurCapture(event) {
    const target = event.target;
    if (
      target instanceof HTMLInputElement &&
      (target.type === 'number' || target.inputMode === 'numeric' || target.dataset.keepFilterOpen === 'true')
    ) {
      typingNumberRef.current = false;
      window.setTimeout(() => syncInteractingFlag(), 0);
    }
  }

  return (
    <div className="relative mb-4 flex flex-wrap items-center gap-2.5">
      <div
        ref={containerRef}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        className="static sm:relative"
      >
        <button
          ref={buttonRef}
          type="button"
          onClick={handleToggleButtonClick}
          aria-expanded={open}
          aria-controls={panelId}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
            open || activeCount > 0
              ? 'border-[#022448] bg-[#EEF2F8] text-[#022448]'
              : 'border-[#022448] bg-white text-[#022448] hover:bg-[#EEF2F8]'
          }`}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>{formatFilterButtonLabel(activeCount)}</span>
        </button>

        {open && (
          <section
            id={panelId}
            aria-label={panelLabel}
            onPointerDownCapture={handlePanelPointerDownCapture}
            onFocusCapture={handlePanelFocusCapture}
            onBlurCapture={handlePanelBlurCapture}
            className="absolute left-0 right-0 top-full z-40 pt-2 sm:right-auto sm:w-[min(860px,calc(100vw-2rem))]"
          >
            <div className="max-h-[75vh] overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-xl">
              {children}

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[#F1F5F9] pt-3">
                {activeCount > 0 && onClearAll && (
                  <button
                    type="button"
                    onClick={onClearAll}
                    className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-medium text-[#1F2937] hover:border-[#022448]"
                  >
                    {clearLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCloseExplicit}
                  className="rounded-lg bg-[#022448] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E3A5F]"
                >
                  {resultSummaryLabel}
                </button>
              </div>
            </div>
          </section>
        )}
      </div>

      {chips.map((chip) => (
        <span
          key={chip.key}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#EEF2F6] px-3 py-2 text-sm text-[#1F2937]"
        >
          <span>{chip.label}</span>
          <button
            type="button"
            onClick={chip.remove}
            aria-label={`Bỏ lọc ${chip.label}`}
            className="text-[#64748B] hover:text-[#1F2937]"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </span>
      ))}

      {chips.length > 0 && onClearAll && (
        <button
          type="button"
          onClick={onClearAll}
          className="text-sm font-medium text-[#022448] hover:underline"
        >
          {clearLabel}
        </button>
      )}
    </div>
  );
}
