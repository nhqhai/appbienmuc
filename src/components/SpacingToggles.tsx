import React from 'react';
import { DictSpacing } from '../utils/dictSpacing';

interface SpacingTogglesProps {
  value: DictSpacing;
  onChange: (next: DictSpacing) => void;
  disabled?: boolean;
  /** Dùng trong popover nổi: giữ focus ở ô đang gõ khi bấm. */
  keepFocus?: boolean;
}

/**
 * Hai nút bật/tắt ĐỘC LẬP: bỏ khoảng cách ĐẦU và/hoặc CUỐI của cụm thay thế (bật một bên hoặc cả hai).
 * Mặc định cả hai tắt = giữ nguyên khoảng cách như cũ.
 */
export const SpacingToggles: React.FC<SpacingTogglesProps> = ({ value, onChange, disabled = false, keepFocus = false }) => {
  const cls = (on: boolean) =>
    `px-1.5 py-0.5 text-[10px] font-bold rounded border transition-colors whitespace-nowrap ${
      disabled
        ? 'bg-slate-100 text-slate-300 border-slate-200 cursor-not-allowed'
        : on
          ? 'bg-indigo-600 text-white border-indigo-600'
          : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
    }`;
  const mouseDown = keepFocus ? (e: React.MouseEvent) => e.preventDefault() : undefined;
  return (
    <div className="inline-flex items-center gap-1" role="group" aria-label="Khoảng cách hai bên cụm thay thế">
      <button
        type="button"
        disabled={disabled}
        aria-pressed={value.tightLeft}
        onMouseDown={mouseDown}
        onClick={() => onChange({ ...value, tightLeft: !value.tightLeft })}
        title="Bật: bỏ khoảng cách ở ĐẦU"
        className={cls(value.tightLeft)}
      >
        ⇤ Bỏ cách đầu
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={value.tightRight}
        onMouseDown={mouseDown}
        onClick={() => onChange({ ...value, tightRight: !value.tightRight })}
        title="Bật: bỏ khoảng cách ở CUỐI"
        className={cls(value.tightRight)}
      >
        Bỏ cách cuối ⇥
      </button>
    </div>
  );
};

/** Nhãn nhỏ trong danh sách: mục nào đang bỏ khoảng cách đầu/cuối. */
export const SpacingBadges: React.FC<{ tightLeft: boolean; tightRight: boolean }> = ({ tightLeft, tightRight }) => {
  if (!tightLeft && !tightRight) return null;
  const label = tightLeft && tightRight ? 'dính 2 bên' : tightLeft ? 'dính đầu' : 'dính cuối';
  const title =
    tightLeft && tightRight
      ? 'Bỏ khoảng cách cả đầu lẫn cuối'
      : tightLeft
        ? 'Bỏ khoảng cách ở đầu (sát chữ đứng trước)'
        : 'Bỏ khoảng cách ở cuối (sát chữ đứng sau)';
  return (
    <span
      title={title}
      className="shrink-0 px-1 py-0.5 text-[9px] font-bold rounded border border-indigo-200 bg-indigo-50 text-indigo-700"
    >
      {tightLeft && '⇤'}
      {label}
      {tightRight && '⇥'}
    </span>
  );
};
