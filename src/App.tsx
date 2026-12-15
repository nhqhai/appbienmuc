import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, Suspense } from 'react';
import { MINI } from './miniMode';
import { syllableKey } from './utils/spellCheck';
import { Header } from './components/Header';
import { DossierConfigCard } from './components/DossierConfigCard';
import { FastInputBar } from './components/FastInputBar';
import { ReviewTable } from './components/ReviewTable';
import { TemplateManagerModal } from './components/TemplateManagerModal';
import { SuffixManagerModal } from './components/SuffixManagerModal';
import { DictManagerModal } from './components/DictManagerModal';
import { SpeechSettingsModal } from './components/SpeechSettingsModal';
import { OPEN_SPEECH_SETTINGS_EVT } from './utils/speechSettings';
import { EditRowModal } from './components/EditRowModal';
import { ExportModal } from './components/ExportModal';
import { SpellReviewModal } from './components/SpellReviewModal';
import { FindReplaceModal, ReplaceChange } from './components/FindReplaceModal';
import { applyFixes, autoFixText, buildFreq, checkText, loadDictionary, SpellDict } from './utils/spellCheck';
import { SEED_TEXTS } from './utils/spellSeed';
import { liveFixAll, LiveEnv, LiveResult } from './utils/liveFix';
import { PlaceModel, buildPlaceModel, minePlaces } from './utils/placeFuzz';
import { chaOf, findAgencyNode, effectiveDistrict, isMcb, mergeRootPlaces, removeRootPlaces } from './utils/placeDistrict';
import { learnCorpus, loadCorpus, relearnCorpus } from './utils/spellStore';
import { buildCaseModel, checkLearnedCase, loadCaseRejected, CaseModel } from './utils/caseLearn';
import { TAUGHT_WEIGHT, autoFixContext, autoFixTyping, checkContext, checkNoAccent, checkTyping, learnFromEdit, buildModel, corpusFromLearned, loadBanned, loadFixes, loadRejected, loadTaught, rejectFix, PhraseModel } from './utils/spellContext';
import { applyReplacements } from './utils/textFormatter';
import { StatusBar } from './components/StatusBar';
import { BackupModal } from './components/BackupModal';
import { MiniHeader } from './components/MiniHeader';
import { ScrollTopButton } from './components/ScrollTopButton';
import { ScrollBottomButton } from './components/ScrollBottomButton';
import { ConfirmModal, ConfirmDialogOptions } from './components/ConfirmModal';
import { BulkAssignModal, BulkAssignPayload } from './components/BulkAssignModal';
import { RenumberPagesModal } from './components/RenumberPagesModal';
import { renumberPages, RenumberOptions } from './utils/renumberPages';
import { ToastNotification, ToastMessage } from './components/ToastNotification';

