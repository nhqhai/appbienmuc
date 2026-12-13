import { DocumentItem } from '../types';
import { padZero } from './textFormatter';

export interface RenumberOptions {
  /** STT (1-based) đầu / cuối của phạm vi */
  fromStt: number;
  toStt: number;
  /** Tờ bắt đầu; null = giữ tờ bắt đầu hiện tại của dòng đầu tiên có tờ số trong phạm vi */
  startPage: number | null;
  /** Xếp lại các dòng trong phạm vi theo số văn bản trước khi đánh số */
  sortByNum: boolean;
  /** Giữ nguyên các chỗ KHUYẾT (nhảy cóc tờ) và TRÙNG (chồng tờ) đang có giữa các dòng khi đánh lại */
  keepGaps?: boolean;
  /** Dữ liệu dùng để đo chỗ khuyết/trùng (mặc định = chính danh sách đang đánh lại). Dòng không có trong đó → coi là liền mạch. */
  gapsFrom?: DocumentItem[];
}

export interface RenumberResult {
  items: DocumentItem[];
  changedIds: string[];
  firstPage: number | null;
  lastPage: number | null;
  /** Số tờ lớn nhất của dòng ngay sau phạm vi (để cảnh báo trùng/hở) */
  nextRowStart: number | null;
  reordered: boolean;
  /** Số chỗ khuyết/trùng đã được giữ lại */
  gapsKept: number;
}

const toInt = (v: unknown): number | null => {
  const m = String(v ?? '').replace(/ /g, ' ').trim().match(/^(\d+)$/);
  return m ? parseInt(m[1], 10) : null;
};

/** Khóa so sánh số văn bản: phần số, rồi phần chữ (305 < 305a < 306) */
const numKey = (numPart: string): [number, string] => {
  const m = String(numPart ?? '').trim().match(/^(\d+)(.*)$/);
  return m ? [parseInt(m[1], 10), m[2].toLowerCase()] : [Number.MAX_SAFE_INTEGER, String(numPart ?? '').toLowerCase()];
};

/**
 * Đánh lại số tờ: mỗi dòng GIỮ NGUYÊN SỐ TỜ của nó (1 tờ hay nhiều tờ),
 * chỉ đổi vị trí bắt đầu cho liên tục. Dòng không có tờ số thì bỏ qua.
 */
export function renumberPages(items: DocumentItem[], opt: RenumberOptions): RenumberResult {
  const n = items.length;
  const lo = Math.max(1, Math.min(opt.fromStt, opt.toStt)) - 1;
  const hi = Math.min(n, Math.max(opt.fromStt, opt.toStt)) - 1;
  const before = items.slice(lo, hi + 1);

  // Spans theo từng dòng (dựa trên dữ liệu gốc)
  const spanOf = (it: DocumentItem): number | null => {
    const a = toInt(it.p_s);
    if (a === null) return null;
    const b = toInt(it.p_e);
    return b !== null && b >= a ? b - a + 1 : 1;
  };

  let seg = before;
  let reordered = false;
  if (opt.sortByNum) {
    const sorted = [...before]
      .map((it, i) => ({ it, i }))
      .sort((x, y) => {
        const [a, as] = numKey(x.it.num_part);
        const [b, bs] = numKey(y.it.num_part);
        return a - b || (as < bs ? -1 : as > bs ? 1 : 0) || x.i - y.i;
      })
      .map((x) => x.it);
    reordered = sorted.some((it, i) => it !== before[i]);
    seg = sorted;
  }

  // Khoảng lệch của từng dòng so với dòng có tờ đứng ngay trước: 0 = liền mạch, >0 = khuyết, <0 = trùng
  const gapOf = new Map<string, number>();
  let gapsKept = 0;
  if (opt.keepGaps) {
    let prevEnd: number | null = null;
    for (const it of opt.gapsFrom ?? items) {
      const a = toInt(it.p_s);
      if (a === null) continue;
      const b = toInt(it.p_e);
      if (prevEnd !== null) gapOf.set(it.id, a - (prevEnd + 1));
      prevEnd = b !== null && b >= a ? b : a;
    }
  }

  const firstWithPage = before.find((it) => toInt(it.p_s) !== null);
  const baseStart = opt.startPage ?? (firstWithPage ? toInt(firstWithPage.p_s)! : 1);
  let cur = baseStart;
  let firstPage: number | null = null;
  let lastPage: number | null = null;
  const changedIds: string[] = [];

  const newSeg = seg.map((it) => {
    const span = spanOf(it);
    if (span === null) return it;
    if (opt.keepGaps && firstPage !== null) {
      const g = gapOf.get(it.id) ?? 0;
      if (g !== 0) { gapsKept++; cur = Math.max(1, cur + g); }
    }
    // Tờ số luôn đệm đủ 2 chữ số (01…99); từ 100 trở đi tự có 3 chữ số — KHÔNG đệm thêm số 0 (025 → 25)
    const ps = padZero(cur, 2);
    const pe = span > 1 ? padZero(cur + span - 1, 2) : '';
    if (firstPage === null) firstPage = cur;
    lastPage = cur + span - 1;
    cur += span;
    if (ps !== it.p_s || pe !== (it.p_e || '')) changedIds.push(it.id);
    return ps === it.p_s && pe === (it.p_e || '') ? it : { ...it, p_s: ps, p_e: pe };
  });
  if (reordered) seg.forEach((it, i) => { if (it !== before[i] && !changedIds.includes(it.id)) changedIds.push(it.id); });

  const out = [...items.slice(0, lo), ...newSeg, ...items.slice(hi + 1)].map((it, i) => (it.stt === i + 1 ? it : { ...it, stt: i + 1 }));
  const next = items.slice(hi + 1).find((it) => toInt(it.p_s) !== null);
  return { items: out, changedIds, firstPage, lastPage, nextRowStart: next ? toInt(next.p_s) : null, reordered, gapsKept };
}
