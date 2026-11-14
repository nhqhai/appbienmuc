/**
 * Export/Import từ điển — bundle mới chỉ gồm 2 dict chính:
 * - writeReplacements  : Từ điển VIẾT (áp khi gõ tay + Space)
 * - speechReplacements : Từ điển NÓI (áp khi dùng giọng nói)
 * + Lịch sử tác giả + Gợi ý nội dung
 */
import { AppConfig, DictionaryBundle } from '../types';
import { DEFAULT_CONFIG } from './defaultConfig';
import { fillMissingDefaults } from './dictionaryDelta';

// ============================================================
// ĐỌC FILE JSON
// ============================================================
export async function readDictionaryFile(file: File): Promise<DictionaryBundle> {
  const text = await file.text();
  const parsed = JSON.parse(text);

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('File JSON không hợp lệ!');
  }
  if (!parsed.version) {
    throw new Error('File JSON thiếu thông tin phiên bản!');
  }

  return {
    version: parsed.version || '2.0',
    exportedAt: parsed.exportedAt || '',
    writeReplacements: parsed.writeReplacements || {},
    speechReplacements: parsed.speechReplacements || {},
    authorHistory: parsed.authorHistory || [],
    savedNames: parsed.savedNames || [],
    // File xuất ra có kèm key các từ mặc định đã xoá — GHI ĐÈ cần thông tin này để không kéo lại từ đã xoá.
    deletedWriteKeys: Array.isArray(parsed.deletedWriteKeys) ? parsed.deletedWriteKeys.map(String) : [],
    deletedSpeechKeys: Array.isArray(parsed.deletedSpeechKeys) ? parsed.deletedSpeechKeys.map(String) : [],
  };
}

// ============================================================
// MERGE — gộp bundle vào config hiện tại
// ============================================================
export function mergeBundleIntoConfig(
  currentConfig: AppConfig,
  bundle: DictionaryBundle
): Partial<AppConfig> {
  const mergedWrite = {
    ...(currentConfig.writeReplacements || {}),
    ...(bundle.writeReplacements || {}),
  };

  const mergedSpeech = {
    ...(currentConfig.speechReplacements || {}),
    ...(bundle.speechReplacements || {}),
  };

  const mergedAuthors = Array.from(
    new Set([...(currentConfig.author_history || []), ...(bundle.authorHistory || [])])
  );

  const mergedNames = Array.from(
    new Set([...(currentConfig.saved_names || []), ...(bundle.savedNames || [])])
  );

  // ✅ MERGE = cộng dồn, không xoá bất kỳ từ nào đang có ở máy hiện tại.
  return {
    writeReplacements: mergedWrite,
    speechReplacements: mergedSpeech,
    author_history: mergedAuthors,
    saved_names: mergedNames,
  };
}

// ============================================================
// OVERWRITE — ghi đè hoàn toàn
// ============================================================
/**
 * GHI ĐÈ = thay từ điển bằng nội dung file. File ghi sẵn các từ mặc định đã xoá (deleted*Keys) nên chỉ những từ
 * mặc định KHÔNG có trong file và KHÔNG nằm trong danh sách đó (vd từ mặc định mới thêm sau khi xuất file)
 * mới được bổ sung lại — giống kết quả sau khi khởi động lại app, nên trước/sau khi mở lại app không lệch nhau.
 */
export function overwriteBundleIntoConfig(
  bundle: DictionaryBundle,
  defaults: Pick<AppConfig, 'writeReplacements' | 'speechReplacements'> = DEFAULT_CONFIG
): Partial<AppConfig> {
  return {
    writeReplacements: fillMissingDefaults(
      bundle.writeReplacements || {},
      bundle.deletedWriteKeys || [],
      defaults.writeReplacements
    ),
    speechReplacements: fillMissingDefaults(
      bundle.speechReplacements || {},
      bundle.deletedSpeechKeys || [],
      defaults.speechReplacements
    ),
    author_history: [...(bundle.authorHistory || [])],
    saved_names: [...(bundle.savedNames || [])],
  };
}
