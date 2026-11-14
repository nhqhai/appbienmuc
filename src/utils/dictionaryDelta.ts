/**
 * Từ điển (Viết / Nói) = TỪ MẶC ĐỊNH nằm trong source + THAY ĐỔI CỦA NGƯỜI DÙNG.
 *
 * localStorage chỉ lưu phần thay đổi (DictionaryDelta); từ điển đang dùng được tính lại mỗi lần mở app:
 *
 *     từ điển hiệu lực = từ mặc định − removed + custom
 *
 * Nhờ vậy:
 *  - Thêm / sửa từ mặc định trong source rồi build lại → mọi người dùng thấy ngay, không cần bước đồng bộ.
 *  - Xoá một từ mặc định trong giao diện → nằm trong `removed`, không tự quay lại.
 *  - Thêm lại từ đó → hết nằm trong `removed`, không cần "bia mộ" để nhớ.
 *
 * Toàn bộ là hàm thuần, không đụng tới localStorage hay React.
 */

export type Dictionary = Record<string, string>;

export interface DictionaryDelta {
  /** Từ người dùng tự thêm, hoặc từ mặc định mà người dùng đã đổi kết quả. */
  custom: Dictionary;
  /** Key của các từ mặc định mà người dùng đã xoá. */
  removed: string[];
}

const hasKey = (dict: Dictionary, key: string): boolean => Object.prototype.hasOwnProperty.call(dict, key);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** So từ điển đang dùng với từ mặc định để biết người dùng đã thay đổi gì. */
export function computeDelta(effective: Dictionary, defaults: Dictionary): DictionaryDelta {
  const custom: Dictionary = {};
  for (const [key, value] of Object.entries(effective)) {
    if (!hasKey(defaults, key) || defaults[key] !== value) custom[key] = value;
  }
  const removed = Object.keys(defaults).filter((key) => !hasKey(effective, key));
  return { custom, removed };
}

/** Dựng từ điển đang dùng từ từ mặc định + thay đổi của người dùng. Luôn trả về object MỚI. */
export function applyDelta(defaults: Dictionary, delta: DictionaryDelta): Dictionary {
  const removed = new Set(delta.removed);
  const result: Dictionary = {};
  for (const [key, value] of Object.entries(defaults)) {
    if (!removed.has(key)) result[key] = value;
  }
  for (const [key, value] of Object.entries(delta.custom)) {
    result[key] = value;
  }
  return result;
}

/** Đọc dữ liệu đã lưu thành DictionaryDelta. Trả về null nếu không phải dạng delta (vd cấu hình cũ). */
export function parseDelta(raw: unknown): DictionaryDelta | null {
  if (!isRecord(raw)) return null;
  const custom: Dictionary = {};
  if (isRecord(raw.custom)) {
    for (const [key, value] of Object.entries(raw.custom)) {
      if (typeof value === 'string') custom[key] = value;
    }
  }
  const removed = Array.isArray(raw.removed)
    ? raw.removed.filter((key): key is string => typeof key === 'string')
    : [];
  return { custom, removed };
}

/**
 * Bổ sung vào `dict` mọi từ mặc định còn thiếu, trừ các key trong `skipKeys`.
 * Dùng khi chuyển cấu hình cũ (lưu nguyên từ điển + "bia mộ") sang dạng delta,
 * và khi GHI ĐÈ từ điển từ file (file ghi sẵn các key đã xoá).
 */
export function fillMissingDefaults(dict: Dictionary, skipKeys: Iterable<string>, defaults: Dictionary): Dictionary {
  const skip = new Set(skipKeys);
  const result: Dictionary = { ...dict };
  for (const [key, value] of Object.entries(defaults)) {
    if (!hasKey(result, key) && !skip.has(key)) result[key] = value;
  }
  return result;
}
