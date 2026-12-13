import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Zap, Settings2, X } from 'lucide-react';
import {
  QuickStore,
  QuickProfile,
  BENTRE_PROFILE,
  blankProfile,
  loadQuickStore,
  saveQuickStore,
  fillQuickTemplate,
  filterUnits,
  hasKindVar,
  hasUnitVar,
} from '../utils/quickTemplates';

interface Props {
  /** Năm chung của hồ sơ */
  year: string;
  /** Ghi nội dung đã điền vào ô trích yếu */
  onFill: (text: string) => void;
}

const USAGE_KEY = 'smart_mucluc_quick_tpl_unit_usage_v1';

/** Thời điểm chọn gần nhất của từng đơn vị, theo từng bộ mẫu: { [profileId]: { [đơn vị]: timestamp } } */
function loadUsage(): Record<string, Record<string, number>> {
  try { return JSON.parse(localStorage.getItem(USAGE_KEY) || '{}') || {}; } catch { return {}; }
}

export const QuickTemplateBar: React.FC<Props> = ({ year, onFill }) => {
  const [store, setStore] = useState<QuickStore>(() => loadQuickStore());
  const data: QuickProfile = store.profiles.find((p) => p.id === store.activeId) || store.profiles[0] || blankProfile('Bộ mẫu');
  const update = (next: QuickStore) => { setStore(next); saveQuickStore(next); };
  const [tplIdx, setTplIdx] = useState(0);
  const [kind, setKind] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [editing, setEditing] = useState(false);
  const [usage, setUsage] = useState<Record<string, Record<string, number>>>(() => loadUsage());
  const inputRef = useRef<HTMLInputElement>(null);

  const tpl = data.templates[Math.min(tplIdx, Math.max(0, data.templates.length - 1))] || '';
  const needUnit = hasUnitVar(tpl);
  const needKind = hasKindVar(tpl) && data.kinds.length > 0;
  // Đơn vị vừa chọn gần nhất nhảy lên đầu; đơn vị chưa từng chọn giữ nguyên thứ tự trong danh sách
  const sortedUnits = useMemo(() => {
    const u = usage[data.id] || {};
    const used = data.units.filter((x) => u[x]).sort((a, b) => u[b] - u[a]);
    return [...used, ...data.units.filter((x) => !u[x])];
  }, [data.units, data.id, usage]);
  const matches = useMemo(() => filterUnits(sortedUnits, query), [sortedUnits, query]);

  useEffect(() => { setActive(0); }, [query]);

  // Alt+Q: nhảy tới ô chọn đơn vị
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const toggleBtn = (
    <button
      type="button"
      onClick={() => update({ ...store, enabled: !store.enabled })}
      title="Bật/tắt thanh Mẫu nhập nhanh cho nội dung trích yếu"
      className={`mt-1.5 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold cursor-pointer ${store.enabled ? 'border-amber-500 bg-amber-100 text-amber-800' : 'border-slate-300 bg-white text-slate-500 hover:bg-slate-50'}`}
    >
      <Zap className="w-3 h-3" /> Mẫu nhanh: {store.enabled ? 'BẬT' : 'tắt'}
    </button>
  );

  if (!store.enabled) return toggleBtn;

  if (data.templates.length === 0 && !editing) {
    return (
      <div>
        {toggleBtn}
        <button type="button" onClick={() => setEditing(true)} className="ml-2 text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer">
          Bộ mẫu "{data.name}" đang trống — tạo mẫu
        </button>
      </div>
    );
  }

  const fill = (unit: string) => {
    onFill(fillQuickTemplate(tpl, { year, kind: needKind ? kind : '', unit }));
    if (unit) {
      const next = { ...usage, [data.id]: { ...(usage[data.id] || {}), [unit]: Date.now() } };
      setUsage(next);
      try { localStorage.setItem(USAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    }
    setQuery('');
    setOpen(false);
  };

  return (
    <div>
    {toggleBtn}
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-amber-200 bg-amber-50/60 px-2 py-1.5 text-[11px]">
      <span className="flex items-center gap-1 font-extrabold text-amber-800">
        <Zap className="w-3.5 h-3.5" /> Mẫu nhanh
      </span>

      {store.profiles.length > 1 && (
        <select
          value={store.activeId}
          onChange={(e) => { setTplIdx(0); setKind(''); update({ ...store, activeId: e.target.value }); }}
          className="max-w-[200px] truncate rounded border border-amber-400 bg-white px-1.5 py-1 text-[11px] font-bold text-amber-900 focus:outline-none focus:ring-1 focus:ring-amber-400"
          title="Chọn bộ mẫu (theo từng cơ quan/đơn vị)"
        >
          {store.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}

      {data.templates.length > 1 ? (
        <select
          value={tplIdx}
          onChange={(e) => setTplIdx(Number(e.target.value))}
          className="max-w-[220px] truncate rounded border border-amber-300 bg-white px-1.5 py-1 text-[11px] focus:outline-none focus:ring-1 focus:ring-amber-400"
          title="Chọn mẫu"
        >
          {data.templates.map((t, i) => (
            <option key={i} value={i}>{i + 1}. {t.replace(/\{[^}]+\}/g, '…').slice(0, 60)}</option>
          ))}
        </select>
      ) : null}

      {needKind && (
        <span className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setKind('')}
            className={`px-1.5 py-0.5 rounded border cursor-pointer ${kind === '' ? 'bg-amber-600 text-white border-amber-600 font-bold' : 'bg-white border-amber-300 text-slate-600 hover:bg-amber-100'}`}
          >
            Thường
          </button>
          {data.kinds.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`px-1.5 py-0.5 rounded border cursor-pointer ${kind === k ? 'bg-amber-600 text-white border-amber-600 font-bold' : 'bg-white border-amber-300 text-slate-600 hover:bg-amber-100'}`}
            >
              {k}
            </button>
          ))}
        </span>
      )}

      {needUnit ? (
        <span className="relative flex items-center gap-1">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, matches.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              else if (e.key === 'Enter') { e.preventDefault(); if (matches[active]) fill(matches[active]); }
              else if (e.key === 'Escape') { setQuery(''); setOpen(false); }
            }}
            placeholder="Gõ tên đơn vị (vd: ba tri) rồi Enter — Alt+Q"
            className="w-64 rounded border border-amber-300 bg-white px-2 py-1 text-[11px] focus:outline-none focus:ring-1 focus:ring-amber-400"
          />
          {open && matches.length > 0 && (
            <ul className="absolute left-0 top-full z-50 mt-0.5 max-h-56 w-[26rem] max-w-[80vw] overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
              {matches.map((u, i) => (
                <li
                  key={u}
                  onMouseDown={(e) => { e.preventDefault(); fill(u); }}
                  onMouseEnter={() => setActive(i)}
                  className={`cursor-pointer px-2.5 py-1 ${i === active ? 'bg-amber-100 font-semibold' : ''}`}
                >
                  {u}
                </li>
              ))}
            </ul>
          )}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => fill('')}
          className="rounded border border-amber-400 bg-white px-2 py-1 font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
        >
          Điền mẫu
        </button>
      )}

      <button
        type="button"
        onClick={() => setEditing(true)}
        title="Sửa mẫu, danh sách đơn vị"
        className="ml-auto rounded p-1 text-slate-500 hover:bg-amber-100 cursor-pointer"
      >
        <Settings2 className="w-3.5 h-3.5" />
      </button>

      {editing && (
        <QuickTemplateEditor
          store={store}
          onClose={() => setEditing(false)}
          onSave={(d) => { update(d); setTplIdx(0); setKind(''); setEditing(false); }}
        />
      )}
    </div>
    </div>
  );
};

