import { RefObject, useEffect, useRef } from 'react';
import { manualEditKeys, sweepDictionary } from './dictSweep';

/**
 * Quét TOÀN Ô theo từ điển Viết mỗi khi bấm cách — dùng cho ô nội dung ở cửa sổ Sửa dòng,
 * giống hệt ô Thêm: chỉ đổi đúng chỗ khớp từ điển, không bôi đen, giữ con trỏ.
 *  - bạn hoàn tác (Ctrl+Z) / sửa tay lại chỗ vừa quét → cặp đó không bị áp lại
 *  - `protectEdit(trước, sau)`: chỗ bạn vừa tự sửa tay (vd Sửa nhanh) không bị từ điển đổi ngược lại
 */
export function useDictSweep(opts: {
  value: string;
  setValue: (v: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  dict?: Record<string, string>;
  enabled?: boolean;
}) {
  const { value, setValue, textareaRef, dict, enabled = true } = opts;
  const touchedRef = useRef<Set<string>>(new Set());
  const recordsRef = useRef<{ before: string; keys: string[] }[]>([]);
  const prevRef = useRef('');
  const valueRef = useRef(value);
  valueRef.current = value;
  const dictRef = useRef(dict);
  dictRef.current = dict;
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = value;
    if (!value) { touchedRef.current.clear(); recordsRef.current = []; return; }
    if (recordsRef.current.length && prev !== value) {
      const hit = recordsRef.current.find((r) => r.before.replace(/\s+$/, '') === value.replace(/\s+$/, ''));
      if (hit) { hit.keys.forEach((k) => touchedRef.current.add(k)); recordsRef.current = recordsRef.current.filter((r) => r !== hit); }
    }
  }, [value]);

  useEffect(() => () => { if (timerRef.current) window.clearTimeout(timerRef.current); }, []);

  const keyOf = (c: { from: string; to: string }) => `${c.from.toLowerCase()}>${c.to.toLowerCase()}`;

  return {
    /** Gọi khi bấm phím cách (trước khi ký tự cách vào ô) */
    notifySpace: (e: { currentTarget: HTMLTextAreaElement; nativeEvent: Event }) => {
      if (!enabled) return;
      const ta = e.currentTarget;
      if ((e.nativeEvent as KeyboardEvent).isComposing || ta.selectionStart !== ta.selectionEnd) return;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        const t = textareaRef.current;
        const cur = valueRef.current;
        if (!t || document.activeElement !== t || t.selectionStart !== t.selectionEnd || t.value !== cur) return;
        const caret = Math.min(t.selectionStart ?? cur.length, cur.length);
        const r = sweepDictionary(cur, caret, dictRef.current, touchedRef.current);
        if (!r) return;
        recordsRef.current = [...recordsRef.current, { before: cur, keys: r.changes.map(keyOf) }].slice(-6);
        setValue(r.text);
        requestAnimationFrame(() => { const x = textareaRef.current; if (x && x.value === r.text) x.selectionStart = x.selectionEnd = r.caret; });
      }, 30);
    },
    /** Quét lần cuối (lúc Lưu): chỉ những chỗ bạn chưa hoàn tác / sửa tay. Trả về chữ đã quét. */
    finalize: (text: string): string => {
      const r = sweepDictionary(text + ' ', text.length + 1, dictRef.current, touchedRef.current);
      return r ? r.text.replace(/\s+$/, '') : text;
    },
    /** Bạn vừa tự sửa tay (before → after): từ điển không được đổi ngược lại chỗ đó */
    protectEdit: (before: string, after: string) => {
      manualEditKeys(before, after, dictRef.current).forEach((k) => touchedRef.current.add(k));
    },
    reset: () => { touchedRef.current.clear(); recordsRef.current = []; prevRef.current = ''; },
  };
}
