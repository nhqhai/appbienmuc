import { applyReplacements } from './textFormatter';

/**
 * Quét lại TOÀN Ô theo từ điển Viết mỗi khi bấm cách.
 *
 * Khác với nút "Soát lại theo từ điển" của thanh sửa nhanh (áp lên cả đoạn rồi BÔI ĐEN toàn bộ đoạn đó — gõ tiếp là đè mất hết),
 * bản này:
 *  - chỉ đổi đúng những chỗ khớp từ điển, mọi chữ còn lại giữ nguyên từng ký tự
 *  - không chạm vào chữ đang gõ dở (con trỏ nằm giữa chữ)
 *  - không bỏ chọn / bôi đen gì cả, con trỏ giữ nguyên vị trí tương ứng
 *  - bỏ qua cặp "gốc>đã sửa" mà bạn đã Ctrl+Z / tự sửa lại (keep)
 *  - chữ bạn viết hoa chủ ý được giữ nguyên (keepManualCase)
 */
export interface SweepHunk { start: number; end: number; from: string; to: string }
export interface SweepResult { text: string; caret: number; changes: { from: string; to: string }[]; hunks: SweepHunk[] }

/** So hai chuỗi theo "chữ + khoảng trắng": trả về các cụm khác nhau (vị trí trong chuỗi gốc + chuỗi thay vào). */
export function diffHunks(a: string, b: string): { s: number; e: number; to: string }[] {
  const tok = (t: string) => t.split(/(\s+)/).filter((x) => x !== '');
  const x = tok(a);
  const y = tok(b);
  let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  let q = 0;
  while (q < x.length - p && q < y.length - p && x[x.length - 1 - q] === y[y.length - 1 - q]) q++;
  const xm = x.slice(p, x.length - q);
  const ym = y.slice(p, y.length - q);
  const n = xm.length;
  const m = ym.length;
  const off: number[] = [0];
  for (const t of x) off.push(off[off.length - 1] + t.length);
  // Quá dài thì coi như một cụm duy nhất (an toàn: vẫn đúng, chỉ kém mịn)
  if (n * m > 250000) return [{ s: off[p], e: off[x.length - q], to: ym.join('') }];
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = xm[i] === ym[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { s: number; e: number; to: string }[] = [];
  let i = 0;
  let j = 0;
  let cur: { s: number; e: number; to: string } | null = null;
  const flush = () => { if (cur) { out.push(cur); cur = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && xm[i] === ym[j]) { flush(); i++; j++; continue; }
    const delX = j >= m || (i < n && dp[i + 1][j] >= dp[i][j + 1]);
    if (!cur) cur = { s: off[p + i], e: off[p + i], to: '' };
    if (delX) { cur.e = off[p + i + 1]; i++; } else { cur.to += ym[j]; j++; }
  }
  flush();
  return out;
}

export function sweepDictionary(text: string, caret: number, dict: Record<string, string> | undefined, keep?: Set<string>): SweepResult | null {
  if (!text || !dict) return null;
  if (text.normalize('NFC') !== text) return null; // chữ chưa chuẩn hóa: để lượt thêm/lưu xử lý
  let target: string;
  try { target = applyReplacements(text, dict, { keepManualCase: true }); } catch { return null; }
  if (!target || target === text) return null;
  const hunks: SweepHunk[] = [];
  for (const h of diffHunks(text, target)) {
    if (h.s < caret && caret < h.e) continue; // đang gõ dở giữa chữ này
    const from = text.slice(h.s, h.e);
    const to = h.to;
    if (from === to) continue;
    const fk = from.trim().toLowerCase();
    const tk = to.trim().toLowerCase();
    if (keep && (keep.has(`${fk}>${tk}`) || Array.from(keep).some((k) => k.startsWith(`${fk}>`)))) continue;
    hunks.push({ start: h.s, end: h.e, from, to });
  }
  if (!hunks.length) return null;
  let out = text;
  for (const h of hunks.slice().reverse()) out = out.slice(0, h.start) + h.to + out.slice(h.end);
  let nc = caret;
  for (const h of hunks) if (h.end <= caret) nc += h.to.length - (h.end - h.start);
  return {
    text: out,
    caret: Math.max(0, Math.min(out.length, nc)),
    changes: hunks.map((h) => ({ from: h.from.trim(), to: h.to.trim() })).filter((c) => c.from && c.to && c.from !== c.to),
    hunks,
  };
}

/**
 * Bạn vừa tự sửa tay `before` → `after`: trả về các cặp "gốc>đã sửa" mà từ điển sẽ đổi NGƯỢC lại đúng chỗ bạn vừa sửa,
 * để đưa vào danh sách "bỏ qua" — chữ sửa tay là cao nhất, từ điển không được ghi đè.
 */
export function manualEditKeys(before: string, after: string, dict: Record<string, string> | undefined): string[] {
  if (!dict || before === after) return [];
  let a = 0;
  while (a < before.length && a < after.length && before[a] === after[a]) a++;
  let b = 0;
  while (b < before.length - a && b < after.length - a && before[before.length - 1 - b] === after[after.length - 1 - b]) b++;
  const hi = after.length - b;
  const r = sweepDictionary(after, -1, dict, undefined);
  if (!r) return [];
  return r.hunks.filter((h) => h.start < hi && h.end > a).map((h) => `${h.from.trim().toLowerCase()}>${h.to.trim().toLowerCase()}`);
}

/**
 * Bản từ điển đã bỏ những mục mà bạn vừa tự sửa tay lại trong ô này (cặp "gốc>đã sửa" trong `keep`),
 * dùng khi bấm THÊM để từ điển không ghi đè ngầm lên chữ bạn đã sửa.
 */
export function withoutTouched(dict: Record<string, string>, keep: Set<string>): Record<string, string> {
  if (!keep.size) return dict;
  const starts = Array.from(keep).map((k) => k.split('>')[0]);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(dict)) {
    if (starts.includes(k.trim().toLowerCase())) continue;
    out[k] = v;
  }
  return out;
}
