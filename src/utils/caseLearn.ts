/**
 * HỌC CÁCH VIẾT HOA từ chính nội dung đã nhập.
 * Ví dụ đã nhập "tuyến N4, N7" và "huyện Mỏ Cày Bắc" → lần sau gõ "n4", "n7", "mỏ cày bắc" (chữ thường) thì tự viết hoa lại như cũ,
 * khỏi phải thêm từng chữ vào từ điển.
 *
 *  - Chữ đặc biệt (toàn chữ hoa, hoặc chữ lẫn hoa/thường / có số như N4, QL60, UBND): một lần đã đủ tin, trừ khi dạng chữ thường
 *    cũng được gõ nhiều ngang bằng.
 *  - Cụm từ viết hoa liền nhau (Mỏ Cày Bắc, Bà Rịa Vũng Tàu): phải gặp từ 2 lần trở lên, ở giữa câu.
 *  - Chữ đơn chỉ viết hoa chữ đầu (Bắc, Nam): rất dễ nhầm với đầu câu nên chỉ tin khi gặp ≥3 lần ở giữa câu và hầu như luôn viết hoa.
 */

const REJECT_KEY = 'smart_mucluc_case_rejected_v1';

export const loadCaseRejected = (): Set<string> => {
  try {
    const raw = JSON.parse(localStorage.getItem(REJECT_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch { return new Set(); }
};

/** Bạn đã tự gõ lại thường một chỗ app vừa viết hoa → không tự viết hoa khóa này nữa. */
export function rejectCase(key: string) {
  const s = loadCaseRejected();
  s.add(key.toLowerCase());
  try { localStorage.setItem(REJECT_KEY, JSON.stringify(Array.from(s))); } catch { /* bỏ qua */ }
}

export interface CaseModel {
  /** khóa (chữ thường, cách nhau 1 dấu cách) → dạng viết hoa đã học */
  map: Map<string, string>;
  /** số chữ tối đa của một khóa */
  maxLen: number;
}

const WORD_RE = /[\p{L}\p{N}]+/gu;
const isCap = (w: string) => /^\p{Lu}/u.test(w);
const isSpecial = (w: string) => (/\p{Lu}/u.test(w.slice(1)) && /\p{Ll}|\p{N}/u.test(w.slice(1)) ) || (w.length >= 2 && w === w.toUpperCase() && /\p{L}/u.test(w)) || (/\p{N}/u.test(w) && /\p{Lu}/u.test(w));

export function buildCaseModel(texts: Iterable<string>): CaseModel {
  const single = new Map<string, Map<string, number>>(); // khóa → dạng → số lần (giữa câu)
  const lowerCount = new Map<string, number>(); // khóa → số lần viết thường (giữa câu)
  const runs = new Map<string, Map<string, number>>();
  for (const text of texts) {
    if (!text) continue;
    const toks: { w: string; start: number; end: number; sentStart: boolean }[] = [];
    let m: RegExpExecArray | null;
    WORD_RE.lastIndex = 0;
    while ((m = WORD_RE.exec(text))) {
      const before = text.slice(0, m.index).replace(/[ \t]+$/, '');
      const sentStart = toks.length === 0 || /[.!?\n]$/.test(before);
      toks.push({ w: m[0], start: m.index, end: m.index + m[0].length, sentStart });
    }
    if (toks.length === 0) continue;
    // Dòng viết hoa gần hết (tiêu đề) thì không học: không phân biệt được tên riêng với kiểu viết
    const letterToks = toks.filter((t) => /\p{L}/u.test(t.w));
    if (letterToks.length >= 4 && letterToks.filter((t) => isCap(t.w)).length / letterToks.length >= 0.6) continue;
    for (const t of toks) {
      const key = t.w.toLowerCase();
      if (t.sentStart && !isSpecial(t.w)) continue;
      if (t.w === key) { lowerCount.set(key, (lowerCount.get(key) ?? 0) + 1); continue; }
      if (!isCap(t.w) && !isSpecial(t.w)) continue;
      let mm = single.get(key);
      if (!mm) single.set(key, (mm = new Map()));
      mm.set(t.w, (mm.get(t.w) ?? 0) + 1);
    }
    // Cụm chữ viết hoa liền nhau (giữa câu)
    let i = 0;
    while (i < toks.length) {
      if (!isCap(toks[i].w) || /^\p{N}/u.test(toks[i].w)) { i++; continue; }
      let j = i;
      while (j + 1 < toks.length && isCap(toks[j + 1].w) && /^[ \t]*$/.test(text.slice(toks[j].end, toks[j + 1].start)) && toks[j + 1].start - toks[j].end === 1) j++;
      // bỏ chữ đầu câu (viết hoa vì đầu câu, không phải vì là tên riêng)
      let s0 = i;
      if (toks[s0].sentStart) s0++;
      const len = j - s0 + 1;
      if (len >= 2) {
        for (let a = s0; a < j; a++) for (let b = a + 1; b <= Math.min(j, a + 3); b++) {
          const slice = toks.slice(a, b + 1);
          const key = slice.map((t) => t.w.toLowerCase()).join(' ');
          const form = slice.map((t) => t.w).join(' ');
          let mm = runs.get(key);
          if (!mm) runs.set(key, (mm = new Map()));
          mm.set(form, (mm.get(form) ?? 0) + 1);
        }
      }
      i = j + 1;
    }
  }
  const map = new Map<string, string>();
  let maxLen = 1;
  const best = (mm: Map<string, number>) => {
    let bf = '', bc = 0, tot = 0;
    mm.forEach((c, f) => { tot += c; if (c > bc) { bc = c; bf = f; } });
    return { form: bf, count: bc, total: tot };
  };
  single.forEach((mm, key) => {
    const { form, count, total } = best(mm);
    const low = lowerCount.get(key) ?? 0;
    if (count < total * 0.8) return; // các dạng viết hoa lẫn lộn → không chắc
    if (isSpecial(form)) {
      if (count >= 1 && low * 2 <= count) map.set(key, form);
    } else if (count >= 3 && low * 10 <= count) {
      map.set(key, form);
    }
  });
  runs.forEach((mm, key) => {
    const { form, count, total } = best(mm);
    if (count >= 2 && count >= total * 0.8) {
      map.set(key, form);
      maxLen = Math.max(maxLen, key.split(' ').length);
    }
  });
  return { map, maxLen };
}

export interface CaseIssue { start: number; end: number; word: string; to: string; key: string }

/** Chữ đã gõ (xong) mà đang viết thường, trong khi nội dung đã nhập trước đó luôn viết hoa → đề nghị viết hoa lại. */
export function checkLearnedCase(text: string, model: CaseModel, rejected?: Set<string>): CaseIssue[] {
  const out: CaseIssue[] = [];
  if (!text || model.map.size === 0) return out;
  const toks: { w: string; start: number; end: number; sentStart: boolean }[] = [];
  let m: RegExpExecArray | null;
  WORD_RE.lastIndex = 0;
  while ((m = WORD_RE.exec(text))) {
    const before = text.slice(0, m.index).replace(/[ \t]+$/, '');
    toks.push({ w: m[0], start: m.index, end: m.index + m[0].length, sentStart: toks.length === 0 || /[.!?\n]$/.test(before) });
  }
  // không đụng email / đường dẫn
  const inProtected = (idx: number) => {
    let a = idx; let b = idx;
    while (a > 0 && !/\s/.test(text[a - 1])) a--;
    while (b < text.length && !/\s/.test(text[b])) b++;
    const tok = text.slice(a, b);
    return /[@\\]/.test(tok) || /^(www\.|https?:)/i.test(tok);
  };
  let i = 0;
  while (i < toks.length) {
    let done = false;
    // thử cụm dài nhất trước
    for (let len = Math.min(model.maxLen, toks.length - i); len >= 1 && !done; len--) {
      const slice = toks.slice(i, i + len);
      if (len > 1) {
        let ok = true;
        for (let k = 0; k + 1 < slice.length; k++) if (slice[k + 1].start - slice[k].end !== 1 || text[slice[k].end] !== ' ') { ok = false; break; }
        if (!ok) continue;
      }
      const typed = slice.map((t) => t.w).join(' ');
      const key = typed.toLowerCase();
      const to = model.map.get(key);
      if (!to || rejected?.has(key)) continue;
      // chữ đơn không đặc biệt: bỏ qua đầu câu (viết hoa vì đầu câu)
      if (len === 1 && slice[0].sentStart && !isSpecial(to)) { continue; }
      // chỉ sửa khi bạn đang gõ THƯỜNG (đã tự viết hoa / viết kiểu khác thì tôn trọng)
      // Mỗi chữ phải đang viết thường, hoặc đã đúng dạng đã học (do app vừa viết hoa các chữ trước trong lúc bạn gõ dở cụm),
      // hoặc là chữ đầu câu viết hoa chữ đầu. Dạng khác (bạn tự chủ ý viết) thì tôn trọng.
      const toToks = to.split(' ');
      let okCase = true;
      for (let k = 0; k < slice.length; k++) {
        const w = slice[k].w;
        const lw = w.toLowerCase();
        const cap1 = lw[0].toUpperCase() + lw.slice(1);
        if (!(w === lw || w === toToks[k] || (k === 0 && slice[0].sentStart && w === cap1))) { okCase = false; break; }
      }
      if (!okCase) continue;
      if (typed === to) continue;
      if (inProtected(slice[0].start)) continue;
      out.push({ start: slice[0].start, end: slice[len - 1].end, word: typed, to, key });
      i += len;
      done = true;
    }
    if (!done) i++;
  }
  return out;
}
