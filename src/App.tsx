import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense } from 'react';
import { Header } from './components/Header';
import { DossierConfigCard } from './components/DossierConfigCard';
import { FastInputBar } from './components/FastInputBar';
import { ReviewTable } from './components/ReviewTable';
import { TemplateManagerModal } from './components/TemplateManagerModal';
import { SuffixManagerModal } from './components/SuffixManagerModal';
import { WriteDictManagerModal } from './components/WriteDictManagerModal';
import { SpeechDictManagerModal } from './components/SpeechDictManagerModal';
import { EditRowModal } from './components/EditRowModal';
import { ExportModal } from './components/ExportModal';
import { StatusBar } from './components/StatusBar';
import { BackupModal } from './components/BackupModal';
import { MiniHeader } from './components/MiniHeader';
import { ScrollTopButton } from './components/ScrollTopButton';
import { ScrollBottomButton } from './components/ScrollBottomButton';
import { ConfirmModal, ConfirmDialogOptions } from './components/ConfirmModal';
import { BulkAssignModal, BulkAssignPayload } from './components/BulkAssignModal';
import { ToastNotification, ToastMessage } from './components/ToastNotification';

import { DocumentItem, DossierInfo, AppConfig, SuffixItem, DictionaryBundle } from './types';
import { DEFAULT_DOSSIER_INFO, DEFAULT_CONFIG, INITIAL_SAMPLE_DOCS } from './utils/defaultConfig';
import { dropOrphanSuffixes, loadConfig, saveConfig } from './utils/configStorage';
import { sortTemplatesAlpha, sortSuffixesAlpha } from './utils/alphaOrder';
import { computeDelta } from './utils/dictionaryDelta';
import { CORRECTED_SAMPLE_WEIGHT, LearnedSample, SuffixLearner, codeKey, normalizeName } from './utils/suffixLearner';
import {
  addProfile,
  loadLearnedData,
  loadProfiles,
  removeProfile,
  renameProfile,
  saveLearnedData,
  saveProfiles,
} from './utils/suffixLearnerStorage';
import { exportToExcel, ExportResult } from './utils/excelExporter';
import { importFromExcel } from './utils/excelImporter';
import {
  padZero,
  validateDateString,
  composeDateString,
  getSuggestedNextPage,
  splitTitleByVv,
  warmUpFormatter,
} from './utils/textFormatter';
import {
  readDictionaryFile,
  mergeBundleIntoConfig,
  overwriteBundleIntoConfig,
} from './utils/dictionaryExporter';

const STORAGE_KEY_ITEMS = 'smart_mucluc_items_v5';
const STORAGE_KEY_DOSSIER = 'smart_mucluc_dossier_v5';
const STORAGE_KEY_AUTHOR_HISTORY = 'smart_mucluc_author_history_v1';
const STORAGE_KEY_YEAR_HISTORY = 'smart_mucluc_year_history_v1';
const STORAGE_KEY_DOC_NAME_HISTORY = 'smart_mucluc_doc_name_history_v1';
const SESSION_KEY_RESET_MODE = 'reset_mode';

const MAX_AUTHOR_HISTORY = 50;

/** ✅ Số kế tiếp (không chữ, giữ độ rộng số 0) — dùng khi thêm/nhân đôi dòng. */
function bumpNumber(value: string, by: number = 1): string | null {
  const s = String(value ?? '').trim();
  const m = s.match(/^(\D*)(\d+)(\D*)$/);
  if (!m) return null;
  return padZero(parseInt(m[2], 10) + by, m[2].length);
}

function extractYearFromDate(dateStr: string): string {
  const m = (dateStr || '').match(/(\d{4})\s*$/);
  return m ? m[1] : '';
}

// Cửa sổ học ký hiệu (học từ Excel, kiểm tra độ chính xác, sao lưu) nạp theo nhu cầu để trang mở nhanh hơn.
const SuffixLearnerModalLazy = React.lazy(async () => {
  const mod = await import('./components/SuffixLearnerModal');
  return { default: mod.SuffixLearnerModal };
});

/** Đánh lại STT liên tục theo vị trí hiện tại (không đụng tới Tờ số). */
const renumberStt = (list: DocumentItem[]): DocumentItem[] =>
  list.map((it, idx) => ({ ...it, stt: idx + 1 }));

const makeDocId = (): string =>
  'doc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);

