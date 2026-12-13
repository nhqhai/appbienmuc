/**
 * Đọc / ghi / chuyển đổi cấu hình (AppConfig) trong localStorage.
 *
 * Trong bộ nhớ, AppConfig luôn là dữ liệu ĐANG DÙNG (đầy đủ). Khi lưu, app ghi thêm những gì người dùng đã XOÁ khỏi
 * dữ liệu mặc định trong source (từ điển: xem dictionaryDelta.ts; mẫu văn bản / ký hiệu: removedTemplates,
 * removedSuffixes) để lần mở sau không bổ sung lại, trong khi mục mặc định MỚI trong source vẫn tới được người dùng cũ.
 */
import { AppConfig, SuffixItem } from '../types';
import { DEFAULT_CONFIG } from './defaultConfig';
import { Dictionary, applyDelta, computeDelta, fillMissingDefaults, parseDelta } from './dictionaryDelta';

const STORAGE_KEY_CONFIG = 'smart_mucluc_config_v5';
/** Bản sao cấu hình dạng cũ (lưu nguyên từ điển) — chụp 1 lần trước khi chuyển sang dạng delta, để có đường lui. */
const STORAGE_KEY_CONFIG_BACKUP = 'smart_mucluc_config_v5_backup_before_delta';
/**
 * Nhật ký các ký hiệu bị dọn vì không còn Loại VB cha: mảng { at, items }, giữ tối đa MAX_ORPHAN_BACKUP_ENTRIES lần gần nhất.
 * Cần xem lại thì đọc khoá này trong DevTools → Application → Local Storage.
 */
const STORAGE_KEY_ORPHAN_SUFFIX_BACKUP = 'smart_mucluc_orphan_suffixes_backup';
const MAX_ORPHAN_BACKUP_ENTRIES = 20;

// Khoá của dữ liệu từ các phiên bản rất cũ (trước cấu hình v5).
const ANCIENT_KEY_USER_SPEECH_DICT = 'smart_mucluc_user_speech_dict_v2';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toStringArray = (value: unknown): string[] => (Array.isArray(value) ? value.map((item) => String(item)) : []);

// ============================================================
// GỘP DANH SÁCH MẶC ĐỊNH VỚI DANH SÁCH ĐÃ LƯU (mẫu văn bản, ký hiệu)
// ============================================================
// Giữ NGUYÊN thứ tự + nội dung danh sách người dùng đã lưu (họ có thể kéo thả sắp xếp), chỉ bổ sung vào cuối các mục
// mặc định MỚI (thêm trong source sau lần lưu trước). Mục mặc định mà người dùng đã XOÁ (ghi trong `removed*`) thì
// không bổ sung lại. Cần gộp vì app luôn ưu tiên đọc localStorage — không gộp thì mục mới trong source không tới được người cũ.
//
// QUY TẮC CHA–CON: Ký hiệu là "con" của Loại VB (như file nằm trong thư mục). Một ký hiệu được nhận diện bằng CẶP
// (loại VB + code) — cùng code ở hai loại VB khác nhau là hai ký hiệu khác nhau. Ký hiệu không có loại VB cha thì vô nghĩa.

type SuffixRef = Pick<SuffixItem, 'code' | 'templateRef'>;

/** Khoá nhận diện ký hiệu. An toàn với phần tử null/undefined trong dữ liệu hỏng. */
const suffixKey = (item: Partial<SuffixRef> | null | undefined): string =>
  `${item?.templateRef ?? ''}::${item?.code ?? ''}`;

/** Chuẩn hoá tên Loại VB khi so khớp: bỏ khoảng trắng thừa đầu/cuối và khoảng trắng lặp ở giữa. */
const normalizeTemplateName = (name: unknown): string => String(name ?? '').replace(/\s+/g, ' ').trim();

