/**
 * Bật / tắt TỰ HỌC ký hiệu theo từng Loại VB (một ô tick ngay cạnh "Ký hiệu văn bản").
 * Mặc định: BẬT cho loại "Công văn", TẮT cho mọi loại còn lại. Người dùng tick lại thì nhớ lựa chọn đó.
 * Tắt = không học thêm từ dòng vừa nhập VÀ không hiện gợi ý ký hiệu cho loại đó.
 */
import { useCallback, useEffect, useState } from 'react';

const KEY = 'smart_mucluc_learn_toggle_v1';
const EVENT = 'smart_mucluc_learn_toggle_changed';

const plain = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

/** Loại VB mặc định bật học: tên chứa "công văn" (không phân biệt hoa thường / dấu). */
export const isCongVan = (tpl: string): boolean => plain(tpl).includes('cong van');

function load(): Record<string, boolean> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function isLearnOn(tpl: string): boolean {
  const t = (tpl || '').trim();
  if (!t) return false;
  const saved = load()[t];
  return typeof saved === 'boolean' ? saved : isCongVan(t);
}

export function setLearnOn(tpl: string, on: boolean): void {
  const t = (tpl || '').trim();
  if (!t) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...load(), [t]: on }));
  } catch { /* bỏ qua */ }
  window.dispatchEvent(new Event(EVENT));
}

/** Hook cho ô tick: trả về [đang bật?, đổi]. */
export function useLearnToggle(tpl: string): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => isLearnOn(tpl));
  useEffect(() => {
    const refresh = () => setOn(isLearnOn(tpl));
    refresh();
    window.addEventListener(EVENT, refresh);
    return () => window.removeEventListener(EVENT, refresh);
  }, [tpl]);
  const set = useCallback((v: boolean) => setLearnOn(tpl, v), [tpl]);
  return [on, set];
}
