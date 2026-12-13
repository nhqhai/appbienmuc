// ============================================================
// IN FILE EXCEL TRỰC TIẾP TỪ TRÌNH DUYỆT
// Đọc file .xlsx (vừa xuất hoặc chọn từ thư mục bất kỳ), dựng lại đúng bố cục
// (độ rộng cột, chiều cao dòng, cỡ chữ, viền, ô gộp, lặp tiêu đề, "Trang N")
// rồi mở hộp thoại in của trình duyệt — không cần mở Excel.
// ============================================================
import { loadExcelJS } from './loadExcelJS';
import { loadLastExportDir } from './dirHandleStore';

export interface PrintFile { name: string; buffer: ArrayBuffer }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const borderCss = (b: any, side: string): string => {
  if (!b || !b.style) return '';
  const w = b.style === 'thin' || b.style === 'hair' ? 1 : b.style === 'double' ? 3 : 2;
  const kind = b.style === 'dashed' || b.style === 'mediumDashed' ? 'dashed' : b.style === 'dotted' ? 'dotted' : b.style === 'double' ? 'double' : 'solid';
  return `border-${side}:${w}px ${kind} #000;`;
};

function argbToCss(argb?: string): string | null {
  if (!argb || argb.length < 6) return null;
  return '#' + argb.slice(-6);
}

