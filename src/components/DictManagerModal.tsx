import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Trash2, Edit2, Check, Search, BookOpen, Download, Upload, Eraser } from 'lucide-react';
import { DictSpacing, NO_SPACING, dictValueText, encodeDictValue, parseDictValue } from '../utils/dictSpacing';
import { MINI } from '../miniMode';
import { SpacingToggles, SpacingBadges } from './SpacingToggles';

/**
 * Từ điển GỘP: 1 danh sách duy nhất, mỗi mục ghi rõ dùng cho NÓI / VIẾT / CẢ HAI.
 * Bên trong vẫn là 2 kho (writeReplacements, speechReplacements) nên bộ định dạng / xuất / nhập không đổi:
 *  - cùng cụm, cùng kết quả ở cả hai kho → 1 dòng "Cả hai"
 *  - chỉ có ở một kho → dòng "Nói" hoặc "Viết"
 *  - cùng cụm nhưng kết quả KHÁC nhau giữa hai kho → 2 dòng (1 Nói, 1 Viết), không mất dữ liệu.
 */
export type DictScope = 'both' | 'write' | 'speech';

interface Row {
  key: string;
  scope: DictScope;
  value: string; // giá trị lưu (có thể rỗng = xoá từ, chỉ ở Nói)
}

interface DictManagerModalProps {
  writeReplacements: Record<string, string>;
  speechReplacements: Record<string, string>;
  isOpen: boolean;
  onClose: () => void;
  onSave: (write: Record<string, string>, speech: Record<string, string>) => void;
  onShowToast?: (type: 'success' | 'error' | 'warning' | 'info', message: string, title?: string, durationMs?: number) => void;
  onExport?: () => void;
  onImportClick?: () => void;
}

const SCOPE_LABEL: Record<DictScope, string> = { both: 'Cả hai', write: 'Viết', speech: 'Nói' };
const SCOPE_BADGE: Record<DictScope, string> = {
  both: 'bg-violet-100 text-violet-800 border-violet-300',
  write: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  speech: 'bg-emerald-100 text-emerald-800 border-emerald-300',
};

function buildRows(w: Record<string, string>, s: Record<string, string>): Row[] {
  const rows: Row[] = [];
  const keys = new Set<string>([...Object.keys(w), ...Object.keys(s)]);
  for (const k of keys) {
    const inW = k in w;
    const inS = k in s;
    if (inW && inS && w[k] === s[k]) rows.push({ key: k, scope: 'both', value: w[k] });
    else {
      if (inW) rows.push({ key: k, scope: 'write', value: w[k] });
      if (inS) rows.push({ key: k, scope: 'speech', value: s[k] });
    }
  }
  rows.sort((a, b) => a.key.localeCompare(b.key, 'vi') || a.scope.localeCompare(b.scope));
  return rows;
}

const scopeHas = (scope: DictScope, side: 'write' | 'speech') => scope === 'both' || scope === side;

