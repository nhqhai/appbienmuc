/**
 * Gộp hai bản dữ liệu JSON (đang có trên máy ↔ đến từ file) theo ba chế độ nhập:
 *  - 'keep'    : giữ dữ liệu đang có, chỉ THÊM cái mới (khi trùng / mâu thuẫn thì giữ bản trên máy này)
 *  - 'prefer'  : thêm cái mới, khi trùng / mâu thuẫn thì lấy bản trong FILE
 *  - 'replace' : thay thế toàn bộ bằng bản trong file
 * Hàm đếm số mục mới / trùng / mâu thuẫn để cho xem trước khi nhập.
 */
export type ImportMode = 'keep' | 'prefer' | 'replace';

export interface MergeCount { added: number; same: number; conflict: number }
export const newCount = (): MergeCount => ({ added: 0, same: 0, conflict: 0 });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Định danh một phần tử mảng: id nếu có, ngược lại là chính nội dung. */
const idOf = (v: unknown): string => (isObj(v) && typeof v.id === 'string' ? `id:${v.id}` : `v:${JSON.stringify(v)}`);

/** Gộp hai giá trị JSON. mode 'replace' → trả về `incoming`. */
export function mergeJson(local: unknown, incoming: unknown, mode: ImportMode, c: MergeCount, depth = 0): unknown {
  if (mode === 'replace') { c.added++; return incoming; }
  if (local === undefined || local === null) { c.added++; return incoming; }
  if (incoming === undefined || incoming === null) return local;
  if (Array.isArray(local) && Array.isArray(incoming)) {
    const out = [...local];
    const idx = new Map<string, number>();
    out.forEach((x, i) => idx.set(idOf(x), i));
    for (const x of incoming) {
      const k = idOf(x);
      const at = idx.get(k);
      if (at === undefined) { out.push(x); idx.set(k, out.length - 1); c.added++; }
      else if (same(out[at], x)) c.same++;
      else { c.conflict++; if (mode === 'prefer') out[at] = x; }
    }
    return out;
  }
  if (isObj(local) && isObj(incoming) && depth < 6) {
    const out: Record<string, unknown> = { ...local };
    for (const [k, v] of Object.entries(incoming)) {
      if (!(k in out)) { out[k] = v; c.added++; }
      else if (same(out[k], v)) c.same++;
      else if (isObj(out[k]) && isObj(v) || Array.isArray(out[k]) && Array.isArray(v)) out[k] = mergeJson(out[k], v, mode, c, depth + 1);
      else { c.conflict++; if (mode === 'prefer') out[k] = v; }
    }
    return out;
  }
  if (same(local, incoming)) { c.same++; return local; }
  c.conflict++;
  return mode === 'prefer' ? incoming : local;
}

/** Gộp hai danh sách chuỗi (giữ thứ tự cũ, thêm mới ở cuối). */
export function mergeStrings(local: string[], incoming: string[], mode: ImportMode, c: MergeCount): string[] {
  if (mode === 'replace') { c.added += incoming.length; return incoming.slice(); }
  const have = new Set(local);
  const out = local.slice();
  for (const s of incoming) {
    if (have.has(s)) { c.same++; continue; }
    have.add(s); out.push(s); c.added++;
  }
  return out;
}
