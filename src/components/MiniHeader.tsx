import React from 'react';
import { Scroll } from 'lucide-react';
import { DossierInfo } from '../types';
import { useScrollY } from '../utils/useScrollY';

interface MiniHeaderProps {
  dossier: DossierInfo;
  /** Ngưỡng scroll (px) để bắt đầu hiện thanh mini-header. Mặc định 140. */
  threshold?: number;
}

/**
 * Thanh header thu nhỏ, mờ (backdrop-blur), nổi phía TRÊN khi cuộn trang.
 * - Nếu người dùng đã đặt "Tên hồ sơ": icon + tên hồ sơ.
 * - Nếu chưa đặt: icon + số hồ sơ + số năm.
 * (Không lặp lại thông tin đã có ở StatusBar: giờ, đồng hồ, số văn bản, số tờ.)
 */
export const MiniHeader: React.FC<MiniHeaderProps> = ({ dossier, threshold = 140 }) => {
  const scrollY = useScrollY();
  const visible = scrollY > threshold;

  const docName = dossier.docName?.trim();

  return (
    <div
      aria-hidden={!visible}
      className={`no-print fixed top-0 left-0 right-0 z-30 flex justify-center px-3 pt-2 pointer-events-none
        transition-all duration-300 ease-out
        ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-3'}`}
    >
      <div
        className="pointer-events-auto flex items-center gap-2 max-w-full px-3.5 py-1.5 rounded-full
          backdrop-blur-md shadow-md border text-xs bg-chrome-900/80 border-chrome-600/50 text-chrome-100"
      >
        <Scroll className="w-3.5 h-3.5 shrink-0 text-indigo-300" />

        {docName ? (
          // ===== Đã đặt tên hồ sơ =====
          <span className="min-w-0 text-chrome-100 font-medium truncate max-w-[160px] sm:max-w-[320px]">
            {docName}
          </span>
        ) : (
          // ===== Chưa đặt tên → hiện Số hồ sơ + Số năm =====
          <>
            <span className="flex items-center gap-1 min-w-0 text-chrome-300">
              <span className="shrink-0">HS:</span>
              <span className="truncate max-w-[110px] sm:max-w-[200px] text-chrome-100 font-medium">
                {dossier.hoso || 'Chưa đặt'}
              </span>
            </span>

            <span className="w-px h-3 bg-chrome-600/60 shrink-0" />

            <span className="text-chrome-300 whitespace-nowrap">
              Năm <b className="text-chrome-100">{dossier.year || '—'}</b>
            </span>
          </>
        )}

      </div>
    </div>
  );
};
