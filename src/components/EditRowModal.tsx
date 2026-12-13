import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { MINI } from '../miniMode';
import { X, Check, Edit3, Trash2, Mic } from 'lucide-react';
import { DocumentItem, AppConfig, SuffixItem } from '../types';
import { NumPadPopover, insertAtCursor } from './NumPadPopover';
import { QuickFixPopover } from './QuickFixPopover';
import {
  formatForTyping,
  compactDatesToSlash,
  padZero,
  validatePartialDate,
  composeDateString,
  maskDateInput,
  resolveEndDate,
  parseDateParts,
  parsePageToken,
  validatePageRange,
  extractLeadingNumber,
  getDaysInMonthOf,
  splitTitleByVv,
  findSuffixCodeInTemplate,
  tidySpaces,
} from '../utils/textFormatter';
import { selectAllIfKeyboardFocus, forceSelectAllOnFocus } from '../utils/inputFocus';
import { useInlineSuggestion } from '../utils/useInlineSuggestion';
import { useTextUndo } from '../utils/useTextUndo';
import { useLiveSpell, LiveSpellFn } from '../utils/useLiveSpell';
import { useDictSweep } from '../utils/useDictSweep';
import { useContinuousSpeechPref } from '../utils/useSpeechRecognition';
import { useSpeechEngine } from '../utils/useSpeechEngine';
import { useAiFix } from '../utils/useAiFix';
import { useLearnedPunct } from '../utils/useLearnedPunct';
import { closeOpenBrackets } from '../utils/punctLearn';
import { SpeechEngineBadge } from './SpeechEngineBadge';
import { SpeechListenFx } from './SpeechListenFx';
import { SpeechScrambleMirror } from './SpeechScrambleMirror';
import type { SpeechSegment } from '../utils/useSpeechField';
import { useSpeechField } from '../utils/useSpeechField';
import { SuffixHintBar, SuffixNotice } from './SuffixHintBar';
import { SuffixLearner } from '../utils/suffixLearner';

const parseYear = (text: string): number | undefined => {
  const n = Number(text.trim());
  return Number.isInteger(n) && n >= 1900 && n <= 2200 ? n : undefined;
};

// ============================================================
// ✅ LĂN CHUỘT ĐỂ +/-1 (Shift/Ctrl = ±10) — giống FastInputBar,
// dùng addEventListener {passive:false} để chặn scroll trang khi
// đang lăn chuột trên ô input, KHÔNG dùng onWheel JSX (bị passive).
// ============================================================
function attachNonPassiveWheel(
  el: HTMLInputElement | null,
  onStepUp: (magnitude: number) => void,
  onStepDown: (magnitude: number) => void,
  canStepDown: () => boolean,
) {
  if (!el) return undefined;
  const onWheel = (e: WheelEvent) => {
    if (e.deltaY === 0) return;
    e.preventDefault();
    e.stopPropagation();
    const magnitude = (e.shiftKey || e.ctrlKey) ? 10 : 1;
    if (e.deltaY < 0) {
      onStepUp(magnitude);
    } else if (canStepDown()) {
      onStepDown(magnitude);
    }
  };
  el.addEventListener('wheel', onWheel, { passive: false });
  return () => el.removeEventListener('wheel', onWheel);
}

// ✅ LĂN CHUỘT chọn nhanh cho <select> (Loại văn bản / Ký hiệu văn bản) —
// cùng cơ chế non-passive để khoá scroll trang khi lăn trên ô.
function attachSelectWheel(
  el: HTMLSelectElement | null,
  onStepUp: () => void,
  onStepDown: () => void,
) {
  if (!el) return undefined;
  const onWheel = (e: WheelEvent) => {
    if (e.deltaY === 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.deltaY < 0) {
      onStepUp();
    } else {
      onStepDown();
    }
  };
  el.addEventListener('wheel', onWheel, { passive: false });
  return () => el.removeEventListener('wheel', onWheel);
}

interface EditRowModalProps {
  item: DocumentItem | null;
  index: number | null;
  config: AppConfig;
  isOpen: boolean;
  onClose: () => void;
  onSave: (index: number, updated: Partial<DocumentItem>) => void;
  onDelete: (index: number) => void;
  defaultYear?: string;
  allItems?: DocumentItem[];
  /** Cập nhật config dùng chung (vd. lưu từ điển thêm nhanh) */
  onUpdateConfig?: (updates: Partial<AppConfig>) => void;
  /** Hiện thông báo (toast) — dùng cho nhập giọng nói */
  onShowToast?: (type: 'success' | 'error' | 'warning' | 'info', message: string, title?: string, durationMs?: number) => void;
  /** Bộ học ký hiệu: dùng để gợi ý ký hiệu khi sửa trích yếu / đổi Loại VB */
  suffixLearner?: SuffixLearner;
  /** Sửa chính tả ngay khi gõ (cùng bộ quét với ô nhập nhanh) */
  onSpellLive?: LiveSpellFn;
}

