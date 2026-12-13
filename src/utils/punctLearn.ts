/**
 * HỌC NGOẶC + DẤU CÂU từ chính các dòng đã nhập (thuần logic, không đụng React).
 *
 * 1) Cụm hay nằm trong ngoặc: "(phần giai đoạn 1)" đã từng nhập → lần sau gõ / nói "... phần giai đoạn 1" ở cuối câu thì
 *    app tự bọc ngoặc; gõ "... yyy " (cùng kiểu câu cũ) thì gợi ý chữ mờ "(phần giai đoạn 1)" để bấm Tab.
 * 2) Dấu , ; : - giữa hai chữ liền nhau: nếu hai chữ đó trong các dòng cũ LUÔN có dấu (vd "hộ nghèo, hộ cận nghèo")
 *    mà lần này gõ thiếu thì app chèn dấu.
 * 3) Mở ngoặc mà quên đóng → đóng giúp khi bấm Thêm.
 *
 * Mọi thay đổi do mô-đun này tạo ra đều phải được hiển thị cho người dùng, và chữ SỬA TAY của người dùng luôn thắng:
 * cặp nào bị người dùng xoá / hoàn tác được ghi vào kho "đã từ chối" (lưu bền) và không bao giờ tự áp lại.
 */

const REJECT_KEY = 'smart_mucluc_spell_learn_rejected_v1';

