/**
 * SỬA ĐỊA DANH NGHE NHẦM: "huyện mở cày bắc", "mỏ cầy bắt", "xã thạnh ngải" → "Mỏ Cày Bắc", "Thạnh Ngãi".
 *
 * Giọng nói hay nghe sai dấu / phụ âm cuối / y-i của các địa danh quen thuộc. Thay vì thêm từng cách nghe sai vào từ điển,
 * app so cụm chữ trong câu với danh sách địa danh ĐÃ BIẾT:
 *   • danh sách có sẵn: huyện / xã / ấp của tỉnh Bến Tre và Mỏ Cày Bắc;
 *   • địa danh app tự HỌC từ chính các câu bạn đã nhập (chữ viết hoa sau xã / ấp / huyện / thị trấn / phường / khóm…, gặp ≥ 2 lần).
 * Cụm nào chỉ lệch một vài dấu hoặc một phụ âm cuối so với địa danh đã biết thì được sửa — kết quả hiện trong ô "Vừa tự sửa"
 * (có hoàn tác, và gõ lại đúng chữ cũ thì app nhớ không sửa nữa).
 *
 * Thận trọng: chỉ đụng cụm chữ THƯỜNG (chữ bạn đã viết hoa thì giữ nguyên); không đụng cụm đã trùng một địa danh thật;
 * cụm 2 chữ phải đứng sau từ chỉ cấp (huyện, xã, ấp…) và chỉ được lệch dấu ở một chữ; không đoán khi có hai địa danh ngang điểm.
 */
import { syllableKey } from './spellCheck';
import {
  COMMUNES_BEN_TRE,
  DISTRICTS_BY_PROVINCE,
  HAMLETS_BEN_TRE,
  MO_CAY_BAC_COMMUNES,
  MO_CAY_BAC_DISTRICT,
  MO_CAY_BAC_HAMLETS,
} from './administrativePlaces';

interface PlaceEntry {
  /** Tên chuẩn (đã viết hoa), không kèm "xã/ấp/huyện" và không kèm số / chữ cái thứ tự cuối. */
  name: string;
  syl: string[];
  base: string[];
  loose: string[];
  weight: number;
}

export interface PlaceModel {
  /** Số chữ → các địa danh có đúng số chữ đó. */
  byLen: Map<number, PlaceEntry[]>;
  /** Các cụm (chữ thường) đã là địa danh thật — không bao giờ sửa. */
  exact: Set<string>;
  /** Số địa danh (để hiển thị / kiểm thử). */
  size: number;
}

export interface PlaceIssue {
  start: number;
  end: number;
  word: string;
  to: string;
}

const MIN_MINED_COUNT = 2;
const LEN_MIN = 2;
const LEN_MAX = 5;
/** Chi phí lệch mỗi âm tiết. */
const COST_TONE = 0.5;
const COST_LOOSE = 0.8;
/** Trần chi phí: cụm 2 chữ chặt hơn cụm ≥ 3 chữ. */
const CAP_2 = 0.9;
/** Cụm 2 chữ chỉ sửa về địa danh bạn đã viết ít nhất chừng này lần (hoặc có sẵn nhiều nguồn) — cụm ngắn dễ trùng chữ thường. */
const MIN_WEIGHT_2 = 3;
const CAP_N = 1.3;

const UNIT_RE = /^(xã|phường|thị trấn|thị xã|thành phố|huyện|quận|tỉnh|ấp|khu phố|khóm|thôn|bản)\s+/i;
const TAIL_RE = /^(\d+|i{1,3}|iv|v|a|b)$/i;
/** Từ chỉ cấp hành chính: đứng ngay trước địa danh. */
const STRONG_ANCHORS = new Set(['huyện', 'xã', 'ấp', 'khóm', 'phường', 'quận', 'tỉnh', 'trấn', 'phố', 'thôn']);
/** Từ yếu hơn (đứng trước cụm ≥ 3 chữ mới đủ tin). */
const WEAK_ANCHORS = new Set(['ubnd', 'hđnd', 'thuộc', 'tại']);
const WORD_RE = /[\p{L}\p{M}]+/gu;

