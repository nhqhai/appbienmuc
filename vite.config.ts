import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

// Chỉ còn MỘT bản build duy nhất (đầy đủ tính năng) — không còn bản Khách / Master, không còn kiểm tra bản quyền.
export default defineConfig({
  // GitHub Pages dạng project cần base = '/<tên-repo>/' (workflow tự truyền VITE_BASE). Netlify/Vercel/domain riêng giữ '/'.
  base: process.env.VITE_BASE || '/',
  plugins: [react(), tailwindcss()],
  // PhoWhisper chạy trong Web Worker dạng module (cần để import động thư viện).
  worker: { format: 'es' },
  resolve: {
    alias: { '@': path.resolve(__dirname, '.') },
  },
  build: {
    sourcemap: false,
    // Tách thư viện lớn ra file riêng: lần sau vào trang trình duyệt dùng lại từ bộ nhớ đệm,
    // và khi cập nhật app chỉ phải tải lại phần code của app.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react';
        },
      },
    },
  },
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});