export const DictManagerModal: React.FC<DictManagerModalProps> = ({
  writeReplacements,
  speechReplacements,
  isOpen,
  onClose,
  onSave,
  onShowToast,
  onExport,
  onImportClick,
}) => {
  const [w, setW] = useState<Record<string, string>>({ ...writeReplacements });
  const [s, setS] = useState<Record<string, string>>({ ...speechReplacements });
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');
  const [newSpacing, setNewSpacing] = useState<DictSpacing>(NO_SPACING);
  const [newDelete, setNewDelete] = useState(false);
  const [newScope, setNewScope] = useState<DictScope>('both');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterScope, setFilterScope] = useState<'all' | DictScope>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editKey, setEditKey] = useState('');
  const [editVal, setEditVal] = useState('');
  const [editDelete, setEditDelete] = useState(false);
  const [editSpacing, setEditSpacing] = useState<DictSpacing>(NO_SPACING);
  const [editScope, setEditScope] = useState<DictScope>('both');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setW({ ...writeReplacements });
      setS({ ...speechReplacements });
      setNewKey(''); setNewVal(''); setNewSpacing(NO_SPACING); setNewDelete(false); setNewScope('both');
      setErrorMessage(null); setSearchTerm(''); setFilterScope('all'); setEditingId(null); setDeletingId(null);
    }
    // Chỉ đồng bộ khi modal MỞ (tránh mất ô tìm kiếm / dòng đang sửa khi prop đổi sau mỗi lần lưu).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const rows = useMemo(() => buildRows(w, s), [w, s]);
  if (!isOpen) return null;

  const rowId = (r: Row) => `${r.scope}|${r.key}`;
  const describe = (v: string) => (v === '' ? 'xoá từ này' : `thay bằng "${dictValueText(v)}"`);
  const flash = (msg: string, ms = 5000) => {
    setErrorMessage(msg);
    setTimeout(() => setErrorMessage(null), ms);
  };
  const commit = (nw: Record<string, string>, ns: Record<string, string>) => {
    setW(nw); setS(ns); onSave(nw, ns);
  };

  /** Ghi (key → value) vào các kho theo phạm vi. */
  const put = (nw: Record<string, string>, ns: Record<string, string>, key: string, value: string, scope: DictScope) => {
    if (scopeHas(scope, 'write')) nw[key] = value;
    if (scopeHas(scope, 'speech')) ns[key] = value;
  };
  /** Cụm đã có ở kho nào trong phạm vi (để báo trùng). */
  const clash = (key: string, scope: DictScope, ignore?: Row): 'write' | 'speech' | null => {
    for (const side of ['write', 'speech'] as const) {
      if (!scopeHas(scope, side)) continue;
      if (MINI && side === 'speech') continue; // mục chỉ-Nói bị ẩn trong bản mini, không tính là trùng
      if (ignore && scopeHas(ignore.scope, side) && ignore.key === key) continue;
      if (key in (side === 'write' ? w : s)) return side;
    }
    return null;
  };

  const handleAdd = () => {
    const k = newKey.trim().toLowerCase();
    const text = newVal.trim();
    const scope: DictScope = newDelete ? 'speech' : newScope;
    if (!k || (!newDelete && !text)) {
      flash(newDelete ? 'Vui lòng nhập từ cần xoá!' : 'Vui lòng nhập cả cụm gõ/nghe và cụm thay thế!', 3000);
      return;
    }
    const v = newDelete ? '' : encodeDictValue(text, newSpacing);
    const side = clash(k, scope);
    if (side) {
      const cur = (side === 'write' ? w : s)[k];
      flash(
        cur === v
          ? `⚠️ Cụm "${k}" đã có sẵn ở từ điển ${side === 'write' ? 'Viết' : 'Nói'} (${describe(v)}). Không cần thêm lại!`
          : `⚠️ Cụm "${k}" đã có ở từ điển ${side === 'write' ? 'Viết' : 'Nói'} (đang ${describe(cur)}).\nNếu muốn đổi, bấm biểu tượng Sửa (✎) ở dòng đó, hoặc xoá trước khi thêm.`,
      );
      return;
    }
    setErrorMessage(null);
    const nw = { ...w }; const ns = { ...s };
    put(nw, ns, k, v, scope);
    commit(nw, ns);
    setNewKey(''); setNewVal(''); setNewSpacing(NO_SPACING); setNewDelete(false);
    onShowToast?.('success', `Đã lưu: "${k}" → ${v === '' ? 'xoá' : `"${text}"`}`, 'Từ điển');
  };

  const removeRow = (r: Row, nw: Record<string, string>, ns: Record<string, string>) => {
    if (scopeHas(r.scope, 'write')) delete nw[r.key];
    if (scopeHas(r.scope, 'speech')) delete ns[r.key];
  };

  const handleDelete = (r: Row) => {
    const nw = { ...w }; const ns = { ...s };
    removeRow(r, nw, ns);
    setDeletingId(null);
    commit(nw, ns);
  };

  const handleStartEdit = (r: Row) => {
    setEditingId(rowId(r));
    setEditKey(r.key);
    const pv = parseDictValue(r.value);
    setEditVal(pv.text);
    setEditSpacing({ tightLeft: pv.tightLeft, tightRight: pv.tightRight });
    setEditDelete(r.value === '');
    setEditScope(r.scope);
  };

  const handleSaveEdit = (r: Row) => {
    const k = editKey.trim().toLowerCase();
    const scope: DictScope = editDelete ? 'speech' : editScope;
    const v = editDelete ? '' : encodeDictValue(editVal.trim(), editSpacing);
    if (!k || (!editDelete && !v)) return;
    const side = clash(k, scope, r);
    if (side) {
      onShowToast?.('error', `Cụm "${k}" đã tồn tại ở từ điển ${side === 'write' ? 'Viết' : 'Nói'}. Không thể trùng!`, 'Từ điển');
      return;
    }
    const nw = { ...w }; const ns = { ...s };
    removeRow(r, nw, ns);
    put(nw, ns, k, v, scope);
    setEditingId(null);
    commit(nw, ns);
    onShowToast?.('success', `Đã cập nhật: "${k}" → ${v === '' ? 'xoá' : `"${dictValueText(v)}"`}`, 'Từ điển');
  };

  const q = searchTerm.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (MINI && r.scope === 'speech') return false; // bản mini: không có giọng nói
    if (filterScope !== 'all' && r.scope !== filterScope) return false;
    if (!q) return true;
    return r.key.includes(q) || dictValueText(r.value).toLowerCase().includes(q) || (r.value === '' && 'xoá'.includes(q));
  });
  const count = (sc: DictScope) => rows.filter((r) => r.scope === sc).length;

  const ScopePicker: React.FC<{ value: DictScope; onChange: (v: DictScope) => void; disabled?: boolean; small?: boolean }> = ({ value, onChange, disabled, small }) => (
    <div className="inline-flex rounded-md overflow-hidden border border-slate-300" role="group" aria-label="Dùng cho">
      {(['both', 'speech', 'write'] as DictScope[]).map((sc) => (
        <button
          key={sc}
          type="button"
          disabled={disabled}
          onClick={() => onChange(sc)}
          className={`${small ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1.5 text-[11px]'} font-bold transition-colors border-r last:border-r-0 border-slate-300 ${
            disabled ? 'bg-slate-100 text-slate-300 cursor-not-allowed'
              : value === sc ? 'bg-violet-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          {SCOPE_LABEL[sc]}
        </button>
      ))}
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-50 bg-chrome-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden border border-slate-200">
        <div className="p-4 bg-violet-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/15 border border-white/30">
              <BookOpen className="w-5 h-5 text-violet-100" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">Từ Điển</h3>
              <p className="text-xs text-violet-100/90">{MINI ? 'Gõ cụm ở cột trái + dấu cách thì tự đổi thành cụm ở cột phải' : 'Một danh sách chung — mỗi mục ghi rõ dùng cho Nói / Viết / Cả hai'}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {MINI ? (
          <div className="px-4 py-2 bg-violet-50 border-b border-violet-200 text-xs text-violet-700">📚 <b>{filtered.length}</b> mục</div>
        ) : (
        <div className="px-4 py-2.5 bg-violet-50 border-b border-violet-200 text-xs text-violet-900 leading-relaxed">
          <b className="text-emerald-700">Nói</b>: áp dụng khi đọc qua Micro. <b className="text-indigo-700">Viết</b>: áp dụng khi gõ cụm + Space. <b className="text-violet-700">Cả hai</b>: dùng cho cả hai.
          Bấm <b className="text-rose-600">Xoá từ</b> thì từ đó bị xoá hẳn khi nói (chỉ dùng cho Nói).
          <br />
          <span className="text-violet-700">
            📚 <b>{rows.length}</b> mục — Cả hai: <b>{count('both')}</b> · Nói: <b>{count('speech')}</b> · Viết: <b>{count('write')}</b>
          </span>
        </div>
        )}

        <div className="px-4 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center gap-2">
          <button onClick={onExport} className="px-3 py-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center gap-1.5 transition-colors">
            <Download className="w-3.5 h-3.5" /><span>Xuất file JSON</span>
          </button>
          <button onClick={onImportClick} className="px-3 py-1.5 text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg flex items-center gap-1.5 transition-colors">
            <Upload className="w-3.5 h-3.5" /><span>Nhập file JSON</span>
          </button>
        </div>

        {/* Thêm */}
        <div className="p-4 bg-violet-50/50 border-b border-violet-200">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-semibold mb-1 text-violet-900">Cụm gõ vào{MINI ? "" : " / nghe sai"}:</label>
              <input
                type="text" value={newKey} onChange={(e) => setNewKey(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                placeholder={MINI ? "Cụm cần gõ..." : "Cụm cần gõ / nghe sai..."}
                className="w-full px-3 py-2 text-sm bg-white rounded-lg font-mono text-rose-900 border border-violet-300 focus:ring-2 focus:ring-violet-500"
              />
            </div>
            <div className="sm:col-span-5">
              <div className="flex items-center justify-between mb-1 gap-2">
                <label className="block text-[11px] font-semibold text-violet-900">Cụm thay thế</label>
                {!MINI && (
                <button
                  type="button" onClick={() => setNewDelete((d) => !d)}
                  title="Bật: từ ở ô bên trái sẽ bị xoá hẳn khi nói, không thay bằng gì (chỉ cho Nói)"
                  className={`flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded border transition-colors ${newDelete ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-rose-600 border-rose-200 hover:bg-rose-50'}`}
                >
                  <Eraser className="w-3 h-3" />Xoá từ
                </button>
                )}
              </div>
              <div className="mb-1"><SpacingToggles value={newSpacing} onChange={setNewSpacing} disabled={newDelete} /></div>
              <div className="relative">
                <input
                  type="text" value={newDelete ? '' : newVal} disabled={newDelete}
                  onChange={(e) => setNewVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                  placeholder={newDelete ? '' : 'Cụm sẽ hiện ra...'}
                  className={`w-full px-3 py-2 text-sm rounded-lg font-semibold text-emerald-900 ${newDelete ? 'bg-slate-100 border border-slate-200 opacity-60 cursor-not-allowed' : 'bg-white border border-violet-300 focus:ring-2 focus:ring-violet-500'}`}
                />
                {newDelete && (
                  <span className="absolute inset-0 flex items-center justify-center pointer-events-none"><X className="w-5 h-5 text-rose-600" strokeWidth={3} /></span>
                )}
              </div>
            </div>
            <div className="sm:col-span-2">
              <button onClick={handleAdd} className="w-full py-2 bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1 transition-colors shadow-sm">
                <Plus className="w-4 h-4" /><span>Thêm</span>
              </button>
            </div>
          </div>
          {!MINI && (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-violet-900 font-semibold">
            Dùng cho:
            <ScopePicker value={newDelete ? 'speech' : newScope} onChange={setNewScope} disabled={newDelete} />
            {newDelete && <span className="text-slate-500 font-normal">(xoá từ chỉ áp dụng cho Nói)</span>}
          </div>
          )}
          {errorMessage && <div className="text-xs text-rose-600 font-medium mt-1.5 whitespace-pre-line">{errorMessage}</div>}
        </div>

        {/* Tìm + lọc */}
        <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm trong từ điển..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-violet-500"
            />
          </div>
          {!MINI && (
          <div className="inline-flex rounded-md overflow-hidden border border-slate-300 shrink-0" role="group" aria-label="Lọc">
            {(['all', 'both', 'speech', 'write'] as const).map((f) => (
              <button
                key={f} type="button" onClick={() => setFilterScope(f)}
                className={`px-2 py-1.5 text-[11px] font-bold border-r last:border-r-0 border-slate-300 ${filterScope === f ? 'bg-violet-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
              >
                {f === 'all' ? 'Tất cả' : SCOPE_LABEL[f]}
              </button>
            ))}
          </div>
          )}
        </div>

        {/* Danh sách */}
        <div className="flex-1 overflow-y-auto p-4">
          {filtered.length === 0 ? (
            <p className="text-center text-slate-400 italic py-8 text-sm">
              {rows.length === 0 ? 'Chưa có từ nào. Thêm cặp từ ở trên!' : 'Không tìm thấy kết quả phù hợp.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filtered.map((r) => {
                const id = rowId(r);
                const pv = parseDictValue(r.value);
                return (
                  <div key={id} className="flex items-center justify-between p-2.5 bg-slate-50 hover:bg-violet-50/60 rounded-lg border border-slate-200 transition-colors gap-2">
                    {editingId === id ? (
                      <>
                        <div className="flex-1 flex flex-col gap-1 min-w-0">
                          <input type="text" value={editKey} onChange={(e) => setEditKey(e.target.value)} className="w-full px-2 py-0.5 text-xs font-mono border border-violet-400 rounded" placeholder="Cụm gõ vào / nghe sai" />
                          <div className="flex items-center gap-1">
                            <div className="relative flex-1 min-w-0">
                              <input
                                type="text" value={editDelete ? '' : editVal} disabled={editDelete}
                                onChange={(e) => setEditVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit(r)}
                                className={`w-full px-2 py-0.5 text-xs font-semibold border border-emerald-400 rounded ${editDelete ? 'bg-slate-100 opacity-60 cursor-not-allowed' : ''}`}
                                placeholder={editDelete ? '' : 'Cụm thay thế'} autoFocus
                              />
                              {editDelete && <span className="absolute inset-0 flex items-center justify-center pointer-events-none"><X className="w-3.5 h-3.5 text-rose-600" strokeWidth={3} /></span>}
                            </div>
                            {!MINI && (
                            <button
                              type="button" onClick={() => setEditDelete((d) => !d)} title="Bật: từ này bị xoá hẳn khi nói (chỉ cho Nói)"
                              className={`p-1 rounded border shrink-0 ${editDelete ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-rose-600 border-rose-200 hover:bg-rose-50'}`}
                            ><Eraser className="w-3 h-3" /></button>
                            )}
                          </div>
                          <SpacingToggles value={editSpacing} onChange={setEditSpacing} disabled={editDelete} />
                          {!MINI && <ScopePicker small value={editDelete ? 'speech' : editScope} onChange={setEditScope} disabled={editDelete} />}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button onClick={() => handleSaveEdit(r)} className="p-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-500" title="Lưu"><Check className="w-3.5 h-3.5" /></button>
                          <button onClick={() => setEditingId(null)} className="p-1.5 text-slate-500 hover:bg-slate-200 rounded" title="Huỷ"><X className="w-3.5 h-3.5" /></button>
                        </div>
                      </>
                    ) : deletingId === id ? (
                      <>
                        <span className="text-xs text-rose-900 font-semibold flex-1">Xoá &quot;{r.key}&quot; ({SCOPE_LABEL[r.scope]})?</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button onClick={() => setDeletingId(null)} className="px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-200 rounded">Huỷ</button>
                          <button onClick={() => handleDelete(r)} className="px-2 py-0.5 text-xs bg-rose-600 text-white font-bold rounded hover:bg-rose-500">Xoá</button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <span className="px-2 py-0.5 bg-rose-100 text-rose-800 font-mono font-bold text-xs rounded border border-rose-200 shrink-0 truncate max-w-[40%]">{r.key}</span>
                          <span className="text-slate-400 shrink-0">➔</span>
                          {r.value === '' ? (
                            <span className="flex items-center gap-1 text-rose-600" title="Từ này sẽ bị xoá khi nói"><X className="w-4 h-4" strokeWidth={3} /></span>
                          ) : (
                            <>
                              <span className="text-sm font-semibold text-emerald-800 truncate">{pv.text}</span>
                              <SpacingBadges tightLeft={pv.tightLeft} tightRight={pv.tightRight} />
                            </>
                          )}
                        </div>
                        {!MINI && <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${SCOPE_BADGE[r.scope]}`}>{SCOPE_LABEL[r.scope]}</span>}
                        <div className="flex items-center gap-1 shrink-0">
                          <button onClick={() => handleStartEdit(r)} className="p-1 text-blue-600 hover:bg-blue-50 rounded" title="Sửa"><Edit2 className="w-3.5 h-3.5" /></button>
                          <button onClick={() => setDeletingId(id)} className="p-1 text-rose-600 hover:bg-rose-50 rounded" title="Xoá"><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-4 border-t flex items-center justify-between bg-violet-50 border-violet-200">
          <p className="text-[11px] text-violet-800">Từ điển lưu tự động</p>
          <button onClick={onClose} className="px-4 py-2 bg-chrome-800 hover:bg-chrome-700 text-white text-xs font-semibold rounded-lg transition-colors">Đóng</button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
