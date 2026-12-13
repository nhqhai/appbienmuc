import { useCallback, useRef } from 'react';
import {
  LearnFix, LearnModel, applyLearnedFixes, buildLearnModel, completeBracketTail, findLearnedFixes,
  loadLearnRejected, rejectLearn, suggestBracketTail,
} from './punctLearn';
import { loadCorpus } from './spellStore';

// Mô hình dựng lại khi dữ liệu đổi (số dòng, tổng độ dài chữ, số câu trong kho học) — tránh dựng mỗi lần gõ.
let cache: { sig: string; model: LearnModel } | null = null;
export function getLearnModel(items: { name_part?: string }[], saved: string[] = []): LearnModel {
  let chars = 0;
  for (const it of items) chars += (it.name_part || '').length;
  const corpus = loadCorpus();
  const sig = `${items.length}:${chars}:${saved.length}:${corpus.length}`;
  if (cache && cache.sig === sig) return cache.model;
  const texts: string[] = [];
  for (const it of items) if (it.name_part) texts.push(it.name_part);
  for (const s of saved) texts.push(s);
  const from = Math.max(0, corpus.length - 30000);
  for (let i = from; i < corpus.length; i++) texts.push(corpus[i]);
  const model = buildLearnModel(texts);
  cache = { sig, model };
  return model;
}

export interface LearnApplied {
  fixes: LearnFix[];
  before: string;
  value: string;
  /** Đổi vị trí con trỏ cũ sang vị trí tương ứng sau khi áp. */
  mapCaret: (c: number) => number;
}

interface Opts {
  getItems: () => { name_part?: string }[];
  getSaved?: () => string[];
  getValue: () => string;
  setValue: (v: string) => void;
  isActive?: () => boolean;
  onApplied: (a: LearnApplied) => void;
}

interface Entry { key: string; from: string; to: string }

/**
 * Tự bọc ngoặc / chèn dấu , ; : - theo thói quen đã học từ các dòng đã nhập.
 * - Chỉ áp khi gọi `run` (nói xong một câu, hoặc ngừng gõ một nhịp) và luôn báo `onApplied` để giao diện hiển thị.
 * - `check(text)` gọi mỗi khi ô đổi: nếu người dùng xoá / hoàn tác đúng chỗ app vừa đổi thì ghi vào kho "đã từ chối"
 *   (lưu bền) → chữ sửa tay luôn thắng và app không bao giờ áp lại đúng cặp đó nữa.
 */
export function useLearnedPunct(opts: Opts) {
  const ref = useRef(opts);
  ref.current = opts;
  const appliedRef = useRef<Entry[]>([]);
  const sessionRejected = useRef<Set<string>>(new Set());

  const rejectedNow = () => {
    const s = loadLearnRejected();
    sessionRejected.current.forEach((k) => s.add(k));
    return s;
  };

  const run = useCallback((complete: boolean, caret?: number) => {
    const o = ref.current;
    if (o.isActive && !o.isActive()) return false;
    const text = o.getValue();
    if (!text) return false;
    const model = getLearnModel(o.getItems(), o.getSaved?.() || []);
    const fixes = findLearnedFixes(text, model, rejectedNow(), complete);
    if (!fixes.length) return false;
    const value = applyLearnedFixes(text, fixes);
    if (value === text) return false;
    appliedRef.current = [...appliedRef.current, ...fixes.map((f) => ({ key: f.key, from: f.from, to: f.to }))].slice(-30);
    const mapCaret = (c: number) => {
      let n = c;
      for (const f of fixes) if (f.end <= c) n += f.to.length - (f.end - f.start);
      return n;
    };
    o.setValue(value);
    o.onApplied({ fixes: [...fixes].reverse(), before: text, value, mapCaret });
    void caret;
    return true;
  }, []);

  const check = useCallback((text: string) => {
    if (!appliedRef.current.length) return;
    const low = text.toLowerCase();
    const keep: Entry[] = [];
    for (const e of appliedRef.current) {
      if (low.includes(e.to.toLowerCase())) { keep.push(e); continue; }
      // Đoạn app đổi không còn, mà dạng gốc quay lại = bạn đã xoá / hoàn tác → nhớ vĩnh viễn.
      // (Ngoặc: dạng gốc đứng ngay sau "(" nghĩa là bạn chỉ gõ thêm vào trong ngoặc, không phải gỡ ngoặc.)
      const f = e.from.toLowerCase();
      let reverted = false, partial = false;
      for (let at = low.indexOf(f); at >= 0; at = low.indexOf(f, at + 1)) {
        if (e.key.startsWith('b:') && /\(\s*$/.test(low.slice(0, at))) { partial = true; continue; }
        reverted = true; break;
      }
      if (reverted) { rejectLearn(e.key); sessionRejected.current.add(e.key); }
      else if (partial) keep.push(e); // mới xoá một nửa ngoặc (vd chỉ ")") — chờ xem bạn gỡ nốt "(" hay gõ tiếp trong ngoặc
    }
    appliedRef.current = keep;
  }, []);

  const reset = useCallback(() => { appliedRef.current = []; }, []);

  /** Gợi ý chữ mờ (đuôi cần nối vào cuối ô) hoặc null. */
  const suggest = useCallback((text: string): string | null => {
    const o = ref.current;
    const model = getLearnModel(o.getItems(), o.getSaved?.() || []);
    const rej = rejectedNow();
    return completeBracketTail(text, model, rej) ?? suggestBracketTail(text, model, rej);
  }, []);

  return { run, check, reset, suggest };
}
