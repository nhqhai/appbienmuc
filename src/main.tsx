import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initTheme } from './theme/themeStore';

initTheme();

// Tắt gợi ý "Thông tin đã lưu" / tự điền của trình duyệt (Edge, Chrome) trên mọi ô nhập — app đã có gợi ý riêng,
// bảng của trình duyệt chỉ che ô và hiện nội dung lạ (vd ô Số VB). Ô nào đã tự đặt autocomplete thì giữ nguyên.
{
  const SKIP = new Set(['checkbox', 'radio', 'button', 'submit', 'file', 'range', 'color', 'hidden', 'password']);
  const sweep = (root: ParentNode) => {
    root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([autocomplete]), textarea:not([autocomplete])').forEach((el) => {
      if (el instanceof HTMLInputElement && SKIP.has(el.type)) return;
      el.setAttribute('autocomplete', 'off');
    });
  };
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; sweep(document); }); };
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  sweep(document);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
