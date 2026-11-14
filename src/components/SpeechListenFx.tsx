import React, { useEffect, useRef, useState } from 'react';

/**
 * Hiệu ứng khi đang nhập bằng giọng nói — chỉ nằm trên/quanh viền ô, KHÔNG đè lên chữ.
 *  1. Viền phản ứng theo lời nói: sáng + chạy nhanh khi engine nhận được chữ mới, dịu xuống khi im.
 *  2. Thẻ trạng thái vắt ngang viền trên: "Sẵn sàng" → "Đang nghe" → "Hoàn tất" + giờ + 3 vạch sóng.
 * Đặt BÊN TRONG phần tử bọc ô nhập (phần tử đó phải có class `relative`).
 */
const LEAVE_MS = 1100; // giữ thẻ "Hoàn tất" thêm một nhịp rồi mới mờ đi
const TALK_HOLD_MS = 1200; // im quá khoảng này thì coi như "đang chờ"

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

interface Props {
  active: boolean;
  /** Chữ tạm engine nghe được — đổi là biết người dùng đang nói. */
  interimText: string;
}

export const SpeechListenFx: React.FC<Props> = ({ active, interimText }) => {
  const [mounted, setMounted] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [talking, setTalking] = useState(false);
  const [flash, setFlash] = useState(0);
  const [secs, setSecs] = useState(0);
  const talkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Vào / ra (thẻ ở lại hiện "Hoàn tất" một nhịp thay vì biến mất đột ngột).
  useEffect(() => {
    if (active) {
      setLeaving(false);
      setMounted(true);
      return;
    }
    if (!mounted) return;
    setLeaving(true);
    setTalking(false);
    const t = setTimeout(() => { setMounted(false); setLeaving(false); }, LEAVE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Bộ đếm thời gian nghe.
  useEffect(() => {
    if (!active) return;
    setSecs(0);
    const start = Date.now();
    const id = setInterval(() => setSecs(Math.floor((Date.now() - start) / 1000)), 500);
    return () => clearInterval(id);
  }, [active]);

  // Có chữ tạm mới = đang nói → viền sáng lên một nhịp, giữ trạng thái "đang nói" thêm một lúc.
  useEffect(() => {
    if (!active || !interimText) return;
    setTalking(true);
    setFlash((n) => n + 1);
    if (talkTimer.current) clearTimeout(talkTimer.current);
    talkTimer.current = setTimeout(() => setTalking(false), TALK_HOLD_MS);
  }, [interimText, active]);
  useEffect(() => () => { if (talkTimer.current) clearTimeout(talkTimer.current); }, []);

  if (!mounted) return null;

  return (
    <div
      aria-hidden
      className={`sfx absolute inset-0 z-20 pointer-events-none rounded-lg ${leaving ? 'sfx-leaving' : ''}`}
      data-talking={talking}
    >
      <span className="sfx-glow" />
      <span className="sfx-ring" />
      {flash > 0 && <span key={flash} className="sfx-flash" />}

      <span className="sfx-tag">
        <span className="sfx-dot" />
        <span>{leaving ? 'Hoàn tất' : talking ? 'Đang nghe' : 'Sẵn sàng'}</span>
        <span className="sfx-time">{fmt(secs)}</span>
        <span className="sfx-bars">
          <i style={{ animationDelay: '0ms' }} />
          <i style={{ animationDelay: '140ms' }} />
          <i style={{ animationDelay: '280ms' }} />
        </span>
      </span>
    </div>
  );
};
