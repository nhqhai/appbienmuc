import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface SuggestionDropdownProps {
  /** Ô (textarea/input) mà danh sách gắn vào */
  anchorRef: React.RefObject<HTMLElement | null>;
  items: string[];
  /** Phần người dùng đã gõ (in đậm) */
  typed: string;
  /** Độ dài đã chuẩn hoá của phần đã gõ — dùng để cắt phần gợi ý nối thêm */
  queryLen: number;
  activeIdx: number;
  /** Rê chuột lên 1 dòng */
  onHover: (idx: number) => void;
  /** Bấm chọn 1 dòng */
  onPick: (idx: number) => void;
}

interface Box {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

const GAP = 4;
const MARGIN = 8;
const MAX_H = 224;
const MIN_H = 72;

/**
 * Danh sách gợi ý dạng portal + position:fixed:
 *  - KHÔNG bị cắt bởi overflow của card/cột cha (trước đây dòng dưới cùng bị mất).
 *  - Tự chọn hiện phía DƯỚI hoặc lật lên PHÍA TRÊN ô tuỳ bên nào rộng hơn.
 *  - maxHeight = đúng khoảng trống còn lại của màn hình → luôn cuộn được tới mọi dòng,
 *    không bao giờ tràn khỏi màn hình.
 *  - Tự cuộn dòng đang active vào vùng nhìn thấy khi dùng phím ↑↓.
 */
export const SuggestionDropdown: React.FC<SuggestionDropdownProps> = ({
  anchorRef,
  items,
  typed,
  queryLen,
  activeIdx,
  onHover,
  onPick,
}) => {
  const [box, setBox] = useState<Box | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // true khi active đổi do rê chuột → KHÔNG cuộn (tránh vòng lặp hover ↔ scroll)
  const fromHoverRef = useRef(false);

  const measure = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - GAP - MARGIN;
    const above = r.top - GAP - MARGIN;
    const wanted = Math.min(items.length * 32 + 2, MAX_H);
    const placeBelow = below >= Math.min(wanted, 120) || below >= above;
    const room = placeBelow ? below : above;
    const maxHeight = Math.max(MIN_H, Math.min(MAX_H, room));
    const next: Box = placeBelow
      ? { left: r.left, width: r.width, top: r.bottom + GAP, maxHeight }
      : { left: r.left, width: r.width, bottom: window.innerHeight - r.top + GAP, maxHeight };
    setBox((prev) =>
      prev &&
      Math.abs(prev.left - next.left) < 0.5 &&
      Math.abs(prev.width - next.width) < 0.5 &&
      prev.top === next.top &&
      prev.bottom === next.bottom &&
      prev.maxHeight === next.maxHeight
        ? prev
        : next,
    );
  }, [anchorRef, items.length]);

  // đo lại sau MỖI lần render (ô textarea tự giãn cao theo nội dung)
  useLayoutEffect(() => {
    measure();
  });

  useEffect(() => {
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  // cuộn dòng active vào tầm nhìn (chỉ khi đổi bằng bàn phím)
  useEffect(() => {
    if (fromHoverRef.current) {
      fromHoverRef.current = false;
      return;
    }
    const row = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIdx}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx]);

  if (!box || items.length === 0) return null;

  return createPortal(
    <div
      ref={listRef}
      // giữ focus ở textarea khi bấm vào danh sách
      onMouseDown={(e) => e.preventDefault()}
      style={{
        position: 'fixed',
        left: box.left,
        width: box.width,
        top: box.top,
        bottom: box.bottom,
        maxHeight: box.maxHeight,
        zIndex: 10000,
      }}
      className="overflow-y-auto overscroll-contain bg-white border border-blue-200 rounded-lg shadow-xl"
    >
      {items.map((sugg, i) => (
        <button
          key={i}
          type="button"
          data-idx={i}
          onMouseDown={(e) => e.preventDefault()}
          // mousemove (không phải mouseenter): chỉ đổi khi chuột THẬT SỰ di chuyển,
          // không bị kích hoạt khi danh sách tự cuộn dưới con trỏ đứng yên.
          onMouseMove={() => {
            if (i !== activeIdx) {
              fromHoverRef.current = true;
              onHover(i);
            }
          }}
          onClick={() => onPick(i)}
          className={`w-full text-left px-2.5 py-1.5 text-xs leading-snug border-b border-slate-100 last:border-b-0 ${
            i === activeIdx ? 'bg-indigo-50 text-indigo-900' : 'text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span className="font-semibold">{typed}</span>
          <span className="text-slate-400">{sugg.slice(queryLen)}</span>
        </button>
      ))}
    </div>,
    document.body,
  );
};
