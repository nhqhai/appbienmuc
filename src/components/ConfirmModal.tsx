import React from 'react';
import { AlertCircle, AlertTriangle, HelpCircle, Info } from 'lucide-react';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'primary' | 'info';
  onConfirm: () => void;
  onCancel?: () => void;
  /** Các nút lựa chọn thêm (hiện giữa nút Hủy và nút chính). Bấm xong tự đóng hộp thoại. */
  extraActions?: { text: string; onClick: () => void }[];
}

interface ConfirmModalProps {
  isOpen: boolean;
  options: ConfirmDialogOptions | null;
  onClose: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  options,
  onClose,
}) => {
  if (!isOpen || !options) return null;

  const {
    title,
    message,
    confirmText = 'Đồng ý',
    cancelText = 'Hủy bỏ',
    variant = 'primary',
    onConfirm,
    onCancel,
    extraActions,
  } = options;

  const handleConfirm = () => {
    onConfirm();
    onClose();
  };

  const handleCancel = () => {
    if (onCancel) onCancel();
    onClose();
  };

  const getVariantStyles = () => {
    switch (variant) {
      case 'danger':
        return {
          icon: <AlertCircle className="w-6 h-6 text-rose-600" />,
          iconBg: 'bg-rose-100',
          btnBg: 'bg-rose-600 hover:bg-rose-500 text-white',
        };
      case 'warning':
        return {
          icon: <AlertTriangle className="w-6 h-6 text-amber-600" />,
          iconBg: 'bg-amber-100',
          btnBg: 'bg-amber-600 hover:bg-amber-500 text-white',
        };
      case 'info':
        return {
          icon: <Info className="w-6 h-6 text-sky-600" />,
          iconBg: 'bg-sky-100',
          btnBg: 'bg-sky-600 hover:bg-sky-500 text-white',
        };
      case 'primary':
      default:
        return {
          icon: <HelpCircle className="w-6 h-6 text-blue-600" />,
          iconBg: 'bg-blue-100',
          btnBg: 'bg-blue-600 hover:bg-blue-500 text-white',
        };
    }
  };

  const styles = getVariantStyles();

  return (
    <div className="fixed inset-0 z-50 bg-chrome-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
        <div className="p-5 flex items-start gap-3.5">
          <div
            className={`w-11 h-11 rounded-xl shrink-0 flex items-center justify-center ${styles.iconBg}`}
          >
            {styles.icon}
          </div>
          <div className="flex-1">
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed whitespace-pre-line">
              {message}
            </p>
          </div>
        </div>

        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-2.5">
          <button
            onClick={handleCancel}
            className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
          >
            {cancelText}
          </button>
          {extraActions?.map((a, i) => (
            <button
              key={i}
              onClick={() => { a.onClick(); onClose(); }}
              className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold rounded-lg border border-slate-300 transition-colors"
            >
              {a.text}
            </button>
          ))}
          <button
            onClick={handleConfirm}
            className={`px-5 py-2 text-xs font-bold rounded-lg shadow-sm transition-colors ${styles.btnBg}`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};
