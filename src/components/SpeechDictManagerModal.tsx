import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  X, Plus, Trash2, Edit2, Check, Search, BookOpen, 
  Download, Upload, Mic, Eraser
} from 'lucide-react';
import { DictSpacing, NO_SPACING, dictValueText, encodeDictValue, parseDictValue } from '../utils/dictSpacing';
import { SpacingToggles, SpacingBadges } from './SpacingToggles';

interface SpeechDictManagerModalProps {
  speechReplacements: Record<string, string>;
  isOpen: boolean;
  onClose: () => void;
  onSave: (speechReplacements: Record<string, string>) => void;
  onShowToast?: (type: 'success' | 'error' | 'warning' | 'info', message: string, title?: string, durationMs?: number) => void;
  onExport?: () => void;
  onImportClick?: () => void;
}

export const SpeechDictManagerModal: React.FC<SpeechDictManagerModalProps> = ({
  speechReplacements,
  isOpen,
  onClose,
  onSave,
  onShowToast,
  onExport,
  onImportClick,
}) => {
  const [dict, setDict] = useState<Record<string, string>>({ ...speechReplacements });
  const [newHeard, setNewHeard] = useState('');
  const [newCorrect, setNewCorrect] = useState('');
  const [newSpacing, setNewSpacing] = useState<DictSpacing>(NO_SPACING);
  /** Bật = cụm này sẽ bị XOÁ (không thay bằng gì) — lưu dưới dạng giá trị rỗng. */
  const [newDelete, setNewDelete] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingKeyName, setEditingKeyName] = useState('');
  const [editingVal, setEditingVal] = useState('');
  const [editingDelete, setEditingDelete] = useState(false);
  const [editingSpacing, setEditingSpacing] = useState<DictSpacing>(NO_SPACING);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDict({ ...speechReplacements });
      setNewHeard('');
      setNewCorrect('');
      setNewSpacing(NO_SPACING);
      setNewDelete(false);
      setErrorMessage(null);
      setSearchTerm('');
      setEditingKey(null);
      setDeletingKey(null);
    }
    // ✅ Chỉ đồng bộ lại khi modal MỞ, không phải mỗi khi speechReplacements đổi —
    // tránh việc thêm/sửa/xoá 1 từ (khiến prop này đổi) làm mất ngang ô tìm kiếm
    // hoặc huỷ dòng đang sửa dở của người dùng.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  /** Mô tả kết quả của 1 mục trong câu báo lỗi / thông báo. */
  const describe = (v: string) => (v === '' ? 'xoá từ này' : `sửa thành "${dictValueText(v)}"`);

  const handleAdd = () => {
    const k = newHeard.trim().toLowerCase();
    const v = newDelete ? '' : encodeDictValue(newCorrect.trim(), newSpacing);
    if (!k || (!newDelete && !v)) {
      setErrorMessage(newDelete ? 'Vui lòng nhập từ cần xoá!' : 'Vui lòng nhập cả cụm nghe và cụm sửa!');
      setTimeout(() => setErrorMessage(null), 3000);
      return;
    }

    // ✅ Check trùng key
    if (k in dict) {
      const existingValue = dict[k];
      if (existingValue === v) {
        setErrorMessage(`⚠️ Cụm "${k}" đã có sẵn (${describe(v)}). Không cần thêm lại!`);
      } else {
        setErrorMessage(
          `⚠️ Cụm "${k}" đã tồn tại (đang ${describe(existingValue)}).\n` +
          `Nếu muốn đổi, hãy bấm biểu tượng Sửa (✎) ở entry đó, hoặc xoá trước khi thêm.`
        );
      }
      setTimeout(() => setErrorMessage(null), 5000);
      return;
    }

    setErrorMessage(null);
    const updated = { ...dict, [k]: v };
    setDict(updated);
    setNewHeard('');
    setNewCorrect('');
    setNewSpacing(NO_SPACING);
    setNewDelete(false);
    onSave(updated);
    if (onShowToast) {
      onShowToast('success', `Đã lưu: "${k}" → ${v === '' ? 'xoá' : `"${dictValueText(v)}"`}`, 'Từ điển NÓI');
    }
  };

  const handleDelete = (key: string) => {
    const updated = { ...dict };
    delete updated[key];
    setDict(updated);
    setDeletingKey(null);
    onSave(updated);
  };

  const handleStartEdit = (key: string) => {
    setEditingKey(key);
    setEditingKeyName(key);
    const pv = parseDictValue(dict[key]);
    setEditingVal(pv.text);
    setEditingSpacing({ tightLeft: pv.tightLeft, tightRight: pv.tightRight });
    setEditingDelete(dict[key] === '');
  };

  const handleSaveEdit = (oldKey: string) => {
    const newK = editingKeyName.trim().toLowerCase();
    const newV = editingDelete ? '' : encodeDictValue(editingVal.trim(), editingSpacing);
    if (!newK || (!editingDelete && !newV)) return;

    // ✅ Check trùng key khi đổi tên key
    if (newK !== oldKey && newK in dict) {
      if (onShowToast) {
        onShowToast(
          'error',
          `Cụm "${newK}" đã tồn tại. Không thể đổi tên thành key trùng!`,
          'Từ điển NÓI'
        );
      }
      return;
    }

    const updated = { ...dict };
    if (newK !== oldKey) {
      delete updated[oldKey];
    }
    updated[newK] = newV;
    setDict(updated);
    setEditingKey(null);
    onSave(updated);
    if (onShowToast) {
      onShowToast('success', `Đã cập nhật: "${newK}" → ${newV === '' ? 'xoá' : `"${dictValueText(newV)}"`}`, 'Từ điển NÓI');
    }
  };

  const filteredEntries = Object.entries(dict).filter(([k, v]) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return k.includes(q) || dictValueText(v).toLowerCase().includes(q) || (v === '' && 'xoá'.includes(q));
  });

  const dictCount = Object.keys(dict).length;

  // ===== Style =====
  const headerClass = 'p-4 bg-emerald-700 text-white flex items-center justify-between';
  const headerIconBg = 'bg-white/15 border border-white/30';
  const headerIconColor = 'text-emerald-200';
  const infoBarClass = 'px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-900 leading-relaxed';
  const infoBarStrong = 'text-emerald-700';
  const addBarClass = 'p-4 bg-emerald-50/50 border-b border-emerald-200';
  const addBtnClass = 'w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1 transition-colors shadow-sm';
  const itemClass = 'flex items-center justify-between p-2.5 bg-slate-50 hover:bg-emerald-50/60 rounded-lg border border-emerald-200/60 transition-colors gap-2';

  return createPortal(
    <div className="fixed inset-0 z-50 bg-chrome-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden border border-emerald-300/60">
        {/* Header */}
        <div className={headerClass}>
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${headerIconBg}`}>
              <BookOpen className={`w-5 h-5 ${headerIconColor}`} />
            </div>
            <div>
              <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                Từ Điển NÓI
              </h3>
              <p className="text-xs text-emerald-100/90">
                Sửa lỗi nghe nhầm / thay thế khi bạn nói qua Micro
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Info banner */}
        <div className={infoBarClass}>
          <b>Cách hoạt động:</b> Khi bạn nói qua Micro, phần mềm tự động sửa các cụm từ ở cột
          &quot;Cụm sai/ cần thay thế &quot; thành cột &quot;Cụm sửa/thay thế &quot;.
          <br />
          Bấm nút <b className="text-rose-600">Xoá từ</b> thay vì nhập cụm sửa thì từ đó <b>bị xoá hẳn</b> khi nói (dùng cho từ đệm như &quot;nè&quot;, &quot;nhé&quot;; chỉ xoá khi là từ nguyên vẹn).
          <br />
          <span className={infoBarStrong}>
            📚 Từ điển hiện có: <b>{dictCount}</b> cặp
          </span>
        </div>

        {/* Export/Import bar + canUseDictionarySync */}
                  <div className="px-4 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center gap-2">
            <button
              onClick={onExport}
              className="px-3 py-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất file JSON</span>
            </button>
            <button
              onClick={onImportClick}
              className="px-3 py-1.5 text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg flex items-center gap-1.5 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Nhập file JSON</span>
            </button>
          </div>
        

        {/* Add form */}
        <div className={addBarClass}>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-semibold mb-1 text-emerald-900">
                Cụm sai/ cần thay thế:
              </label>
              <input
                type="text"
                value={newHeard}
                onChange={(e) => setNewHeard(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                placeholder="Từ/cụm từ nghe sai/ thay thế..."
                className="w-full px-3 py-2 text-sm bg-white rounded-lg font-mono text-rose-900 border border-emerald-300 focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="sm:col-span-5">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-semibold text-emerald-900">
                  Cụm sửa/thay thế
                </label>
                <button
                  type="button"
                  onClick={() => setNewDelete((d) => !d)}
                  title="Bật: từ ở ô bên trái sẽ bị xoá hẳn, không thay bằng gì"
                  className={`flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded border transition-colors ${
                    newDelete
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-rose-600 border-rose-200 hover:bg-rose-50'
                  }`}
                >
                  <Eraser className="w-3 h-3" />
                  Xoá từ
                </button>
              </div>
              <div className="mb-1">
                <SpacingToggles value={newSpacing} onChange={setNewSpacing} disabled={newDelete} />
              </div>
              <div className="relative">
                <input
                  type="text"
                  value={newDelete ? '' : newCorrect}
                  disabled={newDelete}
                  onChange={(e) => setNewCorrect(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                  placeholder={newDelete ? '' : 'Từ/cụm từ đúng/thay thế...'}
                  className={`w-full px-3 py-2 text-sm rounded-lg font-semibold text-emerald-900 ${
                    newDelete
                      ? 'bg-slate-100 border border-slate-200 opacity-60 cursor-not-allowed'
                      : 'bg-white border border-emerald-300 focus:ring-2 focus:ring-emerald-500'
                  }`}
                />
                {newDelete && (
                  <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <X className="w-5 h-5 text-rose-600" strokeWidth={3} />
                  </span>
                )}
              </div>
            </div>
            <div className="sm:col-span-2">
              <button onClick={handleAdd} className={addBtnClass}>
                <Plus className="w-4 h-4" />
                <span>Thêm</span>
              </button>
            </div>
          </div>
          {errorMessage && (
            <div className="text-xs text-rose-600 font-medium mt-1.5 whitespace-pre-line">{errorMessage}</div>
          )}
        </div>

        {/* Search */}
        <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm trong từ điển..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4">
          {filteredEntries.length === 0 ? (
            <p className="text-center text-slate-400 italic py-8 text-sm">
              {dictCount === 0
                ? 'Chưa có từ nào. Hãy dạy phần mềm bằng cách thêm ở trên!'
                : 'Không tìm thấy kết quả phù hợp.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredEntries.map(([k, v]) => (
                <div key={k} className={itemClass}>
                  {editingKey === k ? (
                    <>
                      <div className="flex-1 flex flex-col gap-1 min-w-0">
                        <input
                          type="text"
                          value={editingKeyName}
                          onChange={(e) => setEditingKeyName(e.target.value)}
                          className="w-full px-2 py-0.5 text-xs font-mono border border-emerald-400 rounded"
                          placeholder="Cụm nghe nhầm"
                        />
                        <div className="flex items-center gap-1">
                          <div className="relative flex-1 min-w-0">
                            <input
                              type="text"
                              value={editingDelete ? '' : editingVal}
                              disabled={editingDelete}
                              onChange={(e) => setEditingVal(e.target.value)}
                              onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit(k)}
                              className={`w-full px-2 py-0.5 text-xs font-semibold border border-emerald-400 rounded ${
                                editingDelete ? 'bg-slate-100 opacity-60 cursor-not-allowed' : ''
                              }`}
                              placeholder={editingDelete ? '' : 'Cụm sửa thành'}
                              autoFocus
                            />
                            {editingDelete && (
                              <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                <X className="w-3.5 h-3.5 text-rose-600" strokeWidth={3} />
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditingDelete((d) => !d)}
                            title="Bật: từ này sẽ bị xoá hẳn, không thay bằng gì"
                            className={`p-1 rounded border shrink-0 ${
                              editingDelete
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-white text-rose-600 border-rose-200 hover:bg-rose-50'
                            }`}
                          >
                            <Eraser className="w-3 h-3" />
                          </button>
                        </div>
                        <SpacingToggles value={editingSpacing} onChange={setEditingSpacing} disabled={editingDelete} />
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleSaveEdit(k)}
                          className="p-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-500"
                          title="Lưu"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setEditingKey(null)}
                          className="p-1.5 text-slate-500 hover:bg-slate-200 rounded"
                          title="Huỷ"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  ) : deletingKey === k ? (
                    <>
                      <span className="text-xs text-rose-900 font-semibold flex-1">
                        Xoá &quot;{k}&quot;?
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => setDeletingKey(null)}
                          className="px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-200 rounded"
                        >
                          Huỷ
                        </button>
                        <button
                          onClick={() => handleDelete(k)}
                          className="px-2 py-0.5 text-xs bg-rose-600 text-white font-bold rounded hover:bg-rose-500"
                        >
                          Xoá
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <span className="px-2 py-0.5 bg-rose-100 text-rose-800 font-mono font-bold text-xs rounded border border-rose-200 shrink-0 truncate max-w-[40%]">
                          {k}
                        </span>
                        <span className="text-slate-400 shrink-0">➔</span>
                        {v === '' ? (
                          <span className="flex items-center gap-1 text-rose-600" title="Từ này sẽ bị xoá khi nói">
                            <X className="w-4 h-4" strokeWidth={3} />
                          </span>
                        ) : (
                          <>
                            <span className="text-sm font-semibold text-emerald-800 truncate">
                              {dictValueText(v)}
                            </span>
                            <SpacingBadges tightLeft={parseDictValue(v).tightLeft} tightRight={parseDictValue(v).tightRight} />
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleStartEdit(k)}
                          className="p-1 text-blue-600 hover:bg-blue-50 rounded"
                          title="Sửa"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeletingKey(k)}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                          title="Xoá"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t flex items-center justify-between bg-emerald-50 border-emerald-200">
          <p className="text-[11px] text-emerald-800 flex items-center gap-1">
            <Mic className="w-3 h-3" />
            Từ điển lưu tự động
          </p>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-chrome-800 hover:bg-chrome-700 text-white text-xs font-semibold rounded-lg transition-colors"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};