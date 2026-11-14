/** Danh sách theme. Bảng màu thật nằm trong theme/_generated.css (sinh từ scripts/gen_themes.py);
 *  các màu ở đây chỉ để vẽ ảnh xem trước nhỏ trong bảng chọn "Giao diện". */
export type ThemeId = 'default' | 'dark' | 'pink' | 'cyber' | 'bw' | 'vn';
export type AccentId = 'indigo' | 'blue' | 'emerald' | 'violet' | 'slate';

export interface ThemeDef {
  id: ThemeId;
  name: string;
  hint: string;
  /** màu dùng vẽ ảnh xem trước */
  pv: { header: string; page: string; card: string; line: string; accent: string; text: string };
}

export const THEMES: ThemeDef[] = [
  { id: 'default', name: 'Default', hint: 'Nothing Is Anything',
    pv: { header: '#0f172a', page: '#f1f5f9', card: '#ffffff', line: '#cbd5e1', accent: '#6366f1', text: '#334155' } },
  { id: 'dark', name: 'Super Dark', hint: '🌒->🌑',
    pv: { header: '#03050a', page: '#04060c', card: '#0a0e19', line: '#252f4d', accent: '#8b5cf6', text: '#ced5e6' } },
  { id: 'pink', name: 'Pink', hint: 'Add a little pink to your life \n 💗  💗  💗 ',
    pv: { header: '#b4507f', page: '#fdeef4', card: '#fffafc', line: '#eebfd2', accent: '#db2777', text: '#5c3a4b' } },
  { id: 'cyber', name: 'Cyber', hint: ' 🤖',
    pv: { header: '#060813', page: '#04050d', card: '#080b19', line: '#1b4f6c', accent: '#d946ef', text: '#8db5cc' } },
  { id: 'bw', name: 'Black and White', hint: '☯',
    pv: { header: '#000000', page: '#ececec', card: '#ffffff', line: '#bdbdbd', accent: '#111111', text: '#2b2b2b' } },
  { id: 'vn', name: 'Việt Nam', hint: '⭐ Tôi yêu Việt Nam ⭐',
    pv: { header: '#da251d', page: '#fbf1d9', card: '#fffdf8', line: '#e2cb8e', accent: '#ffcd00', text: '#4a3722' } },
];

export const ACCENTS: { id: AccentId; name: string; color: string }[] = [
  { id: 'indigo', name: 'Chàm', color: '#6366f1' },
  { id: 'blue', name: 'Biển', color: '#3b82f6' },
  { id: 'emerald', name: 'Ngọc', color: '#14b8a6' },
  { id: 'violet', name: 'Tím', color: '#8b5cf6' },
  { id: 'slate', name: 'Than', color: '#64748b' },
];
