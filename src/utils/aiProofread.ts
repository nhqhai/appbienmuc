import { contentSimilarity, tokens } from './pagePredict';
import type { SpeechSettings } from './speechSettings';

/**
 * AI soát lại câu vừa nói (Gemini, gói miễn phí). Chỉ sửa LỖI NHẬN DIỆN GIỌNG NÓI (sai dấu, đồng âm, tên riêng…),
 * dựa theo các dòng đã nhập trước đó và từ điển của bạn. Không thêm / bỏ ý, không đổi số liệu.
 */
export interface ProofreadContext {
  /** Dòng đã nhập có nội dung gần giống (đối chiếu chính tả, tên riêng, cách viết). */
  similar: string[];
  /** Vài dòng nhập gần nhất (cùng văn phong). */
  recent: string[];
  /** Cặp từ điển Viết "gốc → đã sửa" liên quan tới câu này. */
  hints: [string, string][];
}

interface RowLike { name_part?: string }

export function buildProofreadContext(
  text: string,
  items: RowLike[],
  writeReplacements: Record<string, string>,
): ProofreadContext {
  const q = tokens(text);
  const scored: { t: string; s: number; i: number }[] = [];
  const seen = new Set<string>();
  for (let i = items.length - 1; i >= 0; i--) {
    const t = (items[i].name_part || '').trim();
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    const { score, matched } = contentSimilarity(q, tokens(t));
    if (matched >= 2 && score >= 0.3) scored.push({ t, s: score, i });
  }
  scored.sort((a, b) => b.s - a.s || b.i - a.i);
  const similar = scored.slice(0, 8).map((x) => x.t);
  const sim = new Set(similar);
  const recent: string[] = [];
  for (let i = items.length - 1; i >= 0 && recent.length < 4; i--) {
    const t = (items[i].name_part || '').trim();
    if (t && !sim.has(t) && !recent.includes(t)) recent.push(t);
  }
  const low = ' ' + text.toLowerCase() + ' ';
  const hints: [string, string][] = [];
  for (const [k, v] of Object.entries(writeReplacements || {})) {
    if (hints.length >= 30) break;
    if (k && v && k.toLowerCase() !== v.toLowerCase() && low.includes(k.toLowerCase())) hints.push([k, v]); // bỏ cặp chỉ khác hoa/thường (app tự xử lý)
  }
  return { similar, recent, hints };
}

const SYSTEM = `Bạn là người hiệu đính văn bản hành chính tiếng Việt cho công tác lưu trữ hồ sơ (cột "trích yếu nội dung" của mục lục văn bản).
Nhiệm vụ: nhận một câu vừa được nhận diện từ GIỌNG NÓI và sửa các lỗi do nhận diện sai: sai dấu thanh, từ đồng âm, từ bị tách/dính, tên người, tên địa danh, tên cơ quan, từ viết tắt.
Quy tắc bắt buộc:
- Chỉ sửa lỗi nhận diện. KHÔNG thêm ý, KHÔNG bỏ ý, KHÔNG diễn đạt lại, KHÔNG viết hoa/thường lại theo ý riêng, KHÔNG đổi số liệu, ngày tháng, số hiệu, dấu câu.
- Ưu tiên cách viết đã có ở các "dòng đã nhập trước" (tên riêng, địa danh, thuật ngữ) và các cặp "từ điển".
- Nếu không chắc một chỗ có sai hay không thì GIỮ NGUYÊN chỗ đó.
- Nếu câu đã đúng, trả lại y nguyên.
Chỉ trả về đúng một đối tượng JSON một dòng: {"text":"<câu đã sửa>"} — không giải thích, không thêm chữ nào khác.`;

function buildUser(text: string, ctx: ProofreadContext): string {
  const parts: string[] = [];
  if (ctx.similar.length) parts.push('Các dòng đã nhập trước có nội dung gần giống:\n' + ctx.similar.map((s) => '- ' + s).join('\n'));
  if (ctx.recent.length) parts.push('Vài dòng nhập gần nhất:\n' + ctx.recent.map((s) => '- ' + s).join('\n'));
  if (ctx.hints.length) parts.push('Từ điển (gốc → đúng):\n' + ctx.hints.map(([a, b]) => `- ${a} → ${b}`).join('\n'));
  parts.push('Câu cần soát:\n' + text);
  return parts.join('\n\n');
}

export interface ProofreadResult { ok: boolean; text?: string; error?: string; /** true = hết hạn mức (nên tạm nghỉ gọi AI). */ quota?: boolean }

export const DEFAULT_AI_MODEL = 'gemini-3.1-flash-lite';