const lowerNfc = (s: string) => s.normalize('NFC').toLowerCase();
/** Bỏ dấu thanh và dấu mũ / móc / trăng nhưng GIỮ đ (điền ≠ diện): "cầy" = "cày" = "cay", "mở" = "mỏ" = "mo". */
const baseOf = (w: string) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
/** Khoá chính xác của một chữ, không phụ thuộc kiểu đặt dấu thanh (hoà = hòa). */
const exactCache = new Map<string, string>();
const exactKey = (w: string) => {
  let k = exactCache.get(w);
  if (k === undefined) { k = syllableKey(w); exactCache.set(w, k); }
  return k;
};
/** Dạng "lỏng": gộp các cặp hay nghe lẫn — phụ âm cuối c/t/ch, n/ng/nh, và y/i cuối. */
const looseOf = (b: string) => b.replace(/(ch|c|t)$/, 'K').replace(/(ng|nh|n)$/, 'N').replace(/y$/, 'i');

function makeEntry(name: string, weight: number): PlaceEntry | null {
  const syl = lowerNfc(name).match(WORD_RE) ?? [];
  while (syl.length > 2 && TAIL_RE.test(syl[syl.length - 1])) syl.pop();
  if (syl.length < LEN_MIN || syl.length > LEN_MAX) return null;
  const cap = name.normalize('NFC').split(/\s+/).slice(0, syl.length);
  const base = syl.map(baseOf);
  return { name: cap.join(' '), syl, base, loose: base.map(looseOf), weight };
}

/** Bỏ "xã/ấp/huyện…" ở đầu và số / chữ thứ tự ở cuối của một địa danh trong danh sách có sẵn. */
const stripUnit = (p: string) => p.normalize('NFC').replace(UNIT_RE, '').trim();

/** Các địa danh app học được từ chữ viết hoa sau xã / ấp / huyện… trong các câu đã nhập. */
const MINE_RE = new RegExp(
  '(?:^|[\\s(,;:–-])(?:[Xx]ã|[Ấấ]p|[Hh]uyện|[Tt]hị trấn|[Pp]hường|[Kk]hóm|[Kk]hu phố|[Tt]hị xã|[Qq]uận|[Tt]hành phố|[Tt]hôn)\\s+' +
    '(\\p{Lu}[\\p{Ll}\\p{M}]*(?:\\s+\\p{Lu}[\\p{Ll}\\p{M}]*){0,3})',
  'gu'
);

export function minePlaces(texts: Iterable<string>): Map<string, { name: string; count: number }> {
  const out = new Map<string, { name: string; count: number }>();
  for (const t of texts) {
    if (!t) continue;
    // Dòng viết hoa gần hết (tiêu đề) không phân biệt được tên riêng với kiểu viết → bỏ.
    const letters = t.match(/\p{L}+/gu) ?? [];
    if (letters.length >= 4 && letters.filter((w) => /^\p{Lu}/u.test(w)).length / letters.length >= 0.6) continue;
    MINE_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = MINE_RE.exec(t))) {
      const name = m[1].normalize('NFC');
      const key = lowerNfc(name);
      const cur = out.get(key);
      if (cur) cur.count += 1;
      else out.set(key, { name, count: 1 });
    }
  }
  return out;
}

export interface PlaceModelOpts {
  /** Huyện được ưu tiên. Mỏ Cày Bắc (mặc định) = có sẵn danh sách riêng; huyện khác = chỉ dựa vào địa danh đã học. */
  mcb?: boolean;
  /** Địa danh đã học từ trước (kho riêng của bộ cha), gộp với địa danh học từ `texts`. */
  learned?: Iterable<{ name: string; count: number }>;
}

