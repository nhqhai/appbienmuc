import { MINI } from '../miniMode';
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { AlertTriangle, Zap, Mic, BookOpen, Pencil } from 'lucide-react';
import { rejectFix } from '../utils/spellContext';
import { DocumentItem, DossierInfo, AppConfig } from '../types';
import {
  capitalizeQuotedPhrases,
  capitalizeAfterColon,
  padZero,
  formatForTyping,
  compactDatesToSlash,
  extractLeadingNumber,
  validatePartialDate,
  composeDateString,
  maskDateInput,
  resolveEndDate,
  parseDateParts,
  parsePageToken,
  validatePageRange,
  checkPageDuplicateOnInput,
  checkPageReverseOnInput,
  getSuggestedNextPage,
  tidyTyping,
} from '../utils/textFormatter';
import { rejectCase } from '../utils/caseLearn';
import { useContinuousSpeechPref } from '../utils/useSpeechRecognition';
import { useSpeechEngine } from '../utils/useSpeechEngine';
import { useAiFix } from '../utils/useAiFix';
import { useLearnedPunct } from '../utils/useLearnedPunct';
import { closeOpenBrackets, rejectLearn } from '../utils/punctLearn';
import { SpeechEngineBadge } from './SpeechEngineBadge';
import { useQuickSpeech, stopAllQuickSpeech } from '../utils/useQuickSpeech';
import { parseDocNumberAlts, parseSpokenDateAlts } from '../utils/speechParsers';
import { SpeechListenFx } from './SpeechListenFx';
import { SpeechScrambleMirror } from './SpeechScrambleMirror';
import { useSpeechField } from '../utils/useSpeechField';
import type { SpeechSegment } from '../utils/useSpeechField';
import { useTextUndo } from '../utils/useTextUndo';
import { SuffixLearner } from '../utils/suffixLearner';
import { SuffixHintBar, SuffixNotice } from './SuffixHintBar';
import { NumPadPopover, insertAtCursor } from './NumPadPopover';
import { QuickFixPopover } from './QuickFixPopover';
import { manualEditKeys, sweepDictionary, withoutTouched, diffHunks } from '../utils/dictSweep';
import { predictPageCount } from '../utils/pagePredict';
import { QuickTemplateBar } from './QuickTemplateBar';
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
  /** original.toLowerCase() — tính sẵn 1 lần để mỗi lần gõ không phải đổi lại hàng nghìn chuỗi */
  key: string;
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
      stats.set(key, { original: trimmed, key, count: 1, recentRank: i });
    }
  });
  return stats;
}

