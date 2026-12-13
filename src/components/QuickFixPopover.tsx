import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookPlus, Ban, Undo2, ChevronDown, ChevronUp, Copy, ClipboardPaste, Eraser, X, Mic, PenLine } from 'lucide-react';
import {
  QUICK_FIX_ACTIONS,
  QUICK_CHARS,
  GROUP_LABELS,
  toAbbreviation,
  insertPunct,
  type PunctGap,
  QuickFixGroup,
} from '../utils/quickFixTransforms';
import { applyReplacements, collapseDoubleSlash, wrapSelection } from '../utils/textFormatter';
import { DictSpacing, NO_SPACING, encodeDictValue } from '../utils/dictSpacing';
import { SpacingToggles } from './SpacingToggles';

const COLLAPSE_KEY = 'quickfix_collapsed_v1';

/**
 * Phạm vi áp dụng của các nút sửa nhanh — TỰ ĐỘNG theo đúng thao tác chuột,
 * không còn 3 chip chọn phạm vi riêng:
 *  - Đang bôi đen 1 đoạn  → sửa ĐÚNG đoạn đó
 *  - Không bôi đen gì     → sửa CẢ NỘI DUNG trong ô
 */
type Scope = 'sel' | 'all';

interface Range {
  start: number;
  end: number;
}

type Field = 'main' | 'dict';

interface QuickFixPopoverProps {
  /** Ref của textarea Trích yếu */
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Giá trị hiện tại của ô (state ở component cha) */
  value: string;
  /** Gọi để cập nhật state ở component cha sau khi áp dụng 1 fix */
  onChange: (next: string) => void;
  writeReplacements?: Record<string, string>;
  speechReplacements?: Record<string, string>;
  /** Lưu 1 cặp sai→đúng vào ĐÚNG 1 trong 2 từ điển (Viết hoặc Nói) */
  onAddDictEntry?: (dict: 'write' | 'speech' | 'both', key: string, value: string) => void;
  /** Đoán chữ đang bôi đen là do GIỌNG NÓI nghe sai hay do GÕ TAY → chọn sẵn từ điển Nói / Viết cho đúng. */
  guessDictTarget?: (selected: string) => 'write' | 'speech';
  /** Tạm tắt thanh sửa nhanh (vd. ô đang hiện gợi ý tự hoàn thành) */
  disabled?: boolean;
}

/**
 * Thanh SỬA NHANH cho ô Trích yếu.
 *
 * ✅ Hiện NGAY khi click/focus vào ô (không cần bôi đen trước nữa).
 * ✅ Phạm vi áp dụng TỰ ĐỘNG theo thao tác chuột — không cần chọn riêng:
 *      • Bôi đen 1 đoạn → các nút sửa chỉ áp dụng cho ĐÚNG đoạn đó
 *      • Không bôi đen  → các nút sửa áp dụng cho CẢ nội dung trong ô
 *    Muốn chèn ký tự tại đúng vị trí thì đặt con trỏ ở đó (không bôi đen);
 *    muốn BỌC 1 đoạn vào cặp dấu ( ) [ ] “ ” thì bôi đen đoạn đó trước.
 * ✅ Hoàn tác ngay trong thanh (không cần Ctrl+Z) — thao tác hoàn toàn bằng chuột.
 * ✅ Gấp gọn lại thành 1 nút nhỏ nếu thấy vướng (ghi nhớ cho các lần sau).
 */
const KeySvg: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg
    viewBox="0 0 24 24"
    width="15"
    height="15"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);
/** ⌫ Backspace */
const BackspaceIcon = () => (
  <KeySvg>
    <path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7z" />
    <path d="M12 9.5l5 5M17 9.5l-5 5" />
  </KeySvg>
);
/** ␣ Space */
const SpaceIcon = () => (
  <KeySvg>
    <path d="M4 10v5h16v-5" />
  </KeySvg>
);
/** ⇥ Tab */
const TabIcon = () => (
  <KeySvg>
    <path d="M3 12h13M12 8l4 4-4 4M21 6v12" />
  </KeySvg>
);

