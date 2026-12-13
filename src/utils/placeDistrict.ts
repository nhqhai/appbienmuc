/**
 * ĐỊA BÀN (HUYỆN) CỦA BỘ HỌC: bộ cha mang một huyện, bộ con dùng theo bộ cha.
 * Bộ sửa địa danh (placeFuzz) ưu tiên địa danh của huyện này.
 *   • Người dùng chọn tay ở ô "Địa bàn" trên thanh Bộ học, hoặc
 *   • tự nhận theo tên bộ cha ("UBND Huyện Mỏ Cày Nam" → Mỏ Cày Nam), hoặc
 *   • chưa chọn và tên không nhận ra → giữ cách làm cũ của app: ưu tiên Mỏ Cày Bắc (ô Địa bàn ghi rõ "mặc định").
 */
import { DISTRICTS_BY_PROVINCE } from './administrativePlaces';
import type { LearnerProfile } from './suffixLearnerStorage';

export const DISTRICT_MCB = 'Mỏ Cày Bắc';

/** Các huyện / thành phố của Bến Tre để chọn (không gồm tên tỉnh). */
export const BEN_TRE_DISTRICTS: string[] = (DISTRICTS_BY_PROVINCE['Bến Tre'] ?? []).filter((d) => d !== 'Bến Tre');

const plain = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Tên huyện xuất hiện trong chữ (vd tên bộ cha); dài nhất thắng ("mỏ cày bắc" trước "mỏ cày"). */
export function detectDistrict(text: string): string | undefined {
  const t = ` ${plain(text)} `;
  let best: string | undefined;
  for (const d of BEN_TRE_DISTRICTS) {
    if (t.includes(` ${plain(d)} `) && (!best || plain(d).length > plain(best).length)) best = d;
  }
  return best;
}

export interface EffectiveDistrict {
  /** Tên huyện được ưu tiên. */
  name: string;
  /** theo tên = tìm thấy tên huyện trong tên bộ cha (hoặc bộ cha của nó); mặc định = chưa có huyện nào → giữ cách cũ (Mỏ Cày Bắc). */
  how: 'theo tên' | 'mặc định';
  /** id bộ mang huyện (khoá lưu địa danh đã học của huyện đó). */
  rootId: string;
}

/** Trạng thái bộ học cần để biết "Cha" đang chọn. */
export interface ChaState { profiles: LearnerProfile[]; active: string; cha?: string }

const hasChildren = (profiles: LearnerProfile[], id: string) => profiles.some((q) => q.parentId === id);

/** Đơn vị = hiện ở ô "Cha": bộ gốc, bộ có bộ con, bộ do người dùng tạo ở ô Cha, hoặc tên có tên huyện. */
export function isChaNode(profiles: LearnerProfile[], p: LearnerProfile): boolean {
  return !p.parentId || !!p.group || hasChildren(profiles, p.id) || !!detectDistrict(p.name);
}

/** Đường dẫn từ bộ gốc xuống bộ `id` (gốc trước). */
export function pathOf(profiles: LearnerProfile[], id: string): LearnerProfile[] {
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const path: LearnerProfile[] = [];
  let cur = byId.get(id);
  for (let i = 0; cur && i < 30; i++) { path.unshift(cur); cur = cur.parentId ? byId.get(cur.parentId) : undefined; }
  return path;
}

/**
 * "Cha" của bộ đang chọn = đơn vị đã chọn ở ô Cha (nếu còn hợp lệ), không thì đơn vị gần nhất phía trên (hoặc chính nó).
 * Tác giả hồ sơ = Cha; Phòng ban = bộ đang chọn (khi khác Cha).
 */
export function chaOf(st: ChaState): LearnerProfile | undefined {
  const path = pathOf(st.profiles, st.active);
  if (path.length === 0) return st.profiles[0];
  const stored = st.cha ? path.find((p) => p.id === st.cha) : undefined;
  if (stored) return stored;
  for (let i = path.length - 1; i >= 0; i--) if (isChaNode(st.profiles, path[i])) return path[i];
  return path[0];
}

