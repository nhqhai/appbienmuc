import React, { useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { useDistanceFromBottom } from '../utils/useScrollY';
import { SIDE_BUTTON_OFFSET } from './ScrollTopButton';

interface ScrollBottomButtonProps {
  /**
   * Ngưỡng khoảng cách còn lại tới đáy trang (px) để bắt đầu hiện nút.
   * Mặc định 220 — tương đương còn vài dòng cuối bị che thì chưa cần hiện,
   * chỉ hiện khi danh sách thực sự dài ra và che mất nhiều dòng cuối.
   */
  threshold?: number;
}

export const ScrollBottomButton: React.FC<ScrollBottomButtonProps> = ({ threshold = 220 }) => {
  const distanceFromBottom = useDistanceFromBottom();
  const visible = distanceFromBottom > threshold;
  const [burstKey, setBurstKey] = useState(0);

  const handleClick = () => {
    setBurstKey((k) => k + 1);
    const doc = document.documentElement;
    const docHeight = Math.max(doc.scrollHeight, document.body.scrollHeight);
    window.scrollTo({ top: docHeight, behavior: 'smooth' });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="Xuống dòng cuối"
      title="Xuống dòng cuối"
      tabIndex={visible ? 0 : -1}
      style={{ top: `calc(50% + ${SIDE_BUTTON_OFFSET}px)` }}
      className={`no-print fixed right-0 z-40 -translate-y-1/2
        flex flex-col items-center justify-center gap-0.5
        w-9 sm:w-10 py-3 rounded-l-xl text-white cursor-pointer select-none bg-indigo-600 shadow-md
        transition-all duration-300 ease-out
        hover:-translate-x-1 active:scale-95 active:translate-x-0
        ${visible ? 'translate-x-0 opacity-100 pointer-events-auto' : 'translate-x-8 opacity-0 pointer-events-none'}`}
    >
      {burstKey > 0 && <span key={burstKey} className="scrolltop-burst text-indigo-300" />}

      <ArrowDown className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={2.75} />
    </button>
  );
};
