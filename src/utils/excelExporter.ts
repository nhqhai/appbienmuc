import type ExcelJS from 'exceljs';
import { loadExcelJS } from './loadExcelJS';
import { saveAs } from 'file-saver';
import { DocumentItem, DossierInfo, ExportResult } from '../types';
import { formatCombinedTitle, formatFullDocCode, formatPageDisplay, protectPhraseBreaks } from './textFormatter';

export type { ExportResult };

/**
 * Kiểm tra xem trong thư mục (FileSystemDirectoryHandle) đã có file trùng tên chưa.
 * Chỉ áp dụng cho trường hợp đã "nhớ thư mục" (folderHandle) — vì showSaveFilePicker
 * của trình duyệt đã tự hỏi ghi đè rồi nên không cần kiểm tra lại.
 */
export async function fileExistsInDir(dirHandle: any, fileName: string): Promise<boolean> {
  if (!dirHandle || typeof dirHandle.getFileHandle !== 'function') return false;
  try {
    await dirHandle.getFileHandle(fileName, { create: false });
    return true;
  } catch (e: any) {
    // NotFoundError nghĩa là chưa có file -> không trùng
    return false;
  }
}

/**
 * Sinh tên file kế tiếp chưa tồn tại trong thư mục, dạng "ten (1).xlsx", "ten (2).xlsx", ...
 */
export async function getNextAvailableFileName(dirHandle: any, fileName: string): Promise<string> {
  if (!dirHandle || typeof dirHandle.getFileHandle !== 'function') return fileName;
  const dotIdx = fileName.lastIndexOf('.');
  const base = dotIdx > -1 ? fileName.slice(0, dotIdx) : fileName;
  const ext = dotIdx > -1 ? fileName.slice(dotIdx) : '';
  let candidate = fileName;
  let counter = 1;
  // Giới hạn 999 lần thử để tránh vòng lặp vô hạn trong trường hợp bất thường
  while (counter < 999 && (await fileExistsInDir(dirHandle, candidate))) {
    candidate = `${base} (${counter})${ext}`;
    counter++;
  }
  return candidate;
}

/** Ước lượng số dòng hiển thị của 1 ô khi wrap (dùng để giãn chiều cao dòng). */
function estimateLines(text: string, charsPerLine: number): number {
  if (!text) return 1;
  return String(text)
    .split(/\n/)
    .reduce((sum, part) => {
      const t = part.trim();
      if (!t) return sum + 1;
      // Đếm cả khoảng trắng; với tiếng Việt Times New Roman hơi rộng hơn ASCII
      return sum + Math.max(1, Math.ceil(t.length / Math.max(1, charsPerLine)));
    }, 0);
}

