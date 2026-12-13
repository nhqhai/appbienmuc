import { MINI } from '../miniMode';
import React from 'react';
import { Scroll, Crown, RotateCcw, FolderPlus, Download, Upload, ShieldCheck, Printer, SpellCheck, Replace } from 'lucide-react';
import { ThemePicker } from './ThemePicker';
import { ProfileBar, ProfileBarActions } from './ProfileBar';

const APP_VERSION = 'Bản Mini';

interface HeaderProps {
  totalRows: number;
  onReset: () => void;
  onNextDossier: () => void;
  onOpenExport: () => void;
  onImportClick: () => void;
  onOpenBackup: () => void;
  onPrintFiles: () => void;
  onOpenSpell: () => void;
  onOpenFind?: () => void;
  /** Bộ học cha (Tác giả) + bộ học con (Phòng ban) — chọn / thêm / sửa / xoá ngay trên đầu trang. */
  profileActions: ProfileBarActions;
}

export const Header: React.FC<HeaderProps> = ({
  totalRows,
  onReset,
  onNextDossier,
  onOpenExport,
  onImportClick,
  onOpenBackup,
  onPrintFiles,
  onOpenSpell,
  onOpenFind,
  profileActions,
}) => {
  return (
    <header className="app-header bg-chrome-900 text-white border-b-[3px] border-indigo-500 shadow-sm no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="app-logo w-10 h-10 rounded-lg bg-indigo-500 flex items-center justify-center shadow-inner">
            <Scroll className="w-5 h-5 text-white" />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">Phần mềm tạo biên mục</h1>
              {!MINI && (<>
              {/* Nhãn bản cao cấp: nền đen, viền + chữ vàng, nhích lên nhẹ so với dòng tiêu đề */}
              <span
                className="relative -top-1.5 inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-[0.18em] px-2 py-[3px] rounded-full bg-gradient-to-b from-zinc-800 to-black text-amber-300 border border-amber-400/80 shadow-[0_0_8px_rgba(251,191,36,0.3)] select-none"
                title="Phiên bản Premium"
              >
                <Crown className="w-2.5 h-2.5 text-amber-400" />
                Premium Edition
              </span>
              </>)}
            </div>
            <p className="text-[11px] text-chrome-400 italic mt-0.5 leading-tight select-none">{APP_VERSION}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onImportClick}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600"
            title="Nhập dữ liệu từ file Excel có sẵn"
          >
            <Upload className="w-3.5 h-3.5 text-indigo-300" />
            <span>Nhập Excel</span>
          </button>

          <button
            onClick={onOpenExport}
            disabled={totalRows === 0}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed bg-indigo-500 hover:bg-indigo-400 text-white shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất Excel</span>
          </button>

          {!MINI && (
          <button
            onClick={onPrintFiles}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600"
            title="Chọn file Excel đã lưu (ở thư mục nào cũng được) và in luôn, không cần mở Excel"
          >
            <Printer className="w-3.5 h-3.5 text-emerald-300" />
            <span>In file</span>
          </button>
          )}

          <button
            onClick={onOpenFind}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600"
            title="Tìm và thay thế chữ hàng loạt (Ctrl + H)"
          >
            <Replace className="w-3.5 h-3.5 text-amber-300" />
            <span>Tìm &amp; thay</span>
          </button>

          {!MINI && (
          <button
            onClick={onOpenSpell}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600"
            title="Xem/quản lý những gì app đã học về chính tả, nhập/xuất bộ học chính tả"
          >
            <SpellCheck className="w-3.5 h-3.5 text-sky-300" />
            <span>Chính tả</span>
          </button>
          )}

          <button
            onClick={onNextDossier}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600"
          >
            <FolderPlus className="w-3.5 h-3.5 text-chrome-300" />
            <span>Hồ Sơ Mới</span>
          </button>

          {!MINI && (
          <button
            onClick={onReset}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer bg-chrome-800 hover:bg-rose-900/70 text-rose-200 border border-chrome-600 hover:border-rose-700"
            title="Làm mới toàn bộ danh sách"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Làm mới hoàn toàn</span>
          </button>
          )}

          {/* Nút Backup Dữ liệu đã được chuyển xuống đây */}
          <button
            onClick={onOpenBackup}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600"
            title="Sao lưu / khôi phục toàn bộ dữ liệu (chuyển sang máy khác)"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
            <span>Backup Dữ liệu</span>
          </button>

          {!MINI && <ThemePicker />}

        </div>
      </div>
      {!MINI && <ProfileBar actions={profileActions} />}
    </header>
  );
};