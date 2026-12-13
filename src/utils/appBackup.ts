// ============================================================
// ✅ SAO LƯU / KHÔI PHỤC TOÀN BỘ DỮ LIỆU của app (một file JSON duy nhất).
// Gồm mọi thứ app lưu trong trình duyệt: danh sách văn bản, cấu hình hồ sơ, ký hiệu, mẫu, từ điển nói/viết,
// bộ học ký hiệu, lịch sử gợi ý, giao diện... Chép sang máy khác = giống hệt máy cũ.
// Không gồm quyền truy cập thư mục đã chọn (trình duyệt không cho sao lưu) — chọn lại 1 lần khi cần.
// ============================================================
import { ImportMode, MergeCount, mergeJson, newCount } from './dataMerge';
import { importSpellPack, parseSpellPack } from './spellStore';

const APP_ID = 'bien-muc';
const FORMAT = 1;

export interface BackupInfo {
  keys: number;
  bytes: number;
  exportedAt?: string;
  docCount?: number;
}

function readAll(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k) continue;
    const v = localStorage.getItem(k);
    if (v != null) out[k] = v;
  }
  return out;
}

const countDocs = (data: Record<string, string>): number => {
  try {
    const arr = JSON.parse(data['smart_mucluc_items_v5'] || '[]');
    return Array.isArray(arr) ? arr.length : 0;
  } catch { return 0; }
};

export function currentInfo(): BackupInfo {
  const data = readAll();
  return { keys: Object.keys(data).length, bytes: JSON.stringify(data).length, docCount: countDocs(data) };
}

