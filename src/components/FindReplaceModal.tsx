import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Replace, Search } from 'lucide-react';
import { DocumentItem } from '../types';

export interface ReplaceChange {
  id: string;
  field: FieldKey;
  value: string;
}

type FieldKey = 'name_part' | 'author' | 'note';

const FIELDS: { key: FieldKey; label: string }[] = [
  { key: 'name_part', label: 'Trích yếu' },
  { key: 'author', label: 'Tác giả' },
  { key: 'note', label: 'Ghi chú' },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  items: DocumentItem[];
  onApply: (changes: ReplaceChange[]) => void;
  /** Chữ đang được bôi đen (nếu có) để điền sẵn vào ô Tìm. */
  initialFind?: string;
}

interface Span { start: number; end: number }

/** Bỏ dấu từng ký tự mà không làm đổi độ dài chuỗi (để vị trí khớp trên chuỗi đã bỏ dấu dùng được cho chuỗi gốc). */
function stripMarks(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFC')) {
    if (ch === 'đ') out += 'd';
    else if (ch === 'Đ') out += 'D';
    else out += ch.normalize('NFD')[0];
  }
  return out;
}

const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

function findSpans(
  text: string,
  find: string,
  o: { matchCase: boolean; wholeWord: boolean; ignoreMarks: boolean; regex: boolean }
): { spans: Span[]; error?: string } {
  if (!find) return { spans: [] };
  const src = text.normalize('NFC');
  const spans: Span[] = [];
  if (o.regex) {
    let re: RegExp;
    try {
      re = new RegExp(find, `gu${o.matchCase ? '' : 'i'}`);
    } catch (e) {
      return { spans: [], error: 'Biểu thức chính quy không hợp lệ' };
    }
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      const start = m.index;
      const end = start + m[0].length;
      if (o.wholeWord && (isWordChar(src[start - 1]) || isWordChar(src[end]))) continue;
      spans.push({ start, end });
    }
    return { spans };
  }
  let hay = src;
  let needle = find.normalize('NFC');
  if (o.ignoreMarks) { hay = stripMarks(hay); needle = stripMarks(needle); }
  if (!o.matchCase) { hay = hay.toLowerCase(); needle = needle.toLowerCase(); }
  if (hay.length !== src.length) return { spans: [] }; // đề phòng ký tự đặc biệt đổi độ dài khi hạ chữ thường
  let from = 0;
  while (from <= hay.length - needle.length) {
    const i = hay.indexOf(needle, from);
    if (i < 0) break;
    const end = i + needle.length;
    if (!(o.wholeWord && (isWordChar(src[i - 1]) || isWordChar(src[end])))) spans.push({ start: i, end });
    from = end;
  }
  return { spans };
}

function applySpans(text: string, spans: Span[], replacement: string, regexFind: RegExp | null): string {
  const src = text.normalize('NFC');
  let out = src;
  [...spans].sort((a, b) => b.start - a.start).forEach((sp) => {
    let rep = replacement;
    if (regexFind) {
      const piece = src.slice(sp.start, sp.end);
      const one = new RegExp(regexFind.source, regexFind.flags.replace('g', ''));
      rep = piece.replace(one, replacement);
    }
    out = out.slice(0, sp.start) + rep + out.slice(sp.end);
  });
  return out;
}

