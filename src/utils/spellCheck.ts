/**
 * Kiểm tra & sửa lỗi chính tả tiếng Việt (chạy hoàn toàn trong máy, không cần mạng).
 *
 * Nguyên lý: tiếng Việt viết theo TIẾNG (âm tiết) và số âm tiết hợp lệ chỉ ~6.600 — nên một chữ không nằm trong
 * danh sách âm tiết là chữ không có nghĩa (gõ sai dấu / thiếu chữ / thừa chữ / đảo chữ).
 * Với mỗi chữ sai, tìm các âm tiết hợp lệ gần nhất rồi xếp hạng theo: giữ nguyên dấu người dùng đã gõ,
 * mức độ gần (số ký tự khác), và tần suất chữ đó đã xuất hiện trong chính dữ liệu của bạn.
 *
 * Giới hạn: chỉ bắt được chữ KHÔNG tồn tại. Chữ sai nhưng vẫn có nghĩa ("dự" ↔ "giự" thì bắt được,
 * còn "sử dụng" ↔ "xử dụng" thì không) cần ngữ cảnh nên không tự phán đoán.
 */

export type SpellConfidence = 'sure' | 'maybe';

export interface SpellIssue {
  /** Vị trí chữ sai trong chuỗi gốc. */
  start: number;
  end: number;
  word: string;
  /** Gợi ý, tốt nhất đứng đầu (đã khớp kiểu chữ hoa/thường của chữ gốc). */
  suggestions: string[];
  /** sure = chỉ có đúng 1 cách sửa hợp lý (an toàn để sửa tự động). */
  confidence: SpellConfidence;
}

const TONE_MARKS: Record<string, number> = { '̀': 1, '́': 2, '̃': 3, '̉': 4, '̣': 5 };

/** Tách dấu thanh khỏi chữ → [chữ không dấu thanh (NFC), mã thanh]. Dấu mũ/móc/trăng được giữ. */
export function splitTone(s: string): [string, number] {
  let tone = 0;
  let out = '';
  for (const ch of s.normalize('NFD')) {
    const t = TONE_MARKS[ch];
    if (t) tone = t;
    else out += ch;
  }
  return [out.normalize('NFC'), tone];
}

/** Bỏ toàn bộ dấu (thanh + mũ + móc + trăng), đ → d. */
export function skeleton(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFC');
}

/** Khoá so sánh không phụ thuộc kiểu đặt dấu thanh (hoà = hòa, thuỷ = thủy). */
export function syllableKey(s: string): string {
  const [base, tone] = splitTone(s.toLowerCase());
  return `${base}|${tone}`;
}

/** Dựng lại âm tiết theo kiểu đặt dấu mới (hòa, thủy, toán) từ "base|tone". */
export function renderKey(key: string): string {
  const [base, toneStr] = key.split('|');
  const tone = Number(toneStr);
  if (!tone) return base;
  const mark = Object.keys(TONE_MARKS).find((m) => TONE_MARKS[m] === tone)!;
  const chars = Array.from(base.normalize('NFC'));
  const isVowel = (c: string) => /[aăâeêioôơuưy]/i.test(c);
  const idx: number[] = [];
  chars.forEach((c, i) => { if (isVowel(c)) idx.push(i); });
  const low = base.toLowerCase();
  // "qu" và "gi" (khi còn nguyên âm khác): u / i đầu là phụ âm
  if (idx.length > 1 && idx[0] === 1 && (low.startsWith('qu') || low.startsWith('gi'))) idx.shift();
  if (idx.length === 0) return base;
  let target: number;
  const marked = idx.filter((i) => /[âêôơưă]/i.test(chars[i]));
  if (marked.length) target = marked[marked.length - 1];
  else if (idx.length === 1) target = idx[0];
  else if (idx.length === 2) target = /^(oa|oe|uy|oo)$/.test(idx.map((i) => chars[i].toLowerCase()).join('')) ? idx[1] : idx[0];
  else target = idx[1];
  chars[target] = (chars[target].normalize('NFD') + mark).normalize('NFC');
  return chars.join('');
}

// ------------------------------------------------------------
// Từ điển (nạp lười)
// ------------------------------------------------------------
interface Dict {
  keys: Set<string>;
  bySkeleton: Map<string, string[]>; // skeleton lowercase → các key hợp lệ
  skeletons: string[];
}

let dictPromise: Promise<Dict> | null = null;

/** Một số âm tiết hợp lệ có thể thiếu trong từ điển gốc. */
const EXTRA_SYLLABLES = [
  'huế', 'quới', 'thới', 'lậy', 'đắk', 'lắk', 'nguyễn', 'ngoằn', 'quặn', 'khuỷu', 'khuya', 'quyết', 'huỳnh', 'khoái', 'xoáy', 'ngoặc', 'quắc', 'quẹo', 'uỷ', 'ủy',
  'đoàn', 'oanh', 'loan', 'toán', 'hoạch', 'hoạt', 'khoa', 'quản', 'quận', 'quốc', 'quyền', 'thuỵ', 'thụy', 'thuế',
];

