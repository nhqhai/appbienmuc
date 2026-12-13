/**
 * Máy khách PhoWhisper dùng chung cho cả ô Thêm lẫn bảng Sửa dòng: chỉ MỘT worker + MỘT mô hình trong bộ nhớ.
 * Có "cổng thử" window.__whisperTestClient để kiểm thử tự động mà không cần tải mô hình thật.
 */
export interface WhisperProgress { loaded: number; total: number }

export interface WhisperClientApi {
  /** Tải (hoặc dùng lại) mô hình. onProgress nhận số byte đã tải / tổng. Trả về thiết bị đang chạy. */
  load(repo: string, onProgress?: (p: WhisperProgress) => void): Promise<string>;
  /** Nhận dạng một đoạn âm thanh 16 kHz mono. Các lệnh được xếp hàng, trả về theo đúng thứ tự gửi. */
  transcribe(audio: Float32Array): Promise<string>;
  isReady(repo: string): boolean;
}

class RealClient implements WhisperClientApi {
  private worker: Worker | null = null;
  private seq = 1;
  private pending = new Map<number, { res: (t: string) => void; rej: (e: Error) => void }>();
  private loadWaiter: { res: (d: string) => void; rej: (e: Error) => void; onProgress?: (p: WhisperProgress) => void } | null = null;
  private readyRepo = '';
  private device = '';

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('./whisperWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<any>) => {
      const m = ev.data;
      if (m.type === 'progress') this.loadWaiter?.onProgress?.({ loaded: m.loaded, total: m.total });
      else if (m.type === 'ready') { this.device = m.device || ''; const lw = this.loadWaiter; this.loadWaiter = null; lw?.res(this.device); }
      else if (m.type === 'result') { const p = this.pending.get(m.id); this.pending.delete(m.id); p?.res(m.text); }
      else if (m.type === 'error') {
        if (m.id != null && this.pending.has(m.id)) { const p = this.pending.get(m.id)!; this.pending.delete(m.id); p.rej(new Error(m.message)); }
        else { const lw = this.loadWaiter; this.loadWaiter = null; lw?.rej(new Error(m.message)); }
      }
    };
    w.onerror = (e) => {
      const lw = this.loadWaiter; this.loadWaiter = null;
      lw?.rej(new Error(e.message || 'Lỗi worker'));
    };
    this.worker = w;
    return w;
  }

  isReady(repo: string) { return this.readyRepo === repo; }

  load(repo: string, onProgress?: (p: WhisperProgress) => void): Promise<string> {
    if (this.readyRepo === repo) return Promise.resolve(this.device);
    return new Promise((res, rej) => {
      const w = this.ensureWorker();
      this.loadWaiter = {
        res: (d) => { this.readyRepo = repo; res(d); },
        rej,
        onProgress,
      };
      w.postMessage({ type: 'load', repo });
    });
  }

  transcribe(audio: Float32Array): Promise<string> {
    return new Promise((res, rej) => {
      const w = this.ensureWorker();
      const id = this.seq++;
      this.pending.set(id, { res, rej });
      w.postMessage({ type: 'transcribe', id, audio }, [audio.buffer]);
    });
  }
}

let real: RealClient | null = null;

export function getWhisperClient(): WhisperClientApi {
  const t = (window as any).__whisperTestClient as WhisperClientApi | undefined;
  if (t) return t;
  if (!real) real = new RealClient();
  return real;
}

/** Whisper hay bịa chữ khi gặp im lặng/tiếng ồn — các câu "ma" quen thuộc này bị bỏ. */
const HALLUCINATIONS = [
  /đăng ký (kênh|ủng hộ)/i,
  /subscribe/i,
  /ghiền mì gõ/i,
  /hẹn gặp lại các bạn/i,
  /cảm ơn các bạn đã (theo dõi|xem)/i,
  /like (và|&) share/i,
];
export function isHallucination(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (/^[\s.,…\-–—!?]+$/.test(t)) return true;
  return HALLUCINATIONS.some((r) => r.test(t));
}
