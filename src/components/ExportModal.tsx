import React, { useState, useEffect } from 'react';
import { X, FileSpreadsheet, Download, CheckCircle2, FolderOpen, RefreshCw, PlusCircle, Sparkles } from 'lucide-react';
import { DocumentItem, DossierInfo, ExportResult } from '../types';
import { loadLastExportDir, saveLastExportDir } from '../utils/dirHandleStore';
import { fileExistsInDir, getNextAvailableFileName } from '../utils/excelExporter';

type DuplicateAction = 'overwrite' | 'rename' | 'edit' | 'cancel';

interface ExportModalProps {
  items: DocumentItem[];
  dossier: DossierInfo;
  isOpen: boolean;
  onClose: () => void;
  onConfirmExport: (filename: string, fileOrDirHandle?: any) => Promise<ExportResult>;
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

  // ✅ Báo trùng file: khi file đã tồn tại trong thư mục đã nhớ, dừng lại hỏi người dùng
  const [duplicateConflict, setDuplicateConflict] = useState<{ fileName: string } | null>(null);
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
          targetHandle = await (window as any).showSaveFilePicker({
            suggestedName: finalName,
            types: [
              {
                description: 'Tài liệu Excel (*.xlsx)',
                accept: {
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
                },
              },
            ],
          });
        } catch (pickerErr: any) {
          // Người dùng bấm "Cancel" ở hộp thoại chọn lưu của Windows
          if (pickerErr?.name === 'AbortError') {
            setIsExporting(false);
            return;
          }
          console.warn('showSaveFilePicker error, falling back to download:', pickerErr);
        }
      }

      const res = await onConfirmExport(finalName, targetHandle);

      setIsExporting(false);
      if (res && res.success) {
        setSuccessInfo(`Đã lưu thành công: ${res.fileName}`);
        // ✅ Không tự đóng ngay — hiện 3 lựa chọn để người dùng quyết định bước tiếp theo
        setShowAfterSaveOptions(true);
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

          {duplicateConflict && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
              <p className="text-xs font-bold text-amber-800">
                ⚠️ File "{duplicateConflict.fileName}" đã tồn tại trong thư mục lưu. Bạn muốn:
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

          {successInfo && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successInfo}</span>
            </div>
          )}

          {showAfterSaveOptions && (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-bold text-slate-600">Bạn muốn tiếp tục như thế nào?</p>
              <div className="grid grid-cols-1 gap-2">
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
