import { useCallback, useRef } from 'react';
import { getSpeechSettings } from './speechSettings';
import { aiProofread, applyAiFix, buildKnownWords, buildProofreadContext, hasUnfamiliarWord, mergeCase, sanityOk } from './aiProofread';

export interface AiFixApplied {
  before: string;
  after: string;
  /** Vị trí đoạn đã thay trong ô và độ lệch độ dài (để dời con trỏ). */
  idx: number;
  delta: number;
  value: string;
}

interface Opts {
  getItems: () => { name_part?: string }[];
  getDict: () => Record<string, string>;
  getValue: () => string;
  /** Ghi giá trị mới vào ô (đúng đường ghi của chữ nói). */
  setValue: (v: string) => void;
  isActive?: () => boolean;
  onApplied: (a: AiFixApplied) => void;
  onNote?: (type: 'info' | 'warning', msg: string) => void;
}

/** Gói miễn phí của Gemini Flash-Lite cho khoảng 500 lượt/ngày — chừa lại một ít để không chạm trần. */
export const AI_DAILY_LIMIT = 450;
const COUNT_KEY = 'aiDailyCount';
const PAUSE_MS = 15 * 60 * 1000;

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
export function getAiUsageToday(): number {
  try {
    const v = JSON.parse(localStorage.getItem(COUNT_KEY) || 'null');
    if (v && v.d === todayKey()) return Number(v.n) || 0;
  } catch { /* bỏ qua */ }
  return 0;
}
function bumpAiUsage(): number {
  const n = getAiUsageToday() + 1;
  try { localStorage.setItem(COUNT_KEY, JSON.stringify({ d: todayKey(), n })); } catch { /* bỏ qua */ }
  return n;
}

// Dùng chung cho mọi nơi gọi (ô Thêm + bảng Sửa dòng): tạm nghỉ khi hết hạn mức, nhớ câu đã hỏi.
let pausedUntil = 0;
const asked = new Set<string>();

/**
 * Sau khi một câu nói được chèn vào ô, nhờ AI soát lại câu đó (nếu bạn bật trong "Giọng nói & AI").
 * - Chỉ hỏi AI khi câu có chữ lạ (chưa từng xuất hiện trong các dòng đã nhập / từ điển) để tiết kiệm hạn mức miễn phí.
 * - Chỉ thay khi đoạn đó còn nguyên trong ô — bạn đã sửa tay vào thì để nguyên chữ của bạn.
 */
export function useAiFix(opts: Opts) {
  const ref = useRef(opts);
  ref.current = opts;
  const warnedRef = useRef(0);
  const knownRef = useRef<{ n: number; d: number; set: Set<string> } | null>(null);

  return useCallback((inserted: string) => {
    const st = getSpeechSettings();
    if (!st.aiEnabled || !st.apiKey.trim()) return;
    const text = inserted.trim();
    if (text.length < 4) return;
    const o = ref.current;
    const note = (type: 'info' | 'warning', msg: string) => {
      if (Date.now() - warnedRef.current > 30000) { warnedRef.current = Date.now(); o.onNote?.(type, msg); }
    };

    const items = o.getItems();
    const dict = o.getDict();
    const dn = Object.keys(dict || {}).length;
    if (!knownRef.current || knownRef.current.n !== items.length || knownRef.current.d !== dn) {
      knownRef.current = { n: items.length, d: dn, set: buildKnownWords(items, dict) };
    }
    if (!hasUnfamiliarWord(text, knownRef.current.set)) return; // câu toàn chữ quen → không cần AI
    const key = text.toLowerCase();
    if (asked.has(key)) return;
    if (Date.now() < pausedUntil) return;
    if (getAiUsageToday() >= AI_DAILY_LIMIT) {
      note('warning', `Hôm nay đã gọi AI ${AI_DAILY_LIMIT} lần (gần hết hạn mức miễn phí) — app tạm không gọi AI nữa tới ngày mai.`);
      return;
    }
    asked.add(key);
    bumpAiUsage();

    const ctx = buildProofreadContext(text, items, dict);
    void aiProofread(text, ctx, st).then((r) => {
      const cur = ref.current;
      if (cur.isActive && !cur.isActive()) return;
      if (!r.ok) {
        if (r.quota) pausedUntil = Date.now() + PAUSE_MS;
        note('warning', r.error || 'AI lỗi');
        return;
      }
      const fixedText = mergeCase(text, r.text || '');
      if (!sanityOk(text, fixedText)) return;
      const hit = applyAiFix(cur.getValue(), text, fixedText);
      if (!hit) return; // đã bị sửa tay / đã xoá → giữ nguyên chữ của bạn
      cur.setValue(hit.value);
      cur.onApplied({ before: text, after: fixedText, idx: hit.idx, delta: fixedText.length - text.length, value: hit.value });
    });
  }, []);
}
