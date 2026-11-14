import { useState, useEffect, useRef, useCallback } from 'react';
import { speechEnhance } from './speechEnhance';

interface IWindow extends Window {
  SpeechRecognition?: any;
  webkitSpeechRecognition?: any;
}

// ===== Tuỳ chọn "Nghe liên tục" (lưu lại, dùng chung giữa các ô nhập) =====
const CONT_KEY = 'speechContinuous';
const CONT_EVT = 'speech-continuous-change';
let contValue = false;
try { contValue = localStorage.getItem(CONT_KEY) === '1'; } catch { /* ignore */ }

/** [đang bật nghe liên tục?, đổi giá trị]. Giá trị được nhớ lại và đồng bộ giữa FastInputBar và bảng Sửa dòng. */
export function useContinuousSpeechPref(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState<boolean>(contValue);
  useEffect(() => {
    const sync = () => setV(contValue);
    window.addEventListener(CONT_EVT, sync);
    return () => window.removeEventListener(CONT_EVT, sync);
  }, []);
  const set = useCallback((next: boolean) => {
    contValue = next;
    try { localStorage.setItem(CONT_KEY, next ? '1' : '0'); } catch { /* ignore */ }
    setV(next);
    window.dispatchEvent(new Event(CONT_EVT));
  }, []);
  return [v, set];
}

export interface SpeechRecognitionHook {
  isSupported: boolean;
  isListening: boolean;
  transcript: string;
  /** Chữ đang nghe dở (chỉ có giá trị ở chế độ nâng cao, còn lại luôn ''). */
  interimText: string;
  startListening: () => void;
  stopListening: () => void;
  error: string | null;
}

/**
 * Tuỳ chọn nâng cao — chỉ có tác dụng khi `enhanced = true`. Không truyền
 * options → hook chạy y hệt phiên bản cũ.
 */
export interface SpeechEnhanceOptions {
  enhanced?: boolean;
  /** Trả về ngữ cảnh mới nhất (từ điển nói + cụm gợi ý) tại thời điểm cần dùng. */
  getContext?: () => { replacements: Record<string, string>; terms: string[] };
  /**
   * Gọi MỖI KHI có chữ đang nghe dở (kết quả tạm). Dùng để ghi chữ thẳng vào ô nhập.
   * Khi nghe xong, `onResultCallback` được gọi với bản cuối để thay lại đoạn chữ tạm.
   */
  onInterim?: (text: string) => void;
  /**
   * Nghe liên tục: không tự dừng sau mỗi câu, chỉ dừng khi bấm Mic/F2 lần nữa,
   * hoặc khi trình duyệt tự ngắt (im lặng quá lâu, mất mạng...). Áp dụng từ LẦN BẤM MIC SAU.
   */
  continuous?: boolean;
}

