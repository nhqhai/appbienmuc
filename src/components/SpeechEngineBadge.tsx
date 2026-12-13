import React from 'react';
import { Settings2 } from 'lucide-react';
import { openSpeechSettings, useSpeechSettings } from '../utils/speechSettings';
import type { WhisperStatus } from '../utils/useWhisperRecognition';

interface Props {
  engine: 'browser' | 'whisper';
  status: WhisperStatus;
  progress: number;
  device: string;
}

/** Dòng nhỏ cạnh nút Mic: đang dùng bộ nhận diện nào + trạng thái (đang tải mô hình / đang nhận dạng) + mở cài đặt "Giọng nói & AI". */
export const SpeechEngineBadge: React.FC<Props> = ({ engine, status, progress, device }) => {
  const [st] = useSpeechSettings();
  let text = engine === 'whisper' ? 'PhoWhisper' : 'Trình duyệt';
  if (engine === 'whisper') {
    if (status === 'loading') text += ` · đang tải mô hình ${progress}%`;
    else if (status === 'transcribing') text += ' · đang nhận dạng…';
    else if (status === 'listening') text += device ? ` · đang nghe (${device})` : ' · đang nghe';
  }
  if (st.aiEnabled && st.apiKey) text += ' + AI';
  return (
    <button
      type="button"
      data-testid="speech-engine-badge"
      onClick={openSpeechSettings}
      className="flex items-center gap-1 text-[10px] text-slate-500 hover:text-indigo-700 cursor-pointer"
      title="Mở cài đặt Giọng nói & AI (chọn PhoWhisper, bật AI soát chữ)"
    >
      <Settings2 className="w-3 h-3" />
      {text}
    </button>
  );
};
