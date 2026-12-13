/**
 * Kiểm tra chính tả THEO NGỮ CẢNH — học từ chính các câu bạn đã nhập (giống cách gợi ý ký hiệu).
 *
 * Ý tưởng: ghi nhớ các cặp / bộ ba chữ đi liền nhau trong dữ liệu đã học của bộ học + câu bạn "dạy" + các dòng đang có.
 * Một chữ vẫn có nghĩa (vd "í") bị coi là nghi sai khi:
 *   - cặp chữ đó với chữ bên cạnh gần như chưa từng gặp ("góp í"), trong khi
 *   - một chữ gần giống (khác dấu / nghe gần giống / sai 1 ký tự) đã đi với chữ bên cạnh nhiều lần ("góp ý").
 * Chỉ đưa vào nhóm "chắc chắn" (được tự sửa) khi bằng chứng rất mạnh. Tên riêng (viết hoa giữa câu) không bao giờ tự sửa.
 */
import { SpellDict, SpellIssue, editDistance, matchCase, renderKey, skeleton, splitTone, syllableKey, applyFixes } from './spellCheck';

// ============================================================
// Tách chữ
// ============================================================
export interface Tok { w: string; raw: string; start: number; end: number; num: boolean }

const TOK_RE = /[\p{L}\p{M}]+|\d+|[^\s\p{L}\p{M}\d]/gu;

/** Tách văn bản thành các đoạn liền mạch (ngắt ở dấu câu, xuống dòng). Số được gom thành '#'. */
export function segments(text: string): Tok[][] {
  const out: Tok[][] = [];
  let cur: Tok[] = [];
  let lastEnd = -1;
  const flush = () => { if (cur.length) out.push(cur); cur = []; };
  TOK_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOK_RE.exec(text))) {
    const raw = m[0];
    const start = m.index;
    const isWord = /^[\p{L}\p{M}]/u.test(raw);
    const isNum = /^\d/.test(raw);
    if (!isWord && !isNum) { flush(); lastEnd = -1; continue; }
    if (lastEnd >= 0 && !/^[ \t ]*$/.test(text.slice(lastEnd, start))) flush();
    cur.push({ w: isNum ? '#' : raw.normalize('NFC').toLowerCase(), raw, start, end: start + raw.length, num: isNum });
    lastEnd = start + raw.length;
  }
  flush();
  return out;
}

// ============================================================
// Mô hình cụm chữ
// ============================================================
export class PhraseModel {
  u = new Map<string, number>();
  b = new Map<string, number>();
  t = new Map<string, number>();
  /** Bộ bốn chữ liền nhau. */
  q = new Map<string, number>();
  /** Cặp cách một chữ ("a _ c"): bắt được ngữ cảnh xa hơn một bước. */
  s = new Map<string, number>();
  next = new Map<string, Map<string, number>>();
  prev = new Map<string, Map<string, number>>();
  /** Chữ đứng cách 2 vị trí phía sau / phía trước (để tìm chữ ứng viên khi hai chữ sát bên đều chưa gặp). */
  next2 = new Map<string, Map<string, number>>();
  prev2 = new Map<string, Map<string, number>>();

  private inc(map: Map<string, number>, key: string, by: number) { map.set(key, (map.get(key) ?? 0) + by); }
  private incNest(map: Map<string, Map<string, number>>, a: string, b: string, by: number) {
    let m = map.get(a);
    if (!m) map.set(a, (m = new Map()));
    m.set(b, (m.get(b) ?? 0) + by);
  }

  addText(text: string, weight = 1) {
    if (!text) return;
    for (const seg of segments(text)) {
      const ws = seg.map((t) => t.w);
      for (let i = 0; i < ws.length; i++) {
        this.inc(this.u, ws[i], weight);
        if (i > 0) {
          this.inc(this.b, `${ws[i - 1]} ${ws[i]}`, weight);
          this.incNest(this.next, ws[i - 1], ws[i], weight);
          this.incNest(this.prev, ws[i], ws[i - 1], weight);
        }
        if (i > 1) {
          this.inc(this.t, `${ws[i - 2]} ${ws[i - 1]} ${ws[i]}`, weight);
          this.inc(this.s, `${ws[i - 2]} _ ${ws[i]}`, weight);
          this.incNest(this.next2, ws[i - 2], ws[i], weight);
          this.incNest(this.prev2, ws[i], ws[i - 2], weight);
        }
        if (i > 2) this.inc(this.q, `${ws[i - 3]} ${ws[i - 2]} ${ws[i - 1]} ${ws[i]}`, weight);
      }
    }
  }
}

/** Gom các câu đã học (đã chuẩn hoá) từ dữ liệu bộ học — bỏ trùng. */
export function corpusFromLearned(data: { templates: Record<string, { samples: { n: string }[] }> } | null | undefined): string[] {
  const set = new Set<string>();
  if (!data) return [];
  for (const tpl of Object.values(data.templates || {})) for (const s of tpl.samples || []) if (s?.n) set.add(s.n);
  return Array.from(set);
}

export function buildModel(texts: Iterable<string>, weight = 1): PhraseModel {
  const m = new PhraseModel();
  for (const t of texts) m.addText(t, weight);
  return m;
}

// ============================================================
// Lưu trữ: câu đã dạy, cụm bị quên, lần sửa của người dùng
// ============================================================
const TAUGHT_KEY = 'smart_mucluc_spell_taught_v1__';
const BANNED_KEY = 'smart_mucluc_spell_banned_v1__';
const FIXES_KEY = 'smart_mucluc_spell_fixes_v1';
export const SPELL_KEYS = { taught: 'smart_mucluc_spell_taught_v1__shared', banned: 'smart_mucluc_spell_banned_v1__shared', fixes: 'smart_mucluc_spell_fixes_v1', rejected: 'smart_mucluc_spell_rejected_v1', ignore: 'smart_mucluc_spell_ignore_v1', caseRejected: 'smart_mucluc_case_rejected_v1', corpus: 'smart_mucluc_spell_corpus_v1' } as const;
const REJECTED_KEY = 'smart_mucluc_spell_rejected_v1';

/** Câu "dạy" được tính như đã gặp ngần này lần — đủ để tin ngay. */
export const TAUGHT_WEIGHT = 3;

const readArr = (key: string): string[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
};
const writeJson = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* bỏ qua */ } };

/** Chính tả học CHUNG cho mọi bộ học (không tách theo bộ học như ký hiệu VB). Tham số profileId giữ lại để tương thích, không còn dùng. */
const SHARED = 'shared';

/** Đọc danh sách dùng chung; lần đầu thì gộp các danh sách cũ đã lưu riêng theo từng bộ học. */
function readShared(prefix: string): string[] {
  try {
    if (localStorage.getItem(prefix + SHARED) !== null) return readArr(prefix + SHARED);
    const all = new Set<string>();
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) readArr(k).forEach((x) => all.add(x));
    }
    const list = Array.from(all);
    if (list.length) writeJson(prefix + SHARED, list);
    return list;
  } catch { return []; }
}

export const loadTaught = (_profileId?: string): string[] => readShared(TAUGHT_KEY);
export const saveTaught = (_profileId: string | undefined, list: string[]) => writeJson(TAUGHT_KEY + SHARED, list);
export const loadBanned = (_profileId?: string): Set<string> => new Set(readShared(BANNED_KEY));
export const addBanned = (_profileId: string | undefined, pairs: string[]) => {
  const s = loadBanned();
  pairs.forEach((p) => s.add(p));
  writeJson(BANNED_KEY + SHARED, Array.from(s));
};

