import React, { useState } from 'react';
import { Trash2, FolderPlus, Pencil } from 'lucide-react';
import { AppConfig } from '../types';
import { SuffixLearner } from '../utils/suffixLearner';
import { LearnerProfile } from '../utils/suffixLearnerStorage';

/**
 * Các khối giao diện của cửa sổ "Học ký hiệu" dùng chung:
 * chọn bộ học theo cơ sở, chọn Loại VB + bật gợi ý, xoá dữ liệu học.
 * Gồm (học từ Excel, kiểm tra độ chính xác, sao lưu...).
 */

export const LEARNER_INPUT_CLS = 'px-2 py-1 text-xs border border-slate-300 rounded-md bg-white';
export const LEARNER_BTN_CLS = 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors disabled:opacity-50';
const OUTLINE_BTN = `${LEARNER_BTN_CLS} bg-white border border-slate-300 text-slate-700 hover:bg-slate-100`;
const GHOST_BTN = `${LEARNER_BTN_CLS} bg-slate-100 text-slate-700`;
const DANGER_BTN = `${LEARNER_BTN_CLS} bg-red-600 text-white hover:bg-red-700`;
const DANGER_GHOST_BTN = `${LEARNER_BTN_CLS} text-red-600 hover:bg-red-50`;

export interface LearnerProfileActions {
  profiles: LearnerProfile[];
  activeId: string;
  onSwitch: (id: string) => void;
  onCreate: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
}

export type ToastFn = (type: 'success' | 'error' | 'warning' | 'info', message: string, title?: string, durationMs?: number) => void;

/** Props chung của cửa sổ học ký hiệu . */
export interface LearnerModalBaseProps {
  isOpen: boolean;
  onClose: () => void;
  learner: SuffixLearner;
  /** Quản lý các bộ học theo cơ sở (mỗi cơ sở có thể dùng ký hiệu khác nhau). */
  profileActions: LearnerProfileActions;
  /** Gọi sau MỖI thay đổi dữ liệu học để app lưu lại và làm mới giao diện. */
  onChanged: () => void;
  config: AppConfig;
  /** Loại VB chọn sẵn khi mở (thường là Loại VB đang nhập). */
  defaultTemplate: string;
  onShowToast?: ToastFn;
}

interface ProfileSectionProps {
  profileActions: LearnerProfileActions;
  /** Gọi khi đổi / tạo bộ học: cha xoá kết quả đang hiển thị của bộ cũ. */
  onProfileChanged?: () => void;
  /** Lớp màu của nút chính (Tạo, Lưu). */
  primaryCls: string;
}

export const LearnerProfileSection: React.FC<ProfileSectionProps> = ({ profileActions, onProfileChanged, primaryCls }) => {
  const [newName, setNewName] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const { profiles, activeId } = profileActions;

  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="font-semibold text-xs">Bộ học (theo cơ sở):</label>
        <select
          value={activeId}
          onChange={(e) => {
            profileActions.onSwitch(e.target.value);
            setConfirmRemove(false);
            onProfileChanged?.();
          }}
          className={LEARNER_INPUT_CLS}
        >
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        {newName === null ? (
          <button onClick={() => setNewName('')} className={OUTLINE_BTN}>
            <FolderPlus className="w-3.5 h-3.5" /> Tạo bộ học mới
          </button>
        ) : (
          <>
            <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Tên cơ sở / đơn vị" className={`${LEARNER_INPUT_CLS} w-48`} />
            <button
              onClick={() => {
                profileActions.onCreate(newName);
                setNewName(null);
                onProfileChanged?.();
              }}
              className={`${LEARNER_BTN_CLS} ${primaryCls}`}
            >
              Tạo
            </button>
            <button onClick={() => setNewName(null)} className={GHOST_BTN}>Huỷ</button>
          </>
        )}
        {renaming === null ? (
          <button onClick={() => setRenaming(profiles.find((p) => p.id === activeId)?.name ?? '')} className={OUTLINE_BTN}>
            <Pencil className="w-3.5 h-3.5" /> Đổi tên
          </button>
        ) : (
          <>
            <input autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value)} className={`${LEARNER_INPUT_CLS} w-48`} />
            <button onClick={() => { profileActions.onRename(activeId, renaming); setRenaming(null); }} className={`${LEARNER_BTN_CLS} ${primaryCls}`}>Lưu</button>
            <button onClick={() => setRenaming(null)} className={GHOST_BTN}>Huỷ</button>
          </>
        )}
        {profiles.length > 1 &&
          (confirmRemove ? (
            <>
              <span className="text-xs text-red-600 font-semibold">Xoá bộ học này và toàn bộ dữ liệu của nó?</span>
              <button onClick={() => { profileActions.onRemove(activeId); setConfirmRemove(false); }} className={DANGER_BTN}>Xoá</button>
              <button onClick={() => setConfirmRemove(false)} className={GHOST_BTN}>Huỷ</button>
            </>
          ) : (
            <button onClick={() => setConfirmRemove(true)} className={DANGER_GHOST_BTN}><Trash2 className="w-3.5 h-3.5" /> Xoá bộ này</button>
          ))}
      </div>
    </section>
  );
};

interface TemplateSectionProps {
  templates: string[];
  template: string;
  onTemplateChange: (template: string) => void;
  sampleCount: number;
  codeCount: number;
}

export const LearnerTemplateSection: React.FC<TemplateSectionProps> = ({
  templates,
  template,
  onTemplateChange,
  sampleCount,
  codeCount,
}) => (
  <section className="flex flex-wrap items-center gap-3">
    <label className="font-semibold">Loại văn bản:</label>
    <select value={template} onChange={(e) => onTemplateChange(e.target.value)} className={LEARNER_INPUT_CLS}>
      {templates.map((t) => (
        <option key={t} value={t}>{t}</option>
      ))}
    </select>
    <span
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-1"
      title="Mỗi văn bản bạn nhập đều được học tự động, không cần bật thủ công"
    >
      <input type="checkbox" checked readOnly disabled className="accent-emerald-600" />
      Tự động học &amp; gợi ý ký hiệu (luôn bật)
    </span>
    <span className="text-xs text-slate-500">Đã học: <b>{sampleCount}</b> văn bản · <b>{codeCount}</b> ký hiệu</span>
  </section>
);

interface ResetButtonProps {
  template: string;
  disabled: boolean;
  onReset: () => void;
}

export const LearnerResetButton: React.FC<ResetButtonProps> = ({ template, disabled, onReset }) => {
  const [confirming, setConfirming] = useState(false);
  return confirming ? (
    <>
      <span className="text-xs text-red-600 font-semibold">Xoá hết dữ liệu đã học của "{template}"?</span>
      <button onClick={() => { onReset(); setConfirming(false); }} className={DANGER_BTN}>Xoá</button>
      <button onClick={() => setConfirming(false)} className={GHOST_BTN}>Huỷ</button>
    </>
  ) : (
    <button onClick={() => setConfirming(true)} disabled={disabled} className={DANGER_GHOST_BTN}>
      <Trash2 className="w-3.5 h-3.5" /> Xoá dữ liệu học
    </button>
  );
};