export const QuickFixPopover: React.FC<QuickFixPopoverProps> = ({
  textareaRef,
  value,
  onChange,
  writeReplacements,
  speechReplacements,
  onAddDictEntry,
  guessDictTarget,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false); // người dùng bấm X → chỉ hiện lại ở lần focus sau
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [sel, setSel] = useState<Range>({ start: 0, end: 0 });
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [reflowTick, setReflowTick] = useState(0);

  const popRef = useRef<HTMLDivElement>(null);
  const anchorRectRef = useRef<DOMRect | null>(null);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  /** Ngăn xếp hoàn tác: ảnh chụp giá trị TRƯỚC mỗi lần bấm nút */
  const historyRef = useRef<{ value: string; sel: Range }[]>([]);
  const [historyLen, setHistoryLen] = useState(0);

  // form thêm nhanh vào từ điển
  const [dictFormOpen, setDictFormOpen] = useState(false);
  const [dictTarget, setDictTarget] = useState<'write' | 'speech' | 'both'>('write');
  /** true = app tự chọn theo cách nhập (đang gõ tay / đang nói); bạn bấm chọn tay thì thôi không tự đổi nữa. */
  const [dictTargetAuto, setDictTargetAuto] = useState(true);
  const [dictValue, setDictValue] = useState('');
  const [dictSpacing, setDictSpacing] = useState<DictSpacing>(NO_SPACING);
  const [dictMsg, setDictMsg] = useState('');

  // ✅ Thanh sửa nhanh có thể áp dụng cho 2 ô: 'main' = ô Trích yếu, 'dict' = ô "Nhập cụm thay thế đúng..."
  // trong form thêm từ điển. Ô nào đang có con trỏ thì các nút sửa nhanh tác động lên ô đó. Mỗi ô có
  // vùng chọn và ngăn xếp hoàn tác RIÊNG để không đè lên nhau.
  const [activeField, setActiveField] = useState<Field>('main');
  const dictInputRef = useRef<HTMLInputElement>(null);
  const [dictSel, setDictSel] = useState<Range>({ start: 0, end: 0 });
  const dictHistoryRef = useRef<{ value: string; sel: Range }[]>([]);
  const [dictHistoryLen, setDictHistoryLen] = useState(0);

  // ===================== Theo dõi con trỏ / vùng chọn =====================
  const syncSelection = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    setSel({ start: ta.selectionStart, end: ta.selectionEnd });
  }, [textareaRef]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return undefined;

    const onFocus = () => {
      setActiveField('main');
      setDismissed(false);
      if (!disabledRef.current) setOpen(true);
      syncSelection();
    };
    const onBlur = () => {
      // Bấm vào chính thanh sửa nhanh không làm mất focus (đã preventDefault),
      // nên blur ở đây = người dùng rời hẳn ô → đóng thanh.
      setTimeout(() => {
        if (document.activeElement !== ta && !popRef.current?.contains(document.activeElement)) {
          setOpen(false);
          setDictFormOpen(false);
        }
      }, 120);
    };
    const onSelChange = () => setTimeout(syncSelection, 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      else syncSelection();
    };

    ta.addEventListener('focus', onFocus);
    ta.addEventListener('blur', onBlur);
    ta.addEventListener('select', syncSelection);
    ta.addEventListener('mouseup', onSelChange);
    ta.addEventListener('click', onSelChange);
    ta.addEventListener('keyup', onKey);
    ta.addEventListener('input', syncSelection);
    // Con trỏ do code đặt (vd. sau khi nhập giọng nói xong) không phát sự kiện nào ở trên → theo dõi thêm selectionchange.
    const onDocSel = () => { if (document.activeElement === ta) syncSelection(); };
    document.addEventListener('selectionchange', onDocSel);
    if (document.activeElement === ta) onFocus();

    return () => {
      ta.removeEventListener('focus', onFocus);
      ta.removeEventListener('blur', onBlur);
      ta.removeEventListener('select', syncSelection);
      ta.removeEventListener('mouseup', onSelChange);
      ta.removeEventListener('click', onSelChange);
      ta.removeEventListener('keyup', onKey);
      ta.removeEventListener('input', syncSelection);
      document.removeEventListener('selectionchange', onDocSel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textareaRef.current, syncSelection]);

  // đổi vùng chọn → gấp form từ điển đang mở dở
  useEffect(() => {
    setDictFormOpen(false);
    setDictValue('');
    setDictMsg('');
    dictHistoryRef.current = [];
    setDictHistoryLen(0);
  }, [sel.start, sel.end]);

  // Mở form thêm từ điển: tự chọn Nói / Viết theo cách chữ đó được nhập (nghe nhầm → Nói, gõ sai → Viết)
  useEffect(() => {
    if (!dictFormOpen) { setDictTargetAuto(true); return; }
    if (!dictTargetAuto || !guessDictTarget) return;
    const selText = value.slice(sel.start, sel.end).trim();
    if (selText) setDictTarget(guessDictTarget(selText));
  }, [dictFormOpen, sel.start, sel.end]); // eslint-disable-line react-hooks/exhaustive-deps

  // Form từ điển đóng → quay về sửa ô Trích yếu, bỏ lịch sử hoàn tác của ô thay thế.
  useEffect(() => {
    if (!dictFormOpen) {
      setActiveField('main');
      dictHistoryRef.current = [];
      setDictHistoryLen(0);
    }
  }, [dictFormOpen]);

  const syncDictSel = useCallback(() => {
    const el = dictInputRef.current;
    if (!el) return;
    setDictSel({ start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 });
  }, []);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  // ===================== Vị trí =====================
  const visible = open && !disabled && !dismissed;

  useLayoutEffect(() => {
    if (!visible) return;
    const ta = textareaRef.current;
    if (!ta || !popRef.current) return;
    const rect = ta.getBoundingClientRect();
    anchorRectRef.current = rect;
    const popRect = popRef.current.getBoundingClientRect();
    // ✅ Khi hiện PHÍA TRÊN ô, nhích thêm 1 chút để không đè lẹm vào khung
    // nhập liệu bên dưới (8px trước đây bị coi là hơi sát).
    const gapAbove = 12;
    const gapBelow = 8;
    const roomAbove = rect.top - popRect.height - gapAbove >= 4;
    const top = roomAbove ? rect.top - popRect.height - gapAbove : rect.bottom + gapBelow;
    const left = Math.max(4, Math.min(rect.left, window.innerWidth - popRect.width - 8));
    setPos((prev) =>
      prev && Math.abs(prev.top - top) < 0.5 && Math.abs(prev.left - left) < 0.5 ? prev : { top, left },
    );
  }, [visible, collapsed, dictFormOpen, reflowTick, value, textareaRef]);

  useEffect(() => {
    if (!visible) return undefined;
    const onReflow = () => setReflowTick((t) => t + 1);
    window.addEventListener('scroll', onReflow, true);
    window.addEventListener('resize', onReflow);
    return () => {
      window.removeEventListener('scroll', onReflow, true);
      window.removeEventListener('resize', onReflow);
    };
  }, [visible]);

  // ===================== Phạm vi áp dụng — TỰ ĐỘNG =====================
  // hasSel / hasText = của ô TRÍCH YẾU (dùng cho nút "Thêm vào từ điển", "Sai:", lưu từ điển...).
  const hasSel = sel.end > sel.start;
  const hasText = value.trim().length > 0;

  // Ô đang được sửa: ô thay thế chỉ tính khi form từ điển đang mở VÀ con trỏ đang nằm trong ô đó.
  const editingDict = activeField === 'dict' && dictFormOpen && !!onAddDictEntry && hasSel;
  const curField: Field = editingDict ? 'dict' : 'main';
  const fieldValue = editingDict ? dictValue : value;
  const outerFieldSel = editingDict ? dictSel : sel;
  const fieldSel = outerFieldSel;
  const fieldHasSel = fieldSel.end > fieldSel.start;
  const fieldHasText = fieldValue.trim().length > 0;

  const scope: Scope = fieldHasSel ? 'sel' : 'all';

  const targetRange: Range | null =
    scope === 'sel' && fieldHasSel
      ? fieldSel
      : scope === 'all' && fieldHasText
      ? { start: 0, end: fieldValue.length }
      : null;

  const targetText = targetRange ? fieldValue.slice(targetRange.start, targetRange.end) : '';
  const canTransform = !!targetRange && targetText.trim().length > 0;

  // ===================== Thao tác =====================
  const pushHistory = (f: Field = curField) => {
    if (f === 'dict') {
      dictHistoryRef.current.push({ value: dictValue, sel: { ...dictSel } });
      if (dictHistoryRef.current.length > 30) dictHistoryRef.current.shift();
      setDictHistoryLen(dictHistoryRef.current.length);
      return;
    }
    historyRef.current.push({ value, sel: { ...sel } });
    if (historyRef.current.length > 30) historyRef.current.shift();
    setHistoryLen(historyRef.current.length);
  };

  /** Ghi giá trị mới vào đúng ô (ô thay thế → state nội bộ; ô Trích yếu → báo component cha). */
  const setFieldValue = (next: string, f: Field = curField) => {
    if (f === 'dict') setDictValue(next);
    else onChange(next);
  };

  const restoreCaret = (start: number, end: number, f: Field = curField) => {
    requestAnimationFrame(() => {
      if (f === 'dict') {
        const el = dictInputRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(start, end);
        setDictSel({ start, end });
        return;
      }
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(start, end);
      setSel({ start, end });
    });
  };

  const applyTransform = (fn: (s: string) => string) => {
    if (!targetRange || !canTransform) return;
    pushHistory();
    const fixed = fn(targetText);
    const next = fieldValue.slice(0, targetRange.start) + fixed + fieldValue.slice(targetRange.end);
    setFieldValue(next);
    // giữ đoạn vừa sửa ở trạng thái bôi đen để bấm tiếp nút khác
    restoreCaret(targetRange.start, targetRange.start + fixed.length);
  };

  // ✅ VIẾT TẮT (bật/tắt): lần 1 → ghép chữ cái đầu viết hoa; bấm lại ngay trên đoạn kết quả → trả về chữ gốc.
  const abbrRef = useRef<{ field: Field; start: number; original: string; result: string } | null>(null);
  const handleAbbrev = () => {
    if (!targetRange || !canTransform) return;
    const last = abbrRef.current;
    if (last && last.field === curField && last.start === targetRange.start && last.result === targetText) {
      abbrRef.current = null;
      applyTransform(() => last.original);
      flashMsg('✓ Đã trả lại chữ gốc');
      return;
    }
    const result = toAbbreviation(targetText);
    if (!result.trim() || result === targetText) {
      flashMsg('Không có gì để viết tắt');
      return;
    }
    abbrRef.current = { field: curField, start: targetRange.start, original: targetText, result };
    applyTransform(toAbbreviation);
  };

  const handleUndo = () => {
    let last: { value: string; sel: Range } | undefined;
    if (curField === 'dict') {
      last = dictHistoryRef.current.pop();
      setDictHistoryLen(dictHistoryRef.current.length);
    } else {
      last = historyRef.current.pop();
      setHistoryLen(historyRef.current.length);
    }
    if (!last) return;
    setFieldValue(last.value);
    restoreCaret(last.sel.start, last.sel.end);
  };

  const insertChar = (ch: string, wrap?: [string, string], spacing?: { before: PunctGap; after: PunctGap }) => {
    pushHistory();
    // Đọc con trỏ THẬT của ô lúc bấm (state có thể cũ nếu con trỏ vừa được code đặt lại).
    const liveTa = !editingDict ? textareaRef.current : null;
    const fieldSel = liveTa && liveTa.value === fieldValue
      ? { start: liveTa.selectionStart ?? outerFieldSel.start, end: liveTa.selectionEnd ?? outerFieldSel.end }
      : outerFieldSel;
    if (wrap) {
      const r = wrapSelection(fieldValue, fieldSel.start, fieldSel.end, wrap[0], wrap[1]);
      setFieldValue(r.text);
      if (r.caret !== undefined) restoreCaret(r.caret, r.caret);
      else restoreCaret(r.selStart, r.selEnd);
      return;
    }
    if (spacing) {
      const r = insertPunct(fieldValue, fieldSel.start, fieldSel.end, ch, spacing);
      setFieldValue(r.text);
      restoreCaret(r.caret, r.caret);
      return;
    }
    const next = fieldValue.slice(0, fieldSel.start) + ch + fieldValue.slice(fieldSel.end);
    setFieldValue(next);
    const caret = fieldSel.start + ch.length;
    restoreCaret(caret, caret);
  };

  const handleCopy = () => {
    const text = fieldHasSel ? fieldValue.slice(fieldSel.start, fieldSel.end) : fieldValue;
    if (!text) return;
    navigator.clipboard?.writeText(text).then(
      () => flashMsg('✓ Đã chép'),
      () => flashMsg('Không chép được'),
    );
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      pushHistory();
      const next = fieldValue.slice(0, fieldSel.start) + text + fieldValue.slice(fieldSel.end);
      setFieldValue(next);
      restoreCaret(fieldSel.start + text.length, fieldSel.start + text.length);
    } catch {
      flashMsg('Trình duyệt chặn dán');
    }
  };

  const handleClearAll = () => {
    if (!fieldValue) return;
    pushHistory();
    setFieldValue('');
    restoreCaret(0, 0);
  };

  // ===== Phím ảo cho thao tác bằng chuột: Backspace / Space / Tab =====
  const handleBackspace = () => {
    const el: HTMLTextAreaElement | HTMLInputElement | null = editingDict ? dictInputRef.current : textareaRef.current;
    const s0 = el ? el.selectionStart ?? fieldSel.start : fieldSel.start;
    const e0 = el ? el.selectionEnd ?? fieldSel.end : fieldSel.end;
    if (s0 === e0 && s0 === 0) return;
    pushHistory();
    const from = s0 === e0 ? s0 - 1 : s0;
    setFieldValue(fieldValue.slice(0, from) + fieldValue.slice(e0));
    restoreCaret(from, from);
  };

  const handleSpace = () => insertChar(' ');

  // Tab = chuyển con trỏ sang ô kế tiếp (giống bấm phím Tab).
  const handleTabKey = () => {
    if (editingDict) return; // ô thay thế nằm trong thanh này, không có "ô kế tiếp" để nhảy tới
    const ta = textareaRef.current;
    if (!ta) return;
    const FOCUSABLE =
      'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]';
    const all = Array.from(document.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.tabIndex >= 0 && !popRef.current?.contains(el) && el.offsetParent !== null,
    );
    const idx = all.indexOf(ta);
    const next = idx >= 0 ? all[idx + 1] : undefined;
    if (!next) return;
    next.focus();
    if (next instanceof HTMLInputElement) next.select();
  };

  const [flash, setFlash] = useState('');
  const flashMsg = (m: string) => {
    setFlash(m);
    setTimeout(() => setFlash(''), 1600);
  };

  // ✅ SOÁT LẠI theo từ điển NÓI / VIẾT (đoạn bôi đen, hoặc cả ô nếu không bôi đen).
  // Chỉ chạy bước thay thế theo từ điển (không chạy cả quy trình nhận diện giọng nói) nên
  // không làm hỏng chữ hoa / dấu câu đã sửa tay. Dùng từ điển MỚI NHẤT (kể cả mục vừa thêm).
  const handleRecheckDict = (dict: 'write' | 'speech') => {
    const d = dict === 'write' ? writeReplacements : speechReplacements;
    if (editingDict || !d || !targetRange || !canTransform) return; // không soát từ điển lên chính ô thay thế
    // Mục XOÁ TỪ chỉ có ở từ điển NÓI.
    const opts = { allowDeletes: dict === 'speech' };
    const fixed = collapseDoubleSlash(applyReplacements(targetText, d, opts));
    if (fixed === targetText) {
      flashMsg(dict === 'write' ? 'Từ điển Viết: không có gì cần thay' : 'Từ điển Nói: không có gì cần thay');
      return;
    }
    applyTransform((t) => collapseDoubleSlash(applyReplacements(t, d, opts)));
    flashMsg(dict === 'write' ? '✓ Đã soát theo từ điển Viết' : '✓ Đã soát theo từ điển Nói');
  };

  const handleSaveDictEntry = () => {
    const rawSel = hasSel ? value.slice(sel.start, sel.end) : targetText;
    const k = rawSel.trim().toLocaleLowerCase('vi-VN');
    const v = dictValue.trim();
    if (!k || !v || !onAddDictEntry) return;
    // Giá trị lưu kèm cờ bỏ khoảng cách đầu/cuối (nếu có bật).
    const stored = encodeDictValue(v, dictSpacing);
    const alreadyThere = dictTarget === 'both'
      ? writeReplacements?.[k] === stored && speechReplacements?.[k] === stored
      : (dictTarget === 'write' ? writeReplacements : speechReplacements)?.[k] === stored;
    if (!alreadyThere) onAddDictEntry(dictTarget, k, stored);

    // ✅ Áp dụng LUÔN mục vừa lưu vào TOÀN BỘ ô (mọi chỗ khớp), không chỉ đoạn đang bôi đen.
    // Nếu đoạn bôi đen nằm lọt giữa 1 từ (không khớp nguyên từ) thì thay thẳng đúng đoạn đó.
    {
      const whole = applyReplacements(value, { [k]: stored });
      if (whole !== value) {
        pushHistory('main');
        onChange(whole);
        restoreCaret(whole.length, whole.length, 'main');
      } else if (hasSel) {
        const lead = rawSel.match(/^\s*/)?.[0] ?? '';
        const trail = rawSel.match(/\s*$/)?.[0] ?? '';
        const replaced = (dictSpacing.tightLeft ? '' : lead) + v + (dictSpacing.tightRight ? '' : trail);
        if (replaced !== rawSel) {
          pushHistory('main');
          onChange(value.slice(0, sel.start) + replaced + value.slice(sel.end));
          restoreCaret(sel.start, sel.start + replaced.length, 'main');
        }
      }
    }
    setDictMsg(alreadyThere ? '✓ Đã có sẵn — đã áp dụng' : '✓ Đã lưu & áp dụng');
    setDictValue('');
    dictHistoryRef.current = [];
    setDictHistoryLen(0);
    setDictSpacing(NO_SPACING);
    setTimeout(() => setDictMsg(''), 1800);
  };

  // ✅ CẤM TỪ NHANH (chỉ từ điển NÓI): lưu đoạn đang chọn thành mục XOÁ TỪ (giá trị rỗng) và xoá luôn các chỗ
  // khớp nguyên từ trong ô. Nếu đoạn chọn nằm lọt giữa 1 từ thì chỉ xoá đúng đoạn đó (mục trong từ điển vẫn chỉ
  // xoá khi là từ nguyên vẹn nên không làm hỏng từ khác).
  const handleBanWord = () => {
    const rawSel = hasSel ? value.slice(sel.start, sel.end) : targetText;
    const k = rawSel.trim().toLocaleLowerCase('vi-VN');
    if (!k || !onAddDictEntry) return;
    const alreadyThere = !!speechReplacements && speechReplacements[k] === '';
    if (!alreadyThere) onAddDictEntry('speech', k, '');
    const whole = applyReplacements(value, { [k]: '' }, { allowDeletes: true });
    if (whole !== value) {
      pushHistory('main');
      onChange(whole);
      restoreCaret(whole.length, whole.length, 'main');
    } else if (hasSel) {
      const lead = rawSel.match(/^\s*/)?.[0] ?? '';
      const next = value.slice(0, sel.start) + lead + value.slice(sel.end).replace(/^\s+/, '');
      pushHistory('main');
      onChange(next);
      restoreCaret(sel.start + lead.length, sel.start + lead.length, 'main');
    }
    setDictMsg(alreadyThere ? '✓ Đã cấm từ này từ trước — đã xoá' : '✓ Đã cấm từ & xoá khỏi ô');
    setTimeout(() => setDictMsg(''), 1800);
  };

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      const next = !c;
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        /* bỏ qua */
      }
      return next;
    });
  };

  // Khi mới hiện, chưa đo được vị trí → vẫn render nhưng ẩn (visibility) để
  // useLayoutEffect đo đúng chiều cao thật rồi mới đặt vị trí, tránh nháy hình.
  if (!visible) return null;

  const stop = (e: React.MouseEvent) => e.preventDefault();

  const actionsByGroup = (g: QuickFixGroup) => QUICK_FIX_ACTIONS.filter((a) => a.group === g);

  const iconBtn = (
    key: string,
    title: string,
    onClick: () => void,
    icon: React.ReactNode,
    enabled = true,
    tone: 'slate' | 'blue' | 'rose' = 'slate',
    compact = false,
  ) => (
    <button
      key={key}
      type="button"
      title={title}
      disabled={!enabled}
      onMouseDown={stop}
      onClick={onClick}
      className={`${compact ? 'w-6' : 'w-7'} h-7 flex items-center justify-center rounded-md border transition-all active:scale-90 ${
        !enabled
          ? 'text-slate-300 bg-slate-50 border-slate-100 cursor-not-allowed'
          : tone === 'blue'
          ? 'text-blue-600 bg-blue-50 border-blue-100 hover:bg-blue-100'
          : tone === 'rose'
          ? 'text-rose-600 bg-rose-50 border-rose-100 hover:bg-rose-100'
          : 'text-slate-600 bg-slate-50 border-slate-200 hover:bg-slate-200'
      }`}
    >
      {icon}
    </button>
  );

  return createPortal(
    <div
      ref={popRef}
      data-quickfix-popover="1"
      onMouseDown={stop}
      style={{
        position: 'fixed',
        top: Math.max(pos?.top ?? 4, 4),
        left: pos?.left ?? 4,
        zIndex: 9999,
        width: collapsed ? 'auto' : 320,
        visibility: pos ? 'visible' : 'hidden',
      }}
      className="rounded-xl border border-slate-200 bg-white/95 backdrop-blur-md shadow-lg shadow-slate-900/10 animate-[quickFixIn_0.14s_ease-out] select-none"
    >
      <style>{`@keyframes quickFixIn { from { opacity: 0; transform: translateY(-3px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }`}</style>

      {collapsed ? (
        <button
          type="button"
          onMouseDown={stop}
          onClick={toggleCollapsed}
          title="Mở thanh sửa nhanh"
          className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-50 rounded-xl"
        >
          ⚡ Sửa nhanh <ChevronDown className="w-3.5 h-3.5" />
        </button>
      ) : (
        <>
          {/* ===== Hàng đầu: phạm vi áp dụng + tiện ích ===== */}
          <div className="flex items-center gap-1 px-2 py-1.5 border-b border-slate-100 bg-slate-50/70 rounded-t-xl">
            <span className="text-[9px] font-bold uppercase tracking-wide text-slate-400 mr-0.5">
              {editingDict
                ? fieldHasSel
                  ? 'Ô thay thế · đoạn chọn'
                  : 'Ô thay thế · cả ô'
                : hasSel
                ? 'Sửa đoạn đang chọn'
                : 'Sửa cả ô'}
            </span>
            <div className="ml-auto flex items-center gap-1">
              {iconBtn('undo', 'Hoàn tác thao tác vừa rồi', handleUndo, <Undo2 className="w-3.5 h-3.5" />, (editingDict ? dictHistoryLen : historyLen) > 0, 'blue')}
              {iconBtn('collapse', 'Thu gọn thanh', toggleCollapsed, <ChevronUp className="w-3.5 h-3.5" />)}
              {iconBtn('close', 'Đóng (bấm lại vào ô để mở)', () => setDismissed(true), <X className="w-3.5 h-3.5" />)}
            </div>
          </div>

          {/* ===== Xem trước đoạn sẽ bị sửa ===== */}
          <div className="px-2 pt-1.5 pb-0.5">
            <div className="flex items-center gap-1 text-[10px]">
              <span className="text-slate-400 shrink-0">Đoạn sẽ sửa:</span>
              {canTransform ? (
                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 font-semibold truncate" title={targetText}>
                  {targetText.length > 46 ? targetText.slice(0, 46) + '…' : targetText}
                </span>
              ) : (
                <span className="text-slate-400 italic">
                  {fieldHasText ? 'không có chữ nào để sửa' : 'ô đang trống — chỉ chèn được ký tự'}
                </span>
              )}
              {flash && <span className="ml-auto text-emerald-600 font-semibold">{flash}</span>}
            </div>
          </div>

          {/* ===== Các nhóm nút biến đổi (không hiện tên nhóm — gọn) ===== */}
          <div className="px-2 pb-1.5 space-y-1.5">
            {(['case', 'format'] as QuickFixGroup[]).map((g, i) => (
              <div
                key={g}
                title={GROUP_LABELS[g]}
                className={`flex flex-wrap items-center justify-center gap-1 ${
                  i > 0 ? 'pt-1.5 border-t border-slate-100' : ''
                }`}
              >
                {actionsByGroup(g).map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    title={canTransform ? action.title : 'Cần có chữ để sửa — bôi đen 1 đoạn hoặc để trống để sửa cả ô'}
                    disabled={!canTransform}
                    onMouseDown={stop}
                    onClick={() => applyTransform(action.apply)}
                    className={`px-2 py-[3px] text-[10px] font-semibold rounded-md border transition-all whitespace-nowrap ${
                      canTransform
                        ? 'text-slate-700 bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 active:scale-95'
                        : 'text-slate-300 bg-slate-50 border-slate-100 cursor-not-allowed'
                    }`}
                  >
                    {action.label}
                  </button>
                ))}
                {g === 'case' && (
                  <button
                    type="button"
                    title={
                      canTransform
                        ? 'Viết tắt: lấy chữ cái đầu mỗi từ, viết hoa, ghép dính (bấm lại để trả về chữ gốc)'
                        : 'Cần có chữ để viết tắt — bôi đen 1 đoạn hoặc để trống để sửa cả ô'
                    }
                    disabled={!canTransform}
                    onMouseDown={stop}
                    onClick={handleAbbrev}
                    className={`px-2 py-[3px] text-[10px] font-semibold rounded-md border transition-all whitespace-nowrap ${
                      canTransform
                        ? 'text-amber-700 bg-amber-50 border-amber-200 hover:bg-amber-100 hover:border-amber-300 active:scale-95'
                        : 'text-slate-300 bg-slate-50 border-slate-100 cursor-not-allowed'
                    }`}
                  >
                    Viết tắt
                  </button>
                )}
                {g === 'format' && (
                  <>
                    {([
                      ['speech', Mic, 'Soát lại theo từ điển NÓI (đoạn bôi đen, hoặc cả ô nếu không bôi đen)'],
                      ['write', PenLine, 'Soát lại theo từ điển VIẾT (đoạn bôi đen, hoặc cả ô nếu không bôi đen)'],
                    ] as const).map(([dk, Icon, ttl]) => {
                      const dict = dk === 'write' ? writeReplacements : speechReplacements;
                      const ok = canTransform && !!dict && !editingDict;
                      return (
                        <button
                          key={dk}
                          type="button"
                          title={
                            editingDict
                              ? 'Không dùng được cho ô thay thế (chỉ soát nội dung Trích yếu)'
                              : ok
                              ? ttl
                              : 'Cần có chữ để soát — bôi đen 1 đoạn hoặc để trống để soát cả ô'
                          }
                          aria-label={ttl}
                          disabled={!ok}
                          onMouseDown={stop}
                          onClick={() => handleRecheckDict(dk)}
                          className={`flex items-center justify-center w-7 h-[22px] rounded-md border transition-all ${
                            ok
                              ? 'text-slate-700 bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 active:scale-95'
                              : 'text-slate-300 bg-slate-50 border-slate-100 cursor-not-allowed'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            ))}

            {/* ===== Chèn ký tự (luôn dùng được, kể cả ô trống) ===== */}
            <div className="pt-1.5 border-t border-slate-100 space-y-1" title="Chèn — bấm để chèn · bôi đen rồi bấm ( hoặc “ để bọc">
              {/* ===== Hàng trên: cặp bọc “ ” ( ) — dùng nhiều nên to hơn, chia đôi chiều ngang ===== */}
              <div className="grid grid-cols-2 gap-1.5">
                {QUICK_CHARS.filter((c) => c.group === 'wrap').map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    title={c.wrap && fieldHasSel ? `Bọc đoạn đang chọn vào ${c.label}` : c.title}
                    onMouseDown={stop}
                    onClick={() => insertChar(c.insert, c.wrap)}
                    className="min-w-0 h-9 text-[16px] font-bold rounded-lg border transition-all active:scale-95 text-indigo-700 bg-indigo-50 border-indigo-200 hover:bg-indigo-100 hover:border-indigo-300"
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              {/* ===== Hàng dưới: các dấu câu , . ; : - / — chia đều ===== */}
              <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${QUICK_CHARS.filter((c) => c.group === 'punct').length}, minmax(0, 1fr))` }}>
                {QUICK_CHARS.filter((c) => c.group === 'punct').map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    title={c.title}
                    onMouseDown={stop}
                    onClick={() => insertChar(c.insert, undefined, c.spacing)}
                    className="min-w-0 h-7 text-[13px] font-bold rounded-md border transition-all active:scale-90 text-slate-700 bg-white border-slate-200 hover:bg-slate-100 hover:border-slate-300"
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* ===== Hàng cuối: từ điển + clipboard ===== */}
          <div className="flex items-center gap-1 px-2 py-1.5 border-t border-slate-100 bg-slate-50/70 rounded-b-xl">
            {onAddDictEntry && (
              <button
                type="button"
                title={hasSel ? 'Lưu đoạn đang bôi đen vào từ điển (sai → đúng)' : 'Bôi đen đoạn sai trước, rồi bấm để lưu vào từ điển'}
                disabled={!hasSel}
                onMouseDown={stop}
                onClick={() => setDictFormOpen((o) => !o)}
                className={`flex min-w-0 items-center gap-1 px-2 h-7 text-[10px] font-bold rounded-md border transition-all ${
                  !hasSel
                    ? 'text-slate-300 bg-slate-50 border-slate-100 cursor-not-allowed'
                    : dictFormOpen
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'text-blue-700 bg-white border-blue-200 hover:bg-blue-50'
                }`}
              >
                <BookPlus className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Thêm vào từ điển</span>
              </button>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {iconBtn('bksp', 'Backspace — xoá ký tự trước con trỏ (hoặc đoạn đang chọn)', handleBackspace, <BackspaceIcon />, fieldHasText, 'slate', true)}
              {iconBtn('space', 'Space — chèn dấu cách', handleSpace, <SpaceIcon />, true, 'slate', true)}
              {iconBtn('tab', editingDict ? 'Tab — không dùng cho ô thay thế' : 'Tab — chuyển sang ô kế tiếp', handleTabKey, <TabIcon />, !editingDict, 'slate', true)}
              <span className="mx-0.5 h-4 w-px bg-slate-200" />
              {iconBtn('copy', fieldHasSel ? 'Chép đoạn đang chọn' : 'Chép toàn bộ nội dung', handleCopy, <Copy className="w-3.5 h-3.5" />, fieldHasText, 'slate', true)}
              {iconBtn('paste', 'Dán từ clipboard vào vị trí con trỏ', handlePaste, <ClipboardPaste className="w-3.5 h-3.5" />, true, 'slate', true)}
              {iconBtn('clear', 'Xoá trắng cả ô (hoàn tác được)', handleClearAll, <Eraser className="w-3.5 h-3.5" />, fieldHasText, 'rose', true)}
            </div>
          </div>

          {/* ===== Form thêm nhanh vào từ điển ===== */}
          {dictFormOpen && onAddDictEntry && hasSel && (
            <div className="px-2 pb-2 pt-1.5 border-t border-slate-100 space-y-1.5">
              <div className="flex items-center gap-1 text-[10px] text-slate-500">
                <span>Sai:</span>
                <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold truncate max-w-[150px]">
                  {value.slice(sel.start, sel.end)}
                </span>
                <span>{dictTarget === 'speech' ? '→ Đúng (hoặc bấm Cấm từ):' : '→ Đúng:'}</span>
              </div>
              <input
                ref={dictInputRef}
                autoFocus
                type="text"
                value={dictValue}
                onChange={(e) => {
                  setDictValue(e.target.value);
                  setDictSel({ start: e.target.selectionStart ?? 0, end: e.target.selectionEnd ?? 0 });
                }}
                onFocus={() => {
                  setActiveField('dict');
                  syncDictSel();
                }}
                onBlur={() => {
                  // Rời hẳn ô thay thế (không sang Trích yếu / không bấm trong thanh) → đóng thanh như khi rời ô Trích yếu.
                  setTimeout(() => {
                    const ae = document.activeElement;
                    if (ae !== dictInputRef.current && ae !== textareaRef.current && !popRef.current?.contains(ae)) {
                      setOpen(false);
                      setDictFormOpen(false);
                    }
                  }, 120);
                }}
                onSelect={syncDictSel}
                onKeyUp={syncDictSel}
                onMouseUp={() => setTimeout(syncDictSel, 0)}
                onClick={() => setTimeout(syncDictSel, 0)}
                onMouseDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveDictEntry();
                  }
                }}
                placeholder="Nhập cụm thay thế đúng..."
                className="w-full px-2 py-1 text-[11px] bg-white border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <SpacingToggles value={dictSpacing} onChange={setDictSpacing} keepFocus />
              <div className="flex items-center gap-1">
                <div className="flex rounded-md border border-slate-300 overflow-hidden text-[10px] font-semibold">
                  <button
                    type="button"
                    onMouseDown={stop}
                    onClick={() => { setDictTarget('speech'); setDictTargetAuto(false); }}
                    title="Từ điển NÓI — sửa khi nhận giọng nói bị sai"
                    className={`px-2 py-1 transition-colors ${
                      dictTarget === 'speech' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    🎙️ Nói
                  </button>
                  <button
                    type="button"
                    onMouseDown={stop}
                    onClick={() => { setDictTarget('write'); setDictTargetAuto(false); }}
                    title="Từ điển VIẾT — sửa khi gõ tay bị sai"
                    className={`px-2 py-1 transition-colors border-l border-slate-300 ${
                      dictTarget === 'write' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    ✍️ Viết
                  </button>
                  <button
                    type="button"
                    onMouseDown={stop}
                    onClick={() => { setDictTarget('both'); setDictTargetAuto(false); }}
                    title="Lưu vào CẢ HAI từ điển (Nói và Viết) cùng lúc"
                    className={`px-2 py-1 transition-colors border-l border-slate-300 ${
                      dictTarget === 'both' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Cả hai
                  </button>
                </div>
                {dictTargetAuto && guessDictTarget && <span className="text-[9px] text-slate-400" title="App tự chọn theo cách chữ này được nhập (gõ tay / nói). Bấm Nói hoặc Viết để chọn lại.">tự chọn</span>}
                {dictTarget !== 'write' && (
                  <button
                    type="button"
                    onMouseDown={stop}
                    onClick={handleBanWord}
                    title="Cấm từ: tự xoá khi nói ra"
                    className="ml-1 flex items-center gap-1 px-2 py-1 text-[10px] font-bold rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 transition-colors"
                  >
                    <Ban className="w-3 h-3" /> Cấm từ
                  </button>
                )}
                <button
                  type="button"
                  onMouseDown={stop}
                  onClick={handleSaveDictEntry}
                  disabled={!dictValue.trim()}
                  className="ml-auto px-2.5 py-1 text-[10px] font-bold rounded-md bg-emerald-600 text-white hover:bg-emerald-500 disabled:bg-slate-200 disabled:text-slate-400 transition-colors"
                >
                  Lưu
                </button>
              </div>
              {dictMsg && <p className="text-[10px] font-semibold text-emerald-600">{dictMsg}</p>}
            </div>
          )}
        </>
      )}
    </div>,
    document.body,
  );
};
