import { useCallback, useEffect, useRef } from 'react';

const DEFAULT_MAX_STEPS = 100;
/** Các lần gõ liên tiếp cách nhau dưới ngưỡng này được gộp thành 1 bước hoàn tác. */
const DEFAULT_GROUP_MS = 700;

export interface UseTextUndoOptions {
  /** Gọi ngay trước khi áp dụng Undo/Redo — dùng để huỷ gợi ý đang hiển thị. */
  onBeforeApply?: () => void;
  maxSteps?: number;
  groupMs?: number;
}

/**
 * Hoàn tác (Ctrl+Z) / làm lại (Ctrl+Y hoặc Ctrl+Shift+Z) cho ô văn bản có state.
 *
 * Undo mặc định của trình duyệt bị vỡ khi giá trị ô được set bằng code
 * (gợi ý tự nối, thay từ viết tắt, chèn giọng nói, sửa nhanh...), nên hook này
 * tự giữ lịch sử theo GIÁ TRỊ của state:
 *  - Gõ liên tiếp được gộp thành 1 bước; thay đổi lớn (dán, chèn, thay cụm) luôn
 *    tạo bước riêng.
 *  - Không đổi bất kỳ logic nhập liệu nào — chỉ quan sát `value`.
 *
 * Cách dùng: gọi `handleKeyDown(e)` đầu tiên trong onKeyDown của textarea;
 * nếu trả về true thì đã xử lý xong, bỏ qua phần còn lại.
 * Gọi `reset(newValue)` khi nạp/xoá nội dung ô từ bên ngoài (chọn dòng khác,
 * thêm văn bản xong) để không hoàn tác nhầm về nội dung cũ.
 */
export function useTextUndo(
  value: string,
  onChange: (next: string) => void,
  options: UseTextUndoOptions = {},
) {
  const { onBeforeApply, maxSteps = DEFAULT_MAX_STEPS, groupMs = DEFAULT_GROUP_MS } = options;

  const pastRef = useRef<string[]>([]);
  const futureRef = useRef<string[]>([]);
  const currentRef = useRef(value);
  const lastChangeAtRef = useRef(0);

  const onChangeRef = useRef(onChange);
  const onBeforeApplyRef = useRef(onBeforeApply);
  useEffect(() => {
    onChangeRef.current = onChange;
    onBeforeApplyRef.current = onBeforeApply;
  }, [onChange, onBeforeApply]);

  // Ghi nhận mọi thay đổi giá trị không phải do Undo/Redo gây ra.
  useEffect(() => {
    const prev = currentRef.current;
    if (value === prev) return;

    const now = Date.now();
    const isBigChange = Math.abs(value.length - prev.length) > 1;
    const isNewGroup = pastRef.current.length === 0 || now - lastChangeAtRef.current > groupMs;

    if (isBigChange || isNewGroup) {
      pastRef.current.push(prev);
      if (pastRef.current.length > maxSteps) pastRef.current.shift();
    }
    lastChangeAtRef.current = now;
    currentRef.current = value;
    futureRef.current = [];
  }, [value, groupMs, maxSteps]);

  const reset = useCallback((nextValue: string) => {
    pastRef.current = [];
    futureRef.current = [];
    currentRef.current = nextValue;
    lastChangeAtRef.current = 0;
  }, []);

  const apply = useCallback((el: HTMLTextAreaElement | HTMLInputElement, target: string) => {
    onBeforeApplyRef.current?.();
    currentRef.current = target;
    lastChangeAtRef.current = 0;
    onChangeRef.current(target);
    requestAnimationFrame(() => {
      try {
        el.setSelectionRange(target.length, target.length);
      } catch {
        /* phần tử đã bị gỡ khỏi DOM — bỏ qua */
      }
    });
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>): boolean => {
      if (e.nativeEvent.isComposing) return false;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;

      const key = e.key.toLowerCase();
      const isUndo = key === 'z' && !e.shiftKey;
      const isRedo = key === 'y' || (key === 'z' && e.shiftKey);
      if (!isUndo && !isRedo) return false;

      e.preventDefault();
      e.stopPropagation();

      if (isUndo) {
        const target = pastRef.current.pop();
        if (target === undefined) return true;
        futureRef.current.push(currentRef.current);
        apply(e.currentTarget, target);
      } else {
        const target = futureRef.current.pop();
        if (target === undefined) return true;
        pastRef.current.push(currentRef.current);
        apply(e.currentTarget, target);
      }
      return true;
    },
    [apply],
  );

  return { handleKeyDown, reset };
}
