import React, { useEffect, useRef, useState } from 'react';

/**
 * Lớp phủ "giải mã dữ liệu" nằm TRỌN trong khung nhập khi đang nghe giọng nói.
 * Chữ tạm của engine (hay bị đổi liên tục khi nó hiểu thêm ngữ cảnh) KHÔNG ghi vào ô nữa,
 * mà chạy dưới dạng ký tự mã hoá rồi "kết tinh" dần thành chữ thật. Nghe xong, lớp phủ biến
 * mất và ô hiện đúng nội dung cuối cùng như bình thường.
 */
const GLYPHS = '01#/<>+=ABCDEF23456789';
const TICK_MS = 50;
const LOCK_PER_TICK = 4; // số ký tự "kết tinh" mỗi nhịp (nhanh → chỉ vài ký tự cuối còn nhiễu)

const randGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

interface Props {
  active: boolean;
  /** Chữ tạm engine nghe được (có thể đổi liên tục). */
  text: string;
}

export const SpeechDecodeOverlay: React.FC<Props> = ({ active, text }) => {
  const [shown, setShown] = useState<{ locked: string; noise: string }>({ locked: '', noise: '' });
  const lockRef = useRef(0);
  const prevRef = useRef('');
  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    if (!active) {
      lockRef.current = 0;
      prevRef.current = '';
      setShown({ locked: '', noise: '' });
      return;
    }
    const id = setInterval(() => {
      const target = textRef.current;
      const prev = prevRef.current;
      if (target !== prev) {
        // Engine sửa lại chữ: chỉ phần khác nhau mới bị "mã hoá" lại, phần đầu giữ nguyên.
        let common = 0;
        while (common < target.length && common < prev.length && target[common] === prev[common]) common++;
        lockRef.current = Math.min(lockRef.current, common);
        prevRef.current = target;
      }
      lockRef.current = Math.min(target.length, lockRef.current + LOCK_PER_TICK);
      const locked = target.slice(0, lockRef.current);
      const rest = target.slice(lockRef.current);
      // Chưa nghe gì: chạy dòng mã chờ; có chữ: phần chưa kết tinh là ký tự nhiễu (giữ nguyên khoảng trắng).
      const noise = target
        ? rest.replace(/\S/g, randGlyph)
        : Array.from({ length: 14 }, randGlyph).join('');
      setShown({ locked, noise });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [active]);

  if (!active) return null;
  const empty = !text;

  return (
    <div
      aria-hidden
      className="speech-decode absolute inset-0 z-10 overflow-hidden rounded-lg pointer-events-none flex items-center gap-2 px-3"
    >
      <span className="shrink-0 flex items-center gap-1.5 text-[10px] font-semibold tracking-wide text-indigo-500">
        <span className="flex items-end gap-[2px] h-3">
          <i className="speech-bar" style={{ animationDelay: '0ms' }} />
          <i className="speech-bar" style={{ animationDelay: '150ms' }} />
          <i className="speech-bar" style={{ animationDelay: '300ms' }} />
        </span>
        {empty ? 'Đang nghe' : 'Đang xử lý'}
      </span>
      {/* justify-end + overflow-hidden: chữ dài thì luôn thấy phần đuôi đang chạy */}
      <div className="flex-1 min-w-0 overflow-hidden whitespace-nowrap flex justify-end text-xs sm:text-sm font-semibold">
        <span className="shrink-0">
          <span className="text-slate-800">{shown.locked}</span>
          <span className="font-mono text-slate-400">{shown.noise}</span>
        </span>
      </div>
      <span className="speech-decode-line" />
    </div>
  );
};
