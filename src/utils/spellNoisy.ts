/**
 * Bộ sửa chữ "giải mã cả câu": mỗi chữ gõ ra có thể là một trong nhiều chữ đúng gần giống nó (thiếu / thừa / đảo / sai dấu / gõ nhầm phím),
 * rồi chọn cách đọc cho CẢ ĐOẠN sao cho vừa gần với chữ đã gõ, vừa khớp nhất với các cụm đã học (quy hoạch theo chùm).
 * Chữ nào đổi mà điểm cả câu tăng đủ lớn thì mới đề xuất; đủ rất lớn mới coi là chắc chắn. Câu có nhiều lỗi liền nhau vẫn sửa được
 * vì các chữ được chọn cùng lúc, không phải chữ nào cũng chờ chữ bên cạnh đúng.
 */
import { SpellDict, SpellIssue, editDistance, matchCase, renderKey, skeleton, splitTone, syllableKey } from './spellCheck';
import { Counts, ContextIssue, ContextOptions, PhraseModel, segments } from './spellContext';

const totalCache = new WeakMap<PhraseModel, { n: number; total: number }>();
function totalOf(models: PhraseModel[]): number {
  let t = 0;
  for (const m of models) {
    let c = totalCache.get(m);
    if (!c || c.n !== m.u.size) {
      let s = 0;
      m.u.forEach((v) => { s += v; });
      c = { n: m.u.size, total: s };
      totalCache.set(m, c);
    }
    t += c.total;
  }
  return Math.max(t, 1000);
}

interface Cand { c: string; cost: number; bonus: number }


const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const KEYPOS = new Map<string, [number, number]>();
ROWS.forEach((r, y) => [...r].forEach((ch, x) => KEYPOS.set(ch, [x, y])));
const nearKeys = (a: string, b: string) => {
  const p = KEYPOS.get(a), q = KEYPOS.get(b);
  return !!p && !!q && Math.abs(p[0] - q[0]) <= 1 && Math.abs(p[1] - q[1]) <= 1;
};
const num = (k: string, d: number) => { const v = (globalThis as any)[k]; return typeof v === 'number' ? v : d; };

/** Chi phí có trọng số để biến chữ đúng c thành chữ đã gõ w (cả hai đã bỏ dấu): thiếu chữ rẻ hơn thay chữ. */
function weightedEdit(w: string, c: string, cap: number): number {
  const n = w.length, m = c.length;
  if (Math.abs(n - m) > 2) return cap + 1;
  const MISS = num('NZ_MISS', 2.6), EXTRA = num('NZ_EXTRA', 3.0), SUB = num('NZ_SUB', 3.4), SUBN = num('NZ_SUBN', 2.7), TRN = num('NZ_TRN', 2.4);
  const INF = 99;
  const dp: number[][] = [];
  for (let i = 0; i <= n; i++) { dp[i] = new Array(m + 1).fill(INF); }
  dp[0][0] = 0;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const cur = dp[i][j];
      if (cur >= INF) continue;
      if (i < n && j < m) {
        if (w[i] === c[j]) dp[i + 1][j + 1] = Math.min(dp[i + 1][j + 1], cur);
        else dp[i + 1][j + 1] = Math.min(dp[i + 1][j + 1], cur + (nearKeys(w[i], c[j]) ? SUBN : SUB) + (i === 0 ? 1.5 : 0));
      }
      if (j < m) dp[i][j + 1] = Math.min(dp[i][j + 1], cur + MISS + (i === 0 && j === 0 ? 1.5 : 0));
      if (i < n) dp[i + 1][j] = Math.min(dp[i + 1][j], cur + EXTRA + (i === 0 ? 1.5 : 0));
      if (i + 1 < n && j + 1 < m && w[i] === c[j + 1] && w[i + 1] === c[j]) dp[i + 2][j + 2] = Math.min(dp[i + 2][j + 2], cur + TRN);
    }
  }
  return dp[n][m];
}

const toneCost = (tw: number, tc: number) => (tw === tc ? 0 : tw === 0 ? num('NZ_T0', 0.6) : 1.6);

