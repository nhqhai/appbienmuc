/**
 * Lưu / đọc dữ liệu học ký hiệu trong localStorage.
 *
 * AN TOÀN: dùng MỘT KHOÁ RIÊNG (không đụng cấu hình, mục lục, từ điển, hồ sơ). Lỗi đọc/ghi (hỏng JSON, đầy bộ nhớ)
 * chỉ làm mất dữ liệu học của chính nó — không ảnh hưởng phần còn lại của app và không bao giờ ném lỗi ra ngoài.
 * Dữ liệu học cũng có thể xuất/nhập ra file JSON để sao lưu.
 */
import {
  LearnedModelData,
  LearnedSample,
  LearnedTemplateData,
  MAX_SAMPLES_PER_TEMPLATE,
  codeKey,
  createEmptyLearnedData,
  normalizeName,
} from './suffixLearner';
import type { SuffixItem } from '../types';

const STORAGE_KEY_LEARNER = 'smart_mucluc_suffix_learner_v1';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toYear = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1900 && value <= 2200 ? value : undefined;

function parseSamples(value: unknown): LearnedSample[] {
  if (!Array.isArray(value)) return [];
  const out: LearnedSample[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.n !== 'string' || typeof item.k !== 'string') continue;
    const n = normalizeName(item.n);
    const k = codeKey(item.k);
    if (!n || !k) continue;
    const y = toYear(item.y);
    const w = typeof item.w === 'number' && item.w > 0 && item.w <= 10 ? item.w : undefined;
    out.push({ n, k, ...(y ? { y } : {}), ...(w && w !== 1 ? { w } : {}) });
  }
  return out.slice(-MAX_SAMPLES_PER_TEMPLATE);
}

/** Kiểm tra + làm sạch dữ liệu từ nguồn bên ngoài (localStorage hoặc file JSON). Trả null nếu không dùng được. */
export function parseLearnedData(raw: unknown): LearnedModelData | null {
  if (!isRecord(raw) || raw.version !== 1 || !isRecord(raw.templates)) return null;
  const templates: Record<string, LearnedTemplateData> = {};
  for (const [name, entry] of Object.entries(raw.templates)) {
    if (!isRecord(entry)) continue;
    templates[name] = { samples: parseSamples(entry.samples) };
  }
  const enabled = Array.isArray(raw.enabledTemplates)
    ? raw.enabledTemplates.filter((t): t is string => typeof t === 'string')
    : [];
  const legacyMerged = Array.isArray(raw.legacyMerged) ? raw.legacyMerged.filter((t): t is string => typeof t === 'string') : [];
  return { version: 1, enabledTemplates: enabled, templates, legacyMerged };
}

// ============================================================
// BỘ HỌC THEO CƠ SỞ: mỗi bộ học có khoá lưu riêng (bộ "Mặc định" dùng lại khoá cũ nên dữ liệu đã học không mất)
// ============================================================

export interface LearnerProfile {
  id: string;
  name: string;
  /** Bộ học con: id của bộ học cha (chỉ để gom nhóm — dữ liệu học & danh mục ký hiệu vẫn riêng từng bộ). */
  parentId?: string;
  /** Đơn vị hiển thị ở ô "Cha" (vd Tỉnh / Huyện). Bộ gốc, bộ đã có bộ con, bộ có tên huyện cũng tự là đơn vị. */
  group?: true;
}

export interface ProfileState {
  active: string;
  profiles: LearnerProfile[];
  /** Đơn vị đang chọn ở ô "Cha" (khi bộ đang chọn có thể thuộc nhiều đơn vị); không có / không hợp lệ → tự suy ra. */
  cha?: string;
}

export const DEFAULT_PROFILE_ID = 'default';
const STORAGE_KEY_PROFILES = 'smart_mucluc_suffix_learner_profiles_v1';
const MAX_PROFILE_NAME = 200; // tên cơ quan / ban chỉ đạo có thể rất dài (vd "BCĐ Xây dựng Nông thôn mới và Đời sống văn hóa Huyện …")