/** Dựng HTML in cho 1 file Excel (sheet đầu tiên). */
export async function buildPrintHtml(file: PrintFile): Promise<string> {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(file.buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('File không có trang tính nào');

  const colCount = Math.max(ws.columnCount, 1);
  const rowCount = ws.rowCount;
  const colPx: number[] = [];
  for (let c = 1; c <= colCount; c++) {
    const w = ws.getColumn(c).width ?? 8.43;
    colPx.push(Math.round(w * 7 + 5));
  }
  const totalPx = colPx.reduce((a, b) => a + b, 0);

  // Ô gộp
  const merged = new Map<string, { rs: number; cs: number }>();
  const covered = new Set<string>();
  const mergeList: string[] = (ws.model as any).merges || [];
  for (const m of mergeList) {
    const mm = m.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
    if (!mm) continue;
    const colNum = (L: string) => L.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
    const c1 = colNum(mm[1]), r1 = +mm[2], c2 = colNum(mm[3]), r2 = +mm[4];
    merged.set(`${r1},${c1}`, { rs: r2 - r1 + 1, cs: c2 - c1 + 1 });
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) covered.add(`${r},${c}`);
  }

  // Dòng tiêu đề lặp lại ở mỗi trang (vd "3:4")
  let titleFrom = 0, titleTo = 0;
  const tm = String((ws.pageSetup as any).printTitlesRow || '').match(/^\$?(\d+):\$?(\d+)$/);
  if (tm) { titleFrom = +tm[1]; titleTo = +tm[2]; }

  const rowHtml = (r: number): string => {
    const row = ws.getRow(r);
    const h = row.height ?? 15;
    let tds = '';
    for (let c = 1; c <= colCount; c++) {
      const key = `${r},${c}`;
      if (covered.has(key)) continue;
      const cell = row.getCell(c);
      const mg = merged.get(key);
      const f: any = cell.font || {};
      const al: any = cell.alignment || {};
      const bd: any = cell.border || {};
      let text = '';
      try { text = cell.text ?? ''; } catch { text = String(cell.value ?? ''); }
      const wrap = !!al.wrapText;
      const fill: any = cell.fill;
      const bg = fill && fill.type === 'pattern' && fill.pattern === 'solid' ? argbToCss(fill.fgColor?.argb) : null;
      const color = argbToCss(f.color?.argb) || '#000';
      const st = [
        `font-family:'${f.name || 'Times New Roman'}','Times New Roman',serif`,
        `font-size:${f.size || 11}pt`,
        f.bold ? 'font-weight:700' : '',
        f.italic ? 'font-style:italic' : '',
        f.underline ? 'text-decoration:underline' : '',
        `color:${color}`,
        bg ? `background:${bg}` : '',
        `text-align:${al.horizontal === 'center' || al.horizontal === 'centerContinuous' ? 'center' : al.horizontal === 'right' ? 'right' : 'left'}`,
        `vertical-align:${al.vertical === 'top' ? 'top' : al.vertical === 'bottom' ? 'bottom' : 'middle'}`,
        `white-space:${wrap ? 'pre-wrap' : 'pre'}`,
        wrap ? 'word-wrap:break-word;overflow-wrap:anywhere' : 'overflow:hidden',
        borderCss(bd.top, 'top') + borderCss(bd.left, 'left') + borderCss(bd.bottom, 'bottom') + borderCss(bd.right, 'right'),
      ].filter(Boolean).join(';');
      tds += `<td${mg ? ` rowspan="${mg.rs}" colspan="${mg.cs}"` : ''} style="${st}">${esc(text)}</td>`;
    }
    return `<tr style="height:${h}pt">${tds}</tr>`;
  };

  // Dòng phía trên vùng "lặp lại" (tiêu đề lớn, dòng 1–2) chỉ in ở TRANG ĐẦU;
  // từ trang 2 chỉ lặp lại đúng các dòng tiêu đề cột (vd dòng 3:4) giống cài đặt in của Excel.
  let top = '';
  let head = '';
  let body = '';
  for (let r = 1; r <= rowCount; r++) {
    if (titleTo && r >= titleFrom && r <= titleTo) head += rowHtml(r);
    else if (titleTo && r < titleFrom) top += rowHtml(r);
    else body += rowHtml(r);
  }

  const mg: any = ws.pageSetup.margins || { left: 0.5, right: 0.35, top: 0.5, bottom: 0.5 };
  const landscape = ws.pageSetup.orientation === 'landscape';
  const pageWIn = landscape ? 11.69 : 8.27;
  const usablePx = (pageWIn - (mg.left ?? 0.5) - (mg.right ?? 0.35)) * 96;
  const fitWidth = ws.pageSetup.fitToPage !== false;
  const zoom = fitWidth ? Math.min(1, usablePx / totalPx) : 1;
  const centered = !!(ws.pageSetup as any).horizontalCentered;

  const footerRaw: string = (ws.headerFooter as any)?.oddFooter || '';
  const footerText = footerRaw
    ? footerRaw.replace(/&[LCR]/g, '').replace(/&P/g, '" counter(page) "').replace(/&N/g, '" counter(pages) "')
    : '';
  const footerCss = footerText ? `@bottom-center { content: "${footerText.replace(/\\/g, '\\\\')}"; font: 12pt 'Times New Roman',serif; }` : '';

  const colgroup = colPx.map((w) => `<col style="width:${w}px">`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(file.name)}</title>
<style>
@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: ${mg.top ?? 0.5}in ${mg.right ?? 0.35}in ${mg.bottom ?? 0.5}in ${mg.left ?? 0.5}in; ${footerCss} }
html,body{margin:0;padding:0;background:#fff}
.wrap{zoom:${zoom};${centered ? 'display:flex;justify-content:center' : ''}}
table{border-collapse:collapse;table-layout:fixed;width:${totalPx}px}
td{padding:0 3px;box-sizing:border-box}
thead{display:table-header-group}
tr{page-break-inside:avoid}
</style></head><body><div class="wrap"><div>${top ? `<table class="top"><colgroup>${colgroup}</colgroup><tbody>${top}</tbody></table>` : ''}<table><colgroup>${colgroup}</colgroup>${head ? `<thead>${head}</thead>` : ''}<tbody>${body}</tbody></table></div></div></body></html>`;
}

/** In 1 file: mở hộp thoại in của trình duyệt. Trả về khi hộp thoại đóng. */
export async function printOne(file: PrintFile): Promise<void> {
  const html = await buildPrintHtml(file);
  await new Promise<void>((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    iframe.srcdoc = html;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setTimeout(() => iframe.remove(), 500);
      resolve();
    };
    iframe.onload = () => {
      const w = iframe.contentWindow;
      if (!w) { finish(); return; }
      w.addEventListener('afterprint', finish);
      setTimeout(() => {
        try { w.focus(); w.print(); } catch { finish(); }
        // phòng khi trình duyệt không bắn afterprint
        setTimeout(finish, 15 * 60 * 1000);
      }, 250);
    };
    document.body.appendChild(iframe);
  });
}

/** In lần lượt nhiều file (mỗi file 1 hộp thoại in để số trang "Trang N" tính lại từ 1). */
export async function printMany(files: PrintFile[], onProgress?: (i: number, total: number, name: string) => void): Promise<void> {
  for (let i = 0; i < files.length; i++) {
    onProgress?.(i + 1, files.length, files[i].name);
    await printOne(files[i]);
  }
}

/** Chọn file .xlsx từ thư mục bất kỳ (mặc định mở đúng thư mục đã dùng để lưu) rồi đọc nội dung. */
export async function pickFilesToPrint(): Promise<PrintFile[]> {
  const w = window as any;
  const accept = { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] };
  if (typeof w.showOpenFilePicker === 'function') {
    // startIn ghi đè bộ nhớ `id` của trình duyệt → chỉ dùng ở lần đầu; các lần sau để trình duyệt tự mở lại thư mục gần nhất
    let start: any = undefined;
    let used = false;
    try { used = localStorage.getItem('smart_mucluc_picker_used_v1') === '1'; } catch { /* bỏ qua */ }
    if (!used) { try { start = (await loadLastExportDir()) || undefined; } catch { /* bỏ qua */ } }
    const opts: any = { multiple: true, id: 'bienmuc-excel-dir', types: [{ description: 'File Excel', accept }] };
    let handles: any[];
    try {
      handles = await w.showOpenFilePicker(start ? { ...opts, startIn: start } : opts);
    } catch (e: any) {
      if (e?.name === 'AbortError') return [];
      handles = await w.showOpenFilePicker(opts); // startIn không hợp lệ → mở bình thường
    }
    try { localStorage.setItem('smart_mucluc_picker_used_v1', '1'); } catch { /* bỏ qua */ }
    const out: PrintFile[] = [];
    for (const h of handles) {
      const f = await h.getFile();
      out.push({ name: f.name, buffer: await f.arrayBuffer() });
    }
    return out;
  }
  // Trình duyệt không có File System Access API → dùng hộp chọn file thường
  return new Promise<PrintFile[]>((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.xlsx';
    inp.multiple = true;
    inp.onchange = async () => {
      const arr: PrintFile[] = [];
      for (const f of Array.from(inp.files || [])) arr.push({ name: f.name, buffer: await f.arrayBuffer() });
      resolve(arr);
    };
    inp.click();
  });
}