export default function App() {
  const [dossier, setDossier] = useState<DossierInfo>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_DOSSIER);
      return saved ? JSON.parse(saved) : DEFAULT_DOSSIER_INFO;
    } catch {
      return DEFAULT_DOSSIER_INFO;
    }
  });

  const [items, setItems] = useState<DocumentItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ITEMS);
      return saved ? JSON.parse(saved) : INITIAL_SAMPLE_DOCS;
    } catch {
      return INITIAL_SAMPLE_DOCS;
    }
  });

  const [config, setConfig] = useState<AppConfig>(loadConfig);

  const [authorHistory, setAuthorHistory] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_AUTHOR_HISTORY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [yearHistory, setYearHistory] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_YEAR_HISTORY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [docNameHistory, setDocNameHistory] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_DOC_NAME_HISTORY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // ✅ Loại VB / Ký hiệu VB luôn hiển thị A → Z (kể cả ô chọn bên ngoài,
  // không cần mở modal), đồng thời khi lưu cũng được xếp A → Z (xem handleSaveTemplates / handleSaveSuffixes).
  const displayConfig = useMemo<AppConfig>(
    () => ({ ...config, templates: sortTemplatesAlpha(config.templates), suffixItems: sortSuffixesAlpha(config.suffixItems) }),
    [config]
  );

  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [isSuffixesOpen, setIsSuffixesOpen] = useState(false);
  const [isLearnerOpen, setIsLearnerOpen] = useState(false);
  const [isWriteDictOpen, setIsWriteDictOpen] = useState(false);
  const [isSpeechDictOpen, setIsSpeechDictOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isBackupOpen, setIsBackupOpen] = useState(false);

  const [resetToken, setResetToken] = useState(0);

  const [editModalItem, setEditModalItem] = useState<DocumentItem | null>(null);
  const [editModalIndex, setEditModalIndex] = useState<number | null>(null);

  const [confirmOptions, setConfirmOptions] = useState<ConfirmDialogOptions | null>(null);

  const [isBulkAssignOpen, setIsBulkAssignOpen] = useState(false);
  const [quickDay, setQuickDay] = useState('');
  const [quickMonth, setQuickMonth] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: 'success' | 'error' | 'warning' | 'info', message: string, title?: string, durationMs: number = 4000, action?: { label: string; onClick: () => void }) => {
    const id = 'toast_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    setToasts((prev) => [...prev, { id, type, message, title, action }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, durationMs);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // ===== Bộ học ký hiệu từ trích yếu — lưu ở khoá localStorage riêng, không đụng dữ liệu khác =====
  const [learnerProfiles, setLearnerProfiles] = useState(loadProfiles);
  const [suffixLearner, setSuffixLearner] = useState(() => new SuffixLearner(loadLearnedData(learnerProfiles.active)));
  const [, setLearnerVersion] = useState(0);
  const handleSuffixLearnerChanged = useCallback(() => {
    if (!saveLearnedData(suffixLearner.getData(), learnerProfiles.active)) {
      addToast('warning', 'Không lưu được dữ liệu học ký hiệu (bộ nhớ trình duyệt đầy?). Hãy xuất sao lưu rồi xoá bớt.', 'Học ký hiệu', 8000);
    }
    setLearnerVersion((v) => v + 1);
  }, [suffixLearner, learnerProfiles.active, addToast]);

  /** Đổi sang bộ học khác (vd cơ sở khác dùng ký hiệu khác): lưu bộ hiện tại rồi nạp bộ được chọn. */
  const applyProfileState = useCallback(
    (next: typeof learnerProfiles) => {
      saveLearnedData(suffixLearner.getData(), learnerProfiles.active);
      saveProfiles(next);
      setLearnerProfiles(next);
      setSuffixLearner(new SuffixLearner(loadLearnedData(next.active)));
    },
    [suffixLearner, learnerProfiles]
  );
  const learnerProfileActions = {
    profiles: learnerProfiles.profiles,
    activeId: learnerProfiles.active,
    onSwitch: (id: string) => applyProfileState({ ...learnerProfiles, active: id }),
    onCreate: (name: string) => applyProfileState(addProfile(learnerProfiles, name)),
    onRename: (id: string, name: string) => {
      const next = renameProfile(learnerProfiles, id, name);
      saveProfiles(next);
      setLearnerProfiles(next);
    },
    onRemove: (id: string) => applyProfileState(removeProfile(learnerProfiles, id)),
  };

  // Từ khoá gắn tay của phiên bản cũ: nạp vào bộ học đúng một lần cho mỗi Loại VB (học luôn bật, không cần thao tác).
  useEffect(() => {
    const allTemplates = Array.from(new Set([...config.templates, ...suffixLearner.getData().enabledTemplates]));
    const merged = allTemplates.map((tpl) => suffixLearner.mergeLegacyKeywords(tpl, config.suffixItems));
    if (merged.some((added) => added > 0)) handleSuffixLearnerChanged();
    // Chỉ chạy khi đổi bộ học; không chạy lại mỗi lần sửa danh mục.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suffixLearner]);

  /** Mẫu học tương ứng một dòng văn bản; null nếu thiếu thông tin để học. */
  const learnedSampleOf = (item: DocumentItem): { template: string; sample: LearnedSample } | null => {
    if (!item.tpl_part || !item.suffix_part || !item.name_part?.trim()) return null;
    const year = Number(extractYearFromDate(item.date));
    return { template: item.tpl_part, sample: { n: item.name_part, k: item.suffix_part, ...(year ? { y: year } : {}) } };
  };

  /**
   * Người dùng sửa (hoặc gán hàng loạt) một dòng → bộ học gỡ bản cũ và học lại bản mới, để lần nhập sau
   * không lặp lại ký hiệu sai. Chỉ khi Loại VB tương ứng đang bật học.
   */
  const relearnItem = (oldItem: DocumentItem, newItem: DocumentItem, weight: number = CORRECTED_SAMPLE_WEIGHT) => {
    const before = learnedSampleOf(oldItem);
    const after = learnedSampleOf(newItem);
    const identity = (x: typeof before) => (x ? `${x.template}|${normalizeName(x.sample.n)}|${codeKey(x.sample.k)}|${x.sample.y ?? ''}` : '');
    if (identity(before) === identity(after)) return; // sửa ghi chú, tờ số... không liên quan tới ký hiệu
    const oldTarget = before && suffixLearner.isEnabled(before.template) ? before : null;
    const newTarget = after && suffixLearner.isEnabled(after.template) ? after : null;
    const changed = newTarget
      ? suffixLearner.relearn(newTarget.template, oldTarget, newTarget.sample, weight)
      : oldTarget
        ? suffixLearner.unlearn(oldTarget.template, oldTarget.sample)
        : false;
    if (changed) handleSuffixLearnerChanged();
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dictFileInputRef = useRef<HTMLInputElement>(null);

  // ===== Chuẩn bị sẵn bộ xử lý từ điển lúc rảnh (không đổi kết quả, chỉ tránh khựng lần dùng đầu) =====
  useEffect(() => {
    return warmUpFormatter(config.speechReplacements, config.writeReplacements);
  }, [config.speechReplacements, config.writeReplacements]);

  // ===== Auto-save =====
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ITEMS, JSON.stringify(items));
    } catch {}
  }, [items]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DOSSIER, JSON.stringify(dossier));
    } catch {}
  }, [dossier]);

  useEffect(() => {
    saveConfig(config);
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_AUTHOR_HISTORY, JSON.stringify(authorHistory));
    } catch {}
  }, [authorHistory]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_YEAR_HISTORY, JSON.stringify(yearHistory));
    } catch {}
  }, [yearHistory]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DOC_NAME_HISTORY, JSON.stringify(docNameHistory));
    } catch {}
  }, [docNameHistory]);

  // ===== Học tác giả / năm / tên hồ sơ =====
  const handleLearnAuthor = useCallback((author: string) => {
    const trimmed = author.trim();
    if (!trimmed) return;
    setAuthorHistory((prev) => {
      const filtered = prev.filter((a) => a !== trimmed);
      return [trimmed, ...filtered].slice(0, MAX_AUTHOR_HISTORY);
    });
  }, []);

  const handleLearnYear = useCallback((year: string) => {
    const trimmed = year.trim();
    if (!trimmed) return;
    setYearHistory((prev) => {
      const filtered = prev.filter((y) => y !== trimmed);
      return [trimmed, ...filtered].slice(0, MAX_AUTHOR_HISTORY);
    });
  }, []);

  const handleLearnDocName = useCallback((docName: string) => {
    const trimmed = docName.trim();
    if (!trimmed) return;
    setDocNameHistory((prev) => {
      const filtered = prev.filter((n) => n !== trimmed);
      return [trimmed, ...filtered].slice(0, MAX_AUTHOR_HISTORY);
    });
  }, []);

  // ============================================================
  // ✅ IMPORT DICTIONARY
  // ============================================================
  const handleImportDictionaryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const bundle: DictionaryBundle = await readDictionaryFile(file);

      setConfirmOptions({
        title: 'Nhập từ điển từ file',
        message: `File: ${file.name}\n\n` +
          `✏️ Từ điển VIẾT: ${Object.keys(bundle.writeReplacements || {}).length} cặp\n` +
          `🎤 Từ điển NÓI: ${Object.keys(bundle.speechReplacements || {}).length} cặp\n` +
          `👤 Tác giả: ${(bundle.authorHistory || []).length}\n` +
          `💡 Gợi ý nội dung: ${(bundle.savedNames || []).length}\n\n` +
          `Bạn muốn:\n` +
          `• MERGE — giữ từ điển cũ + thêm cặp mới\n` +
          `• GHI ĐÈ — xoá hết, thay bằng file này`,
        variant: 'primary',
        confirmText: 'MERGE (Giữ cũ + Thêm mới)',
        cancelText: 'GHI ĐÈ (Xoá hết)',
        onConfirm: () => {
          const merged = mergeBundleIntoConfig(config, bundle);
          setConfig((prev) => ({ ...prev, ...merged }));
          const mergedAuthors = Array.from(new Set([...authorHistory, ...(bundle.authorHistory || [])]));
          setAuthorHistory(mergedAuthors.slice(0, MAX_AUTHOR_HISTORY));
          addToast('success', `Đã MERGE từ điển từ "${file.name}"!`, 'Nhập từ điển');
        },
        onCancel: () => {
          const overwritten = overwriteBundleIntoConfig(bundle);
          setConfig((prev) => ({ ...prev, ...overwritten }));
          setAuthorHistory((bundle.authorHistory || []).slice(0, MAX_AUTHOR_HISTORY));
          addToast('success', `Đã GHI ĐÈ từ điển từ "${file.name}"!`, 'Nhập từ điển');
        },
      });
    } catch (err: any) {
      addToast('error', `Lỗi đọc file: ${err.message || String(err)}`, 'Lỗi Nhập Từ Điển');
    } finally {
      if (dictFileInputRef.current) dictFileInputRef.current.value = '';
    }
  };

  const handleExportDictionary = () => {
    try {
      const bundle: DictionaryBundle = {
        version: '2.0',
        exportedAt: new Date().toISOString(),
        writeReplacements: { ...config.writeReplacements },
        speechReplacements: { ...config.speechReplacements },
        authorHistory: [...authorHistory],
        savedNames: [...config.saved_names],
        deletedWriteKeys: computeDelta(config.writeReplacements, DEFAULT_CONFIG.writeReplacements).removed,
        deletedSpeechKeys: computeDelta(config.speechReplacements, DEFAULT_CONFIG.speechReplacements).removed,
      };

      const json = JSON.stringify(bundle, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const date = new Date();
      const yyyy = date.getFullYear();
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const dd = String(date.getDate()).padStart(2, '0');
      const fileName = `tu_dien_tong_hop_${yyyy}-${mm}-${dd}.json`;

      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      addToast('success', 'Đã xuất file từ điển tổng hợp!', 'Export');
    } catch (err) {
      addToast('error', 'Lỗi xuất file: ' + String(err), 'Export');
    }
  };

  const handleImportDictClick = () => {
    dictFileInputRef.current?.click();
  };

  // ============================================================
  // ✅ XỬ LÝ TEMPLATES
  // ============================================================
  const handleSaveTemplates = (incomingTemplates: string[]) => {
    setConfig((prev) => {
      // Luôn tự xếp A → Z khi lưu (thêm / sửa tên / xoá đều nhảy đúng vị trí).
      const newTemplates = sortTemplatesAlpha(incomingTemplates);
      const oldTemplates = prev.templates;
      const removedTemplates = oldTemplates.filter((t) => !newTemplates.includes(t));
      const addedTemplates = newTemplates.filter((t) => !oldTemplates.includes(t));

      let newSuffixItems = [...prev.suffixItems];

      const isRename =
        oldTemplates.length === newTemplates.length &&
        removedTemplates.length === 1 &&
        addedTemplates.length === 1;

      const deletedTemplates = isRename ? [] : removedTemplates;

      if (isRename) {
        const oldTpl = removedTemplates[0];
        const newTpl = addedTemplates[0];
        newSuffixItems = newSuffixItems.map((s) =>
          s.templateRef === oldTpl ? { ...s, templateRef: newTpl } : s
        );
        setItems((prevItems) =>
          prevItems.map((it) =>
            it.tpl_part === oldTpl ? { ...it, tpl_part: newTpl } : it
          )
        );
      } else if (deletedTemplates.length > 0) {
        newSuffixItems = dropOrphanSuffixes(newTemplates, newSuffixItems);
      }

      const currentTpl = dossier.tpl_part;

      if (isRename && currentTpl === removedTemplates[0]) {
        setDossier((d) => ({ ...d, tpl_part: addedTemplates[0] }));
      }

      if (currentTpl && deletedTemplates.includes(currentTpl)) {
        const oldIdx = oldTemplates.indexOf(currentTpl);
        const nextTpl = newTemplates[oldIdx] || newTemplates[newTemplates.length - 1] || '';
        const nextSuffix = nextTpl
          ? newSuffixItems.find((s) => s.templateRef === nextTpl)
          : undefined;

        setDossier((d) => ({
          ...d,
          tpl_part: nextTpl,
          suffix_default: nextSuffix?.code || '',
        }));
      }

      return {
        ...prev,
        templates: newTemplates,
        suffixItems: newSuffixItems,
      };
    });
  };

  // ============================================================
  // ✅ XỬ LÝ SUFFIX
  // ============================================================
  const handleSaveSuffixes = (
    incomingSuffixItems: SuffixItem[],
    renamedFrom?: SuffixItem,
    renamedTo?: SuffixItem
  ) => {
    if (renamedFrom && renamedTo) {
      setItems((prevItems) =>
        prevItems.map((it) =>
          it.suffix_part === renamedFrom.code && it.tpl_part === renamedFrom.templateRef
            ? { ...it, suffix_part: renamedTo.code, tpl_part: renamedTo.templateRef }
            : it
        )
      );
    }

    setConfig((prev) => {
      // Luôn tự xếp A → Z khi lưu (thêm / sửa tên / xoá đều nhảy đúng vị trí).
      const newSuffixItems = sortSuffixesAlpha(incomingSuffixItems);
      const currentSuffix = dossier.suffix_default;
      const currentTpl = dossier.tpl_part;

      if (renamedFrom && renamedTo && currentSuffix === renamedFrom.code && currentTpl === renamedFrom.templateRef) {
        setDossier((d) => ({
          ...d,
          suffix_default: renamedTo.code,
          tpl_part: renamedTo.templateRef,
        }));
      } else if (currentSuffix && currentTpl) {
        const stillExists = newSuffixItems.some(
          (s) => s.code === currentSuffix && s.templateRef === currentTpl
        );

        if (!stillExists) {
          const nextInGroup = newSuffixItems.find((s) => s.templateRef === currentTpl);
          setDossier((d) => ({
            ...d,
            suffix_default: nextInGroup?.code || '',
          }));
        }
      }

      return { ...prev, suffixItems: newSuffixItems };
    });
  };

  // ============================================================
  // ✅ GÁN HÀNG LOẠT 
  // ============================================================
  const handleRequestBulkAssign = (payload: BulkAssignPayload, summaryText: string) => {
    setConfirmOptions({
      title: 'Xác Nhận Gán Hàng Loạt',
      message: summaryText,
      variant: 'warning',
      confirmText: 'Áp Dụng Ngay',
      onConfirm: () => {
        const idxSet = new Set(payload.indexes);
        if (payload.tplAndSuffix) {
          const { tpl, suffix } = payload.tplAndSuffix;
          // Gán hàng loạt dễ nhầm hơn sửa từng dòng nên chỉ học với trọng số thường.
          payload.indexes.forEach((idx) => {
            const it = items[idx];
            if (!it) return;
            // Học theo năm MỚI nếu lần gán này cũng đổi ngày/năm, để mẫu mang đúng năm của dòng sau khi gán.
            let date = it.date;
            if (payload.date || payload.year !== undefined) {
              const month = payload.date?.month ?? it.month ?? '';
              const day = payload.date?.day ? payload.date.day : (it.day ?? '');
              const year = payload.year ?? extractYearFromDate(it.date) ?? dossier.year;
              date = composeDateString(day, month, year);
            }
            relearnItem(it, { ...it, date, tpl_part: tpl, suffix_part: suffix }, 1);
          });
        }
        setItems((prev) =>
          prev.map((it, idx) => {
            if (!idxSet.has(idx)) return it;
            const updated: DocumentItem = { ...it };

            if (payload.date || payload.year !== undefined) {
              const month = payload.date?.month ?? it.month ?? '';
              // Nếu không nhập Ngày thì giữ nguyên Ngày cũ của từng dòng, chỉ đổi Tháng
              const day = payload.date?.day ? payload.date.day : (it.day ?? '');
              const year = payload.year ?? extractYearFromDate(it.date) ?? dossier.year;
              updated.day = day;
              updated.month = month;
              updated.date = composeDateString(day, month, year);
            }
            if (payload.author !== undefined) {
              updated.author = payload.author;
            }
            if (payload.tplAndSuffix) {
              updated.tpl_part = payload.tplAndSuffix.tpl;
              updated.suffix_part = payload.tplAndSuffix.suffix;
              // Dòng nhập từ Excel cũ có thể còn "Công văn v/v ..." nằm trong trích yếu → bỏ đi để không bị lặp.
              const sp = splitTitleByVv(it.name_part || '', [payload.tplAndSuffix.tpl]);
              if (sp) {
                updated.name_part = sp.rest;
                if (sp.fix) updated.fix_part = sp.fix;
              }
            }
            return updated;
          })
        );
        addToast('success', `Đã gán hàng loạt cho ${payload.indexes.length} dòng!`, 'Gán Hàng Loạt');
        setIsBulkAssignOpen(false);
      },
    });
  };

  // ============================================================
  // ✅ XỬ LÝ DICTIONARIES
  // ============================================================
  const handleSaveWriteReplacements = (writeReplacements: Record<string, string>) => {
    setConfig((prev) => ({ ...prev, writeReplacements }));
  };

  const handleSaveSpeechReplacements = (speechReplacements: Record<string, string>) => {
    setConfig((prev) => ({ ...prev, speechReplacements }));
  };

  // ============================================================
  // HANDLERS KHÁC
  // ============================================================
  // ✅ Logic thật sự của "Làm mới hoàn toàn", tách riêng khỏi hộp thoại xác nhận
  // để có thể tái sử dụng cho trường hợp gọi trực tiếp (không cần xác nhận lại),
  // ví dụ: khi đã lưu file Excel thành công trong ExportModal.
  const performReset = () => {
    const firstTpl = displayConfig.templates[0] || '';
    const firstSuffix = displayConfig.suffixItems.find((s) => s.templateRef === firstTpl);

    setItems([]);
    setDossier({
      hoso: '',
      year: '',
      author_default: '',
      suffix_default: firstSuffix?.code || '',
      fix_default: '',
      tpl_part: firstTpl,
      docName: '',
      importedFileName: '',
    });
    sessionStorage.setItem(SESSION_KEY_RESET_MODE, 'full');
    setResetToken((t) => t + 1);
    addToast('info', 'Đã làm mới hoàn toàn.');
  };

  const handleReset = () => {
    setConfirmOptions({
      title: 'Làm Mới Hoàn Toàn',
      message: 'Toàn bộ hồ sơ sẽ bị xóa.\n\nHãy đảm bảo bạn đã lưu lại dữ liệu.',
      variant: 'danger',
      confirmText: 'Làm mới',
      cancelText: 'Kiểm Tra Lại',
      onConfirm: performReset,
    });
  };

  // ✅ "Chuyển sang hồ sơ mới": chỉ còn được gọi từ ExportModal (sau khi đã lưu file
  // Excel thành công) nên không cần hộp thoại xác nhận nữa — chạy thẳng.
  // (Nút "Thêm hồ sơ mới" ngoài DossierConfigCard đã được gộp vào ExportModal.)
  const performNextDossier = () => {
    setDossier((prev) => ({ ...prev, hoso: '', docName: '', importedFileName: '' }));
    setItems([]);
    sessionStorage.setItem(SESSION_KEY_RESET_MODE, 'next_dossier');
    setResetToken((t) => t + 1);
    addToast('success', 'Đã sang hồ sơ mới.');
  };

  // Nút "Hồ Sơ Kế Tiếp" ngoài Header: chưa chắc đã lưu file nên hỏi xác nhận
  // trước khi chạy đúng logic performNextDossier như sau khi lưu.
  const handleNextDossier = () => {
    setConfirmOptions({
      title: 'Chuyển Sang Hồ Sơ mới',
      message: 'Danh sách văn bản và số hồ sơ hiện tại sẽ bị xóa để nhập hồ sơ mới.\n\nHãy đảm bảo bạn đã lưu lại dữ liệu.',
      variant: 'danger',
      confirmText: 'Sang hồ sơ mới',
      cancelText: 'Kiểm Tra Lại',
      onConfirm: performNextDossier,
    });
  };

  const handleAddDocument = (newDoc: DocumentItem): boolean => {
    setItems((prev) => [...prev, newDoc]);
    if (newDoc.author?.trim()) handleLearnAuthor(newDoc.author.trim());
    return true;
  };

  const handleUpdateItem = (index: number, updated: Partial<DocumentItem>) => {
    if (updated.date !== undefined) {
      const dateErr = validateDateString(updated.date);
      if (dateErr) {
        addToast('error', dateErr, 'Ngày Tháng Không Hợp Lệ');
        return;
      }
    }

    const current = items[index];
    if (current) relearnItem(current, { ...current, ...updated });

    setItems((prev) => {
      const list = [...prev];
      const oldItem = list[index];
      if (!oldItem) return prev;
      list[index] = { ...oldItem, ...updated };
      // ✅ Chỉ cập nhật nội dung, KHÔNG renumber lại tờ số
      return renumberStt(list);
    });
    addToast('success', `Đã cập nhật văn bản STT ${index + 1}`);
  };

  const handleDeleteItem = (index: number) => {
    setConfirmOptions({
      title: 'Xác Nhận Xóa Văn Bản',
      message: `Bạn có chắc chắn muốn xóa văn bản dòng STT ${index + 1}?`,
      variant: 'danger',
      confirmText: 'Xóa Dòng',
      onConfirm: () => {
        const removedItem = items[index];
        setItems((prev) => {
          // ✅ Chỉ xoá dòng + đánh lại STT, KHÔNG renumber tờ số
          const filtered = prev.filter((_, i) => i !== index);
          return renumberStt(filtered);
        });
        if (removedItem) {
          addToast(
            'info',
            `Đã xóa văn bản dòng STT ${index + 1}`,
            undefined,
            6000,
            {
              label: 'Hoàn tác',
              onClick: () => {
                setItems((prev) => {
                  const copy = [...prev];
                  const insertAt = Math.min(index, copy.length);
                  copy.splice(insertAt, 0, removedItem);
                  return renumberStt(copy);
                });
                addToast('success', `Đã khôi phục lại văn bản STT ${index + 1}`);
              },
            }
          );
        } else {
          addToast('info', `Đã xóa văn bản dòng STT ${index + 1}`);
        }
      },
    });
  };

  const handleAddRowBelow = (index: number) => {
    const prevItem = items[index];
    const nextNum = bumpNumber(prevItem.num_part) ?? '01';

    // ✅ Tờ số dòng mới = số gợi ý kế tiếp, có TÍNH luôn các dòng trống bị bỏ
    // qua phía trên (vd STT10 = 10-11, STT11 trống → dòng chèn sau STT11 vẫn
    // được gợi ý 13, không phải 12).
    const suggested = getSuggestedNextPage(items, index + 1);
    const newPs = suggested !== null ? padZero(suggested, 2) : '';

    const newRow: DocumentItem = {
      id: makeDocId(),
      stt: index + 2,
      num_part: nextNum,
      suffix_part: prevItem.suffix_part,
      date: prevItem.date,
      day: prevItem.day,
      month: prevItem.month,
      tpl_part: prevItem.tpl_part,
      fix_part: prevItem.fix_part,
      name_part: '',
      author: prevItem.author,
      p_s: newPs,
      p_e: '',
      note: '',
    };

    setItems((prev) => {
      const copy = [...prev];
      copy.splice(index + 1, 0, newRow);
      return renumberStt(copy);
    });
    addToast('success', `Đã chèn thêm dòng mới tại STT ${index + 2}`);
  };

  const handleMoveRow = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= items.length) return;

    setItems((prev) => {
      // ✅ Chỉ đổi vị trí 2 dòng kề nhau, KHÔNG renumber tờ số
      const copy = [...prev];
      const tmp = copy[index];
      copy[index] = copy[target];
      copy[target] = tmp;
      return renumberStt(copy);
    });
  };

  const handleDuplicateRow = (index: number) => {
    const src = items[index];
    if (!src) return;

    const nextNum = bumpNumber(src.num_part) ?? src.num_part;

    // ✅ Tờ số dòng nhân đôi = ngay sau Tờ cuối của dòng gốc, giữ nguyên span
    const startMatch = String(src.p_s ?? '').match(/^(\D*)(\d+)(\D*)$/);
    const endRaw = String(src.p_e?.trim() || src.p_s?.trim() || '');
    const endMatch = endRaw.match(/^(\D*)(\d+)(\D*)$/);
    let dupPs = src.p_s;
    let dupPe = src.p_e;
    if (startMatch && endMatch) {
      const startNum = parseInt(startMatch[2], 10);
      const endNum = parseInt(endMatch[2], 10);
      const span = Math.max(1, endNum - startNum + 1);
      dupPs = padZero(endNum + 1, startMatch[2].length);
      dupPe = span > 1 ? padZero(endNum + span, startMatch[2].length) : '';
    }

    const newRow: DocumentItem = {
      ...src,
      id: makeDocId(),
      stt: index + 2,
      num_part: nextNum,
      p_s: dupPs,
      p_e: dupPe,
    };

    setItems((prev) => {
      const copy = [...prev];
      copy.splice(index + 1, 0, newRow);
      return renumberStt(copy);
    });
    addToast('success', `Đã nhân đôi dòng STT ${index + 1} → STT ${index + 2}`);
  };

  // ✅ Kéo-thả để sắp xếp lại thứ tự dòng — CHỈ đổi vị trí, KHÔNG renumber
  const handleReorderRows = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    setItems((prev) => {
      if (fromIndex < 0 || fromIndex >= prev.length || toIndex < 0 || toIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return renumberStt(copy);
    });
  };

  const handleOpenBulkAssign = () => {
    setIsBulkAssignOpen(true);
  };

  const handleConfirmExport = async (customFilename: string, dirHandle?: any): Promise<ExportResult> => {
    const res = await exportToExcel(items, dossier, customFilename, dirHandle);
    if (res.success) {
      addToast('success', `Đã xuất file Excel "${res.fileName}" thành công!`);
    } else if (res.savedVia !== 'cancelled') {
      addToast('error', res.errorMessage || 'Lỗi khi lưu file Excel');
    }
    return res;
  };

  const handleImportFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const result = await importFromExcel(file, {
        templates: config.templates,
        suffixItems: config.suffixItems,
      });

      if (result.items.length > 0) {
        const importedDocName = file.name.replace(/\.(xlsx|xls|csv)$/i, '').trim();

        setDossier((prev) => ({
          ...prev,
          ...(result.dossier || {}),
          docName: importedDocName,
          importedFileName: file.name,
        }));
        setItems(result.items);
        addToast(
          'success',
          `Đã nhập thành công ${result.importedCount} văn bản từ file Excel!`,
          'Nhập Excel Thành Công'
        );
      } else {
        addToast(
          'warning',
          'Không tìm thấy dòng dữ liệu văn bản hợp lệ trong file Excel đã chọn!',
          'Thông Báo'
        );
      }
    } catch (err) {
      addToast('error', 'Lỗi đọc file Excel: ' + String(err), 'Lỗi Nhập File');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="app-root min-h-screen bg-slate-100 text-slate-900 flex flex-col selection:bg-indigo-600 selection:text-white">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImportFileSelect}
        accept=".xlsx, .xls, .csv"
        className="hidden"
      />
      <input
        type="file"
        ref={dictFileInputRef}
        onChange={handleImportDictionaryFile}
        accept=".json"
        className="hidden"
      />

      <Header
        totalRows={items.length}
        onReset={handleReset}
        onNextDossier={handleNextDossier}
        onOpenExport={() => setIsExportOpen(true)}
        onImportClick={() => fileInputRef.current?.click()}
        onOpenBackup={() => setIsBackupOpen(true)}
      />

      <MiniHeader dossier={dossier} />
      <ScrollTopButton />
      <ScrollBottomButton />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 no-print">
        <DossierConfigCard
          dossier={dossier}
          config={displayConfig}
          onChange={(up) => setDossier((prev) => ({ ...prev, ...up }))}
          onOpenSuffixManager={() => setIsSuffixesOpen(true)}
          authorHistory={authorHistory}
          onLearnAuthor={handleLearnAuthor}
          yearHistory={yearHistory}
          onLearnYear={handleLearnYear}
          docNameHistory={docNameHistory}
          onLearnDocName={handleLearnDocName}
          onOpenTemplates={() => setIsTemplatesOpen(true)}
        />

        <FastInputBar
          modalOpen={
            isTemplatesOpen || isSuffixesOpen || isLearnerOpen ||
            isWriteDictOpen || isSpeechDictOpen || isExportOpen || isBulkAssignOpen ||
            editModalIndex !== null || confirmOptions !== null
          }
          dossier={dossier}
          config={displayConfig}
          items={items}
          onAddDocument={handleAddDocument}
          onUpdateConfig={(up) => setConfig((prev) => ({ ...prev, ...up }))}
          onOpenWriteDict={() => setIsWriteDictOpen(true)}
          onOpenSpeechDict={() => setIsSpeechDictOpen(true)}
          onShowToast={addToast}
          onChangeTplPart={(newTpl) => setDossier((prev) => ({ ...prev, tpl_part: newTpl }))}
          onChangeSuffixPart={(newSuffix) => setDossier((prev) => ({ ...prev, suffix_default: newSuffix }))}
          suffixLearner={suffixLearner}
          onSuffixLearned={handleSuffixLearnerChanged}
          resetToken={resetToken}
          onDayMonthChange={(d, m) => { setQuickDay(d); setQuickMonth(m); }}
        />

        <ReviewTable
          items={items}
          dossier={dossier}
          onDeleteItem={handleDeleteItem}
          onAddRowBelow={handleAddRowBelow}
          onMoveRow={handleMoveRow}
          onOpenEditModal={(item, idx) => {
            setEditModalItem(item);
            setEditModalIndex(idx);
          }}
          onOpenBulkAssign={handleOpenBulkAssign}
          onDuplicateRow={handleDuplicateRow}
          onReorderRows={handleReorderRows}
        />

        <StatusBar items={items} />
      </main>

      {isTemplatesOpen && (
        <TemplateManagerModal
          config={displayConfig}
          isOpen={isTemplatesOpen}
          onClose={() => setIsTemplatesOpen(false)}
          onSaveTemplates={handleSaveTemplates}
        />
      )}

      {isSuffixesOpen && (
        <SuffixManagerModal
          config={displayConfig}
          isOpen={isSuffixesOpen}
          onClose={() => setIsSuffixesOpen(false)}
          onSaveSuffixes={handleSaveSuffixes}
          currentTpl={dossier.tpl_part || ''}
          currentSuffix={dossier.suffix_default || ''}
          onOpenLearner={() => setIsLearnerOpen(true)}
        />
      )}

      {isLearnerOpen && (
        <Suspense fallback={null}>
          <SuffixLearnerModalLazy
            isOpen={isLearnerOpen}
            onClose={() => setIsLearnerOpen(false)}
            learner={suffixLearner}
            profileActions={learnerProfileActions}
            onChanged={handleSuffixLearnerChanged}
            config={displayConfig}
            defaultTemplate={dossier.tpl_part || ''}
            onAddSuffixes={handleSaveSuffixes}
            onShowToast={addToast}
          />
        </Suspense>
      )}

      {isBulkAssignOpen && (
        <BulkAssignModal
          isOpen={isBulkAssignOpen}
          onClose={() => setIsBulkAssignOpen(false)}
          items={items}
          config={displayConfig}
          currentYear={dossier.year}
          currentAuthor={dossier.author_default}
          currentTpl={dossier.tpl_part || ''}
          currentSuffix={dossier.suffix_default}
          currentDay={quickDay}
          currentMonth={quickMonth}
          onRequestApply={handleRequestBulkAssign}
        />
      )}

      <WriteDictManagerModal
        writeReplacements={config.writeReplacements}
        isOpen={isWriteDictOpen}
        onClose={() => setIsWriteDictOpen(false)}
        onSave={handleSaveWriteReplacements}
        onShowToast={addToast}
      />

      <SpeechDictManagerModal
        speechReplacements={config.speechReplacements}
        isOpen={isSpeechDictOpen}
        onClose={() => setIsSpeechDictOpen(false)}
        onSave={handleSaveSpeechReplacements}
        onShowToast={addToast}
        onExport={handleExportDictionary}
        onImportClick={handleImportDictClick}
      />

      <EditRowModal
        item={editModalItem}
        index={editModalIndex}
        config={displayConfig}
        isOpen={editModalIndex !== null}
        onClose={() => {
          setEditModalItem(null);
          setEditModalIndex(null);
        }}
        onSave={handleUpdateItem}
        onDelete={handleDeleteItem}
        defaultYear={dossier.year}
        allItems={items}
        onUpdateConfig={(up) => setConfig((prev) => ({ ...prev, ...up }))}
        onShowToast={addToast}
        suffixLearner={suffixLearner}
      />

      <ExportModal
        items={items}
        dossier={dossier}
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        onConfirmExport={handleConfirmExport}
        onNextDossier={performNextDossier}
        onReset={performReset}
      />

      <ConfirmModal
        isOpen={confirmOptions !== null}
        options={confirmOptions}
        onClose={() => setConfirmOptions(null)}
      />

      <BackupModal isOpen={isBackupOpen} onClose={() => setIsBackupOpen(false)} onToast={addToast} />

      <ToastNotification
        toasts={toasts}
        onDismiss={removeToast}
      />
    </div>
  );
}