import React, { useState, useEffect, useCallback, useRef } from 'react';
import { X, Plus, Trash2, Edit2, Check, Tag, FolderOpen, Brain } from 'lucide-react';
import { AppConfig, SuffixItem } from '../types';
import { sortSuffixesAlpha as sortSuffixAlpha } from '../utils/alphaOrder';
import { useInlineSuggestion } from '../utils/useInlineSuggestion';
import { LearnerProfile, profileTree } from '../utils/suffixLearnerStorage';
interface SuffixManagerModalProps {
  config: AppConfig;
  isOpen: boolean;
  onClose: () => void;
  onSaveSuffixes: (suffixItems: SuffixItem[], renamedFrom?: SuffixItem, renamedTo?: SuffixItem) => void;
  /** ✅ Loại VB đang dùng ở UI — dropdown "Thuộc Loại văn bản" sẽ mặc định chọn cái này */
  currentTpl?: string;
  /** ✅ Ký hiệu VB đang dùng ở UI — khi mở modal sẽ tự cuộn tới + đánh dấu dòng này */
  currentSuffix?: string;
  /** Mở khung "Học ký hiệu". Bỏ trống thì không hiện nút. */
  onOpenLearner?: () => void;
  /** Các bộ học và bộ đang dùng — để chuyển/sao chép nhiều ký hiệu sang bộ khác cùng lúc. */
  profiles?: LearnerProfile[];
  activeProfileId?: string;
  onMoveToProfile?: (items: SuffixItem[], targetId: string, mode: 'move' | 'copy') => void;
}