/** Dựng mô hình địa danh: danh sách có sẵn của Bến Tre / Mỏ Cày Bắc + địa danh học từ các câu đã nhập. */
export function buildPlaceModel(texts: Iterable<string>, opts: PlaceModelOpts = {}): PlaceModel {
  const mcb = opts.mcb !== false;
  const byName = new Map<string, PlaceEntry>();
  const add = (raw: string, weight: number) => {
    const e = makeEntry(raw, weight);
    if (!e) return;
    const key = e.syl.join(' ');
    const cur = byName.get(key);
    if (cur) cur.weight = Math.max(cur.weight, weight);
    else byName.set(key, e);
  };
  const stat: string[] = [
    ...(DISTRICTS_BY_PROVINCE['Bến Tre'] ?? []),
    ...COMMUNES_BEN_TRE,
    ...HAMLETS_BEN_TRE,
    ...MO_CAY_BAC_DISTRICT,
    ...MO_CAY_BAC_COMMUNES,
    // Ấp / khu phố riêng của Mỏ Cày Bắc: chỉ dùng khi đang làm cho Mỏ Cày Bắc (huyện khác dễ có tên gần giống → sửa nhầm)
    ...(mcb ? MO_CAY_BAC_HAMLETS : []),
  ];
  for (const p of stat) add(stripUnit(p), 1);
  // Địa bàn đang làm việc (Mỏ Cày Bắc) có sẵn danh sách riêng → đủ tin để sửa ngay cả khi chưa học gì từ câu đã nhập.
  if (mcb) for (const p of [...MO_CAY_BAC_DISTRICT, ...MO_CAY_BAC_COMMUNES, ...MO_CAY_BAC_HAMLETS]) add(stripUnit(p), MIN_WEIGHT_2);
  const learnedAll = new Map<string, { name: string; count: number }>();
  for (const [k, v] of minePlaces(texts)) learnedAll.set(k, v);
  for (const v of opts.learned ?? []) {
    const k = lowerNfc(v.name);
    const cur = learnedAll.get(k);
    if (!cur || cur.count < v.count) learnedAll.set(k, { name: v.name, count: v.count });
  }
  for (const [, v] of learnedAll) if (v.count >= MIN_MINED_COUNT) add(v.name, v.count);

  const byLen = new Map<number, PlaceEntry[]>();
  const exact = new Set<string>();
  for (const e of byName.values()) {
    exact.add(e.syl.join(' '));
    const list = byLen.get(e.syl.length) ?? [];
    list.push(e);
    byLen.set(e.syl.length, list);
  }
  // Cụm đầy đủ có số / chữ thứ tự cuối ("tân long 1", "hưng khánh trung a") cũng là địa danh thật, nhưng chỉ phần tên được so khớp.
  return { byLen, exact, size: byName.size };
}

interface Tok {
  w: string;
  raw: string;
  start: number;
  end: number;
}