const QuickTemplateEditor: React.FC<{ store: QuickStore; onSave: (d: QuickStore) => void; onClose: () => void }> = ({ store, onSave, onClose }) => {
  const [draft, setDraft] = useState<QuickStore>(() => ({ ...store, profiles: store.profiles.map((p) => ({ ...p })) }));
  const cur = draft.profiles.find((p) => p.id === draft.activeId) || draft.profiles[0];
  const [t, setT] = useState((cur?.templates || []).join('\n'));
  const [k, setK] = useState((cur?.kinds || []).join('\n'));
  const [u, setU] = useState((cur?.units || []).join('\n'));
  const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

  // Ghi nội dung đang gõ vào bộ mẫu hiện tại (trước khi chuyển bộ khác / lưu)
  const commit = (d: QuickStore): QuickStore => ({
    ...d,
    profiles: d.profiles.map((p) => (p.id === d.activeId ? { ...p, templates: lines(t), kinds: lines(k), units: lines(u) } : p)),
  });
  const load = (d: QuickStore) => {
    const p = d.profiles.find((x) => x.id === d.activeId);
    setT((p?.templates || []).join('\n')); setK((p?.kinds || []).join('\n')); setU((p?.units || []).join('\n'));
  };
  const switchTo = (id: string) => { const d = { ...commit(draft), activeId: id }; setDraft(d); load(d); };
  const addProfile = () => {
    const name = window.prompt('Tên bộ mẫu mới (vd: tên cơ quan/đơn vị):', '');
    if (!name || !name.trim()) return;
    const np = blankProfile(name.trim());
    const d = { ...commit(draft), profiles: [...commit(draft).profiles, np], activeId: np.id };
    setDraft(d); load(d);
  };
  const renameProfile = () => {
    if (!cur) return;
    const name = window.prompt('Đổi tên bộ mẫu:', cur.name);
    if (!name || !name.trim()) return;
    setDraft({ ...draft, profiles: draft.profiles.map((p) => (p.id === cur.id ? { ...p, name: name.trim() } : p)) });
  };
  const deleteProfile = () => {
    if (!cur || !window.confirm(`Xoá bộ mẫu "${cur.name}"? Toàn bộ mẫu và danh sách đơn vị trong bộ này sẽ mất.`)) return;
    const rest = draft.profiles.filter((p) => p.id !== cur.id);
    const d = { ...draft, profiles: rest, activeId: rest[0]?.id || '' };
    setDraft(d); load(d);
  };
  const resetToBentre = () => {
    if (!cur) return;
    setT(BENTRE_PROFILE.templates.join('\n')); setK(BENTRE_PROFILE.kinds.join('\n')); setU(BENTRE_PROFILE.units.join('\n'));
  };
  const ta = 'w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-400';
  const btn = 'rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold hover:bg-slate-50 cursor-pointer';
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <div className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl text-slate-800" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold"><Zap className="w-4 h-4 text-amber-600" /> Mẫu nhập nhanh trích yếu</h3>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-slate-100 cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2">
          <span className="text-xs font-bold">Bộ mẫu:</span>
          {draft.profiles.length > 0 ? (
            <select value={draft.activeId} onChange={(e) => switchTo(e.target.value)} className="rounded border border-amber-300 bg-white px-2 py-1 text-xs font-bold">
              {draft.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          ) : <span className="text-xs text-slate-500">(chưa có)</span>}
          <button type="button" onClick={addProfile} className={btn}>+ Bộ mẫu mới (trống)</button>
          {cur && <button type="button" onClick={renameProfile} className={btn}>Đổi tên</button>}
          {cur && <button type="button" onClick={deleteProfile} className={`${btn} text-rose-600`}>Xoá bộ này</button>}
        </div>

        {cur ? (
          <>
            <p className="mb-3 text-[11px] text-slate-500">
              Mỗi bộ mẫu là dữ liệu riêng của một cơ quan/đơn vị, lưu trên máy này; bộ mới tạo luôn trống. Mỗi dòng là một mục. Trong mẫu dùng:
              {' '}<b>{'{năm}'}</b> (năm chung của hồ sơ), <b>{'{loại}'}</b> (bổ sung / điều chỉnh… — tuỳ chọn), <b>{'{đơn vị}'}</b> (chọn từ danh sách).
            </p>
            <label className="mb-1 block text-xs font-bold">Các mẫu (mỗi dòng 1 mẫu)</label>
            <textarea className={ta} rows={4} value={t} onChange={(e) => setT(e.target.value)} />
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold">Các lựa chọn cho {'{loại}'}</label>
                <textarea className={ta} rows={8} value={k} onChange={(e) => setK(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Danh sách {'{đơn vị}'} (theo thứ tự hay nhập)</label>
                <textarea className={ta} rows={8} value={u} onChange={(e) => setU(e.target.value)} />
              </div>
            </div>
          </>
        ) : (
          <p className="py-6 text-center text-xs text-slate-500">Chưa có bộ mẫu nào. Bấm "+ Bộ mẫu mới" để tạo.</p>
        )}

        <div className="mt-4 flex items-center justify-between">
          {cur ? <button type="button" onClick={resetToBentre} className="text-xs text-slate-500 hover:underline cursor-pointer">Điền lại nội dung ví dụ Bến Tre vào bộ này</button> : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={btn}>Huỷ</button>
            <button type="button" onClick={() => onSave(commit(draft))} className="rounded-lg bg-amber-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer">Lưu</button>
          </div>
        </div>
      </div>
    </div>
  );
};