export function useSpeechRecognition(
  onResultCallback?: (text: string) => void,
  options?: SpeechEnhanceOptions
): SpeechRecognitionHook {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const onResultCallbackRef = useRef(onResultCallback);
  onResultCallbackRef.current = onResultCallback;

  // ----- Chế độ nâng cao  -----
  const enhanced = !!options?.enhanced && speechEnhance.available;
  const enhancedRef = useRef(enhanced);
  enhancedRef.current = enhanced;
  const getContextRef = useRef(options?.getContext);
  getContextRef.current = options?.getContext;
  const onInterimRef = useRef(options?.onInterim);
  onInterimRef.current = options?.onInterim;
  const continuousRef = useRef(!!options?.continuous);
  continuousRef.current = !!options?.continuous;
  // Chỉ số kết quả cuối đã xử lý (chế độ liên tục: một phiên trả nhiều kết quả cuối, mỗi cái chỉ xử lý 1 lần).
  const lastFinalIdxRef = useRef(-1);
  // Chữ tạm gần nhất chưa có kết quả cuối. Nếu phiên nghe kết thúc mà không có kết quả cuối
  // (mất mạng, bị ngắt…), chữ tạm này được chốt như kết quả cuối để không mất chữ đã hiện trong ô.
  const pendingInterimRef = useRef('');
  const isListeningRef = useRef(false);
  const localRetriedRef = useRef(false);
  const phrasesDisabledRef = useRef(false);
  const biasKeyRef = useRef('');

  const isSupported = typeof window !== 'undefined' && 
    Boolean((window as unknown as IWindow).SpeechRecognition || (window as unknown as IWindow).webkitSpeechRecognition);

  useEffect(() => {
    if (!isSupported) return;

    const SpeechRecognitionClass = 
      (window as unknown as IWindow).SpeechRecognition || (window as unknown as IWindow).webkitSpeechRecognition;

    const recognition = new SpeechRecognitionClass();
    recognition.lang = 'vi-VN';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    // Trình duyệt nào hỗ trợ (vd Chrome 151+) thì để engine tự suy ra dấu câu; không hỗ trợ → bỏ qua.
    try {
      if ('unspokenPunctuation' in recognition) recognition.unspokenPunctuation = true;
    } catch { /* ignore */ }

    if (enhancedRef.current) {
      recognition.lang = speechEnhance.lang;
      recognition.interimResults = true;                    // thấy chữ ngay khi đang nói
      recognition.maxAlternatives = speechEnhance.maxAlternatives; // nhận nhiều phương án để chọn
      // Bật nhận diện trên máy nếu có (bất đồng bộ; chưa xong thì lần này vẫn dùng mạng như cũ).
      speechEnhance.prepareRecognition(recognition, SpeechRecognitionClass).catch(() => {});
    }

    recognition.onstart = () => {
      isListeningRef.current = true;
      setIsListening(true);
      setError(null);
      setInterimText('');
      pendingInterimRef.current = '';
      lastFinalIdxRef.current = -1;
    };

    recognition.onresult = (event: any) => {
      if (enhancedRef.current) {
        const results = event.results;
        if (!results || !results.length) return;
        const startIdx = Math.max(0, Number(event.resultIndex) || 0);

        // 1) Các kết quả CUỐI mới (không liên tục: đúng 1 cái; liên tục: có thể nhiều cái, mỗi cái xử lý 1 lần).
        for (let i = startIdx; i < results.length; i++) {
          const res = results[i];
          if (!res || !res.isFinal || i <= lastFinalIdxRef.current) continue;
          lastFinalIdxRef.current = i;
          setInterimText('');
          pendingInterimRef.current = '';
          const alts: Array<{ transcript: string; confidence: number }> = [];
          for (let j = 0; j < res.length; j++) {
            const t = String(res[j]?.transcript ?? '').trim();
            if (t) alts.push({ transcript: t, confidence: Number(res[j]?.confidence ?? 0) });
          }
          if (!alts.length) continue;
          let chosen = alts[0].transcript;
          try {
            const ctx = getContextRef.current?.() ?? { replacements: {}, terms: [] };
            chosen = speechEnhance.pickBestAlternative(alts, ctx) || chosen;
          } catch {
            // lỗi chọn phương án → dùng phương án đầu như cũ
          }
          const cleanText = chosen.trim();
          if (cleanText) {
            setTranscript(cleanText);
            if (onResultCallbackRef.current) onResultCallbackRef.current(cleanText);
          }
        }

        // 2) Chữ tạm của kết quả cuối cùng (nếu chưa chốt).
        const last = results[results.length - 1];
        if (last && !last.isFinal) {
          // Kết quả tạm: chỉ để hiển thị, KHÔNG chèn vào ô nhập.
          const interim = String(last[0]?.transcript ?? '').trim();
          setInterimText(interim);
          pendingInterimRef.current = interim;
          if (interim && onInterimRef.current) {
            try { onInterimRef.current(interim); } catch { /* chữ tạm chỉ để hiển thị */ }
          }
        }
        return;
      }

      // ----- Luồng cũ (không đổi) -----
      const speechResult = event.results?.[0]?.[0]?.transcript;
      if (speechResult) {
        const cleanText = speechResult.trim();
        setTranscript(cleanText);
        if (onResultCallbackRef.current) {
          onResultCallbackRef.current(cleanText);
        }
      }
    };

    recognition.onerror = (event: any) => {
      isListeningRef.current = false;
      setIsListening(false);
      setInterimText('');

      // gói tiếng Việt trên máy chưa dùng được → tắt processLocally và thử lại 1 lần, không báo lỗi.
      if (
        enhancedRef.current &&
        event.error === 'language-not-supported' &&
        recognition.processLocally &&
        !localRetriedRef.current
      ) {
        localRetriedRef.current = true;
        try { recognition.processLocally = false; } catch { /* ignore */ }
        setTimeout(() => {
          try { recognition.start(); } catch { /* ignore */ }
        }, 100);
        return;
      }

      // engine không hỗ trợ cụm gợi ý (đang dùng mạng, không chạy trên máy) →
      // xoá phrases, ghi nhớ là không dùng nữa, thử lại 1 lần, không báo lỗi.
      if (enhancedRef.current && event.error === 'phrases-not-supported' && !phrasesDisabledRef.current) {
        phrasesDisabledRef.current = true;
        try { recognition.phrases = []; } catch { /* ignore */ }
        setTimeout(() => {
          try { recognition.start(); } catch { /* ignore */ }
        }, 100);
        return;
      }

      // ✅ Log chi tiết để debug
      console.error('[SpeechRecognition] Error:', event.error, event.message || '');
      
      let errText = 'Lỗi nhận diện giọng nói.';
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        errText = 'Vui lòng cho phép trình duyệt truy cập Micro để sử dụng tính năng này.';
      } else if (event.error === 'no-speech') {
        errText = 'Không nghe thấy giọng nói. Vui lòng nói to và rõ hơn.';
      } else if (event.error === 'network') {
        errText = 'Lỗi mạng kết nối Google Speech. Thử VPN hoặc đổi DNS 8.8.8.8.';
      } else if (event.error === 'aborted') {
        // User tự abort → không báo lỗi
        return;
      } else if (event.error === 'audio-capture') {
        errText = 'Không tìm thấy Micro. Kiểm tra kết nối thiết bị.';
      } else if (enhancedRef.current && event.error) {
        // Chỉ hiện kèm mã lỗi để chẩn đoán.
        errText = `Lỗi nhận diện giọng nói (${event.error}).`;
      }
      setError(errText);
    };

    recognition.onend = () => {
      isListeningRef.current = false;
      setIsListening(false);
      setInterimText('');
      // Chốt chữ tạm còn sót (không có kết quả cuối) để bản đã sửa lỗi thay lại đúng đoạn đó.
      const pending = pendingInterimRef.current;
      pendingInterimRef.current = '';
      if (pending && enhancedRef.current && onResultCallbackRef.current) {
        setTranscript(pending);
        onResultCallbackRef.current(pending);
      }
    };

    recognitionRef.current = recognition;

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, [isSupported]);

  const startListening = useCallback(() => {
    setError(null);
    if (!isSupported) {
      setError('Trình duyệt không hỗ trợ Web Speech API. Vui lòng dùng Chrome hoặc Edge.');
      return;
    }
    const rec = recognitionRef.current;
    if (!rec) return;
    // Nghe liên tục chỉ ở chế độ nâng cao; đặt TRƯỚC khi start.
    try { rec.continuous = enhancedRef.current && continuousRef.current; } catch { /* ignore */ }

    // ===== bắt đầu NGAY, không abort + chờ 150ms khi chưa có phiên nào đang chạy =====
    if (enhancedRef.current) {
      try {
        // Cập nhật danh sách cụm gợi ý (chỉ gán lại khi nội dung thay đổi).
        const ctx = getContextRef.current?.();
        if (ctx && !phrasesDisabledRef.current && rec.processLocally === true) {
          const key = Object.values(ctx.replacements || {}).join('|') + '#' + (ctx.terms || []).join('|');
          if (key !== biasKeyRef.current) {
            speechEnhance.applyBiasPhrases(rec, ctx);
            biasKeyRef.current = key;
          }
        }
      } catch {
        // ignore — gợi ý chỉ là tăng cường
      }

      const startWithFallback = () => {
        try {
          rec.start();
        } catch (e: any) {
          // Đã có phiên đang chạy → abort rồi thử lại như cách cũ.
          try { rec.abort(); } catch { /* ignore */ }
          setTimeout(() => {
            try { rec.start(); } catch (e2: any) {
              console.error('[SpeechRecognition] Start error:', e2);
            }
          }, 150);
        }
      };

      if (isListeningRef.current) {
        // Phiên cũ chưa kết thúc hẳn → giữ cách an toàn (abort + chờ).
        try { rec.abort(); } catch { /* ignore */ }
        setTimeout(() => {
          try { rec.start(); } catch (e: any) {
            console.error('[SpeechRecognition] Start error:', e);
          }
        }, 150);
      } else {
        startWithFallback();
      }
      return;
    }

    // ----- Luồng cũ (không đổi) -----
    try {
      rec.abort();
      // ✅ Delay 150ms trước khi start — fix lỗi network do abort quá nhanh
      setTimeout(() => {
        try {
          recognitionRef.current?.start();
        } catch (e: any) {
          console.error('[SpeechRecognition] Start error:', e);
        }
      }, 150);
    } catch (e: any) {
      console.error('[SpeechRecognition] Abort error:', e);
    }
  }, [isSupported]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsListening(false);
  }, []);

  return {
    isSupported,
    isListening,
    transcript,
    interimText,
    startListening,
    stopListening,
    error,
  };
}
