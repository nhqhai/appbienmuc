import { useCallback, useEffect, useRef } from 'react';
import {
  capitalizeQuotedPhrases,
  isInsideOpenQuote,
  formatSpeechRecognitionText,
  formatPersonNamesInText,
  tightenSpeechQuotes,
  joinYearRangeAtJunction,
  capitalizeAfterColon,
} from './textFormatter';

/** Khoảng cách tối thiểu giữa 2 lần ghi chữ tạm vào ô (ms). Càng lớn càng mượt nhưng chữ tạm càng trễ. */
const INTERIM_THROTTLE_MS = 200;

export interface SpeechAnchor {
  start: number;
  end: number;
}

/** Đoạn chữ NÓI đang nằm trong ô (chỉ để vẽ hiệu ứng, không phải nội dung). */
export interface SpeechSegment {
  start: number;
  end: number;
  /** live = đang nghe (hiệu ứng mã hoá chạy) · resolve = vừa chốt xong (giải mã ra chữ thật). */
  phase: 'live' | 'resolve';
}

export interface SpeechInsertion {
  /** Giá trị mới của cả ô sau khi chèn. */
  newValue: string;
  /** Vị trí con trỏ nên đặt sau khi chèn. */
  caret: number;
  /** Đoạn chữ đã định dạng (sau từ điển nói). */
  formatted: string;
  /** Đoạn [segStart, segEnd) trong newValue là phần vừa chèn (để thay lại khi chữ tạm đổi). */
  segStart: number;
  segEnd: number;
}

/**
 * Chèn một đoạn chữ nói vào `base` tại `anchor` — đúng các quy tắc cũ của app:
 * từ điển NÓI, dấu cách đầu/cuối, ngoặc kép, nối năm-năm, viết hoa tên người.
 * Hàm thuần (không đụng React) nên dùng chung cho chữ tạm lẫn chữ chính thức.
 */
export function computeSpeechInsertion(
  base: string,
  anchor: SpeechAnchor | null,
  recognizedText: string,
  speechReplacements: Record<string, string>,
): SpeechInsertion | null {
  let formatted = formatSpeechRecognitionText(recognizedText, speechReplacements || {}).trim();
  if (!formatted) return null;

  const rawStart = anchor ? anchor.start : base.length;
  const rawEnd = anchor ? anchor.end : base.length;
  const posStart = Math.max(0, Math.min(rawStart, base.length));
  const posEnd = Math.max(posStart, Math.min(rawEnd, base.length));

  let before = base.slice(0, posStart);
  // Dấu "/" luôn dính sát chữ/số hai bên: bỏ khoảng trắng thừa ngay chỗ nối với phần đã có trong ô.
  if (formatted.startsWith('/')) before = before.replace(/[ \t]+$/, '');
  else if (/\/[ \t]+$/.test(before)) before = before.replace(/[ \t]+$/, '');
  // Ô đã kết thúc bằng "/" mà chữ mới cũng mở đầu bằng "/" (vd mục từ điển "/TT-BLĐTBXH") → bỏ một dấu để không ra "//".
  if (/\/$/.test(before) && /^\/+/.test(formatted) && !/:\/$/.test(before)) formatted = formatted.replace(/^\/+/, '');
  // Lần nói trước kết thúc bằng : , ; (Google tự chèn) mà lần này mở đầu bằng "." hoặc ","
  // → bỏ dấu thừa phía trước để không ra ":." ":," ",.".
  if (/^[.,](?![\p{L}\p{N}])/u.test(formatted)) before = before.replace(/[ \t]*[,;:][ \t]*$/, '');
  let after = base.slice(posEnd);
  if (formatted.endsWith('/')) after = after.replace(/^[ \t]+/, '');
  else if (/^[ \t]+\//.test(after)) after = after.replace(/^[ \t]+/, '');

  formatted = tightenSpeechQuotes(formatted, isInsideOpenQuote(before));
  // Chữ nói nối ngay sau dấu ":" đã có trong ô → viết hoa chữ cái đầu.
  if (/:[ \t]*$/.test(before)) formatted = capitalizeAfterColon(': ' + formatted).slice(2);

  let prefixSpace = '';
  if (before.length > 0) {
    const prevChar = before[before.length - 1];
    if (prevChar !== ' ' && prevChar !== '\n' && prevChar !== '\t') prefixSpace = ' ';
    if (prefixSpace && isInsideOpenQuote(before) && (/["“]$/.test(before) || /^["”]/.test(formatted))) {
      prefixSpace = '';
    }
  }
  if (prefixSpace && /^[,;:.](?=\s|$)/.test(formatted)) prefixSpace = '';
  if (prefixSpace && (formatted.startsWith('/') || before.endsWith('/'))) prefixSpace = '';

  let suffixSpace = '';
  if (after.length > 0) {
    const nextChar = after[0];
    const isNextSpace = nextChar === ' ' || nextChar === '\n' || nextChar === '\t';
    const isNextPunct = /[,.;:!?)\]}”"']/.test(nextChar);
    if (!isNextSpace && !isNextPunct && nextChar !== '/' && !formatted.endsWith('/')) suffixSpace = ' ';
  }

  const inserted = prefixSpace + formatted + suffixSpace;
  const joined = joinYearRangeAtJunction(before, inserted, after);
  const newValue0 = joined.text;

  const newValue = formatPersonNamesInText(
    capitalizeQuotedPhrases(newValue0, [before.length, newValue0.length - after.length], 'complete'),
    true,
  );

  return {
    newValue,
    caret: Math.min(joined.caret, newValue.length),
    formatted,
    segStart: before.length,
    segEnd: Math.max(before.length, newValue.length - after.length),
  };
}