export const EditRowModal: React.FC<EditRowModalProps> = ({
  item,
  index,
  config,
  isOpen,
  onClose,
  onSave,
  onDelete,
  defaultYear = '',
  allItems = [],
  onUpdateConfig,
  onShowToast,
  suffixLearner,
  onSpellLive,
}) => {
  // ✅ Bảng số nhanh (numpad) — CHỈ còn ở ô Số văn bản, nên không cần theo
  // dõi field nào khác ngoài 'num'.
  const [focusedNumField, setFocusedNumField] = useState<'num' | null>(null);
  const [numPart, setNumPart] = useState('');
  const [suffixPart, setSuffixPart] = useState('');
  const [dayStr, setDayStr] = useState('');
  const [monthStr, setMonthStr] = useState('');
  const [yearStr, setYearStr] = useState('');
  const [endDateStr, setEndDateStr] = useState('');
  const [endDateError, setEndDateError] = useState('');
  const dayRef = useRef<HTMLInputElement>(null);
  const monthRef = useRef<HTMLInputElement>(null);
  const yearRef = useRef<HTMLInputElement>(null);
  const [tplPart, setTplPart] = useState('');
  const [fixPart, setFixPart] = useState('');
  const [namePart, setNamePart] = useState('');
  const liveSpellResetRef = useRef<() => void>(() => {});
  const [author, setAuthor] = useState('');
  const [authorDept, setAuthorDept] = useState('');
  const [ps, setPs] = useState('');
  const [pe, setPe] = useState('');
  const [note, setNote] = useState('');
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [dateError, setDateError] = useState('');
  const [pageError, setPageError] = useState('');

  const suffixManuallyEditedRef = useRef<boolean>(false);

  // ============================================================
  // ✅ GỢI Ý KÝ HIỆU TỪ BỘ HỌC — giống FastInputBar nhưng THẬN TRỌNG hơn:
  // `scannedName` khởi tạo = trích yếu lúc mở dòng, nên vừa mở KHÔNG dự đoán/không đè ký hiệu sẵn có.
  // Chỉ dự đoán khi rời ô trích yếu mà nội dung đã đổi, hoặc sau khi người dùng đổi Loại VB.
  // ============================================================
  const [scannedName, setScannedName] = useState('');
  const [suffixNotice, setSuffixNotice] = useState<SuffixNotice | null>(null);
  // true khi NGƯỜI DÙNG tự đổi Loại VB trong bảng này (khác với lúc vừa mở dòng).
  const tplChangedByUserRef = useRef<boolean>(false);
  // true khi ô "v/v" (fix_part) do CHƯƠNG TRÌNH tự đặt lúc tách Loại VB (không phải người dùng nhập).
  const autoFixRef = useRef<boolean>(false);

  // ============================================================
  // ✅ Gợi ý kiểu "viết thêm" (KHÔNG dropdown) cho ô "Nội dung trích yếu" —
  // lấy lịch sử từ các dòng đã có trong mục lục (name_part), dòng dùng
  // GẦN ĐÂY (cuối danh sách) được ưu tiên khớp trước.
  // ============================================================
  const nameHistoryForSuggestion = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (let i = allItems.length - 1; i >= 0; i--) {
      const t = (allItems[i].name_part || '').trim();
      if (!t) continue;
      const key = t.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(t);
      }
    }
    return list;
  }, [allItems]);

  const findNameSuggestionSuffix = useCallback(
    (typed: string) => {
      const q = typed.toLowerCase();
      const match = nameHistoryForSuggestion.find(
        (h) => h.toLowerCase().startsWith(q) && h.toLowerCase() !== q,
      );
      return match ? match.slice(typed.length) : undefined;
    },
    [nameHistoryForSuggestion],
  );

  const namePartSuggestion = useInlineSuggestion<HTMLTextAreaElement>({
    value: namePart,
    onChange: setNamePart,
    findSuggestionSuffix: findNameSuggestionSuffix,
  });
  const nameTextareaRef = namePartSuggestion.ref;

  // ✅ Ctrl+Z / Ctrl+Y cho ô Nội dung trích yếu (mọi tầng)
  // Dãy 8 số vừa gõ xong là ngày hợp lệ → dd/mm/yyyy ngay khi bấm cách
  useEffect(() => {
    const ta = nameTextareaRef.current;
    if (!isOpen || !ta || document.activeElement !== ta) return;
    const caret = ta.selectionStart;
    if (!caret || caret !== ta.selectionEnd) return;
    const dm = namePart.slice(0, caret).match(/^([\s\S]*?)(\S+)(\s+)$/);
    if (!dm) return;
    const conv = compactDatesToSlash(dm[2]);
    if (conv === dm[2]) return;
    const head = dm[1] + conv + dm[3];
    setNamePart(head + namePart.slice(caret));
    requestAnimationFrame(() => { const t = nameTextareaRef.current; if (t) t.selectionStart = t.selectionEnd = head.length; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namePart]);
  const nameUndo = useTextUndo(namePart, setNamePart, {
    onBeforeApply: namePartSuggestion.cancel,
  });

  const numRef = useRef<HTMLInputElement>(null);
  const psRef = useRef<HTMLInputElement>(null);
  const peRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (item) {
      // Dòng nhập từ Excel (bản cũ) có Loại VB nằm lẫn đầu trích yếu → tách ra để khôi phục
      // Loại VB + Ký hiệu, tránh bị lặp "Công văn v/v Công văn v/v ..." khi chọn lại Loại VB.
      let loadTpl = item.tpl_part || '';
      let loadName = item.name_part || '';
      let loadSuffix = item.suffix_part || '';
      let loadFix = item.fix_part || '';
      autoFixRef.current = false;
      if (!loadTpl.trim() && !loadFix.trim()) {
        const sp = splitTitleByVv(loadName, config.templates);
        if (sp) {
          loadTpl = sp.tpl;
          loadName = sp.rest;
          loadFix = sp.fix;
          autoFixRef.current = !!sp.fix;
          const code = findSuffixCodeInTemplate(loadSuffix, sp.tpl, config.suffixItems);
          if (code) loadSuffix = code;
          onShowToast?.('info', `Đã tách Loại VB "${sp.tpl}" khỏi trích yếu`, 'Khôi phục Loại VB');
        }
      }
      tplChangedByUserRef.current = false;
      setNumPart(item.num_part);
      setSuffixPart(loadSuffix);
      {
        // ✅ Ưu tiên các trường day/month riêng lẻ đã lưu sẵn trên item (đáng
        // tin cậy nhất); chỉ khi KHÔNG có mới suy ra từ chuỗi item.date —
        // hỗ trợ cả 2 dạng "dd/mm/yyyy" (đủ) và "mm/yyyy" (thiếu Ngày).
        if (item.day || item.month) {
          setDayStr(item.day ? padZero(item.day, 2) : '');
          setMonthStr(item.month ? padZero(item.month, 2) : '');
          const ym = (item.date || '').match(/(\d{4})/);
          setYearStr(ym ? ym[1] : '');
        } else {
          const parsed = parseDateParts(item.date || '');
          setDayStr(parsed.day);
          setMonthStr(parsed.month);
          setYearStr(parsed.year || '');
        }
      }
      setEndDateStr(item.date_end || '');
      setEndDateError('');
      setTplPart(loadTpl);
      setFixPart(loadFix);
      setNamePart(loadName);
      liveSpellResetRef.current();
      dictSweepRef.current.reset();
      nameUndo.reset(loadName);
      {
        const [a0, ...a1] = (item.author || '').split('\n');
        setAuthor(a0);
        setAuthorDept(a1.join(' ').trim());
      }
      setPs(item.p_s);
      setPe(item.p_e);
      setNote(item.note || '');
      setIsConfirmingDelete(false);
      setDateError('');
      setPageError('');
      suffixManuallyEditedRef.current = false;
      setScannedName(loadName.trim());
      setSuffixNotice(null);
    }
  }, [item]);

  useEffect(() => {
    const ta = nameTextareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(Math.max(ta.scrollHeight, 60), 240) + 'px';
  }, [namePart, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (suffixManuallyEditedRef.current) return;

    const matchingSuffixes = config.suffixItems.filter(
      (s) => s.templateRef === tplPart
    );

    // Loại VB không có ký hiệu nào: chỉ XOÁ ký hiệu khi người dùng chủ động đổi Loại VB.
    // Vừa mở dòng (vd dòng nhập từ Excel) thì GIỮ ký hiệu sẵn có (hiện là "ngoài danh mục").
    if (matchingSuffixes.length === 0) {
      if (tplChangedByUserRef.current) setSuffixPart('');
      return;
    }

    const isCurrentValid = matchingSuffixes.some((s) => s.code === suffixPart);
    if (isCurrentValid) return;

    // Ký hiệu hiện có không thuộc danh mục: vừa mở dòng thì giữ nguyên, không tự đè bằng mục đầu tiên.
    if (!tplChangedByUserRef.current && suffixPart.trim()) return;

    setSuffixPart(matchingSuffixes[0].code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tplPart, config.suffixItems, isOpen]);

  // ✅ Ngày ĐƯỢC PHÉP để trống (chỉ còn Tháng + Năm) — chỉ bắt buộc có
  // Tháng nếu ĐÃ nhập Ngày. Dùng chung 1 hàm validatePartialDate cho cả
  // báo lỗi khi gõ (live) lẫn khi bấm Lưu.
  const refreshDateError = (d: string, m: string, y: string) =>
    setDateError(validatePartialDate(d, m, y));

  const handleDayChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let v = e.target.value.replace(/\D/g, '').slice(0, 2);
    if (v.length === 1 && parseInt(v, 10) > 3) v = '0' + v;
    if (v.length === 2 && parseInt(v, 10) > 31) v = '31';
    setDayStr(v);
    refreshDateError(v, monthStr, yearStr);
    if (v.length === 2) {
      monthRef.current?.focus();
      monthRef.current?.select();
    }
  };
  const handleMonthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let v = e.target.value.replace(/\D/g, '').slice(0, 2);
    if (v.length === 1 && parseInt(v, 10) > 1) v = '0' + v;
    if (v.length === 2 && parseInt(v, 10) > 12) v = '12';
    setMonthStr(v);
    refreshDateError(dayStr, v, yearStr);
    if (v.length === 2) {
      yearRef.current?.focus();
      yearRef.current?.select();
    }
  };
  const handleYearChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value.replace(/\D/g, '').slice(0, 4);
    setYearStr(v);
    refreshDateError(dayStr, monthStr, v);
  };
  const backTo = (ref: React.RefObject<HTMLInputElement | null>, current: string) =>
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Backspace' && current === '') {
        ref.current?.focus();
      }
    };

  // ============================================================
  // ✅ LĂN CHUỘT +/-1 (Shift/Ctrl = ±10) cho Số VB / Ngày / Tháng /
  // Trang đầu / Trang cuối trong bảng chỉnh sửa — y hệt hành vi ở
  // thanh nhập liệu nhanh (FastInputBar).
  // Không thêm nút +/- riêng cho ô Trang đầu/Trang cuối ở đây.
  // ============================================================
  const numPartLiveRef = useRef(numPart);
  useEffect(() => { numPartLiveRef.current = numPart; }, [numPart]);
  const dayStrLiveRef = useRef(dayStr);
  useEffect(() => { dayStrLiveRef.current = dayStr; }, [dayStr]);
  const monthStrLiveRef = useRef(monthStr);
  useEffect(() => { monthStrLiveRef.current = monthStr; }, [monthStr]);
  const yearStrLiveRef = useRef(yearStr);
  useEffect(() => { yearStrLiveRef.current = yearStr; }, [yearStr]);
  const psLiveRef = useRef(ps);
  useEffect(() => { psLiveRef.current = ps; }, [ps]);
  const peLiveRef = useRef(pe);
  useEffect(() => { peLiveRef.current = pe; }, [pe]);

  const stepNumPart = React.useCallback((step: 1 | -1, magnitude: number = 1) => {
    setNumPart((prev) => {
      const trimmed = prev.trim();
      const curNum = trimmed ? extractLeadingNumber(trimmed) : 0;
      if (curNum === null) return prev;
      const next = curNum + step * magnitude;
      if (next < 1) return prev;
      const width = Math.max(2, trimmed.length || 2);
      return padZero(next, width);
    });
  }, []);

  const stepDayInModal = React.useCallback((step: 1 | -1) => {
    const trimmedDay = dayStrLiveRef.current.trim();
    const trimmedMonth = monthStrLiveRef.current.trim();
    let curDay = trimmedDay ? parseInt(trimmedDay, 10) : 0;
    let curMonth = trimmedMonth ? parseInt(trimmedMonth, 10) : 1;
    if (curMonth < 1) curMonth = 1;
    if (curMonth > 12) curMonth = 12;
    const maxDay = getDaysInMonthOf(curMonth, yearStrLiveRef.current || defaultYear);
    let nextDay = curDay + step;
    if (nextDay < 1) nextDay = maxDay;
    else if (nextDay > maxDay) nextDay = 1;
    const v = padZero(nextDay, 2);
    setDayStr(v);
    refreshDateError(v, monthStrLiveRef.current, yearStrLiveRef.current);
  }, [defaultYear]);

  const stepMonthInModal = React.useCallback((step: 1 | -1) => {
    const trimmedMonth = monthStrLiveRef.current.trim();
    const curMonth = trimmedMonth ? parseInt(trimmedMonth, 10) : 0;
    let nextMonth = curMonth + step;
    if (nextMonth < 1) {
      nextMonth = 12;
    } else if (nextMonth > 12) {
      nextMonth = 1;
    }
    const v = padZero(nextMonth, 2);
    setMonthStr(v);

    const trimmedDay = dayStrLiveRef.current.trim();
    let finalDay = trimmedDay;
    if (trimmedDay) {
      const curDay = parseInt(trimmedDay, 10);
      const maxDay = getDaysInMonthOf(nextMonth, yearStrLiveRef.current || defaultYear);
      if (curDay > maxDay) {
        finalDay = padZero(maxDay, 2);
        setDayStr(finalDay);
      }
    }
    refreshDateError(finalDay, v, yearStrLiveRef.current);
  }, [defaultYear]);

  // ✅ LĂN CHUỘT +/-1 (Shift/Ctrl=±10) cho ô Số năm.
  const stepYearInModal = React.useCallback((step: 1 | -1, magnitude: number = 1) => {
    const trimmed = yearStrLiveRef.current.trim();
    const curYear = trimmed ? parseInt(trimmed, 10) : new Date().getFullYear();
    const base = isNaN(curYear) ? new Date().getFullYear() : curYear;
    const next = base + step * magnitude;
    if (next < 1 || next > 9999) return;
    const v = String(next);
    setYearStr(v);
    refreshDateError(dayStrLiveRef.current, monthStrLiveRef.current, v);
  }, []);

  const stepPs = React.useCallback((step: 1 | -1, magnitude: number = 1) => {
    const trimmed = psLiveRef.current.trim();
    const curNum = trimmed ? extractLeadingNumber(trimmed) : 0;
    if (curNum === null) return;
    const next = curNum + step * magnitude;
    if (next < 1) return;
    const width = Math.max(2, trimmed.length || 2);
    setPs(padZero(next, width));

    // ✅ Giữ nguyên khoảng cách: lăn Trang đầu thì Trang cuối tự dịch theo
    // cùng bước nhảy (VD 01-02 -> lăn đầu lên 02 -> cuối tự lên 03).
    const peTrimmed = peLiveRef.current.trim();
    if (peTrimmed) {
      const peNum = extractLeadingNumber(peTrimmed);
      if (peNum !== null) {
        const delta = next - curNum;
        const newPe = peNum + delta;
        if (newPe <= next) {
          // Khoảng cách bị thu hẹp về 0/âm -> coi như 1 tờ, xoá Trang cuối
          setPe('');
        } else {
          const peWidth = Math.max(2, peTrimmed.length);
          setPe(padZero(newPe, peWidth));
        }
      }
    }
  }, []);

  const stepPe = React.useCallback((step: 1 | -1, magnitude: number = 1) => {
    // ✅ Giống hệt FastInputBar: nếu Trang đầu trống thì không cho lăn Trang cuối
    const startTrimmed = psLiveRef.current.trim();
    const startNum = extractLeadingNumber(startTrimmed);
    if (startNum === null) return;

    setPe((prev) => {
      const curTrimmed = prev.trim();
      // Nếu Trang cuối đang trống, lấy Trang đầu làm số nền
      const curNum = curTrimmed ? extractLeadingNumber(curTrimmed) : startNum;
      if (curNum === null) return prev;
      const next = curNum + step * magnitude;
      // Lăn xuống chạm/vượt qua Trang đầu -> xoá về trống (giống FastInputBar)
      if (next <= startNum) return '';
      const width = Math.max(2, startTrimmed.length);
      return padZero(next, width);
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    return attachNonPassiveWheel(
      numRef.current,
      (m) => stepNumPart(1, m),
      (m) => stepNumPart(-1, m),
      () => !!numPartLiveRef.current.trim(),
    );
  }, [isOpen, stepNumPart]);

  useEffect(() => {
    if (!isOpen) return;
    return attachNonPassiveWheel(
      dayRef.current,
      () => stepDayInModal(1),
      () => stepDayInModal(-1),
      () => true,
    );
  }, [isOpen, stepDayInModal]);

  useEffect(() => {
    if (!isOpen) return;
    return attachNonPassiveWheel(
      monthRef.current,
      () => stepMonthInModal(1),
      () => stepMonthInModal(-1),
      () => true,
    );
  }, [isOpen, stepMonthInModal]);

  useEffect(() => {
    if (!isOpen) return;
    return attachNonPassiveWheel(
      yearRef.current,
      (m) => stepYearInModal(1, m),
      (m) => stepYearInModal(-1, m),
      () => true,
    );
  }, [isOpen, stepYearInModal]);

  useEffect(() => {
    if (!isOpen) return;
    return attachNonPassiveWheel(
      psRef.current,
      (m) => stepPs(1, m),
      (m) => stepPs(-1, m),
      () => !!psLiveRef.current.trim(),
    );
  }, [isOpen, stepPs]);

  useEffect(() => {
    if (!isOpen) return;
    return attachNonPassiveWheel(
      peRef.current,
      (m) => stepPe(1, m),
      (m) => stepPe(-1, m),
      () => !!peLiveRef.current.trim(),
    );
  }, [isOpen, stepPe]);

  const availableSuffixes: SuffixItem[] = config.suffixItems.filter(
    (s) => s.templateRef === tplPart
  );

  const isCurrentSuffixOrphan =
    suffixPart.trim() && !availableSuffixes.some((s) => s.code === suffixPart);

  // ✅ LĂN CHUỘT chọn nhanh "Loại văn bản": lên = mục trước, xuống = mục
  // sau, lặp vòng. Ký hiệu văn bản tự nhảy theo mapping (effect ở trên đã
  // lắng nghe tplPart), giống hệt cách hoạt động ở panel cấu hình hồ sơ.
  const tplSelectRef = useRef<HTMLSelectElement>(null);
  const templatesLiveRef = useRef(config.templates);
  useEffect(() => { templatesLiveRef.current = config.templates; }, [config.templates]);
  const tplPartLiveRef = useRef(tplPart);
  useEffect(() => { tplPartLiveRef.current = tplPart; }, [tplPart]);

  // Đổi Loại VB do người dùng: bỏ phần Loại VB đang lặp ở đầu trích yếu (cắt tại "v/v"),
  // và giữ "v/v" (fix_part) cho đúng để tiêu đề ghép lại không mất chữ.
  const applyTplChange = useCallback((nextTpl: string) => {
    tplChangedByUserRef.current = true;
    suffixManuallyEditedRef.current = false;
    // Đổi Loại VB → bộ học phải dự đoán lại ở lần rời ô trích yếu kế tiếp; gợi ý cũ không còn đúng.
    setScannedName('');
    setSuffixNotice(null);
    setTplPart(nextTpl);
    const sp = splitTitleByVv(namePartLiveRef.current, [nextTpl]);
    const nextHasVv = /(^|\s)v\/v\s*$/i.test(nextTpl.trim());
    if (sp) {
      setNamePart(sp.rest);
      setFixPart(sp.fix);
      autoFixRef.current = !!sp.fix;
    } else if (autoFixRef.current && nextHasVv) {
      setFixPart('');
      autoFixRef.current = false;
    }
  }, []);

  const stepTpl = useCallback((step: 1 | -1) => {
    const list = templatesLiveRef.current;
    if (list.length === 0) return;
    const current = (tplPartLiveRef.current && list.includes(tplPartLiveRef.current))
      ? tplPartLiveRef.current
      : list[0];
    const curIdx = list.indexOf(current);
    const nextIdx = (curIdx + step + list.length) % list.length;
    applyTplChange(list[nextIdx]);
  }, [applyTplChange]);

  useEffect(() => {
    if (!isOpen) return;
    return attachSelectWheel(
      tplSelectRef.current,
      () => stepTpl(-1),
      () => stepTpl(1),
    );
  }, [isOpen, stepTpl]);

  // ✅ LĂN CHUỘT chọn nhanh "Đuôi ký hiệu": chỉ lăn trong danh sách ký hiệu
  // thuộc đúng Loại văn bản đang chọn (giữ mapping), lặp vòng. Nếu chỉ có
  // 1 mục hoặc không có mục nào thì lăn không đổi gì (đã khoá disabled).
  const suffixSelectRef = useRef<HTMLSelectElement>(null);
  const availableSuffixesLiveRef = useRef(availableSuffixes);
  useEffect(() => { availableSuffixesLiveRef.current = availableSuffixes; }, [availableSuffixes]);
  const suffixPartLiveRef = useRef(suffixPart);
  useEffect(() => { suffixPartLiveRef.current = suffixPart; }, [suffixPart]);

  const stepSuffix = useCallback((step: 1 | -1) => {
    const list = availableSuffixesLiveRef.current;
    if (list.length === 0) return;
    const curIdx = list.findIndex((s) => s.code === suffixPartLiveRef.current);
    const nextIdx = curIdx === -1
      ? (step === 1 ? 0 : list.length - 1)
      : (curIdx + step + list.length) % list.length;
    suffixManuallyEditedRef.current = true;
    setSuffixPart(list[nextIdx].code);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    return attachSelectWheel(
      suffixSelectRef.current,
      () => stepSuffix(-1),
      () => stepSuffix(1),
    );
  }, [isOpen, stepSuffix]);

  // ============================================================
  // ✅ NHẬP BẰNG GIỌNG NÓI cho ô "Nội dung trích yếu" — cùng cách hoạt động
  // với ô nhập ngoài UI (FastInputBar):
  //  - Chụp vị trí con trỏ / vùng bôi đen LÚC BẤM MIC, text về thì chèn đúng chỗ đó.
  //  - CHỈ dùng từ điển NÓI (giống mic ngoài).
  //  - Tự thêm space đầu/cuối khi cần, nối năm-năm ở ranh giới (2015 + 2016).
  //  - Phím tắt F2 bật/tắt mic khi bảng đang mở.
  // ============================================================
  const namePartLiveRef = useRef(namePart);
  useEffect(() => { namePartLiveRef.current = namePart; }, [namePart]);
  const isOpenLiveRef = useRef(isOpen);
  useEffect(() => { isOpenLiveRef.current = isOpen; }, [isOpen]);
  const suggestionLenLiveRef = useRef(0);
  suggestionLenLiveRef.current = namePartSuggestion.suggestionLen;



  const speechReplacementsRef = useRef<Record<string, string>>(config.speechReplacements || {});
  useEffect(() => { speechReplacementsRef.current = config.speechReplacements || {}; }, [config.speechReplacements]);

  // Chữ đang nghe được ghi THẲNG vào ô (không còn bong bóng nhỏ); nghe xong thì thay đúng đoạn
  // chữ tạm đó bằng bản đã chọn phương án tốt nhất + sửa theo từ điển nói. Xem useSpeechField.
  // Đoạn chữ nói đang nằm trong ô — chỉ để vẽ hiệu ứng mã hoá (không phải nội dung).
  const [speechSeg, setSpeechSeg] = useState<SpeechSegment | null>(null);
  const liveSpellRef = useRef<{ notifySpeech: () => void } | null>(null);
  const speechWordsRef = useRef<Set<string>>(new Set());
  // AI soát lại câu vừa nói (nếu bật trong "Giọng nói & AI"). Chỉ thay khi đoạn đó chưa bị bạn sửa tay.
  const aiFix = useAiFix({
    getItems: () => allItems || [],
    getDict: () => config.writeReplacements || {},
    getValue: () => namePartLiveRef.current,
    setValue: (v) => {
      namePartLiveRef.current = v;
      setNamePart(v);
      namePartSuggestion.cancel();
    },
    isActive: () => isOpenLiveRef.current,
    onNote: (type, msg) => onShowToast?.(type, msg, 'AI soát chữ'),
    onApplied: ({ before, after, idx, delta }) => {
      dictSweepRef.current.protectEdit(before, after);
      onShowToast?.('info', `AI sửa: "${before}" → "${after}"`, 'AI soát chữ', 6000);
      requestAnimationFrame(() => {
        const ta = nameTextareaRef.current;
        if (!ta || document.activeElement !== ta) return;
        const c = ta.selectionStart ?? ta.value.length;
        const nc = c >= idx + before.length ? c + delta : c;
        try { ta.setSelectionRange(nc, nc); } catch { /* bỏ qua */ }
        speechField.rechain({ start: nc, end: nc });
      });
    },
  });
  // HỌC NGOẶC + DẤU CÂU từ các dòng đã nhập (giống ô Thêm). Chữ bạn xoá / hoàn tác luôn thắng và được nhớ vĩnh viễn.
  const learn = useLearnedPunct({
    getItems: () => allItems || [],
    getSaved: () => config.saved_names || [],
    getValue: () => namePartLiveRef.current,
    setValue: (v) => {
      namePartLiveRef.current = v;
      setNamePart(v);
      namePartSuggestion.cancel();
    },
    isActive: () => !MINI && isOpenLiveRef.current,
    onApplied: ({ fixes, before, mapCaret }) => {
      dictSweepRef.current.protectEdit(before, namePartLiveRef.current);
      onShowToast?.(
        'info',
        'Đã học từ các dòng cũ: ' + fixes.slice(0, 3).map((f) => `"${f.from}" → "${f.to}"`).join('; ') + ' — xóa / Ctrl+Z để bỏ, app sẽ nhớ không làm lại.',
        'HỌC ngoặc & dấu câu',
        5000
      );
      requestAnimationFrame(() => {
        const ta = nameTextareaRef.current;
        if (!ta || document.activeElement !== ta) return;
        const oldCaret = Math.min(ta.selectionStart ?? before.length, before.length);
        const nc = oldCaret >= before.length ? ta.value.length : mapCaret(oldCaret);
        try { ta.setSelectionRange(nc, nc); } catch { /* bỏ qua */ }
        speechField.rechain({ start: nc, end: nc });
      });
    },
  });
  const learnRef = useRef(learn);
  learnRef.current = learn;
  const runLearn = (complete: boolean) => {
    const ta = nameTextareaRef.current;
    if (!ta || document.activeElement !== ta || ta.selectionStart !== ta.selectionEnd) return false;
    if (ta.value !== namePartLiveRef.current || ta.selectionStart !== ta.value.length) return false;
    return learnRef.current.run(complete);
  };
  const runLearnRef = useRef(runLearn);
  runLearnRef.current = runLearn;
  useEffect(() => {
    if (!isOpen) return;
    if (!namePart) learnRef.current.reset(); else learnRef.current.check(namePart);
  }, [namePart, isOpen]);
  const speechField = useSpeechField({
    onSegment: setSpeechSeg,
    getValue: () => namePartLiveRef.current,
    setValue: (v) => {
      namePartLiveRef.current = v; // cập nhật ngay để lần chữ tạm kế tiếp đọc đúng giá trị
      setNamePart(v);
      namePartSuggestion.cancel(); // không để gợi ý "viết thêm" chen vào khi đang ghi giọng nói
    },
    getReplacements: () => speechReplacementsRef.current || {},
    // Bảng đã đóng trong lúc chờ kết quả → bỏ, không ghi vào dòng khác.
    isActive: () => isOpenLiveRef.current,
    onWritten: (caret, isFinal) => {
      requestAnimationFrame(() => {
        const ta = nameTextareaRef.current;
        if (!ta) return;
        if (!isFinal && document.activeElement !== ta) return;
        if (isFinal) ta.focus();
        const c = Math.min(caret, ta.value.length);
        try { ta.setSelectionRange(c, c); } catch { /* bỏ qua */ }
      });
    },
    onFinalText: (heard, formatted, inserted) => {
      liveSpellRef.current?.notifySpeech();
      aiFix(inserted);
      window.setTimeout(() => { runLearnRef.current(true); }, 450);
      // Quét xong (có thể đổi độ dài chữ phía trước) → câu nói kế tiếp nối đúng chỗ con trỏ mới
      window.setTimeout(() => { const ta = nameTextareaRef.current; if (ta && document.activeElement === ta) speechField.rechain({ start: ta.selectionStart ?? ta.value.length, end: ta.selectionEnd ?? ta.value.length }); }, 600);
      for (const w of `${heard} ${formatted}`.toLowerCase().split(/\s+/)) if (w) speechWordsRef.current.add(w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
      onShowToast?.(
        'success',
        heard.toLowerCase() !== formatted.toLowerCase()
          ? `Nghe được: "${heard}" → "${formatted}"`
          : `Đã nhận diện: "${formatted}"`,
        'Nhập Giọng Nói'
      );
    },
  });

  const [speechContinuous, setSpeechContinuous] = useContinuousSpeechPref();

  const {
    isSupported: isSpeechSupported,
    isListening,
    interimText,
    startListening,
    stopListening,
    error: speechError,
    engine: speechEngine,
    status: speechStatus,
    progress: speechProgress,
    device: speechDevice,
  } = useSpeechEngine(speechField.onFinal, {
    enhanced: true,
    continuous: speechContinuous,
    onInterim: speechField.onInterim,
    getContext: () => ({
      replacements: speechReplacementsRef.current || {},
      terms: config.templates || [],
    }),
  });
  const liveSpell = useLiveSpell({
    value: namePart,
    setValue: setNamePart,
    textareaRef: nameTextareaRef as React.RefObject<HTMLTextAreaElement | null>,
    onSpellLive: isOpen ? onSpellLive : undefined,
    paused: isListening || namePartSuggestion.suggestionLen > 0,
  });  liveSpellResetRef.current = liveSpell.reset;
  liveSpellRef.current = liveSpell;
  // Bấm cách = quét lại cả ô theo từ điển Viết (giống ô Thêm)
  const dictSweep = useDictSweep({
    value: namePart,
    setValue: setNamePart,
    textareaRef: nameTextareaRef as React.RefObject<HTMLTextAreaElement | null>,
    dict: config.writeReplacements,
    enabled: isOpen && !isListening && namePartSuggestion.suggestionLen === 0,
  });
  const dictSweepRef = useRef(dictSweep);
  dictSweepRef.current = dictSweep;

  useEffect(() => {
    if (speechError && onShowToast && isOpen) {
      onShowToast('warning', speechError, 'Giọng Nói');
    }
  }, [speechError, onShowToast, isOpen]);

  // Đóng bảng / đổi sang dòng khác khi đang nghe → tắt mic.
  useEffect(() => {
    if (!isOpen) {
      speechField.reset();
      stopListening();
    }
  }, [isOpen, stopListening, speechField]);

  const handleToggleVoice = useCallback(() => {
    if (!isSpeechSupported) {
      onShowToast?.('warning', 'Trình duyệt không hỗ trợ Web Speech API. Vui lòng mở bằng Google Chrome hoặc Microsoft Edge.', 'Chưa Hỗ Trợ Micro');
      return;
    }

    if (isListening) {
      stopListening();
      return;
    }

    // Chụp vị trí con trỏ NGAY LÚC BẤM MIC.
    const ta = nameTextareaRef.current;
    if (ta) {
      let start = ta.selectionStart ?? ta.value.length;
      let end = ta.selectionEnd ?? ta.value.length;
      // Đang hiện gợi ý (phần đuôi được tự bôi đen) → bỏ gợi ý, chèn ngay sau phần đã gõ thật.
      const sugLen = suggestionLenLiveRef.current;
      if (sugLen > 0) {
        const typed = namePartLiveRef.current.slice(0, namePartLiveRef.current.length - sugLen);
        namePartSuggestion.cancel();
        setNamePart(typed);
        namePartLiveRef.current = typed;
        start = typed.length;
        end = typed.length;
      }
      speechField.setAnchor({ start, end });
    } else {
      speechField.setAnchor(null);
    }

    startListening();
    onShowToast?.('info', 'Đang nghe... Hãy nói nội dung (Tiếng Việt)', 'Micro Bật');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSpeechSupported, isListening, startListening, stopListening, onShowToast]);

  // Dấu cách thừa (gõ, dán, đọc giọng nói) → chỉ giữ 1 dấu cách; không dọn khi đang nghe
  useEffect(() => {
    if (isListening || !isOpen) return;
    if (!/[ \t\u00a0]{2,}/.test(namePart) && !/^[ \t\u00a0]/.test(namePart)) return;
    const ta = nameTextareaRef.current;
    const focused = !!ta && document.activeElement === ta;
    const t = tidySpaces(namePart, focused ? (ta!.selectionStart ?? namePart.length) : namePart.length);
    setNamePart(t.text);
    if (focused) requestAnimationFrame(() => { try { ta!.setSelectionRange(t.caret, t.caret); } catch { /* bỏ qua */ } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namePart, isListening, isOpen]);

  // F2 = bật/tắt mic khi bảng sửa đang mở (FastInputBar đã được chặn F2 khi có hộp thoại).
  useEffect(() => {
    if (!isOpen || MINI) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'F2' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
      e.preventDefault();
      if (e.repeat) return;
      handleToggleVoice();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleToggleVoice]);

  // Ngừng gõ một nhịp ở cuối ô → áp thói quen ngoặc / dấu câu đã học
  useEffect(() => {
    if (!isOpen || !namePart || isListening) return;
    const t = window.setTimeout(() => { runLearnRef.current(/\s$/.test(namePart)); }, 900);
    return () => window.clearTimeout(t);
  }, [namePart, isOpen, isListening]);

  if (!isOpen || !item || index === null) return null;

  const handleSave = () => {
    const finalYear = yearStr.trim(); // ✅ Năm được để trống
    // ✅ Ngày ĐƯỢC PHÉP để trống (chỉ còn Tháng + Năm) — chỉ bắt buộc có
    // Tháng nếu ĐÃ nhập Ngày (không có "Ngày" đứng một mình).
    const dayTrimmed = dayStr.trim();
    const monthTrimmed = monthStr.trim();
    const dErr = validatePartialDate(dayTrimmed, monthTrimmed, finalYear);
    if (dErr) {
      setDateError(dErr);
      return;
    }
    setDateError('');

    const endRes = resolveEndDate(endDateStr, finalYear);
    if (endRes.error) {
      setEndDateError(endRes.error);
      return;
    }
    setEndDateError('');

    const psTok = parsePageToken(ps);
    const peTok = parsePageToken(pe);
    // ✅ Tờ số ĐƯỢC PHÉP để trống (giống Số VB) — chỉ chặn khi có nhập
    // nhưng SAI định dạng (không chứa số).
    if (ps.trim() && !psTok) {
      setPageError('Trang đầu phải có chứa số (vd 05, 17a).');
      return;
    }
    if (pe.trim() && !peTok) {
      setPageError('Trang cuối phải có chứa số (vd 06, 17a).');
      return;
    }

    // ✅ Chỉ validate trùng/ngược/dải khi THỰC SỰ có Tờ đầu — để trống thì bỏ
    // qua toàn bộ (không tham gia trùng/ngược, giống hệt cách bảng chính xét).
    if (psTok) {
      const rangeErr = validatePageRange(ps, pe);
      if (rangeErr) {
        setPageError(rangeErr);
        return;
      }

      // ✅ KHÔNG còn chặn lưu khi tờ số TRÙNG hoặc NGƯỢC so với các dòng khác: khi đang sắp xếp lại / sửa
      // vị trí nhiều dòng ở giữa, tờ số tạm thời lệch là chuyện bình thường. Bảng review vẫn tô cảnh báo
      // các dòng trùng / ngược như cũ để bạn tự kiểm tra sau khi sửa xong.
    }

    setPageError('');

    // Lưu giống ô Thêm nhưng chữ sửa tay là cao nhất: chỉ quét từ điển những chỗ bạn CHƯA hoàn tác / sửa tay
    // (chữ cuối chưa kịp bấm cách vẫn được quét). Không áp lại quy tắc / chính tả nào khác.
    const tidyName = namePart ? namePart.replace(/\s+/g, ' ').trim() : '';
    const untouched = !!item && tidyName === String(item.name_part || '').replace(/\s+/g, ' ').trim();
    let formattedName = tidyName && !untouched ? dictSweep.finalize(tidyName) : tidyName; // mở ra chưa sửa chữ → giữ nguyên
    // Mở ngoặc mà quên đóng → đóng giúp (báo rõ)
    const closedBr = formattedName && !untouched ? closeOpenBrackets(formattedName) : null;
    if (closedBr) {
      formattedName = closedBr.text;
      onShowToast?.('warning', `Ngoặc "(" chưa đóng → đã tự thêm ")" ở cuối: "${formattedName}"`, 'HỌC: đóng ngoặc', 7000);
    }
    // ✅ Tác giả có rule riêng (chỉ viết hoa toàn bộ), KHÔNG dùng từ điển
    // thay thế chung (writeReplacements) — từ điển đó chỉ áp cho Trích yếu.
    const formattedAuthor = [author.trim().replace(/\s+/g, ' '), authorDept.trim().replace(/\s+/g, ' ')].filter(Boolean).join('\n');
    const cleanNum = padZero(numPart.trim(), 2);
    // ✅ Cho phép tplPart RỖNG (người dùng chọn "— Không có Loại VB —") —
    // chỉ dùng mẫu mặc định khi ô này CHƯA từng được chọn gì (rất hiếm vì
    // dòng luôn có sẵn giá trị khi mở modal), không tự ép về mẫu đầu tiên.
    const cleanTpl = tplPart.trim();

    const cleanPs = padZero(ps.trim(), 2);
    const cleanPe = pe.trim() ? padZero(pe.trim(), 2) : '';

    const cleanDay = dayTrimmed ? padZero(dayTrimmed, 2) : '';
    const cleanMonth = monthTrimmed ? padZero(monthTrimmed, 2) : '';
    const trimmedDate = composeDateString(cleanDay, cleanMonth, finalYear);

    onSave(index, {
      num_part: cleanNum,
      suffix_part: suffixPart.trim(),
      date: trimmedDate,
      date_end: endRes.value,
      day: cleanDay,
      month: cleanMonth,
      tpl_part: cleanTpl,
      fix_part: fixPart.trim(),
      name_part: formattedName,
      author: formattedAuthor,
      p_s: cleanPs,
      p_e: cleanPe,
      note: note.trim(),
    });

    onClose();
  };

  const handleDeleteCurrent = () => {
    onDelete(index);
    onClose();
  };

  const handleTplChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    // Thứ tự danh mục do người dùng tự sắp xếp — KHÔNG tự đổi khi chọn.
    applyTplChange(e.target.value);
    suffixManuallyEditedRef.current = false;
  };

  const handleSuffixChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    suffixManuallyEditedRef.current = true;
    setSuffixPart(e.target.value);
  };

  /** Rời ô trích yếu: hỏi bộ học. Đủ tin cậy thì tự điền ký hiệu, chưa chắc thì chỉ hiện gợi ý. */
  const runSuffixScan = () => {
    if (!suffixLearner || !tplPart) return;
    const current = namePartLiveRef.current.trim();
    if (current === scannedName) return;
    setScannedName(current);
    if (!current) {
      setSuffixNotice(null);
      return;
    }
    const prediction = suffixLearner.predict(tplPart, current, {
      year: parseYear(yearStr) ?? parseYear(defaultYear),
      available: availableSuffixes,
    });
    if (!prediction) {
      setSuffixNotice(null);
      return;
    }
    // Luôn tự chọn ứng viên có % cao nhất (không còn phụ thuộc ngưỡng autoApply).
    const applied = prediction.code !== suffixPart;
    if (applied) setSuffixPart(prediction.code);
    setSuffixNotice({
      source: current,
      origin: 'learned',
      detail: [...prediction.reasons.map((r) => `“${r.phrase}”`), ...(prediction.signals ?? []).map((g) => (g === 'topic' ? 'chủ đề tương tự các văn bản đã học' : 'các dòng vừa nhập'))].join(' · '),
      candidates: prediction.candidates,
      applied,
      undoTo: applied ? suffixPart : undefined,
    });
  };

  const handleNamePartBlur = () => {
    namePartSuggestion.handleBlur();
    runSuffixScan();
  };

  return (
    <div className="fixed inset-0 z-50 bg-chrome-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                Chỉnh Sửa Văn Bản (STT: {index + 1})
              </h3>
              <p className="text-xs text-slate-500">Cập nhật lại thông tin chi tiết của văn bản</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          <div className="grid grid-cols-12 gap-3">
            <div className="col-span-4">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Số văn bản:
              </label>
              <input
                ref={numRef}
                type="text"
                value={numPart}
                onChange={(e) => setNumPart(e.target.value)}
                onFocus={(e) => { selectAllIfKeyboardFocus(e.target); setFocusedNumField('num'); }}
                onBlur={() => setTimeout(() => setFocusedNumField((f) => (f === 'num' ? null : f)), 120)}
                className="w-full px-2 py-1.5 text-sm font-bold text-center bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
                              <NumPadPopover
                  anchorRef={numRef}
                  open={focusedNumField === 'num'}
                  onKeyPress={(ch) => insertAtCursor(numRef.current, numPart, ch, setNumPart)}
                />
              
            </div>
            <div className="col-span-8">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Ngày / Tháng / Năm:
              </label>
              <div
                className={`flex items-center gap-1 rounded-lg border bg-white px-1.5 py-0.5 ${
                  dateError ? 'border-rose-500 ring-2 ring-rose-200' : 'border-slate-300'
                }`}
              >
                <input
                  ref={dayRef}
                  type="text"
                  inputMode="numeric"
                  value={dayStr}
                  onChange={handleDayChange}
                  onFocus={(e) => forceSelectAllOnFocus(e.target)}
                  placeholder="dd"
                  className="w-full py-1 text-sm font-bold text-center bg-transparent focus:outline-none focus:bg-blue-50 rounded"
                />
                <span className="text-slate-400 font-bold">/</span>
                <input
                  ref={monthRef}
                  type="text"
                  inputMode="numeric"
                  value={monthStr}
                  onChange={handleMonthChange}
                  onKeyDown={backTo(dayRef, monthStr)}
                  onFocus={(e) => forceSelectAllOnFocus(e.target)}
                  placeholder="mm"
                  className="w-full py-1 text-sm font-bold text-center bg-transparent focus:outline-none focus:bg-blue-50 rounded"
                />
                <span className="text-slate-400 font-bold">/</span>
                <input
                  ref={yearRef}
                  type="text"
                  inputMode="numeric"
                  value={yearStr}
                  onChange={handleYearChange}
                  onKeyDown={backTo(monthRef, yearStr)}
                  onFocus={(e) => forceSelectAllOnFocus(e.target)}
                  placeholder="yyyy"
                  className="w-full py-1 text-sm font-bold text-center bg-transparent focus:outline-none focus:bg-blue-50 rounded"
                />
              </div>
            </div>
          </div>

          {dateError && (
            <p className="text-[11px] font-semibold text-rose-600 -mt-2">⚠ {dateError}</p>
          )}

          <div className="flex items-center gap-2 -mt-1">
            <label className="text-[11px] font-bold text-slate-700 whitespace-nowrap">Đến ngày (nếu có):</label>
            <input
              type="text"
              inputMode="numeric"
              value={endDateStr}
              onChange={(e) => { setEndDateStr(maskDateInput(e.target.value)); setEndDateError(''); }}
              onFocus={(e) => forceSelectAllOnFocus(e.target)}
              placeholder="dd/mm/yyyy"
              title="Ngày kết thúc của hồ sơ — chỉ điền khi văn bản trải dài từ ngày bắt đầu đến ngày kết thúc. Để trống nếu chỉ có 1 ngày."
              className="w-32 px-2 py-1 text-sm font-bold text-center bg-white border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 placeholder:font-normal placeholder:text-slate-300"
            />
            {endDateError && <span className="text-[11px] font-semibold text-rose-600">⚠ {endDateError}</span>}
          </div>

          <div className="grid grid-cols-12 gap-3">
            <div className="col-span-6">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Loại văn bản:
              </label>
              <select
                ref={tplSelectRef}
                value={tplPart}
                onChange={handleTplChange}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                {tplPart && !config.templates.includes(tplPart) && (
                  <option value={tplPart}>{tplPart}</option>
                )}
                <option value="">— Không có Loại VB —</option>
                {config.templates.map((t, i) => (
                  <option key={i} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-6">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Đuôi ký hiệu:
              </label>
              <select
                ref={suffixSelectRef}
                value={suffixPart}
                onChange={handleSuffixChange}
                disabled={availableSuffixes.length === 0 && !isCurrentSuffixOrphan}
                className={`w-full min-w-0 px-1.5 py-2 text-xs font-semibold text-center bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 cursor-pointer truncate ${
                  availableSuffixes.length === 0 && !isCurrentSuffixOrphan
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    : ''
                }`}
              >
                {availableSuffixes.length === 0 && !isCurrentSuffixOrphan ? (
                  <option value="">— Chưa có —</option>
                ) : (
                  <>
                    <option value="">— Không có Ký hiệu VB —</option>
                    {isCurrentSuffixOrphan && (
                      <option value={suffixPart}>{suffixPart} (ngoài danh mục)</option>
                    )}
                    {availableSuffixes.map((s, i) => (
                      <option key={i} value={s.code}>
                        {s.code}
                      </option>
                    ))}
                  </>
                )}
              </select>
              {availableSuffixes.length === 0 && !isCurrentSuffixOrphan && (
                <p className="text-[9px] text-amber-700 mt-0.5 leading-tight">
                  Chưa có ký hiệu — vào "+ Ký hiệu VB" ở panel trên để thêm
                </p>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                Nội dung trích yếu:
              </label>
              <div className="flex items-center gap-2">
              {!MINI && (<>
              <button
                type="button"
                // Giữ focus ở ô trích yếu để không mất vị trí con trỏ / vùng bôi đen khi bấm mic
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleToggleVoice}
                className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all shrink-0 cursor-pointer shadow-xs ${
                  isListening
                    ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600 ring-2 ring-rose-300'
                    : 'bg-white hover:bg-indigo-50 text-indigo-700 border-blue-300 hover:border-indigo-400'
                }`}
                title={isListening ? 'Đang nghe giọng nói... Nhấn F2 để dừng' : 'Nhập bằng giọng nói (F2)'}
              >
                <Mic className={`w-4 h-4 ${isListening ? 'text-white' : 'text-indigo-600'}`} />
              </button>
              <label
                  className={`flex items-center gap-1 text-[10px] select-none ${isListening ? 'text-slate-400 cursor-not-allowed' : 'text-slate-600 cursor-pointer'}`}
                  title="Tick: mic nghe liên tục, chỉ dừng khi bấm Mic/F2 lần nữa (hoặc im lặng quá lâu / mất mạng thì trình duyệt tự dừng). Có hiệu lực từ lần bấm Mic sau."
                >
                  <input
                    type="checkbox"
                    className="w-3 h-3 accent-indigo-600"
                    checked={speechContinuous}
                    disabled={isListening}
                    onChange={(e) => setSpeechContinuous(e.target.checked)}
                  />
                  Nghe liên tục
                </label>
              <SpeechEngineBadge engine={speechEngine} status={speechStatus} progress={speechProgress} device={speechDevice} />
              </>)}
              <span className="text-[10px] text-slate-400">
                {namePartSuggestion.suggestionLen > 0 ? (
                  <>
                    <b className="text-indigo-600">Tab</b> để dùng · <b className="text-slate-500">Esc</b> để bỏ
                  </>
                ) : (
                  <>
                    {/* <b className="text-slate-500">Enter</b> xuống dòng · bấm <b className="text-slate-500">Lưu Thay Đổi</b> để lưu */}
                  </>
                )}
              </span>
              </div>
            </div>
            <div className="relative rounded-lg">
              {!MINI && <SpeechListenFx active={isListening} interimText={interimText} />}
            <textarea
              ref={nameTextareaRef}
              value={namePart}
              onChange={(e) => {
                speechField.markUserEdit(); // đang nghe mà gõ tay → giữ chữ của bạn
                liveSpell.notifyInput();
                namePartSuggestion.handleChange(e);
              }}
              onKeyDown={(e) => {
                if (nameUndo.handleKeyDown(e)) return;
                if (e.key === ' ') { dictSweep.notifySpace(e); liveSpell.notifySpace(e); }
                namePartSuggestion.handleKeyDown(e);
              }}
              onBlur={handleNamePartBlur}
              rows={2}
              className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg speech-field focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-blue-300/70 focus:border-blue-400 resize-none leading-snug block"
              style={{ minHeight: '60px', maxHeight: '240px', overflowY: 'auto' }}
              placeholder="Nhập nội dung trích yếu..."
              spellCheck={false}
            />
            {!MINI && (
            <SpeechScrambleMirror
              textareaRef={nameTextareaRef}
              value={namePart}
              segment={speechSeg}
              listening={isListening}
              onDone={() => setSpeechSeg(null)}
              textClassName="px-3 py-2 text-sm font-semibold leading-snug"
            />
            )}
            </div>
            {suffixLearner && suffixNotice && suffixNotice.source === namePart.trim() && (
              <SuffixHintBar
                anchorRef={nameTextareaRef}
                notice={suffixNotice}
                onPick={(code) => {
                  suffixManuallyEditedRef.current = true;
                  setSuffixPart(code);
                  setSuffixNotice(null);
                }}
                onUndo={(code) => {
                  suffixManuallyEditedRef.current = true;
                  setSuffixPart(code);
                  setSuffixNotice(null);
                }}
                onDismiss={() => setSuffixNotice(null)}
              />
            )}
                          {!MINI && (
                          <QuickFixPopover
                textareaRef={nameTextareaRef}
                value={namePart}
                onChange={(v) => {
                  speechField.markUserEdit();
                  dictSweep.protectEdit(namePart, v);
                  setNamePart(v);
                  setTimeout(() => {
                    const ta = nameTextareaRef.current;
                    if (ta && document.activeElement === ta) {
                      speechField.rechain({ start: ta.selectionStart ?? ta.value.length, end: ta.selectionEnd ?? ta.value.length });
                    }
                  }, 80);
                }}
                // Đang hiện gợi ý: đoạn đuôi được tự bôi đen — không phải vùng chọn thật của người dùng
                disabled={namePartSuggestion.suggestionLen > 0}
                writeReplacements={config.writeReplacements}
                speechReplacements={config.speechReplacements}
                guessDictTarget={(sel: string) => {
                  const ws = sel.toLowerCase().split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
                  return ws.length && ws.every((w) => speechWordsRef.current.has(w)) ? 'speech' : 'write';
                }}
                onAddDictEntry={
                  onUpdateConfig
                    ? (dict, key, val) => {
                        if (dict === 'both') {
                          onUpdateConfig({
                            writeReplacements: { ...config.writeReplacements, [key]: val },
                            speechReplacements: { ...config.speechReplacements, [key]: val },
                          });
                        } else if (dict === 'write') {
                          onUpdateConfig({ writeReplacements: { ...config.writeReplacements, [key]: val } });
                        } else {
                          onUpdateConfig({ speechReplacements: { ...config.speechReplacements, [key]: val } });
                        }
                      }
                    : undefined
                }
              />
                          )}
            
          </div>

          <div className="grid grid-cols-12 gap-3">
            <div className="col-span-6">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Tác giả văn bản:
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                onFocus={(e) => selectAllIfKeyboardFocus(e.target)}
                className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="col-span-6">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Phòng ban:
              </label>
              <input
                type="text"
                value={authorDept}
                onChange={(e) => setAuthorDept(e.target.value)}
                onFocus={(e) => selectAllIfKeyboardFocus(e.target)}
                className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="col-span-3">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Trang đầu:
              </label>
              <input
                ref={psRef}
                type="text"
                value={ps}
                onChange={(e) => setPs(e.target.value)}
                onFocus={(e) => forceSelectAllOnFocus(e.target)}
                className="w-full px-2 py-1.5 text-sm font-bold text-center bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="col-span-3">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Trang cuối:
              </label>
              <input
                ref={peRef}
                type="text"
                value={pe}
                onChange={(e) => setPe(e.target.value)}
                onFocus={(e) => forceSelectAllOnFocus(e.target)}
                className="w-full px-2 py-1.5 text-sm font-bold text-center bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {pageError && (
            <p className="text-[11px] font-semibold text-rose-600 -mt-2">⚠ {pageError}</p>
          )}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Ghi chú:
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onFocus={(e) => selectAllIfKeyboardFocus(e.target)}
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          {isConfirmingDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-rose-700 font-bold">Xác nhận xóa dòng này?</span>
              <button
                onClick={handleDeleteCurrent}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-lg shadow-sm"
              >
                Xóa Luôn
              </button>
              <button
                onClick={() => setIsConfirmingDelete(false)}
                className="px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-200 rounded-lg"
              >
                Hủy
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsConfirmingDelete(true)}
              className="px-3 py-2 text-rose-600 hover:bg-rose-50 text-xs font-semibold rounded-lg flex items-center gap-1 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>Xóa Dòng Này</span>
            </button>
          )}
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
            >
              Đóng
            </button>
            <button
              onClick={handleSave}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>Lưu</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};