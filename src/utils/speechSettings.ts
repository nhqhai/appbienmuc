import { useCallback, useEffect, useState } from 'react';

/** Cài đặt "Giọng nói & AI" — lưu trên máy (localStorage), dùng chung giữa ô Thêm và bảng Sửa dòng. */
export type SpeechEngineId = 'browser' | 'whisper';
export type WhisperSize = 'tiny' | 'base' | 'small' | 'medium' | 'large';

export interface SpeechSettings {
  /** browser = nhận diện sẵn của Chrome/Edge · whisper = PhoWhisper chạy ngay trên máy. */
  engine: SpeechEngineId;
  whisperSize: WhisperSize;
  /** Bật AI soát lại câu vừa nói (Gemini miễn phí). */
  aiEnabled: boolean;
  /** Khoá API Gemini (Google AI Studio). */
  apiKey: string;
  aiModel: string;
  /** Im lặng bao lâu (ms) thì coi là hết một câu (chỉ dùng cho PhoWhisper). */
  silenceMs: number;
}

export const DEFAULT_SPEECH_SETTINGS: SpeechSettings = {
  engine: 'browser',
  whisperSize: 'small',
  aiEnabled: false,
  apiKey: '',
  aiModel: 'gemini-3.1-flash-lite',
  silenceMs: 800,
};

export const WHISPER_MODELS: Record<WhisperSize, { repo: string; label: string; approxMB: number }> = {
  tiny: { repo: 'huuquyet/PhoWhisper-tiny', label: 'Tiny — nhanh nhất, kém chính xác', approxMB: 40 },
  base: { repo: 'huuquyet/PhoWhisper-base', label: 'Base', approxMB: 80 },
  small: { repo: 'huuquyet/PhoWhisper-small', label: 'Small — cân bằng (nên thử trước)', approxMB: 250 },
  medium: { repo: 'huuquyet/PhoWhisper-medium', label: 'Medium', approxMB: 770 },
  large: { repo: 'huuquyet/PhoWhisper-large', label: 'Large — chính xác nhất, nặng ≈1,5 GB', approxMB: 1500 },
};

const KEY = 'speechSettings';
const EVT = 'speech-settings-change';

function read(): SpeechSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = { ...DEFAULT_SPEECH_SETTINGS, ...JSON.parse(raw) };
      // Bản cũ (v104) dùng Claude có tính phí: bỏ khoá và tên mô hình cũ.
      if (/^claude/i.test(v.aiModel) || /^sk-ant/i.test(v.apiKey)) { v.aiModel = DEFAULT_SPEECH_SETTINGS.aiModel; v.apiKey = ''; v.aiEnabled = false; }
      return v;
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_SPEECH_SETTINGS };
}

let current: SpeechSettings = read();

/** Đọc nhanh (ngoài React) — luôn là bản mới nhất. */
export function getSpeechSettings(): SpeechSettings {
  return current;
}

export function saveSpeechSettings(patch: Partial<SpeechSettings>): void {
  current = { ...current, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* ignore */ }
  window.dispatchEvent(new Event(EVT));
}

export function useSpeechSettings(): [SpeechSettings, (patch: Partial<SpeechSettings>) => void] {
  const [s, setS] = useState<SpeechSettings>(current);
  useEffect(() => {
    const sync = () => setS(current);
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, []);
  const set = useCallback((patch: Partial<SpeechSettings>) => saveSpeechSettings(patch), []);
  return [s, set];
}

/** Mở bảng cài đặt "Giọng nói & AI" (App lắng nghe sự kiện này). */
export const OPEN_SPEECH_SETTINGS_EVT = 'open-speech-settings';
export function openSpeechSettings(): void {
  window.dispatchEvent(new Event(OPEN_SPEECH_SETTINGS_EVT));
}
