/**
 * quickFixTransforms — các hàm biến đổi THUẦN áp dụng lên đoạn văn bản đang bôi đen
 * trong ô "Trích yếu" .
 *
 * Nguyên tắc: mỗi hàm nhận vào `selected` (đoạn đang bôi đen) và trả về chuỗi đã sửa.
 * Component QuickFixPopover sẽ thay thế đúng đoạn [selectionStart, selectionEnd]
 * bằng kết quả trả về — không đụng tới phần còn lại của ô.
 */

// ===================== 1) HOA / THƯỜNG =====================

export const toUpperAll = (s: string) => s.toLocaleUpperCase('vi-VN');
export const toLowerAll = (s: string) => s.toLocaleLowerCase('vi-VN');

/** Viết hoa chữ cái đầu mỗi từ — dùng cho tên người / địa danh */
export const toTitleCaseEachWord = (s: string) =>
  s
    .toLocaleLowerCase('vi-VN')
    .split(/(\s+)/) // giữ lại khoảng trắng để không mất định dạng
    .map((chunk) => (/^\s+$/.test(chunk) ? chunk : chunk.charAt(0).toLocaleUpperCase('vi-VN') + chunk.slice(1)))
    .join('');

/**
 * VIẾT TẮT: lấy chữ cái đầu của từng từ, viết hoa, ghép dính. Bỏ dấu thanh/dấu mũ (Ủy ban → U, Cao đẳng → C)
 * nhưng GIỮ chữ Đ (Đào tạo → Đ). Từ bắt đầu bằng số thì giữ nguyên cả số (Nghị định 12 → NĐ12).
 * Giữ nguyên khoảng trắng đầu/cuối của đoạn đang chọn.
 */
const baseLetterUpper = (ch: string): string => {
  if (ch === 'đ' || ch === 'Đ') return 'Đ';
  return ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleUpperCase('vi-VN');
};

export const toAbbreviation = (s: string): string => {
  const lead = s.match(/^\s*/)?.[0] ?? '';
  const trail = s.trim() ? (s.match(/\s*$/)?.[0] ?? '') : '';
  const core = s.trim();
  if (!core) return s;
  const out = core
    .split(/\s+/)
    .map((tok) => {
      const i = tok.search(/[\p{L}\p{N}]/u);
      if (i < 0) return '';
      const rest = tok.slice(i);
      if (/^\p{N}/u.test(rest)) return rest.replace(/[^\p{L}\p{N}/.\-]+$/u, ''); // số: giữ cả cụm
      return baseLetterUpper(Array.from(rest)[0]);
    })
    .join('');
  return lead + out + trail;
};

// ===================== 2) Ký tự đặc biệt hay dùng =====================

/**
 * Quy tắc khoảng trắng khi chèn dấu câu (mỗi bên con trỏ):
 *  - 'none' : bỏ hết khoảng trắng (dấu cách/tab) sát dấu ở phía đó
 *  - 'one'  : cần có khoảng trắng — đã có sẵn thì GIỮ NGUYÊN, chưa có thì thêm 1 dấu cách
 *  - 'keep' : không đụng gì
 */
export type PunctGap = 'none' | 'one' | 'keep';

export interface QuickChar {
  label: string;
  insert: string;
  wrap?: [string, string];
  title: string;
  group: 'wrap' | 'punct';
  /** Có thì chèn theo quy tắc khoảng trắng; không có thì chèn nguyên văn */
  spacing?: { before: PunctGap; after: PunctGap };
}

