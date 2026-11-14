// ============================================================
// ✅ SAO LƯU / KHÔI PHỤC TOÀN BỘ DỮ LIỆU của app (một file JSON duy nhất).
// Gồm mọi thứ app lưu trong trình duyệt: danh sách văn bản, cấu hình hồ sơ, ký hiệu, mẫu, từ điển nói/viết,
// bộ học ký hiệu, lịch sử gợi ý, giao diện... Chép sang máy khác = giống hệt máy cũ.
// Không gồm quyền truy cập thư mục đã chọn (trình duyệt không cho sao lưu) — chọn lại 1 lần khi cần.
// ============================================================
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