export function loadDictionary(): Promise<Dict> {
  if (!dictPromise) {
    dictPromise = import('../data/vi-syllables.dic?raw').then((m) => {
      const words = m.default.split('\n').slice(1).map((w: string) => w.trim()).filter(Boolean);
      const keys = new Set<string>();
      for (const w of [...words, ...EXTRA_SYLLABLES]) {
        if (!/^[\p{L}]+$/u.test(w)) continue;
        keys.add(syllableKey(w));
      }
      const bySkeleton = new Map<string, string[]>();
      keys.forEach((k) => {
        const sk = skeleton(k.split('|')[0]);
        const arr = bySkeleton.get(sk);
        if (arr) arr.push(k);
        else bySkeleton.set(sk, [k]);
      });
      return { keys, bySkeleton, skeletons: Array.from(bySkeleton.keys()) };
    });
  }
  return dictPromise;
}

// ------------------------------------------------------------
// Độ gần
// ------------------------------------------------------------
/** Khoảng cách Damerau–Levenshtein (có đảo 2 chữ liền kề). */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const dp: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    dp[i] = [i];
    for (let j = 1; j <= b.length; j++) dp[i][j] = i === 0 ? j : 0;
  }
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
    }
  }
  return dp[a.length][b.length];
}

/** Số ký tự (đã bỏ dấu thanh) khác nhau giữa hai chữ cùng khung — dùng để ưu tiên giữ nguyên dấu mũ/móc đã gõ. */
function markDiff(typedBase: string, candBase: string): number {
  const a = Array.from(typedBase.normalize('NFC'));
  const b = Array.from(candBase.normalize('NFC'));
  let d = Math.abs(a.length - b.length);
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) d++;
  return d;
}

export function matchCase(original: string, replacement: string): string {
  if (original.length > 1 && original === original.toUpperCase()) return replacement.toUpperCase();
  if (original[0] !== original[0].toLowerCase()) return replacement[0].toUpperCase() + replacement.slice(1);
  return replacement;
}

export interface SpellOptions {
  /** Tần suất chữ (không phân biệt hoa thường) trong dữ liệu của người dùng — chữ đã xuất hiện nhiều thì được coi là đúng / ưu tiên gợi ý. */
  freq?: Map<string, number>;
  /** Chữ người dùng đã chọn bỏ qua (chữ thường). */
  ignore?: Set<string>;
  /** Các lần người dùng đã sửa: chữ sai → (chữ đúng → số lần). Dùng để ưu tiên gợi ý. */
  corrections?: Map<string, Map<string, number>>;
  /** Cặp "sai>đúng" người dùng đã từ chối (hoàn tác) — không gợi ý lại. */
  rejected?: Set<string>;
}

/** Chữ do người dùng gõ nhiều lần (≥ ngưỡng) thì tin là đúng (tên riêng, thuật ngữ…). */
const TRUST_FREQ = 3;

export function checkText(text: string, dict: Dict, opts: SpellOptions = {}): SpellIssue[] {
  const issues: SpellIssue[] = [];
  const re = /[\p{L}]+/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const word = m[0];
    const start = m.index;
    const end = start + word.length;
    const lower = word.toLowerCase();
    if (word.length < 2) continue;
    // Dính chữ số / ký tự mã (TTr-VP, 12a, 3/2012…) → bỏ qua
    const before = text[start - 1];
    const after = text[end];
    if ((before && /[\d/\\]/.test(before)) || (after && /[\d/\\]/.test(after))) continue;
    // Viết tắt: toàn chữ hoa, hoặc có chữ hoa ở giữa (TTr, UBnD)
    if (word === word.toUpperCase() && /[A-ZĐ]/.test(word) && word.length >= 2 && skeleton(word) === word) continue;
    if (/\p{Lu}/u.test(word.slice(1)) && word !== word.toUpperCase()) continue;
    // Chỉ gồm chữ Latin không dấu mà không phải âm tiết → từ nước ngoài / mã, bỏ qua
    if (skeleton(word) === word && !/[đĐ]/.test(word)) {
      if (!dict.keys.has(syllableKey(word))) continue;
    }
    if (dict.keys.has(syllableKey(word))) continue;
    if (opts.ignore?.has(lower)) continue;
    const fw = opts.freq?.get(lower) ?? 0;
    // Chữ gõ nhiều lần thì tin là đúng — TRỪ khi một chữ có nghĩa gần giống nó xuất hiện nhiều hơn hẳn (vd "Cảy" 3 lần, "Cày" 20 lần: nhiều khả năng "Cảy" là gõ nhầm)
    let dominatedBy = 0;
    if (fw >= TRUST_FREQ) {
      const dom = suggest(word, dict, opts.freq).find((c) => (opts.freq?.get(c.text.toLowerCase()) ?? 0) >= Math.max(5, 2 * fw));
      if (!dom) continue;
      dominatedBy = (opts.freq?.get(dom.text.toLowerCase()) ?? 0) / fw;
    }
    if (!/^[\p{Script=Latin}]+$/u.test(word)) continue;

    let sugg = suggest(word, dict, opts.freq);
    if (opts.rejected?.size) sugg = sugg.filter((s) => !opts.rejected!.has(`${lower}>${s.text}`));
    // Người dùng đã từng sửa đúng chữ này → đưa lên đầu (từ lần thứ 2 thì coi là chắc chắn)
    const learned = opts.corrections?.get(lower);
    if (learned) {
      const best = Array.from(learned.entries())
        .filter(([c]) => dict.keys.has(syllableKey(c)) && !opts.rejected?.has(`${lower}>${c}`))
        .sort((a, b) => b[1] - a[1])[0];
      if (best) {
        sugg = sugg.filter((s) => s.text !== best[0]);
        sugg.unshift({ text: best[0], score: -10, sure: best[1] >= 2 });
      }
    }
    if (sugg.length === 0) continue;
    issues.push({ start, end, word, suggestions: sugg.map((s) => matchCase(word, s.text)), confidence: sugg[0].sure && (dominatedBy === 0 || dominatedBy >= 3) ? 'sure' : 'maybe' });
  }
  return issues;
}