const dataKey = (profileId: string): string =>
  profileId === DEFAULT_PROFILE_ID ? STORAGE_KEY_LEARNER : `${STORAGE_KEY_LEARNER}__${profileId}`;

const defaultProfileState = (): ProfileState => ({
  active: DEFAULT_PROFILE_ID,
  profiles: [{ id: DEFAULT_PROFILE_ID, name: 'Mặc định' }],
});

export function loadProfiles(): ProfileState {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY_PROFILES) ?? 'null');
    if (!isRecord(raw) || !Array.isArray(raw.profiles)) return defaultProfileState();
    const profiles = raw.profiles
      .filter((p): p is LearnerProfile => isRecord(p) && typeof p.id === 'string' && typeof p.name === 'string' && p.id !== '')
      .map((p) => ({
        id: p.id,
        name: p.name.slice(0, MAX_PROFILE_NAME),
        ...(typeof p.parentId === 'string' && p.parentId ? { parentId: p.parentId } : {}),
        ...(p.group === true ? { group: true as const } : {}),
      }));
    // Bộ con mà bộ cha không còn → đưa lên cấp gốc
    for (const p of profiles) if (p.parentId && !profiles.some((q) => q.id === p.parentId && q.id !== p.id)) delete p.parentId;
    if (profiles.length === 0) return defaultProfileState();
    const active = typeof raw.active === 'string' && profiles.some((p) => p.id === raw.active) ? raw.active : profiles[0].id;
    const cha = typeof raw.cha === 'string' && profiles.some((p) => p.id === raw.cha) ? raw.cha : undefined;
    return { active, profiles, ...(cha ? { cha } : {}) };
  } catch (err) {
    console.error('[learner] Không đọc được danh sách bộ học:', err);
    return defaultProfileState();
  }
}

export function saveProfiles(state: ProfileState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY_PROFILES, JSON.stringify(state));
    return true;
  } catch (err) {
    console.error('[learner] Không lưu được danh sách bộ học:', err);
    return false;
  }
}

