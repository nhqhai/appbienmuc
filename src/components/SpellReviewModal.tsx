import React, { useEffect, useRef, useState } from 'react';
import { X, SpellCheck, Trash2, Download, Upload, GraduationCap, BookOpen, AlertTriangle } from 'lucide-react';
import { deleteFix, listFixes, loadTaught, saveTaught } from '../utils/spellContext';
import { SPELL_CAT_LABEL, SpellCat, SpellPack, SpellStats, buildSpellPack, importSpellPack, learnCorpus, loadCorpus, parseSpellPack } from '../utils/spellStore';
import { ImportMode } from '../utils/dataMerge';
import { downloadBlob } from '../utils/appBackup';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  items: { name_part: string }[];
  /** Câu đã học từ bộ học ký hiệu (để xuất kèm). */
  getLearnedCorpus: () => string[];
  onPromoteToWriteDict?: (from: string, to: string) => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', message: string, title?: string, durationMs?: number) => void;
}

const IGNORE_KEY = 'smart_mucluc_spell_ignore_v1';
const loadIgnore = (): string[] => { try { const r = JSON.parse(localStorage.getItem(IGNORE_KEY) || '[]'); return Array.isArray(r) ? r.filter((x) => typeof x === 'string') : []; } catch { return []; } };

const MODE_LABEL: Record<ImportMode, { title: string; hint: string }> = {
  keep: { title: 'Gộp – giữ dữ liệu trên máy này', hint: 'Chỉ thêm cái mới từ file. Cái nào trùng hoặc mâu thuẫn thì giữ bản đang có.' },
  prefer: { title: 'Gộp – ưu tiên file', hint: 'Thêm cái mới từ file. Cái nào trùng hoặc mâu thuẫn thì lấy bản trong file.' },
  replace: { title: 'Thay thế toàn bộ', hint: 'Xóa bộ học chính tả hiện có trên máy này, dùng đúng bộ học trong file.' },
};

