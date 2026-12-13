import { DocumentItem } from '../types';

export interface PageRange { from: number; to: number }

export interface PageCoverage {
  /** Có ít nhất 1 dòng có số tờ */
  hasPages: boolean;
  minPage: number;
  maxPage: number;
  /** Số tờ thực sự có mặt trong hồ sơ (không tính tờ khuyết) */
  coveredCount: number;
  /** Các đoạn tờ khuyết nằm giữa tờ nhỏ nhất và lớn nhất */
  gaps: PageRange[];
  gapCount: number;
  /** Các đoạn tờ bị 2 dòng trở lên cùng chiếm */
  overlaps: PageRange[];
  overlapCount: number;
  /** Số tờ "dư" do trùng = Σ(số lần xuất hiện − 1). Trùng 1 tờ 72 → 1 */
  extraDup: number;
  /** Độ dài phạm vi: maxPage − minPage + 1 */
  rangeSize: number;
  /** Số tờ tính để trừ: phạm vi + tờ dư do trùng (= tổng tờ ghi trên các dòng nếu không khuyết) */
  baseTotal: number;
  /** STT (hiển thị) của các dòng chưa có số tờ */
  noPageRows: number[];
}

const MAX_SPAN = 20000; // chặn dữ liệu lỗi quá lớn

function toRanges(pages: number[]): PageRange[] {
  const out: PageRange[] = [];
  for (const p of pages) {
    const last = out[out.length - 1];
    if (last && p === last.to + 1) last.to = p;
    else out.push({ from: p, to: p });
  }
  return out;
}

/** Phân tích độ phủ số tờ của hồ sơ: tờ khuyết, tờ trùng, dòng chưa có tờ. */
export function analyzePages(items: DocumentItem[]): PageCoverage {
  const count = new Map<number, number>();
  const noPageRows: number[] = [];

  items.forEach((it, idx) => {
    const s = parseInt((it.p_s || '').trim(), 10);
    if (!(s > 0)) {
      noPageRows.push(idx + 1);
      return;
    }
    let e = parseInt((it.p_e || '').trim(), 10);
    if (!(e >= s)) e = s;
    if (e - s > MAX_SPAN) e = s;
    for (let p = s; p <= e; p++) count.set(p, (count.get(p) || 0) + 1);
  });

  if (count.size === 0) {
    return { hasPages: false, minPage: 0, maxPage: 0, coveredCount: 0, gaps: [], gapCount: 0, overlaps: [], overlapCount: 0, extraDup: 0, rangeSize: 0, baseTotal: 0, noPageRows };
  }

  const pages = Array.from(count.keys()).sort((a, b) => a - b);
  const minPage = pages[0];
  const maxPage = pages[pages.length - 1];

  const missing: number[] = [];
  for (let p = minPage; p <= maxPage; p++) if (!count.has(p)) missing.push(p);
  const dup = pages.filter((p) => (count.get(p) || 0) > 1);
  let extraDup = 0;
  count.forEach((n) => { if (n > 1) extraDup += n - 1; });
  const rangeSize = maxPage - minPage + 1;

  return {
    hasPages: true,
    minPage,
    maxPage,
    coveredCount: pages.length,
    gaps: toRanges(missing),
    gapCount: missing.length,
    overlaps: toRanges(dup),
    overlapCount: dup.length,
    extraDup,
    rangeSize,
    baseTotal: rangeSize + extraDup,
    noPageRows,
  };
}

export function formatRange(r: PageRange): string {
  return r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`;
}

export function formatRanges(rs: PageRange[], max = Infinity): string {
  const shown = rs.slice(0, max).map(formatRange).join(', ');
  return rs.length > max ? `${shown} …(+${rs.length - max})` : shown;
}