export const loadLearnRejected = (): Set<string> => {
  try {
    const raw = JSON.parse(localStorage.getItem(REJECT_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch { return new Set(); }
};
export function rejectLearn(key: string) {
  const s = loadLearnRejected();
  if (s.has(key)) return;
  s.add(key);
  try { localStorage.setItem(REJECT_KEY, JSON.stringify(Array.from(s).slice(-5000))); } catch { /* bỏ qua */ }
}
export function clearLearnRejected() {
  try { localStorage.removeItem(REJECT_KEY); } catch { /* bỏ qua */ }
}

// ============================================================
// Tách chữ
// ============================================================
interface Tk { raw: string; key: string; start: number; end: number; num: boolean }
const TOKEN_RE = /[\p{L}\p{N}]+(?:[\/\-][\p{L}\p{N}]+)*/gu;
const normTok = (raw: string) => raw.normalize('NFC').toLowerCase().replace(/\d+/g, '#');

function tokenize(text: string): Tk[] {
  const out: Tk[] = [];
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(text))) {
    out.push({ raw: m[0], key: normTok(m[0]), start: m.index, end: m.index + m[0].length, num: /^\d+$/.test(m[0]) });
  }
  return out;
}

export type GapClass = 'sp' | ',' | ';' | ':' | '-';
/** Phân loại khoảng giữa hai chữ liền nhau. null = loại khác (ngoặc, dấu chấm, trích dẫn...) → không học. */
function gapClass(gap: string): GapClass | null {
  if (/^[ \t ]+$/.test(gap)) return 'sp';
  if (/^[ \t]*,[ \t]*$/.test(gap)) return ',';
  if (/^[ \t]*;[ \t]*$/.test(gap)) return ';';
  if (/^[ \t]*:[ \t]*$/.test(gap)) return ':';
  if (/^[ \t]+[-–—][ \t]+$/.test(gap)) return '-';
  return null;
}

// ============================================================
// Mô hình
// ============================================================
type Counts = Partial<Record<GapClass, number>>;
const MAX_WIN = 8;
const MIN_WIN = 2;

export interface LearnModel {
  /** khoá cụm trong ngoặc (chữ thường, số → #) → số lần nằm TRONG ngoặc / NGOÀI ngoặc + dạng gốc gần nhất */
  brackets: Map<string, { inside: number; outside: number; last: string }>;
  /** 3 chữ đầu của dòng (số → #) → các cụm ngoặc cuối dòng đi kèm */
  leads: Map<string, Map<string, number>>;
  p2: Map<string, Counts>;
  p3l: Map<string, Counts>;
  p3r: Map<string, Counts>;
  size: number;
}

const bump = (m: Map<string, Counts>, k: string, c: GapClass) => {
  let o = m.get(k);
  if (!o) { o = {}; m.set(k, o); }
  o[c] = (o[c] ?? 0) + 1;
};
const BR_GROUP_RE = /\(([^()]{2,90})\)/g;

/** Các cụm trong ngoặc ở dạng "chữ cách chữ" (bỏ ngoặc có dấu câu / ít hơn 2 chữ / nhiều hơn 8 chữ). */
function innerPhrase(inner: string): { key: string; raw: string } | null {
  const toks = tokenize(inner);
  if (toks.length < MIN_WIN || toks.length > MAX_WIN) return null;
  for (let i = 1; i < toks.length; i++) if (gapClass(inner.slice(toks[i - 1].end, toks[i].start)) !== 'sp') return null;
  if (inner.slice(0, toks[0].start).trim() || inner.slice(toks[toks.length - 1].end).trim()) return null;
  return { key: toks.map((t) => t.key).join(' '), raw: inner.trim().replace(/\s+/g, ' ') };
}

export function buildLearnModel(texts: Iterable<string>): LearnModel {
  const model: LearnModel = { brackets: new Map(), leads: new Map(), p2: new Map(), p3l: new Map(), p3r: new Map(), size: 0 };
  const list: string[] = [];
  const seen = new Set<string>();
  for (const t of texts) {
    const n = (t || '').replace(/\s+/g, ' ').trim();
    if (n.length < 6 || seen.has(n)) continue;
    seen.add(n); list.push(n);
  }
  model.size = list.length;

  // --- vòng 1: cụm trong ngoặc + đầu dòng ---
  for (const t of list) {
    BR_GROUP_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = BR_GROUP_RE.exec(t))) {
      const ph = innerPhrase(m[1]);
      if (!ph) continue;
      const cur = model.brackets.get(ph.key) ?? { inside: 0, outside: 0, last: ph.raw };
      cur.inside++; cur.last = ph.raw;
      model.brackets.set(ph.key, cur);
      // ngoặc nằm ở CUỐI dòng → ghi nhận đầu dòng đi kèm
      if (t.slice(m.index + m[0].length).replace(/[\s.,;]+$/g, '') === '') {
        const head = tokenize(t.slice(0, m.index));
        if (head.length >= 3) {
          const lead = head.slice(0, 3).map((x) => x.key).join(' ');
          const lm = model.leads.get(lead) ?? new Map<string, number>();
          lm.set(ph.raw, (lm.get(ph.raw) ?? 0) + 1);
          model.leads.set(lead, lm);
        }
      }
    }
  }

  // --- vòng 2: dấu câu giữa hai chữ + đếm cụm ngoặc xuất hiện NGOÀI ngoặc ---
  for (const t of list) {
    const toks = tokenize(t);
    for (let i = 0; i + 1 < toks.length; i++) {
      const a = toks[i], b = toks[i + 1];
      if (a.num && b.num) continue;
      const c = gapClass(t.slice(a.end, b.start));
      if (!c) continue;
      bump(model.p2, `${a.key}|${b.key}`, c);
      if (i > 0) bump(model.p3l, `${toks[i - 1].key}|${a.key}|${b.key}`, c);
      if (i + 2 < toks.length) bump(model.p3r, `${a.key}|${b.key}|${toks[i + 2].key}`, c);
    }
    if (model.brackets.size) {
      const outsideText = t.replace(BR_GROUP_RE, ' | ');
      const ot = tokenize(outsideText);
      for (let i = 0; i < ot.length; i++) {
        let key = '';
        for (let len = 1; len <= MAX_WIN && i + len <= ot.length; len++) {
          const j = i + len - 1;
          if (len > 1 && gapClass(outsideText.slice(ot[j - 1].end, ot[j].start)) !== 'sp') break;
          key = len === 1 ? ot[i].key : key + ' ' + ot[j].key;
          if (len >= MIN_WIN) { const e = model.brackets.get(key); if (e) e.outside++; }
        }
      }
    }
  }
  return model;
}