export function loadFixes(): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  try {
    const raw = JSON.parse(localStorage.getItem(FIXES_KEY) || '{}');
    if (raw && typeof raw === 'object') {
      for (const [w, inner] of Object.entries(raw as Record<string, unknown>)) {
        if (!inner || typeof inner !== 'object') continue;
        const m = new Map<string, number>();
        for (const [c, n] of Object.entries(inner as Record<string, unknown>)) if (typeof n === 'number' && n > 0) m.set(c, n);
        if (m.size) out.set(w, m);
      }
    }
  } catch { /* bỏ qua */ }
  return out;
}
const saveFixes = (m: Map<string, Map<string, number>>) => {
  const o: Record<string, Record<string, number>> = {};
  m.forEach((inner, w) => { o[w] = Object.fromEntries(inner); });
  writeJson(FIXES_KEY, o);
};
export const loadRejected = (): Set<string> => new Set(readArr(REJECTED_KEY));

/** Ghi nhận người dùng đã sửa `from` → `to` (học để lần sau chắc chắn hơn). */
export function recordFix(from: string, to: string) {
  const f = from.toLowerCase().normalize('NFC');
  const t = to.toLowerCase().normalize('NFC');
  if (!f || !t || f === t) return;
  const m = loadFixes();
  const inner = m.get(f) ?? new Map<string, number>();
  inner.set(t, (inner.get(t) ?? 0) + 1);
  m.set(f, inner);
  // Bạn đổi ý (trước sửa t→f, giờ sửa f→t): bỏ cặp ngược để không tự sửa qua lại
  const rev = m.get(t);
  if (rev?.delete(f) && rev.size === 0) m.delete(t);
  saveFixes(m);
  const rej = loadRejected();
  if (rej.delete(`${f}>${t}`)) writeJson(REJECTED_KEY, Array.from(rej));
}

/** Người dùng hoàn tác một lần tự sửa → coi cách sửa đó là sai, không gợi ý lại. */
export function rejectFix(from: string, to: string) {
  const f = from.toLowerCase().normalize('NFC');
  const t = to.toLowerCase().normalize('NFC');
  if (!f || !t) return;
  const rej = loadRejected();
  rej.add(`${f}>${t}`);
  writeJson(REJECTED_KEY, Array.from(rej));
  const m = loadFixes();
  const inner = m.get(f);
  if (inner?.delete(t)) {
    if (inner.size === 0) m.delete(f);
    saveFixes(m);
  }
}

// ============================================================
// Quan hệ giữa hai chữ: khác dấu / nghe gần giống / sai 1 ký tự
// ============================================================
export type ContextKind = 'dau' | 'am' | 'edit' | 'trunc' | 'near' | 'learned';

const keyCache = new Map<string, { sk: string; snd: string }>();

/** Khoá "nghe gần giống": gộp các cặp hay nghe nhầm / gõ nhầm (tr~ch, s~x, d~gi~r~v, l~n, c~t, n~ng~nh, i~y, hỏi~ngã). */
function soundKey(w: string): string {
  const [base, tone0] = splitTone(w);
  let b = base
    .replace(/^tr/, 'ch')
    .replace(/^x/, 's')
    .replace(/^gi(?=.)/, 'd')
    .replace(/^gi$/, 'di')
    .replace(/^[rv]/, 'd')
    .replace(/^l/, 'n')
    .replace(/(?:ng|nh)$/, 'n')
    .replace(/[ct]$/, 't')
    .replace(/y/g, 'i');
  if (!b) b = base;
  return `${b}|${tone0 === 3 ? 4 : tone0}`;
}

function wordKeys(w: string): { sk: string; snd: string } {
  let k = keyCache.get(w);
  if (!k) {
    k = { sk: skeleton(w).replace(/y/g, 'i'), snd: soundKey(w) };
    if (keyCache.size > 50000) keyCache.clear();
    keyCache.set(w, k);
  }
  return k;
}

function variantKind(w: string, c: string): Exclude<ContextKind, 'learned'> | null {
  if (w === c) return null;
  const a = wordKeys(w);
  const b = wordKeys(c);
  if (a.sk === b.sk) return 'dau';
  if (a.snd === b.snd) return 'am';
  if (Math.min(a.sk.length, b.sk.length) >= 3 && Math.abs(a.sk.length - b.sk.length) <= 1 && editDistance(a.sk, b.sk, 1) <= 1) return 'edit';
  // Chữ bị cụt (gi → giải, ngh → nghề): chữ đúng bắt đầu bằng chính chữ đang gõ, thiếu 1–3 chữ cái cuối
  if (a.sk.length >= 2 && a.sk.length <= 4 && b.sk.length - a.sk.length >= 1 && b.sk.length - a.sk.length <= 3 && b.sk.startsWith(a.sk)) return 'trunc';
  // Gõ thiếu chữ cái ở giữa/cuối (phươg → phương, gải → giải): chữ đang gõ là "chuỗi con" của chữ đúng
  const dl = b.sk.length - a.sk.length;
  if (a.sk.length >= 2 && dl >= 1 && dl <= 3 && isSubsequence(a.sk, b.sk)) return 'near';
  // Sai 2 ký tự trên chữ dài (nghiệp vụ gõ nghiêp vu…)
  if (Math.min(a.sk.length, b.sk.length) >= 5 && Math.abs(dl) <= 2 && editDistance(a.sk, b.sk, 2) <= 2) return 'near';
  // Gõ thừa 1–2 phím (giaopq → giáo, tuyenx → tuyển): chữ đúng là "chuỗi con" của chữ đang gõ
  if (b.sk.length >= 3 && -dl >= 1 && -dl <= 2 && isSubsequence(b.sk, a.sk)) return 'near';
  return null;
}

function isSubsequence(a: string, b: string): boolean {
  let i = 0;
  for (let j = 0; j < b.length && i < a.length; j++) if (a[i] === b[j]) i++;
  return i === a.length;
}

// ============================================================
// Truy vấn mô hình (cộng dồn nhiều mô hình, trừ cụm bị quên, trừ chính câu đang kiểm)
// ============================================================
export class Counts {
  private own: PhraseModel | null = null;

  constructor(private models: PhraseModel[], private banned: Set<string>, selfText?: string) {
    if (selfText) {
      this.own = new PhraseModel();
      this.own.addText(selfText, 1);
    }
  }
  private sum(pick: (m: PhraseModel) => Map<string, number>, key: string) {
    let n = 0;
    for (const m of this.models) n += pick(m).get(key) ?? 0;
    if (this.own) n -= pick(this.own).get(key) ?? 0;
    return Math.max(0, n);
  }
  private bannedAny(ws: string[]) {
    for (let i = 1; i < ws.length; i++) if (this.banned.has(`${ws[i - 1]} ${ws[i]}`)) return true;
    return false;
  }
  U(w: string) { return this.sum((m) => m.u, w); }
  B(a: string, b: string) {
    const k = `${a} ${b}`;
    return this.banned.has(k) ? 0 : this.sum((m) => m.b, k);
  }
  T(a: string, b: string, c: string) {
    if (this.bannedAny([a, b, c])) return 0;
    return this.sum((m) => m.t, `${a} ${b} ${c}`);
  }
  Q(a: string, b: string, c: string, d: string) {
    if (this.bannedAny([a, b, c, d])) return 0;
    return this.sum((m) => m.q, `${a} ${b} ${c} ${d}`);
  }
  /** Cặp cách một chữ: a _ c */
  S(a: string, c: string) { return this.sum((m) => m.s, `${a} _ ${c}`); }
  followers(p: string): Set<string> {
    const s = new Set<string>();
    for (const m of this.models) m.next.get(p)?.forEach((n, w) => { if (n > 0 && w !== '#') s.add(w); });
    return s;
  }
  predecessors(nx: string): Set<string> {
    const s = new Set<string>();
    for (const m of this.models) m.prev.get(nx)?.forEach((n, w) => { if (n > 0 && w !== '#') s.add(w); });
    return s;
  }
  followers2(p2: string): Set<string> {
    const s = new Set<string>();
    for (const m of this.models) m.next2.get(p2)?.forEach((n, w) => { if (n > 0 && w !== '#') s.add(w); });
    return s;
  }
  predecessors2(n2: string): Set<string> {
    const s = new Set<string>();
    for (const m of this.models) m.prev2.get(n2)?.forEach((n, w) => { if (n > 0 && w !== '#') s.add(w); });
    return s;
  }
}

