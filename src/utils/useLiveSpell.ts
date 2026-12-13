import { RefObject, useEffect, useRef, useState } from 'react';
import { rejectFix } from './spellContext';
import { rejectCase } from './caseLearn';

export type LiveSpellFn = (text: string, caret?: number, keep?: Set<string>, final?: boolean) => { text: string; from: string; to: string; changes?: { from: string; to: string }[]; caret?: number } | null;

/**
 * Sửa chính tả NGAY KHI GÕ cho một ô nhập (dùng ở cửa sổ Sửa dòng): cùng bộ quét với ô nhập nhanh.
 *  - quét lại toàn bộ ô mỗi lần nội dung đổi, và một lần nữa khi ngừng gõ
 *  - bạn tự sửa lại một chữ vừa được tự sửa → app nhớ "không sửa cặp này nữa" (ưu tiên hơn mọi cách tự sửa)
 *  - chỉ bắt đầu sửa sau khi bạn gõ / sửa trong ô (mở dòng ra chưa đụng gì thì không tự đổi gì)
 */
export function useLiveSpell(opts: {
  value: string;
  setValue: (v: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onSpellLive?: LiveSpellFn;
  /** Tạm dừng (đang đọc giọng nói, đang có chữ gợi ý chèn thêm...). */
  paused?: boolean;
}) {
  const { value, setValue, textareaRef, onSpellLive, paused } = opts;
  const [liveFixes, setLiveFixes] = useState<{ from: string; to: string; idx?: number }[]>([]);
  const armedRef = useRef(false);
  const lastRef = useRef('');
  const prevRef = useRef('');
  const touchedRef = useRef<Set<string>>(new Set());
  const spaceTimerRef = useRef<number | null>(null);

  // Bạn tự sửa lại chỗ app vừa sửa → ghi nhớ
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = value;
    if (!value) touchedRef.current.clear();
    if (!liveFixes.length || prev === value) return;
    const pt = prev.split(/\s+/).filter(Boolean);
    const ct = value.split(/\s+/).filter(Boolean);
    let a = 0;
    while (a < pt.length && a < ct.length && pt[a] === ct[a]) a++;
    let b = 0;
    while (b < pt.length - a && b < ct.length - a && pt[pt.length - 1 - b] === ct[ct.length - 1 - b]) b++;
    const pm = pt.slice(a, pt.length - b);
    const cm = ct.slice(a, ct.length - b);
    const shift = ct.length - pt.length;
    if (shift !== 0 && liveFixes.some((x) => x.idx !== undefined && x.idx >= 0 && x.idx >= a + pm.length)) {
      setLiveFixes((arr) => arr.map((x) => (x.idx !== undefined && x.idx >= 0 && x.idx >= a + pm.length ? { ...x, idx: x.idx + shift } : x)));
    }
    if (pm.length !== 1 || cm.length > 1) return;
    const strip = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const t = strip(pm[0]);
    const here = (x: { idx?: number }) => x.idx === undefined || x.idx < 0 || x.idx === a;
    if (cm.length === 1 && strip(cm[0]) === t) {
      if (cm[0] !== pm[0] && cm[0] === cm[0].toLowerCase()) {
        const cf = liveFixes.find((f) => here(f) && f.from.toLowerCase() === f.to.toLowerCase() && f.to.split(/\s+/).some((w) => strip(w) === t));
        if (cf) { rejectCase(cf.from); setLiveFixes((arr) => arr.filter((x) => x !== cf)); }
      }
      return;
    }
    const fix = [...liveFixes].reverse().find((f) => here(f) && strip(f.to) === t);
    if (!fix) return;
    if (fix.from.toLowerCase() === fix.to.toLowerCase()) {
      if (cm.length === 0) return;
      rejectCase(fix.from);
    } else {
      const key = `${fix.from.toLowerCase()}>${fix.to.toLowerCase()}`;
      if (cm.length === 1 && strip(cm[0]) === strip(fix.from)) rejectFix(fix.from.toLowerCase(), fix.to.toLowerCase());
      else touchedRef.current.add(key);
    }
    setLiveFixes((arr) => arr.filter((x) => x !== fix));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const runRef = useRef<(force: boolean, final?: boolean, ignorePause?: boolean) => void>(() => {});
  runRef.current = (force: boolean, final?: boolean, ignorePause?: boolean) => {
    if (!onSpellLive || (paused && !ignorePause) || !armedRef.current) return;
    if (!force && value === lastRef.current) return;
    lastRef.current = value;
    const ta = textareaRef.current;
    if (!ta || document.activeElement !== ta || ta.selectionStart !== ta.selectionEnd) return;
    const caretPos = Math.min(ta.selectionStart ?? value.length, value.length);
    const r = onSpellLive(value, caretPos, touchedRef.current, final);
    if (!r || r.text === value) return;
    lastRef.current = r.text;
    const all = r.changes && r.changes.length ? r.changes : [{ from: r.from, to: r.to }];
    const bw = value.split(/\s+/).filter(Boolean);
    const aw = r.text.split(/\s+/).filter(Boolean);
    const sp = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const diffIdx: number[] = [];
    if (bw.length === aw.length) for (let q = 0; q < bw.length; q++) if (bw[q] !== aw[q]) diffIdx.push(q);
    const used = new Set<number>();
    const withIdx = all.map((x) => {
      const q = diffIdx.find((d) => !used.has(d) && sp(aw[d]) === sp(x.to));
      if (q === undefined) return { ...x, idx: -1 };
      used.add(q);
      return { ...x, idx: q };
    });
    setValue(r.text);
    setLiveFixes((prev) => [...prev, ...withIdx].slice(-12));
    const newCaret = r.caret ?? r.text.length;
    requestAnimationFrame(() => { const t = textareaRef.current; if (t && t.value === r.text) t.selectionStart = t.selectionEnd = newCaret; });
  };
  useEffect(() => { runRef.current(false); }, [value, paused]);
  useEffect(() => {
    if (!value) return;
    const timer = window.setTimeout(() => runRef.current(true), 450);
    return () => window.clearTimeout(timer);
  }, [value, paused]);

  return {
    /** Gọi khi bấm phím cách: quét lại toàn ô một lượt (kể cả khi nội dung không đổi vì dấu cách thừa bị bỏ). Cách lần 2 = chữ cuối đã gõ xong. */
    notifySpace: (e: { currentTarget: HTMLTextAreaElement; nativeEvent: Event }) => {
      const ta = e.currentTarget;
      if ((e.nativeEvent as KeyboardEvent).isComposing || ta.selectionStart !== ta.selectionEnd) return;
      const final = /[ \t\u00a0]$/.test(ta.value.slice(0, ta.selectionStart ?? 0));
      if (spaceTimerRef.current) window.clearTimeout(spaceTimerRef.current);
      spaceTimerRef.current = window.setTimeout(() => runRef.current(true, final), 90);
    },
    /** Nói xong một câu: quét lại toàn ô (kể cả khi micro còn bật), vì chữ nói không đi qua onChange. */
    notifySpeech: () => {
      armedRef.current = true;
      if (spaceTimerRef.current) window.clearTimeout(spaceTimerRef.current);
      spaceTimerRef.current = window.setTimeout(() => runRef.current(true, true, true), 250);
    },
    /** Gọi khi bạn gõ / sửa trong ô (onChange). */
    notifyInput: () => { armedRef.current = true; },
    /** Mở ô mới / dòng khác: bỏ trạng thái cũ. */
    reset: () => { armedRef.current = false; lastRef.current = ''; prevRef.current = ''; touchedRef.current.clear(); setLiveFixes([]); },
    liveFixes,
  };
}
