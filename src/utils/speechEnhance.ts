// ============================================================
// ✅ TĂNG CƯỜNG NHẬN DIỆN GIỌNG NÓI (đang thử nghiệm)
//
// Gồm:
//  1. pickBestAlternative : chọn phương án nghe tốt nhất theo từ điển/từ khoá.
//  2. buildBiasPhrases    : sinh danh sách từ gợi ý (contextual biasing).
//  3. prepareRecognition  : bật nhận diện trên máy (processLocally) nếu có.
//  4. applyBiasPhrases    : gán `phrases` cho engine nếu trình duyệt hỗ trợ.
//
// Mọi tính năng đều KIỂM TRA hỗ trợ trước khi dùng và bọc try/catch:
// trình duyệt không hỗ trợ → âm thầm bỏ qua, chạy y như cách cũ.
// ============================================================

import { dictValueText } from './dictSpacing';

export const SPEECH_LANG = 'vi-VN';
export const MAX_ALTERNATIVES = 5;
const MAX_BIAS_PHRASES = 200;

export interface SpeechAlternative {
  transcript: string;
  confidence: number;
}

export interface SpeechEnhanceContext {
  /** Từ điển NÓI: { "nghe ra": "thay bằng" } */
  replacements: Record<string, string>;
  /** Các cụm muốn engine ưu tiên (VD: danh sách Loại văn bản). */
  terms: string[];
}

const normalize = (s: string): string =>
  (s || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Có chứa nguyên cụm `needle` (theo ranh giới từ) trong `hay` không. */
function containsPhrase(hay: string, needle: string): boolean {
  if (!needle) return false;
  const idx = hay.indexOf(needle);
  if (idx < 0) return false;
  const before = idx === 0 ? ' ' : hay[idx - 1];
  const after = idx + needle.length >= hay.length ? ' ' : hay[idx + needle.length];
  return !/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after);
}

/**
 * Chọn phương án tốt nhất trong các phương án Google trả về.
 * Điểm = số cụm đã biết (khoá từ điển nói + giá trị từ điển + cụm gợi ý) xuất
 * hiện trong câu. CHỈ đổi khỏi phương án số 1 khi phương án khác có điểm CAO
 * HƠN RÕ RỆT và độ tin cậy không thấp hơn quá nhiều → tránh chọn bừa.
 */
export function pickBestAlternative(
  alternatives: SpeechAlternative[],
  ctx: SpeechEnhanceContext
): string {
  if (!alternatives.length) return '';
  const first = alternatives[0];
  if (alternatives.length === 1) return first.transcript;

  const known = new Set<string>();
  for (const [k, v] of Object.entries(ctx.replacements || {})) {
    const nk = normalize(k);
    const nv = normalize(dictValueText(String(v)));
    if (nk.length >= 3) known.add(nk);
    if (nv.length >= 3) known.add(nv);
  }
  for (const t of ctx.terms || []) {
    const nt = normalize(t);
    if (nt.length >= 3) known.add(nt);
  }
  if (known.size === 0) return first.transcript;

  const knownList = Array.from(known);
  const score = (text: string): number => {
    const n = normalize(text);
    let s = 0;
    for (const p of knownList) if (containsPhrase(n, p)) s += p.split(' ').length; // cụm dài điểm cao hơn
    return s;
  };

  const firstScore = score(first.transcript);
  let best = first;
  let bestScore = firstScore;
  for (let i = 1; i < alternatives.length; i++) {
    const alt = alternatives[i];
    const sc = score(alt.transcript);
    const confOk = (alt.confidence ?? 0) >= (first.confidence ?? 0) - 0.25;
    if (confOk && sc >= firstScore + 2 && sc > bestScore) {
      best = alt;
      bestScore = sc;
    }
  }
  return best.transcript;
}

/** Sinh danh sách cụm gợi ý [{ text, boost }] — sạch, không trùng, có giới hạn. */
export function buildBiasPhrases(ctx: SpeechEnhanceContext): Array<{ text: string; boost: number }> {
  const out = new Map<string, number>();
  const add = (raw: string, boost: number) => {
    const t = normalize(raw);
    if (!t || t.length < 3 || t.length > 40) return;
    // Chỉ chữ + khoảng trắng, 1–5 tiếng (bỏ số hiệu, dấu câu...)
    if (!/^[\p{L}\s]+$/u.test(t)) return;
    const words = t.split(' ').length;
    if (words > 5) return;
    if (!out.has(t) || (out.get(t) as number) < boost) out.set(t, boost);
  };
  // Giá trị từ điển nói = những từ bạn thường bị nghe sai → ưu tiên cao nhất.
  for (const v of Object.values(ctx.replacements || {})) add(dictValueText(String(v)), 8);
  for (const t of ctx.terms || []) add(t, 5);
  return Array.from(out.entries())
    .map(([text, boost]) => ({ text, boost }))
    .sort((a, b) => b.boost - a.boost)
    .slice(0, MAX_BIAS_PHRASES);
}

/**
 * Bật nhận diện TRÊN MÁY nếu trình duyệt + gói tiếng Việt có sẵn.
 * Trả về true nếu đã bật processLocally. Không hỗ trợ → false (dùng cách cũ).
 */
export async function prepareRecognition(rec: any, SRClass: any): Promise<boolean> {
  try {
    if (!rec || !('processLocally' in rec)) return false;
    if (typeof SRClass?.available !== 'function') return false;
    const opts = { langs: [SPEECH_LANG], processLocally: true };
    const status = await SRClass.available(opts);
    if (status === 'available') {
      rec.processLocally = true;
      return true;
    }
    if (status === 'downloadable' && typeof SRClass.install === 'function') {
      // Tải gói ngôn ngữ nền 1 lần; lần mở app sau sẽ dùng được.
      SRClass.install(opts).catch?.(() => {});
    }
    return false;
  } catch {
    return false;
  }
}

/** Gán danh sách cụm gợi ý cho engine (nếu hỗ trợ). Trả về true nếu đã gán. */
export function applyBiasPhrases(rec: any, ctx: SpeechEnhanceContext): boolean {
  try {
    const PhraseCtor = (window as any).SpeechRecognitionPhrase;
    if (!rec || !('phrases' in rec) || typeof PhraseCtor !== 'function') return false;
    const list = buildBiasPhrases(ctx);
    if (!list.length) return false;
    rec.phrases = list.map((p) => new PhraseCtor(p.text, p.boost));
    return true;
  } catch {
    return false;
  }
}

/** Gói chung để hook gọi qua 1 đối tượng duy nhất. */
export const speechEnhance = {
  available: true as boolean,
  lang: SPEECH_LANG,
  maxAlternatives: MAX_ALTERNATIVES,
  pickBestAlternative,
  prepareRecognition,
  applyBiasPhrases,
};
