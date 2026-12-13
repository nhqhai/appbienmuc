/**
 * Kho cụm từ ghép tiếng Việt dựng sẵn (từ ghép thông dụng + chuyên ngành văn bản hành chính, lưu trữ, lao động - xã hội).
 * Được nạp vào mô hình ngữ cảnh làm "vốn có sẵn": bộ chính tả biết cặp chữ nào đi với nhau ngay cả khi bạn chưa nhập dòng nào,
 * và dùng để khôi phục dấu cho chữ gõ không dấu. Dữ liệu của bạn vẫn được tính nhiều hơn khi có xung đột.
 */
import raw from '../data/vi-phrases.txt?raw';

/** Mỗi cụm được tính như đã gặp ngần này lần (đủ để tin, nhưng vẫn thấp hơn dữ liệu thật của bạn khi nhập nhiều). */
export const SEED_WEIGHT = 3;

const lines = raw
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'));

/** Các cụm đã lặp SEED_WEIGHT lần để đưa thẳng vào kho câu của bộ học. */
export const SEED_TEXTS: string[] = (() => {
  const out: string[] = [];
  for (let k = 0; k < SEED_WEIGHT; k++) out.push(...lines);
  return out;
})();

export const SEED_PHRASE_COUNT = lines.length;
