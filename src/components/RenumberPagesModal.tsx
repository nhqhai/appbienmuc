import React, { useMemo, useState } from 'react';
import { X, ListOrdered } from 'lucide-react';
import { DocumentItem } from '../types';
import { renumberPages, RenumberOptions } from '../utils/renumberPages';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  items: DocumentItem[];
  /** STT (1-based) nhỏ nhất / lớn nhất của các dòng đang tick chọn (nếu có) */
  selectedRange?: { from: number; to: number } | null;
  onApply: (opt: RenumberOptions) => void;
}

export const RenumberPagesModal: React.FC<Props> = ({ isOpen, onClose, items, selectedRange, onApply }) => {
  const total = items.length;
  const [scope, setScope] = useState<'all' | 'range'>(selectedRange ? 'range' : 'all');
  const [from, setFrom] = useState(String(selectedRange?.from ?? 1));
  const [to, setTo] = useState(String(selectedRange?.to ?? total));
  const [startMode, setStartMode] = useState<'keep' | 'custom'>('keep');
  const [startPage, setStartPage] = useState('1');
  const [sortByNum, setSortByNum] = useState(false);
  const [keepGaps, setKeepGaps] = useState<boolean>(() => { try { return localStorage.getItem('smart_mucluc_renumber_keepgaps') !== '0'; } catch { return true; } });

  const opt: RenumberOptions | null = useMemo(() => {
    const f = scope === 'all' ? 1 : parseInt(from, 10);
    const t = scope === 'all' ? total : parseInt(to, 10);
    if (!f || !t || f > t || f < 1 || t > total) return null;
    let sp: number | null = null;
    if (startMode === 'custom') {
      sp = parseInt(startPage, 10);
      if (!sp || sp < 1) return null;
    }
    return { fromStt: f, toStt: t, startPage: sp, sortByNum, keepGaps };
  }, [scope, from, to, startMode, startPage, sortByNum, keepGaps, total]);

  const preview = useMemo(() => (opt ? renumberPages(items, opt) : null), [opt, items]);

  if (!isOpen) return null;

  const warn =
    preview && preview.lastPage !== null && preview.nextRowStart !== null && preview.nextRowStart !== preview.lastPage + 1
      ? preview.nextRowStart <= preview.lastPage
        ? `Cảnh báo: sau khi đánh lại, tờ cuối của phạm vi là ${preview.lastPage} nhưng dòng kế tiếp đang bắt đầu ở tờ ${preview.nextRowStart} → sẽ bị TRÙNG. Hãy chọn phạm vi "đến hết" để đôn tiếp các dòng sau.`
        : `Lưu ý: dòng kế tiếp phạm vi đang bắt đầu ở tờ ${preview.nextRowStart}, còn tờ cuối của phạm vi là ${preview.lastPage} → sẽ bị HỞ số tờ.`
      : '';

  const radio = 'flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer';
  return (
    <div className="fixed inset-0 z-50 bg-chrome-900/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden border-2 border-indigo-300/60">
        <div className="p-4 bg-indigo-700 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <ListOrdered className="w-5 h-5" />
            <div>
              <div className="font-bold">Đánh lại số tờ</div>
              <div className="text-[11px] text-indigo-100">Mỗi dòng giữ nguyên số tờ của nó, chỉ đánh liên tục lại từ đầu</div>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15" title="Đóng"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto text-sm">
          <div>
            <div className="text-xs font-bold text-slate-600 mb-1.5">Phạm vi</div>
            <label className={radio}><input type="radio" checked={scope === 'all'} onChange={() => setScope('all')} /> Toàn bộ danh sách ({total} dòng)</label>
            <label className={`${radio} mt-1`}><input type="radio" checked={scope === 'range'} onChange={() => setScope('range')} /> Từ STT
              <input value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, ''))} onFocus={() => setScope('range')} className="w-16 px-2 py-1 border border-slate-300 rounded text-center font-bold" />
              đến STT
              <input value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, ''))} onFocus={() => setScope('range')} className="w-16 px-2 py-1 border border-slate-300 rounded text-center font-bold" />
            </label>
            {selectedRange && <div className="text-[11px] text-indigo-700 mt-1">Đã điền sẵn theo các dòng đang chọn (STT {selectedRange.from}–{selectedRange.to}).</div>}
          </div>

          <div>
            <div className="text-xs font-bold text-slate-600 mb-1.5">Tờ bắt đầu</div>
            <label className={radio}><input type="radio" checked={startMode === 'keep'} onChange={() => setStartMode('keep')} /> Giữ tờ bắt đầu hiện tại của dòng đầu phạm vi</label>
            <label className={`${radio} mt-1`}><input type="radio" checked={startMode === 'custom'} onChange={() => setStartMode('custom')} /> Bắt đầu từ tờ số
              <input value={startPage} onChange={(e) => setStartPage(e.target.value.replace(/\D/g, ''))} onFocus={() => setStartMode('custom')} className="w-20 px-2 py-1 border border-slate-300 rounded text-center font-bold" />
            </label>
          </div>

          <label className={radio}>
            <input type="checkbox" checked={sortByNum} onChange={(e) => setSortByNum(e.target.checked)} />
            Xếp lại các dòng theo số văn bản (tăng dần) trước khi đánh số
          </label>

          <label className={radio} title="Chỗ nào đang nhảy cóc tờ (khuyết) hoặc chồng tờ (trùng) thì vẫn giữ đúng như vậy sau khi đánh lại">
            <input type="checkbox" checked={keepGaps} onChange={(e) => { setKeepGaps(e.target.checked); try { localStorage.setItem('smart_mucluc_renumber_keepgaps', e.target.checked ? '1' : '0'); } catch { /* ignore */ } }} />
            Giữ nguyên chỗ khuyết / trùng tờ đang có (không làm liền mạch)
          </label>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[13px] text-slate-700">
            {!opt || !preview ? (
              <span className="text-rose-600">Phạm vi hoặc tờ bắt đầu chưa hợp lệ.</span>
            ) : preview.changedIds.length === 0 ? (
              <span>Không có dòng nào thay đổi (số tờ đã liên tục sẵn).</span>
            ) : (
              <span>
                Sẽ thay đổi <b>{preview.changedIds.length}</b> dòng{preview.reordered ? ' (có đổi thứ tự dòng)' : ''}. Tờ đầu → <b>{preview.firstPage}</b>, tờ cuối → <b>{preview.lastPage}</b>. Dòng không có tờ số được bỏ qua.{keepGaps && preview.gapsKept > 0 ? ` Đã giữ nguyên ${preview.gapsKept} chỗ khuyết/trùng.` : ''}
              </span>
            )}
            {warn && <div className="mt-2 text-amber-700 font-semibold">{warn}</div>}
          </div>
        </div>

        <div className="p-3 border-t border-slate-200 flex justify-end gap-2 bg-slate-50 shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-100">Hủy</button>
          <button
            disabled={!opt || !preview || preview.changedIds.length === 0}
            onClick={() => opt && onApply(opt)}
            className="px-4 py-2 text-sm font-bold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Đánh lại số tờ
          </button>
        </div>
      </div>
    </div>
  );
};