// ============================================================
// Phát hiện lỗi theo ngữ cảnh
// ============================================================
export interface PairCount { text: string; count: number }

export interface ContextIssue extends SpellIssue {
  kind: ContextKind;
  /** Chữ bên trái / phải (chữ thường) dùng làm ngữ cảnh. */
  left?: string;
  right?: string;
  /** Các cặp đúng đã gặp (chữ gợi ý + chữ bên cạnh) và các cặp của chữ đang nghi sai. */
  goodPairs: PairCount[];
  badPairs: PairCount[];
  /** Cụm chữ gốc quanh chữ nghi sai (giữ nguyên chữ số) — dùng để dạy khi bấm "Cụm này đúng". */
  phrase: string;
}

export interface ContextOptions {
  dict: SpellDict;
  models: PhraseModel[];
  banned?: Set<string>;
  corrections?: Map<string, Map<string, number>>;
  rejected?: Set<string>;
  /** Văn bản gốc đang có trong mô hình (để trừ chính nó ra, tránh tự "chứng minh" cho lỗi của mình). */
  selfText?: string;
  /** Vị trí bắt đầu của các chữ đã bị kiểm tra âm tiết báo lỗi — bỏ qua ở đây. */
  skipStarts?: Set<number>;
  /** Chữ người dùng đã bảo bỏ qua / chữ đúng theo từ điển viết — chữ không có nghĩa nằm trong tập này thì không đoán. */
  ignore?: Set<string>;
}

interface Flagged { c: string; kind: ContextKind; good: number; bad: number; gL: number; gR: number; score: number; bonus: number }

export function checkContext(text: string, opts: ContextOptions): ContextIssue[] {
  const base = checkContextCore(text, opts);
  const na = checkNoAccent(text, opts);
  const naSure = new Map(na.filter((i) => i.confidence === 'sure').map((i) => [i.start, i]));
  const merged = base.map((i) => (i.confidence !== 'sure' && naSure.has(i.start) ? naSure.get(i.start)! : i));
  const seen = new Set(merged.map((i) => i.start));
  return merged.concat(na.filter((i) => !seen.has(i.start)));
}

