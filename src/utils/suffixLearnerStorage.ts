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
}

export interface ProfileState {
  active: string;
  profiles: LearnerProfile[];
}

export const DEFAULT_PROFILE_ID = 'default';
const STORAGE_KEY_PROFILES = 'smart_mucluc_suffix_learner_profiles_v1';
const MAX_PROFILE_NAME = 40;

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
      .map((p) => ({ id: p.id, name: p.name.slice(0, MAX_PROFILE_NAME) }));
    if (profiles.length === 0) return defaultProfileState();
    const active = typeof raw.active === 'string' && profiles.some((p) => p.id === raw.active) ? raw.active : profiles[0].id;
    return { active, profiles };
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
export function addProfile(state: ProfileState, name: string): ProfileState {
  const id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const clean = name.trim().slice(0, MAX_PROFILE_NAME) || 'Bộ học mới';
  return { active: id, profiles: [...state.profiles, { id, name: clean }] };
}

/** Đổi tên một bộ học (kể cả bộ đầu tiên). */
export function renameProfile(state: ProfileState, id: string, name: string): ProfileState {
  const clean = name.trim().slice(0, MAX_PROFILE_NAME);
  if (!clean) return state;
  return { ...state, profiles: state.profiles.map((p) => (p.id === id ? { ...p, name: clean } : p)) };
}

/** Xoá một bộ học và dữ liệu của nó. Không xoá bộ cuối cùng. */
export function removeProfile(state: ProfileState, id: string): ProfileState {
  if (state.profiles.length <= 1) return state;
  try {
    localStorage.removeItem(dataKey(id));
  } catch (err) {
    console.error('[learner] Không xoá được dữ liệu bộ học:', err);
  }
  const profiles = state.profiles.filter((p) => p.id !== id);
  return { active: state.active === id ? profiles[0].id : state.active, profiles };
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
