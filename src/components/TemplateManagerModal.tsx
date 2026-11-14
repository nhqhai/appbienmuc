import React, { useState } from 'react';
import { X, Plus, Trash2, Edit2, Check, FileText } from 'lucide-react';
import { AppConfig } from '../types';
import { sortTemplatesAlpha as sortAlpha } from '../utils/alphaOrder';

interface TemplateManagerModalProps {
  config: AppConfig;
  isOpen: boolean;
  onClose: () => void;
  onSaveTemplates: (templates: string[]) => void;
}

export const TemplateManagerModal: React.FC<TemplateManagerModalProps> = ({
  config,
  isOpen,
  onClose,
  onSaveTemplates,
}) => {
  const [templates, setTemplates] = useState<string[]>(sortAlpha(config.templates));
  // Luôn hiển thị/lưu A→Z (App đã đưa config đã xếp).
  const [newTpl, setNewTpl] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deletingIndex, setDeletingIndex] = useState<number | null>(null);
  if (!isOpen) return null;

  /**
   * ✅ Chuẩn hoá tên loại VB: LUÔN kết thúc bằng "v/v" (nếu chưa có).
   * - "Quyết định" → "Quyết định v/v"
   * - "Quyết định v/v" → giữ nguyên
   * - "Quyết định  v/v" (2 space) → chuẩn hoá thành 1 space
   * - "v/v" (chỉ có v/v) → KHÔNG hợp lệ (trả về rỗng để báo lỗi)
   * - Tự động trim khoảng trắng thừa
   */
  const normalizeTemplateName = (raw: string): string => {
    let trimmed = raw.trim().replace(/\s+/g, ' ');
    if (!trimmed) return '';

    // Nếu user chỉ gõ "v/v" hoặc "v / v" → không hợp lệ
    if (/^v\s*\/\s*v$/i.test(trimmed)) return '';

    // Kiểm tra đuôi "v/v" (cho phép khoảng trắng linh hoạt: "v/v", "v / v", "v/ v"...)
    const vvPattern = /\s*v\s*\/\s*v\s*$/i;
    if (vvPattern.test(trimmed)) {
      // Đã có v/v → chuẩn hoá lại thành " v/v" chuẩn
      trimmed = trimmed.replace(vvPattern, '').trim();
      if (!trimmed) return '';
      return `${trimmed} v/v`;
    }

    // Chưa có v/v → thêm vào
    return `${trimmed} v/v`;
  };

  const handleAdd = () => {
    const normalized = normalizeTemplateName(newTpl);
    if (!normalized) {
      setErrorMessage('Tên loại VB không được để trống (hoặc chỉ có "v/v")!');
      setTimeout(() => setErrorMessage(null), 3000);
      return;
    }
    if (templates.includes(normalized)) {
      setErrorMessage(`Loại VB "${normalized}" đã tồn tại trong danh sách!`);
      setTimeout(() => setErrorMessage(null), 3000);
      return;
    }
    setErrorMessage(null);
    const updated = sortAlpha([...templates, normalized]);
    setTemplates(updated);
    setNewTpl('');
    onSaveTemplates(updated);
  };

  const handleStartEdit = (idx: number) => {
    setEditingIndex(idx);
    setEditingText(templates[idx]);
  };

  const handleSaveEdit = (idx: number) => {
    const normalized = normalizeTemplateName(editingText);
    if (!normalized) {
      setErrorMessage('Tên loại VB không được để trống (hoặc chỉ có "v/v")!');
      setTimeout(() => setErrorMessage(null), 3000);
      return;
    }
    if (templates.some((t, i) => i !== idx && t === normalized)) {
      setErrorMessage(`Đã có loại văn bản "${normalized}" trùng tên!`);
      setTimeout(() => setErrorMessage(null), 3000);
      return;
    }
    setErrorMessage(null);
    const updated = [...templates];
    updated[idx] = normalized;
    updated.splice(0, updated.length, ...sortAlpha(updated));
    setTemplates(updated);
    setEditingIndex(null);
    onSaveTemplates(updated);
  };

  const handleConfirmDelete = (idx: number) => {
    const updated = templates.filter((_, i) => i !== idx);
    setTemplates(updated);
    setDeletingIndex(null);
    onSaveTemplates(updated);
  };

  return (
    <div className="fixed inset-0 z-50 bg-chrome-900/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden border-2 border-indigo-300/60">
        <div className="p-4 bg-indigo-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/30 flex items-center justify-center shadow-inner">
              <FileText className="w-5 h-5 text-indigo-200" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                Quản Lý Loại Văn Bản
              </h3>
              <p className="text-xs text-indigo-100/90">
                Tự động xếp theo thứ tự A → Z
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

        {/* Add Input Bar */}
        <div className="p-4 bg-indigo-50/60 border-b border-indigo-200">
          <label className="block text-xs font-bold text-indigo-900 mb-1.5 flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" />
            Thêm loại văn bản mới:
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={newTpl}
              onChange={(e) => setNewTpl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              className="flex-1 px-3 py-2 text-sm bg-white border border-indigo-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-800"
            />
            <button
              onClick={handleAdd}
              disabled={!newTpl.trim()}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm Loại VB</span>
            </button>
          </div>
          {errorMessage && (
            <p className="text-xs text-rose-600 font-medium mt-1.5 animate-in fade-in">
              {errorMessage}
            </p>
          )}
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {templates.length === 0 ? (
            <p className="text-center text-slate-400 italic py-8">Chưa có loại văn bản nào.</p>
          ) : (
            templates.map((tpl, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-3 p-2.5 rounded-lg border transition-colors shadow-sm border-slate-200 bg-white hover:bg-indigo-50/40"
              >
                {editingIndex === idx ? (
                  <div className="flex-1 flex gap-2">
                    <input
                      type="text"
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit(idx)}
                      className="flex-1 px-2.5 py-1 text-sm bg-white border border-indigo-400 rounded focus:ring-2 focus:ring-indigo-500 font-semibold"
                    />
                    <button
                      onClick={() => handleSaveEdit(idx)}
                      className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-bold flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" /> Lưu
                    </button>
                    <button
                      onClick={() => setEditingIndex(null)}
                      className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded text-xs font-semibold"
                    >
                      Hủy
                    </button>
                  </div>
                ) : deletingIndex === idx ? (
                  <div className="flex-1 flex items-center justify-between bg-rose-50 p-2 rounded-lg border border-rose-200">
                    <span className="text-xs text-rose-900 font-semibold">
                      Xóa "{tpl}" và tất cả ký hiệu con?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setDeletingIndex(null)}
                        className="px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded"
                      >
                        Hủy
                      </button>
                      <button
                        onClick={() => handleConfirmDelete(idx)}
                        className="px-2.5 py-1 text-xs bg-rose-600 text-white font-bold rounded hover:bg-rose-500"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <span className="text-sm font-semibold text-slate-800 flex-1 leading-normal flex items-center gap-2">
                      <span className="text-[10px] text-indigo-700 font-mono bg-indigo-100 px-1.5 py-0.5 rounded border border-indigo-200">
                        {idx + 1}
                      </span>
                      {tpl}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleStartEdit(idx)}
                        className="p-1 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                        title="Sửa mẫu này"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeletingIndex(idx)}
                        className="p-1 text-rose-600 hover:bg-rose-50 rounded transition-colors"
                        title="Xóa mẫu này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-chrome-800 hover:bg-chrome-700 text-white text-xs font-semibold rounded-lg"
          >
            Đóng Lại
          </button>
        </div>
      </div>
    </div>
  );
};