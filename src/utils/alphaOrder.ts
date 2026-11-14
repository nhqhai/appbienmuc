/**
 * Xếp A → Z (tiếng Việt) cho Loại VB / Ký hiệu VB — dùng cho user thường (hiển thị + khi lưu).
 *
 * Lưu ý: KHÔNG dùng sensitivity:'base' — nó coi Ba/Bà/Bá là bằng nhau nên thứ tự bị lung tung.
 */
import { SuffixItem } from '../types';

const cmp = (a: string, b: string): number => a.localeCompare(b, 'vi');

export const sortTemplatesAlpha = (arr: string[]): string[] => [...arr].sort(cmp);

/** Sort ổn định theo code; nhóm theo Loại VB vẫn đúng vì UI luôn lọc theo templateRef. */
export const sortSuffixesAlpha = (arr: SuffixItem[]): SuffixItem[] =>
  [...arr].sort((a, b) => cmp(a.code, b.code));
