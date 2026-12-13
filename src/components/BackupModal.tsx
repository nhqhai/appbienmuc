import React, { useRef, useState } from 'react';
import { X, Download, Upload, ShieldCheck, AlertTriangle } from 'lucide-react';
import { GROUPS, GroupId, buildBackupBlob, currentInfo, downloadBlob, groupCounts, importBackup, parseBackup, BackupInfo } from '../utils/appBackup';
import { ImportMode } from '../utils/dataMerge';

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
  const [mode, setMode] = useState<ImportMode>('keep');
  const [groups, setGroups] = useState<Set<GroupId>>(new Set(GROUPS.map((g) => g.id)));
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

  const preview = pending ? importBackup(pending.data, mode, groups, false) : null;
  const gc = pending ? groupCounts(pending.data) : null;

  const handleRestore = () => {
    if (!pending || groups.size === 0) return;
    try {
      if (saveFirst) {
        const { blob, fileName } = buildBackupBlob();
        downloadBlob(blob, fileName.replace('sao-luu', 'truoc-khi-nhap'));
      }
      importBackup(pending.data, mode, groups, true);
      onToast('success', 'Đã nhập dữ liệu. Đang tải lại...', 'Nhập dữ liệu');
      setTimeout(() => window.location.reload(), 600);
    } catch (ex: any) {
      setErr('Không ghi được dữ liệu: ' + (ex?.message || String(ex)));
    }
  };
  const toggleGroup = (id: GroupId) => setGroups((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-chrome-900/50 p-4 no-print" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-indigo-600 text-white">
          <div className="flex items-center gap-2 font-bold text-sm"><ShieldCheck className="w-4 h-4" /> Sao lưu &amp; khôi phục dữ liệu</div>
          <button onClick={close} className="p-1 rounded hover:bg-white/15 cursor-pointer" title="Đóng"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-4 space-y-4 text-sm text-slate-700">
          <p className="text-xs text-slate-500 leading-relaxed">
            Một file duy nhất chứa <b>toàn bộ</b> dữ liệu đã nhập: danh sách văn bản đang làm, cấu hình hồ sơ, ký hiệu VB, mẫu văn bản,
            từ điển nói/viết, bộ học ký hiệu, bộ học chính tả và giao diện. Sang máy khác nhập vào là có lại như cũ — có thể gộp với dữ liệu sẵn có thay vì ghi đè.
          </p>

          <div className="rounded-lg border border-slate-200 p-3 space-y-2">
            <div className="text-xs font-bold text-slate-800">Sao lưu</div>
            <div className="text-[11px] text-slate-500">Hiện có {cur.keys} mục dữ liệu · {cur.docCount ?? 0} văn bản · ~{fmtSize(cur.bytes)}</div>
            <button onClick={handleExport} className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Xuất file sao lưu
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 p-3 space-y-2">
            <div className="text-xs font-bold text-slate-800">Nhập / Khôi phục</div>
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={handlePick} />
            <button onClick={() => fileRef.current?.click()} className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-indigo-600" /> Chọn file sao lưu để nhập...
            </button>
            {err && <div className="text-[11px] text-rose-600 flex items-start gap-1"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />{err}</div>}
            {pending && preview && gc && (
              <div className="rounded-md bg-amber-50 border border-amber-200 p-2.5 space-y-2.5">
                <div className="text-[11px] text-amber-900 leading-relaxed">
                  <b>{pending.name}</b><br />
                  {pending.info.keys} mục dữ liệu · {pending.info.docCount ?? 0} văn bản{pending.info.exportedAt ? ` · tạo lúc ${fmtTime(pending.info.exportedAt)}` : ''}
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-slate-700">Cách nhập</div>
                  {([
                    ['keep', 'Gộp – giữ dữ liệu trên máy này', 'Chỉ thêm cái mới từ file; cái nào trùng/mâu thuẫn thì giữ bản đang có.'],
                    ['prefer', 'Gộp – ưu tiên file', 'Thêm cái mới; cái nào trùng/mâu thuẫn thì lấy bản trong file.'],
                    ['replace', 'Thay thế', 'Xóa dữ liệu hiện có của các nhóm đã chọn, dùng đúng dữ liệu trong file.'],
                  ] as const).map(([m, t, h]) => (
                    <label key={m} className={`flex items-start gap-2 p-1.5 rounded-md border cursor-pointer text-[11px] ${mode === m ? 'border-indigo-400 bg-white' : 'border-transparent'}`}>
                      <input type="radio" name="bk-mode" className="mt-0.5" checked={mode === m} onChange={() => setMode(m)} />
                      <span><b>{t}</b><br /><span className="text-slate-500">{h}</span></span>
                    </label>
                  ))}
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-slate-700">Nhóm dữ liệu cần nhập</div>
                  <table className="w-full text-[11px] bg-white rounded border border-slate-200">
                    <thead><tr className="text-left text-slate-500"><th className="p-1 w-6"></th><th>Nhóm</th><th>Mới</th><th>Trùng</th><th>Mâu thuẫn</th></tr></thead>
                    <tbody>
                      {GROUPS.filter((g) => gc[g.id] > 0).map((g) => {
                        const st = preview[g.id];
                        const on = groups.has(g.id);
                        return (
                          <tr key={g.id} className={`border-t border-slate-100 ${on ? '' : 'opacity-40'}`}>
                            <td className="p-1"><input type="checkbox" checked={on} onChange={() => toggleGroup(g.id)} /></td>
                            <td title={g.hint}>{g.label}</td>
                            <td className="text-emerald-700 font-semibold">{on ? st.added : '–'}</td>
                            <td>{on && mode !== 'replace' ? st.same : '–'}</td>
                            <td className={on && st.conflict ? 'text-amber-700 font-semibold' : ''}>{on && mode !== 'replace' ? st.conflict : '–'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {mode === 'replace' && <div className="text-[11px] text-rose-700">Thay thế sẽ <b>ghi đè</b> dữ liệu hiện có của các nhóm đã chọn trên trình duyệt này.</div>}
                <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={saveFirst} onChange={(e) => setSaveFirst(e.target.checked)} />
                  Tự tải về một bản sao dữ liệu hiện tại trước khi nhập
                </label>
                <div className="flex gap-2">
                  <button onClick={() => setPending(null)} className="flex-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer">Hủy</button>
                  <button onClick={handleRestore} disabled={groups.size === 0} className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-40 ${mode === 'replace' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>{mode === 'replace' ? 'Thay thế' : 'Nhập (gộp)'}</button>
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
