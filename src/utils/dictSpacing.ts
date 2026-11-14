/**
 * Tuỳ chọn KHOẢNG CÁCH cho từng mục từ điển (VIẾT và NÓI).
 *
 * Mặc định cụm thay thế đứng đúng chỗ cụm gõ vào nên khoảng trắng hai bên được giữ nguyên ("a gạch b" → "a - b").
 * Mục có cờ "sát" sẽ nuốt khoảng trắng ngay sát nó ở bên tương ứng ("a gạch b" → "a-b"):
 *   - tightLeft  : bỏ khoảng trắng ĐẦU (giữa chữ đứng trước và cụm thay thế)
 *   - tightRight : bỏ khoảng trắng CUỐI (giữa cụm thay thế và chữ đứng sau)
 * Hai cờ độc lập: bật một bên hoặc cả hai.
 *
 * LƯU TRỮ: giữ nguyên kiểu Record<string, string> của từ điển để lưu/xuất/nhập/gộp/so sánh không phải đổi gì —
 * cờ được ghi thành ký tự vùng riêng ở đầu/cuối GIÁ TRỊ (không bao giờ xuất hiện trong văn bản người dùng).
 * Mọi chỗ cần hiện hoặc dùng chữ thay thế phải đi qua `parseDictValue(...).text`.
 * (\uE000/\uE001 đã dùng cho ô giữ chỗ của textFormatter nên không dùng ở đây.)
 */
export const TIGHT_LEFT_MARK = '\uE100';
export const TIGHT_RIGHT_MARK = '\uE101';

export interface DictSpacing {
  tightLeft: boolean;
  tightRight: boolean;
}

export interface ParsedDictValue extends DictSpacing {
  /** Chữ thay thế thật sự (đã bỏ ký tự cờ). */
  text: string;
}

export const NO_SPACING: DictSpacing = { tightLeft: false, tightRight: false };

export function parseDictValue(raw: string | null | undefined): ParsedDictValue {
  const s = typeof raw === 'string' ? raw : '';
  const tightLeft = s.startsWith(TIGHT_LEFT_MARK);
  const body = tightLeft ? s.slice(TIGHT_LEFT_MARK.length) : s;
  const tightRight = body.endsWith(TIGHT_RIGHT_MARK);
  const text = tightRight ? body.slice(0, body.length - TIGHT_RIGHT_MARK.length) : body;
  return { text, tightLeft, tightRight };
}

/** Ghép chữ thay thế + cờ thành giá trị lưu trong từ điển. Giá trị rỗng (mục XOÁ TỪ) luôn giữ rỗng. */
export function encodeDictValue(text: string, spacing: Partial<DictSpacing> = NO_SPACING): string {
  if (!text) return '';
  return (spacing.tightLeft ? TIGHT_LEFT_MARK : '') + text + (spacing.tightRight ? TIGHT_RIGHT_MARK : '');
}

/** Chỉ lấy chữ thay thế (bỏ cờ) — dùng khi hiển thị, tìm kiếm, so sánh. */
export function dictValueText(raw: string | null | undefined): string {
  return parseDictValue(raw).text;
}