function checkContextCore(text: string, opts: ContextOptions): ContextIssue[] {
  const issues: ContextIssue[] = [];
  if (!text) return issues;
  const banned = opts.banned ?? new Set<string>();
  const counts = new Counts(opts.models, banned, opts.selfText);
  const { dict } = opts;
  const validC = (c: string) => dict.keys.has(syllableKey(c)) || counts.U(c) >= 5;
  // Chữ mà bạn từng hoàn tác (sửa tay về lại): không đoán chữ khác thay vào (chỉ trường hợp khác dấu mới còn xét riêng từng cặp)
  const rejectedFrom = new Set<string>();
  opts.rejected?.forEach((k) => { const i = k.indexOf('>'); if (i > 0) rejectedFrom.add(k.slice(0, i)); });

  for (const seg of segments(text)) {
    for (let i = 0; i < seg.length; i++) {
      const tok = seg[i];
      if (tok.num) continue;
      if (opts.skipStarts?.has(tok.start)) continue;
      const raw = tok.raw;
      const w = tok.w;
      // Viết tắt / mã (có chữ hoa ở giữa hoặc toàn chữ hoa) → bỏ qua
      if (/\p{Lu}/u.test(raw.slice(1))) continue;
      if (raw.length === 1 && raw !== raw.toLowerCase()) continue;
      // Chữ không có nghĩa (gõ thiếu/sai ký tự) cũng được ngữ cảnh đoán: ứng viên lấy từ chữ hay đi cùng với các chữ bên cạnh
      if (!dict.keys.has(syllableKey(w)) && (opts.ignore?.has(w) || w.length < 2)) continue;
      // Cửa sổ ngữ cảnh: 2 chữ bên trái, 2 chữ bên phải
      const p2 = i > 1 ? seg[i - 2].w : null;
      const p = i > 0 ? seg[i - 1].w : null;
      const nx = i < seg.length - 1 ? seg[i + 1].w : null;
      const n2 = i < seg.length - 2 ? seg[i + 2].w : null;
      if (!p && !nx) continue;
      const isName = i > 0 && raw[0] !== raw[0].toLowerCase();

      /** Bằng chứng của chữ x ở bên trái / bên phải / ôm hai bên (câu dài được tính nặng hơn cặp ngắn). */
      const sideL = (x: string) => (p ? counts.B(p, x) + (p2 ? 2 * counts.T(p2, p, x) + 0.5 * counts.S(p2, x) : 0) : 0);
      const sideR = (x: string) => (nx ? counts.B(x, nx) + (n2 ? 2 * counts.T(x, nx, n2) + 0.5 * counts.S(x, n2) : 0) : 0);
      const sideM = (x: string) =>
        (p && nx ? 2 * counts.T(p, x, nx) : 0) +
        (p2 && p && nx ? 3 * counts.Q(p2, p, x, nx) : 0) +
        (p && nx && n2 ? 3 * counts.Q(p, x, nx, n2) : 0);

      const wL = sideL(w);
      const wR = sideR(w);
      const wM = sideM(w);
      const learned = opts.corrections?.get(w);
      const isNW = !dict.keys.has(syllableKey(w));
      // Cụm quen thuộc thì bỏ qua — trừ khi chính bạn từng sửa chữ này (chữ sai đã lọt vào kho học).
      // Chữ không có nghĩa thì không được 'tin' chỉ vì đã gõ nhiều lần: so tỉ lệ với chữ đúng ở bước sau.
      const weakW = isNW || counts.U(w) <= 12; // chữ ít gặp (hoặc không có nghĩa): không được 'tin' chỉ vì đã gõ vài lần
      if (!learned && !weakW) {
        if (wM >= 4) continue;
        if (wL >= 3 && (wR >= 3 || !nx)) continue;
        if (wR >= 3 && !p) continue;
      }
      const bad0 = wL + wR + wM;
      const uW = counts.U(w);

      const cands = new Set<string>();
      if (p) counts.followers(p).forEach((c) => cands.add(c));
      if (nx) counts.predecessors(nx).forEach((c) => cands.add(c));
      if (p2) counts.followers2(p2).forEach((c) => cands.add(c));
      if (n2) counts.predecessors2(n2).forEach((c) => cands.add(c));
      learned?.forEach((_n, c) => cands.add(c));

      const flagged: Flagged[] = [];
      cands.forEach((c) => {
        if (c === w) return;
        if (opts.rejected?.has(`${w}>${c}`)) return;
        const bonus = learned?.get(c) ?? 0;
        // Bạn từng sửa c → w (tức w mới là đúng) thì không bao giờ gợi ý đổi w thành c
        if (opts.corrections?.get(c)?.has(w)) return;
        const kind: ContextKind | null = variantKind(w, c) ?? (bonus > 0 ? 'learned' : null);
        if (!kind) return;
        if (kind !== 'dau' && bonus === 0 && rejectedFrom.has(w)) return;
        if (!validC(c)) return;
        const uC = counts.U(c);
        // Chữ gợi ý hiếm hơn hẳn chữ đang dùng (≥8 lần) → nhiều khả năng chính chữ gợi ý mới là lỗi đã lọt vào kho học
        if (bonus === 0 && uC * 8 < uW && bad0 > 0) return; // chữ đang dùng chưa từng đi với chữ bên cạnh (bad0 = 0) thì độ phổ biến không còn quan trọng
        const gL = sideL(c);
        const gR = sideR(c);
        const gM = sideM(c);
        // Chữ đang dùng đã quen với một bên (≥3) mà chữ gợi ý ít đi với bên đó hơn → đó là chữ khác nghĩa, không phải lỗi
        // (vd "mô hình thực hiện": "thực" quen với "hiện" nên không đổi thành "thức" dù "hình thức" rất hay gặp)
        if (bonus === 0 && wL >= 3 && gL < wL) return;
        if (bonus === 0 && wR >= 3 && gR < wR) return;
        const good = gL + gR + gM + Math.min(12, bonus * 3);
        const bad = bonus >= 2 ? 0 : bonus === 1 ? Math.floor(bad0 / 2) : bad0;
        const minGood = kind === 'dau' ? 2 : kind === 'am' ? 3 : kind === 'edit' ? 4 : (kind === 'trunc' || kind === 'near') ? 5 : 2;
        if (good < minGood || bad * 4 > good) return;
        // Hai chữ đều thông dụng (dễ lẫn nghĩa như thức/thực, tra/trà): phải có bằng chứng từ CẢ HAI phía, hoặc từ cụm dài
        if (bonus === 0 && uW >= 30 && uC >= 30) {
          const bothSides = p && nx ? gL >= 2 && gR >= 2 : false;
          if (!bothSides && gM < 4 && good < Math.max(12, minGood * 4)) return;
        }
        // Chữ đang dùng vốn là chữ có nghĩa, chỉ khác dấu / nghe gần giống chữ gợi ý (đủ ~ dữ): chỉ một phía ủng hộ là chưa đủ,
        // phải có bằng chứng từ CẢ HAI phía (hoặc từ cụm dài) mới coi là gõ nhầm.
        if (bonus === 0 && !isNW && (kind === 'dau' || kind === 'am') && p && nx && !(gL >= 2 && gR >= 2) && gM < 4) return;
        const score = good - 3 * bad + (kind === 'dau' ? 2 : kind === 'am' ? 1 : 0);
        flagged.push({ c, kind, good, bad, gL, gR, score, bonus });
      });
      if (flagged.length === 0) continue;
      flagged.sort((a, b) => b.score - a.score || counts.U(b.c) - counts.U(a.c));
      const best = flagged[0];
      const nwDominant = weakW && best.good >= 12 && best.good >= 4 * best.bad && (isNW || counts.U(best.c) >= 3 * uW); // chữ ít gặp mà chữ đúng áp đảo trong kho
      if (isName && !(best.good >= 10 && best.bad === 0) && !nwDominant) continue; // tên riêng: chỉ báo khi bằng chứng rất mạnh, và không bao giờ tự sửa

      const second = flagged[1];
      // Chữ sai 1 ký tự chỉ được tự sửa khi chữ đang dùng gần như chưa từng xuất hiện và bằng chứng rất mạnh
      const strong = nwDominant || best.kind === 'dau' || best.kind === 'am' || best.kind === 'learned' ||
        ((best.kind === 'edit' || best.kind === 'trunc' || best.kind === 'near') && best.bad === 0 &&
          ((counts.U(w) <= 2 && best.good >= (best.kind === 'edit' ? 12 : 10)) ||
            // chữ đang dùng chưa từng đi với chữ bên cạnh nào, còn chữ gợi ý đi rất quen với CẢ HAI bên (trên địa bàn tỉnh)
            (best.gL >= 4 && best.gR >= 4 && best.good >= 14)));
      const need = uW >= 30 ? 12 : best.kind === 'am' ? 8 : 6;
      const sure =
        (!isName || nwDominant) && strong && best.good >= need && (best.bad <= 1 || nwDominant) && (best.gL >= 3 || best.gR >= 3 || best.kind === 'learned' || best.bonus >= 2) &&
        (!second || flagged.slice(1).every((f) => (f.kind !== best.kind && (best.kind === 'dau' || best.kind === 'am') ? f.score * 0.3 : f.score) * 3 <= best.score));

      const goodPairs: PairCount[] = [];
      if (p && counts.B(p, best.c) > 0) goodPairs.push({ text: `${p} ${best.c}`, count: counts.B(p, best.c) });
      if (nx && counts.B(best.c, nx) > 0) goodPairs.push({ text: `${best.c} ${nx}`, count: counts.B(best.c, nx) });
      if (goodPairs.length === 0 && p2 && counts.S(p2, best.c) > 0) goodPairs.push({ text: `${p2} _ ${best.c}`, count: counts.S(p2, best.c) });
      if (goodPairs.length === 0 && n2 && counts.S(best.c, n2) > 0) goodPairs.push({ text: `${best.c} _ ${n2}`, count: counts.S(best.c, n2) });
      const badPairs: PairCount[] = [];
      if (p) badPairs.push({ text: `${p} ${w}`, count: counts.B(p, w) });
      if (nx) badPairs.push({ text: `${w} ${nx}`, count: counts.B(w, nx) });

      issues.push({
        start: tok.start,
        end: tok.end,
        word: raw,
        suggestions: flagged.slice(0, 4).map((f) => matchCase(raw, f.c)),
        confidence: sure ? 'sure' : 'maybe',
        kind: best.kind,
        left: p ?? undefined,
        right: nx ?? undefined,
        goodPairs,
        badPairs,
        phrase: [i > 0 ? seg[i - 1].raw : '', raw, i < seg.length - 1 ? seg[i + 1].raw : ''].filter(Boolean).join(' ').toLowerCase(),
      });
    }
  }
  return issues;
}

// ============================================================
// Gõ KHÔNG DẤU (gõ nhanh quên bỏ dấu): khôi phục dấu theo cả cụm
// ============================================================
const skIndexCache = new WeakMap<PhraseModel, { n: number; idx: Map<string, string[]> }>();
function skeletonWords(m: PhraseModel, sk: string): string[] | undefined {
  let c = skIndexCache.get(m);
  if (!c || c.n !== m.u.size) {
    const idx = new Map<string, string[]>();
    m.u.forEach((_n, w) => {
      if (w === '#' || !/^\p{L}+$/u.test(w)) return;
      const k = skeleton(w);
      const a = idx.get(k);
      if (a) a.push(w); else idx.set(k, [w]);
    });
    c = { n: m.u.size, idx };
    skIndexCache.set(m, c);
  }
  return c.idx.get(sk);
}