interface Cand { text: string; score: number; sure: boolean }

function suggest(word: string, dict: Dict, freq?: Map<string, number>): Cand[] {
  const lower = word.toLowerCase();
  const [typedBase, typedTone] = splitTone(lower);
  const sk = skeleton(lower);
  const cands = new Map<string, Cand>();

  const add = (key: string, kind: 'same' | 'edit', dist: number) => {
    const [cBase, cTone] = key.split('|');
    const text = renderKey(key);
    const f = freq?.get(text) ?? 0;
    const diacriticDiff = markDiff(typedBase, cBase);
    const toneKept = typedTone !== 0 && typedTone === Number(cTone) ? 0 : 1;
    // Càng nhỏ càng tốt
    let score = (kind === 'same' ? 0 : 3) + diacriticDiff * 1.5 + toneKept * 0.5 + dist * 2 - Math.min(f, 20) * 0.25;
    // Không dấu thanh thì ưu tiên thanh ngang nếu có
    if (typedTone === 0 && Number(cTone) !== 0) score += 0.3;
    const prev = cands.get(text);
    if (!prev || score < prev.score) cands.set(text, { text, score, sure: false });
  };

  // 1) Cùng khung chữ, khác dấu (nghiêp → nghiệp, hoàn → ...)
  for (const k of dict.bySkeleton.get(sk) ?? []) add(k, 'same', 0);
  // 2) Sai/thiếu/thừa/đảo 1 ký tự
  if (cands.size === 0) {
    for (const s of dict.skeletons) {
      if (Math.abs(s.length - sk.length) > 1) continue;
      const d = editDistance(sk, s, 1);
      if (d <= 1) for (const k of dict.bySkeleton.get(s)!) add(k, 'edit', d);
    }
  }
  const list = Array.from(cands.values()).sort((a, b) => a.score - b.score).slice(0, 5);
  if (list.length > 0) {
    // "Chắc chắn": một ứng viên rõ ràng tốt nhất — chỉ khác ở dấu thanh (hoặc cách kia hơn hẳn ≥ 1.5 điểm)
    const best = list[0];
    const gap = list.length > 1 ? list[1].score - best.score : 99;
    const [bBase, bTone] = splitTone(best.text);
    const onlyTone = bBase === typedBase && bTone !== typedTone;
    best.sure = list.length === 1 || (gap >= 1.5 && (onlyTone || gap >= 3));
  }
  return list;
}

/** Áp dụng các sửa lỗi lên chuỗi gốc (theo vị trí, từ cuối về đầu để không lệch). */
export function applyFixes(text: string, fixes: { start: number; end: number; to: string }[]): string {
  let out = text;
  [...fixes].sort((a, b) => b.start - a.start).forEach((f) => {
    out = out.slice(0, f.start) + f.to + out.slice(f.end);
  });
  return out;
}

/** Đếm tần suất chữ trong một tập chuỗi (để biết chữ nào người dùng hay dùng). */
export function buildFreq(texts: Iterable<string>): Map<string, number> {
  const freq = new Map<string, number>();
  for (const t of texts) {
    for (const w of (t || '').toLowerCase().match(/[\p{L}]+/gu) ?? []) freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  return freq;
}

/**
 * Tự sửa các chữ sai CHẮC CHẮN (chỉ có một cách sửa hợp lý) trong một đoạn văn bản.
 * Trả về chuỗi mới và danh sách các chữ đã sửa (để báo cho người dùng / hoàn tác).
 */
export function autoFixText(text: string, dict: Dict, opts: SpellOptions = {}): { text: string; changes: { from: string; to: string }[] } {
  if (!text) return { text, changes: [] };
  const issues = checkText(text, dict, opts).filter((i) => i.confidence === 'sure');
  if (issues.length === 0) return { text, changes: [] };
  const fixes = issues.map((i) => ({ start: i.start, end: i.end, to: i.suggestions[0] }));
  return { text: applyFixes(text, fixes), changes: issues.map((i) => ({ from: i.word, to: i.suggestions[0] })) };
}

export type SpellDict = Dict;
