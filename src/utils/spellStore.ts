/**
 * KHO HỌC CHÍNH TẢ: mọi thứ app đã học để sửa chữ đúng hơn, lưu trong trình duyệt và có thể xuất / nhập sang máy khác.
 *  - corpus   : các câu Trích yếu đã nhập / đã sửa (không giới hạn theo Loại VB, không phụ thuộc bộ học ký hiệu)
 *  - taught   : câu bạn dạy là đúng
 *  - banned   : cặp chữ bạn bảo là sai (quên)
 *  - fixes    : chữ sai → chữ đúng bạn đã sửa (kèm số lần)
 *  - rejected : cách sửa bạn đã từ chối
 *  - ignore   : chữ bạn bảo bỏ qua
 *  - caseRejected : chữ bạn không muốn tự viết hoa
 */
import { SPELL_KEYS, loadTaught, loadBanned } from './spellContext';
import { ImportMode, MergeCount, mergeStrings, newCount } from './dataMerge';

const MAX_CORPUS = 150000;

const readJson = (key: string): unknown => { try { const r = localStorage.getItem(key); return r ? JSON.parse(r) : null; } catch { return null; } };
const writeJson = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* đầy bộ nhớ: bỏ qua */ } };
const readStrings = (key: string): string[] => { const r = readJson(key); return Array.isArray(r) ? r.filter((x): x is string => typeof x === 'string') : []; };

const norm = (t: string) => t.replace(/\s+/g, ' ').trim();

// ---------- Kho câu đã nhập ----------
let corpusCache: { raw: string | null; list: string[] } | null = null;
export function loadCorpus(): string[] {
  let raw: string | null = null;
  try { raw = localStorage.getItem(SPELL_KEYS.corpus); } catch { /* bỏ qua */ }
  if (corpusCache && corpusCache.raw === raw) return corpusCache.list;
  const list = readStrings(SPELL_KEYS.corpus);
  corpusCache = { raw, list };
  return list;
}
const saveCorpus = (list: string[]) => {
  const cut = list.length > MAX_CORPUS ? list.slice(list.length - MAX_CORPUS) : list;
  writeJson(SPELL_KEYS.corpus, cut);
  corpusCache = null;
};

/** Học thêm các câu đã nhập (bỏ câu quá ngắn, câu trùng). Trả về số câu mới. */
export function learnCorpus(texts: string[]): number {
  const cur = loadCorpus();
  const have = new Set(cur);
  const add: string[] = [];
  for (const t of texts) {
    const n = norm(t || '');
    if (n.length < 6 || have.has(n)) continue;
    have.add(n); add.push(n);
  }
  if (add.length) saveCorpus([...cur, ...add]);
  return add.length;
}

/** Bạn sửa một dòng: gỡ câu cũ (đã sai / đã bị thay) khỏi kho và học câu mới. */
export function relearnCorpus(before: string, after: string): void {
  const b = norm(before || ''), a = norm(after || '');
  if (b === a) return;
  let cur = loadCorpus();
  if (b) cur = cur.filter((x) => x !== b);
  if (a.length >= 6 && !cur.includes(a)) cur = [...cur, a];
  saveCorpus(cur);
}

// ---------- Đóng gói / nhập ----------
export interface SpellPackData {
  corpus: string[];
  taught: string[];
  banned: string[];
  ignore: string[];
  rejected: string[];
  caseRejected: string[];
  fixes: Record<string, Record<string, number>>;
}
export interface SpellPack { app: 'bien-muc'; kind: 'spell-learning'; format: 1; exportedAt: string; data: SpellPackData }