export const SuffixManagerModal: React.FC<SuffixManagerModalProps> = ({
  config,
  isOpen,
  onClose,
  onSaveSuffixes,
  currentTpl = '',
  currentSuffix = '',
  onOpenLearner,
  profiles = [],
  activeProfileId = '',
  onMoveToProfile,
}) => {
  const [items, setItems] = useState<SuffixItem[]>(sortSuffixAlpha(config.suffixItems));
  const [newCode, setNewCode] = useState('');
  const [newRef, setNewRef] = useState(config.templates[0] || '');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState('');
  const [editingRef, setEditingRef] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [moveTarget, setMoveTarget] = useState('');
  /** ✅ Vùng cuộn của danh sách — để cuộn tới ký hiệu đang dùng khi vừa mở modal */
  const listScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen || !currentSuffix) return;
    const raf = requestAnimationFrame(() => {
      const box = listScrollRef.current;
      if (!box) return;
      const target = Array.from(
        box.querySelectorAll<HTMLElement>('[data-suffix-key]')
      ).find((el) => el.dataset.suffixKey === `${currentTpl}::${currentSuffix}`);
      if (!target) return;
      const boxRect = box.getBoundingClientRect();
      const tRect = target.getBoundingClientRect();
      box.scrollTop += tRect.top - boxRect.top - (box.clientHeight - tRect.height) / 2;
    });
    return () => cancelAnimationFrame(raf);
    // chỉ chạy lúc mở modal
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  /**
   * ✅ Khi mở modal: reset state + set dropdown "Thuộc Loại văn bản" theo currentTpl
   * (nếu currentTpl hợp lệ và có trong danh sách templates).
   */
  useEffect(() => {
    if (!isOpen) return;
    setItems(sortSuffixAlpha(config.suffixItems));
    setNewCode('');
    setErrorMessage(null);
    setEditingKey(null);
    setDeletingKey(null);
    setPicked(new Set());
    setMoveTarget('');

    // ✅ Ưu tiên currentTpl (đang dùng ở UI), fallback về templates[0]
    const initialRef =
      currentTpl && config.templates.includes(currentTpl)
        ? currentTpl
        : (config.templates[0] || '');
    setNewRef(initialRef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const makeKey = (it: SuffixItem) => `${it.templateRef}::${it.code}`;

  /**
   * ✅ Chuẩn hoá ký hiệu VB: LUÔN bắt đầu bằng dấu "/".
   */
  const normalizeSuffixCode = (raw: string): string => {
    let trimmed = raw.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('-')) {
      trimmed = trimmed.slice(1).trim();
      if (!trimmed) return '';
    }
    if (trimmed.startsWith('/')) return trimmed;
    return '/' + trimmed;
  };

  /**
   * ✅ Tìm phần gợi ý cần nối thêm cho ô "Mã ký hiệu".
   */
  const findSuggestionSuffix = useCallback(
    (typed: string): string | undefined => {
      const raw = typed.trim();
      if (!raw) return undefined;

      const normTyped = raw.replace(/^\//, '').toUpperCase();
      if (!normTyped) return undefined;

      const pool = items
        .filter((it) => it.templateRef === newRef)
        .map((it) => it.code.replace(/^\//, ''))
        .filter((code) => code.toUpperCase().startsWith(normTyped))
        .filter((code) => code.toUpperCase() !== normTyped);

      if (pool.length === 0) return undefined;

      pool.sort((a, b) => a.length - b.length);
      return pool[0].slice(normTyped.length);
    },
    [items, newRef],
  );

  /**
   * ✅ CHUẨN HOÁ KHI CHỐT GỢI Ý (Tab).
   */
  const acceptTransform = useCallback(
    (finalValue: string): string => {
      const raw = finalValue.trim();
      if (!raw) return finalValue;

      const normFinal = raw.replace(/^\//, '').toUpperCase();

      const match = items.find(
        (it) =>
          it.templateRef === newRef &&
          it.code.replace(/^\//, '').toUpperCase() === normFinal,
      );

      return match ? match.code : finalValue;
    },
    [items, newRef],
  );

  const {
    ref: codeInputRef,
    handleChange: handleCodeChange,
    handleKeyDown: handleCodeKeyDown,
    handleBlur: handleCodeBlur,
  } = useInlineSuggestion<HTMLInputElement>({
    value: newCode,
    onChange: setNewCode,
    findSuggestionSuffix,
    enabled: isOpen && editingKey === null,
    acceptTransform,
  });

  if (!isOpen) return null;

  const handleAdd = () => {
    const code = normalizeSuffixCode(newCode);
    const ref = newRef.trim();
    if (!code || !ref) {
      setErrorMessage('Vui lòng nhập đủ ký hiệu và chọn loại văn bản!');
      setTimeout(() => setErrorMessage(null), 3000);
      return;
    }
    if (items.some((it) => it.code === code && it.templateRef === ref)) {
      setErrorMessage('Ký hiệu này đã tồn tại trong nhóm loại VB đã chọn!');
      setTimeout(() => setErrorMessage(null), 3000);
      return;
    }
    setErrorMessage(null);
    const updated = sortSuffixAlpha([...items, { code, templateRef: ref }]);
    setItems(updated);
    setNewCode('');
    onSaveSuffixes(updated);
  };

  const handleStartEdit = (it: SuffixItem) => {
    setEditingKey(makeKey(it));
    setEditingCode(it.code);
    setEditingRef(it.templateRef);
  };

  const handleSaveEdit = (oldIt: SuffixItem) => {
    const code = normalizeSuffixCode(editingCode);
    const ref = editingRef.trim();
    if (!code || !ref) return;

    // Giữ nguyên mọi thuộc tính khác của ký hiệu (kể cả dữ liệu cũ) khi đổi tên.
    const newIt: SuffixItem = { ...oldIt, code, templateRef: ref };
    const mapped = items.map((it) => {
      if (makeKey(it) === makeKey(oldIt)) {
        return newIt;
      }
      return it;
    });
    const updated = sortSuffixAlpha(mapped);
    setItems(updated);
    setEditingKey(null);
    const changed = newIt.code !== oldIt.code || newIt.templateRef !== oldIt.templateRef;
    onSaveSuffixes(updated, changed ? oldIt : undefined, changed ? newIt : undefined);
  };

  const handleConfirmDelete = (it: SuffixItem) => {
    const updated = items.filter((x) => makeKey(x) !== makeKey(it));
    setItems(updated);
    setDeletingKey(null);
    onSaveSuffixes(updated);
  };

  const grouped: Record<string, SuffixItem[]> = {};
  items.forEach((it) => {
    if (!grouped[it.templateRef]) grouped[it.templateRef] = [];
    grouped[it.templateRef].push(it);
  });

  const orderedGroups = config.templates
    .filter((tpl) => grouped[tpl] && grouped[tpl].length > 0)
    .map((tpl) => ({ tpl, list: grouped[tpl] }));

  return (
    <div className="fixed inset-0 z-50 bg-chrome-900/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden border-2 border-indigo-300/60">
        {/* Header */}
        <div className="p-4 bg-indigo-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/30 flex items-center justify-center shadow-inner">
              <Tag className="w-5 h-5 text-indigo-200" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                Quản Lý Ký Hiệu Văn Bản
              </h3>
              <p className="text-xs text-indigo-100/90">
                Tự động xếp theo thứ tự A → Z trong từng nhóm Loại VB
              </p>
            </div>
          </div>
          {onOpenLearner && (
            <button
              onClick={onOpenLearner}
              className="mr-2 ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/30 text-xs font-bold text-white transition-colors"
              title="Học ký hiệu"
            >
              <Brain className="w-4 h-4 text-indigo-200" /> Học ký hiệu
            </button>
          )}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Add bar */}
        <div className="p-4 bg-indigo-50/60 border-b border-indigo-200">
          <label className="block text-xs font-bold text-indigo-900 mb-1.5 flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" />
            Thêm ký hiệu mới:
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Mã ký hiệu:
              </label>
              <input
                ref={codeInputRef}
                type="text"
                value={newCode}
                onChange={handleCodeChange}
                onKeyDown={(e) => {
                  handleCodeKeyDown(e);
                  if (e.defaultPrevented) return;
                  if (e.key === 'Enter') handleAdd();
                }}
                onBlur={handleCodeBlur}
                className="w-full px-3 py-2 text-sm bg-white border border-indigo-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-mono font-bold text-indigo-900"
              />
            </div>
            <div className="sm:col-span-6">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Thuộc Loại văn bản:
              </label>
              <select
                value={newRef}
                onChange={(e) => setNewRef(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-indigo-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-800 cursor-pointer"
              >
                {config.templates.map((tpl, i) => (
                  <option key={i} value={tpl}>{tpl}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <button
                onClick={handleAdd}
                className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1 transition-colors shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm</span>
              </button>
            </div>
          </div>
          {errorMessage && (
            <p className="text-xs text-rose-600 font-medium mt-1.5 animate-in fade-in">
              {errorMessage}
            </p>
          )}
        </div>

        {/* Chuyển / sao chép nhiều ký hiệu sang bộ học khác */}
        {onMoveToProfile && profiles.length > 1 && (
          <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-200 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-amber-900">Đã chọn {picked.size} ký hiệu</span>
            <button
              onClick={() => setPicked(picked.size === items.length ? new Set() : new Set(items.map(makeKey)))}
              className="px-2 py-1 rounded border border-amber-300 bg-white hover:bg-amber-100 font-semibold text-amber-900"
            >
              {picked.size === items.length ? 'Bỏ chọn hết' : 'Chọn tất cả'}
            </button>
            <span className="text-slate-600 ml-1">→ sang bộ học:</span>
            <select
              value={moveTarget}
              onChange={(e) => setMoveTarget(e.target.value)}
              className="px-2 py-1 rounded border border-amber-300 bg-white font-semibold text-slate-800 cursor-pointer"
            >
              <option value="">-- chọn bộ học --</option>
              {profileTree(profiles).filter((p) => p.id !== activeProfileId).map((p) => (
                <option key={p.id} value={p.id}>{'\u00A0\u00A0'.repeat(p.depth)}{p.depth > 0 ? '└ ' : ''}{p.name}</option>
              ))}
            </select>
            <button
              disabled={picked.size === 0 || !moveTarget}
              onClick={() => {
                onMoveToProfile(items.filter((it) => picked.has(makeKey(it))), moveTarget, 'move');
                setItems((prev) => prev.filter((it) => !picked.has(makeKey(it))));
                setPicked(new Set());
              }}
              className="px-3 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-bold disabled:opacity-40 disabled:cursor-not-allowed"
              title="Chuyển hẳn sang bộ kia (kèm các mẫu đã học của ký hiệu), bộ này không còn các ký hiệu đó"
            >
              Chuyển
            </button>
            <button
              disabled={picked.size === 0 || !moveTarget}
              onClick={() => {
                onMoveToProfile(items.filter((it) => picked.has(makeKey(it))), moveTarget, 'copy');
                setPicked(new Set());
              }}
              className="px-3 py-1 rounded border border-amber-400 bg-white hover:bg-amber-100 text-amber-900 font-bold disabled:opacity-40 disabled:cursor-not-allowed"
              title="Giữ nguyên ở bộ này và thêm một bản sang bộ kia"
            >
              Sao chép
            </button>
          </div>
        )}

        {/* Grouped list */}
        <div ref={listScrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
          {orderedGroups.length === 0 ? (
            <p className="text-center text-slate-400 italic py-8">Chưa có ký hiệu nào.</p>
          ) : (
            orderedGroups.map(({ tpl, list }) => (
              <div key={tpl} className="border border-indigo-200/70 rounded-xl overflow-hidden bg-white shadow-sm">
                <div className="px-3 py-2 bg-indigo-50 border-b border-indigo-200 flex items-center gap-2">
                  {onMoveToProfile && profiles.length > 1 && (
                    <input
                      type="checkbox"
                      className="accent-amber-600 cursor-pointer"
                      title="Chọn cả nhóm"
                      checked={list.every((it) => picked.has(makeKey(it)))}
                      onChange={(e) => {
                        const next = new Set(picked);
                        list.forEach((it) => (e.target.checked ? next.add(makeKey(it)) : next.delete(makeKey(it))));
                        setPicked(next);
                      }}
                    />
                  )}
                  <FolderOpen className="w-3.5 h-3.5 text-indigo-700" />
                  <span className="text-xs font-bold text-indigo-900 uppercase tracking-wide">{tpl}</span>
                  <span className="text-[10px] text-indigo-700 bg-white/70 px-1.5 py-0.5 rounded-full border border-indigo-300 font-semibold">
                    {list.length} ký hiệu
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {list.map((it) => {
                    const k = makeKey(it);
                    const isEditing = editingKey === k;
                    const isDeleting = deletingKey === k;
                    const isCurrent = !!currentSuffix && it.templateRef === currentTpl && it.code === currentSuffix;

                    return (
                      <div
                        key={k}
                        data-suffix-key={k}
                        className={`px-3 py-2 flex items-center justify-between gap-3 transition-colors hover:bg-indigo-50/40 ${
                          isCurrent ? 'bg-indigo-100/70 border-l-4 border-indigo-500' : ''}`}
                      >
                        {isEditing ? (
                          <div className="flex-1 flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={editingCode}
                              onChange={(e) => setEditingCode(e.target.value)}
                              className="flex-1 px-2.5 py-1 text-sm bg-white border border-indigo-400 rounded font-mono font-bold text-indigo-900 focus:ring-2 focus:ring-indigo-500"
                            />
                            <select
                              value={editingRef}
                              onChange={(e) => setEditingRef(e.target.value)}
                              className="flex-1 px-2.5 py-1 text-sm bg-white border border-indigo-400 rounded font-semibold text-slate-800 cursor-pointer"
                            >
                              {config.templates.map((t, i) => (
                                <option key={i} value={t}>{t}</option>
                              ))}
                            </select>
                            <button
                              onClick={() => handleSaveEdit(it)}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-bold flex items-center justify-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" /> Lưu
                            </button>
                            <button
                              onClick={() => setEditingKey(null)}
                              className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded text-xs font-semibold"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : isDeleting ? (
                          <div className="flex-1 flex items-center justify-between bg-rose-50 p-2 rounded-lg border border-rose-200">
                            <span className="text-xs text-rose-900 font-semibold">
                              Xác nhận xóa ký hiệu "{it.code}"?
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => setDeletingKey(null)}
                                className="px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded"
                              >
                                Hủy
                              </button>
                              <button
                                onClick={() => handleConfirmDelete(it)}
                                className="px-2.5 py-1 text-xs bg-rose-600 text-white font-bold rounded hover:bg-rose-500"
                              >
                                Xóa
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              {onMoveToProfile && profiles.length > 1 && (
                                <input
                                  type="checkbox"
                                  className="accent-amber-600 cursor-pointer"
                                  checked={picked.has(k)}
                                  onChange={(e) => {
                                    const next = new Set(picked);
                                    if (e.target.checked) next.add(k); else next.delete(k);
                                    setPicked(next);
                                  }}
                                />
                              )}
                              <span className="px-2.5 py-1 bg-indigo-50 text-indigo-900 font-mono font-bold text-xs rounded border border-indigo-300 shrink-0">
                                {it.code}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => handleStartEdit(it)}
                                className="p-1 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                title="Sửa ký hiệu"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setDeletingKey(k)}
                                className="p-1 text-rose-600 hover:bg-rose-50 rounded transition-colors"
                                title="Xoá ký hiệu"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col items-end gap-1.5">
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