import type ExcelJS from 'exceljs';
import { loadExcelJS } from './loadExcelJS';
import { DocumentItem, DossierInfo } from '../types';
import { splitTitleByVv, findSuffixCodeInTemplate } from './textFormatter';

export interface ImportOptions {
  /** Danh mục Loại VB hiện có — để tách "Công văn v/v" khỏi đầu trích yếu */
  templates?: string[];
  /** Danh mục ký hiệu — để khớp lại đúng mã ký hiệu theo Loại VB */
  suffixItems?: { code: string; templateRef: string }[];
}

/**
 * Đọc giá trị ô dạng chuỗi. Với ô thường (chuỗi/số/ngày) giữ NGUYÊN cách đọc cũ;
 * chỉ riêng ô dạng đối tượng (rich text, công thức, hyperlink) mới dùng `.text`
 * — trước đây các ô này bị đọc thành "[object Object]".
 */
function cellStr(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (!v) return '';
  // Đổi khoảng trắng không ngắt (\u00A0, hay gặp trong file Excel xuất từ Word) thành dấu cách thường
  // — nhìn y hệt nhưng nếu để nguyên thì mọi phép so khớp (Loại VB, ký hiệu, trang...) đều hụt.
  const raw = typeof v === 'object' && !(v instanceof Date) ? String(cell.text ?? '') : String(v);
  return raw.replace(/[\u00A0\u2007\u202F]/g, ' ').trim();
}

