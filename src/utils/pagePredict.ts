/**
 * Đoán SỐ TỜ của một nội dung dựa trên các dòng đã nhập có nội dung gần giống
 * (vd cùng "cho vay vốn quỹ quốc gia hỗ trợ việc làm cho xã …" chỉ khác tên xã).
 *  - So theo từ: bỏ dấu câu, bỏ các số (năm, số hiệu…) vì thường khác nhau giữa các dòng cùng loại
 *  - chữ gõ sai 1 ký tự (vuệc/việc) vẫn tính là khớp
 *  - chỉ xét dòng cùng Loại VB; chỉ trả kết quả khi đủ giống
 */
export interface PagePrediction {
  /** Số tờ dự đoán (≥ 1) */
  pages: number;
  /** Độ giống của dòng giống nhất, 0..1 */
  score: number;
  /** Dòng giống nhất (chỉ số trong danh sách) */
  index: number;
  /** Số dòng giống nhau (trong ngưỡng) và số dòng trong đó có đúng `pages` tờ */
  similar: number;
  agree: number;
}

export const tokens = (s: string): string[] =>
  (s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((w) => w && !/^\d+$/.test(w));

/** Hai chữ coi là một: giống hệt, hoặc (từ ≥ 4 ký tự) khác đúng 1 ký tự / thiếu thừa 1 ký tự */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  if (s.length === l.length) return s.slice(i + 1) === l.slice(i + 1);
  return s.slice(i) === l.slice(i + 1);
}

/** Độ giống 2 nội dung: 2×số chữ khớp / (tổng số chữ hai bên), kèm số chữ khớp */
export function contentSimilarity(a: string[], b: string[]): { score: number; matched: number } {
  if (!a.length || !b.length) return { score: 0, matched: 0 };
  const used = new Array(b.length).fill(false);
  let matched = 0;
  for (const w of a) {
    let j = b.findIndex((x, k) => !used[k] && x === w);
    if (j < 0) j = b.findIndex((x, k) => !used[k] && sameWord(x, w));
    if (j >= 0) { used[j] = true; matched++; }
  }
  return { score: (2 * matched) / (a.length + b.length), matched };
}

export interface PageItemLike { name_part?: string; tpl_part?: string; p_s?: string; p_e?: string }

export function pageCountOf(it: PageItemLike): number | null {
  const s = parseInt(it.p_s || '', 10);
  const e = parseInt(it.p_e || it.p_s || '', 10);
  if (isNaN(s) || isNaN(e) || e < s) return null;
  return e - s + 1;
}

export const PAGE_SIM_MIN = 0.72;
const PAGE_MATCH_MIN = 3;

export function predictPageCount(name: string, tpl: string, items: PageItemLike[]): PagePrediction | null {
  const q = tokens(name);
  if (q.length < PAGE_MATCH_MIN + 1) return null;
  const nameKey = name.trim().toLowerCase();
  const found: { i: number; score: number; pages: number }[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.tpl_part !== tpl) continue;
    if ((it.name_part || '').trim().toLowerCase() === nameKey) continue; // khớp nguyên văn do nơi khác xử lý
    const pages = pageCountOf(it);
    if (pages === null) continue;
    const { score, matched } = contentSimilarity(q, tokens(it.name_part || ''));
    if (matched >= PAGE_MATCH_MIN && score >= PAGE_SIM_MIN) found.push({ i, score, pages });
  }
  if (!found.length) return null;
  const best = Math.max(...found.map((f) => f.score));
  const near = found.filter((f) => f.score >= best - 0.08);
  // Số tờ xuất hiện nhiều nhất trong các dòng gần giống nhất; bằng nhau thì lấy dòng nhập gần đây hơn
  const cnt = new Map<number, { n: number; last: number }>();
  for (const f of near) {
    const c = cnt.get(f.pages) || { n: 0, last: -1 };
    c.n++; c.last = Math.max(c.last, f.i);
    cnt.set(f.pages, c);
  }
  const [pages, c] = [...cnt.entries()].sort((x, y) => y[1].n - x[1].n || y[1].last - x[1].last)[0];
  const top = near.filter((f) => f.pages === pages).sort((x, y) => y.score - x.score || y.i - x.i)[0];
  return { pages, score: top.score, index: top.i, similar: near.length, agree: c.n };
}