/**
 * Chữ gõ không dấu (bao cao tinh hinh): chọn cách đặt dấu cho CẢ CỤM sao cho các cặp chữ đã từng gặp nhiều nhất
 * (quy hoạch động theo cặp chữ), rồi chỉ đổi chữ nào có bằng chứng rõ rệt hơn hẳn cách để nguyên.
 * Chỉ dùng chữ đã có trong kho học; chữ đã có dấu giữ nguyên làm điểm tựa.
 */
export function checkNoAccent(text: string, opts: ContextOptions): ContextIssue[] {
  const out: ContextIssue[] = [];
  if (!text || !/[a-z]/i.test(text)) return out;
  const counts = new Counts(opts.models, opts.banned ?? new Set<string>(), opts.selfText);
  const { dict } = opts;
  for (const seg of segments(text)) {
    const n = seg.length;
    if (n < 2) continue;
    // Ứng viên cho từng chữ: chỉ chữ KHÔNG dấu hoàn toàn mới được thêm dấu
    const cand: string[][] = [];
    let any = false;
    for (let i = 0; i < n; i++) {
      const t = seg[i];
      const w = t.w;
      // Chữ dính liền với chữ số (the63, va2) là chữ gõ VNI chưa đổi dấu: để phần sửa lỗi gõ xử lý, không tự thêm dấu để lại số
      const gluedDigit = /\d/.test(text[t.end] ?? '') || /\d/.test(text[t.start - 1] ?? '');
      const eligible = !t.num && !gluedDigit && w.length >= 2 && skeleton(w) === w && /^[a-z]+$/.test(w) &&
        !/\p{Lu}/u.test(t.raw.slice(1)) && !(i > 0 && t.raw[0] !== t.raw[0].toLowerCase());
      if (!eligible) { cand.push([w]); continue; }
      const set = new Set<string>([w]);
      for (const m of opts.models) skeletonWords(m, w)?.forEach((c) => {
        if (c !== w && counts.U(c) >= 1 && !opts.rejected?.has(`${w}>${c}`) && (dict.keys.has(syllableKey(c)) || counts.U(c) >= 5)) set.add(c);
      });
      if (set.size > 1) any = true;
      cand.push(Array.from(set));
    }
    if (!any) continue;
    // Quy hoạch động: điểm = Σ ln(1 + số lần cặp chữ liền nhau đã gặp) + chút điểm cho chữ phổ biến
    const pair = (a: string, b: string) => Math.log(1 + counts.B(a, b));
    const uni = (c: string) => 0.05 * Math.log(1 + counts.U(c));
    let prev = cand[0].map((c) => ({ s: uni(c), from: -1 }));
    const back: number[][] = [cand[0].map(() => -1)];
    for (let i = 1; i < n; i++) {
      const cur = cand[i].map((c, k) => {
        let best = -Infinity, bj = 0;
        for (let j = 0; j < cand[i - 1].length; j++) {
          const v = prev[j].s + pair(cand[i - 1][j], c);
          if (v > best) { best = v; bj = j; }
        }
        void k;
        return { s: best + uni(c), from: bj };
      });
      back.push(cur.map((x) => x.from));
      prev = cur;
    }
    let bk = 0;
    for (let k = 1; k < prev.length; k++) if (prev[k].s > prev[bk].s) bk = k;
    const path: string[] = new Array(n);
    for (let i = n - 1; i >= 0; i--) { path[i] = cand[i][bk]; bk = back[i][bk]; }
    for (let i = 0; i < n; i++) {
      const w = seg[i].w;
      const c = path[i];
      if (c === w) continue;
      const pf = (k: number) => (k >= 0 && k < n ? path[k] : null);
      const po = (k: number) => (k >= 0 && k < n ? seg[k].w : null);
      const evidence = (x: string, P: (k: number) => string | null) => {
        const p = P(i - 1), p2 = P(i - 2), nx = P(i + 1), n2 = P(i + 2);
        return (p ? counts.B(p, x) : 0) + (nx ? counts.B(x, nx) : 0) +
          (p && nx ? 2 * counts.T(p, x, nx) : 0) + (p2 && p ? counts.T(p2, p, x) : 0) + (nx && n2 ? counts.T(x, nx, n2) : 0);
      };
      const good = evidence(c, pf);
      const bad = Math.max(evidence(w, pf), evidence(w, po));
      if (good < 2 || good < 2 * bad + 1) continue;
      const sure = good >= 3 && good >= 3 * bad + 2;
      const p = pf(i - 1), nx = pf(i + 1);
      const goodPairs: PairCount[] = [];
      if (p && counts.B(p, c) > 0) goodPairs.push({ text: `${p} ${c}`, count: counts.B(p, c) });
      if (nx && counts.B(c, nx) > 0) goodPairs.push({ text: `${c} ${nx}`, count: counts.B(c, nx) });
      out.push({
        start: seg[i].start, end: seg[i].end, word: seg[i].raw,
        suggestions: [matchCase(seg[i].raw, c)],
        confidence: sure ? 'sure' : 'maybe',
        kind: 'dau',
        left: po(i - 1) ?? undefined, right: po(i + 1) ?? undefined,
        goodPairs, badPairs: [],
        phrase: [i > 0 ? seg[i - 1].raw : '', seg[i].raw, i < n - 1 ? seg[i + 1].raw : ''].filter(Boolean).join(' ').toLowerCase(),
      });
    }
  }
  return out;
}

/** Tự sửa các lỗi ngữ cảnh CHẮC CHẮN rất cao. */
export function autoFixContext(text: string, opts: ContextOptions): { text: string; changes: { from: string; to: string }[] } {
  const sure = checkContext(text, opts).filter((i) => i.confidence === 'sure');
  if (sure.length === 0) return { text, changes: [] };
  return {
    text: applyFixes(text, sure.map((i) => ({ start: i.start, end: i.end, to: i.suggestions[0] }))),
    changes: sure.map((i) => ({ from: i.word, to: i.suggestions[0] })),
  };
}

/** Cửa sổ ngữ cảnh quanh một chữ (để "Chữ này đúng" dạy luôn cụm đó). */
export function windowPhrase(issue: ContextIssue): string {
  return issue.phrase || [issue.left, issue.word.toLowerCase(), issue.right].filter(Boolean).join(' ');
}

/** Các chữ không có nghĩa trong một câu "dạy" — để cảnh báo trước khi học. */
export function suspiciousWords(sentence: string, dict: SpellDict): string[] {
  const out: string[] = [];
  for (const seg of segments(sentence)) {
    for (const t of seg) {
      if (t.num) continue;
      if (/\p{Lu}/u.test(t.raw.slice(1))) continue;
      if (t.raw.length >= 2 && !dict.keys.has(syllableKey(t.w)) && skeleton(t.raw) !== t.raw) out.push(t.raw);
    }
  }
  return out;
}


// ============================================================
// Học từ những lần bạn tự chỉnh sửa
// ============================================================
/** Hai chữ có phải là "cùng một chữ viết/nghe sai" (khác dấu / nghe gần giống / sai 1 ký tự) không. */
export const isSpellVariant = (a: string, b: string) => variantKind(a, b) !== null;

const WORD_RE = /[\p{L}\p{M}]+/gu;
const wordsOf = (t: string) => (t.normalize('NFC').toLowerCase().match(WORD_RE) ?? []);