export function readSpellData(extraCorpus: string[] = []): SpellPackData {
  const fx = readJson(SPELL_KEYS.fixes);
  const fixes: Record<string, Record<string, number>> = {};
  if (fx && typeof fx === 'object' && !Array.isArray(fx)) {
    for (const [w, inner] of Object.entries(fx as Record<string, unknown>)) {
      if (!inner || typeof inner !== 'object') continue;
      const m: Record<string, number> = {};
      for (const [c, n] of Object.entries(inner as Record<string, unknown>)) if (typeof n === 'number' && n > 0) m[c] = n;
      if (Object.keys(m).length) fixes[w] = m;
    }
  }
  const corpus = Array.from(new Set([...loadCorpus(), ...extraCorpus.map(norm).filter((x) => x.length >= 6)]));
  return {
    corpus,
    taught: loadTaught(),
    banned: Array.from(loadBanned()),
    ignore: readStrings(SPELL_KEYS.ignore),
    rejected: readStrings(SPELL_KEYS.rejected),
    caseRejected: readStrings(SPELL_KEYS.caseRejected),
    fixes,
  };
}

export function buildSpellPack(extraCorpus: string[] = []): SpellPack {
  return { app: 'bien-muc', kind: 'spell-learning', format: 1, exportedAt: new Date().toISOString(), data: readSpellData(extraCorpus) };
}

const arr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Đọc file: nhận cả file riêng của bộ học chính tả lẫn file sao lưu toàn bộ (lấy phần chính tả trong đó). */
export function parseSpellPack(text: string): SpellPack {
  let j: any;
  try { j = JSON.parse(text); } catch { throw new Error('File không phải JSON hợp lệ.'); }
  if (!j || typeof j !== 'object') throw new Error('File không đúng định dạng.');
  let d: any = null;
  if (j.kind === 'spell-learning' && j.data) d = j.data;
  else if (j.app === 'bien-muc' && j.data && typeof j.data === 'object') {
    // sao lưu toàn bộ: các khoá chính tả nằm dạng chuỗi JSON
    const g = (k: string) => { try { return j.data[k] ? JSON.parse(j.data[k]) : null; } catch { return null; } };
    const hasAny = Object.values(SPELL_KEYS).some((k) => k in j.data);
    if (!hasAny) throw new Error('File sao lưu này không chứa dữ liệu học chính tả.');
    d = { corpus: g(SPELL_KEYS.corpus), taught: g(SPELL_KEYS.taught), banned: g(SPELL_KEYS.banned), ignore: g(SPELL_KEYS.ignore), rejected: g(SPELL_KEYS.rejected), caseRejected: g(SPELL_KEYS.caseRejected), fixes: g(SPELL_KEYS.fixes) };
  }
  if (!d) throw new Error('File không phải bộ học chính tả của app biên mục.');
  const fixes: Record<string, Record<string, number>> = {};
  if (d.fixes && typeof d.fixes === 'object') {
    for (const [w, inner] of Object.entries(d.fixes as Record<string, unknown>)) {
      if (!inner || typeof inner !== 'object') continue;
      const m: Record<string, number> = {};
      for (const [c, n] of Object.entries(inner as Record<string, unknown>)) if (typeof n === 'number' && n > 0) m[c] = n;
      if (Object.keys(m).length) fixes[w] = m;
    }
  }
  return {
    app: 'bien-muc', kind: 'spell-learning', format: 1, exportedAt: typeof j.exportedAt === 'string' ? j.exportedAt : '',
    data: { corpus: arr(d.corpus), taught: arr(d.taught), banned: arr(d.banned), ignore: arr(d.ignore), rejected: arr(d.rejected), caseRejected: arr(d.caseRejected), fixes },
  };
}

export type SpellCat = 'corpus' | 'taught' | 'banned' | 'ignore' | 'rejected' | 'caseRejected' | 'fixes';
export const SPELL_CAT_LABEL: Record<SpellCat, string> = {
  corpus: 'Câu đã nhập', taught: 'Câu đã dạy', banned: 'Cụm đã quên', ignore: 'Chữ bỏ qua',
  rejected: 'Cách sửa đã từ chối', caseRejected: 'Chữ không tự viết hoa', fixes: 'Cặp sai → đúng đã học',
};
export type SpellStats = Record<SpellCat, MergeCount>;