/** Chèn `mark` vào [start,end) của `text` theo quy tắc khoảng trắng; trả về văn bản mới + vị trí con trỏ. */
export function insertPunct(text: string, start: number, end: number, mark: string, sp: { before: PunctGap; after: PunctGap }) {
  let left = text.slice(0, start);
  let right = text.slice(end);
  const isGap = (ch: string | undefined) => ch === ' ' || ch === '\t';
  if (sp.before === 'none') left = left.replace(/[ \t]+$/, '');
  if (sp.after === 'none') right = right.replace(/^[ \t]+/, '');
  let pre = '';
  let post = '';
  // 'one': không thêm dấu cách ở đầu/cuối dòng phía trước; còn phía sau thì thêm để gõ tiếp
  if (sp.before === 'one' && left.length > 0 && !isGap(left[left.length - 1]) && left[left.length - 1] !== '\n') pre = ' ';
  if (sp.after === 'one' && !isGap(right[0]) && right[0] !== '\n') post = ' ';
  // Sau dấu ":" thì viết hoa chữ cái đầu của chữ đứng ngay sau (nếu có).
  if (mark === ':') right = right.replace(/^([ \t]*)(\p{Ll})/u, (_m, sp: string, ch: string) => sp + ch.toLocaleUpperCase('vi-VN'));
  const head = left + pre + mark;
  // đã có sẵn khoảng trắng phía sau thì đặt con trỏ qua 1 dấu cách đó
  const skip = sp.after === 'one' && isGap(right[0]) ? 1 : 0;
  return { text: head + post + right, caret: head.length + post.length + skip };
}

export const QUICK_CHARS: QuickChar[] = [
  // ----- Cặp bọc (ngoặc, trích dẫn) -----
  { label: '“ ”', insert: '“”', wrap: ['“', '”'], title: 'Ngoặc kép kiểu Việt Nam (bọc đoạn đang chọn)', group: 'wrap' },
  { label: '( )', insert: '()', wrap: ['(', ')'], title: 'Ngoặc đơn (bọc đoạn đang chọn)', group: 'wrap' },
  // ----- Dấu câu / phân cách (chèn đúng 1 ký tự tại con trỏ) -----
  { label: ',', insert: ',', title: 'Chèn dấu phẩy: tự bỏ khoảng trắng phía trước, cách 1 dấu phía sau', group: 'punct', spacing: { before: 'none', after: 'one' } },
  { label: '.', insert: '.', title: 'Chèn dấu chấm: tự bỏ khoảng trắng phía trước (phía sau giữ nguyên, tiện gõ v.v, 1.2…)', group: 'punct', spacing: { before: 'none', after: 'keep' } },
  { label: ';', insert: ';', title: 'Chèn dấu chấm phẩy: tự bỏ khoảng trắng phía trước, cách 1 dấu phía sau', group: 'punct', spacing: { before: 'none', after: 'one' } },
  { label: ':', insert: ':', title: 'Chèn dấu hai chấm: tự bỏ khoảng trắng phía trước, cách 1 dấu phía sau', group: 'punct', spacing: { before: 'none', after: 'one' } },
  { label: '-', insert: '-', title: 'Chèn dấu gạch ngang: tự cách 1 dấu hai bên (đã có thì giữ nguyên)', group: 'punct', spacing: { before: 'one', after: 'one' } },
  { label: '/', insert: '/', title: 'Chèn dấu gạch chéo /: tự bỏ khoảng trắng cả hai bên, dính sát chữ/số', group: 'punct', spacing: { before: 'none', after: 'none' } },
];

// ===================== 3) DANH SÁCH HÀNH ĐỘNG =====================

export type QuickFixGroup = 'case' | 'format';

export interface QuickFixAction {
  id: string;
  label: string;
  title: string;
  apply: (selected: string) => string;
  group: QuickFixGroup;
}

export const QUICK_FIX_ACTIONS: QuickFixAction[] = [
  // --- Nhóm hoa/thường ---
  { id: 'upper', label: 'VIẾT HOA', title: 'VIẾT HOA TOÀN BỘ', apply: toUpperAll, group: 'case' },
  { id: 'lower', label: 'viết thường', title: 'viết thường toàn bộ', apply: toLowerAll, group: 'case' },
  { id: 'title', label: 'Viết Hoa Đầu Từ', title: 'Viết Hoa Đầu Mỗi Từ (tên người / địa danh)', apply: toTitleCaseEachWord, group: 'case' },
];

export const GROUP_LABELS: Record<QuickFixGroup, string> = {
  case: 'Hoa / thường',
  format: 'Định dạng',
};