/** Các mục mặc định không còn trong danh sách hiện tại = người dùng đã xoá. */
function findRemoved<T>(defaults: T[], current: T[], keyOf: (item: T) => string): T[] {
  const currentKeys = new Set(current.map(keyOf));
  const seen = new Set<string>();
  return defaults.filter((item) => {
    const key = keyOf(item);
    if (currentKeys.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parseSuffixRefs(value: unknown): SuffixRef[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is SuffixRef => isRecord(item) && typeof item.code === 'string' && typeof item.templateRef === 'string'
  );
}

/**
 * Tương thích ngược: bản trước ghi `removedSuffixCodes` (chỉ code). Đổi sang cặp (loại VB + code) bằng cách đối chiếu
 * với ký hiệu mặc định — mọi ký hiệu mặc định có code đó đều coi là đã bị xoá (đúng như bản trước vẫn hiểu).
 */
function legacyRemovedSuffixRefs(savedCodes: unknown, defaults: SuffixItem[]): SuffixRef[] {
  const codes = new Set(toStringArray(savedCodes));
  if (codes.size === 0) return [];
  return defaults
    .filter((item) => codes.has(item.code))
    .map(({ code, templateRef }) => ({ code, templateRef }));
}

/** Đọc danh sách ký hiệu đã lưu; bỏ phần tử không phải object hoặc thiếu `code` (dữ liệu hỏng, vd null). */
function parseSavedSuffixItems(value: unknown): SuffixItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is SuffixItem => isRecord(item) && typeof item.code === 'string');
}

function mergeStringList(saved: unknown, defaults: string[], removed: string[]): string[] {
  const result = toStringArray(saved);
  const skip = new Set([...result, ...removed]);
  for (const item of defaults) {
    if (!skip.has(item)) {
      result.push(item);
      skip.add(item);
    }
  }
  return result;
}

/** Như mergeStringList cho Ký hiệu văn bản; không thêm ký hiệu của loại VB mà người dùng đã xoá. */
function mergeSuffixItems(
  savedItems: SuffixItem[],
  defaults: SuffixItem[],
  removed: { suffixes: SuffixRef[]; templates: string[] }
): SuffixItem[] {
  const result = [...savedItems];
  const skipKeys = new Set([...savedItems.map(suffixKey), ...removed.suffixes.map(suffixKey)]);
  const removedTemplates = new Set(removed.templates);
  for (const def of defaults) {
    if (!skipKeys.has(suffixKey(def)) && !removedTemplates.has(def.templateRef)) result.push(def);
  }
  return result;
}

/**
 * Tách ký hiệu theo Loại VB cha:
 *  - `kept`    : ký hiệu có Loại VB cha. Nếu tên Loại VB chỉ lệch khoảng trắng thì SỬA lại cho khớp tên chính xác
 *                (thay vì xoá) — trừ khi sửa xong bị trùng với một ký hiệu đã có.
 *  - `dropped` : ký hiệu thật sự mồ côi (hoặc bản trùng sau khi sửa).
 */
export function splitOrphanSuffixes(
  templates: string[],
  suffixItems: SuffixItem[]
): { kept: SuffixItem[]; dropped: SuffixItem[]; repaired: number } {
  const exactNames = new Set(templates);
  const byNormalized = new Map<string, string>();
  for (const template of templates) {
    const normalized = normalizeTemplateName(template);
    if (!byNormalized.has(normalized)) byNormalized.set(normalized, template);
  }

  const usedKeys = new Set(
    suffixItems.filter((item) => item && exactNames.has(item.templateRef)).map(suffixKey)
  );

  const kept: SuffixItem[] = [];
  const dropped: SuffixItem[] = [];
  let repaired = 0;
  for (const item of suffixItems) {
    if (!item) continue; // phần tử null: không có gì để giữ hay để sao lưu
    if (exactNames.has(item.templateRef)) {
      kept.push(item);
      continue;
    }
    const exactName = byNormalized.get(normalizeTemplateName(item.templateRef));
    if (exactName === undefined) {
      dropped.push(item);
      continue;
    }
    const fixed: SuffixItem = { ...item, templateRef: exactName };
    const key = suffixKey(fixed);
    if (usedKeys.has(key)) {
      dropped.push(item);
    } else {
      usedKeys.add(key);
      kept.push(fixed);
      repaired += 1;
    }
  }
  return { kept, dropped, repaired };
}

/** Bỏ các ký hiệu "mồ côi" — loại VB cha của chúng không còn trong danh sách. (App.tsx dùng khi xoá Loại VB.) */
export function dropOrphanSuffixes(templates: string[], suffixItems: SuffixItem[]): SuffixItem[] {
  return splitOrphanSuffixes(templates, suffixItems).kept;
}

// ============================================================
// TỪ ĐIỂN
// ============================================================

/** Từ điển Viết của cấu hình rất cũ: mặc định + shortcuts / fullToShortcut / caseCorrections. */
function buildAncientWriteDictionary(saved: Record<string, unknown>, defaults: Dictionary): Dictionary {
  const result: Dictionary = { ...defaults };

  for (const source of [saved.shortcuts, saved.fullToShortcut]) {
    if (typeof source !== 'object' || source === null) continue;
    for (const [key, value] of Object.entries(source)) {
      if (key && value) result[key.toLowerCase()] = String(value);
    }
  }

  if (typeof saved.caseCorrections === 'object' && saved.caseCorrections !== null) {
    for (const [key, value] of Object.entries(saved.caseCorrections)) {
      if (!key || !value) continue;
      const keyLower = key.toLowerCase();
      if (keyLower === String(value).toLowerCase()) continue; // chỉ đổi hoa/thường → không cần mục riêng
      result[keyLower] = String(value);
    }
  }
  return result;
}

/** Từ điển Nói của cấu hình rất cũ: mặc định + từ điển người dùng lưu ở khoá riêng. */
function buildAncientSpeechDictionary(defaults: Dictionary): Dictionary {
  const result: Dictionary = { ...defaults };
  try {
    const raw = localStorage.getItem(ANCIENT_KEY_USER_SPEECH_DICT);
    const userDict = raw ? JSON.parse(raw) : null;
    if (userDict && typeof userDict === 'object') {
      for (const [key, value] of Object.entries(userDict)) {
        if (key && value) result[key.toLowerCase()] = String(value);
      }
    }
  } catch {
    /* khoá cũ hỏng → bỏ qua, dùng từ mặc định */
  }
  return result;
}

/** Mục mặc định cũ đã bỏ vì gây sửa sai (vd "lưu ý" → "lưu Ý"): gỡ luôn khỏi dữ liệu đã lưu từ bản trước. */
const OBSOLETE_WRITE: Record<string, string> = { 'ý': 'Ý' };
function dropObsoleteWriteKeys(d: Dictionary): Dictionary {
  const out = { ...d };
  for (const [k, v] of Object.entries(OBSOLETE_WRITE)) if (out[k] === v) delete out[k];
  return out;
}

/**
 * Dựng từ điển đang dùng từ dữ liệu đã lưu, theo thứ tự ưu tiên:
 *  1. Dạng delta (hiện tại)                       → mặc định − removed + custom
 *  2. Dạng cũ: nguyên từ điển + "bia mộ"          → từ điển đã lưu + mặc định chưa bị xoá (đúng như app cũ vẫn làm)
 *  3. Cấu hình rất cũ                             → buildAncient
 */
function resolveDictionary(
  savedDelta: unknown,
  savedFull: unknown,
  savedDeletedKeys: unknown,
  defaults: Dictionary,
  buildAncient: () => Dictionary
): Dictionary {
  const delta = parseDelta(savedDelta);
  if (delta) return applyDelta(defaults, delta);
  if (isRecord(savedFull)) {
    return fillMissingDefaults(savedFull as Dictionary, toStringArray(savedDeletedKeys), defaults);
  }
  return buildAncient();
}

// ============================================================
// CHUYỂN ĐỔI / ĐỌC / GHI
// ============================================================

export interface MigrationResult {
  config: AppConfig;
  /** Ký hiệu bị bỏ vì không còn Loại VB cha (đã được sao lưu bởi loadConfig). */
  droppedSuffixes: SuffixItem[];
  /** Số ký hiệu được sửa lại tên Loại VB cho khớp (chỉ lệch khoảng trắng). */
  repairedSuffixCount: number;
}

/** Như migrateConfig nhưng trả thêm thông tin về ký hiệu bị bỏ / được sửa. `defaults` chỉ đổi khi test. */
export function migrateConfigDetailed(parsed: unknown, defaults: AppConfig = DEFAULT_CONFIG): MigrationResult {
  const saved: Record<string, unknown> = isRecord(parsed) ? parsed : {};
  const templates = mergeStringList(saved.templates, defaults.templates, toStringArray(saved.removedTemplates));

  const savedSuffixItems = parseSavedSuffixItems(saved.suffixItems);
  const mergedSuffixItems = mergeSuffixItems(savedSuffixItems, defaults.suffixItems, {
    suffixes: [
      ...parseSuffixRefs(saved.removedSuffixes),
      ...legacyRemovedSuffixRefs(saved.removedSuffixCodes, defaults.suffixItems),
    ],
    templates: toStringArray(saved.removedTemplates),
  });

  // Chỉ dọn khi danh sách loại VB đã lưu hợp lệ — nếu nó hỏng/mất thì không được xoá nhầm ký hiệu của người dùng.
  let suffixItems = mergedSuffixItems;
  let droppedSuffixes: SuffixItem[] = [];
  let repairedSuffixCount = 0;
  if (Array.isArray(saved.templates)) {
    const split = splitOrphanSuffixes(templates, mergedSuffixItems);
    suffixItems = split.kept;
    droppedSuffixes = split.dropped;
    repairedSuffixCount = split.repaired;
  }

  return {
    config: {
      templates,
      suffixItems,
      writeReplacements: dropObsoleteWriteKeys(resolveDictionary(
        saved.writeDelta,
        saved.writeReplacements,
        saved.deletedWriteKeys,
        defaults.writeReplacements,
        () => buildAncientWriteDictionary(saved, defaults.writeReplacements)
      )),
      speechReplacements: resolveDictionary(
        saved.speechDelta,
        saved.speechReplacements,
        saved.deletedSpeechKeys,
        defaults.speechReplacements,
        () => buildAncientSpeechDictionary(defaults.speechReplacements)
      ),
      saved_names: Array.isArray(saved.saved_names) ? (saved.saved_names as string[]) : [...defaults.saved_names],
      author_history: Array.isArray(saved.author_history) ? (saved.author_history as string[]) : [],
    },
    droppedSuffixes,
    repairedSuffixCount,
  };
}

/** Chuyển dữ liệu đã lưu (mọi phiên bản) thành AppConfig đang dùng. `defaults` chỉ đổi khi test. */
export function migrateConfig(parsed: unknown, defaults: AppConfig = DEFAULT_CONFIG): AppConfig {
  return migrateConfigDetailed(parsed, defaults).config;
}

/** Chuyển AppConfig đang dùng thành chuỗi để lưu: từ điển được rút gọn thành phần người dùng thay đổi. */
export function serializeConfig(config: AppConfig, defaults: AppConfig = DEFAULT_CONFIG): string {
  const { writeReplacements, speechReplacements, ...rest } = config;
  return JSON.stringify({
    ...rest,
    removedTemplates: findRemoved(defaults.templates, config.templates, (template) => template),
    removedSuffixes: findRemoved(defaults.suffixItems, config.suffixItems, suffixKey).map(({ code, templateRef }) => ({
      code,
      templateRef,
    })),
    writeDelta: computeDelta(writeReplacements, defaults.writeReplacements),
    speechDelta: computeDelta(speechReplacements, defaults.speechReplacements),
  });
}

/** Bản mặc định dùng cho người dùng mới. Sao chép để việc sửa config trong app không chạm vào hằng số DEFAULT_CONFIG. */
function createDefaultConfig(defaults: AppConfig = DEFAULT_CONFIG): AppConfig {
  return {
    ...defaults,
    templates: [...new Set(defaults.templates)],
    suffixItems: defaults.suffixItems.map((item) => ({ ...item })),
    writeReplacements: { ...defaults.writeReplacements },
    speechReplacements: { ...defaults.speechReplacements },
    saved_names: [...defaults.saved_names],
    author_history: [...defaults.author_history],
  };
}

const isDeltaFormat = (parsed: unknown): boolean =>
  isRecord(parsed) && parseDelta(parsed.writeDelta) !== null && parseDelta(parsed.speechDelta) !== null;

/** Chụp bản sao dữ liệu dạng cũ đúng 1 lần (không ghi đè nếu đã có). */
function backupLegacyConfig(raw: string): void {
  try {
    if (localStorage.getItem(STORAGE_KEY_CONFIG_BACKUP) === null) {
      localStorage.setItem(STORAGE_KEY_CONFIG_BACKUP, raw);
    }
  } catch (err) {
    console.error('[config] Không tạo được bản sao lưu cấu hình cũ:', err);
  }
}

/** Ghi nối các ký hiệu sắp bị dọn vào nhật ký sao lưu — PHẢI chạy trước khi app lưu cấu hình đã dọn. */
function backupDroppedSuffixes(dropped: SuffixItem[]): void {
  try {
    const previous: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY_ORPHAN_SUFFIX_BACKUP) || '[]');
    const entries = Array.isArray(previous) ? previous : [];
    entries.push({ at: new Date().toISOString(), items: dropped });
    localStorage.setItem(STORAGE_KEY_ORPHAN_SUFFIX_BACKUP, JSON.stringify(entries.slice(-MAX_ORPHAN_BACKUP_ENTRIES)));
  } catch (err) {
    console.error('[config] Không sao lưu được các ký hiệu bị dọn:', err);
  }
}

