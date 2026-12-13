import { MINI } from '../miniMode';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  Plus, 
  Trash2, 
  ArrowUp, 
  ArrowDown, 
  Edit3, 
  AlertTriangle, 
  Search, 
  X,
  Wand2,
  Copy,
  GripVertical,
} from 'lucide-react';
import { DocumentItem, DossierInfo } from '../types';
import {
  formatCombinedTitle,
  formatFullDocCode,
  formatPageDisplay,
  parseDateParts,
  validateDateString,
  computeNumPartDuplicateFlags,
  computeNumPartReverseFlags,
  computePageNumberDuplicateFlags,
  computePageNumberReverseFlags,
  computeTplMismatchFlags,
  computePageNumberGapFlags,
  computeDateOrderFlags,
  NumPartDupLevel,
  NumPartReverseLevel,
  PageNumDupLevel,
  PageNumReverseLevel,
  DateOrderLevel,
} from '../utils/textFormatter';

interface ReviewTableProps {
  items: DocumentItem[];
  dossier: DossierInfo;
  onDeleteItem: (index: number) => void;
  onAddRowBelow: (index: number) => void;
  onMoveRow: (index: number, direction: 'up' | 'down') => void;
  keepPagesInPlace?: boolean;
  autoPages?: boolean;
  onToggleAutoPages?: (v: boolean) => void;
  onToggleKeepPages?: (v: boolean) => void;
  onOpenEditModal: (item: DocumentItem, index: number) => void;
  onOpenBulkAssign?: () => void;
  onOpenRenumber?: () => void;
  onDuplicateRow?: (index: number) => void;
  onReorderRows?: (fromIndex: number, toIndex: number) => void;
  /** Kéo cả nhóm dòng đang được tick chọn: gripIdx = dòng nắm kéo, overIdx = dòng đang thả lên */
  onReorderSelected?: (gripIdx: number, overIdx: number) => void;
  editedGroups?: string[][];
  selectedIds?: Set<string>;
  onSelectionChange?: (ids: Set<string>) => void;
  onDeleteMany?: (ids: string[]) => void;
  onClearTouched?: () => void;
}

/**
 * Khớp chuỗi tìm ngày linh hoạt với item.date (dd/mm/yyyy, mm/yyyy hoặc yyyy).
 * Phân tách bằng / - . hoặc khoảng trắng; phần để trống = bỏ qua phần đó.
 *  - 1 phần : 4 số → Năm; còn lại → Ngày hoặc Tháng
 *  - 2 phần : "d/m", hoặc "m/yyyy" nếu phần 2 có 4 số
 *  - 3 phần : "d/m/yyyy" (cho phép bỏ trống bất kỳ phần nào: "/3/2025", "15//2025")
 */
const stripZero = (v: string) => v.replace(/^0+(?=\d)/, '');

function matchDateQuery(dateStr: string, rawQuery: string): boolean {
  const q = rawQuery.trim();
  if (!q) return true;
  const tokens = q.split(/\s*[\/\-.]\s*|\s+/).map(stripZero);
  if (tokens.length > 3 || tokens.some((t) => t && !/^\d+$/.test(t))) return false;

  const { day, month, year } = parseDateParts(dateStr);
  const d = stripZero(day);
  const m = stripZero(month);
  const eq = (a: string, b: string) => !a || a === b;
  const yearEq = (a: string) => !a || (a.length === 4 ? a === year : year.endsWith(a));

  if (tokens.length === 1) {
    const [t] = tokens;
    if (t.length >= 3) return yearEq(t);
    return t === d || t === m || (t.length === 2 && year.endsWith(t));
  }
  if (tokens.length === 2) {
    const [a, b] = tokens;
    if (b.length >= 3) return eq(a, m) && yearEq(b);
    return eq(a, d) && eq(b, m);
  }
  const [a, b, c] = tokens;
  return eq(a, d) && eq(b, m) && yearEq(c);
}