export const FindReplaceModal: React.FC<Props> = ({ isOpen, onClose, items, onApply, initialFind }) => {
  const [find, setFind] = useState('');
  const [rep, setRep] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [ignoreMarks, setIgnoreMarks] = useState(false);
  const [regex, setRegex] = useState(false);
  const [fields, setFields] = useState<Record<FieldKey, boolean>>({ name_part: true, author: false, note: false });
  const [off, setOff] = useState<Set<string>>(new Set());
  const findRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialFind) setFind(initialFind);
    setOff(new Set());
    setTimeout(() => { findRef.current?.focus(); findRef.current?.select(); }, 30);
  }, [isOpen, initialFind]);

  useEffect(() => { setOff(new Set()); }, [find, matchCase, wholeWord, ignoreMarks, regex, fields]);

  const result = useMemo(() => {
    if (!isOpen || !find) return { rows: [] as { key: string; id: string; stt: number; field: FieldKey; text: string; spans: Span[] }[], error: undefined as string | undefined };
    let error: string | undefined;
    const rows: { key: string; id: string; stt: number; field: FieldKey; text: string; spans: Span[] }[] = [];
    for (const it of items) {
      for (const f of FIELDS) {
        if (!fields[f.key]) continue;
        const text = ((it as unknown as Record<string, unknown>)[f.key] as string | undefined) ?? '';
        if (!text) continue;
        const r = findSpans(text, find, { matchCase, wholeWord, ignoreMarks, regex });
        if (r.error) error = r.error;
        if (r.spans.length) rows.push({ key: `${it.id}|${f.key}`, id: it.id, stt: it.stt, field: f.key, text: text.normalize('NFC'), spans: r.spans });
      }
    }
    return { rows, error };
  }, [isOpen, items, find, matchCase, wholeWord, ignoreMarks, regex, fields]);

  const regexFind = useMemo(() => {
    if (!regex || !find) return null;
    try { return new RegExp(find, `gu${matchCase ? '' : 'i'}`); } catch { return null; }
  }, [regex, find, matchCase]);

  const chosen = result.rows.filter((r) => !off.has(r.key));
  const total = chosen.reduce((s, r) => s + r.spans.length, 0);

  const buildChanges = (rows: typeof result.rows): ReplaceChange[] =>
    rows.map((r) => ({ id: r.id, field: r.field, value: applySpans(r.text, r.spans, rep, regexFind) })).filter((c) => {
      const row = result.rows.find((x) => x.id === c.id && x.field === c.field);
      return !row || c.value !== row.text;
    });

  const apply = (rows: typeof result.rows) => {
    const changes = buildChanges(rows);
    if (!changes.length) return;
    onApply(changes);
  };

  useEffect(() => {
    if (!isOpen) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const renderPreview = (r: (typeof result.rows)[number]) => {
    const parts: React.ReactNode[] = [];
    let pos = 0;
    r.spans.forEach((sp, i) => {
      if (sp.start > pos) parts.push(<span key={`t${i}`}>{r.text.slice(pos, sp.start)}</span>);
      const piece = r.text.slice(sp.start, sp.end);
      let after = rep;
      if (regexFind) { try { after = piece.replace(new RegExp(regexFind.source, regexFind.flags.replace('g', '')), rep); } catch { /* bỏ qua */ } }
      parts.push(<mark key={`m${i}`} className="bg-red-100 text-red-700 line-through rounded px-0.5">{piece}</mark>);
      parts.push(<mark key={`r${i}`} className="bg-emerald-100 text-emerald-800 rounded px-0.5 font-semibold">{after}</mark>);
      pos = sp.end;
    });
    if (pos < r.text.length) parts.push(<span key="tail">{r.text.slice(pos)}</span>);
    return parts;
  };

  const opt = (label: string, v: boolean, set: (b: boolean) => void, title?: string) => (
    <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none" title={title}>
      <input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} className="rounded border-slate-300" />
      {label}
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 bg-chrome-900/70 backdrop-blur-sm flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden border-2 border-amber-300/70">
        <div className="p-4 bg-amber-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/30 flex items-center justify-center"><Replace className="w-5 h-5" /></div>
            <div>
              <h3 className="font-bold text-base">Tìm &amp; Thay thế <span className="text-xs font-normal opacity-80">(Ctrl + H)</span></h3>
              <p className="text-xs text-amber-50/90">Tìm chữ trong các dòng đã nhập và thay hàng loạt — xem trước từng chỗ trước khi thay</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-4 space-y-3 border-b border-slate-200 bg-slate-50">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-600">
              Tìm
              <div className="relative mt-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  ref={findRef}
                  id="find-input"
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && total > 0) apply(chosen); }}
                  className="w-full pl-8 pr-2 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-300"
                  placeholder="Chữ cần tìm"
                />
              </div>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Thay bằng
              <input
                id="replace-input"
                value={rep}
                onChange={(e) => setRep(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && total > 0) apply(chosen); }}
                className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-300"
                placeholder="Để trống = xoá chữ tìm được"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {opt('Phân biệt hoa/thường', matchCase, setMatchCase)}
            {opt('Khớp cả chữ', wholeWord, setWholeWord, 'Chỉ khớp khi là một chữ trọn vẹn, không nằm trong chữ khác')}
            {opt('Bỏ qua dấu tiếng Việt', ignoreMarks, setIgnoreMarks, 'Tìm "giao" cũng ra "giáo", "giảo"…')}
            {opt('Biểu thức chính quy', regex, setRegex, 'Dùng cho người biết regex; trong ô Thay bằng dùng $1, $2…')}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="text-xs font-semibold text-slate-600">Tìm trong:</span>
            {FIELDS.map((f) => (
              <React.Fragment key={f.key}>{opt(f.label, fields[f.key], (b) => setFields((p) => ({ ...p, [f.key]: b })))}</React.Fragment>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 min-h-[120px]">
          {result.error && <div className="text-sm text-red-600 p-2">{result.error}</div>}
          {!find && <div className="text-sm text-slate-400 p-4 text-center">Nhập chữ cần tìm ở trên.</div>}
          {find && !result.error && result.rows.length === 0 && <div className="text-sm text-slate-500 p-4 text-center">Không tìm thấy.</div>}
          {result.rows.map((r) => {
            const on = !off.has(r.key);
            return (
              <div key={r.key} className={`flex items-start gap-2 rounded-lg border p-2 text-sm ${on ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50 opacity-60'}`}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => setOff((p) => { const n = new Set(p); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n; })}
                  className="mt-1 rounded border-slate-300"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] text-slate-400 mb-0.5">Dòng {r.stt} · {FIELDS.find((f) => f.key === r.field)?.label} · {r.spans.length} chỗ</div>
                  <div className="text-slate-800 break-words">{renderPreview(r)}</div>
                </div>
                <button
                  onClick={() => apply([r])}
                  className="shrink-0 px-2.5 py-1 rounded-md text-xs font-medium bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300"
                >
                  Thay dòng này
                </button>
              </div>
            );
          })}
        </div>

        <div className="p-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            {find && !result.error ? `${result.rows.length} dòng · ${result.rows.reduce((s, r) => s + r.spans.length, 0)} chỗ khớp · đang chọn ${total} chỗ` : ''}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-200">Đóng</button>
            <button
              id="btn-replace-all"
              disabled={total === 0}
              onClick={() => apply(chosen)}
              className="px-4 py-2 rounded-lg text-sm font-bold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Thay tất cả ({total})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