export function loadConfig(): AppConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CONFIG);
    if (!raw) return createDefaultConfig();
    const parsed: unknown = JSON.parse(raw);
    if (!isDeltaFormat(parsed)) backupLegacyConfig(raw);

    const { config, droppedSuffixes, repairedSuffixCount } = migrateConfigDetailed(parsed);
    if (droppedSuffixes.length > 0) {
      backupDroppedSuffixes(droppedSuffixes);
      console.warn(
        `[config] Đã bỏ ${droppedSuffixes.length} ký hiệu không còn loại văn bản cha (đã sao lưu ở khoá ${STORAGE_KEY_ORPHAN_SUFFIX_BACKUP}):`,
        droppedSuffixes.map((item) => `${item.templateRef} :: ${item.code}`)
      );
    }
    if (repairedSuffixCount > 0) {
      console.warn(`[config] Đã sửa tên loại văn bản (lệch khoảng trắng) cho ${repairedSuffixCount} ký hiệu.`);
    }
    return config;
  } catch (err) {
    console.error('[config] Không đọc được cấu hình đã lưu, dùng cấu hình mặc định:', err);
    return createDefaultConfig();
  }
}

export function saveConfig(config: AppConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY_CONFIG, serializeConfig(config));
  } catch (err) {
    console.error('[config] Không lưu được cấu hình/từ điển vào localStorage:', err);
  }
}
