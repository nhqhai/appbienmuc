/// <reference lib="webworker" />
/**
 * Web Worker chạy PhoWhisper (Transformers.js) — tách khỏi giao diện để không làm đơ app.
 * Thư viện chỉ được tải khi bạn thật sự bật PhoWhisper (import động).
 */
// Chạy bằng file ORT có sẵn trong app (không phụ thuộc mạng/CDN khi khởi động bộ chạy mô hình).
import ortMjsUrl from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasmUrl from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm?url';

type InMsg =
  | { type: 'load'; repo: string }
  | { type: 'transcribe'; id: number; audio: Float32Array };

let pipe: any = null;
let loadedRepo = '';
let loading: Promise<void> | null = null;

const post = (m: unknown) => (self as unknown as Worker).postMessage(m);

async function load(repo: string) {
  if (pipe && loadedRepo === repo) { post({ type: 'ready', device: (pipe as any).__device }); return; }
  if (loading) { await loading; if (loadedRepo === repo) return; }
  loading = (async () => {
    const tf: any = await import('@huggingface/transformers');
    tf.env.allowLocalModels = false;
    tf.env.useBrowserCache = true;
    try {
      tf.env.backends.onnx.wasm.wasmPaths = {
        mjs: new URL(ortMjsUrl, self.location.href).href,
        wasm: new URL(ortWasmUrl, self.location.href).href,
      };
    } catch { /* để thư viện tự chọn đường dẫn mặc định */ }
    const files: Record<string, { loaded: number; total: number }> = {};
    const progress_callback = (p: any) => {
      if (p?.status === 'progress' && p.file) {
        files[p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
        let l = 0, t = 0;
        for (const f of Object.values(files)) { l += f.loaded; t += f.total; }
        post({ type: 'progress', loaded: l, total: t });
      }
    };
    // Thử lần lượt: GPU (WebGPU) nén 8-bit → CPU (WASM) nén 8-bit → CPU mặc định.
    const hasGpu = typeof (self as any).navigator !== 'undefined' && !!(self as any).navigator.gpu;
    const attempts: { device: string; dtype?: any }[] = [];
    if (hasGpu) attempts.push({ device: 'webgpu', dtype: 'q8' });
    attempts.push({ device: 'wasm', dtype: 'q8' });
    attempts.push({ device: 'wasm', dtype: 'fp32' }); // kho mô hình không có bản nén 8-bit thì thử bản đầy đủ
    const errs: string[] = [];
    for (const a of attempts) {
      try {
        const opts: any = { device: a.device, progress_callback };
        if (a.dtype) opts.dtype = a.dtype;
        const p = await tf.pipeline('automatic-speech-recognition', repo, opts);
        (p as any).__device = a.device + (a.dtype ? '/' + a.dtype : '');
        pipe = p;
        loadedRepo = repo;
        post({ type: 'ready', device: (p as any).__device });
        return;
      } catch (e: any) {
        errs.push(`${a.device}/${a.dtype || 'mặc định'}: ${String(e?.message || e).slice(0, 160)}`);
        pipe = null;
      }
    }
    throw new Error('Không tải được mô hình. ' + errs.join(' | '));
  })();
  try { await loading; } finally { loading = null; }
}

self.onmessage = async (ev: MessageEvent<InMsg>) => {
  const m = ev.data;
  try {
    if (m.type === 'load') {
      await load(m.repo);
    } else if (m.type === 'transcribe') {
      if (!pipe) throw new Error('Mô hình chưa tải xong');
      const out = await pipe(m.audio, { language: 'vi', task: 'transcribe', chunk_length_s: 30 });
      const text = Array.isArray(out) ? out.map((o: any) => o.text).join(' ') : out?.text || '';
      post({ type: 'result', id: m.id, text: String(text).trim() });
    }
  } catch (e: any) {
    post({ type: 'error', id: (m as any).id, message: String(e?.message || e) });
  }
};
