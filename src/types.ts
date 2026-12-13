export interface DocumentItem {
  id: string;
  stt: number;
  num_part: string;
  suffix_part: string;
  date: string;
  /** Ngày kết thúc (tuỳ chọn) khi hồ sơ trải dài từ ngày bắt đầu (date) đến ngày kết thúc. */
  date_end?: string;
  day?: string;
  month?: string;
  tpl_part: string;
  fix_part: string;
  name_part: string;
  author: string;
  p_s: string;
  p_e: string;
  note?: string;
  is_duplicate?: boolean;
  is_page_error?: boolean;
  /**
   * ✅ Snapshot nội dung `name_part` tại lần quét từ khoá→ký hiệu GẦN NHẤT
   *. Nếu `name_part` hiện tại trùng snapshot này thì
   * KHÔNG quét lại nữa (tránh ghi đè lựa chọn thủ công của người dùng).
   * Khi trích yếu đổi khác snapshot → được phép quét lại ở lần blur kế tiếp.
   */
  suffix_kw_scanned?: string;
}

export interface DossierInfo {
  hoso: string;
  year: string;
  author_default: string;
  /** Phòng ban (ô thứ 2 của Tác giả) — xuống dòng dưới tác giả trong cùng ô Excel */
  author_dept_default?: string;
  suffix_default: string;
  fix_default: string;
  save_path?: string;
  tpl_part?: string;
  /** true = đang chọn "Không có loại văn bản" ở khung nhập nhanh (tpl_part vẫn nhớ loại chọn gần nhất). */
  no_tpl?: boolean;
  /** Tên hồ sơ do người dùng đặt (tuỳ chọn) — ưu tiên hiển thị & đặt tên file khi xuất nếu có */
  docName?: string;
  /** Tên tệp Excel gốc đã import vào (nếu có) — chỉ để hiển thị chú thích, không phải đường dẫn đầy đủ */
  importedFileName?: string;
}

export interface SuffixItem {
  code: string;
  templateRef: string;
  /**
   * @deprecated Dữ liệu cũ của tính năng gắn từ khoá thủ công (đã được thay bằng bộ học ký hiệu).
   * Không còn dùng để so khớp; giữ lại để không mất dữ liệu — có thể nạp vào bộ học trong khung "Học ký hiệu".
   */
  keywords?: string[];
  /** @deprecated Xem `keywords`. Không còn tác dụng. */
  excludeKeywords?: string[];
}

export interface AppConfig {
  templates: string[];
  suffixItems: SuffixItem[];

  writeReplacements: Record<string, string>;
  speechReplacements: Record<string, string>;

  saved_names: string[];
  author_history: string[];
}

export interface ExportResult {
  success: boolean;
  fileName: string;
  savedVia: 'picker' | 'download' | 'cancelled';
  /** Nội dung file vừa xuất (để in ngay sau khi lưu) */
  buffer?: ArrayBuffer;
  errorMessage?: string;
  /** Kết quả lưu thêm vào các thư mục phụ (lưu song song) */
  extras?: { folder: string; fileName: string; ok: boolean; error?: string }[];
}

export interface DictionaryBundle {
  version: string;
  exportedAt: string;
  writeReplacements: Record<string, string>;
  speechReplacements: Record<string, string>;
  authorHistory: string[];
  savedNames: string[];
  /**
   * ✅ Key các từ MẶC ĐỊNH (source code) mà người dùng đã xoá — suy ra bằng cách so từ điển
   * với từ mặc định lúc xuất file. Dùng với script `scripts/remove-default-words.mjs` để xoá
   * thẳng các từ này trong `defaultConfig.ts`, và để GHI ĐÈ từ điển không kéo lại từ đã xoá.
   */
  deletedWriteKeys?: string[];
  deletedSpeechKeys?: string[];
}