/** Thêm một bộ học trống (chưa lưu). Trả về trạng thái mới, bộ vừa tạo được chọn sẵn. */
export function addProfile(state: ProfileState, name: string, parentId?: string, group?: boolean): ProfileState {
  const id = `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const clean = name.trim().slice(0, MAX_PROFILE_NAME) || (parentId ? 'Bộ học con' : 'Bộ học mới');
  // Đã có bộ cùng cấp, cùng tên (không phân biệt hoa/thường, khoảng trắng) → dùng lại, không tạo trùng
  const norm = (t: string) => t.normalize('NFC').replace(/[\s\u00A0]+/g, ' ').trim().toLowerCase();
  const dup = state.profiles.find((p) => (p.parentId || undefined) === (parentId || undefined) && norm(p.name) === norm(clean));
  if (dup) return { ...state, active: dup.id };
  return { ...state, active: id, profiles: [...state.profiles, { id, name: clean, ...(parentId ? { parentId } : {}), ...(group ? { group: true as const } : {}) }] };
}

/** Sắp xếp dạng cây: bộ cha rồi tới các bộ con của nó (depth để thụt lề khi hiển thị). */
export function profileTree(profiles: LearnerProfile[]): Array<LearnerProfile & { depth: number }> {
  const out: Array<LearnerProfile & { depth: number }> = [];
  const walk = (parent: string | undefined, depth: number) => {
    for (const p of profiles) {
      if ((p.parentId || undefined) === parent) {
        out.push({ ...p, depth });
        walk(p.id, depth + 1);
      }
    }
  };
  walk(undefined, 0);
  return out;
}

/** id của bộ học và mọi bộ con cháu. */
export function profileSubtreeIds(profiles: LearnerProfile[], id: string): string[] {
  const ids = [id];
  for (let i = 0; i < ids.length; i++) for (const p of profiles) if (p.parentId === ids[i] && !ids.includes(p.id)) ids.push(p.id);
  return ids;
}

// ============================================================
// DANH MỤC KÝ HIỆU VB THEO TỪNG BỘ HỌC (Loại VB dùng chung, ký hiệu thì riêng từng bộ)
// config.suffixItems luôn là danh mục của bộ học ĐANG CHỌN; các bộ còn lại được cất ở đây.
// ============================================================
const STORAGE_KEY_SUFFIX_SNAPSHOTS = 'smart_mucluc_suffix_items_by_profile_v1';

export function loadSuffixSnapshots(): Record<string, SuffixItem[]> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY_SUFFIX_SNAPSHOTS) ?? 'null');
    return isRecord(raw) ? (raw as Record<string, SuffixItem[]>) : {};
  } catch {
    return {};
  }
}

export function saveSuffixSnapshots(snaps: Record<string, SuffixItem[]>): void {
  try {
    localStorage.setItem(STORAGE_KEY_SUFFIX_SNAPSHOTS, JSON.stringify(snaps));
  } catch (err) {
    console.error('[learner] Không lưu được danh mục ký hiệu theo bộ học:', err);
  }
}

/** Đổi tên một bộ học (kể cả bộ đầu tiên). */
export function renameProfile(state: ProfileState, id: string, name: string): ProfileState {
  const clean = name.trim().slice(0, MAX_PROFILE_NAME);
  if (!clean) return state;
  return { ...state, profiles: state.profiles.map((p) => (p.id === id ? { ...p, name: clean } : p)) };
}

/** Đưa một bộ học vào làm con của bộ khác (hoặc về cấp gốc nếu parentId rỗng). Dữ liệu học & ký hiệu giữ nguyên. */
export function setProfileParent(state: ProfileState, id: string, parentId?: string): ProfileState {
  if (parentId && profileSubtreeIds(state.profiles, id).includes(parentId)) return state; // không tự đưa vào chính mình / con cháu
  return {
    ...state,
    profiles: state.profiles.map((p) => {
      if (p.id !== id) return p;
      const { parentId: _old, ...rest } = p;
      return parentId ? { ...rest, parentId } : rest;
    }),
  };
}

/** Xoá một bộ học và dữ liệu của nó. Không xoá bộ cuối cùng. */
export function removeProfile(state: ProfileState, id: string): ProfileState {
  // Xoá bộ học cùng mọi bộ con của nó
  const gone = new Set(profileSubtreeIds(state.profiles, id));
  const profiles = state.profiles.filter((p) => !gone.has(p.id));
  if (profiles.length === 0) return state;
  try {
    gone.forEach((g) => localStorage.removeItem(dataKey(g)));
    const snaps = loadSuffixSnapshots();
    gone.forEach((g) => delete snaps[g]);
    saveSuffixSnapshots(snaps);
  } catch (err) {
    console.error('[learner] Không xoá được dữ liệu bộ học:', err);
  }
  const cha = state.cha && !gone.has(state.cha) ? state.cha : undefined;
  return { active: gone.has(state.active) ? profiles[0].id : state.active, profiles, ...(cha ? { cha } : {}) };
}

export function loadLearnedData(profileId: string = DEFAULT_PROFILE_ID): LearnedModelData {
  try {
    const raw = localStorage.getItem(dataKey(profileId));
    return (raw && parseLearnedData(JSON.parse(raw))) || createEmptyLearnedData();
  } catch (err) {
    console.error('[learner] Không đọc được dữ liệu học ký hiệu, bắt đầu lại từ trống:', err);
    return createEmptyLearnedData();
  }
}

/** Trả về false nếu không lưu được (vd bộ nhớ trình duyệt đầy). */
export function saveLearnedData(data: LearnedModelData, profileId: string = DEFAULT_PROFILE_ID): boolean {
  try {
    localStorage.setItem(dataKey(profileId), JSON.stringify(data));
    return true;
  } catch (err) {
    console.error('[learner] Không lưu được dữ liệu học ký hiệu:', err);
    return false;
  }
}

/** Nội dung file sao lưu (JSON). */
export const serializeLearnedData = (data: LearnedModelData): string => JSON.stringify(data);
