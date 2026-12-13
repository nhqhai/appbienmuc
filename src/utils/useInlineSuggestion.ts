import { useCallback, useEffect, useRef, useState } from 'react';

import { capitalizeNearCaret, capitalizeQuotedPhrases } from './textFormatter';

const DEFAULT_DELAY_MS = 250;

export interface UseInlineSuggestionOptions {
  /** Giá trị hiện tại của ô (state ở component cha) */
  value: string;
  /** Cập nhật state ở component cha */
  onChange: (next: string) => void;
  /**
   * Trả về phần CẦN NỐI THÊM vào cuối `typed` (KHÔNG phải chuỗi đầy đủ),
   * hoặc undefined/'' nếu không có gợi ý phù hợp.
   */
  findSuggestionSuffix: (typed: string) => string | undefined;
  enabled?: boolean;
  delayMs?: number;
  /** Gọi khi người dùng CHỐT nhận gợi ý (Tab) — dùng để "học" thêm vào lịch sử nếu cần. */
  onAccept?: (finalValue: string) => void;
  /**
   * ✅ TUỲ CHỌN — chỉ áp dụng khi người dùng CHỐT gợi ý (Tab / click).
   * Nhận vào chuỗi hiện tại trong ô (đã gồm phần gợi ý nối thêm) và trả về
   * chuỗi cuối cùng sẽ được ghi vào state.
   *
   * Mặc định (không truyền) = giữ nguyên `finalValue` (hành vi cũ — không đổi gì).
   *
   * Dùng cho SuffixManagerModal: chuẩn hoá hoa/thường của ký hiệu về đúng dạng
   * đã lưu trong danh mục (VD gõ `s` + Tab → `SLĐTBXH` thay vì `sLĐTBXH`).
   */
  acceptTransform?: (finalValue: string) => string;
}

/**
 * Gợi ý kiểu "viết thêm" (inline/ghost) cho <input>/<textarea>:
 *  - KHÔNG hiện dropdown — phần gợi ý được nối thẳng vào giá trị đang gõ rồi
 *    BÔI ĐEN (selection) để người dùng thấy đó là phần gợi ý, gõ tiếp là ghi đè.
 *  - Tab: chấp nhận gợi ý (đưa con trỏ về cuối).
 *  - Esc / Backspace / Delete: bỏ gợi ý, giữ nguyên phần đã gõ.
 *  - Chỉ tính gợi ý khi người dùng THỰC SỰ gõ thêm ký tự (không tính khi xoá).
 */
