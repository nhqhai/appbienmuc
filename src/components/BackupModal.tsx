import React, { useRef, useState } from 'react';
import { X, Download, Upload, ShieldCheck, AlertTriangle } from 'lucide-react';
import { applyBackup, buildBackupBlob, currentInfo, downloadBlob, parseBackup, BackupInfo } from '../utils/appBackup';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', message: string, title?: string) => void;
}

const fmtSize = (b: number) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const fmtTime = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleString('vi-VN');
};

export const BackupModal: React.FC<Props> = ({ isOpen, onClose, onToast }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ name: string; data: Record<string, string>; info: BackupInfo } | null>(null);
  const [saveFirst, setSaveFirst] = useState(true);
  const [err, setErr] = useState('');

  if (!isOpen) return null;
  const cur = currentInfo();

  const close = () => { setPending(null); setErr(''); onClose(); };

  const handleExport = () => {
    const { blob, fileName, info } = buildBackupBlob();
    downloadBlob(blob, fileName);
    onToast('success', `Đã xuất file sao lưu (${info.keys} mục dữ liệu, ${fmtSize(info.bytes)}).`, 'Sao lưu');
  };

  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setErr('');
    try {
      const { data, info } = parseBackup(await f.text());
      setPending({ name: f.name, data, info });
    } catch (ex: any) {
      setPending(null);
      setErr(ex?.message || 'Không đọc được file.');
    }
  };

  const handleRestore = () => {
    if (!pending) return;
    try {
      if (saveFirst) {
        const { blob, fileName } = buildBackupBlob();
        downloadBlob(blob, fileName.replace('sao-luu', 'truoc-khi-khoi-phuc'));
      }
      applyBackup(pending.data);
      onToast('success', 'Đã khôi phục dữ liệu. Đang tải lại...', 'Khôi phục');
      setTimeout(() => window.location.reload(), 600);
    } catch (ex: any) {
      setErr('Không ghi được dữ liệu: ' + (ex?.message || String(ex)));
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-chrome-900/50 p-4 no-print" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-indigo-600 text-white">
          <div className="flex items-center gap-2 font-bold text-sm"><ShieldCheck className="w-4 h-4" /> Sao lưu &amp; khôi phục dữ liệu</div>
          <button onClick={close} className="p-1 rounded hover:bg-white/15 cursor-pointer" title="Đóng"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-4 space-y-4 text-sm text-slate-700">
          <p className="text-xs text-slate-500 leading-relaxed">
            Một file duy nhất chứa <b>toàn bộ</b> dữ liệu đã nhập: danh sách văn bản đang làm, cấu hình hồ sơ, ký hiệu VB, mẫu văn bản,
            từ điển nói/viết, bộ học ký hiệu và giao diện. Sang máy khác chỉ cần khôi phục là có lại như cũ.
          </p>

          <div className="rounded-lg border border-slate-200 p-3 space-y-2">
            <div className="text-xs font-bold text-slate-800">Sao lưu</div>
            <div className="text-[11px] text-slate-500">Hiện có {cur.keys} mục dữ liệu · {cur.docCount ?? 0} văn bản · ~{fmtSize(cur.bytes)}</div>
            <button onClick={handleExport} className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Xuất file sao lưu
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 p-3 space-y-2">
            <div className="text-xs font-bold text-slate-800">Khôi phục</div>
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={handlePick} />
            <button onClick={() => fileRef.current?.click()} className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-indigo-600" /> Chọn file sao lưu...
            </button>
            {err && <div className="text-[11px] text-rose-600 flex items-start gap-1"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />{err}</div>}
            {pending && (
              <div className="rounded-md bg-amber-50 border border-amber-200 p-2.5 space-y-2">
                <div className="text-[11px] text-amber-900 leading-relaxed">
                  <b>{pending.name}</b><br />
                  {pending.info.keys} mục dữ liệu · {pending.info.docCount ?? 0} văn bản{pending.info.exportedAt ? ` · tạo lúc ${fmtTime(pending.info.exportedAt)}` : ''}<br />
                  Khôi phục sẽ <b>ghi đè toàn bộ</b> dữ liệu hiện tại trên trình duyệt này.
                </div>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={saveFirst} onChange={(e) => setSaveFirst(e.target.checked)} />
                  Tự tải về một bản sao dữ liệu hiện tại trước khi ghi đè
                </label>
                <div className="flex gap-2">
                  <button onClick={() => setPending(null)} className="flex-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer">Hủy</button>
                  <button onClick={handleRestore} className="flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer">Khôi phục &amp; ghi đè</button>
                </div>
              </div>
            )}
          </div>

          <p className="text-[10px] text-slate-400 leading-relaxed">
            Lưu ý: quyền truy cập thư mục lưu file (nếu bạn đã chọn) không sao lưu được — chọn lại một lần ở máy mới.
          </p>
        </div>
      </div>
    </div>
  );
};
