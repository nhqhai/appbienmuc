/**
 * Lấy mẫu học (trích yếu → ký hiệu) từ nhiều file Excel mục lục.
 *
 * CHỈ ĐỌC: dùng lại importFromExcel (đọc file trong bộ nhớ qua File.arrayBuffer) — không ghi, không sửa,
 * không xoá bất kỳ file Excel nào. Mỗi file được xử lý riêng; một file lỗi không làm hỏng các file còn lại.
 */
import { AppConfig } from '../types';
import { importFromExcel } from './excelImporter';
import { LearnedSample, codeKey, normalizeName } from './suffixLearner';

export interface FileLearnReport {
  fileName: string;
  /** Số dòng văn bản đọc được trong file. */
  rows: number;
  /** Số mẫu lấy được cho Loại VB đã chọn. */
  samples: number;
  /** Số dòng bị bỏ qua vì không xác định được Loại VB (trích yếu không có dạng "<Loại VB> v/v ..."). */
  noTemplate?: number;
  /** Số dòng thuộc Loại VB khác (đã nạp sang loại đó nếu loại đó đang bật học). */
  otherRows?: number;
  error?: string;
}

export interface ExcelLearnResult {
  samples: LearnedSample[];
  /** Mẫu của các Loại VB khác lẫn trong file, gom theo tên loại. */
  others: Record<string, LearnedSample[]>;
  reports: FileLearnReport[];
  /** Ký hiệu (nguyên văn trong Excel, không trùng nhau) chưa có trong danh mục của Loại VB này. */
  missingCodes: string[];
  /** Loại VB lạ (chữ đứng trước "v/v" mà app không có trong danh sách Loại VB) và số dòng của từng tên. */
  unknownTemplates: Array<{ label: string; rows: number }>;
  /** Số dòng không có "v/v" nên không tách được Loại VB. */
  noVvRows: number;
}

/** Chữ đứng trước "v/v" trong tiêu đề, dùng làm tên Loại VB lạ để báo cho người dùng. */
const unknownLabelOf = (title: string): string | null => {
  const m = (title || '').match(/^(.*?)\s*\bv\s*\/\s*v\b/iu);
  const label = m?.[1]?.replace(/\s+/g, ' ').trim();
  return label ? label.slice(0, 40) : null;
};

/** Lấy năm 4 chữ số ở cuối chuỗi: "12/05/2017" → 2017, "2017" → 2017. */
const toYear = (text: string | undefined): number | undefined => {
  const match = /(\d{4})$/.exec((text ?? '').trim());
  return match ? Number(match[1]) : undefined;
};

/** Đọc các file Excel và trả về mẫu cho đúng Loại VB `template`. Năm lấy theo ngày của từng dòng, thiếu thì theo năm hồ sơ. */
export async function collectSamplesFromExcel(
  files: File[],
  template: string,
  config: Pick<AppConfig, 'templates' | 'suffixItems'>
): Promise<ExcelLearnResult> {
  const samples: LearnedSample[] = [];
  const others: Record<string, LearnedSample[]> = {};
  const reports: FileLearnReport[] = [];
  const known = new Set(config.suffixItems.filter((s) => s.templateRef === template).map((s) => codeKey(s.code)));
  const missing = new Map<string, string>();
  const unknown = new Map<string, number>();
  let noVvRows = 0;

  for (const file of files) {
    try {
      const { items, dossier } = await importFromExcel(file, {
        templates: config.templates,
        suffixItems: config.suffixItems,
      });
      const fileYear = toYear(dossier.year);
      let used = 0;
      let noTemplate = 0;
      let otherRows = 0;
      for (const item of items) {
        if (!item.tpl_part) {
          noTemplate += 1;
          const label = unknownLabelOf(item.name_part);
          if (label) unknown.set(label, (unknown.get(label) ?? 0) + 1);
          else noVvRows += 1;
          continue;
        }
        const name = normalizeName(item.name_part);
        const key = codeKey(item.suffix_part);
        if (!name || !key) continue;
        const year = toYear(item.date) ?? fileYear;
        if (item.tpl_part !== template) {
          (others[item.tpl_part] ??= []).push(year ? { n: name, k: key, y: year } : { n: name, k: key });
          otherRows += 1;
          continue;
        }
        samples.push(year ? { n: name, k: key, y: year } : { n: name, k: key });
        if (!known.has(key) && !missing.has(key)) missing.set(key, item.suffix_part.replace(/^\/+/, '').trim());
        used += 1;
      }
      reports.push({ fileName: file.name, rows: items.length, samples: used, noTemplate, otherRows });
    } catch (err) {
      reports.push({ fileName: file.name, rows: 0, samples: 0, error: err instanceof Error ? err.message : String(err) });
    }
  }
  const unknownTemplates = [...unknown].map(([label, rows]) => ({ label, rows })).sort((a, b) => b.rows - a.rows);
  return { samples, others, reports, missingCodes: [...missing.values()], unknownTemplates, noVvRows };
}
