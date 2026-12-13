import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  FileText, 
  Layers,
  Timer,
  Calendar,
  UserRound,
  Mail,
  AlertTriangle,
  CopyCheck,
  CheckCircle2,
  FileQuestion,
  X,
} from 'lucide-react';
import { DocumentItem } from '../types';
import { analyzePages, formatRanges } from '../utils/pageCoverage';




interface StatusBarProps {
  items: DocumentItem[];
}

function formatClock(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function formatDateTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const dd = pad(d.getDate());
  const mm = pad(d.getMonth() + 1);
  const yyyy = d.getFullYear();
  const hh = pad(d.getHours());
  const mi = pad(d.getMinutes());
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
}

export const StatusBar: React.FC<StatusBarProps> = ({ items }) => {
  const sessionStartRef = useRef<number>(Date.now());
  const [clockText, setClockText] = useState<string>('00:00:00');
  const [nowText, setNowText] = useState<string>(() => formatDateTime(new Date()));

  // Đồng hồ real-time + ngày giờ hiện tại
  useEffect(() => {
    const update = () => {
      const now = Date.now();
      setClockText(formatClock(now - sessionStartRef.current));
      setNowText(formatDateTime(new Date(now)));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, []);

  const cov = useMemo(() => analyzePages(items), [items]);
  const [detailOpen, setDetailOpen] = useState(false);

  // ✅ "Số VB mới nhất" = num_part của dòng CUỐI CÙNG trong danh sách
  // (không phải STT, không phải index). Cập nhật tự động mỗi khi `items` đổi.
  const lastItem = items.length > 0 ? items[items.length - 1] : null;
  const lastNum = lastItem?.num_part?.trim() || '';

  return (
    <>
      {/* Spacer để nội dung không bị che bởi thanh fixed */}
      <div className="h-20 no-print" aria-hidden="true" />

      <div
        className="fixed bottom-0 left-0 right-0 z-40 no-print text-slate-600"
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pb-3 flex flex-col">
          {detailOpen && (cov.gapCount > 0 || cov.overlapCount > 0 || cov.noPageRows.length > 0) && (
            <div className="mb-2 order-first rounded-xl border border-slate-200 bg-white shadow-lg p-3 text-xs space-y-2 max-h-56 overflow-auto">
              <div className="flex items-center justify-between">
                <b className="text-slate-800">Chi tiết số tờ (tờ {cov.minPage} → {cov.maxPage}: {cov.baseTotal}{cov.extraDup > 0 ? ` − ${cov.extraDup} trùng` : ''}{cov.gapCount > 0 ? ` − ${cov.gapCount} khuyết` : ''} = {cov.coveredCount} tờ)</b>
                <button type="button" onClick={() => setDetailOpen(false)} className="p-1 rounded hover:bg-slate-100 cursor-pointer" title="Đóng"><X className="w-3.5 h-3.5" /></button>
              </div>
              {cov.gapCount > 0 && (
                <p><span className="font-bold text-rose-700">Khuyết {cov.gapCount} tờ:</span> {formatRanges(cov.gaps)}</p>
              )}
              {cov.overlapCount > 0 && (
                <p><span className="font-bold text-orange-700">Trùng {cov.extraDup} tờ:</span> {formatRanges(cov.overlaps)}</p>
              )}
              {cov.noPageRows.length > 0 && (
                <p><span className="font-bold text-slate-700">Dòng chưa có số tờ (STT):</span> {cov.noPageRows.slice(0, 60).join(', ')}{cov.noPageRows.length > 60 ? ` …(+${cov.noPageRows.length - 60})` : ''}</p>
              )}
            </div>
          )}
          <div
            className="app-statusbar rounded-xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-3 backdrop-blur-md shadow-lg bg-white/95 border border-slate-200 border-t-2 border-t-indigo-500"
          >
            {/* ===== CỤM TRÁI ===== */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* 📅 Ngày giờ hiện tại */}
              <div className="flex items-center gap-1.5 text-slate-700 bg-slate-100/80 px-2.5 py-1 rounded-md border border-slate-200/60">
                <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                <span className="text-[11px] font-mono tabular-nums">{nowText}</span>
              </div>

              {/* ⏱ Đồng hồ */}
              <div className="flex items-center gap-1.5 text-emerald-700 font-medium bg-emerald-50/80 px-2.5 py-1 rounded-md border border-emerald-200/60 shadow-2xs">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <Timer className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-[11px] font-mono tabular-nums"><b>{clockText}</b></span>
              </div>

              {/* 📄 Số văn bản */}
              <div className="flex items-center gap-1 text-slate-700 bg-slate-100/80 px-2.5 py-1 rounded-md border border-slate-200/60">
                <FileText className="w-3.5 h-3.5 text-indigo-600" />
                <span>
                  {lastNum && (
                    <>Số vb mới nhất: <b>{lastNum}</b>. </>
                  )}
                  Tổng có <b>{items.length}</b> văn bản
                </span>
              </div>

              {/* 📑 Số tờ: phạm vi + phép tính tường minh (tổng − trùng − khuyết = tờ thực có) */}
              {cov.hasPages && (
                <div className="flex items-center gap-1 text-slate-700 bg-slate-100/80 px-2.5 py-1 rounded-md border border-slate-200/60">
                  <Layers className="w-3.5 h-3.5 text-amber-600" />
                  <span>
                    Tờ <b>{cov.minPage} → {cov.maxPage}</b>
                    {cov.extraDup === 0 && cov.gapCount === 0 ? (
                      <> ({cov.coveredCount} tờ)</>
                    ) : (
                      <>
                        {' '}· <b>{cov.baseTotal}</b>
                        {cov.extraDup > 0 && <span className="text-orange-700 font-bold"> − {cov.extraDup} trùng</span>}
                        {cov.gapCount > 0 && <span className="text-rose-700 font-bold"> − {cov.gapCount} khuyết</span>}
                        {' '}= <b>{cov.coveredCount} tờ</b>
                      </>
                    )}
                  </span>
                </div>
              )}

              {/* ✅/⚠ Tình trạng khuyết tờ */}
              {cov.hasPages && cov.gapCount === 0 && cov.overlapCount === 0 && cov.noPageRows.length === 0 && (
                <div className="flex items-center gap-1 text-emerald-700 bg-emerald-50/80 px-2.5 py-1 rounded-md border border-emerald-200/60 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Liền mạch, không khuyết tờ</span>
                </div>
              )}
              {cov.gapCount > 0 && (
                <button
                  type="button"
                  onClick={() => setDetailOpen((v) => !v)}
                  title="Bấm để xem đầy đủ chi tiết tờ khuyết"
                  className="flex items-center gap-1 text-rose-700 bg-rose-50 px-2.5 py-1 rounded-md border border-rose-300 font-bold cursor-pointer hover:bg-rose-100"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Khuyết {cov.gapCount} tờ: {formatRanges(cov.gaps, 3)}</span>
                </button>
              )}
              {cov.overlapCount > 0 && (
                <button
                  type="button"
                  onClick={() => setDetailOpen((v) => !v)}
                  title="Bấm để xem chi tiết tờ bị trùng"
                  className="flex items-center gap-1 text-orange-700 bg-orange-50 px-2.5 py-1 rounded-md border border-orange-300 font-bold cursor-pointer hover:bg-orange-100"
                >
                  <CopyCheck className="w-3.5 h-3.5" />
                  <span>Trùng {cov.extraDup} tờ: {formatRanges(cov.overlaps, 3)}</span>
                </button>
              )}
              {cov.noPageRows.length > 0 && items.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDetailOpen((v) => !v)}
                  title="Bấm để xem các dòng chưa có số tờ"
                  className="flex items-center gap-1 text-slate-700 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-300 font-medium cursor-pointer hover:bg-slate-200"
                >
                  <FileQuestion className="w-3.5 h-3.5 text-slate-500" />
                  <span><b>{cov.noPageRows.length}</b> vb chưa có tờ</span>
                </button>
              )}
            </div>

            {/* ===== Tác giả (góc phải): gọn — chỉ icon + email, tên nằm ở tooltip ===== */}
            <div className="ml-auto flex items-center gap-1.5 self-center text-[11px]">
              <a
                href="mailto:nhqhai@gmail.com"
                title="Tác giả: nhqhai — nhqhai@gmail.com"
                className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 font-medium text-indigo-700 transition-colors hover:bg-indigo-100"
              >
                <UserRound className="h-3.5 w-3.5" />
                <Mail className="h-3.5 w-3.5 text-indigo-500" />
                <span className="italic text-slate-600">nhqhai@gmail.com</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};