/** Các đơn vị để hiện ở ô Cha: dạng cây, thụt lề theo cấp, A → Z mỗi cấp. */
export function chaList(profiles: LearnerProfile[]): Array<LearnerProfile & { depth: number }> {
  const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
  const out: Array<LearnerProfile & { depth: number }> = [];
  const walk = (parent: string | undefined, depth: number) => {
    profiles
      .filter((p) => (p.parentId || undefined) === parent)
      .sort((a, b) => collator.compare(a.name, b.name))
      .forEach((p) => {
        if (isChaNode(profiles, p)) { out.push({ ...p, depth }); walk(p.id, depth + 1); }
        else walk(p.id, depth); // bộ con thường không hiện ở ô Cha, nhưng con cháu là đơn vị thì vẫn hiện
      });
  };
  walk(undefined, 0);
  return out;
}

const normName = (t: string) => t.normalize('NFC').replace(/[\s\u00A0]+/g, ' ').trim().toLowerCase();

/** Đơn vị (ở bất kỳ cấp nào) khớp tên Tác giả đã gõ; ưu tiên đơn vị cao nhất. */
export function findAgencyNode(profiles: LearnerProfile[], agency: string): LearnerProfile | undefined {
  const a = normName(agency);
  return profiles
    .filter((p) => normName(p.name) === a && isChaNode(profiles, p))
    .sort((x, y) => pathOf(profiles, x.id).length - pathOf(profiles, y.id).length)[0];
}

/** Huyện được ưu tiên khi sửa địa danh: tên huyện trong tên bộ Cha, hoặc bộ cha của nó (vd Tỉnh Bến Tre › Mỏ Cày Bắc). */
export function effectiveDistrict(st: ChaState): EffectiveDistrict {
  const cha = chaOf(st);
  const path = cha ? pathOf(st.profiles, cha.id) : [];
  for (let i = path.length - 1; i >= 0; i--) {
    const d = detectDistrict(path[i].name);
    if (d) return { name: d, how: 'theo tên', rootId: path[i].id };
  }
  return { name: DISTRICT_MCB, how: 'mặc định', rootId: cha?.id ?? '' };
}

export const isMcb = (name: string) => plain(name) === plain(DISTRICT_MCB);

// ---- Địa danh đã học riêng cho từng bộ cha (huyện khác Mỏ Cày Bắc) ----
export interface LearnedPlace { name: string; count: number }
const KEY = 'smart_mucluc_places_by_root_v1';

type Store = Record<string, Record<string, LearnedPlace>>;
function readStore(): Store {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Store) : {};
  } catch { return {}; }
}
export function loadRootPlaces(rootId: string): Record<string, LearnedPlace> {
  return readStore()[rootId] ?? {};
}
/** Gộp địa danh vừa học (lấy số lần lớn hơn) vào kho của bộ cha và lưu lại. */
export function mergeRootPlaces(rootId: string, mined: Map<string, LearnedPlace>): Record<string, LearnedPlace> {
  const st = readStore();
  const cur = st[rootId] ?? {};
  let changed = false;
  for (const [k, v] of mined) {
    if (v.count < 1) continue;
    if (!cur[k] || cur[k].count < v.count) { cur[k] = { name: v.name, count: v.count }; changed = true; }
  }
  if (changed) {
    st[rootId] = cur;
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* đầy bộ nhớ: bỏ qua */ }
  }
  return cur;
}
export function removeRootPlaces(rootIds: string[]): void {
  try {
    const st = readStore();
    let ch = false;
    for (const id of rootIds) if (id in st) { delete st[id]; ch = true; }
    if (ch) localStorage.setItem(KEY, JSON.stringify(st));
  } catch { /* bỏ qua */ }
}