export async function importFromExcel(
  file: File,
  options: ImportOptions = {}
): Promise<{
  dossier: Partial<DossierInfo>;
  items: DocumentItem[];
  importedCount: number;
}> {
  const arrayBuffer = await file.arrayBuffer();
  const ExcelJSLib = await loadExcelJS();
  const workbook = new ExcelJSLib.Workbook();
  await workbook.xlsx.load(arrayBuffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new Error('File Excel không có sheet nào!');
  }

  const items: DocumentItem[] = [];
  const parsedDossier: Partial<DossierInfo> = {};

  // ============================================================
  // 1. Đọc thông tin hồ sơ ở 4 dòng đầu (chỉ đọc "Số hồ sơ" / "Năm"
  //    nếu có ghi sẵn trong file — KHÔNG tự đoán hay tự điền gì thêm)
  // ============================================================
  for (let r = 1; r <= 4; r++) {
    const row = worksheet.getRow(r);
    for (let c = 1; c <= 7; c++) {
      const cellText = String(row.getCell(c).text || row.getCell(c).value || '').trim();
      if (!cellText) continue;

      if (!parsedDossier.hoso) {
        const hsMatch = cellText.match(/Số(?:\s*,\s*ký\s*hiệu)?\s*hồ\s*sơ:\s*([^\n\r]+)/i);
        if (hsMatch && hsMatch[1]) {
          const cleanHs = hsMatch[1].replace(/^[.\s_]+|[.\s_]+$/g, '').trim();
          if (cleanHs) parsedDossier.hoso = cleanHs;
        }
      }

      if (!parsedDossier.year) {
        const yearMatch = cellText.match(/Năm:\s*([0-9]{4})/i);
        if (yearMatch && yearMatch[1]) {
          parsedDossier.year = yearMatch[1].trim();
        }
      }
    }
  }

  // ============================================================
  // 2. Tìm dòng bắt đầu dữ liệu (dòng ngay sau hàng đánh số cột "1, 2, 3...")
  // ============================================================
  let startRow = 5;
  for (let r = 1; r <= 10; r++) {
    const cellVal1 = cellStr(worksheet.getRow(r).getCell(1));
    const cellVal2 = cellStr(worksheet.getRow(r).getCell(2));
    if (cellVal1 === '1' && cellVal2 === '2') {
      startRow = r + 1;
      break;
    }
  }

  // ============================================================
  // 3. Đọc dữ liệu — LẤY NGUYÊN VĂN từng ô, không tự đoán/tự sửa/tự điền gì thêm.
  //    Cột 2 "Số, Ký hiệu văn bản" chỉ tách theo dấu "/" đúng như nó có
  //    (VD "12/QĐ-UBND" -> num_part="12", suffix_part="QĐ-UBND") để khớp cấu trúc
  //    dữ liệu của app; đây là tách cơ học, không đoán hay ghi đè giá trị nào cả.
  // ============================================================
  for (let r = startRow; r <= worksheet.rowCount; r++) {
    const row = worksheet.getRow(r);
    const col1 = cellStr(row.getCell(1));
    const col2 = cellStr(row.getCell(2));
    const col4 = cellStr(row.getCell(4));
    const col5 = cellStr(row.getCell(5));
    const col6 = cellStr(row.getCell(6));
    const col7 = cellStr(row.getCell(7));

    if (!col1 && !col2 && !col4) continue;

    // Số, Ký hiệu văn bản — tách nguyên văn theo dấu "/", không suy đoán gì thêm
    let numPart = col2;
    let suffixPart = '';
    if (col2.includes('/')) {
      const slashIdx = col2.indexOf('/');
      numPart = col2.substring(0, slashIdx).trim();
      suffixPart = col2.substring(slashIdx + 1).trim();
    }

    // Ngày tháng — chỉ đọc đúng giá trị ô (chuyển Date -> dd/mm/yyyy nếu Excel lưu
    // dưới dạng ngày thật; còn lại giữ nguyên chuỗi gốc, không tự suy đoán định dạng khác)
    let day = '';
    let month = '';
    let dateStr = '';
    let dateEnd = '';

    const cell3 = row.getCell(3);
    const rawVal3 = cell3.value;

    if (rawVal3 instanceof Date) {
      day = String(rawVal3.getDate()).padStart(2, '0');
      month = String(rawVal3.getMonth() + 1).padStart(2, '0');
      const year = String(rawVal3.getFullYear());
      dateStr = `${day}/${month}/${year}`;
    } else {
      const rawText3 = String(cell3.text || rawVal3 || '').trim();
      // Ô ngày có 2 dòng: dòng 1 = ngày bắt đầu, dòng 2 = ngày kết thúc
      const dl = rawText3.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      dateStr = dl[0] || '';
      if (dl.length > 1) dateEnd = dl[1];
      const dmyMatch = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (dmyMatch) {
        day = dmyMatch[1].padStart(2, '0');
        month = dmyMatch[2].padStart(2, '0');
      }
    }

    // Tờ số — chỉ tách nguyên văn theo dấu "-" nếu có, không tự thêm số 0 hay đoán gì khác
    let ps = col6;
    let pe = '';
    if (col6.includes('-')) {
      const pParts = col6.split('-');
      ps = pParts[0].trim();
      pe = (pParts[1] || '').trim();
    }

    // Cắt tại "v/v": phần trước so với danh mục Loại VB, phần sau là Trích yếu (không lặp chữ Loại VB).
    // Tiêu đề ghép lại (Loại VB + v/v + Trích yếu) vẫn Y HỆT cột gốc trong Excel.
    let tplPart = '';
    let fixPart = '';
    let namePart = col4;
    if (options.templates && options.templates.length > 0) {
      const sp = splitTitleByVv(col4, options.templates);
      if (sp) {
        tplPart = sp.tpl;
        fixPart = sp.fix;
        namePart = sp.rest;
        const code = findSuffixCodeInTemplate(suffixPart, sp.tpl, options.suffixItems || []);
        if (code) suffixPart = code;
      }
    }

    items.push({
      id: 'imp_' + Math.random().toString(36).slice(2, 11),
      stt: items.length + 1,
      num_part: numPart,
      suffix_part: suffixPart,
      day,
      month,
      date: dateStr,
      ...(dateEnd ? { date_end: dateEnd } : {}),
      tpl_part: tplPart,
      fix_part: fixPart,
      name_part: namePart,
      author: col5,
      p_s: ps,
      p_e: pe,
      note: col7,
    });
  }

  return {
    dossier: parsedDossier,
    items,
    importedCount: items.length,
  };
}
