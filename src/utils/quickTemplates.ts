// ============================================================
// MẪU NHẬP NHANH cho "Nội dung trích yếu" (các hồ sơ lặp đi lặp lại).
// Dữ liệu do người dùng tự chỉnh và lưu trong localStorage của máy
// (mỗi đơn vị/cơ quan có mẫu và danh sách đơn vị khác nhau).
//
// Biến trong mẫu:
//   {năm}    → năm chung của hồ sơ
//   {loại}   → tuỳ chọn chèn thêm (vd "bổ sung", "điều chỉnh"), có thể để trống
//   {đơn vị} → chọn từ danh sách đơn vị thụ hưởng
// ============================================================

export interface QuickProfile {
  id: string;
  /** Tên bộ mẫu, vd "Sở LĐ-TB&XH Bến Tre" */
  name: string;
  templates: string[];
  kinds: string[];
  units: string[];
}

export interface QuickStore {
  profiles: QuickProfile[];
  activeId: string;
  /** Bật/tắt thanh Mẫu nhanh (mặc định tắt) */
  enabled: boolean;
}

const KEY_V1 = 'smart_mucluc_quick_tpl_v1';
const KEY = 'smart_mucluc_quick_tpl_v2';

// Bộ mẫu cài sẵn CHỈ để làm ví dụ ban đầu (Sở LĐ-TB&XH Bến Tre). Có thể sửa/xoá;
// bộ mẫu mới tạo ra luôn trống, không dính phần của Bến Tre.
export const BENTRE_PROFILE: QuickProfile = {
  id: 'sld-bentre',
  name: 'Sở LĐ-TB&XH Bến Tre',
  templates: [
    '{loại}giao dự toán ngân sách nhà nước năm {năm} - thực hiện Pháp Lệnh ưu đãi người có công cho {đơn vị}',
    '{loại}dự toán ngân sách nhà nước năm {năm} cho {đơn vị}',
  ],
  kinds: ['bổ sung', 'điều chỉnh'],
  units: [
    'Phòng Lao động - Thương binh và Xã hội huyện Ba Tri',
    'Phòng Lao động - Thương binh và Xã hội huyện Bình Đại',
    'Phòng Lao động - Thương binh và Xã hội huyện Châu Thành',
    'Phòng Lao động - Thương binh và Xã hội huyện Chợ Lách',
    'Phòng Lao động - Thương binh và Xã hội huyện Giồng Trôm',
    'Phòng Lao động - Thương binh và Xã hội huyện Mỏ Cày Bắc',
    'Phòng Lao động - Thương binh và Xã hội huyện Mỏ Cày Nam',
    'Phòng Lao động - Thương binh và Xã hội huyện Thạnh Phú',
    'Phòng Lao động - Thương binh và Xã hội thành phố Bến Tre',
    'Trung tâm Bảo trợ Xã hội',
  ],
};

export function newProfileId(): string {
  return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
}

export function blankProfile(name: string): QuickProfile {
  return { id: newProfileId(), name, templates: [], kinds: [], units: [] };
}

function cleanList(a: unknown): string[] {
  if (!Array.isArray(a)) return [];
  return a.map((x) => String(x ?? '').trim()).filter(Boolean);
}

const defaultStore = (): QuickStore => ({ profiles: [BENTRE_PROFILE], activeId: BENTRE_PROFILE.id, enabled: false });

export function loadQuickStore(): QuickStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const j = JSON.parse(raw);
      const profiles: QuickProfile[] = (Array.isArray(j.profiles) ? j.profiles : []).map((p: any) => ({
        id: String(p.id || newProfileId()),
        name: String(p.name || 'Bộ mẫu'),
        templates: cleanList(p.templates),
        kinds: cleanList(p.kinds),
        units: cleanList(p.units),
      }));
      const activeId = profiles.some((p) => p.id === j.activeId) ? j.activeId : profiles[0]?.id || '';
      return { profiles, activeId, enabled: !!j.enabled };
    }
    // Chuyển dữ liệu bản cũ (v1) sang bộ mẫu đầu tiên
    const old = localStorage.getItem(KEY_V1);
    if (old) {
      const j = JSON.parse(old);
      const prof: QuickProfile = { id: BENTRE_PROFILE.id, name: BENTRE_PROFILE.name, templates: cleanList(j.templates), kinds: cleanList(j.kinds), units: cleanList(j.units) };
      return { profiles: [prof], activeId: prof.id, enabled: false };
    }
  } catch { /* dùng mặc định */ }
  return defaultStore();
}

export function saveQuickStore(d: QuickStore): void {
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* ignore */ }
}

export const FACTORY_BENTRE: QuickProfile = BENTRE_PROFILE;

export const hasUnitVar = (tpl: string) => /\{đơn vị\}/i.test(tpl);
export const hasKindVar = (tpl: string) => /\{loại\}/i.test(tpl);

/** Điền mẫu: {loại} thêm khoảng trắng phía sau nếu có chọn; dọn khoảng trắng thừa. */
export function fillQuickTemplate(tpl: string, vars: { year: string; kind: string; unit: string }): string {
  return tpl
    .replace(/\{năm\}/gi, vars.year.trim())
    .replace(/\{loại\}/gi, vars.kind.trim() ? `${vars.kind.trim()} ` : '')
    .replace(/\{đơn vị\}/gi, vars.unit.trim())
    .replace(/\s+/g, ' ')
    .trim();
}

/** So khớp không dấu, không phân biệt hoa thường: mọi từ gõ vào đều phải có trong đơn vị. */
export function stripVi(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}

export function filterUnits(units: string[], query: string): string[] {
  const q = stripVi(query).split(/\s+/).filter(Boolean);
  if (q.length === 0) return units;
  return units.filter((u) => {
    const t = stripVi(u);
    return q.every((w) => t.includes(w));
  });
}