export function buildBackupBlob(): { blob: Blob; fileName: string; info: BackupInfo } {
  const data = readAll();
  const now = new Date();
  const payload = { app: APP_ID, format: FORMAT, exportedAt: now.toISOString(), data };
  const p = (n: number) => String(n).padStart(2, '0');
  const fileName = `bien-muc-sao-luu-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
  return {
    blob: new Blob([JSON.stringify(payload)], { type: 'application/json' }),
    fileName,
    info: { keys: Object.keys(data).length, bytes: JSON.stringify(payload).length, exportedAt: payload.exportedAt, docCount: countDocs(data) },
  };
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Đọc + kiểm tra file. Nhận cả file sao lưu của app và file {khoá: giá trị} xuất bằng lệnh Console từ app cũ. */
export function parseBackup(text: string): { data: Record<string, string>; info: BackupInfo } {
  let json: any;
  try { json = JSON.parse(text); } catch { throw new Error('File không phải JSON hợp lệ.'); }
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('File không đúng định dạng sao lưu.');
  let raw: any = json;
  let exportedAt: string | undefined;
  if (json.app === APP_ID && json.data && typeof json.data === 'object') {
    raw = json.data;
    exportedAt = typeof json.exportedAt === 'string' ? json.exportedAt : undefined;
  }
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') data[k] = v;
    else if (v !== undefined && v !== null) data[k] = JSON.stringify(v); // file xuất bằng Console có giá trị đã parse
  }
  const hasAppKey = Object.keys(data).some((k) => k.startsWith('smart_mucluc_'));
  if (!hasAppKey) throw new Error('File không chứa dữ liệu của app biên mục.');
  return { data, info: { keys: Object.keys(data).length, bytes: JSON.stringify(data).length, exportedAt, docCount: countDocs(data) } };
}

/** Ghi đè toàn bộ dữ liệu app bằng nội dung file. Gọi xong nên tải lại trang. */
export function applyBackup(data: Record<string, string>) {
  const toRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k) toRemove.push(k);
  }
  toRemove.forEach((k) => localStorage.removeItem(k));
  for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
}


// ============================================================
// NHẬP CÓ CHỌN: chọn nhóm dữ liệu + chế độ (gộp giữ cái cũ / gộp ưu tiên file / thay thế)
// ============================================================
export type GroupId = 'docs' | 'config' | 'learner' | 'spell' | 'history' | 'ui';
export const GROUPS: { id: GroupId; label: string; hint: string }[] = [
  { id: 'docs', label: 'Danh sách văn bản & hồ sơ đang làm', hint: 'Các dòng đã nhập, thông tin hồ sơ' },
  { id: 'config', label: 'Cấu hình, ký hiệu, mẫu, từ điển nói/viết', hint: 'Loại VB, ký hiệu, mẫu nhanh, từ điển' },
  { id: 'learner', label: 'Bộ học ký hiệu', hint: 'Dữ liệu dự đoán ký hiệu theo trích yếu' },
  { id: 'spell', label: 'Bộ học chính tả', hint: 'Câu đã nhập, cặp sai → đúng, chữ bỏ qua...' },
  { id: 'history', label: 'Lịch sử gợi ý', hint: 'Tác giả, năm, tên văn bản đã dùng' },
  { id: 'ui', label: 'Giao diện & tuỳ chọn', hint: 'Giao diện, các công tắc' },
];

export function groupOf(key: string): GroupId {
  if (key === 'smart_mucluc_items_v5' || key === 'smart_mucluc_dossier_v5') return 'docs';
  if (key.startsWith('smart_mucluc_config') || key.startsWith('smart_mucluc_quick_tpl') || key.startsWith('smart_mucluc_orphan') || key.startsWith('smart_mucluc_user_speech')) return 'config';
  if (key.startsWith('smart_mucluc_suffix_')) return 'learner';
  if (key.startsWith('smart_mucluc_spell_') || key.startsWith('smart_mucluc_case_')) return 'spell';
  if (/^smart_mucluc_(author|year|doc_name)_history|picker_used/.test(key)) return 'history';
  return 'ui';
}

export function groupCounts(data: Record<string, string>): Record<GroupId, number> {
  const out: Record<GroupId, number> = { docs: 0, config: 0, learner: 0, spell: 0, history: 0, ui: 0 };
  for (const k of Object.keys(data)) out[groupOf(k)]++;
  return out;
}

const tryParse = (v: string | null | undefined): { ok: boolean; v?: unknown } => {
  if (v == null) return { ok: false };
  try { return { ok: true, v: JSON.parse(v) }; } catch { return { ok: false }; }
};

/**
 * Nhập dữ liệu từ file theo nhóm + chế độ. apply=false chỉ tính số liệu (xem trước).
 *  - replace: với mỗi nhóm được chọn, xóa dữ liệu hiện có của nhóm đó rồi dùng đúng dữ liệu trong file
 *  - keep   : giữ dữ liệu đang có, chỉ thêm cái mới (trùng / mâu thuẫn → giữ bản trên máy này)
 *  - prefer : thêm cái mới, trùng / mâu thuẫn → lấy bản trong file
 * Danh sách văn bản được gộp theo id từng dòng rồi đánh lại STT.
 */
export function importBackup(data: Record<string, string>, mode: ImportMode, groups: Set<GroupId>, apply: boolean): Record<GroupId, MergeCount> {
  const stats: Record<GroupId, MergeCount> = { docs: newCount(), config: newCount(), learner: newCount(), spell: newCount(), history: newCount(), ui: newCount() };
  const writes: Record<string, string> = {};
  const removes: string[] = [];

  if (mode === 'replace') {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && groups.has(groupOf(k)) && !(k in data)) removes.push(k);
    }
  }

  for (const [k, raw] of Object.entries(data)) {
    const g = groupOf(k);
    if (!groups.has(g) || g === 'spell') continue;
    // Thông tin hồ sơ (một đối tượng nhiều trường): không đếm từng trường, chỉ đếm số dòng văn bản
    const c = k === 'smart_mucluc_dossier_v5' ? newCount() : stats[g];
    const cur = localStorage.getItem(k);
    if (mode === 'replace' || cur == null) { writes[k] = raw; c.added++; continue; }
    const a = tryParse(cur), b = tryParse(raw);
    if (a.ok && b.ok) {
      let merged = mergeJson(a.v, b.v, mode, c);
      if (k === 'smart_mucluc_items_v5' && Array.isArray(merged)) merged = merged.map((it, i) => (it && typeof it === 'object' ? { ...(it as object), stt: i + 1 } : it));
      writes[k] = JSON.stringify(merged);
    } else if (cur === raw) c.same++;
    else { c.conflict++; if (mode === 'prefer') writes[k] = raw; }
  }

  if (groups.has('spell')) {
    const spellData: Record<string, string> = {};
    for (const [k, v] of Object.entries(data)) if (groupOf(k) === 'spell') spellData[k] = v;
    if (Object.keys(spellData).length) {
      try {
        const pk = parseSpellPack(JSON.stringify({ app: APP_ID, data: spellData }));
        const st = importSpellPack(pk, mode, apply);
        for (const v of Object.values(st)) { stats.spell.added += v.added; stats.spell.same += v.same; stats.spell.conflict += v.conflict; }
      } catch { /* không có dữ liệu chính tả hợp lệ trong file */ }
    }
  }

  if (apply) {
    removes.forEach((k) => localStorage.removeItem(k));
    for (const [k, v] of Object.entries(writes)) localStorage.setItem(k, v);
  }
  return stats;
}
