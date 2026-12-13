import { useSpeechRecognition, type SpeechEnhanceOptions, type SpeechRecognitionHook } from './useSpeechRecognition';
import { useWhisperRecognition, type WhisperStatus } from './useWhisperRecognition';
import { useSpeechSettings, type SpeechEngineId } from './speechSettings';

export interface SpeechEngineHook extends SpeechRecognitionHook {
  engine: SpeechEngineId;
  status: WhisperStatus;
  progress: number;
  device: string;
}

/**
 * Chọn bộ nhận diện giọng nói theo cài đặt "Giọng nói & AI": trình duyệt (Web Speech) hoặc PhoWhisper trên máy.
 * Trả về cùng giao diện nên nơi dùng (ô Thêm, bảng Sửa dòng) không phải đổi cách xử lý.
 */
export function useSpeechEngine(
  onResultCallback: ((text: string) => void) | undefined,
  options: SpeechEnhanceOptions,
): SpeechEngineHook {
  const [settings] = useSpeechSettings();
  const useWhisper = settings.engine === 'whisper';

  const browser = useSpeechRecognition(onResultCallback, options);
  const whisper = useWhisperRecognition(onResultCallback, {
    enabled: useWhisper,
    continuous: !!options.continuous,
    size: settings.whisperSize,
    silenceMs: settings.silenceMs,
  });

  if (useWhisper) return { ...whisper, engine: 'whisper' };
  return { ...browser, engine: 'browser', status: browser.isListening ? 'listening' : 'idle', progress: 0, device: '' };
}
