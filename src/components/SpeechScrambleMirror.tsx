import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SpeechSegment } from '../utils/useSpeechField';

/**
 * Hiệu ứng "mã hoá" CHỈ cho đoạn chữ vừa nói trong ô nhập.
 *
 * - Nội dung thật (state/value) KHÔNG bị đổi: lớp này chỉ là hình ảnh vẽ đè lên ô.
 * - Chữ có sẵn trong ô vẫn hiện bình thường; chỉ đoạn đang nói là chuỗi ký tự mã hoá nhấp nháy.
 * - Nói xong: đoạn mã hoá "giải mã" dần từ trái sang phải thành chữ thật rồi lớp phủ tắt.
 *
 * Đặt BÊN TRONG phần tử bọc có class `relative`, ngay sau <textarea>. Khi đang chạy, chữ của
 * textarea được làm trong suốt (class `speech-masking`) để không bị vẽ chồng 2 lần.
 */
const GLYPHS = '01ABCDEF23456789#%&*+<>/=';
const TICK_MS = 55;
const RESOLVE_TICKS = 6; // ~330ms để giải mã hết đoạn chữ
const LIVE_STALE_MS = 1500; // đã dừng nghe mà không có kết quả cuối → gỡ hiệu ứng để khỏi che chữ

const randGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

/** Đổi chữ thành ký tự mã hoá (giữ nguyên khoảng trắng/xuống dòng để ngắt dòng gần như cũ). */
const scramble = (text: string, prev: string): string => {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s/.test(ch)) out += ch;
    // Chỉ ~55% ký tự đổi mỗi nhịp → nhấp nháy tự nhiên thay vì nhoè cả khối.
    else if (prev.length === text.length && prev[i] && !/\s/.test(prev[i]) && Math.random() > 0.55) out += prev[i];
    else out += randGlyph();
  }
  return out;
};

interface Props {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Giá trị THẬT hiện tại của ô. */
  value: string;
  segment: SpeechSegment | null;
  listening: boolean;
  /** Hiệu ứng kết thúc (giải mã xong / bị gỡ). */
  onDone: () => void;
  /** Class kiểu chữ — PHẢI khớp textarea (padding, cỡ chữ, leading) để chữ trùng khít. */
  textClassName: string;
}

export const SpeechScrambleMirror: React.FC<Props> = ({
  textareaRef,
  value,
  segment,
  listening,
  onDone,
  textClassName,
}) => {
  const [, setTick] = useState(0);
  const prevRef = useRef('');
  const stepRef = useRef(0);
  const lastPhaseRef = useRef<string | undefined>(undefined);
  const innerRef = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const active = !!segment;
  const phase = segment?.phase;

  // Làm trong suốt chữ của textarea trong lúc hiệu ứng chạy.
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta || !active) return undefined;
    ta.classList.add('speech-masking');
    return () => ta.classList.remove('speech-masking');
  }, [active, textareaRef]);

  // Nhịp vẽ lại. Bắt đầu giải mã (resolve) thì đếm lại từ 0.
  useEffect(() => {
    if (!active) return undefined;
    stepRef.current = 0;
    const id = setInterval(() => {
      stepRef.current += 1;
      setTick((n) => n + 1);
      if (phase === 'resolve' && stepRef.current > RESOLVE_TICKS) {
        clearInterval(id);
        onDoneRef.current();
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [active, phase]);

  // An toàn: đã dừng nghe mà đoạn vẫn ở trạng thái "live" quá lâu → gỡ.
  useEffect(() => {
    if (!active || phase !== 'live' || listening) return undefined;
    const t = setTimeout(() => onDoneRef.current(), LIVE_STALE_MS);
    return () => clearTimeout(t);
  }, [active, phase, listening]);

  // Textarea cuộn (ô dài) → cuộn theo cho chữ trùng khít.
  useLayoutEffect(() => {
    const ta = textareaRef.current;
    const inner = innerRef.current;
    if (!ta || !inner || !active) return undefined;
    const sync = () => { inner.style.transform = `translateY(${-ta.scrollTop}px)`; };
    sync();
    ta.addEventListener('scroll', sync);
    return () => ta.removeEventListener('scroll', sync);
  });

  if (!segment) return null;
  const start = Math.max(0, Math.min(segment.start, value.length));
  const end = Math.max(start, Math.min(segment.end, value.length));
  const before = value.slice(0, start);
  const real = value.slice(start, end);
  const after = value.slice(end);

  if (lastPhaseRef.current !== phase) {
    lastPhaseRef.current = phase;
    stepRef.current = 0; // đổi pha → đếm lại, tránh nhảy cóc khi vừa chuyển sang giải mã
  }
  let revealed = 0;
  if (phase === 'resolve') {
    revealed = Math.min(real.length, Math.ceil((real.length / RESOLVE_TICKS) * stepRef.current));
  }
  const solved = real.slice(0, revealed);
  const hiddenPart = real.slice(revealed);
  const noise = scramble(hiddenPart, prevRef.current.length === hiddenPart.length ? prevRef.current : '');
  prevRef.current = noise;

  return (
    <div
      aria-hidden
      className={`absolute inset-0 overflow-hidden pointer-events-none border border-transparent rounded-lg ${textClassName}`}
    >
      <div ref={innerRef} className="whitespace-pre-wrap break-words text-slate-900">
        {before}
        <span className="text-slate-900">{solved}</span>
        <span className="speech-scramble">{noise}</span>
        {after}
      </div>
    </div>
  );
};