export function useInlineSuggestion<T extends HTMLInputElement | HTMLTextAreaElement>({
  value,
  onChange,
  findSuggestionSuffix,
  enabled = true,
  delayMs = DEFAULT_DELAY_MS,
  onAccept,
  acceptTransform,
}: UseInlineSuggestionOptions) {
  const ref = useRef<T>(null);
  const [suggestionLen, setSuggestionLen] = useState(0);

  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  // ✅ Giữ tham chiếu mới nhất của acceptTransform — tránh việc hàm bị đổi
  // identity mỗi render làm hook phải re-register handler vô ích.
  const acceptTransformRef = useRef(acceptTransform);
  useEffect(() => {
    acceptTransformRef.current = acceptTransform;
  }, [acceptTransform]);

  const suppressRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // Bôi đen phần gợi ý mới nối thêm
  useEffect(() => {
    if (suggestionLen <= 0) return;
    const el = ref.current;
    if (!el) return;
    const typedLen = value.length - suggestionLen;
    el.setSelectionRange(typedLen, value.length, 'backward');
  }, [value, suggestionLen]);

  const compute = useCallback(
    (typedValue: string) => {
      if (!enabled || suppressRef.current) {
        setSuggestionLen(0);
        return;
      }
      if (!typedValue.trim()) {
        setSuggestionLen(0);
        return;
      }
      // ✅ FIX CON TRỎ NHẢY XUỐNG CUỐI: chỉ gợi ý khi đang gõ ở CUỐI ô (con trỏ ở cuối, không bôi đen).
      // Nếu người dùng bấm vào giữa chữ, xoá rồi gõ lại thì trước đây đuôi gợi ý vẫn bị NỐI VÀO CUỐI chuỗi
      // sau 250ms → React ghi đè giá trị ô và kéo con trỏ nhảy xuống cuối hàng.
      const el = ref.current;
      if (
        !el ||
        document.activeElement !== el ||
        el.value !== typedValue ||
        el.selectionStart !== el.value.length ||
        el.selectionEnd !== el.value.length
      ) {
        setSuggestionLen(0);
        return;
      }
      const suffix = findSuggestionSuffix(typedValue);
      // Giá trị đã đổi trong lúc chờ debounce → bỏ qua kết quả cũ
      if (valueRef.current !== typedValue) return;
      if (suffix) {
        onChange(typedValue + suffix);
        setSuggestionLen(suffix.length);
      } else {
        setSuggestionLen(0);
      }
    },
    [enabled, findSuggestionSuffix, onChange],
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<T>) => {
      let val = e.target.value;
      setSuggestionLen(0);

      // ✅ Vừa gõ dấu " (hoặc ”) đóng cụm → viết hoa chữ đầu cụm NGAY. Chỉ đổi hoa/thường nên độ dài
      // không đổi; chụp và khôi phục con trỏ để không bị nhảy.
      const typed = (e.nativeEvent as InputEvent).data;
      const caret = e.target.selectionStart ?? val.length;
      if ((typed === '"' || typed === '”') && !(e.nativeEvent as InputEvent).isComposing) {
        const fixed = capitalizeQuotedPhrases(val, caret - 1);
        if (fixed !== val) {
          val = fixed;
          const el = e.target;
          const fixedVal = fixed;
          requestAnimationFrame(() => {
            if (el.value !== fixedVal) return;
            try { el.setSelectionRange(caret, caret); } catch { /* bỏ qua */ }
          });
        }
      } else if (typed && /^[\s,;.:!?)\]]$/.test(typed) && !(e.nativeEvent as InputEvent).isComposing) {
        // Gõ dấu cách / dấu câu sau chữ đầu cụm " " (còn đang mở) hoặc sau ":" → viết hoa chữ đó ngay, không đợi Enter.
        const fixed = capitalizeNearCaret(val, caret);
        if (fixed !== val) {
          val = fixed;
          const el = e.target;
          const fixedVal = fixed;
          requestAnimationFrame(() => {
            if (el.value !== fixedVal) return;
            try { el.setSelectionRange(caret, caret); } catch { /* bỏ qua */ }
          });
        }
      }
      onChange(val);

      // ✅ Chỉ bật lại gợi ý khi người dùng GÕ THÊM ký tự (insert).
      // Xoá bớt thì giữ nguyên trạng thái ngưng.
      const inputType = (e.nativeEvent as InputEvent).inputType || '';
      const isInserting =
        inputType === 'insertText' ||
        inputType === 'insertCompositionText' ||
        inputType === 'insertFromPaste' ||
        inputType === '';
      if (isInserting) {
        suppressRef.current = false;
      } else {
        suppressRef.current = true;
        return;
      }

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => compute(val), delayMs);
    },
    [compute, delayMs, onChange],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<T>) => {
      if (e.key === 'Tab' && suggestionLen > 0) {
        e.preventDefault();
        setSuggestionLen(0);
        suppressRef.current = true;
        const el = e.currentTarget;

        // ✅ Nếu có acceptTransform → chuẩn hoá giá trị cuối cùng trước khi lưu.
        // Không truyền acceptTransform → giữ nguyên `el.value` (hành vi cũ).
        const raw = el.value;
        const finalValue = acceptTransformRef.current ? acceptTransformRef.current(raw) : raw;
        if (finalValue !== raw) {
          onChange(finalValue);
        }

        const endPos = finalValue.length;
        requestAnimationFrame(() => el.setSelectionRange(endPos, endPos));
        onAccept?.(finalValue);
        return;
      }
      if (e.key === 'Escape' && suggestionLen > 0) {
        e.preventDefault();
        suppressRef.current = true;
        if (timerRef.current) clearTimeout(timerRef.current);
        const typed = value.slice(0, value.length - suggestionLen);
        onChange(typed);
        setSuggestionLen(0);
        const el = e.currentTarget;
        requestAnimationFrame(() => el.setSelectionRange(typed.length, typed.length));
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        suppressRef.current = true;
        if (timerRef.current) clearTimeout(timerRef.current);
        setSuggestionLen(0);
        return;
      }
    },
    [onAccept, onChange, suggestionLen, value],
  );

  const handleBlur = useCallback(() => {
    setSuggestionLen(0);
    suppressRef.current = false;
  }, []);

  /** Huỷ gợi ý đang chờ/đang hiển thị (dùng khi Hoàn tác Ctrl+Z). */
  const cancel = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    suppressRef.current = true;
    setSuggestionLen(0);
  }, []);

  return { ref, suggestionLen, handleChange, handleKeyDown, handleBlur, cancel };
}