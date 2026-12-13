import { useCallback, useEffect, useRef, useState } from 'react';
import type { SpeechRecognitionHook } from './useSpeechRecognition';
import { getWhisperClient, isHallucination } from './whisperClient';
import { WHISPER_MODELS, type WhisperSize } from './speechSettings';

export type WhisperStatus = 'idle' | 'loading' | 'listening' | 'transcribing';

export interface WhisperHook extends SpeechRecognitionHook {
  status: WhisperStatus;
  /** 0–100 khi đang tải mô hình. */
  progress: number;
  /** Thiết bị đang chạy mô hình, vd "webgpu/q8" hoặc "wasm/q8". */
  device: string;
}

export interface WhisperOptions {
  enabled: boolean;
  continuous: boolean;
  size: WhisperSize;
  silenceMs: number;
}

const RATE = 16000;
const BLOCK = 2048;
const PRE_ROLL_BLOCKS = 3;
const MIN_VOICE_SEC = 0.3;
const MAX_SEG_SEC = 28;

/** Gộp các khối Float32 thành một mảng. */
function concat(blocks: Float32Array[]): Float32Array {
  let n = 0;
  for (const b of blocks) n += b.length;
  const out = new Float32Array(n);
  let o = 0;
  for (const b of blocks) { out.set(b, o); o += b.length; }
  return out;
}

/** Đưa khối âm thanh về 16 kHz (nội suy tuyến tính) nếu trình duyệt không cho tạo AudioContext 16 kHz. */
function resample(input: Float32Array, from: number): Float32Array {
  if (from === RATE) return new Float32Array(input);
  const ratio = from / RATE;
  const len = Math.floor(input.length / ratio);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const f = pos - i0;
    out[i] = input[i0] * (1 - f) + input[i1] * f;
  }
  return out;
}

const rmsOf = (b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < b.length; i++) s += b[i] * b[i];
  return Math.sqrt(s / Math.max(1, b.length));
};

/**
 * Nhận diện giọng nói bằng PhoWhisper chạy trên máy. Cùng giao diện với useSpeechRecognition
 * (isListening / startListening / stopListening / onResultCallback) để thay thế trực tiếp.
 * Cắt câu theo khoảng lặng: nói xong một câu → nhận dạng → gọi onResultCallback với chữ cuối.
 */