export const ReviewTable: React.FC<ReviewTableProps> = ({
  items,
  dossier,
  onDeleteItem,
  onAddRowBelow,
  onMoveRow,
  keepPagesInPlace,
  autoPages,
  onToggleAutoPages,
  onToggleKeepPages,
  onOpenEditModal,
  onOpenBulkAssign,
  onOpenRenumber,
  onDuplicateRow,
  onReorderRows,
  onReorderSelected,
  editedGroups,
  onClearTouched,
  selectedIds,
  onSelectionChange,
  onDeleteMany,
}) => {
  const selCount = selectedIds ? selectedIds.size : 0;
  const lastClickedRef = useRef<number | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchInSoVB, setSearchInSoVB] = useState(false);

  // Thứ hạng sửa của từng dòng (0 = gần nhất) → độ đậm giảm dần
  const FADE = [1, 0.75, 0.55, 0.4, 0.28, 0.18, 0.1];
  const editRank = useMemo(() => {
    const m: Record<string, number> = {};
    (editedGroups || []).forEach((grp, r) => grp.forEach((id) => { m[id] = r; }));
    return m;
  }, [editedGroups]);
  const lastTouchedId = editedGroups && editedGroups[0] ? editedGroups[0][editedGroups[0].length - 1] : null;

  // Esc = bỏ chọn (trừ khi đang gõ trong ô nhập)
  useEffect(() => {
    if (!selCount || !onSelectionChange) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (document.querySelector('.fixed.inset-0')) return;
      onSelectionChange(new Set());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selCount, onSelectionChange]);

  // Cuộn nhẹ tới dòng vừa sửa nếu nó đang nằm ngoài khung nhìn
  useEffect(() => {
    if (!lastTouchedId) return;
    const t = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`tr[data-row-id="${lastTouchedId}"]`);
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 60);
    return () => clearTimeout(t);
  }, [lastTouchedId]);
  const [searchInDate, setSearchInDate] = useState(false);

  const dragIndexRef = useRef<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // ✅ Kéo thả dòng bằng POINTER (không dùng drag&drop gốc của trình duyệt) để:
  //   • lăn con lăn chuột khi đang nắm giữ vẫn cuộn được,
  //   • tự cuộn trang khi đưa chuột sát mép trên/dưới.
  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
  const dragPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const dragOverRef = useRef<number | null>(null);
  // Kéo nhiều dòng: dòng nắm kéo thuộc nhóm đã tick (≥2 dòng) → kéo cả nhóm
  const [dragMulti, setDragMulti] = useState(0);
  const dragMultiRef = useRef(0);
  const dragBadgeRef = useRef<HTMLDivElement>(null);

  const rowIdxAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const tr = el?.closest('tr[data-row-idx]') as HTMLElement | null;
    return tr ? parseInt(tr.dataset.rowIdx || '', 10) : null;
  };

  const endDrag = () => {
    dragCleanupRef.current?.();
    dragCleanupRef.current = null;
    dragIndexRef.current = null;
    dragOverRef.current = null;
    dragPosRef.current = null;
    dragMultiRef.current = 0;
    setDragMulti(0);
    setDragFromIdx(null);
    setDragOverIndex(null);
  };

  const handleGripPointerDown = (idx: number) => (e: React.PointerEvent) => {
    if (!onReorderRows || e.button !== 0) return;
    e.preventDefault();
    dragIndexRef.current = idx;
    const gripId = items[idx]?.id;
    const multiCount = onReorderSelected && gripId && selectedIds?.has(gripId) && selectedIds.size > 1 ? selectedIds.size : 0;
    dragMultiRef.current = multiCount;
    setDragMulti(multiCount);
    setDragFromIdx(idx);
    dragPosRef.current = { x: e.clientX, y: e.clientY };
    const prevSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    const refreshOver = () => {
      const pos = dragPosRef.current;
      if (!pos) return;
      const over = rowIdxAt(pos.x, pos.y);
      if (over !== null) {
        dragOverRef.current = over;
        setDragOverIndex((cur) => (cur === over ? cur : over));
      }
    };
    const moveBadge = () => {
      const pos = dragPosRef.current;
      const b = dragBadgeRef.current;
      if (b && pos) { b.style.left = `${pos.x + 14}px`; b.style.top = `${pos.y + 14}px`; }
    };
    const onMove = (ev: PointerEvent) => { dragPosRef.current = { x: ev.clientX, y: ev.clientY }; moveBadge(); refreshOver(); };
    const onScroll = () => refreshOver(); // lăn chuột / tự cuộn → dòng dưới con trỏ đổi theo
    const onUp = () => {
      const from = dragIndexRef.current;
      const over = dragOverRef.current;
      const multi = dragMultiRef.current;
      endDrag();
      if (from === null || over === null) return;
      if (multi > 1 && onReorderSelected) onReorderSelected(from, over);
      else if (from !== over) onReorderRows(from, over);
    };
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') endDrag(); };

    // Tự cuộn khi sát mép
    let raf = 0;
    const tick = () => {
      const pos = dragPosRef.current;
      if (pos) {
        const vh = window.innerHeight;
        const bar = document.querySelector<HTMLElement>('.sticky.top-0');
        const topEdge = (bar ? bar.getBoundingClientRect().bottom : 0) + 60;
        const bottomEdge = vh - 120;
        let dy = 0;
        if (pos.y < topEdge) dy = -Math.min(28, 4 + ((topEdge - pos.y) / 60) * 24);
        else if (pos.y > bottomEdge) dy = Math.min(28, 4 + ((pos.y - bottomEdge) / 120) * 24);
        if (dy) window.scrollBy(0, dy);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', endDrag);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    dragCleanupRef.current = () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', endDrag);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      document.body.style.userSelect = prevSelect;
      document.body.style.cursor = prevCursor;
    };
    moveBadge();
    refreshOver();
  };
  useEffect(() => () => dragCleanupRef.current?.(), []);

  // ===== SỐ VB =====
  const numPartDupFlags = useMemo(() => computeNumPartDuplicateFlags(items), [items]);
  const numPartReverseFlags = useMemo(() => computeNumPartReverseFlags(items), [items]);

  // ===== TỜ SỐ =====
  const pageDupFlags = useMemo(() => computePageNumberDuplicateFlags(items), [items]);
  const pageReverseFlags = useMemo(() => computePageNumberReverseFlags(items), [items]);
  const tplMismatch = useMemo(() => computeTplMismatchFlags(items), [items]);
  const pageGapFlags = useMemo(() => computePageNumberGapFlags(items), [items]);

  // ===== NGÀY =====
  const dateOrderFlags = useMemo(() => computeDateOrderFlags(items), [items]);

  const NUM_PART_DUP_LABEL: Record<NumPartDupLevel, string> = {
    'dup-strong': 'Trùng số + trùng ký hiệu',
    'dup-soft': 'Trùng số + khác ký hiệu',
  };
  const NUM_PART_REVERSE_LABEL: Record<NumPartReverseLevel, string> = {
    'reverse-strong': 'Ngược số + trùng ký hiệu',
    'reverse-soft': 'Ngược số + khác ký hiệu',
  };
  const NUM_PART_STYLE: Record<
    NumPartDupLevel | NumPartReverseLevel,
    { text: string; rowBg: string; icon: string }
  > = {
    'dup-strong': { text: 'text-rose-600', rowBg: 'bg-rose-50/50', icon: 'text-rose-600' },
    'reverse-strong': { text: 'text-orange-600', rowBg: 'bg-orange-50/50', icon: 'text-orange-600' },
    'dup-soft': { text: 'text-amber-600', rowBg: 'bg-amber-50/50', icon: 'text-amber-600' },
    'reverse-soft': { text: 'text-yellow-600', rowBg: 'bg-yellow-50/50', icon: 'text-yellow-600' },
  };

  const PAGE_DUP_LABEL: Record<PageNumDupLevel, string> = {
    'page-dup': 'Trùng tờ số',
  };
  const PAGE_REVERSE_LABEL: Record<PageNumReverseLevel, string> = {
    'page-reverse': 'Ngược tờ số',
  };
  const PAGE_STYLE: Record<
    PageNumDupLevel | PageNumReverseLevel,
    { text: string; icon: string; rowBg: string }
  > = {
    'page-dup': { text: 'text-rose-700', icon: 'text-rose-600', rowBg: 'bg-rose-50/50' },
    'page-reverse': { text: 'text-orange-700', icon: 'text-orange-600', rowBg: 'bg-orange-50/50' },
  };

  const filteredItems = useMemo(() => {
    return items
      .map((item, idx) => ({ ...item, originalIndex: idx }))
      .filter((item) => {
        if (!searchTerm.trim()) return true;
        const q = searchTerm.toLowerCase().trim();

        if (searchInDate) return matchDateQuery(item.date, searchTerm);

        return searchInSoVB
          ? item.num_part.toLowerCase().includes(q)
          : item.name_part.toLowerCase().includes(q);
      });
  }, [items, searchTerm, searchInSoVB, searchInDate]);

  return (
    <div className="rounded-xl overflow-clip mb-8 bg-white shadow-sm border border-slate-200">
      {dragMulti > 1 && (
        <div
          ref={dragBadgeRef}
          className="fixed z-[200] pointer-events-none rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-bold text-white shadow-lg"
          style={{ left: (dragPosRef.current?.x ?? 0) + 14, top: (dragPosRef.current?.y ?? 0) + 14 }}
        >
          ⇅ {dragMulti} dòng
        </div>
      )}
      <div>
      {/* Thanh công cụ + thanh chọn dòng: dính trên cùng khi cuộn bảng */}
      <div className="sticky top-0 z-30 no-print shadow-md">
      {/* Toolbar */}
      <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <div
            className="group relative flex items-center rounded-lg transition-all bg-white border border-slate-300 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20"
          >
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 transition-colors text-slate-400 group-focus-within:text-indigo-600" />
            <input
              id="search-table-input"
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Nhập từ khoá cần tìm..."
              className="pl-8 pr-8 py-1.5 text-xs sm:text-sm rounded-lg w-56 sm:w-72 outline-none bg-transparent text-slate-800"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 p-0.5 rounded transition-colors text-slate-400 hover:bg-slate-100"
                title="Xóa tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {editedGroups && editedGroups.length > 0 && (
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 no-print">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-300" />Vừa sửa (đậm = gần nhất)</span>
              <button
                type="button"
                onClick={onClearTouched}
                className="px-1.5 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-600"
                title="Bỏ toàn bộ đánh dấu dòng vừa sửa"
              >
                Xoá đánh dấu
              </button>
            </div>
          )}

          {!MINI && (<>
          <label
            className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer select-none"
          >
            <input
              type="checkbox"
              checked={searchInSoVB}
              onChange={(e) => {
                setSearchInSoVB(e.target.checked);
                if (e.target.checked) setSearchInDate(false);
              }}
              className="cursor-pointer"
            />
            <span>Tìm theo Số VB</span>
          </label>

          <label
            className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer select-none"
          >
            <input
              type="checkbox"
              checked={searchInDate}
              onChange={(e) => {
                setSearchInDate(e.target.checked);
                if (e.target.checked) setSearchInSoVB(false);
              }}
              className="cursor-pointer"
            />
            <span>Tìm theo Ngày</span>
          </label>
          </>)}

          {!MINI && onToggleAutoPages && (
            <label
              className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 cursor-pointer select-none"
              title="Bật: mọi thay đổi (xóa, thêm, chèn, đổi chỗ, sửa số tờ của dòng) đều tự đánh lại số tờ cả bảng cho liên tục. Mỗi dòng giữ nguyên số tờ của nó; tờ đầu của dòng đầu tiên là mốc. Tắt: số tờ giữ nguyên như bạn nhập."
            >
              <input
                type="checkbox"
                checked={!!autoPages}
                onChange={(e) => onToggleAutoPages(e.target.checked)}
                className="cursor-pointer"
              />
              <span>Tự động đánh lại số tờ</span>
            </label>
          )}
          {!MINI && onToggleKeepPages && (
            <label
              className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 cursor-pointer select-none"
              title="Bật: khi đổi chỗ dòng (nút ▲▼ hoặc kéo thả), Tờ số ở lại đúng vị trí, chỉ nội dung dòng di chuyển. Ví dụ 484 (tờ 78-80) đứng trước 483 (tờ 81-82), đảo lại thành 483: 78-80, 484: 81-82. Tắt: tờ số đi theo dòng."
            >
              <input
                type="checkbox"
                checked={!!keepPagesInPlace}
                onChange={(e) => onToggleKeepPages(e.target.checked)}
                className="cursor-pointer"
              />
              <span>Đổi chỗ dòng: giữ tờ số theo vị trí</span>
            </label>
          )}
        </div>

        <div className="flex items-center gap-2">
          {onOpenRenumber && (
            <button
              type="button"
              onClick={() => onOpenRenumber()}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors active:scale-95"
              title="Đánh lại số tờ liên tục (mỗi dòng giữ nguyên số tờ của nó), có thể kèm xếp lại theo số văn bản."
            >
              <span>Đánh lại số tờ</span>
            </button>
          )}
          {!MINI && onOpenBulkAssign && (
            <button
              type="button"
              onClick={() => onOpenBulkAssign()}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors active:scale-95"
              title="Gán hàng loạt Ngày/Số năm/Tác giả/Số VB/Loại VB vào nhiều dòng đang có."
            >
              <Wand2 className="w-3.5 h-3.5 text-indigo-600" />
              <span>Gán Hàng Loạt</span>
            </button>
          )}
        </div>
      </div>

      {/* Thanh thao tác khi có dòng được chọn */}
      {onSelectionChange && selCount > 0 && (
        <div className="no-print flex flex-wrap items-center gap-2 px-4 py-2 bg-indigo-50 border-y border-indigo-200 text-xs font-semibold text-indigo-900">
          <span className="font-bold" title="Mẹo: giữ Shift khi tick để chọn một khoảng liên tiếp • Esc để bỏ chọn">Đã chọn {selCount} dòng <span className="font-normal text-[10px] text-indigo-600">(Shift = chọn khoảng · Esc = bỏ chọn)</span></span>
          <button type="button" className="px-2 py-1 rounded border border-indigo-200 bg-white hover:bg-indigo-100"
            onClick={() => onSelectionChange(new Set([...(selectedIds || []), ...filteredItems.map((it) => it.id)]))}>
            Chọn tất cả đang hiển thị
          </button>
          <button type="button" className="px-2 py-1 rounded border border-indigo-200 bg-white hover:bg-indigo-100"
            onClick={() => {
              const next = new Set<string>();
              filteredItems.forEach((it) => { if (!selectedIds?.has(it.id)) next.add(it.id); });
              onSelectionChange(next);
            }}>
            Đảo chọn
          </button>
          <button type="button" className="px-2 py-1 rounded border border-indigo-200 bg-white hover:bg-indigo-100"
            onClick={() => onSelectionChange(new Set())}>
            Bỏ chọn
          </button>
          <span className="flex-1" />
          {onOpenBulkAssign && (
            <button type="button" onClick={() => onOpenBulkAssign()}
              className="px-2.5 py-1 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100">
              Gán hàng loạt cho dòng đã chọn
            </button>
          )}
          {onDeleteMany && (
            <button type="button" onClick={() => onDeleteMany([...(selectedIds || [])])}
              className="px-2.5 py-1 rounded border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100">
              Xóa {selCount} dòng đã chọn
            </button>
          )}
        </div>
      )}

      </div>

      {/* Header */}
      <div className="py-6 px-4 text-center border-b bg-white border-slate-200">
        <h2 className="font-doc text-xl sm:text-2xl font-bold uppercase tracking-wide text-slate-900">
          MỤC LỤC VĂN BẢN, TÀI LIỆU
        </h2>
        <div className="font-doc text-base sm:text-lg font-bold mt-1 space-y-0.5 text-slate-800">
          <p>
            Số, ký hiệu hồ sơ:{' '}
            <span className="underline decoration-dotted underline-offset-4 text-indigo-800">
              {dossier.hoso || '..........'}
            </span>
          </p>
          <p>
            Năm:{' '}
            <span className="underline decoration-dotted underline-offset-4 text-indigo-800">
              {dossier.year || '..........'}
            </span>
          </p>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse font-doc text-sm">
          <thead>
            <tr className="border-y font-bold text-[14px] bg-slate-100 text-slate-900 border-slate-300">
              {onSelectionChange && (
                <th className="border border-slate-300 px-1 py-3 w-8 text-center no-print">
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-indigo-600 cursor-pointer"
                    title="Chọn / bỏ chọn tất cả các dòng đang hiển thị"
                    checked={filteredItems.length > 0 && filteredItems.every((it) => selectedIds?.has(it.id))}
                    ref={(el) => {
                      if (el) el.indeterminate = selCount > 0 && !filteredItems.every((it) => selectedIds?.has(it.id));
                    }}
                    onChange={(e) => {
                      const next = new Set(selectedIds);
                      filteredItems.forEach((it) => (e.target.checked ? next.add(it.id) : next.delete(it.id)));
                      onSelectionChange(next);
                    }}
                  />
                </th>
              )}
              <th className="border border-slate-300 px-2 py-3 w-12 text-center">STT</th>
              <th className="border border-slate-300 px-3 py-3 w-36 text-center">
                Số, Ký hiệu<br />văn bản
              </th>
              <th className="border border-slate-300 px-3 py-3 w-32 text-center">
                Ngày tháng<br />năm văn bản
              </th>
              <th className="border border-slate-300 px-4 py-3 text-center">
                Tên loại và trích yếu nội dung văn bản
              </th>
              <th className="border border-slate-300 px-3 py-3 w-40 text-center">
                Tác giả<br />văn bản
              </th>
              <th className="border border-slate-300 px-2 py-3 w-20 text-center">
                Tờ<br />số
              </th>
              <th className="border border-slate-300 px-2 py-3 w-20 text-center">
                Ghi<br />chú
              </th>
              <th className="border border-slate-300 px-2 py-3 w-28 text-center no-print bg-indigo-50 text-indigo-900">
                Thao tác
              </th>
            </tr>

            <tr className="border-b font-bold text-[13px] text-center bg-slate-50 text-slate-700 border-slate-300">
              {onSelectionChange && <th className="border border-slate-300 py-1 no-print" />}
              <th className="border border-slate-300 py-1">1</th>
              <th className="border border-slate-300 py-1">2</th>
              <th className="border border-slate-300 py-1">3</th>
              <th className="border border-slate-300 py-1">4</th>
              <th className="border border-slate-300 py-1">5</th>
              <th className="border border-slate-300 py-1">6</th>
              <th className="border border-slate-300 py-1">7</th>
              <th className="border border-slate-300 py-1 no-print text-[11px] font-sans bg-indigo-50/60 text-indigo-800">
                Sửa / Thêm
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200">
            {filteredItems.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-slate-400 font-sans italic">
                  Chưa có văn bản hiển thị
                </td>
              </tr>
            ) : (
              filteredItems.map((item) => {
                const idx = item.originalIndex;
                const numDupLevel = numPartDupFlags[idx];
                const numReverseLevel = numPartReverseFlags[idx];
                const numSeverityOrder: (NumPartDupLevel | NumPartReverseLevel)[] = [
                  'dup-strong',
                  'reverse-strong',
                  'dup-soft',
                  'reverse-soft',
                ];
                const numTopLevel =
                  numSeverityOrder.find((lv) => lv === numDupLevel || lv === numReverseLevel) ?? null;
                const numRowStyle = numTopLevel ? NUM_PART_STYLE[numTopLevel] : null;

                const pageDupLevel = pageDupFlags[idx];
                const pageReverseLevel = pageReverseFlags[idx];
                const pageTopLevel: PageNumDupLevel | PageNumReverseLevel | null =
                  pageDupLevel || pageReverseLevel;
                const pageStyle = pageTopLevel ? PAGE_STYLE[pageTopLevel] : null;

                const tplDiff = tplMismatch.flags[idx];
                const hasGapAbove = pageGapFlags[idx]; // lỗ hổng ở ranh giới (idx-1, idx)
                const dateBackLevel: DateOrderLevel | null = dateOrderFlags[idx];

                const fullTitle = formatCombinedTitle(item.tpl_part, item.fix_part, item.name_part);
                const fullCode = formatFullDocCode(item.num_part, item.suffix_part);
                const pageText = formatPageDisplay(item.p_s, item.p_e);
                const dateErr = validateDateString(item.date);

                // ✅ Cảnh báo LỖ HỔNG TỜ SỐ: vẽ vạch đứt màu amber ở ranh giới
                // giữa dòng trên và dòng này. Viền trên của dòng này sẽ là dashed amber.
                const gapTopBorderClass = hasGapAbove ? 'border-t-2 border-t-amber-400 border-dashed' : '';
                const rank = editRank[item.id];
                const touchClass =
                  (rank !== undefined ? 'row-touched-edited' + (rank === 0 ? ' row-touched-last' : '') : '') +
                  (selectedIds?.has(item.id) ? ' row-selected' : '');
                const touchStyle = rank !== undefined ? ({ '--hl': FADE[rank] ?? 0.1 } as React.CSSProperties) : undefined;

                return (
                  <tr
                    key={item.id}
                    data-row-idx={idx}
                    onDoubleClick={() => onOpenEditModal(item, idx)}
                    data-row-id={item.id}
                    style={touchStyle}
                    className={`transition-colors text-[14px] leading-relaxed ${gapTopBorderClass} ${touchClass} hover:bg-indigo-50/80 ${
                      numRowStyle ? numRowStyle.rowBg : ''
                    } ${pageStyle ? pageStyle.rowBg : ''} ${tplDiff && !numRowStyle && !pageStyle ? 'bg-fuchsia-50/60' : ''} ${
                      dragOverIndex === idx && dragFromIdx !== null && dragFromIdx !== idx && !(dragMulti > 1 && selectedIds?.has(item.id)) ? 'drag-target-row' : ''
                    } ${dragFromIdx === idx || (dragMulti > 1 && selectedIds?.has(item.id)) ? 'opacity-50' : ''
                    }`}
                  >
                    {onSelectionChange && (
                      <td className="border border-slate-300 px-1 py-2.5 text-center no-print">
                        <input
                          type="checkbox"
                          className="w-4 h-4 accent-indigo-600 cursor-pointer"
                          checked={!!selectedIds?.has(item.id)}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            const next = new Set(selectedIds);
                            const pos = filteredItems.findIndex((it) => it.id === item.id);
                            const shift = (e.nativeEvent as MouseEvent).shiftKey;
                            if (shift && lastClickedRef.current !== null && lastClickedRef.current < filteredItems.length) {
                              const [a, b] = [lastClickedRef.current, pos].sort((x, y) => x - y);
                              for (let k = a; k <= b; k++) {
                                if (checked) next.add(filteredItems[k].id); else next.delete(filteredItems[k].id);
                              }
                            } else if (checked) next.add(item.id);
                            else next.delete(item.id);
                            lastClickedRef.current = pos;
                            onSelectionChange(next);
                          }}
                        />
                      </td>
                    )}
                    <td className="border border-slate-300 px-2 py-2.5 text-center font-bold text-slate-800">
                      {idx + 1}
                    </td>

                    <td className="border border-slate-300 px-2 py-2.5 text-center font-semibold text-slate-900">
                      <div className="flex flex-col items-center">
                        <span className={numRowStyle ? `${numRowStyle.text} font-bold` : ''}>
                          {fullCode}
                        </span>
                        {numDupLevel && (
                          <span
                            className={`text-[10px] font-sans font-normal flex items-center gap-0.5 no-print ${NUM_PART_STYLE[numDupLevel].text}`}
                          >
                            <AlertTriangle className={`w-2.5 h-2.5 ${NUM_PART_STYLE[numDupLevel].icon}`} />{' '}
                            {NUM_PART_DUP_LABEL[numDupLevel]}
                          </span>
                        )}
                        {numReverseLevel && (
                          <span
                            className={`text-[10px] font-sans font-normal flex items-center gap-0.5 no-print ${NUM_PART_STYLE[numReverseLevel].text}`}
                          >
                            <AlertTriangle className={`w-2.5 h-2.5 ${NUM_PART_STYLE[numReverseLevel].icon}`} />{' '}
                            {NUM_PART_REVERSE_LABEL[numReverseLevel]}
                          </span>
                        )}
                        {tplDiff && (
                          <span
                            className="text-[11px] font-sans font-bold text-center leading-tight no-print text-fuchsia-700"
                            title={`Hồ sơ này chủ yếu là "${tplMismatch.majorityLabel}", dòng này là "${item.tpl_part || '(không có loại)'}"`}
                          >
                            <AlertTriangle className="inline w-3 h-3 mr-0.5 -mt-0.5 text-fuchsia-700" />
                            Khác thể loại
                            <br />
                            <span className="font-semibold">(đa số: {tplMismatch.majorityLabel})</span>
                          </span>
                        )}
                      </div>
                    </td>

                    <td
                      className={`border border-slate-300 px-2 py-2.5 text-center whitespace-nowrap ${
                        dateBackLevel ? 'bg-yellow-100/70' : ''
                      }`}
                    >
                      <div className="flex flex-col items-center">
                        <span className={dateErr ? 'text-rose-600 font-bold' : 'text-slate-800'}>
                          {item.date}
                        </span>
                        {item.date_end && (
                          <span className={`${validateDateString(item.date_end) ? 'text-rose-600 font-bold' : 'text-slate-800'}`} title="Ngày kết thúc">
                            {item.date_end}
                          </span>
                        )}
                        {dateErr && (
                          <span
                            className="text-[10px] text-rose-600 font-sans font-normal flex items-center gap-0.5 no-print"
                            title={dateErr}
                          >
                            <AlertTriangle className="w-2.5 h-2.5" /> Sai ngày
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="border border-slate-300 px-3 py-2.5 text-left text-slate-900">
                      <div className="max-w-2xl leading-normal whitespace-pre-line">
                        {fullTitle}
                      </div>
                    </td>

                    <td className="border border-slate-300 px-2 py-2.5 text-center text-slate-800">
                      <div className="whitespace-pre-line">{item.author}</div>
                    </td>

                    <td className="border border-slate-300 px-2 py-2.5 text-center font-semibold text-slate-900">
                      <div className="flex flex-col items-center">
                        <span
                          className={
                            pageStyle
                              ? `${pageStyle.text} font-bold`
                              : !pageText
                              ? 'text-slate-400 font-bold'
                              : ''
                          }
                        >
                          {pageText || '—'}
                        </span>
                        {!pageText && (
                          <span className="text-[10px] text-slate-400 font-sans font-normal no-print">
                            (chưa có tờ số)
                          </span>
                        )}
                        {pageDupLevel && (
                          <span
                            className={`text-[10px] font-sans font-normal flex items-center gap-0.5 no-print ${PAGE_STYLE[pageDupLevel].text}`}
                          >
                            <AlertTriangle className={`w-2.5 h-2.5 ${PAGE_STYLE[pageDupLevel].icon}`} />{' '}
                            {PAGE_DUP_LABEL[pageDupLevel]}
                          </span>
                        )}
                        {pageReverseLevel && (
                          <span
                            className={`text-[10px] font-sans font-normal flex items-center gap-0.5 no-print ${PAGE_STYLE[pageReverseLevel].text}`}
                          >
                            <AlertTriangle className={`w-2.5 h-2.5 ${PAGE_STYLE[pageReverseLevel].icon}`} />{' '}
                            {PAGE_REVERSE_LABEL[pageReverseLevel]}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="border border-slate-300 px-2 py-2.5 text-center text-slate-600 text-xs">
                      {item.note || ''}
                    </td>

                    <td className="border border-slate-300 px-1.5 py-2 text-center no-print bg-slate-50/50">
                      <div className="flex items-center justify-center gap-1 font-sans">
                        {onReorderRows && (
                          <span
                            onPointerDown={handleGripPointerDown(idx)}
                            style={{ touchAction: 'none' }}
                            className="p-1 rounded text-slate-400 hover:text-slate-600 cursor-grab active:cursor-grabbing"
                            title="Nắm giữ & kéo để đổi vị trí dòng (có thể lăn chuột / kéo sát mép để cuộn)"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                        )}

                        <button
                          onClick={() => onAddRowBelow(idx)}
                          className="p-1 rounded text-emerald-600 hover:bg-emerald-100 transition-colors"
                          title="Thêm dòng mới bên dưới"
                        >
                          <Plus className="w-4 h-4" />
                        </button>

                        {!MINI && onDuplicateRow && (
                          <button
                            onClick={() => onDuplicateRow(idx)}
                            className="p-1 rounded text-indigo-600 hover:bg-indigo-100 transition-colors"
                            title="Nhân đôi dòng"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          onClick={() => onOpenEditModal(item, idx)}
                          className="p-1 rounded text-blue-600 hover:bg-blue-100 transition-colors"
                          title="Chỉnh sửa dòng"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => onMoveRow(idx, 'up')}
                          disabled={idx === 0}
                          className="p-1 rounded text-slate-600 hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                          title="Chuyển dòng lên trên"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => onMoveRow(idx, 'down')}
                          disabled={idx === items.length - 1}
                          className="p-1 rounded text-slate-600 hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                          title="Chuyển dòng xuống dưới"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => onDeleteItem(idx)}
                          className="p-1 rounded text-rose-600 hover:bg-rose-100 transition-colors"
                          title="Xóa dòng"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      </div>
    </div>
  );
};