export const SpellReviewModal: React.FC<Props> = ({ isOpen, onClose, items, getLearnedCorpus, onPromoteToWriteDict, onToast }) => {

  // ----- kho học -----
  const [fixes, setFixes] = useState(() => listFixes());
  const [taught, setTaught] = useState<string[]>([]);
  const [ignored, setIgnored] = useState<string[]>([]);
  const [teachText, setTeachText] = useState('');
  const [sizes, setSizes] = useState({ corpus: 0, learned: 0 });
  const refreshStore = () => { setFixes(listFixes()); setTaught(loadTaught()); setIgnored(loadIgnore()); setSizes({ corpus: loadCorpus().length, learned: getLearnedCorpus().length }); };

  // ----- nhập / xuất -----
  const fileRef = useRef<HTMLInputElement>(null);
  const [pack, setPack] = useState<{ name: string; pack: SpellPack } | null>(null);
  const [mode, setMode] = useState<ImportMode>('keep');
  const [stats, setStats] = useState<SpellStats | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setPack(null); setStats(null); setErr('');
    refreshStore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const teachAll = () => {
    const n = learnCorpus(items.map((it) => it.name_part));
    refreshStore();
    onToast('success', n ? `Đã học thêm ${n} câu từ danh sách hiện tại.` : 'Các câu trong danh sách đã có trong kho học.', 'Chính tả');
  };
  const teachSentences = () => {
    const lines = teachText.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    if (!lines.length) return;
    const have = new Set(taught.map((s) => s.toLowerCase()));
    const fresh = lines.filter((s, i) => !have.has(s.toLowerCase()) && lines.findIndex((x) => x.toLowerCase() === s.toLowerCase()) === i);
    saveTaught(undefined, [...taught, ...fresh]);
    setTeachText('');
    refreshStore();
  };
  const forgetTaught = (i: number) => { saveTaught(undefined, taught.filter((_s, k) => k !== i)); refreshStore(); };
  const forgetFix = (f: { from: string; to: string }) => { deleteFix(f.from, f.to); refreshStore(); };
  const unIgnore = (w: string) => { try { localStorage.setItem(IGNORE_KEY, JSON.stringify(ignored.filter((x) => x !== w))); } catch { /* bỏ qua */ } refreshStore(); };

  const doExport = () => {
    const p = buildSpellPack(getLearnedCorpus());
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    downloadBlob(new Blob([JSON.stringify(p)], { type: 'application/json' }), `bo-hoc-chinh-ta-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`);
    onToast('success', `Đã xuất bộ học chính tả: ${p.data.corpus.length} câu, ${Object.keys(p.data.fixes).length} chữ sai đã học.`, 'Chính tả');
  };
  const pickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setErr(''); setStats(null);
    try {
      const pk = parseSpellPack(await f.text());
      setPack({ name: f.name, pack: pk });
      setStats(importSpellPack(pk, mode, false));
    } catch (ex: any) { setPack(null); setErr(ex?.message || 'Không đọc được file.'); }
  };
  const changeMode = (m: ImportMode) => { setMode(m); if (pack) setStats(importSpellPack(pack.pack, m, false)); };
  const doImport = () => {
    if (!pack) return;
    if (mode === 'replace' && !window.confirm('Thay thế toàn bộ bộ học chính tả hiện có bằng bộ học trong file?')) return;
    importSpellPack(pack.pack, mode, true);
    onToast('success', 'Đã nhập bộ học chính tả. Đang tải lại...', 'Chính tả', 2500);
    setTimeout(() => window.location.reload(), 700);
  };

  const cats = Object.keys(SPELL_CAT_LABEL) as SpellCat[];

  return (
    <div className="fixed inset-0 z-50 bg-chrome-900/70 backdrop-blur-sm flex items-center justify-center p-4 no-print">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden border-2 border-indigo-300/60">
        <div className="p-4 bg-indigo-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/30 flex items-center justify-center"><SpellCheck className="w-5 h-5 text-indigo-100" /></div>
            <div>
              <h3 className="font-bold text-base">Chính tả: kho học &amp; Nhập/Xuất</h3>
              <p className="text-xs text-indigo-100/90">Việc sửa khi gõ luôn bật. Ở đây: xem, sửa những gì app đã học và chép bộ học sang máy khác.</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer" title="Đóng"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-sm text-slate-700">
          {(
            <>
              <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                <div className="font-bold text-slate-800 flex items-center gap-1.5"><BookOpen className="w-4 h-4 text-indigo-600" /> App đã học được</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                  {[['Câu đã nhập', sizes.corpus + sizes.learned], ['Câu đã dạy', taught.length], ['Cặp sai → đúng', fixes.length], ['Chữ bỏ qua', ignored.length]].map(([l, n]) => (
                    <div key={String(l)} className="rounded-lg bg-indigo-50 border border-indigo-100 py-2"><div className="text-lg font-bold text-indigo-700">{n}</div><div className="text-slate-500">{l}</div></div>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">Mỗi dòng bạn thêm hoặc sửa đều được học: dòng sửa lại sẽ thay bản cũ (đã sai) bằng bản mới. Chữ bạn sửa tay, bạn từ chối hoặc bảo "đúng rồi" đều được nhớ để lần sau sửa chính xác hơn.</p>
                <button onClick={teachAll} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer flex items-center gap-1.5"><GraduationCap className="w-3.5 h-3.5" />Coi toàn bộ danh sách hiện tại là đúng &amp; học</button>
              </div>

              <details className="rounded-xl border border-slate-200 p-3" open>
                <summary className="font-bold text-slate-800 cursor-pointer text-sm">Cặp sai → đúng đã học ({fixes.length})</summary>
                <div className="mt-2 max-h-48 overflow-y-auto space-y-1">
                  {fixes.length === 0 && <div className="text-xs text-slate-400">Chưa có.</div>}
                  {fixes.slice(0, 300).map((f) => (
                    <div key={f.from + '>' + f.to} className="flex items-center gap-2 text-xs px-2 py-1 rounded bg-slate-50">
                      <span className="text-rose-700 font-semibold">{f.from}</span><span>→</span><span className="text-emerald-700 font-semibold">{f.to}</span>
                      <span className="text-slate-400">({f.n} lần)</span>
                      <span className="ml-auto flex gap-1">
                        {onPromoteToWriteDict && <button onClick={() => onPromoteToWriteDict(f.from, f.to)} className="px-1.5 py-0.5 rounded border border-slate-300 hover:bg-white cursor-pointer" title="Luôn áp dụng khi gõ (đưa vào Từ điển viết)">Vào từ điển</button>}
                        <button onClick={() => forgetFix(f)} className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer" title="Quên cặp này (học sai)"><Trash2 className="w-3.5 h-3.5" /></button>
                      </span>
                    </div>
                  ))}
                </div>
              </details>

              <details className="rounded-xl border border-slate-200 p-3">
                <summary className="font-bold text-slate-800 cursor-pointer text-sm">Dạy câu đúng ({taught.length})</summary>
                <div className="mt-2 space-y-2">
                  <textarea value={teachText} onChange={(e) => setTeachText(e.target.value)} rows={3} placeholder="Mỗi dòng một câu đúng..." className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg resize-y" />
                  <button onClick={teachSentences} disabled={!teachText.trim()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40 cursor-pointer">Dạy</button>
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {taught.map((s, i) => (
                      <div key={i} className="flex items-center gap-2 text-xs px-2 py-1 rounded bg-slate-50"><span className="min-w-0 truncate">{s}</span><button onClick={() => forgetTaught(i)} className="ml-auto p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button></div>
                    ))}
                  </div>
                </div>
              </details>

              {ignored.length > 0 && (
                <details className="rounded-xl border border-slate-200 p-3">
                  <summary className="font-bold text-slate-800 cursor-pointer text-sm">Chữ đã bảo bỏ qua ({ignored.length})</summary>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {ignored.map((w) => <button key={w} onClick={() => unIgnore(w)} className="px-2 py-0.5 rounded-full text-xs bg-slate-100 hover:bg-rose-100 cursor-pointer" title="Bấm để bỏ khỏi danh sách">{w} ×</button>)}
                  </div>
                </details>
              )}

              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 space-y-2.5">
                <div className="font-bold text-slate-800">Nhập / Xuất bộ học chính tả (riêng)</div>
                <p className="text-[11px] text-slate-500 leading-relaxed">Chỉ gồm phần chính tả: câu đã nhập, câu đã dạy, cặp sai → đúng, cách sửa đã từ chối, chữ bỏ qua. Sang máy khác nhập vào là app sửa chính xác ngay, không phải học lại từ đầu. (Muốn chép cả danh sách, cấu hình, từ điển... dùng nút "Backup Dữ liệu" ở thanh trên.)</p>
                <div className="flex flex-wrap gap-2">
                  <button onClick={doExport} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer flex items-center gap-1.5"><Download className="w-3.5 h-3.5" />Xuất file bộ học</button>
                  <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={pickFile} />
                  <button onClick={() => fileRef.current?.click()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-300 cursor-pointer flex items-center gap-1.5"><Upload className="w-3.5 h-3.5 text-indigo-600" />Nhập từ file...</button>
                </div>
                {err && <div className="text-[11px] text-rose-600 flex items-start gap-1"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />{err}</div>}
                {pack && stats && (
                  <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-2.5">
                    <div className="text-xs"><b>{pack.name}</b>{pack.pack.exportedAt ? ` · tạo lúc ${new Date(pack.pack.exportedAt).toLocaleString('vi-VN')}` : ''}</div>
                    <div className="space-y-1.5">
                      {(Object.keys(MODE_LABEL) as ImportMode[]).map((m) => (
                        <label key={m} className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer text-xs ${mode === m ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200'}`}>
                          <input type="radio" name="spell-import-mode" className="mt-0.5" checked={mode === m} onChange={() => changeMode(m)} />
                          <span><b>{MODE_LABEL[m].title}</b><br /><span className="text-slate-500">{MODE_LABEL[m].hint}</span></span>
                        </label>
                      ))}
                    </div>
                    <table className="w-full text-[11px]">
                      <thead><tr className="text-left text-slate-500"><th className="py-1">Mục</th><th>Thêm mới</th><th>Trùng</th><th>Mâu thuẫn</th></tr></thead>
                      <tbody>
                        {cats.map((c) => (
                          <tr key={c} className="border-t border-slate-100"><td className="py-1">{SPELL_CAT_LABEL[c]}</td><td className="text-emerald-700 font-semibold">{stats[c].added}</td><td>{mode === 'replace' ? '–' : stats[c].same}</td><td className={stats[c].conflict ? 'text-amber-700 font-semibold' : ''}>{mode === 'replace' ? '–' : stats[c].conflict}</td></tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="flex gap-2">
                      <button onClick={() => { setPack(null); setStats(null); }} className="flex-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer">Hủy</button>
                      <button onClick={doImport} className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer ${mode === 'replace' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>Nhập bộ học</button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="p-3 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button onClick={onClose} className="px-5 py-2 rounded-lg text-sm font-medium bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer">Đóng</button>
        </div>
      </div>
    </div>
  );
};