/** Tìm các cụm chữ thường lệch nhẹ so với một địa danh đã biết. */
export function checkPlaces(text: string, model: PlaceModel, opts: { open?: boolean } = {}): PlaceIssue[] {
  if (!text || model.size === 0) return [];
  const toks: Tok[] = [];
  WORD_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = WORD_RE.exec(text))) toks.push({ w: lowerNfc(m[0]), raw: m[0], start: m.index, end: m.index + m[0].length });
  if (toks.length < LEN_MIN) return [];

  // Hai chữ kề nhau chỉ liền mạch khi giữa chúng chỉ có khoảng trắng (dấu câu / số cắt cụm).
  const joined = (i: number) => /^[ \t ]+$/.test(text.slice(toks[i].end, toks[i + 1].start));
  const baseCache = new Map<string, [string, string]>();
  const forms = (w: string): [string, string] => {
    let f = baseCache.get(w);
    if (!f) {
      const b = baseOf(w);
      f = [b, looseOf(b)];
      baseCache.set(w, f);
    }
    return f;
  };

  // Chữ đã nằm trong một địa danh THẬT (đúng nguyên văn) thì không sửa chồng lên bằng cụm ngắn hơn hoặc bằng.
  const covered = new Array<number>(toks.length).fill(0); // độ dài địa danh thật dài nhất bao quanh từng chữ
  for (let n = LEN_MIN; n <= LEN_MAX; n++) {
    for (let i = 0; i + n <= toks.length; i++) {
      let linked = true;
      for (let k = 0; k < n - 1 && linked; k++) linked = joined(i + k);
      if (!linked) continue;
      if (model.exact.has(toks.slice(i, i + n).map((t) => t.w).join(' '))) for (let k = i; k < i + n; k++) covered[k] = Math.max(covered[k], n);
    }
  }

  type Cand = { i: number; n: number; cost: number; entry: PlaceEntry };
  const cands: Cand[] = [];
  for (let n = LEN_MAX; n >= LEN_MIN; n--) {
    const list = model.byLen.get(n);
    if (!list) continue;
    for (let i = 0; i + n <= toks.length; i++) {
      let ok = true;
      for (let k = 0; k < n; k++) {
        const t = toks[i + k];
        if (t.raw !== t.raw.toLowerCase() || (k < n - 1 && !joined(i + k))) { ok = false; break; }
      }
      if (!ok) continue;
      // Địa danh thật đã bao quanh các chữ này và dài ≥ cụm đang xét → không sửa chồng; địa danh thật NGẮN hơn ('mỏ cày') thì cụm dài hơn ('mỏ cày bắt') vẫn được xét.
      if (covered.slice(i, i + n).some((c) => c >= n)) continue;
      const words = toks.slice(i, i + n).map((t) => t.w);
      if (model.exact.has(words.join(' '))) continue;
      const prev = i > 0 && joined(i - 1) ? toks[i - 1].w : '';
      const strong = STRONG_ANCHORS.has(prev);
      const anchor = strong || WEAK_ANCHORS.has(prev);
      const cap = n === 2 ? CAP_2 : CAP_N;
      if (n === 2 && !strong) continue;
      const wf = words.map(forms);
      let best: { cost: number; entry: PlaceEntry }[] = [];
      let bestCost = Infinity;
      for (const entry of list) {
        let cost = 0;
        let diff = 0;
        let looseUsed = 0;
        for (let k = 0; k < n && cost <= cap; k++) {
          if (words[k] === entry.syl[k] || exactKey(words[k]) === exactKey(entry.syl[k])) continue;
          diff++;
          if (wf[k][0] === entry.base[k]) cost += COST_TONE;
          else if (wf[k][1] === entry.loose[k]) { cost += COST_LOOSE; looseUsed++; }
          else { cost = Infinity; break; }
        }
        if (cost > cap || diff === 0) continue;
        if (n === 2 && (looseUsed > 0 || entry.weight < MIN_WEIGHT_2)) continue; // cụm 2 chữ: chỉ sửa lệch dấu, và chỉ về địa danh bạn hay viết
        if (!anchor && diff > 1) continue; // không có từ chỉ cấp đứng trước: chỉ chấp nhận lệch 1 chữ
        if (cost < bestCost - 1e-9) { best = [{ cost, entry }]; bestCost = cost; }
        else if (Math.abs(cost - bestCost) < 1e-9) best.push({ cost, entry });
      }
      if (!best.length) continue;
      // Cụm nằm sát cuối đoạn (người dùng có thể còn đang gõ / nói tiếp): nếu nó chỉ là phần ĐẦU của một địa danh dài hơn thì
      // chờ chữ kế tiếp ("xã tân thanh" … "bình" → "Tân Thành Bình", không sửa dở thành "Tân Thạnh").
      if (opts.open && i + n === toks.length) {
        let prefix = false;
        for (const entry of model.byLen.get(n + 1) ?? []) {
          let c = 0;
          for (let k = 0; k < n && c <= CAP_N; k++) {
            if (words[k] === entry.syl[k] || exactKey(words[k]) === exactKey(entry.syl[k])) continue;
            if (wf[k][0] === entry.base[k]) c += COST_TONE;
            else if (wf[k][1] === entry.loose[k]) c += COST_LOOSE;
            else { c = Infinity; break; }
          }
          if (c <= CAP_N) { prefix = true; break; }
        }
        if (prefix) continue;
      }
      // Hai địa danh khác nhau ngang điểm: chỉ chọn nếu một bên áp đảo về số lần gặp, ngược lại không đoán.
      best.sort((a, b) => b.entry.weight - a.entry.weight);
      if (best.length > 1 && best[0].entry.weight < best[1].entry.weight * 2) continue;
      cands.push({ i, n, cost: bestCost, entry: best[0].entry });
    }
  }
  // Cụm dài trước, cùng độ dài thì điểm thấp (gần) trước; bỏ các cụm chồng nhau.
  cands.sort((a, b) => b.n - a.n || a.cost - b.cost);
  const used = new Array(toks.length).fill(false);
  const out: PlaceIssue[] = [];
  for (const c of cands) {
    let free = true;
    for (let k = c.i; k < c.i + c.n; k++) if (used[k]) free = false;
    if (!free) continue;
    for (let k = c.i; k < c.i + c.n; k++) used[k] = true;
    const start = toks[c.i].start;
    const end = toks[c.i + c.n - 1].end;
    out.push({ start, end, word: text.slice(start, end), to: c.entry.name });
  }
  return out.sort((a, b) => a.start - b.start);
}