interface LiveState {
  /** Giá trị của ô TRƯỚC khi chèn chữ tạm (gốc để tính lại mỗi lần chữ tạm đổi). */
  base: string;
  anchor: SpeechAnchor | null;
  /** Đoạn chữ tạm đã ghi vào ô gần nhất. */
  seg: string;
  /** Người dùng đã gõ/sửa tay trong lúc đang nghe. */
  edited: boolean;
}

export interface UseSpeechFieldOptions {
  /** Giá trị HIỆN TẠI của ô (đọc từ ref, luôn mới nhất). */
  getValue: () => string;
  /** Ghi giá trị mới vào ô (và cập nhật ref giá trị nếu cần). */
  setValue: (v: string) => void;
  getReplacements: () => Record<string, string>;
  /** Còn hợp lệ để ghi không (vd bảng sửa đã đóng thì trả false). */
  isActive?: () => boolean;
  /** Sau mỗi lần ghi: đặt con trỏ. `final` = kết quả cuối (nên focus lại ô). */
  onWritten: (caret: number, final: boolean) => void;
  /** Báo đoạn chữ nói hiện tại trong ô (null = không còn). Chỉ dùng để vẽ hiệu ứng mã hoá, không ảnh hưởng nội dung. */
  onSegment?: (seg: SpeechSegment | null) => void;
  /** Chỉ gọi với kết quả cuối. */
  /** `inserted` = đoạn chữ ĐÚNG như đang nằm trong ô sau khi chèn (đã viết hoa, đã định dạng). */
  onFinalText?: (heard: string, formatted: string, inserted: string) => void;
}

/**
 * Ghi chữ đang nghe THẲNG vào ô nhập (giống Bang_ke_ho_so), đến khi nghe xong thì
 * thay đúng đoạn chữ tạm đó bằng bản đã chọn phương án tốt nhất + sửa lỗi theo từ điển.
 * Nếu người dùng gõ/sửa tay trong lúc nghe, chữ của họ được giữ nguyên, chỉ thay đoạn chữ tạm.
 */
