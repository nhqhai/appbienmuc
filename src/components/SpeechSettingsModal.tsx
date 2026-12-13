import React, { useState } from 'react';
import { X, Mic, Sparkles, Download, CheckCircle2 } from 'lucide-react';
import { useSpeechSettings, WHISPER_MODELS, type WhisperSize } from '../utils/speechSettings';
import { getWhisperClient } from '../utils/whisperClient';
import { aiProofread } from '../utils/aiProofread';
import { AI_DAILY_LIMIT, getAiUsageToday } from '../utils/useAiFix';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

/** Cài đặt "Giọng nói & AI": chọn bộ nhận diện (trình duyệt / PhoWhisper trên máy) và bật AI soát chữ. */
export const SpeechSettingsModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const [st, set] = useSpeechSettings();
  const [dl, setDl] = useState<{ busy: boolean; pct: number; msg: string }>({ busy: false, pct: 0, msg: '' });
  const [aiMsg, setAiMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  if (!isOpen) return null;

  const hasGpu = typeof navigator !== 'undefined' && !!(navigator as any).gpu;
  const model = WHISPER_MODELS[st.whisperSize];
  const secure = typeof window !== 'undefined' && (window.isSecureContext || location.hostname === 'localhost');

  const preload = async () => {
    setDl({ busy: true, pct: 0, msg: 'Đang tải…' });
    try {
      const dev = await getWhisperClient().load(model.repo, (p) =>
        setDl({ busy: true, pct: p.total > 0 ? Math.min(99, Math.round((p.loaded / p.total) * 100)) : 0, msg: 'Đang tải…' }));
      setDl({ busy: false, pct: 100, msg: `Đã sẵn sàng (chạy bằng ${dev || 'CPU'})` });
    } catch (e: any) {
      setDl({ busy: false, pct: 0, msg: 'Lỗi: ' + String(e?.message || e) });
    }
  };

  const testAi = async () => {
    setAiBusy(true);
    setAiMsg(null);
    const r = await aiProofread('quyết dịnh về việc phê duyệt dự án xây dựng cầu nông thôn', { similar: [], recent: [], hints: [] }, st);
    setAiBusy(false);
    setAiMsg(r.ok ? { ok: true, text: `AI hoạt động. Câu thử → "${r.text}"` } : { ok: false, text: r.error || 'Lỗi' });
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto" data-testid="speech-settings">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 sticky top-0 bg-white">
          <h3 className="font-bold text-slate-800 flex items-center gap-2"><Mic className="w-4 h-4 text-indigo-600" /> Giọng nói &amp; AI</h3>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-slate-100 cursor-pointer" title="Đóng"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-4 space-y-5 text-sm text-slate-700">
          {/* ===== Bộ nhận diện ===== */}
          <section className="space-y-2">
            <div className="font-semibold text-slate-800">1. Bộ nhận diện giọng nói</div>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="radio" name="eng" className="mt-1 accent-indigo-600" checked={st.engine === 'browser'} onChange={() => set({ engine: 'browser' })} />
              <span><b>Trình duyệt</b> (Google/Edge, cần mạng) — chữ hiện ngay lúc nói, nhưng có giới hạn và hay sai tên riêng.</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="radio" name="eng" className="mt-1 accent-indigo-600" checked={st.engine === 'whisper'} onChange={() => set({ engine: 'whisper' })} data-testid="engine-whisper" />
              <span><b>PhoWhisper chạy trên máy</b> — miễn phí, không giới hạn giờ nói. Chữ hiện <i>sau khi nói xong một câu</i> (ngắt câu khi im lặng).</span>
            </label>

            {st.engine === 'whisper' && (
              <div className="ml-6 space-y-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-2">
                  <span className="shrink-0">Mô hình:</span>
                  <select
                    className="flex-1 border border-slate-300 rounded px-2 py-1 bg-white"
                    value={st.whisperSize}
                    onChange={(e) => { set({ whisperSize: e.target.value as WhisperSize }); setDl({ busy: false, pct: 0, msg: '' }); }}
                  >
                    {(Object.keys(WHISPER_MODELS) as WhisperSize[]).map((k) => (
                      <option key={k} value={k}>{WHISPER_MODELS[k].label} (≈{WHISPER_MODELS[k].approxMB} MB)</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <span className="shrink-0">Hết câu sau im lặng:</span>
                  <input type="range" min={400} max={2000} step={100} value={st.silenceMs} onChange={(e) => set({ silenceMs: Number(e.target.value) })} className="flex-1 accent-indigo-600" />
                  <span className="w-16 text-right tabular-nums">{(st.silenceMs / 1000).toFixed(1)} giây</span>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" disabled={dl.busy} onClick={preload}
                    className="px-3 py-1.5 rounded bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer">
                    <Download className="w-3.5 h-3.5" /> Tải sẵn mô hình
                  </button>
                  {dl.busy && <span className="tabular-nums">{dl.pct}%</span>}
                  {!dl.busy && dl.msg && <span className={dl.msg.startsWith('Lỗi') ? 'text-rose-600' : 'text-emerald-700 flex items-center gap-1'}>{!dl.msg.startsWith('Lỗi') && <CheckCircle2 className="w-3.5 h-3.5" />}{dl.msg}</span>}
                </div>
                <ul className="text-xs text-slate-500 list-disc ml-4 space-y-0.5">
                  <li>Lần đầu phải tải mô hình từ internet (một lần, sau đó lưu trong trình duyệt). Dung lượng ghi ở trên là <b>ước lượng</b>.</li>
                  <li>Máy {hasGpu ? <b className="text-emerald-700">có WebGPU</b> : <b className="text-amber-700">không có WebGPU</b>} → {hasGpu ? 'chạy bằng card đồ hoạ (nhanh).' : 'chạy bằng CPU (chậm hơn, nên dùng mô hình nhỏ).'}</li>
                  {!secure && <li className="text-rose-600">Trang đang mở kiểu file:// hoặc http thường — micro và mô hình chỉ chạy được qua https:// hoặc http://localhost.</li>}
                </ul>
              </div>
            )}
          </section>

          {/* ===== AI ===== */}
          <section className="space-y-2">
            <div className="font-semibold text-slate-800 flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-amber-500" /> 2. AI soát lại câu vừa nói (Gemini — miễn phí)</div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="accent-indigo-600" checked={st.aiEnabled} onChange={(e) => set({ aiEnabled: e.target.checked })} data-testid="ai-enabled" />
              Bật AI soát chữ sau mỗi câu nói
            </label>
            {st.aiEnabled && (
              <div className="ml-6 space-y-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="p-2 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <b>Lưu ý riêng tư:</b> gói miễn phí của Google cho phép Google dùng nội dung gửi lên để cải thiện sản phẩm và người duyệt có thể đọc.
                  Google khuyến cáo <b>không gửi thông tin nhạy cảm / cá nhân</b>. Câu trích yếu có tên người, địa chỉ thì cân nhắc trước khi bật.
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-24 shrink-0">Khoá API:</span>
                  <input type="password" autoComplete="off" spellCheck={false} placeholder="AIza…" value={st.apiKey}
                    onChange={(e) => set({ apiKey: e.target.value })} className="flex-1 border border-slate-300 rounded px-2 py-1 bg-white" data-testid="ai-key" />
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-24 shrink-0">Tên mô hình:</span>
                  <input type="text" value={st.aiModel} onChange={(e) => set({ aiModel: e.target.value })} className="flex-1 border border-slate-300 rounded px-2 py-1 bg-white" />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" disabled={aiBusy || !st.apiKey.trim()} onClick={testAi}
                    className="px-3 py-1.5 rounded bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50 cursor-pointer">Thử kết nối AI</button>
                  {aiMsg && <span className={aiMsg.ok ? 'text-emerald-700 text-xs' : 'text-rose-600 text-xs'}>{aiMsg.text}</span>}
                </div>
                <div className="text-xs text-slate-600" data-testid="ai-usage">Hôm nay đã gọi AI: <b>{getAiUsageToday()}</b> / {AI_DAILY_LIMIT} lượt (hạn mức miễn phí khoảng 500 lượt/ngày).</div>
                <ul className="text-xs text-slate-500 list-disc ml-4 space-y-0.5">
                  <li>Lấy khoá miễn phí: vào <b>aistudio.google.com</b> → đăng nhập Google → "Get API key". Không cần thẻ.</li>
                  <li>App <b>chỉ hỏi AI khi câu có chữ lạ</b> (chưa từng xuất hiện ở các dòng đã nhập hay từ điển) nên không tốn lượt cho câu quen. Càng nhập nhiều, càng ít gọi AI.</li>
                  <li>AI chỉ sửa <b>lỗi nhận diện</b> (sai dấu, đồng âm, tên riêng) dựa trên các dòng đã nhập giống nhau và từ điển của bạn; không đổi số liệu, không đổi hoa/thường.</li>
                  <li>Chỗ AI sửa luôn hiện thông báo "AI sửa: … → …" và nằm trong thanh sửa tự động. Đoạn bạn đã sửa tay thì AI không đụng tới.</li>
                  <li>Khoá API lưu <b>ngay trên trình duyệt này</b>. Chỉ dùng trên máy của bạn.</li>
                  <li>Gói miễn phí có thể bị Google đổi hạn mức bất cứ lúc nào; hết hạn mức thì app tạm nghỉ gọi AI, phần còn lại vẫn chạy bình thường.</li>
                </ul>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
