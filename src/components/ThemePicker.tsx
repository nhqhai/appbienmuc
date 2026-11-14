import React, { useEffect, useRef, useState } from 'react';
import { Palette, Check } from 'lucide-react';
import { ACCENTS, THEMES, type ThemeDef } from '../theme/themes';
import { setAccent, setTheme, useThemeState } from '../theme/themeStore';

/** Ảnh xem trước thu nhỏ: header + khung + nút nhấn, vẽ bằng đúng màu của theme. */
const Preview: React.FC<{ t: ThemeDef; accent?: string }> = ({ t, accent }) => (
  <div className="relative h-11 w-full overflow-hidden rounded-md border" style={{ background: t.pv.page, borderColor: t.pv.line }}>
    <div className="h-2.5 w-full" style={{ background: t.pv.header }} />
    <div className="absolute left-1.5 right-1.5 top-4 bottom-1.5 rounded-[3px] border" style={{ background: t.pv.card, borderColor: t.pv.line }}>
      <div className="absolute left-1 top-1 h-1 w-6 rounded-full" style={{ background: t.pv.text, opacity: 0.55 }} />
      <div className="absolute left-1 top-3 h-1 w-9 rounded-full" style={{ background: t.pv.line }} />
      <div className="absolute right-1 bottom-1 h-2 w-5 rounded-[3px]" style={{ background: accent ?? t.pv.accent }} />
    </div>
  </div>
);

export const ThemePicker: React.FC = () => {
  const { theme, accent } = useThemeState();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const accentColor = ACCENTS.find((a) => a.id === accent)?.color;

  return (
    <div ref={wrapRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center px-2 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600"
        title="Giao diện" aria-label="Giao diện"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Palette className="w-3.5 h-3.5 text-chrome-300" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Chọn giao diện"
          className="about-in absolute right-0 top-full mt-2 z-[80] w-[318px] max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white p-3 text-slate-800 shadow-2xl"
        >
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-xs font-bold text-slate-800">Giao diện</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {THEMES.map((t) => {
              const active = t.id === theme;
              return (
                <button
                  key={t.id}
                  onClick={() => setTheme(t.id)}
                  className={`group relative cursor-pointer rounded-lg border p-1.5 text-left transition-all ${
                    active ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-50' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Preview t={t} accent={t.id === 'default' ? accentColor : undefined} />
                  <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
                    <span className="text-[11px] font-bold text-slate-800 leading-tight">{t.name}</span>
                    {active && <Check className="h-3 w-3 shrink-0 text-indigo-600" />}
                  </div>
                  <div className="px-0.5 text-[9.5px] leading-tight text-slate-500">{t.hint}</div>
                </button>
              );
            })}
          </div>

          {theme === 'default' && (
            <div className="mt-3 border-t border-slate-100 pt-2.5">
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Màu nhấn</div>
              <div className="flex items-start justify-between px-1">
                {ACCENTS.map((a) => {
                  const active = a.id === accent;
                  return (
                    <button key={a.id} onClick={() => setAccent(a.id)} className="flex cursor-pointer flex-col items-center gap-1" title={a.name}>
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full transition-transform hover:scale-110 ${active ? 'ring-2 ring-offset-2 ring-offset-white' : ''}`}
                        style={{ background: a.color, ['--tw-ring-color' as string]: a.color }}
                      >
                        {active && <Check className="h-3.5 w-3.5 text-white" />}
                      </span>
                      <span className={`text-[10px] ${active ? 'font-bold text-slate-800' : 'text-slate-500'}`}>{a.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