/**
 * Nhập bộ học chính tả. apply=false chỉ tính số liệu để xem trước.
 *  - Cặp sai → đúng (fixes): cùng cặp thì lấy số lần lớn hơn; cùng chữ sai mà khác chữ đúng = mâu thuẫn
 *    → 'keep' giữ cách sửa trên máy này, 'prefer' lấy cách sửa trong file (bỏ cách cũ của chữ đó).
 *  - Cách sửa đã từ chối: chỉ giữ những cặp không bị mâu thuẫn với cách sửa thắng.
 */
export function importSpellPack(pack: SpellPack, mode: ImportMode, apply: boolean, extraLocalCorpus: string[] = []): SpellStats {
  const stats = Object.fromEntries((Object.keys(SPELL_CAT_LABEL) as SpellCat[]).map((k) => [k, newCount()])) as SpellStats;
  const local = readSpellData();
  const inc = pack.data;
  const corpusLocal = mode === 'replace' ? [] : local.corpus;
  void extraLocalCorpus;
  const out = {
    corpus: mergeStrings(corpusLocal, inc.corpus, mode, stats.corpus),
    taught: mergeStrings(local.taught, inc.taught, mode, stats.taught),
    banned: mergeStrings(local.banned, inc.banned, mode, stats.banned),
    ignore: mergeStrings(local.ignore, inc.ignore, mode, stats.ignore),
    caseRejected: mergeStrings(local.caseRejected, inc.caseRejected, mode, stats.caseRejected),
  };
  // fixes
  let fixes: Record<string, Record<string, number>>;
  if (mode === 'replace') { fixes = inc.fixes; stats.fixes.added = Object.values(inc.fixes).reduce((s, m) => s + Object.keys(m).length, 0); }
  else {
    fixes = JSON.parse(JSON.stringify(local.fixes));
    for (const [w, inner] of Object.entries(inc.fixes)) {
      const mine = fixes[w];
      if (!mine) { fixes[w] = { ...inner }; stats.fixes.added += Object.keys(inner).length; continue; }
      const conflict = Object.keys(inner).some((c) => !(c in mine)) && Object.keys(mine).some((c) => !(c in inner));
      if (conflict) {
        stats.fixes.conflict++;
        if (mode === 'prefer') fixes[w] = { ...inner };
        continue;
      }
      for (const [c, n] of Object.entries(inner)) {
        if (c in mine) { stats.fixes.same++; mine[c] = Math.max(mine[c], n); } else { mine[c] = n; stats.fixes.added++; }
      }
    }
  }
  // rejected: bỏ cặp bị mâu thuẫn với cách sửa đang thắng
  const rejLocal = mode === 'replace' ? [] : local.rejected;
  let rejected = mergeStrings(rejLocal, inc.rejected, mode, stats.rejected);
  rejected = rejected.filter((k) => { const [f, t] = k.split('>'); return !(fixes[f] && t in fixes[f]); });
  if (apply) {
    writeJson(SPELL_KEYS.corpus, out.corpus.length > MAX_CORPUS ? out.corpus.slice(-MAX_CORPUS) : out.corpus);
    corpusCache = null;
    writeJson(SPELL_KEYS.taught, out.taught);
    writeJson(SPELL_KEYS.banned, out.banned);
    writeJson(SPELL_KEYS.ignore, out.ignore);
    writeJson(SPELL_KEYS.caseRejected, out.caseRejected);
    writeJson(SPELL_KEYS.fixes, fixes);
    writeJson(SPELL_KEYS.rejected, rejected);
  }
  return stats;
}

export function spellDataSize(): { corpus: number; taught: number; fixes: number; banned: number } {
  const d = readSpellData();
  return { corpus: d.corpus.length, taught: d.taught.length, fixes: Object.values(d.fixes).reduce((s, m) => s + Object.keys(m).length, 0), banned: d.banned.length };
}
