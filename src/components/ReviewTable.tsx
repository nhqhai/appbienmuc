import React, { useState, useMemo, useRef } from 'react';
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
  onOpenEditModal: (item: DocumentItem, index: number) => void;
  onOpenBulkAssign?: () => void;
  onDuplicateRow?: (index: number) => void;
  onReorderRows?: (fromIndex: number, toIndex: number) => void;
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
  onOpenEditModal,
  onOpenBulkAssign,
  onDuplicateRow,
  onReorderRows,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [searchInSoVB, setSearchInSoVB] = useState(false);
  const [searchInDate, setSearchInDate] = useState(false);

  const dragIndexRef = useRef<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const handleDragStart = (idx: number) => (e: React.DragEvent) => {
    dragIndexRef.current = idx;
    e.dataTransfer.effectAllowed = 'move';
  };
  const handleDragOver = (idx: number) => (e: React.DragEvent) => {
    if (dragIndexRef.current === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== idx) setDragOverIndex(idx);
  };
  const handleDragEnd = () => {
    dragIndexRef.current = null;
    setDragOverIndex(null);
  };
  const handleDrop = (idx: number) => (e: React.DragEvent) => {
    e.preventDefault();
    const from = dragIndexRef.current;
    dragIndexRef.current = null;
    setDragOverIndex(null);
    if (from === null || from === idx || !onReorderRows) return;
    onReorderRows(from, idx);
  };

  // ===== SỐ VB =====
  const numPartDupFlags = useMemo(() => computeNumPartDuplicateFlags(items), [items]);
  const numPartReverseFlags = useMemo(() => computeNumPartReverseFlags(items), [items]);

  // ===== TỜ SỐ =====
  const pageDupFlags = useMemo(() => computePageNumberDuplicateFlags(items), [items]);
  const pageReverseFlags = useMemo(() => computePageNumberReverseFlags(items), [items]);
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
    <div className="rounded-xl overflow-hidden mb-8 bg-white shadow-sm border border-slate-200">
      <div>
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
        </div>

        <div className="flex items-center gap-2">
          {onOpenBulkAssign && (
            <button
              type="button"
              onClick={() => onOpenBulkAssign()}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors active:scale-95"
              title="Gán hàng loạt Ngày/Số năm/Tác giả/Loại VB vào nhiều dòng đang có."
            >
              <Wand2 className="w-3.5 h-3.5 text-indigo-600" />
              <span>Gán Hàng Loạt</span>
            </button>
          )}
        </div>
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
                <td colSpan={8} className="py-12 text-center text-slate-400 font-sans italic">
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

                const hasGapAbove = pageGapFlags[idx]; // lỗ hổng ở ranh giới (idx-1, idx)
                const dateBackLevel: DateOrderLevel | null = dateOrderFlags[idx];

                const fullTitle = formatCombinedTitle(item.tpl_part, item.fix_part, item.name_part);
                const fullCode = formatFullDocCode(item.num_part, item.suffix_part);
                const pageText = formatPageDisplay(item.p_s, item.p_e);
                const dateErr = validateDateString(item.date);

                // ✅ Cảnh báo LỖ HỔNG TỜ SỐ: vẽ vạch đứt màu amber ở ranh giới
                // giữa dòng trên và dòng này. Viền trên của dòng này sẽ là dashed amber.
                const gapTopBorderClass = hasGapAbove ? 'border-t-2 border-t-amber-400 border-dashed' : '';

                return (
                  <tr
                    key={item.id}
                    draggable={!!onReorderRows}
                    onDragStart={handleDragStart(idx)}
                    onDragOver={handleDragOver(idx)}
                    onDragEnd={handleDragEnd}
                    onDrop={handleDrop(idx)}
                    onDoubleClick={() => onOpenEditModal(item, idx)}
                    className={`transition-colors text-[14px] leading-relaxed ${gapTopBorderClass} hover:bg-indigo-50/80 ${
                      numRowStyle ? numRowStyle.rowBg : ''
                    } ${pageStyle ? pageStyle.rowBg : ''} ${
                      dragOverIndex === idx ? 'border-t-2 border-t-indigo-500' : ''
                    }`}
                  >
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
                      {item.author}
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
                            className="p-1 rounded text-slate-400 hover:text-slate-600 cursor-grab active:cursor-grabbing"
                            title="Kéo để sắp xếp lại vị trí dòng"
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

                        {onDuplicateRow && (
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