// ============================================================
// Chèn dấu câu giữa hai chữ
// ============================================================
export interface LearnFix {
  kind: 'bracket' | 'punct';
  /** khoá để từ chối vĩnh viễn */
  key: string;
  /** đoạn gốc trong ô (text.slice(start, end)) → đoạn mới */
  start: number;
  end: number;
  from: string;
  to: string;
}

const best = (c: Counts | undefined): { cls: GapClass; n: number; total: number } | null => {
  if (!c) return null;
  let total = 0; let cls: GapClass = 'sp'; let n = -1;
  for (const k of Object.keys(c) as GapClass[]) { const v = c[k] ?? 0; total += v; if (v > n) { n = v; cls = k; } }
  return total ? { cls, n, total } : null;
};

function punctFixes(text: string, model: LearnModel, rejected: Set<string>, complete: boolean): LearnFix[] {
  const out: LearnFix[] = [];
  const toks = tokenize(text);
  for (let i = 0; i + 1 < toks.length; i++) {
    const a = toks[i], b = toks[i + 1];
    if (a.num && b.num) continue;
    if (gapClass(text.slice(a.end, b.start)) !== 'sp') continue;
    // chữ cuối còn đang gõ dở thì chưa xét
    if (!complete && i + 1 === toks.length - 1 && b.end === text.length) continue;
    const k2 = `${a.key}|${b.key}`;
    const l3 = i > 0 ? model.p3l.get(`${toks[i - 1].key}|${k2}`) : undefined;
    const r3 = i + 2 < toks.length ? model.p3r.get(`${k2}|${toks[i + 2].key}`) : undefined;
    const bl = best(l3), br = best(r3), b2 = best(model.p2.get(k2));
    // ngữ cảnh cụ thể cho thấy hay để liền (không dấu) → thôi
    if ((bl && bl.total >= 2 && bl.cls === 'sp') || (br && br.total >= 2 && br.cls === 'sp')) continue;
    let cls: Exclude<GapClass, 'sp'> | null = null;
    for (const e of [bl, br]) if (e && e.cls !== 'sp' && e.n >= 2 && e.n === e.total) { cls = e.cls; break; }
    if (!cls && b2 && b2.cls !== 'sp' && b2.n >= 3 && b2.n / b2.total >= 0.9) cls = b2.cls;
    if (!cls) continue;
    const key = `p:${cls}:${k2}`;
    if (rejected.has(key)) continue;
    out.push({
      kind: 'punct', key,
      start: a.start, end: b.end,
      from: text.slice(a.start, b.end),
      to: cls === '-' ? `${a.raw} - ${b.raw}` : `${a.raw}${cls} ${b.raw}`,
    });
  }
  return out;
}

