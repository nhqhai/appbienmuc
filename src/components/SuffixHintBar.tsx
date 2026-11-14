import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Undo2, X, CheckCircle2, Lightbulb } from 'lucide-react';
import { SuffixCandidate } from '../utils/suffixLearner';

/** Thông báo về ký hiệu VB mà app vừa tự gán hoặc đang gợi ý. */
export interface SuffixNotice {
  /** Trích yếu (đã trim) lúc đoán — thanh chỉ hiện khi trích yếu chưa bị sửa. */
  source: string;
  /** Nguồn: dòng đã nhập trùng nguyên văn / bộ học. */
  origin: 'exact' | 'learned';
  /** Căn cứ ngắn gọn: cụm từ khoá (origin = 'learned') hoặc "trùng dòng đã nhập" (origin = 'exact'). */
  detail?: string;
  /** Ký hiệu để bấm chọn, ứng viên khả năng cao nhất đứng đầu (có thể chỉ 1). */
  candidates: SuffixCandidate[];
  /** true = app đã tự đổi ký hiệu; false = mới chỉ gợi ý. */
  applied: boolean;
  /** Ký hiệu trước khi app tự đổi — có thì hiện nút Hoàn tác. */
  undoTo?: string;
}

interface SuffixHintBarProps {
  /** Ô trích yếu — thanh bám ngay dưới ô này. */
  anchorRef: React.RefObject<HTMLElement | null>;
  notice: SuffixNotice;
  onPick: (code: string) => void;
  onUndo: (code: string) => void;
  onDismiss: () => void;
}

/** Vị trí thanh (fixed): neo theo `top` khi nằm dưới ô, theo `bottom` khi lật lên trên. */
interface BarPosition {
  left: number;
  maxWidth: number;
  top?: number;
  bottom?: number;
}

const GAP = 4;
const MARGIN = 8;
const BAR_HEIGHT = 40;

/** Số ký hiệu hiện sẵn; phần còn lại nằm sau nút "+N" để thanh không bị rối. */
const VISIBLE_CHIPS = 5;

/** Màu chip gợi ý ký hiệu (chàm). */
/** Độ đậm giảm dần theo thứ hạng: ưu tiên cao nhất đậm nhất, càng xuống càng nhạt. */
const CHIP_TONES: string[] = [
    'bg-indigo-800 border-indigo-800 text-white hover:bg-indigo-900',
    'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700',
    'bg-indigo-300 border-indigo-300 text-indigo-900 hover:bg-indigo-400',
    'bg-indigo-100 border-indigo-200 text-indigo-800 hover:bg-indigo-200',
    'bg-white border-indigo-200 text-indigo-600 hover:bg-indigo-50',
];

const stripSlash = (code: string): string => code.replace(/^\/+/, '');

/**
 * Thanh gợi ý/thông báo ký hiệu dạng portal + position:fixed (cùng cách với SuggestionDropdown):
 *  - KHÔNG chiếm chỗ trong form nên ô trích yếu không bị co.
 *  - Nổi lên trên mọi khung/border, không bị card cha cắt.
 *  - Tự lật lên phía trên ô nếu phía dưới hết chỗ.
 */
export const SuffixHintBar: React.FC<SuffixHintBarProps> = ({
  anchorRef,
  notice,
  onPick,
  onUndo,
  onDismiss,
}) => {
  const [pos, setPos] = useState<BarPosition | null>(null);
  const [expanded, setExpanded] = useState(false);

  // Thông báo mới (trích yếu khác) thì thu gọn lại.
  useEffect(() => setExpanded(false), [notice.source]);

  const measure = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const placeBelow = window.innerHeight - r.bottom - GAP - MARGIN >= BAR_HEIGHT;
    const next: BarPosition = {
      left: r.left,
      maxWidth: Math.max(240, Math.min(r.width, window.innerWidth - r.left - MARGIN)),
      ...(placeBelow ? { top: r.bottom + GAP } : { bottom: window.innerHeight - r.top + GAP }),
    };
    setPos((prev) =>
      prev && prev.left === next.left && prev.maxWidth === next.maxWidth && prev.top === next.top && prev.bottom === next.bottom
        ? prev
        : next
    );
  }, [anchorRef]);

  // Đo lại sau mỗi lần render (ô trích yếu tự giãn cao theo nội dung).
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

  if (!pos || notice.candidates.length === 0) return null;

  const visible = expanded ? notice.candidates : notice.candidates.slice(0, VISIBLE_CHIPS);
  const hiddenCount = notice.candidates.length - visible.length;
  const tone = notice.applied ? 'border-emerald-300' : 'border-amber-300';
  const chipTones = CHIP_TONES;

  return createPortal(
    <div
      // Giữ nguyên focus đang có (vd ô Tờ số) khi bấm vào thanh.
      onMouseDown={(e) => e.preventDefault()}
      style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, maxWidth: pos.maxWidth, zIndex: 10000 }}
      className={`flex flex-col gap-0.5 px-2 py-1 text-[11px] bg-white border rounded-lg shadow-lg ${tone}`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
      {/* Dấu tích xanh = app đã tự gán; bóng đèn vàng = mới chỉ gợi ý. */}
      {notice.applied ? (
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
      ) : (
        <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" />
      )}
      {visible.map(({ code, share }, i) => (
        <button
          key={code}
          type="button"
          onClick={() => onPick(code)}
          title={`Khả năng ${Math.round(share * 100)}%`}
          className={`px-2 py-0.5 rounded-full border font-bold transition-colors ${chipTones[Math.min(i, chipTones.length - 1)]}`}
        >
          {stripSlash(code)}
        </button>
      ))}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          title="Xem thêm ký hiệu có khả năng"
          className="px-1.5 py-0.5 rounded-full border border-slate-300 text-slate-500 font-bold hover:bg-slate-50"
        >
          +{hiddenCount}
        </button>
      )}
      {notice.undoTo !== undefined && (
        <button
          type="button"
          onClick={() => onUndo(notice.undoTo as string)}
          title="Đặt lại ký hiệu như trước khi app tự đổi"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-slate-600 hover:bg-slate-100 font-semibold"
        >
          <Undo2 className="w-3 h-3" /> Hoàn tác
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        title="Đóng"
        className="ml-auto p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
      >
        <X className="w-3.5 h-3.5" />
      </button>
      </div>
      {notice.detail && (
        <span className="text-slate-400 italic truncate block max-w-full" title={notice.detail}>
          {notice.detail}
        </span>
      )}
    </div>,
    document.body
  );
};
