import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { AlertTriangle, Zap, Mic, MicVocal, Pencil } from 'lucide-react';
import { DocumentItem, DossierInfo, AppConfig } from '../types';
import {
  capitalizeQuotedPhrases,
  padZero,
  formatForTyping,
  extractLeadingNumber,
  validatePartialDate,
  composeDateString,
  parseDateParts,
  parsePageToken,
  validatePageRange,
  checkPageDuplicateOnInput,
  checkPageReverseOnInput,
  getSuggestedNextPage,
} from '../utils/textFormatter';
import { useSpeechRecognition, useContinuousSpeechPref } from '../utils/useSpeechRecognition';
import { SpeechListenFx } from './SpeechListenFx';
import { SpeechScrambleMirror } from './SpeechScrambleMirror';
import { useSpeechField } from '../utils/useSpeechField';
import type { SpeechSegment } from '../utils/useSpeechField';
import { useTextUndo } from '../utils/useTextUndo';
import { SuffixLearner } from '../utils/suffixLearner';
import { SuffixHintBar, SuffixNotice } from './SuffixHintBar';
import { NumPadPopover, insertAtCursor } from './NumPadPopover';
import { QuickFixPopover } from './QuickFixPopover';
import { SuggestionDropdown } from './SuggestionDropdown';
import { parseDictValue } from '../utils/dictSpacing';
import { selectAllIfKeyboardFocus, forceSelectAllOnFocus } from '../utils/inputFocus';

const SESSION_KEY_NEXT_DOC_NUM = 'next_doc_num_after_reset';
const SUGGESTION_DELAY_MS = 250;

function getDaysInMonth(month: number, yearStr?: string): number {
  const mm = ((month - 1) % 12 + 12) % 12 + 1;
  const yearNum = parseInt((yearStr || '').trim(), 10);
  const y = !isNaN(yearNum) && yearNum > 0 ? yearNum : new Date().getFullYear();
  return new Date(y, mm, 0).getDate();
}

// ============================================================
// ✅ GỢI Ý NỘI DUNG (Nội dung trích yếu) — nâng cao độ chính xác:
// - Chuẩn hoá khoảng trắng khi so khớp (không lệch vì dư/thiếu dấu cách).
// - Xếp hạng theo TẦN SUẤT dùng trước, MỚI DÙNG GẦN ĐÂY sau (tie-break).
// - Ưu tiên câu cùng "Loại văn bản" đang chọn trước, rồi mới tới toàn bộ.
// ============================================================
const MAX_NAME_SUGGESTIONS = 6;

function normalizeForMatch(s: string): string {
  return s.trim().replace(/\s+/g, ' ').toLowerCase();
}

interface NameStat {
  original: string;
  count: number;
  recentRank: number;
}

/** sequenceMostRecentFirst: mảng câu, câu dùng gần đây nhất đứng đầu. */
function buildNameStats(sequenceMostRecentFirst: string[]): Map<string, NameStat> {
  const stats = new Map<string, NameStat>();
  sequenceMostRecentFirst.forEach((raw, i) => {
    if (!raw) return;
    const trimmed = raw.trim().replace(/\s+/g, ' ');
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    const existing = stats.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      stats.set(key, { original: trimmed, count: 1, recentRank: i });
    }
  });
  return stats;
}

/** Trả về danh sách câu gốc khớp tiền tố q, xếp: tần suất giảm dần, rồi mới dùng gần đây trước. */
function rankMatches(stats: Map<string, NameStat>, q: string): string[] {
  const matches: NameStat[] = [];
  stats.forEach((stat) => {
    const key = stat.original.toLowerCase();
    if (key.startsWith(q) && key !== q) {
      matches.push(stat);
    }
  });
  matches.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.recentRank - b.recentRank;
  });
  return matches.map((m) => m.original);
}

interface FastInputBarProps {
  /** true khi có modal đang mở — ẩn các thanh gợi ý nổi (portal) để không đè lên modal. */
  modalOpen?: boolean;
  dossier: DossierInfo;
  config: AppConfig;
  items: DocumentItem[];
  onAddDocument: (doc: DocumentItem) => boolean;
  onUpdateConfig: (updated: Partial<AppConfig>) => void;
  onOpenWriteDict: () => void;
  onOpenSpeechDict: () => void;
  onShowToast?: (type: 'success' | 'error' | 'warning' | 'info', message: string, title?: string, durationMs?: number) => void;
  onChangeTplPart?: (newTpl: string) => void;
  /** Chỉ đổi trực tiếp Ký hiệu VB mặc định của hồ sơ (ô select "Ký hiệu văn bản") — dùng cho tính năng Từ khoá liên kết */
  onChangeSuffixPart?: (newSuffix: string) => void;
  resetToken?: number;
  onDayMonthChange?: (day: string, month: string) => void;
  /** Chỉ bộ học ký hiệu từ trích yếu — nguồn gợi ý/tự điền ký hiệu. Bỏ trống = tắt tính năng. */
  suffixLearner?: SuffixLearner;
  /** Gọi sau khi bộ học nhận thêm mẫu mới (để app lưu lại). */
  onSuffixLearned?: () => void;
}

/** "2017" → 2017; chuỗi rỗng / không phải năm → undefined. */
const parseYear = (text: string): number | undefined => {
  const n = Number(text.trim());
  return Number.isInteger(n) && n >= 1900 && n <= 2200 ? n : undefined;
};

