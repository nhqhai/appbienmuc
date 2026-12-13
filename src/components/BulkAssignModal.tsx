import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { X, Wand2, AlertTriangle, ListChecks, LayoutList } from 'lucide-react';
import { AppConfig, DocumentItem, SuffixItem } from '../types';
import { padZero, validatePartialDate } from '../utils/textFormatter';

// ✅ LĂN CHUỘT +/-1 (Shift/Ctrl=±10) cho ô Số năm.
function attachYearWheel(
  el: HTMLInputElement | null,
  onStep: (magnitude: number, dir: 1 | -1) => void,
) {
  if (!el) return undefined;
  const onWheel = (e: WheelEvent) => {
    if (e.deltaY === 0) return;
    e.preventDefault();
    e.stopPropagation();
    const magnitude = (e.shiftKey || e.ctrlKey) ? 10 : 1;
    onStep(magnitude, e.deltaY < 0 ? 1 : -1);
  };
  el.addEventListener('wheel', onWheel, { passive: false });
  return () => el.removeEventListener('wheel', onWheel);
}

export interface BulkAssignPayload {
  indexes: number[];
  /** 'all' = gán toàn bộ danh sách; 'range' = gán chọn lọc (theo khoảng dòng / loại trừ). */
  scope?: ScopeMode;
  date?: { day: string; month: string };
  year?: string;
  author?: string;
  tplAndSuffix?: { tpl: string; suffix: string };
  /** Số VB mới theo từng dòng (chỉ số dòng 0-based → số mới). Không ràng buộc thứ tự / trùng — văn bản như công văn vẫn nhảy cóc. */
  numByIndex?: Record<number, string>;
}

interface BulkAssignModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: DocumentItem[];
  config: AppConfig;
  currentYear: string;
  currentAuthor: string;
  currentTpl: string;
  currentSuffix: string;
  currentDay: string;
  currentMonth: string;
  onRequestApply: (payload: BulkAssignPayload, summaryText: string) => void;
  /** Chỉ số (0-based) các dòng đang được tick chọn ở bảng review */
  selectedIndexes?: number[];
}

type ScopeMode = 'all' | 'range' | 'selected';
type ValueMode = 'current' | 'manual';
type NumMode = 'start' | 'shift' | 'same';

function parseExcludeList(raw: string): Set<number> {
  const out = new Set<number>();
  raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((token) => {
      const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
      if (rangeMatch) {
        const a = parseInt(rangeMatch[1], 10);
        const b = parseInt(rangeMatch[2], 10);
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        for (let i = lo; i <= hi; i++) out.add(i);
      } else if (/^\d+$/.test(token)) {
        out.add(parseInt(token, 10));
      }
    });
  return out;
}

