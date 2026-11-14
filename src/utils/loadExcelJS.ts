import type ExcelJSType from 'exceljs';

/**
 * Nạp thư viện exceljs (khá nặng) chỉ khi thật sự cần nhập / xuất Excel,
 * để trang mở nhanh hơn. Kết quả được cache nên chỉ tải một lần.
 */
let cached: Promise<typeof ExcelJSType> | null = null;

export function loadExcelJS(): Promise<typeof ExcelJSType> {
  if (!cached) {
    cached = import('exceljs')
      .then((mod: any) => (mod.default ?? mod) as typeof ExcelJSType)
      .catch((err) => {
        cached = null; // cho phép thử lại nếu lỗi mạng
        throw err;
      });
  }
  return cached;
}