/**
 * So bản trước / sau của một câu, rút ra các chữ bạn đã ĐỔI (sai → đúng).
 * Chỉ lấy các chỗ đổi 1-1 giữa hai mốc giữ nguyên, và chỉ khi hai chữ thực sự là biến thể chính tả của nhau
 * (đổi dấu / nghe gần giống / sai 1 ký tự) và chữ mới là chữ có nghĩa. Viết lại câu, thêm/bớt ý thì bỏ qua.
 */
export function extractEditPairs(before: string, after: string, dict: SpellDict): { from: string; to: string }[] {
  const a = wordsOf(before);
  const b = wordsOf(after);
  if (!a.length || !b.length || a.join(' ') === b.join(' ')) return [];
  const n = a.length, m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { from: string; to: string }[] = [];
  let i = 0, j = 0;
  let del: string[] = [], ins: string[] = [];
  let changedWords = 0;
  const flush = () => {
    if (del.length && del.length === ins.length) {
      for (let k = 0; k < del.length; k++) {
        const f = del[k], t = ins[k];
        if (f !== t && syllableKey(f) !== syllableKey(t) && f.length <= 12 && t.length <= 12 && variantKind(f, t) && dict.keys.has(syllableKey(t))) out.push({ from: f, to: t });
      }
    }
    changedWords += Math.max(del.length, ins.length);
    del = []; ins = [];
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { flush(); i++; j++; }
    else if (j >= m || (i < n && dp[i + 1][j] >= dp[i][j + 1])) { del.push(a[i]); i++; }
    else { ins.push(b[j]); j++; }
  }
  flush();
  // Sửa quá nhiều chữ cùng lúc = viết lại câu, không phải sửa chính tả
  if (changedWords > Math.max(4, Math.ceil(a.length / 2))) return [];
  return out.slice(0, 6);
}

/** Học từ một lần chỉnh sửa: ghi nhận các cặp sai → đúng. Trả về các cặp đã học. */
export function learnFromEdit(before: string, after: string, dict: SpellDict): { from: string; to: string }[] {
  const pairs = extractEditPairs(before, after, dict);
  pairs.forEach((p) => recordFix(p.from, p.to));
  return pairs;
}

export function listFixes(): { from: string; to: string; n: number }[] {
  const out: { from: string; to: string; n: number }[] = [];
  loadFixes().forEach((inner, from) => inner.forEach((n, to) => out.push({ from, to, n })));
  return out.sort((x, y) => y.n - x.n || x.from.localeCompare(y.from));
}

/** Quên một cặp đã học (và không gợi ý lại cặp đó). */
export function deleteFix(from: string, to: string) {
  rejectFix(from, to);
}


// ============================================================
// Chữ gõ hỏng do bộ gõ (Telex/VNI chưa kịp đổi): "hnanh2", "nfghe62", "khao3"
// ============================================================
const VNI_TONE: Record<string, number> = { '1': 2, '2': 1, '3': 4, '4': 3, '5': 5 }; // 1 sắc, 2 huyền, 3 hỏi, 4 ngã, 5 nặng
const TELEX_TONE: Record<string, number> = { s: 2, f: 1, r: 4, x: 3, j: 5 };
const MARK6: Record<string, string> = { a: 'â', e: 'ê', o: 'ô' };
const MARK7: Record<string, string> = { o: 'ơ', u: 'ư' };

/** Mọi cách đặt dấu mũ/móc/trăng/đ theo các phím số 6-9 có trong chuỗi. */
function applyVniMarks(letters: string, digits: string): string[] {
  let outs = [letters];
  for (const d of digits) {
    if (d === '1' || d === '2' || d === '3' || d === '4' || d === '5') continue;
    const next: string[] = [];
    for (const o of outs) {
      const chars = Array.from(o);
      chars.forEach((c, i) => {
        const put = (r: string) => { const cp = chars.slice(); cp[i] = r; next.push(cp.join('')); };
        if (d === '6' && MARK6[c]) put(MARK6[c]);
        else if (d === '7' && MARK7[c]) put(MARK7[c]);
        else if (d === '8' && c === 'a') put('ă');
        else if (d === '9' && c === 'd') put('đ');
      });
      // "uo" + 7 → "ươ"
      if (d === '7') { const k = o.indexOf('uo'); if (k >= 0) next.push(o.slice(0, k) + 'ươ' + o.slice(k + 2)); }
    }
    outs = Array.from(new Set(next));
    if (outs.length === 0) return [];
  }
  return outs;
}

/** Các biến thể dấu (â ê ô ơ ư ă đ) của một chuỗi chữ không dấu, mỗi lần đổi 1 ký tự. */
function markVariants(v: string): string[] {
  const MAP: Record<string, string[]> = { a: ['ă', 'â'], e: ['ê'], o: ['ô', 'ơ'], u: ['ư'], d: ['đ'] };
  const out: string[] = [];
  const chars = Array.from(v);
  chars.forEach((c, i) => (MAP[c] ?? []).forEach((r) => { const cp = chars.slice(); cp[i] = r; out.push(cp.join('')); }));
  return out;
}

// Chữ cái lẫn số VNI: số có thể ở cuối (hanh2, nghe62) hoặc xen giữa (gia1o, to63)
const TYPED_TOKEN_RE = /(?<![\p{L}\p{N}])\p{L}[\p{L}\p{N}]*(?![\p{L}\p{N}])/gu;

/**
 * Chữ gõ hỏng do bộ gõ: chữ cái dính số kiểu VNI ("hanh2" = hành, "nghe62" = nghề), có thể thừa 1 phím ("hnanh2", "nfghe62").
 * Chỉ báo khi giải mã ra đúng một âm tiết có nghĩa (an toàn để tự sửa).
 */