/** Gọi Gemini (gói miễn phí của Google AI Studio). Khoá API nhập trong "Giọng nói & AI". */
export async function aiProofread(
  text: string,
  ctx: ProofreadContext,
  st: Pick<SpeechSettings, 'apiKey' | 'aiModel'>,
  signal?: AbortSignal,
): Promise<ProofreadResult> {
  if (!st.apiKey.trim()) return { ok: false, error: 'Chưa nhập khoá API.' };
  const model = (st.aiModel || '').trim() || DEFAULT_AI_MODEL;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': st.apiKey.trim() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: buildUser(text, ctx) }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 400 },
      }),
    });
    if (!res.ok) {
      let msg = '';
      try { msg = (await res.json())?.error?.message || ''; } catch { /* bỏ qua */ }
      if (res.status === 429) return { ok: false, quota: true, error: 'Hết hạn mức AI miễn phí (theo phút hoặc theo ngày). App tạm nghỉ gọi AI một lúc.' };
      if (res.status === 400 && /api key/i.test(msg)) return { ok: false, error: 'Khoá API không đúng.' };
      if (res.status === 403 || res.status === 401) return { ok: false, error: 'Khoá API bị từ chối (kiểm tra khoá hoặc quyền truy cập).' };
      if (res.status === 404) return { ok: false, error: `Không có mô hình "${model}". Hãy kiểm tra tên mô hình.` };
      return { ok: false, error: `AI lỗi ${res.status}${msg ? ': ' + msg.slice(0, 160) : ''}` };
    }
    const data = await res.json();
    const raw: string = (data?.candidates?.[0]?.content?.parts || []).map((c: any) => (typeof c?.text === 'string' ? c.text : '')).join('').trim();
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return { ok: false, error: 'AI trả lời không đúng định dạng.' };
    const obj = JSON.parse(m[0]);
    const out = typeof obj?.text === 'string' ? obj.text.trim() : '';
    if (!out) return { ok: false, error: 'AI trả về rỗng.' };
    return { ok: true, text: out };
  } catch (e: any) {
    if (e?.name === 'AbortError') return { ok: false, error: 'Đã huỷ.' };
    return { ok: false, error: 'Không gọi được AI: ' + String(e?.message || e) };
  }
}

/**
 * Từ "đã quen": mọi chữ có trong các dòng đã nhập + từ điển Viết. Câu chỉ gồm chữ đã quen thì
 * không cần hỏi AI (tiết kiệm hạn mức miễn phí); càng nhập nhiều, càng ít phải gọi AI.
 */
const WORD_RE = /[\p{L}]{2,}/gu;
export function buildKnownWords(items: RowLike[], writeReplacements: Record<string, string>): Set<string> {
  const known = new Set<string>();
  const add = (t: string) => { for (const w of (t.toLowerCase().match(WORD_RE) || [])) known.add(w); };
  for (const it of items) if (it.name_part) add(it.name_part);
  for (const [k, v] of Object.entries(writeReplacements || {})) { add(k); add(v); }
  return known;
}

/** Câu có chữ lạ (chưa từng xuất hiện) → đáng nhờ AI soát. */
export function hasUnfamiliarWord(text: string, known: Set<string>): boolean {
  for (const w of (text.toLowerCase().match(WORD_RE) || [])) if (!known.has(w)) return true;
  return false;
}

/** Chữ số trong chuỗi (để chắc AI không đổi số liệu). */
const digitsOf = (s: string) => (s.match(/\d+/g) || []).join(',');

/** Bản AI sửa có đáng tin để áp vào không (không đổi số, độ dài không lệch quá nhiều). */
export function sanityOk(original: string, fixed: string): boolean {
  if (!fixed || fixed === original) return false;
  if (digitsOf(original) !== digitsOf(fixed)) return false;
  const r = fixed.length / Math.max(1, original.length);
  if (r < 0.7 || r > 1.4) return false;
  // AI chỉ được sửa vài chữ: ít nhất một nửa số chữ phải còn y như cũ (chặn trường hợp AI trả hẳn câu khác).
  return keptRatio(original, fixed) >= 0.5;
}

/** Tỉ lệ chữ giữ nguyên (LCS theo chữ, không phân biệt hoa/thường) trên số chữ nhiều hơn của hai bên. */
export function keptRatio(original: string, fixed: string): number {
  const a = original.toLowerCase().split(/\s+/).filter(Boolean);
  const b = fixed.toLowerCase().split(/\s+/).filter(Boolean);
  const n = a.length, m = b.length;
  if (!n || !m) return 0;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  return dp[0][0] / Math.max(n, m);
}

/**
 * Thay đúng đoạn `original` (vừa chèn) trong ô bằng `fixed` — CHỈ khi đoạn đó còn nguyên trong ô
 * (bạn chưa sửa tay vào). Trả về giá trị mới + vị trí; null = không áp (đã bị sửa / không thấy).
 */
export function applyAiFix(current: string, original: string, fixed: string): { value: string; idx: number } | null {
  const idx = current.lastIndexOf(original);
  if (idx < 0) return null;
  return { value: current.slice(0, idx) + fixed + current.slice(idx + original.length), idx };
}

/**
 * Giữ nguyên hoa/thường của app: những chữ AI chỉ đổi hoa/thường (cùng chữ) thì lấy lại bản gốc,
 * chỉ chữ AI thật sự sửa (khác chữ) mới được áp. So khớp theo từng chữ bằng LCS nên chèn/xoá chữ vẫn đúng.
 */
export function mergeCase(original: string, fixed: string): string {
  const a = original.split(/\s+/).filter(Boolean);
  const b = fixed.split(/\s+/).filter(Boolean);
  const la = a.map((x) => x.toLowerCase());
  const lb = b.map((x) => x.toLowerCase());
  const n = a.length, m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i][j] = la[i] === lb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: string[] = [];
  let i = 0, j = 0;
  while (j < m) {
    if (i < n && la[i] === lb[j]) { out.push(a[i]); i++; j++; }
    else if (i < n && dp[i + 1][j] >= dp[i][j + 1]) i++;
    else { out.push(b[j]); j++; }
  }
  return out.join(' ');
}
