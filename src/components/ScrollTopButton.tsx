import React, { useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useScrollY } from '../utils/useScrollY';

interface ScrollTopButtonProps {
  /** Ngưỡng scroll (px) để bắt đầu hiện nút. Mặc định 360. */
  threshold?: number;
}

// Khoảng lệch (px) so với tâm dọc màn hình, để khi cả 2 nút (top + bottom)
// cùng hiện, chúng nằm đối xứng 2 bên tâm thay vì chồng lên nhau.
export const SIDE_BUTTON_OFFSET = 26;

export const ScrollTopButton: React.FC<ScrollTopButtonProps> = ({ threshold = 360 }) => {
  const scrollY = useScrollY();
  const visible = scrollY > threshold;
  const [burstKey, setBurstKey] = useState(0);

  const handleClick = () => {
    setBurstKey((k) => k + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="Lên đầu trang"
      title="Lên đầu trang"
      tabIndex={visible ? 0 : -1}
      style={{ top: `calc(50% - ${SIDE_BUTTON_OFFSET}px)` }}
      className={`no-print fixed right-0 z-40 -translate-y-1/2
        flex flex-col items-center justify-center gap-0.5
        w-9 sm:w-10 py-3 rounded-l-xl text-white cursor-pointer select-none bg-indigo-600 shadow-md
        transition-all duration-300 ease-out
        hover:-translate-x-1 active:scale-95 active:translate-x-0
        ${visible ? 'translate-x-0 opacity-100 pointer-events-auto' : 'translate-x-8 opacity-0 pointer-events-none'}`}
    >
      {burstKey > 0 && <span key={burstKey} className="scrolltop-burst text-indigo-300" />}
      <ArrowUp className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={2.75} />
    </button>
  );
};
