import React, { useState, useEffect } from 'react';
import { X, Plus, Trash2, Edit2, Check, Search, Pencil } from 'lucide-react';
import { DictSpacing, NO_SPACING, encodeDictValue, parseDictValue } from '../utils/dictSpacing';
import { SpacingToggles, SpacingBadges } from './SpacingToggles';

interface WriteDictManagerModalProps {
  writeReplacements: Record<string, string>;
  isOpen: boolean;
  onClose: () => void;
  onSave: (writeReplacements: Record<string, string>) => void;
  onShowToast?: (type: 'success' | 'error' | 'warning' | 'info', message: string, title?: string, durationMs?: number) => void;
}

export const WriteDictManagerModal: React.FC<WriteDictManagerModalProps> = ({
  writeReplacements,
  isOpen,
  onClose,
  onSave,
  onShowToast,
}) => {
  const [dict, setDict] = useState<Record<string, string>>({ ...writeReplacements });
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');
  const [newSpacing, setNewSpacing] = useState<DictSpacing>(NO_SPACING);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingKeyName, setEditingKeyName] = useState('');
  const [editingVal, setEditingVal] = useState('');
  const [editingSpacing, setEditingSpacing] = useState<DictSpacing>(NO_SPACING);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDict({ ...writeReplacements });
      setNewKey('');
      setNewVal('');
      setNewSpacing(NO_SPACING);
      setErrorMessage(null);
      setSearchTerm('');
      setEditingKey(null);
      setDeletingKey(null);
    }
    // ✅ Chỉ đồng bộ lại khi modal MỞ, không phải mỗi khi writeReplacements đổi —
    // tránh việc thêm/sửa/xoá 1 từ (khiến prop này đổi) làm mất ngang ô tìm kiếm
    // hoặc huỷ dòng đang sửa dở của người dùng.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleAdd = () => {
    const k = newKey.trim().toLowerCase();
    const v = newVal.trim();
    if (!k || !v) {
      setErrorMessage('Vui lòng nhập cả cụm gõ vào và cụm thay thế!');
      setTimeout(() => setErrorMessage(null), 3000);
      return;
    }

    // ✅ Check trùng key
    const stored = encodeDictValue(v, newSpacing);
    if (k in dict) {
      const existingValue = parseDictValue(dict[k]).text;
      if (dict[k] === stored) {
        setErrorMessage(`⚠️ Cụm "${k}" đã có sẵn với kết quả "${v}". Không cần thêm lại!`);
      } else {
        setErrorMessage(
          `⚠️ Cụm "${k}" đã tồn tại (đang thay bằng "${existingValue}").\n` +
          `Nếu muốn đổi, hãy bấm biểu tượng Sửa (✎) ở entry đó, hoặc xoá trước khi thêm.`
        );
      }
      setTimeout(() => setErrorMessage(null), 5000);
      return;
    }

    setErrorMessage(null);
    const updated = { ...dict, [k]: stored };
    setDict(updated);
    setNewKey('');
    setNewVal('');
    setNewSpacing(NO_SPACING);
    onSave(updated);
    if (onShowToast) {
      onShowToast('success', `Đã lưu: "${k}" → "${v}"`, 'Từ điển VIẾT');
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
  };

  const handleSaveEdit = (oldKey: string) => {
    const newK = editingKeyName.trim().toLowerCase();
    const newV = editingVal.trim();
    if (!newK || !newV) return;

    // ✅ Check trùng key khi đổi tên key (khác key cũ + đã tồn tại)
    if (newK !== oldKey && newK in dict) {
      if (onShowToast) {
        onShowToast(
          'error',
          `Cụm "${newK}" đã tồn tại. Không thể đổi tên thành key trùng!`,
          'Từ điển VIẾT'
        );
      }
      return;
    }

    const updated = { ...dict };
    if (newK !== oldKey) {
      delete updated[oldKey];
    }
    updated[newK] = encodeDictValue(newV, editingSpacing);
    setDict(updated);
    setEditingKey(null);
    onSave(updated);
    if (onShowToast) {
      onShowToast('success', `Đã cập nhật: "${newK}" → "${newV}"`, 'Từ điển VIẾT');
    }
  };

  const filteredEntries = Object.entries(dict).filter(([k, v]) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return k.includes(q) || parseDictValue(v).text.toLowerCase().includes(q);
  });

  const dictCount = Object.keys(dict).length;

  return (
    <div className="fixed inset-0 z-50 bg-chrome-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header — style thường */}
        <div className="p-4 bg-indigo-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/30 flex items-center justify-center">
              <Pencil className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">
                Từ Điển VIẾT
              </h3>
              <p className="text-xs text-blue-100/90">
                Gõ cụm + Space → tự động thay bằng cụm khác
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
        <div className="px-4 py-2.5 bg-blue-50 border-b border-blue-200 text-xs text-blue-900 leading-relaxed">
          <b>Cách hoạt động:</b> Gõ cụm ở cột <b>&quot;Cụm gõ vào&quot;</b> + <b>Space</b> → phần mềm tự thay bằng <b>&quot;Cụm thay thế&quot;</b>. Không phân biệt HOA/thường.
          <br />
          <span className="text-blue-700">
            📚 Từ điển hiện có: <b>{dictCount}</b> cặp
          </span>
        </div>

        {/* Add form */}
        <div className="p-4 bg-slate-50 border-b border-slate-200">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Cụm gõ vào (VD: <span className="text-rose-600 font-mono">mtv</span>):
              </label>
              <input
                type="text"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                placeholder="Cụm cần gõ..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono text-rose-900"
              />
            </div>
            <div className="sm:col-span-5">
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-bold text-slate-700">
                  Cụm thay thế (VD: <span className="text-emerald-700 font-mono">một thành viên</span>):
                </label>
                <SpacingToggles value={newSpacing} onChange={setNewSpacing} />
              </div>
              <input
                type="text"
                value={newVal}
                onChange={(e) => setNewVal(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                placeholder="Cụm sẽ hiện ra..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-semibold text-emerald-900"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                onClick={handleAdd}
                className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1 transition-colors shadow-sm"
              >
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
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4">
          {filteredEntries.length === 0 ? (
            <p className="text-center text-slate-400 italic py-8 text-sm">
              {dictCount === 0
                ? 'Chưa có từ nào. Thêm cặp từ ở trên!'
                : 'Không tìm thấy kết quả phù hợp.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredEntries.map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center justify-between p-2.5 bg-slate-50 hover:bg-blue-50/50 rounded-lg border border-slate-200 transition-colors gap-2"
                >
                  {editingKey === k ? (
                    <>
                      <div className="flex-1 flex flex-col gap-1 min-w-0">
                        <input
                          type="text"
                          value={editingKeyName}
                          onChange={(e) => setEditingKeyName(e.target.value)}
                          className="w-full px-2 py-0.5 text-xs font-mono border border-blue-400 rounded"
                          placeholder="Cụm gõ vào"
                        />
                        <input
                          type="text"
                          value={editingVal}
                          onChange={(e) => setEditingVal(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit(k)}
                          className="w-full px-2 py-0.5 text-xs font-semibold border border-emerald-400 rounded"
                          placeholder="Cụm thay thế"
                          autoFocus
                        />
                        <SpacingToggles value={editingSpacing} onChange={setEditingSpacing} />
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
                        <span className="text-sm font-semibold text-emerald-800 truncate">
                          {parseDictValue(v).text}
                        </span>
                        <SpacingBadges tightLeft={parseDictValue(v).tightLeft} tightRight={parseDictValue(v).tightRight} />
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
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-chrome-800 hover:bg-chrome-700 text-white text-xs font-semibold rounded-lg transition-colors"
          >
            Đóng Lại
          </button>
        </div>
      </div>
    </div>
  );
};