export async function exportToExcel(
  items: DocumentItem[],
  dossier: DossierInfo,
  customFileName?: string,
  dirHandle?: any
): Promise<ExportResult> {
  const ExcelJSLib = await loadExcelJS();
  const workbook = new ExcelJSLib.Workbook();
  workbook.creator = 'Mục Lục Hồ Sơ Lưu Trữ';
  workbook.lastModifiedBy = 'Mục Lục Hồ Sơ';
  workbook.created = new Date();
  workbook.modified = new Date();

  const worksheet = workbook.addWorksheet('Mục lục', {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1, // Luôn ép vừa khít 1 trang chiều ngang, không bao giờ bị cắt cột Ghi chú
      fitToHeight: 0,
      printTitlesRow: '3:4', // Lặp lại tiêu đề bảng khi in sang trang 2, 3...
      margins: {
        left: 0.5,
        right: 0.35,
        top: 0.5,
        bottom: 0.5,
        header: 0.2,
        footer: 0.2,
      },
      horizontalCentered: true,
    },
    headerFooter: {
      oddFooter: 'Trang &P',
    },
    views: [{ showGridLines: true }],
  });

  // Font tiêu đề chính & thông tin hồ sơ
  const fontMainTitle: Partial<ExcelJS.Font> = {
    name: 'Times New Roman',
    size: 14,
    bold: true,
    color: { argb: 'FF000000' },
  };

  const fontSubtitle: Partial<ExcelJS.Font> = {
    name: 'Times New Roman',
    size: 12.5,
    bold: true,
    color: { argb: 'FF000000' },
  };

  // Font tiêu đề bảng & các cột (chuẩn mẫu Hình 6)
  const fontHeader: Partial<ExcelJS.Font> = {
    name: 'Times New Roman',
    size: 12,
    bold: true,
    color: { argb: 'FF000000' },
  };

  const fontColNum: Partial<ExcelJS.Font> = {
    name: 'Times New Roman',
    size: 11,
    bold: true,
    color: { argb: 'FF000000' },
  };

  const fontData: Partial<ExcelJS.Font> = {
    name: 'Times New Roman',
    size: 12,
    bold: false,
    color: { argb: 'FF000000' },
  };

  // Khung viền đen rõ nét 4 cạnh chuẩn in ấn
  const solidBlackBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF000000' } },
    left: { style: 'thin', color: { argb: 'FF000000' } },
    bottom: { style: 'thin', color: { argb: 'FF000000' } },
    right: { style: 'thin', color: { argb: 'FF000000' } },
  };

  const alignCenter: Partial<ExcelJS.Alignment> = {
    horizontal: 'center',
    vertical: 'middle',
    wrapText: true,
  };

  // Cột không được xuống dòng giữa nội dung (STT, ngày, tờ số)
  const alignCenterNoWrap: Partial<ExcelJS.Alignment> = {
    horizontal: 'center',
    vertical: 'middle',
    wrapText: false,
  };

  const alignLeft: Partial<ExcelJS.Alignment> = {
    horizontal: 'left',
    vertical: 'middle',
    wrapText: true,
  };

  // 1. DÒNG 1: TIÊU ĐỀ CHÍNH (Hình 6)
  worksheet.mergeCells('A1:G1');
  const titleCell = worksheet.getCell('A1');
  titleCell.value = 'MỤC LỤC VĂN BẢN, TÀI LIỆU';
  titleCell.font = fontMainTitle;
  titleCell.alignment = alignCenter;
  worksheet.getRow(1).height = 26;

  // 2. DÒNG 2: SỐ KÝ HIỆU HỒ SƠ & NĂM (Hình 6)
  worksheet.mergeCells('A2:G2');
  const subtitleCell = worksheet.getCell('A2');
  const hsText = dossier.hoso ? `Số, ký hiệu hồ sơ: ${dossier.hoso}` : 'Số, ký hiệu hồ sơ: ..........';
  const yearText = dossier.year ? `Năm: ${dossier.year}` : 'Năm: ..........';
  subtitleCell.value = `${hsText}\n${yearText}`;
  subtitleCell.font = fontSubtitle;
  subtitleCell.alignment = alignCenter;
  worksheet.getRow(2).height = 38;

  // 3. DÒNG 3: TIÊU ĐỀ CÁC CỘT (Hình 6)
  const headers = [
    'STT',
    'Số, Ký hiệu\nvăn bản',
    'Ngày tháng\nnăm văn bản',
    'Tên loại và trích yếu nội dung văn bản',
    'Tác giả\nvăn bản',
    'Tờ\nsố',
    'Ghi\nchú',
  ];

  const headerRow = worksheet.getRow(3);
  headers.forEach((h, idx) => {
    const colIndex = idx + 1;
    const cell = headerRow.getCell(colIndex);
    cell.value = h;
    cell.font = fontHeader;
    cell.alignment = alignCenter;
    cell.border = solidBlackBorder;
  });
  headerRow.height = 46;

  // 4. DÒNG 4: ĐÁNH SỐ THỨ TỰ CỘT (1, 2, 3, 4, 5, 6, 7)
  const colNumRow = worksheet.getRow(4);
  for (let i = 1; i <= 7; i++) {
    const cell = colNumRow.getCell(i);
    cell.value = i;
    cell.font = fontColNum;
    cell.alignment = alignCenter;
    cell.border = solidBlackBorder;
  }
  colNumRow.height = 20;

  // 5. DÒNG DỮ LIỆU (Từ dòng 5 trở đi - Chuẩn mẫu Hình 6)
  items.forEach((item, index) => {
    const rowNumber = index + 5;
    const row = worksheet.getRow(rowNumber);

    const fullCode = formatFullDocCode(item.num_part, item.suffix_part);
    const contentText = protectPhraseBreaks(
      formatCombinedTitle(item.tpl_part, item.fix_part, item.name_part)
    );
    const pageText = formatPageDisplay(item.p_s, item.p_e);
    // Ngày: bỏ khoảng trắng thừa, giữ liền 02/02/2016
    const dateText = (item.date || '').replace(/\s+/g, '');

    // Col 1: STT — không wrap (đủ chỗ tới ~1000+)
    const c1 = row.getCell(1);
    c1.value = index + 1;
    c1.font = fontData;
    c1.alignment = alignCenterNoWrap;
    c1.border = solidBlackBorder;

    // Col 2: Số, Ký hiệu văn bản
    const c2 = row.getCell(2);
    c2.value = fullCode;
    c2.font = fontData;
    c2.alignment = alignCenter;
    c2.border = solidBlackBorder;

    // Col 3: Ngày tháng năm — không wrap, luôn 1 hàng
    const c3 = row.getCell(3);
    c3.value = dateText;
    c3.font = fontData;
    c3.alignment = alignCenterNoWrap;
    c3.border = solidBlackBorder;

    // Col 4: Tên loại và trích yếu (có NBSP giữ cặp từ)
    const c4 = row.getCell(4);
    c4.value = contentText;
    c4.font = fontData;
    c4.alignment = alignLeft;
    c4.border = solidBlackBorder;

    // Col 5: Tác giả — giữ nguyên chữ hoa/thường người dùng nhập
    const authorText = (item.author || '').trim();
    const c5 = row.getCell(5);
    c5.value = authorText;
    c5.font = fontData;
    c5.alignment = alignCenter;
    c5.border = solidBlackBorder;

    // Col 6: Tờ số — không wrap; "04 - 06" dùng NBSP
    const c6 = row.getCell(6);
    c6.value = pageText;
    c6.font = fontData;
    c6.alignment = alignCenterNoWrap;
    c6.border = solidBlackBorder;

    // Col 7: Ghi chú (cột hẹp)
    const c7 = row.getCell(7);
    c7.value = item.note || '';
    c7.font = fontData;
    c7.alignment = alignCenter;
    c7.border = solidBlackBorder;

    // Giãn CHIỀU CAO dòng theo nội dung (ưu tiên giãn xuống, không nới cột — giữ khổ A4)
    // Ước lượng chặt hơn cho cột hẹp (Tác giả width ~13 ≈ 8–9 ký tự in Times 12 khi wrap)
    const contentLines = estimateLines(contentText, 32);
    const authorLines = estimateLines(authorText, 8); // cột hẹp → ước lượng thấp hơn để đủ chỗ
    const codeLines = estimateLines(fullCode, 10);
    const lines = Math.max(contentLines, authorLines, codeLines, 1);
    // Excel row height đơn vị ≈ point; 15–16pt/dòng Times 12 + padding
    row.height = Math.max(30, lines * 16 + 12);
  });

  // Độ rộng cột theo mẫu in A4 (Hình 6 / bản in người dùng)
  // Tờ số rộng hơn để "04 - 06" một hàng; Ghi chú ép hẹp
  worksheet.getColumn(1).width = 5.0;   // STT (đủ tới 1000+)
  worksheet.getColumn(2).width = 12.5;  // Số, Ký hiệu
  worksheet.getColumn(3).width = 12.0;  // Ngày tháng năm (liền 1 hàng)
  worksheet.getColumn(4).width = 36.0;  // Trích yếu
  worksheet.getColumn(5).width = 14.0;  // Tác giả
  worksheet.getColumn(6).width = 9.5;   // Tờ số (04 - 06 cùng hàng)
  worksheet.getColumn(7).width = 5.0;   // Ghi chú (ép hẹp)

  // Tên file xuất mặc định
  const safeHs = dossier.hoso ? dossier.hoso.replace(/[^a-zA-Z0-9_-]/g, '_') : 'Chua_dat_ten';
  const safeYear = dossier.year ? `_${dossier.year}` : '';
  const finalFileName = customFileName?.trim()
    ? (customFileName.endsWith('.xlsx') ? customFileName : `${customFileName}.xlsx`)
    : `Muc_luc_${safeHs}${safeYear}.xlsx`;

  // Tạo buffer
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  // 1. Nếu người dùng đã chọn file hoặc thư mục lưu trữ trước đó qua nút Chọn nơi lưu
  if (dirHandle) {
    // Trường hợp dirHandle là FileSystemFileHandle (trực tiếp từ showSaveFilePicker)
    if (typeof dirHandle.createWritable === 'function') {
      try {
        const writable = await dirHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        return {
          success: true,
          fileName: dirHandle.name || finalFileName,
          savedVia: 'picker',
        };
      } catch (err: any) {
        console.warn('Lỗi ghi file trực tiếp:', err);
      }
    }
    // Trường hợp dirHandle là FileSystemDirectoryHandle (từ showDirectoryPicker)
    else if (typeof dirHandle.getFileHandle === 'function') {
      try {
        const fileHandle = await dirHandle.getFileHandle(finalFileName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        return {
          success: true,
          fileName: finalFileName,
          savedVia: 'picker',
        };
      } catch (err: any) {
        console.warn('Không thể ghi trực tiếp vào thư mục đã chọn, chuyển sang tải về:', err);
      }
    }
  }

  // 2. Định dạng Cổ điển (Classic): Tải và lưu tệp trực tiếp qua saveAs (không mở popup hỏi folder khi bấm Xuất)
  saveAs(blob, finalFileName);
  return {
    success: true,
    fileName: finalFileName,
    savedVia: 'download',
  };
}