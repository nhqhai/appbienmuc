import { useSyncExternalStore } from 'react';
import { ACCENTS, THEMES, type AccentId, type ThemeId } from './themes';

const KEY_THEME = 'bienmuc.theme';
const KEY_ACCENT = 'bienmuc.accent';

interface ThemeState { theme: ThemeId; accent: AccentId }

function readLS(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeLS(key: string, val: string) {
  try { localStorage.setItem(key, val); } catch { /* chế độ riêng tư / bị chặn: bỏ qua */ }
}

function load(): ThemeState {
  const t = readLS(KEY_THEME);
  const a = readLS(KEY_ACCENT);
  return {
    theme: THEMES.some((x) => x.id === t) ? (t as ThemeId) : 'default',
    accent: ACCENTS.some((x) => x.id === a) ? (a as AccentId) : 'indigo',
  };
}

let state: ThemeState = load();
const listeners = new Set<() => void>();

function apply(animate: boolean) {
  const el = document.documentElement;
  if (animate) {
    el.classList.add('theme-switching');
    window.setTimeout(() => el.classList.remove('theme-switching'), 450);
  }
  el.dataset.theme = state.theme;
  el.dataset.accent = state.accent;
}

/** Gọi 1 lần trước khi render để không bị nháy màu. */
export function initTheme() { apply(false); }

export function setTheme(theme: ThemeId) {
  state = { ...state, theme };
  writeLS(KEY_THEME, theme);
  apply(true);
  listeners.forEach((l) => l());
}
export function setAccent(accent: AccentId) {
  state = { ...state, accent };
  writeLS(KEY_ACCENT, accent);
  apply(true);
  listeners.forEach((l) => l());
}

export function useThemeState(): ThemeState {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => state,
  );
}
