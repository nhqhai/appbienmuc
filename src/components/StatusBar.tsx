import React, { useState, useEffect, useRef } from 'react';
import { 
  FileText, 
  Layers,
  Timer,
  Calendar,
  UserRound,
  Mail,
} from 'lucide-react';
import { DocumentItem } from '../types';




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

  let maxPage = 0;
  let minPage = items.length > 0 ? 999999 : 0;
  items.forEach((item) => {
    const s = parseInt(item.p_s?.trim() || '0', 10);
    const e = parseInt(item.p_e?.trim() || item.p_s?.trim() || '0', 10);
    if (s > 0) {
      if (s < minPage) minPage = s;
      if (s > maxPage) maxPage = s;
    }
    if (e > 0 && e > maxPage) maxPage = e;
  });
  if (minPage === 999999) minPage = 0;

  const totalPages = maxPage > 0 ? maxPage - (minPage > 0 ? minPage - 1 : 0) : 0;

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
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pb-3">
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

              {/* 📑 Số tờ */}
              {totalPages > 0 && (
                <div className="flex items-center gap-1 text-slate-700 bg-slate-100/80 px-2.5 py-1 rounded-md border border-slate-200/60">
                  <Layers className="w-3.5 h-3.5 text-amber-600" />
                  <span>Trang <b>{minPage} → {maxPage}</b> ({totalPages} tờ)</span>
                </div>
              )}
            </div>

            {/* ===== Tác giả (góc phải) ===== */}
            <div className="ml-auto flex items-center gap-2 self-center text-[11px]">
              <span className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-bold tracking-wide text-indigo-700">
                <UserRound className="h-3.5 w-3.5" />nhqhai
              </span>
              <a href="mailto:nhqhai@gmail.com" className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium italic text-slate-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700">
                <Mail className="h-3.5 w-3.5 text-indigo-500" />nhqhai@gmail.com
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};