import { DocumentItem, DossierInfo, AppConfig, SuffixItem, DictionaryBundle } from './types';
import { DEFAULT_DOSSIER_INFO, DEFAULT_CONFIG, INITIAL_SAMPLE_DOCS } from './utils/defaultConfig';
import { dropOrphanSuffixes, loadConfig, saveConfig } from './utils/configStorage';
import { sortTemplatesAlpha, sortSuffixesAlpha } from './utils/alphaOrder';
import { computeDelta } from './utils/dictionaryDelta';
import { createEmptyLearnedData } from './utils/suffixLearner';
import { CORRECTED_SAMPLE_WEIGHT, LearnedSample, MAX_SAMPLES_PER_TEMPLATE, SuffixLearner, codeKey, normalizeName } from './utils/suffixLearner';
import {
  addProfile,
  DEFAULT_PROFILE_ID,
  setProfileParent,
  loadSuffixSnapshots,
  saveSuffixSnapshots,
  loadLearnedData,
  loadProfiles,
  profileSubtreeIds,
  removeProfile,
  renameProfile,
  saveLearnedData,
  saveProfiles,
} from './utils/suffixLearnerStorage';
import { exportToExcel, ExportResult } from './utils/excelExporter';
import { pickFilesToPrint, printMany } from './utils/printSheet';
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
const STORAGE_KEY_DEPT_HISTORY = 'smart_mucluc_dept_history_v1';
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

  // Danh sách Tác giả / Phòng ban đã dùng (xổ xuống ở khung Thông tin hồ sơ, có nút X để xoá).
  // Bản cũ lưu chung "Tác giả\nPhòng ban" trong một chuỗi → lần đầu tách ra làm hai danh sách (chỉ là danh sách gợi ý, dòng hồ sơ không bị đụng tới).
  const initialLists = useMemo(() => {
    const read = (key: string): string[] | null => {
      try {
        const saved = localStorage.getItem(key);
        if (saved == null) return null;
        const arr = JSON.parse(saved);
        return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
      } catch { return null; }
    };
    const splitAuthor = (v: string): { agency: string; dept: string } => {
      const lines = (v || '').split(/\r?\n/).map((x) => x.replace(/[\s\u00A0]+/g, ' ').trim()).filter(Boolean);
      return { agency: lines[0] || '', dept: lines.slice(1).join(' ') };
    };
    const uniq = (arr: string[]) => {
      const seen = new Set<string>();
      return arr.filter((x) => (x && !seen.has(x) ? (seen.add(x), true) : false)).slice(0, MAX_AUTHOR_HISTORY);
    };
    const oldAuthors = read(STORAGE_KEY_AUTHOR_HISTORY) || [];
    const savedDept = read(STORAGE_KEY_DEPT_HISTORY);
    let rows: DocumentItem[] = [];
    try { const r = JSON.parse(localStorage.getItem(STORAGE_KEY_ITEMS) || '[]'); if (Array.isArray(r)) rows = r; } catch { /* ignore */ }
    if (savedDept !== null) {
      // Đã tách từ trước: danh sách Tác giả chỉ giữ dòng đầu của mỗi mục (phòng khi còn mục cũ dạng 2 dòng)
      return { authors: uniq(oldAuthors.map((a) => splitAuthor(a).agency)), depts: uniq(savedDept) };
    }
    // Lần đầu: gom từ danh sách cũ + các dòng đã nhập (dòng nhập gần nhất xếp trước)
    const fromRows = rows.slice().reverse().map((r) => splitAuthor(r.author || ''));
    const fromOld = oldAuthors.map(splitAuthor);
    return {
      authors: uniq([...fromOld.map((x) => x.agency), ...fromRows.map((x) => x.agency)]),
      depts: uniq([...fromOld.map((x) => x.dept), ...fromRows.map((x) => x.dept)]),
    };
  }, []);

  const [authorHistory, setAuthorHistory] = useState<string[]>(initialLists.authors);
  const [deptHistory, setDeptHistory] = useState<string[]>(initialLists.depts);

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
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isSpellOpen, setIsSpellOpen] = useState(false);
  const [isSpeechSettingsOpen, setIsSpeechSettingsOpen] = useState(false);
  useEffect(() => {
    const open = () => setIsSpeechSettingsOpen(true);
    window.addEventListener(OPEN_SPEECH_SETTINGS_EVT, open);
    return () => window.removeEventListener(OPEN_SPEECH_SETTINGS_EVT, open);
  }, []);
  const [isFindOpen, setIsFindOpen] = useState(false);
  const [findSeed, setFindSeed] = useState('');
  const openFind = () => {
    const sel = (window.getSelection?.()?.toString() ?? '').trim();
    const ae = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
    let picked = sel;
    if (!picked && ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT') && typeof ae.selectionStart === 'number' && ae.selectionStart !== ae.selectionEnd) {
      picked = ae.value.slice(ae.selectionStart, ae.selectionEnd).trim();
    }
    setFindSeed(picked.length > 0 && picked.length <= 80 && !/\n/.test(picked) ? picked : '');
    setIsFindOpen(true);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        openFind();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Kiểm tra & sửa chính tả luôn bật (khi gõ, khi sửa dòng, khi thêm dòng)
  const spellAuto = true;
  const spellDictRef = useRef<SpellDict | null>(null);
  useEffect(() => {
    loadDictionary().then((d) => { spellDictRef.current = d; });
  }, []);
  // Lần đầu có kho học chính tả riêng: lấy luôn các dòng đang có làm vốn
  useEffect(() => {
    try { if (localStorage.getItem('smart_mucluc_spell_corpus_v1') === null) learnCorpus(items.map((it) => it.name_part)); } catch { /* bỏ qua */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [isBackupOpen, setIsBackupOpen] = useState(false);

  const [resetToken, setResetToken] = useState(0);

  const [editModalItem, setEditModalItem] = useState<DocumentItem | null>(null);
  const [editModalIndex, setEditModalIndex] = useState<number | null>(null);

  const [confirmOptions, setConfirmOptions] = useState<ConfirmDialogOptions | null>(null);

  const [isBulkAssignOpen, setIsBulkAssignOpen] = useState(false);
  const [isRenumberOpen, setIsRenumberOpen] = useState(false);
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
  // ===== BẢN MINI: bộ học đi THEO TÁC GIẢ văn bản (chạy ngầm, không có giao diện riêng) =====
  // Tác giả (ô "Tác giả"; trống thì coi là "UBND") không phân biệt hoa/thường/khoảng trắng → một bộ học.
  // Đổi tác giả = chuyển sang bộ học khác; gõ lại y chang thì quay về đúng bộ cũ và học tiếp.
  // Bộ học chỉ được TẠO khi có mẫu đầu tiên được học (gõ dở "UBND h…" không để lại bộ rác).
  const pendingAuthorRef = useRef<string | null>(null);
  const handleSuffixLearnerChanged = useCallback(() => {
    let pid = learnerProfiles.active;
    if (MINI && pendingAuthorRef.current) {
      const nm = pendingAuthorRef.current;
      pendingAuthorRef.current = null;
      let st = learnerProfiles;
      const onlyDefault = st.profiles.length === 1 && st.profiles[0].id === DEFAULT_PROFILE_ID && st.profiles[0].name === 'Mặc định';
      // Lần đầu có tác giả: bộ "Mặc định" cũ (đã học sẵn) mang tên tác giả này, không mất dữ liệu đã học
      st = onlyDefault ? { ...renameProfile(st, DEFAULT_PROFILE_ID, nm), active: DEFAULT_PROFILE_ID } : addProfile(st, nm, undefined, true);
      pid = st.active;
      saveProfiles(st);
      setLearnerProfiles(st);
    }
    if (!saveLearnedData(suffixLearner.getData(), pid)) {
      addToast('warning', 'Không lưu được dữ liệu học ký hiệu (bộ nhớ trình duyệt đầy?). Hãy xuất sao lưu rồi xoá bớt.', 'Học ký hiệu', 8000);
    }
    setLearnerVersion((v) => v + 1);
  }, [suffixLearner, learnerProfiles, addToast]);

  const learnerLoadedForRef = useRef('');
  useEffect(() => {
    if (!MINI) return;
    const first = learnerLoadedForRef.current === '';
    const timer = window.setTimeout(() => {
      const eff = (dossier.author_default || '').trim() || 'UBND';
      const normS = (t: string) => t.normalize('NFC').replace(/[\s\u00A0]+/g, ' ').trim().toLowerCase();
      const key = `k:${normS(eff)}`;
      if (learnerLoadedForRef.current === key) return;
      learnerLoadedForRef.current = key;
      const hit = learnerProfiles.profiles.find((p) => !p.parentId && normS(p.name) === normS(eff));
      if (hit) {
        pendingAuthorRef.current = null;
        if (hit.id !== learnerProfiles.active) {
          const st = { ...learnerProfiles, active: hit.id };
          saveProfiles(st);
          setLearnerProfiles(st);
          setSuffixLearner(new SuffixLearner(loadLearnedData(hit.id)));
        }
        return;
      }
      // Tác giả mới: bộ học trống, chỉ được tạo khi có mẫu đầu tiên (xem handleSuffixLearnerChanged)
      pendingAuthorRef.current = eff.replace(/[\s\u00A0]+/g, ' ').trim();
      const onlyDefault = learnerProfiles.profiles.length === 1 && learnerProfiles.profiles[0].id === DEFAULT_PROFILE_ID && learnerProfiles.profiles[0].name === 'Mặc định';
      setSuffixLearner(new SuffixLearner(onlyDefault ? loadLearnedData(DEFAULT_PROFILE_ID) : createEmptyLearnedData()));
    }, first ? 0 : 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dossier.author_default, learnerProfiles]);

  // Bản mini dùng MỘT danh mục ký hiệu chung (không còn danh mục riêng từng bộ học): gộp các danh mục đã cất vào danh mục hiện tại, một lần.
  useEffect(() => {
    if (!MINI) return;
    try {
      if (localStorage.getItem('smart_mucluc_catalog_merged_v1') === '1') return;
      localStorage.setItem('smart_mucluc_catalog_merged_v1', '1');
      const snaps = loadSuffixSnapshots();
      const extra: SuffixItem[] = [];
      for (const list of Object.values(snaps)) for (const it of list || []) if (it && it.code && it.templateRef) extra.push({ code: it.code, templateRef: it.templateRef });
      if (!extra.length) return;
      setConfig((prev) => {
        const seen = new Set(prev.suffixItems.map((x) => `${x.templateRef}::${codeKey(x.code)}`));
        const add = extra.filter((x) => { const k = `${x.templateRef}::${codeKey(x.code)}`; if (seen.has(k)) return false; seen.add(k); return true; });
        return add.length ? { ...prev, suffixItems: sortSuffixesAlpha([...prev.suffixItems, ...add]) } : prev;
      });
    } catch { /* bỏ qua */ }
  }, []);

  /** Đổi sang bộ học khác (vd cơ sở khác dùng ký hiệu khác): lưu bộ hiện tại rồi nạp bộ được chọn. */
  const applyProfileState = useCallback(
    (next: typeof learnerProfiles) => {
      saveLearnedData(suffixLearner.getData(), learnerProfiles.active);
      saveProfiles(next);
      setLearnerProfiles(next);
      setSuffixLearner(new SuffixLearner(loadLearnedData(next.active)));
      // Danh mục Ký hiệu VB riêng từng bộ học (Loại VB dùng chung): cất danh mục của bộ cũ, nạp danh mục của bộ mới.
      if (next.active !== learnerProfiles.active) {
        const snaps = loadSuffixSnapshots();
        if (next.profiles.some((p) => p.id === learnerProfiles.active)) snaps[learnerProfiles.active] = config.suffixItems;
        saveSuffixSnapshots(snaps);
        setConfig((prev) => ({ ...prev, suffixItems: (snaps[next.active] ?? []).map((it) => ({ ...it })) }));
      }
    },
    [suffixLearner, learnerProfiles, config.suffixItems]
  );
  /**
   * Bộ học CHA = Tác giả (cơ quan), bộ học CON = Phòng ban. Mỗi lần ĐỔI / TẠO / XOÁ bộ học thì điền sẵn hai ô này
   * và báo bằng thông báo (không đổi âm thầm). Chữ bạn gõ tay vào ô Tác giả / Phòng ban sau đó vẫn giữ nguyên
   * cho tới lần đổi bộ học kế tiếp. Bộ "Mặc định" chưa đặt tên thì không đụng tới ô Tác giả.
   */

  const [autoProfileOn, setAutoProfileOn] = useState<boolean>(() => {
    try { return localStorage.getItem('smart_mucluc_auto_profile_v1') !== '0'; } catch { return true; }
  });
  const toggleAutoProfile = (on: boolean) => {
    setAutoProfileOn(on);
    try { localStorage.setItem('smart_mucluc_auto_profile_v1', on ? '1' : '0'); } catch { /* bỏ qua */ }
  };
  const syncAuthorFromProfile = (state: typeof learnerProfiles) => {
    const act = state.profiles.find((p) => p.id === state.active);
    if (!act) return;
    const root = chaOf(state) ?? act;
    if (root.id === 'default' && root.name === 'Mặc định') return;
    const dept = act.id === root.id ? '' : act.name;
    setDossier((d) => ({ ...d, author_default: root.name, author_dept_default: dept }));
    addToast('info', `Tác giả: ${root.name}${dept ? ` · Phòng ban: ${dept}` : ' · (không có phòng ban)'}`, 'Bộ học', 3500);
  };
  const learnerProfileActions = {
    profiles: learnerProfiles.profiles,
    activeId: learnerProfiles.active,
    chaId: learnerProfiles.cha,
    /** id = bộ chọn; chaId = đơn vị (ô Cha) đi kèm — bỏ trống thì tự suy ra từ cây. */
    onSwitch: (id: string, chaId?: string) => {
      const { cha: _old, ...rest } = learnerProfiles;
      const next = { ...rest, active: id, ...(chaId ? { cha: chaId } : {}) };
      applyProfileState(next);
      if (id !== learnerProfiles.active || chaId !== learnerProfiles.cha) syncAuthorFromProfile(next);
      const before = effectiveDistrict(learnerProfiles), after = effectiveDistrict(next);
      if (before.name !== after.name || before.how !== after.how)
        addToast('info', after.how === 'theo tên' ? `Ưu tiên địa danh của huyện ${after.name} (theo tên bộ cha).` : `Tên bộ cha chưa có tên huyện → ưu tiên địa danh ${after.name} như mặc định.`, 'Bộ học', 4000);
    },
    /** group = tạo đơn vị (hiện ở ô Cha). */
    onCreate: (name: string, parentId?: string, group?: boolean) => {
      const next0 = addProfile(learnerProfiles, name, parentId, group);
      const { cha: _old, ...rest } = next0;
      const next = group ? { ...rest, cha: next0.active } : rest;
      applyProfileState(next);
      syncAuthorFromProfile(next);
    },
    onRename: (id: string, name: string) => {
      const oldName = learnerProfiles.profiles.find((p) => p.id === id)?.name ?? '';
      const next = renameProfile(learnerProfiles, id, name);
      saveProfiles(next);
      setLearnerProfiles(next);
      const newName = next.profiles.find((p) => p.id === id)?.name ?? name;
      // Ô Tác giả / Phòng ban đang mang đúng tên cũ thì đổi theo (chữ khác do bạn gõ tay thì giữ nguyên)
      if (oldName && newName !== oldName) {
        setDossier((d) => ({
          ...d,
          author_default: d.author_default === oldName ? newName : d.author_default,
          author_dept_default: (d.author_dept_default || '') === oldName ? newName : d.author_dept_default,
        }));
      }
    },
    onMove: (id: string, parentId: string | undefined) => {
      const next = setProfileParent(learnerProfiles, id, parentId);
      saveProfiles(next);
      setLearnerProfiles(next);
      if (id === next.active) syncAuthorFromProfile(next);
    },
    onRemove: (id: string) => {
      removeRootPlaces(profileSubtreeIds(learnerProfiles.profiles, id));
      const next = removeProfile(learnerProfiles, id);
      applyProfileState(next);
      if (next !== learnerProfiles) syncAuthorFromProfile(next);
    },
    // ---- Gõ thẳng vào ô Tác giả / Phòng ban: thanh Bộ học tự khớp hoặc đề nghị tạo (không ghi đè gì) ----
    autoCreate: autoProfileOn,
    onToggleAuto: toggleAutoProfile,
    authorText: dossier.author_default,
    deptText: dossier.author_dept_default || '',
    /** Đổi sang bộ học khớp với chữ đã gõ — KHÔNG đụng tới ô Tác giả / Phòng ban (chữ bạn gõ giữ nguyên). */
    onSwitchQuiet: (id: string, chaId?: string) => {
      if (id === learnerProfiles.active) return;
      const { cha: _old, ...rest } = learnerProfiles;
      applyProfileState({ ...rest, active: id, ...(chaId ? { cha: chaId } : {}) });
      const nm = learnerProfiles.profiles.find((p) => p.id === id)?.name ?? '';
      addToast('info', `Đã chuyển sang bộ học "${nm}" theo chữ bạn gõ ở ô Tác giả / Phòng ban.`, 'Bộ học', 3500);
    },
    /** Tạo bộ cha (nếu chưa có) và bộ con (nếu có phòng ban) đúng theo chữ đang gõ; bộ đã có thì dùng lại, không tạo trùng. */
    onCreatePath: (agency: string, dept: string) => {
      const normS = (t: string) => t.normalize('NFC').replace(/[\s\u00A0]+/g, ' ').trim().toLowerCase();
      let st = learnerProfiles;
      let root = findAgencyNode(st.profiles, agency);
      if (!root) { st = addProfile(st, agency.trim(), undefined, true); root = st.profiles[st.profiles.length - 1]; }
      if (dept.trim()) {
        const sub = new Set(profileSubtreeIds(st.profiles, root.id));
        const exist = st.profiles.find((p) => sub.has(p.id) && p.id !== root!.id && normS(p.name) === normS(dept));
        if (exist) st = { ...st, active: exist.id };
        else st = addProfile(st, dept.trim(), root.id);
      } else st = { ...st, active: root.id };
      st = { ...st, cha: root.id };
      applyProfileState(st);
      addToast('success', `Đã tạo bộ học: ${agency.trim()}${dept.trim() ? ` › ${dept.trim()}` : ''}. Ô Tác giả / Phòng ban giữ nguyên chữ bạn gõ.`, 'Bộ học', 4000);
    },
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
      localStorage.setItem(STORAGE_KEY_DEPT_HISTORY, JSON.stringify(deptHistory));
    } catch {}
  }, [deptHistory]);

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

  const handleLearnDept = useCallback((dept: string) => {
    const trimmed = dept.replace(/[\s\u00A0]+/g, ' ').trim();
    if (!trimmed) return;
    setDeptHistory((prev) => [trimmed, ...prev.filter((a) => a !== trimmed)].slice(0, MAX_AUTHOR_HISTORY));
  }, []);

  const handleRemoveAuthor = useCallback((author: string) => {
    setAuthorHistory((prev) => prev.filter((a) => a !== author));
  }, []);

  const handleRemoveDept = useCallback((dept: string) => {
    setDeptHistory((prev) => prev.filter((a) => a !== dept));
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
  // ✅ CHUYỂN / SAO CHÉP KÝ HIỆU SANG BỘ HỌC KHÁC (kèm các mẫu đã học của ký hiệu đó)
  // ============================================================
  const handleMoveSuffixesToProfile = (moved: SuffixItem[], targetId: string, mode: 'move' | 'copy') => {
    if (moved.length === 0 || targetId === learnerProfiles.active) return;
    const keyOf = (x: SuffixItem) => `${x.templateRef}::${x.code}`;
    // 1) Danh mục ký hiệu của bộ đích
    const snaps = loadSuffixSnapshots();
    const target = [...(snaps[targetId] ?? [])];
    const have = new Set(target.map(keyOf));
    moved.forEach((m) => { if (!have.has(keyOf(m))) target.push({ ...m }); });
    snaps[targetId] = target;
    saveSuffixSnapshots(snaps);
    // 2) Các mẫu đã học của những ký hiệu này → sang bộ đích
    const srcData = suffixLearner.getData();
    const dstData = loadLearnedData(targetId);
    for (const m of moved) {
      const k = codeKey(m.code);
      const samples = (srcData.templates[m.templateRef]?.samples ?? []).filter((s) => s.k === k);
      if (samples.length === 0) continue;
      const slot = dstData.templates[m.templateRef] ?? (dstData.templates[m.templateRef] = { samples: [] });
      slot.samples.push(...samples.map((s) => ({ ...s })));
      if (slot.samples.length > MAX_SAMPLES_PER_TEMPLATE) slot.samples.splice(0, slot.samples.length - MAX_SAMPLES_PER_TEMPLATE);
      if (!dstData.enabledTemplates.includes(m.templateRef)) dstData.enabledTemplates.push(m.templateRef);
    }
    saveLearnedData(dstData, targetId);
    // 3) Chuyển (không phải sao chép): gỡ khỏi bộ đang dùng
    if (mode === 'move') {
      const gone = new Set(moved.map(keyOf));
      setConfig((prev) => ({ ...prev, suffixItems: prev.suffixItems.filter((s) => !gone.has(keyOf(s))) }));
      let removedAny = false;
      for (const m of moved) if (suffixLearner.removeCode(m.templateRef, codeKey(m.code)) > 0) removedAny = true;
      if (removedAny) handleSuffixLearnerChanged();
    }
    const targetName = learnerProfiles.profiles.find((p) => p.id === targetId)?.name ?? '';
    addToast('success', `${mode === 'move' ? 'Đã chuyển' : 'Đã sao chép'} ${moved.length} ký hiệu sang bộ học "${targetName}"`, 'Ký hiệu VB', 5000);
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
            if (payload.numByIndex && payload.numByIndex[idx] !== undefined) {
              updated.num_part = payload.numByIndex[idx];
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
        // Chỉ đánh dấu khi gán CHỌN LỌC; gán toàn bộ danh sách thì không đánh dấu (tránh nhuộm cả bảng).
        if (payload.scope !== 'all') {
          markTouched(payload.indexes.map((i) => items[i]?.id).filter(Boolean) as string[], 'edited');
        }
        addToast('success', `Đã gán hàng loạt cho ${payload.indexes.length} dòng!`, 'Gán Hàng Loạt');
        setIsBulkAssignOpen(false);
      },
    });
  };

  // ============================================================
  // ✅ XỬ LÝ DICTIONARIES
  // ============================================================
  const handleSaveDictionaries = (writeReplacements: Record<string, string>, speechReplacements: Record<string, string>) => {
    setConfig((prev) => ({ ...prev, writeReplacements, speechReplacements }));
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
      author_dept_default: '',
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

  // ✅ Đánh dấu dòng VỪA SỬA trong bảng review (nhạt dần theo thứ tự sửa; dòng thêm mới không đánh dấu).
  // editedGroups[0] = lần sửa gần nhất; mỗi nhóm là các id được sửa cùng lúc (vd gán hàng loạt).
  const MAX_EDIT_GROUPS = 7;
  const [editedGroups, setEditedGroups] = useState<string[][]>([]);
  const markTouched = (ids: string[], kind: 'added' | 'edited') => {
    if (kind !== 'edited' || !ids.length) return;
    setEditedGroups((g) => {
      const idSet = new Set(ids);
      const rest = g.map((grp) => grp.filter((id) => !idSet.has(id))).filter((grp) => grp.length > 0);
      return [ids, ...rest].slice(0, MAX_EDIT_GROUPS);
    });
  };
  const clearTouched = () => setEditedGroups([]);
  useEffect(() => {
    if (items.length === 0) setEditedGroups((g) => (g.length ? [] : g));
  }, [items.length]);

  /** Kho câu đúng cho chính tả: GỘP TẤT CẢ các bộ học (chính tả học chung, không chia riêng như ký hiệu VB). */
  const spellOthersRef = useRef<{ key: string; texts: string[] } | null>(null);
  const getSpellCorpus = (): string[] => {
    const ids = learnerProfiles.profiles.map((p) => p.id).filter((id) => id !== learnerProfiles.active);
    const key = `${learnerProfiles.active}|${ids.join(',')}`;
    if (!spellOthersRef.current || spellOthersRef.current.key !== key) {
      spellOthersRef.current = { key, texts: ids.flatMap((id) => corpusFromLearned(loadLearnedData(id))) };
    }
    return [...corpusFromLearned(suffixLearner.getData()), ...spellOthersRef.current.texts, ...loadCorpus(), ...SEED_TEXTS];
  };
  /** Mô hình CÁCH VIẾT HOA học từ các dòng đã nhập + kho đã học (không gồm kho từ ghép dựng sẵn, vốn viết thường hết). */
  const caseModelRef = useRef<{ items: DocumentItem[]; sig: string; model: CaseModel } | null>(null);
  const getCaseModel = (): CaseModel => {
    const data = suffixLearner.getData();
    let count = 0;
    for (const t of Object.values(data.templates)) count += t.samples.length;
    const sig = `${learnerProfiles.active}|${learnerProfiles.profiles.length}|${count}|${loadCorpus().length}`;
    if (!caseModelRef.current || caseModelRef.current.items !== items || caseModelRef.current.sig !== sig) {
      const others = learnerProfiles.profiles.map((p) => p.id).filter((id) => id !== learnerProfiles.active).flatMap((id) => corpusFromLearned(loadLearnedData(id)));
      caseModelRef.current = { items, sig, model: buildCaseModel([...items.map((it) => it.name_part), ...corpusFromLearned(data), ...others]) };
    }
    return caseModelRef.current.model;
  };
  const spellLearnedRef = useRef<{ sig: string; model: PhraseModel } | null>(null);
  const getLearnedPhraseModel = () => {
    const data = suffixLearner.getData();
    let count = 0;
    for (const t of Object.values(data.templates)) count += t.samples.length;
    const sig = `${learnerProfiles.active}|${learnerProfiles.profiles.length}|${count}|${loadCorpus().length}`;
    if (!spellLearnedRef.current || spellLearnedRef.current.sig !== sig) {
      spellLearnedRef.current = { sig, model: buildModel(getSpellCorpus()) };
    }
    return spellLearnedRef.current.model;
  };

  // Các câu đã học của bộ học đang dùng — nguồn để kiểm tra chính tả theo ngữ cảnh (chỉ dựng khi mở cửa sổ Chính tả)
  const spellCorpus = useMemo(
    () => (isSpellOpen ? getSpellCorpus() : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isSpellOpen, suffixLearner, learnerProfiles.active, learnerProfiles.profiles]
  );

  /** Học từ chỗ bạn tự sửa trong ô nhập (so với lúc chữ vừa được đọc/dán vào). */
  const handleLearnEdit = (before: string, after: string, quiet?: Set<string>) => {
    if (MINI) return; // bản mini: không học chính tả
    loadDictionary().then((d) => {
      const learned = learnFromEdit(before, after, d);
      if (quiet) { learned.forEach((x) => quiet.add(`${x.from} → ${x.to}`)); return; }
      if (learned.length) addToast('info', `Đã học từ chỗ bạn sửa: ${learned.map((x) => `${x.from} → ${x.to}`).join(', ')}`, 'Chính tả', 4500);
    });
  };

  const spellLiveCache = useRef<{ items: DocumentItem[]; corpusN: number; freq: Map<string, number>; model: PhraseModel } | null>(null);
  /** Môi trường quét chính tả: từ điển, các kho đã học, cách sửa đã nhớ. Dùng chung cho gõ realtime, sửa dòng và rà soát danh sách. */
  const placeModelRef = useRef<{ n: number; sig: string; model: PlaceModel } | null>(null);
  /**
   * Địa danh đã biết, ưu tiên theo ĐỊA BÀN (huyện) của bộ cha đang chọn.
   *  • Mỏ Cày Bắc: danh sách có sẵn + địa danh học từ các câu đã nhập (như trước).
   *  • Huyện khác: không dùng ấp của Mỏ Cày Bắc; chỉ học từ các dòng đang nhập, lưu riêng theo bộ cha để lần sau còn dùng.
   * Dựng lại khi đổi địa bàn / kho câu đổi ≥ 50 / số dòng đổi ≥ 10 — không dựng lại mỗi lần gõ.
   */
  const getPlaceModel = (corpusN: number): PlaceModel => {
    const dist = effectiveDistrict(learnerProfiles);
    const mcb = isMcb(dist.name);
    const sig = `${dist.rootId}|${dist.name}|${dist.how}`;
    const n = mcb ? corpusN : items.length;
    const cur = placeModelRef.current;
    if (cur && cur.sig === sig && Math.abs(cur.n - n) < (mcb ? 50 : 10)) return cur.model;
    const names = items.map((it) => it.name_part);
    let model: PlaceModel;
    if (mcb) {
      model = buildPlaceModel([...names, ...loadCorpus()], { mcb: true });
    } else {
      const learned = mergeRootPlaces(dist.rootId, minePlaces(names));
      model = buildPlaceModel(names, { mcb: false, learned: Object.values(learned) });
    }
    placeModelRef.current = { n, sig, model };
    return model;
  };
  const buildLiveEnv = (): LiveEnv | null => {
    const dict = spellDictRef.current;
    if (!dict) return null;
    const corpusN = loadCorpus().length;
    if (!spellLiveCache.current || spellLiveCache.current.items !== items || spellLiveCache.current.corpusN !== corpusN) {
      const names = items.map((it) => it.name_part);
      // Chữ đã từng xuất hiện trong các câu đã nhập (tên riêng, thuật ngữ...) coi là chữ có thật
      spellLiveCache.current = { items, corpusN, freq: buildFreq([...names, ...loadCorpus()]), model: buildModel(names) };
    }
    const { freq, model } = spellLiveCache.current;
    const ignore = new Set<string>();
    try { (JSON.parse(localStorage.getItem('smart_mucluc_spell_ignore_v1') || '[]') as string[]).forEach((w) => ignore.add(w)); } catch { /* bỏ qua */ }
    [config.speechReplacements, config.writeReplacements].forEach((d) => Object.values(d || {}).forEach((v) => { for (const w of String(v).toLowerCase().match(/[\p{L}]+/gu) ?? []) ignore.add(w); }));
    return {
      dict, freq, ignore,
      models: [getLearnedPhraseModel(), buildModel(loadTaught(learnerProfiles.active), TAUGHT_WEIGHT), model],
      banned: loadBanned(learnerProfiles.active),
      corrections: loadFixes(),
      rejected: loadRejected(),
      caseModel: getCaseModel(),
      caseRej: loadCaseRejected(),
      places: getPlaceModel(corpusN),
    };
  };
  const handleSpellLive = (text: string, caret: number = text.length, keep?: Set<string>, final?: boolean): LiveResult | null => {
    if (!text) return null;
    const env = buildLiveEnv();
    if (!env) return null;
    return liveFixAll(text, caret, final ? { ...env, final: true } : env, keep);
  };

  const handleAddDocument = (newDoc: DocumentItem): boolean => {
    setItems((prev) => [...prev, newDoc]);
    markTouched([newDoc.id], 'added');
    if (!MINI) learnCorpus([newDoc.name_part]);
    if (newDoc.author?.trim()) {
      // Ghi nhớ Tác giả và Phòng ban (tách riêng) để chọn lại ở ô xổ xuống
      const lines = newDoc.author.split(/\r?\n/).map((x) => x.replace(/[\s\u00A0]+/g, ' ').trim()).filter(Boolean);
      if (lines[0]) handleLearnAuthor(lines[0]);
      if (lines.length > 1) handleLearnDept(lines.slice(1).join(' '));
    }
    if (MINI) { /* bản mini: không tự tạo/chuyển bộ học, không hỏi thêm ký hiệu */ } else if (autoProfileOn) autoProfileOnAdd(newDoc); else offerAddSuffixToProfile(newDoc);
    return true;
  };


  /**
   * Tự tạo bộ học + thêm ký hiệu khi THÊM DÒNG (bật/tắt ở thanh "Bộ học"; mặc định BẬT):
   * dựa vào Tác giả / Phòng ban đã ghi trên dòng vừa thêm và ký hiệu dòng đó đang dùng:
   *   • Phòng ban / cơ quan chưa có bộ học → tạo bộ cha / bộ con tương ứng và chuyển sang bộ đó;
   *   • bộ học đích chưa có ký hiệu này (đúng Loại VB) → thêm vào danh mục của bộ đó.
   * Mọi thay đổi đều có thông báo; dòng vừa thêm KHÔNG bị sửa gì.
   */
  const autoProfileOnAdd = (doc: DocumentItem) => {
    const normS = (t: string) => t.normalize('NFC').replace(/[\s\u00A0]+/g, ' ').trim().toLowerCase();
    const lines = (doc.author || '').split(/\r?\n/).map((x) => x.replace(/[\s\u00A0]+/g, ' ').trim()).filter(Boolean);
    const agency = lines[0] || '';
    const dept = lines.slice(1).join(' ');
    const code = (doc.suffix_part || '').trim();
    const tpl = (doc.tpl_part || '').trim();
    let st = learnerProfiles;
    const created: string[] = [];
    if (agency) {
      let root = findAgencyNode(st.profiles, agency);
      if (!root) { st = addProfile(st, agency, undefined, true); root = st.profiles.find((p) => p.id === st.active)!; created.push(`bộ cha "${root.name}"`); }
      let target = root;
      if (dept) {
        const sub = new Set(profileSubtreeIds(st.profiles, root.id));
        let ch = st.profiles.find((p) => sub.has(p.id) && p.id !== root!.id && normS(p.name) === normS(dept));
        if (!ch && MINI) {
          // Bản mini: Phòng ban chỉ là chữ trên dòng, không tự tạo bộ con. Đang ở bộ con của cơ quan này thì giữ nguyên.
          ch = sub.has(st.active) ? st.profiles.find((p) => p.id === st.active) : undefined;
        } else if (!ch) { st = addProfile(st, dept, root.id); ch = st.profiles.find((p) => p.id === st.active)!; created.push(`bộ con "${ch.name}"`); }
        target = ch ?? root;
      }
      st = { ...st, active: target.id, cha: root.id };
    }
    const switched = st.active !== learnerProfiles.active;
    const targetName = st.profiles.find((p) => p.id === st.active)?.name ?? '';
    if (switched || created.length) applyProfileState(st);
    // Ký hiệu: đã có trong danh mục của bộ đích chưa?
    let addedSuffix = false;
    if (code && tpl) {
      const k = codeKey(code);
      const has = (list: SuffixItem[]) => list.some((x) => x.templateRef === tpl && codeKey(x.code) === k);
      const knownList = switched ? loadSuffixSnapshots()[st.active] ?? [] : config.suffixItems;
      if (!has(knownList)) {
        addedSuffix = true;
        setConfig((prev) => (has(prev.suffixItems) ? prev : { ...prev, suffixItems: sortSuffixesAlpha([...prev.suffixItems, { code, templateRef: tpl }]) }));
      }
      // Dòng vừa nhập cũng là mẫu học của bộ đích (FastInputBar chỉ kịp học vào bộ cũ)
      if (switched) {
        try {
          const L = new SuffixLearner(loadLearnedData(st.active));
          const y = Number(extractYearFromDate(doc.date));
          if (L.isEnabled(tpl) && L.learn(tpl, [{ n: doc.name_part, k: code, ...(y ? { y } : {}) }]) > 0) saveLearnedData(L.getData(), st.active);
        } catch { /* bỏ qua */ }
      }
    }
    const parts: string[] = [];
    if (created.length) parts.push(`đã tạo ${created.join(' và ')}`);
    else if (switched) parts.push(`đã chuyển sang bộ học "${targetName}"`);
    if (addedSuffix) parts.push(`đã thêm ký hiệu "${code}" (${tpl}) vào bộ "${targetName}"`);
    if (parts.length) addToast('success', parts.join('; ').replace(/^./, (c) => c.toUpperCase()) + '. Dòng vừa thêm giữ nguyên.', 'Bộ học', 5000);
  };

  /**
   * Dòng vừa thêm dùng một ký hiệu VB chưa có trong danh mục của BỘ HỌC đang chọn (thường là ký hiệu của bộ cũ còn
   * đọng lại) → hỏi có thêm vào danh mục ký hiệu của bộ này không. Chọn "Không" thì không hỏi lại ký hiệu đó trong phiên này.
   * Dòng đã thêm không bị đụng tới; chỉ danh mục ký hiệu của bộ học thay đổi khi bạn đồng ý.
   */
  const declinedSuffixRef = useRef<Set<string>>(new Set());
  const offerAddSuffixToProfile = (doc: DocumentItem) => {
    const code = (doc.suffix_part || '').trim();
    const tpl = (doc.tpl_part || '').trim();
    if (!code || !tpl) return;
    const k = codeKey(code);
    if (config.suffixItems.some((x) => x.templateRef === tpl && codeKey(x.code) === k)) return;
    const profName = learnerProfiles.profiles.find((p) => p.id === learnerProfiles.active)?.name ?? '';
    const memo = `${learnerProfiles.active}|${tpl}|${k}`;
    if (declinedSuffixRef.current.has(memo)) return;
    setConfirmOptions({
      title: 'Ký hiệu chưa có trong bộ học này',
      message: `Dòng vừa thêm dùng ký hiệu "${code}" (loại văn bản "${tpl}") nhưng bộ học "${profName}" chưa có ký hiệu này trong danh mục.\n\nThêm vào danh mục ký hiệu của bộ "${profName}"?\n(Dòng vừa nhập giữ nguyên, không thay đổi.)`,
      variant: 'info',
      confirmText: 'Thêm vào bộ này',
      cancelText: 'Không thêm',
      onConfirm: () => handleSaveSuffixes([...config.suffixItems, { code, templateRef: tpl }]),
      onCancel: () => { declinedSuffixRef.current.add(memo); },
    });
  };

  const handleUpdateItem = (index: number, updated: Partial<DocumentItem>) => {
    if (updated.date !== undefined) {
      const dateErr = validateDateString(updated.date);
      if (dateErr) {
        addToast('error', dateErr, 'Ngày Tháng Không Hợp Lệ');
        return;
      }
    }

    // Học từ chính lần chỉnh sửa của bạn (sai → đúng) — trước khi app tự sửa thêm gì
    const curForLearn = items[index];
    const nameChanged = typeof updated.name_part === 'string' && !!curForLearn && updated.name_part !== curForLearn.name_part;
    if (nameChanged) {
      const before = curForLearn.name_part;
      const after = updated.name_part as string;
      loadDictionary().then((d) => {
        const learned = learnFromEdit(before, after, d);
        if (learned.length) addToast('info', `Đã học từ chỗ bạn sửa: ${learned.map((x) => `${x.from} → ${x.to}`).join(', ')}`, 'Chính tả', 4500);
      });
    }
    const current = items[index];
    if (!MINI && current && typeof updated.name_part === 'string') relearnCorpus(current.name_part, updated.name_part);
    if (current) { relearnItem(current, { ...current, ...updated }); markTouched([current.id], 'edited'); }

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

  // ✅ Chọn & xóa hàng loạt ở bảng review
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const alive = new Set(items.map((it) => it.id));
      const next = new Set([...prev].filter((id) => alive.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  const handleDeleteMany = (ids: string[]) => {
    const idSet = new Set(ids);
    const removed = items
      .map((item, index) => ({ item, index }))
      .filter((x) => idSet.has(x.item.id));
    if (removed.length === 0) return;
    const sttList = removed.map((x) => x.index + 1);
    const preview =
      sttList.length <= 12 ? sttList.join(', ') : `${sttList.slice(0, 12).join(', ')}… (+${sttList.length - 12})`;
    setConfirmOptions({
      title: 'Xác Nhận Xóa Nhiều Dòng',
      message: `Bạn có chắc chắn muốn xóa ${removed.length} dòng đã chọn?\nSTT: ${preview}\n\nSố tờ của các dòng còn lại sẽ KHÔNG bị đánh lại. Có thể hoàn tác ngay sau khi xóa.`,
      variant: 'danger',
      confirmText: `Xóa ${removed.length} dòng`,
      onConfirm: () => {
        setItems((prev) => renumberStt(prev.filter((it) => !idSet.has(it.id))));
        setSelectedIds(new Set());
        addToast('info', `Đã xóa ${removed.length} dòng`, undefined, 8000, {
          label: 'Hoàn tác',
          onClick: () => {
            setItems((prev) => {
              const copy = [...prev];
              removed.forEach(({ item, index }) => {
                copy.splice(Math.min(index, copy.length), 0, item);
              });
              return renumberStt(copy);
            });
            addToast('success', `Đã khôi phục ${removed.length} dòng`);
          },
        });
      },
    });
  };

  const handleApplyRenumber = (opt: RenumberOptions) => {
    const res = renumberPages(items, opt);
    if (res.changedIds.length === 0) { setIsRenumberOpen(false); return; }
    const snapshot = items;
    setItems(res.items);
    markTouched(res.changedIds, 'edited');
    setIsRenumberOpen(false);
    addToast('success', `Đã đánh lại số tờ cho ${res.changedIds.length} dòng (tờ ${res.firstPage} → ${res.lastPage})`, undefined, 10000, {
      label: 'Hoàn tác',
      onClick: () => {
        setItems(snapshot);
        addToast('success', 'Đã hoàn tác việc đánh lại số tờ');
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
    markTouched([newRow.id], 'added');
    addToast('success', `Đã chèn thêm dòng mới tại STT ${index + 2}`);
  };

  // ✅ Giữ TỜ SỐ theo VỊ TRÍ khi đổi chỗ dòng: tờ số là thứ tự vật lý trong hồ sơ nên đứng yên, còn nội dung
  // (số VB, ngày, trích yếu...) di chuyển. Vd 484 (tờ 78-80) đứng trước 483 (tờ 81-82), đảo lại → 483: 78-80, 484: 81-82.
  const [keepPagesInPlace, setKeepPagesInPlace] = useState<boolean>(() => {
    try { return localStorage.getItem('smart_mucluc_keep_pages_v1') !== '0'; } catch { return true; }
  });
  const handleToggleKeepPages = (v: boolean) => {
    setKeepPagesInPlace(v);
    try { localStorage.setItem('smart_mucluc_keep_pages_v1', v ? '1' : '0'); } catch { /* ignore */ }
  };
  // ✅ TỰ ĐỘNG đánh lại số tờ theo thời gian thực: xóa / thêm / đổi chỗ / sửa số tờ của dòng → cả bảng liền mạch.
  // Mỗi dòng giữ nguyên số tờ (span) của nó; tờ đầu của dòng đầu tiên là mốc.
  const [autoPages, setAutoPages] = useState<boolean>(() => {
    try { return localStorage.getItem('smart_mucluc_auto_pages_v1') === '1'; } catch { return false; }
  });
  const handleToggleAutoPages = (v: boolean) => {
    setAutoPages(v);
    try { localStorage.setItem('smart_mucluc_auto_pages_v1', v ? '1' : '0'); } catch { /* ignore */ }
  };
  const prevItemsForAutoRef = useRef<DocumentItem[]>([]);
  useLayoutEffect(() => {
    const prev = prevItemsForAutoRef.current;
    prevItemsForAutoRef.current = items;
    if (!autoPages || items.length === 0) return;
    const toInt = (v: unknown) => {
      const m = String(v ?? '').replace(/\u00a0/g, ' ').trim().match(/^(\d+)$/);
      return m ? parseInt(m[1], 10) : null;
    };
    // Dữ liệu được nạp mới hoàn toàn (nhập Excel, phục hồi...) → không tự đụng tới
    if (prev.length > 0) {
      const prevIds = new Set(prev.map((x) => x.id));
      if (!items.some((x) => prevIds.has(x.id))) return;
    }
    // Mốc: nếu dòng đầu không đổi → dùng tờ đầu hiện tại của nó; nếu dòng đầu bị xóa/đổi chỗ → giữ tờ đầu cũ
    let start: number | null = null;
    if (prev.length > 0 && prev[0].id !== items[0].id) start = toInt(prev[0].p_s);
    // ✏ Người dùng chỉ SỬA số tờ của 1 dòng (không thêm/xóa/đổi chỗ): dòng đó là mốc — giữ đúng giá trị vừa nhập,
    //    chỉ đôn các dòng phía SAU theo mốc đó (vẫn giữ chỗ khuyết/trùng); các dòng phía trước không đụng tới.
    const sameShape = prev.length === items.length && prev.every((x, i) => x.id === items[i].id);
    if (sameShape) {
      const k = items.findIndex((x, i) => x.p_s !== prev[i].p_s || (x.p_e || '') !== (prev[i].p_e || ''));
      if (k < 0) return;
      if (toInt(items[k].p_s) === null) return;
      if (k === items.length - 1) return;
      const r = renumberPages(items, { fromStt: k + 1, toStt: items.length, startPage: null, sortByNum: false, keepGaps: true, gapsFrom: prev });
      if (r.changedIds.length === 0) return;
      const out = r.items.map((it, i) => (i === k ? items[k] : it)); // giữ nguyên chuỗi người dùng vừa gõ (không đệm số 0 lại)
      setItems(out);
      return;
    }
    const res = renumberPages(items, { fromStt: 1, toStt: items.length, startPage: start, sortByNum: false, keepGaps: true, gapsFrom: prev.length > 0 ? prev : items });
    if (res.changedIds.length > 0) setItems(res.items);
  }, [items, autoPages]);

  /** Sau khi đổi chỗ: trả p_s/p_e của từng vị trí về đúng như trước khi đổi chỗ. */
  // Khi đổi chỗ dòng: mỗi dòng giữ NGUYÊN SỐ TỜ của nó (span), còn vị trí bắt đầu được
  // đánh lại liên tục từ tờ đầu của vùng bị ảnh hưởng. Các dòng ngoài vùng không đổi.
  const keepPagesByPosition = (before: DocumentItem[], after: DocumentItem[], lo: number, hi: number): DocumentItem[] => {
    if (!keepPagesInPlace) return after;
    const parse = (v: unknown) => {
      const m = String(v ?? '').trim().match(/^(\D*)(\d+)(\D*)$/);
      return m ? { pre: m[1], n: parseInt(m[2], 10), len: m[2].length, suf: m[3] } : null;
    };
    const first = parse(before[lo]?.p_s);
    if (!first) return after;
    let cur = first.n;
    const out = [...after];
    for (let i = lo; i <= hi; i++) {
      const it = after[i];
      const a = parse(it.p_s);
      if (!a) continue; // dòng không có tờ số → bỏ qua, không chiếm tờ
      const b = parse(it.p_e) ?? a;
      const span = Math.max(1, b.n - a.n + 1);
      const ps = a.pre + String(cur).padStart(2, '0') + a.suf;
      const pe = span > 1 ? b.pre + String(cur + span - 1).padStart(2, '0') + b.suf : (it.p_e ? '' : it.p_e);
      out[i] = { ...it, p_s: ps, p_e: pe };
      cur += span;
    }
    return out;
  };

  const handleMoveRow = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= items.length) return;
    if (items[index]) markTouched([items[index].id], 'edited');

    setItems((prev) => {
      // ✅ Chỉ đổi vị trí 2 dòng kề nhau, KHÔNG renumber tờ số
      const copy = [...prev];
      const tmp = copy[index];
      copy[index] = copy[target];
      copy[target] = tmp;
      return renumberStt(keepPagesByPosition(prev, copy, Math.min(index, target), Math.max(index, target)));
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
      dupPs = padZero(endNum + 1, 2);
      dupPe = span > 1 ? padZero(endNum + span, 2) : '';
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
    markTouched([newRow.id], 'added');
    addToast('success', `Đã nhân đôi dòng STT ${index + 1} → STT ${index + 2}`);
  };

  // ✅ Kéo-thả để sắp xếp lại thứ tự dòng — CHỈ đổi vị trí, KHÔNG renumber
  const handleReorderRows = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    if (items[fromIndex]) markTouched([items[fromIndex].id], 'edited');
    setItems((prev) => {
      if (fromIndex < 0 || fromIndex >= prev.length || toIndex < 0 || toIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return renumberStt(keepPagesByPosition(prev, copy, Math.min(fromIndex, toIndex), Math.max(fromIndex, toIndex)));
    });
  };

  // ✅ Kéo-thả NHIỀU dòng đã tick: cả nhóm giữ nguyên thứ tự trong nhóm, thả vào vị trí dòng đang trỏ tới.
  // Kéo lên → nhóm nằm TRƯỚC dòng đích; kéo xuống → nhóm nằm SAU dòng đích (giống kéo 1 dòng).
  const handleReorderSelected = (gripIdx: number, overIdx: number) => {
    const grip = items[gripIdx];
    const overItem = items[overIdx];
    if (!grip || !overItem || !selectedIds.has(grip.id)) return;
    if (selectedIds.has(overItem.id)) return; // thả lên chính nhóm đang kéo → không đổi gì
    const sel = items.filter((it) => selectedIds.has(it.id));
    if (sel.length < 2) return;
    const rest = items.filter((it) => !selectedIds.has(it.id));
    let at = rest.findIndex((it) => it.id === overItem.id);
    if (at < 0) return;
    if (overIdx > gripIdx) at += 1;
    const copy = [...rest.slice(0, at), ...sel, ...rest.slice(at)];
    let lo = 0;
    while (lo < copy.length && copy[lo].id === items[lo].id) lo++;
    if (lo >= copy.length) return; // không có gì thay đổi
    let hi = copy.length - 1;
    while (hi > lo && copy[hi].id === items[hi].id) hi--;
    markTouched(sel.map((it) => it.id), 'edited');
    setItems(renumberStt(keepPagesByPosition(items, copy, lo, hi)));
    addToast('success', `Đã di chuyển ${sel.length} dòng đã chọn`);
  };

  const handleOpenBulkAssign = () => {
    setIsBulkAssignOpen(true);
  };

  const handleConfirmExport = async (customFilename: string, dirHandle?: any, extraTargets?: { handle: any; fileName: string }[]): Promise<ExportResult> => {
    const res = await exportToExcel(items, dossier, customFilename, dirHandle, extraTargets);
    if (res.success) {
      const okExtras = (res.extras || []).filter((x) => x.ok);
      const badExtras = (res.extras || []).filter((x) => !x.ok);
      addToast('success', `Đã xuất file Excel "${res.fileName}" thành công!` + (okExtras.length ? ` (+ bản sao ở: ${okExtras.map((x) => x.folder).join(', ')})` : ''));
      badExtras.forEach((x) => addToast('error', `Không lưu được bản sao vào "${x.folder}": ${x.error || 'lỗi không rõ'}`));
      const pending = pendingImportFileRef.current;
      if (pending) {
        pendingImportFileRef.current = null;
        setIsExportOpen(false);
        await runImport(pending, 'replace');
      }
    } else if (res.savedVia !== 'cancelled') {
      addToast('error', res.errorMessage || 'Lỗi khi lưu file Excel');
    }
    return res;
  };

  // File Excel đang chờ nhập (dùng cho lựa chọn "lưu file hiện tại rồi nhập file mới")
  const pendingImportFileRef = useRef<File | null>(null);

  /**
   * Mở / nhập một hồ sơ CŨ: chọn lại bộ học theo tác giả của hồ sơ — CHỈ đổi mặc định cho các dòng nhập SAU này.
   * Không sửa bất kỳ dòng nào đã có (mỗi dòng giữ nguyên tác giả riêng của nó). Hồ sơ có nhiều tác giả thì lấy
   * tác giả của dòng CUỐI (chỗ bạn sẽ nhập tiếp) và báo số dòng của từng tác giả. Không tự tạo bộ học mới.
   */
  const adoptAuthorFromItems = (list: DocumentItem[]) => {
    const normS = (t: string) => t.normalize('NFC').replace(/[\s\u00A0]+/g, ' ').trim().toLowerCase();
    const parse = (a: string) => {
      const lines = (a || '').split(/\r?\n/).map((x) => x.replace(/[\s\u00A0]+/g, ' ').trim()).filter(Boolean);
      return { agency: lines[0] || '', dept: lines.slice(1).join(' ') };
    };
    const parsed = list.map((it) => parse(it.author)).filter((a) => a.agency);
    if (parsed.length === 0) return;
    const last = parsed[parsed.length - 1];
    const counts = new Map<string, { n: number; label: string }>();
    for (const a of parsed) {
      const key = normS(a.agency) + '|' + normS(a.dept);
      const c = counts.get(key);
      if (c) c.n++; else counts.set(key, { n: 1, label: a.dept ? `${a.agency} › ${a.dept}` : a.agency });
    }
    const st = learnerProfiles;
    const root = findAgencyNode(st.profiles, last.agency);
    let target = root;
    if (root && last.dept) {
      const sub = new Set(profileSubtreeIds(st.profiles, root.id));
      target = st.profiles.find((p) => sub.has(p.id) && p.id !== root.id && normS(p.name) === normS(last.dept)) ?? root;
    }
    if (target && target.id !== st.active) applyProfileState({ ...st, active: target.id });
    setDossier((d) => ({ ...d, author_default: last.agency, author_dept_default: last.dept }));
    const multi = counts.size > 1;
    const lines: string[] = [];
    if (multi) lines.push(`Hồ sơ có ${counts.size} tác giả: ` + [...counts.values()].map((c) => `${c.label} (${c.n} dòng)`).join('; ') + '.');
    lines.push(`Dòng nhập tiếp theo dùng tác giả của dòng cuối: ${last.dept ? `${last.agency} › ${last.dept}` : last.agency}. Các dòng cũ giữ nguyên.`);
    if (!root) lines.push(`Chưa có bộ học "${last.agency}" — bấm + ở ô Cha nếu muốn dùng ký hiệu riêng của cơ quan này.`);
    else if (last.dept && target === root) lines.push(`Chưa có bộ con "${last.dept}" — bấm + ở ô Con nếu muốn.`);
    addToast(multi || !root ? 'warning' : 'info', lines.join(' '), 'Tác giả hồ sơ', multi || !root ? 9000 : 5000);
  };

  /** mode 'replace' = thay toàn bộ danh sách; 'merge' = nối thêm vào cuối danh sách hiện tại. */
  const runImport = async (file: File, mode: 'replace' | 'merge') => {
    try {
      const result = await importFromExcel(file, {
        templates: config.templates,
        suffixItems: config.suffixItems,
      });

      if (result.items.length > 0) {
        if (mode === 'merge') {
          // Giữ nguyên thông tin hồ sơ đang nhập; chỉ nối các dòng mới vào cuối.
          setItems((prev) => renumberStt([...prev, ...result.items]));
          addToast(
            'success',
            `Đã nhập gộp thêm ${result.importedCount} văn bản từ "${file.name}" vào danh sách hiện tại.`,
            'Nhập Gộp Thành Công'
          );
        } else {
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
          adoptAuthorFromItems(result.items);
        }
      } else {
        addToast(
          'warning',
          'Không tìm thấy dòng dữ liệu văn bản hợp lệ trong file Excel đã chọn!',
          'Thông Báo'
        );
      }
    } catch (err) {
      addToast('error', 'Lỗi đọc file Excel: ' + String(err), 'Lỗi Nhập File');
    }
  };

  const handleImportFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    // Danh sách đang trống → nhập thẳng như trước.
    if (items.length === 0) {
      await runImport(file, 'replace');
      return;
    }

    // Đang có dữ liệu → hỏi để khỏi mất danh sách đang nhập.
    setConfirmOptions({
      title: 'Đang có danh sách văn bản',
      message:
        `Danh sách hiện tại có ${items.length} văn bản. Bạn muốn nhập file "${file.name}" như thế nào?\n\n` +
        '• Nhập gộp: nối các dòng của file mới vào cuối danh sách hiện tại.\n' +
        '• Lưu rồi nhập: xuất file Excel danh sách hiện tại trước, xong mới nhập file mới (thay thế danh sách).\n' +
        '• Hủy: không làm gì.',
      variant: 'warning',
      confirmText: 'Nhập gộp',
      cancelText: 'Hủy',
      onConfirm: () => { void runImport(file, 'merge'); },
      extraActions: [
        {
          text: 'Lưu file hiện tại rồi nhập',
          onClick: () => {
            pendingImportFileRef.current = file;
            setIsExportOpen(true);
          },
        },
      ],
    });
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
        onOpenSpell={() => setIsSpellOpen(true)}
        onOpenFind={openFind}
        profileActions={learnerProfileActions}
        onPrintFiles={async () => {
          try {
            const files = await pickFilesToPrint();
            if (files.length === 0) return;
            await printMany(files, (i, n, name) => addToast('info', `Đang mở bảng in ${i}/${n}: ${name}`, 'In file', 3000));
          } catch (e: any) {
            addToast('error', 'Không in được: ' + (e?.message || String(e)), 'In file', 6000);
          }
        }}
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
          onQuickAddSuffix={(code, templateRef) => {
            handleSaveSuffixes([...config.suffixItems, { code, templateRef }]);
            setDossier((d) => ({ ...d, suffix_default: code, tpl_part: templateRef, no_tpl: false }));
            const profName = learnerProfiles.profiles.find((p) => p.id === learnerProfiles.active)?.name ?? '';
            addToast('success', `Đã thêm ký hiệu "${code}" (${templateRef}) vào bộ học "${profName}" và chọn luôn.`, 'Ký hiệu VB', 3500);
          }}
          authorHistory={authorHistory}
          onLearnAuthor={handleLearnAuthor}
          onRemoveAuthor={handleRemoveAuthor}
          deptHistory={deptHistory}
          onRemoveDept={handleRemoveDept}
          yearHistory={yearHistory}
          onLearnYear={handleLearnYear}
          docNameHistory={docNameHistory}
          onLearnDocName={handleLearnDocName}
          onOpenTemplates={() => setIsTemplatesOpen(true)}
        />

        <FastInputBar
          modalOpen={
            isTemplatesOpen || isSuffixesOpen || isLearnerOpen ||
            isWriteDictOpen || isExportOpen || isBulkAssignOpen || isRenumberOpen ||
            editModalIndex !== null || confirmOptions !== null
          }
          dossier={dossier}
          config={displayConfig}
          items={items}
          onAddDocument={handleAddDocument}
          onSpellLive={MINI ? undefined : handleSpellLive}
          onLearnEdit={MINI ? undefined : handleLearnEdit}
          onUpdateConfig={(up) => setConfig((prev) => ({ ...prev, ...up }))}
          onOpenWriteDict={() => setIsWriteDictOpen(true)}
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
          keepPagesInPlace={keepPagesInPlace}
          autoPages={autoPages}
          onToggleAutoPages={handleToggleAutoPages}
          onToggleKeepPages={handleToggleKeepPages}
          onOpenEditModal={(item, idx) => {
            setEditModalItem(item);
            setEditModalIndex(idx);
          }}
          onOpenBulkAssign={handleOpenBulkAssign}
          onOpenRenumber={() => setIsRenumberOpen(true)}
          onDuplicateRow={handleDuplicateRow}
          onReorderRows={handleReorderRows}
          onReorderSelected={handleReorderSelected}
          editedGroups={editedGroups}
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
          onDeleteMany={handleDeleteMany}
          onClearTouched={clearTouched}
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
          onOpenLearner={MINI ? undefined : () => setIsLearnerOpen(true)}
          profiles={learnerProfiles.profiles}
          activeProfileId={learnerProfiles.active}
          onMoveToProfile={handleMoveSuffixesToProfile}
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

      {isRenumberOpen && (
        <RenumberPagesModal
          isOpen={isRenumberOpen}
          onClose={() => setIsRenumberOpen(false)}
          items={items}
          selectedRange={(() => {
            const idx = items.map((it, i) => (selectedIds.has(it.id) ? i + 1 : -1)).filter((i) => i > 0);
            return idx.length > 0 ? { from: Math.min(...idx), to: Math.max(...idx) } : null;
          })()}
          onApply={handleApplyRenumber}
        />
      )}

      {isBulkAssignOpen && (
        <BulkAssignModal
          isOpen={isBulkAssignOpen}
          onClose={() => setIsBulkAssignOpen(false)}
          items={items}
          config={displayConfig}
          currentYear={dossier.year}
          currentAuthor={[dossier.author_default, (dossier.author_dept_default || '').trim()].filter(Boolean).join('\n')}
          currentTpl={dossier.tpl_part || ''}
          currentSuffix={dossier.suffix_default}
          currentDay={quickDay}
          currentMonth={quickMonth}
          onRequestApply={handleRequestBulkAssign}
          selectedIndexes={items.map((it, i) => (selectedIds.has(it.id) ? i : -1)).filter((i) => i >= 0)}
        />
      )}

      <SpeechSettingsModal isOpen={isSpeechSettingsOpen} onClose={() => setIsSpeechSettingsOpen(false)} />

      <DictManagerModal
        writeReplacements={config.writeReplacements}
        speechReplacements={config.speechReplacements}
        isOpen={isWriteDictOpen}
        onClose={() => setIsWriteDictOpen(false)}
        onSave={handleSaveDictionaries}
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
        onSpellLive={MINI ? undefined : handleSpellLive}
      />

      <FindReplaceModal
        isOpen={isFindOpen}
        onClose={() => setIsFindOpen(false)}
        items={items}
        initialFind={findSeed}
        onApply={(changes: ReplaceChange[]) => {
          const snapshot = items;
          const byId = new Map<string, ReplaceChange[]>();
          changes.forEach((c) => byId.set(c.id, [...(byId.get(c.id) ?? []), c]));
          setItems((prev) => prev.map((it) => {
            const cs = byId.get(it.id);
            if (!cs) return it;
            const next = { ...it } as unknown as Record<string, unknown>;
            cs.forEach((c) => { next[c.field] = c.value; });
            return next as unknown as DocumentItem;
          }));
          markTouched(Array.from(byId.keys()), 'edited');
          // Học từ chỗ vừa thay: mỗi dòng là một lần "sai → đúng" để chính tả nhớ (như bạn tự sửa tay)
          const learnedPairs = new Set<string>();
          let pending = 0;
          snapshot.forEach((it) => (byId.get(it.id) ?? []).forEach((c) => {
            if (c.field !== 'name_part') return;
            const before = it.name_part;
            if (before && before !== c.value) { pending++; handleLearnEdit(before, c.value, learnedPairs); if (!MINI) relearnCorpus(before, c.value); }
          }));
          if (pending) loadDictionary().then(() => setTimeout(() => {
            if (learnedPairs.size) addToast('info', `Chính tả đã học từ chỗ thay: ${Array.from(learnedPairs).slice(0, 5).join(', ')}`, 'Chính tả', 5000);
          }, 400));
          addToast('success', `Đã thay thế ở ${byId.size} dòng`, 'Tìm & Thay thế', 9000, {
            label: 'Hoàn tác',
            onClick: () => { setItems(snapshot); addToast('success', 'Đã hoàn tác việc thay thế'); },
          });
        }}
      />

      <SpellReviewModal
        isOpen={isSpellOpen}
        onClose={() => setIsSpellOpen(false)}
        items={items}
        getLearnedCorpus={() => [...corpusFromLearned(suffixLearner.getData()), ...learnerProfiles.profiles.map((p) => p.id).filter((id) => id !== learnerProfiles.active).flatMap((id) => corpusFromLearned(loadLearnedData(id)))]}
        onToast={addToast}
        onPromoteToWriteDict={(from, to) => {
          setConfig((prev) => ({ ...prev, writeReplacements: { ...prev.writeReplacements, [from]: to } }));
          addToast('success', `Đã thêm vào Từ điển viết: ${from} → ${to}`);
        }}
      />

      <ExportModal
        items={items}
        dossier={dossier}
        isOpen={isExportOpen}
        onClose={() => { setIsExportOpen(false); pendingImportFileRef.current = null; }}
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