type TypingOpts = { freq?: Map<string, number>; models?: PhraseModel[]; banned?: Set<string> };
function checkDigitTyping(text: string, dict: SpellDict, opts: TypingOpts = {}): SpellIssue[] {
  const counts = opts.models ? new Counts(opts.models, opts.banned ?? new Set<string>()) : null;
  const issues: SpellIssue[] = [];
  TYPED_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TYPED_TOKEN_RE.exec(text))) {
    const raw = m[0];
    if (!/\d/.test(raw) || /0/.test(raw) || !/^[\p{L}]+[\p{L}\p{N}]*$/u.test(raw)) continue;
    const digitsAll = raw.replace(/\D/g, '');
    const lettersAll = raw.replace(/\d/g, '');
    if (lettersAll.length < 2 || digitsAll.length > 3) continue;
    const lettersRaw = lettersAll.normalize('NFC');
    if (lettersRaw !== lettersRaw.toLowerCase() && lettersRaw.slice(1) !== lettersRaw.slice(1).toLowerCase()) continue; // mã viết hoa (A4, H5N1…)
    const letters = lettersRaw.toLowerCase();
    const digits = digitsAll;
    const toneDigits = digits.split('').filter((d) => VNI_TONE[d]);
    const baseTone = toneDigits.length ? VNI_TONE[toneDigits[toneDigits.length - 1]] : 0;
    // 0 phím thừa trước, rồi mới thử bỏ 1 phím
    const attempts: { v: string; tone: number; dels: number }[] = [{ v: letters, tone: baseTone, dels: 0 }];
    if (letters.length >= 3) {
      for (let i = 0; i < letters.length; i++) {
        const ch = letters[i];
        attempts.push({ v: letters.slice(0, i) + letters.slice(i + 1), tone: baseTone || (TELEX_TONE[ch] ?? 0), dels: 1 });
      }
    }
    // Phím thừa gõ SAU phím dấu (thuong7ee → thương): bỏ 2–3 chữ cuối đứng sau chữ số cuối cùng
    const tail = raw.length - 1 - raw.search(/\d(?=\D*$)/);
    for (let k = 2; k <= Math.min(3, tail); k++) {
      const v = letters.slice(0, letters.length - k);
      if (v.length >= 2) attempts.push({ v, tone: baseTone, dels: k });
    }
    let found: string[] = [];
    let usedDels = 0;
    for (const dels of [0, 1, 2, 3]) {
      const set = new Set<string>();
      for (const a of attempts.filter((x) => x.dels === dels)) {
        for (const base of applyVniMarks(a.v, digits)) {
          const key = `${base.normalize('NFC')}|${a.tone}`;
          if (dict.keys.has(key)) set.add(renderKey(key));
        }
        // Thiếu phím dấu mũ/móc (tio3 = tổ): thử thêm các biến thể dấu của chữ, để ngữ cảnh chọn (tỏ / tổ / tở)
        if (counts && dels === 1) {
          for (const base of markVariants(a.v)) {
            const key = `${base.normalize('NFC')}|${a.tone}`;
            if (dict.keys.has(key)) set.add(renderKey(key));
          }
        }
      }
      if (set.size) { found = Array.from(set); usedDels = dels; break; }
    }
    // Gõ sai cả phần chữ cái (pooh63 = phổ: thừa "o" và "h" nằm sai chỗ): so khung chữ không dấu với từ điển (sai ≤ 2 phím),
    // lọc theo dấu thanh/dấu mũ-móc mà các phím số đã chỉ ra, rồi CHỈ chọn khi chữ bên cạnh xác nhận.
    let fuzzy = false;
    if (found.length === 0) {
      if (!counts || letters.length < 3 || letters.length > 9 || !/^[a-z]+$/.test(letters)) continue;
      const markDigits = digits.split('').filter((d) => d >= '6' && d <= '9');
      if (!baseTone && markDigits.length === 0) continue;
      const needMark = (base: string) => markDigits.every((d) => (d === '6' ? /[âêô]/.test(base) : d === '7' ? /[ơư]/.test(base) : d === '8' ? /ă/.test(base) : /đ/.test(base)));
      const near = new Set<string>();
      for (const sk of dict.skeletons) {
        if (Math.abs(sk.length - letters.length) > 2) continue;
        const ed = editDistance(letters, sk, 2);
        if (ed > 2 || (ed === 2 && sk[0] !== letters[0])) continue; // sai 2 phím thì chữ đầu phải đúng
        for (const key of dict.bySkeleton.get(sk) ?? []) {
          const [base, t] = key.split('|');
          if (Number(t) !== baseTone || !needMark(base)) continue;
          near.add(renderKey(key));
        }
      }
      if (!near.size) continue;
      found = Array.from(near);
      fuzzy = true;
    }
    let sure = found.length === 1;
    if (sure && usedDels >= 1) {
      // Phải bỏ bớt phím mới ra chữ có nghĩa → chỉ tự sửa khi hợp ngữ cảnh (tránh chu7c → "chư")
      // Bằng chứng gồm cả cặp chữ liền kề lẫn cặp cách một chữ (nhà _ thương), vì chữ bên cạnh có thể cũng đang gõ sai (tìn thương).
      const f1 = found[0].toLowerCase();
      const before = text.slice(0, m.index).match(/(?:([\p{L}]+)\s+)?([\p{L}]+)\s*$/u);
      const after = text.slice(m.index + raw.length).match(/^\s*([\p{L}]+)(?:\s+([\p{L}]+))?/u);
      const pw1 = before?.[2]?.toLowerCase();
      const p21 = before?.[1]?.toLowerCase();
      const nw1 = after?.[1]?.toLowerCase();
      const n21 = after?.[2]?.toLowerCase();
      const ev = !!counts && (pw1 ? counts.B(pw1, f1) : 0) + (nw1 ? counts.B(f1, nw1) : 0) + (p21 ? counts.S(p21, f1) : 0) + (n21 ? counts.S(f1, n21) : 0);
      sure = ev >= 3;
    }
    if (fuzzy) {
      const pw = text.slice(0, m.index).match(/(?:([\p{L}]+)\s+)?([\p{L}]+)\s*$/u);
      const nx = text.slice(m.index + raw.length).match(/^\s*([\p{L}]+)(?:\s+([\p{L}]+))?/u);
      const p1 = pw?.[2]?.toLowerCase(); const p2 = pw?.[1]?.toLowerCase();
      const n1 = nx?.[1]?.toLowerCase(); const n2 = nx?.[2]?.toLowerCase();
      const scored = found.map((f) => {
        const c = f.toLowerCase();
        return { f, sc: (p1 ? counts!.B(p1, c) : 0) + (n1 ? counts!.B(c, n1) : 0) + (p2 ? counts!.S(p2, c) : 0) + (n2 ? counts!.S(c, n2) : 0) };
      }).sort((x, y) => y.sc - x.sc);
      if (scored[0].sc < 3) continue;
      found = scored.filter((x) => x.sc > 0).map((x) => x.f);
      sure = scored[0].sc >= 3 && (!scored[1] || scored[1].sc * 2 <= scored[0].sc);
    } else if (found.length > 1 && counts) {
      // Nhiều cách giải mã (hành / nành): chọn theo chữ bên cạnh và độ thông dụng trong kho câu đã học
      const pw = text.slice(0, m.index).match(/([\p{L}]+)\s*$/u)?.[1]?.toLowerCase();
      const nw = text.slice(m.index + raw.length).match(/^\s*([\p{L}]+)/u)?.[1]?.toLowerCase();
      const scored = found.map((f) => {
        const c = f.toLowerCase();
        return { f, sc: (pw ? counts.B(pw, c) : 0) + (nw ? counts.B(c, nw) : 0) + 0.5 * counts.U(c) };
      }).sort((x, y) => y.sc - x.sc);
      found = scored.map((x) => x.f);
      sure = scored[0].sc >= 3 && scored[1].sc * 3 <= scored[0].sc;
    } else if (opts.freq) found.sort((a, b) => (opts.freq!.get(b) ?? 0) - (opts.freq!.get(a) ?? 0));
    void usedDels;
    issues.push({
      start: m.index,
      end: m.index + raw.length,
      word: raw,
      suggestions: found.map((f) => matchCase(raw.replace(/[1-9]+$/, ''), f)),
      confidence: sure ? 'sure' : 'maybe',
    });
  }
  return issues;
}

/** Tự sửa các chữ gõ hỏng do bộ gõ khi giải mã chắc chắn. */
export function autoFixTyping(text: string, dict: SpellDict, opts: TypingOpts = {}): { text: string; changes: { from: string; to: string }[] } {
  const sure = checkTyping(text, dict, opts).filter((i) => i.confidence === 'sure');
  if (!sure.length) return { text, changes: [] };
  return {
    text: applyFixes(text, sure.map((i) => ({ start: i.start, end: i.end, to: i.suggestions[0] }))),
    changes: sure.map((i) => ({ from: i.word, to: i.suggestions[0] })),
  };
}


// ============================================================
// Các kiểu lỗi gõ phím khác: Telex chưa kịp đổi (nguoiwf, giaos), dính chữ (giáoviên), tách chữ (tạ o)
// ============================================================
const TELEX_TONE_LETTERS = 'sfrxjz';
const TELEX_MARKS: [string, string][] = [['dd', 'đ'], ['aa', 'â'], ['ee', 'ê'], ['oo', 'ô'], ['aw', 'ă'], ['uow', 'ươ'], ['ow', 'ơ'], ['uw', 'ư'], ['w', 'ư']];