// ============================================================
// Bọc ngoặc cụm hay nằm trong ngoặc
// ============================================================
function bracketFix(text: string, model: LearnModel, rejected: Set<string>): LearnFix | null {
  if (!model.brackets.size) return null;
  const trimmedEnd = text.replace(/\s+$/, '').length;
  const body = text.slice(0, trimmedEnd);
  const toks = tokenize(body);
  if (toks.length < MIN_WIN + 1) return null;
  if (toks[toks.length - 1].end !== body.length) return null; // đuôi là dấu câu → không đoán
  for (let len = Math.min(MAX_WIN, toks.length - 1); len >= MIN_WIN; len--) {
    const first = toks.length - len;
    // cả cụm phải cách nhau bằng dấu cách và không đang nằm trong ngoặc
    let ok = true;
    for (let i = first + 1; i < toks.length; i++) if (gapClass(body.slice(toks[i - 1].end, toks[i].start)) !== 'sp') { ok = false; break; }
    if (!ok) continue;
    const before = body.slice(0, toks[first].start);
    if (/\(\s*$/.test(before)) return null;
    const open = (before.match(/\(/g) || []).length, close = (before.match(/\)/g) || []).length;
    if (open > close) return null;
    const key = toks.slice(first).map((t) => t.key).join(' ');
    const e = model.brackets.get(key);
    // Cụm 2 chữ dễ trùng với chữ thường dùng ngoài ngoặc → cần thấy trong ngoặc từ 3 lần
    if (!e || e.inside < (len === MIN_WIN ? 3 : 2) || e.outside > 0) continue;
    const rk = `b:${key}`;
    if (rejected.has(rk)) return null;
    const from = body.slice(toks[first].start);
    return { kind: 'bracket', key: rk, start: toks[first].start, end: body.length, from, to: `(${from})` };
  }
  return null;
}

/** Tất cả chỗ app muốn tự đổi (đã loại các cặp bị từ chối). `complete` = chữ cuối đã gõ xong (vừa nói xong / ngừng gõ ở dấu cách). */
export function findLearnedFixes(text: string, model: LearnModel, rejected: Set<string>, complete: boolean): LearnFix[] {
  if (!text || model.size < 5) return [];
  const out: LearnFix[] = [];
  const bf = bracketFix(text, model, rejected);
  if (bf) out.push(bf);
  for (const f of punctFixes(text, model, rejected, complete)) {
    if (bf && f.start >= bf.start) continue; // trong cụm vừa bọc ngoặc: không chèn thêm dấu
    out.push(f);
  }
  return out.sort((x, y) => y.start - x.start); // áp từ cuối lên đầu để vị trí không lệch
}

/** Áp các chỗ đổi (đã sắp từ cuối lên đầu). */
export function applyLearnedFixes(text: string, fixes: LearnFix[]): string {
  let t = text;
  for (const f of fixes) t = t.slice(0, f.start) + f.to + t.slice(f.end);
  return t;
}

// ============================================================
// Gợi ý chữ mờ: cụm ngoặc hay đi cùng kiểu câu này
// ============================================================
export function suggestBracketTail(text: string, model: LearnModel, rejected: Set<string>): string | null {
  if (!model.leads.size || !/[ \t]$/.test(text) || text.includes('(')) return null;
  const toks = tokenize(text);
  if (toks.length < 4) return null;
  const lead = toks.slice(0, 3).map((t) => t.key).join(' ');
  const lm = model.leads.get(lead);
  if (!lm) return null;
  let pick = ''; let n = 0;
  for (const [raw, c] of lm) if (c >= n) { pick = raw; n = c; }
  if (!pick) return null;
  const key = innerPhrase(pick)?.key;
  if (!key || rejected.has(`s:${key}`)) return null;
  // đã gõ sẵn cụm này rồi thì khỏi gợi ý
  if (normTok(text).includes(key)) return null;
  return `(${pick})`;
}

/** Đang gõ dở "(ph" ở cuối → gợi ý nốt cụm ngoặc quen dùng (trả về đuôi cần nối, gồm cả ngoặc đóng). */
export function completeBracketTail(text: string, model: LearnModel, rejected: Set<string>): string | null {
  const m = /\(([^()]*)$/.exec(text);
  if (!m || !m[1].trim()) return null;
  const typed = m[1].toLowerCase().replace(/\s+/g, ' ');
  let pick = ''; let n = -1;
  for (const [key, e] of model.brackets) {
    if (rejected.has(`s:${key}`)) continue;
    const lastLow = e.last.toLowerCase();
    if (lastLow.length > typed.length && lastLow.startsWith(typed) && e.inside > n) { pick = e.last; n = e.inside; }
  }
  if (!pick) return null;
  return pick.slice(typed.length) + ')';
}

// ============================================================
// Mở ngoặc mà quên đóng
// ============================================================
export function closeOpenBrackets(text: string): { text: string; added: number } | null {
  let open = 0;
  for (const ch of text) { if (ch === '(') open++; else if (ch === ')' && open > 0) open--; }
  if (!open) return null;
  const base = text.replace(/[ \t]+$/, '');
  // "(phần giai đoạn 1" → thêm ")" liền sau chữ cuối
  return { text: base + ')'.repeat(open), added: open };
}
