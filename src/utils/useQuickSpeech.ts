import { useState, useRef, useCallback, useEffect } from 'react';

// Micro "đọc nhanh" cho các ô ngắn (Số VB, Ngày/Tháng/Năm): bấm 1 lần → nói 1 câu → trả về các phương án nghe được.
// Độc lập với micro của ô Trích yếu (không dùng từ điển nói, không phím tắt).

interface IWindow extends Window {
  SpeechRecognition?: any;
  webkitSpeechRecognition?: any;
}

const stoppers = new Set<() => void>();
/** Dừng mọi micro nhanh đang nghe (gọi trước khi bật micro Trích yếu để 2 bên không giành nhau). */
export function stopAllQuickSpeech() {
  stoppers.forEach((s) => { try { s(); } catch { /* ignore */ } });
}

export function useQuickSpeech(
  onAlternatives: (alts: string[]) => void,
  onProblem?: (message: string) => void
) {
  const [isListening, setIsListening] = useState(false);
  const recRef = useRef<any>(null);
  const cbRef = useRef(onAlternatives);
  cbRef.current = onAlternatives;
  const errRef = useRef(onProblem);
  errRef.current = onProblem;

  const isSupported = typeof window !== 'undefined' &&
    Boolean((window as unknown as IWindow).SpeechRecognition || (window as unknown as IWindow).webkitSpeechRecognition);

  const stop = useCallback(() => {
    try { recRef.current?.stop(); } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    stoppers.add(stop);
    return () => { stoppers.delete(stop); try { recRef.current?.abort(); } catch { /* ignore */ } };
  }, [stop]);

  const toggle = useCallback(() => {
    if (!isSupported) {
      errRef.current?.('Trình duyệt không hỗ trợ nhận diện giọng nói. Hãy mở bằng Microsoft Edge hoặc Google Chrome.');
      return;
    }
    if (recRef.current) { stop(); return; }

    stopAllQuickSpeech(); // dừng micro nhanh khác (nếu có)
    const Ctor = (window as unknown as IWindow).SpeechRecognition || (window as unknown as IWindow).webkitSpeechRecognition;
    const rec = new Ctor();
    rec.lang = 'vi-VN';
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 5;
    let got = false;

    rec.onstart = () => setIsListening(true);
    rec.onresult = (ev: any) => {
      const res = ev.results?.[0];
      if (!res) return;
      const alts: string[] = [];
      for (let i = 0; i < res.length; i++) {
        const t = String(res[i]?.transcript || '').trim();
        if (t) alts.push(t);
      }
      if (alts.length) { got = true; cbRef.current(alts); }
    };
    rec.onerror = (ev: any) => {
      const code = ev?.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        errRef.current?.('Chưa được cấp quyền micro. Hãy bấm "Cho phép" khi trình duyệt hỏi.');
      } else if (code === 'network') {
        errRef.current?.('Nhận diện giọng nói cần kết nối Internet.');
      } else if (code === 'audio-capture') {
        errRef.current?.('Không tìm thấy micro.');
      } else if (code === 'no-speech') {
        errRef.current?.('Không nghe thấy tiếng nói. Hãy thử lại.');
        got = true; // đã báo rồi, onend khỏi báo thêm
      }
    };
    rec.onend = () => {
      recRef.current = null;
      setIsListening(false);
    };
    recRef.current = rec;
    try { rec.start(); } catch { recRef.current = null; setIsListening(false); }
  }, [isSupported, stop]);

  return { isSupported, isListening, toggle };
}
