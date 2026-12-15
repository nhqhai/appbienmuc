import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

/**
 * Nút ▾ đặt bên phải một ô nhập: bấm để xổ danh sách các giá trị đã dùng (Tác giả / Phòng ban…).
 * - Bấm vào chữ để chọn.
 * - Bấm ✕ cạnh mỗi mục để xoá mục đó khỏi danh sách (chỉ xoá khỏi danh sách nhớ, chữ đang có ở ô giữ nguyên).
 * Đặt bên trong một khung `relative` bao quanh ô nhập; ô nhập nên có `pr-8` để chữ không đè lên nút.
 */
interface HistoryDropdownProps {
  items: string[];
  /** Giá trị đang có ở ô (để đánh dấu mục đang dùng). */
  current?: string;
  onPick: (value: string) => void;
  onRemove: (value: string) => void;
  /** Tên hiển thị trong tiêu đề / thông báo trống, vd "tác giả", "phòng ban". */
  noun: string;
  /** Id đặt cho nút ▾ (dùng khi kiểm thử). */
  id?: string;
}

export const HistoryDropdown: React.FC<HistoryDropdownProps> = ({ items, current = '', onPick, onRemove, noun, id }) => {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const cur = current.replace(/[\s ]+/g, ' ').trim().toLowerCase();

  return (
    <div ref={boxRef} className="contents">
      <button
        type="button"
        id={id}
        tabIndex={-1}
        // mousedown preventDefault: bấm nút không làm ô nhập mất con trỏ
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
        title={`Chọn lại ${noun} đã dùng`}
        aria-label={`Chọn lại ${noun} đã dùng`}
        aria-expanded={open}
        className="absolute right-0 top-0 bottom-0 px-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-r-md transition-colors"
      >
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-50 max-h-64 overflow-y-auto
            bg-white border border-slate-300 rounded-md shadow-lg py-1 text-left"
        >
          {items.length === 0 ? (
            <div className="px-3 py-2 text-xs italic text-slate-500">
              Chưa có {noun} nào được ghi nhớ. Nhập rồi bấm Thêm thì {noun} sẽ hiện ở đây.
            </div>
          ) : (
            items.map((it) => {
              const active = it.replace(/[\s ]+/g, ' ').trim().toLowerCase() === cur;
              return (
                <div
                  key={it}
                  role="option"
                  aria-selected={active}
                  className={`group flex items-stretch ${active ? 'bg-indigo-50' : 'hover:bg-slate-100'}`}
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { onPick(it); setOpen(false); }}
                    className={`flex-1 min-w-0 text-left px-3 py-1.5 text-xs sm:text-sm text-slate-800 ${active ? 'font-bold text-indigo-800' : ''}`}
                    title={it}
                  >
                    <span className="block whitespace-normal break-words">{it}</span>
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onRemove(it)}
                    title={`Xoá "${it}" khỏi danh sách ${noun}`}
                    aria-label={`Xoá ${it} khỏi danh sách ${noun}`}
                    className="px-2 text-slate-400 hover:text-red-600 hover:bg-red-50"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