export function useSpeechField(opts: UseSpeechFieldOptions) {
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const anchorRef = useRef<SpeechAnchor | null>(null);
  const liveRef = useRef<LiveState | null>(null);
  // true khi anchorRef là vị trí do chính kết quả cuối trước đặt (nghe liên tục: kết quả sau nối tiếp ngay sau kết quả trước).
  const chainedRef = useRef(false);

  // Gom nhịp chữ tạm: engine bắn rất dày → chỉ ghi vào ô tối đa 1 lần / INTERIM_THROTTLE_MS (luôn lấy bản mới nhất).
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingTextRef = useRef<string | null>(null);
  const lastWriteRef = useRef(0);

  /** Huỷ lịch ghi chữ tạm đang chờ (khi chốt kết quả cuối / bấm Mic lại / đóng) để không ghi đè chữ cuối. */
  const cancelPendingInterim = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingTextRef.current = null;
  }, []);

  useEffect(() => cancelPendingInterim, [cancelPendingInterim]);

  /** Gọi lúc bấm Mic để chụp vị trí con trỏ / vùng bôi đen. */
  const setAnchor = useCallback((a: SpeechAnchor | null) => {
    cancelPendingInterim();
    anchorRef.current = a;
    chainedRef.current = false;
    liveRef.current = null;
    optsRef.current.onSegment?.(null);
  }, [cancelPendingInterim]);

  /** Gọi trong onChange của ô khi người dùng gõ/sửa. */
  const markUserEdit = useCallback(() => {
    // Gõ tay khi không có chữ tạm: vị trí nối tiếp đã lưu không còn đúng → kết quả sau nối vào cuối ô.
    if (chainedRef.current && !liveRef.current) {
      anchorRef.current = null;
      chainedRef.current = false;
    }
    if (liveRef.current) {
      liveRef.current.edited = true;
      optsRef.current.onSegment?.(null); // vị trí đoạn chữ nói không còn đúng → thôi hiệu ứng, hiện chữ thật
    }
  }, []);

  /**
   * Gọi sau khi ô bị sửa NGOÀI luồng gõ phím (vd QuickFix thêm dấu phẩy): dời vị trí nối tiếp của kết quả
   * nói kế tiếp tới `caret` hiện tại. Nếu không, nghe liên tục sẽ chèn chữ mới vào vị trí cũ — tức TRƯỚC dấu vừa thêm.
   * Không đụng tới đoạn chữ tạm đang nghe dở (liveRef).
   */
  const rechain = useCallback((caret: SpeechAnchor | null) => {
    if (liveRef.current) return;
    anchorRef.current = caret;
    chainedRef.current = !!caret;
  }, []);

  const reset = useCallback(() => {
    cancelPendingInterim();
    anchorRef.current = null;
    chainedRef.current = false;
    liveRef.current = null;
    optsRef.current.onSegment?.(null);
  }, [cancelPendingInterim]);

  const writeInterim = useCallback((text: string) => {
    lastWriteRef.current = Date.now();
    const o = optsRef.current;
    if (o.isActive && !o.isActive()) return;
    const t = (text || '').trim();
    if (!t) return;

    let live = liveRef.current;
    if (!live) {
      live = { base: o.getValue(), anchor: anchorRef.current, seg: '', edited: false };
      liveRef.current = live;
    }
    // Người dùng đang tự gõ → không ghi đè nữa, chờ kết quả cuối để thay đoạn chữ tạm.
    if (live.edited) return;

    const r = computeSpeechInsertion(live.base, live.anchor, t, o.getReplacements());
    if (!r) return;
    live.seg = r.newValue.slice(r.segStart, r.segEnd);
    o.setValue(r.newValue);
    o.onSegment?.({ start: r.segStart, end: r.segEnd, phase: 'live' });
    o.onWritten(r.caret, false);
  }, []);

  const onInterim = useCallback((text: string) => {
    pendingTextRef.current = text;
    if (timerRef.current) return; // đã có lịch ghi → lịch đó sẽ lấy bản mới nhất
    const wait = INTERIM_THROTTLE_MS - (Date.now() - lastWriteRef.current);
    const flush = () => {
      timerRef.current = null;
      const t = pendingTextRef.current;
      pendingTextRef.current = null;
      if (t != null) writeInterim(t);
    };
    if (wait <= 0) flush();
    else timerRef.current = setTimeout(flush, wait);
  }, [writeInterim]);

  const onFinal = useCallback((heard: string) => {
    cancelPendingInterim(); // chữ tạm đang chờ không được ghi đè chữ cuối
    const o = optsRef.current;
    const live = liveRef.current;
    const anchor = anchorRef.current;
    liveRef.current = null;
    anchorRef.current = null;

    if ((o.isActive && !o.isActive()) || !heard) {
      o.onSegment?.(null);
      return;
    }

    let base: string;
    let useAnchor: SpeechAnchor | null;

    if (live && !live.edited) {
      base = live.base;
      useAnchor = live.anchor;
    } else if (live && live.edited) {
      // Người dùng đã sửa tay: gỡ đúng đoạn chữ tạm (nếu còn tìm thấy) rồi chèn bản cuối vào chỗ đó.
      const current = o.getValue();
      const idx = live.seg ? current.indexOf(live.seg) : -1;
      if (idx >= 0) {
        base = current.slice(0, idx) + current.slice(idx + live.seg.length);
        useAnchor = { start: idx, end: idx };
      } else {
        base = current;
        useAnchor = null; // không tìm thấy → nối vào cuối, không mất chữ nào
      }
    } else {
      base = o.getValue();
      useAnchor = anchor;
    }

    const r = computeSpeechInsertion(base, useAnchor, heard, o.getReplacements());
    if (!r) {
      // Kết quả cuối rỗng: trả ô về trạng thái trước khi có chữ tạm.
      if (live && !live.edited) o.setValue(live.base);
      o.onSegment?.(null);
      return;
    }
    o.setValue(r.newValue);
    // Kết quả cuối kế tiếp (nghe liên tục) sẽ nối ngay sau đoạn vừa chèn.
    anchorRef.current = { start: r.caret, end: r.caret };
    chainedRef.current = true;
    o.onSegment?.({ start: r.segStart, end: r.segEnd, phase: 'resolve' });
    o.onWritten(r.caret, true);
    o.onFinalText?.(heard.trim(), r.formatted, r.newValue.slice(r.segStart, r.segEnd).trim());
  }, [cancelPendingInterim]);

  return { setAnchor, markUserEdit, rechain, reset, onInterim, onFinal };
}