export const BulkAssignModal: React.FC<BulkAssignModalProps> = ({
  isOpen,
  onClose,
  items,
  config,
  currentYear,
  currentAuthor,
  currentTpl,
  currentSuffix,
  currentDay,
  currentMonth,
  onRequestApply,
  selectedIndexes,
}) => {
  const totalRows = items.length;

  const selectedList = useMemo(
    () => (selectedIndexes || []).filter((i) => i >= 0 && i < items.length).sort((a, b) => a - b),
    [selectedIndexes, items.length]
  );
  const [scopeMode, setScopeMode] = useState<ScopeMode>(selectedList.length > 0 ? 'selected' : 'all');
  const [rangeFrom, setRangeFrom] = useState('1');
  const [rangeTo, setRangeTo] = useState(String(totalRows || 1));
  const [excludeRaw, setExcludeRaw] = useState('');

  const [applyDate, setApplyDate] = useState(false);
  const [dateMode, setDateMode] = useState<ValueMode>('current');
  const [manualDay, setManualDay] = useState('');
  const [manualMonth, setManualMonth] = useState('');

  const [applyYear, setApplyYear] = useState(false);
  const [yearMode, setYearMode] = useState<ValueMode>('current');
  const [manualYear, setManualYear] = useState('');

  const [applyAuthor, setApplyAuthor] = useState(false);
  const [authorMode, setAuthorMode] = useState<ValueMode>('current');
  const [manualAuthor, setManualAuthor] = useState('');

  const [applyTpl, setApplyTpl] = useState(false);
  const [tplMode, setTplMode] = useState<ValueMode>('current');
  const [manualTpl, setManualTpl] = useState(config.templates[0] || '');
  const [manualSuffix, setManualSuffix] = useState('');

  // Số văn bản (num_part): đánh lại liên tục từ 1 số / dịch ±k / gán cùng 1 số. KHÔNG bắt buộc tăng dần hay không trùng.
  const [applyNum, setApplyNum] = useState(false);
  const [numMode, setNumMode] = useState<NumMode>('start');
  const [numStart, setNumStart] = useState('');
  const [numStep, setNumStep] = useState('1');
  const [numShift, setNumShift] = useState('-1');
  const [numSame, setNumSame] = useState('');

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // ✅ LĂN CHUỘT +/-1 (Shift/Ctrl=±10) cho ô nhập năm thủ công.
  const manualYearRef = useRef<HTMLInputElement>(null);
  const manualYearLiveRef = useRef(manualYear);
  useEffect(() => { manualYearLiveRef.current = manualYear; }, [manualYear]);
  const stepManualYear = useCallback((magnitude: number, dir: 1 | -1) => {
    const trimmed = manualYearLiveRef.current.trim();
    const curYear = trimmed ? parseInt(trimmed, 10) : new Date().getFullYear();
    const base = isNaN(curYear) ? new Date().getFullYear() : curYear;
    const next = base + dir * magnitude;
    if (next < 1) return;
    setManualYear(String(next));
  }, []);
  useEffect(() => {
    if (!isOpen) return;
    return attachYearWheel(manualYearRef.current, stepManualYear);
  }, [isOpen, stepManualYear]);

  if (!isOpen) return null;

  const manualAvailableSuffixes: SuffixItem[] = config.suffixItems.filter(
    (s) => s.templateRef === manualTpl
  );

  const handleManualTplChange = (val: string) => {
    setManualTpl(val);
    const matching = config.suffixItems.filter((s) => s.templateRef === val);
    setManualSuffix(matching[0]?.code || '');
  };

  const targetIndexes: number[] = useMemo(() => {
    if (totalRows === 0) return [];
    if (scopeMode === 'all') {
      return items.map((_, idx) => idx);
    }
    if (scopeMode === 'selected') return selectedList;
    const from = parseInt(rangeFrom, 10);
    const to = parseInt(rangeTo, 10);
    if (!from || !to || from > to) return [];
    const excluded = parseExcludeList(excludeRaw);
    const result: number[] = [];
    for (let stt = from; stt <= to; stt++) {
      if (excluded.has(stt)) continue;
      if (stt >= 1 && stt <= totalRows) result.push(stt - 1);
    }
    return result;
  }, [scopeMode, rangeFrom, rangeTo, excludeRaw, items, totalRows, selectedList]);

  const anyFieldSelected = applyDate || applyYear || applyAuthor || applyTpl || applyNum;

  /** Tính số VB mới cho từng dòng đích. Trả về lỗi nếu nhập chưa hợp lệ. */
  const computeNum = (): { map: Record<number, string>; skipped: number; error?: string } => {
    const map: Record<number, string> = {};
    let skipped = 0;
    if (numMode === 'start') {
      const st = numStart.trim();
      if (!/^\d+$/.test(st)) return { map, skipped, error: 'Số bắt đầu phải là số (vd 12).' };
      const step = parseInt(numStep, 10);
      if (!step || step < 1) return { map, skipped, error: 'Bước tăng phải là số nguyên ≥ 1.' };
      const width = Math.max(2, st.length);
      let n = parseInt(st, 10);
      for (const idx of targetIndexes) { map[idx] = padZero(n, width); n += step; }
    } else if (numMode === 'shift') {
      const k = parseInt(numShift, 10);
      if (!k || isNaN(k)) return { map, skipped, error: 'Nhập số cần cộng/trừ (vd -1 hoặc 2).' };
      for (const idx of targetIndexes) {
        const cur = String(items[idx]?.num_part ?? '').trim();
        const m = cur.match(/^(\D*)(\d+)(\D*)$/);
        if (!m) { skipped++; continue; }
        const v = parseInt(m[2], 10) + k;
        if (v < 1) return { map, skipped, error: `STT ${idx + 1}: số ${cur} ${k > 0 ? '+' : ''}${k} sẽ nhỏ hơn 1.` };
        map[idx] = m[1] + padZero(v, m[2].length) + m[3];
      }
    } else {
      const v = numSame.trim();
      if (!v) return { map, skipped, error: 'Nhập số văn bản cần gán.' };
      for (const idx of targetIndexes) map[idx] = padZero(v, 2);
    }
    return { map, skipped };
  };

  const handleSubmit = () => {
    if (!anyFieldSelected) {
      setErrorMessage('Chọn ít nhất 1 thông tin cần gán!');
      setTimeout(() => setErrorMessage(null), 3000);
      return;
    }
    if (targetIndexes.length === 0) {
      setErrorMessage('Không có dòng nào khớp với phạm vi STT đã nhập!');
      setTimeout(() => setErrorMessage(null), 3000);
      return;
    }
    if (applyTpl && tplMode === 'manual' && (!manualTpl || !manualSuffix)) {
      setErrorMessage('Vui lòng chọn đủ Loại VB và Ký hiệu VB để gán!');
      setTimeout(() => setErrorMessage(null), 3000);
      return;
    }

    const payload: BulkAssignPayload = { indexes: targetIndexes, scope: scopeMode };
    const summaryParts: string[] = [];

    if (applyNum) {
      const r = computeNum();
      if (r.error) {
        setErrorMessage(r.error);
        setTimeout(() => setErrorMessage(null), 5000);
        return;
      }
      const changed = targetIndexes.filter((i) => r.map[i] !== undefined && r.map[i] !== String(items[i]?.num_part ?? '').trim());
      if (changed.length === 0) {
        setErrorMessage('Số VB sau khi gán không đổi so với hiện tại — không có gì để gán.');
        setTimeout(() => setErrorMessage(null), 5000);
        return;
      }
      payload.numByIndex = r.map;
      const sample = changed.slice(0, 4).map((i) => `STT ${i + 1}: ${items[i].num_part || '(trống)'} → ${r.map[i]}`).join('; ');
      summaryParts.push(`Số VB (${changed.length} dòng đổi${r.skipped ? `, ${r.skipped} dòng không có số nên bỏ qua` : ''}): ${sample}${changed.length > 4 ? '; …' : ''}`);
    }

    if (applyDate) {
      const day = dateMode === 'current' ? currentDay : manualDay;
      const month = dateMode === 'current' ? currentMonth : manualMonth;
      // Cho phép chỉ gán Tháng (bỏ trống Ngày). Không cho Ngày mà thiếu Tháng.
      const dayT = (day || '').trim();
      const monthT = (month || '').trim();
      if (!dayT && !monthT) {
        setErrorMessage('Hãy nhập ít nhất Tháng để gán.');
        setTimeout(() => setErrorMessage(null), 4000);
        return;
      }
      // Kiểm tra sơ bộ Ngày/Tháng (chưa xét Năm — Năm do từng dòng hoặc ô Số năm quyết định,
      // được kiểm tra theo TỪNG dòng ở bên dưới).
      const dateErr = validatePartialDate(dayT, monthT, '2000');
      if (dateErr) {
        setErrorMessage(dateErr);
        setTimeout(() => setErrorMessage(null), 4000);
        return;
      }
      payload.date = {
        day: dayT ? dayT.padStart(2, '0') : '',
        month: monthT.padStart(2, '0'),
      };
      summaryParts.push(
        payload.date.day
          ? `Ngày/Tháng → ${payload.date.day}/${payload.date.month}`
          : `Tháng → ${payload.date.month} (giữ nguyên ngày)`
      );
    }
    if (applyYear) {
      const year = yearMode === 'current' ? currentYear : manualYear;
      payload.year = year.trim();
      summaryParts.push(payload.year ? `Số năm → ${payload.year}` : 'Số năm → (để trống)');
    }

    // ✅ KIỂM TRA TỪNG DÒNG theo kết quả CUỐI CÙNG (giống cách App.tsx sẽ ghép):
    // Ngày (mới hoặc giữ cũ) + Tháng (mới hoặc giữ cũ) + Năm (mới hoặc giữ cũ).
    // Cho phép: trống hết / chỉ Năm / Tháng+Năm / đủ Ngày+Tháng+Năm → dòng nào ra kết quả
    // sai cấu trúc (vd có Tháng mà thiếu Năm, 31/02...) thì KHÔNG cho gán và báo STT.
    if (payload.date || payload.year !== undefined) {
      const badRows: string[] = [];
      for (const idx of targetIndexes) {
        const it = items[idx];
        const rowMonth = payload.date ? payload.date.month : String((it as any).month ?? '').trim();
        const rowDay = payload.date?.day ? payload.date.day : String((it as any).day ?? '').trim();
        const rowYear =
          payload.year !== undefined
            ? payload.year
            : (String(it.date ?? '').match(/(\d{4})\s*$/)?.[1] ?? '');
        const rowErr = validatePartialDate(rowDay, rowMonth, rowYear);
        if (rowErr) {
          const shownDate = [rowDay, rowMonth, rowYear].filter(Boolean).join('/') || '(trống)';
          badRows.push(`STT ${idx + 1} (${shownDate}): ${rowErr}`);
        }
      }
      if (badRows.length > 0) {
        const shown = badRows.slice(0, 3).join(' • ');
        const more = badRows.length > 3 ? ` … và ${badRows.length - 3} dòng khác` : '';
        setErrorMessage(`Không thể gán — sai cấu trúc ngày tháng: ${shown}${more}`);
        setTimeout(() => setErrorMessage(null), 8000);
        return;
      }
    }
    if (applyAuthor) {
      const author = authorMode === 'current' ? currentAuthor : manualAuthor;
      payload.author = author.split('\n').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean).join('\n');
      summaryParts.push(`Tác giả → "${payload.author}"`);
    }
    if (applyTpl) {
      const tpl = tplMode === 'current' ? currentTpl : manualTpl;
      const suffix = tplMode === 'current' ? currentSuffix : manualSuffix;
      payload.tplAndSuffix = { tpl, suffix };
      summaryParts.push(`Loại VB → "${tpl}" (${suffix})`);
    }

    const scopeText =
      scopeMode === 'all'
        ? `TẤT CẢ ${targetIndexes.length} dòng`
        : scopeMode === 'selected'
        ? `${targetIndexes.length} dòng ĐÃ CHỌN`
        : `${targetIndexes.length} dòng (STT ${rangeFrom}–${rangeTo}${
            excludeRaw.trim() ? `, trừ ${excludeRaw.trim()}` : ''
          })`;

    const summaryText = `Sắp gán các thay đổi sau vào ${scopeText}:\n• ${summaryParts.join('\n• ')}\n\nHành động này KHÔNG thể tự hoàn tác (trừ khi bạn sửa tay lại). Tiếp tục?`;

    onRequestApply(payload, summaryText);
  };

  return (
    <div className="fixed inset-0 z-50 bg-chrome-900/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden border-2 border-emerald-300/60">
        {/* Header */}
        <div className="p-4 bg-emerald-700 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/30 flex items-center justify-center shadow-inner">
              <Wand2 className="w-5 h-5 text-emerald-100" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">Gán Hàng Loạt</h3>
              <p className="text-xs text-emerald-100/90">
                Áp dụng cùng lúc 1 hoặc nhiều thông tin vào nhiều dòng hồ sơ đang có ({totalRows} dòng)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Phạm vi áp dụng */}
          <section>
            <label className="block text-xs font-bold text-slate-800 mb-2 flex items-center gap-1.5">
              <ListChecks className="w-3.5 h-3.5 text-emerald-700" />
              Phạm vi áp dụng
            </label>
            <div className="flex gap-2 mb-2.5">
              <button
                type="button"
                onClick={() => setScopeMode('all')}
                className={`flex-1 px-3 py-2 text-xs font-bold rounded-lg border transition-colors ${
                  scopeMode === 'all'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Toàn bộ danh sách ({totalRows} dòng)
              </button>
              <button
                type="button"
                onClick={() => setScopeMode('range')}
                className={`flex-1 px-3 py-2 text-xs font-bold rounded-lg border transition-colors ${
                  scopeMode === 'range'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Theo STT chỉ định
              </button>
              {selectedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setScopeMode('selected')}
                  className={`flex-1 px-3 py-2 text-xs font-bold rounded-lg border transition-colors ${
                    scopeMode === 'selected'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Dòng đã chọn ({selectedList.length})
                </button>
              )}
            </div>

            {scopeMode === 'range' && (
              <div className="grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Từ STT</label>
                  <input
                    type="text"
                    value={rangeFrom}
                    onChange={(e) => setRangeFrom(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-2 py-1.5 text-sm text-center font-bold bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Đến STT</label>
                  <input
                    type="text"
                    value={rangeTo}
                    onChange={(e) => setRangeTo(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-2 py-1.5 text-sm text-center font-bold bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Trừ các STT (vd: 5,12-15)
                  </label>
                  <input
                    type="text"
                    value={excludeRaw}
                    onChange={(e) => setExcludeRaw(e.target.value)}
                    placeholder="Để trống nếu không có"
                    className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <p className="col-span-3 text-[10px] text-slate-500 leading-tight">
                  Sẽ áp dụng cho <b>{targetIndexes.length}</b> dòng khớp phạm vi trên.
                </p>
              </div>
            )}
          </section>

          {/* Ngày tháng */}
          <section className="border border-slate-200 rounded-lg p-3">
            <label className="flex items-center gap-2 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={applyDate}
                onChange={(e) => setApplyDate(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span className="text-xs font-bold text-slate-800">Ngày tháng văn bản</span>
            </label>
            {applyDate && (
              <div className="pl-6 space-y-2">
                <div className="flex gap-3 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={dateMode === 'current'}
                      onChange={() => setDateMode('current')}
                      className="accent-emerald-600"
                    />
                    Lấy theo ô Ngày/Tháng hiện tại ({currentDay || '--'}/{currentMonth || '--'})
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={dateMode === 'manual'}
                      onChange={() => setDateMode('manual')}
                      className="accent-emerald-600"
                    />
                    Nhập ngày khác
                  </label>
                </div>
                {dateMode === 'manual' && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Ngày (bỏ trống = giữ nguyên)"
                      value={manualDay}
                      onChange={(e) => setManualDay(e.target.value.replace(/\D/g, '').slice(0, 2))}
                      className="w-44 px-2 py-1.5 text-sm text-center font-bold bg-white border border-slate-300 rounded-md"
                    />
                    <input
                      type="text"
                      placeholder="Tháng (mm)"
                      value={manualMonth}
                      onChange={(e) => setManualMonth(e.target.value.replace(/\D/g, '').slice(0, 2))}
                      className="w-44 px-2 py-1.5 text-sm text-center font-bold bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Số năm */}
          <section className="border border-slate-200 rounded-lg p-3">
            <label className="flex items-center gap-2 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={applyYear}
                onChange={(e) => setApplyYear(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span className="text-xs font-bold text-slate-800">Số năm</span>
            </label>
            {applyYear && (
              <div className="pl-6 space-y-2">
                <div className="flex gap-3 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={yearMode === 'current'}
                      onChange={() => setYearMode('current')}
                      className="accent-emerald-600"
                    />
                    Lấy theo Số năm hiện tại ({currentYear || '--'})
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={yearMode === 'manual'}
                      onChange={() => setYearMode('manual')}
                      className="accent-emerald-600"
                    />
                    Nhập năm khác
                  </label>
                </div>
                {yearMode === 'manual' && (
                  <input
                    ref={manualYearRef}
                    type="text"
                    placeholder="VD: 2026"
                    value={manualYear}
                    onChange={(e) => setManualYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    title="Lăn chuột để +/-1 năm (giữ Shift/Ctrl để ±10)"
                    className="w-28 px-2 py-1.5 text-sm text-center font-bold bg-white border border-slate-300 rounded-md"
                  />
                )}
              </div>
            )}
          </section>

          {/* Tác giả */}
          <section className="border border-slate-200 rounded-lg p-3">
            <label className="flex items-center gap-2 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={applyAuthor}
                onChange={(e) => setApplyAuthor(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span className="text-xs font-bold text-slate-800">Tác giả văn bản</span>
            </label>
            {applyAuthor && (
              <div className="pl-6 space-y-2">
                <div className="flex gap-3 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={authorMode === 'current'}
                      onChange={() => setAuthorMode('current')}
                      className="accent-emerald-600"
                    />
                    Lấy theo Tác giả hiện tại ({(currentAuthor || '--').replace(/\n/g, ' · ')})
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={authorMode === 'manual'}
                      onChange={() => setAuthorMode('manual')}
                      className="accent-emerald-600"
                    />
                    Nhập tác giả khác
                  </label>
                </div>
                {authorMode === 'manual' && (
                  <input
                    type="text"
                    placeholder="Nhập tác giả văn bản..."
                    value={manualAuthor}
                    onChange={(e) => setManualAuthor(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                  />
                )}
              </div>
            )}
          </section>

          {/* Số văn bản */}
          <section className="border border-slate-200 rounded-lg p-3">
            <label className="flex items-center gap-2 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={applyNum}
                onChange={(e) => setApplyNum(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span className="text-xs font-bold text-slate-800">Số VB (số văn bản)</span>
              <span className="text-[10px] text-slate-500 font-normal">— không bắt buộc tăng dần hay không trùng</span>
            </label>
            {applyNum && (
              <div className="pl-6 space-y-2 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="radio" checked={numMode === 'start'} onChange={() => setNumMode('start')} className="accent-emerald-600" />
                  Đánh số liên tục từ số
                  <input
                    type="text" inputMode="numeric" value={numStart} placeholder="vd 12"
                    onChange={(e) => { setNumStart(e.target.value.replace(/\D/g, '')); setNumMode('start'); }}
                    className="w-16 px-2 py-1 border border-slate-300 rounded-md bg-white"
                  />
                  bước
                  <input
                    type="text" inputMode="numeric" value={numStep}
                    onChange={(e) => { setNumStep(e.target.value.replace(/\D/g, '')); setNumMode('start'); }}
                    className="w-10 px-2 py-1 border border-slate-300 rounded-md bg-white"
                  />
                  <span className="text-slate-500">(theo thứ tự các dòng đang chọn)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="radio" checked={numMode === 'shift'} onChange={() => setNumMode('shift')} className="accent-emerald-600" />
                  Cộng / trừ số hiện có của từng dòng
                  <input
                    type="text" value={numShift} placeholder="-1"
                    onChange={(e) => { setNumShift(e.target.value.replace(/[^\d-]/g, '')); setNumMode('shift'); }}
                    className="w-14 px-2 py-1 border border-slate-300 rounded-md bg-white"
                  />
                  <span className="text-slate-500">(vd -1: 15→14, 16→15; giữ chữ kèm theo như 12a)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="radio" checked={numMode === 'same'} onChange={() => setNumMode('same')} className="accent-emerald-600" />
                  Gán cùng một số cho các dòng
                  <input
                    type="text" value={numSame} placeholder="vd 25"
                    onChange={(e) => { setNumSame(e.target.value); setNumMode('same'); }}
                    className="w-20 px-2 py-1 border border-slate-300 rounded-md bg-white"
                  />
                </label>
                <p className="text-[10px] text-slate-500">
                  Ký hiệu VB (QĐ-UBND, CV-SLĐTBXH…) đổi ở mục Loại VB bên dưới. Hai mục dùng chung được.
                </p>
              </div>
            )}
          </section>

          {/* Loại VB + Ký hiệu VB */}
          <section className="border border-slate-200 rounded-lg p-3">
            <label className="flex items-center gap-2 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={applyTpl}
                onChange={(e) => setApplyTpl(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span className="text-xs font-bold text-slate-800">Loại VB (kèm Ký hiệu VB tương ứng)</span>
            </label>
            {applyTpl && (
              <div className="pl-6 space-y-2">
                <div className="flex gap-3 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={tplMode === 'current'}
                      onChange={() => setTplMode('current')}
                      className="accent-emerald-600"
                    />
                    Lấy theo UI hiện tại ({currentTpl || '--'} / {currentSuffix || '--'})
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={tplMode === 'manual'}
                      onChange={() => setTplMode('manual')}
                      className="accent-emerald-600"
                    />
                    Chọn Loại VB khác
                  </label>
                </div>
                {tplMode === 'manual' && (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={manualTpl}
                      onChange={(e) => handleManualTplChange(e.target.value)}
                      className="px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md cursor-pointer"
                    >
                      {config.templates.map((t, i) => (
                        <option key={i} value={t}>{t}</option>
                      ))}
                    </select>
                    <select
                      value={manualSuffix}
                      onChange={(e) => setManualSuffix(e.target.value)}
                      disabled={manualAvailableSuffixes.length === 0}
                      className="px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md cursor-pointer disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      {manualAvailableSuffixes.length === 0 ? (
                        <option value="">— Chưa có ký hiệu —</option>
                      ) : (
                        manualAvailableSuffixes.map((s, i) => (
                          <option key={i} value={s.code}>{s.code}</option>
                        ))
                      )}
                    </select>
                  </div>
                )}
              </div>
            )}
          </section>

          {errorMessage && (
            <p className="text-xs text-rose-600 font-medium flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> {errorMessage}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-500 flex items-center gap-1">
            <LayoutList className="w-3.5 h-3.5" />
            {targetIndexes.length} / {totalRows} dòng sẽ bị ảnh hưởng
          </span>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
            >
              Hủy
            </button>
            <button
              onClick={handleSubmit}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
            >
              <Wand2 className="w-3.5 h-3.5" />
              Gán Hàng Loạt
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};