function telexMarkVariants(v: string): string[] {
  const outs = new Set<string>([v]);
  let frontier = [v];
  for (let depth = 0; depth < 4; depth++) {
    const next: string[] = [];
    for (const cur of frontier) {
      for (const [pat, rep] of TELEX_MARKS) {
        let idx = cur.indexOf(pat);
        while (idx >= 0) {
          const r = cur.slice(0, idx) + rep + cur.slice(idx + pat.length);
          if (!outs.has(r)) { outs.add(r); next.push(r); }
          idx = cur.indexOf(pat, idx + 1);
        }
      }
    }
    if (!next.length) break;
    frontier = next;
  }
  return Array.from(outs);
}

/** Giải mã chữ gõ Telex mà bộ gõ chưa đổi: "nguoiwf" → người, "giaos" → giáo. Trả về các âm tiết có nghĩa. */
function decodeTelex(raw: string, dict: SpellDict): string[] {
  const t = raw.toLowerCase();
  if (!/^[a-z]{3,9}$/.test(t)) return [];
  const found = new Set<string>();
  const tries: { s: string; tone: number }[] = [{ s: t, tone: 0 }];
  // phím dấu thanh ở cuối chữ hoặc ngay sau nguyên âm cuối
  const last = t[t.length - 1];
  if (TELEX_TONE_LETTERS.includes(last)) tries.push({ s: t.slice(0, -1), tone: last === 'z' ? 0 : TELEX_TONE[last] });
  for (let i = 1; i < t.length - 1; i++) {
    if (TELEX_TONE_LETTERS.includes(t[i]) && /[aeiouyw]/.test(t[i - 1]) && !/[aeiouyw]/.test(t[i + 1])) tries.push({ s: t.slice(0, i) + t.slice(i + 1), tone: t[i] === 'z' ? 0 : TELEX_TONE[t[i]] });
  }
  for (const a of tries) {
    for (const base of telexMarkVariants(a.s)) {
      const key = `${base.normalize('NFC')}|${a.tone}`;
      if (dict.keys.has(key)) found.add(renderKey(key));
    }
  }
  return Array.from(found);
}

const isWordSyl = (dict: SpellDict, w: string) => dict.keys.has(syllableKey(w.normalize('NFC').toLowerCase()));

function checkKeyboardSlips(text: string, dict: SpellDict, opts: TypingOpts): SpellIssue[] {
  const issues: SpellIssue[] = [];
  const counts = opts.models ? new Counts(opts.models, opts.banned ?? new Set<string>()) : null;
  for (const seg of segments(text)) {
    for (let i = 0; i < seg.length; i++) {
      const tok = seg[i];
      if (tok.num || !/^[\p{L}]+$/u.test(tok.raw)) continue;
      if (tok.raw !== tok.raw.toLowerCase()) continue; // tên riêng / viết tắt
      const w = tok.w;
      const p = i > 0 ? seg[i - 1].w : null;
      const nx = i < seg.length - 1 ? seg[i + 1].w : null;
      if (isWordSyl(dict, w)) continue;
      // 1) Telex chưa đổi
      const tel = decodeTelex(w, dict);
      if (tel.length) {
        let best = tel;
        let sure = tel.length === 1;
        if (tel.length > 1 && counts) {
          const sc = tel.map((c) => ({ c, sc: (p ? counts.B(p, c) : 0) + (nx ? counts.B(c, nx) : 0) + 0.5 * counts.U(c) })).sort((x, y) => y.sc - x.sc);
          best = sc.map((x) => x.c);
          sure = sc[0].sc >= 3 && sc[1].sc * 3 <= sc[0].sc;
        }
        issues.push({ start: tok.start, end: tok.end, word: tok.raw, suggestions: best.map((b) => matchCase(tok.raw, b)), confidence: sure ? 'sure' : 'maybe' });
        continue;
      }
      // 2) Dính chữ: "giáoviên" → "giáo viên" (cần cặp quen thuộc trong kho đã học)
      if (counts && w.length >= 4 && w.length <= 14) {
        const cands: { a: string; b: string; sc: number }[] = [];
        for (let k = 2; k <= w.length - 2; k++) {
          const a = w.slice(0, k);
          const b = w.slice(k);
          if (!isWordSyl(dict, a) || !isWordSyl(dict, b)) continue;
          const sc = counts.B(a, b) * 2 + (p ? counts.B(p, a) : 0) + (nx ? counts.B(b, nx) : 0);
          if (sc > 0) cands.push({ a, b, sc });
        }
        cands.sort((x, y) => y.sc - x.sc);
        if (cands.length && cands[0].sc >= 6 && (!cands[1] || cands[1].sc * 3 <= cands[0].sc)) {
          issues.push({ start: tok.start, end: tok.end, word: tok.raw, suggestions: [matchCase(tok.raw, `${cands[0].a} ${cands[0].b}`)], confidence: 'sure' });
        }
      }
    }
  }
  // 3) Tách chữ: "tạ o" → "tạo"; "gi áo" → "giáo" (hai mảnh liền nhau ghép lại thành chữ có nghĩa và hợp ngữ cảnh)
  if (counts) {
    for (const seg of segments(text)) {
      for (let i = 0; i < seg.length - 1; i++) {
        const A = seg[i];
        const B = seg[i + 1];
        if (A.num || B.num) continue;
        if (A.raw !== A.raw.toLowerCase() || B.raw !== B.raw.toLowerCase()) continue;
        if (!/^[\p{L}]+$/u.test(A.raw) || !/^[\p{L}]+$/u.test(B.raw)) continue;
        if (text.slice(A.end, B.start) !== ' ') continue;
        if (A.w.length > 4 || B.w.length > 3) continue; // mảnh bị tách thường ngắn
        const c = A.w + B.w;
        if (!isWordSyl(dict, c)) continue;
        const p = i > 0 ? seg[i - 1].w : null;
        const nx = i < seg.length - 2 ? seg[i + 2].w : null;
        const gMerged = (p ? counts.B(p, c) : 0) + (nx ? counts.B(c, nx) : 0);
        const gSplit = counts.B(A.w, B.w) * 4 + (p ? counts.B(p, A.w) : 0) + (nx ? counts.B(B.w, nx) : 0);
        const clearlyBroken = !isWordSyl(dict, A.w) || !isWordSyl(dict, B.w) || A.w.length === 1 || B.w.length === 1;
        if (gMerged >= (clearlyBroken ? 4 : 8) && gSplit * 4 <= gMerged) {
          issues.push({ start: A.start, end: B.end, word: text.slice(A.start, B.end), suggestions: [matchCase(A.raw, c)], confidence: 'sure' });
          i++;
        }
      }
    }
  }
  return issues;
}

/** Tất cả lỗi do thao tác gõ phím: bộ gõ để sót (VNI/Telex), thừa/thiếu phím, dính hoặc tách chữ. */
export function checkTyping(text: string, dict: SpellDict, opts: TypingOpts = {}): SpellIssue[] {
  const all = [...checkDigitTyping(text, dict, opts), ...checkKeyboardSlips(text, dict, opts)].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: SpellIssue[] = [];
  for (const i of all) if (!out.length || i.start >= out[out.length - 1].end) out.push(i);
  return out;
}
