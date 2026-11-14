import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface NumPadPopoverProps {
  /** Ref của ô input đang cần bàn phím số */
  anchorRef: React.RefObject<HTMLInputElement | null>;
  /** Có đang mở hay không (thường = đang focus vào ô) */
  open: boolean;
  /**
   * Gọi khi bấm 1 phím — bên gọi tự chèn ký tự vào đúng vị trí con trỏ
   * (giống hành vi gõ phím thật) rồi cập nhật state của ô.
   */
  onKeyPress: (char: string) => void;
}

const LONG_PRESS_MS = 420;
const LETTER_OPTIONS = ['A', 'B', 'C'];

/**
 * Nút "0 / A·B·C" gộp chung — bấm nhanh = "0", GIỮ ~0.4s = hiện 3 ô chữ
 * A / B / C để CHỌN (dùng cho các văn bản có chữ xen vào số, vd "12A",
 * "07B"...). Áp dụng CHUNG cho mọi ô số. Giữ rồi thả ra ngoài (không chọn
 * chữ nào) thì huỷ, không chèn gì cả.
 */
const ZeroOrLetterAKey: React.FC<{ onKeyPress: (ch: string) => void }> = ({ onKeyPress }) => {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firedLongPressRef = useRef(false);
  const [isPressing, setIsPressing] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const startPress = () => {
    firedLongPressRef.current = false;
    setIsPressing(true);
    clearTimer();
    timerRef.current = setTimeout(() => {
      firedLongPressRef.current = true;
      setIsPressing(false);
      setChooserOpen(true);
    }, LONG_PRESS_MS);
  };

  const endPress = () => {
    clearTimer();
    setIsPressing(false);
    if (!firedLongPressRef.current) {
      onKeyPress('0');
    }
    // đã giữ đủ lâu → bảng chọn A/B/C đang mở, chờ người dùng bấm 1 chữ
    // hoặc bấm ra ngoài để huỷ (xem effect bên dưới)
  };

  const cancelPress = () => {
    clearTimer();
    setIsPressing(false);
  };

  const pickLetter = (letter: string) => {
    setChooserOpen(false);
    onKeyPress(letter);
  };

  // Bấm ra ngoài khi bảng A/B/C đang mở → đóng lại, KHÔNG chèn gì
  useEffect(() => {
    if (!chooserOpen) return;
    const onDocDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current?.contains(e.target as Node)) return;
      setChooserOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('touchstart', onDocDown);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('touchstart', onDocDown);
    };
  }, [chooserOpen]);

  return (
    <div ref={wrapRef} className="col-start-2 relative">
      <button
        type="button"
        onMouseDown={(e) => { e.preventDefault(); startPress(); }}
        onMouseUp={endPress}
        onMouseLeave={cancelPress}
        onTouchStart={(e) => { e.preventDefault(); startPress(); }}
        onTouchEnd={endPress}
        onTouchCancel={cancelPress}
        title="Bấm nhanh = 0 · Giữ ~0.4s = chọn chữ A/B/C"
        className={`relative w-7 h-7 text-xs font-bold rounded-md text-slate-600 bg-slate-50 hover:bg-blue-100 hover:text-blue-700 transition-colors select-none ${
          isPressing || chooserOpen ? 'bg-blue-200 text-blue-800 scale-95' : 'active:bg-blue-200'
        }`}
      >
        0
        <span className="absolute -top-1.5 -right-1.5 min-w-[13px] h-3.5 px-[1px] flex items-center justify-center text-[7px] font-bold text-blue-600 bg-white rounded-full border border-blue-300 leading-none pointer-events-none">
          ABC
        </span>
      </button>
      {chooserOpen && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="absolute -top-9 left-1/2 -translate-x-1/2 flex gap-1 p-1 rounded-md border border-blue-200 bg-white shadow-md z-10 animate-[numpadIn_0.12s_ease-out]"
        >
          {LETTER_OPTIONS.map((letter) => (
            <button
              key={letter}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pickLetter(letter)}
              className="w-6 h-6 text-[11px] font-bold rounded bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white transition-colors"
            >
              {letter}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Bảng số dạng numpad hiện cạnh ô input khi focus — mờ nhẹ, không chiếm nhiều diện tích,
 * tự chọn hướng hiện (trên/dưới) để KHÔNG che ô hiện tại hay nội dung xung quanh.
 * Không có Clear/Backspace/Enter (Enter dễ trigger "Thêm văn bản"); chỉ 10 phím
 * (1-9 và nút gộp "0/A"), không có ô nào bị bỏ trống trong lưới.
 */
export const NumPadPopover: React.FC<NumPadPopoverProps> = ({ anchorRef, open, onKeyPress }) => {
  const [pos, setPos] = useState<{ top: number; left: number; placement: 'top' | 'bottom' } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const compute = () => {
    if (!anchorRef.current) return;
    const rect = anchorRef.current.getBoundingClientRect();
    const popH = popRef.current?.offsetHeight || 140; // ưu tiên chiều cao thật
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement: 'top' | 'bottom' = spaceBelow < popH + 12 ? 'top' : 'bottom';
    const next = {
      left: rect.left,
      top: placement === 'bottom' ? rect.bottom + 4 : rect.top - popH - 4,
      placement,
    };
    setPos((prev) =>
      prev && prev.left === next.left && prev.top === next.top && prev.placement === next.placement ? prev : next,
    );
  };

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) {
      setPos(null);
      return;
    }
    compute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, anchorRef]);

  // Cuộn trang / đổi cỡ cửa sổ khi đang mở → bám theo ô input (popover là position:fixed)
  useEffect(() => {
    if (!open) return undefined;
    window.addEventListener('scroll', compute, true);
    window.addEventListener('resize', compute);
    return () => {
      window.removeEventListener('scroll', compute, true);
      window.removeEventListener('resize', compute);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, anchorRef]);

  // Đóng khi click ra ngoài cả ô input lẫn popover
  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      setPos(null);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [open, anchorRef]);

  if (!open || !pos) return null;

  const digitKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return createPortal(
    <div
      ref={popRef}
      // mousedown thay vì click, và preventDefault để KHÔNG làm ô input mất focus
      onMouseDown={(e) => e.preventDefault()}
      style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999 }}
      className="grid grid-cols-3 gap-1 p-1.5 rounded-lg border border-slate-200 bg-white/80 backdrop-blur-md shadow-md animate-[numpadIn_0.12s_ease-out]"
    >
      <style>{`@keyframes numpadIn { from { opacity: 0; transform: translateY(-2px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }`}</style>
      {digitKeys.map((k) => (
        <button
          key={k}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onKeyPress(k)}
          className="w-7 h-7 text-xs font-bold rounded-md text-slate-600 bg-slate-50 hover:bg-blue-100 hover:text-blue-700 active:bg-blue-200 transition-colors"
        >
          {k}
        </button>
      ))}
      <ZeroOrLetterAKey onKeyPress={onKeyPress} />
    </div>,
    document.body,
  );
};

/**
 * Hook tiện dụng: chèn ký tự vào đúng vị trí con trỏ hiện tại của input,
 * giống hệt việc gõ phím thật (không phải ghi đè toàn bộ giá trị).
 */
export function insertAtCursor(
  input: HTMLInputElement | null,
  currentValue: string,
  char: string,
  setValue: (v: string) => void,
) {
  if (!input) {
    setValue(currentValue + char);
    return;
  }
  const start = input.selectionStart ?? currentValue.length;
  const end = input.selectionEnd ?? currentValue.length;
  const next = currentValue.slice(0, start) + char + currentValue.slice(end);
  setValue(next);
  // đặt lại con trỏ ngay sau ký tự vừa chèn ở lần render kế tiếp
  requestAnimationFrame(() => {
    const pos = start + char.length;
    input.setSelectionRange(pos, pos);
    input.focus();
  });
}