/** Trả về danh sách câu gốc khớp tiền tố q, xếp: tần suất giảm dần, rồi mới dùng gần đây trước. */
function rankMatches(stats: Map<string, NameStat>, q: string): string[] {
  const matches: NameStat[] = [];
  stats.forEach((stat) => {
    const key = stat.key;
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
  /** Tự sửa chính tả trước khi thêm: trả về nội dung đã sửa (nếu có chỗ sửa). `restore` đưa nội dung gốc về ô nhập và cho thêm nguyên văn. */
  /** Sửa ngay khi gõ: nhận nội dung ô (đang kết thúc bằng dấu cách), trả về nội dung đã sửa chữ vừa gõ xong. */
  /** Học từ chỗ người dùng tự sửa: bản lúc vừa đọc/dán vào → bản đã sửa tay. */
  onLearnEdit?: (before: string, after: string) => void;
  onSpellLive?: (text: string, caret?: number, keep?: Set<string>, final?: boolean) => { text: string; from: string; to: string; changes?: { from: string; to: string }[]; caret?: number } | null;
  onUpdateConfig: (updated: Partial<AppConfig>) => void;
  onOpenWriteDict: () => void;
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
  onSpellLive,
  onLearnEdit,
  onUpdateConfig,
  onOpenWriteDict,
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
  const [endOpen, setEndOpen] = useState(false);
  const [endText, setEndText] = useState('');
  const endRef = useRef<HTMLInputElement>(null);
  // Năm RIÊNG của dòng đang nhập: để trống = dùng năm mặc định của hồ sơ; có điền = chỉ đổi năm của dòng này
  // (dòng tiêu đề / tên file vẫn theo năm mặc định).
  const [yearStr, setYearStr] = useState('');
  const effectiveYear = yearStr.trim() || dossier.year.trim();
  const selectedTpl = dossier.no_tpl
    ? ''
    : ((dossier.tpl_part && config.templates.includes(dossier.tpl_part))
      ? dossier.tpl_part
      : (config.templates[0] || ''));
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
  const similarPageKeyRef = useRef('');

  // ✅ Ô số nào đang focus, để hiện đúng 1 NumPadPopover cạnh nó.
  const [focusedNumField, setFocusedNumField] = useState<'num' | 'day' | 'month' | 'year' | 'ps' | 'pe' | null>(null);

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
  /** Nội dung gốc / đã sửa của lần tự sửa chính tả gần nhất — để tô màu các chữ đã sửa dưới ô nhập. */
  /** Các chữ đã tự sửa NGAY KHI GÕ (hiện dưới ô nhập, có Hoàn tác). */
  const [liveFixes, setLiveFixes] = useState<{ from: string; to: string; idx?: number; src?: 'app' | 'ai' | 'learn'; key?: string }[]>([]);
  const lastLiveRef = useRef('');
  /** Mốc "chữ vừa được đọc/dán vào" — để biết người dùng đã sửa tay những chữ nào sau đó. */
  const bulkSnapRef = useRef('');
  const prevNameLenRef = useRef(0);
  const flushLearn = (current: string) => {
    const snap = bulkSnapRef.current;
    if (onLearnEdit && snap && current && snap !== current) onLearnEdit(snap, current);
    bulkSnapRef.current = current;
  };
  // Đọc giọng nói / dán / chèn cả đoạn → cập nhật mốc; gõ từng phím hay sửa tay thì giữ nguyên mốc
  useEffect(() => {
    const delta = namePart.length - prevNameLenRef.current;
    prevNameLenRef.current = namePart.length;
    if (!namePart) { bulkSnapRef.current = ''; speechWordsRef.current.clear(); return; }
    if (isListening || delta >= 4) bulkSnapRef.current = namePart;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namePart]);
  // Luôn trỏ tới hành động "Thêm" mới nhất (y hệt nút THÊM) để phím tắt F4 dùng được mà không bị cũ state.
  const triggerAddRef = useRef<() => void>(() => {});
  const justResetRef = useRef(false);

  const numRef = useRef<HTMLInputElement>(null);
  const dayRef = useRef<HTMLInputElement>(null);
  const monthRef = useRef<HTMLInputElement>(null);
  const yearRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLTextAreaElement>(null);

  // Không có Loại VB (hoặc chọn "Không có Loại VB") → trích yếu đứng đầu nên tự viết hoa chữ cái đầu
  useEffect(() => {
    if (selectedTpl) return;
    const v = namePart;
    if (!v) return;
    const first = Array.from(v)[0];
    const up = first.toLocaleUpperCase('vi');
    if (first !== up) {
      // Chỉ đổi hoa/thường chữ đầu: giữ nguyên con trỏ / vùng đang bôi đen (trước đây React đặt lại giá trị làm con trỏ nhảy về cuối)
      const ta = nameRef.current;
      const keep = ta && document.activeElement === ta ? { s: ta.selectionStart ?? v.length, e: ta.selectionEnd ?? v.length } : null;
      const nv = up + v.slice(first.length);
      setNamePart(nv);
      if (keep) requestAnimationFrame(() => { const t = nameRef.current; if (t && t.value === nv) { try { t.setSelectionRange(keep.s, keep.e); } catch { /* bỏ qua */ } } });
    }
  }, [namePart, selectedTpl]);
  // Bạn tự sửa lại chữ mà app vừa tự sửa → app ghi nhớ "chữ này không tự sửa thành chữ kia nữa" và không sửa lại
  const prevTextRef = useRef('');
  const appFixPairsRef = useRef<{ from: string; to: string }[]>([]); // mọi chỗ APP đã tự sửa trong ô này (kể cả khi thanh sửa đã Ẩn)
  const touchedKeysRef = useRef<Set<string>>(new Set()); // cặp "gốc>đã sửa" mà bạn đã xóa / sửa tay lại trong ô này
  // Học ngoặc / dấu câu từ các dòng đã nhập (hook được tạo ở dưới, sau useAiFix)
  const learnRef = useRef<ReturnType<typeof useLearnedPunct> | null>(null);
  const runLearnRef = useRef<(complete?: boolean) => boolean>(() => false);
  useEffect(() => {
    const prev = prevTextRef.current;
    prevTextRef.current = namePart;
    // Bạn xóa / hoàn tác chỗ app vừa chèn ngoặc / dấu câu → ghi nhớ vĩnh viễn, không tự chèn lại đúng chỗ đó
    if (!namePart) learnRef.current?.reset(); else learnRef.current?.check(namePart);
    if (!namePart) { touchedKeysRef.current.clear(); sweepRecordsRef.current = []; appFixPairsRef.current = []; }
    // Bạn hoàn tác (Ctrl+Z) một lượt quét từ điển → ghi nhớ các cặp đó để lần bấm cách sau không áp lại
    if (sweepRecordsRef.current.length && prev !== namePart) {
      const hit = sweepRecordsRef.current.find((r) => r.before.replace(/\s+$/, '') === namePart.replace(/\s+$/, ''));
      if (hit) { hit.keys.forEach((k) => touchedKeysRef.current.add(k)); sweepRecordsRef.current = sweepRecordsRef.current.filter((r) => r !== hit); }
    }
    // Bạn xóa / sửa tay ĐÚNG đoạn chữ app vừa tự sửa (kể cả cụm nhiều chữ như "Quyết định") → ghi nhớ: không tự sửa lại cặp đó nữa.
    if (prev && prev !== namePart && appFixPairsRef.current.length) {
      let a0 = 0;
      while (a0 < prev.length && a0 < namePart.length && prev[a0] === namePart[a0]) a0++;
      let b0 = 0;
      while (b0 < prev.length - a0 && b0 < namePart.length - a0 && prev[prev.length - 1 - b0] === namePart[namePart.length - 1 - b0]) b0++;
      const delS = a0, delE = prev.length - b0;
      if (delE > delS) {
        const lp = prev.toLowerCase();
        for (const f of appFixPairsRef.current) {
          const needle = f.to.trim().toLowerCase();
          if (!needle || f.from.trim().toLowerCase() === needle) continue;
          let at = lp.indexOf(needle);
          while (at >= 0) {
            if (delS < at + needle.length && delE > at) { touchedKeysRef.current.add(`${f.from.trim().toLowerCase()}>${needle}`); break; }
            at = lp.indexOf(needle, at + 1);
          }
        }
      }
    }
    if (!liveFixes.length || prev === namePart) return;
    const pt = prev.split(/\s+/).filter(Boolean);
    const ct = namePart.split(/\s+/).filter(Boolean);
    let a = 0;
    while (a < pt.length && a < ct.length && pt[a] === ct[a]) a++;
    let b = 0;
    while (b < pt.length - a && b < ct.length - a && pt[pt.length - 1 - b] === ct[ct.length - 1 - b]) b++;
    const pm = pt.slice(a, pt.length - b);
    const cm = ct.slice(a, ct.length - b);
    // Thêm/bớt chữ ở phía trước các chỗ đã sửa → dời vị trí của chúng theo
    const shift = ct.length - pt.length;
    if (shift !== 0 && liveFixes.some((x) => x.idx !== undefined && x.idx >= 0 && x.idx >= a + pm.length)) {
      setLiveFixes((arr) => arr.map((x) => (x.idx !== undefined && x.idx >= 0 && x.idx >= a + pm.length ? { ...x, idx: x.idx + shift } : x)));
    }
    if (pm.length !== 1 || cm.length > 1) return;
    const strip = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const t = strip(pm[0]);
    // Chỉ tính là bạn sửa lại khi chỗ đổi đúng là CHỖ app đã sửa (không nhầm với chữ khác mới gõ bắt đầu giống chữ đã sửa)
    const here = (x: { idx?: number }) => x.idx === undefined || x.idx < 0 || x.idx === a;
    if (cm.length === 1 && strip(cm[0]) === t) {
      // Bạn tự gõ lại THƯỜNG một chỗ app vừa viết hoa theo cách đã học → không tự viết hoa khóa đó nữa
      if (cm[0] !== pm[0] && cm[0] === cm[0].toLowerCase()) {
        const cf = liveFixes.find((f) => here(f) && f.from.toLowerCase() === f.to.toLowerCase() && f.to.split(/\s+/).some((w) => strip(w) === t));
        if (cf) { rejectCase(cf.from); setLiveFixes((arr) => arr.filter((x) => x !== cf)); }
      }
      return; // chỉ đổi hoa/thường hoặc dấu câu
    }
    // Lần sửa gần nhất của chữ này (nhiều lần sửa cùng chữ đích thì lấy cái mới nhất, không lấy cái cũ nhất)
    const fix = [...liveFixes].reverse().find((f) => here(f) && strip(f.to) === t);
    if (!fix) return;
    if (fix.from.toLowerCase() === fix.to.toLowerCase()) {
      // Chỉ là viết hoa theo cách đã học: bạn xóa hẳn chữ thì không tính; bạn sửa lại chỗ đó thì không tự viết hoa nữa
      if (cm.length === 0) return;
      rejectCase(fix.from);
    } else {
      const key = `${fix.from.toLowerCase()}>${fix.to.toLowerCase()}`;
      if (cm.length === 1 && strip(cm[0]) === strip(fix.from)) {
        // Bạn gõ lại đúng chữ gốc: chủ đích của bạn → không tự sửa cặp này nữa
        rejectFix(fix.from.toLowerCase(), fix.to.toLowerCase());
      } else {
        // Bạn xóa / đang gõ lại chữ vừa được sửa: ghi nhớ để nếu gõ lại đúng chữ gốc thì coi là chủ đích (không sửa nữa)
        touchedKeysRef.current.add(key);
      }
    }
    setLiveFixes((arr) => arr.filter((x) => x !== fix));
  }, [namePart]);
  // Dãy 8 số vừa gõ xong (10072012) là ngày hợp lệ → 10/07/2012 ngay khi bấm cách, ở bất kỳ vị trí con trỏ nào
  useEffect(() => {
    const ta = nameRef.current;
    if (!ta || document.activeElement !== ta) return;
    const caret = ta.selectionStart;
    if (!caret || caret !== ta.selectionEnd) return;
    const pre = namePart.slice(0, caret);
    const dm = pre.match(/^([\s\S]*?)(\S+)(\s+)$/);
    if (!dm) return;
    const conv = compactDatesToSlash(dm[2]);
    if (conv === dm[2]) return;
    const head = dm[1] + conv + dm[3];
    lastLiveRef.current = head + namePart.slice(caret);
    setNamePart(head + namePart.slice(caret));
    const dateVal = head + namePart.slice(caret);
    requestAnimationFrame(() => { const t = nameRef.current; if (t && t.value === dateVal) { t.selectionStart = t.selectionEnd = head.length; } });
  }, [namePart]);
  // Sửa chính tả realtime: vừa gõ xong một chữ (bấm cách) ở CUỐI ô thì sửa luôn chữ đó nếu chắc chắn rất cao
  const runLiveRef = useRef<(force: boolean, final?: boolean, allowListening?: boolean) => void>(() => {});
  runLiveRef.current = (force: boolean, final?: boolean, allowListening?: boolean) => {
    if (MINI || !onSpellLive || (isListening && !allowListening)) return;
    if (!force && namePart === lastLiveRef.current) return;
    lastLiveRef.current = namePart;
    const ta = nameRef.current;
    if (!ta || document.activeElement !== ta || ta.selectionStart !== ta.selectionEnd) return;
    const caretPos = Math.min(ta.selectionStart ?? namePart.length, namePart.length);
    const r = onSpellLive(namePart, caretPos, touchedKeysRef.current, final);
    if (r && r.text !== namePart) {
      lastLiveRef.current = r.text;
      // Chữ do app tự sửa không phải do bạn sửa → áp luôn vào mốc để không bị "học" nhầm
      const all = r.changes && r.changes.length ? r.changes : [{ from: r.from, to: r.to }];
      for (const ch of all) {
        if (!bulkSnapRef.current) break;
        const i = bulkSnapRef.current.toLowerCase().indexOf(ch.from.toLowerCase());
        if (i >= 0) bulkSnapRef.current = bulkSnapRef.current.slice(0, i) + ch.to + bulkSnapRef.current.slice(i + ch.from.length);
      }
      // Vị trí (thứ tự chữ) của từng chỗ vừa sửa, để sau này biết bạn có đang sửa lại ĐÚNG chỗ đó không
      const bw = namePart.split(/\s+/).filter(Boolean);
      const aw = r.text.split(/\s+/).filter(Boolean);
      const sp = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const diffIdx: number[] = [];
      if (bw.length === aw.length) for (let q = 0; q < bw.length; q++) if (bw[q] !== aw[q]) diffIdx.push(q);
      const usedIdx = new Set<number>();
      const withIdx = all.map((x) => {
        const q = diffIdx.find((d) => !usedIdx.has(d) && sp(aw[d]) === sp(x.to));
        if (q === undefined) return { ...x, idx: -1 };
        usedIdx.add(q);
        return { ...x, idx: q };
      });
      setNamePart(r.text);
      appFixPairsRef.current = [...appFixPairsRef.current, ...all.map((x) => ({ from: x.from, to: x.to }))].slice(-40);
      setLiveFixes((prev) => [...prev, ...withIdx].slice(-12));
      const newCaret = r.caret ?? r.text.length;
      requestAnimationFrame(() => { const t = nameRef.current; if (t && t.value === r.text) { t.selectionStart = t.selectionEnd = newCaret; } });
    }
  };
  // Bấm cách = quét lại TOÀN Ô một lượt: (1) từ điển Viết cho mọi chữ trong ô (không chỉ chữ sát con trỏ), (2) chính tả.
  // Bấm cách lần 2 liên tiếp (dấu cách thừa bị xóa nên nội dung không đổi) vẫn quét, và coi chữ cuối là đã gõ xong.
  // Không bôi đen / không chọn gì: con trỏ giữ nguyên, gõ tiếp bình thường.
  const sweepRecordsRef = useRef<{ before: string; keys: string[] }[]>([]);
  const sweepTimersRef = useRef<number[]>([]);
  const runSweepRef = useRef<(allowListening?: boolean) => boolean>(() => false);
  runSweepRef.current = (allowListening?: boolean) => {
    if (isListening && !allowListening) return false;
    const ta = nameRef.current;
    if (!ta || document.activeElement !== ta || ta.selectionStart !== ta.selectionEnd) return false;
    if (ta.value !== namePart) return false; // chưa kịp cập nhật: để lượt sau
    const caretPos = Math.min(ta.selectionStart ?? namePart.length, namePart.length);
    const r = sweepDictionary(namePart, caretPos, writeReplacementsRef.current, touchedKeysRef.current);
    if (!r) return false;
    lastLiveRef.current = r.text;
    sweepRecordsRef.current = [...sweepRecordsRef.current, { before: namePart, keys: r.changes.map((c) => `${c.from.toLowerCase()}>${c.to.toLowerCase()}`) }].slice(-6);
    if (bulkSnapRef.current) {
      let snap = bulkSnapRef.current;
      for (const c of r.changes) { const i = snap.toLowerCase().indexOf(c.from.toLowerCase()); if (i >= 0) snap = snap.slice(0, i) + c.to + snap.slice(i + c.from.length); }
      bulkSnapRef.current = snap;
    }
    const bw = namePart.split(/\s+/).filter(Boolean);
    const aw = r.text.split(/\s+/).filter(Boolean);
    const diffIdx: number[] = [];
    if (bw.length === aw.length) for (let q = 0; q < bw.length; q++) if (bw[q] !== aw[q]) diffIdx.push(q);
    const withIdx = r.changes.map((x, k) => ({ ...x, idx: bw.length === aw.length && diffIdx.length === r.changes.length ? diffIdx[k] : -1 }));
    setNamePart(r.text);
    appFixPairsRef.current = [...appFixPairsRef.current, ...r.changes.map((x) => ({ from: x.from, to: x.to }))].slice(-40);
    setLiveFixes((prev) => [...prev, ...withIdx].slice(-12));
    requestAnimationFrame(() => { const t = nameRef.current; if (t && t.value === r.text) t.selectionStart = t.selectionEnd = r.caret; });
    return true;
  };
  const scheduleSpaceSweep = (final: boolean) => {
    sweepTimersRef.current.forEach((t) => window.clearTimeout(t));
    sweepTimersRef.current = [
      window.setTimeout(() => { runSweepRef.current(); }, 30),
      window.setTimeout(() => { runLiveRef.current(true, final); }, 110),
    ];
  };
  useEffect(() => () => { sweepTimersRef.current.forEach((t) => window.clearTimeout(t)); }, []);
  // Nói xong một câu = quét lại toàn ô y như bấm cách: từ điển Viết + chính tả. (Từ điển Nói chỉ áp lúc nhận giọng, không bị quét lại.)
  // Trước đây ô bị bỏ qua suốt lúc micro còn bật, và không quét lại khi micro tắt → phải bấm cách / "Soát" thủ công.
  const lastInterimAtRef = useRef(0);
  const speechScanTimersRef = useRef<number[]>([]);
  const scanAfterSpeech = () => {
    speechScanTimersRef.current.forEach((t) => window.clearTimeout(t));
    const t1 = window.setTimeout(() => {
      // Đang có chữ tạm của câu kế tiếp → đợi câu đó chốt rồi quét, không động vào đoạn đang nghe
      if (Date.now() - lastInterimAtRef.current < 400) { scanAfterSpeech(); return; }
      const swept = runSweepRef.current(true);
      const t2 = window.setTimeout(() => {
        runLiveRef.current(true, true, true);
        // Nghe liên tục: câu sau nối tiếp đúng chỗ con trỏ mới (chữ phía trước có thể vừa đổi độ dài)
        window.setTimeout(() => {
          const ta = nameRef.current;
          if (ta && document.activeElement === ta) speechField.rechain({ start: ta.selectionStart ?? ta.value.length, end: ta.selectionEnd ?? ta.value.length });
          // Sau khi từ điển + chính tả quét xong: áp thói quen ngoặc / dấu câu đã học (câu nói vừa xong đã trọn nghĩa)
          runLearnRef.current(true);
        }, 120);
      }, swept ? 100 : 0);
      speechScanTimersRef.current = [t2];
    }, 150);
    speechScanTimersRef.current = [t1];
  };
  const scanAfterSpeechRef = useRef(scanAfterSpeech);
  scanAfterSpeechRef.current = scanAfterSpeech;
  useEffect(() => { runLiveRef.current(false); }, [namePart]);
  // Gõ nhanh / nhiều thay đổi dồn dập có thể làm lượt quét bị lỡ → khi ngừng gõ một nhịp thì quét lại TOÀN BỘ ô một lần nữa
  useEffect(() => {
    if (!namePart) return;
    const timer = window.setTimeout(() => runLiveRef.current(true), 450);
    return () => window.clearTimeout(timer);
  }, [namePart]);
  const namePartRef = useRef('');
  /** Các chữ do GIỌNG NÓI đưa vào ô (chữ nghe được + chữ sau khi sửa) — để biết chữ nào nghe nhầm / chữ nào gõ sai khi thêm từ điển. */
  const speechWordsRef = useRef<Set<string>>(new Set());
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
    if (dossier.no_tpl) return; // đang chọn "Không có Loại VB" → không ép về mẫu đầu tiên
    if (config.templates.length === 0) return;
    const incoming = dossier.tpl_part?.trim();
    if (!incoming || !config.templates.includes(incoming)) {
      onChangeTplPart(config.templates[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dossier.tpl_part, dossier.no_tpl, config.templates]);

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
      year: parseYear(effectiveYear),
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
      detail: [...prediction.reasons.map((r) => `“${r.phrase}”`), ...(prediction.signals ?? []).map((g) => (g === 'topic' ? 'chủ đề tương tự các văn bản đã học' : 'các dòng vừa nhập'))].join(' · '),
      candidates: prediction.candidates,
      applied,
      undoTo: applied ? dossier.suffix_default : undefined,
    });
  }, [
    suffixLearner,
    selectedTpl,
    namePart,
    scannedName,
    effectiveYear,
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
    setYearStr('');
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

      // Dòng cuối có thể KHÔNG có số văn bản → lấy số của dòng gần nhất có số để đánh tiếp.
      let lastNum: number | null = null;
      for (let k = items.length - 1; k >= 0; k--) {
        const n = extractLeadingNumber(items[k].num_part);
        if (n !== null) { lastNum = n; break; }
      }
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

      // Năm riêng: nếu dòng vừa nhập có năm KHÁC năm mặc định thì giữ lại cho dòng kế (giống Ngày/Tháng); nếu không thì để trống.
      const lastYear = parseDateParts(lastItem.date || '').year;
      const yearIsFocused = yearRef.current && document.activeElement === yearRef.current;
      if (!yearIsFocused) setYearStr(lastYear && lastYear !== dossier.year.trim() ? lastYear : '');
    } else {
      setYearStr('');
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

  const tierAStats = useMemo(
    () => buildNameStats(
      items.filter((it) => it.tpl_part === selectedTpl).map((it) => it.name_part).filter(Boolean).reverse()
    ),
    [items, selectedTpl]
  );
  const tierBStats = useMemo(
    () => buildNameStats(
      [...items.map((it) => it.name_part).filter(Boolean)].reverse().concat([...config.saved_names].reverse())
    ),
    [items, config.saved_names]
  );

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

    // Bảng thống kê được dựng sẵn (useMemo) — mỗi lần dừng tay chỉ còn việc lọc tiền tố, nhẹ hơn nhiều
    // (trước đây dựng lại từ đầu trên hàng chục nghìn câu mỗi lần → có thể làm máy khựng, rơi chữ khi gõ dấu).
    const tierAMatches = rankMatches(tierAStats, q);
    const tierBMatches = rankMatches(tierBStats, q).filter(
      (name) => !tierAMatches.some((a) => a.toLowerCase() === name.toLowerCase())
    );

    const combined = [...tierAMatches, ...tierBMatches].slice(0, MAX_NAME_SUGGESTIONS);

    if (namePartRef.current !== val) return;

    if (combined.length > 0) {
      setNameSuggestions(combined);
      applySuggestionAt(combined, 0);
    } else {
      // Không có câu cũ nào bắt đầu giống → thử gợi ý cụm ngoặc quen dùng cho kiểu câu này, vd "(phần giai đoạn 1)"
      const tail = learnRef.current?.suggest(val);
      if (tail) {
        const base = val.trim().replace(/\s+/g, ' '); // giữ nguyên hoa/thường người dùng đã gõ (q đã bị hạ chữ thường)
        const target = /\s$/.test(val) && !/\($/.test(val) ? `${base} ${tail}` : `${base}${tail}`;
        setNameSuggestions([target]);
        applySuggestionAt([target], 0);
      } else {
        setNameSuggestions([]);
        setSuggestionLen(0);
      }
    }
  }, [tierAStats, tierBStats, applySuggestionAt]);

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
      // Quy ước số VB: tối thiểu 2 chữ số (01…99), từ 100 trở lên giữ nguyên → 100 lăn xuống ra 99, không phải 099
      return padZero(next, 2);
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

    const maxDay = getDaysInMonth(curMonth, effectiveYear);
    let nextDay = curDay + step;

    if (nextDay < 1) {
      nextDay = maxDay;
    } else if (nextDay > maxDay) {
      nextDay = 1;
    }

    setDay(padZero(nextDay, 2));
  }, [effectiveYear]);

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
      const maxDay = getDaysInMonth(nextMonth, effectiveYear);
      if (curDay > maxDay) {
        setDay(padZero(maxDay, 2));
      }
    }
  }, [effectiveYear]);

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

    // Không có dòng trùng nguyên văn → thử đoán SỐ TỜ theo các dòng có nội dung gần giống (chỉ khác tên đơn vị, năm…).
    // Chỉ gợi ý khi ô tờ cuối đang trống; chữ trong ô đang được bôi đen nên gõ số khác là đè ngay. Không đụng ký hiệu VB.
    const sim = pageEnd.trim() ? null : predictPageCount(confirmedName, selectedTpl, items);
    const curStart = parseInt(pageStart.trim(), 10);
    if (sim && sim.pages > 1 && !isNaN(curStart)) {
      const key = `${selectedTpl}|${nameLower}|${curStart}`;
      if (similarPageKeyRef.current === key) return false; // đã gợi ý đúng chỗ này rồi, không lặp lại khi bạn đã xóa tay
      similarPageKeyRef.current = key;
      const predictedEnd = curStart + sim.pages - 1;
      setPageEnd(padZero(predictedEnd, 2));
      setPageEndSuggested(true);
      const ref = items[sim.index];
      setSuffixNotice({
        source: confirmedName.trim(),
        origin: 'exact',
        detail: `tờ cuối tự điền ${padZero(predictedEnd, 2)} (${sim.pages} tờ) · nội dung giống ${Math.round(sim.score * 100)}% dòng STT ${ref?.stt ?? sim.index + 1}${sim.similar > 1 ? ` · ${sim.agree}/${sim.similar} dòng giống nhau đều ${sim.pages} tờ` : ''}`,
        candidates: [],
        applied: true,
      });
    }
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
      if (!composingRef.current && !(e.nativeEvent as KeyboardEvent).isComposing && input.selectionStart === input.selectionEnd) {
        scheduleSpaceSweep(/[ \t\u00a0]$/.test(textBefore));
      }

      const dict: Record<string, string> = (writeReplacementsRef.current || {});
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
          if (charBefore === '/' && !String(key).startsWith('/')) continue; // phần ký hiệu văn bản (12/QĐ…) → không thay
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
        // Thay NỐI CHUỖI: giá trị vừa ra lại là khóa của mục khác thì thay tiếp (qđttg → QĐ-TTg → /QĐ-TTg), như lúc bấm THÊM.
        {
          const byLower = new Map<string, string>();
          for (const [k, v] of Object.entries(dict)) if (k && v) byLower.set(String(k).toLowerCase().trim(), String(v));
          const seen = new Set<string>([matched.key.toLowerCase().trim()]);
          for (let hop = 0; hop < 4; hop++) {
            const nk = mv.text.toLowerCase().trim();
            const nv = byLower.get(nk);
            if (!nv || seen.has(nk)) break;
            seen.add(nk);
            const p2 = parseDictValue(nv);
            if (!p2.text || p2.text.toLowerCase().trim() === nk) break;
            mv.text = p2.text;
            mv.tightLeft = mv.tightLeft || p2.tightLeft;
            mv.tightRight = mv.tightRight || p2.tightRight;
          }
        }
        let headText = val.slice(0, startIdx);
        if (mv.tightLeft) headText = headText.replace(/[ \t]+$/, '');
        const tailSpace = mv.tightRight ? '' : ' ';
        const newVal = headText + mv.text + tailSpace + val.slice(cursorPos);
        // Ghi lại chữ vừa thay để tô khối (gõ tiếp vẫn thấy chữ nào đã bị thay)
        if (mv.text.trim() !== textBefore.slice(startIdx)) {
          const fromTxt = textBefore.slice(startIdx);
          appFixPairsRef.current = [...appFixPairsRef.current, { from: fromTxt, to: mv.text.trim() }].slice(-40);
          setLiveFixes((arr) => [...arr.slice(-5), { from: fromTxt, to: mv.text.trim() }]);
        }
        if (suggestionTimerRef.current) {
          clearTimeout(suggestionTimerRef.current);
          suggestionTimerRef.current = null;
        }
        setNamePart(newVal);
        setSuggestionLen(0);
        suppressSuggestionRef.current = true;
        setTimeout(() => {
          // Đã gõ thêm chữ trong lúc chờ (gõ nhanh) → không kéo con trỏ lùi lại, kẻo chữ vừa gõ nhảy xuống cuối câu
          if (input.value !== newVal) return;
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

  const composingRef = useRef(false);

  const handleNameChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    speechField.markUserEdit(); // đang nghe mà gõ tay → giữ chữ của bạn, chỉ thay đoạn chữ tạm
    let val = e.target.value;

    const inputEv = e.nativeEvent as InputEvent;
    const composing = !!inputEv.isComposing || composingRef.current;
    let caretNow = e.target.selectionStart ?? val.length;
    let changed = false;

    // ✅ Chữ đầu nội dung trong dấu " " luôn viết hoa: cụm đã đóng thì viết hoa ngay; cụm đang mở thì viết hoa khi chữ đầu gõ xong.
    // Chỉ đổi hoa/thường nên độ dài không đổi.
    if (!composing && /["“”]/.test(val)) {
      const cap = capitalizeQuotedPhrases(val, undefined, true);
      if (cap !== val) { val = cap; changed = true; }
    }

    // ✅ Tự xóa khoảng trắng thừa (chỉ 1 dấu cách giữa các chữ, không có ở đầu) + dấu "," ";" luôn sát chữ trước, cách chữ sau.
    // (Bỏ qua khi bộ gõ đang soạn dở chữ.)
    if (!composing && (/[ \t\u00a0]{2,}/.test(val) || /^[ \t\u00a0]/.test(val) || /[,;:/]/.test(val))) {
      const t = tidyTyping(val, caretNow);
      if (t.text !== val) { val = t.text; caretNow = t.caret; changed = true; }
    }

    // ✅ Sau dấu ":" chữ cái đầu luôn viết hoa (khi chữ đó đã gõ xong). Chỉ đổi hoa/thường nên độ dài không đổi.
    if (!composing && val.includes(':')) {
      const cap = capitalizeAfterColon(val, false);
      if (cap !== val) { val = cap; changed = true; }
    }

    if (changed) {
      const ta = e.target;
      const fixedVal = val;
      const caretFinal = caretNow;
      requestAnimationFrame(() => {
        // Đã gõ thêm trong lúc chờ khung hình → không kéo con trỏ lùi lại (gây nuốt/nhảy chữ)
        if (ta.value !== fixedVal) return;
        try { ta.setSelectionRange(caretFinal, caretFinal); } catch { /* bỏ qua */ }
      });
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
      // Bộ gõ tiếng Việt đang soạn dở một chữ → chờ soạn xong (compositionend) rồi mới gợi ý, tránh chen ngang.
      if (composingRef.current) return;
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
    // ✅ Ô Năm riêng: trống → năm mặc định của hồ sơ; có điền → dùng cho dòng này. (Năm mặc định trống thì để trống.)
    const rowYear = yearStr.trim();
    if (rowYear && !/^\d{4}$/.test(rowYear)) {
      if (onShowToast) onShowToast('error', 'Năm phải gồm 4 chữ số (vd 2024), hoặc để trống để dùng năm mặc định.', 'Năm Không Hợp Lệ', 5000);
      aboutToAddRef.current = false;
      yearRef.current?.focus();
      yearRef.current?.select();
      return;
    }
    const fullYear = rowYear || dossier.year.trim();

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

    // Ngày kết thúc (tuỳ chọn): dd/mm không có năm → dùng năm của ngày bắt đầu
    const endRes = endOpen ? resolveEndDate(endText, fullYear) : { value: '', error: '' };
    if (endRes.error) {
      if (onShowToast) onShowToast('error', endRes.error, 'Ngày Kết Thúc Không Hợp Lệ', 5000);
      aboutToAddRef.current = false;
      endRef.current?.focus();
      endRef.current?.select();
      return;
    }

    let formattedName = namePart.replace(/[ \t\u00a0]{2,}/g, ' ').trim();
    const cleanTpl = dossier.no_tpl ? '' : (selectedTpl || config.templates[0] || '');

    if (formattedName) {
      const boxText = formattedName;
      // Chữ bạn đã tự sửa tay lại trong ô: từ điển không được ghi đè ngầm khi bấm Thêm.
      formattedName = formatForTyping(formattedName, withoutTouched(config.writeReplacements, touchedKeysRef.current), { respectManualCase: true });
      // Có chữ nào app đổi lúc bấm Thêm thì báo rõ để bạn thấy (không đổi ngầm).
      if (formattedName !== boxText) {
        const ch = diffHunks(boxText, formattedName)
          .map((h) => ({ from: boxText.slice(h.s, h.e).trim(), to: h.to.trim() }))
          .filter((c) => (c.from || c.to) && c.from !== c.to && c.from.toLowerCase() !== c.to.toLowerCase());
        if (ch.length) {
          onShowToast?.('warning', 'Khi bấm Thêm, APP đã đổi: ' + ch.slice(0, 4).map((c) => `"${c.from || '∅'}" → "${c.to || '∅'}"`).join('; ') + (ch.length > 4 ? ` … (+${ch.length - 4})` : ''), 'App tự sửa lúc Thêm', 9000);
        }
      }
      // Mở ngoặc mà quên đóng → đóng giúp (báo rõ, không đổi ngầm)
      const closed = closeOpenBrackets(formattedName);
      if (closed) {
        formattedName = closed.text;
        onShowToast?.('warning', `Ngoặc "(" chưa đóng → đã tự thêm ")" ở cuối: "${formattedName}"`, 'HỌC: đóng ngoặc', 7000);
      }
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

    flushLearn(namePart.trim());
    bulkSnapRef.current = '';
    setLiveFixes([]);

    const docItem: DocumentItem = {
      id: 'doc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      stt: items.length + 1,
      num_part: formattedNum,
      // Không có Loại VB thì cũng không có ký hiệu (giống cửa sổ Sửa dòng)
      suffix_part: cleanTpl ? (dossier.suffix_default || '/QĐ-UBND') : '',
      date: fullDate,
      ...(endRes.value ? { date_end: endRes.value } : {}),
      day: cleanDay,
      month: cleanMonth,
      tpl_part: cleanTpl,
      fix_part: '',
      name_part: formattedName,
      author: [dossier.author_default || 'UBND', (dossier.author_dept_default || '').trim()].filter(Boolean).join('\n'),
      p_s: cleanPageStart,
      p_e: cleanPageEnd,
      note: '',
    };

    const added = onAddDocument(docItem);
    aboutToAddRef.current = false;
    if (!added) return;

    // Văn bản vừa nhập (người dùng đã xác nhận ký hiệu) cũng là dữ liệu để bộ học học thêm.
    if (cleanTpl && suffixLearner?.isEnabled(cleanTpl) && formattedName && dossier.suffix_default) {
      const year = parseYear(fullYear);
      const sample = { n: formattedName, k: docItem.suffix_part, ...(year ? { y: year } : {}) };
      if (suffixLearner.learn(cleanTpl, [sample]) > 0) onSuffixLearned?.();
    }
    setSuffixNotice(null);
    exactNoticedKeyRef.current = '';
    // Ngày kết thúc chỉ áp dụng cho dòng vừa thêm
    setEndText('');
    setEndOpen(false);

    const formattedNumAsNumber = extractLeadingNumber(formattedNum);
    if (formattedNumAsNumber !== null) {
      setNumPart(padZero(formattedNumAsNumber + 1, 2));
    } else {
      // Dòng vừa thêm KHÔNG có số văn bản → ô Số hiện lại số kế tiếp của dãy (số gần nhất có số + 1).
      let prevNum: number | null = null;
      for (let k = items.length - 1; k >= 0; k--) {
        const n = extractLeadingNumber(items[k].num_part);
        if (n !== null) { prevNum = n; break; }
      }
      setNumPart(padZero(prevNum !== null ? prevNum + 1 : 1, 2));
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
  const itemsLiveRef = useRef(items);
  itemsLiveRef.current = items;
  // AI soát lại câu vừa nói (nếu bật trong "Giọng nói & AI"). Chỉ thay khi đoạn đó chưa bị bạn sửa tay.
  const aiFix = useAiFix({
    getItems: () => itemsLiveRef.current,
    getDict: () => writeReplacementsRef.current || {},
    getValue: () => namePartRef.current,
    setValue: (v) => {
      namePartRef.current = v;
      setNamePart(v);
      setSuggestionLen(0);
      suppressSuggestionRef.current = true;
    },
    onNote: (type, msg) => onShowToast?.(type, msg, 'AI soát chữ'),
    onApplied: ({ before, after, idx, delta }) => {
      // Bảo vệ chữ AI vừa sửa khỏi bị từ điển đổi ngược khi bấm cách.
      manualEditKeys(before, after, writeReplacementsRef.current).forEach((k) => touchedKeysRef.current.add(k));
      {
        const tk = (t: string) => t.split(/\s+/).filter(Boolean);
        const h = tk(before), f = tk(after);
        const hs = new Set(h.map((x) => x.toLowerCase())), fs = new Set(f.map((x) => x.toLowerCase()));
        const added = f.filter((x) => !hs.has(x.toLowerCase()));
        const removed = h.filter((x) => !fs.has(x.toLowerCase()));
        if (added.length) setLiveFixes((arr) => [...arr.slice(-5), { from: removed.join(' ') || '…', to: added.join(' '), src: 'ai' }]);
      }
      onShowToast?.('info', `AI sửa: "${before}" → "${after}"`, 'AI soát chữ', 6000);
      requestAnimationFrame(() => {
        const ta = nameRef.current;
        if (!ta || document.activeElement !== ta) return;
        const c = ta.selectionStart ?? ta.value.length;
        const nc = c >= idx + before.length ? c + delta : c;
        try { ta.setSelectionRange(nc, nc); } catch { /* bỏ qua */ }
        speechField.rechain({ start: nc, end: nc });
      });
    },
  });
  // HỌC NGOẶC + DẤU CÂU: dựa trên các dòng đã nhập. Mọi thay đổi đều hiện chip "HỌC"; chữ bạn sửa tay luôn thắng (xem useLearnedPunct.check).
  const learn = useLearnedPunct({
    isActive: () => !MINI,
    getItems: () => itemsLiveRef.current,
    getSaved: () => config.saved_names,
    getValue: () => namePartRef.current,
    setValue: (v) => {
      namePartRef.current = v;
      setNamePart(v);
      setSuggestionLen(0);
      suppressSuggestionRef.current = true;
    },
    onApplied: ({ fixes, before, mapCaret }) => {
      if (bulkSnapRef.current) {
        let snap = bulkSnapRef.current;
        for (const f of fixes) { const i = snap.toLowerCase().indexOf(f.from.toLowerCase()); if (i >= 0) snap = snap.slice(0, i) + f.to + snap.slice(i + f.from.length); }
        bulkSnapRef.current = snap;
      }
      setLiveFixes((arr) => [...arr, ...fixes.map((f) => ({ from: f.from, to: f.to, src: 'learn' as const, key: f.key }))].slice(-12));
      onShowToast?.(
        'info',
        'Đã học từ các dòng cũ: ' + fixes.slice(0, 3).map((f) => `"${f.from}" → "${f.to}"`).join('; ') + ' — xóa / Ctrl+Z để bỏ, app sẽ nhớ không làm lại.',
        'HỌC ngoặc & dấu câu',
        5000
      );
      requestAnimationFrame(() => {
        const ta = nameRef.current;
        if (!ta || document.activeElement !== ta) return;
        const oldCaret = Math.min(ta.selectionStart ?? before.length, before.length);
        const atEnd = oldCaret >= before.length;
        const nc = atEnd ? ta.value.length : mapCaret(oldCaret);
        try { ta.setSelectionRange(nc, nc); } catch { /* bỏ qua */ }
        speechField.rechain({ start: nc, end: nc });
      });
    },
  });
  learnRef.current = learn;
  runLearnRef.current = (complete?: boolean) => {
    const ta = nameRef.current;
    if (!ta || document.activeElement !== ta || ta.selectionStart !== ta.selectionEnd) return false;
    if (ta.value !== namePartRef.current || ta.selectionStart !== ta.value.length) return false; // chỉ áp khi đang ở cuối ô
    return learn.run(complete !== false);
  };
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
    onFinalText: (heard, formatted, inserted) => {
      scanAfterSpeechRef.current();
      aiFix(inserted);
      for (const w of `${heard} ${formatted}`.toLowerCase().split(/\s+/)) if (w) speechWordsRef.current.add(w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
      // Tô khối những chữ app đã đổi so với lúc nghe (bỏ qua chỉ đổi hoa/thường)
      {
        const tk = (t: string) => t.split(/\s+/).filter(Boolean);
        const h = tk(heard);
        const f = tk(formatted);
        const hs = new Set(h.map((x) => x.toLowerCase()));
        const fs = new Set(f.map((x) => x.toLowerCase()));
        const added = f.filter((x) => !hs.has(x.toLowerCase()));
        const removed = h.filter((x) => !fs.has(x.toLowerCase()));
        if (added.length) { appFixPairsRef.current = [...appFixPairsRef.current, { from: removed.join(' '), to: added.join(' ') }].slice(-40); setLiveFixes((arr) => [...arr.slice(-5), { from: removed.join(' ') || '…', to: added.join(' ') }]); }
      }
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
    // Nhiều phương án + chữ tạm ghi thẳng vào ô + gợi ý từ + nhận diện trên máy (nếu trình duyệt hỗ trợ).
    enhanced: true,
    continuous: speechContinuous,
    onInterim: (t: string) => { lastInterimAtRef.current = Date.now(); speechField.onInterim(t); },
    getContext: () => ({
      replacements: speechReplacementsRef.current || {},
      terms: templatesForSpeechRef.current || [],
    }),
  });

  // Chữ do đọc giọng nói / dán / từ điển chèn vào mà có dấu cách thừa → dọn khi không còn đang nghe
  useEffect(() => {
    if (isListening || composingRef.current) return;
    if (!/[ \t\u00a0]{2,}/.test(namePart) && !/^[ \t\u00a0]/.test(namePart) && !/[,;:/]/.test(namePart)) return;
    const ta = nameRef.current;
    const t = tidyTyping(namePart, ta && document.activeElement === ta ? (ta.selectionStart ?? namePart.length) : namePart.length);
    if (t.text === namePart) return;
    lastLiveRef.current = t.text;
    setNamePart(t.text);
    if (ta && document.activeElement === ta) requestAnimationFrame(() => { if (ta.value !== t.text) return; try { ta.setSelectionRange(t.caret, t.caret); } catch { /* bỏ qua */ } });
  }, [namePart, isListening]);

  // Ngừng gõ một nhịp ở CUỐI ô → áp thói quen đã học (bọc ngoặc cụm hay nằm trong ngoặc, chèn , ; : -). Có hiện chip "HỌC" và hoàn tác được.
  useEffect(() => {
    if (MINI || !namePart || isListening) return;
    const timer = window.setTimeout(() => { runLearnRef.current(/\s$/.test(namePart)); }, 900);
    return () => window.clearTimeout(timer);
  }, [namePart, isListening]);

  useEffect(() => {
    if (speechError && onShowToast) {
      onShowToast('warning', speechError, 'Giọng Nói');
    }
  }, [speechError, onShowToast]);

  const handleToggleVoice = useCallback(() => {
    if (!isSpeechSupported) {
      if (onShowToast) {
        onShowToast('warning', speechEngine === 'whisper' ? 'Trình duyệt không cho dùng micro / Web Worker. Hãy mở app qua http(s) bằng Chrome hoặc Edge.' : 'Trình duyệt không hỗ trợ Web Speech API. Vui lòng mở bằng Google Chrome hoặc Microsoft Edge.', 'Chưa Hỗ Trợ Micro');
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

      stopAllQuickSpeech();
      startListening();
      if (onShowToast) {
        onShowToast('info', 'Đang nghe...', 'Micro Bật');
      }
    }
  }, [isSpeechSupported, isListening, startListening, stopListening, onShowToast, speechField]);

  // ===== Micro nhanh: Số VB (số + chữ A/B/C) và Ngày/Tháng/Năm. Bấm để đọc, không có phím tắt. =====
  const numMic = useQuickSpeech(
    (alts) => {
      const r = parseDocNumberAlts(alts);
      if (!r) {
        onShowToast?.('warning', `Không nhận ra số văn bản. Nghe được: "${alts[0]}". Hãy đọc số (và chữ A/B/C nếu có).`, 'Micro Số VB', 5000);
        return;
      }
      setNumPart(r.value);
      setNumEmptyIntent(false);
      onShowToast?.('success', `Số văn bản: ${r.value}   (nghe: "${r.heard}")`, 'Micro Số VB', 3500);
    },
    (msg) => onShowToast?.('warning', msg, 'Micro Số VB', 5000)
  );

  const dateMic = useQuickSpeech(
    (alts) => {
      const r = parseSpokenDateAlts(alts);
      if (!r) {
        onShowToast?.('warning', `Không nhận ra ngày tháng. Nghe được: "${alts[0]}". Hãy đọc ví dụ "ngày 1 tháng 1 năm 2020".`, 'Micro Ngày Tháng', 5000);
        return;
      }
      const v = r.value;
      if (v.day) setDay(v.day);
      if (v.month) setMonth(v.month);
      if (v.year) setYearStr(v.year);
      const shown = [v.day || '..', v.month || '..', v.year || (dossier.year || '....')].join('/');
      onShowToast?.('success', `Đã nhập ngày ${shown}   (nghe: "${r.heard}")`, 'Micro Ngày Tháng', 3500);
    },
    (msg) => onShowToast?.('warning', msg, 'Micro Ngày Tháng', 5000)
  );

  // Micro vừa tắt (kể cả nghe liên tục) → quét lại một lượt cho chắc
  const wasListeningRef = useRef(false);
  useEffect(() => {
    if (wasListeningRef.current && !isListening) { window.setTimeout(() => { runSweepRef.current(); runLiveRef.current(true, true); }, 200); }
    wasListeningRef.current = isListening;
  }, [isListening]);

  const miniMicBtn = (mic: { isListening: boolean; toggle: () => void }, title: string) => MINI ? null : (
    <button
      type="button"
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()} // không cướp focus của ô đang nhập
      onClick={mic.toggle}
      disabled={isListening}
      title={isListening ? 'Đang dùng micro ở ô Trích yếu' : (mic.isListening ? 'Đang nghe... bấm để dừng' : title)}
      className={`ml-auto inline-flex items-center justify-center w-5 h-5 rounded-full border transition-colors ${
        mic.isListening
          ? 'bg-rose-500 border-rose-500 text-white animate-pulse'
          : 'bg-white border-indigo-200 text-indigo-600 hover:bg-indigo-50 disabled:opacity-40 disabled:cursor-not-allowed'
      }`}
    >
      <Mic className="w-3 h-3" />
    </button>
  );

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
      if (e.key === 'F2' && !MINI) {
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
            {(
<button
              type="button"
              onClick={onOpenWriteDict}
              title="Từ điển chung: mỗi mục dùng cho Nói / Viết / Cả hai"
              className="text-[11px] px-2.5 py-1 rounded-md flex items-center gap-1.5 transition-colors font-medium text-violet-700 bg-violet-50 hover:bg-violet-100 border border-violet-200"
            >
              <BookOpen className="w-3.5 h-3.5 text-violet-700" />
              <span>Từ điển</span>
            </button>
)}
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
              {miniMicBtn(numMic, 'Đọc số văn bản (số và chữ A, B, C). Ví dụ: "mười hai A"')}
            </label>
            <input
              id="input-doc-num"
              ref={numRef}
              type="text"
              value={numPart}
              placeholder="(không số)"
              onChange={(e) => {
                setNumPart(e.target.value);
                // Xoá trắng ô = chủ ý thêm văn bản KHÔNG có số; gõ lại thì bỏ chủ ý đó.
                setNumEmptyIntent(!e.target.value.trim());
              }}
              onFocus={(e) => { selectAllIfKeyboardFocus(e.target); setFocusedNumField('num'); }}
              onBlur={() => {
                setTimeout(() => setFocusedNumField((f) => (f === 'num' ? null : f)), 120);
                const trimmed = numPart.trim();
                if (trimmed) {
                  setNumPart(padZero(trimmed, 2));
                  return;
                }
                // Để trống = văn bản này không có số. KHÔNG tự điền lại; sau khi bấm THÊM ô sẽ hiện lại số kế tiếp.
                setNumEmptyIntent(true);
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
                  setNumEmptyIntent(!v.trim());
                })}
              />
            
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
              Ngày / Tháng / Năm:
              {miniMicBtn(dateMic, 'Đọc ngày tháng năm. Ví dụ: "ngày 1 tháng 1 năm 2020"')}
              <button
                type="button"
                onClick={() => {
                  const next = !endOpen;
                  setEndOpen(next);
                  if (!next) setEndText('');
                  else setTimeout(() => endRef.current?.focus(), 0);
                }}
                title="Hồ sơ có ngày bắt đầu và ngày kết thúc: thêm ô ngày kết thúc (hiện 2 dòng trong Excel)"
                className={`ml-auto px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${endOpen ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-blue-600 border-blue-300 hover:bg-blue-50'}`}
              >
                {endOpen ? '− Đến ngày' : '+ Đến ngày'}
              </button>
            </label>
            <div className="flex items-center gap-0.5 bg-white border border-blue-300 rounded-lg h-[38px] px-1">
              <input
                id="input-doc-day"
                ref={dayRef}
                type="text"
                value={day}
                onChange={handleDayChange}
                onFocus={(e) => { forceSelectAllOnFocus(e.target); setFocusedNumField('day'); }}
                onBlur={() => setTimeout(() => setFocusedNumField((f) => (f === 'day' ? null : f)), 120)}
                className="min-w-0 flex-1 text-center text-sm font-semibold text-slate-800 focus:outline-none focus:bg-blue-50 rounded h-full"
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
                onKeyDown={(e) => {
                  // Gõ "/" ở ô Tháng (khi mới có 1 số) để nhảy sang ô Năm
                  if (e.key === '/') { e.preventDefault(); yearRef.current?.focus(); yearRef.current?.select(); }
                }}
                onFocus={(e) => { forceSelectAllOnFocus(e.target); setFocusedNumField('month'); }}
                onBlur={() => setTimeout(() => setFocusedNumField((f) => (f === 'month' ? null : f)), 120)}
                className="min-w-0 flex-1 text-center text-sm font-semibold text-slate-800 focus:outline-none focus:bg-blue-50 rounded h-full"
              />
              <NumPadPopover
                anchorRef={monthRef}
                open={focusedNumField === 'month'}
                onKeyPress={(ch) => insertAtCursor(monthRef.current, month, ch, (v) => handleMonthChange({ target: { value: v } } as any))}
              />
              <span className="text-slate-400 font-bold">/</span>
              <input
                id="input-doc-year"
                ref={yearRef}
                type="text"
                inputMode="numeric"
                value={yearStr}
                placeholder={dossier.year || 'Năm'}
                onChange={(e) => setYearStr(e.target.value.replace(/\D/g, '').slice(0, 4))}
                onFocus={(e) => { forceSelectAllOnFocus(e.target); setFocusedNumField('year'); }}
                onBlur={() => setTimeout(() => setFocusedNumField((f) => (f === 'year' ? null : f)), 120)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                    e.preventDefault();
                    nameRef.current?.focus();
                    nameRef.current?.select();
                  }
                }}
                title={yearStr.trim()
                  ? `Dòng này dùng năm ${yearStr.trim()} (khác năm mặc định ${dossier.year || '—'}). Xoá trống để dùng năm mặc định.`
                  : `Để trống = dùng năm mặc định${dossier.year ? ' ' + dossier.year : ''}. Điền năm khác nếu văn bản thuộc năm khác (chỉ đổi năm của dòng hồ sơ, không đổi năm tiêu đề).`}
                className={`w-[3.1rem] shrink-0 text-center text-sm font-semibold focus:outline-none rounded h-full placeholder:text-slate-300 placeholder:font-normal ${
                  yearStr.trim() && yearStr.trim() !== dossier.year.trim()
                    ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-400'
                    : 'text-slate-800 focus:bg-blue-50'
                }`}
              />
              <NumPadPopover
                anchorRef={yearRef}
                open={focusedNumField === 'year'}
                onKeyPress={(ch) => insertAtCursor(yearRef.current, yearStr, ch, (v) => setYearStr(v.replace(/\D/g, '').slice(0, 4)))}
              />
            </div>
            {endOpen && (
              <div className="flex items-center gap-1 mt-1">
                <span className="text-[10px] font-bold text-slate-600 whitespace-nowrap">Đến:</span>
                <input
                  id="input-doc-end"
                  ref={endRef}
                  type="text"
                  inputMode="numeric"
                  value={endText}
                  onChange={(e) => setEndText(maskDateInput(e.target.value))}
                  onFocus={(e) => forceSelectAllOnFocus(e.target)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                      e.preventDefault();
                      nameRef.current?.focus();
                      nameRef.current?.select();
                    }
                  }}
                  placeholder="dd/mm/yyyy"
                  title="Gõ liền số: 25051999 → 25/05/1999. Gõ ddmm (vd 2505) = lấy năm của ngày bắt đầu."
                  className="min-w-0 flex-1 text-center text-sm font-semibold text-slate-800 bg-white border border-blue-300 rounded-lg h-[30px] focus:outline-none focus:bg-blue-50 placeholder:font-normal placeholder:text-slate-300"
                />
              </div>
            )}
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
                {!MINI && (<>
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
              </div>
            </div>
            <div className="relative flex items-end gap-1.5">
              {!MINI && (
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
              )}

              <div className="relative flex-1 rounded-lg">
                {!MINI && <SpeechListenFx active={isListening} interimText={interimText} />}
                <textarea
                  id="input-doc-name"
                  ref={nameRef}
                  value={namePart}
                  onChange={handleNameChange}
                  onCompositionStart={() => { composingRef.current = true; }}
                  onCompositionEnd={(e) => {
                    composingRef.current = false;
                    const v = e.currentTarget.value;
                    if (suggestionTimerRef.current) clearTimeout(suggestionTimerRef.current);
                    suggestionTimerRef.current = setTimeout(() => computeSuggestion(v), SUGGESTION_DELAY_MS);
                  }}
                  lang="vi"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  data-gramm="false"
                  data-enable-grammarly="false"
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
                {!MINI && (
                <SpeechScrambleMirror
                  textareaRef={nameRef}
                  value={namePart}
                  segment={speechSeg}
                  listening={isListening}
                  onDone={() => setSpeechSeg(null)}
                  textClassName="px-3 py-2 text-xs sm:text-sm font-semibold leading-snug"
                />
                )}
                {suggestionLen > 0 && ghostTail && (
                  <div
                    aria-hidden
                    className="absolute inset-0 px-3 py-2 text-xs sm:text-sm font-semibold leading-snug whitespace-pre-wrap break-words pointer-events-none overflow-hidden border border-transparent rounded-lg"
                  >
                    <span className="text-transparent">{namePart}</span>
                    <span className="text-slate-400">{ghostTail}</span>
                  </div>
                )}
                {!MINI && (
                                  <QuickFixPopover
                    textareaRef={nameRef}
                    value={namePart}
                    onChange={(v) => {
                      speechField.markUserEdit();
                      // Chữ bạn vừa tự sửa (Sửa nhanh) không bị quét từ điển đổi ngược lại
                      manualEditKeys(namePart, v, writeReplacementsRef.current).forEach((k) => touchedKeysRef.current.add(k));
                      setNamePart(v);
                      // QuickFix đặt lại con trỏ sau khi ghi → chờ xong rồi mới chốt vị trí nối cho lần nói kế tiếp.
                      setTimeout(() => {
                        const ta = nameRef.current;
                        if (ta && document.activeElement === ta) {
                          speechField.rechain({ start: ta.selectionStart ?? ta.value.length, end: ta.selectionEnd ?? ta.value.length });
                        }
                      }, 80);
                    }}
                    disabled={suggestionLen > 0}
                    writeReplacements={config.writeReplacements}
                    speechReplacements={config.speechReplacements}
                    guessDictTarget={(sel: string) => {
                      const ws = sel.toLowerCase().split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
                      return ws.length && ws.every((w) => speechWordsRef.current.has(w)) ? 'speech' : 'write';
                    }}
                    onAddDictEntry={(dict, key, val) => {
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
                    }}
                  />
                )}
                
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
            {liveFixes.length > 0 && (
              <div className="mt-1.5 ml-11 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5" data-spell-live>
                <span className="text-[11px] font-bold text-emerald-800 shrink-0">Vừa tự sửa:</span>
                {liveFixes.map((f, k) => (
                  <span key={k} className="font-semibold inline-flex items-center gap-1">
                    <span className={`text-[9px] font-extrabold rounded px-1 py-px text-white ${f.src === 'ai' ? 'bg-violet-600' : f.src === 'learn' ? 'bg-amber-600' : 'bg-emerald-600'}`}>{f.src === 'ai' ? 'AI' : f.src === 'learn' ? 'HỌC' : 'APP'}</span>
                    <span className="text-rose-700 line-through">{f.from}</span> → <mark className={`${f.src === 'ai' ? 'bg-violet-200 text-violet-900' : f.src === 'learn' ? 'bg-amber-200 text-amber-900' : 'bg-emerald-200 text-emerald-900'} rounded px-0.5 font-bold`}>{f.to}</mark>
                  </span>
                ))}
                {namePart.trim() && (() => {
                  // Cả dòng đang gõ, đoạn chữ nào đã bị app thay/sửa thì tô khối (kể cả đoạn dính vào chữ khác, vd 09/QĐ-TTg)
                  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                  const alts = Array.from(new Set(liveFixes.map((f) => f.to.trim()).filter(Boolean)))
                    .sort((x, y) => y.length - x.length)
                    .map((x) => `${/^[\p{L}\p{N}]/u.test(x) ? '(?<![\\p{L}\\p{N}])' : ''}${esc(x)}${/[\p{L}\p{N}]$/u.test(x) ? '(?![\\p{L}\\p{N}])' : ''}`);
                  const aiTo = new Set(liveFixes.filter((f) => f.src === 'ai').map((f) => f.to.trim().toLowerCase()));
                  const learnTo = new Set(liveFixes.filter((f) => f.src === 'learn').map((f) => f.to.trim().toLowerCase()));
                  let parts: { t: string; hit: boolean; ai?: boolean; learn?: boolean }[] = [{ t: namePart, hit: false }];
                  if (alts.length) {
                    try {
                      const re = new RegExp(alts.join('|'), 'giu');
                      parts = [];
                      let last = 0; let m: RegExpExecArray | null;
                      while ((m = re.exec(namePart))) {
                        if (m.index > last) parts.push({ t: namePart.slice(last, m.index), hit: false });
                        parts.push({ t: m[0], hit: true, ai: aiTo.has(m[0].trim().toLowerCase()), learn: learnTo.has(m[0].trim().toLowerCase()) });
                        last = m.index + m[0].length;
                        if (m[0].length === 0) re.lastIndex++;
                      }
                      if (last < namePart.length) parts.push({ t: namePart.slice(last), hit: false });
                    } catch { /* giữ nguyên */ }
                  }
                  return (
                    <span className="basis-full font-medium text-slate-800 leading-snug whitespace-pre-wrap" data-live-line>
                      {parts.map((x, k) => (x.hit
                        ? <mark key={k} className={`${x.ai ? 'bg-violet-200 text-violet-900' : x.learn ? 'bg-amber-200 text-amber-900' : 'bg-emerald-200 text-emerald-900'} rounded px-0.5 font-bold`}>{x.t}</mark>
                        : <span key={k}>{x.t}</span>))}
                    </span>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => {
                    const last = liveFixes[liveFixes.length - 1];
                    if (last.src === 'learn') { if (last.key) rejectLearn(last.key); } else rejectFix(last.from, last.to);
                    const re = new RegExp((/^[\p{L}\p{N}]/u.test(last.to) ? '(?<![\\p{L}\\p{N}])' : '') + last.to.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (/[\p{L}\p{N}]$/u.test(last.to) ? '(?![\\p{L}\\p{N}])' : ''), 'gu');
                    let pos = -1; let m: RegExpExecArray | null;
                    while ((m = re.exec(namePart))) pos = m.index;
                    if (pos >= 0) setNamePart(namePart.slice(0, pos) + last.from + namePart.slice(pos + last.to.length));
                    setLiveFixes((prev) => prev.slice(0, -1));
                    nameRef.current?.focus();
                  }}
                  className="ml-auto text-[11px] font-bold text-emerald-900 hover:underline"
                >Hoàn tác chữ cuối</button>
                <button type="button" onClick={() => setLiveFixes([])} className="text-[11px] text-slate-500 hover:text-slate-800 underline">Ẩn</button>
              </div>
            )}
            {!MINI && (
            <QuickTemplateBar
              year={dossier.year.trim() || effectiveYear}
              onFill={(text) => {
                speechField.markUserEdit();
                setNamePart(text);
                setTimeout(() => {
                  const ta = nameRef.current;
                  if (ta) { ta.focus(); ta.setSelectionRange(text.length, text.length); }
                }, 0);
              }}
            />
            )}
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