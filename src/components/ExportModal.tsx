import React, { useState, useEffect, useRef } from 'react';
import { X, FileSpreadsheet, Download, CheckCircle2, FolderOpen, RefreshCw, PlusCircle, Sparkles, Printer } from 'lucide-react';
import { printOne } from '../utils/printSheet';
import { DocumentItem, DossierInfo, ExportResult } from '../types';
import { loadLastExportDir, saveLastExportDir, loadSecondExportDir, saveSecondExportDir, clearSecondExportDir } from '../utils/dirHandleStore';
import { fileExistsInDir, getNextAvailableFileName } from '../utils/excelExporter';

type DuplicateAction = 'overwrite' | 'rename' | 'edit' | 'cancel';

interface ExportModalProps {
  items: DocumentItem[];
  dossier: DossierInfo;
  isOpen: boolean;
  onClose: () => void;
  onConfirmExport: (filename: string, fileOrDirHandle?: any, extraTargets?: { handle: any; fileName: string }[]) => Promise<ExportResult>;
  /**
   * ✅ Sau khi lưu thành công: chuyển sang hồ sơ kế (logic giống nút "Hồ sơ tiếp theo").
   * Gọi thẳng, KHÔNG hiện lại hộp thoại xác nhận vì file đã được lưu xong.
   */
  onNextDossier: () => void;
  /**
   * ✅ Sau khi lưu thành công: làm mới hoàn toàn (logic giống nút "Làm mới").
   * Gọi thẳng, KHÔNG hiện lại hộp thoại xác nhận vì file đã được lưu xong.
   */
  onReset: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  items,
  dossier,
  isOpen,
  onClose,
  onConfirmExport,
  onNextDossier,
  onReset,
}) => {
  const [fileName, setFileName] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<string | null>(null);
  // ✅ Sau khi lưu thành công: hiện 3 lựa chọn thay vì tự đóng ngay
  const [showAfterSaveOptions, setShowAfterSaveOptions] = useState(false);
  // In ngay sau khi lưu (nhớ lựa chọn giữa các lần mở)
  const [printAfterSave, setPrintAfterSave] = useState<boolean>(() => {
    try { return localStorage.getItem('smart_mucluc_print_after_save') === '1'; } catch { return false; }
  });
  const lastSavedRef = useRef<{ name: string; buffer: ArrayBuffer } | null>(null);
  const [printing, setPrinting] = useState(false);
  const doPrint = async (file: { name: string; buffer: ArrayBuffer }) => {
    setPrinting(true);
    try { await printOne(file); }
    catch (e: any) { setErrorMessage('Không in được: ' + (e?.message || String(e))); }
    finally { setPrinting(false); }
  };

  // ✅ Báo trùng file: khi file đã tồn tại trong thư mục đã nhớ, dừng lại hỏi người dùng
  const [duplicateConflict, setDuplicateConflict] = useState<{ fileName: string; where?: string } | null>(null);
  const duplicateResolveRef = React.useRef<((action: DuplicateAction) => void) | null>(null);

  const resolveDuplicate = (action: DuplicateAction) => {
    setDuplicateConflict(null);
    duplicateResolveRef.current?.(action);
    duplicateResolveRef.current = null;
  };

  // ✅ Thư mục lưu Excel được nhớ từ lần xuất trước (không cần chọn lại mỗi lần)
  const [folderHandle, setFolderHandle] = useState<any>(null);
  const [folderName, setFolderName] = useState('');
  const [folderNeedsPermission, setFolderNeedsPermission] = useState(false);
  const supportsFolderPicker =
    typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  // ✅ Nơi lưu THỨ 2: lưu song song 1 bản sao vào thư mục/ổ khác trong cùng 1 lần bấm xuất
  const [folder2Handle, setFolder2Handle] = useState<any>(null);
  const [folder2Name, setFolder2Name] = useState('');
  const [folder2NeedsPermission, setFolder2NeedsPermission] = useState(false);
  const [useFolder2, setUseFolder2] = useState<boolean>(() => {
    try { return localStorage.getItem('smart_mucluc_export_second_v1') === '1'; } catch { return false; }
  });
  const setUseFolder2Persist = (v: boolean) => {
    setUseFolder2(v);
    try { localStorage.setItem('smart_mucluc_export_second_v1', v ? '1' : '0'); } catch { /* ignore */ }
  };

  useEffect(() => {
    if (!isOpen) return;
    // ✅ Nếu đã đặt "Tên hồ sơ" thì ưu tiên điền sẵn tên đó (vẫn có thể sửa lại tuỳ ý).
    //    Nếu chưa đặt thì để trống như trước — bắt buộc người dùng tự nhập tên file.
    setFileName(dossier.docName?.trim() || '');
    setErrorMessage(null);
    setSuccessInfo(null);
    setShowAfterSaveOptions(false);

    if (!supportsFolderPicker) return;
    (async () => {
      const h2 = await loadSecondExportDir();
      if (h2) {
        setFolder2Handle(h2);
        setFolder2Name(h2.name || '');
        try {
          const perm2 = await h2.queryPermission({ mode: 'readwrite' });
          setFolder2NeedsPermission(perm2 !== 'granted');
        } catch {
          setFolder2NeedsPermission(true);
        }
      } else {
        setFolder2Handle(null);
        setFolder2Name('');
      }
    })();
    (async () => {
      const handle = await loadLastExportDir();
      if (!handle) {
        setFolderHandle(null);
        setFolderName('');
        return;
      }
      setFolderHandle(handle);
      setFolderName(handle.name || '');
      try {
        const perm = await handle.queryPermission({ mode: 'readwrite' });
        setFolderNeedsPermission(perm !== 'granted');
      } catch {
        setFolderNeedsPermission(true);
      }
    })();
  }, [isOpen, dossier.docName]);

  const pickFolder = async () => {
    if (!supportsFolderPicker) return;
    try {
      const handle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
      setFolderHandle(handle);
      setFolderName(handle.name || '');
      setFolderNeedsPermission(false);
      await saveLastExportDir(handle);
    } catch (e: any) {
      if (e?.name !== 'AbortError') console.warn('showDirectoryPicker error:', e);
    }
  };

  const pickFolder2 = async () => {
    if (!supportsFolderPicker) return;
    try {
      const handle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
      setFolder2Handle(handle);
      setFolder2Name(handle.name || '');
      setFolder2NeedsPermission(false);
      setUseFolder2Persist(true);
      await saveSecondExportDir(handle);
    } catch (e: any) {
      if (e?.name !== 'AbortError') console.warn('showDirectoryPicker (thư mục 2) error:', e);
    }
  };

  const removeFolder2 = async () => {
    setFolder2Handle(null);
    setFolder2Name('');
    setUseFolder2Persist(false);
    await clearSecondExportDir();
  };

  const confirmFolder2Permission = async () => {
    if (!folder2Handle) return;
    try {
      const perm = await folder2Handle.requestPermission({ mode: 'readwrite' });
      if (perm === 'granted') setFolder2NeedsPermission(false);
    } catch (e) {
      console.warn('Không xác nhận được quyền thư mục 2:', e);
    }
  };

  const confirmFolderPermission = async () => {
    if (!folderHandle) return;
    try {
      const perm = await folderHandle.requestPermission({ mode: 'readwrite' });
      if (perm === 'granted') setFolderNeedsPermission(false);
    } catch (e) {
      console.warn('Không xác nhận được quyền truy cập thư mục:', e);
    }
  };

  if (!isOpen) return null;

  const cleanFileName = (raw: string): string => {
    let name = raw.trim();
    if (!name) return '';
    // Lấy phần tên file cuối cùng nếu người dùng có gõ đường dẫn
    const parts = name.split(/[\\/]/);
    name = parts[parts.length - 1] || '';
    if (!name) return '';
    return name.endsWith('.xlsx') ? name : `${name}.xlsx`;
  };

  const handleExport = async () => {
    const trimmed = fileName.trim();
    if (!trimmed) {
      setErrorMessage('⚠️ Vui lòng nhập tên file trước khi lưu (không được để trống)!');
      return;
    }

    try {
      setErrorMessage(null);
      setIsExporting(true);

      // ✅ Nơi lưu thứ 2: đảm bảo còn quyền ghi (xin lại ngay khi bấm Xuất) trước khi lưu bất cứ thứ gì
      if (useFolder2 && folder2Handle) {
        let perm2 = 'denied';
        try {
          perm2 = await folder2Handle.queryPermission({ mode: 'readwrite' });
          if (perm2 !== 'granted') perm2 = await folder2Handle.requestPermission({ mode: 'readwrite' });
        } catch { /* ignore */ }
        if (perm2 !== 'granted') {
          setIsExporting(false);
          setFolder2NeedsPermission(true);
          setErrorMessage(`⚠️ Chưa có quyền ghi vào nơi lưu thứ 2 "${folder2Name}". Hãy xác nhận quyền, hoặc bỏ tick / bấm "Bỏ" nơi thứ 2 rồi xuất lại.`);
          return;
        }
        setFolder2NeedsPermission(false);
        try {
          if (folderHandle && (await folder2Handle.isSameEntry(folderHandle))) {
            setIsExporting(false);
            setErrorMessage('⚠️ Nơi lưu thứ 2 đang trùng với nơi lưu chính. Hãy chọn một thư mục khác (ổ khác).');
            return;
          }
        } catch { /* ignore */ }
      }

      let finalName = cleanFileName(trimmed);
      if (!finalName) {
        setErrorMessage('⚠️ Tên file không hợp lệ, vui lòng nhập lại tên file!');
        setIsExporting(false);
        return;
      }
      let targetHandle: any = null;

      // ✅ Nếu đã có thư mục được nhớ từ lần trước & còn quyền ghi -> tạo file thẳng trong đó,
      // KHÔNG cần hiện lại hộp thoại chọn nơi lưu của Windows nữa.
      if (folderHandle && !folderNeedsPermission) {
        // ⚠️ Báo trùng file: getFileHandle({create:true}) sẽ ghi đè âm thầm nếu đã có file
        // trùng tên, nên cần tự kiểm tra trước và hỏi người dùng muốn làm gì.
        const isDuplicate = await fileExistsInDir(folderHandle, finalName);
        if (isDuplicate) {
          const action = await new Promise<DuplicateAction>((resolve) => {
            duplicateResolveRef.current = resolve;
            setDuplicateConflict({ fileName: finalName });
          });

          if (action === 'cancel') {
            setIsExporting(false);
            return;
          }
          if (action === 'edit') {
            // Người dùng muốn tự sửa tên -> quay lại form, không xuất nữa
            setIsExporting(false);
            return;
          }
          if (action === 'rename') {
            finalName = await getNextAvailableFileName(folderHandle, finalName);
          }
          // action === 'overwrite' -> giữ nguyên finalName, ghi đè bên dưới
        }

        try {
          targetHandle = await folderHandle.getFileHandle(finalName, { create: true });
        } catch (e) {
          console.warn('Không tạo được file trong thư mục đã nhớ, chuyển sang hộp thoại chọn nơi lưu:', e);
          targetHandle = null;
        }
      }

      // Khi CHƯA có thư mục nhớ sẵn (lần xuất đầu tiên) -> vẫn mở cửa sổ Windows để chọn nơi lưu như cũ
      if (!targetHandle && typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
        try {
          // `id` giúp trình duyệt tự nhớ thư mục lưu GẦN NHẤT; startIn ưu tiên thư mục đã chọn/nhớ trước đó
          const saveOpts: any = {
            id: 'bienmuc-excel-dir',
            suggestedName: finalName,
            types: [
              {
                description: 'Tài liệu Excel (*.xlsx)',
                accept: {
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
                },
              },
            ],
          };
          let pickerUsed = false;
          try { pickerUsed = localStorage.getItem('smart_mucluc_picker_used_v1') === '1'; } catch { /* ignore */ }
          if (folderHandle && !pickerUsed) saveOpts.startIn = folderHandle;
          try {
            targetHandle = await (window as any).showSaveFilePicker(saveOpts);
          } catch (e1: any) {
            if (e1?.name === 'AbortError') throw e1;
            delete saveOpts.startIn; // startIn không hợp lệ → thử lại không có
            targetHandle = await (window as any).showSaveFilePicker(saveOpts);
          }
          try { localStorage.setItem('smart_mucluc_picker_used_v1', '1'); } catch { /* ignore */ }
        } catch (pickerErr: any) {
          // Người dùng bấm "Cancel" ở hộp thoại chọn lưu của Windows
          if (pickerErr?.name === 'AbortError') {
            setIsExporting(false);
            return;
          }
          console.warn('showSaveFilePicker error, falling back to download:', pickerErr);
        }
      }

      // ✅ Nơi lưu thứ 2 (bản sao): kiểm tra trùng tên ở đó TRƯỚC khi lưu gì cả
      let extraTargets: { handle: any; fileName: string }[] | undefined;
      if (useFolder2 && folder2Handle) {
        let name2 = finalName;
        if (await fileExistsInDir(folder2Handle, name2)) {
          const action2 = await new Promise<DuplicateAction>((resolve) => {
            duplicateResolveRef.current = resolve;
            setDuplicateConflict({ fileName: name2, where: folder2Name || 'nơi lưu thứ 2' });
          });
          if (action2 === 'cancel' || action2 === 'edit') {
            setIsExporting(false);
            return;
          }
          if (action2 === 'rename') name2 = await getNextAvailableFileName(folder2Handle, name2);
        }
        extraTargets = [{ handle: folder2Handle, fileName: name2 }];
      }

      const res = await onConfirmExport(finalName, targetHandle, extraTargets);

      setIsExporting(false);
      if (res && res.success) {
        const ex = res.extras || [];
        setSuccessInfo(
          `Đã lưu thành công: ${res.fileName}` +
            ex.filter((x) => x.ok).map((x) => `\n+ Bản sao: ${x.folder}/${x.fileName}`).join('') +
            ex.filter((x) => !x.ok).map((x) => `\n⚠ Không lưu được bản sao vào ${x.folder}: ${x.error}`).join('')
        );
        // ✅ Không tự đóng ngay — hiện 3 lựa chọn để người dùng quyết định bước tiếp theo
        setShowAfterSaveOptions(true);
        if (res.buffer) {
          lastSavedRef.current = { name: res.fileName, buffer: res.buffer };
          if (printAfterSave) void doPrint(lastSavedRef.current);
        }
      }
    } catch (err: any) {
      setIsExporting(false);
      if (err?.name !== 'AbortError') {
        setErrorMessage('Có lỗi khi xuất file Excel: ' + (err?.message || String(err)));
      }
    }
  };

  // ✅ Sau khi lưu: "Giữ nguyên" chỉ đóng hộp thoại, giữ nguyên tiến trình hiện tại
  const handleKeepAsIs = () => {
    onClose();
  };

  // ✅ Sau khi lưu: "Hồ sơ kế" — dùng lại đúng chức năng "Hồ sơ tiếp theo" cũ
  const handleGoNextDossier = () => {
    onNextDossier();
    onClose();
  };

  // ✅ Sau khi lưu: "Làm mới" — dùng lại đúng chức năng nút "Làm mới" cũ
  const handleGoReset = () => {
    onReset();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-chrome-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200">
        {/* Header: Xuất file Excel */}
        <div className="p-4 bg-chrome-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-600/30 border border-emerald-500/40 flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">Xuất file Excel</h3>
            </div>
          </div>
          {!showAfterSaveOptions && (
            <button
              onClick={onClose}
              className="p-1 rounded-lg text-chrome-400 hover:text-white hover:bg-chrome-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Thông tin vắn tắt hồ sơ */}
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500">Số hồ sơ:</span>
              <span className="font-bold text-slate-800">{dossier.hoso || 'Chưa đặt'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Năm hồ sơ:</span>
              <span className="font-bold text-slate-800">{dossier.year || 'Chưa đặt'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Tổng số văn bản:</span>
              <span className="font-bold text-emerald-700">{items.length} văn bản</span>
            </div>
            {dossier.docName?.trim() && (
              <div className="flex justify-between">
                <span className="text-slate-500">Tên hồ sơ đã đặt:</span>
                <span className="font-bold text-indigo-700">{dossier.docName.trim()}</span>
              </div>
            )}
          </div>

          {/* Ô Tên file Excel */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Tên file Excel:
            </label>
            <div className="relative">
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleExport()}
                placeholder="Nhập tên file..."
                className="w-full px-3.5 py-2.5 text-sm font-semibold bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-slate-800 tracking-wide"
                autoFocus
              />
            </div>
          </div>

          {/* Nơi lưu file */}
          {supportsFolderPicker && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Nơi lưu file:
              </label>
              {folderName ? (
                <div className="flex items-center gap-2 px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg">
                  <FolderOpen className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="flex-1 text-sm font-semibold text-slate-700 truncate" title={folderName}>
                    {folderName}
                  </span>
                  <button
                    type="button"
                    onClick={pickFolder}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 shrink-0 cursor-pointer"
                  >
                    Đổi
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={pickFolder}
                  className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-slate-600 bg-slate-50 border border-dashed border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  Chọn thư mục lưu (chỉ cần chọn 1 lần)
                </button>
              )}
              {folderName && folderNeedsPermission && (
                <button
                  type="button"
                  onClick={confirmFolderPermission}
                  className="mt-1.5 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Trình duyệt cần xác nhận lại quyền truy cập thư mục này — bấm để xác nhận
                </button>
              )}
              {!folderName && (
                <p className="mt-1 text-[11px] text-slate-400">
                  Nếu không chọn, mỗi lần xuất sẽ hiện hộp thoại chọn nơi lưu như bình thường.
                </p>
              )}
            </div>
          )}

          {/* Nơi lưu thứ 2 — lưu song song */}
          {supportsFolderPicker && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Lưu thêm 1 bản sao vào nơi thứ 2 <span className="font-normal text-slate-400">(vd ổ khác)</span>:
              </label>
              {folder2Name ? (
                <div className="flex items-center gap-2 px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg">
                  <input
                    type="checkbox"
                    checked={useFolder2}
                    onChange={(e) => setUseFolder2Persist(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                    title="Bật/tắt lưu bản sao vào nơi này"
                  />
                  <FolderOpen className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className={`flex-1 text-sm font-semibold truncate ${useFolder2 ? 'text-slate-700' : 'text-slate-400 line-through'}`} title={folder2Name}>
                    {folder2Name}
                  </span>
                  <button type="button" onClick={pickFolder2} className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 shrink-0 cursor-pointer">Đổi</button>
                  <button type="button" onClick={removeFolder2} className="text-xs font-semibold text-rose-600 hover:text-rose-700 shrink-0 cursor-pointer">Bỏ</button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={pickFolder2}
                  className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-slate-600 bg-slate-50 border border-dashed border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  Thêm nơi lưu thứ 2 (lưu song song)
                </button>
              )}
              {folder2Name && useFolder2 && folder2NeedsPermission && (
                <button
                  type="button"
                  onClick={confirmFolder2Permission}
                  className="mt-1.5 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Trình duyệt cần xác nhận lại quyền với nơi lưu thứ 2 — bấm để xác nhận
                </button>
              )}
            </div>
          )}

          {duplicateConflict && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
              <p className="text-xs font-bold text-amber-800">
                ⚠️ File "{duplicateConflict.fileName}" đã tồn tại trong {duplicateConflict.where ? `"${duplicateConflict.where}" (nơi lưu thứ 2)` : 'thư mục lưu'}. Bạn muốn:
              </p>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => resolveDuplicate('overwrite')}
                  className="w-full px-3.5 py-2 text-xs font-semibold text-rose-700 bg-white border border-rose-300 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  Ghi đè file cũ
                </button>
                <button
                  type="button"
                  onClick={() => resolveDuplicate('rename')}
                  className="w-full px-3.5 py-2 text-xs font-semibold text-sky-700 bg-white border border-sky-300 rounded-lg hover:bg-sky-50 transition-colors cursor-pointer"
                >
                  Tự động đổi tên (thêm "(1)"...) và lưu
                </button>
                <button
                  type="button"
                  onClick={() => resolveDuplicate('edit')}
                  className="w-full px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Để tôi tự sửa tên file
                </button>
                <button
                  type="button"
                  onClick={() => resolveDuplicate('cancel')}
                  className="w-full px-3.5 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  Hủy, không lưu
                </button>
              </div>
            </div>
          )}

          {!showAfterSaveOptions && (
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={printAfterSave}
                onChange={(e) => {
                  setPrintAfterSave(e.target.checked);
                  try { localStorage.setItem('smart_mucluc_print_after_save', e.target.checked ? '1' : '0'); } catch { /* ignore */ }
                }}
                className="h-4 w-4 accent-emerald-600"
              />
              <Printer className="h-4 w-4 text-slate-500" />
              <span>Lưu xong hiện bảng in luôn</span>
            </label>
          )}

          {successInfo && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="whitespace-pre-line">{successInfo}</span>
            </div>
          )}

          {showAfterSaveOptions && (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-bold text-slate-600">Bạn muốn tiếp tục như thế nào?</p>
              <div className="grid grid-cols-1 gap-2">
                {lastSavedRef.current && (
                  <button
                    type="button"
                    disabled={printing}
                    onClick={() => lastSavedRef.current && doPrint(lastSavedRef.current)}
                    className="w-full flex items-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="flex-1 text-left">{printing ? 'Đang mở bảng in...' : 'In file vừa lưu'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleKeepAsIs}
                  className="w-full flex items-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="flex-1 text-left">Tiếp tục với hồ sơ hiện tại</span>
                </button>
                <button
                  type="button"
                  onClick={handleGoNextDossier}
                  className="w-full flex items-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-sky-800 bg-sky-50 border border-sky-300 rounded-lg hover:bg-sky-100 transition-colors cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4 text-sky-600 shrink-0" />
                  <span className="flex-1 text-left">Hồ sơ mới</span>
                  <Sparkles className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={handleGoReset}
                  className="w-full flex items-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-rose-700 bg-rose-50 border border-rose-300 rounded-lg hover:bg-rose-100 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 text-rose-600 shrink-0" />
                  <span className="flex-1 text-left">Làm mới hoàn toàn</span>
                </button>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xs font-semibold">
              {errorMessage}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {!showAfterSaveOptions && !duplicateConflict && (
          <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={isExporting || items.length === 0}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isExporting ? 'Đang lưu file...' : 'XUẤT FILE EXCEL'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
