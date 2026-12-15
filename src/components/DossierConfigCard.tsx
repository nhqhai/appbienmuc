import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { Scroll, TagIcon, Plus } from 'lucide-react';
import { DossierInfo, AppConfig, SuffixItem } from '../types';
import { NumPadPopover, insertAtCursor } from './NumPadPopover';
import { selectAllIfKeyboardFocus, forceSelectAllOnFocus } from '../utils/inputFocus';
import { padZero, extractLeadingNumber } from '../utils/textFormatter';
import { useLearnToggle } from '../utils/learnToggle';
import { HistoryDropdown } from './HistoryDropdown';

// ✅ LĂN CHUỘT +/-1 (Shift/Ctrl = ±10) cho ô Số hồ sơ Lăn
// xuống dưới 01 thì xoá về trống (không tự +1/gợi ý gì khác); nếu chỉ có
// 1 chữ số thì tự thêm số 0 phía trước (01, 02...). Cùng cơ chế non-passive
// để khoá scroll trang khi đang lăn chuột trên ô.
function attachHosoWheel(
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

const SUGGESTION_DELAY_MS = 250;

// ✅ LĂN CHUỘT ĐỂ CHỌN NHANH — dùng addEventListener {passive:false} để
// chặn scroll trang khi đang lăn chuột trên select, KHÔNG dùng onWheel JSX
// (JSX onWheel là passive, không preventDefault được).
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

// ✅ LĂN CHUỘT +/-1 (Shift/Ctrl = ±10) cho ô Số năm — cùng cơ chế
// non-passive để khoá scroll trang khi lăn trên ô.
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

interface DossierConfigCardProps {
  dossier: DossierInfo;
  config: AppConfig;
  onChange: (updated: Partial<DossierInfo>) => void;
  onOpenSuffixManager: () => void;
  /** Gõ nhanh ký hiệu mới ngay ở ô ngoài: thêm vào danh mục của bộ học đang chọn (đúng Loại VB) và chọn luôn. */
  onQuickAddSuffix?: (code: string, templateRef: string) => void;
  authorHistory?: string[];
  onLearnAuthor?: (author: string) => void;
  /** Xoá một tác giả khỏi danh sách đã nhớ (nút ✕ ở ô xổ xuống). */
  onRemoveAuthor?: (author: string) => void;
  /** Danh sách phòng ban đã dùng (xổ xuống ở ô Phòng ban). */
  deptHistory?: string[];
  onRemoveDept?: (dept: string) => void;
  yearHistory?: string[];
  onLearnYear?: (year: string) => void;
  /** ✅ Lịch sử tên hồ sơ */
  docNameHistory?: string[];
  onLearnDocName?: (docName: string) => void;
  /** ✅ Mở khung quản lý danh mục "Loại văn bản" */
  onOpenTemplates?: () => void;
  /** Cập nhật config dùng chung (vd. lưu từ điển thêm nhanh) */
}

export const DossierConfigCard: React.FC<DossierConfigCardProps> = ({
  dossier,
  config,
  onChange,
  onOpenSuffixManager,
  onQuickAddSuffix,
  authorHistory = [],
  onRemoveAuthor,
  deptHistory = [],
  onRemoveDept,
  yearHistory = [],
  onLearnYear,
  docNameHistory = [],
  onLearnDocName,
  onOpenTemplates,
}) => {
  // Ô tick TỰ HỌC ký hiệu của Loại VB đang chọn (mặc định bật cho Công văn)
  const [learnOn, setLearnOn] = useLearnToggle(dossier.no_tpl ? '' : dossier.tpl_part || '');
  // ✅ Cờ "tạm ngưng gợi ý" — giống hệt ô Nội dung trích yếu.
  // Bật khi người dùng Esc / Backspace / Delete / vừa nhận gợi ý bằng Tab.
  // Chỉ tắt lại khi người dùng thực sự GÕ THÊM ký tự mới.
  const authorSuppressRef = useRef(false);
  const yearSuppressRef = useRef(false);
  const docNameSuppressRef = useRef(false);
  const lastUsedSuffixRef = useRef<Record<string, string>>({});
  const prevTplRef = useRef<string>('');
  const suffixManuallyEditedRef = useRef<boolean>(false);

  // ============================================================
  // ✅ Inline suggestion cho ô Tác giả
  // ============================================================
  const [authorSuggestionLen, setAuthorSuggestionLen] = useState(0);
  const authorRef = useRef<HTMLInputElement>(null);
  const authorValueRef = useRef('');
  useEffect(() => {
    authorValueRef.current = dossier.author_default;
  }, [dossier.author_default]);

  const authorSuggestionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ============================================================
  // ✅ Inline suggestion cho ô Số năm
  // ============================================================
  const [yearSuggestionLen, setYearSuggestionLen] = useState(0);
  const yearRef = useRef<HTMLInputElement>(null);
  const hosoRef = useRef<HTMLInputElement>(null);
  // ✅ Ô số nào đang focus → hiện đúng 1 bảng số (NumPad) cạnh nó
  const [focusedNumField, setFocusedNumField] = useState<'hoso' | 'year' | null>(null);
  const yearValueRef = useRef('');
  useEffect(() => {
    yearValueRef.current = dossier.year;
  }, [dossier.year]);

  const yearSuggestionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ✅ LĂN CHUỘT +/-1 (Shift/Ctrl=±10) cho ô Số năm — ràng buộc tối đa 4 chữ số.
  const stepYear = useCallback((magnitude: number, dir: 1 | -1) => {
    const trimmed = dossier.year.trim();
    const curYear = trimmed ? parseInt(trimmed, 10) : new Date().getFullYear();
    const base = isNaN(curYear) ? new Date().getFullYear() : curYear;
    const next = base + dir * magnitude;
    if (next < 1 || next > 9999) return;
    setYearSuggestionLen(0);
    onChange({ year: String(next) });
  }, [dossier.year, onChange]);

  useEffect(() => {
    return attachYearWheel(yearRef.current, stepYear);
  }, [stepYear]);

  // ✅ LĂN CHUỘT +/-1 (Shift/Ctrl=±10) cho ô Số hồ sơ Ô này
  // mặc định không điền gì và không tự gợi ý/tăng khi sang hồ sơ mới; lăn
  // chuột xuống dưới 01 thì xoá về trống.
  const hosoValueRef = useRef('');
  useEffect(() => { hosoValueRef.current = dossier.hoso; }, [dossier.hoso]);
  const stepHoso = useCallback((magnitude: number, dir: 1 | -1) => {
    const trimmed = hosoValueRef.current.trim();
    const curNum = trimmed ? extractLeadingNumber(trimmed) : 0;
    if (curNum === null) return;
    const next = curNum + dir * magnitude;
    if (next < 1) {
      onChange({ hoso: '' });
      return;
    }
    const width = Math.max(2, trimmed.length || 2);
    onChange({ hoso: padZero(next, width) });
  }, [onChange]);
  useEffect(() => {
    return attachHosoWheel(hosoRef.current, stepHoso);
  }, [stepHoso]);

  // ============================================================
  // ✅ Inline suggestion cho ô Tên hồ sơ (MỚI)
  // ============================================================
  const [docNameSuggestionLen, setDocNameSuggestionLen] = useState(0);
  const docNameRef = useRef<HTMLInputElement>(null);
  const docNameValueRef = useRef('');
  useEffect(() => {
    docNameValueRef.current = dossier.docName || '';
  }, [dossier.docName]);

  const docNameSuggestionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cleanup timers
  useEffect(() => {
    return () => {
      if (authorSuggestionTimerRef.current) clearTimeout(authorSuggestionTimerRef.current);
      if (yearSuggestionTimerRef.current) clearTimeout(yearSuggestionTimerRef.current);
      if (docNameSuggestionTimerRef.current) clearTimeout(docNameSuggestionTimerRef.current);
    };
  }, []);

  // Bôi đen phần gợi ý của tác giả
  useLayoutEffect(() => {
    if (authorSuggestionLen <= 0) return;
    const input = authorRef.current;
    if (!input) return;
    const typedLen = dossier.author_default.length - authorSuggestionLen;
    input.setSelectionRange(typedLen, dossier.author_default.length, 'backward');
  }, [dossier.author_default, authorSuggestionLen]);

  // Bôi đen phần gợi ý của năm
  useLayoutEffect(() => {
    if (yearSuggestionLen <= 0) return;
    const input = yearRef.current;
    if (!input) return;
    const typedLen = dossier.year.length - yearSuggestionLen;
    input.setSelectionRange(typedLen, dossier.year.length, 'backward');
  }, [dossier.year, yearSuggestionLen]);

  // Bôi đen phần gợi ý của tên hồ sơ
  useLayoutEffect(() => {
    if (docNameSuggestionLen <= 0) return;
    const input = docNameRef.current;
    if (!input) return;
    const currentVal = dossier.docName || '';
    const typedLen = currentVal.length - docNameSuggestionLen;
    input.setSelectionRange(typedLen, currentVal.length, 'backward');
  }, [dossier.docName, docNameSuggestionLen]);

  // ✅ Phần gợi ý đang hiển thị (bôi đen) của từng ô. Nếu ký tự mới bị chèn vào GIỮA phần đã gõ và phần gợi ý
  // (do phần gợi ý chưa kịp được bôi đen / mất vùng chọn) thì bỏ phần gợi ý cũ đi, tránh "118"+"9" → "1189".
  const authorTailRef = useRef('');
  const yearTailRef = useRef('');
  const docNameTailRef = useRef('');
  const dropStaleTail = (el: HTMLInputElement, val: string, tailRef: React.MutableRefObject<string>): string => {
    const tail = tailRef.current;
    tailRef.current = '';
    if (tail && val.length > tail.length && val.endsWith(tail) && el.selectionStart === val.length - tail.length) {
      return val.slice(0, val.length - tail.length);
    }
    return val;
  };

  // Tìm gợi ý tác giả
  const computeAuthorSuggestion = useCallback((typedValue: string) => {
    if (authorSuppressRef.current) {
      setAuthorSuggestionLen(0);
      return;
    }
    // ✅ Chỉ chặn khi trắng hoàn toàn; giữ nguyên khoảng trắng cuối để so khớp
    if (!typedValue.trim()) {
      setAuthorSuggestionLen(0);
      return;
    }
    const val = typedValue;
    const q = val.toLowerCase();
    const match = authorHistory.find((author) => {
      const authorLower = author.toLowerCase();
      return authorLower.startsWith(q) && authorLower !== q;
    });
    if (authorValueRef.current !== val) return;
    if (match) {
      const suggestPart = match.slice(val.length);
      authorTailRef.current = suggestPart;
      onChange({ author_default: val + suggestPart });
      setAuthorSuggestionLen(suggestPart.length);
    } else {
      setAuthorSuggestionLen(0);
    }
  }, [authorHistory, onChange]);

  // Tìm gợi ý năm
  const computeYearSuggestion = useCallback((typedValue: string) => {
    if (yearSuppressRef.current) {
      setYearSuggestionLen(0);
      return;
    }
    if (!typedValue.trim()) {
      setYearSuggestionLen(0);
      return;
    }
    const val = typedValue;
    const q = val.toLowerCase();
    const match = yearHistory.find((y) => {
      const yLower = y.toLowerCase();
      return yLower.startsWith(q) && yLower !== q;
    });
    if (yearValueRef.current !== val) return;
    if (match) {
      const suggestPart = match.slice(val.length);
      yearTailRef.current = suggestPart;
      onChange({ year: val + suggestPart });
      setYearSuggestionLen(suggestPart.length);
    } else {
      setYearSuggestionLen(0);
    }
  }, [yearHistory, onChange]);

  // ✅ Tìm gợi ý tên hồ sơ (MỚI)
  const computeDocNameSuggestion = useCallback((typedValue: string) => {
    if (docNameSuppressRef.current) {
      setDocNameSuggestionLen(0);
      return;
    }
    if (!typedValue.trim()) {
      setDocNameSuggestionLen(0);
      return;
    }
    const val = typedValue;
    const q = val.toLowerCase();
    const match = docNameHistory.find((n) => {
      const nLower = n.toLowerCase();
      return nLower.startsWith(q) && nLower !== q;
    });
    if (docNameValueRef.current !== val) return;
    if (match) {
      const suggestPart = match.slice(val.length);
      docNameTailRef.current = suggestPart;
      onChange({ docName: val + suggestPart });
      setDocNameSuggestionLen(suggestPart.length);
    } else {
      setDocNameSuggestionLen(0);
    }
  }, [docNameHistory, onChange]);

  // ===== Handlers cho ô Tác giả =====
  const handleAuthorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = dropStaleTail(e.target, e.target.value, authorTailRef);
    setAuthorSuggestionLen(0);
    onChange({ author_default: val });

    // ✅ Chỉ bật lại gợi ý khi người dùng GÕ THÊM ký tự (insert).
    // Xoá bớt (deleteContentBackward/Forward) thì giữ nguyên trạng thái ngưng.
    const inputType = (e.nativeEvent as InputEvent).inputType || '';
    const isInserting =
      inputType === 'insertText' ||
      inputType === 'insertCompositionText' ||
      inputType === 'insertFromPaste' ||
      inputType === '';
    if (isInserting) {
      authorSuppressRef.current = false;
    } else {
      authorSuppressRef.current = true;
      return;
    }

    if (authorSuggestionTimerRef.current) clearTimeout(authorSuggestionTimerRef.current);
    authorSuggestionTimerRef.current = setTimeout(() => {
      computeAuthorSuggestion(val);
    }, SUGGESTION_DELAY_MS);
  };

  const handleAuthorKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab' && authorSuggestionLen > 0) {
      e.preventDefault();
      setAuthorSuggestionLen(0);
      authorSuppressRef.current = true;
      const input = e.currentTarget;
      const endPos = input.value.length;
      requestAnimationFrame(() => input.setSelectionRange(endPos, endPos));
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      authorSuppressRef.current = true;
      if (authorSuggestionTimerRef.current) clearTimeout(authorSuggestionTimerRef.current);
      if (authorSuggestionLen > 0) {
        const typed = dossier.author_default.slice(0, dossier.author_default.length - authorSuggestionLen);
        onChange({ author_default: typed });
        setAuthorSuggestionLen(0);
        const input = e.currentTarget;
        requestAnimationFrame(() => input.setSelectionRange(typed.length, typed.length));
      }
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      authorSuppressRef.current = true;
      if (authorSuggestionTimerRef.current) clearTimeout(authorSuggestionTimerRef.current);
      setAuthorSuggestionLen(0);
      return;
    }
    if (e.key === 'Enter' && authorSuggestionLen > 0) {
      e.preventDefault();
      setAuthorSuggestionLen(0);
      e.currentTarget.blur();
      return;
    }
  };

  const handleAuthorBlur = () => {
    setAuthorSuggestionLen(0);
    authorSuppressRef.current = false;
    const trimmed = dossier.author_default.trim();
    if (trimmed !== dossier.author_default) {
      onChange({ author_default: trimmed });
    }
  };

  // ===== Handlers cho ô Số năm =====
  const handleYearChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = dropStaleTail(e.target, e.target.value, yearTailRef).replace(/\D/g, '').slice(0, 4);
    setYearSuggestionLen(0);
    onChange({ year: val });

    // ✅ Chỉ bật lại gợi ý khi người dùng GÕ THÊM ký tự (insert).
    // Xoá bớt (deleteContentBackward/Forward) thì giữ nguyên trạng thái ngưng.
    const inputType = (e.nativeEvent as InputEvent).inputType || '';
    const isInserting =
      inputType === 'insertText' ||
      inputType === 'insertCompositionText' ||
      inputType === 'insertFromPaste' ||
      inputType === '';
    if (isInserting) {
      yearSuppressRef.current = false;
    } else {
      yearSuppressRef.current = true;
      return;
    }

    if (yearSuggestionTimerRef.current) clearTimeout(yearSuggestionTimerRef.current);
    yearSuggestionTimerRef.current = setTimeout(() => {
      computeYearSuggestion(val);
    }, SUGGESTION_DELAY_MS);
  };

  const handleYearKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab' && yearSuggestionLen > 0) {
      e.preventDefault();
      setYearSuggestionLen(0);
      yearSuppressRef.current = true;
      const input = e.currentTarget;
      const endPos = input.value.length;
      requestAnimationFrame(() => input.setSelectionRange(endPos, endPos));
      if (onLearnYear && input.value.trim()) onLearnYear(input.value.trim());
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      yearSuppressRef.current = true;
      if (yearSuggestionTimerRef.current) clearTimeout(yearSuggestionTimerRef.current);
      if (yearSuggestionLen > 0) {
        const typed = dossier.year.slice(0, dossier.year.length - yearSuggestionLen);
        onChange({ year: typed });
        setYearSuggestionLen(0);
        const input = e.currentTarget;
        requestAnimationFrame(() => input.setSelectionRange(typed.length, typed.length));
      }
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      yearSuppressRef.current = true;
      if (yearSuggestionTimerRef.current) clearTimeout(yearSuggestionTimerRef.current);
      setYearSuggestionLen(0);
      return;
    }
    if (e.key === 'Enter' && yearSuggestionLen > 0) {
      e.preventDefault();
      setYearSuggestionLen(0);
      if (onLearnYear && dossier.year.trim()) onLearnYear(dossier.year.trim());
      e.currentTarget.blur();
      return;
    }
  };

  // Bấm phím trên NumPad: KHÔNG dùng lại handleYearChange vì nó đọc e.nativeEvent.inputType
  // (không tồn tại với sự kiện giả) → sẽ lỗi. Ở đây xử lý trực tiếp.
  const handleYearNumPad = (next: string) => {
    if (yearSuggestionTimerRef.current) clearTimeout(yearSuggestionTimerRef.current);
    setYearSuggestionLen(0);
    yearSuppressRef.current = true; // đang bấm chuột → không bật gợi ý tự hoàn thành đè lên số vừa bấm
    onChange({ year: next.replace(/\D/g, '').slice(0, 4) });
  };

  const handleYearBlur = () => {
    setYearSuggestionLen(0);
    yearSuppressRef.current = false;
    const trimmed = dossier.year.trim();
    if (trimmed !== dossier.year) {
      onChange({ year: trimmed });
    }
    if (onLearnYear && trimmed) {
      onLearnYear(trimmed);
    }
  };

  // ===== ✅ Handlers cho ô Tên hồ sơ (MỚI) =====
  /**
   * Đọc NĂM (và số hồ sơ nếu có) từ đầu Tên hồ sơ:
   *   • "12_QĐ", "12_QĐ_VP", "2012 Quyết định" → năm 2012 (2 chữ số đầu = năm; 00–30 → 20xx, 31–99 → 19xx)
   *   • "20.638" / "2020.638" → năm 2020 và số hồ sơ 638 (dạng "năm.số hồ sơ")
   * Chỉ nhận khi sau năm có ký tự không phải số (_ . - / cách hoặc chữ) — tránh đoán khi mới gõ dở "1", "12", "201".
   */
  const parseDocNameParts = (name: string): { year: string; hoso?: string } | null => {
    const toYear = (y: string): string | null => {
      if (y.length === 2) return (parseInt(y, 10) <= 30 ? '20' : '19') + y;
      const n = parseInt(y, 10);
      return n >= 1900 && n <= 2099 ? y : null;
    };
    const m = name.match(/^\s*(\d{4}|\d{2})\s*[.\-_/]\s*(\d+[A-Za-z]?)(?![\p{L}\p{N}])/u);
    if (m) {
      const year = toYear(m[1]);
      return year ? { year, hoso: m[2] } : null;
    }
    const m2 = name.match(/^\s*(\d{4}|\d{2})(?=[^\d])/u);
    if (m2) {
      const year = toYear(m2[1]);
      return year ? { year } : null;
    }
    return null;
  };

  /**
   * Năm cần điền vào ô Số năm khi Tên hồ sơ đổi từ `prev` sang `next`: chỉ khi NĂM ở đầu tên thay đổi (hoặc vừa mới có).
   * Nhờ vậy bạn sửa tay ô Số năm rồi gõ tiếp phần sau của tên (_QĐ_VP…) thì ô năm giữ nguyên chữ bạn sửa.
   */
  const yearAfterNameChange = (prev: string, next: string): string | undefined => {
    const n = parseDocNameParts(next);
    if (!n) return undefined;
    const p = parseDocNameParts(prev);
    return p && p.year === n.year ? undefined : n.year;
  };

  const handleDocNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = dropStaleTail(e.target, e.target.value, docNameTailRef);
    setDocNameSuggestionLen(0);
    const parts = parseDocNameParts(val);
    const newYear = yearAfterNameChange(dossier.docName || '', val);
    onChange({
      docName: val,
      ...(newYear ? { year: newYear } : {}),
      ...(parts?.hoso ? { hoso: parts.hoso } : {}),
    });

    // ✅ Chỉ bật lại gợi ý khi người dùng GÕ THÊM ký tự (insert).
    // Xoá bớt (deleteContentBackward/Forward) thì giữ nguyên trạng thái ngưng.
    const inputType = (e.nativeEvent as InputEvent).inputType || '';
    const isInserting =
      inputType === 'insertText' ||
      inputType === 'insertCompositionText' ||
      inputType === 'insertFromPaste' ||
      inputType === '';
    if (isInserting) {
      docNameSuppressRef.current = false;
    } else {
      docNameSuppressRef.current = true;
      return;
    }

    if (docNameSuggestionTimerRef.current) clearTimeout(docNameSuggestionTimerRef.current);
    docNameSuggestionTimerRef.current = setTimeout(() => {
      computeDocNameSuggestion(val);
    }, SUGGESTION_DELAY_MS);
  };

  const handleDocNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab' && docNameSuggestionLen > 0) {
      e.preventDefault();
      setDocNameSuggestionLen(0);
      docNameSuppressRef.current = true;
      const input = e.currentTarget;
      const endPos = input.value.length;
      requestAnimationFrame(() => input.setSelectionRange(endPos, endPos));
      const acceptedTab = parseDocNameParts(input.value);
      const tabYear = yearAfterNameChange(input.value.slice(0, input.value.length - docNameSuggestionLen), input.value);
      if (acceptedTab) onChange({ ...(tabYear ? { year: tabYear } : {}), ...(acceptedTab.hoso ? { hoso: acceptedTab.hoso } : {}) });
      if (onLearnDocName && input.value.trim()) onLearnDocName(input.value.trim());
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      docNameSuppressRef.current = true;
      if (docNameSuggestionTimerRef.current) clearTimeout(docNameSuggestionTimerRef.current);
      if (docNameSuggestionLen > 0) {
        const currentVal = dossier.docName || '';
        const typed = currentVal.slice(0, currentVal.length - docNameSuggestionLen);
        onChange({ docName: typed });
        setDocNameSuggestionLen(0);
        const input = e.currentTarget;
        requestAnimationFrame(() => input.setSelectionRange(typed.length, typed.length));
      }
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      docNameSuppressRef.current = true;
      if (docNameSuggestionTimerRef.current) clearTimeout(docNameSuggestionTimerRef.current);
      setDocNameSuggestionLen(0);
      return;
    }
    if (e.key === 'Enter' && docNameSuggestionLen > 0) {
      e.preventDefault();
      setDocNameSuggestionLen(0);
      const acceptedEnter = parseDocNameParts(dossier.docName || '');
      const enterYear = yearAfterNameChange((dossier.docName || '').slice(0, (dossier.docName || '').length - docNameSuggestionLen), dossier.docName || '');
      if (acceptedEnter) onChange({ ...(enterYear ? { year: enterYear } : {}), ...(acceptedEnter.hoso ? { hoso: acceptedEnter.hoso } : {}) });
      if (onLearnDocName && (dossier.docName || '').trim()) {
        onLearnDocName((dossier.docName || '').trim());
      }
      e.currentTarget.blur();
      return;
    }
  };

  const handleDocNameBlur = () => {
    setDocNameSuggestionLen(0);
    docNameSuppressRef.current = false;
    const currentVal = dossier.docName || '';
    const trimmed = currentVal.trim();
    if (trimmed !== currentVal) {
      onChange({ docName: trimmed });
    }
    if (onLearnDocName && trimmed) {
      onLearnDocName(trimmed);
    }
  };

  // ===== Suffix mapping (giữ nguyên) =====
  useEffect(() => {
    const currentTpl = dossier.no_tpl ? '' : (dossier.tpl_part || '');
    const tplChanged = currentTpl !== prevTplRef.current;
    prevTplRef.current = currentTpl;

    if (tplChanged) {
      suffixManuallyEditedRef.current = false;
    }

    if (!currentTpl) {
      if (dossier.suffix_default) {
        onChange({ suffix_default: '' });
      }
      return;
    }

    const matchingSuffixes = config.suffixItems.filter(
      (it) => it.templateRef === currentTpl
    );

    if (matchingSuffixes.length === 0) {
      if (dossier.suffix_default) {
        onChange({ suffix_default: '' });
      }
      return;
    }

    const currentSuffix = dossier.suffix_default;
    const isCurrentValid = matchingSuffixes.some((s) => s.code === currentSuffix);

    // ✅ Loại VB không đổi và ký hiệu đang chọn vẫn còn hợp lệ → giữ nguyên,
    // không ghi đè lựa chọn của người dùng chỉ vì config.suffixItems vừa đổi
    // (ví dụ vừa thêm/sửa ký hiệu khác trong cùng nhóm).
    if (!tplChanged && isCurrentValid) return;

    const lastUsed = lastUsedSuffixRef.current[currentTpl];
    const targetSuffix = lastUsed && matchingSuffixes.some((s) => s.code === lastUsed)
      ? lastUsed
      : matchingSuffixes[0].code;

    // ✅ Trường hợp bug bạn gặp: tpl KHÔNG đổi nhưng suffix hiện tại đang
    // rỗng/không hợp lệ (do lúc trước nhóm này chưa có ký hiệu nào), và giờ
    // vừa có ký hiệu mới được thêm vào → tự điền NGAY, không cần đổi qua
    // loại khác rồi quay lại mới chịu cập nhật.
    if (!isCurrentValid) {
      onChange({ suffix_default: targetSuffix });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dossier.tpl_part, dossier.no_tpl, config.suffixItems]);

  useEffect(() => {
    if (dossier.tpl_part && dossier.suffix_default) {
      lastUsedSuffixRef.current[dossier.tpl_part] = dossier.suffix_default;
    }
  }, [dossier.suffix_default, dossier.tpl_part]);

  const handleTplSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    // Thứ tự danh mục do người dùng tự sắp xếp trong khung quản lý — KHÔNG tự đổi.
    // Giá trị rỗng = "Không có loại văn bản" (giữ nguyên tpl_part cũ để lần sau chọn lại cho nhanh)
    if (e.target.value === '') onChange({ no_tpl: true });
    else onChange({ tpl_part: e.target.value, no_tpl: false });
  };

  const handleSuffixChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    suffixManuallyEditedRef.current = true;
    onChange({ suffix_default: e.target.value });
  };

  const effectiveTpl = dossier.no_tpl ? '' : dossier.tpl_part;
  const availableSuffixes: SuffixItem[] = (effectiveTpl
    ? config.suffixItems.filter((it) => it.templateRef === effectiveTpl)
    : []);

  const hasNoSuffixForTpl = effectiveTpl && availableSuffixes.length === 0;

  // ===== Gõ nhanh ký hiệu ngay tại đây (Enter): có rồi thì chọn, chưa có thì thêm vào bộ học + chọn luôn =====
  const [quickSuffix, setQuickSuffix] = useState('');
  const suffixKey = (c: string) => c.trim().replace(/^[\s/-]+/, '').replace(/\.+$/, '').replace(/\s*-\s*/g, '-').toLowerCase();
  const commitQuickSuffix = () => {
    const raw = quickSuffix.trim();
    if (!raw || !effectiveTpl) return;
    const k = suffixKey(raw);
    if (!k) return;
    const exist = availableSuffixes.find((x) => suffixKey(x.code) === k);
    suffixManuallyEditedRef.current = true;
    if (exist) {
      onChange({ suffix_default: exist.code });
    } else if (onQuickAddSuffix) {
      // Gõ toàn chữ thường (vd "qđ-ubnd") → viết hoa; có chữ hoa/thường lẫn (vd "TTr-VP") → giữ nguyên như bạn gõ
      const body = raw.replace(/^[\s/-]+/, '').replace(/[\s.]+$/, '');
      const fixed = body === body.toLowerCase() ? body.toUpperCase() : body;
      onQuickAddSuffix('/' + fixed, effectiveTpl);
    }
    setQuickSuffix('');
  };

  // ✅ LĂN CHUỘT chọn nhanh "Loại văn bản": lăn lên = mục trước, lăn xuống =
  // mục sau, lặp vòng (cuối danh sách lăn xuống -> về đầu, và ngược lại).
  const templateSelectRef = useRef<HTMLSelectElement>(null);
  const templatesLiveRef = useRef(config.templates);
  useEffect(() => { templatesLiveRef.current = config.templates; }, [config.templates]);
  const tplPartLiveRef = useRef(dossier.tpl_part);
  useEffect(() => { tplPartLiveRef.current = dossier.tpl_part; }, [dossier.tpl_part]);

  const stepTemplate = useCallback((step: 1 | -1) => {
    const list = templatesLiveRef.current;
    if (list.length === 0) return;
    const current = (tplPartLiveRef.current && list.includes(tplPartLiveRef.current))
      ? tplPartLiveRef.current
      : list[0];
    const curIdx = list.indexOf(current);
    const nextIdx = (curIdx + step + list.length) % list.length;
    onChange({ tpl_part: list[nextIdx], no_tpl: false });
  }, [onChange]);

  useEffect(() => {
    return attachSelectWheel(
      templateSelectRef.current,
      () => stepTemplate(-1),
      () => stepTemplate(1),
    );
  }, [stepTemplate]);

  // ✅ LĂN CHUỘT chọn nhanh "Ký hiệu văn bản": chỉ lăn trong danh sách ký
  // hiệu thuộc đúng "Loại văn bản" đang chọn (giữ đúng mapping), lặp vòng.
  const suffixSelectRef = useRef<HTMLSelectElement>(null);
  const availableSuffixesLiveRef = useRef(availableSuffixes);
  useEffect(() => { availableSuffixesLiveRef.current = availableSuffixes; }, [availableSuffixes]);
  const suffixDefaultLiveRef = useRef(dossier.suffix_default);
  useEffect(() => { suffixDefaultLiveRef.current = dossier.suffix_default; }, [dossier.suffix_default]);

  const stepSuffix = useCallback((step: 1 | -1) => {
    const list = availableSuffixesLiveRef.current;
    if (list.length === 0) return;
    const curIdx = list.findIndex((s) => s.code === suffixDefaultLiveRef.current);
    const nextIdx = curIdx === -1
      ? (step === 1 ? 0 : list.length - 1)
      : (curIdx + step + list.length) % list.length;
    suffixManuallyEditedRef.current = true;
    onChange({ suffix_default: list[nextIdx].code });
  }, [onChange]);

  useEffect(() => {
    return attachSelectWheel(
      suffixSelectRef.current,
      () => stepSuffix(-1),
      () => stepSuffix(1),
    );
  }, [stepSuffix]);

  return (
    <div className="rounded-xl p-3.5 mb-3.5 no-print bg-white border border-slate-200 border-l-4 border-l-indigo-500 shadow-sm">
      <div>
        <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-slate-200">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
            <Scroll className="w-4 h-4 text-indigo-600" />
            Thông tin hồ sơ
          </span>
        </div>

        {/* ✅ TÊN HỒ SƠ — INLINE SUGGESTION */}
        <div className="mb-3">
          <div className="flex items-center justify-between mb-1">
            <label className="block text-[11px] font-bold text-slate-700">
              Tên hồ sơ:
            </label>
            {docNameSuggestionLen > 0 && (
              <span className="text-[10px] text-slate-500">
                <b className="text-indigo-600">Tab</b> · <b className="text-slate-600">Esc</b>
              </span>
            )}
          </div>
          <input
            id="input-dossier-name"
            ref={docNameRef}
            type="text"
            value={dossier.docName || ''}
            onChange={handleDocNameChange}
            onKeyDown={handleDocNameKeyDown}
            onBlur={handleDocNameBlur}
            onMouseUp={(e) => {
              const input = e.currentTarget;
              if (docNameSuggestionLen > 0 && input.selectionStart === input.selectionEnd) {
                setDocNameSuggestionLen(0);
              }
            }}
            onFocus={(e) => {
              if (docNameSuggestionLen === 0) selectAllIfKeyboardFocus(e.target);
            }}
            className="w-full px-2.5 py-1.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            placeholder="Nhập tên hồ sơ..."
            spellCheck={false}
          />
          {dossier.importedFileName && (
            <p className="text-[10px] italic text-slate-400 mt-1">
              Đã nhập từ hồ sơ: {dossier.importedFileName}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-1">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Số hồ sơ:
            </label>
            <input
              id="input-dossier-hoso"
              ref={hosoRef}
              type="text"
              value={dossier.hoso}
              onChange={(e) => onChange({ hoso: e.target.value })}
              onFocus={(e) => { selectAllIfKeyboardFocus(e.target); setFocusedNumField('hoso'); }}
              onBlur={() => setTimeout(() => setFocusedNumField((f) => (f === 'hoso' ? null : f)), 120)}
              title="Lăn chuột để +/-1 (giữ Shift/Ctrl để ±10). Lăn xuống dưới 01 sẽ xoá về trống."
              className="w-full px-2.5 py-1.5 text-sm font-bold text-blue-900 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-center"
            />
            <NumPadPopover
              anchorRef={hosoRef}
              open={focusedNumField === 'hoso'}
              onKeyPress={(ch) => insertAtCursor(hosoRef.current, dossier.hoso, ch, (v) => onChange({ hoso: v }))}
            />
          </div>

          <div className="lg:col-span-1">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                Số năm:
              </label>
              {yearSuggestionLen > 0 && (
                <span className="text-[10px] text-slate-500">
                  <b className="text-indigo-600">Tab</b> · <b className="text-slate-600">Esc</b>
                </span>
              )}
            </div>
            <input
              id="input-dossier-year"
              ref={yearRef}
              type="text"
              value={dossier.year}
              onChange={handleYearChange}
              onKeyDown={handleYearKeyDown}
              onBlur={() => {
                handleYearBlur();
                setTimeout(() => setFocusedNumField((f) => (f === 'year' ? null : f)), 120);
              }}
              onMouseUp={(e) => {
                const input = e.currentTarget;
                if (yearSuggestionLen > 0 && input.selectionStart === input.selectionEnd) {
                  setYearSuggestionLen(0);
                }
              }}
              onFocus={(e) => {
                setFocusedNumField('year');
                if (yearSuggestionLen === 0) forceSelectAllOnFocus(e.target);
              }}
              className="w-full px-2.5 py-1.5 text-sm font-bold text-slate-800 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-center"
              spellCheck={false}
            />
            <NumPadPopover
              anchorRef={yearRef}
              open={focusedNumField === 'year'}
              onKeyPress={(ch) => insertAtCursor(yearRef.current, dossier.year, ch, handleYearNumPad)}
            />
          </div>

          <div className="lg:col-span-3">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                Tác giả văn bản:
              </label>
              {authorSuggestionLen > 0 && (
                <span className="text-[10px] text-slate-500">
                  <b className="text-indigo-600">Tab</b> · <b className="text-slate-600">Esc</b>
                </span>
              )}
            </div>
            <div className="relative">
              <input
                id="input-default-author"
                ref={authorRef}
                type="text"
                value={dossier.author_default}
                onChange={handleAuthorChange}
                onKeyDown={handleAuthorKeyDown}
                onBlur={handleAuthorBlur}
                onMouseUp={(e) => {
                  const input = e.currentTarget;
                  if (authorSuggestionLen > 0 && input.selectionStart === input.selectionEnd) {
                    setAuthorSuggestionLen(0);
                  }
                }}
                onFocus={(e) => {
                  if (authorSuggestionLen === 0) selectAllIfKeyboardFocus(e.target);
                }}
                className="w-full pl-2.5 pr-8 py-1.5 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Nhập tác giả..."
                spellCheck={false}
              />
              <HistoryDropdown
                id="btn-author-dropdown"
                noun="tác giả"
                items={authorHistory}
                current={dossier.author_default}
                onPick={(v) => {
                  authorSuppressRef.current = true;
                  setAuthorSuggestionLen(0);
                  onChange({ author_default: v });
                  // Kết thúc việc gõ ở ô này (để bộ học theo Tác giả xét lại giống lúc gõ xong rồi rời ô)
                  (document.activeElement as HTMLElement | null)?.blur?.();
                }}
                onRemove={(v) => onRemoveAuthor?.(v)}
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                Phòng ban:
              </label>
            </div>
            <div className="relative">
              <input
                id="input-default-author-dept"
                type="text"
                value={dossier.author_dept_default || ''}
                onChange={(e) => onChange({ author_dept_default: e.target.value })}
                onFocus={(e) => selectAllIfKeyboardFocus(e.target)}
                className="w-full pl-2.5 pr-8 py-1.5 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Văn phòng..."
                spellCheck={false}
              />
              <HistoryDropdown
                id="btn-dept-dropdown"
                noun="phòng ban"
                items={deptHistory}
                current={dossier.author_dept_default || ''}
                onPick={(v) => {
                  onChange({ author_dept_default: v });
                  (document.activeElement as HTMLElement | null)?.blur?.();
                }}
                onRemove={(v) => onRemoveDept?.(v)}
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                Loại văn bản:
              </label>
              {onOpenTemplates && (
                <button
                  type="button"
                  onClick={onOpenTemplates}
                  className="text-[10px] font-bold text-indigo-700 flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors active:scale-95"
                  title="Quản lý danh mục loại văn bản"
                >
                  <Plus className="w-3 h-3 text-indigo-600" />
                  <span>Mẫu VB</span>
                </button>
              )}
            </div>
            <select
              id="select-doc-template"
              ref={templateSelectRef}
              value={dossier.no_tpl ? '' : ((dossier.tpl_part && config.templates.includes(dossier.tpl_part)) ? dossier.tpl_part : (config.templates[0] || ''))}
              onChange={handleTplSelectChange}
              className="w-full px-2 py-1.5 text-xs sm:text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 cursor-pointer"
              title="Lăn chuột để chọn nhanh"
            >
              <option value="">— Không có Loại VB —</option>
              {config.templates.map((tpl, i) => (
                <option key={i} value={tpl}>
                  {tpl}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <label className="block text-[11px] font-bold text-slate-700">
                  Ký hiệu văn bản:
                </label>
                <label
                  className={`inline-flex items-center gap-1 text-[10px] font-bold select-none ${dossier.no_tpl || !dossier.tpl_part ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'} ${learnOn ? 'text-emerald-700' : 'text-slate-500'}`}
                  title={learnOn ? 'Đang tự học ký hiệu cho Loại VB này: học từ các dòng bạn thêm và hiện gợi ý dưới ô Trích yếu. Bỏ tick để tắt.' : 'Đang TẮT tự học cho Loại VB này (không học, không gợi ý). Tick để bật.'}
                >
                  <input
                    type="checkbox"
                    className="accent-emerald-600"
                    checked={learnOn}
                    disabled={!!dossier.no_tpl || !dossier.tpl_part}
                    onChange={(e) => setLearnOn(e.target.checked)}
                    data-testid="learn-toggle"
                  />
                  Tự học
                </label>
              </div>
              <button
                type="button"
                onClick={onOpenSuffixManager}
                className="text-[10px] font-bold text-indigo-700 flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors active:scale-95"
                title="Quản lý danh mục ký hiệu văn bản"
              >
                <Plus className="w-3 h-3 text-indigo-600" />
                <span>Ký hiệu VB</span>
              </button>
            </div>
            <select
              id="select-default-suffix"
              ref={suffixSelectRef}
              value={dossier.suffix_default || ''}
              onChange={handleSuffixChange}
              disabled={availableSuffixes.length === 0}
              className={`w-full px-2.5 py-1.5 text-xs sm:text-sm font-bold rounded-md border focus:ring-2 focus:ring-blue-500 cursor-pointer text-center ${
                availableSuffixes.length === 0
                  ? 'bg-slate-100 text-slate-400 border-slate-300 cursor-not-allowed'
                  : 'bg-white text-slate-800 border-slate-300 focus:border-blue-500'
              }`}
              title={hasNoSuffixForTpl ? 'Loại VB này chưa có ký hiệu. Bấm "+ Ký hiệu VB" để thêm.' : 'Lăn chuột để chọn nhanh'}
            >
              {availableSuffixes.length === 0 ? (
                <option value="" className="text-xs">— Chưa có ký hiệu —</option>
              ) : (
                <>
                  {!availableSuffixes.some((s) => s.code === dossier.suffix_default) && (
                    <option value="">— Chọn ký hiệu —</option>
                  )}
                  {availableSuffixes.map((s, i) => (
                    <option key={i} value={s.code}>
                      {s.code}
                    </option>
                  ))}
                </>
              )}
            </select>
            <input
              id="input-quick-suffix"
              type="text"
              list="datalist-quick-suffix"
              value={quickSuffix}
              onChange={(e) => setQuickSuffix(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitQuickSuffix(); } else if (e.key === 'Escape') setQuickSuffix(''); }}
              disabled={!effectiveTpl}
              placeholder={effectiveTpl ? '+ gõ ký hiệu rồi Enter (vd QĐ-UBND)' : 'Chọn Loại VB trước'}
              autoComplete="off"
              className="mt-1 w-full px-2 py-1 text-[11px] rounded-md border border-dashed border-indigo-300 bg-indigo-50/40 text-slate-800 placeholder:text-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400 disabled:opacity-50"
              title="Ký hiệu đã có thì chọn luôn, chưa có thì thêm vào bộ học đang chọn (đúng Loại VB) và dùng ngay"
            />
            <datalist id="datalist-quick-suffix">
              {availableSuffixes.map((x, i) => (<option key={i} value={x.code} />))}
            </datalist>
            {hasNoSuffixForTpl && (
              <p className="text-[9px] text-amber-700 mt-0.5 flex items-center gap-1 leading-tight">
                <TagIcon className="w-2.5 h-2.5" />
                Chưa có ký hiệu — gõ vào ô trên rồi Enter
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};