export function useWhisperRecognition(
  onResultCallback: ((text: string) => void) | undefined,
  options: WhisperOptions,
): WhisperHook {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<WhisperStatus>('idle');
  const [progress, setProgress] = useState(0);
  const [device, setDevice] = useState('');

  const cbRef = useRef(onResultCallback);
  cbRef.current = onResultCallback;
  const optRef = useRef(options);
  optRef.current = options;

  const runRef = useRef<{
    stop: (flush: boolean) => void;
  } | null>(null);
  const pendingRef = useRef(0);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const listeningRef = useRef(false);

  const isSupported = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof Worker !== 'undefined';

  const refreshStatus = useCallback(() => {
    if (pendingRef.current > 0) setStatus('transcribing');
    else setStatus(listeningRef.current ? 'listening' : 'idle');
  }, []);

  const submit = useCallback((audio: Float32Array) => {
    const client = getWhisperClient();
    pendingRef.current++;
    setStatus('transcribing');
    chainRef.current = chainRef.current.then(async () => {
      try {
        const text = await client.transcribe(audio);
        if (!isHallucination(text)) {
          setTranscript(text);
          cbRef.current?.(text);
        }
      } catch (e: any) {
        setError('PhoWhisper lỗi khi nhận dạng: ' + String(e?.message || e));
      } finally {
        pendingRef.current--;
        refreshStatus();
      }
    });
  }, [refreshStatus]);

  const stopListening = useCallback(() => {
    runRef.current?.stop(true);
    runRef.current = null;
    listeningRef.current = false;
    setIsListening(false);
    setInterimText('');
    refreshStatus();
  }, [refreshStatus]);

  const startListening = useCallback(async () => {
    if (listeningRef.current) return;
    const opt = optRef.current;
    if (!opt.enabled) return;
    setError(null);
    setTranscript('');
    listeningRef.current = true;
    setIsListening(true);

    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let cancelled = false;
    let flushOnStop = true;
    let processor: ScriptProcessorNode | null = null;
    let source: MediaStreamAudioSourceNode | null = null;

    // Cho phép bấm dừng ngay cả khi đang tải mô hình.
    let finalizeNow: () => void = () => {};
    const cleanup = () => {
      try { processor && (processor.onaudioprocess = null); } catch { /* bỏ qua */ }
      try { source?.disconnect(); } catch { /* bỏ qua */ }
      try { processor?.disconnect(); } catch { /* bỏ qua */ }
      try { stream?.getTracks().forEach((t) => t.stop()); } catch { /* bỏ qua */ }
      try { void ctx?.close(); } catch { /* bỏ qua */ }
    };
    runRef.current = {
      stop: (flush) => { cancelled = true; flushOnStop = flush; if (flush) finalizeNow(); cleanup(); },
    };

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (cancelled) { cleanup(); return; }

      // Tải mô hình (lần đầu mất vài phút, các lần sau lấy từ bộ nhớ đệm của trình duyệt).
      const repo = WHISPER_MODELS[opt.size].repo;
      const client = getWhisperClient();
      if (!client.isReady(repo)) {
        setStatus('loading');
        setProgress(0);
        const dev = await client.load(repo, (p) => setProgress(p.total > 0 ? Math.min(99, Math.round((p.loaded / p.total) * 100)) : 0));
        setDevice(dev);
        setProgress(100);
      }
      if (cancelled) { cleanup(); refreshStatus(); return; }
      setStatus(pendingRef.current > 0 ? 'transcribing' : 'listening');

      try { ctx = new AudioContext({ sampleRate: RATE }); } catch { ctx = new AudioContext(); }
      const inRate = ctx.sampleRate;
      source = ctx.createMediaStreamSource(stream);
      processor = ctx.createScriptProcessor(BLOCK, 1, 1);

      let noise = 0.004;
      let speaking = false;
      let voicedSamples = 0;
      let seg: Float32Array[] = [];
      let lastVoiceAt = 0;
      let total = 0;
      const pre: Float32Array[] = [];
      const silenceSamples = () => Math.max(300, optRef.current.silenceMs) * (RATE / 1000);

      const finalize = () => {
        if (!speaking) return;
        const audio = concat(seg);
        const voiced = voicedSamples / RATE;
        speaking = false;
        seg = [];
        voicedSamples = 0;
        setInterimText('');
        if (voiced >= MIN_VOICE_SEC && audio.length > 0) submit(audio);
        // Không "nghe liên tục": xong một câu thì dừng, y như nhận diện của trình duyệt.
        if (!optRef.current.continuous) {
          runRef.current = null;
          cancelled = true;
          cleanup();
          listeningRef.current = false;
          setIsListening(false);
          refreshStatus();
        }
      };
      finalizeNow = () => { if (flushOnStop) finalize(); };

      processor.onaudioprocess = (e) => {
        if (cancelled) return;
        const block = resample(e.inputBuffer.getChannelData(0), inRate);
        total += block.length;
        const rms = rmsOf(block);
        const thr = Math.max(0.012, noise * 3);
        if (!speaking) {
          noise = noise * 0.95 + Math.min(rms, 0.05) * 0.05;
          if (rms > thr) {
            speaking = true;
            seg = [...pre, block];
            voicedSamples = block.length;
            lastVoiceAt = total;
            setInterimText('đang nói ' + total);
          } else {
            pre.push(block);
            if (pre.length > PRE_ROLL_BLOCKS) pre.shift();
          }
          return;
        }
        seg.push(block);
        if (rms > thr) { voicedSamples += block.length; lastVoiceAt = total; setInterimText('đang nói ' + total); }
        const silent = total - lastVoiceAt;
        const segLen = seg.reduce((n, b) => n + b.length, 0);
        if (silent >= silenceSamples() || segLen >= MAX_SEG_SEC * RATE) {
          pre.length = 0;
          finalize();
        }
      };

      source.connect(processor);
      processor.connect(ctx.destination);
    } catch (e: any) {
      cleanup();
      runRef.current = null;
      listeningRef.current = false;
      setIsListening(false);
      setInterimText('');
      const name = e?.name || '';
      if (name === 'NotAllowedError' || name === 'SecurityError') setError('Chưa cho phép dùng micro. Hãy bấm biểu tượng ổ khoá cạnh thanh địa chỉ → cho phép Micro.');
      else if (name === 'NotFoundError') setError('Không tìm thấy micro.');
      else setError('Không khởi động được PhoWhisper: ' + String(e?.message || e));
      refreshStatus();
    }
  }, [refreshStatus, submit]);

  // Đóng ô/bảng → tắt micro.
  useEffect(() => () => { runRef.current?.stop(false); runRef.current = null; }, []);

  return { isSupported, isListening, transcript, interimText, startListening, stopListening, error, status, progress, device };
}