/** Chi phí "gõ c thành w" (càng nhỏ càng giống). null = quá xa. */
function channel(w: string, c: string): number | null {
  const [bw, tw] = splitTone(w);
  const [bc, tc] = splitTone(c);
  if (bw === bc) return toneCost(tw, tc) + (tw === tc ? 0 : 0.1);
  const sw = skeleton(bw), sc = skeleton(bc);
  let cost: number;
  if (sw === sc) {
    // cùng khung, khác dấu mũ/móc/trăng
    const A = Array.from(bw), B = Array.from(bc);
    cost = 0;
    for (let i = 0; i < Math.min(A.length, B.length); i++) {
      if (A[i] === B[i]) continue;
      // gõ chữ thường (không dấu) thay cho chữ có dấu mũ/móc/trăng: phổ biến, rẻ; đổi sang dấu khác: đắt
      cost += skeleton(B[i]) === A[i] ? num('NZ_PLAIN', 0.7) : 1.2;
    }
  } else {
    cost = weightedEdit(sw, sc, 6.5);
    if (cost > 6.5) return null;
  }
  return cost + toneCost(tw, tc);
}

const baseCache = new WeakMap<SpellDict, Map<string, { c: string; cost: number }[]>>();
function baseCands(dict: SpellDict, w: string, valid: boolean): { c: string; cost: number }[] {
  let m = baseCache.get(dict);
  if (!m) { m = new Map(); baseCache.set(dict, m); }
  const hit = m.get(w);
  if (hit) return hit;
  const res: { c: string; cost: number }[] = [];
  const wl = skeleton(splitTone(w)[0]).length;
  for (const sk of dict.skeletons) {
    if (Math.abs(sk.length - wl) > 2) continue;
    for (const key of dict.bySkeleton.get(sk) ?? []) {
      const c = renderKey(key);
      if (c === w) continue;
      const cost = channel(w, c);
      if (cost === null) continue;
      if (valid ? cost > 3.5 : cost > 6.5) continue;
      res.push({ c, cost });
    }
  }
  res.sort((a, b) => a.cost - b.cost);
  const out = res.slice(0, 150);
  m.set(w, out);
  return out;
}

export interface NoisyOptions extends ContextOptions {
  /** Ngưỡng điểm (mặc định đã chỉnh bằng bộ thử). */
  invalidMargin?: number;
  validMargin?: number;
  /** Chỉ tìm các chữ bị tách bởi dấu cách cần ghép lại. */
  mergesOnly?: boolean;
}