export const FastInputBar: React.FC<FastInputBarProps> = ({
  modalOpen = false,
  dossier,
  config,
  items,
  onAddDocument,
  onUpdateConfig,
  onOpenWriteDict,
  onOpenSpeechDict,
  onShowToast,
  onChangeTplPart,
  onChangeSuffixPart,
  resetToken = 0,
  onDayMonthChange,
  suffixLearner,
  onSuffixLearned,
}) => {
  const [numPart, setNumPart] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const selectedTpl = (dossier.tpl_part && config.templates.includes(dossier.tpl_part))
    ? dossier.tpl_part
    : (config.templates[0] || '');
  const [namePart, setNamePart] = useState('');
  const [suggestionLen, setSuggestionLen] = useState(0);
  // ✅ Phần đuôi gợi ý chỉ để HIỂN THỊ (chữ mờ phủ lên ô) — KHÔNG ghi vào namePart/textarea.
  const [ghostTail, setGhostTail] = useState('');
  const [nameSuggestions, setNameSuggestions] = useState<string[]>([]);
  const [activeSuggIdx, setActiveSuggIdx] = useState(0);
  const [pageStart, setPageStart] = useState('01');
  const [pageEnd, setPageEnd] = useState('');
  const [pageEndSuggested, setPageEndSuggested] = useState(false);
  const [numEmptyIntent, setNumEmptyIntent] = useState(false);
  const [isDuplicateNum, setIsDuplicateNum] = useState(false);
  // ✅ Cho phép TẠM BỎ Loại VB / Ký hiệu VB cho RIÊNG dòng sắp thêm — dùng
  // cho các văn bản không có 1 trong 2 (hoặc cả 2) phần này, thay vì luôn
  // bị gán mặc định theo cấu hình hồ sơ.

  // ============================================================
  // ✅ GỢI Ý KÝ HIỆU TỪ BỘ HỌC  — áp dụng khi rời ô Trích yếu của dòng mới.
  // Đủ tin cậy thì gọi thẳng `onChangeSuffixPart` để ô "Ký hiệu văn bản" nhảy theo; chưa chắc thì chỉ hiện
  // thanh gợi ý. `scannedName` là Trích yếu tại lần dự đoán gần nhất — chỉ dự đoán lại khi Trích yếu đổi
  // (không "cãi" lại nếu người dùng chỉ đổi tay ô Ký hiệu).
  // ============================================================
  const [scannedName, setScannedName] = useState('');
  // Thông báo/gợi ý ký hiệu (nổi dưới ô trích yếu); chỉ hiện khi trích yếu chưa bị sửa so với lúc đoán.
  const [suffixNotice, setSuffixNotice] = useState<SuffixNotice | null>(null);
  // Khoá (Loại VB + trích yếu) đã được đối chiếu "khớp nguyên văn dòng cũ" — cùng quy tắc với `scannedName`:
  // đã báo/đã bấm tắt rồi thì chỉ báo lại khi trích yếu hoặc Loại VB thay đổi, không báo lại mỗi lần rời ô.
  const exactNoticedKeyRef = useRef('');

  // ✅ Ô số nào đang focus, để hiện đúng 1 NumPadPopover cạnh nó.
  const [focusedNumField, setFocusedNumField] = useState<'num' | 'day' | 'month' | 'ps' | 'pe' | null>(null);

  const suppressSuggestionRef = useRef(false);

  // ✅ Ctrl+Z / Ctrl+Y cho ô Trích yếu (mọi tầng)
  const nameUndo = useTextUndo(namePart, setNamePart, {
    onBeforeApply: () => {
      suppressSuggestionRef.current = true;
      setSuggestionLen(0);
      setNameSuggestions([]);
    },
  });
  const tabFromSuggestionRef = useRef(false);
  const aboutToAddRef = useRef(false);
  // Luôn trỏ tới hành động "Thêm" mới nhất (y hệt nút THÊM) để phím tắt F4 dùng được mà không bị cũ state.
  const triggerAddRef = useRef<() => void>(() => {});
  const justResetRef = useRef(false);

  const numRef = useRef<HTMLInputElement>(null);
  const dayRef = useRef<HTMLInputElement>(null);
  const monthRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLTextAreaElement>(null);
  const namePartRef = useRef('');
  useEffect(() => {
    namePartRef.current = namePart;
  }, [namePart]);
  const pageStartRef = useRef<HTMLInputElement>(null);
  const pageEndRef = useRef<HTMLInputElement>(null);

  const suggestionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typedBeforeSuggestionRef = useRef('');
  const typedQueryLenRef = useRef(0);

  const writeReplacementsRef = useRef<Record<string, string>>(config.writeReplacements || {});
  useEffect(() => {
    writeReplacementsRef.current = config.writeReplacements || {};
  }, [config.writeReplacements]);

  const speechReplacementsRef = useRef<Record<string, string>>(config.speechReplacements || {});
  const templatesForSpeechRef = useRef<string[]>(config.templates || []);
  templatesForSpeechRef.current = config.templates || [];
  useEffect(() => {
    speechReplacementsRef.current = config.speechReplacements || {};
  }, [config.speechReplacements]);

  useEffect(() => {
    if (!onChangeTplPart) return;
    if (config.templates.length === 0) return;
    const incoming = dossier.tpl_part?.trim();
    if (!incoming || !config.templates.includes(incoming)) {
      onChangeTplPart(config.templates[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dossier.tpl_part, config.templates]);

  // Đổi Loại VB hoặc danh mục ký hiệu (vd vừa thêm ký hiệu mới) → huỷ kết quả cũ để lần rời ô kế tiếp dự đoán lại.
  useEffect(() => {
    setScannedName('');
  }, [selectedTpl, config.suffixItems]);

  /** Khi rời ô Trích yếu: hỏi bộ học. Đủ tin cậy thì tự điền ký hiệu, chưa chắc thì chỉ hiện gợi ý. */
  const runSuffixScan = useCallback(() => {
    if (!suffixLearner || !selectedTpl) return;
    const current = namePart.trim();
    if (current === scannedName) return;
    setScannedName(current);
    if (!current) return;

    const prediction = suffixLearner.predict(selectedTpl, current, {
      year: parseYear(dossier.year),
      available: config.suffixItems.filter((s) => s.templateRef === selectedTpl),
    });
    if (!prediction) {
      // Giữ thông báo "khớp dòng cũ" của chính trích yếu này (vd dòng cũ không có ký hiệu nhưng đã tự điền tờ cuối).
      setSuffixNotice((prev) => (prev && prev.origin === 'exact' && prev.source === current ? prev : null));
      return;
    }
    // Luôn tự chọn ứng viên có % cao nhất (không còn phụ thuộc ngưỡng autoApply); các ứng viên còn lại vẫn hiện để đổi nhanh.
    const applied = prediction.code !== dossier.suffix_default;
    if (applied) onChangeSuffixPart?.(prediction.code);
    setSuffixNotice({
      source: current,
      origin: 'learned',
      detail: prediction.reasons.map((r) => `“${r.phrase}”`).join(' · '),
      candidates: prediction.candidates,
      applied,
      undoTo: applied ? dossier.suffix_default : undefined,
    });
  }, [
    suffixLearner,
    selectedTpl,
    namePart,
    scannedName,
    dossier.year,
    dossier.suffix_default,
    config.suffixItems,
    onChangeSuffixPart,
  ]);

  const existingNumsSet = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      const num = item.num_part.trim();
      if (num) set.add(num);
    }
    return set;
  }, [items]);

  useEffect(() => {
    const cleanNum = numPart.trim();
    setIsDuplicateNum(cleanNum ? existingNumsSet.has(cleanNum) : false);
  }, [numPart, existingNumsSet]);

  const [isPageOverlap, setIsPageOverlap] = useState(false);
  useEffect(() => {
    const cleanStart = pageStart.trim();
    if (!cleanStart || items.length === 0) {
      setIsPageOverlap(false);
      return;
    }
    const startNum = extractLeadingNumber(cleanStart);
    const lastItem = items[items.length - 1];
    const lastEndNum = extractLeadingNumber(lastItem.p_e?.trim() || lastItem.p_s?.trim() || '');
    setIsPageOverlap(startNum !== null && lastEndNum !== null && startNum <= lastEndNum);
  }, [pageStart, items]);

  useEffect(() => {
    if (onDayMonthChange) onDayMonthChange(day, month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, month]);

  useEffect(() => {
    if (resetToken === 0) return;

    justResetRef.current = true;
    setTimeout(() => { justResetRef.current = false; }, 0);

    const resetMode = sessionStorage.getItem('reset_mode');
    sessionStorage.removeItem('reset_mode');

    setNumPart('01');
    sessionStorage.removeItem(SESSION_KEY_NEXT_DOC_NUM);

    setPageStart('01');
    setPageEnd('');
    setPageEndSuggested(false);
    setNumEmptyIntent(false);
    aboutToAddRef.current = false;
    suppressSuggestionRef.current = false;
    tabFromSuggestionRef.current = false;

    if (resetMode === 'full') {
      if (config.templates.length > 0 && onChangeTplPart) {
        onChangeTplPart(config.templates[0]);
      }
      setDay('');
      setMonth('');
      setNamePart('');
      nameUndo.reset('');
      setSuggestionLen(0);
    } else if (resetMode === 'next_dossier') {
      setDay('');
      setMonth('');
      setNamePart('');
      nameUndo.reset('');
      setSuggestionLen(0);
    } else {
      setDay('');
      setMonth('');
      setNamePart('');
      nameUndo.reset('');
      setSuggestionLen(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetToken]);

  // ✅ Nhớ số dòng của lần trước để biết danh sách vừa "bị xoá hết" (có → rỗng)
  const prevItemsLenRef = useRef(items.length);

  useEffect(() => {
    const prevLen = prevItemsLenRef.current;
    prevItemsLenRef.current = items.length;

    if (justResetRef.current) {
      justResetRef.current = false;
      return;
    }

    if (items.length > 0) {
      const lastItem = items[items.length - 1];

      const lastNum = extractLeadingNumber(lastItem.num_part);
      if (lastNum !== null) {
        setNumPart(padZero(lastNum + 1, 2));
      }

      const lastEnd = lastItem.p_e?.trim() || lastItem.p_s?.trim();
      const lastEndNum = extractLeadingNumber(lastEnd);
      if (lastEndNum !== null) {
        const nextStart = lastEndNum + 1;
        setPageStart(padZero(nextStart, 2));
        setPageEnd('');
      } else {
        const suggested = getSuggestedNextPage(items, items.length);
        if (suggested !== null) {
          setPageStart(padZero(suggested, 2));
          setPageEnd('');
        }
      }

      let targetDay = lastItem.day || '';
      let targetMonth = lastItem.month || '';

      if (!targetDay && !targetMonth && lastItem.date) {
        const parsed = parseDateParts(lastItem.date);
        targetDay = parsed.day;
        targetMonth = parsed.month;
      }

      const dayInput = dayRef.current;
      const monthInput = monthRef.current;
      const dayIsFocused = dayInput && document.activeElement === dayInput;
      const monthIsFocused = monthInput && document.activeElement === monthInput;

      if (!dayIsFocused) setDay(targetDay ? padZero(targetDay, 2) : '');
      if (targetMonth && !monthIsFocused) setMonth(padZero(targetMonth, 2));
    } else {
      // ✅ Xoá hết danh sách → Số VB cũng về 01 (trước đây chỉ Tờ số về 01, Số VB kẹt ở số cũ).
      // Chỉ reset khi vừa chuyển từ "có dòng" sang "rỗng", để không đè số người dùng tự gõ khi danh sách đang rỗng.
      if (prevLen > 0) {
        setNumPart('01');
        setNumEmptyIntent(false);
      }
      setPageStart('01');
      setPageEnd('');
      setPageEndSuggested(false);
    }
  }, [items]);

  useEffect(() => {
    const ta = nameRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(Math.max(ta.scrollHeight, 38), 120) + 'px';
  }, [namePart]);

  useEffect(() => {
    return () => {
      if (suggestionTimerRef.current) {
        clearTimeout(suggestionTimerRef.current);
      }
    };
  }, []);

  const applySuggestionAt = useCallback((list: string[], idx: number) => {
    const val = typedBeforeSuggestionRef.current;
    const target = list[idx];
    if (!target) {
      setSuggestionLen(0);
      setGhostTail('');
      return;
    }
    let tail = target.slice(typedQueryLenRef.current);
    // Đã gõ sẵn dấu cách cuối ("đề ") mà đuôi gợi ý lại bắt đầu bằng dấu cách → bỏ bớt để khỏi hiện 2 cách.
    if (/\s$/.test(val)) tail = tail.replace(/^\s+/, '');
    // ✅ KHÔNG còn ghi đuôi gợi ý vào ô nhập (trước đây setNamePart(val + tail) rồi bôi đen):
    // bộ gõ tiếng Việt xoá/gõ lại ký tự nên đè lên phần bôi đen → mất dấu cách, dính chữ.
    setGhostTail(tail);
    setSuggestionLen(tail.length);
    setActiveSuggIdx(idx);
  }, []);

  const computeSuggestion = useCallback((inputValue: string) => {
    if (suppressSuggestionRef.current) {
      setNameSuggestions([]);
      setSuggestionLen(0);
      return;
    }

    const val = inputValue;

    if (!val.trim()) {
      setNameSuggestions([]);
      setSuggestionLen(0);
      return;
    }

    // ✅ Chỉ gợi ý khi đang gõ ở CUỐI ô (con trỏ ở cuối, không bôi đen). Nếu người dùng đã nháy chuột
    // vào giữa chữ / bấm mũi tên trong lúc chờ 250ms thì bỏ qua — nếu không, đuôi gợi ý bị nối vào
    // CUỐI chuỗi và con trỏ bị kéo nhảy xuống cuối, gõ tiếp sẽ ghi đè lên đuôi gợi ý.
    const taNow = nameRef.current;
    if (
      !taNow ||
      document.activeElement !== taNow ||
      taNow.value !== val || // giá trị đã đổi trong lúc chờ debounce → kết quả cũ, bỏ qua
      taNow.selectionStart !== taNow.value.length ||
      taNow.selectionEnd !== taNow.value.length
    ) {
      setNameSuggestions([]);
      setSuggestionLen(0);
      return;
    }

    typedBeforeSuggestionRef.current = val;
    const q = normalizeForMatch(val);
    typedQueryLenRef.current = q.length;

    const tierASeq = items
      .filter((it) => it.tpl_part === selectedTpl)
      .map((it) => it.name_part)
      .filter(Boolean)
      .reverse();
    const tierAStats = buildNameStats(tierASeq);
    const tierAMatches = rankMatches(tierAStats, q);

    const tierBSeq = [...items.map((it) => it.name_part).filter(Boolean)].reverse()
      .concat([...config.saved_names].reverse());
    const tierBStats = buildNameStats(tierBSeq);
    const tierBMatches = rankMatches(tierBStats, q).filter(
      (name) => !tierAMatches.some((a) => a.toLowerCase() === name.toLowerCase())
    );

    const combined = [...tierAMatches, ...tierBMatches].slice(0, MAX_NAME_SUGGESTIONS);

    if (namePartRef.current !== val) return;

    if (combined.length > 0) {
      setNameSuggestions(combined);
      applySuggestionAt(combined, 0);
    } else {
      setNameSuggestions([]);
      setSuggestionLen(0);
    }
  }, [items, config.saved_names, selectedTpl, applySuggestionAt]);

  const pageStartLiveRef = useRef(pageStart);
  useEffect(() => { pageStartLiveRef.current = pageStart; }, [pageStart]);

  const stepPageEnd = useCallback((step: 1 | -1, magnitude: number = 1) => {
    const startTrimmed = pageStartLiveRef.current.trim();
    const startNum = extractLeadingNumber(startTrimmed);
    if (startNum === null) return;

    setPageEnd((prev) => {
      const curTrimmed = prev.trim();
      const curNum = curTrimmed ? extractLeadingNumber(curTrimmed) : startNum;
      if (curNum === null) return prev;
      const next = curNum + step * magnitude;
      if (next <= startNum) return '';
      const width = Math.max(2, startTrimmed.length);
      return padZero(next, width);
    });
    setPageEndSuggested(false);
  }, []);

  const pageEndLiveRef = useRef(pageEnd);
  useEffect(() => { pageEndLiveRef.current = pageEnd; }, [pageEnd]);

  const attachNonPassiveWheel = (
    el: HTMLInputElement | null,
    onStepUp: (magnitude: number) => void,
    onStepDown: (magnitude: number) => void,
    canStepDown: () => boolean,
  ) => {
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
  };

  useEffect(() => {
    return attachNonPassiveWheel(
      pageEndRef.current,
      (m) => stepPageEnd(1, m),
      (m) => stepPageEnd(-1, m),
      () => !!pageEndLiveRef.current.trim(),
    );
  }, [stepPageEnd]);

  const numPartLiveRef = useRef(numPart);
  useEffect(() => { numPartLiveRef.current = numPart; }, [numPart]);

  const stepNumPart = useCallback((step: 1 | -1, magnitude: number = 1) => {
    setNumPart((prev) => {
      const trimmed = prev.trim();
      const curNum = trimmed ? extractLeadingNumber(trimmed) : 0;
      if (curNum === null) return prev;
      const next = curNum + step * magnitude;
      if (next < 1) return prev;
      const width = Math.max(2, trimmed.length || 2);
      return padZero(next, width);
    });
    setNumEmptyIntent(false);
  }, []);

  useEffect(() => {
    return attachNonPassiveWheel(
      numRef.current,
      (m) => stepNumPart(1, m),
      (m) => stepNumPart(-1, m),
      () => !!numPartLiveRef.current.trim(),
    );
  }, [stepNumPart]);

  const dayLiveRef = useRef(day);
  useEffect(() => { dayLiveRef.current = day; }, [day]);
  const monthLiveRef = useRef(month);
  useEffect(() => { monthLiveRef.current = month; }, [month]);

  const stepDay = useCallback((step: 1 | -1) => {
    const trimmedDay = dayLiveRef.current.trim();
    const trimmedMonth = monthLiveRef.current.trim();
    let curDay = trimmedDay ? parseInt(trimmedDay, 10) : 0;
    let curMonth = trimmedMonth ? parseInt(trimmedMonth, 10) : 1;
    if (curMonth < 1) curMonth = 1;
    if (curMonth > 12) curMonth = 12;

    const maxDay = getDaysInMonth(curMonth, dossier.year);
    let nextDay = curDay + step;

    if (nextDay < 1) {
      nextDay = maxDay;
    } else if (nextDay > maxDay) {
      nextDay = 1;
    }

    setDay(padZero(nextDay, 2));
  }, [dossier.year]);

  const stepMonth = useCallback((step: 1 | -1) => {
    const trimmedMonth = monthLiveRef.current.trim();
    const curMonth = trimmedMonth ? parseInt(trimmedMonth, 10) : 0;
    let nextMonth = curMonth + step;
    if (nextMonth < 1) {
      nextMonth = 12;
    } else if (nextMonth > 12) {
      nextMonth = 1;
    }
    setMonth(padZero(nextMonth, 2));

    const trimmedDay = dayLiveRef.current.trim();
    if (trimmedDay) {
      const curDay = parseInt(trimmedDay, 10);
      const maxDay = getDaysInMonth(nextMonth, dossier.year);
      if (curDay > maxDay) {
        setDay(padZero(maxDay, 2));
      }
    }
  }, [dossier.year]);

  useEffect(() => {
    return attachNonPassiveWheel(
      dayRef.current,
      () => stepDay(1),
      () => stepDay(-1),
      () => true,
    );
  }, [stepDay]);

  useEffect(() => {
    return attachNonPassiveWheel(
      monthRef.current,
      () => stepMonth(1),
      () => stepMonth(-1),
      () => true,
    );
  }, [stepMonth]);

  /**
   * ✅ Nếu Trích yếu gõ vào TRÙNG Y CHANG (không phân biệt hoa/thường, bỏ
   * khoảng trắng đầu/cuối) với 1 dòng ĐÃ NHẬP trước đó trong cùng đợt việc:
   * - Đoán luôn tờ số kết thúc theo đúng SỐ TỜ của dòng cũ (tính năng đã có).
   * - ✅ MỚI: tự nhảy luôn về ĐÚNG Ký hiệu VB mà dòng cũ đó đang dùng.
   * Việc này ưu tiên CAO HƠN bộ học vì đây là khớp NGUYÊN VĂN với 1 văn bản
   * có thật đã nhập trong đợt này.
   * Trả về true nếu đã tìm thấy dòng trùng y chang (dù có đổi được ký hiệu
   * hay không), để nơi gọi biết mà BỎ QUA bước hỏi bộ học phía sau.
   */
  const applyPageEndPrediction = useCallback((confirmedName: string): boolean => {
    // (Dự đoán tờ số kết thúc / ký hiệu theo dòng đã nhập: mở cho mọi người dùng)

    const nameLower = confirmedName.trim().toLowerCase();
    if (!nameLower) {
      exactNoticedKeyRef.current = '';
      return false;
    }
    const exactKey = `${selectedTpl}|${nameLower}`;

    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      // Mỗi Loại VB có danh mục ký hiệu riêng, không học/khớp lẫn nhau → chỉ xét dòng cùng Loại VB.
      if (it.tpl_part !== selectedTpl) continue;
      if ((it.name_part || '').trim().toLowerCase() === nameLower) {
        // Đã đối chiếu (và báo) cho đúng nội dung + Loại VB này rồi: im lặng, không ghi đè lựa chọn tay của người dùng.
        // Chỉ coi là "đã chốt ký hiệu theo dòng cũ" khi dòng cũ CÓ ký hiệu; dòng cũ trống ký hiệu thì để bộ học xử lý.
        const settlesSuffix = !!it.suffix_part;
        if (exactNoticedKeyRef.current === exactKey) return settlesSuffix;
        exactNoticedKeyRef.current = exactKey;
        // Ghi lại những gì app vừa tự gán để báo cho người dùng (không âm thầm).
        let pageNote = '';
        if (!pageEnd.trim()) {
          const s = parseInt(it.p_s || '', 10);
          const e = parseInt(it.p_e || it.p_s || '', 10);
          if (!isNaN(s) && !isNaN(e) && e >= s) {
            const pageCount = e - s + 1;
            const curStart = parseInt(pageStart.trim(), 10);
            if (!isNaN(curStart) && pageCount > 1) {
              const predictedEnd = curStart + pageCount - 1;
              setPageEnd(padZero(predictedEnd, 2));
              setPageEndSuggested(true);
              pageNote = `tờ cuối tự điền ${padZero(predictedEnd, 2)}`;
            }
          }
        }
        // ✅ Tự nhảy Ký hiệu VB y hệt dòng cũ (ưu tiên cao hơn bộ học).
        const suffixChanged = !!it.suffix_part && it.suffix_part !== dossier.suffix_default;
        if (suffixChanged) onChangeSuffixPart?.(it.suffix_part);
        // ✅ Luôn báo khi khớp nguyên văn — kể cả khi ký hiệu đã trùng sẵn (không đổi gì) —
        // để người dùng biết app ĐÃ đối chiếu và gán, không phải bỏ qua.
        if (it.suffix_part || pageNote) {
          setSuffixNotice({
            source: confirmedName.trim(),
            origin: 'exact',
            detail: ['khớp 100% dòng đã nhập', suffixChanged ? '' : it.suffix_part ? 'ký hiệu giữ nguyên' : '', pageNote]
              .filter(Boolean)
              .join(' · '),
            candidates: it.suffix_part ? [{ code: it.suffix_part, share: 1 }] : [],
            applied: true,
            undoTo: suffixChanged ? dossier.suffix_default : undefined,
          });
        }
        return settlesSuffix;
      }
    }
    exactNoticedKeyRef.current = '';
    return false;
  }, [items, pageStart, pageEnd, dossier.suffix_default, onChangeSuffixPart, selectedTpl]);

  useEffect(() => {
    if (!pageEndSuggested) return;
    pageEndRef.current?.select();
  }, [pageEndSuggested, pageEnd]);

  const acceptSuggestion = useCallback((idxOverride?: number) => {
    const idx = idxOverride ?? activeSuggIdx;
    const target = nameSuggestions[idx];
    if (!target) return;
    setNamePart(target);
    setSuggestionLen(0);
    setNameSuggestions([]);
    setActiveSuggIdx(0);
    suppressSuggestionRef.current = true;
    tabFromSuggestionRef.current = true;
    requestAnimationFrame(() => {
      const ta = nameRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(target.length, target.length);
      }
    });
    applyPageEndPrediction(target);
  }, [nameSuggestions, activeSuggIdx, applyPageEndPrediction]);

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (nameUndo.handleKeyDown(e)) return;

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (nameSuggestions.length > 1) {
        e.preventDefault();
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = (activeSuggIdx + dir + nameSuggestions.length) % nameSuggestions.length;
        applySuggestionAt(nameSuggestions, nextIdx);
        return;
      }
    }

    if (e.key === 'Tab') {
      if (suggestionLen > 0) {
        e.preventDefault();
        e.stopPropagation();
        acceptSuggestion();
        return;
      }

      if (tabFromSuggestionRef.current) {
        tabFromSuggestionRef.current = false;
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      suppressSuggestionRef.current = true;
      if (suggestionLen > 0) {
        setSuggestionLen(0);
        setNameSuggestions([]);
      }
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete') {
      suppressSuggestionRef.current = true;
      setSuggestionLen(0);
      setNameSuggestions([]);
      return;
    }

    if (e.key === ' ' || e.key === 'Spacebar') {
      const input = e.currentTarget;
      const val = input.value;
      const cursorPos = input.selectionStart || 0;
      const textBefore = val.slice(0, cursorPos);
      const textBeforeLower = textBefore.toLowerCase();

      const dict: Record<string, string> = writeReplacementsRef.current || {};
      let bestMatch: { key: string; value: string } | null = null;
      // ✅ FIX: chỉ khớp khi từ khoá bắt đầu ĐÚNG RANH GIỚI TỪ (đầu chuỗi,
      // hoặc sau dấu cách/xuống dòng/dấu câu) — tránh khớp lem vào GIỮA
      // 1 từ/cụm đã có trước đó, vốn là nguyên nhân gây dính chữ kiểu
      // "Phụ TráchKế toán" (khớp "kế" lấn vào ngay sau "Trách" không có
      // ranh giới, ăn luôn khoảng trắng phía trước).
      const isWordChar = (ch: string) => /[\p{L}\p{N}_]/u.test(ch);

      for (const [key, value] of Object.entries(dict)) {
        if (!key || !value) continue;
        const keyLower = String(key).toLowerCase();
        if (textBeforeLower.endsWith(keyLower)) {
          const startPos = textBefore.length - keyLower.length;
          const charBefore = startPos > 0 ? textBefore[startPos - 1] : '';
          if (charBefore && isWordChar(charBefore)) continue; // dính vào giữa từ trước → bỏ qua
          if (!bestMatch || key.length > bestMatch.key.length) {
            bestMatch = { key: String(key), value: String(value) };
          }
        }
      }

      if (bestMatch) {
        const matched = bestMatch;
        e.preventDefault();
        const startIdx = textBefore.length - matched.key.length;
        // Mục từ điển có thể bật "bỏ cách đầu/cuối": đầu = nuốt khoảng trắng đứng trước cụm gõ;
        // cuối = KHÔNG chèn dấu cách tự động sau cụm thay thế (mặc định vẫn chèn 1 dấu cách).
        const mv = parseDictValue(matched.value);
        let headText = val.slice(0, startIdx);
        if (mv.tightLeft) headText = headText.replace(/[ \t]+$/, '');
        const tailSpace = mv.tightRight ? '' : ' ';
        const newVal = headText + mv.text + tailSpace + val.slice(cursorPos);
        if (suggestionTimerRef.current) {
          clearTimeout(suggestionTimerRef.current);
          suggestionTimerRef.current = null;
        }
        setNamePart(newVal);
        setSuggestionLen(0);
        suppressSuggestionRef.current = true;
        setTimeout(() => {
          const newPos = headText.length + mv.text.length + tailSpace.length;
          input.setSelectionRange(newPos, newPos);
        }, 10);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!numPart.trim()) setNumEmptyIntent(true);
      aboutToAddRef.current = true;
      handleAdd(!pageStart.trim(), !numPart.trim());
    }
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    speechField.markUserEdit(); // đang nghe mà gõ tay → giữ chữ của bạn, chỉ thay đoạn chữ tạm
    let val = e.target.value;

    // ✅ Vừa gõ dấu " (hoặc ”) đóng cụm → viết hoa chữ đầu cụm NGAY. Chỉ đổi hoa/thường nên độ dài
    // không đổi; chụp và khôi phục con trỏ để không bị nhảy.
    const typedData = (e.nativeEvent as InputEvent).data;
    if ((typedData === '"' || typedData === '”') && !(e.nativeEvent as InputEvent).isComposing) {
      const caret = e.target.selectionStart ?? val.length;
      const fixed = capitalizeQuotedPhrases(val, caret - 1);
      if (fixed !== val) {
        val = fixed;
        const ta = e.target;
        const fixedVal = fixed;
        requestAnimationFrame(() => {
          // Đã gõ thêm trong lúc chờ khung hình → không kéo con trỏ lùi lại (gây nuốt/nhảy chữ)
          if (ta.value !== fixedVal) return;
          try { ta.setSelectionRange(caret, caret); } catch { /* bỏ qua */ }
        });
      }
    }

    setNamePart(val);
    setSuggestionLen(0);
    setNameSuggestions([]);

    tabFromSuggestionRef.current = false;

    const inputType = (e.nativeEvent as InputEvent).inputType || '';
    const isInserting =
      inputType === 'insertText' ||
      inputType === 'insertCompositionText' ||
      inputType === 'insertFromPaste' ||
      inputType === '';

    if (isInserting) {
      suppressSuggestionRef.current = false;
    }

    if (suggestionTimerRef.current) {
      clearTimeout(suggestionTimerRef.current);
    }

    suggestionTimerRef.current = setTimeout(() => {
      computeSuggestion(val);
    }, SUGGESTION_DELAY_MS);
  };

  const handleDayChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 2) val = val.slice(0, 2);
    const num = parseInt(val, 10);
    if (num > 31) val = '31';
    setDay(val);

    if (val.length === 2) {
      monthRef.current?.focus();
      monthRef.current?.select();
    }
  };

  const handleMonthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 2) val = val.slice(0, 2);
    const num = parseInt(val, 10);
    if (num > 12) val = '12';
    setMonth(val);

    if (val.length === 2) {
      nameRef.current?.focus();
      nameRef.current?.select();
    }
  };

  const handleAdd = (forceEmptyPageStart: boolean = false, forceEmptyNumPart: boolean = false) => {
    const cleanNum = forceEmptyNumPart || numEmptyIntent
      ? ''
      : padZero(numPart.trim() || '01', 2);
    const formattedNum = cleanNum;

    const dayTrimmed = day.trim();
    const monthTrimmed = month.trim();
    const fullYear = dossier.year.trim(); // ✅ Năm trống thì để trống (không tự lấy năm hiện tại)

    if (dayTrimmed && !monthTrimmed) {
      if (onShowToast) {
        onShowToast('error', 'Đã nhập Ngày thì phải có Tháng đi kèm.', 'Thiếu Tháng', 5000);
      }
      aboutToAddRef.current = false;
      monthRef.current?.focus();
      monthRef.current?.select();
      return;
    }

    const cleanDay = dayTrimmed ? padZero(dayTrimmed, 2) : '';
    const cleanMonth = monthTrimmed ? padZero(monthTrimmed, 2) : '';

    if (cleanMonth) {
      const dateErr = validatePartialDate(cleanDay, cleanMonth, fullYear);
      if (dateErr) {
        if (onShowToast) onShowToast('error', dateErr, 'Ngày Tháng Không Hợp Lệ', 5000);
        aboutToAddRef.current = false;
        (cleanDay ? dayRef : monthRef).current?.focus();
        (cleanDay ? dayRef : monthRef).current?.select();
        return;
      }
    }

    const fullDate = composeDateString(cleanDay, cleanMonth, fullYear);

    let formattedName = namePart.trim();
    const cleanTpl = selectedTpl || config.templates[0] || '';

    if (formattedName) {
      formattedName = formatForTyping(formattedName, config.writeReplacements, { respectManualCase: true });
      if (!config.saved_names.includes(formattedName)) {
        onUpdateConfig({
          saved_names: [...config.saved_names, formattedName],
        });
      }
    }

    const pageStartTrimmed = pageStart.trim();
    if (pageStartTrimmed && !parsePageToken(pageStartTrimmed)) {
      if (onShowToast) {
        onShowToast('error', 'Tờ số phải có chứa số (vd 05, 17a)!', 'Lỗi Tờ Số', 5000);
      }
      aboutToAddRef.current = false;
      pageStartRef.current?.focus();
      pageStartRef.current?.select();
      return;
    }
    if (!pageStartTrimmed && !forceEmptyPageStart) {
      if (onShowToast) {
        onShowToast(
          'error',
          'Tờ số không được để trống! Vui lòng nhập tờ số cho văn bản.',
          'Lỗi Tờ Số',
          5000
        );
      }
      aboutToAddRef.current = false;
      pageStartRef.current?.focus();
      pageStartRef.current?.select();
      return;
    }
    const cleanPageStart = pageStartTrimmed ? padZero(pageStartTrimmed, 2) : '';
    const cleanPageEnd = cleanPageStart && pageEnd.trim() ? padZero(pageEnd.trim(), 2) : '';

    if (cleanPageStart) {
      const rangeErr = validatePageRange(cleanPageStart, cleanPageEnd);
      if (rangeErr) {
        if (onShowToast) onShowToast('error', `Tờ số không hợp lệ: ${rangeErr}`, 'Lỗi Tờ Số', 5000);
        aboutToAddRef.current = false;
        return;
      }

      const dupErr = checkPageDuplicateOnInput(cleanPageStart, cleanPageEnd, items, -1);
      if (dupErr) {
        if (onShowToast) onShowToast('error', dupErr, 'Trùng Tờ Số', 6000);
        aboutToAddRef.current = false;
        pageStartRef.current?.focus();
        pageStartRef.current?.select();
        return;
      }

      const revErr = checkPageReverseOnInput(cleanPageStart, items, items.length, true);
      if (revErr) {
        if (onShowToast) onShowToast('error', revErr, 'Ngược Tờ Số', 6000);
        aboutToAddRef.current = false;
        pageStartRef.current?.focus();
        pageStartRef.current?.select();
        return;
      }
    }

    const docItem: DocumentItem = {
      id: 'doc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      stt: items.length + 1,
      num_part: formattedNum,
      suffix_part: dossier.suffix_default || '/QĐ-UBND',
      date: fullDate,
      day: cleanDay,
      month: cleanMonth,
      tpl_part: cleanTpl,
      fix_part: '',
      name_part: formattedName,
      author: dossier.author_default || 'UBND',
      p_s: cleanPageStart,
      p_e: cleanPageEnd,
      note: '',
    };

    const added = onAddDocument(docItem);
    aboutToAddRef.current = false;
    if (!added) return;

    // Văn bản vừa nhập (người dùng đã xác nhận ký hiệu) cũng là dữ liệu để bộ học học thêm.
    if (suffixLearner?.isEnabled(cleanTpl) && formattedName && dossier.suffix_default) {
      const year = parseYear(fullYear);
      const sample = { n: formattedName, k: docItem.suffix_part, ...(year ? { y: year } : {}) };
      if (suffixLearner.learn(cleanTpl, [sample]) > 0) onSuffixLearned?.();
    }
    setSuffixNotice(null);
    exactNoticedKeyRef.current = '';

    const formattedNumAsNumber = extractLeadingNumber(formattedNum);
    if (formattedNumAsNumber !== null) {
      setNumPart(padZero(formattedNumAsNumber + 1, 2));
    } else {
      setNumPart('');
    }
    setNumEmptyIntent(false);

    const lastEnd = docItem.p_e?.trim() || docItem.p_s?.trim();
    if (lastEnd && /^\d+$/.test(lastEnd)) {
      const nextStart = parseInt(lastEnd, 10) + 1;
      setPageStart(padZero(nextStart, 2));
    } else {
      let foundNext = '';
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        const s = it.p_s?.trim() || '';
        const e = it.p_e?.trim() || '';
        const anchor = e || s;
        if (anchor && /^\d+$/.test(anchor)) {
          foundNext = padZero(parseInt(anchor, 10) + 1, 2);
          break;
        }
      }
      setPageStart(foundNext || '01');
    }
    setPageEnd('');
    setPageEndSuggested(false);

    setNamePart('');
    nameUndo.reset('');
    setSuggestionLen(0);
    suppressSuggestionRef.current = false;
    tabFromSuggestionRef.current = false;
    setScannedName('');
    nameRef.current?.focus();
  };

  // ============================================================
  // ✅ XỬ LÝ KẾT QUẢ GIỌNG NÓI — CHÈN TẠI ĐÚNG VỊ TRÍ CON TRỎ LÚC BẤM MIC
  // ============================================================
  //
  // Thay đổi so với phiên bản cũ:
  //  - Chèn tại vị trí con trỏ ĐÃ CHỤP lúc bấm nút Mic (useSpeechField),
  //    không phải vị trí con trỏ hiện tại lúc text về.
  //  - Nếu lúc bấm Mic đang BÔI ĐEN 1 đoạn → thay thế đoạn đó bằng text vừa nói.
  //  - Nếu KHÔNG bôi đen → chèn vào đúng con trỏ, tự thêm 1 space ở đầu/cuối
  //    khi cần (không thêm nếu đã có space sẵn, hoặc cạnh dấu câu).
  //  - Trim text vừa nói trước khi chèn để tránh dư space.
  //  - Sau khi chèn xong, đưa con trỏ về ngay sau đoạn vừa chèn.
  // ============================================================
  // Chữ đang nghe được ghi THẲNG vào ô (không còn bong bóng nhỏ); nghe xong thì thay đúng đoạn
  // chữ tạm đó bằng bản đã chọn phương án tốt nhất + sửa theo từ điển nói. Xem useSpeechField.
  // Đoạn chữ nói đang nằm trong ô — chỉ để vẽ hiệu ứng mã hoá (không phải nội dung).
  const [speechSeg, setSpeechSeg] = useState<SpeechSegment | null>(null);
  const speechField = useSpeechField({
    onSegment: setSpeechSeg,
    getValue: () => namePartRef.current,
    setValue: (v) => {
      namePartRef.current = v; // cập nhật ngay để lần chữ tạm kế tiếp đọc đúng giá trị
      setNamePart(v);
      setSuggestionLen(0);
      suppressSuggestionRef.current = true;
    },
    getReplacements: () => speechReplacementsRef.current || {},
    onWritten: (caret, isFinal) => {
      requestAnimationFrame(() => {
        const ta = nameRef.current;
        if (!ta) return;
        // Chữ tạm: chỉ đặt con trỏ khi ô đang được focus (không giành focus của ô khác lúc đang nói).
        if (!isFinal && document.activeElement !== ta) return;
        if (isFinal) ta.focus();
        const c = Math.min(caret, ta.value.length);
        try { ta.setSelectionRange(c, c); } catch { /* bỏ qua */ }
      });
    },
    onFinalText: (heard, formatted) => {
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
  } = useSpeechRecognition(speechField.onFinal, {
    // Nhiều phương án + chữ tạm ghi thẳng vào ô + gợi ý từ + nhận diện trên máy (nếu trình duyệt hỗ trợ).
    enhanced: true,
    continuous: speechContinuous,
    onInterim: speechField.onInterim,
    getContext: () => ({
      replacements: speechReplacementsRef.current || {},
      terms: templatesForSpeechRef.current || [],
    }),
  });

  useEffect(() => {
    if (speechError && onShowToast) {
      onShowToast('warning', speechError, 'Giọng Nói');
    }
  }, [speechError, onShowToast]);

  const handleToggleVoice = useCallback(() => {
    if (!isSpeechSupported) {
      if (onShowToast) {
        onShowToast('warning', 'Trình duyệt không hỗ trợ Web Speech API. Vui lòng mở bằng Google Chrome hoặc Microsoft Edge.', 'Chưa Hỗ Trợ Micro');
      }
      return;
    }

    if (isListening) {
      stopListening();
    } else {
      // ✅ CHỤP VỊ TRÍ CON TRỎ NGAY LÚC BẤM NÚT MIC — để text giọng nói về
      // sau đó sẽ chèn đúng chỗ này, dù trong lúc chờ người dùng có click
      // hay di chuyển con trỏ đi đâu.
      const ta = nameRef.current;
      if (ta) {
        speechField.setAnchor({
          start: ta.selectionStart ?? ta.value.length,
          end: ta.selectionEnd ?? ta.value.length,
        });
      } else {
        speechField.setAnchor(null);
      }

      startListening();
      if (onShowToast) {
        onShowToast('info', 'Đang nghe...', 'Micro Bật');
      }
    }
  }, [isSpeechSupported, isListening, startListening, stopListening, onShowToast, speechField]);

  triggerAddRef.current = () => {
    if (!numPart.trim()) setNumEmptyIntent(true);
    aboutToAddRef.current = true;
    handleAdd(!pageStart.trim(), !numPart.trim());
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // ✅ PHÍM TẮT F4 = THÊM (dùng để gán macro 1 nút). KHÔNG blur ô đang focus:
      //  - Đang có con trỏ ở ô nhập (Trích yếu, Số, Trang...) → hành xử y hệt bấm Enter trong ô đó:
      //    thêm ngay với ký hiệu ĐANG CHỌN, không kích hoạt onBlur nên không đoán/đè lại ký hiệu.
      //  - Không có con trỏ ở đâu (đã blur từ trước, vd sau khi nói xong) → thêm luôn như bấm nút THÊM
      //    (lúc ô Trích yếu rời focus thì việc đoán ký hiệu đã chạy từ trước rồi).
      // Phím Enter KHÔNG bị đổi gì.
      if (e.key === 'F4' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        e.preventDefault();
        if (e.repeat) return;
        if (document.querySelector('.fixed.inset-0:not(.pointer-events-none)')) return; // đang mở hộp thoại
        triggerAddRef.current();
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        // Đang mở hộp thoại (vd. bảng Sửa) → F2 thuộc về hộp thoại đó, không bật mic ngoài.
        if (document.querySelector('.fixed.inset-0:not(.pointer-events-none)')) return;
        handleToggleVoice();
      }
      // ✅ Phím tắt Ctrl+↑ / Ctrl+↓ — tăng/giảm Tờ số (ô cuối) thêm 1,
      // áp dụng cùng quy tắc với nút +/- và lăn chuột hiện có (stepPageEnd).
      if (e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        stepPageEnd(e.key === 'ArrowUp' ? 1 : -1, 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleToggleVoice, stepPageEnd]);

  return (
    <div className="rounded-xl p-3.5 mb-3.5 no-print bg-white border border-slate-200 border-l-4 border-l-indigo-500 shadow-sm">
      <div>
        <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded flex items-center justify-center bg-indigo-600 text-white">
              <Pencil className="w-3.5 h-3.5" />
            </div>
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Nội dung văn bản
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenWriteDict}
              className="order-2 text-[11px] px-2.5 py-1 rounded-md flex items-center gap-1.5 transition-colors font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200"
            >
              <Pencil className="w-3.5 h-3.5 text-indigo-600" />
              <span>Từ điển VIẾT</span>
            </button>

                          <button
                type="button"
                onClick={onOpenSpeechDict}
                className="order-1 text-[11px] px-2.5 py-1 rounded-md flex items-center gap-1.5 transition-colors font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200"
              >
                <MicVocal className="w-3.5 h-3.5 text-emerald-700" />
                <span>Từ điển NÓI</span>
              </button>
            
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
          <div className="md:col-span-1">
            <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
              Số VB:
              {isDuplicateNum && (
                <span title="Số văn bản này đã xuất hiện trong bảng!">
                  <AlertTriangle className="w-3 h-3 text-rose-600 inline" />
                </span>
              )}
            </label>
            <input
              id="input-doc-num"
              ref={numRef}
              type="text"
              value={numPart}
              onChange={(e) => {
                setNumPart(e.target.value);
                if (e.target.value.trim()) setNumEmptyIntent(false);
              }}
              onFocus={(e) => { selectAllIfKeyboardFocus(e.target); setFocusedNumField('num'); }}
              onBlur={() => {
                setTimeout(() => setFocusedNumField((f) => (f === 'num' ? null : f)), 120);
                const trimmed = numPart.trim();
                if (trimmed) {
                  setNumPart(padZero(trimmed, 2));
                  return;
                }
                if (items.length > 0) {
                  const lastItem = items[items.length - 1];
                  const lastNum = extractLeadingNumber(lastItem.num_part);
                  if (lastNum !== null) {
                    setNumPart(padZero(lastNum + 1, 2));
                    return;
                  }
                }
                setNumPart('01');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (!numPart.trim()) setNumEmptyIntent(true);
                  aboutToAddRef.current = true;
                  handleAdd(!pageStart.trim(), !numPart.trim());
                }
              }}
              className={`w-full px-2 text-center text-sm font-bold rounded-lg border transition-all h-[38px] ${
                isDuplicateNum
                  ? 'bg-rose-50 border-rose-400 text-rose-700 ring-2 ring-rose-200'
                  : 'bg-white border-blue-300 text-blue-900 focus:ring-2 focus:ring-blue-500'
              }`}
            />
                          <NumPadPopover
                anchorRef={numRef}
                open={focusedNumField === 'num'}
                onKeyPress={(ch) => insertAtCursor(numRef.current, numPart, ch, (v) => {
                  setNumPart(v);
                  if (v.trim()) setNumEmptyIntent(false);
                })}
              />
            
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Ngày / Tháng / {dossier.year || 'Năm'}:
            </label>
            <div className="flex items-center gap-1 bg-white border border-blue-300 rounded-lg h-[38px] px-1">
              <input
                id="input-doc-day"
                ref={dayRef}
                type="text"
                value={day}
                onChange={handleDayChange}
                onFocus={(e) => { forceSelectAllOnFocus(e.target); setFocusedNumField('day'); }}
                onBlur={() => setTimeout(() => setFocusedNumField((f) => (f === 'day' ? null : f)), 120)}
                className="w-1/2 text-center text-sm font-semibold text-slate-800 focus:outline-none focus:bg-blue-50 rounded h-full"
              />
                              <NumPadPopover
                  anchorRef={dayRef}
                  open={focusedNumField === 'day'}
                  onKeyPress={(ch) => insertAtCursor(dayRef.current, day, ch, (v) => handleDayChange({ target: { value: v } } as any))}
                />
              
              <span className="text-slate-400 font-bold">/</span>
              <input
                id="input-doc-month"
                ref={monthRef}
                type="text"
                value={month}
                onChange={handleMonthChange}
                onFocus={(e) => { forceSelectAllOnFocus(e.target); setFocusedNumField('month'); }}
                onBlur={() => setTimeout(() => setFocusedNumField((f) => (f === 'month' ? null : f)), 120)}
                className="w-1/2 text-center text-sm font-semibold text-slate-800 focus:outline-none focus:bg-blue-50 rounded h-full"
              />
                              <NumPadPopover
                  anchorRef={monthRef}
                  open={focusedNumField === 'month'}
                  onKeyPress={(ch) => insertAtCursor(monthRef.current, month, ch, (v) => handleMonthChange({ target: { value: v } } as any))}
                />
              
            </div>
          </div>

          <div className="md:col-span-7">
            <div className="flex items-center justify-between mb-1">
              <label className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-900">
                <span className="w-1 h-3.5 rounded-full bg-indigo-500" />
                Nội dung trích yếu:
              </label>
              <div className="flex items-center gap-3">
                {suggestionLen > 0 && (
                  <span className="text-[10px] text-slate-500">
                    <b className="text-indigo-600">Tab</b> để dùng
                    {nameSuggestions.length > 1 && (
                      <> · <b className="text-slate-600">↑↓</b> đổi gợi ý</>
                    )}
                    {' '}· <b className="text-slate-600">Esc</b> để bỏ qua
                  </span>
                )}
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
              </div>
            </div>
            <div className="relative flex items-end gap-1.5">
              <button
                id="btn-voice-input"
                type="button"
                onClick={handleToggleVoice}
                className={`w-[38px] h-[38px] rounded-lg border flex items-center justify-center transition-all shrink-0 cursor-pointer shadow-xs ${
                  isListening
                    ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600 ring-2 ring-rose-300'
                    : 'bg-white hover:bg-indigo-50 text-indigo-700 border-indigo-400 hover:border-indigo-500'
                }`}
                title={isListening ? 'Đang nghe giọng nói... Nhấn F2 để dừng' : 'Nhập bằng giọng nói (F2)'}
              >
                {isListening ? (
                  <Mic className="w-4 h-4 text-white" />
                ) : (
                  <Mic className="w-4 h-4 text-indigo-600" />
                )}
              </button>

              <div className="relative flex-1 rounded-lg">
                <SpeechListenFx active={isListening} interimText={interimText} />
                <textarea
                  id="input-doc-name"
                  ref={nameRef}
                  value={namePart}
                  onChange={handleNameChange}
                  onKeyDownCapture={(e) => {
                    if (e.key === 'Tab' && suggestionLen > 0) {
                      e.preventDefault();
                    }
                  }}
                  onKeyDown={handleNameKeyDown}
                  onMouseDown={() => {
                    if (suggestionTimerRef.current) {
                      clearTimeout(suggestionTimerRef.current);
                      suggestionTimerRef.current = null;
                    }
                  }}
                  onSelect={(e) => {
                    // Gợi ý chỉ có nghĩa khi con trỏ ở CUỐI ô — bấm/mũi tên/Home vào giữa chữ thì ẩn đi.
                    const ta = e.currentTarget;
                    if (
                      suggestionLen > 0 &&
                      (ta.selectionStart !== ta.value.length || ta.selectionEnd !== ta.value.length)
                    ) {
                      setSuggestionLen(0);
                      setNameSuggestions([]);
                    }
                  }}
                  onBlur={(e) => {
                    // ✅ Focus chỉ chuyển sang khung Quick Fix (vd: gõ "cụm thay thế đúng"
                    // trong form Thêm nhanh vào từ điển) → KHÔNG coi là rời ô Trích yếu,
                    // nên không đoán ký hiệu VB. Muốn đoán thì tự
                    // click lại ô Trích yếu rồi click ra ngoài.
                    const next = e.relatedTarget as HTMLElement | null;
                    if (next?.closest?.('[data-quickfix-popover]')) return;

                    // Nội dung ô giờ luôn là chữ thật đã gõ (gợi ý không nằm trong ô) → bỏ gợi ý khi rời ô.
                    setSuggestionLen(0);
                    setNameSuggestions([]);
                    if (namePart.trim()) {
                      const exactMatched = applyPageEndPrediction(namePart);
                      if (exactMatched) {
                        // ✅ Đã khớp NGUYÊN VĂN với 1 dòng cũ CÙNG Loại VB và dòng đó có ký hiệu → ký hiệu VB đã được
                        // áp theo dòng đó (ưu tiên cao nhất). Bỏ qua bộ học để không "cãi" lại.
                        // (Dòng cũ không có ký hiệu thì hàm trả false → rơi xuống bộ học bên dưới.)
                        return;
                      }
                    }
                    runSuffixScan();
                  }}
                  rows={1}
                  className="relative w-full px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 bg-gradient-to-b from-white to-indigo-50 border border-indigo-400 rounded-lg shadow-md shadow-indigo-200/70 ring-1 ring-indigo-200 speech-field focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-indigo-300/70 focus:border-indigo-400 resize-none leading-snug block transition-shadow"
                  style={{ minHeight: '38px', maxHeight: '120px', overflowY: 'auto' }}
                  placeholder="Nhập nội dung trích yếu..."
                  spellCheck={false}
                />
                <SpeechScrambleMirror
                  textareaRef={nameRef}
                  value={namePart}
                  segment={speechSeg}
                  listening={isListening}
                  onDone={() => setSpeechSeg(null)}
                  textClassName="px-3 py-2 text-xs sm:text-sm font-semibold leading-snug"
                />
                {suggestionLen > 0 && ghostTail && (
                  <div
                    aria-hidden
                    className="absolute inset-0 px-3 py-2 text-xs sm:text-sm font-semibold leading-snug whitespace-pre-wrap break-words pointer-events-none overflow-hidden border border-transparent rounded-lg"
                  >
                    <span className="text-transparent">{namePart}</span>
                    <span className="text-slate-400">{ghostTail}</span>
                  </div>
                )}
                                  <QuickFixPopover
                    textareaRef={nameRef}
                    value={namePart}
                    onChange={setNamePart}
                    disabled={suggestionLen > 0}
                    writeReplacements={config.writeReplacements}
                    speechReplacements={config.speechReplacements}
                    onAddDictEntry={(dict, key, val) => {
                      if (dict === 'write') {
                        onUpdateConfig({ writeReplacements: { ...config.writeReplacements, [key]: val } });
                      } else {
                        onUpdateConfig({ speechReplacements: { ...config.speechReplacements, [key]: val } });
                      }
                    }}
                  />
                
                {!modalOpen && nameSuggestions.length > 0 && suggestionLen > 0 && (
                  <SuggestionDropdown
                    anchorRef={nameRef}
                    items={nameSuggestions}
                    typed={typedBeforeSuggestionRef.current}
                    queryLen={typedQueryLenRef.current}
                    activeIdx={activeSuggIdx}
                    onHover={(i) => applySuggestionAt(nameSuggestions, i)}
                    onPick={(i) => acceptSuggestion(i)}
                  />
                )}
              </div>
              {!modalOpen && suffixNotice && suffixNotice.source === namePart.trim() && (
                <SuffixHintBar
                  anchorRef={nameRef}
                  notice={suffixNotice}
                  onPick={(code) => {
                    onChangeSuffixPart?.(code);
                    setSuffixNotice(null);
                  }}
                  onUndo={(code) => {
                    onChangeSuffixPart?.(code);
                    setSuffixNotice(null);
                  }}
                  onDismiss={() => setSuffixNotice(null)}
                />
              )}
            </div>
          </div>

          <div className="md:col-span-1">
            <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
              Tờ số:
              {isPageOverlap && (
                <span title="Trang đầu bị trùng/chồng lấn với tờ số của văn bản liền trước!">
                  <AlertTriangle className="w-3 h-3 text-rose-600 inline" />
                </span>
              )}
            </label>
            <div className={`flex items-center gap-0.5 rounded-lg h-[38px] px-1 border ${
              isPageOverlap ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-200' : 'bg-white border-blue-300'
            }`}>
              <input
                id="input-page-start"
                ref={pageStartRef}
                type="text"
                value={pageStart}
                onChange={(e) => {
                  setPageStart(e.target.value);
                }}
                onFocus={(e) => { forceSelectAllOnFocus(e.target); setFocusedNumField('ps'); }}
                onBlur={() => {
                  setTimeout(() => setFocusedNumField((f) => (f === 'ps' ? null : f)), 120);
                  if (aboutToAddRef.current) return;
                  const trimmed = pageStart.trim();
                  if (trimmed) {
                    setPageStart(padZero(trimmed, 2));
                    return;
                  }
                  if (items.length > 0) {
                    const lastItem = items[items.length - 1];
                    const lastEnd = lastItem.p_e?.trim() || lastItem.p_s?.trim();
                    const lastEndNum = extractLeadingNumber(lastEnd);
                    if (lastEndNum !== null) {
                      setPageStart(padZero(lastEndNum + 1, 2));
                      return;
                    }
                  }
                  setPageStart('01');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (!numPart.trim()) setNumEmptyIntent(true);
                    aboutToAddRef.current = true;
                    handleAdd(!pageStart.trim(), !numPart.trim());
                  }
                }}
                className="w-1/2 text-center text-xs font-bold text-slate-800 focus:outline-none focus:bg-blue-50 rounded h-full"
              />
                              <NumPadPopover
                  anchorRef={pageStartRef}
                  open={focusedNumField === 'ps'}
                  onKeyPress={(ch) => insertAtCursor(pageStartRef.current, pageStart, ch, setPageStart)}
                />
              
              <span className="text-slate-400 font-bold">-</span>
              <input
                id="input-page-end"
                ref={pageEndRef}
                type="text"
                value={pageEnd}
                onChange={(e) => {
                  setPageEnd(e.target.value);
                  setPageEndSuggested(false);
                }}
                onFocus={(e) => { forceSelectAllOnFocus(e.target); setFocusedNumField('pe'); }}
                onBlur={() => {
                  setTimeout(() => setFocusedNumField((f) => (f === 'pe' ? null : f)), 120);
                  if (pageEnd) setPageEnd(padZero(pageEnd.trim(), 2));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (!numPart.trim()) setNumEmptyIntent(true);
                    aboutToAddRef.current = true;
                    handleAdd(!pageStart.trim(), !numPart.trim());
                  }
                }}
                className="w-1/2 text-center text-xs font-bold text-slate-800 focus:outline-none focus:bg-blue-50 rounded h-full"
              />
                              <NumPadPopover
                  anchorRef={pageEndRef}
                  open={focusedNumField === 'pe'}
                  onKeyPress={(ch) => insertAtCursor(pageEndRef.current, pageEnd, ch, (v) => { setPageEnd(v); setPageEndSuggested(false); })}
                />
              
            </div>
          </div>

          <div className="md:col-span-1">
            <label className="block text-[11px] font-bold text-transparent mb-1 select-none">
              &nbsp;
            </label>
            <button
              id="btn-add-document"
              onMouseDown={() => {
                aboutToAddRef.current = true;
              }}
              onClick={() => {
                if (!numPart.trim()) setNumEmptyIntent(true);
                handleAdd(!pageStart.trim(), !numPart.trim());
              }}
              className="w-full text-white text-xs font-extrabold rounded-lg flex items-center justify-center gap-1 transition-colors h-[38px] tracking-wide active:scale-95 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 shadow-sm"
            >
              <Zap className="w-4 h-4" />
              <span>THÊM</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};