/** Quét các đoạn chữ, trả về các chữ nên đổi (kèm mức chắc chắn). */
export function checkNoisy(text: string, opts: NoisyOptions): ContextIssue[] {
  const out: ContextIssue[] = [];
  if (!text) return out;
  const { dict } = opts;
  const counts = new Counts(opts.models, opts.banned ?? new Set<string>(), opts.selfText);
  const N = totalOf(opts.models);
  const invM = opts.invalidMargin ?? num('NZ_INV', 0.5);
  const valM = opts.validMargin ?? num('NZ_VAL', 3);
  const isValid = (w: string) => dict.keys.has(syllableKey(w));
  const pu = (c: string, valid: boolean) => (counts.U(c) + (valid ? 0.3 : 0.01)) / N;
  const lm = (p2: string | null, p: string | null, c: string, valid: boolean): number => {
    const uni = pu(c, valid);
    if (!p) return Math.log(uni * 40);
    const A = num('NZ_A', 4), FL = num('NZ_FL', 200);
    const bi = (counts.B(p, c) + A * uni * 40) / (Math.max(counts.U(p), FL) + A);
    if (!p2) return Math.log(bi);
    const tri = (counts.T(p2, p, c) + 3 * bi) / (counts.B(p2, p) + 3);
    return Math.log(tri);
  };

  // chữ mà bạn đã từ chối sửa (sang bất kỳ chữ nào): giữ nguyên, không đoán chữ khác
  const rejFrom = new Set<string>();
  opts.rejected?.forEach((k) => { const j = k.indexOf('>'); if (j > 0) rejFrom.add(k.slice(0, j)); });
  for (const seg of segments(text)) {
    const n = seg.length;
    if (n < 2) continue;
    // Chữ bị tách bởi dấu cách ("ph ong", "nh ân"): ghép lại nếu chữ ghép là âm tiết có thật và một mảnh không có nghĩa (hoặc rất hiếm gặp)
    const frozen = new Set<number>();
    {
      const pairs: { i: number; sc: number; sug: string }[] = [];
      for (let i = 0; i + 1 < n; i++) {
        const a = seg[i], b = seg[i + 1];
        if (a.num || b.num) continue;
        if (!/^[\p{L}\p{M}]+$/u.test(a.w) || !/^[\p{L}\p{M}]+$/u.test(b.w)) continue;
        if (/\p{Lu}/u.test(a.raw.slice(1)) || /\p{Lu}/u.test(b.raw)) continue;
        const joined = a.w + b.w;
        if (joined.length > 7 || !isValid(joined)) continue;
        if (opts.skipStarts?.has(a.start)) continue;
        if (counts.B(a.w, b.w) >= 2) continue;
        const va = isValid(a.w), vb = isValid(b.w);
        const nInv = (va ? 0 : 1) + (vb ? 0 : 1);
        if (nInv === 0) {
          // hai mảnh đều có nghĩa: chỉ ghép khi một mảnh gần như chưa từng đứng riêng còn chữ ghép thì quen thuộc
          const uj = counts.U(joined), ua = counts.U(a.w), ub = counts.U(b.w);
          const small = ua <= ub ? a.w : b.w;
          if (!(uj >= 5 && Math.min(ua, ub) * 20 < uj && small.length <= 3 && counts.B(a.w, b.w) === 0)) continue;
        }
        const ctx = (i > 0 ? counts.B(seg[i - 1].w, joined) : 0) + (i + 2 < n ? counts.B(joined, seg[i + 2].w) : 0);
        pairs.push({ i, sc: nInv * 1e6 + ctx * 100 + Math.min(counts.U(joined), 99), sug: matchCase(a.raw, joined) });
      }
      pairs.sort((x, y) => y.sc - x.sc);
      for (const p of pairs) {
        if (frozen.has(p.i) || frozen.has(p.i + 1)) continue;
        const a = seg[p.i], b = seg[p.i + 1], i = p.i;
        out.push({
          start: a.start, end: b.end, word: text.slice(a.start, b.end), suggestions: [p.sug], confidence: 'sure', kind: 'edit',
          left: i > 0 ? seg[i - 1].w : undefined, right: i + 2 < n ? seg[i + 2].w : undefined, goodPairs: [], badPairs: [],
          phrase: [seg[i - 1]?.raw, a.raw, b.raw, seg[i + 2]?.raw].filter(Boolean).join(' ').toLowerCase(),
        } as ContextIssue);
        frozen.add(i); frozen.add(i + 1);
      }
    }
    if (opts.mergesOnly) continue;
    const cands: Cand[][] = [];
    const orig: string[] = [];
    let anyAlt = false;
    for (let i = 0; i < n; i++) {
      const t = seg[i];
      const w = t.w;
      orig.push(w);
      const glued = /\d/.test(text[t.end] ?? '') || /\d/.test(text[t.start - 1] ?? '');
      const skip = t.num || rejFrom.has(w) || (w.length <= 2 && !/[aeiouyàáảãạăắằẳẵặâấầẩẫậèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/.test(w)) || glued || w.length < 2 || /\p{Lu}/u.test(t.raw.slice(1)) || (i > 0 && t.raw[0] !== t.raw[0].toLowerCase()) ||
        opts.skipStarts?.has(t.start) || !/^[\p{L}\p{M}]+$/u.test(w);
      if (skip || frozen.has(i)) { cands.push([{ c: w, cost: 0, bonus: 0 }]); continue; }
      const valid = isValid(w);
      const list = new Map<string, Cand>();
      list.set(w, { c: w, cost: 0, bonus: 0 });
      const learned = opts.corrections?.get(w);
      for (const b of baseCands(dict, w, valid)) {
        if (opts.rejected?.has(`${w}>${b.c}`)) continue;
        if (opts.corrections?.get(b.c)?.has(w)) continue;
        list.set(b.c, { c: b.c, cost: b.cost, bonus: learned?.has(b.c) ? 2 : 0 });
      }
      learned?.forEach((_n, c) => { if (!list.has(c) && !opts.rejected?.has(`${w}>${c}`)) list.set(c, { c, cost: 0.8, bonus: 2 }); });
      // giữ tối đa 45 ứng viên: gần với chữ đã gõ và/hoặc quen thuộc trong kho
      let arr = Array.from(list.values());
      if (arr.length > 45) {
        const rank = (x: Cand) => x.cost - 0.6 * Math.log(1 + counts.U(x.c)) - x.bonus;
        arr.sort((a, b) => rank(a) - rank(b));
        const keep = arr.filter((x) => x.c !== w).slice(0, 44);
        keep.push(list.get(w)!);
        arr = keep;
      }
      if (arr.length > 1) anyAlt = true;
      cands.push(arr);
    }
    if (!anyAlt) continue;

    const validOrig = orig.map((w, i) => (seg[i].num ? true : isValid(w)));
    const lmAt = (path: string[], i: number): number => {
      const c = path[i];
      const valid = c === orig[i] ? validOrig[i] : true;
      if (seg[i].num) return 0;
      return lm(i > 1 ? path[i - 2] : null, i > 0 ? path[i - 1] : null, c, valid);
    };
    const pathScore = (path: string[]): number => {
      let s = 0;
      for (let i = 0; i < n; i++) {
        const cd = cands[i].find((x) => x.c === path[i]);
        s += lmAt(path, i) - (cd ? cd.cost : 0) + (cd ? cd.bonus : 0);
      }
      return s;
    };

    // Tìm chùm: giữ các cách đọc tốt nhất tới từng vị trí
    const BEAM = 14;
    let beam: { path: string[]; score: number }[] = [{ path: [], score: 0 }];
    for (let i = 0; i < n; i++) {
      const next = new Map<string, { path: string[]; score: number }>();
      for (const st of beam) {
        for (const cd of cands[i]) {
          const path = st.path.concat(cd.c);
          const s = st.score + lmAt(path, i) - cd.cost + cd.bonus;
          const key = (i > 0 ? path[i - 1] : '') + '|' + cd.c;
          const old = next.get(key);
          if (!old || s > old.score) next.set(key, { path, score: s });
        }
      }
      beam = Array.from(next.values()).sort((a, b) => b.score - a.score).slice(0, BEAM);
    }
    const best = beam[0];
    if (!best) continue;
    if ((globalThis as any).__NOISY_DEBUG) console.log('   beam', best.path.join(' '), best.score.toFixed(2), '| orig', pathScore(orig).toFixed(2), cands.map((c, i) => `${orig[i]}:${c.length}`).join(' '));
    for (let i = 0; i < n; i++) {
      const c = best.path[i];
      if (c === orig[i]) continue;
      // Điểm tăng nếu đổi chữ này (so với để nguyên, các chữ khác giữ như cách đọc tốt nhất)
      const keep = best.path.slice();
      keep[i] = orig[i];
      const delta = best.score - pathScore(keep);
      const need = validOrig[i] ? valM : invM;
      if ((globalThis as any).__NOISY_DEBUG) {
        const alts = cands[i].map((cd) => { const alt = best.path.slice(); alt[i] = cd.c; return `${cd.c}(${cd.cost.toFixed(1)}):${pathScore(alt).toFixed(1)}`; }).sort((a, b) => parseFloat(b.split(':')[1]) - parseFloat(a.split(':')[1])).slice(0, 6);
        console.log('   alts', orig[i], '→', alts.join(' '), 'delta', delta.toFixed(2));
      }
      if (delta < need) continue;
      // Khoảng cách tới ứng viên tốt thứ hai ở vị trí này
      let second = -Infinity;
      for (const cd of cands[i]) {
        if (cd.c === c || cd.c === orig[i]) continue;
        const alt = best.path.slice(); alt[i] = cd.c;
        second = Math.max(second, pathScore(alt));
      }
      const gap = second === -Infinity ? 99 : best.score - second;
      const sure = validOrig[i] ? delta >= valM + num('NZ_SV', 2) && gap >= num('NZ_GV', 2) : delta >= invM + num('NZ_SI', 1) && gap >= num('NZ_GI', 0);
      const raw = seg[i].raw;
      const [bc] = splitTone(c);
      const kind = skeleton(splitTone(orig[i])[0]) === skeleton(bc) ? 'dau' : 'edit';
      out.push({
        start: seg[i].start, end: seg[i].end, word: raw,
        suggestions: [matchCase(raw, c)],
        confidence: sure ? 'sure' : 'maybe',
        kind,
        left: i > 0 ? seg[i - 1].w : undefined,
        right: i < n - 1 ? seg[i + 1].w : undefined,
        goodPairs: [], badPairs: [],
        phrase: [i > 0 ? seg[i - 1].raw : '', raw, i < n - 1 ? seg[i + 1].raw : ''].filter(Boolean).join(' ').toLowerCase(),
      } as ContextIssue);
    }
  }
  return out;
}
